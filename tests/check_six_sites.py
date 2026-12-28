"""Run after all six production builds. Requires Python Playwright, Chrome and Node."""
from contextlib import closing, contextmanager
import hashlib
import http.client
import json
import re
import subprocess
import sys
import tempfile
import threading
from pathlib import Path
from urllib.parse import urlsplit, unquote
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "portal"))
from engagement.server import Store, make_server

BUILDS = {
    "": "portal/dist", "tools": "tools/dist", "pdf": "bentopdf/dist",
    "check": "web-check/dist/client", "convert": "vert/build",
    "resume": "reactive-resume/apps/web/dist",
}
PRIVACY = {"": "/privacy/", "tools": "/privacy", "pdf": "/zh/privacy",
           "check": "/privacy-policy", "convert": "/privacy/", "resume": "/privacy"}
RESUME = {"/": "home", "/privacy": "privacy", "/ats-checker": "ats-checker"}
AD = re.compile(r"adsbygoogle|googlesyndication\.com|doubleclick\.net|googleadservices\.com|ca-pub-\d+", re.I)
MARKER = "private-sample-582617"


def origin(site):
    return "https://" + (site + "." if site else "") + "afeiii.com"


def asset(site, path):
    root = ROOT / BUILDS[site]
    if site == "resume" and path in RESUME:
        return root.parent / "dist-prerender" / RESUME[path] / "zh-CN.html"
    item = (root / unquote(path).lstrip("/")).resolve()
    if root not in (item, *item.parents):
        return None
    for file in (item, item / "index.html", Path(str(item) + ".html")):
        if file.is_file():
            return file
    return None


def public_pages(site):
    if site == "resume":
        return list(RESUME)
    file = ROOT / BUILDS[site] / ("sitemap-0.xml" if site == "check" else "sitemap.xml")
    return [urlsplit(e.text).path or "/" for e in ET.parse(file).iterfind(".//{*}loc")]


def audit_html_cache(site):
    if site not in ("", "convert", "check", "resume"):
        return
    template = ROOT / Path(BUILDS[site]).parts[0] / "deploy/Caddyfile"
    # Check the main virtual host, not www, comments or an unrelated route.
    host = template.read_text("utf8").split("\n}", 1)[0]
    rule = re.compile(
        r"^( +)header\s*\{\s*"
        r'\+Cache-Control\s+"no-transform"\s*'
        r"match\s*\{\s*header\s+Content-Type\s+text/html\*\s*\}\s*\}", re.M)
    match = rule.search(host)
    assert match and host.count("no-transform") == 1, (template, "expected one HTML-only no-transform append")
    assert match[1] == re.search(r"^( +)encode ", host, re.M)[1], (template, "expected site-wide header")


def audit_pages(site):
    audit_html_cache(site)
    paths = public_pages(site)
    checked_assets = set()
    labels = json.loads(asset(site, "/engagement/catalog.json").read_text("utf8"))[site or "portal"]
    assert len(set(paths)) == {"": 15, "tools": 97, "pdf": 159, "check": 31,
                               "convert": 10, "resume": 3}[site], site
    for path in paths:
        file = asset(site, path)
        assert file, (site, path)
        if path != "/" and not (site == "pdf" and path.endswith("/")):
            key = path.rstrip("/").split("/")[-1]
            assert key in labels and labels[key] != labels["home"], (site, path, "missing page label")
        html = file.read_text("utf8")
        assert not AD.search(html), (site, path)
        assert "<title" in html and "<h1" in html, (site, path)
        # Verify imports using the emitted bytes, including the nested catalog.
        for extension in ("js", "css"):
            refs = re.findall(r"/engagement/feedbackfin-[a-f0-9]{12}\." + extension, html)
            assert len(refs) == 1, (site, path, extension, refs)
            if refs[0] not in checked_assets:
                built = asset(site, refs[0])
                source = ROOT / "portal/public/engagement" / ("feedbackfin." + extension)
                content = source.read_text("utf8")
                if extension == "js":
                    data = (ROOT / "portal/public/engagement/catalog.json").read_text("utf8").encode()
                    link = "/engagement/catalog-" + hashlib.sha256(data).hexdigest()[:12] + ".json"
                    assert asset(site, link) and asset(site, link).read_bytes() == data, (site, link)
                    content = content.replace("/engagement/catalog.json", link)
                assert built and built.read_bytes() == content.encode(), (site, path, refs)
                assert hashlib.sha256(content.encode()).hexdigest()[:12] in refs[0], refs
                checked_assets.add(refs[0])
        assert "noindex" not in " ".join(re.findall(r'<meta[^>]+robots[^>]+>', html, re.I)).lower(), path
    if site == "pdf":
        entries = json.loads((ROOT / "portal/data/tool-catalog.json").read_text("utf8"))["entries"]
        for item in (it for it in entries if it["site"] == "pdf"):
            target = "/zh/" + item["id"].split(":")[1]
            assert item["url"] == origin(site) + target, item["id"]
            html = asset(site, target).read_text("utf8")
            assert '<html lang="zh"' in html and f'<link rel="canonical" href="{item["url"]}"' in html, target
    print(site or "portal", len(paths), "public pages", flush=True)


