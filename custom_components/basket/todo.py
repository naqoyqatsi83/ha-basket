"""One to-do entity per Basket list.

The entity shows the list to Home Assistant's to-do page, voice assistants
and automations. Changes made there go into the same store as changes from
the Basket app. The item's quantity is shown as the to-do description.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntity,
    TodoListEntityFeature,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import BasketConfigEntry
from .store import BasketError, BasketStore


async def async_setup_entry(
    hass: HomeAssistant,
    entry: BasketConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add an entity for every list, and for lists created later."""
    store = entry.runtime_data
    known: set[str] = set()

    @callback
    def add_new(kind: str = "list", _key: str | None = None) -> None:
        if kind != "list":
            return
        new = [lst for lst in store.lists if lst["id"] not in known]
        known.update(lst["id"] for lst in new)
        if new:
            async_add_entities(BasketTodoList(store, lst["id"]) for lst in new)

    add_new()
    entry.async_on_unload(store.async_add_listener(add_new))


def _to_todo_item(item: dict[str, Any]) -> TodoItem:
    return TodoItem(
        uid=item["id"],
        summary=item["name"],
        status=TodoItemStatus.COMPLETED if item["done"] else TodoItemStatus.NEEDS_ACTION,
        description=item["quantity"] or None,
        completed=(
            datetime.fromtimestamp(item["done_at"] / 1000, UTC) if item["done_at"] else None
        ),
    )


class BasketTodoList(TodoListEntity):
    """A Basket list as a to-do entity."""

    _attr_should_poll = False
    _attr_icon = "mdi:basket-outline"
    _attr_supported_features = (
        TodoListEntityFeature.CREATE_TODO_ITEM
        | TodoListEntityFeature.DELETE_TODO_ITEM
        | TodoListEntityFeature.UPDATE_TODO_ITEM
        | TodoListEntityFeature.MOVE_TODO_ITEM
        | TodoListEntityFeature.SET_DESCRIPTION_ON_ITEM
    )

    def __init__(self, store: BasketStore, list_id: str) -> None:
        self._store = store
        self._list_id = list_id
        self._attr_unique_id = list_id
        self._refresh()

    def _refresh(self) -> None:
        lst = self._store.get_list(self._list_id)
        self._attr_name = lst["name"]
        self._attr_todo_items = [_to_todo_item(item) for item in self._store.items(self._list_id)]

    async def async_added_to_hass(self) -> None:
        """Follow changes of the list."""
        await super().async_added_to_hass()
        self.async_on_remove(self._store.async_add_listener(self._on_change))

    @callback
    def _on_change(self, kind: str, list_id: str | None) -> None:
        if kind != "list" or list_id != self._list_id:
            return
        if not any(lst["id"] == list_id for lst in self._store.lists):
            # The list was deleted: remove the entity and its registry entry.
            self.hass.async_create_task(self._async_remove_deleted())
            return
        self._refresh()
        self.async_write_ha_state()

    async def _async_remove_deleted(self) -> None:
        if self.registry_entry is not None:
            er.async_get(self.hass).async_remove(self.entity_id)
        else:
            await self.async_remove()

    async def async_create_todo_item(self, item: TodoItem) -> None:
        """Add an item (from the to-do page, voice or an automation)."""
        with _errors():
            self._store.add_item(
                self._list_id,
                item.summary or "",
                quantity=item.description,
                done=item.status == TodoItemStatus.COMPLETED,
            )

    async def async_update_todo_item(self, item: TodoItem) -> None:
        """Change an item's name, quantity or status."""
        fields: dict[str, Any] = {}
        if item.summary is not None:
            fields["name"] = item.summary
        fields["quantity"] = item.description or ""
        if item.status is not None:
            fields["done"] = item.status == TodoItemStatus.COMPLETED
        with _errors():
            self._store.update_item(self._list_id, item.uid or "", fields)

    async def async_delete_todo_items(self, uids: list[str]) -> None:
        """Delete items."""
        with _errors():
            self._store.delete_items(self._list_id, uids)

    async def async_move_todo_item(self, uid: str, previous_uid: str | None = None) -> None:
        """Move an item after another one."""
        with _errors():
            self._store.move_item(self._list_id, uid, previous_uid)


class _errors:
    """Turn a BasketError into an error Home Assistant shows to the user."""

    def __enter__(self) -> None:
        return None

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if isinstance(exc, BasketError):
            raise HomeAssistantError(str(exc)) from exc
