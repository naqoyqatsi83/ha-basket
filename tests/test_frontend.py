"""The card and panel files are served; the sidebar page follows the option."""

import json
from pathlib import Path
import re
from typing import Any
from unittest.mock import patch

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.basket.const import CONF_LIST_NAME, CONF_SIDEBAR, CONF_TITLE, DOMAIN
from custom_components.basket.titles import language_file


async def test_frontend_files_served(hass: HomeAssistant, entry, hass_client) -> None:
    client = await hass_client()
    for name in ("basket-card.js", "basket-panel.js", "basket-ui.js", "basket-i18n.js"):
        resp = await client.get(f"/basket_files/{name}")
        assert resp.status == 200, name
        assert "javascript" in resp.headers["Content-Type"]
    resp = await client.get("/basket_files/translations/sk.json?v=1")
    assert resp.status == 200
    assert "Odosielam {n} zmien..." in await resp.text()


async def _setup_with_frontend(hass: HomeAssistant, options: dict[str, Any]):
    """Set up Basket as if the frontend were loaded (it cannot be, in tests)."""
    hass.config.components.add("frontend")
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_LIST_NAME: "Groceries"}, options=options)
    entry.add_to_hass(hass)
    with (
        patch("custom_components.basket.add_extra_js_url") as extra_js,
        patch("custom_components.basket.async_register_panel") as register,
        patch("custom_components.basket.async_remove_panel") as remove,
    ):
        assert await async_setup_component(hass, DOMAIN, {})
        await hass.async_block_till_done()
        await hass.config_entries.async_unload(entry.entry_id)
    return extra_js, register, remove


async def test_sidebar_page_and_card_loaded(hass: HomeAssistant) -> None:
    extra_js, register, remove = await _setup_with_frontend(hass, {})
    assert extra_js.call_args.args[1].startswith("/basket_files/basket-card.js?v=")
    kwargs = register.call_args.kwargs
    assert kwargs["frontend_url_path"] == "basket"
    assert kwargs["webcomponent_name"] == "basket-panel"
    assert kwargs["module_url"].startswith("/basket_files/basket-panel.js?v=")
    assert kwargs["require_admin"] is False
    assert kwargs["sidebar_title"] == "Basket"
    remove.assert_called_once()


async def test_sidebar_title_from_language_or_option(hass: HomeAssistant) -> None:
    """The title follows Home Assistant's language; an own title in the options wins."""
    hass.config.language = "sk"
    _extra_js, register, _remove = await _setup_with_frontend(hass, {})
    assert register.call_args.kwargs["sidebar_title"] == "Ko\u0161\u00edk"


async def test_sidebar_own_title(hass: HomeAssistant) -> None:
    hass.config.language = "de"
    _extra_js, register, _remove = await _setup_with_frontend(hass, {CONF_TITLE: "Nakupy"})
    assert register.call_args.kwargs["sidebar_title"] == "Nakupy"


def test_title_language_files() -> None:
    assert language_file("de-AT").name == "de.json"
    assert language_file("zh-Hant").name == "zh-Hans.json"
    assert language_file("pt-BR").name == "pt.json"
    assert language_file("xx") is None


async def test_no_sidebar_page_when_turned_off(hass: HomeAssistant) -> None:
    _extra_js, register, _remove = await _setup_with_frontend(hass, {CONF_SIDEBAR: False})
    register.assert_not_called()


async def test_app_files(hass: HomeAssistant, entry, hass_client_no_auth) -> None:
    """The shop app loads without a login (it logs in itself), with the version filled in."""
    client = await hass_client_no_auth()
    resp = await client.get("/basket-app/")
    assert resp.status == 200
    assert resp.headers["Content-Type"].startswith("text/html")
    assert resp.headers["Cache-Control"] == "no-cache"
    page = await resp.text()
    assert "__VERSION__" not in page
    version = hass.data[DOMAIN]
    assert f"../basket_files/app/basket-app.js?v={version}" in page

    sw = await (await client.get("/basket-app/sw.js")).text()
    assert f'const VERSION = "{version}";' in sw
    manifest = await client.get("/basket-app/manifest.webmanifest")
    assert manifest.headers["Content-Type"].startswith("application/manifest+json")
    assert (await manifest.json())["start_url"] == "./"

    resp = await client.get("/basket-app", allow_redirects=False)
    assert resp.status == 302
    assert resp.headers["Location"] == "basket-app/"
    assert (await client.get("/basket-app/other.js")).status == 404
    for name in ("app/basket-app.js", "app/icon-192.png", "basket-ui.js"):
        assert (await client.get(f"/basket_files/{name}")).status == 200, name


def test_service_worker_keeps_every_module() -> None:
    """Every module the shop app imports is in the service worker's cache (offline start)."""
    folder = Path(__file__).parent.parent / "custom_components" / "basket" / "frontend"
    sw = (folder / "app" / "sw.js").read_text()
    for source in (folder / "basket-ui.js", folder / "app" / "basket-app.js"):
        for name in re.findall(r"import\(`\.{1,2}/([\w-]+\.js)", source.read_text()):
            assert f"../basket_files/{name}?v=" in sw, (
                f"{name} (imported by {source.name}) not in sw.js"
            )


FRONTEND = Path(__file__).parent.parent / "custom_components" / "basket" / "frontend"
PLURAL_FORMS = {"zero", "one", "two", "few", "many", "other"}


def _languages(source: str) -> list[str]:
    match = re.search(r"\[((?:\s*\"[\w-]+\",?)+)\s*\]", source)
    assert match, "no list of languages"
    return re.findall(r"\"([\w-]+)\"", match.group(1))


def _placeholders(text: Any) -> set[str]:
    texts = text.values() if isinstance(text, dict) else [text]
    return {p for t in texts for p in re.findall(r"\{(\w+)\}", t)}


def test_translations_complete() -> None:
    """Every language has every text, with the same {placeholders}; plural forms have "other"."""
    files = {
        p.stem: json.loads(p.read_text(encoding="utf-8"))
        for p in (FRONTEND / "translations").glob("*.json")
    }
    en = files["en"]
    for lang, texts in files.items():
        assert set(texts) == set(en), (lang, set(en) ^ set(texts))
        for key, text in texts.items():
            if isinstance(text, dict):
                assert "other" in text and set(text) <= PLURAL_FORMS, (lang, key)
            assert _placeholders(text) == _placeholders(en[key]), (lang, key)


def test_languages_listed_everywhere() -> None:
    """The language files, the list in basket-i18n.js, the service worker's list and Home
    Assistant's own translations (the setup dialog) name the same languages."""
    files = sorted(p.stem for p in (FRONTEND / "translations").glob("*.json"))
    assert sorted(_languages((FRONTEND / "basket-i18n.js").read_text())) == files
    sw = (FRONTEND / "app" / "sw.js").read_text()
    assert sorted(_languages(sw.split("the texts")[1])) == files
    backend = FRONTEND.parent / "translations"
    assert sorted(p.stem for p in backend.glob("*.json")) == files
    en = json.loads((backend / "en.json").read_text(encoding="utf-8"))

    def keys(d: dict, prefix: str = "") -> set[str]:
        out = set()
        for k, v in d.items():
            out |= keys(v, f"{prefix}{k}.") if isinstance(v, dict) else {prefix + k}
        return out

    for path in backend.glob("*.json"):
        assert keys(json.loads(path.read_text(encoding="utf-8"))) == keys(en), path.name
