"""Basket: a shopping list for Home Assistant that works offline in the shop."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import websocket
from .const import CONF_LIST_NAME, DEFAULT_LIST_NAME, DOMAIN
from .store import BasketStore

PLATFORMS = [Platform.TODO]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type BasketConfigEntry = ConfigEntry[BasketStore]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the websocket commands."""
    websocket.async_register(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: BasketConfigEntry) -> bool:
    """Load the data and set up one to-do entity per list."""
    store = BasketStore(hass)
    await store.async_load()
    if not store.lists:
        store.create_list(entry.data.get(CONF_LIST_NAME) or DEFAULT_LIST_NAME)
    entry.runtime_data = store
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: BasketConfigEntry) -> bool:
    """Unload the to-do entities."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
