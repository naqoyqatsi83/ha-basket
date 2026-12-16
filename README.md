<p align="center">
  <img src="https://img.shields.io/badge/HACS-custom-41BDF5?style=for-the-badge&logo=homeassistantcommunitystore&logoColor=white" alt="HACS custom">
  <img src="https://img.shields.io/badge/Home%20Assistant-integration-18BCF2?style=for-the-badge&logo=homeassistant&logoColor=white" alt="Home Assistant integration">
  <img src="https://img.shields.io/badge/JavaScript-no%20build%20step-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript, no build step">
  <img src="https://img.shields.io/badge/license-MIT-green?style=for-the-badge" alt="MIT License">
</p>

<img src="custom_components/basket/brand/icon.png" alt="" width="96" align="right">

# Basket

A shopping list for Home Assistant: several lists, items grouped in the order of the shop, suggestions from what
you bought before, live on every phone in the household. No ads, no subscription, no cloud: the lists live in your
Home Assistant.

![Basket: a list grouped by shop sections, suggestions while typing, and the Slovak dark view](https://raw.githubusercontent.com/naqoyqatsi83/ha-basket/main/docs/screens.png)

> Status: **work in progress, not released.** The integration, the sidebar page, the dashboard card and the shop
> app that works offline work; more is on the *roadmap*.

## features

- **Several lists**, such as groceries, drugstore or a party, in the order you choose. Shared with the household by default; a list can be
  private to the person who made it.
- **Sections in shop order:** items are grouped by section (fruit and vegetables, bakery, dairy, ...), in the order
  you walk through the shop. Change the order, rename sections or add your own. A list for another shop can have
  its own order: *Sections* > *Own order for this list*.
- **Section and quantity while you type:** under the field, the sections in one row and the quantity with `-` /
  `+` and a unit (pcs, kg, g, l). Basket remembers both: type `milk` next week and dairy and `2 l` are already
  picked.
- **Suggestions from history:** typing `mi` offers *Mineral water* and *Milk chocolate*, most bought first; a tap
  fills in the name, section and quantity. Items you buy often are one tap away.
- **Or type it all:** `milk 2 l`, `eggs 10` or `2 kg potatoes` give name and quantity in one go.
- **Works in the shop without signal:** the shop app opens from the phone's home screen without a connection and
  shows the last state. Ticks and new items are kept on the phone and sent when the connection is back.
- **Live for everyone:** an item ticked off in the shop leaves the list on the other phones at once.
- **Ticked items stay in the basket** until you empty it (Basket asks first), so a wrong tap is undone with one
  more tap. Adding an item that is in the basket puts it back on the list.
- **Undo:** ticking, deleting an item and emptying the basket show a message with *Undo* for a few seconds.
- **Notes and important items:** a note on an item (*the one in the blue pack*) shows under its name; an
  important item has a red mark and comes first in its section. Both can be set while adding (*Important*, *Add note*)
  or later in the item editor. Home Assistant's own to-do page does not show them (it shows the quantity).
- **What is old and who added it:** items from past days show their age (*3 d*, *2 wk*), so leftovers stand
  out; the item editor says who added it and when.
- **A to Z** if you like it: `...` > *A to Z* sorts the items within each section, per list.
- **Pictures** of items, for when you don't know what something looks like (a brand, a screw): take a photo or
  pick one while adding the item, or later in the item editor. A small picture shows on the row; a tap shows it large. The picture belongs to the
  item's name, so it comes back the next time you add the item, and the shop app keeps it for the shop.
- **Links** on items, such as the product in an online shop: paste a web address while adding the item
  (*Add link*) or later in the item editor. A link button shows on the row and opens it in a new tab. Like the picture, the link belongs to the item's name; it
  can be set offline and is sent later.
- **Snow** for the winter, if you like: `...` > *Snow* on each phone.
- **Normal Home Assistant to-do lists:** each list is a to-do entity, so the to-do page, voice assistants
  ("add bread to groceries") and automations keep working, and their changes show up in Basket.
- **Its own page in the sidebar**, like Home Assistant's to-do lists, and a **card** for your dashboards. On a
  wide screen the lists are a column on the left; on a phone they are tabs, and a button with the number of lists
  opens all of them. Or, on each phone, `...` > *Swipe between lists*: swipe sideways anywhere to go to the next or
  previous list, with dots under the tabs that show where you are.
- **In your language**, the one of your Home Assistant profile (also in the shop app): English, Czech,
  Chinese (simplified), Dutch, French, German, Italian, Polish, Portuguese, Slovak, Spanish and Ukrainian.
  Light and dark themes.

![The Basket page in the sidebar on a desktop screen: lists on the left, the list grouped by section](https://raw.githubusercontent.com/naqoyqatsi83/ha-basket/main/docs/panel.png)

| adding: section and quantity | edit an item | sections in shop order |
|---|---|---|
| ![Adding an item: section chips and the quantity with - + and a unit](https://raw.githubusercontent.com/naqoyqatsi83/ha-basket/main/docs/add.png) | ![Editing an item: name, quantity, section](https://raw.githubusercontent.com/naqoyqatsi83/ha-basket/main/docs/edit.png) | ![Sections with up and down buttons](https://raw.githubusercontent.com/naqoyqatsi83/ha-basket/main/docs/sections.png) |

## install

### HACS (custom repository)

1. HACS > three dots > *Custom repositories*: add `https://github.com/naqoyqatsi83/ha-basket`, type
   *Integration*.
2. Download *Basket* and restart Home Assistant.
3. *Settings > Devices & services > Add integration > Basket*. Name your first list. *Basket* appears in the
   sidebar.

### manual

Copy `custom_components/basket/` into the `custom_components/` folder of your Home Assistant config, restart, and
add the integration as above.

Home Assistant 2026.10 or newer.

## the sidebar page

*Basket* in the sidebar opens all lists on one page, for every user. Don't want it? *Settings > Devices &
services > Basket > Configure* and turn off *Show Basket in the sidebar*; the card keeps working. Each user can
also hide it from their own sidebar: profile > *Change the order and hide items from the sidebar*.

Its title follows the language in Home Assistant's general settings (for example *Einkaufskorb* in German); Home
Assistant shows one title for all users. For your own title, type it in the same options; empty the field to go
back.

## the card

The integration loads the card itself: no resource to add. Edit a dashboard, add a card, pick *Basket*, or:

```yaml
type: custom:basket-card
```

| option | default | meaning |
|---|---|---|
| `list` | | show only this list (its name), without the tabs |

How to use it:

- **Add:** type the name; pick the section and the quantity under the field if they are not right yet; Enter or
  `+`. A suggestion (tap or arrow keys) fills in all three.
- **Tick off:** tap the item. Ticked items go to *In the basket* at the bottom; *Clear* removes them.
- **Edit:** the pencil opens name, quantity and section, and *Delete*.
- **Lists and sections:** the three dots open the list (rename, private, delete) and its sections. *New list* is in
  the lists button on a phone (`+` beside the tabs when swiping, under the lists on a wide screen).

## Home Assistant's to-do lists

Each list is a to-do entity (`todo.groceries` for a list called *Groceries*). The quantity is shown as the item's
description. Items added by voice or by an automation get their section and quantity from Basket's memory.

```yaml
# example: put milk on the list when the fridge sensor says so
action: todo.add_item
target:
  entity_id: todo.groceries
data:
  item: Milk
```

**Moving from another list:** in a Basket list's menu (`...`), *Import* copies the open items of another to-do list
of Home Assistant, such as its built-in *Shopping list*. Items already on the Basket list are not added twice;
ticked ones only become suggestions. The other list is not changed: delete it yourself when you no longer need
it.

## the shop app (offline)

The Home Assistant app shows nothing without a connection, and shops often have none. The shop app is the same
Basket as an app of its own, which keeps your lists on the phone.

1. On the phone, open `https://<your Home Assistant>/basket-app` in Chrome (or Safari on an iPhone). Use the
   address that works both at home and away, the one the Home Assistant app uses outside. Easier: in Basket,
   `...` > *Shop app (offline)* shows the address (Home Assistant's external URL, if set) with a QR code and an
   *Open* button.
2. *Log in with Home Assistant*: the normal Home Assistant login page. Basket keeps the login on the phone, so you
   don't log in again.
3. Chrome's menu > *Add to Home screen* (*Install app*); on an iPhone *Share > Add to Home Screen*.

Without a connection, a grey line on top says *Offline*, and how many changes wait. Ticks, new items and changes
of items wait on the phone, also when the app is closed, and go out in order when Home Assistant can be reached
again. If someone changed the same item meanwhile, the newer change wins. Creating or deleting lists and
sections needs a connection.

While a list is open, the shop app keeps the phone's screen on, so it does not lock while you push the cart.
`...` > *Screen on* turns that off on this phone.

The app is called *Basket* and has the basket icon. If you get a second *Home Assistant* icon instead, Chrome
installed Home Assistant itself (the page was the main address, not `/basket-app`); remove that one.

An update of Basket reaches the app by itself: it loads the new version at its next start with a connection.

## privacy

A private list is hidden from other people in Basket. Home Assistant has no per-user permissions on entities, so
administrators still see it on Home Assistant's to-do page. It is not access control. The memory of item names
(for suggestions) is shared by all lists, and so are the pictures and links of items: every Home Assistant user can see
them. They are kept in Home Assistant's config folder (`.storage/basket_images/`, so backups include them) and
are only sent to logged-in users. Photos are made smaller on the phone before they are sent (1024 pixels, JPEG),
which also drops the photo's location and camera data.

## roadmap

1. ~~The integration: lists as to-do entities, storage, websocket commands.~~
2. ~~The dashboard card: lists, sections, suggestions, ticking.~~
3. ~~The shop app: an installable web app that works offline.~~
4. ~~Import from Home Assistant's shopping list, section order per list (for different shops).~~
5. Release on HACS.

## how it is built

| part | what it does |
|---|---|
| integration (`custom_components/basket/`) | runs inside Home Assistant. Provides each list as a to-do entity, stores what to-do lists can't hold (sections, shop order, item memory, list owner and sharing) and offers it over Home Assistant's websocket API (`basket/...` commands) |
| sidebar page and card (`frontend/`) | the list UI as a page of its own and as a dashboard card; both use Home Assistant's connection |
| shop app (`frontend/app/`, at `/basket-app`) | the same UI as an installable web app (PWA). Logs in with Home Assistant's login page and its own websocket connection, keeps the lists and the waiting changes on the phone; a service worker keeps the app's files |

Every change carries the time it was made on the phone and an id made there, so a phone that was offline can send
its changes later: the newest change of each field wins, and a deleted item stays deleted.

## development

- `bash tests/run.sh` runs every check: ASCII, ruff, the integration tests (pytest-homeassistant-custom-component),
  a syntax check of the JavaScript and the card tests in headless Chromium. Set up the Python environment once:
  `uv venv -p 3.14 .venv && uv pip install -p .venv/bin/python -r requirements_test.txt`.
- `demo/index.html` shows the card with made-up lists and a fake Home Assistant: serve the repo
  (`python3 -m http.server`) and open `/demo/`. Options: `?panel=1` (the sidebar page, `narrow=1` as on a phone),
  `lang=sk`, `dark=1`, `q=mi`, `sheet=item|cats|list|new`, `live=1` (another phone ticks items).
- `bash demo/make-screens.sh` rebuilds the pictures in `docs/` from the demo.
- **Translations** are in `custom_components/basket/frontend/translations/` (one UTF-8 JSON file per language,
  the keys of `en.json`) and, for the setup dialog, `custom_components/basket/translations/`. A text with a
  number has plural forms (`one`, `few`, `many`, `other`, as the language needs them). To add a language, add
  both files and its code to the lists in `basket-i18n.js` and `app/sw.js`; the tests check that all agree.
  Corrections from native speakers are welcome.

## license

MIT, see `LICENSE`.
