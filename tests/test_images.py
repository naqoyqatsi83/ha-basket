"""Pictures of items: upload, serve, remove, forget."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from homeassistant.core import HomeAssistant
import pytest

from custom_components.basket import images

JPEG = b"\xff\xd8\xff\xe0" + b"\0" * 100
PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 100


@pytest.fixture(autouse=True)
def pictures(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Keep the picture files in a temporary folder."""
    base = tmp_path / "pics"
    monkeypatch.setattr(images, "folder", lambda hass: base)
    return base


async def _upload(client: Any, name: str, data: bytes) -> Any:
    return await client.post(f"/api/basket/image?name={name}", data=data)


async def test_upload_serve_replace_remove(
    hass: HomeAssistant, entry, hass_client, hass_ws_client, pictures: Path
) -> None:
    store = entry.runtime_data
    client = await hass_client()
    resp = await _upload(client, "Oat%20milk", JPEG)
    assert resp.status == 200
    first = (await resp.json())["image"]
    assert first.endswith(".jpg")
    assert store.data["memory"]["oat milk"]["image"] == first
    assert store.data["memory"]["oat milk"]["name"] == "Oat milk"

    resp = await client.get(f"/api/basket/image/{first}")
    assert resp.status == 200
    assert await resp.read() == JPEG
    assert "immutable" in resp.headers["Cache-Control"]

    # A new picture replaces the old one, and the old file goes.
    second = (await (await _upload(client, "oat milk", PNG)).json())["image"]
    assert second.endswith(".png")
    await hass.async_block_till_done()
    assert sorted(p.name for p in pictures.iterdir()) == [second]

    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "basket/image/delete", "name": "Oat milk"})
    assert (await ws.receive_json())["success"]
    await hass.async_block_till_done()
    assert "image" not in store.data["memory"]["oat milk"]
    assert list(pictures.iterdir()) == []
    assert (await client.get(f"/api/basket/image/{second}")).status == 404


async def test_forget_deletes_picture(
    hass: HomeAssistant, entry, hass_client, hass_ws_client, pictures: Path
) -> None:
    client = await hass_client()
    await _upload(client, "Bolts", JPEG)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "basket/memory/forget", "name": "bolts"})
    assert (await ws.receive_json())["success"]
    await hass.async_block_till_done()
    assert list(pictures.iterdir()) == []


async def test_refused(hass: HomeAssistant, entry, hass_client, hass_client_no_auth) -> None:
    client = await hass_client()
    assert (await _upload(client, "Milk", b"<html>")).status == 400
    assert (await _upload(client, "", JPEG)).status == 400
    big = JPEG + b"\0" * images.MAX_BYTES
    assert (await _upload(client, "Milk", big)).status == 413
    assert (await client.get("/api/basket/image/..%2F..%2Fsecrets.yaml")).status in (400, 404)
    assert (await client.get("/api/basket/image/abc.jpg")).status == 404
    anon = await hass_client_no_auth()
    assert (await _upload(anon, "Milk", JPEG)).status == 401
    resp = await _upload(client, "Milk", JPEG)
    image_id = (await resp.json())["image"]
    assert (await anon.get(f"/api/basket/image/{image_id}")).status == 401


async def test_cleanup_keeps_used(hass: HomeAssistant, pictures: Path) -> None:
    pictures.mkdir()
    used, old = "a" * 32 + ".jpg", "b" * 32 + ".jpg"
    for name in (used, old, "notes.txt"):
        (pictures / name).write_bytes(b"x")
    await images.async_cleanup(hass, {used})
    assert sorted(p.name for p in pictures.iterdir()) == [used, "notes.txt"]
