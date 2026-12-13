"""The shop app's page, service worker and manifest at /basket-app/.

They are served with the version of the frontend files filled in, so a new
version of Basket gives the app a new service worker (which loads the new
files) on the next start. No login is needed for these files: the app logs in
itself, with Home Assistant's login page. The other files of the app come from
/basket_files/ like the card's.
"""

from __future__ import annotations

from pathlib import Path

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

APP_URL = "/basket-app"

# file name -> content type
FILES = {
    "": "text/html",
    "sw.js": "text/javascript",
    "manifest.webmanifest": "application/manifest+json",
}


def _read_templates(folder: Path) -> dict[str, str]:
    names = {"": "index.html", "sw.js": "sw.js", "manifest.webmanifest": "manifest.webmanifest"}
    return {key: (folder / name).read_text() for key, name in names.items()}


async def async_register(hass: HomeAssistant, folder: Path, version: str) -> None:
    """Register the views."""
    templates = await hass.async_add_executor_job(_read_templates, folder)
    pages = {key: text.replace("__VERSION__", version) for key, text in templates.items()}
    hass.http.register_view(BasketAppView(pages))
    hass.http.register_view(BasketAppRedirectView())


class BasketAppView(HomeAssistantView):
    """The app page, its service worker and its manifest."""

    url = APP_URL + "/{name:.*}"
    name = "basket:app"
    requires_auth = False

    def __init__(self, pages: dict[str, str]) -> None:
        self._pages = pages

    async def get(self, request: web.Request, name: str) -> web.Response:
        """Serve one of the files; always checked again by the browser (no-cache)."""
        if name == "index.html":
            name = ""
        if name not in FILES:
            raise web.HTTPNotFound
        return web.Response(
            text=self._pages[name],
            content_type=FILES[name],
            headers={"Cache-Control": "no-cache"},
        )


class BasketAppRedirectView(HomeAssistantView):
    """/basket-app without the slash: the app's relative paths need it."""

    url = APP_URL
    name = "basket:app:redirect"
    requires_auth = False

    async def get(self, request: web.Request) -> web.Response:
        """Redirect to the address with the slash (relative, also behind a proxy)."""
        raise web.HTTPFound("basket-app/")
