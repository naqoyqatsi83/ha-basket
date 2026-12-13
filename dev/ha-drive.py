"""Drive headless Chromium against a local Home Assistant through the DevTools protocol.

For checks that need the real frontend (real clicks, the sidebar page). See dev/README.md.
usage: python dev/ha-drive.py <path in HA, e.g. /basket> <js file to run in the page>
env: HA_URL (default http://127.0.0.1:8129), HA_TOKENS (JSON file from /auth/token), CHROME,
OUT (screenshot file)
The JS is wrapped in an async function; it gets deep(tag) to find an element
through shadow roots, and wait(ms). Its return value is printed, as are
console messages and exceptions.
"""

import asyncio
import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

import aiohttp

BASE = os.environ.get("HA_URL", "http://127.0.0.1:8129")
PORT = 9333
TOKENS = json.loads(Path(os.environ["HA_TOKENS"]).read_text())
PROFILE = tempfile.mkdtemp(prefix="ha-drive-")

HELPERS = """
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function deep(sel, root = document) {
  const found = root.querySelector(sel);
  if (found) return found;
  for (const el of root.querySelectorAll("*")) {
    if (el.shadowRoot) { const f = deep(sel, el.shadowRoot); if (f) return f; }
  }
  return null;
}
"""


async def main(path: str, js_file: str) -> None:
    chrome = subprocess.Popen(
        [
            os.environ.get("CHROME", "chromium"),
            "--headless=new",
            "--no-sandbox",
            "--disable-gpu",
            f"--remote-debugging-port={PORT}",
            f"--user-data-dir={PROFILE}",
            "--window-size=1200,900",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        async with aiohttp.ClientSession() as http:
            for _ in range(50):
                try:
                    async with http.get(f"http://127.0.0.1:{PORT}/json/list") as r:
                        pages = [p for p in await r.json() if p["type"] == "page"]
                        if pages:
                            break
                except aiohttp.ClientError:
                    pass
                await asyncio.sleep(0.2)
            ws = await http.ws_connect(pages[0]["webSocketDebuggerUrl"], max_msg_size=0)
            ids = iter(range(1, 10**6))
            pending: dict[int, asyncio.Future] = {}

            async def reader() -> None:
                async for msg in ws:
                    data = json.loads(msg.data)
                    if "id" in data and data["id"] in pending:
                        pending.pop(data["id"]).set_result(data)
                    elif data.get("method") == "Runtime.consoleAPICalled":
                        args = " ".join(
                            str(a.get("value", a.get("description", "")))
                            for a in data["params"]["args"]
                        )
                        print(f"console.{data['params']['type']}: {args[:500]}")
                    elif data.get("method") == "Runtime.exceptionThrown":
                        d = data["params"]["exceptionDetails"]
                        ex = d.get("exception", {})
                        print(
                            "EXCEPTION:",
                            d.get("text"),
                            d.get("url"),
                            d.get("lineNumber"),
                            ex.get("description")
                            or json.dumps(ex.get("preview") or ex.get("value"))[:800],
                        )

            task = asyncio.create_task(reader())

            async def call(method: str, **params):
                i = next(ids)
                fut = asyncio.get_running_loop().create_future()
                pending[i] = fut
                await ws.send_json({"id": i, "method": method, "params": params})
                return await fut

            # A fresh access token from the stored refresh token (they last 30 minutes).
            async with http.post(
                f"{BASE}/auth/token",
                data={
                    "grant_type": "refresh_token",
                    "refresh_token": TOKENS["refresh_token"],
                    "client_id": f"{BASE}/",
                },
            ) as r:
                TOKENS["access_token"] = (await r.json())["access_token"]
            await call("Runtime.enable")
            await call("Page.enable")
            await call("Page.navigate", url=f"{BASE}/onboarding.html")
            await asyncio.sleep(1.5)
            tokens = {
                "access_token": TOKENS["access_token"],
                "refresh_token": TOKENS["refresh_token"],
                "expires_in": 1800,
                "token_type": "Bearer",
                "hassUrl": BASE,
                "clientId": f"{BASE}/",
                "expires": int(time.time() * 1000) + 1800_000,
            }
            await call(
                "Runtime.evaluate",
                expression=f"localStorage.setItem('hassTokens', {json.dumps(json.dumps(tokens))})",
            )
            await call(
                "Page.addScriptToEvaluateOnNewDocument",
                source="""
              addEventListener('unhandledrejection', (e) => console.warn(
                'REJECTION ' + JSON.stringify(e.reason) + ' ' + ((e.reason || {}).stack || '')));
            """,
            )
            await call("Page.navigate", url=f"{BASE}{path}")
            await asyncio.sleep(5)
            code = HELPERS + "return (async () => {" + Path(js_file).read_text() + "})();"
            res = await call(
                "Runtime.evaluate",
                expression=f"(() => {{ {code} }})()",
                awaitPromise=True,
                returnByValue=True,
                timeout=30000,
            )
            result = res.get("result", {})
            value = result.get("result", {}).get("value")
            # A script may ask for real mouse clicks: {"clicks": [[x, y], ...], "then": "<js>"};
            # [x, y, ms] holds the button down for ms milliseconds. The next script may ask again.
            while isinstance(value, dict) and value.get("clicks"):
                for x, y, *hold in value["clicks"]:
                    for kind in ("mouseMoved", "mousePressed", "mouseReleased"):
                        if kind == "mouseReleased" and hold:
                            await asyncio.sleep(hold[0] / 1000)
                        await call(
                            "Input.dispatchMouseEvent",
                            type=kind,
                            x=x,
                            y=y,
                            button="left",
                            clickCount=1,
                        )
                    await asyncio.sleep(0.4)
                code = HELPERS + "return (async () => {" + Path(value["then"]).read_text() + "})();"
                res = await call(
                    "Runtime.evaluate",
                    expression=f"(() => {{ {code} }})()",
                    awaitPromise=True,
                    returnByValue=True,
                    timeout=30000,
                )
                result = res.get("result", {})
                value = result.get("result", {}).get("value")
            if "exceptionDetails" in result:
                print(
                    "SCRIPT ERROR:",
                    result["exceptionDetails"].get("exception", {}).get("description"),
                )
            else:
                print("RESULT:", json.dumps(result.get("result", {}).get("value"), indent=1)[:3000])
            shot = await call("Page.captureScreenshot", format="png")
            out = Path(os.environ.get("OUT", "ha-drive.png"))
            out.write_bytes(base64.b64decode(shot["result"]["data"]))
            task.cancel()
    finally:
        chrome.terminate()


asyncio.run(main(sys.argv[1], sys.argv[2]))
