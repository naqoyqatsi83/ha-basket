// A fake hass for the demo and the browser tests: it answers the basket/...
// websocket commands in memory, like the integration does (events first,
// then the result), with made-up data.

const DAY = 86400000;
const now = Date.now();

function memoryKey(name) {
  return String(name).trim().split(/\s+/).join(" ").toLowerCase();
}

export function demoData() {
  const cats = ["produce", "bakery", "dairy", "meat", "frozen", "pantry", "drinks", "household", "personal"]
    .map((id) => ({ id, name: null }));
  let n = 0;
  // ago: days since it was added; by: the made-up person who added it
  const item = (name, quantity, category, done = false, ago = 0, by = "Alex") => ({
    id: "demo" + String(++n).padStart(4, "0"), name, quantity, category, done, done_at: done ? now - n * 60000 : null,
    added: now - ago * DAY - n * 600000, added_by: by, changed: now - ago * DAY - n * 600000,
  });
  const memory = {};
  const remember = (name, quantity, category, count, daysAgo) => {
    memory[memoryKey(name)] = { name, quantity, category, count, last_bought: now - daysAgo * DAY };
  };
  [
    ["Milk", "2 l", "dairy", 41, 2], ["Bread", "", "bakery", 38, 1], ["Bananas", "1 kg", "produce", 30, 3],
    ["Eggs", "10", "dairy", 22, 5], ["Butter", "", "dairy", 19, 6], ["Tomatoes", "500 g", "produce", 17, 4],
    ["Coffee beans", "1 kg", "pantry", 12, 9], ["Mineral water", "6x 1.5 l", "drinks", 15, 3], ["Yogurt", "4", "dairy", 14, 4],
    ["Chicken breast", "600 g", "meat", 11, 7], ["Toilet paper", "", "household", 8, 20], ["Toothpaste", "", "personal", 5, 30],
    ["Rolls", "6", "bakery", 26, 1], ["Apples", "1 kg", "produce", 21, 6], ["Mozzarella", "2", "dairy", 9, 8],
    ["Pasta", "", "pantry", 13, 10], ["Frozen peas", "", "frozen", 4, 25], ["Dish soap", "", "household", 6, 40],
    ["Shampoo", "", "personal", 3, 50], ["Orange juice", "1 l", "drinks", 10, 5], ["Milk chocolate", "", "pantry", 7, 12],
    ["Ice cream", "", "frozen", 5, 14], ["Salmon", "", "meat", 4, 18], ["Cucumber", "", "produce", 12, 4],
  ].forEach((e) => remember(...e));
  memory["coffee beans"].image = "demo-coffee.svg"; // a picture, see DEMO_IMAGES
  memory["coffee beans"].link = "https://shop.example/coffee-beans"; // a made-up shop
  const lists = [
    { id: "groceries", name: "Groceries", private: false, mine: false, created: now - 40 * DAY, changed: now - 3600000 },
    { id: "drugstore", name: "Drugstore", private: false, mine: true, created: now - 12 * DAY, changed: now - 5 * DAY },
    { id: "party", name: "Birthday party", private: true, mine: true, created: now - 2 * DAY, changed: now - DAY },
  ];
  const items = {
    groceries: [
      item("Bananas", "1 kg", "produce"), item("Tomatoes", "500 g", "produce"), item("Cucumber", "", "produce"),
      item("Rolls", "6", "bakery"), item("Milk", "2 l", "dairy"), item("Yogurt", "4", "dairy"),
      item("Chicken breast", "600 g", "meat", false, 0, "Sam"), item("Coffee beans", "1 kg", "pantry", false, 2, "Sam"),
      item("Batteries AA", "4", null, false, 9),
      item("Bread", "", "bakery", true), item("Eggs", "10", "dairy", true), item("Butter", "", "dairy", true),
    ],
    drugstore: [item("Toothpaste", "", "personal", false, 5), item("Shampoo", "", "personal", false, 5, "Sam"),
      item("Dish soap", "", "household", false, 12)],
    party: [item("Candles", "", null, false, 1), item("Balloons", "20", null, false, 1), item("Cake", "", "bakery", false, 1, "Sam")],
  };
  Object.assign(items.groceries[6], { note: "free range" }); // a note
  Object.assign(items.groceries[8], { important: true }); // an important item
  return { lists, items, categories: cats, memory };
}

