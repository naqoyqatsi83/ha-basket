// Basket UI: the shopping list view shared by the dashboard card and the
// shop app. Plain JavaScript, no build step.
//
// A subclass provides the connection with setBackend({subscribe, call}):
//   subscribe(onEvent) -> Promise<unsubscribe>   (basket/subscribe events)
//   call(msg) -> Promise<result>                 (other basket/... commands)
// The view keeps the server state and a queue of changes not yet confirmed
// ("pending"); what it shows is the server state with the pending changes
// applied on top. A change that cannot be sent for lack of a connection
// (call rejects with {offline: true}) stays queued and is sent, in order,
// when the connection is back (the next full state from subscribe). With a
// persistKey (the shop app) the state and the queue are kept on the device.
// Resending is safe: adds carry the item id, changes their time.

// The texts come with the same ?v= as this file, so a browser never mixes an
// old cached file with a new one after an update.
const { translate, pickLanguage, loadLanguage } = await import(`./basket-i18n.js${new URL(import.meta.url).search}`);
const { qrSvg } = await import(`./basket-qr.js${new URL(import.meta.url).search}`);

const css = `
:host { display: block; --b-accent: var(--basket-accent, #2f8a5f); --b-on-accent: #fff;
  --b-soft: rgba(127,127,127,.13); --b-field: rgba(127,127,127,.06); --b-ring: rgba(127,127,127,.55);
  --b-pop: var(--card-background-color, #fff); }
* { box-sizing: border-box; }
.wrap { font-family: var(--paper-font-body1_-_font-family, system-ui, sans-serif); color: var(--primary-text-color, #1c1d21);
  background: var(--ha-card-background, var(--card-background-color, #fff)); border-radius: var(--ha-card-border-radius, 12px);
  border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color, #e3e3e8)); overflow: hidden; position: relative; }
button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; padding: 0; }
input { font: inherit; color: inherit; }
svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }
[hidden] { display: none !important; }
.status { display: flex; align-items: center; gap: 8px; padding: 6px 14px; font-size: 13px; background: var(--b-soft);
  color: var(--secondary-text-color, #6b6c75); }
.status i { width: 8px; height: 8px; border-radius: 4px; background: #c9a227; flex: none; }
.status.off i { background: #9a9ba3; }
:host(.wide) .status { grid-column: 1 / -1; }
.bar { display: flex; align-items: center; gap: 6px; padding: 10px 10px 0; }
.tabs { display: flex; gap: 6px; overflow-x: auto; flex: 1; scrollbar-width: none; }
.tabs::-webkit-scrollbar { display: none; }
.tab { white-space: nowrap; padding: 7px 14px; border-radius: 18px; background: var(--b-soft); font-weight: 500; display: flex; gap: 6px; align-items: center; }
.tab.on { background: var(--b-accent); color: var(--b-on-accent); }
.tab .n { font-size: 12px; opacity: .75; }
.tab svg { width: 14px; height: 14px; }
.tab .lbl, .ltitle { display: none; }
/* Narrow: the tabs scroll sideways, so "new list" is a fixed button beside them, not the last tab (#9). Or,
   by default, a button with the number of lists that opens all of them (pick sheet). The row fades out where it
   goes on (fl, fr). With "swipe between lists" the dots under the tabs show where the list is. */
.tabs [data-act=newlist] { display: none; }
:host(.wide) .tabs [data-act=newlist] { display: flex; }
:host(.wide) .bar > .newlist, :host(.wide) .bar > .lists, :host(.wide) .dots { display: none; }
.bar > .lists { width: auto; padding: 0 10px; gap: 4px; display: flex; align-items: center; background: var(--b-soft);
  color: var(--primary-text-color, #1c1d21); font-size: 13px; font-weight: 600; }
.bar > .lists svg { width: 18px; height: 18px; }
.tabs.fr { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 44px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 44px), transparent); }
.tabs.fl { -webkit-mask-image: linear-gradient(to right, transparent, #000 44px); mask-image: linear-gradient(to right, transparent, #000 44px); }
.tabs.fl.fr { -webkit-mask-image: linear-gradient(to right, transparent, #000 44px, #000 calc(100% - 44px), transparent);
  mask-image: linear-gradient(to right, transparent, #000 44px, #000 calc(100% - 44px), transparent); }
.dots { display: flex; justify-content: center; gap: 6px; padding: 8px 0 0; }
.dots i { width: 6px; height: 6px; border-radius: 3px; background: var(--divider-color, #c8c8cf); transition: width .2s, background .2s; }
.dots i.on { width: 16px; background: var(--b-accent); }
.body.from-r { animation: from-r .2s ease-out; }
.body.from-l { animation: from-l .2s ease-out; }
@keyframes from-r { from { transform: translateX(32px); opacity: .3; } }
@keyframes from-l { from { transform: translateX(-32px); opacity: .3; } }
@media (prefers-reduced-motion: reduce) { .body.from-r, .body.from-l { animation: none; } }
.pick { display: flex; align-items: center; gap: 12px; width: 100%; padding: 13px 10px; border-radius: 12px; font-size: 16px; text-align: left; }
.pick svg { width: 18px; height: 18px; color: var(--secondary-text-color, #6b6c75); }
.pick .n { margin-left: auto; font-size: 13px; color: var(--secondary-text-color, #6b6c75); }
.pick.on { background: color-mix(in srgb, var(--b-accent) 15%, transparent); color: var(--b-accent); font-weight: 600; }
.pick.more { color: var(--b-accent); border-top: 1px solid var(--divider-color, #e3e3e8); border-radius: 0; margin-top: 4px; }
.pick.more + .pick.more { border-top: 0; margin-top: 0; }
.pick.more svg { color: var(--b-accent); }
/* Wide (a panel, or a big card): the lists in a column on the left, like the to-do page. */
:host(.wide) .wrap { display: grid; grid-template-columns: 250px minmax(0, 1fr); align-content: start; }
:host(.wide) .bar { grid-column: 1; grid-row: 2 / span 8; flex-direction: column; align-items: stretch; padding: 12px 8px;
  border-right: 1px solid var(--divider-color, #e3e3e8); }
:host(.wide) .bar > .menu { display: none; }
:host(.wide) .tabs { flex-direction: column; overflow: visible; gap: 2px; flex: none; }
:host(.wide) .tab { background: none; border-radius: 10px; padding: 10px 12px; font-weight: 400; }
:host(.wide) .tab .n { margin-left: auto; }
:host(.wide) .tab .lbl { display: inline; }
:host(.wide) .tab.on { background: color-mix(in srgb, var(--b-accent) 15%, transparent); color: var(--b-accent); font-weight: 600; }
:host(.wide) .tab svg { width: 16px; height: 16px; }
:host(.wide) .ltitle { display: flex; align-items: center; gap: 8px; padding: 14px 8px 0 18px; font-size: 22px; font-weight: 600; min-width: 0; }
:host(.wide) .ltitle span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:host(.wide) .ltitle .menu { margin-left: auto; }
:host(.wide) .add, :host(.wide) .sugg, :host(.wide) .composer, :host(.wide) .quick, :host(.wide) .body, :host(.wide) .ltitle { grid-column: 2; }
:host(.wide) .composer { padding: 0 16px 12px; }
:host(.wide) .sugg { margin: 0 16px 8px; }
:host(.wide) .add { padding: 12px 16px; }
.icon { width: 36px; height: 36px; border-radius: 18px; display: grid; place-items: center; color: var(--secondary-text-color, #6b6c75); }
.icon:hover { background: var(--b-soft); }
.add { display: flex; gap: 8px; padding: 10px; position: relative; }
.add input { flex: 1; min-width: 0; height: 44px; border-radius: 22px; border: 1px solid var(--divider-color, #d6d6dd); background: var(--b-field);
  padding: 0 16px; outline: none; font-size: 16px; }
.add input:focus { border-color: var(--b-accent); }
.add .go { width: 44px; height: 44px; border-radius: 22px; background: var(--b-accent); color: var(--b-on-accent); display: grid; place-items: center; }
.sugg { margin: 0 10px 8px; border-radius: 14px; background: var(--b-field); border: 1px solid var(--divider-color, #e3e3e8); overflow: hidden; }
.sugg button { display: flex; width: 100%; padding: 11px 16px; gap: 10px; align-items: baseline; text-align: left; }
.sugg button.hi, .sugg button:hover { background: var(--b-soft); }
.sugg .q, .sugg .c { color: var(--secondary-text-color, #6b6c75); font-size: 13px; }
.sugg .c { margin-left: auto; }
.composer { padding: 0 10px 10px; display: grid; gap: 8px; }
.catrow { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
.catrow::-webkit-scrollbar { display: none; }
.catrow .chip { white-space: nowrap; flex: none; }
/* With a mouse a row cannot be swiped: list tabs and sections wrap onto more lines instead (#4). */
@media (hover: hover) and (pointer: fine) {
  .tabs, .catrow { flex-wrap: wrap; overflow-x: visible; }
}
:host(.wide) .catrow { flex-wrap: wrap; overflow-x: visible; }
.wrap { position: relative; }
canvas.snow { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 5;
  border-radius: inherit; }
.item .age { font-size: 12px; color: var(--secondary-text-color, #6b6c75); opacity: .75; white-space: nowrap; margin-left: auto;
  padding-left: 8px; }
.meta { font-size: 12px; color: var(--secondary-text-color, #6b6c75); margin: -6px 0 12px; }
.cat .lname { flex: 1; display: flex; align-items: center; gap: 6px; min-width: 0; padding: 8px 0; }
.cat .lname svg { width: 14px; height: 14px; }
.btn.danger { background: var(--error-color, #c62828); color: #fff; }
.qrow { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.step { width: 36px; height: 36px; border-radius: 18px; border: 1px solid var(--divider-color, #d6d6dd); display: grid; place-items: center; flex: none; }
.step svg { width: 18px; height: 18px; }
.qn { min-width: 52px; text-align: center; font-weight: 600; font-size: 16px; }
input.qn { width: 76px; height: 38px; border-radius: 10px; border: 1px solid var(--divider-color, #d6d6dd); background: var(--b-field); outline: none; }
input.qn:focus { border-color: var(--b-accent); }
.units { display: flex; margin-left: auto; border: 1px solid var(--divider-color, #d6d6dd); border-radius: 18px; overflow: hidden; }
.unit { padding: 7px 13px; font-size: 14px; }
.unit + .unit { border-left: 1px solid var(--divider-color, #d6d6dd); }
.unit.on { background: var(--b-accent); color: var(--b-on-accent); }
.sheet .qrow { margin-bottom: 14px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 10px 10px; align-items: center; }
.chips .lbl { font-size: 13px; color: var(--secondary-text-color, #6b6c75); margin-right: 2px; }
.chip { padding: 6px 12px; border-radius: 16px; border: 1px solid var(--divider-color, #d6d6dd); font-size: 14px; display: inline-flex; gap: 6px; align-items: center; }
.chip.on { background: var(--b-accent); border-color: var(--b-accent); color: var(--b-on-accent); }
.chip i { width: 8px; height: 8px; border-radius: 4px; display: inline-block; }
.body { padding: 0 0 6px; }
.sec { padding: 12px 16px 4px; font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase;
  color: var(--secondary-text-color, #6b6c75); display: flex; align-items: center; gap: 8px; }
.sec i { width: 10px; height: 10px; border-radius: 3px; }
.sec .n { margin-left: auto; font-weight: 500; }
.item { display: flex; align-items: center; min-height: 48px; padding: 0 6px 0 12px; gap: 12px; }
.item .tick { width: 26px; height: 26px; border-radius: 13px; border: 2px solid var(--b-ring); display: grid; place-items: center; flex: none; }
.item .tick svg { width: 16px; height: 16px; opacity: 0; }
.item.done .tick { background: var(--b-accent); border-color: var(--b-accent); color: var(--b-on-accent); }
.item.done .tick svg { opacity: 1; }
.item .main { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; padding: 12px 0; text-align: left; }
.item .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; }
.item .nm { display: flex; flex-direction: column; min-width: 0; }
.item .inote { font-size: 13px; color: var(--secondary-text-color, #6b6c75); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item .imp { flex: none; align-self: center; width: 20px; height: 20px; border-radius: 50%; background: #d9534f; color: #fff; font-weight: 700; font-size: 13px; line-height: 20px; text-align: center; }
.item.important .name { font-weight: 600; }
.item .qty { color: var(--secondary-text-color, #6b6c75); font-size: 14px; white-space: nowrap; }
.item.done .name { text-decoration: line-through; color: var(--secondary-text-color, #6b6c75); }
.item .edit { opacity: .55; }
.thumb, .lnk { width: 34px; height: 34px; flex: none; border-radius: 8px; overflow: hidden; background: var(--b-soft);
  display: grid; place-items: center; padding: 0; }
.thumb img, .picrow img { width: 100%; height: 100%; object-fit: cover; display: block; }
.thumb svg, .lnk svg { width: 18px; height: 18px; opacity: .6; }
.lnk { color: inherit; text-decoration: none; }
.picrow { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 4px 0; }
.picrow .pic { width: 64px; height: 64px; border-radius: 10px; overflow: hidden; background: var(--b-soft); flex: none; }
.picrow label.btn { display: inline-flex; align-items: center; gap: 6px; background: var(--b-soft); cursor: pointer; }
.picrow label.btn svg { width: 18px; height: 18px; }
.dpic { display: flex; align-items: center; gap: 8px; padding: 6px 0 2px; }
.dpic .pic { width: 40px; height: 40px; border-radius: 8px; overflow: hidden; flex: none; }
.dpic img { width: 100%; height: 100%; object-fit: cover; display: block; }
.dpic .chip svg { width: 16px; height: 16px; }
.dpic .ex { font-weight: 700; color: #d9534f; }
.dpic .chip.on .ex { color: inherit; }
.dfield { padding: 0 10px 10px; }
.dfield input { width: 100%; height: 38px; border-radius: 10px; border: 1px solid var(--divider-color, #d6d6dd); padding: 0 12px; background: var(--b-field); outline: none; }
.dfield input:focus { border-color: var(--b-accent); }
.picbig { display: grid; place-items: center; min-height: 200px; width: 100%; cursor: zoom-out; }
.picbig img { max-width: 100%; max-height: 70vh; border-radius: 12px; display: block; }
.item.pending .name::after { content: ""; display: inline-block; width: 6px; height: 6px; border-radius: 3px; background: var(--b-accent); margin-left: 6px; vertical-align: middle; }
.empty { padding: 28px 16px; text-align: center; color: var(--secondary-text-color, #6b6c75); }
.basket { border-top: 1px solid var(--divider-color, #e3e3e8); margin-top: 6px; }
.basket .head { display: flex; align-items: center; padding: 6px 8px 6px 16px; gap: 8px; }
.basket .head .t { flex: 1; text-align: left; font-weight: 500; display: flex; gap: 6px; align-items: center; padding: 8px 0; }
.basket .head .t svg { transition: transform .15s; }
.basket.open .head .t svg { transform: rotate(90deg); }
.link { color: var(--b-accent); font-weight: 500; padding: 8px; }
/* --b-safe-bottom: the height of the phone's navigation bar. Home Assistant's companion app gives it as
   --safe-area-inset-bottom (its own dialogs use it); in a browser it is env(). */
dialog.sheet { --b-safe-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));
  border: 0; padding: 16px 16px calc(16px + var(--b-safe-bottom)); margin: auto auto 0; width: min(100%, 520px); max-width: 100%; max-height: 85vh;
  border-radius: 16px 16px 0 0; background: var(--b-pop); color: var(--primary-text-color, #1c1d21); overflow-y: auto; }
@media (min-width: 600px) { dialog.sheet { margin: auto; border-radius: 16px; padding-bottom: 16px; } }
dialog.sheet:focus { outline: none; }
dialog.sheet::backdrop { background: rgba(0,0,0,.4); }
.sheet h3 { margin: 0 0 12px; font-size: 18px; font-weight: 600; display: flex; align-items: center; }
.sheet h3 .x { margin-left: auto; }
.field { display: block; margin-bottom: 12px; }
.field span { display: block; font-size: 12px; color: var(--secondary-text-color, #6b6c75); margin-bottom: 4px; }
.field input { width: 100%; height: 42px; border-radius: 10px; border: 1px solid var(--divider-color, #d6d6dd); padding: 0 12px; background: var(--b-field); outline: none; }
.field input:focus { border-color: var(--b-accent); }
.sheet .chips { padding: 0; margin-bottom: 14px; }
.row { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; margin-top: 6px; }
.btn { padding: 10px 18px; border-radius: 20px; font-weight: 500; }
a.btn { text-decoration: none; display: inline-block; }
.qr { width: min(220px, 60vw); margin: 4px auto 10px; padding: 8px; background: #fff; border-radius: 12px; }
.qr svg { display: block; width: 100%; height: auto; stroke: none; }
.appurl { font-size: 13px; text-align: center; word-break: break-all; user-select: all; margin: 0 0 14px;
  color: var(--secondary-text-color, #6b6c75); }
.btn.main { background: var(--b-accent); color: var(--b-on-accent); }
.btn.warn { color: var(--error-color, #c62828); margin-right: auto; }
.cat { display: flex; align-items: center; gap: 4px; border-bottom: 1px solid var(--divider-color, #ececf0); }
.cat i { width: 10px; height: 10px; border-radius: 3px; margin: 0 6px; flex: none; }
.cat input { flex: 1; min-width: 0; border: 0; background: none; padding: 12px 4px; outline: none; }
.cat .icon { width: 34px; height: 34px; }
.cat .icon[disabled] { opacity: .25; cursor: default; }
.btn[disabled] { opacity: .45; cursor: default; }
.check { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; }
.check input { width: 20px; height: 20px; accent-color: var(--b-accent); }
.note { font-size: 13px; color: var(--secondary-text-color, #6b6c75); margin: -4px 0 12px; }
.toast { inset: auto 12px calc(16px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))); margin: 0 auto; max-width: 480px; border: 0; background: #323338; color: #fff; padding: 12px 16px; border-radius: 10px; font-size: 14px; }
.toast:has(.undo) { display: flex; align-items: center; gap: 12px; padding: 6px 6px 6px 16px; }
.toast span { flex: 1; min-width: 0; }
.toast .undo { display: inline-flex; align-items: center; gap: 6px; color: #8fd9b0; font-weight: 600; padding: 8px 10px; border-radius: 8px; flex: none; }
.toast .undo svg { width: 18px; height: 18px; }
.state { padding: 24px 16px; color: var(--secondary-text-color, #6b6c75); text-align: center; }
`;

