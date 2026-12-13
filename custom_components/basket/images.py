"""Pictures of items: files in <config>/.storage/basket_images, for logged-in users.

A picture belongs to an item name in the memory (entry "image"), so it comes
back when the item is added again. The phone makes the picture small before
the upload (about 1024 px, JPEG). Every upload gets a new file name, so a
picture never changes under its name and browsers may keep it.

POST /api/basket/image?name=<item name>  body: the picture  -> {"image": id}
GET  /api/basket/image/<id>              the picture
"""

from __future__ import annotations

from http import HTTPStatus
from pathlib import Path
import re
import uuid

from aiohttp import web
from homeassistant.components.http import KEY_HASS, HomeAssistantView
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN

IMAGE_URL = "/api/basket/image"
FOLDER = "basket_images"
MAX_BYTES = 4 * 1024 * 1024
ID = re.compile(r"^[0-9a-f]{32}\.(jpg|png|webp)$")


def folder(hass: HomeAssistant) -> Path:
    """Where the pictures are kept (in .storage, so backups include them)."""
    return Path(hass.config.path(".storage", FOLDER))


def _kind(data: bytes | bytearray) -> str | None:
    """The file extension for JPEG, PNG or WebP data; None for anything else."""
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


@callback
def async_register(hass: HomeAssistant) -> None:
    """Serve and take the pictures."""
    hass.http.register_view(BasketImageUploadView())
    hass.http.register_view(BasketImageView())


async def async_delete(hass: HomeAssistant, image_id: str | None) -> None:
    """Delete a picture file (nothing if there is none)."""
    if image_id and ID.match(image_id):
        path = folder(hass) / image_id
        await hass.async_add_executor_job(lambda: path.unlink(missing_ok=True))


async def async_cleanup(hass: HomeAssistant, keep: set[str]) -> None:
    """Delete picture files that no memory entry uses (left by a crash or an old copy)."""

    def run() -> None:
        base = folder(hass)
        if base.is_dir():
            for path in base.iterdir():
                if ID.match(path.name) and path.name not in keep:
                    path.unlink(missing_ok=True)

    await hass.async_add_executor_job(run)


def _store(hass: HomeAssistant):
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    return entries[0].runtime_data if entries else None


class BasketImageUploadView(HomeAssistantView):
    """Take a picture for an item name."""

    url = IMAGE_URL
    name = "api:basket:image:upload"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        """Save the picture and put it on the item name's memory entry."""
        hass = request.app[KEY_HASS]
        store = _store(hass)
        if store is None:
            return self.json_message("Basket is not set up", HTTPStatus.NOT_FOUND)
        name = " ".join(request.query.get("name", "").split())
        if not name:
            return self.json_message("No item name", HTTPStatus.BAD_REQUEST)
        data = bytearray()
        while len(data) <= MAX_BYTES and (chunk := await request.content.read(64 * 1024)):
            data += chunk
        if len(data) > MAX_BYTES:
            return self.json_message("The picture is too big", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        if (kind := _kind(data)) is None:
            return self.json_message("Not a JPEG, PNG or WebP picture", HTTPStatus.BAD_REQUEST)
        image_id = f"{uuid.uuid4().hex}.{kind}"
        path = folder(hass) / image_id

        def write() -> None:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(bytes(data))

        await hass.async_add_executor_job(write)
        old = store.set_image(name, image_id)
        await async_delete(hass, old)
        return self.json({"image": image_id})


class BasketImageView(HomeAssistantView):
    """Send a picture."""

    url = IMAGE_URL + "/{image_id}"
    name = "api:basket:image"
    requires_auth = True

    async def get(self, request: web.Request, image_id: str) -> web.StreamResponse:
        """The picture; it never changes, so it may be kept for long."""
        hass = request.app[KEY_HASS]
        if not ID.match(image_id):
            return self.json_message("Not found", HTTPStatus.NOT_FOUND)
        path = folder(hass) / image_id
        if not await hass.async_add_executor_job(path.is_file):
            return self.json_message("Not found", HTTPStatus.NOT_FOUND)
        return web.FileResponse(
            path, headers={"Cache-Control": "private, max-age=31536000, immutable"}
        )
