"""Install the real tools precache over loopback. No account or production requests."""
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from threading import Thread

from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[2] / "tools/dist"


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check():
    sw = (DIST / "sw.js").read_text("utf8")
    items = set(re.findall(r'\{url:"([^"]+)",revision:', sw))
    assert items and all(":" not in item and not item.startswith("/") and ".." not in item for item in items)
    assets = [name for name in items if re.fullmatch(r"engagement/(?:catalog|feedbackfin)-[a-f0-9]{12}\.\w+", name)]
    assert len(assets) == 3
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=DIST)) as server, sync_playwright() as pw:
        origin = "http://127.0.0.1:" + str(server.server_port)
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(channel="chrome")
        try:
            context = browser.new_context(locale="zh-CN")
            context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin + "/")
                          and route.request.method == "GET" else route.abort())
            page = context.new_page()
            page.set_default_timeout(60000)
            page.goto(origin + "/", wait_until="domcontentloaded")
            page.wait_for_function("!!navigator.serviceWorker.controller")
            cached = page.evaluate("""async () => {
                const lists = await Promise.all((await caches.keys()).map(async key => (await caches.open(key)).keys()));
                return lists.flat().map(req => new URL(req.url).pathname.slice(1));
            }""")
            assert items.issubset(set(cached)), sorted(items - set(cached))[:5]
            context.set_offline(True)
            response = page.reload(wait_until="domcontentloaded")
            assert response and response.from_service_worker
            page.locator("h1").first.wait_for()
            for name in assets:
                result = page.evaluate("""async name => {
                    const res = await fetch("/" + name);
                    const bytes = await crypto.subtle.digest("SHA-256", await res.arrayBuffer());
                    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
                }""", name)
                assert result == sha256((DIST / name).read_bytes()).hexdigest(), name
            print("tools offline:", len(items), "precached, reload and three widget digests OK")
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    check()
