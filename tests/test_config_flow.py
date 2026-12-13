"""Tests for the config flow."""

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType

from custom_components.basket.const import CONF_LIST_NAME, DOMAIN


async def test_flow_creates_entry_and_first_list(hass: HomeAssistant) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_LIST_NAME: "  Weekly   shop "}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"] == {CONF_LIST_NAME: "Weekly shop"}
    await hass.async_block_till_done()
    state = hass.states.get("todo.weekly_shop")
    assert state is not None
    assert state.state == "0"


async def test_flow_rejects_empty_name(hass: HomeAssistant) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_LIST_NAME: "   "}
    )
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {CONF_LIST_NAME: "empty_name"}


async def test_only_one_entry(hass: HomeAssistant, entry) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "single_instance_allowed"


async def test_options_sidebar(hass: HomeAssistant, entry) -> None:
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM
    assert result["data_schema"]({}) == {"sidebar": True}
    assert result["description_placeholders"] == {"default": "Basket"}  # HA in English
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], {"sidebar": False}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    assert entry.options == {"sidebar": False}


async def test_options_own_title(hass: HomeAssistant, entry) -> None:
    result = await hass.config_entries.options.async_init(entry.entry_id)
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], {"sidebar": True, "title": "  Our   shopping "}
    )
    await hass.async_block_till_done()
    assert entry.options == {"sidebar": True, "title": "Our shopping"}
    # Emptied again: the title follows Home Assistant's language.
    result = await hass.config_entries.options.async_init(entry.entry_id)
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], {"sidebar": True, "title": " "}
    )
    await hass.async_block_till_done()
    assert entry.options == {"sidebar": True}