def check_pdf(page):
    original = ROOT / "portal/public/guides/examples/text-layer.pdf"
    page.goto(origin("pdf") + "/zh/change-permissions")
    page.locator("#file-input").set_input_files(original)
    page.locator("#process-btn").click()
    page.get_by_text("请设置所有者密码", exact=True).wait_for()
    page.locator("#alert-ok").click()
    page.locator("#new-owner-password").fill(MARKER)
    page.locator("#allow-copying").uncheck()
    page.locator("#allow-modifying").uncheck()
    assert page.locator("#allow-page-extraction").count() == 0
    with page.expect_download(timeout=30000) as event:
        page.locator("#process-btn").click()
    result = event.value.path()
    # Open the resulting file as an ordinary reader using the project's PDF.js.
    subprocess.run(["node", "--input-type=module", "-e", """
        import fs from 'node:fs';
        import assert from 'node:assert/strict';
        import { getDocument, PermissionFlag as P } from 'pdfjs-dist/legacy/build/pdf.mjs';
        const doc = await getDocument({standardFontDataUrl: process.cwd() + '/node_modules/pdfjs-dist/standard_fonts/', data: new Uint8Array(fs.readFileSync(process.argv[1]))}).promise;
        const flags = await doc.getPermissions();
        assert.equal(doc.numPages, 1);
        assert.ok(!flags.includes(P.MODIFY_CONTENTS) && flags.includes(P.FILL_INTERACTIVE_FORMS));
        assert.ok(!flags.includes(P.COPY) && flags.includes(P.PRINT));
        const text = await (await doc.getPage(1)).getTextContent();
        assert.ok(text.items.some(i => i.str.includes('48273')));
        await doc.destroy();
    """, str(result)], cwd=ROOT / "bentopdf", check=True)
    page.locator("#alert-ok").click()
    page.locator("#file-input").set_input_files(
        {"name": "saved.pdf", "mimeType": "application/pdf", "buffer": result.read_bytes()})
    page.locator("#new-owner-password").fill(MARKER)
    page.locator("#process-btn").click()
    page.get_by_text("文件受保护", exact=True).wait_for()
    page.goto(origin("pdf") + "/change-permissions")
    assert "必须设置" not in page.locator("body").text_content()
    assert "Allow Copying and Content Extraction" in page.locator("body").text_content()


def receipt(page, phase, tool=None):
    return page.expect_response(lambda r: r.url == origin("") + "/engagement/v1/events"
                                and r.request.method == "POST"
                                and r.request.post_data_json["phase"] == phase
                                and (tool is None or r.request.post_data_json["tool"] == tool))


def merge_examples(page):
    examples = ROOT / "portal/public/guides/examples"
    files = [{"name": f"{MARKER}-{letter}.pdf", "mimeType": "application/pdf",
              "buffer": (examples / f"chapter-{letter}.pdf").read_bytes()} for letter in "ab"]

    page.locator("#file-input").set_input_files(files)
    page.locator("#file-list [data-file-name]").nth(1).wait_for()
    page.locator("#process-btn").click()


def assert_two_page_pdf(file):
    subprocess.run(["node", "--input-type=module", "-e", """
        import fs from 'node:fs';
        import assert from 'node:assert/strict';
        import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
        const data = new Uint8Array(fs.readFileSync(process.argv[1]));
        const doc = await getDocument({data}).promise;
        assert.equal(doc.numPages, 2);
        await doc.destroy();
    """, str(file)], cwd=ROOT / "bentopdf", check=True)


