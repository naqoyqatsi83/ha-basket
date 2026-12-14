"""Websocket commands under basket/... for the Basket app and card.

Every command acts as the logged-in user: private lists of other users are
not visible. Item changes may carry changed_at (milliseconds since the epoch,
the time the change was made on the phone) and a client-made item id, so a
phone can replay its offline queue safely.

basket/subscribe sends events:
  {"lists", "items", "categories", "memory"}  the full state, first
  {"list": {...}, "items": [...]}              a list or its items changed
  {"removed": list_id}                         a list is gone or now hidden
  {"categories": [...]}                        categories or their order
  {"order": [list ids]}                        the order of the lists
  {"memory": {key: entry or null}}             one remembered item name (its
                                               picture id in "image", see images.py,
                                               and a web address in "link")
"""

from __future__ import annotations

from collections.abc import Callable
from functools import wraps
import re
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
import voluptuous as vol

from . import images
from .const import DOMAIN
from .store import ITEM_FIELDS, SORTS, BasketError, BasketStore

type Msg = dict[str, Any]
type Handler = Callable[[HomeAssistant, websocket_api.ActiveConnection, Msg], None]


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the commands."""
    for command in (
        ws_lists,
        ws_subscribe,
        ws_list_create,
        ws_list_update,
        ws_list_delete,
        ws_add,
        ws_update,
        ws_tick,
        ws_delete,
        ws_restore,
        ws_category_add,
        ws_category_delete,
        ws_category_order,
        ws_list_order,
        ws_forget,
        ws_image_delete,
        ws_link_set,
        ws_import_sources,
        ws_import,
    ):
        websocket_api.async_register_command(hass, command)


def _store(hass: HomeAssistant) -> BasketStore:
    if not (entries := hass.config_entries.async_loaded_entries(DOMAIN)):
        raise BasketError("not_loaded", "Basket is not set up")
    return entries[0].runtime_data


def _handle_errors(func: Handler) -> Handler:
    @wraps(func)
    def wrapper(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
        try:
            func(hass, connection, msg)
        except BasketError as err:
            connection.send_error(msg["id"], err.code, str(err))

    return wrapper


def _list_info(lst: dict[str, Any], user_id: str | None) -> dict[str, Any]:
    return {
        "id": lst["id"],
        "name": lst["name"],
        "private": lst["private"],
        "sort": lst.get("sort", "added"),
        "category_order": lst.get("category_order"),  # own order of sections, or None (shared)
        "mine": lst["owner"] is not None and lst["owner"] == user_id,
        "created": lst.get("created"),
        "changed": lst.get("changed") or lst.get("created"),
    }


def _item_info(item: dict[str, Any]) -> dict[str, Any]:
    info = {key: item[key] for key in ("id", "name", "quantity", "category", "done", "done_at")}
    info["note"] = item.get("note", "")
    info["important"] = item.get("important", False)
    info["added"] = item.get("added")
    info["added_by"] = item.get("added_by")
    info["changed"] = (
        max(item["ts"].values(), default=None) if item.get("ts") else item.get("added")
    )
    return info


def _snapshot(store: BasketStore, user_id: str | None) -> dict[str, Any]:
    lists = store.visible_lists(user_id)
    return {
        "lists": [_list_info(lst, user_id) for lst in lists],
        "items": {lst["id"]: [_item_info(i) for i in store.items(lst["id"])] for lst in lists},
        "categories": store.categories,
        "memory": store.data["memory"],
    }


@websocket_api.websocket_command({vol.Required("type"): "basket/lists"})
@_handle_errors
def ws_lists(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
    """Return the full state the user sees (as the first subscribe event)."""
    connection.send_result(msg["id"], _snapshot(_store(hass), connection.user.id))


@websocket_api.websocket_command({vol.Required("type"): "basket/subscribe"})
@_handle_errors
def ws_subscribe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
    """Send the full state now and every change after it."""
    store = _store(hass)
    user_id = connection.user.id

    def send(event: dict[str, Any]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], event))

    @callback
    def changed(kind: str, key: str | None) -> None:
        if kind == "categories":
            send({"categories": store.categories})
        elif kind == "lists":
            send({"order": [lst["id"] for lst in store.visible_lists(user_id)]})
        elif kind == "memory" and key is not None:
            send({"memory": {key: store.data["memory"].get(key)}})
        elif kind == "list" and key is not None:
            try:
                lst = store.get_list(key, user_id)
            except BasketError:
                send({"removed": key})
                return
            send(
                {
                    "list": _list_info(lst, user_id),
                    "items": [_item_info(i) for i in store.items(key)],
                }
            )

    connection.subscriptions[msg["id"]] = store.async_add_listener(changed)
    connection.send_result(msg["id"])
    send(_snapshot(store, user_id))


_NAME = vol.All(str, vol.Length(min=1, max=100))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/list/create",
        vol.Required("name"): _NAME,
        vol.Optional("private", default=False): bool,
    }
)
@_handle_errors
def ws_list_create(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """Create a list owned by the user. Returns {"list": ...}."""
    user_id = connection.user.id
    lst = _store(hass).create_list(msg["name"], owner=user_id, private=msg["private"])
    connection.send_result(msg["id"], {"list": _list_info(lst, user_id)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/list/update",
        vol.Required("list_id"): str,
        vol.Optional("name"): _NAME,
        vol.Optional("private"): bool,
        vol.Optional("sort"): vol.In(SORTS),
    }
)
@_handle_errors
def ws_list_update(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """Rename a list, set its item order, or make it private or shared (owner only)."""
    user_id = connection.user.id
    lst = _store(hass).update_list(
        msg["list_id"],
        name=msg.get("name"),
        private=msg.get("private"),
        sort=msg.get("sort"),
        user_id=user_id,
    )
    connection.send_result(msg["id"], {"list": _list_info(lst, user_id)})


@websocket_api.websocket_command(
    {vol.Required("type"): "basket/list/delete", vol.Required("list_id"): str}
)
@_handle_errors
def ws_list_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """Delete a list with its items."""
    _store(hass).delete_list(msg["list_id"], user_id=connection.user.id)
    connection.send_result(msg["id"])


_CHANGE = {
    vol.Required("list_id"): str,
    vol.Optional("changed_at"): vol.All(int, vol.Range(min=1)),
}
_ITEM_NAME = vol.All(str, vol.Length(min=1, max=200))
_QUANTITY = vol.All(str, vol.Length(max=50))
_NOTE = vol.All(str, vol.Length(max=500))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/item/add",
        **_CHANGE,
        vol.Required("name"): _ITEM_NAME,
        vol.Optional("item_id"): vol.All(str, vol.Length(min=8, max=64)),
        vol.Optional("quantity"): _QUANTITY,
        vol.Optional("category"): vol.Any(None, str),
        vol.Optional("done", default=False): bool,
        vol.Optional("note"): _NOTE,
        vol.Optional("important"): bool,
    }
)
@_handle_errors
def ws_add(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
    """Add an item. Returns {"item": ...}, or {"item": null} if it was deleted."""
    item = _store(hass).add_item(
        msg["list_id"],
        msg["name"],
        quantity=msg.get("quantity"),
        category=msg.get("category"),
        done=msg["done"],
        item_id=msg.get("item_id"),
        changed_at=msg.get("changed_at"),
        user_id=connection.user.id,
        added_by=connection.user.name,
        note=msg.get("note"),
        important=msg.get("important"),
    )
    connection.send_result(msg["id"], {"item": item and _item_info(item)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/item/update",
        **_CHANGE,
        vol.Required("item_id"): str,
        vol.Optional("name"): _ITEM_NAME,
        vol.Optional("quantity"): _QUANTITY,
        vol.Optional("category"): vol.Any(None, str),
        vol.Optional("done"): bool,
        vol.Optional("note"): _NOTE,
        vol.Optional("important"): bool,
    }
)
@_handle_errors
def ws_update(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
    """Change fields of an item. Returns {"item": ...} or {"item": null}."""
    fields = {k: msg[k] for k in ITEM_FIELDS if k in msg}
    item = _store(hass).update_item(
        msg["list_id"],
        msg["item_id"],
        fields,
        changed_at=msg.get("changed_at"),
        user_id=connection.user.id,
    )
    connection.send_result(msg["id"], {"item": item and _item_info(item)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/item/tick",
        **_CHANGE,
        vol.Required("item_id"): str,
        vol.Optional("done", default=True): bool,
    }
)
@_handle_errors
def ws_tick(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
    """Tick an item off (or back on with done: false)."""
    item = _store(hass).update_item(
        msg["list_id"],
        msg["item_id"],
        {"done": msg["done"]},
        changed_at=msg.get("changed_at"),
        user_id=connection.user.id,
    )
    connection.send_result(msg["id"], {"item": item and _item_info(item)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/item/delete",
        vol.Required("list_id"): str,
        vol.Required("item_ids"): [str],
        # sent with every item change; a delete always wins, so it is not used
        vol.Optional("changed_at"): vol.All(int, vol.Range(min=1)),
    }
)
@_handle_errors
def ws_delete(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
    """Delete items."""
    _store(hass).delete_items(msg["list_id"], msg["item_ids"], user_id=connection.user.id)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/item/restore",
        vol.Required("list_id"): str,
        vol.Required("item_ids"): [str],
        vol.Optional("changed_at"): vol.All(int, vol.Range(min=1)),
    }
)
@_handle_errors
def ws_restore(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
    """Bring deleted items back (undo of a delete, within an hour)."""
    items = _store(hass).restore_items(msg["list_id"], msg["item_ids"], user_id=connection.user.id)
    connection.send_result(msg["id"], {"items": [_item_info(i) for i in items]})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/category/add",
        vol.Required("name"): vol.All(str, vol.Length(min=1, max=60)),
        vol.Optional("category_id"): vol.All(str, vol.Length(min=1, max=64)),
    }
)
@_handle_errors
def ws_category_add(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """Add a category, or rename one with category_id."""
    cat = _store(hass).add_category(msg["name"], msg.get("category_id"))
    connection.send_result(msg["id"], {"category": cat})


@websocket_api.websocket_command(
    {vol.Required("type"): "basket/category/delete", vol.Required("category_id"): str}
)
@_handle_errors
def ws_category_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """Delete a category."""
    _store(hass).delete_category(msg["category_id"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): "basket/list/order", vol.Required("order"): [str]}
)
@_handle_errors
def ws_list_order(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """Set the order of the lists (of those the user sees)."""
    _store(hass).order_lists(msg["order"], user_id=connection.user.id)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/category/order",
        vol.Required("order"): vol.Any(None, [str]),
        vol.Optional("list_id"): str,
    }
)
@_handle_errors
def ws_category_order(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """Set the shop order of the categories: the shared one, or a list's own (None: none)."""
    _store(hass).order_categories(
        msg["order"], list_id=msg.get("list_id"), user_id=connection.user.id
    )
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): "basket/memory/forget", vol.Required("name"): str}
)
@_handle_errors
def ws_forget(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
    """Remove a name from the suggestions (and its picture)."""
    image_id = _store(hass).forget(msg["name"])
    hass.async_create_task(images.async_delete(hass, image_id))
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): "basket/image/delete", vol.Required("name"): _ITEM_NAME}
)
@_handle_errors
def ws_image_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """Remove the picture of an item name (pictures are added by HTTP, see images.py)."""
    image_id = _store(hass).set_image(msg["name"], None)
    hass.async_create_task(images.async_delete(hass, image_id))
    connection.send_result(msg["id"])


