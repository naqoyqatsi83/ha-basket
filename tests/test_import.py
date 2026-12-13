"""Import from another to-do list (here Home Assistant's own shopping list)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry


async def _shopping_list(hass: HomeAssistant, folder: Path) -> None:
    # The shopping list keeps its items in a file in the config folder: a fresh one per test.
    hass.config.config_dir = str(folder)
    entry = MockConfigEntry(domain="shopping_list")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    for name in ("Milk", "Eggs", "Bread", "Coffee"):
        await hass.services.async_call(
            "todo", "add_item", {"entity_id": "todo.shopping_list", "item": name}, blocking=True
        )
    await hass.services.async_call(
        "todo",
        "update_item",
        {"entity_id": "todo.shopping_list", "item": "Coffee", "status": "completed"},
        blocking=True,
    )


async def _call(client: Any, **msg: Any) -> dict:
    await client.send_json_auto_id(msg)
    return await client.receive_json()


async def test_import_from_shopping_list(
    hass: HomeAssistant, entry, hass_ws_client, hass_admin_user, tmp_path: Path
) -> None:
    await _shopping_list(hass, tmp_path)
    store = entry.runtime_data
    list_id = store.lists[0]["id"]
    store.add_item(list_id, "eggs")  # already on the list: not twice
    client = await hass_ws_client(hass)

    msg = await _call(client, type="basket/import/sources")
    sources = msg["result"]["sources"]
    # Basket's own lists are not offered; the shopping list first, with its open items.
    assert [s["entity_id"] for s in sources] == ["todo.shopping_list"]
    assert sources[0]["open"] == 3

    msg = await _call(client, type="basket/import", list_id=list_id, entity_id="todo.shopping_list")
    assert msg["result"] == {"added": 2, "skipped": 1, "remembered": 1}
    names = [i["name"] for i in store.items(list_id)]
    assert names == ["eggs", "Milk", "Bread"]
    assert store.items(list_id)[1]["added_by"] == hass_admin_user.name
    assert "coffee" in store.data["memory"]  # done there: only a suggestion here
    # The shopping list is not changed.
    assert hass.states.get("todo.shopping_list").state == "3"

    # Again: nothing new.
    msg = await _call(client, type="basket/import", list_id=list_id, entity_id="todo.shopping_list")
    assert msg["result"] == {"added": 0, "skipped": 3, "remembered": 0}


async def test_import_refused(hass: HomeAssistant, entry, hass_ws_client) -> None:
    list_id = entry.runtime_data.lists[0]["id"]
    client = await hass_ws_client(hass)
    msg = await _call(client, type="basket/import", list_id=list_id, entity_id="todo.groceries")
    assert msg["error"]["code"] == "invalid"  # a Basket list itself
    msg = await _call(client, type="basket/import", list_id=list_id, entity_id="todo.nothing")
    assert msg["error"]["code"] == "import_failed"
    msg = await _call(client, type="basket/import", list_id="nope", entity_id="todo.x")
    assert msg["error"]["code"] == "not_found"
