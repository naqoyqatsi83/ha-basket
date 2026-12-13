"""Tests for the to-do entity: changes from Home Assistant land in the store."""

from homeassistant.components.todo import DOMAIN as TODO_DOMAIN
from homeassistant.core import HomeAssistant

ENTITY = "todo.groceries"


async def _items(hass: HomeAssistant) -> list[dict]:
    result = await hass.services.async_call(
        TODO_DOMAIN,
        "get_items",
        {},
        target={"entity_id": ENTITY},
        blocking=True,
        return_response=True,
    )
    return result[ENTITY]["items"]


async def test_add_tick_delete_from_home_assistant(hass: HomeAssistant, entry) -> None:
    store = entry.runtime_data
    await hass.services.async_call(
        TODO_DOMAIN,
        "add_item",
        {"item": "Milk", "description": "2 l"},
        target={"entity_id": ENTITY},
        blocking=True,
    )
    assert hass.states.get(ENTITY).state == "1"
    list_id = store.lists[0]["id"]
    assert store.items(list_id)[0]["quantity"] == "2 l"

    await hass.services.async_call(
        TODO_DOMAIN,
        "update_item",
        {"item": "Milk", "status": "completed"},
        target={"entity_id": ENTITY},
        blocking=True,
    )
    item = store.items(list_id)[0]
    assert item["done"] is True
    assert item["quantity"] == "2 l"
    assert hass.states.get(ENTITY).state == "0"
    items = await _items(hass)
    assert items[0]["status"] == "completed"
    assert items[0]["description"] == "2 l"

    await hass.services.async_call(
        TODO_DOMAIN,
        "remove_completed_items",
        {},
        target={"entity_id": ENTITY},
        blocking=True,
    )
    assert store.items(list_id) == []


async def test_store_changes_update_the_entity(hass: HomeAssistant, entry) -> None:
    store = entry.runtime_data
    store.add_item(store.lists[0]["id"], "Bread")
    await hass.async_block_till_done()
    assert hass.states.get(ENTITY).state == "1"
    assert [i["summary"] for i in await _items(hass)] == ["Bread"]


async def test_new_list_gets_an_entity(hass: HomeAssistant, entry) -> None:
    entry.runtime_data.create_list("Hardware store")
    await hass.async_block_till_done()
    assert hass.states.get("todo.hardware_store") is not None


async def test_rename_from_home_assistant(hass: HomeAssistant, entry) -> None:
    store = entry.runtime_data
    await hass.services.async_call(
        TODO_DOMAIN,
        "add_item",
        {"item": "Bred"},
        target={"entity_id": ENTITY},
        blocking=True,
    )
    await hass.services.async_call(
        TODO_DOMAIN,
        "update_item",
        {"item": "Bred", "rename": "Bread"},
        target={"entity_id": ENTITY},
        blocking=True,
    )
    assert store.items(store.lists[0]["id"])[0]["name"] == "Bread"
