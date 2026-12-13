// Basket panel: Basket as its own page in Home Assistant's sidebar, like the
// built-in to-do lists. The integration registers it (option "Show in the
// sidebar"). Same UI as the card; on wide screens the lists are a column on
// the left.

// The UI file with the same ?v= as this one (see basket-ui.js).
const { BasketView } = await import(`./basket-ui.js${new URL(import.meta.url).search}`);

const NAME = new URL(import.meta.url).searchParams.get("name") || "basket-panel";

const css = `
:host { display: block; min-height: 100vh; background: var(--primary-background-color, #f2f3f5); }
.top { display: flex; align-items: center; gap: 4px; height: var(--header-height, 56px); padding: 0 12px;
  background: var(--app-header-background-color, var(--primary-color, #2f8a5f)); color: var(--app-header-text-color, #fff);
  font-size: 20px; font-family: var(--paper-font-body1_-_font-family, system-ui, sans-serif); }
.top .icon { color: inherit; }
.top .icon:hover { background: rgba(255,255,255,.15); }
:host(:not([narrow])) .top .icon { display: none; }
:host(:not([narrow])) .top { padding-left: 24px; }
.wrap { max-width: 1100px; margin: 16px auto; }
:host([narrow]) .wrap { margin: 0; border: 0; border-radius: 0; min-height: calc(100vh - var(--header-height, 56px)); }
:host(.wide) .wrap { min-height: calc(100vh - var(--header-height, 56px) - 32px); }
`;

class BasketPanel extends BasketView {
  set hass(hass) {
    this.useHass(hass);
  }

  set narrow(narrow) {
    this.toggleAttribute("narrow", !!narrow);
  }

  set panel(panel) {
    this._panel = panel;
  }

  get storageKey() {
    return "basket-panel:list";
  }

  get wideFrom() {
    return 760;
  }

  _build() {
    super._build();
    const style = document.createElement("style");
    style.textContent = css;
    const top = document.createElement("div");
    top.className = "top";
    top.innerHTML = `<button class="icon" title="Menu"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button><span>Basket</span>`;
    // Opens Home Assistant's sidebar on phones.
    top.querySelector("button").addEventListener("click", () =>
      this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })));
    this.shadowRoot.prepend(style, top);
  }
}

if (!customElements.get(NAME)) customElements.define(NAME, BasketPanel);
