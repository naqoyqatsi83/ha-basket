// Basket card: the Basket list on a Home Assistant dashboard.
// Loaded by the Basket integration on every frontend page, so no resource needs
// to be added. Config: type: custom:basket-card, optional list: <name or id>
// to show only that list.
//
// The element name comes from the module URL (?name=basket-card-dev), so a
// development copy can run next to the release.

import { BasketView } from "./basket-ui.js";

const NAME = new URL(import.meta.url).searchParams.get("name") || "basket-card";

class BasketCard extends BasketView {
  static getStubConfig() {
    return {};
  }

  static getConfigForm() {
    return {
      schema: [{ name: "list", selector: { text: {} } }],
      computeLabel: (s) => (s.name === "list" ? "List (name; empty: all lists with tabs)" : s.name),
    };
  }

  setConfig(config) {
    this._config = { ...(config || {}) };
    this._fixedList = this._config.list ? String(this._config.list) : null;
    this._render();
  }

  set hass(hass) {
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

  getCardSize() {
    return 6;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 4 };
  }
}

if (!customElements.get(NAME)) {
  customElements.define(NAME, BasketCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: NAME,
    name: "Basket",
    description: "Shopping lists with sections and suggestions, live for the whole household.",
    preview: false,
    documentationURL: "https://github.com/naqoyqatsi83/ha-basket",
  });
}