def check_merge_counts(page, store):
    page.goto(origin("pdf") + "/zh/merge-pdf")
    page.locator("[data-feedbackfin-button]").click()
    with receipt(page, "entry"):
        page.locator(".feedbackfin-preference input").check()
    page.keyboard.press("Escape")
    with (receipt(page, "start"), receipt(page, "success"), receipt(page, "download"),
          page.expect_download(timeout=30000) as event):
        merge_examples(page)
    assert_two_page_pdf(event.value.path())

    # Use a new worker with an unavailable engine. It must not report a successful download.
    engine = "**/wasm/cpdf/coherentpdf.browser.min.js"
    def unavailable(route):
        route.fulfill(status=503, body="")
    page.context.route(engine, unavailable)
    try:
        with receipt(page, "entry"):
            page.reload()
        with receipt(page, "start"), receipt(page, "failure"):
            merge_examples(page)
        page.locator("#alert-ok").wait_for()
    finally:
        page.context.unroute(engine, unavailable)
    rows = store.report()["counts"]
    assert all((r["site"], r["tool"]) == ("pdf", "merge-pdf") for r in rows)
    assert {r["phase"]: r["total"] for r in rows} == {
        "entry": 2, "start": 2, "success": 1, "failure": 1, "download": 1,
    }, rows
    print("pdf merge output, failure and event counts OK", flush=True)
    check_compression(page, event.value.path(), store)


def check_compression(page, merged, store):
    from zipfile import ZipFile
    examples = ROOT / "portal/public/guides/examples"
    tiny = merged.read_bytes()
    files = [{"name": "book.pdf", "mimeType": "application/pdf", "buffer": tiny}]
    downloads = []
    def capture(download):
        downloads.append(download)
    page.on("download", capture)

    def run_compression(items):
        page.goto(origin("pdf") + "/zh/compress-pdf")
        page.locator("#file-input").set_input_files(items)
        page.locator("#compression-algorithm").select_option("photon")
        page.locator("#process-btn").click()
        page.locator("#alert-ok").wait_for(timeout=30000)

    run_compression(files)
    assert "未自动下载" in page.locator("#alert-message").inner_text(), "larger PDF was automatically downloaded or missing the warning"
    assert not downloads, "larger PDF was downloaded automatically"
    with receipt(page, "download", "compress-pdf"), page.expect_download() as out:
        page.locator("#download-compression-result").click()
    assert out.value.path().stat().st_size > len(tiny)
    assert_two_page_pdf(out.value.path())
    print("PDF manual download (bytes)", len(tiny), out.value.path().stat().st_size, flush=True)
    with receipt(page, "no_saving", "compress-pdf"):
        run_compression(files * 2)
    assert len(downloads) == 1, "larger batch was downloaded automatically"
    with receipt(page, "download", "compress-pdf"), page.expect_download() as out:
        page.locator("#download-compression-result").click()
    with ZipFile(out.value.path()) as zipped:
        assert len(set(zipped.namelist())) == 2
        assert all(zipped.read(name).startswith(b"%PDF") for name in zipped.namelist())
    source = examples / "page-break.pdf"
    with receipt(page, "success", "compress-pdf"), receipt(page, "download", "compress-pdf"), page.expect_download() as out:
        run_compression([source])
    assert out.value.path().stat().st_size < source.stat().st_size
    assert not page.locator("#download-compression-result:visible").count()
    counts = {r["phase"]: r["total"] for r in store.report()["counts"] if r["tool"] == "compress-pdf"}
    assert counts == {"start": 3, "no_saving": 2, "success": 1, "download": 3, "entry": 3}, counts
    page.remove_listener("download", capture)


