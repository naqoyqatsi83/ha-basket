# Basket

A shopping list for Home Assistant that works in the shop, with no ads and no subscription. **Work in progress, not
usable yet.**

- **Several lists**, such as groceries, drugstore or hardware store. Shared with the household by default; a list
  can be private to the person who made it.
- **Categories in shop order:** items are grouped by section (vegetables, dairy, ...). Basket remembers each item's
  category, so "milk" lands in dairy the next time too.
- **Suggestions from history:** typing `mil` offers "milk" with its usual quantity; frequent items are one tap away.
- **Live for everyone:** an item ticked off in the shop disappears from the other phones right away.
- **Works offline:** shops often have no signal. The app opens from the phone's home screen without a connection,
  shows the last state of the lists, and syncs the ticks when the connection is back.
- **Normal Home Assistant to-do lists:** voice assistants, automations and the Home Assistant app keep working
  with them.

## how it is built

| part | what it does |
|---|---|
| integration (`custom_components/basket/`) | runs inside Home Assistant. Provides each list as a to-do entity, stores what to-do lists can't hold (item categories, shop order, purchase history, list owner and sharing) and offers it to the app over Home Assistant's websocket API |
| shop app | an installable web app (PWA), served by the integration. Logs in with the normal Home Assistant login. Keeps the lists on the phone and queues changes while offline |
| card | the same list UI as a dashboard card, for use at home |

One HACS integration installs all three.

**Privacy:** a private list is hidden from other people in Basket. Home Assistant has no per-user permissions on
entities, so administrators still see it in Home Assistant's own to-do page. It is not access control.

## license

MIT, see `LICENSE`.
