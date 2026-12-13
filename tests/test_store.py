"""Tests for the store logic: memory, last write wins, deleted items."""

from typing import Any

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant
import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.basket.store import BasketError, BasketStore


@pytest.fixture
async def store(hass: HomeAssistant, hass_storage: dict[str, Any]) -> BasketStore:
    store = BasketStore(hass)
    await store.async_load()
    return store


async def test_memory_fills_in_quantity_and_category(store: BasketStore) -> None:
    lst = store.create_list("Groceries")
    first = store.add_item(lst["id"], "Milk", quantity="2 l", category="dairy")
    store.update_item(lst["id"], first["id"], {"done": True})
    second = store.add_item(lst["id"], "  milk ")
    assert second["name"] == "milk"
    assert second["quantity"] == "2 l"
    assert second["category"] == "dairy"
    memory = store.data["memory"]["milk"]
    assert memory["count"] == 1
    assert memory["last_bought"] is not None


async def test_last_write_wins_per_field(store: BasketStore) -> None:
    lst = store.create_list("Groceries")
    item = store.add_item(lst["id"], "Bread", changed_at=1000)
    store.update_item(lst["id"], item["id"], {"quantity": "1"}, changed_at=3000)
    # An older change from a phone that was offline: the name is newer than
    # what is stored, the quantity is not.
    store.update_item(
        lst["id"], item["id"], {"name": "Rye bread", "quantity": "2"}, changed_at=2000
    )
    assert item["name"] == "Rye bread"
    assert item["quantity"] == "1"


async def test_add_with_known_id_updates(store: BasketStore) -> None:
    lst = store.create_list("Groceries")
    store.add_item(lst["id"], "Eggs", item_id="phone-item-1", changed_at=1000)
    store.add_item(lst["id"], "Eggs", item_id="phone-item-1", done=True, changed_at=2000)
    items = store.items(lst["id"])
    assert len(items) == 1
    assert items[0]["done"] is True


async def test_deleted_item_does_not_come_back(store: BasketStore) -> None:
    lst = store.create_list("Groceries")
    item = store.add_item(lst["id"], "Eggs", item_id="phone-item-1")
    store.delete_items(lst["id"], [item["id"]])
    assert store.add_item(lst["id"], "Eggs", item_id="phone-item-1") is None
    assert store.update_item(lst["id"], "phone-item-1", {"done": True}) is None
    assert store.items(lst["id"]) == []


async def test_tombstones_expire(store: BasketStore, freezer: FrozenDateTimeFactory) -> None:
    lst = store.create_list("Groceries")
    old = store.add_item(lst["id"], "Old")
    store.delete_items(lst["id"], [old["id"]])
    freezer.tick(31 * 86400)
    new = store.add_item(lst["id"], "New")
    store.delete_items(lst["id"], [new["id"]])
    assert set(store.data["deleted"][lst["id"]]) == {new["id"]}


async def test_private_list_hidden_from_others(store: BasketStore) -> None:
    shared = store.create_list("Groceries", owner="user-a")
    private = store.create_list("Gifts", owner="user-a", private=True)
    assert store.visible_lists("user-a") == [shared, private]
    assert store.visible_lists("user-b") == [shared]
    with pytest.raises(BasketError):
        store.add_item(private["id"], "Socks", user_id="user-b")


async def test_move_item(store: BasketStore) -> None:
    lst = store.create_list("Groceries")
    _a, b, c = (store.add_item(lst["id"], n) for n in "ABC")
    store.move_item(lst["id"], c["id"], None)
    assert [i["name"] for i in store.items(lst["id"])] == ["C", "A", "B"]
    store.move_item(lst["id"], c["id"], b["id"])
    assert [i["name"] for i in store.items(lst["id"])] == ["A", "B", "C"]


async def test_empty_names_rejected(store: BasketStore) -> None:
    lst = store.create_list("Groceries")
    with pytest.raises(BasketError):
        store.add_item(lst["id"], "  ")
    with pytest.raises(BasketError):
        store.create_list(" ")


async def test_data_is_saved(
    hass: HomeAssistant,
    store: BasketStore,
    hass_storage: dict[str, Any],
    freezer: FrozenDateTimeFactory,
) -> None:
    lst = store.create_list("Groceries")
    store.add_item(lst["id"], "Milk")
    freezer.tick(2)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    saved = hass_storage["basket.data"]["data"]
    assert saved["items"][lst["id"]][0]["name"] == "Milk"
    reloaded = BasketStore(hass)
    await reloaded.async_load()
    assert reloaded.items(lst["id"])[0]["name"] == "Milk"
