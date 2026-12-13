"""Basket: a shopping list for Home Assistant that works offline in the shop."""

from __future__ import annotations

import hashlib
from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url, async_remove_panel
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.panel_custom import async_register_panel
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import app, images, websocket
from .const import (
    CONF_LIST_NAME,
    CONF_SIDEBAR,
    CONF_TITLE,
    DEFAULT_LIST_NAME,
    DOMAIN,
    FRONTEND_URL,
    PANEL_URL,
)
from .store import BasketStore
from .titles import async_default_title

PLATFORMS = [Platform.TODO]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type BasketConfigEntry = ConfigEntry[BasketStore]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the websocket commands and serve the card."""
    websocket.async_register(hass)
    folder = Path(__file__).parent / "frontend"
    if hass.http is not None:
        await hass.http.async_register_static_paths(
            [StaticPathConfig(FRONTEND_URL, str(folder), cache_headers=False)]
        )
    # The version makes browsers fetch new copies after an update.
    version = await hass.async_add_executor_job(_files_version, folder)
    hass.data[DOMAIN] = version
    if hass.http is not None:
        await app.async_register(hass, folder / "app", version)
        images.async_register(hass)
    if "frontend" in hass.config.components:
        # Load the card on every dashboard: no resource to add.
        add_extra_js_url(hass, f"{FRONTEND_URL}/basket-card.js?v={version}")
    return True


def _files_version(folder: Path) -> str:
    """A short hash of the frontend files (card, panel and app)."""
    digest = hashlib.sha256()
    for path in sorted(p for p in folder.rglob("*") if p.is_file()):
        digest.update(path.relative_to(folder).as_posix().encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()[:10]


async def async_setup_entry(hass: HomeAssistant, entry: BasketConfigEntry) -> bool:
    """Load the data and set up one to-do entity per list."""
    store = BasketStore(hass)
    await store.async_load()
    if not store.lists:
        store.add_default_categories()
        store.create_list(entry.data.get(CONF_LIST_NAME) or DEFAULT_LIST_NAME)
    entry.runtime_data = store
    await images.async_cleanup(hass, store.images)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    if entry.options.get(CONF_SIDEBAR, True) and "frontend" in hass.config.components:
        # Basket as its own page in the sidebar, for every user.
        await async_register_panel(
            hass,
            frontend_url_path=PANEL_URL,
            webcomponent_name="basket-panel",
            sidebar_title=entry.options.get(CONF_TITLE) or await async_default_title(hass),
            sidebar_icon="mdi:basket-outline",
            module_url=f"{FRONTEND_URL}/basket-panel.js?v={hass.data[DOMAIN]}",
            require_admin=False,
        )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: BasketConfigEntry) -> bool:
    """Unload the to-do entities and the sidebar page."""
    if "frontend" in hass.config.components:
        async_remove_panel(hass, PANEL_URL, warn_if_unknown=False)
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
