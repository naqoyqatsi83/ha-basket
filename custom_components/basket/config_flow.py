"""Config flow for Basket: no YAML, one entry holds all lists."""

from __future__ import annotations

from typing import Any

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlowWithReload,
)
from homeassistant.core import callback
import voluptuous as vol

from .const import CONF_LIST_NAME, CONF_SIDEBAR, DEFAULT_LIST_NAME, DOMAIN


class BasketConfigFlow(ConfigFlow, domain=DOMAIN):
    """Set up Basket and name its first list."""

    VERSION = 1

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> BasketOptionsFlow:
        """Options: the sidebar page."""
        return BasketOptionsFlow()

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Ask for the name of the first list."""
        errors: dict[str, str] = {}
        if user_input is not None:
            name = " ".join(user_input[CONF_LIST_NAME].split())
            if name:
                return self.async_create_entry(title="Basket", data={CONF_LIST_NAME: name})
            errors[CONF_LIST_NAME] = "empty_name"
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema({vol.Required(CONF_LIST_NAME, default=DEFAULT_LIST_NAME): str}),
            errors=errors,
        )


class BasketOptionsFlow(OptionsFlowWithReload):
    """Show Basket in the sidebar or not."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """The only options page."""
        if user_input is not None:
            return self.async_create_entry(data=user_input)
        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_SIDEBAR, default=self.config_entry.options.get(CONF_SIDEBAR, True)
                    ): bool
                }
            ),
        )
