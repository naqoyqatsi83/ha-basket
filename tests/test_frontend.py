"""The card files are served by the integration."""

from homeassistant.core import HomeAssistant


async def test_card_files_served(hass: HomeAssistant, entry, hass_client) -> None:
    client = await hass_client()
    for name in ("basket-card.js", "basket-ui.js", "basket-i18n.js"):
        resp = await client.get(f"/basket_files/{name}")
        assert resp.status == 200, name
        assert "javascript" in resp.headers["Content-Type"]