def check_tools(page):
    for slug in ["json-prettify", "yaml-prettify", "html-wysiwyg-editor"]:
        page.goto(origin("tools") + "/" + slug)
        page.locator("[data-test-id=locale-hint]").wait_for()
        field = page.locator("[contenteditable=true]" if slug.startswith("html") else "textarea").first
        field.fill(MARKER)
        page.wait_for_function("m => JSON.stringify(localStorage).includes(m)", arg=MARKER)
        page.reload()
        page.locator("[data-test-id=locale-hint]").wait_for()
        assert MARKER in field.evaluate("el => el.value || el.innerText"), slug
        assert "浏览器" in page.locator("[data-storage-notice]").inner_text()
        field.fill("")
        page.wait_for_function("m => !JSON.stringify(localStorage).includes(m)", arg=MARKER)
    sensitive = ["password-strength-analyser", "token-generator", "bcrypt", "encryption",
                 "hmac-generator", "wifi-qrcode-generator", "rsa-key-pair-generator",
                 "basic-auth-generator", "jwt-parser"]
    for slug in sensitive:
        page.goto(origin("tools") + "/" + slug)
        page.locator("[data-test-id=locale-hint]").wait_for()
        assert re.search("[一-龥]", page.locator("[data-sensitive-notice]").inner_text()), slug
    notice = page.locator("[data-sensitive-notice]")
    assert "脱敏" in notice.inner_text()
    page.locator("[data-test-id=locale-hint-switch]").click()
    page.wait_for_function("() => !/[脱敏]/.test(document.querySelector('[data-sensitive-notice]').innerText)")
    assert "JWT" in notice.inner_text().upper()
    for slug in sensitive:
        page.goto(origin("tools") + "/" + slug)
        page.wait_for_function("() => document.querySelector('[data-sensitive-notice]')?.innerText.match(/[a-z]{4}/)")
        assert not re.search("[一-龥]", notice.inner_text()), slug
    page.goto(origin("tools") + "/json-prettify")
    page.get_by_text("This browser retains", exact=False).first.wait_for()


@contextmanager
def local_receiver():
    # Use the built allowlist and the actual HTTP handler. No worker, SMTP or remote requests.
    with tempfile.TemporaryDirectory(prefix="afeiii-local-inbox-") as folder:
        store = Store(folder, asset("", "/engagement/catalog.json"))
        with make_server(store, 0) as server:
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                yield server, store
            finally:
                server.shutdown()
                worker.join()


def receive_locally(route, server):
    request = route.request
    headers = {k: v for k, v in request.headers.items() if k in
               ("origin", "content-type", "access-control-request-method", "access-control-request-headers")}
    with closing(http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)) as conn:
        conn.request(request.method, urlsplit(request.url).path, request.post_data_buffer, headers)
        response = conn.getresponse()
        cors = {k: v for k, v in response.getheaders() if k.lower().startswith("access-control-")}
        return route.fulfill(status=response.status, body=response.read(), content_type="application/json", headers=cors)


def check_feedback(page, site, store):
    cases = {
        "": {path: path.strip("/").split("/")[-1] for path in public_pages("")
             if path.startswith("/guides/") and path != "/guides/"},
        "convert": {f"/{key}/": key for key in ("image", "audio", "document", "video")},
        "resume": {"/ats-checker": "ats-checker", "/privacy": "privacy"},
        "check": {"/ssl": "ssl", "/privacy": "privacy"},
        "tools": {"/json-prettify": "json-prettify"},
        "pdf": {"/zh/ocr-pdf": "ocr-pdf", "/merge-pdf": "merge-pdf"},
    }[site]
    if not site:
        assert len(cases) == 10
    for index, (path, key) in enumerate(cases.items(), 1):
        page.goto(origin(site) + path + "?source=test#faq")
        page.locator("[data-feedbackfin-button]").click()
        page.locator("textarea[name=message]").fill("Local test only")
        with page.expect_response(lambda r: r.url == origin("") + "/engagement/v1/feedback"
                                   and r.request.method == "POST") as event:
            page.locator(".feedbackfin-submit").click()
        response = event.value
        payload = response.request.post_data_json
        assert response.status == 201, (site, path, response.status)
        assert response.json() == {"received": True, "id": payload["id"]}
        assert "source=test" not in str(payload) and "referer" not in response.request.headers
        page.locator(".feedbackfin-submit:enabled").wait_for()
        if not site:
            page.get_by_text("已收到反馈，感谢帮助我们改进。").wait_for()
        assert page.locator("textarea[name=message]").input_value() == ""
        rows = store.report()["feedback"]
        assert len(rows) == index
        row = next(r for r in rows if r["id"] == payload["id"])
        assert (row["site"], row["tool"]) == (site or "portal", key), (site, path, row["tool"])
    assert not store.report()["counts"], "default-off must not emit events"


