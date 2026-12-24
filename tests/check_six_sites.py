"""Run after all six production builds. Requires Python Playwright, Chrome and Node."""
import re
import subprocess
from pathlib import Path
from urllib.parse import urlsplit, unquote
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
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


def audit_pages(site):
    paths = public_pages(site)
    assert len(set(paths)) == {"": 15, "tools": 97, "pdf": 159, "check": 31,
                               "convert": 10, "resume": 3}[site], site
    for path in paths:
        file = asset(site, path)
        assert file, (site, path)
        html = file.read_text("utf8")
        assert not AD.search(html), (site, path)
        assert "<title" in html and "<h1" in html, (site, path)
        assert "noindex" not in " ".join(re.findall(r'<meta[^>]+robots[^>]+>', html, re.I)).lower(), path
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


def run(browser, site):
    violations = []
    external = set()
    feedback = []

    def respond(route):
        request = route.request
        url = urlsplit(request.url)
        if AD.search(request.url) or MARKER in unquote(request.url) or MARKER.encode() in (request.post_data_buffer or b""):
            violations.append((url.hostname, request.method))
        if url.hostname != urlsplit(origin(site)).hostname:
            external.add(url.hostname)
            return route.abort()
        if site == "" and url.path == "/engagement/v1/feedback":
            payload = request.post_data_json
            feedback.append(payload)
            return route.fulfill(json={"received": True, "id": payload["id"]})
        # Standalone frontend build, no live accounts or server configuration.
        if site == "resume" and url.path == "/api/auth/get-session":
            return route.fulfill(status=401, json={"message": "Signed out"})
        if site == "resume" and url.path == "/api/rpc/resume/getRoot":
            return route.fulfill(json={"json": {"status": "disabled"}})
        if site == "resume" and url.path == "/api/rpc/flags/get":
            return route.fulfill(json={"json": {"disableSignups": False, "disableEmailAuth": False}})
        file = asset(site, url.path)
        if file and request.method == "GET":
            return route.fulfill(path=file)
        return route.fulfill(status=404, body="{}")

    context = browser.new_context(locale="en-US" if site == "tools" else "zh-CN", service_workers="block")
    context.route("**/*", respond)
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
    if site == "":
        for path in public_pages(site):
            if not path.startswith("/guides/") or path == "/guides/":
                continue
            page.goto(origin(site) + path + "?source=test#faq")
            page.locator("[data-feedbackfin-button]").click()
            page.locator("textarea[name=message]").fill("Local test only")
            page.locator(".feedbackfin-submit").click()
            page.get_by_text("已收到反馈，感谢帮助我们改进。").wait_for()
            assert feedback[-1]["tool"] == path.strip("/").split("/")[-1]
            assert "source=test" not in str(feedback[-1])
        assert len(feedback) == 10
    if site == "tools":
        check_tools(page)
    if site == "pdf":
        check_pdf(page)
    context.close()
    assert not violations, (site, violations[:4])
    print(site or "portal", "browser OK, intercepted external hosts", external, flush=True)


if __name__ == "__main__":
    import sys
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for site in (sys.argv[1:] or BUILDS):
            site = "" if site == "portal" else site
            audit_pages(site)
            run(browser, site)
        browser.close()
