// Basket shop app: the Basket UI as an installable web app that works
// offline. Served by the integration at <Home Assistant>/basket-app/.
//
// - Login with Home Assistant's own login page (OAuth: /auth/authorize, then
//   /auth/token). The tokens stay on the device; the access token is renewed
//   with the refresh token.
// - Its own small websocket client for Home Assistant's API: auth, commands,
//   subscriptions that are sent again after a reconnect, ping to notice a dead
//   connection, reconnect with growing pauses.
// - The lists and the queue of changes are kept on the device (BasketView
//   with persistKey); the service worker (sw.js) keeps the app's files.
//
// Paths are relative to the app's address, so Home Assistant behind a proxy
// under a sub-path works too.

const V = new URL(import.meta.url).search;
const { BasketView, memoryKey } = await import(`../basket-ui.js${V}`);
const { translate, loadLanguage } = await import(`../basket-i18n.js${V}`);

const APP_URL = new URL("./", location.href); // .../basket-app/
const HA_URL = new URL("../", APP_URL); // Home Assistant itself
const CLIENT_ID = APP_URL.href;
const REDIRECT_URI = `${APP_URL.href}?auth_callback=1`;
const TOKENS_KEY = "basket-app:tokens";
const IMAGE_CACHE = "basket-images";
const LANG_KEY = "basket-app:language"; // the language of the Home Assistant profile, kept for the next start

/** Tokens: kept in localStorage, renewed shortly before they expire. */
export class Auth {
  constructor(fetchFn = (...a) => fetch(...a)) {
    this.fetch = fetchFn;
    try { this.tokens = JSON.parse(localStorage.getItem(TOKENS_KEY) || "null"); } catch (e) { this.tokens = null; }
  }

  get loggedIn() { return !!(this.tokens && this.tokens.refresh_token); }

  _save(data) {
    this.tokens = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || (this.tokens && this.tokens.refresh_token),
      expires: Date.now() + (data.expires_in || 1800) * 1000,
    };
    localStorage.setItem(TOKENS_KEY, JSON.stringify(this.tokens));
  }

  async _post(body) {
    let resp;
    try {
      resp = await this.fetch(new URL("auth/token", HA_URL), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: CLIENT_ID, ...body }),
      });
    } catch (err) {
      throw { offline: true };
    }
    if (resp.status >= 400 && resp.status < 500) throw { login: true }; // refused: log in again
    if (!resp.ok) throw { offline: true };
    return resp.json();
  }

  /** Go to Home Assistant's login page; it comes back with ?code=... */
  login() {
    const state = Math.random().toString(36).slice(2);
    sessionStorage.setItem("basket-app:state", state);
    const url = new URL("auth/authorize", HA_URL);
    url.search = new URLSearchParams({ response_type: "code", client_id: CLIENT_ID, redirect_uri: REDIRECT_URI, state });
    location.assign(url.href);
  }

  /** After the login page: trade the code for tokens. Returns true if this was the way back from it. */
  async handleCallback() {
    const params = new URLSearchParams(location.search);
    if (!params.has("auth_callback")) return false;
    history.replaceState(null, "", APP_URL.pathname);
    const code = params.get("code");
    const state = sessionStorage.getItem("basket-app:state");
    sessionStorage.removeItem("basket-app:state");
    if (!code || params.get("state") !== state) return true;
    this._save(await this._post({ grant_type: "authorization_code", code }));
    return true;
  }

  /** A valid access token (renewed if needed). */
  async accessToken() {
    if (!this.loggedIn) throw { login: true };
    if (this.tokens.expires - 60000 > Date.now()) return this.tokens.access_token;
    try {
      this._save(await this._post({ grant_type: "refresh_token", refresh_token: this.tokens.refresh_token }));
    } catch (err) {
      if (err.login) this.logout(false);
      throw err;
    }
    return this.tokens.access_token;
  }

  logout(revoke = true) {
    if (revoke && this.tokens) {
      this._post({ action: "revoke", token: this.tokens.refresh_token }).catch(() => {});
    }
    this.tokens = null;
    localStorage.removeItem(TOKENS_KEY);
  }
}

