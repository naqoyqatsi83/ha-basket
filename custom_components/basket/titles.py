"""The title of Basket's sidebar page in Home Assistant's language.

Home Assistant shows a custom page's title as it is, one for all users, so the
title follows the language in Home Assistant's general settings. The texts are
the "sidebar_title" of the UI's translation files (frontend/translations/).
The owner may set an own title in the options instead.
"""

from __future__ import annotations

import json
from pathlib import Path

from homeassistant.core import HomeAssistant

FOLDER = Path(__file__).parent / "frontend" / "translations"
FALLBACK = "Basket"


def language_file(code: str | None) -> Path | None:
    """The translation file for a language code: "de-AT" -> de, "zh-*" -> zh-Hans, "pt-BR" -> pt."""
    code = code or "en"
    base = code.replace("_", "-").split("-")[0].lower()
    for name in (code, "zh-Hans" if base == "zh" else base):
        path = FOLDER / f"{name}.json"
        if path.is_file():
            return path
    return None


def _read(code: str | None) -> str:
    path = language_file(code)
    if path is None:
        return FALLBACK
    try:
        return json.loads(path.read_text(encoding="utf-8")).get("sidebar_title") or FALLBACK
    except (OSError, ValueError):
        return FALLBACK


async def async_default_title(hass: HomeAssistant) -> str:
    """The sidebar title for Home Assistant's language."""
    return await hass.async_add_executor_job(_read, hass.config.language)
