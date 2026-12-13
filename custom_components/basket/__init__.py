"""Basket: a shopping list for Home Assistant that works offline in the shop."""

from __future__ import annotations

import hashlib
from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import websocket
from .const import CONF_LIST_NAME, DEFAULT_LIST_NAME, DOMAIN, FRONTEND_URL
from .store import BasketStore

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
    if "frontend" in hass.config.components:
        # Load the card on every dashboard; the version makes browsers fetch
        # a new copy after an update.
        version = await hass.async_add_executor_job(_files_version, folder)
        add_extra_js_url(hass, f"{FRONTEND_URL}/basket-card.js?v={version}")
    return True


def _files_version(folder: Path) -> str:
    """A short hash of the frontend files."""
    digest = hashlib.sha256()
    for path in sorted(folder.glob("*.js")):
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
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: BasketConfigEntry) -> bool:
    """Unload the to-do entities."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
