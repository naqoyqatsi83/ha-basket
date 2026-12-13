# Changelog

All notable changes to this project are documented here, in the form of
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Integration skeleton: config flow (names the first list), storage of lists, items and the item memory, one
  to-do entity per list (add, tick, rename, delete and move from Home Assistant's to-do page, voice and
  automations), websocket commands `basket/lists`, `basket/subscribe`, `basket/item/add`, `basket/item/update`,
  `basket/item/tick`, `basket/item/delete`. Changes carry a time stamp and an optional item id made on the phone,
  so an offline queue can be replayed safely (last write wins per field, deleted items stay deleted).
- Tests with pytest-homeassistant-custom-component, ruff, `tests/run.sh` and CI.
- Dashboard card `custom:basket-card`, loaded by the integration (no resource to add): list tabs, items grouped
  by section in shop order, suggestions from history while typing, often bought items, quantities typed with the
  name (`milk 2 l`), ticked items in a basket until cleared, item editor, sections (order, rename, add, delete),
  new / rename / private / delete list. English and Slovak.
- Websocket commands for lists (`basket/list/create`, `update`, `delete`), sections (`basket/category/add`,
  `delete`, `order`) and `basket/memory/forget`; `basket/subscribe` also sends sections, the item memory and
  removed lists. Default sections on a new install.
- Adding an item: its section (one scrollable row, "Other" first) and its quantity (`-` / `+`, unit pcs, kg, g,
  l) under the field, filled in from the memory; a suggestion fills them instead of adding at once. The item
  editor has the same quantity buttons. Quantities are stored as text (`2 pcs`, `0.5 kg`); pcs shows as `ks` in
  Slovak.
- Sidebar page *Basket* (like the to-do lists), on by default, can be turned off in the integration's options.
  On wide screens (the page or a big card) the lists are a column on the left.
- Demo page with made-up data and a fake hass, card tests in headless Chromium, README with screenshots.

### Fixed

- `+` next to an empty field did nothing; it now starts a new item: the cursor goes into the field and the section
  and quantity rows open (#1). The section and quantity rows show whenever the field has the focus.
- All frontend files load with the version of the installed integration, so a browser cannot mix an old cached
  file with a new one after an update.

### Changed

- Repository set up: README with the design, CLAUDE.md with requirements and plan.
