"""Basket data: lists, items, categories and the item memory.

All changes run in the event loop and are saved with a short delay. Each
change of an item field carries a time stamp (milliseconds since the epoch).
A change older than the stored one for the same field is ignored: last write
wins per field. Phones that were offline send the time of the change, so a
late sync does not overwrite newer changes.
"""

from __future__ import annotations

from collections.abc import Callable
import time
from typing import Any
import uuid

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.storage import Store

from .const import SAVE_DELAY, STORAGE_KEY, STORAGE_VERSION, TOMBSTONE_DAYS

ITEM_FIELDS = ("name", "quantity", "category", "done", "note", "important")
RESTORE_SECONDS = 3600  # a deleted item can be brought back (undo) this long, until a restart
SORTS = ("added", "name")  # order of open items within a section: as added, or A to Z

# listener(kind, key): kind "list" (key: list id; the list may be gone),
# "categories" (key: None) or "memory" (key: memory key of an item name).
Listener = Callable[[str, str | None], None]

DEFAULT_CATEGORIES = (
    "produce",
    "bakery",
    "dairy",
    "meat",
    "frozen",
    "pantry",
    "drinks",
    "household",
    "personal",
)


class BasketError(Exception):
    """A request Basket cannot fulfil."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def now_ms() -> int:
    """Return the current time in milliseconds since the epoch."""
    return int(time.time() * 1000)


def new_id() -> str:
    """Return a new random id."""
    return uuid.uuid4().hex


def memory_key(name: str) -> str:
    """Return the key under which an item name is remembered."""
    return " ".join(name.split()).casefold()


def _clean_name(name: str) -> str:
    name = " ".join(str(name).split())
    if not name:
        raise BasketError("invalid", "The item name is empty")
    return name


class BasketStore:
    """Holds the Basket data and saves it to disk."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.data: dict[str, Any] = _empty()
        self._listeners: list[Listener] = []
        # Deleted items, for undo: {list_id: {item_id: (deleted at ms, index, item)}}. Not saved.
        self._trash: dict[str, dict[str, tuple[int, int, dict[str, Any]]]] = {}

    async def async_load(self) -> None:
        """Load the data from disk."""
        if (data := await self._store.async_load()) is not None:
            self.data = {**_empty(), **data}
        for items in self.data["items"].values():
            for item in items:  # items from before notes and important
                item.setdefault("note", "")
                item.setdefault("important", False)

    @callback
    def _notify(self, kind: str, key: str | None = None) -> None:
        if kind == "list" and key is not None:
            for lst in self.lists:
                if lst["id"] == key:
                    lst["changed"] = now_ms()  # the last change of the list or its items
        self._store.async_delay_save(lambda: self.data, SAVE_DELAY)
        for listener in list(self._listeners):
            listener(kind, key)

    @callback
    def _changed(self, list_id: str, item: dict[str, Any] | None = None) -> None:
        self._notify("list", list_id)
        if item is not None:
            self._notify("memory", memory_key(item["name"]))

    @callback
    def async_add_listener(self, listener: Listener) -> Callable[[], None]:
        """Call listener(kind, key) after every change. Returns a remove function."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    # lists

    @property
    def lists(self) -> list[dict[str, Any]]:
        """All lists, in their order."""
        return self.data["lists"]

    @callback
    def visible_lists(self, user_id: str | None) -> list[dict[str, Any]]:
        """The lists a user sees: shared ones and their own private ones."""
        return [lst for lst in self.lists if _visible(lst, user_id)]

    @callback
    def get_list(self, list_id: str, user_id: str | None = None) -> dict[str, Any]:
        """Return a list; raise not_found if it does not exist or is hidden."""
        for lst in self.lists:
            if lst["id"] == list_id and _visible(lst, user_id):
                return lst
        raise BasketError("not_found", f"No list {list_id}")

    @callback
    def create_list(
        self, name: str, owner: str | None = None, private: bool = False
    ) -> dict[str, Any]:
        """Create a list."""
        name = " ".join(str(name).split())
        if not name:
            raise BasketError("invalid", "The list name is empty")
        lst = {
            "id": new_id(),
            "name": name,
            "owner": owner,
            "private": private,
            "created": now_ms(),
        }
        self.lists.append(lst)
        self.data["items"][lst["id"]] = []
        self.data["deleted"][lst["id"]] = {}
        self._changed(lst["id"])
        return lst

    @callback
    def update_list(
        self,
        list_id: str,
        *,
        name: str | None = None,
        private: bool | None = None,
        sort: str | None = None,
        user_id: str | None = None,
    ) -> dict[str, Any]:
        """Rename a list, set its item order, or change its private flag (owner only)."""
        lst = self.get_list(list_id, user_id)
        if name is not None:
            name = " ".join(str(name).split())
            if not name:
                raise BasketError("invalid", "The list name is empty")
            lst["name"] = name
        if private is not None and private != lst["private"]:
            if private and lst["owner"] is None:
                raise BasketError("invalid", "A list without an owner cannot be private")
            if user_id is not None and lst["owner"] != user_id:
                raise BasketError("forbidden", "Only the owner can change this")
            lst["private"] = private
        if sort is not None:
            if sort not in SORTS:
                raise BasketError("invalid", f"Unknown sort {sort}")
            lst["sort"] = sort
        self._changed(list_id)
        return lst

    @callback
    def delete_list(self, list_id: str, *, user_id: str | None = None) -> None:
        """Delete a list with its items."""
        lst = self.get_list(list_id, user_id)
        if len(self.lists) == 1:
            raise BasketError("invalid", "The last list cannot be deleted")
        self.lists.remove(lst)
        del self.data["items"][list_id]
        del self.data["deleted"][list_id]
        self._changed(list_id)

    # categories

    @property
    def categories(self) -> list[dict[str, Any]]:
        """All categories, in shop order. A default one has no name of its own:
        the app shows it translated by its id."""
        return self.data["categories"]

    @callback
    def add_default_categories(self) -> None:
        """Add the default categories (on a new install)."""
        known = {cat["id"] for cat in self.categories}
        self.categories.extend(
            {"id": cid, "name": None} for cid in DEFAULT_CATEGORIES if cid not in known
        )
        self._notify("categories")

    @callback
    def add_category(self, name: str, category_id: str | None = None) -> dict[str, Any]:
        """Add a category at the end. A known id makes this a rename."""
        name = " ".join(str(name).split())
        if not name:
            raise BasketError("invalid", "The category name is empty")
        for cat in self.categories:
            if cat["id"] == category_id:
                cat["name"] = name
                self._notify("categories")
                return cat
        cat = {"id": category_id or new_id(), "name": name}
        self.categories.append(cat)
        self._notify("categories")
        return cat

    @callback
    def delete_category(self, category_id: str) -> None:
        """Delete a category. Its items and memory entries lose it."""
        cats = [cat for cat in self.categories if cat["id"] != category_id]
        if len(cats) == len(self.categories):
            return
        self.data["categories"] = cats
        for lst in self.lists:
            if category_id in lst.get("category_order", ()):
                lst["category_order"].remove(category_id)
                self._changed(lst["id"])
        for list_id, items in self.data["items"].items():
            touched = False
            for item in items:
                if item["category"] == category_id:
                    item["category"] = None
                    touched = True
            if touched:
                self._changed(list_id)
        for key, entry in self.data["memory"].items():
            if entry.get("category") == category_id:
                entry["category"] = None
                self._notify("memory", key)
        self._notify("categories")

    @callback
    def order_lists(self, order: list[str], user_id: str | None = None) -> None:
        """Put the lists a user sees in the given order.

        Lists hidden from the user (private ones of others) keep their place;
        the user's visible lists fill their own places in the new order.
        Visible ids not given keep their order after the given ones.
        """
        visible = self.visible_lists(user_id)
        by_id = {lst["id"]: lst for lst in visible}
        given = [by_id[lid] for lid in dict.fromkeys(order) if lid in by_id]
        new = iter(given + [lst for lst in visible if lst not in given])
        self.data["lists"] = [next(new) if _visible(lst, user_id) else lst for lst in self.lists]
        self._notify("lists")

    @callback
    def order_categories(
        self, order: list[str] | None, *, list_id: str | None = None, user_id: str | None = None
    ) -> None:
        """Put categories in the given order. Ids not given keep their place
        after the given ones; unknown ids are ignored.

        With a list_id it is that list's own order (a shop of its own); None
        there drops it, and the list follows the shared order again.
        """
        if list_id is not None:
            lst = self.get_list(list_id, user_id)
            if order is None:
                lst.pop("category_order", None)
            else:
                known = {cat["id"] for cat in self.categories}
                lst["category_order"] = [cid for cid in dict.fromkeys(order) if cid in known]
            self._changed(list_id)
            return
        if order is None:
            raise BasketError("invalid", "The shared order cannot be dropped")
        by_id = {cat["id"]: cat for cat in self.categories}
        first = [by_id[cid] for cid in dict.fromkeys(order) if cid in by_id]
        rest = [cat for cat in self.categories if cat["id"] not in set(order)]
        self.data["categories"] = first + rest
        self._notify("categories")

    @callback
    def forget(self, name: str) -> str | None:
        """Remove an item name from the memory (from the suggestions).

        Returns its picture id, for the caller to delete the file.
        """
        key = memory_key(name)
        if (entry := self.data["memory"].pop(key, None)) is not None:
            self._notify("memory", key)
            return entry.get("image")
        return None

    def _set_memory_field(self, name: str, field: str, value: str | None) -> str | None:
        """Put a value on an item name's memory entry (None removes it). Returns the old value."""
        name = _clean_name(name)
        key = memory_key(name)
        entry = self.data["memory"].get(key)
        if entry is None:
            if value is None:
                return None
            entry = self.data["memory"][key] = {
                "name": name,
                "quantity": "",
                "count": 0,
                "last_bought": None,
            }
        old = entry.get(field)
        if value is None:
            entry.pop(field, None)
        else:
            entry[field] = value
        if old != value:
            self._notify("memory", key)
        return old

    @callback
    def set_image(self, name: str, image_id: str | None) -> str | None:
        """Put a picture on an item name (None removes it). Returns the old picture id."""
        return self._set_memory_field(name, "image", image_id)

    @callback
    def set_link(self, name: str, url: str | None) -> None:
        """Put a link (a web address, such as the product in an online shop) on an item name.

        None or "" removes it.
        """
        self._set_memory_field(name, "link", (url or "").strip() or None)

    @property
    def images(self) -> set[str]:
        """The picture ids in use."""
        return {e["image"] for e in self.data["memory"].values() if e.get("image")}

    # items

    @callback
    def items(self, list_id: str, user_id: str | None = None) -> list[dict[str, Any]]:
        """The items of a list, in their order."""
        self.get_list(list_id, user_id)
        return self.data["items"][list_id]

    def _find(self, list_id: str, item_id: str) -> dict[str, Any] | None:
        for item in self.data["items"][list_id]:
            if item["id"] == item_id:
                return item
        return None

    @callback
    def add_item(
        self,
        list_id: str,
        name: str,
        *,
        quantity: str | None = None,
        category: str | None = None,
        done: bool = False,
        item_id: str | None = None,
        changed_at: int | None = None,
        user_id: str | None = None,
        added_by: str | None = None,
        note: str | None = None,
        important: bool | None = None,
    ) -> dict[str, Any] | None:
        """Add an item to the end of a list.

        Quantity and category not given are taken from the item memory. With
        an item_id that exists already, this is an update of that item (a
        phone may send the same add twice). With the id of a deleted item it
        does nothing and returns None.
        """
        self.get_list(list_id, user_id)
        name = _clean_name(name)
        ts = changed_at or now_ms()
        if item_id is not None:
            if item_id in self.data["deleted"][list_id]:
                return None
            if self._find(list_id, item_id) is not None:
                fields: dict[str, Any] = {"name": name, "done": done}
                if quantity is not None:
                    fields["quantity"] = quantity
                if category is not None:
                    fields["category"] = category
                if note is not None:
                    fields["note"] = note
                if important is not None:
                    fields["important"] = important
                return self.update_item(list_id, item_id, fields, changed_at=ts, user_id=user_id)
        memory = self.data["memory"].get(memory_key(name), {})
        item = {
            "id": item_id or new_id(),
            "name": name,
            "quantity": quantity if quantity is not None else memory.get("quantity", ""),
            "category": category if category is not None else memory.get("category"),
            "done": False,
            "done_at": None,
            "note": (note or "").strip(),
            "important": bool(important),
            "added": ts,
            "added_by": added_by,  # the name of the user who added it, if known
            "ts": dict.fromkeys(ITEM_FIELDS, ts),
        }
        self.data["items"][list_id].append(item)
        if done:
            self._set_done(item, True, ts)
        self._remember(item)
        self._changed(list_id, item)
        return item

    @callback
    def import_items(
        self,
        list_id: str,
        items: list[dict[str, Any]],
        *,
        user_id: str | None = None,
        added_by: str | None = None,
    ) -> dict[str, int]:
        """Import items from another to-do list: [{"name", "quantity", "done"}].

        Open items are added, unless the list has an open item of that name. Done ones are only
        remembered for the suggestions. Returns the counts: added, skipped, remembered.
        """
        self.get_list(list_id, user_id)
        have = {memory_key(i["name"]) for i in self.data["items"][list_id] if not i["done"]}
        counts = {"added": 0, "skipped": 0, "remembered": 0}
        for entry in items:
            name = " ".join(str(entry.get("name") or "").split())
            if not name:
                continue
            key = memory_key(name)
            if entry.get("done"):
                if key not in self.data["memory"]:
                    self.data["memory"][key] = {
                        "name": name,
                        "quantity": "",
                        "count": 0,
                        "last_bought": None,
                    }
                    self._notify("memory", key)
                    counts["remembered"] += 1
                continue
            if key in have:
                counts["skipped"] += 1
                continue
            quantity = str(entry.get("quantity") or "").strip()
            self.add_item(
                list_id,
                name,
                quantity=quantity if 0 < len(quantity) <= 50 else None,
                user_id=user_id,
                added_by=added_by,
            )
            have.add(key)
            counts["added"] += 1
        return counts

    @callback
    def update_item(
        self,
        list_id: str,
        item_id: str,
        fields: dict[str, Any],
        *,
        changed_at: int | None = None,
        user_id: str | None = None,
    ) -> dict[str, Any] | None:
        """Change fields of an item (name, quantity, category, done, note, important).

        A field whose stored change is newer than changed_at stays. Returns
        the item, or None if it was deleted.
        """
        self.get_list(list_id, user_id)
        if unknown := set(fields) - set(ITEM_FIELDS):
            raise BasketError("invalid", f"Unknown fields: {', '.join(sorted(unknown))}")
        item = self._find(list_id, item_id)
        if item is None:
            if item_id in self.data["deleted"][list_id]:
                return None
            raise BasketError("not_found", f"No item {item_id}")
        ts = changed_at or now_ms()
        changed = False
        for field, value in fields.items():
            if field == "name":
                value = _clean_name(value)
            elif field in ("done", "important"):
                value = bool(value)
            elif field in ("quantity", "note"):
                value = "" if value is None else str(value).strip()
            if ts < item["ts"].get(field, 0) or item.get(field) == value:
                continue
            if field == "done":
                self._set_done(item, value, ts)
            else:
                item[field] = value
                item["ts"][field] = ts
            changed = True
        if changed:
            self._remember(item)
            self._changed(list_id, item)
        return item

    @callback
    def delete_items(
        self, list_id: str, item_ids: list[str], *, user_id: str | None = None
    ) -> None:
        """Delete items. Unknown ids are ignored."""
        self.get_list(list_id, user_id)
        ids = set(item_ids)
        items = self.data["items"][list_id]
        kept = [item for item in items if item["id"] not in ids]
        if len(kept) == len(items):
            return
        ts = now_ms()
        trash = self._trash.setdefault(list_id, {})
        for gone in [i for i, (t, _, _) in trash.items() if t < ts - RESTORE_SECONDS * 1000]:
            del trash[gone]
        for index, item in enumerate(items):
            if item["id"] in ids:
                trash[item["id"]] = (ts, index, item)
        self.data["items"][list_id] = kept
        deleted = self.data["deleted"][list_id]
        for item_id in ids:
            deleted[item_id] = ts
        limit = ts - TOMBSTONE_DAYS * 86_400_000
        for item_id in [i for i, t in deleted.items() if t < limit]:
            del deleted[item_id]
        self._changed(list_id)

    @callback
    def restore_items(
        self, list_id: str, item_ids: list[str], *, user_id: str | None = None
    ) -> list[dict[str, Any]]:
        """Bring deleted items back to their place (undo). Returns the items brought back.

        Only items deleted in the last hour since Home Assistant started can come back.
        """
        self.get_list(list_id, user_id)
        trash = self._trash.get(list_id, {})
        items = self.data["items"][list_id]
        back = sorted(
            (trash.pop(i) for i in dict.fromkeys(item_ids) if i in trash), key=lambda e: e[1]
        )
        if not back:
            raise BasketError("not_found", "These items cannot be brought back")
        for _, index, item in back:
            if self._find(list_id, item["id"]) is None:
                items.insert(min(index, len(items)), item)
            self.data["deleted"][list_id].pop(item["id"], None)
        self._changed(list_id)
        return [item for _, _, item in back]

    @callback
    def move_item(
        self,
        list_id: str,
        item_id: str,
        previous_id: str | None,
        *,
        user_id: str | None = None,
    ) -> None:
        """Move an item after previous_id, or to the top if that is None."""
        items = self.items(list_id, user_id)
        index = {item["id"]: i for i, item in enumerate(items)}
        if item_id not in index or (previous_id is not None and previous_id not in index):
            raise BasketError("not_found", "No such item")
        if item_id == previous_id:
            return
        item = items.pop(index[item_id])
        dest = 0
        if previous_id is not None:
            dest = next(i for i, it in enumerate(items) if it["id"] == previous_id) + 1
        items.insert(dest, item)
        self._changed(list_id)

    def _set_done(self, item: dict[str, Any], done: bool, ts: int) -> None:
        item["done"] = done
        item["done_at"] = ts if done else None
        item["ts"]["done"] = ts
        if done:
            entry = self.data["memory"].setdefault(memory_key(item["name"]), {})
            entry["count"] = entry.get("count", 0) + 1
            entry["last_bought"] = ts

    def _remember(self, item: dict[str, Any]) -> None:
        """Remember the item's name, quantity and category for next time."""
        entry = self.data["memory"].setdefault(memory_key(item["name"]), {})
        entry["name"] = item["name"]
        entry["quantity"] = item["quantity"]
        if item["category"] is not None:
            entry["category"] = item["category"]
        entry.setdefault("count", 0)
        entry.setdefault("last_bought", None)


def _empty() -> dict[str, Any]:
    return {"lists": [], "items": {}, "deleted": {}, "categories": [], "memory": {}}


def _visible(lst: dict[str, Any], user_id: str | None) -> bool:
    return user_id is None or not lst["private"] or lst["owner"] == user_id
