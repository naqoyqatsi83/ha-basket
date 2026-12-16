# Changelog

All notable changes to this project are documented here, in the form of
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.2.3rc2] - 2026-12-16

A release candidate, to test from HACS (beta versions).

### Fixed

- No swipe to another list while a name is being typed, or when the swipe starts on the section or amount buttons
  under the field: the name would have gone to the other list.
- With a mouse (where the tabs wrap onto more lines) the `+` button stays beside the tabs, as before; there is no
  lists button and no *Swipe between lists*. A card that shows one list has no *Swipe between lists* either.
- The open list's tab also scrolls into view when the card was first drawn in a hidden view (#10).

## [0.2.3rc1] - 2026-12-16

A release candidate, to test from HACS (beta versions).

### Added

- On a phone, a button beside the list tabs shows the number of lists and opens all of them, with *New list* and
  *Order of lists*. The tab row fades out where it goes on, and the open list's tab scrolls into view.
- *Swipe between lists* (list menu, on each phone): swipe sideways anywhere to go to the next or previous list.
  Dots under the tabs show where you are; `+` beside the tabs makes a new list.

## [0.2.2] - 2026-12-16

### Changed

- The amount, when adding an item and in the item editor, takes a number only (digits and one decimal comma or
  dot); the unit comes from its buttons. Older items keep a free text amount (such as "6x 1.5 l") until it is
  changed (#8).

### Fixed

- On a phone, "New list" is a fixed + button beside the list tabs. It was the last tab, off the screen when there
  were a few lists (#9).

## [0.2.1] - 2026-12-15

### Fixed

- The amount can be typed while adding an item, not only changed with - and + (#7).

## [0.2.0] - 2026-12-14

### Added

- Links on items (a web address, such as the product in an online shop): set while adding (*Add link*) or in the
  item editor, opened from a button on the row. A link belongs to the item name in the memory, like the picture,
  and waits in the offline queue. Only http and https addresses are accepted (`https://` is added when typed
  without). Websocket command `basket/link/set`.
- A note on an item, shown under its name, and an *Important* mark (red, first in its section). Both can be set
  while adding (*Add note*, *Important*) or in the item editor. Item fields `note` and `important` in
  `basket/item/add` and `basket/item/update`; Home Assistant's to-do page does not show them.
- Undo: ticking, deleting an item and emptying the basket show a message with *Undo*. Deleted items can be
  brought back for an hour (`basket/item/restore`); the undo also works offline.
- The shop app keeps the screen on while it is shown (`...` > *Screen on* turns it off on that phone).

## [0.1.0] - 2026-12-13

The first release.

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

- The shop app at `<Home Assistant>/basket-app`: the Basket UI as an installable web app (PWA). Logs in with
  Home Assistant's login page (tokens kept on the phone, renewed by themselves), opens without a connection with
  the last state, keeps ticks, new items and item changes in a queue on the phone and sends them in order when
  the connection is back. A line on top shows *offline* and the number of waiting changes. A service worker keeps
  the app's files and loads a new version of Basket at the next start. No library: a small websocket client of
  its own.
- Dates: items added before today show their age on the row (*3 d*, *2 wk*); the item editor says when and by
  whom an item was added and when it last changed; the list sheet shows when the list was created and last
  changed. The integration stores the name of the user who adds an item and a list's last change.
- *Order of lists* in the list menu: move lists up and down (websocket command `basket/list/order`). A private
  list of someone else keeps its place.
- *A to Z* in the list menu: items within each section in alphabetical order, set per list for everyone
  (`basket/list/update` with `sort`: `added` or `name`). Off by default: items keep the order they were added.
- Pictures of items (#5): added in the item editor (camera or gallery), made smaller on the phone (1024 px,
  JPEG), shown small on the row and large on a tap. A picture belongs to the item name (the memory), so it comes
  back with the item. Stored in `.storage/basket_images/`, served to logged-in users only
  (`POST /api/basket/image?name=...`, `GET /api/basket/image/<id>`, websocket `basket/image/delete`); deleted
  with the memory entry. The shop app keeps the pictures of the items on its lists, for the shop without signal.
  A new item can get its picture while it is typed (*Add picture* under the field); it is sent with the item.
- The basket (ticked items) is open by default; closing it is remembered on the device.
- Emptying the basket asks first: *Empty the basket? 3 ticked items leave the list.*
- *Snow* in the list menu: snowflakes (mostly small ones) fall over Basket. Off by default, remembered on the device; still flakes when
  the device asks for reduced motion.
- *Shop app (offline)* in the list menu of the card and the sidebar page: the app's address (Home Assistant's
  external URL, or this one) with a QR code and an *Open* button. The QR code is made in the browser (no library).
- The card and the sidebar page keep changes made while Home Assistant's connection is down and send them when
  it is back, with the same status line.

- Section order per list: *Sections* > *Own order for this list* (another shop). Names, colors and new sections
  stay shared by all lists; switching it off goes back to the shared order (`basket/category/order` with
  `list_id`, `order: null` drops it).
- *Import* in the list menu: copies the open items of another to-do list of Home Assistant (such as the built-in
  shopping list) into a Basket list; items already there are skipped, ticked ones become suggestions, the other
  list is not changed (websocket `basket/import/sources`, `basket/import`, using the `todo.get_items` action).

### Changed

- Repository set up: README with the design, CLAUDE.md with requirements and plan.
- Texts are in one UTF-8 file per language (`frontend/translations/`) with real plural forms (*1 change*,
  *2 changes*; Slovak *1 zmena, 2 zmeny, 5 zmien*). New languages: Czech, Chinese (simplified), Dutch, French,
  German, Italian, Polish, Portuguese, Spanish and Ukrainian, also for the setup dialog. Dates, decimal marks and
  A to Z follow the language; typed words for pieces (`Stk`, `szt`, `pz`...) are understood.
- The shop app uses the language of the Home Assistant profile, like the sidebar page (before: the phone's);
  it changes when the profile's language changes and is kept for starting offline.
- The sidebar title follows Home Assistant's language (*Einkaufskorb* in German), or an own title set in the
  options.

### Fixed

- A click on the page was sometimes lost while the add field had the focus: the sections under the field hid
  while the mouse button was still down, so the page moved under the pointer (#6).
- Clicks on *A to Z* (and other buttons) were sometimes lost: changes to a list showed only when the server
  answered, and every answer redrew the page even when nothing changed. List changes now show at once, and only
  parts that changed are redrawn (#6).
- Emptying the basket and *Delete* in the item editor failed with an error: the delete command refused the
  change time the UI sends with every item change (#3). The demo's fake Home Assistant now refuses unknown fields
  like the integration, and a test keeps both lists of fields equal.
- With a mouse, the sections under the field (and the list tabs on a narrow card) could not be scrolled to the
  end. They wrap onto more lines with a mouse and in the wide layout; on touch screens they stay one row to swipe
  (#4).

- On phones with on-screen navigation, the buttons at the bottom of a sheet (*Delete list*, *Cancel*, *Save*)
  were under the navigation bar. Sheets and messages now keep above it (#2).

- `+` next to an empty field did nothing; it now starts a new item: the cursor goes into the field and the section
  and quantity rows open (#1). The section and quantity rows show whenever the field has the focus.
- All frontend files load with the version of the installed integration, so a browser cannot mix an old cached
  file with a new one after an update.

[Unreleased]: https://github.com/naqoyqatsi83/ha-basket/compare/v0.2.3rc2...HEAD
[0.2.3rc2]: https://github.com/naqoyqatsi83/ha-basket/compare/v0.2.3rc1...v0.2.3rc2
[0.2.3rc1]: https://github.com/naqoyqatsi83/ha-basket/compare/v0.2.2...v0.2.3rc1
[0.2.2]: https://github.com/naqoyqatsi83/ha-basket/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/naqoyqatsi83/ha-basket/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/naqoyqatsi83/ha-basket/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/naqoyqatsi83/ha-basket/releases/tag/v0.1.0