def check_localized_feedback(page):
    for path, title, direction, policy in [
        ("/zh/merge-pdf", "反馈问题", "ltr", "/zh/privacy"),
        ("/merge-pdf", "Report an issue", "ltr", "/privacy"),
        ("/ar/merge-pdf", "الإبلاغ عن مشكلة", "rtl", "/ar/privacy"),
    ]:
        page.goto(origin("pdf") + path)
        page.get_by_role("button", name=title, exact=True).click()
        dialog = page.locator("#feedbackfin-dialog[open]")
        assert dialog.locator("h2").inner_text() == title
        assert dialog.evaluate("d => getComputedStyle(d).direction") == direction
        assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth")
        assert dialog.locator('a[target="_blank"]').evaluate("a => a.href") == origin("pdf") + policy
        assert asset("pdf", policy)
        if policy == "/ar/privacy":
            with page.expect_popup() as popup:
                dialog.locator('a[target="_blank"]').click()
            notice = popup.value
            notice.wait_for_load_state("networkidle")
            assert notice.url == origin("pdf") + policy
            assert notice.locator('html[lang="ar"][dir="rtl"] main').count() == 1
            assert "الخصوصية" in notice.title() and "افتراضي" in notice.locator("main").inner_text()
            assert notice.locator('meta[name="robots"]').get_attribute("content").startswith("noindex")
            assert notice.locator('[role=menuitem][data-lang=ar]').count() == 1
            assert notice.evaluate("document.documentElement.scrollWidth <= innerWidth")
            notice.close()
        assert not dialog.locator("input[type=checkbox]").is_checked()
        page.keyboard.press("Escape")


def check_navigation(page, site, store, events):
    # Use the application's links, router and compiled bundle. Only the receiver is local.
    start, target, first, second = {
        "tools": ("/json-prettify", "/json-to-csv", "json-prettify", "json-to-csv"),
        "check": ("/", "/ssl", "home", "ssl"),
        "convert": ("/", "/image/", "home", "image"),
    }[site]
    trigger = "[data-feedbackfin-button]"
    preference = ".feedbackfin-preference input"
    page.goto(origin(site) + start)
    page.wait_for_load_state("networkidle")
    page.locator(trigger).click()
    with receipt(page, "entry"):
        page.locator(preference).check()
    page.keyboard.press("Escape")
    if site == "tools":
        # Delay the real copy handler across a Vue navigation without touching the OS clipboard.
        page.add_init_script("""
            Object.defineProperty(navigator, 'clipboard', {value: {
              writeText: text => new Promise(resolve => {
                window.finishCopy = () => { resolve(); return text; };
              }),
            }});
        """)
    with receipt(page, "entry"):
        page.reload()
    page.wait_for_load_state("networkidle")
    assert events == [first, first], (site, "cold load", events)
    original = page.evaluate("performance.timeOrigin")
    page.locator(trigger).click()
    page.keyboard.press("Escape")
    if site == "tools":
        page.locator("textarea").first.fill('{"value":"' + MARKER + '"}')
        page.locator("code.n-code").filter(has_text=MARKER).first.wait_for()
        with receipt(page, "start") as started:
            page.get_by_role("button", name=re.compile("复制到剪贴板|Copy to clipboard", re.I)).first.click()
        assert started.value.status == 200
        page.wait_for_function("typeof window.finishCopy === 'function'")

    with receipt(page, "entry") as entered:
        page.locator(f'a[href="{target}"]:visible').first.click()
    assert entered.value.status == 200
    page.wait_for_url(origin(site) + target)
    page.wait_for_load_state("networkidle")
    assert page.evaluate("performance.timeOrigin") == original, site
    assert page.locator(trigger).count() == 1, (site, "missing or duplicate feedback")
    assert events == [first, first, second], (site, "navigation", events)
    if site == "tools":
        with receipt(page, "success") as completed:
            assert MARKER in page.evaluate("window.finishCopy()")
        assert completed.value.status == 200
        result = completed.value.request.post_data_json
        assert result["id"] == started.value.request.post_data_json["id"] and result["tool"] == first
    page.locator(trigger).click()
    page.locator("textarea[name=message]").fill("Local navigation check")
    with page.expect_response(lambda r: r.url.endswith("/v1/feedback") and r.request.method == "POST") as reply:
        page.locator(".feedbackfin-submit").click()
    assert reply.value.status == 201 and reply.value.request.post_data_json["tool"] == second
    page.keyboard.press("Escape")
    # popstate can precede Astro's body replacement and page-load event.
    with receipt(page, "entry") as returned:
        page.go_back()
    assert returned.value.status == 200
    page.wait_for_url(origin(site) + start)
    page.wait_for_load_state("networkidle")
    assert events == [first, first, second, first], (site, "back", events)
    assert sum(row["total"] for row in store.report()["counts"] if row["phase"] == "entry") == 4
    page.locator(trigger).click()
    page.locator(preference).uncheck()
    page.keyboard.press("Escape")
    print(site, "navigation, feedback and entry counts OK", flush=True)