const ICON = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  dots: '<circle cx="12" cy="5.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="18.5" r="1.2"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sections: '<path d="M4 6h16M4 12h10M4 18h13"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
  updown: '<path d="M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-9 8.5"/>',
  import: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/>',
  camera: '<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  az: '<path d="M3 10l3-7 3 7M4.3 7h3.4M3 14h6l-6 7h6M17 4v16M13 16l4 4 4-4"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>',
  note: '<path d="M6 3.5h12v17H6z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  swipe: '<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>',
  lists: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  link: '<path d="M10.5 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M13.5 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24">${ICON[name]}</svg>`;

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** A link as typed: "" (none), the web address (https:// added when no scheme is typed) or null (not a web
 * address). The integration accepts only http and https, so a link can never run script. */
export function webUrl(text) {
  let url = String(text ?? "").trim();
  if (!url) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url;
  return url.length <= 2000 && /^https?:\/\/[^\s/?#]+/i.test(url) && !/\s/.test(url) ? url : null;
}

/** The memory key of an item name: as the integration makes it. */
export const memoryKey = (name) => String(name).trim().split(/\s+/).join(" ").toLowerCase();

/** A new random id, also where crypto.randomUUID is missing (plain http). */
export const newId = () =>
  Array.from((globalThis.crypto || {}).getRandomValues ? crypto.getRandomValues(new Uint8Array(16)) : Array.from({ length: 16 }, () => Math.random() * 256),
    (b) => (b & 255).toString(16).padStart(2, "0")).join("");

/** Words for "pieces" that may be typed after a number, in the languages of Basket (longer ones first). */
const PIECE_WORDS = ["pcs", "pce", "pc", "stk", "st", "szt", "ks", "pz", "uds", "ud", "un", "x", "\u4e2a"];
const PIECES = PIECE_WORDS.join("|");

/** Split "milk 2 l" into name and quantity. A number with an optional unit at the end is the quantity. */
export function parseEntry(text) {
  const t = String(text).trim().split(/\s+/).join(" ");
  const m = t.match(new RegExp(`^(.*\\S)\\s+((?:\\d+(?:[.,]\\d+)?|\\d+\\/\\d+)\\s*(?:${PIECES}|g|dkg|kg|ml|dl|l|pack|pkg|bal)?\\.?)$`, "i"))
    || t.match(new RegExp(`^((?:\\d+(?:[.,]\\d+)?)\\s*(?:${PIECES}|g|dkg|kg|ml|dl|l)\\.?)\\s+(\\D.*)$`, "i"));
  if (!m) return { name: t, quantity: "" };
  return /^\d/.test(m[1]) && m[2] && !/^\d/.test(m[2]) ? { name: m[2], quantity: m[1] } : { name: m[1], quantity: m[2] };
}

/** Units of the quantity buttons, and how much - and + change them. */
export const UNITS = ["pcs", "kg", "g", "l"];
const STEP = { pcs: 1, kg: 0.5, g: 100, l: 0.5 };
const round = (n) => Math.round(n * 1000) / 1000;

/** Read a quantity text: {num, unit}, or null if it is not a plain amount ("6x 1.5 l"). "" is {num: 0, unit: "pcs"}. */
export function parseQty(text) {
  const t = String(text ?? "").trim().toLowerCase().replace(",", ".");
  if (!t) return { num: 0, unit: "pcs" };
  const m = t.match(new RegExp(`^(\\d+(?:\\.\\d+)?)\\s*(${PIECES}|kg|g|dkg|l|ml|dl)?\\.?$`, "i"));
  if (!m) return null;
  let num = +m[1], unit = m[2] || "pcs";
  if (unit && PIECE_WORDS.includes(unit.toLowerCase())) unit = "pcs";
  if (unit === "dkg") { num *= 10; unit = "g"; }
  if (unit === "ml") { num /= 1000; unit = "l"; }
  if (unit === "dl") { num /= 10; unit = "l"; }
  return { num: round(num), unit };
}

/** What a typed amount may hold: digits and one decimal mark ("1,5" or "1.5"); anything else is dropped. */
export function amountText(text) {
  const t = String(text ?? "").replace(/[^0-9.,]/g, ""), i = t.search(/[.,]/);
  return i < 0 ? t : t.slice(0, i + 1) + t.slice(i + 1).replace(/[.,]/g, "");
}

/** The stored text of a quantity: "2 pcs", "0.5 kg"; "" for none. */
export function formatQty(num, unit) {
  return num > 0 ? `${round(num)} ${unit}` : "";
}

/** One step up (dir 1) or down (-1); up from nothing gives one step. */
export function stepQty(num, unit, dir) {
  return Math.max(0, round((num || 0) + dir * STEP[unit]));
}

/** A sensible amount after switching the unit: 0.5 kg -> 500 g, 2 pcs -> 100 g, 300 g -> 1 pcs. */
export function convertQty(num, from, to) {
  if (!num || from === to) return num || 0;
  if (from === "kg" && to === "g") return round(num * 1000);
  if (from === "g" && to === "kg") return round(num / 1000);
  if (to === "g" && num < 50) return 100;
  if (from === "g") return 1;
  return num;
}

/** Suggestions for typed text: known names, best match and most bought first. */
export function suggest(memory, query, exclude = new Set(), limit = 6) {
  const q = memoryKey(query);
  const out = [];
  for (const [key, entry] of Object.entries(memory || {})) {
    if (!entry || exclude.has(key)) continue;
    let score;
    if (!q) score = 0;
    else if (key === q) score = 3;
    else if (key.startsWith(q)) score = 2;
    else if (key.split(" ").some((w) => w.startsWith(q))) score = 1;
    else if (q.length > 1 && key.includes(q)) score = 0.5;
    else continue;
    out.push({ key, entry, score });
  }
  out.sort((a, b) => b.score - a.score || (b.entry.count || 0) - (a.entry.count || 0)
    || (b.entry.last_bought || 0) - (a.entry.last_bought || 0) || a.key.localeCompare(b.key));
  return out.slice(0, limit).map((s) => s.entry);
}

/** Apply a not yet confirmed change to a copy of the state (what the user sees until the server answers). */
export function applyOp(state, op) {
  const items = state.items[op.list_id];
  const find = () => items && items.find((i) => i.id === op.item_id);
  switch (op.type) {
    case "basket/item/add": {
      if (!items || find()) break;
      const mem = state.memory[memoryKey(op.name)] || {};
      items.push({ id: op.item_id, name: op.name, quantity: op.quantity ?? mem.quantity ?? "",
        category: op.category !== undefined ? op.category : mem.category ?? null,
        note: op.note || "", important: !!op.important,
        done: !!op.done, done_at: op.done ? op.changed_at : null, pending: true });
      break;
    }
    case "basket/item/update":
    case "basket/item/tick": {
      const item = find();
      if (!item) break;
      for (const f of ["name", "quantity", "category", "note", "important"]) if (f in op) item[f] = op[f];
      const done = op.type === "basket/item/tick" ? op.done !== false : op.done;
      if (done !== undefined) { item.done = done; item.done_at = done ? op.changed_at : null; }
      item.pending = true;
      break;
    }
    case "basket/item/delete":
      if (items) state.items[op.list_id] = items.filter((i) => !op.item_ids.includes(i.id));
      break;
    case "basket/item/restore": // undo of a delete: the items as they were (_items, kept only on the phone)
      if (items) for (const { index, item } of op._items || []) {
        if (!items.some((i) => i.id === item.id)) items.splice(Math.min(index, items.length), 0, { ...item, pending: true });
      }
      break;
    case "basket/image/delete": {
      const entry = state.memory[memoryKey(op.name)];
      if (entry) delete entry.image;
      break;
    }
    case "basket/link/set": {
      const key = memoryKey(op.name);
      let entry = state.memory[key];
      if (!entry && op.url) entry = state.memory[key] = { name: op.name.trim(), quantity: "", count: 0, last_bought: null };
      if (entry) { if (op.url) entry.link = op.url; else delete entry.link; }
      break;
    }
    case "basket/list/update": {
      const lst = state.lists.find((l) => l.id === op.list_id);
      if (lst) for (const f of ["name", "private", "sort"]) if (f in op) lst[f] = op[f];
      break;
    }
    case "basket/list/order": {
      const pos = new Map(op.order.map((id, n) => [id, n]));
      state.lists = [...state.lists].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
      break;
    }
    case "basket/category/order": {
      if (op.list_id) {
        const lst = state.lists.find((l) => l.id === op.list_id);
        if (lst && op.order === null) delete lst.category_order;
        else if (lst) lst.category_order = op.order;
        break;
      }
      const pos = new Map(op.order.map((id, n) => [id, n]));
      state.categories = [...state.categories].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
      break;
    }
  }
  return state;
}

/** A picture made at most max pixels wide and high, as JPEG (small enough for mobile data). */
export async function shrinkImage(file, max = 1024) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * k));
  canvas.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // a transparent PNG gets white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  if (bmp.close) bmp.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.82));
}