/** The fields each command accepts (besides type and id), as in the integration's websocket.py. */
export const FIELDS = {
  "basket/category/add": ["category_id", "name"],
  "basket/category/delete": ["category_id"],
  "basket/category/order": ["list_id", "order"],
  "basket/item/add": ["category", "changed_at", "done", "important", "item_id", "list_id", "name", "note", "quantity"],
  "basket/item/delete": ["changed_at", "item_ids", "list_id"],
  "basket/item/tick": ["changed_at", "done", "item_id", "list_id"],
  "basket/item/update": ["category", "changed_at", "done", "important", "item_id", "list_id", "name", "note", "quantity"],
  "basket/item/restore": ["changed_at", "item_ids", "list_id"],
  "basket/list/create": ["name", "private"],
  "basket/list/delete": ["list_id"],
  "basket/list/order": ["order"],
  "basket/list/update": ["list_id", "name", "private", "sort"],
  "basket/memory/forget": ["name"],
  "basket/image/delete": ["name"],
  "basket/link/set": ["name", "url"],
  "basket/import": ["entity_id", "list_id"],
};

// Other to-do lists in the made-up Home Assistant, to import from.
const DEMO_TODO = {
  "todo.shopping_list": { name: "Shopping list", items: [
    { summary: "Milk", status: "needs_action" }, { summary: "Dish sponges", status: "needs_action" },
    { summary: "Rice", description: "2 kg", status: "needs_action" }, { summary: "Honey", status: "completed" }] },
  "todo.chores": { name: "Chores", items: [{ summary: "Water the plants", status: "needs_action" }] },
};