/** A websocket connection to Home Assistant's API. onState("online" | "offline" | "login"). */
export class HaSocket {
  constructor(auth, onState, { WebSocketClass = globalThis.WebSocket, url } = {}) {
    this.auth = auth;
    this.onState = onState;
    this.WS = WebSocketClass;
    const ws = new URL("api/websocket", HA_URL);
    ws.protocol = ws.protocol === "https:" ? "wss:" : "ws:";
    this.url = url || ws.href;
    this.id = 1;
    this.calls = new Map(); // id -> {resolve, reject}
    this.subs = new Map(); // key -> {msg, cb, id}
    this.online = false;
    this.retry = 0;
    this.stopped = false;
    addEventListener("online", () => this.reconnectNow());
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") this.reconnectNow(); });
  }

  start() {
    this.stopped = false;
    this._connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.ws) this.ws.close();
  }

  /** After a pause or when the phone says it is online again: try now, not after the pause. */
  reconnectNow() {
    if (this.stopped || this.online || this.connecting) return;
    clearTimeout(this.timer);
    this.retry = 0;
    this._connect();
  }

  async _connect() {
    if (this.stopped) return;
    this.connecting = true;
    let token;
    try {
      token = await this.auth.accessToken();
    } catch (err) {
      this.connecting = false;
      if (err && err.login) { this.onState("login"); return; }
      this._later();
      return;
    }
    let ws;
    try { ws = new this.WS(this.url); } catch (e) { this.connecting = false; this._later(); return; }
    this.ws = ws;
    ws.onmessage = (e) => this._message(ws, JSON.parse(e.data), token);
    ws.onclose = () => { if (this.ws === ws) this._closed(); };
    ws.onerror = () => {};
  }

  _message(ws, msg, token) {
    if (msg.type === "auth_required") ws.send(JSON.stringify({ type: "auth", access_token: token }));
    else if (msg.type === "auth_invalid") {
      // The token was refused: try once more with a fresh one, else log in again.
      this.auth.tokens && (this.auth.tokens.expires = 0);
      this.invalid = (this.invalid || 0) + 1;
      if (this.invalid > 1) { this.stopped = true; this.auth.logout(false); this.onState("login"); }
      ws.close();
    } else if (msg.type === "auth_ok") {
      this.invalid = 0;
      this.online = true;
      this.connecting = false;
      this.retry = 0;
      for (const sub of this.subs.values()) this._sendSub(sub);
      this._ping();
      this.onState("online");
    } else if (msg.type === "result" || msg.type === "pong") {
      const call = this.calls.get(msg.id);
      if (!call) return;
      this.calls.delete(msg.id);
      if (msg.type === "pong" || msg.success) call.resolve(msg.result);
      else call.reject(msg.error || { message: "error" });
    } else if (msg.type === "event") {
      for (const sub of this.subs.values()) if (sub.id === msg.id) sub.cb(msg.event);
    }
  }

  _closed() {
    const was = this.online;
    this.online = false;
    this.connecting = false;
    clearInterval(this.pinger);
    for (const call of this.calls.values()) call.reject({ offline: true });
    this.calls.clear();
    if (was) this.onState("offline");
    this._later();
  }

  _later() {
    if (this.stopped) return;
    if (this.retry === 0) this.onState("offline");
    const pause = [1, 2, 5, 10, 20, 30][Math.min(this.retry, 5)] * 1000;
    this.retry += 1;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this._connect(), pause);
  }

  _ping() {
    clearInterval(this.pinger);
    // A connection can die without a close (a phone between cells): no pong in 10 s means gone.
    this.pinger = setInterval(() => {
      const ws = this.ws;
      const dead = setTimeout(() => ws.close(), 10000);
      this._send({ type: "ping" }).then(() => clearTimeout(dead), () => clearTimeout(dead));
    }, 25000);
  }

  _send(msg) {
    if (!this.online) return Promise.reject({ offline: true });
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.calls.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ ...msg, id }));
    });
  }

  call(msg) { return this._send(msg); }

  _sendSub(sub) {
    sub.id = this.id;
    this._send(sub.msg).catch(() => {});
  }

  /** Subscribe; sent again after every reconnect. Returns a function that ends it. */
  subscribe(msg, cb) {
    const key = Symbol("sub");
    const sub = { msg, cb, id: null };
    this.subs.set(key, sub);
    if (this.online) this._sendSub(sub);
    return () => {
      this.subs.delete(key);
      if (this.online && sub.id) this._send({ type: "unsubscribe_events", subscription: sub.id }).catch(() => {});
    };
  }
}

