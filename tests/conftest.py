"""Fixtures for the Basket tests."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.basket.const import CONF_LIST_NAME, DOMAIN


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations: Any) -> None:
    """Let Home Assistant load custom_components/basket."""


@pytest.fixture
async def entry(hass: HomeAssistant, hass_storage: dict[str, Any]) -> MockConfigEntry:
    """Basket set up with one list called Groceries."""
    entry = MockConfigEntry(domain=DOMAIN, title="Basket", data={CONF_LIST_NAME: "Groceries"})
    entry.add_to_hass(hass)
    assert await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()
    return entry
