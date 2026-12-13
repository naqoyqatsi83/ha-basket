# testing in a real Home Assistant

The browser tests use a fake `hass`. Some things only show in the real frontend: how it creates the sidebar page,
real clicks and focus, the card on a dashboard. For those, run a throwaway Home Assistant on this machine:

1. A venv with the Home Assistant version to test, its frontend and the packages of the integrations it starts:
   `uv venv -p 3.14 ha && uv pip install -p ha/bin/python homeassistant==<version> home-assistant-frontend==<from
   components/frontend/manifest.json>`. If the UI stays at "Loading", the log names the missing packages
   (`No module named ...`); install the `requirements` of those integrations' manifests.
2. A config folder with `custom_components/basket` linked to this repo and a `configuration.yaml` with
   `http: {server_host: 127.0.0.1, server_port: 8129}`, `frontend:`, `onboarding:`, `config:`, `todo:`,
   `lovelace:`, `person:`, `system_log:`, `api:`, `search:`. Start: `ha/bin/hass -c <folder> --skip-pip`.
3. Onboard by API (`POST /api/onboarding/users`, then `/auth/token` with the code; keep the JSON as tokens file),
   add Basket by the config flow API.
4. `HA_TOKENS=tokens.json python dev/ha-drive.py /basket check.js`. The script runs `check.js` in the page with
   `deep(selector)` (finds through shadow roots) and `wait(ms)`; returning `{clicks: [[x, y]], then: "next.js"}`
   sends real mouse clicks (`[x, y, ms]` holds the button down) and runs the next script, which may ask again.
   Console errors are printed; a screenshot goes to `OUT`.

Changing the HTTP port makes Home Assistant ask once to confirm it: a dialog over everything until confirmed.