def serve_build(context, site, server, violations, entries, *, cross_site=False):
    hosts = {urlsplit(origin(key)).hostname: key for key in BUILDS if cross_site or key == site}
    external = set()
    for name in ("catalog.json", "feedbackfin.js", "feedbackfin.css"):
        path = "/engagement/" + name
        assert asset(site, path).read_text("utf8") == (ROOT / "portal/public" / path[1:]).read_text("utf8"), (site, path)

    def respond(route):
        request = route.request
        url = urlsplit(request.url)
        if AD.search(request.url) or MARKER in unquote(request.url) or MARKER.encode() in (request.post_data_buffer or b""):
            violations.append((url.hostname, request.method))
        if request.url in (origin("") + "/engagement/v1/feedback", origin("") + "/engagement/v1/events"):
            if url.path.endswith("/events") and request.method == "POST":
                event = request.post_data_json
                if set(event) != {"id", "site", "phase", "tool"} or "referer" in request.headers:
                    violations.append("unexpected telemetry fields or referrer")
                if event["phase"] == "entry":
                    entries.append(event["tool"])
            return receive_locally(route, server)
        if url.hostname not in hosts:
            external.add(url.hostname)
            return route.abort()
        site = hosts[url.hostname]
        # Standalone frontend build, no live accounts or server configuration.
        if site == "resume" and url.path == "/api/auth/get-session":
            return route.fulfill(status=401, json={"message": "Signed out"})
        if site == "resume" and url.path == "/api/rpc/resume/getRoot":
            return route.fulfill(json={"json": {"status": "disabled"}})
        if site == "resume" and url.path == "/api/rpc/flags/get":
            return route.fulfill(json={"json": {"disableSignups": False, "disableEmailAuth": False}})
        file = asset(site, url.path)
        if file and request.method == "GET":
            headers = {"Cross-Origin-Opener-Policy": "same-origin",
                       "Cross-Origin-Embedder-Policy": "require-corp"} if site == "convert" else {}
            return route.fulfill(path=file, headers=headers)
        return route.fulfill(status=404, body="{}")

    context.route("**/*", respond)
    return external


def run(browser, site, server, store):
    violations, entries = [], []
    context = browser.new_context(locale="en-US" if site == "tools" else "zh-CN", service_workers="block")
    external = serve_build(context, site, server, violations, entries)
    page = context.new_page()
    page.set_default_timeout(12000)
    page.on("pageerror", lambda e: violations.append(str(e)[:140]))
    for width in (375, 1366):
        page.set_viewport_size({"width": width, "height": 830})
        for path in ["/", PRIVACY[site]]:
            page.goto(origin(site) + path)
            if site == "resume":
                page.wait_for_load_state("networkidle")
            page.locator("h1").first.wait_for()
            if path != "/":
                page.get_by_text("AdSense", exact=False).first.wait_for()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (site, path, width)
    check_feedback(page, site, store)
    if site in ("check", "convert", "tools"):
        check_navigation(page, site, store, entries)
    if site == "tools":
        check_tools(page)
    if site == "pdf":
        check_pdf(page)
        page.set_viewport_size({"width": 375, "height": 830})
        check_localized_feedback(page)
        check_merge_counts(page, store)
    context.close()
    assert not violations, (site, violations[:4])
    print(site or "portal", "browser OK, intercepted external hosts", external, flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for site in (sys.argv[1:] or BUILDS):
            site = "" if site == "portal" else site
            audit_pages(site)
            with local_receiver() as (server, store):
                run(browser, site, server, store)
        browser.close()
