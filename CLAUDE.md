# Basket

A shopping list for Home Assistant that works offline in the shop: a custom integration (Python) that provides the
lists as to-do entities and stores the extra data, a PWA (the shop app) and a dashboard card, all shipped as one HACS
integration. Meant for HACS; MIT licensed. `README.md` describes it for users.

Status (2026-12-13): steps 1 to 3 done (integration, card and sidebar page, shop app), step 4 done (import, section order per list; demo, README with
screenshots; all checks green). The repo is public since 2026-12-13 (the owner's decision). `main` = `dev` merged
for testing from HACS (custom repository; releases since v0.1.0). `.github/workflows/validate.yml` runs HACS validation
and hassfest; brand icon in `custom_components/basket/brand/` (source `docs/icon.svg`). Next: the owner's remarks,
step 5 done: v0.1.0 released on GitHub
(2026-12-13, tag on `main`, notes from the CHANGELOG section). v0.2.0 released 2026-12-14 (links, notes, important,
undo, screen on), after pre-releases v0.2.0rc1..rc4 tested by the owner from HACS (beta versions; the owner cannot
install a branch, so test builds are pre-releases `--prerelease`, folded into one CHANGELOG section at release).
v0.2.1 (2026-12-15) and v0.2.2 (2026-12-16) followed the same way. v0.2.3rc1 (lists button, swipe between lists) and
v0.2.3rc2 (review fixes, #10) are with the owner for a day or two of testing (2026-12-16); release v0.2.3 when
he says so.
Next releases the same way, each with the owner's OK.

## requirements (from the owner, 2026-12-13)

The owner used a commercial Android shopping-list app that added ads and asked for more money. Basket replaces it:
the same kind of functionality, but its own name, look and code; don't copy any existing app's name, texts, icons
or design.

1. **Several lists.** Shared with the household by default; a list can be **private** to its creator (hidden in
   Basket for others; HA has no per-user entity permissions, so this is not access control, and the README says
   so).
2. **Categories / aisles:** items grouped by shop section, in a per-list or per-shop order the user can change; the
   category of an item is remembered and reused.
3. **Suggestions from history:** typing offers known items with their last quantity and category; frequent items
   are quick to add.
4. **Shared live:** changes appear on the other phones at once (HA's websocket subscriptions).
5. **Offline in the shop (must):** the app opens without a connection and shows the last state; ticks and new items
   are queued and synced later. A Lovelace card alone can't do this: the HA companion app shows no dashboard
   offline. Hence the PWA.

## design (proposed; change it if building shows a better way, and say why here)

- **Integration** `custom_components/basket/`: config flow (no YAML), one `TodoListEntity` per list (so voice,
  automations and HA's to-do page work), storage with `homeassistant.helpers.storage.Store` (lists, items,
  categories and their order, item memory: name -> category, last quantity, count, last bought; list owner =
  HA user id, shared flag), websocket commands under `basket/...` (list, subscribe, add, update, tick, reorder,
  suggestions, create list, set private). Item changes made in HA's own to-do UI or by voice must land in the same
  store.
- **Shop app (PWA):** static files served by the integration (`hass.http.register_static_path` or
  `async_register_static_paths`), a manifest and a service worker. Auth with HA's own OAuth flow
  (`home-assistant-js-websocket` style: `/auth/authorize` + `/auth/token`, refresh token kept on the device); no
  long-lived tokens to paste. Kept on the device: the lists and the queue of changes (localStorage, see below); replay on reconnect, last write wins
  per field, a tick never lost. It must work under a sub-path and from outside the home through whatever external
  URL HA has.
- **Card:** the same UI code as a custom element on dashboards (uses the dashboard's `hass`, no own login).
- **Import:** one-time import from HA's built-in shopping list (`todo.shopping_list`) or any to-do entity.
- **Decided while building (step 1):** one config entry holds all lists (`single_config_entry`); the config flow
  only names the first list. The to-do description carries the item's quantity (free text, "2 l"). Every item
  field has its own change time (ms since the epoch, sent by the phone as `changed_at`); an older change of a
  field is ignored. The phone may make item ids itself, so a replayed add is not doubled. Deleted ids are kept 30
  days (tombstones), so a late replay cannot bring an item back. A tick adds to the item's count in the memory.
- **UI language (changed 2026-12-13, the owner's wish):** one UTF-8 JSON file per language in
  `frontend/translations/` (en, cs, de, es, fr, it, nl, pl, pt, sk, uk, zh-Hans; the owner does not want Russian),
  loaded by `basket-i18n.js` (`pickLanguage`: "de-AT" -> de, "zh-*" -> zh-Hans, else English), cached by the
  app's service worker. The shop app follows the HA profile language too: `frontend/subscribe_user_data` key
  `language` (`{value: {language}}`, sent at once and on changes), kept in localStorage for the next start;
  the phone's language before login or when the profile has none. Plural forms via `Intl.PluralRules` (`{"one": ..., "few": ..., "other": ...}`). Dates,
  decimal marks and A to Z follow the language (`_locale`, `_num`). Typed piece words of all languages are read
  as `pcs` (`PIECE_WORDS`). HA's own `translations/` (setup dialog) has the same languages.
  `tests/test_frontend.py` checks keys, placeholders and the language lists. The sidebar title is one for all
  users (HA shows a custom panel's title as it is): `titles.py` takes `sidebar_title` from the translation file
  of HA's language (`hass.config.language`); option `title` overrides it.
- Tests need Python 3.14.2+ (`uv venv -p 3.14 .venv`); `requirements_test.txt` pins
  pytest-homeassistant-custom-component to the newest release (HA 2026.10.4 at the time).
- **Card (step 2):** `frontend/basket-ui.js` holds the whole UI as the class `BasketView` (the PWA will extend
  it too); `basket-card.js` only connects it to the dashboard's `hass`. The integration serves `frontend/` at
  `/basket_files/` and loads the card with `add_extra_js_url` (`?v=` hash of the files). The view shows the server
  state plus a queue of pending changes (`applyOp`); a change leaves the queue when the server answers. Sheets are
  a modal `<dialog>` and messages a popover, so they stay on screen on long cards. Typed text in an open sheet
  survives re-renders. Section colors come from a fixed palette by position.
- **Sidebar page (owner's wish, 2026-12-13):** besides the card, Basket is a page in the sidebar like HA's to-do
  lists: `frontend/basket-panel.js` (`basket-panel`, same `BasketView`), registered with
  `panel_custom.async_register_panel` at `/basket` for all users; option `sidebar` (options flow, default on).
  `BasketView` adds the class `wide` from 700 px (panel 760 px): lists become a left column, the list title with its
  menu sits above the items. Width is measured on connect and by a ResizeObserver (which headless Chromium with
  virtual time does not fire).
- **Adding (owner's wish, 2026-12-13: section and quantity when adding, but less than Lister's full form):** a
  composer under the field while typing: section chips in one row ("Other" first) and `-` amount `+` with units
  pcs/kg/g/l (`parseQty`, `formatQty`, `stepQty`, `convertQty`). It follows the memory until the user picks
  (`catSet`, `qtySet`). Suggestions are inline and fill the composer; "often bought" chips still add at once.
  Quantity stays free text in the store (`2 pcs`, `0.5 kg`, or anything such as `6x 1.5 l`); the UI translates
  `pcs`. The amount fields (composer and editor) take a number only (`amountText`, owner's wish 2026-12-15, #8);
  free text can still come from older items, the to-do entity or voice. Buttons under the field keep the focus in it (mousedown preventDefault), so the phone keyboard stays.
- **Frontend loading:** `basket-card.js` and `basket-panel.js` import `basket-ui.js` (and it `basket-i18n.js`)
  with their own `?v=` by dynamic import (top-level await), so caches cannot mix versions. Because the module then
  finishes later, Home Assistant may create `basket-panel` and set `hass` before the element is defined;
  `connectedCallback` re-applies such own properties (`hass`, `narrow`, `panel`). Found in a real HA, not in the
  fake: test UI changes in a real HA too (`dev/README.md`, `dev/ha-drive.py`).
- **Shop app (step 3):** `frontend/app/`. `app.py` serves `index.html`, `sw.js` and the manifest at
  `/basket-app/` without HA auth (the app must load before it logs in), with `__VERSION__` filled in (the hash of
  all frontend files), `no-cache`; the rest comes from `/basket_files/app/`. All paths are relative, so a sub-path
  proxy works. `basket-app.js`: `Auth` (OAuth with client_id = the app's URL, redirect `?auth_callback=1`,
  tokens in localStorage, refresh 60 s before expiry; a 4xx means log in again), `HaSocket` (own small client, no
  vendored library: auth, subscriptions re-sent after reconnect, ping every 25 s, pauses 1..30 s, reconnect at
  once on `online` and when the page becomes visible; a call on a dead connection rejects with
  `{offline: true}`), `BasketApp` (BasketView with `persistKey`). Offline queue lives in `BasketView` (also the
  card's): item changes and the section order wait while offline and are sent in order after the next full
  snapshot; other changes need a connection. The state and the queue are kept in localStorage (small data, and
  synchronous, so nothing is lost when the app is closed at once), not IndexedDB as first planned. Language from
  the phone. Checked in a real HA 2026.12.2: login, HA stopped, tick and add, app reopened offline, HA back, sync.
- **Sections** are the store's `categories`: default ones have `name: null` and are translated in the UI by id;
  renamed or new ones carry a name. A list may have its own order (`category_order`: ids, None = the shared order of `categories`); ids
  missing from it come after, in the shared order; a section keeps its color (from the shared position) in all
  lists. The item memory
  is sent to the UI, so suggestions are computed there (they will work offline).
- **Pictures (#5, 2026-12-13):** `images.py`. A picture belongs to the memory entry (`image`: file name
  `<uuid hex>.jpg|png|webp`), in `.storage/basket_images/` (in backups). Upload and download by HTTP with HA auth
  (websocket messages are not for files); every upload is a new file name, so files never change and may be
  cached forever; unused files are deleted at setup. The UI shrinks photos with `createImageBitmap` and a canvas
  (1024 px JPEG, no EXIF) and fetches pictures with the backend's `fetch` (card: `hass.fetchWithAuth`; app:
  its token) into blob URLs. The app keeps them in Cache Storage `basket-images` and fetches the pictures of
  open items ahead. Headless Chromium with virtual time never finishes `createImageBitmap` or Cache Storage
  calls: the browser tests replace `shrinkImage` and `_imageCache`; the real ones were checked in a real HA.
- **Links (owner's wish, 2026-12-14):** like pictures, a link belongs to the memory entry (`link`: http or https
  address, at most 2000 characters, checked by `basket/link/set`; `webUrl` in the UI adds `https://` when no
  scheme is typed). Set while adding (composer chips *Add note* / *Add link* open fields `.dfield[data-f=note|link]`,
  outside the composer so redraws keep them; `_draftOpen`, `_draftInputs`) or in the item editor, shown as a button on the row (`<a target=_blank rel=noopener>`).
  Unlike pictures it needs no file, so it waits in the offline queue.
- **Note, important, undo, screen on (owner's wish, 2026-12-14):** `note` (text, max 500) and `important`
  (bool) are item fields with their own change time, like the others; not in the to-do entity (its description
  is the quantity). Important items come first in their section. Undo is a button in the message (`_toast(msg,
  undo)`) after a tick, a delete and emptying the basket. A delete is undone by `basket/item/restore`: the store
  keeps deleted items in memory for an hour (`_trash`, not saved), puts them back at their place and drops their
  tombstones; the phone sends the items along as `_items` (keys starting with `_` are not sent), so the undo shows
  at once and works offline in the queue. The shop app keeps the screen on (Screen Wake Lock, asked again when
  shown; `keepAwakeOption`, menu chip *Screen on*, pref `awake`).
- **Switching lists on a phone (owner's wish, 2026-12-16):** the tabs do not fit. Default: a lists button with
  their number (`data-act=pick`, sheet `pick`: all lists, New list, Order of lists). Pref `swipe` (list menu chip
  *Swipe between lists*): touch swipe anywhere (`touchstart`/`touchend`, at least 60 px, mostly sideways, under
  800 ms, not on `.tabs`, `.catrow`, fields or 24 px from the screen edges; no wrap at the ends), dots under the
  tabs, `+` beside them. Both: the tab row fades where it goes on (`_tabsFade`), the open tab scrolls into view
  when the list or the width changes (`_tabsView`). Not in the wide layout or with a fixed list. No swipe while a
  name is typed or from `.composer`/`.sugg` (it would add to the other list). With a mouse (`_mouse`, from
  `(hover: hover) and (pointer: fine)`; the tabs wrap) only the `+` button, as before; headless Chrome counts as a
  mouse, so the tests and the demo set `_mouse = false` (demo `mouse=1` for the mouse layout).
- **Adding a name that is in the basket** (ticked, not cleared) unticks that item, with its amount, note and
  added time, unless new ones are given (`_addItem`). A fresh item instead was discussed; the owner keeps it this
  way for now (2026-12-16) and will say if it bothers him.
- **Redraws:** parts of the view are redrawn only when their HTML changed (`setHtml`); a redraw under a mouse
  press loses the click (#6). Changes that need a connection are shown at once (`_inflight`).
- **Demo and tests:** `demo/fake-hass.js` mimics the websocket commands (events before the result, like HA);
  `tests/card-test.html` uses it; `demo/make-screens.sh` rebuilds `docs/*.png`. README images are absolute `raw/main`
  links (HACS shows the README inside HA).
- Plain JavaScript, no build step if at all possible (like the owner's other cards); if a dependency is needed
  (the websocket library), vendor a pinned copy with its license, never load code from a CDN at runtime.

## plan

1. Integration skeleton: config flow, storage, one list as a to-do entity, websocket list/add/tick; tests with
   `pytest-homeassistant-custom-component`.
2. The UI as a card on top of those websocket commands (lists, categories, suggestions, ticking).
3. The PWA: auth, service worker, IndexedDB cache and offline queue, install on the home screen.
4. Private lists (done), import from the built-in shopping list or any to-do entity (done 2026-12-13: list menu >
   Import, via `todo.get_items`; open items added unless an open item of that name is there, done ones only
   remembered, the source is never changed), category order per list (done 2026-12-13).
5. README with pictures, `hacs.json`, CHANGELOG, CI (tests, hassfest, HACS validation once public), v0.1.0.

## conventions

As in the owner's other repos (LAN Flow Card, Run Calendar Card; paths in `CLAUDE.local.md`):

- Branches: work on `dev`, `main` only gets releases (merge `dev` with `--no-ff`). Tags `v0.x.y`.
- `tests/run.sh` runs every automated check; CI on GitHub runs it. A demo page with made-up data and a fake `hass`.
- Every bug gets a GitHub issue first; `fix:` commits end with `Closes #N`.
- Commit messages: `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`, `test:`; lowercase, no period, under 70
  characters; end with the `Co-Authored-By` line for Claude.
- `CHANGELOG.md` in Keep a Changelog form, `[Unreleased]` on top.

## rules

- **Commits are anonymous:** this repo's git config is `user.name naqoyqatsi83`,
  `user.email 47415995+naqoyqatsi83@users.noreply.github.com` (set on 2026-12-13). Check `git config user.email`
  before every commit; never commit with another address.
- **No personal data in the repo:** no real IPs, hostnames, entity names, names of people or anything else from the
  owner's home. Examples and the demo use made-up names.
- Ask the owner before anything outward-facing: making the repo public, releases, HACS submission.
- Text: plain ASCII, short sentences. Only translation files (`*/translations/*.json`) are UTF-8.