// A made-up picture for the demo: a bag of coffee beans.
const DEMO_IMAGES = {
  "demo-coffee.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#f3ead8"/>
    <path d="M55 40h90l10 140H45z" fill="#6b3f22"/><path d="M55 40h90l-4 18H59z" fill="#4e2c16"/>
    <rect x="70" y="85" width="60" height="44" rx="6" fill="#f3ead8"/>
    <ellipse cx="100" cy="107" rx="14" ry="19" fill="#6b3f22"/><path d="M100 90c-6 10 6 24 0 34" stroke="#f3ead8" stroke-width="3" fill="none"/></svg>`,
};

export class FakeHass {
  constructor({ language = "en", latency = 60, data = demoData() } = {}) {
    this.language = language;
    this.locale = { language };
    this.config = { external_url: "https://home.example.org" };
    this.latency = latency;
    this.data = data;
    this.subs = new Set();
    this.log = [];
    this.images = new Map(Object.entries(DEMO_IMAGES).map(([id, svg]) => [id, new Blob([svg], { type: "image/svg+xml" })]));
    this.imageCount = 0;
    const self = this;
    this.connection = {
      subscribeMessage(cb, msg) {
        self.log.push(msg);
        self.subs.add(cb);
        setTimeout(() => cb(structuredClone(self.data)), self.latency);
        return Promise.resolve(() => self.subs.delete(cb));
      },
    };
  }

  emit(ev) {
    for (const cb of this.subs) cb(structuredClone(ev));
  }

  emitList(id) {
    const lst = this.data.lists.find((l) => l.id === id);
    if (lst) lst.changed = Date.now();
    if (lst) this.emit({ list: lst, items: this.data.items[id] });
    else this.emit({ removed: id });
  }

  remember(item) {
    const key = memoryKey(item.name), m = this.data.memory[key] || { count: 0, last_bought: null };
    Object.assign(m, { name: item.name, quantity: item.quantity });
    if (item.category) m.category = item.category;
    this.data.memory[key] = m;
    return key;
  }

  /** Like Home Assistant's hass.fetchWithAuth, for the picture upload and download (images.py). */
  fetchWithAuth(path, init = {}) {
    this.log.push({ fetch: path, method: init.method || "GET" });
    return new Promise((resolve) => setTimeout(() => {
      const url = new URL(path, "http://x"), json = (obj, status = 200) => new Response(JSON.stringify(obj), { status });
      if (url.pathname === "/api/basket/image" && init.method === "POST") {
        const name = (url.searchParams.get("name") || "").trim().split(/\s+/).join(" ");
        if (!name || !(init.body instanceof Blob)) return resolve(json({ message: "bad" }, 400));
        const id = `img${++this.imageCount}.jpg`;
        this.images.set(id, init.body);
        const key = memoryKey(name), m = this.data.memory[key] || { name, quantity: "", count: 0, last_bought: null };
        if (m.image) this.images.delete(m.image);
        m.image = id;
        this.data.memory[key] = m;
        this.emit({ memory: { [key]: m } });
        return resolve(json({ image: id }));
      }
      const m = url.pathname.match(/^\/api\/basket\/image\/(.+)$/);
      const blob = m && this.images.get(m[1]);
      resolve(blob ? new Response(blob) : json({ message: "Not found" }, 404));
    }, this.latency));
  }

  callWS(msg) {
    this.log.push(msg);
    // Like Home Assistant's schemas: an unknown field fails the whole command (tests/test_websocket.py keeps
    // this table equal to the integration's).
    const allowed = FIELDS[msg.type];
    const extra = allowed && Object.keys(msg).filter((k) => k !== "type" && k !== "id" && !allowed.includes(k));
    if (extra && extra.length) {
      return Promise.reject({ code: "invalid_format", message: `extra keys not allowed @ data['${extra[0]}']` });
    }
    return new Promise((resolve, reject) => setTimeout(() => {
      try { resolve(this.handle(msg)); } catch (err) { reject(err); }
    }, this.latency));
  }

  handle(msg) {
    const d = this.data, items = d.items[msg.list_id];
    const find = () => {
      const it = items && items.find((i) => i.id === msg.item_id);
      if (!it) throw { code: "not_found", message: "No item " + msg.item_id };
      return it;
    };
    switch (msg.type) {
      case "basket/item/add": {
        if (!items) throw { code: "not_found", message: "No list" };
        // A known item id (a phone sent its add twice) is that item, as in the integration.
        if (msg.item_id && items.some((i) => i.id === msg.item_id)) {
          return this.handle({ ...msg, type: "basket/item/update" });
        }
        const mem = d.memory[memoryKey(msg.name)] || {};
        const it = { id: msg.item_id || Math.random().toString(16).slice(2), name: msg.name.trim(),
          quantity: msg.quantity ?? mem.quantity ?? "", category: msg.category !== undefined ? msg.category : mem.category ?? null,
          done: !!msg.done, done_at: msg.done ? Date.now() : null, note: (msg.note || "").trim(), important: !!msg.important,
          added: msg.changed_at || Date.now(), added_by: "Alex", changed: msg.changed_at || Date.now() };
        items.push(it);
        const key = this.remember(it);
        this.emitList(msg.list_id);
        this.emit({ memory: { [key]: d.memory[key] } });
        return { item: it };
      }
      case "basket/item/update":
      case "basket/item/tick": {
        const it = find();
        for (const f of ["name", "quantity", "category", "note", "important"]) if (f in msg) it[f] = msg[f];
        it.changed = msg.changed_at || Date.now();
        const done = msg.type === "basket/item/tick" ? msg.done !== false : msg.done;
        if (done !== undefined && done !== it.done) {
          it.done = done;
          it.done_at = done ? Date.now() : null;
          if (done) {
            const m = d.memory[memoryKey(it.name)] || {};
            m.count = (m.count || 0) + 1;
            m.last_bought = Date.now();
            d.memory[memoryKey(it.name)] = m;
          }
        }
        const key = this.remember(it);
        this.emitList(msg.list_id);
        this.emit({ memory: { [key]: d.memory[key] } });
        return { item: it };
      }
      case "basket/item/delete": {
        // Kept for an undo, as in the integration.
        const trash = this.trash || (this.trash = new Map());
        items.forEach((i, n) => { if (msg.item_ids.includes(i.id)) trash.set(i.id, { index: n, item: i }); });
        d.items[msg.list_id] = items.filter((i) => !msg.item_ids.includes(i.id));
        this.emitList(msg.list_id);
        return null;
      }
      case "basket/item/restore": {
        const back = msg.item_ids.map((id) => this.trash && this.trash.get(id)).filter(Boolean).sort((a, b) => a.index - b.index);
        if (!back.length) throw { code: "not_found", message: "These items cannot be brought back" };
        for (const b of back) {
          this.trash.delete(b.item.id);
          if (!items.some((i) => i.id === b.item.id)) items.splice(Math.min(b.index, items.length), 0, b.item);
        }
        this.emitList(msg.list_id);
        return { items: back.map((b) => b.item) };
      }
      case "basket/list/create": {
        const lst = { id: "list" + Date.now(), name: msg.name, private: !!msg.private, mine: true, created: Date.now(), changed: Date.now() };
        d.lists.push(lst);
        d.items[lst.id] = [];
        this.emitList(lst.id);
        return { list: lst };
      }
      case "basket/list/update": {
        const lst = d.lists.find((l) => l.id === msg.list_id);
        if ("name" in msg) lst.name = msg.name;
        if ("private" in msg) lst.private = msg.private;
        if ("sort" in msg) {
          if (!["added", "name"].includes(msg.sort)) throw { code: "invalid_format", message: "Unknown sort" };
          lst.sort = msg.sort;
        }
        this.emitList(lst.id);
        return { list: lst };
      }
      case "basket/list/delete":
        if (d.lists.length === 1) throw { code: "invalid", message: "The last list cannot be deleted" };
        d.lists = d.lists.filter((l) => l.id !== msg.list_id);
        delete d.items[msg.list_id];
        this.emitList(msg.list_id);
        return null;
      case "basket/import/sources":
        return { sources: Object.entries(DEMO_TODO).map(([entity_id, t]) => ({ entity_id, name: t.name,
          open: t.items.filter((i) => i.status === "needs_action").length })) };
      case "basket/import": {
        const src = DEMO_TODO[msg.entity_id];
        if (!items) throw { code: "not_found", message: "No list" };
        if (!src) throw { code: "import_failed", message: "No such to-do list" };
        const counts = { added: 0, skipped: 0, remembered: 0 };
        for (const t of src.items) {
          const key = memoryKey(t.summary);
          if (t.status === "completed") {
            if (!d.memory[key]) { d.memory[key] = { name: t.summary, quantity: "", count: 0, last_bought: null }; counts.remembered++; }
            continue;
          }
          if (items.some((i) => !i.done && memoryKey(i.name) === key)) { counts.skipped++; continue; }
          this.handle({ type: "basket/item/add", list_id: msg.list_id, name: t.summary, ...(t.description ? { quantity: t.description } : {}) });
          counts.added++;
        }
        this.emit({ memory: d.memory });
        return counts;
      }
      case "basket/image/delete": {
        const key = memoryKey(msg.name), m = d.memory[key];
        if (m && m.image) { this.images.delete(m.image); delete m.image; this.emit({ memory: { [key]: m } }); }
        return null;
      }
      case "basket/link/set": {
        const key = memoryKey(msg.name);
        if (msg.url && !/^https?:\/\/[^\s/?#]+/i.test(msg.url)) throw { code: "invalid_format", message: "not a web address" };
        let m = d.memory[key];
        if (!m && !msg.url) return null;
        if (!m) m = d.memory[key] = { name: msg.name.trim(), quantity: "", category: null, count: 0, last_bought: null };
        if (msg.url) m.link = msg.url; else delete m.link;
        this.emit({ memory: { [key]: m } });
        return null;
      }
      case "basket/category/add": {
        let cat = d.categories.find((c) => c.id === msg.category_id);
        if (cat) cat.name = msg.name;
        else d.categories.push((cat = { id: msg.category_id || "cat" + Date.now(), name: msg.name }));
        this.emit({ categories: d.categories });
        return { category: cat };
      }
      case "basket/category/delete":
        d.categories = d.categories.filter((c) => c.id !== msg.category_id);
        for (const lst of d.lists) {
          if (lst.category_order && lst.category_order.includes(msg.category_id)) {
            lst.category_order = lst.category_order.filter((id) => id !== msg.category_id);
            this.emitList(lst.id);
          }
        }
        for (const [id, list] of Object.entries(d.items)) {
          if (list.some((i) => i.category === msg.category_id)) {
            list.forEach((i) => { if (i.category === msg.category_id) i.category = null; });
            this.emitList(id);
          }
        }
        this.emit({ categories: d.categories });
        return null;
      case "basket/list/order": {
        const pos = new Map(msg.order.map((id, n) => [id, n]));
        d.lists.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
        this.emit({ order: d.lists.map((l) => l.id) });
        return null;
      }
      case "basket/category/order": {
        if (msg.list_id) {
          const lst = d.lists.find((l) => l.id === msg.list_id);
          if (!lst) throw { code: "not_found", message: "No list" };
          if (msg.order === null) delete lst.category_order;
          else lst.category_order = [...new Set(msg.order)].filter((id) => d.categories.some((c) => c.id === id));
          this.emitList(lst.id);
          return null;
        }
        const pos = new Map(msg.order.map((id, n) => [id, n]));
        d.categories.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
        this.emit({ categories: d.categories });
        return null;
      }
      default:
        throw { code: "unknown_command", message: msg.type };
    }
  }
}