const PALETTE = ["#3fae5a", "#d08a2c", "#4a7bd0", "#c4473f", "#3aa6b9", "#8a5cc7", "#c9a227", "#6b8e23", "#d0609b", "#7d8590"];
const hue = (n) => PALETTE[n % PALETTE.length];

/** A snowflake drawn once (64 px, six arms with side branches), reused by the snow animation. Kinds 0 to 2
 * differ in their branches. White with a soft grey edge, so it shows on a white page too. */
function snowflakeSprite(kind) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.translate(32, 32);
  g.lineCap = "round";
  const arms = () => {
    for (let a = 0; a < 6; a++) {
      g.save();
      g.rotate((a * Math.PI) / 3);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -27);
      const branches = kind === 0 ? [[-12, 7]] : kind === 1 ? [[-10, 6], [-19, 5]] : [[-8, 8], [-16, 6], [-22, 4]];
      for (const [y, len] of branches) {
        g.moveTo(0, y); g.lineTo(-len, y - len);
        g.moveTo(0, y); g.lineTo(len, y - len);
      }
      g.stroke();
      g.restore();
    }
  };
  g.strokeStyle = "rgba(100, 120, 150, 0.45)";
  g.lineWidth = 6;
  arms();
  g.strokeStyle = "#fff";
  g.lineWidth = 3;
  arms();
  return c;
}

/** Set an element's HTML only when it changed. A redraw replaces the buttons: a mouse press on one that is
 * replaced before the button is released gives no click (#6). */
function setHtml(el, html) {
  if (el._html === html) return false;
  el._html = html;
  el.innerHTML = html;
  return true;
}

export class BasketView extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._server = null; // {lists, items, categories, memory}
    this._pending = [];
    this._inflight = []; // changes that need a connection, shown until the server answers
    this._lang = "en";
    this._listId = null;
    this._fixedList = null;
    this._sheet = null; // {kind: "item"|"cats"|"list"|"new", ...}
    this._basketOpen = this._pref("basket-open") !== "0"; // open unless closed on this device
    this._snowOn = this._pref("snow") === "1";
    this._swipeOn = this._pref("swipe") === "1"; // switch lists by swiping (dots), else the lists button
    // With a mouse the tabs wrap onto more lines (CSS): no lists button and no swiping, only the + button.
    this._mouse = !!(globalThis.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches);
    this._awakeOn = this._pref("awake") !== "0"; // the shop app keeps the screen on unless turned off
    this._draft = null; // section and quantity of the item being typed
    this._draftOpen = { note: false, link: false }; // the extra fields of the item being typed that are open
    this._hi = -1; // highlighted suggestion
    this._error = null;
  }

  // --- for subclasses ---

  /** Set the connection: {subscribe(onEvent) -> Promise<unsub>, call(msg) -> Promise}. */
  setBackend(backend) {
    if (backend === this._backend) return;
    this._backend = backend;
    this._resubscribe();
  }

  /** The language, from Home Assistant or the phone: its texts load first, then the view is drawn again. */
  set lang(lang) {
    const l = pickLanguage(lang);
    if (l === this._langWanted) return;
    this._langWanted = l;
    loadLanguage(l).then(() => {
      if (this._langWanted !== l || l === this._lang) return;
      this._lang = l;
      this._built = false;
      this._render();
    });
  }

  /** The locale for dates, numbers and sorting (English with day-month dates, as written in Europe). */
  get _locale() { return this._lang === "en" ? "en-GB" : this._lang; }

  /** A number with the language's decimal mark: 0.5 or 0,5. */
  _num(n) {
    if (this._decLang !== this._lang) {
      this._decLang = this._lang;
      try {
        this._dec = new Intl.NumberFormat(this._locale).formatToParts(1.5).find((p) => p.type === "decimal").value;
      } catch (e) { this._dec = "."; }
    }
    return String(n).replace(".", this._dec);
  }

  get storageKey() { return "basket-card:list"; }

  /** Use Home Assistant's frontend connection (card and panel). */
  useHass(hass) {
    this._hass = hass;
    this.lang = (hass.locale && hass.locale.language) || hass.language;
    if (hass.connection !== this._conn) {
      this._conn = hass.connection;
      this.setBackend({
        subscribe: (onEvent) => hass.connection.subscribeMessage(onEvent, { type: "basket/subscribe" }),
        // home-assistant-js-websocket rejects with 3 (ERR_CONNECTION_LOST) when the connection is gone.
        call: (msg) => this._hass.callWS(msg).catch((err) => { throw err === 3 ? { offline: true } : err; }),
        fetch: (path, init) => this._hass.fetchWithAuth(path, init),
      });
    }
    this._setOffline(hass.connected === false);
    if (hass.connected !== false) this._flush();
  }

  /** From this width on, the lists are a column on the left. */
  get wideFrom() { return 700; }

  connectedCallback() {
    // Home Assistant may set hass, narrow or panel before this element is defined (the module loads
    // asynchronously). Such values hide the class setters as own properties: set them again.
    for (const prop of ["hass", "narrow", "panel"]) {
      if (Object.prototype.hasOwnProperty.call(this, prop)) {
        const value = this[prop];
        delete this[prop];
        this[prop] = value;
      }
    }
    this._loadLocal();
    this._resubscribe();
    this._render();
    // Wide or not: measured now, and again whenever the size changes.
    this._setWidth(this.getBoundingClientRect().width);
    if (!this._resize && globalThis.ResizeObserver) {
      this._resize = new ResizeObserver((entries) => this._setWidth(entries[entries.length - 1].contentRect.width));
    }
    if (this._resize) this._resize.observe(this);
  }

  _setWidth(width) {
    if (width > 0) this.classList.toggle("wide", width >= this.wideFrom);
    if (!(width > 0) || width === this._width) return;
    this._width = width;
    this._tabsShown = null; // the open tab back in view
    const state = this._state();
    this._tabsView(state && this._currentList(state));
  }

  /** The tab of the open list is scrolled into view when the list changes (a swipe, the lists sheet). */
  _tabsView(list) {
    const tabs = this.shadowRoot.querySelector(".tabs"), id = list && list.id;
    if (!tabs) return;
    if (id && id !== this._tabsShown && !this.classList.contains("wide")) {
      const tab = tabs.querySelector(".tab.on"), box = tabs.getBoundingClientRect();
      // Not laid out yet (a hidden view): try again on the next render or size change.
      if (tab && box.width) {
        const r = tab.getBoundingClientRect(), pad = 44;
        if (r.left < box.left + pad) tabs.scrollLeft += r.left - box.left - pad;
        else if (r.right > box.right - pad) tabs.scrollLeft += r.right - box.right + pad;
        this._tabsShown = id;
      }
    } else if (id) this._tabsShown = id;
    this._tabsFade();
  }

  /** The tab row fades out on a side where it goes on. */
  _tabsFade() {
    const tabs = this.shadowRoot && this.shadowRoot.querySelector(".tabs");
    if (!tabs) return;
    const on = !this.classList.contains("wide") && tabs.scrollWidth > tabs.clientWidth + 1;
    tabs.classList.toggle("fl", on && tabs.scrollLeft > 1);
    tabs.classList.toggle("fr", on && tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 1);
  }

  /** Swiping between lists: chosen on this device, and there is more than one list to show. */
  _swipeMode() {
    return this._swipeOn && !this._mouse && !this._fixedList && !this.classList.contains("wide");
  }

  /** A swipe now: not while a sheet is open or a name is being typed (it would land in another list). */
  _swipeAllowed() {
    return this._swipeMode() && !this._sheet && !(this._input && this._input.value.trim());
  }

  /** Open another list; dir (1 next, -1 previous) slides the items in from that side. */
  _showList(id, dir = 0) {
    this._listId = id;
    try { localStorage.setItem(this.storageKey, id); } catch (x) { /* ignore */ }
    this._draft = null;
    this._dropDraftExtras();
    this._sheet = null;
    this._render();
    const body = this.shadowRoot.querySelector(".body");
    body.classList.remove("from-r", "from-l");
    if (dir) { void body.offsetWidth; body.classList.add(dir > 0 ? "from-r" : "from-l"); }
  }

  /** The next (1) or previous (-1) list, by a swipe. Nothing past the first or the last. */
  _stepList(dir) {
    const state = this._state(), list = state && this._currentList(state);
    if (!list) return;
    const n = state.lists.findIndex((l) => l.id === list.id) + dir;
    if (n >= 0 && n < state.lists.length) this._showList(state.lists[n].id, dir);
  }

  disconnectedCallback() {
    if (this._resize) this._resize.disconnect();
    this._snow(false);
    this._closeSubscription();
  }

  _closeSubscription() {
    const unsub = this._unsub;
    this._unsub = null;
    if (unsub) unsub.then((f) => f && f()).catch(() => {});
  }

  _resubscribe() {
    if (!this.isConnected || !this._backend) return;
    this._closeSubscription();
    this._unsub = Promise.resolve(this._backend.subscribe((ev) => this._onEvent(ev))).catch((err) => {
      this._error = (err && err.message) || String(err);
      this._render();
    });
  }

  _onEvent(ev) {
    if (ev.lists) {
      this._server = { lists: ev.lists, items: ev.items, categories: ev.categories, memory: ev.memory || {} };
      this._error = null;
      this._savedAt = null;
      // A full state means a (new) connection: send what waited.
      this._offline = false;
      for (const op of this._pending) op._sent = false;
      queueMicrotask(() => this._flush());
    } else if (!this._server) {
      return;
    } else if (ev.list) {
      const s = this._server, i = s.lists.findIndex((l) => l.id === ev.list.id);
      if (i < 0) s.lists.push(ev.list); else s.lists[i] = ev.list;
      s.items[ev.list.id] = ev.items;
    } else if (ev.removed) {
      this._server.lists = this._server.lists.filter((l) => l.id !== ev.removed);
      delete this._server.items[ev.removed];
    } else if (ev.categories) {
      this._server.categories = ev.categories;
    } else if (ev.order) {
      const pos = new Map(ev.order.map((id, n) => [id, n]));
      this._server.lists.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
    } else if (ev.memory) {
      for (const [k, v] of Object.entries(ev.memory)) {
        if (v) this._server.memory[k] = v; else delete this._server.memory[k];
      }
    }
    this._saveLocal();
    this._render();
  }

  // --- state ---

  t(key, vars) { return translate(this._lang, key, vars); }

  _state() {
    if (!this._server) return null;
    const s = structuredClone(this._server);
    for (const op of this._pending) applyOp(s, op);
    for (const op of this._inflight) applyOp(s, op);
    return s;
  }

  _currentList(state) {
    const lists = state.lists;
    if (this._fixedList) {
      const f = this._fixedList.toLowerCase();
      return lists.find((l) => l.id === this._fixedList || l.name.toLowerCase() === f) || null;
    }
    let id = this._listId;
    if (!id) try { id = localStorage.getItem(this.storageKey); } catch (e) { /* private mode */ }
    return lists.find((l) => l.id === id) || lists[0] || null;
  }

  _catName(cat) { return cat ? cat.name || this.t("cat." + cat.id) : this.t("other"); }

  /** Send a change: shown at once, confirmed (or dropped with a message) when the server answers.
   * Item changes, links and the section order wait in the queue while there is no connection. */
  _send(op) {
    if (op.type.startsWith("basket/item/")) op.changed_at = op.changed_at || Date.now();
    const queued = /^basket\/(item|link|category\/order|list\/order)/.test(op.type);
    if (!queued && this._offline) {
      this._toast(this.t("needs_connection"));
      return Promise.resolve();
    }
    if (!queued) {
      this._inflight.push(op);
      this._render();
      return this._transmit(op, false).finally(() => {
        this._inflight = this._inflight.filter((p) => p !== op);
        this._render();
      });
    }
    this._pending.push(op);
    this._saveLocal();
    this._render();
    // Keep the order: while older changes wait, this one waits behind them.
    if (this._offline || this._pending.some((p) => p !== op && !p._sent)) {
      this._flush();
      return Promise.resolve();
    }
    return this._transmit(op, true);
  }

  _transmit(op, queued) {
    const msg = Object.fromEntries(Object.entries(op).filter(([k]) => !k.startsWith("_"))); // _ keys stay here
    op._sent = true;
    return Promise.resolve(this._backend.call(msg))
      .then(() => { if (queued) this._unqueue(op); })
      .catch((err) => {
        if (queued && err && err.offline) {
          op._sent = false; // stays in the queue, sent again when the connection is back
          this._setOffline(true);
          return;
        }
        this._toast(this.t("not_saved", { msg: (err && err.message) || err }));
        if (queued) this._unqueue(op);
      })
      .finally(() => this._render());
  }

  _unqueue(op) {
    this._pending = this._pending.filter((p) => p !== op);
    this._saveLocal();
  }

  /** Send the waiting changes one after the other (when online). */
  async _flush() {
    if (this._flushing || this._offline || !this._server || !this._backend) return;
    this._flushing = true;
    try {
      let op;
      while (!this._offline && (op = this._pending.find((p) => !p._sent))) await this._transmit(op, true);
    } finally {
      this._flushing = false;
      this._render();
    }
  }

  _setOffline(offline) {
    if (offline === !!this._offline) return;
    this._offline = offline;
    if (!offline && this._images) for (const [id, v] of this._images) if (v === false) this._images.delete(id);
    this._render();
  }

  /** Where the shop app keeps the state and the queue on the device (null: not kept). */
  get persistKey() { return null; }

  _saveLocal() {
    if (!this.persistKey || !this._server) return;
    try {
      const pending = this._pending.map(({ _sent, ...op }) => op);
      localStorage.setItem(this.persistKey, JSON.stringify({ server: this._server, pending, saved: Date.now() }));
    } catch (e) { /* storage full or blocked: the app still works online */ }
  }

  _loadLocal() {
    if (!this.persistKey || this._server) return;
    try {
      const data = JSON.parse(localStorage.getItem(this.persistKey) || "null");
      if (data && data.server) {
        this._server = data.server;
        this._pending = data.pending || [];
        this._savedAt = data.saved;
      }
    } catch (e) { /* broken data: start empty */ }
  }

  /** A short message; with undo (a function) it has an Undo button and stays a little longer. */
  _toast(msg, undo = null) {
    this._toastMsg = msg;
    this._undo = undo;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { this._toastMsg = null; this._undo = null; this._render(); }, undo ? 6000 : 4000);
    this._render();
  }

  /** Delete items, with an Undo in the message (the integration keeps deleted items for an hour). */
  _deleteItems(list, state, ids, msg) {
    const items = state.items[list.id] || [];
    const kept = items.map((item, index) => ({ index, item })).filter(({ item }) => ids.includes(item.id))
      .map(({ index, item }) => { const { pending, ...rest } = item; return { index, item: rest }; });
    this._send({ type: "basket/item/delete", list_id: list.id, item_ids: ids });
    this._toast(msg, () => this._send({ type: "basket/item/restore", list_id: list.id, item_ids: ids, _items: kept }));
  }

  // --- actions ---

