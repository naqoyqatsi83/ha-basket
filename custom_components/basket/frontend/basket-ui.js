// Basket UI: the shopping list view shared by the dashboard card and the
// shop app. Plain JavaScript, no build step.
//
// A subclass provides the connection with setBackend({subscribe, call}):
//   subscribe(onEvent) -> Promise<unsubscribe>   (basket/subscribe events)
//   call(msg) -> Promise<result>                 (other basket/... commands)
// The view keeps the server state and a queue of changes not yet confirmed
// ("pending"); what it shows is the server state with the pending changes
// applied on top. The shop app will keep that queue while offline.

import { translate } from "./basket-i18n.js";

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
.bar { display: flex; align-items: center; gap: 6px; padding: 10px 10px 0; }
.tabs { display: flex; gap: 6px; overflow-x: auto; flex: 1; scrollbar-width: none; }
.tabs::-webkit-scrollbar { display: none; }
.tab { white-space: nowrap; padding: 7px 14px; border-radius: 18px; background: var(--b-soft); font-weight: 500; display: flex; gap: 6px; align-items: center; }
.tab.on { background: var(--b-accent); color: var(--b-on-accent); }
.tab .n { font-size: 12px; opacity: .75; }
.tab svg { width: 14px; height: 14px; }
.tab .lbl, .ltitle { display: none; }
/* Wide (a panel, or a big card): the lists in a column on the left, like the to-do page. */
:host(.wide) .wrap { display: grid; grid-template-columns: 250px minmax(0, 1fr); align-content: start; }
:host(.wide) .bar { grid-column: 1; grid-row: 1 / span 5; flex-direction: column; align-items: stretch; padding: 12px 8px;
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
:host(.wide) .add, :host(.wide) .quick, :host(.wide) .body, :host(.wide) .ltitle { grid-column: 2; }
:host(.wide) .add { padding: 12px 16px; }
:host(.wide) .sugg { left: 16px; right: 68px; }
.icon { width: 36px; height: 36px; border-radius: 18px; display: grid; place-items: center; color: var(--secondary-text-color, #6b6c75); }
.icon:hover { background: var(--b-soft); }
.add { display: flex; gap: 8px; padding: 10px; position: relative; }
.add input { flex: 1; min-width: 0; height: 44px; border-radius: 22px; border: 1px solid var(--divider-color, #d6d6dd); background: var(--b-field);
  padding: 0 16px; outline: none; font-size: 16px; }
.add input:focus { border-color: var(--b-accent); }
.add .go { width: 44px; height: 44px; border-radius: 22px; background: var(--b-accent); color: var(--b-on-accent); display: grid; place-items: center; }
.sugg { position: absolute; left: 10px; right: 62px; top: 56px; z-index: 3; background: var(--b-pop); border-radius: 14px;
  box-shadow: 0 6px 24px rgba(0,0,0,.18); overflow: hidden; }
.sugg button { display: flex; width: 100%; padding: 11px 16px; gap: 10px; align-items: baseline; text-align: left; }
.sugg button.hi, .sugg button:hover { background: var(--b-soft); }
.sugg .q, .sugg .c { color: var(--secondary-text-color, #6b6c75); font-size: 13px; }
.sugg .c { margin-left: auto; }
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
.item .qty { color: var(--secondary-text-color, #6b6c75); font-size: 14px; white-space: nowrap; }
.item.done .name { text-decoration: line-through; color: var(--secondary-text-color, #6b6c75); }
.item .edit { opacity: .55; }
.item.pending .name::after { content: ""; display: inline-block; width: 6px; height: 6px; border-radius: 3px; background: var(--b-accent); margin-left: 6px; vertical-align: middle; }
.empty { padding: 28px 16px; text-align: center; color: var(--secondary-text-color, #6b6c75); }
.basket { border-top: 1px solid var(--divider-color, #e3e3e8); margin-top: 6px; }
.basket .head { display: flex; align-items: center; padding: 6px 8px 6px 16px; gap: 8px; }
.basket .head .t { flex: 1; text-align: left; font-weight: 500; display: flex; gap: 6px; align-items: center; padding: 8px 0; }
.basket .head .t svg { transition: transform .15s; }
.basket.open .head .t svg { transform: rotate(90deg); }
.link { color: var(--b-accent); font-weight: 500; padding: 8px; }
dialog.sheet { border: 0; padding: 16px; margin: auto auto 0; width: min(100%, 520px); max-width: 100%; max-height: 85vh;
  border-radius: 16px 16px 0 0; background: var(--b-pop); color: var(--primary-text-color, #1c1d21); overflow-y: auto; }
@media (min-width: 600px) { dialog.sheet { margin: auto; border-radius: 16px; } }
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
.btn.main { background: var(--b-accent); color: var(--b-on-accent); }
.btn.warn { color: var(--error-color, #c62828); margin-right: auto; }
.cat { display: flex; align-items: center; gap: 4px; border-bottom: 1px solid var(--divider-color, #ececf0); }
.cat i { width: 10px; height: 10px; border-radius: 3px; margin: 0 6px; flex: none; }
.cat input { flex: 1; min-width: 0; border: 0; background: none; padding: 12px 4px; outline: none; }
.cat .icon { width: 34px; height: 34px; }
.cat .icon[disabled] { opacity: .25; cursor: default; }
.check { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; }
.check input { width: 20px; height: 20px; accent-color: var(--b-accent); }
.note { font-size: 13px; color: var(--secondary-text-color, #6b6c75); margin: -4px 0 12px; }
.toast { inset: auto 12px 16px; margin: 0 auto; max-width: 480px; border: 0; background: #323338; color: #fff; padding: 12px 16px; border-radius: 10px; font-size: 14px; }
.state { padding: 24px 16px; color: var(--secondary-text-color, #6b6c75); text-align: center; }
`;

const ICON = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  dots: '<circle cx="12" cy="5.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="18.5" r="1.2"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sections: '<path d="M4 6h16M4 12h10M4 18h13"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24">${ICON[name]}</svg>`;

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The memory key of an item name: as the integration makes it. */
export const memoryKey = (name) => String(name).trim().split(/\s+/).join(" ").toLowerCase();

/** A new random id, also where crypto.randomUUID is missing (plain http). */
export const newId = () =>
  Array.from((globalThis.crypto || {}).getRandomValues ? crypto.getRandomValues(new Uint8Array(16)) : Array.from({ length: 16 }, () => Math.random() * 256),
    (b) => (b & 255).toString(16).padStart(2, "0")).join("");

/** Split "milk 2 l" into name and quantity. A number with an optional unit at the end is the quantity. */
export function parseEntry(text) {
  const t = String(text).trim().split(/\s+/).join(" ");
  const m = t.match(/^(.*\S)\s+((?:\d+(?:[.,]\d+)?|\d+\/\d+)\s*(?:x|pcs|pc|ks|g|dkg|kg|ml|dl|l|pack|pkg|bal)?\.?)$/i)
    || t.match(/^((?:\d+(?:[.,]\d+)?)\s*(?:x|pcs|ks|g|dkg|kg|ml|dl|l)\.?)\s+(\D.*)$/i);
  if (!m) return { name: t, quantity: "" };
  return /^\d/.test(m[1]) && m[2] && !/^\d/.test(m[2]) ? { name: m[2], quantity: m[1] } : { name: m[1], quantity: m[2] };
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
        done: !!op.done, done_at: op.done ? op.changed_at : null, pending: true });
      break;
    }
    case "basket/item/update":
    case "basket/item/tick": {
      const item = find();
      if (!item) break;
      for (const f of ["name", "quantity", "category"]) if (f in op) item[f] = op[f];
      const done = op.type === "basket/item/tick" ? op.done !== false : op.done;
      if (done !== undefined) { item.done = done; item.done_at = done ? op.changed_at : null; }
      item.pending = true;
      break;
    }
    case "basket/item/delete":
      if (items) state.items[op.list_id] = items.filter((i) => !op.item_ids.includes(i.id));
      break;
    case "basket/category/order": {
      const pos = new Map(op.order.map((id, n) => [id, n]));
      state.categories = [...state.categories].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
      break;
    }
  }
  return state;
}

const PALETTE = ["#3fae5a", "#d08a2c", "#4a7bd0", "#c4473f", "#3aa6b9", "#8a5cc7", "#c9a227", "#6b8e23", "#d0609b", "#7d8590"];
const hue = (n) => PALETTE[n % PALETTE.length];

export class BasketView extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._server = null; // {lists, items, categories, memory}
    this._pending = [];
    this._lang = "en";
    this._listId = null;
    this._fixedList = null;
    this._sheet = null; // {kind: "item"|"cats"|"list"|"new", ...}
    this._basketOpen = false;
    this._askCat = null; // item id whose section to ask after adding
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

  set lang(lang) {
    const l = String(lang || "en").slice(0, 2);
    if (l !== this._lang) { this._lang = l; this._built = false; this._render(); }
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
        call: (msg) => this._hass.callWS(msg),
      });
    }
  }

  /** From this width on, the lists are a column on the left. */
  get wideFrom() { return 700; }

  connectedCallback() {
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
  }

  disconnectedCallback() {
    if (this._resize) this._resize.disconnect();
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
    } else if (ev.memory) {
      for (const [k, v] of Object.entries(ev.memory)) {
        if (v) this._server.memory[k] = v; else delete this._server.memory[k];
      }
    }
    this._render();
  }

  // --- state ---

  t(key, vars) { return translate(this._lang, key, vars); }

  _state() {
    if (!this._server) return null;
    const s = structuredClone(this._server);
    for (const op of this._pending) applyOp(s, op);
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

  /** Send a change: shown at once, confirmed (or dropped with a message) when the server answers. */
  _send(op) {
    if (op.type.startsWith("basket/item/")) op.changed_at = op.changed_at || Date.now();
    const optimistic = /^basket\/(item|category\/order)/.test(op.type);
    if (optimistic) this._pending.push(op);
    this._render();
    const { type, ...rest } = op;
    return Promise.resolve(this._backend.call({ type, ...rest }))
      .catch((err) => { this._toast(this.t("not_saved", { msg: (err && err.message) || err })); })
      .finally(() => {
        if (optimistic) this._pending = this._pending.filter((p) => p !== op);
        this._render();
      });
  }

  _toast(msg) {
    this._toastMsg = msg;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { this._toastMsg = null; this._render(); }, 4000);
    this._render();
  }

  // --- actions ---

  _addText(text, extra = {}) {
    const state = this._state(), list = state && this._currentList(state);
    if (!list) return;
    const { name, quantity } = parseEntry(text);
    if (!name) return;
    const items = state.items[list.id] || [];
    const open = items.find((i) => !i.done && memoryKey(i.name) === memoryKey(name));
    if (open) {
      // Already on the list: update the quantity instead of a second line.
      if (quantity) this._send({ type: "basket/item/update", list_id: list.id, item_id: open.id, quantity });
      this._toast(this.t("already", { name: open.name }));
      return;
    }
    const done = items.find((i) => i.done && memoryKey(i.name) === memoryKey(name));
    if (done) {
      const op = { type: "basket/item/tick", list_id: list.id, item_id: done.id, done: false };
      this._send(op);
      if (quantity) this._send({ type: "basket/item/update", list_id: list.id, item_id: done.id, quantity });
      return;
    }
    const op = { type: "basket/item/add", list_id: list.id, item_id: newId(), name, ...extra };
    if (quantity) op.quantity = quantity;
    const mem = state.memory[memoryKey(name)];
    this._askCat = mem && mem.category ? null : op.item_id;
    this._send(op);
  }

  _tick(item, list) {
    this._send({ type: "basket/item/tick", list_id: list.id, item_id: item.id, done: !item.done });
  }

  // --- rendering ---

  _build() {
    this.shadowRoot.innerHTML = `<style>${css}</style><div class="wrap">
      <div class="bar"><div class="tabs"></div>
        <button class="icon menu" title="${esc(this.t("menu"))}">${icon("dots")}</button></div>
      <div class="ltitle"></div>
      <form class="add"><input class="entry" autocomplete="off" enterkeyhint="done" placeholder="${esc(this.t("add_placeholder"))}">
        <button class="go" type="submit" title="${esc(this.t("add"))}">${icon("plus")}</button><div class="sugg" hidden></div></form>
      <div class="chips quick" hidden></div><div class="body"></div>
      <dialog class="sheet" tabindex="-1"></dialog><div class="toast" popover="manual"></div></div>`;
    const root = this.shadowRoot, input = root.querySelector(".entry");
    this._input = input;
    root.querySelector(".add").addEventListener("submit", (e) => {
      e.preventDefault();
      const s = this._suggestions();
      if (this._hi >= 0 && s[this._hi]) this._pickSuggestion(s[this._hi]);
      else if (input.value.trim()) { this._addText(input.value); input.value = ""; }
      this._hi = -1;
      this._render();
    });
    input.addEventListener("input", () => { this._hi = -1; this._renderSuggestions(); });
    input.addEventListener("focus", () => { this._focused = true; this._renderSuggestions(); });
    input.addEventListener("blur", () => setTimeout(() => { this._focused = false; this._renderSuggestions(); }, 200));
    input.addEventListener("keydown", (e) => {
      const n = this._suggestions().length;
      if (e.key === "ArrowDown" && n) { this._hi = (this._hi + 1) % n; this._renderSuggestions(); e.preventDefault(); }
      else if (e.key === "ArrowUp" && n) { this._hi = (this._hi - 1 + n) % n; this._renderSuggestions(); e.preventDefault(); }
      else if (e.key === "Escape") { input.value = ""; this._renderSuggestions(); }
    });
    root.querySelector(".wrap").addEventListener("click", (e) => this._click(e));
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
      const id = e.target.dataset && e.target.dataset.catname, name = e.target.value.trim();
      if (id && name) this._send({ type: "basket/category/add", name, category_id: id });
    });
    this._built = true;
  }

  _suggestions() {
    const state = this._state(), list = state && this._currentList(state);
    if (!list || !this._input || !this._input.value.trim()) return [];
    const open = new Set((state.items[list.id] || []).filter((i) => !i.done).map((i) => memoryKey(i.name)));
    return suggest(state.memory, parseEntry(this._input.value).name, open);
  }

  _pickSuggestion(entry) {
    const typed = parseEntry(this._input.value);
    this._addText(entry.name + (typed.quantity ? " " + typed.quantity : ""));
    this._input.value = "";
    this._hi = -1;
  }

  _renderSuggestions() {
    const box = this.shadowRoot.querySelector(".sugg");
    if (!box) return;
    const state = this._state();
    const s = this._suggestions();
    box.hidden = !s.length || !this._focused;
    box.innerHTML = s.map((e, n) => {
      const cat = state.categories.find((c) => c.id === e.category);
      return `<button type="button" data-sugg="${n}" class="${n === this._hi ? "hi" : ""}"><span>${esc(e.name)}</span>
        <span class="q">${esc(e.quantity || "")}</span><span class="c">${cat ? esc(this._catName(cat)) : ""}</span></button>`;
    }).join("");
    this._renderQuick(state);
  }

  /** The chip row under the input: the section of a new item, or frequent items. */
  _renderQuick(state) {
    const box = this.shadowRoot.querySelector(".quick");
    const list = state && this._currentList(state);
    if (!list) { box.hidden = true; return; }
    const items = state.items[list.id] || [];
    const ask = this._askCat && items.find((i) => i.id === this._askCat && !i.category && !i.done);
    let html = "";
    if (ask) {
      html = `<span class="lbl">${esc(this.t("section_for", { name: ask.name }))}</span>`
        + state.categories.map((c, n) => `<button class="chip" data-setcat="${esc(c.id)}" data-item="${esc(ask.id)}"><i style="background:${hue(n)}"></i>${esc(this._catName(c))}</button>`).join("")
        + `<button class="icon" data-act="noask" title="${esc(this.t("close"))}">${icon("x")}</button>`;
    } else if (this._focused && !this._input.value.trim()) {
      const open = new Set(items.filter((i) => !i.done).map((i) => memoryKey(i.name)));
      const top = Object.entries(state.memory).filter(([k, e]) => e && e.count > 0 && !open.has(k))
        .sort((a, b) => b[1].count - a[1].count || (b[1].last_bought || 0) - (a[1].last_bought || 0)).slice(0, 10);
      if (top.length) html = `<span class="lbl">${esc(this.t("frequent"))}</span>`
        + top.map(([k, e]) => `<button class="chip" data-quick="${esc(k)}">${icon("plus")}${esc(e.name)}</button>`).join("");
    }
    box.hidden = !html;
    box.innerHTML = html;
    box.querySelectorAll(".chip svg").forEach((s) => { s.style.width = "14px"; s.style.height = "14px"; });
  }

  _render() {
    if (!this.isConnected) return;
    if (!this._built) this._build();
    const root = this.shadowRoot, state = this._state();
    const body = root.querySelector(".body"), tabs = root.querySelector(".tabs");
    root.querySelector(".add").hidden = !state;
    if (!state) {
      tabs.innerHTML = "";
      body.innerHTML = `<div class="state">${esc(this._error ? this.t("error", { msg: this._error }) : this.t("loading"))}</div>`;
      root.querySelector(".quick").hidden = true;
      return;
    }
    const list = this._currentList(state);
    tabs.innerHTML = this._fixedList ? `<div class="tab on">${esc(list ? list.name : this._fixedList)}</div>`
      : state.lists.map((l) => {
        const open = (state.items[l.id] || []).filter((i) => !i.done).length;
        return `<button class="tab ${list && l.id === list.id ? "on" : ""}" data-list="${esc(l.id)}">${l.private ? icon("lock") : ""}${esc(l.name)}<span class="n">${open || ""}</span></button>`;
      }).join("") + `<button class="tab" data-act="newlist" title="${esc(this.t("new_list"))}">${icon("plus")}<span class="lbl">${esc(this.t("new_list"))}</span></button>`;
    root.querySelector(".ltitle").innerHTML = list ? `<span>${esc(list.name)}</span>${list.private ? icon("lock") : ""}
      <button class="icon menu" title="${esc(this.t("menu"))}">${icon("dots")}</button>` : "";
    body.innerHTML = list ? this._renderList(state, list) : `<div class="empty">${esc(this.t("no_list", { name: this._fixedList || "" }))}</div>`;
    this._renderSuggestions();
    // The sheet is a modal dialog (always on screen, also on a long card).
    // Keep what is typed in it when a change from elsewhere re-renders it.
    const dialog = root.querySelector("dialog.sheet"), keep = new Map();
    const fieldKey = (el) => el.name || (el.dataset && el.dataset.catname && "cat:" + el.dataset.catname);
    let focus = null;
    if (this._sheet && this._sheet === this._sheetShown) {
      dialog.querySelectorAll("input").forEach((el) => {
        const k = fieldKey(el);
        if (k) keep.set(k, el.type === "checkbox" ? el.checked : el.value);
        if (k && el === root.activeElement) focus = { k, start: el.selectionStart, end: el.selectionEnd };
      });
    }
    const html = this._sheet ? this._renderSheet(state, list) : "";
    this._sheetShown = this._sheet;
    dialog.innerHTML = html;
    if (html && !dialog.open) {
      try { dialog.showModal(); } catch (e) { dialog.setAttribute("open", ""); }
      dialog.focus(); // not the close button: no focus ring, no keyboard on phones
    }
    else if (!html && dialog.open) dialog.close();
    dialog.querySelectorAll("input").forEach((el) => {
      const k = fieldKey(el);
      if (!keep.has(k)) return;
      if (el.type === "checkbox") el.checked = keep.get(k); else el.value = keep.get(k);
      if (focus && focus.k === k) { el.focus(); try { el.setSelectionRange(focus.start, focus.end); } catch (e) { /* not a text field */ } }
    });
    const toast = root.querySelector(".toast");
    toast.textContent = this._toastMsg || "";
    try { if (this._toastMsg) toast.showPopover(); else toast.hidePopover(); } catch (e) { toast.hidden = !this._toastMsg; }
  }

  _renderList(state, list) {
    const items = state.items[list.id] || [];
    const open = items.filter((i) => !i.done), done = items.filter((i) => i.done);
    const row = (i) => `<div class="item ${i.done ? "done" : ""} ${i.pending ? "pending" : ""}">
      <button class="tick" data-tick="${esc(i.id)}" aria-label="${esc(this.t(i.done ? "untick" : "tick"))}">${icon("check")}</button>
      <button class="main" data-tick="${esc(i.id)}"><span class="name">${esc(i.name)}</span><span class="qty">${esc(i.quantity || "")}</span></button>
      <button class="icon edit" data-edit="${esc(i.id)}" title="${esc(this.t("edit"))}">${icon("pen")}</button></div>`;
    let html = "";
    if (!open.length) html += `<div class="empty">${esc(this.t(done.length ? "all_done" : "empty"))}</div>`;
    const cats = state.categories, known = new Set(cats.map((c) => c.id));
    const groups = cats.map((c, n) => ({ c, n, items: open.filter((i) => i.category === c.id) }));
    groups.push({ c: null, n: -1, items: open.filter((i) => !i.category || !known.has(i.category)) });
    for (const g of groups) {
      if (!g.items.length) continue;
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
      inner = head(this.t("edit_item"))
        + `<label class="field"><span>${t("name")}</span><input name="name" value="${esc(sh.name ?? item.name)}" maxlength="200"></label>`
        + `<label class="field"><span>${t("quantity")}</span><input name="quantity" value="${esc(sh.quantity ?? item.quantity ?? "")}" maxlength="50" placeholder="${t("quantity_hint")}"></label>`
        + `<div class="field"><span>${t("section")}</span></div><div class="chips">`
        + state.categories.map((c, n) => `<button class="chip ${c.id === cat ? "on" : ""}" data-pick="${esc(c.id)}"><i style="background:${hue(n)}"></i>${esc(this._catName(c))}</button>`).join("")
        + `<button class="chip ${!cat ? "on" : ""}" data-pick="">${t("other")}</button></div>`
        + `<div class="row"><button class="btn warn" data-act="delitem">${t("delete")}</button><button class="btn" data-act="close">${t("cancel")}</button><button class="btn main" data-act="saveitem">${t("save")}</button></div>`;
    } else if (sh.kind === "cats") {
      const cats = state.categories;
      inner = head(this.t("sections")) + `<p class="note">${t("sections_note")}</p>`
        + cats.map((c, n) => `<div class="cat"><i style="background:${hue(n)}"></i><input data-catname="${esc(c.id)}" value="${esc(this._catName(c))}" maxlength="60">
          <button class="icon" data-catmove="${esc(c.id)}:-1" ${n === 0 ? "disabled" : ""} title="${t("up")}">${icon("up")}</button>
          <button class="icon" data-catmove="${esc(c.id)}:1" ${n === cats.length - 1 ? "disabled" : ""} title="${t("down")}">${icon("down")}</button>
          <button class="icon" data-catdel="${esc(c.id)}" title="${t("delete")}">${icon("x")}</button></div>`).join("")
        + `<form class="add" data-form="newcat" style="padding:12px 0 0"><input name="cat" placeholder="${t("new_section")}" maxlength="60"><button class="go" type="submit">${icon("plus")}</button></form>`;
    } else if (sh.kind === "list" && list) {
      inner = head(list.name)
        + `<label class="field"><span>${t("list_name")}</span><input name="lname" value="${esc(list.name)}" maxlength="100"></label>`
        + (list.mine ? `<label class="check"><input type="checkbox" name="private" ${list.private ? "checked" : ""}>${t("private")}</label><p class="note">${t("private_note")}</p>` : "")
        + `<button class="chip" data-act="cats" style="margin-bottom:14px">${icon("sections")}${t("sections")}</button>`
        + `<div class="row"><button class="btn warn" data-act="dellist">${t(sh.confirm ? "delete_sure" : "delete_list")}</button><button class="btn" data-act="close">${t("cancel")}</button><button class="btn main" data-act="savelist">${t("save")}</button></div>`;
    } else if (sh.kind === "new") {
      inner = head(this.t("new_list"))
        + `<label class="field"><span>${t("list_name")}</span><input name="lname" maxlength="100"></label>`
        + `<label class="check"><input type="checkbox" name="private">${t("private")}</label><p class="note">${t("private_note")}</p>`
        + `<div class="row"><button class="btn" data-act="close">${t("cancel")}</button><button class="btn main" data-act="createlist">${t("create")}</button></div>`;
    }
    return inner;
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
    if (d.list) { this._listId = d.list; try { localStorage.setItem(this.storageKey, d.list); } catch (x) { /* ignore */ } this._askCat = null; this._render(); return; }
    if (d.sugg !== undefined) { const s = this._suggestions()[+d.sugg]; if (s) this._pickSuggestion(s); this._input.focus(); this._render(); return; }
    if (d.quick) { const m = state.memory[d.quick]; if (m) this._addText(m.name); this._render(); return; }
    if (d.tick && list) { const i = state.items[list.id].find((x) => x.id === d.tick); if (i) this._tick(i, list); return; }
    if (d.edit) { this._sheet = { kind: "item", id: d.edit }; this._render(); return; }
    if (d.setcat !== undefined && list) {
      this._send({ type: "basket/item/update", list_id: list.id, item_id: d.item, category: d.setcat });
      this._askCat = null; return;
    }
    if (d.pick !== undefined) {
      Object.assign(this._sheet, { name: this._val("name"), quantity: this._val("quantity"), category: d.pick || null });
      this._render(); return;
    }
    if (d.catmove) {
      const [id, dir] = d.catmove.split(":"), order = state.categories.map((c) => c.id), n = order.indexOf(id), m = n + +dir;
      if (n < 0 || m < 0 || m >= order.length) return;
      [order[n], order[m]] = [order[m], order[n]];
      this._send({ type: "basket/category/order", order }); return;
    }
    if (d.catdel) { this._send({ type: "basket/category/delete", category_id: d.catdel }); return; }
    switch (d.act) {
      case "close": this._sheet = null; this._render(); return;
      case "noask": this._askCat = null; this._render(); return;
      case "basket": this._basketOpen = !this._basketOpen; this._render(); return;
      case "clear": if (list) this._send({ type: "basket/item/delete", list_id: list.id, item_ids: state.items[list.id].filter((i) => i.done).map((i) => i.id) }); return;
      case "newlist": this._sheet = { kind: "new" }; this._render(); setTimeout(() => this.shadowRoot.querySelector('.sheet [name="lname"]')?.focus()); return;
      case "cats": this._sheet = { kind: "cats" }; this._render(); return;
      case "saveitem": {
        const item = state.items[list.id].find((i) => i.id === this._sheet.id);
        const name = String(this._val("name") || "").trim(), quantity = String(this._val("quantity") || "").trim();
        const category = this._sheet.category !== undefined ? this._sheet.category : item.category;
        const op = { type: "basket/item/update", list_id: list.id, item_id: item.id };
        if (name && name !== item.name) op.name = name;
        if (quantity !== (item.quantity || "")) op.quantity = quantity;
        if (category !== item.category) op.category = category;
        this._sheet = null;
        if (Object.keys(op).length > 3) this._send(op); else this._render();
        return;
      }
      case "delitem": this._send({ type: "basket/item/delete", list_id: list.id, item_ids: [this._sheet.id] }); this._sheet = null; this._render(); return;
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
}
