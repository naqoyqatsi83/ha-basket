"""Tests for the basket/... websocket commands."""

from pathlib import Path
import re
from typing import Any

from homeassistant.core import HomeAssistant

from custom_components.basket import websocket


async def test_lists_add_tick(hass: HomeAssistant, entry, hass_ws_client) -> None:
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "basket/lists"})
    result = (await client.receive_json())["result"]
    assert [lst["name"] for lst in result["lists"]] == ["Groceries"]
    list_id = result["lists"][0]["id"]
    assert result["items"] == {list_id: []}

    await client.send_json_auto_id(
        {"type": "basket/item/add", "list_id": list_id, "name": "Milk", "quantity": "2 l"}
    )
    msg = await client.receive_json()
    assert msg["success"], msg
    item = msg["result"]["item"]
    assert item["name"] == "Milk"
    assert item["done"] is False

    await client.send_json_auto_id(
        {"type": "basket/item/tick", "list_id": list_id, "item_id": item["id"]}
    )
    msg = await client.receive_json()
    assert msg["result"]["item"]["done"] is True
    await hass.async_block_till_done()
    assert hass.states.get("todo.groceries").state == "0"


async def test_subscribe_gets_snapshot_and_changes(
    hass: HomeAssistant, entry, hass_ws_client
) -> None:
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "basket/subscribe"})
    assert (await client.receive_json())["success"]
    snapshot = (await client.receive_json())["event"]
    list_id = snapshot["lists"][0]["id"]

    # A change from Home Assistant's own to-do UI reaches the subscriber.
    await hass.services.async_call(
        "todo",
        "add_item",
        {"item": "Bread"},
        target={"entity_id": "todo.groceries"},
        blocking=True,
    )
    event = (await client.receive_json())["event"]
    assert event["list"]["id"] == list_id
    assert [i["name"] for i in event["items"]] == ["Bread"]


async def test_private_list_of_other_user_hidden(
    hass: HomeAssistant, entry, hass_ws_client, hass_admin_user: Any
) -> None:
    store = entry.runtime_data
    private = store.create_list("Gifts", owner="someone-else", private=True)
    mine = store.create_list("Mine", owner=hass_admin_user.id, private=True)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "basket/lists"})
    lists = (await client.receive_json())["result"]["lists"]
    assert [lst["name"] for lst in lists] == ["Groceries", "Mine"]
    assert lists[1] == {
        "id": mine["id"],
        "name": "Mine",
        "private": True,
        "sort": "added",
        "category_order": None,
        "mine": True,
        "created": mine["created"],
        "changed": lists[1]["changed"],
    }

    await client.send_json_auto_id(
        {"type": "basket/item/add", "list_id": private["id"], "name": "Socks"}
    )
    msg = await client.receive_json()
    assert not msg["success"]
    assert msg["error"]["code"] == "not_found"


async def test_offline_replay(hass: HomeAssistant, entry, hass_ws_client) -> None:
    """A queue replayed twice, with an older tick, gives the right result."""
    client = await hass_ws_client(hass)
    list_id = entry.runtime_data.lists[0]["id"]
    add = {
        "type": "basket/item/add",
        "list_id": list_id,
        "name": "Eggs",
        "item_id": "phone-0001",
        "changed_at": 1_000,
    }
    for _ in range(2):
        await client.send_json_auto_id(dict(add))
        assert (await client.receive_json())["success"]
    await client.send_json_auto_id(
        {
            "type": "basket/item/tick",
            "list_id": list_id,
            "item_id": "phone-0001",
            "changed_at": 3_000,
        }
    )
    await client.receive_json()
    # An untick made earlier on another phone arrives late and loses.
    await client.send_json_auto_id(
        {
            "type": "basket/item/update",
            "list_id": list_id,
            "item_id": "phone-0001",
            "done": False,
            "changed_at": 2_000,
        }
    )
    msg = await client.receive_json()
    assert msg["result"]["item"]["done"] is True
    assert len(entry.runtime_data.items(list_id)) == 1


async def test_delete_and_unknown_item(hass: HomeAssistant, entry, hass_ws_client) -> None:
    client = await hass_ws_client(hass)
    list_id = entry.runtime_data.lists[0]["id"]
    await client.send_json_auto_id({"type": "basket/item/add", "list_id": list_id, "name": "Tea"})
    item_id = (await client.receive_json())["result"]["item"]["id"]
    await client.send_json_auto_id(
        {"type": "basket/item/delete", "list_id": list_id, "item_ids": [item_id]}
    )
    assert (await client.receive_json())["success"]
    await client.send_json_auto_id(
        {"type": "basket/item/tick", "list_id": list_id, "item_id": item_id}
    )
    assert (await client.receive_json())["result"] == {"item": None}
    await client.send_json_auto_id(
        {"type": "basket/item/tick", "list_id": list_id, "item_id": "never-existed"}
    )
    assert (await client.receive_json())["error"]["code"] == "not_found"