/** A new draft for the add field: section and quantity, filled from the memory until the user picks them. */
  _newDraft() { return { cat: null, catSet: false, num: 0, unit: "pcs", text: "", typed: null, qtySet: false, important: false }; }

  /** Follow the typed text: a quantity in it, or the item's memory. */
  _syncDraft() {
    const state = this._state();
    const d = this._draft || (this._draft = this._newDraft());
    if (!state || !this._input) return d;
    const { name, quantity } = parseEntry(this._input.value);
    const mem = name ? state.memory[memoryKey(name)] : null;
    if (!d.catSet) d.cat = (mem && mem.category) || null;
    if (quantity) {
      const q = parseQty(quantity);
      Object.assign(d, q ? { num: q.num, unit: q.unit, text: "" } : { text: quantity });
    } else if (!d.qtySet) {
      const q = mem && mem.quantity ? parseQty(mem.quantity) : null;
      Object.assign(d, q ? { num: q.num, unit: q.unit, text: "" } : { num: 0, unit: "pcs", text: (mem && mem.quantity) || "" });
    }
    return d;
  }

  /** Add the typed item with the section and quantity of the composer. */
  _addFromComposer() {
    const state = this._state(), list = state && this._currentList(state);
    if (!list) return;
    const d = this._syncDraft();
    const { name } = parseEntry(this._input.value);
    if (!name) return;
    const field = this._draftInputs;
    const link = this._draftOpen.link ? webUrl(field.link.value) : "";
    if (link === null) { this._toast(this.t("link_bad")); field.link.focus(); return; }
    const note = this._draftOpen.note ? field.note.value.trim() : "";
    const quantity = d.text || formatQty(d.num, d.unit);
    this._addItem(list, state, name, quantity, d.cat, { quantity: d.qtySet || !!parseEntry(this._input.value).quantity, cat: d.catSet }, d.important, note);
    if (link) this._send({ type: "basket/link/set", name, url: link });
    if (this._draftPic) this._sendPicture(this._draftPic.blob, name); // keeps the blob; shown under its own address
    const inField = Object.values(field).includes(this.shadowRoot.activeElement) || this._inDraft();
    this._dropDraftExtras();
    this._input.value = "";
    this._draft = null;
    if (inField) this._input.focus(); // ready for the next item
  }

  /** Add an item; one already on the list or in the basket is updated instead. */
  _addItem(list, state, name, quantity, category, chosen = { quantity: true, cat: true }, important = false, note = "") {
    const items = state.items[list.id] || [];
    const same = (i) => memoryKey(i.name) === memoryKey(name);
    const found = items.find((i) => !i.done && same(i)) || items.find((i) => i.done && same(i));
    if (found) {
      const op = { type: "basket/item/update", list_id: list.id, item_id: found.id };
      if (chosen.quantity && quantity !== (found.quantity || "")) op.quantity = quantity;
      if (chosen.cat && category !== found.category) op.category = category;
      if (important && !found.important) op.important = true;
      if (note && note !== found.note) op.note = note;
      if (found.done) op.done = false;
      else this._toast(this.t("already", { name: found.name }));
      if (Object.keys(op).length > 3) this._send(op);
      return;
    }
    const op = { type: "basket/item/add", list_id: list.id, item_id: newId(), name, category };
    if (quantity) op.quantity = quantity;
    if (important) op.important = true;
    if (note) op.note = note;
    this._send(op);
  }

  /** Add an often bought item with its remembered section and quantity. */
  _addRemembered(entry) {
    const state = this._state(), list = state && this._currentList(state);
    if (list) this._addItem(list, state, entry.name, entry.quantity || "", entry.category || null, { quantity: false, cat: false });
  }

  /** The label of a stored quantity: "2 pcs" becomes "2 ks" in Slovak, "0.5 kg" "0,5 kg"; other text stays. */
  _qtyLabel(text) {
    const q = parseQty(text);
    if (!q || !q.num) return text || "";
    return `${this._num(q.num)} ${this.t("unit." + q.unit)}`;
  }

  /** The - amount + and unit buttons (scope "add": the composer, "sheet": the item editor). */
  _qtyRow(scope, num, unit, text, typed = null) {
    // typed: the text in the composer's field while it is being edited, kept as it is ("1," stays "1,").
    const shown = typed ?? (text || (num ? this._qtyLabel(formatQty(num, unit)).split(" ")[0] : ""));
    const amount = `<input class="qn" name="${scope === "sheet" ? "qnum" : "dqty"}" inputmode="decimal" maxlength="${text ? 50 : 10}" value="${esc(shown)}" placeholder="-">`;
    return `<div class="qrow" data-scope="${scope}">
      <button type="button" class="step" data-qstep="-1" title="${esc(this.t("less"))}">${icon("minus")}</button>${amount}
      <button type="button" class="step" data-qstep="1" title="${esc(this.t("more"))}">${icon("plus")}</button>
      <div class="units">${UNITS.map((u) => `<button type="button" class="unit ${!text && u === unit ? "on" : ""}" data-unit="${u}">${esc(this.t("unit." + u))}</button>`).join("")}</div></div>`;
  }

  _tick(item, list) {
    const done = !item.done;
    this._send({ type: "basket/item/tick", list_id: list.id, item_id: item.id, done });
    if (done) this._toast(this.t("ticked", { name: item.name }), () => this._send({ type: "basket/item/tick", list_id: list.id, item_id: item.id, done: false }));
    else if (this._undo) { this._toastMsg = null; this._undo = null; } // the undo of an older tick would be confusing
  }

  // --- rendering ---

  _build() {
    this.shadowRoot.innerHTML = `<style>${css}</style><div class="wrap">
      <div class="status" hidden></div>
      <div class="bar"><div class="tabs"></div>
        <button class="icon newlist" data-act="newlist" title="${esc(this.t("new_list"))}">${icon("plus")}</button>
        <button class="icon lists" data-act="pick" title="${esc(this.t("lists"))}"></button>
        <button class="icon menu" title="${esc(this.t("menu"))}">${icon("dots")}</button></div>
      <div class="dots" hidden></div><div class="ltitle"></div>
      <form class="add"><input class="entry" autocomplete="off" enterkeyhint="done" placeholder="${esc(this.t("add_placeholder"))}">
        <button class="go" type="submit" title="${esc(this.t("add"))}">${icon("plus")}</button></form>
      <div class="sugg" hidden></div><div class="composer" hidden></div>
      <div class="dfield" data-f="note" hidden><input autocomplete="off" enterkeyhint="done" maxlength="500" placeholder="${esc(this.t("note") + ": " + this.t("note_hint"))}"></div>
      <div class="dfield" data-f="link" hidden><input type="url" inputmode="url" autocomplete="off" enterkeyhint="done" maxlength="2000" placeholder="https://"></div>
      <div class="chips quick" hidden></div><div class="body"></div>
      <canvas class="snow" hidden></canvas>
      <input type="file" accept="image/*" class="draftfile" hidden>
      <dialog class="sheet" tabindex="-1"></dialog><div class="toast" popover="manual"></div></div>`;
    this._snowRunning = false;
    const root = this.shadowRoot, input = root.querySelector(".entry");
    this._input = input;
    // The note and link fields of the item being typed stay outside the composer: no redraw replaces them while typing.
    this._draftInputs = {};
    for (const box of root.querySelectorAll(".dfield")) {
      const f = box.dataset.f, el = this._draftInputs[f] = box.querySelector("input");
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); root.querySelector(".add").requestSubmit(); }
        else if (e.key === "Escape") { this._draftOpen[f] = false; input.focus(); this._renderSuggestions(); }
      });
    }
    root.querySelector(".add").addEventListener("submit", (e) => {
      e.preventDefault();
      const s = this._suggestions();
      if (this._hi >= 0 && s[this._hi]) this._pickSuggestion(s[this._hi]);
      else if (input.value.trim()) this._addFromComposer();
      else input.focus(); // + on an empty field: start a new item (field, section, quantity)
      this._hi = -1;
      this._render();
    });
    input.addEventListener("input", () => {
      this._hi = -1;
      if (!input.value.trim()) this._draft = null;
      this._syncDraft();
      this._renderSuggestions();
    });
    // Buttons under the field keep the focus in it, so the phone's keyboard stays open.
    for (const sel of [".sugg", ".composer"]) {
      root.querySelector(sel).addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
    }
    // The amount in the composer can be typed too (#7).
    const composer = root.querySelector(".composer");
    // An amount is a number only (#8): other characters are dropped as they are typed.
    root.addEventListener("input", (e) => {
      const el = e.target;
      if (el.name !== "dqty" && el.name !== "qnum") return;
      const ok = amountText(el.value);
      if (ok !== el.value) el.value = ok;
      if (el.name === "dqty") this._typeQty(ok);
    }, true);
    // Text from older items ("6x 1.5 l") is selected on entering the field, so typing replaces it.
    root.addEventListener("focusin", (e) => {
      const el = e.target;
      if ((el.name === "dqty" || el.name === "qnum") && amountText(el.value) !== el.value) el.select();
    });
    composer.addEventListener("keydown", (e) => {
      if (e.target.name !== "dqty") return;
      if (e.key === "Enter") { e.preventDefault(); root.querySelector(".add").requestSubmit(); }
      else if (e.key === "Escape") input.focus();
    });
    composer.addEventListener("focusout", (e) => { if (e.target.name === "dqty") this._leaveDraft(); });
    input.addEventListener("focus", () => { this._focused = true; this._renderSuggestions(); });
    // Leaving the field hides the composer, and the page below moves up. While a mouse button is down that
    // waits until it is released and the click is handled, or the click would land elsewhere and be lost (#6).
    root.querySelector(".wrap").addEventListener("pointerdown", () => { this._pointerDown = true; }, true);
    if (!this._pointerUp) {
      this._pointerUp = () => { this._pointerDown = false; };
      window.addEventListener("pointerup", this._pointerUp, true);
      window.addEventListener("pointercancel", this._pointerUp, true);
    }
    input.addEventListener("blur", () => this._leaveDraft());
    input.addEventListener("keydown", (e) => {
      const n = this._suggestions().length;
      if (e.key === "ArrowDown" && n) { this._hi = (this._hi + 1) % n; this._renderSuggestions(); e.preventDefault(); }
      else if (e.key === "ArrowUp" && n) { this._hi = (this._hi - 1 + n) % n; this._renderSuggestions(); e.preventDefault(); }
      else if (e.key === "Escape") { input.value = ""; this._draft = null; this._dropDraftExtras(); this._renderSuggestions(); }
    });
    root.querySelector(".wrap").addEventListener("click", (e) => this._click(e));
    root.querySelector(".tabs").addEventListener("scroll", () => this._tabsFade(), { passive: true });
    // Swipe between lists: a quick sideways move of one finger anywhere, except where something scrolls sideways
    // itself (tabs, section chips) or takes text, and not from the screen edges (the phone's back gesture).
    const wrap = root.querySelector(".wrap");
    wrap.addEventListener("touchstart", (e) => {
      const t = e.touches[0];
      this._touch = e.touches.length === 1 && this._swipeAllowed() && !e.target.closest(".tabs, .catrow, .composer, .sugg, input, textarea, dialog")
        && t.clientX > 24 && t.clientX < innerWidth - 24 ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
    }, { passive: true });
    wrap.addEventListener("touchend", (e) => {
      const s = this._touch, t = e.changedTouches[0];
      this._touch = null;
      if (!s || !t || Date.now() - s.at > 800) return;
      const dx = t.clientX - s.x, dy = t.clientY - s.y;
      if (Math.abs(dx) >= 60 && Math.abs(dx) > 2 * Math.abs(dy)) this._stepList(dx < 0 ? 1 : -1);
    }, { passive: true });
    wrap.addEventListener("touchcancel", () => { this._touch = null; }, { passive: true });
    // A picture for the item being typed: kept until it is added. The file field stays outside the composer, so
    // no redraw removes it while the camera or the gallery is open.
    const draftFile = root.querySelector(".draftfile");
    draftFile.addEventListener("change", async () => {
      const file = draftFile.files && draftFile.files[0];
      draftFile.value = "";
      if (!file) return;
      try {
        const blob = await this.shrinkImage(file);
        if (this._draftPic) URL.revokeObjectURL(this._draftPic.url);
        this._draftPic = { blob, url: URL.createObjectURL(blob) };
      } catch (e) {
        this._toast(this.t("picture_bad"));
      }
      this._renderSuggestions();
    });
    const dialog = root.querySelector("dialog.sheet");
    // Escape closes the dialog. The event comes late: if a new sheet is open by then, keep it.
    dialog.addEventListener("close", () => { if (this._sheet && !dialog.open) { this._sheet = null; this._render(); } });
    // A click on the backdrop lands on the dialog itself.
    dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
    // In the sections sheet: a new section (form), renames (on change).
    root.addEventListener("submit", (e) => {
      if (e.target.dataset.form !== "newcat") return;
      e.preventDefault();
      const field = e.target.querySelector("input"), name = field.value.trim();
      if (name) this._send({ type: "basket/category/add", name });
      field.value = "";
    });
    root.addEventListener("change", (e) => {
      if (e.target.dataset && e.target.dataset.ownorder !== undefined) {
        const state = this._state(), list = state && this._currentList(state);
        // On: start from the shared order. Off: back to the shared order.
        if (list) this._send({ type: "basket/category/order", list_id: list.id, order: e.target.checked ? state.categories.map((c) => c.id) : null });
        return;
      }
      if (e.target.dataset && e.target.dataset.picfile !== undefined) {
        const file = e.target.files && e.target.files[0], state = this._state(), list = state && this._currentList(state);
        const item = list && this._sheet && (state.items[list.id] || []).find((i) => i.id === this._sheet.id);
        if (file && item) this._uploadPicture(file, item.name);
        return;
      }
      const id = e.target.dataset && e.target.dataset.catname, name = e.target.value.trim();
      if (id && name) this._send({ type: "basket/category/add", name, category_id: id });
    });
    this._built = true;
  }

  _suggestions() {
    const state = this._state(), list = state && this._currentList(state);
    if (!list || !this._input || !this._input.value.trim()) return [];
    const typed = parseEntry(this._input.value).name;
    const open = new Set((state.items[list.id] || []).filter((i) => !i.done).map((i) => memoryKey(i.name)));
    open.add(memoryKey(typed)); // the typed name itself is not a suggestion
    return suggest(state.memory, typed, open, 4);
  }

  /** A picked suggestion fills the field and the composer; + adds it. */
  _pickSuggestion(entry) {
    const typed = parseEntry(this._input.value);
    this._input.value = entry.name + (typed.quantity ? " " + typed.quantity : "");
    this._draft = null;
    this._syncDraft();
    this._hi = -1;
  }

  _renderSuggestions() {
    const box = this.shadowRoot.querySelector(".sugg");
    if (!box) return;
    const state = this._state();
    const s = this._suggestions();
    box.hidden = !s.length;
    setHtml(box, s.map((e, n) => {
      const cat = state.categories.find((c) => c.id === e.category);
      return `<button type="button" data-sugg="${n}" class="${n === this._hi ? "hi" : ""}"><span>${esc(e.name)}</span>
        <span class="q">${esc(this._qtyLabel(e.quantity))}</span><span class="c">${cat ? esc(this._catName(cat)) : ""}</span></button>`;
    }).join(""));
    this._renderComposer(state);
    this._renderQuick(state);
  }

  /** Under the field while typing: the section (one scrollable row) and the quantity. */
  _renderComposer(state) {
    const box = this.shadowRoot.querySelector(".composer");
    // Shown while the field has the focus or text: the new item being made.
    const typing = !!(state && this._input && (this._input.value.trim() || this._focused || this._draftPic || this._draftOpen.note || this._draftOpen.link) && this._currentList(state));
    box.hidden = !typing;
    for (const box of this.shadowRoot.querySelectorAll(".dfield")) box.hidden = !(typing && this._draftOpen[box.dataset.f]);
    if (!typing) { setHtml(box, ""); return; }
    const d = this._syncDraft();
    const chip = (id, label, n) => `<button type="button" class="chip ${(id || null) === d.cat ? "on" : ""}" data-dcat="${esc(id)}">${n >= 0 ? `<i style="background:${hue(n)}"></i>` : ""}${esc(label)}</button>`;
    const left = box.querySelector(".catrow") ? box.querySelector(".catrow").scrollLeft : 0;
    // A redraw replaces the amount field: keep the focus and the caret in it.
    const amount = this.shadowRoot.activeElement, inAmount = !!amount && amount.name === "dqty";
    const caret = inAmount ? [amount.selectionStart, amount.selectionEnd] : null;
    // "Other" first: it is what a new item gets unless a section is picked.
    const changed = setHtml(box, `<div class="catrow">${chip("", this.t("other"), -1)}${this._cats(state, this._currentList(state)).map(({ c, n }) => chip(c.id, this._catName(c), n)).join("")}</div>`
      + this._qtyRow("add", d.num, d.unit, d.text, d.typed)
      + `<div class="dpic">${this._draftPic
        ? `<span class="pic"><img src="${esc(this._draftPic.url)}" alt=""></span><button type="button" class="chip" data-act="draftpicdel">${icon("x")}${esc(this.t("picture_remove"))}</button>`
        : `<button type="button" class="chip" data-act="draftpic">${icon("camera")}${esc(this.t("picture_add"))}</button>`}`
      + `<button type="button" class="chip ${d.important ? "on" : ""}" data-act="dimp" aria-pressed="${d.important}"><b class="ex">!</b>${esc(this.t("important"))}</button>`
      + ["note", "link"].map((f) => this._draftOpen[f]
        ? `<button type="button" class="chip" data-dfield="${f}" data-open="1">${icon("x")}${esc(this.t(f + "_remove"))}</button>`
        : `<button type="button" class="chip" data-dfield="${f}">${icon(f)}${esc(this.t(f + "_add"))}</button>`).join("") + `</div>`);
    if (!changed) return;
    if (inAmount) {
      const el = box.querySelector('[name="dqty"]');
      el.focus();
      try { el.setSelectionRange(...caret); } catch (x) { /* ignore */ }
    }
    const row = box.querySelector(".catrow"), on = row.querySelector(".chip.on");
    // Keep the row where the user left it; bring a section from the memory into view.
    row.scrollLeft = left;
    if (on && !d.catSet) {
      const r = row.getBoundingClientRect(), c = on.getBoundingClientRect();
      if (c.left < r.left || c.right > r.right) on.scrollIntoView({ block: "nearest", inline: "center" });
    }
  }

  /** The chip row under the empty field: often bought items, added with one tap. */
  _renderQuick(state) {
    const box = this.shadowRoot.querySelector(".quick");
    const list = state && this._currentList(state);
    if (!list) { box.hidden = true; return; }
    const items = state.items[list.id] || [];
    let html = "";
    if (this._focused && !this._input.value.trim()) {
      const open = new Set(items.filter((i) => !i.done).map((i) => memoryKey(i.name)));
      const top = Object.entries(state.memory).filter(([k, e]) => e && e.count > 0 && !open.has(k))
        .sort((a, b) => b[1].count - a[1].count || (b[1].last_bought || 0) - (a[1].last_bought || 0)).slice(0, 10);
      if (top.length) html = `<span class="lbl">${esc(this.t("frequent"))}</span>`
        + top.map(([k, e]) => `<button class="chip" data-quick="${esc(k)}">${icon("plus")}${esc(e.name)}</button>`).join("");
    }
    box.hidden = !html;
    if (!setHtml(box, html)) return;
    box.querySelectorAll(".chip svg").forEach((s) => { s.style.width = "14px"; s.style.height = "14px"; });
  }

  _render() {
    if (!this.isConnected) return;
    if (!this._built) this._build();
    this._snow(this._snowOn);
    const root = this.shadowRoot, state = this._state();
    const body = root.querySelector(".body"), tabs = root.querySelector(".tabs");
    root.querySelector(".add").hidden = !state;
    this._renderStatus();
    if (!state) {
      setHtml(tabs, "");
      setHtml(body, `<div class="state">${esc(this._error ? this.t("error", { msg: this._error }) : this.t("loading"))}</div>`);
      root.querySelector(".quick").hidden = true;
      root.querySelector(".composer").hidden = true;
      return;
    }
    const list = this._currentList(state);
    const swipe = this._swipeMode(), pick = !this._fixedList && !this._mouse && !swipe;
    root.querySelector(".bar > .newlist").hidden = !!this._fixedList || pick;
    const listsBtn = root.querySelector(".bar > .lists");
    listsBtn.hidden = !pick;
    setHtml(listsBtn, icon("lists") + state.lists.length);
    const dots = root.querySelector(".dots"), showDots = swipe && state.lists.length > 1;
    dots.hidden = !showDots;
    setHtml(dots, showDots ? state.lists.map((l) => `<i class="${list && l.id === list.id ? "on" : ""}"></i>`).join("") : "");
    setHtml(tabs, this._fixedList ? `<div class="tab on">${esc(list ? list.name : this._fixedList)}</div>`
      : state.lists.map((l) => {
        const open = (state.items[l.id] || []).filter((i) => !i.done).length;
        return `<button class="tab ${list && l.id === list.id ? "on" : ""}" data-list="${esc(l.id)}">${l.private ? icon("lock") : ""}${esc(l.name)}<span class="n">${open || ""}</span></button>`;
      }).join("") + `<button class="tab" data-act="newlist" title="${esc(this.t("new_list"))}">${icon("plus")}<span class="lbl">${esc(this.t("new_list"))}</span></button>`);
    setHtml(root.querySelector(".ltitle"), list ? `<span>${esc(list.name)}</span>${list.private ? icon("lock") : ""}
      <button class="icon menu" title="${esc(this.t("menu"))}">${icon("dots")}</button>` : "");
    setHtml(body, list ? this._renderList(state, list) : `<div class="empty">${esc(this.t("no_list", { name: this._fixedList || "" }))}</div>`);
    this._tabsView(list);
    this._renderSuggestions();
    // The sheet is a modal dialog (always on screen, also on a long card).
    // Keep what is typed in it when a change from elsewhere re-renders it.
    const dialog = root.querySelector("dialog.sheet"), keep = new Map();
    const fieldKey = (el) => el.name || (el.dataset && el.dataset.catname && "cat:" + el.dataset.catname);
    let focus = null;
    const html = this._sheet ? this._renderSheet(state, list) : "";
    if (html !== dialog._html && this._sheet && this._sheet === this._sheetShown) {
      dialog.querySelectorAll("input").forEach((el) => {
        const k = fieldKey(el);
        if (k) keep.set(k, el.type === "checkbox" ? el.checked : el.value);
        if (k && el === root.activeElement) focus = { k, start: el.selectionStart, end: el.selectionEnd };
      });
    }
    this._sheetShown = this._sheet;
    const changed = setHtml(dialog, html);
    if (html && !dialog.open) {
      try { dialog.showModal(); } catch (e) { dialog.setAttribute("open", ""); }
      dialog.focus(); // not the close button: no focus ring, no keyboard on phones
    }
    else if (!html && dialog.open) dialog.close();
    if (changed) dialog.querySelectorAll("input").forEach((el) => {
      const k = fieldKey(el);
      if (!keep.has(k)) return;
      if (el.type === "checkbox") el.checked = keep.get(k); else el.value = keep.get(k);
      if (focus && focus.k === k) { el.focus(); try { el.setSelectionRange(focus.start, focus.end); } catch (e) { /* not a text field */ } }
    });
    const toast = root.querySelector(".toast");
    setHtml(toast, this._toastMsg ? `<span>${esc(this._toastMsg)}</span>`
      + (this._undo ? `<button class="undo" data-act="undo">${icon("undo")}${esc(this.t("undo"))}</button>` : "") : "");
    try { if (this._toastMsg) toast.showPopover(); else toast.hidePopover(); } catch (e) { toast.hidden = !this._toastMsg; }
  }

  /** One line on top: offline, changes waiting or being sent. Nothing when all is sent. */
  _renderStatus() {
    const box = this.shadowRoot.querySelector(".status");
    const n = this._pending.filter((p) => !p._sent).length;
    let text = "";
    if (this._offline) text = n ? this.t("offline_waiting", { n }) : this.t("offline");
    else if (n && this._server) text = this.t("syncing", { n });
    box.hidden = !text;
    box.className = "status" + (this._offline ? " off" : "");
    setHtml(box, text ? `<i></i><span>${esc(text)}</span>` : "");
  }

  /** How long ago an item was added, short ("3 d", "2 wk"); empty for today. Counted in calendar days. */
  _age(ms) {
    if (!ms) return "";
    const day = (t) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };
    const days = day(Date.now()) - day(ms);
    if (days < 1) return "";
    if (days < 7) return this.t("age_d", { n: days });
    if (days < 60) return this.t("age_w", { n: Math.floor(days / 7) });
    return this.t("age_m", { n: Math.floor(days / 30) });
  }

  /** A time for people: "today 09:12", "yesterday 18:40", "12 Dec 14:05" (with the year if not this one). */
  _when(ms) {
    const d = new Date(ms), now = new Date(), lang = this._locale;
    const time = d.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
    const sameDay = (a, b) => a.toDateString() === b.toDateString();
    if (sameDay(d, now)) return this.t("today_at", { time });
    if (sameDay(d, new Date(now.getTime() - 86400000))) return this.t("yesterday_at", { time });
    const date = d.toLocaleDateString(lang, { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
    return `${date} ${time}`;
  }

  /** Who added an item and when, and its last change, under the editor's title. */
  _itemMeta(item) {
    if (!item.added) return "";
    const t = (k, v) => esc(this.t(k, v));
    let text = item.added_by ? t("added_by", { when: this._when(item.added), who: item.added_by }) : t("added", { when: this._when(item.added) });
    if (item.changed && item.changed - item.added > 60000) text += " \u00b7 " + t("changed", { when: this._when(item.changed) });
    return `<p class="meta">${text}</p>`;
  }

  /** Settings of this device (localStorage), such as the basket open or snow. */
  _pref(key) {
    try { return localStorage.getItem(`basket:${key}`); } catch (e) { return null; }
  }

  /** The shop app keeps the screen on (a dashboard does not: keepAwakeOption). The phone drops the lock when
   * the app is hidden; the app asks again when it is visible. */
  get keepAwakeOption() { return false; }

  _keepAwake() {
    const want = this.keepAwakeOption && this._awakeOn && this.isConnected && document.visibilityState === "visible"
      && !!(navigator.wakeLock && navigator.wakeLock.request);
    if (want && !this._wakeLock && !this._wakeAsking) {
      this._wakeAsking = true;
      navigator.wakeLock.request("screen")
        .then((lock) => { this._wakeLock = lock; lock.addEventListener("release", () => { if (this._wakeLock === lock) this._wakeLock = null; }); })
        .catch(() => { /* not allowed now (battery saver); asked again when the app is shown */ })
        .finally(() => { this._wakeAsking = false; });
    } else if (!want && this._wakeLock) {
      this._wakeLock.release().catch(() => {});
      this._wakeLock = null;
    }
  }

  _setPref(key, value) {
    try { localStorage.setItem(`basket:${key}`, value); } catch (e) { /* private mode: not kept */ }
  }

  /** Snow falling over Basket (off by default, switched in the list menu). Still flakes when the device asks
   * for reduced motion. Runs only while shown: animation frames stop in a hidden tab. */
  _snow(on) {
    const canvas = this.shadowRoot && this.shadowRoot.querySelector("canvas.snow");
    if (!canvas) return;
    if (!on) {
      canvas.hidden = true;
      if (this._snowFrame) cancelAnimationFrame(this._snowFrame);
      this._snowFrame = 0;
      this._snowRunning = false;
      return;
    }
    if (this._snowRunning) return;
    this._snowRunning = true;
    canvas.hidden = false;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ctx = canvas.getContext("2d");
    const sprites = [0, 1, 2].map((kind) => snowflakeSprite(kind));
    let flakes = [], w = 0, h = 0, last = 0;
    const flake = (top) => ({
      // mostly small flakes, a few up to 12 px
      x: Math.random() * w, y: top ? -12 : Math.random() * h, size: [3, 4, 5, 6, 7, 8, 10, 12][Math.floor(Math.random() * 8)],
      sprite: sprites[Math.floor(Math.random() * 3)], vy: 14 + Math.random() * 22,
      sway: Math.random() * 6.28, swayV: 0.4 + Math.random() * 0.8,
      turn: Math.random() * 6.28, turnV: (Math.random() - 0.5) * 0.8,
    });
    const frame = (time) => {
      if (!this._snowRunning) return;
      const dpr = devicePixelRatio || 1, cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (cw !== w || ch !== h) {
        w = cw; h = ch;
        canvas.width = w * dpr; canvas.height = h * dpr;
        const count = Math.min(70, Math.round((w * h) / 14000));
        flakes = Array.from({ length: count }, () => flake(false));
      }
      const dt = last ? Math.min(0.05, (time - last) / 1000) : 0;
      last = time;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const f of flakes) {
        if (!still) {
          f.y += f.vy * dt;
          f.sway += f.swayV * dt;
          f.x += Math.sin(f.sway) * 14 * dt;
          f.turn += f.turnV * dt;
          if (f.y > h + 12) Object.assign(f, flake(true));
        }
        const c = Math.cos(f.turn) * dpr * f.size / 32, sn = Math.sin(f.turn) * dpr * f.size / 32;
        ctx.setTransform(c, sn, -sn, c, f.x * dpr, f.y * dpr);
        ctx.drawImage(f.sprite, -32, -32);
      }
      this._snowFrame = still ? 0 : requestAnimationFrame(frame);
    };
    this._snowFrame = requestAnimationFrame(frame);
  }

  /** Show the link to the shop app (not in the shop app itself). */
  get showAppLink() { return true; }

  /** Where the shop app is: Home Assistant's external address (works at home and away), and this one. */
  _appUrls() {
    const urls = [];
    const ext = this._hass && this._hass.config && this._hass.config.external_url;
    if (ext) {
      try { urls.push({ key: "app_away", url: new URL("basket-app/", ext.replace(/\/*$/, "/")).href }); } catch (e) { /* not a URL */ }
    }
    // this file is <Home Assistant>/basket_files/basket-ui.js
    const here = new URL("../basket-app/", import.meta.url).href;
    if (!urls.some((u) => u.url === here)) urls.push({ key: urls.length ? "app_here" : "app_this", url: here });
    return urls;
  }

  // --- pictures (they belong to the item name in the memory) ---

  _imageId(state, item) { return ((state.memory || {})[memoryKey(item.name)] || {}).image || null; }

  /** A picture's address to show, or null while it loads (the view is drawn again when it is there). */
  _imageSrc(id) {
    const images = this._images || (this._images = new Map());
    const v = images.get(id);
    if (v) return v;
    if (v === undefined && this._backend) {
      images.set(id, null);
      this.loadImage(id)
        .then((blob) => { images.set(id, URL.createObjectURL(blob)); this._render(); })
        .catch(() => images.set(id, false)); // tried again when the connection is back
    }
    return null;
  }

  /** The picture file: from Home Assistant (the shop app keeps them, see basket-app.js). */
  async loadImage(id) {
    const res = await this._backend.fetch(`/api/basket/image/${id}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  }

  /** The link of an item name (memory), only if it is a web address. */
  _link(state, item) {
    const url = ((state.memory || {})[memoryKey(item.name)] || {}).link;
    return url && webUrl(url) === url ? url : "";
  }

  _linkButton(state, item) {
    const url = this._link(state, item);
    return url ? `<a class="lnk" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(this.t("link_open"))}">${icon("link")}</a>` : "";
  }

  _thumb(state, item) {
    const id = this._imageId(state, item);
    if (!id) return "";
    const src = this._imageSrc(id);
    return `<button class="thumb" data-pic="${esc(item.id)}" title="${esc(this.t("picture"))}">${src ? `<img src="${esc(src)}" alt="">` : icon("image")}</button>`;
  }

  _sheetPicture(state, item, sh) {
    const t = (k) => esc(this.t(k)), id = this._imageId(state, item), src = id && this._imageSrc(id);
    return `<div class="field"><span>${t("picture")}</span></div><div class="picrow">`
      + (id ? `<div class="pic">${src ? `<img src="${esc(src)}" alt="">` : ""}</div>` : "")
      + (sh.uploading ? `<span class="note">${t("uploading")}</span>`
        : `<label class="btn">${icon("camera")}${t(id ? "picture_change" : "picture_add")}<input type="file" accept="image/*" data-picfile hidden></label>`
          + (id ? `<button class="btn" data-act="picdel">${t("picture_remove")}</button>` : ""))
      + `</div>`;
  }

  shrinkImage(file) { return shrinkImage(file); }

  // --- import from another to-do list ---

  async _openImport() {
    if (this._offline) { this._toast(this.t("needs_connection")); return; }
    const sheet = this._sheet = { kind: "import", sources: null };
    this._render();
    try {
      const r = await this._backend.call({ type: "basket/import/sources" });
      sheet.sources = (r && r.sources) || [];
      if (sheet.sources.length === 1) sheet.pick = 0;
    } catch (err) {
      sheet.sources = [];
      this._toast(this.t("not_saved", { msg: (err && err.message) || err }));
    }
    this._render();
  }

  async _import(list) {
    const sheet = this._sheet, src = sheet && sheet.sources && sheet.sources[sheet.pick];
    if (!src || !list || sheet.busy) return;
    sheet.busy = true;
    this._render();
    try {
      const r = await this._backend.call({ type: "basket/import", list_id: list.id, entity_id: src.entity_id });
      this._toast(this.t("import_done", { n: r.added }) + (r.skipped ? " " + this.t("import_skipped", { n: r.skipped }) : ""));
      if (this._sheet === sheet) this._sheet = null;
    } catch (err) {
      sheet.busy = false;
      this._toast(this.t("not_saved", { msg: (err && err.message) || err }));
    }
    this._render();
  }

  /** Make the picture small on the phone, then send it. */
  async _uploadPicture(file, name) {
    if (this._offline) { this._toast(this.t("needs_connection")); return; }
    const sh = this._sheet;
    if (sh) sh.uploading = true;
    this._render();
    let blob = null;
    try { blob = await this.shrinkImage(file); } catch (e) { this._toast(this.t("picture_bad")); }
    if (blob) await this._sendPicture(blob, name);
    if (sh) sh.uploading = false;
    this._render();
  }

  /** Send a (small) picture for an item name. */
  async _sendPicture(blob, name) {
    if (this._offline) { this._toast(this.t("picture_offline")); return; }
    try {
      const res = await this._backend.fetch(`/api/basket/image?name=${encodeURIComponent(name)}`,
        { method: "POST", body: blob, headers: { "Content-Type": blob.type } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { image } = await res.json();
      // Shown at once; the server's memory event brings the id to everyone.
      (this._images || (this._images = new Map())).set(image, URL.createObjectURL(blob));
      this._render();
    } catch (err) {
      this._toast(this.t("not_saved", { msg: (err && err.message) || err }));
    }
  }

  /** Drop the picture and the link of the item being typed. */
  _dropDraftExtras() {
    if (this._draftPic) URL.revokeObjectURL(this._draftPic.url);
    this._draftPic = null;
    this._draftOpen = { note: false, link: false };
  }

  /** The sections in the order of this list's shop (its own order, or the shared one), each with its index in the
   * shared order, which picks its color: a section has the same color in every list. */
  _cats(state, list) {
    const all = state.categories.map((c, n) => ({ c, n }));
    const own = list && list.category_order;
    if (!own) return all;
    const pos = new Map(own.map((id, k) => [id, k]));
    return all.sort((a, b) => (pos.get(a.c.id) ?? 1e6 + a.n) - (pos.get(b.c.id) ?? 1e6 + b.n));
  }

  _renderList(state, list) {
    const items = state.items[list.id] || [];
    const open = items.filter((i) => !i.done), done = items.filter((i) => i.done);
    const row = (i) => `<div class="item ${i.done ? "done" : ""} ${i.pending ? "pending" : ""} ${i.important && !i.done ? "important" : ""}">
      <button class="tick" data-tick="${esc(i.id)}" aria-label="${esc(this.t(i.done ? "untick" : "tick"))}">${icon("check")}</button>
      <button class="main" data-tick="${esc(i.id)}">${i.important ? `<span class="imp" title="${esc(this.t("important"))}">!</span>` : ""}<span class="nm"><span class="name">${esc(i.name)}</span>${i.note ? `<span class="inote">${esc(i.note)}</span>` : ""}</span><span class="qty">${esc(this._qtyLabel(i.quantity))}</span>${!i.done && this._age(i.added) ? `<span class="age" title="${esc(this._when(i.added))}">${esc(this._age(i.added))}</span>` : ""}</button>
      ${this._linkButton(state, i)}${this._thumb(state, i)}<button class="icon edit" data-edit="${esc(i.id)}" title="${esc(this.t("edit"))}">${icon("pen")}</button></div>`;
    let html = "";
    if (!open.length) html += `<div class="empty">${esc(this.t(done.length ? "all_done" : "empty"))}</div>`;
    const known = new Set(state.categories.map((c) => c.id));
    if (list.sort === "name") {
      const coll = new Intl.Collator(this._locale, { sensitivity: "base", numeric: true });
      open.sort((a, b) => coll.compare(a.name, b.name));
    }
    const groups = this._cats(state, list).map(({ c, n }) => ({ c, n, items: open.filter((i) => i.category === c.id) }));
    groups.push({ c: null, n: -1, items: open.filter((i) => !i.category || !known.has(i.category)) });
    for (const g of groups) {
      if (!g.items.length) continue;
      g.items.sort((a, b) => !!b.important - !!a.important); // important ones first in their section (stable)
      html += `<div class="sec"><i style="background:${g.c ? hue(g.n) : "var(--b-ring)"}"></i>${esc(this._catName(g.c))}<span class="n">${g.items.length}</span></div>`
        + g.items.map(row).join("");
    }
    if (done.length) {
      done.sort((a, b) => (b.done_at || 0) - (a.done_at || 0));
      html += `<div class="basket ${this._basketOpen ? "open" : ""}"><div class="head">
        <button class="t" data-act="basket">${icon("right")}${esc(this.t("in_basket", { n: done.length }))}</button>
        <button class="link" data-act="clear">${esc(this.t("clear"))}</button></div>
        ${this._basketOpen ? done.map(row).join("") : ""}</div>`;
    }
    return html;
  }

  _renderSheet(state, list) {
    const sh = this._sheet, t = (k, v) => esc(this.t(k, v));
    const head = (title) => `<h3>${esc(title)}<button class="icon x" data-act="close" title="${t("close")}">${icon("x")}</button></h3>`;
    let inner = "";
    if (sh.kind === "item") {
      const item = list && (state.items[list.id] || []).find((i) => i.id === sh.id);
      if (!item) { this._sheet = null; return ""; }
      const cat = sh.category !== undefined ? sh.category : item.category;
      inner = head(this.t("edit_item")) + this._itemMeta(item)
        + `<label class="field"><span>${t("name")}</span><input name="name" value="${esc(sh.name ?? item.name)}" maxlength="200"></label>`
        + `<div class="field"><span>${t("quantity")}</span></div>` + this._sheetQty(sh, item)
        + `<div class="field"><span>${t("section")}</span></div><div class="chips">`
        + this._cats(state, list).map(({ c, n }) => `<button class="chip ${c.id === cat ? "on" : ""}" data-pick="${esc(c.id)}"><i style="background:${hue(n)}"></i>${esc(this._catName(c))}</button>`).join("")
        + `<button class="chip ${!cat ? "on" : ""}" data-pick="">${t("other")}</button></div>`
        + `<label class="field"><span>${t("note")}</span><input name="note" value="${esc(item.note || "")}" maxlength="500" placeholder="${t("note_hint")}"></label>`
        + `<label class="check"><input type="checkbox" name="important" ${item.important ? "checked" : ""}>${t("important")}</label>`
        + `<label class="field"><span>${t("link")}</span><input name="link" type="url" inputmode="url" autocomplete="off" value="${esc(this._link(state, item))}" placeholder="https://" maxlength="2000"></label>`
        + this._sheetPicture(state, item, sh)
        + `<div class="row"><button class="btn warn" data-act="delitem">${t("delete")}</button><button class="btn" data-act="close">${t("cancel")}</button><button class="btn main" data-act="saveitem">${t("save")}</button></div>`;
    } else if (sh.kind === "import" && list) {
      const src = sh.sources;
      inner = head(this.t("import_title", { list: list.name })) + `<p class="note">${t("import_text")}</p>`
        + (!src ? `<p class="note">${t("loading")}</p>`
          : !src.length ? `<p class="note">${t("import_none")}</p>`
          : `<div class="chips">${src.map((s, n) => `<button class="chip ${sh.pick === n ? "on" : ""}" data-impsrc="${n}">${esc(s.name)}${s.open !== null && s.open !== undefined ? ` <span class="n">${t("import_open", { n: s.open })}</span>` : ""}</button>`).join("")}</div>`)
        + `<div class="row"><button class="btn" data-act="close">${t("cancel")}</button>`
        + `<button class="btn main" data-act="importgo" ${sh.pick === undefined || sh.busy ? "disabled" : ""}>${t(sh.busy ? "loading" : "import_go")}</button></div>`;
    } else if (sh.kind === "pic") {
      const item = list && (state.items[list.id] || []).find((i) => i.id === sh.id);
      const id = item && this._imageId(state, item);
      if (!id) { this._sheet = null; return ""; }
      const src = this._imageSrc(id);
      inner = head(item.name) + `<button class="picbig" data-act="close">${src ? `<img src="${esc(src)}" alt="${esc(item.name)}">` : esc(this.t("loading"))}</button>`;
    } else if (sh.kind === "pick") {
      inner = head(this.t("lists"))
        + state.lists.map((l) => {
          const open = (state.items[l.id] || []).filter((i) => !i.done).length;
          return `<button class="pick ${list && l.id === list.id ? "on" : ""}" data-list="${esc(l.id)}">${icon(l.private ? "lock" : "lists")}<span>${esc(l.name)}</span><span class="n">${open || ""}</span></button>`;
        }).join("")
        + `<button class="pick more" data-act="newlist">${icon("plus")}${t("new_list")}</button>`
        + (state.lists.length > 1 ? `<button class="pick more" data-act="lists">${icon("updown")}${t("list_order")}</button>` : "");
    } else if (sh.kind === "lists") {
      const lists = state.lists;
      inner = head(this.t("list_order"))
        + lists.map((l, n) => `<div class="cat"><span class="lname">${l.private ? icon("lock") : ""}${esc(l.name)}</span>
          <button class="icon" data-listmove="${esc(l.id)}:-1" ${n === 0 ? "disabled" : ""} title="${t("up")}">${icon("up")}</button>
          <button class="icon" data-listmove="${esc(l.id)}:1" ${n === lists.length - 1 ? "disabled" : ""} title="${t("down")}">${icon("down")}</button></div>`).join("");
    } else if (sh.kind === "cats") {
      const cats = this._cats(state, list), own = !!(list && list.category_order);
      inner = head(this.t("sections"))
        + (list && state.lists.length > 1 ? `<label class="check"><input type="checkbox" data-ownorder ${own ? "checked" : ""}>${t("own_order", { list: list.name })}</label>` : "")
        + `<p class="note">${t(own ? "sections_note_own" : "sections_note")}</p>`
        + cats.map(({ c, n }, k) => `<div class="cat"><i style="background:${hue(n)}"></i><input data-catname="${esc(c.id)}" value="${esc(this._catName(c))}" maxlength="60">
          <button class="icon" data-catmove="${esc(c.id)}:-1" ${k === 0 ? "disabled" : ""} title="${t("up")}">${icon("up")}</button>
          <button class="icon" data-catmove="${esc(c.id)}:1" ${k === cats.length - 1 ? "disabled" : ""} title="${t("down")}">${icon("down")}</button>
          <button class="icon" data-catdel="${esc(c.id)}" title="${t("delete")}">${icon("x")}</button></div>`).join("")
        + `<form class="add" data-form="newcat" style="padding:12px 0 0"><input name="cat" placeholder="${t("new_section")}" maxlength="60"><button class="go" type="submit">${icon("plus")}</button></form>`;
    } else if (sh.kind === "list" && list) {
      inner = head(list.name)
        + (list.created ? `<p class="meta">${t("created", { when: this._when(list.created) })}${list.changed && list.changed - list.created > 60000 ? " \u00b7 " + t("list_changed", { when: this._when(list.changed) }) : ""}</p>` : "")
        + `<label class="field"><span>${t("list_name")}</span><input name="lname" value="${esc(list.name)}" maxlength="100"></label>`
        + (list.mine ? `<label class="check"><input type="checkbox" name="private" ${list.private ? "checked" : ""}>${t("private")}</label><p class="note">${t("private_note")}</p>` : "")
        + `<div class="chips"><button class="chip" data-act="cats">${icon("sections")}${t("sections")}</button>`
        + `<button class="chip ${list.sort === "name" ? "on" : ""}" data-act="sortaz" aria-pressed="${list.sort === "name"}">${icon("az")}${t("sort_az")}</button>`
        + (state.lists.length > 1 ? `<button class="chip" data-act="lists">${icon("updown")}${t("list_order")}</button>` : "")
        + `<button class="chip" data-act="import">${icon("import")}${t("import")}</button>`
        + (this.showAppLink ? `<button class="chip" data-act="app">${icon("phone")}${t("shop_app")}</button>` : "")
        + (!this.classList.contains("wide") && !this._fixedList && !this._mouse ? `<button class="chip ${this._swipeOn ? "on" : ""}" data-act="swipe" aria-pressed="${this._swipeOn}">${icon("swipe")}${t("swipe_lists")}</button>` : "")
        + (this.keepAwakeOption && navigator.wakeLock ? `<button class="chip ${this._awakeOn ? "on" : ""}" data-act="awake" aria-pressed="${this._awakeOn}">${icon("sun")}${t("screen_on")}</button>` : "")
        + `<button class="chip ${this._snowOn ? "on" : ""}" data-act="snow" aria-pressed="${this._snowOn}">${icon("snow")}${t("snow")}</button></div>`
        + `<div class="row"><button class="btn warn" data-act="dellist">${t(sh.confirm ? "delete_sure" : "delete_list")}</button><button class="btn" data-act="close">${t("cancel")}</button><button class="btn main" data-act="savelist">${t("save")}</button></div>`;
    } else if (sh.kind === "clear") {
      const n = list ? (state.items[list.id] || []).filter((i) => i.done).length : 0;
      if (!n) { this._sheet = null; return ""; }
      inner = head(this.t("clear_title")) + `<p class="note">${t("clear_text", { n })}</p>`
        + `<div class="row"><button class="btn" data-act="close">${t("cancel")}</button><button class="btn danger" data-act="clearyes">${t("clear_yes", { n })}</button></div>`;
    } else if (sh.kind === "app") {
      const urls = this._appUrls(), pick = urls[Math.min(sh.pick || 0, urls.length - 1)];
      inner = head(this.t("shop_app")) + `<p class="note">${t("shop_app_text")}</p>`
        + (urls.length > 1 ? `<div class="chips">${urls.map((u, n) => `<button class="chip ${u === pick ? "on" : ""}" data-apppick="${n}">${t(u.key)}</button>`).join("")}</div>` : "")
        + `<div class="qr">${qrSvg(pick.url, { label: esc(pick.url) })}</div><p class="appurl">${esc(pick.url)}</p>`
        + `<p class="note">${t("shop_app_install")}</p>`
        + `<div class="row"><button class="btn" data-act="close">${t("close")}</button><a class="btn main" href="${esc(pick.url)}" target="_blank" rel="noopener">${t("open")}</a></div>`;
    } else if (sh.kind === "new") {
      inner = head(this.t("new_list"))
        + `<label class="field"><span>${t("list_name")}</span><input name="lname" maxlength="100"></label>`
        + `<label class="check"><input type="checkbox" name="private">${t("private")}</label><p class="note">${t("private_note")}</p>`
        + `<div class="row"><button class="btn" data-act="close">${t("cancel")}</button><button class="btn main" data-act="createlist">${t("create")}</button></div>`;
    }
    return inner;
  }

  /** The quantity buttons of the item editor; the amount is a number field (older items may keep free text, such as "6x 1.5 l"). */
  _sheetQty(sh, item) {
    if (sh.unit === undefined) {
      const q = parseQty(item.quantity);
      sh.unit = q ? q.unit : "pcs";
      sh.qnum = q ? (q.num ? this._qtyLabel(formatQty(q.num, q.unit)).split(" ")[0] : "") : item.quantity;
    }
    const q = parseQty(sh.qnum);
    return this._qtyRow("sheet", q ? q.num : 0, sh.unit, q ? "" : sh.qnum);
  }

  /** The quantity text from the editor's field and unit. */
  _sheetQuantity() {
    const raw = String(this._val("qnum") ?? "").trim();
    if (!raw) return "";
    // Older items may keep their free text ("6x 1.5 l") until the amount is changed.
    if (amountText(raw) !== raw) return raw;
    const n = Number(raw.replace(",", "."));
    return Number.isFinite(n) ? formatQty(n, this._sheet.unit) : "";
  }

  _val(name) {
    const el = this.shadowRoot.querySelector(`dialog.sheet [name="${name}"]`);
    return el ? (el.type === "checkbox" ? el.checked : el.value) : undefined;
  }

  _click(e) {
    const el = e.target.closest("button");
    if (!el) return;
    const state = this._state(), list = state && this._currentList(state);
    const d = el.dataset;
    if (d.list) { this._showList(d.list); return; }
    if (d.sugg !== undefined) { const s = this._suggestions()[+d.sugg]; if (s) this._pickSuggestion(s); this._input.focus(); this._render(); return; }
    if (d.quick) { const m = state.memory[d.quick]; if (m) this._addRemembered(m); this._render(); return; }
    if (d.dfield) { // open or close the note or link field of the item being typed
      const f = d.dfield, el = this._draftInputs[f];
      this._draftOpen[f] = !d.open;
      if (!d.open) el.value = "";
      this._renderSuggestions();
      (d.open ? this._input : el).focus();
      return;
    }
    if (d.dcat !== undefined) { Object.assign(this._syncDraft(), { cat: d.dcat || null, catSet: true }); this._renderSuggestions(); return; }
    if (d.qstep || d.unit) { this._qtyClick(el, d); return; }
    if (d.tick && list) { const i = state.items[list.id].find((x) => x.id === d.tick); if (i) this._tick(i, list); return; }
    if (d.edit) { this._sheet = { kind: "item", id: d.edit }; this._render(); return; }
    if (d.pic) { this._sheet = { kind: "pic", id: d.pic }; this._render(); return; }
    if (d.pick !== undefined) {
      Object.assign(this._sheet, { name: this._val("name"), qnum: this._val("qnum"), category: d.pick || null });
      this._render(); return;
    }
    if (d.catmove) {
      const [id, dir] = d.catmove.split(":"), order = this._cats(state, list).map(({ c }) => c.id), n = order.indexOf(id), m = n + +dir;
      if (n < 0 || m < 0 || m >= order.length) return;
      [order[n], order[m]] = [order[m], order[n]];
      // A list with its own order (another shop) changes only that; else the shared order.
      if (list && list.category_order) this._send({ type: "basket/category/order", list_id: list.id, order });
      else this._send({ type: "basket/category/order", order });
      return;
    }
    if (d.impsrc !== undefined) { this._sheet.pick = +d.impsrc; this._render(); return; }
    if (d.apppick !== undefined) { this._sheet.pick = +d.apppick; this._render(); return; }
    if (d.listmove) {
      const [id, dir] = d.listmove.split(":"), order = state.lists.map((l) => l.id), n = order.indexOf(id), m = n + +dir;
      if (n < 0 || m < 0 || m >= order.length) return;
      [order[n], order[m]] = [order[m], order[n]];
      this._send({ type: "basket/list/order", order }); return;
    }
    if (d.catdel) { this._send({ type: "basket/category/delete", category_id: d.catdel }); return; }
    switch (d.act) {
      case "close": this._sheet = null; this._render(); return;
      case "basket": this._basketOpen = !this._basketOpen; this._setPref("basket-open", this._basketOpen ? "1" : "0"); this._render(); return;
      case "clear": this._sheet = { kind: "clear" }; this._render(); return;
      case "clearyes": {
        this._sheet = null;
        const ids = list ? state.items[list.id].filter((i) => i.done).map((i) => i.id) : [];
        if (ids.length) this._deleteItems(list, state, ids, this.t("cleared", { n: ids.length }));
        else this._render();
        return;
      }
      case "sortaz": if (list) this._send({ type: "basket/list/update", list_id: list.id, sort: list.sort === "name" ? "added" : "name" }); return;
      case "import": this._openImport(); return;
      case "importgo": this._import(list); return;
      case "draftpic": this.shadowRoot.querySelector(".draftfile").click(); return;
      case "draftpicdel": {
        if (this._draftPic) URL.revokeObjectURL(this._draftPic.url);
        this._draftPic = null; this._renderSuggestions(); this._input.focus(); return;
      }
      case "picdel": {
        const item = list && (state.items[list.id] || []).find((i) => i.id === this._sheet.id);
        if (item) this._send({ type: "basket/image/delete", name: item.name });
        return;
      }
      case "awake": this._awakeOn = !this._awakeOn; this._setPref("awake", this._awakeOn ? "1" : "0"); this._keepAwake(); this._render(); return;
      case "pick": this._sheet = { kind: "pick" }; this._render(); return;
      case "swipe": this._swipeOn = !this._swipeOn; this._setPref("swipe", this._swipeOn ? "1" : "0"); this._render(); return;
      case "snow": this._snowOn = !this._snowOn; this._setPref("snow", this._snowOn ? "1" : "0"); this._render(); return;
      case "newlist": this._sheet = { kind: "new" }; this._render(); setTimeout(() => this.shadowRoot.querySelector('.sheet [name="lname"]')?.focus()); return;
      case "cats": this._sheet = { kind: "cats" }; this._render(); return;
      case "lists": this._sheet = { kind: "lists" }; this._render(); return;
      case "app": this._sheet = { kind: "app", pick: 0 }; this._render(); return;
      case "saveitem": {
        const item = state.items[list.id].find((i) => i.id === this._sheet.id);
        const name = String(this._val("name") || "").trim(), quantity = this._sheetQuantity();
        const link = webUrl(this._val("link"));
        if (link === null) { this._toast(this.t("link_bad")); return; }
        const category = this._sheet.category !== undefined ? this._sheet.category : item.category;
        const op = { type: "basket/item/update", list_id: list.id, item_id: item.id };
        if (name && name !== item.name) op.name = name;
        if (quantity !== (item.quantity || "")) op.quantity = quantity;
        if (category !== item.category) op.category = category;
        const note = String(this._val("note") || "").trim(), important = !!this._val("important");
        if (note !== (item.note || "")) op.note = note;
        if (important !== !!item.important) op.important = important;
        this._sheet = null;
        // The link belongs to the item name (as the picture), so a renamed item takes it to its new name.
        const target = name || item.name, mem = state.memory[memoryKey(target)];
        const linkOp = link !== ((mem && mem.link) || "") ? { type: "basket/link/set", name: target, url: link || null } : null;
        if (Object.keys(op).length > 3) this._send(op);
        if (linkOp) this._send(linkOp);
        if (Object.keys(op).length <= 3 && !linkOp) this._render();
        return;
      }
      case "delitem": {
        const item = state.items[list.id].find((i) => i.id === this._sheet.id);
        this._sheet = null;
        if (item) this._deleteItems(list, state, [item.id], this.t("deleted", { name: item.name }));
        this._render(); return;
      }
      case "undo": {
        const undo = this._undo;
        this._toastMsg = null; this._undo = null; clearTimeout(this._toastTimer);
        if (undo) undo(); else this._render();
        return;
      }
      case "dimp": { const d = this._syncDraft(); d.important = !d.important; this._renderSuggestions(); return; }
      case "savelist": {
        const op = { type: "basket/list/update", list_id: list.id };
        const name = String(this._val("lname") || "").trim();
        if (name && name !== list.name) op.name = name;
        const priv = this._val("private");
        if (priv !== undefined && priv !== list.private) op.private = priv;
        this._sheet = null;
        if (Object.keys(op).length > 2) this._send(op); else this._render();
        return;
      }
      case "dellist":
        if (!this._sheet.confirm) { this._sheet.confirm = true; this._render(); return; }
        this._sheet = null; this._send({ type: "basket/list/delete", list_id: list.id }); return;
      case "createlist": {
        const name = String(this._val("lname") || "").trim();
        if (!name) return;
        const priv = !!this._val("private");
        this._sheet = null;
        Promise.resolve(this._backend.call({ type: "basket/list/create", name, private: priv }))
          .then((r) => { if (r && r.list) { this._listId = r.list.id; try { localStorage.setItem(this.storageKey, r.list.id); } catch (x) { /* ignore */ } } this._render(); })
          .catch((err) => this._toast(this.t("not_saved", { msg: (err && err.message) || err })));
        this._render();
        return;
      }
    }
    if (el.classList.contains("menu") && list) { this._sheet = { kind: "list" }; this._render(); }
  }

  /** The amount typed in the composer: a number for the chosen unit. */
  _typeQty(raw) {
    const q = this._syncDraft();
    q.typed = raw;
    q.qtySet = true;
    const n = Number(raw.replace(",", "."));
    Object.assign(q, { num: Number.isFinite(n) ? n : 0, text: "" });
    const typed = parseEntry(this._input.value);
    if (typed.quantity) this._input.value = typed.name;
    this._renderSuggestions();
  }

  /** The focus is in the item being typed: the add field or the composer's amount. */
  _inDraft() {
    const el = this.shadowRoot.activeElement;
    return el === this._input || (!!el && el.name === "dqty");
  }

  /** The focus left the add field or the amount: hide the composer unless it went to the other one. */
  _leaveDraft() {
    const hide = () => {
      if (this._inDraft()) return; // back in the field, in the amount, or the amount was redrawn
      if (this._draft) this._draft.typed = null; // show the amount as it is kept
      this._focused = false;
      this._renderSuggestions();
    };
    if (!this._pointerDown) { setTimeout(hide, 200); return; }
    const later = () => {
      window.removeEventListener("pointerup", later, true);
      window.removeEventListener("pointercancel", later, true);
      setTimeout(hide); // after the click event
    };
    window.addEventListener("pointerup", later, true);
    window.addEventListener("pointercancel", later, true);
  }

  /** - / + and the unit buttons, in the composer or in the item editor. */
  _qtyClick(el, d) {
    const scope = el.closest(".qrow").dataset.scope;
    if (scope === "add") {
      const q = this._syncDraft();
      q.typed = null;
      if (q.text) Object.assign(q, { text: "", num: 0 });
      if (d.unit) { q.num = convertQty(q.num, q.unit, d.unit); q.unit = d.unit; }
      else q.num = stepQty(q.num, q.unit, +d.qstep);
      q.qtySet = true;
      // A quantity typed in the field would override the buttons: take it out of the text.
      const typed = parseEntry(this._input.value);
      if (typed.quantity) this._input.value = typed.name;
      this._renderSuggestions();
      return;
    }
    // In the editor the amount is a field: change it in place (a re-render would keep the old text).
    const field = this.shadowRoot.querySelector('dialog.sheet [name="qnum"]');
    const sh = this._sheet;
    let num = Number(String(field.value).replace(",", "."));
    if (!Number.isFinite(num)) num = 0;
    if (d.unit) {
      num = convertQty(num, sh.unit, d.unit);
      sh.unit = d.unit;
      el.parentNode.querySelectorAll(".unit").forEach((u) => u.classList.toggle("on", u === el));
    } else {
      num = stepQty(num, sh.unit, +d.qstep);
    }
    field.value = num ? this._num(num) : "";
    sh.qnum = field.value;
  }
}
