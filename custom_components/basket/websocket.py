"""Websocket commands under basket/... for the Basket app and card.

Every command acts as the logged-in user: private lists of other users are
not visible. Item changes may carry changed_at (milliseconds since the epoch,
the time the change was made on the phone) and a client-made item id, so a
phone can replay its offline queue safely.
"""

from __future__ import annotations

from collections.abc import Callable
from functools import wraps
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
import voluptuous as vol

from .const import DOMAIN
from .store import BasketError, BasketStore

ItemDict = dict[str, Any]


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the commands."""
    for command in (ws_lists, ws_subscribe, ws_add, ws_update, ws_tick, ws_delete):
        websocket_api.async_register_command(hass, command)


def _store(hass: HomeAssistant) -> BasketStore:
    if not (entries := hass.config_entries.async_loaded_entries(DOMAIN)):
        raise BasketError("not_loaded", "Basket is not set up")
    return entries[0].runtime_data


def _handle_errors(
    func: Callable[[HomeAssistant, websocket_api.ActiveConnection, dict[str, Any]], None],
) -> Callable[[HomeAssistant, websocket_api.ActiveConnection, dict[str, Any]], None]:
    @wraps(func)
    def wrapper(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
    ) -> None:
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
        "mine": lst["owner"] is not None and lst["owner"] == user_id,
    }


def _item_info(item: ItemDict) -> ItemDict:
    return {key: item[key] for key in ("id", "name", "quantity", "category", "done", "done_at")}


def _snapshot(store: BasketStore, user_id: str | None) -> dict[str, Any]:
    lists = store.visible_lists(user_id)
    return {
        "lists": [_list_info(lst, user_id) for lst in lists],
        "items": {lst["id"]: [_item_info(i) for i in store.items(lst["id"])] for lst in lists},
        "categories": store.data["categories"],
    }


@websocket_api.websocket_command({vol.Required("type"): "basket/lists"})
@_handle_errors
def ws_lists(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return all lists the user sees, with their items."""
    connection.send_result(msg["id"], _snapshot(_store(hass), connection.user.id))


@websocket_api.websocket_command({vol.Required("type"): "basket/subscribe"})
@_handle_errors
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Send the full state now and the changed list after every change.

    Events: {"lists": [...], "items": {...}, "categories": [...]} first, then
    {"list": {...}, "items": [...]} for each change of a visible list.
    """
    store = _store(hass)
    user_id = connection.user.id

    @callback
    def changed(list_id: str) -> None:
        try:
            lst = store.get_list(list_id, user_id)
        except BasketError:
            return
        connection.send_message(
            websocket_api.event_message(
                msg["id"],
                {
                    "list": _list_info(lst, user_id),
                    "items": [_item_info(i) for i in store.items(list_id)],
                },
            )
        )

    connection.subscriptions[msg["id"]] = store.async_add_listener(changed)
    connection.send_result(msg["id"])
    connection.send_message(websocket_api.event_message(msg["id"], _snapshot(store, user_id)))


_CHANGE = {
    vol.Required("list_id"): str,
    vol.Optional("changed_at"): vol.All(int, vol.Range(min=1)),
}


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/item/add",
        **_CHANGE,
        vol.Required("name"): vol.All(str, vol.Length(min=1, max=200)),
        vol.Optional("item_id"): vol.All(str, vol.Length(min=8, max=64)),
        vol.Optional("quantity"): vol.All(str, vol.Length(max=50)),
        vol.Optional("category"): vol.Any(None, str),
        vol.Optional("done", default=False): bool,
    }
)
@_handle_errors
def ws_add(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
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
    )
    connection.send_result(msg["id"], {"item": item and _item_info(item)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "basket/item/update",
        **_CHANGE,
        vol.Required("item_id"): str,
        vol.Optional("name"): vol.All(str, vol.Length(min=1, max=200)),
        vol.Optional("quantity"): vol.All(str, vol.Length(max=50)),
        vol.Optional("category"): vol.Any(None, str),
        vol.Optional("done"): bool,
    }
)
@_handle_errors
def ws_update(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Change fields of an item. Returns {"item": ...} or {"item": null}."""
    fields = {k: msg[k] for k in ("name", "quantity", "category", "done") if k in msg}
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
def ws_tick(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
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
    }
)
@_handle_errors
def ws_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Delete items."""
    _store(hass).delete_items(msg["list_id"], msg["item_ids"], user_id=connection.user.id)
    connection.send_result(msg["id"])