async def _call(client, **msg) -> dict:
    await client.send_json_auto_id(msg)
    return await client.receive_json()


async def test_lists_create_rename_private_delete(
    hass: HomeAssistant, entry, hass_ws_client, hass_admin_user: Any
) -> None:
    client = await hass_ws_client(hass)
    msg = await _call(client, type="basket/list/create", name="Gifts", private=True)
    lst = msg["result"]["list"]
    assert lst["private"] is True and lst["mine"] is True
    await hass.async_block_till_done()
    assert hass.states.get("todo.gifts") is not None

    msg = await _call(client, type="basket/list/update", list_id=lst["id"], name="Presents")
    assert msg["result"]["list"]["name"] == "Presents"

    # Someone else cannot change the private flag of a shared list they don't own.
    groceries = entry.runtime_data.lists[0]["id"]
    msg = await _call(client, type="basket/list/update", list_id=groceries, private=True)
    assert msg["error"]["code"] == "invalid"  # made by setup: no owner

    msg = await _call(client, type="basket/list/delete", list_id=lst["id"])
    assert msg["success"]
    await hass.async_block_till_done()
    assert hass.states.get("todo.gifts") is None
    msg = await _call(client, type="basket/list/delete", list_id=groceries)
    assert msg["error"]["code"] == "invalid"  # the last list stays


async def test_categories_and_memory_events(hass: HomeAssistant, entry, hass_ws_client) -> None:
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "basket/subscribe"})
    assert (await client.receive_json())["success"]
    snapshot = (await client.receive_json())["event"]
    assert snapshot["categories"][0] == {"id": "produce", "name": None}
    assert snapshot["memory"] == {}
    list_id = snapshot["lists"][0]["id"]

    # New category, then the order.
    cat = await _call(client, type="basket/category/add", name="Garden")
    # The event comes before the result.
    assert cat["event"]["categories"][-1]["name"] == "Garden"
    cat = (await client.receive_json())["result"]["category"]
    await client.send_json_auto_id({"type": "basket/category/order", "order": [cat["id"], "dairy"]})
    event = (await client.receive_json())["event"]
    assert [c["id"] for c in event["categories"][:3]] == [cat["id"], "dairy", "produce"]
    assert (await client.receive_json())["success"]

    # Adding an item sends the list and the memory entry.
    await client.send_json_auto_id(
        {"type": "basket/item/add", "list_id": list_id, "name": "Seeds", "category": cat["id"]}
    )
    assert (await client.receive_json())["event"]["items"][0]["name"] == "Seeds"
    memory = (await client.receive_json())["event"]["memory"]
    assert memory["seeds"]["category"] == cat["id"]
    assert (await client.receive_json())["success"]

    # Deleting the category clears it from the item and the memory.
    await client.send_json_auto_id({"type": "basket/category/delete", "category_id": cat["id"]})
    assert (await client.receive_json())["event"]["items"][0]["category"] is None
    assert (await client.receive_json())["event"]["memory"]["seeds"]["category"] is None
    assert cat["id"] not in [c["id"] for c in (await client.receive_json())["event"]["categories"]]
    assert (await client.receive_json())["success"]

    await client.send_json_auto_id({"type": "basket/memory/forget", "name": "SEEDS"})
    assert (await client.receive_json())["event"] == {"memory": {"seeds": None}}
    assert (await client.receive_json())["success"]


async def test_list_made_private_is_removed_for_others(
    hass: HomeAssistant, entry, hass_ws_client
) -> None:
    store = entry.runtime_data
    lst = store.create_list("Shared one", owner="someone-else")
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "basket/subscribe"})
    await client.receive_json()
    await client.receive_json()
    store.update_list(lst["id"], private=True, user_id="someone-else")
    assert (await client.receive_json())["event"] == {"removed": lst["id"]}


