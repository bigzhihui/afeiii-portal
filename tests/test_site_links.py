"""Exercise actual cross-site anchors in the locally built sites. No external requests."""
from html.parser import HTMLParser
import json
import unittest
from urllib.parse import urljoin, urlsplit

from playwright.sync_api import sync_playwright

from check_six_sites import (BUILDS, PRIVACY, ROOT, asset, local_receiver, origin,
                             public_pages, serve_build)


class Anchors(HTMLParser):
    def __init__(self, site, path, html=None):
        super().__init__()
        self.links = []
        self.nav = None
        self.menus = []
        self.language = None
        self.base = origin(site) + path
        self.feed(asset(site, path).read_text("utf8") if html is None else html)

    def handle_starttag(self, tag, attrs):
        if tag == "html":
            self.language = dict(attrs).get("lang")
        elif tag == "nav":
            self.nav = []
        elif tag == "a" and (href := dict(attrs).get("href")):
            absolute = urljoin(self.base, href)
            self.links.append(absolute)
            if self.nav is not None:
                self.nav.append(absolute.split("#")[0])

    def handle_endtag(self, tag):
        if tag == "nav" and self.nav is not None:
            self.menus.append(self.nav)
            self.nav = None


# Independent, human-facing routes. Changes to a generated file cannot change expectations.
PAIRS = {
    "image-format-conversion": ("convert", ["/image/"]),
    "image-under-200kb": ("convert", ["/image/"]),
    "merge-compress-pdf": ("pdf", ["/zh/merge-pdf", "/zh/compress-pdf"]),
    "pdf-text-ocr": ("pdf", ["/zh/ocr-pdf", "/zh/pdf-to-text"]),
    "word-pdf-layout": ("pdf", ["/zh/page-dimensions"]),
    "json-formatting": ("tools", ["/json-prettify"]),
    "excel-csv-encoding": ("tools", ["/json-to-csv"]),
    "mp4-no-sound": ("convert", ["/video/"]),
    "resume-create-export": ("resume", ["/", "/ats-checker"]),
    "website-check-report": ("check", ["/", "/status", "/redirects", "/dns", "/ssl"]),
}


class SiteLinks(unittest.TestCase):
    def test_articles_and_tools_link_in_both_directions(self):
        self.assertEqual({p for p in public_pages("") if p.startswith("/guides/") and p != "/guides/"},
                         {f"/guides/{slug}/" for slug in PAIRS})
        for slug, (site, paths) in PAIRS.items():
            article = f"/guides/{slug}/"
            content = Anchors("", article)
            for path in paths:
                with self.subTest(guide=slug, path=path):
                    self.assertIn(origin(site) + path, content.links)
                    matches = [href for href in Anchors(site, path).links
                               if href.split("#")[0] == origin("") + article]
                    self.assertEqual(len(matches), 1)
                    fragment = urlsplit(matches[0]).fragment
                    if fragment:
                        self.assertIn(f'id="{fragment}"', asset("", article).read_text("utf8"))

    def test_public_pages_and_catalog_only_tools(self):
        catalog = json.loads((ROOT / "portal/data/tool-catalog.json").read_bytes())["entries"]
        for site in BUILDS:
            paths = set(public_pages(site))
            paths.update(urlsplit(i["url"]).path for i in catalog if i["site"] == site)
            for path in sorted(paths):
                with self.subTest(site=site, path=path):
                    page = Anchors(site, path)
                    privacy = PRIVACY[site]
                    pdf_home = "/zh/"
                    if site == "pdf":
                        pdf_home = "/" if page.language == "en" else f"/{page.language}/"
                        privacy = {"zh": "/zh/privacy", "zh-TW": "/zh/privacy",
                                   "ar": "/ar/privacy"}.get(page.language, "/privacy")
                        if page.language != "zh":
                            self.assertFalse(any(u.startswith(origin("") + "/guides/") for u in page.links))
                    if path != privacy:
                        self.assertIn(origin(site) + privacy, page.links)
                    elif site:
                        self.assertIn(origin("") + "/privacy/#advertising", page.links)
                    if site == "pdf" and path.split("/")[-1] in ("pdf-workflow", "pdf-multi-tool"):
                        # Full-screen editors have a compact toolbar instead of a footer.
                        self.assertIn(origin(site) + privacy.replace("privacy", "contact"), page.links)
                        self.assertIn("https://github.com/bigzhihui/afeiii-pdf", page.links)
                        continue
                    expected = [origin(s) + (pdf_home if s == "pdf" else "/") for s in BUILDS]
                    if (site, path) == ("", "/"):
                        expected.remove(origin("") + "/")
                    self.assertIn(sorted(expected), [sorted(menu) for menu in page.menus])


class NavigationBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        browser = pw.chromium.launch(channel="chrome")
        cls.addClassCleanup(browser.close)
        cls.server, cls.store = cls.enterClassContext(local_receiver())
        cls.context = browser.new_context(locale="zh-CN", service_workers="block")
        cls.addClassCleanup(cls.context.close)
        cls.violations, cls.entries = [], []
        cls.context.set_default_timeout(8000)
        serve_build(cls.context, "", cls.server, cls.violations, cls.entries, cross_site=True)

    def tearDown(self):
        for page in self.context.pages:
            page.close()
        self.assertEqual(self.violations, [])
        self.assertEqual(self.entries, [])

    def test_navigation_and_feedback_policy(self):
        page = self.context.new_page()
        for width in (1366, 375):
            page.set_viewport_size({"width": width, "height": 812})
            for site in BUILDS:
                with self.subTest(site=site, width=width):
                    path = "/zh/" if site == "pdf" else "/"
                    page.goto(origin(site) + path, wait_until="networkidle")
                    # A previously expanded desktop sidebar can reopen as a drawer.
                    if site == "tools" and page.locator(".overlay:visible").count():
                        page.locator(".overlay:visible").click(position={"x": width - 20, "y": 90})
                    menu = page.locator('nav[aria-label="十三月工具导航"]' if site else 'nav.site-links')
                    menu.wait_for()
                    anchors = menu.locator("a")
                    targets = [origin(s) + ("/zh/" if s == "pdf" else "/") for s in BUILDS if s or site]
                    self.assertCountEqual(anchors.evaluate_all("links => links.map(a => a.href.split('#')[0])"), targets)
                    for link in anchors.all():
                        link.click(trial=True)
                    self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                    page.locator(".feedbackfin-trigger").click()
                    dialog = page.locator("#feedbackfin-dialog")
                    policy = dialog.locator("a[target=_blank]")
                    self.assertEqual(policy.evaluate("a => a.href"), origin(site) + PRIVACY[site])
                    self.assertEqual(dialog.locator("a[href^=mailto]").get_attribute("href"),
                                     "mailto:support@afeiii.com")
                    page.keyboard.press("Escape")
                    page.locator(f'a[href="{PRIVACY[site]}"]:visible').first.click(trial=True)

    def test_privacy_notice_names_both_controls(self):
        page = self.context.new_page()
        for site, path in [*PRIVACY.items(), ("pdf", "/privacy"), ("pdf", "/ar/privacy")]:
            with self.subTest(site=site, path=path):
                page.goto(origin(site) + path, wait_until="networkidle")
                dock = page.locator(".feedbackfin-dock")
                dock.wait_for()
                # Match the visible notice, excluding the controls themselves.
                notice = page.locator("body").evaluate("""body => Array.from(body.children)
                    .filter(el => !el.matches('.feedbackfin-dock,dialog,script,style'))
                    .map(el => el.innerText || '').join(' ')""")
                for label in dock.locator("button").all_inner_texts():
                    self.assertIn(label, notice, f"{path} missing {label}")

    def test_controls_clear_privacy_dock(self):
        page = self.context.new_page()
        for width in (320, 360, 1366):
            page.set_viewport_size({"width": width, "height": 740})
            with self.subTest(site="resume", width=width):
                page.goto(origin("resume") + "/ats-checker", wait_until="networkidle")
                page.evaluate("document.fonts.ready")
                page.evaluate("scrollTo({top: document.scrollingElement.scrollHeight, behavior: 'instant'})")
                link = page.locator('footer nav a[href="https://convert.afeiii.com/"]')
                box = link.bounding_box()
                dock = page.locator(".feedbackfin-dock").bounding_box()
                if box["x"] + box["width"] > dock["x"]:
                    self.assertLessEqual(box["y"] + box["height"], dock["y"])
                with page.expect_popup() as target:
                    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                target.value.wait_for_url(origin("convert") + "/")
                target.value.close()
            with self.subTest(site="pdf", width=width):
                page.goto(origin("pdf") + "/zh/", wait_until="networkidle")
                # The home page shows the button only after scrolling back up.
                page.evaluate("scrollTo({top: 1000, behavior: 'instant'})")
                page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
                page.evaluate("scrollTo({top: 600, behavior: 'instant'})")
                button = page.locator("#scroll-to-top-btn.visible")
                button.wait_for()
                button.click(trial=True)
                box = button.bounding_box()
                dock = page.locator(".feedbackfin-dock").bounding_box()
                self.assertLessEqual(box["y"] + box["height"], dock["y"])
                page.locator(".feedbackfin-settings").click(trial=True)
                button.click()
                page.wait_for_function("scrollY === 0")

    def test_pdf_footer_taps_at_scroll_limit(self):
        context = self.context.browser.new_context(
            is_mobile=True, has_touch=True, device_scale_factor=2, service_workers="block")
        self.addCleanup(context.close)
        serve_build(context, "pdf", self.server, self.violations, self.entries)
        page = context.new_page()
        page.set_default_timeout(7000)
        for prefix, width, item, path in [
            ("", 320, "contactUs", "/contact"),
            ("", 360, "contactUs", "/contact"),
            ("/fr", 375, "contactUs", "/contact"),
            ("/ar", 375, "termsAndConditions", "/terms"),
            ("/ar", 1366, "aboutUs", "/about"),
            ("/zh", 375, "privacyPolicy", "/zh/privacy"),
        ]:
            with self.subTest(prefix=prefix, width=width):
                page.set_viewport_size({"width": width, "height": 812})
                page.goto(origin("pdf") + prefix + "/merge-pdf", wait_until="networkidle")
                page.locator(".feedbackfin-trigger").wait_for()
                page.evaluate("document.fonts.ready")
                page.evaluate("scrollTo({top: document.scrollingElement.scrollHeight, behavior: 'instant'})")
                link = page.locator(f'footer nav [data-i18n="footer.{item}"]')
                self.assertEqual(link.get_attribute("href"), path)
                box = link.bounding_box()
                # Locator.click() may scroll an obscured link away from the fixed button.
                page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                self.assertFalse(page.locator("#feedbackfin-dialog").is_visible())
                page.wait_for_url(origin("pdf") + path)

    def test_pdf_traditional_chinese_uses_one_privacy_destination(self):
        page = self.context.new_page()
        for path in ["/zh-TW/", "/zh-TW/merge-pdf", "/zh-TW/pdf-workflow"]:
            with self.subTest(path=path):
                page.goto(origin("pdf") + path, wait_until="networkidle")
                link = page.locator('footer nav a[href$="/privacy"], [data-editor-links] a[href$="/privacy"]')
                self.assertEqual(link.get_attribute("href"), "/zh/privacy")
                page.locator(".feedbackfin-trigger").click()
                self.assertEqual(page.locator('#feedbackfin-dialog a[target="_blank"]').get_attribute("href"),
                                 "/zh/privacy")
                page.keyboard.press("Escape")

    def test_feedback_policy_links_to_retention_and_deletion(self):
        page = self.context.new_page()
        destination = origin("") + "/privacy/#feedback"
        for site, path in [("convert", "/privacy/"), ("pdf", "/privacy"),
                           ("pdf", "/zh/privacy"), ("pdf", "/ar/privacy")]:
            with self.subTest(site=site, path=path):
                page.goto(origin(site) + path, wait_until="networkidle")
                link = page.locator(f'main a[href="{destination}"]:visible')
                self.assertEqual(link.count(), 1)
                link.click()
                page.wait_for_url(destination)
                section = page.locator("#feedback").inner_text()
                for detail in ("90 天", "邮件副本", "删除反馈", "support@afeiii.com"):
                    self.assertIn(detail, section)

    def test_english_feedback_after_startup_and_language_switch(self):
        for site, path in [("tools", "/json-prettify"), ("convert", "/image/")]:
            with self.subTest(site=site):
                context = self.context.browser.new_context(locale="en-US", service_workers="block")
                self.addCleanup(context.close)
                serve_build(context, site, self.server, self.violations, self.entries)
                if site == "convert":
                    context.add_init_script("localStorage.setItem('locale','en')")
                page = context.new_page()
                page.set_default_timeout(8000)
                page.goto(origin(site) + path, wait_until="networkidle")
                trigger = page.locator(".feedbackfin-trigger")
                dialog = page.locator("#feedbackfin-dialog")
                if site == "tools":
                    hint = page.locator('[data-test-id="locale-hint"]')
                    for width in (360, 1366):
                        page.set_viewport_size({"width": width, "height": 760})
                        hint.wait_for()
                        rect = hint.bounding_box()
                        dock = page.locator(".feedbackfin-dock").bounding_box()
                        self.assertLessEqual(rect["y"] + rect["height"], dock["y"], width)
                        page.locator('[data-test-id="locale-hint-switch"]').click(trial=True)
                        page.locator('[data-test-id="locale-hint-dismiss"]').click(trial=True)
                    trigger.click()
                    dialog.locator("textarea").fill("abc")
                    dialog.locator("select").select_option("idea")
                    page.keyboard.press("Escape")
                    page.locator('[data-test-id="locale-hint-switch"]').click()
                page.locator('html[lang^="en"]').wait_for(state="attached")
                self.assertEqual(trigger.inner_text(), "Report an issue")
                trigger.click()
                self.assertEqual(dialog.locator("h2").inner_text(), "Report an issue")
                preference = dialog.locator(".feedbackfin-preference").inner_text()
                self.assertIn("Allow anonymous usage counts and Cloudflare Web Analytics on this site", preference)
                self.assertIn("No input content is sent.", preference)
                self.assertEqual(dialog.locator("a[target=_blank]").inner_text(), "Privacy information")
                if site == "tools":
                    self.assertEqual(dialog.locator("textarea").input_value(), "abc")
                    self.assertEqual(dialog.locator("select").input_value(), "idea")
                dialog.get_by_role("button", name="Send feedback").click()
                self.assertIn("description", dialog.locator(".feedbackfin-status").inner_text())
                self.assertFalse(dialog.locator("input[type=checkbox]").is_checked())

    def test_search_catalog_and_pdf_actions(self):
        entries = json.loads((ROOT / "portal/data/tool-catalog.json").read_bytes())["entries"]
        self.assertEqual(len(entries), 239)
        cases = [(item["name"], item["id"], item["url"]) for item in entries]
        actions = [("PDF" + name, key, url) for name, key, url in cases
                   if key.startswith("pdf:") and "pdf" not in name.lower()]
        self.assertEqual(len(actions), 36)
        page = self.context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        for width in (1366, 375):
            with self.subTest(width=width):
                page.set_viewport_size({"width": width, "height": 812})
                page.goto(origin("") + "/")
                field = page.locator("#tool-search")
                for query, key, url in cases + actions:
                    field.fill(query)
                    field.press("Enter")
                    first = page.locator(".catalog-item:not([hidden]) a.tool-link").first
                    self.assertEqual(first.evaluate(
                        "a => [a.parentElement.dataset.id, a.href, document.activeElement === a]"
                    ), [key, url, True], query)
                for query in ("Word文档转PDF", "Excel表格转PDF"):
                    field.fill(query)
                    field.press("Enter")
                    self.assertTrue(page.locator("#search-empty").is_visible())
                    self.assertEqual(page.locator(".catalog-item:visible").count(), 0)
                field.fill("照片转PNG")
                field.press("Enter")
                self.assertEqual(page.locator("a.tool-link:focus").get_attribute("href"),
                                 origin("convert") + "/image/")
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                self.assertEqual(page.url, origin("") + "/")
        self.assertEqual(errors, [])

    def test_search_preserves_both_image_guides(self):
        page = self.context.new_page()
        for width in (1366, 375):
            with self.subTest(width=width):
                page.set_viewport_size({"width": width, "height": 812})
                page.goto(origin("") + "/", wait_until="networkidle")
                page.locator("#tool-search").fill("图片转换")
                page.locator("#site-filter").select_option("convert")
                links = page.locator('[data-id="convert:image"] a.related-guide:visible')
                self.assertEqual(links.evaluate_all("links => links.map(a => a.pathname)"),
                                 ["/guides/image-format-conversion/", "/guides/image-under-200kb/"])
                for link in links.all():
                    link.click(trial=True)

    def test_privacy_links_after_startup(self):
        page = self.context.new_page()
        destination = origin("") + "/privacy/#advertising"
        for site in BUILDS:
            if not site:
                continue
            with self.subTest(site=site):
                page.goto(origin(site) + PRIVACY[site], wait_until="networkidle")
                link = page.locator(f'a[href="{destination}"]:visible')
                target = page
                if link.get_attribute("target") == "_blank":
                    with self.context.expect_page() as opened:
                        link.click()
                    target = opened.value
                else:
                    link.click()
                target.wait_for_url(destination)
                target.locator("#advertising").wait_for()
                if target != page:
                    target.close()

    def test_open_guide_and_return_to_tool(self):
        page = self.context.new_page()
        for slug, (site, paths) in PAIRS.items():
            for path in paths:
                with self.subTest(site=site, tool=path, guide=slug):
                    tool = origin(site) + path
                    guide = origin("") + f"/guides/{slug}/"
                    page.goto(tool, wait_until="networkidle")
                    link = page.locator(f'a[href^="{guide}"]')
                    if path in ("/zh/merge-pdf", "/zh/compress-pdf"):
                        link.locator("xpath=ancestor::details/summary").click()
                    with self.context.expect_page() as opened:
                        link.click()
                    article = opened.value
                    article.wait_for_load_state("domcontentloaded")
                    self.assertEqual(article.url, link.evaluate("a => a.href"))
                    with self.context.expect_page() as returned:
                        article.locator(f'main a[href="{tool}"]').first.click()
                    destination = returned.value
                    destination.wait_for_load_state("domcontentloaded")
                    self.assertEqual(destination.url, tool)
                    destination.locator(".feedbackfin-trigger").wait_for()
                    destination.close()
                    article.close()


if __name__ == "__main__":
    unittest.main()