const NAME = new URL(import.meta.url).searchParams.get("name") || "basket-app";

const css = `
:host { display: block; min-height: 100vh; min-height: 100dvh; background: var(--primary-background-color); }
.top { display: flex; align-items: center; gap: 8px; height: 56px; padding: 0 8px 0 16px; padding-top: env(safe-area-inset-top);
  background: var(--basket-accent, #2f8a5f); color: #fff; font-size: 20px; font-weight: 500;
  font-family: system-ui, sans-serif; position: sticky; top: 0; z-index: 2; }
.top .t { flex: 1; }
.top .icon { color: #fff; }
.wrap { border: 0; border-radius: 0; min-height: calc(100dvh - 56px); }
:host(.wide) .wrap { max-width: 1100px; margin: 16px auto; border-radius: 12px; border: 1px solid var(--divider-color); min-height: 0; }
.login { max-width: 420px; margin: 0 auto; padding: 48px 24px; text-align: center; font-family: system-ui, sans-serif;
  color: var(--primary-text-color); }
.login img { width: 96px; height: 96px; }
.login h1 { font-size: 26px; margin: 12px 0 8px; }
.login p { color: var(--secondary-text-color); line-height: 1.45; }
.login button { margin-top: 18px; padding: 12px 24px; border-radius: 24px; border: 0; font: inherit; font-weight: 600;
  background: var(--basket-accent, #2f8a5f); color: #fff; cursor: pointer; }
.login .err { color: var(--error-color, #c62828); }
`;

class BasketApp extends BasketView {
  constructor() {
    super();
    // The language of the user's Home Assistant profile, like the sidebar page; the phone's until it is known.
    let lang = null;
    try { lang = localStorage.getItem(LANG_KEY); } catch (e) { /* private mode */ }
    this.lang = lang || navigator.language || "en";
    this.auth = new Auth();
  }

  get persistKey() { return "basket-app:state"; }

  get showAppLink() { return false; }

  get keepAwakeOption() { return true; }

  get storageKey() { return "basket-app:list"; }

  get wideFrom() { return 760; }