def test_fake_hass_fields_match() -> None:
    """The demo's fake hass accepts the same fields as the commands here.

    So the browser tests catch a field the integration would refuse (#3).
    """
    fake = (Path(__file__).parent.parent / "demo" / "fake-hass.js").read_text()
    table = fake[
        fake.index("export const FIELDS = {") : fake.index("};", fake.index("export const FIELDS"))
    ]
    in_fake = {
        cmd: sorted(re.findall(r'"(\w+)"', fields))
        for cmd, fields in re.findall(r'"(basket/[\w/]+)": \[([^\]]*)\]', table)
    }
    here = {}
    for name in dir(websocket):
        schema = getattr(getattr(websocket, name), "_ws_schema", None)
        if schema:
            keys = sorted(str(k) for k in schema.schema if str(k) not in ("type", "id"))
            if keys:
                here[getattr(websocket, name)._ws_command] = keys
    assert in_fake == here


async def test_delete_with_changed_at(hass: HomeAssistant, entry, hass_ws_client) -> None:
    """The UI sends changed_at with every item change, also with a delete (#3)."""
    client = await hass_ws_client(hass)
    store = entry.runtime_data
    list_id = store.lists[0]["id"]
    item = store.add_item(list_id, "Milk")
    await client.send_json_auto_id(
        {
            "type": "basket/item/delete",
            "list_id": list_id,
            "item_ids": [item["id"]],
            "changed_at": 5,
        }
    )
    assert (await client.receive_json())["success"]
    assert store.items(list_id) == []


async def test_dates_and_who(hass: HomeAssistant, entry, hass_ws_client, hass_admin_user) -> None:
    """Items carry when and by whom they were added and their last change; lists their dates."""
    client = await hass_ws_client(hass)
    store = entry.runtime_data
    list_id = store.lists[0]["id"]
    await client.send_json_auto_id(
        {"type": "basket/item/add", "list_id": list_id, "name": "Milk", "changed_at": 1000}
    )
    item = (await client.receive_json())["result"]["item"]
    assert item["added"] == 1000
    assert item["added_by"] == hass_admin_user.name
    assert item["changed"] == 1000
    await client.send_json_auto_id(
        {
            "type": "basket/item/update",
            "list_id": list_id,
            "item_id": item["id"],
            "quantity": "2 l",
            "changed_at": 5000,
        }
    )
    assert (await client.receive_json())["result"]["item"]["changed"] == 5000

    await client.send_json_auto_id({"type": "basket/lists"})
    lst = (await client.receive_json())["result"]["lists"][0]
    assert lst["created"] > 0
    assert lst["changed"] >= lst["created"]


async def test_list_order(hass: HomeAssistant, entry, hass_ws_client, hass_admin_user) -> None:
    """Lists can be put in order; a private list of someone else keeps its place."""
    store = entry.runtime_data
    first = store.lists[0]["id"]
    other = store.create_list("Other's", owner="someone-else", private=True)
    mine = store.create_list("Mine")
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "basket/subscribe"})
    await client.receive_json()
    await client.receive_json()  # snapshot
    await client.send_json_auto_id({"type": "basket/list/order", "order": [mine["id"], first]})
    assert (await client.receive_json())["event"] == {"order": [mine["id"], first]}
    assert (await client.receive_json())["success"]
    assert [lst["id"] for lst in store.lists] == [mine["id"], other["id"], first]


async def test_list_sort(hass: HomeAssistant, entry, hass_ws_client) -> None:
    """A list keeps its item order (as added, or A to Z); anyone who sees it may change it."""
    first = entry.runtime_data.lists[0]["id"]
    client = await hass_ws_client(hass)
    msg = await _call(client, type="basket/lists")
    assert msg["result"]["lists"][0]["sort"] == "added"
    msg = await _call(client, type="basket/list/update", list_id=first, sort="name")
    assert msg["result"]["list"]["sort"] == "name"
    assert entry.runtime_data.lists[0]["sort"] == "name"
    msg = await _call(client, type="basket/list/update", list_id=first, sort="price")
    assert not msg["success"]


async def test_section_order_per_list(hass: HomeAssistant, entry, hass_ws_client) -> None:
    """A list can have its own order of sections (another shop); None: the shared one again."""
    store = entry.runtime_data
    first = store.lists[0]["id"]
    other = store.create_list("Hardware store")
    cats = [cat["id"] for cat in store.categories]
    client = await hass_ws_client(hass)
    own = [cats[2], cats[0], "unknown", cats[2]]
    msg = await _call(client, type="basket/category/order", list_id=other["id"], order=own)
    assert msg["success"]
    assert store.lists[1]["category_order"] == [cats[2], cats[0]]
    assert [cat["id"] for cat in store.categories] == cats  # the shared order is unchanged
    msg = await _call(client, type="basket/lists")
    infos = {lst["id"]: lst for lst in msg["result"]["lists"]}
    assert infos[other["id"]]["category_order"] == [cats[2], cats[0]]
    assert infos[first]["category_order"] is None

    # A deleted section leaves the list's order too.
    await _call(client, type="basket/category/delete", category_id=cats[0])
    assert store.lists[1]["category_order"] == [cats[2]]

    msg = await _call(client, type="basket/category/order", list_id=other["id"], order=None)
    assert "category_order" not in store.lists[1]
    msg = await _call(client, type="basket/category/order", order=None)
    assert msg["error"]["code"] == "invalid"