def _web_url(value: Any) -> str:
    """A web address (http or https), or "" (no link)."""
    url = vol.All(str, vol.Length(max=2000))(value).strip()
    if url and not re.match(r"https?://[^\s/?#]+", url, re.IGNORECASE):
        raise vol.Invalid("a link must start with http:// or https://")
    if any(c.isspace() for c in url):
        raise vol.Invalid("a link has no spaces")
    return url


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/link/set",
        vol.Required("name"): _ITEM_NAME,
        vol.Required("url"): vol.Any(None, _web_url),
    }
)
@_handle_errors
def ws_link_set(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg) -> None:
    """Put a link on an item name ("" or None removes it)."""
    _store(hass).set_link(msg["name"], msg["url"])
    connection.send_result(msg["id"])


# import from another to-do list (Home Assistant's shopping list or any to-do entity)


@websocket_api.websocket_command({vol.Required("type"): "basket/import/sources"})
@_handle_errors
def ws_import_sources(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """The to-do lists that can be imported (not Basket's own), with their open items."""
    registry = er.async_get(hass)
    sources = []
    for state in hass.states.async_all("todo"):
        entry = registry.async_get(state.entity_id)
        if entry is not None and entry.platform == DOMAIN:
            continue
        sources.append(
            {
                "entity_id": state.entity_id,
                "name": state.name,
                "open": int(state.state) if state.state.isdigit() else None,
            }
        )
    sources.sort(key=lambda s: (s["entity_id"] != "todo.shopping_list", s["name"].casefold()))
    connection.send_result(msg["id"], {"sources": sources})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/import",
        vol.Required("list_id"): str,
        vol.Required("entity_id"): vol.All(str, vol.Match(r"^todo\.\w+$")),
    }
)
@websocket_api.async_response
async def ws_import(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: Msg
) -> None:
    """Copy the items of a to-do entity into a list. The other list is not changed."""
    entity_id = msg["entity_id"]
    entry = er.async_get(hass).async_get(entity_id)
    if entry is not None and entry.platform == DOMAIN:
        connection.send_error(msg["id"], "invalid", "That is a Basket list")
        return
    try:
        store = _store(hass)
        store.get_list(msg["list_id"], connection.user.id)
        response = await hass.services.async_call(
            "todo",
            "get_items",
            {"entity_id": entity_id, "status": ["needs_action", "completed"]},
            blocking=True,
            return_response=True,
        )
        items = (response or {}).get(entity_id, {}).get("items", [])
        counts = store.import_items(
            msg["list_id"],
            [
                {
                    "name": item.get("summary"),
                    "quantity": item.get("description"),
                    "done": item.get("status") == "completed",
                }
                for item in items
            ],
            user_id=connection.user.id,
            added_by=connection.user.name,
        )
    except BasketError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    except HomeAssistantError as err:
        connection.send_error(msg["id"], "import_failed", str(err))
        return
    connection.send_result(msg["id"], counts)