  async connectedCallback() {
    if (this._started) return super.connectedCallback();
    this._started = true;
    await loadLanguage(this._langWanted); // the login screen in the phone's language
    try {
      await this.auth.handleCallback();
    } catch (err) {
      this._loginError = err && err.offline ? "login_offline" : "login_failed";
    }
    if (!this.auth.loggedIn) { this._showLogin(); return; }
    this._socket = new HaSocket(this.auth, (state) => this._onSocket(state));
    this._offline = !navigator.onLine;
    this.setBackend({
      subscribe: (onEvent) => Promise.resolve(this._socket.subscribe({ type: "basket/subscribe" }, onEvent)),
      call: (msg) => this._socket.call(msg),
      fetch: async (path, init = {}) => {
        const token = await this.auth.accessToken();
        return fetch(new URL(path.replace(/^\//, ""), HA_URL),
          { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
      },
    });
    this._socket.subscribe({ type: "frontend/subscribe_user_data", key: "language" }, (ev) => this._profileLanguage(ev));
    super.connectedCallback();
    this._socket.start();
    // Keep the screen on while shopping (a cart in one hand); asked again each time the app is shown.
    document.addEventListener("visibilitychange", () => this._keepAwake());
    this._keepAwake();
    // Ask the browser to keep the stored lists even when space is short.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  /** Pictures are kept on the phone (they never change under their id), so they show in the shop offline. */
  async loadImage(id) {
    const key = new URL(`api/basket/image/${id}`, HA_URL).href;
    const cache = await this._imageCache();
    const hit = cache && await cache.match(key);
    if (hit) return hit.blob();
    const blob = await super.loadImage(id);
    if (cache) await cache.put(key, new Response(blob, { headers: { "Content-Type": blob.type } }));
    return blob;
  }

  /** The phone's store of pictures (null where the browser has none, e.g. without https). */
  async _imageCache() { return globalThis.caches ? caches.open(IMAGE_CACHE) : null; }

  _onEvent(ev) {
    super._onEvent(ev);
    if (ev.lists || ev.memory) this._keepImages();
  }

  /** Fetch the pictures of the items on the lists now, while there is a connection; drop the unused ones. */
  async _keepImages() {
    if (!this._server) return;
    const memory = this._server.memory, used = new Set(Object.values(memory).map((e) => e && e.image).filter(Boolean));
    const wanted = new Set();
    for (const items of Object.values(this._server.items)) {
      for (const i of items) {
        const entry = memory[memoryKey(i.name)];
        if (!i.done && entry && entry.image) wanted.add(entry.image);
      }
    }
    try {
      const cache = await this._imageCache();
      if (!cache) return;
      for (const req of await cache.keys()) {
        if (!used.has(req.url.split("/").pop())) await cache.delete(req);
      }
      for (const id of wanted) this._imageSrc(id); // loads into the cache and shows it
    } catch (e) { /* no cache: pictures need a connection */ }
  }

  /** The profile's language settings came (at the start and when they change): {value: {language, ...}}. */
  _profileLanguage(ev) {
    const lang = ev && ev.value && ev.value.language;
    try {
      if (lang) localStorage.setItem(LANG_KEY, lang); else localStorage.removeItem(LANG_KEY);
    } catch (e) { /* private mode */ }
    this.lang = lang || navigator.language || "en";
  }

  _onSocket(state) {
    if (state === "login") { this._showLogin(); return; }
    this._setOffline(state === "offline");
  }

  _showLogin() {
    if (this._socket) this._socket.stop();
    this._built = false;
    const t = (k) => translate(this._lang, k);
    this.shadowRoot.innerHTML = `<style>${css}</style><div class="login">
      <img src="${new URL(`icon-192.png${V}`, import.meta.url).href}" alt=""><h1>Basket</h1><p>${t("login_text")}</p>
      ${this._loginError ? `<p class="err">${t(this._loginError)}</p>` : ""}
      <button>${t("login")}</button></div>`;
    this.shadowRoot.querySelector("button").addEventListener("click", () => this.auth.login());
  }

  _build() {
    super._build();
    const style = document.createElement("style");
    style.textContent = css;
    const top = document.createElement("div");
    top.className = "top";
    top.innerHTML = `<span class="t">Basket</span><button class="icon logout" title="${translate(this._lang, "logout")}">
      <svg viewBox="0 0 24 24"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/></svg></button>`;
    top.querySelector(".logout").addEventListener("click", () => this._logout());
    this.shadowRoot.prepend(top);
    this.shadowRoot.append(style); // after the view's own style, so it wins
  }

  _logout() {
    const waiting = this._pending.length;
    const ask = translate(this._lang, waiting ? "logout_waiting" : "logout_sure").replace("{n}", waiting);
    if (!confirm(ask)) return;
    this.auth.logout();
    localStorage.removeItem(this.persistKey);
    localStorage.removeItem(LANG_KEY);
    if (globalThis.caches) caches.delete(IMAGE_CACHE);
    this._server = null;
    this._pending = [];
    this._showLogin();
  }
}

if (!customElements.get(NAME)) customElements.define(NAME, BasketApp);