async def test_link_set_and_remove(hass: HomeAssistant, entry, hass_ws_client) -> None:
    store = entry.runtime_data
    client = await hass_ws_client(hass)
    url = "https://shop.example/p/oat-milk?size=1l"

    # A link on a name not yet remembered makes a memory entry for it.
    await client.send_json_auto_id({"type": "basket/link/set", "name": " Oat  milk ", "url": url})
    assert (await client.receive_json())["success"]
    assert store.data["memory"]["oat milk"]["link"] == url
    assert store.data["memory"]["oat milk"]["name"] == "Oat milk"

    for bad in ("javascript:alert(1)", "shop.example/milk", "https://", "https://a b", "x" * 2001):
        await client.send_json_auto_id({"type": "basket/link/set", "name": "Oat milk", "url": bad})
        msg = await client.receive_json()
        assert not msg["success"], bad
    assert store.data["memory"]["oat milk"]["link"] == url

    await client.send_json_auto_id({"type": "basket/link/set", "name": "oat milk", "url": ""})
    assert (await client.receive_json())["success"]
    assert "link" not in store.data["memory"]["oat milk"]

    # Removing the link of an unknown name makes no entry.
    await client.send_json_auto_id({"type": "basket/link/set", "name": "Tea", "url": None})
    assert (await client.receive_json())["success"]
    assert "tea" not in store.data["memory"]


async def test_note_and_important(hass: HomeAssistant, entry, hass_ws_client) -> None:
    store = entry.runtime_data
    client = await hass_ws_client(hass)
    list_id = store.lists[0]["id"]
    msg = await _call(
        client,
        type="basket/item/add",
        list_id=list_id,
        name="Bread",
        note=" the dark one ",
        important=True,
    )
    item = msg["result"]["item"]
    assert (item["note"], item["important"]) == ("the dark one", True)
    msg = await _call(client, type="basket/item/add", list_id=list_id, name="Salt")
    assert (msg["result"]["item"]["note"], msg["result"]["item"]["important"]) == ("", False)

    # An older change of a field is ignored, as for the other fields.
    msg = await _call(
        client,
        type="basket/item/update",
        list_id=list_id,
        item_id=item["id"],
        note="",
        important=False,
    )
    assert (msg["result"]["item"]["note"], msg["result"]["item"]["important"]) == ("", False)
    msg = await _call(
        client,
        type="basket/item/update",
        list_id=list_id,
        item_id=item["id"],
        note="old",
        changed_at=1,
    )
    assert msg["result"]["item"]["note"] == ""
    msg = await _call(
        client, type="basket/item/update", list_id=list_id, item_id=item["id"], note="x" * 501
    )
    assert not msg["success"]


async def test_restore_after_delete(hass: HomeAssistant, entry, hass_ws_client) -> None:
    store = entry.runtime_data
    client = await hass_ws_client(hass)
    list_id = store.lists[0]["id"]
    ids = []
    for name in ("Milk", "Eggs", "Flour"):
        msg = await _call(client, type="basket/item/add", list_id=list_id, name=name)
        ids.append(msg["result"]["item"]["id"])
    await _call(client, type="basket/item/delete", list_id=list_id, item_ids=ids[:2])
    assert [i["name"] for i in store.items(list_id)] == ["Flour"]

    msg = await _call(client, type="basket/item/restore", list_id=list_id, item_ids=ids[:2])
    assert [i["name"] for i in msg["result"]["items"]] == ["Milk", "Eggs"]
    assert [i["name"] for i in store.items(list_id)] == ["Milk", "Eggs", "Flour"]
    assert ids[0] not in store.data["deleted"][list_id]
    # Back for good: a change of the restored item works again.
    msg = await _call(client, type="basket/item/tick", list_id=list_id, item_id=ids[0])
    assert msg["result"]["item"]["done"] is True

    msg = await _call(client, type="basket/item/restore", list_id=list_id, item_ids=ids[:1])
    assert msg["error"]["code"] == "not_found"
