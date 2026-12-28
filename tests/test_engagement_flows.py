"""Browser regressions on six-site builds. Only the loopback test receiver gets requests."""
import unittest
from contextlib import contextmanager

from playwright.sync_api import sync_playwright

from check_six_sites import (MARKER, assert_two_page_pdf, asset, local_receiver, merge_examples,
                             origin, public_pages, receipt, serve_build)


BUTTON = ".feedbackfin-trigger"
MESSAGE = "#feedbackfin-dialog [name=message]"
SEND = ".feedbackfin-submit"
CONSENT = ".feedbackfin-preference input"
FEEDBACK = origin("") + "/engagement/v1/feedback"
TEXT = "Local test: the previous page did not work."
PAGE_CHANGES = (
    ("tools", "/json-prettify", "/json-to-csv", "json-prettify"),
    ("convert", "/", "/image/", "home"),
    ("resume", "/ats-checker", "/", "ats-checker"),
    ("check", "/ssl", "/faq", "ssl"),
)


def submitted(page):
    return page.expect_response(lambda r: r.url == FEEDBACK and r.request.method == "POST")


def navigate(page, site, path):
    before = page.evaluate("performance.timeOrigin")
    page.keyboard.press("Escape")
    page.locator(f'a[href="{path}"]:visible').first.click()
    page.wait_for_url(origin(site) + path)
    page.wait_for_load_state("domcontentloaded")
    page.locator(BUTTON).wait_for()
    assert page.evaluate("performance.timeOrigin") == before, "must exercise client-side navigation"


class EngagementFlows(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch(channel="chrome", ignore_default_args=["--disable-back-forward-cache"])
        cls.addClassCleanup(cls.browser.close)

    @contextmanager
    def site(self, site, *, denied=False, cross_site=False):
        with local_receiver() as (server, store):
            context = self.browser.new_context(locale="zh-CN", service_workers="block",
                                               viewport={"width": 1366, "height": 830})
            try:
                violations, entries = [], []
                serve_build(context, site, server, violations, entries, cross_site=cross_site)
                context.set_default_timeout(7500)
                context.on("weberror", lambda error: violations.append(str(error.error)[:140]))
                if denied:
                    context.add_init_script("""
                        for (const key of ['localStorage','sessionStorage'])
                          Object.defineProperty(window, key, {get() {
                            throw new DOMException('Site data blocked', 'SecurityError');
                          }});
                    """)
                yield context.new_page(), store, entries
                self.assertEqual(violations, [])
                if denied:
                    self.assertEqual(store.report()["counts"], [])
            finally:
                context.close()

    def check_disabled(self, page):
        page.locator(BUTTON).click()
        self.assertFalse(page.locator(CONSENT).is_checked())
        self.assertTrue(page.locator(CONSENT).is_disabled())
        page.keyboard.press("Escape")

    def test_split_counts_only_requested_actions(self):
        with self.site("pdf") as (page, store, _):
            page.goto(origin("pdf") + "/zh/split-pdf")
            page.locator(BUTTON).click()
            with receipt(page, "entry"):
                page.locator(CONSENT).check()
            page.keyboard.press("Escape")
            page.locator("#file-input").set_input_files({
                "name": MARKER + ".pdf", "mimeType": "application/pdf",
                "buffer": asset("", "/guides/examples/chapter-a.pdf").read_bytes()})
            page.locator("#page-range").fill("99")
            with receipt(page, "failure", "split-pdf"):
                page.locator("#process-btn").click()
            page.locator("#alert-ok").click()
            page.locator("#page-range").fill("1")
            with receipt(page, "success", "split-pdf"), receipt(page, "download"), page.expect_download() as out:
                page.locator("#process-btn").click()
            self.assertTrue(out.value.path().read_bytes().startswith(b"%PDF"))
            self.assertEqual({r["phase"]: r["total"] for r in store.report()["counts"]},
                             {"entry": 1, "start": 2, "success": 1, "failure": 1, "download": 1})

    def test_ssl_counts_real_job_not_private_result_url(self):
        import subprocess
        from check_six_sites import ROOT
        # Use the actual Astro middleware for the page. All check API replies are local fixtures.
        html = subprocess.check_output(["node", "--input-type=module", "-e", """
            import { createServer } from 'node:http';
            import { handler } from './dist/server/entry.mjs';
            const server = createServer((req, res) => handler(req, res, () => res.writeHead(404).end()));
            await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
            try {
              const endpoint = 'http://127.0.0.1:' + server.address().port + '/ssl/example.com';
              const response = await fetch(endpoint, {redirect:'error'});
              if (!response.ok) throw Error('Local result returned ' + response.status);
              console.log(await response.text());
            } finally { server.close(); }
        """], cwd=ROOT / "web-check", timeout=25)
        with self.site("check") as (page, store, _):
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
            page.route("**/ssl/example.com", lambda route: route.fulfill(content_type="text/html", body=html))
            errors = [{"error": "local only"}, {"subject": {"CN": "example.com"}, "issuer": {"O": "test"},
                                               "valid_from": "Jan 1 00:00:00 2025 GMT", "valid_to": "Jan 1 00:00:00 2028 GMT"}]
            page.route("**/api/ssl?*", lambda route: route.fulfill(json=errors.pop(0)))
            for phase in ("failure", "success"):
                with receipt(page, "start", "ssl"), receipt(page, phase, "ssl"):
                    page.goto(origin("check") + "/ssl/example.com")
            self.assertFalse(errors)
            self.assertEqual({(r["tool"], r["phase"]): r["total"] for r in store.report()["counts"]},
                             {("ssl", "start"): 2, ("ssl", "failure"): 1, ("ssl", "success"): 1})

    def test_search_counts_actions_not_keystrokes_or_terms(self):
        with self.site("") as (page, store, _):
            page.goto(origin("") + "/")
            field = page.locator("#tool-search")
            field.fill(MARKER)
            field.press("Enter")
            self.assertEqual(store.report()["counts"], [])
            page.locator(BUTTON).click()
            with receipt(page, "entry"):
                page.locator(CONSENT).check()
            page.keyboard.press("Escape")
            field.fill("PDF" + MARKER)
            self.assertEqual([r["phase"] for r in store.report()["counts"]], ["entry"])
            with receipt(page, "search_empty_pdf", "home"):
                field.press("Enter")
            field.press("Enter")
            field.fill("图片压缩到 200 KB")
            with receipt(page, "search_hit_image", "home"):
                field.press("Enter")
            page.evaluate("window.addEventListener('click', e => e.preventDefault(), {once:true})")
            with receipt(page, "search_open_image", "home"):
                page.locator('[data-id="guide:image-under-200kb"] a.tool-link').click()
            page.locator(BUTTON).click()
            page.locator(CONSENT).uncheck()
            page.keyboard.press("Escape")
            field.fill("SSL检测")
            field.press("Enter")
            self.assertEqual({r["phase"]: r["total"] for r in store.report()["counts"]},
                             {"entry": 1, "search_hit_image": 1, "search_open_image": 1, "search_empty_pdf": 1})

    def test_matched_category_is_stable_and_never_sends_query(self):
        with self.site("") as (page, store, _):
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
            with receipt(page, "entry"):
                page.goto(origin("") + "/")
            page.evaluate("window.addEventListener('click', e => e.preventDefault())")
            field = page.locator("#tool-search")
            for query, category in [("在线简历制作与 PDF 导出", "resume"), ("键盘按键检测与键码查询", "code"),
                                    ("合并多个 PDF", "pdf"), ("JPG 压缩", "image"), ("IP 查询", "check")]:
                field.fill(query)
                for action in ["hit", "open"]:
                    with page.expect_response(lambda r: r.url.endswith("/v1/events") and r.request.method == "POST") as sent:
                        if action == "hit":
                            field.press("Enter")
                        else:
                            page.locator(".tool-link:focus").click()
                    data = sent.value.request.post_data_json
                    self.assertEqual(set(data), {"id", "site", "tool", "phase"})
                    self.assertEqual(data["phase"], f"search_{action}_{category}", query)

    def test_search_filters_do_not_restart_a_confirmed_query(self):
        with self.site("") as (page, store, _):
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
            with receipt(page, "entry"):
                page.goto(origin("") + "/")
            page.evaluate("window.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault() })")
            field = page.locator("#tool-search")
            site = page.locator("#site-filter")
            result = page.locator('[data-id="pdf:extract-pages"] a.tool-link')
            field.fill("PDF 提取页面")
            with receipt(page, "search_hit_pdf"):
                field.press("Tab")
            site.select_option("pdf")
            with receipt(page, "search_open_pdf"):
                result.click()
            site.select_option("all")
            page.locator('[data-filter="all"]').click()
            result.click()
            field.press("Enter")
            field.fill("SSL 检测")
            with receipt(page, "search_hit_check"):
                field.press("Enter")
            field.press("Escape")
            field.fill("SSL 检测")
            with receipt(page, "search_hit_check"):
                field.press("Enter")
            self.assertEqual({r["phase"]: r["total"] for r in store.report()["counts"]},
                             {"entry": 1, "search_hit_pdf": 1, "search_open_pdf": 1, "search_hit_check": 2})

    def test_short_pdf_titles_and_aliases_keep_their_anonymous_category(self):
        with self.site("") as (page, store, _):
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
            with receipt(page, "entry"):
                page.goto(origin("") + "/")
            titles = page.locator("#tool-catalog").evaluate("""node => JSON.parse(node.textContent)
                .filter(item => item.site === 'pdf' && !/pdf/i.test(item.name)).map(item => item.name)""")
            self.assertEqual(len(titles), 36)
            field = page.locator("#tool-search")
            for query in [*titles, "加水印", "加页码", "页面提取"]:
                field.fill(query)
                with page.expect_response(lambda r: r.url.endswith("/v1/events") and r.request.method == "POST") as event:
                    field.press("Enter")
                self.assertEqual(event.value.request.post_data_json["phase"], "search_hit_pdf", query)
            page.evaluate("window.addEventListener('click', e => e.preventDefault(), {once:true})")
            with receipt(page, "search_open_pdf"):
                page.locator('[data-id="pdf:extract-pages"] a.tool-link').click()
            field.fill("图片压缩")
            with receipt(page, "search_hit_image"):
                field.press("Enter")
            self.assertEqual({r["phase"]: r["total"] for r in store.report()["counts"]},
                             {"entry": 1, "search_hit_pdf": 39, "search_open_pdf": 1, "search_hit_image": 1})

    def test_search_conversion_variants_use_the_matched_pdf_category(self):
        with self.site("") as (page, store, _):
            page.goto(origin("") + "/")
            page.locator(BUTTON).click()
            with receipt(page, "entry"):
                page.locator(CONSENT).check()
            page.keyboard.press("Escape")
            page.evaluate("window.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault() })")
            field = page.locator("#tool-search")
            for term in ("字体转换为轮廓", "将字体转成轮廓", "字体 → 轮廓", "字体转轮廓"):
                field.fill(term)
                with page.expect_response(lambda r: r.url.endswith("/v1/events") and r.request.method == "POST") as hit:
                    field.press("Enter")
                target = page.locator('[data-id="pdf:font-to-outline"] a.tool-link:focus')
                self.assertEqual(target.count(), 1, term)
                self.assertEqual(hit.value.request.post_data_json["phase"], "search_hit_pdf", term)
                with receipt(page, "search_open_pdf"):
                    target.click()
            field.fill("轮廓转字体")
            with receipt(page, "search_empty_other"):
                field.press("Enter")
            field.fill("PNG 转换为 JPG")
            with receipt(page, "search_hit_image"):
                field.press("Enter")
            self.assertEqual({row["phase"]: row["total"] for row in store.report()["counts"]},
                             {"entry": 1, "search_hit_pdf": 4, "search_open_pdf": 4,
                              "search_empty_other": 1, "search_hit_image": 1})

    def test_resume_prerender_head_stays_present_until_replaced(self):
        with self.site("resume") as (page, _, _):
            # Observe the hand-off itself. A check after network idle misses transient blank titles.
            page.add_init_script("""
                const readHead = () => [document.title, document.querySelector('meta[name=description]')?.content];
                window.headGaps = [];
                new MutationObserver(() => {
                    const head = readHead();
                    if (window.firstHead && !head.every(Boolean)) window.headGaps.push(head.map(Boolean));
                    if (!window.firstHead && head.every(Boolean)) window.firstHead = head;
                }).observe(document, {subtree:true, childList:true, characterData:true,
                                      attributes:true, attributeFilter:['content']});
            """)
            for path in public_pages("resume"):
                with self.subTest(path=path):
                    url = origin("resume") + path
                    page.goto(url, wait_until="networkidle")
                    self.assertEqual(page.locator('link[rel=canonical]').get_attribute("href"), url)
                    self.assertEqual(page.locator("head title").count(), 1)
                    self.assertEqual(page.locator("head meta[name=description]").count(), 1)
                    self.assertEqual(page.evaluate("window.firstHead"),
                                     [page.title(), page.locator("head meta[name=description]").get_attribute("content")])
                    self.assertEqual(page.evaluate("window.headGaps"), [])

    def test_resume_deferred_routes_replace_the_generic_shell_head(self):
        with self.site("resume") as (page, _, _):
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
            # Account routes start with the empty app shell, without a preloaded router.
            shell = asset("resume", "/index.html")
            for path in ("/auth/login", "/auth/register", "/auth/forgot-password"):
                with self.subTest(path=path):
                    url = origin("resume") + path
                    page.route(url, lambda r: r.fulfill(path=shell, content_type="text/html"))
                    page.goto(url, wait_until="networkidle")
                    self.assertEqual(page.url, url)
                    page.locator("form").first.wait_for(state="attached")
                    self.assertEqual(page.locator("head title").count(), 1)
                    self.assertTrue(page.title())
                    self.assertEqual(page.locator("head meta[name=description]").count(), 1)
                    self.assertEqual(page.locator("script[data-cf-beacon]").count(), 0)

    def test_preference_entry_across_sites(self):
        for site, path in (("", "/"), ("tools", "/image-to-pdf"), ("pdf", "/zh/"),
                           ("pdf", "/ar/"), ("pdf", "/ja/"), ("convert", "/image/"),
                           ("check", "/ssl"), ("resume", "/")):
            with self.subTest(site=site, path=path), self.site(site) as (page, store, _):
                page.set_viewport_size({"width": 360, "height": 740})
                page.goto(origin(site) + path, wait_until="networkidle")
                button = page.locator(".feedbackfin-settings")
                self.assertEqual(button.count(), 1)
                box = button.bounding_box()
                self.assertTrue(0 <= box["x"] and box["x"] + box["width"] <= 360)
                button.focus()
                button.press("Enter")
                self.assertFalse(page.locator(MESSAGE).is_visible())
                self.assertTrue(page.locator(CONSENT).is_visible())
                self.assertFalse(page.locator(CONSENT).is_checked())
                dialog = page.locator("#feedbackfin-dialog")
                self.assertTrue(dialog.evaluate("d => d.scrollWidth <= d.clientWidth"))
                self.assertEqual(dialog.locator("h2").inner_text(), button.inner_text())
                self.assertTrue(dialog.locator("a[target=_blank]").is_visible())
                self.assertEqual(store.report()["counts"], [])
                with receipt(page, "entry"):
                    page.locator(CONSENT).check()
                page.keyboard.press("Escape")
                self.assertTrue(button.evaluate("b => document.activeElement === b"))
                page.locator(BUTTON).click()
                self.assertTrue(page.locator(CONSENT).is_checked())
                page.locator(MESSAGE).fill(TEXT)
                page.keyboard.press("Escape")
                button.click()
                page.locator(CONSENT).uncheck()
                page.keyboard.press("Escape")
                page.locator(BUTTON).click()
                self.assertEqual(page.locator(MESSAGE).input_value(), TEXT)
                page.reload(wait_until="networkidle")
                self.assertEqual([r["total"] for r in store.report()["counts"]], [1])

    def test_lost_event_reply_does_not_double_count(self):
        with self.site("") as (page, store, _):
            calls = []

            def lose_first_reply(route):
                calls.append(route.request.post_data_json)
                if len(calls) == 1:
                    store.receive(origin(""), "events", calls[0], "127.0.0.1")
                    return route.abort()
                route.fallback()

            page.route(origin("") + "/engagement/v1/events", lose_first_reply)
            page.goto(origin(""), wait_until="networkidle")
            page.locator(".feedbackfin-settings").click()
            with receipt(page, "entry"):
                page.locator(CONSENT).check()
            self.assertEqual(calls, [calls[0], calls[0]])
            report = store.report()
            self.assertEqual([row["total"] for row in report["counts"]], [1])
            self.assertEqual(report["receiver"]["duplicate"], 1)

    def test_event_retry_policy(self):
        for status, withdraw, attempts in ((503, False, 2), (0, False, 2), (429, False, 1),
                                            (400, False, 1), (503, True, 1), (502, False, 2)):
            with self.subTest(status=status, withdraw=withdraw), self.site("") as (page, store, _):
                calls = []

                def intercept(route):
                    calls.append(route.request.post_data_json)
                    if len(calls) > 1 and status != 502:
                        return route.fallback()
                    if not status:
                        return route.abort()
                    route.fulfill(status=status, json={"received": False})

                page.route(origin("") + "/engagement/v1/events", intercept)
                page.goto(origin(""), wait_until="networkidle")
                page.locator(BUTTON).click()
                page.locator(CONSENT).check()
                page.wait_for_timeout(100)
                if withdraw:
                    page.locator(CONSENT).uncheck()
                    page.locator(CONSENT).check()
                page.wait_for_timeout(2300)
                first = [c for c in calls if c["id"] == calls[0]["id"]]
                self.assertEqual(first, [calls[0]] * attempts)
                self.assertEqual(len(store.report()["counts"]), int(status in (0, 503) and not withdraw))

    def test_public_analytics_requires_consent_on_each_site(self):
        for site in ("", "pdf", "tools", "convert", "check", "resume"):
            with self.subTest(site=site), self.site(site) as (page, store, _):
                loads = []
                page.route("https://static.cloudflareinsights.com/**", lambda r: (
                    loads.append(r.request.url), r.fulfill(content_type="text/javascript", body="window.beaconLoaded = true")))
                url = origin(site) + ("/zh/" if site == "pdf" else "/")
                page.goto(url, wait_until="networkidle")
                self.assertEqual(loads, [])
                page.locator(BUTTON).click()
                self.assertFalse(page.locator(CONSENT).is_checked())
                self.assertIn("Cloudflare", page.locator(".feedbackfin-preference").inner_text())
                with receipt(page, "entry"):
                    page.locator(CONSENT).check()
                page.wait_for_function("window.beaconLoaded === true")
                config = page.locator("script[data-cf-beacon]").evaluate("s => JSON.parse(s.dataset.cfBeacon)")
                self.assertFalse(config["spa"])
                self.assertRegex(config["token"], r"^[a-f0-9]{32}$")
                page.reload(wait_until="networkidle")
                self.assertEqual(loads, ["https://static.cloudflareinsights.com/beacon.min.js"] * 2)
                page.locator(BUTTON).click()
                page.locator(CONSENT).uncheck()
                page.reload(wait_until="networkidle")
                self.assertEqual(len(loads), 2)
                self.assertEqual([r["total"] for r in store.report()["counts"] if r["phase"] == "entry"], [2])

    def test_analytics_never_promotes_legacy_consent_or_overrides_privacy(self):
        for signal in ("legacy", "doNotTrack", "globalPrivacyControl", "blocked"):
            with self.subTest(signal=signal), self.site("", denied=signal == "blocked") as (page, store, _):
                if signal == "legacy":
                    page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes')")
                elif signal != "blocked":
                    page.add_init_script("""
                        localStorage.setItem('afeiii-anonymous-usage','yes-v2');
                        Object.defineProperty(navigator, '%s', {value: %s});
                    """ % (signal, "'1'" if signal == "doNotTrack" else "true"))
                loads = []
                page.on("request", lambda req: loads.append(req.url) if "cloudflareinsights.com" in req.url else None)
                page.goto(origin("") + "/", wait_until="networkidle")
                page.locator(BUTTON).click()
                self.assertFalse(page.locator(CONSENT).is_checked())
                self.assertEqual(page.locator(CONSENT).is_disabled(), signal != "legacy")
                self.assertEqual(loads, [])
                self.assertEqual(store.report()["counts"], [])

    def test_withdrawal_stops_loaded_analytics_without_losing_work(self):
        with self.site("") as (page, store, _):
            reports = []

            def collect(route):
                reports.append(route.request.url)
                route.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*"})

            # Simulate a previously loaded script reporting on page hide, including its fallbacks.
            page.route("**/cdn-cgi/rum*", collect)
            page.route("https://static.cloudflareinsights.com/**", lambda route: route.fulfill(
                content_type="text/javascript", body="""
                    const send = navigator.sendBeacon.bind(navigator);
                    const request = window.fetch;
                    window.reportPerformance = () => {
                        send('/cdn-cgi/rum?from=beacon', 'test');
                        request('/cdn-cgi/rum?from=fetch', {method:'POST'});
                        const req = new XMLHttpRequest();
                        req.open('POST', 'https://cloudflareinsights.com/cdn-cgi/rum');
                        req.send('test');
                    };
                """))
            page.goto(origin("") + "/", wait_until="networkidle")
            page.locator(BUTTON).click()
            page.locator(MESSAGE).fill(TEXT)
            page.locator(CONSENT).check()
            page.wait_for_function("typeof window.reportPerformance === 'function'")
            # A previous network-idle signal can predate this batch. Observe each transport.
            with (page.expect_response("**/cdn-cgi/rum?from=beacon"),
                  page.expect_response("**/cdn-cgi/rum?from=fetch"),
                  page.expect_response("https://cloudflareinsights.com/cdn-cgi/rum")):
                page.evaluate("window.reportPerformance()")
            self.assertEqual(len(reports), 3)
            second = page.context.new_page()
            second.goto(origin("") + "/", wait_until="networkidle")
            second.locator(BUTTON).click()
            second.locator(CONSENT).uncheck()
            page.wait_for_function("!document.querySelector('.feedbackfin-preference input').checked")
            page.evaluate("window.reportPerformance()")
            self.assertEqual(page.locator(MESSAGE).input_value(), TEXT)
            with submitted(page) as sent:
                page.locator(SEND).click()
            self.assertEqual(sent.value.status, 201)
            self.assertEqual(len(reports), 3)
            self.assertEqual(len(store.report()["feedback"]), 1)

    def test_analytics_stays_on_initial_page_without_blocking_normal_requests(self):
        with self.site("convert") as (page, _, _):
            reports = []

            def collect(route):
                reports.append(route.request.method)
                route.fulfill(status=204)

            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
            page.route("**/cdn-cgi/rum", collect)
            page.route("https://static.cloudflareinsights.com/**", lambda r: r.fulfill(
                content_type="text/javascript", body="""
                    const request = window.fetch;
                    window.reportPerformance = () =>
                        request(new Request('/cdn-cgi/rum', {method: 'POST'})).then(r => r.ok);
                """))
            page.goto(origin("convert") + "/", wait_until="networkidle")
            self.assertTrue(page.evaluate("window.reportPerformance()"))
            navigate(page, "convert", "/image/")
            self.assertFalse(page.evaluate("window.reportPerformance()"))
            self.assertTrue(page.evaluate("fetch('/engagement/catalog.json').then(r => r.ok)"))
            self.assertEqual(reports, ["POST"])

    def test_analytics_does_not_start_on_excluded_routes(self):
        for site, path in (("check", "/ssl"), ("convert", "/convert/"), ("convert", "/settings/")):
            with self.subTest(site=site, path=path), self.site(site) as (page, _, _):
                page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
                loads = []
                page.on("request", lambda req: loads.append(req.url) if "cloudflareinsights.com" in req.url else None)
                page.goto(origin(site) + path, wait_until="networkidle")
                page.locator(BUTTON).click()
                self.assertTrue(page.locator(CONSENT).is_checked())
                self.assertEqual(loads, [])

    def test_guides_record_only_configured_clicks_in_the_current_site(self):
        from test_site_links import PAIRS
        with self.site("", cross_site=True) as (page, store, _):
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
            pairs = 0
            for slug, (site, paths) in PAIRS.items():
                guide = origin("") + "/guides/" + slug + "/"
                for path in paths:
                    pairs += 1
                    tool = origin(site) + path
                    key = path.strip("/").split("/")[-1] or "home"
                    for source, target, label, phase in [
                        (guide, tool, slug, "guide_to_tool"), (tool, guide, key, "tool_to_guide"),
                    ]:
                        with self.subTest(source=source, target=target):
                            page.goto(source, wait_until="networkidle")
                            page.evaluate("""() => {
                              window.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault() });
                              const link = document.createElement('a');
                              link.href = 'https://afeiii.com/guides/not-in-catalog/';
                              document.body.append(link); link.click(); link.remove();
                            }""")
                            link = page.locator(f'a[href^="{target}"]' if target == guide else f'a[href="{target}"]')
                            if source == tool and path in ("/zh/merge-pdf", "/zh/compress-pdf"):
                                link.locator("xpath=ancestor::details/summary").click()
                            with receipt(page, phase, label) as sent:
                                link.first.click()
                            self.assertTrue(sent.value.ok)
            self.assertEqual(pairs, 17)
            for phase in ("guide_to_tool", "tool_to_guide"):
                self.assertEqual(sum(row["total"] for row in store.report()["counts"] if row["phase"] == phase), pairs)

    def test_ats_ignores_example_and_counts_local_checks_without_content(self):
        with self.site("resume") as (page, store, _):
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
            page.goto(origin("resume") + "/ats-checker", wait_until="networkidle")
            page.get_by_role("button", name="检测文字版示例").click()
            page.get_by_text("分数衡量文字提取的可靠性", exact=False).first.wait_for(timeout=25000)
            self.assertEqual(store.report()["counts"], [])
            page.reload(wait_until="networkidle")
            page.locator("textarea").first.fill(MARKER)
            field = page.locator('input[type="file"][accept*="pdf"]').last
            sample = {"name": MARKER + ".pdf", "mimeType": "application/pdf", "buffer": b"bad-pdf"}
            with receipt(page, "start", "ats-checker"), receipt(page, "failure", "ats-checker"):
                field.set_input_files(sample)
            page.locator('[role="alert"]:visible').first.wait_for()
            with receipt(page, "start", "ats-checker"), receipt(page, "success", "ats-checker"):
                field.set_input_files({**sample, "buffer": asset("", "/guides/examples/text-layer.pdf").read_bytes()})
            self.assertEqual({r["phase"]: r["total"] for r in store.report()["counts"]},
                             {"start": 2, "success": 1, "failure": 1})

    def test_json_format_is_separate_from_copy_and_sample(self):
        with self.site("tools") as (page, store, _):
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage','yes-v2')")
            with receipt(page, "entry"):
                page.goto(origin("tools") + "/json-prettify", wait_until="networkidle")
            field = page.locator("textarea:visible").first
            field.focus()
            field.press("Tab")
            field.fill('{"test":')
            with receipt(page, "format_error", "json-prettify"):
                field.press("Tab")
            field.fill('{"test":"' + MARKER + '"}')
            with receipt(page, "format_ok", "json-prettify"):
                field.press("Tab")
            field.fill("")
            field.press("Tab")
            self.assertEqual({r["phase"]: r["total"] for r in store.report()["counts"]},
                             {"entry": 1, "format_error": 1, "format_ok": 1})

    def test_storage_denied_format_json(self):
        with self.site("tools", denied=True) as (page, _, _):
            page.goto(origin("tools") + "/json-prettify")
            self.check_disabled(page)
            page.locator("textarea:visible").first.fill('{"sample":"' + MARKER + '"}')
            code = page.locator("code.n-code").filter(has_text=MARKER).first
            code.wait_for()
            self.assertIn("\n", code.inner_text().strip())

    def test_storage_denied_merge_pdf(self):
        with self.site("pdf", denied=True) as (page, _, _):
            page.goto(origin("pdf") + "/zh/merge-pdf")
            self.check_disabled(page)
            with page.expect_download(timeout=30000) as download:
                merge_examples(page)
            assert_two_page_pdf(download.value.path())

    def test_storage_denied_pdf_viewers(self):
        with self.site("pdf", denied=True) as (page, _, _):
            sample = {"name": MARKER + ".pdf", "mimeType": "application/pdf",
                      "buffer": asset("pdf", "/field-tests/bay-form.pdf").read_bytes()}
            page.goto(origin("pdf") + "/zh/add-stamps")
            page.locator("#pdfFile").set_input_files(sample)
            page.frame_locator("#stamp-viewer-container iframe").locator(".page canvas").first.wait_for()
            page.locator("#fileList button").click()
            page.locator("#stamp-viewer-container iframe").wait_for(state="detached")
            self.assertEqual(page.locator("#pdfFile").input_value(), "")

            page.goto(origin("pdf") + "/zh/form-filler")
            upload = page.locator("#file-input")
            upload.set_input_files(sample)
            viewer = page.frame_locator("#pdf-viewer-container iframe")
            field = viewer.locator('input[name="Text_1"]')
            field.fill(MARKER)
            with page.expect_download(timeout=30000) as download:
                page.locator("#process-btn").click()
            page.locator("#remove-file").click()
            page.locator("#pdf-viewer-container iframe").wait_for(state="detached")
            self.assertEqual(upload.input_value(), "")
            upload.set_input_files({**sample, "buffer": download.value.path().read_bytes()})
            self.assertEqual(field.input_value(), MARKER)

    def test_storage_denied_convert(self):
        with self.site("convert", denied=True) as (page, _, _):
            for path in public_pages("convert"):
                page.goto(origin("convert") + path, wait_until="networkidle")
                self.assertNotIn("Internal Error", page.title(), path)
                page.locator("h1").first.wait_for()
                self.check_disabled(page)
            page.goto(origin("convert") + "/formats/")
            png = page.evaluate("""async () => {
                const canvas = document.createElement('canvas');
                canvas.width = 120; canvas.height = 80;
                canvas.getContext('2d').fillRect(0, 0, 120, 80);
                const blob = await new Promise(resolve => canvas.toBlob(resolve));
                return Array.from(new Uint8Array(await blob.arrayBuffer()));
            }""")
            with page.expect_file_chooser() as chooser:
                page.get_by_role("button", name="选择文件 PNG → WEBP", exact=True).click()
            chooser.value.set_files({"name": "example.png", "mimeType": "image/png", "buffer": bytes(png)})
            page.get_by_role("button", name="全部转换", exact=True).click()
            ready = page.get_by_role("button", name="下载此文件", exact=True)
            with page.expect_download(timeout=50000) as download:
                ready.click(timeout=45000)
            data = download.value.path().read_bytes()
            self.assertEqual((data[:4], data[8:12]), (b"RIFF", b"WEBP"))
            self.assertEqual(page.evaluate("""async data => {
                const image = await createImageBitmap(new Blob([new Uint8Array(data)]));
                return [image.width, image.height];
            }""", list(data)), [120, 80])

    def test_success_does_not_follow_an_empty_form_to_a_different_page(self):
        for site, start, target, _ in PAGE_CHANGES:
            with self.subTest(site=site), self.site(site) as (page, store, _):
                page.goto(origin(site) + start, wait_until="networkidle")
                page.locator(BUTTON).click()
                page.locator(MESSAGE).fill(TEXT)
                with submitted(page) as response:
                    page.locator(SEND).click()
                self.assertEqual(response.value.status, 201)
                page.get_by_text("已收到反馈，感谢帮助我们改进。").wait_for()
                navigate(page, site, target)
                page.locator(BUTTON).click()
                self.assertEqual(page.locator(MESSAGE).input_value(), "")
                self.assertEqual(page.locator(".feedbackfin-status").inner_text(), "")
                self.assertEqual(len(store.report()["feedback"]), 1)

    def test_back_with_open_receipt(self):
        for site, start, target, _ in PAGE_CHANGES:
            with self.subTest(site=site), self.site(site) as (page, store, _):
                page.goto(origin(site) + start, wait_until="networkidle")
                original_title = page.title()
                navigate(page, site, target)
                page.locator(BUTTON).click()
                page.locator(MESSAGE).fill(TEXT)
                with submitted(page):
                    page.locator(SEND).click()
                page.locator(".feedbackfin-status").filter(has_text="已收到").wait_for()
                page.go_back(wait_until="commit")
                page.wait_for_url(origin(site) + start)
                # Back changes the URL before Astro and React have rendered the destination.
                page.wait_for_function("title => document.title === title", arg=original_title)
                page.locator("#feedbackfin-dialog").wait_for(state="hidden")
                self.assertFalse(page.locator("#feedbackfin-dialog").is_visible())
                page.locator(BUTTON).click()
                self.assertEqual(page.locator(".feedbackfin-status").inner_text(), "")
                self.assertEqual(len(store.report()["feedback"]), 1)

    def test_resume_back_while_home_is_loading_closes_receipt(self):
        with self.site("resume") as (page, store, _):
            start = origin("resume") + "/ats-checker"
            page.goto(start, wait_until="networkidle")
            page.locator(BUTTON).click()
            page.locator(MESSAGE).fill(TEXT)

            # Back can cancel the homepage before the router reports a completed navigation.
            root = origin("resume") + "/api/rpc/resume/getRoot"
            held = []
            page.route(root, lambda route: held.append(route))
            with page.expect_request(root):
                navigate(page, "resume", "/")
            page.locator(BUTTON).click()
            with submitted(page) as response:
                page.locator(SEND).click()
            self.assertEqual(response.value.status, 201)
            page.locator(".feedbackfin-status").filter(has_text="已收到").wait_for()
            page.go_back(wait_until="commit")
            page.wait_for_url(start)
            for route in held:
                route.fallback()
            page.locator("#feedbackfin-dialog").wait_for(state="hidden")
            page.locator(BUTTON).click()
            self.assertEqual(page.locator(".feedbackfin-status").inner_text(), "")
            self.assertEqual(page.locator(MESSAGE).input_value(), "")
            self.assertEqual([item["tool"] for item in store.report()["feedback"]], ["home"])
            self.assertEqual(store.report()["counts"], [])

    def test_validation_does_not_follow_draft_to_another_page(self):
        for site, start, target, _ in PAGE_CHANGES:
            with self.subTest(site=site), self.site(site) as (page, store, _):
                page.goto(origin(site) + start, wait_until="networkidle")
                page.locator(BUTTON).click()
                page.locator(MESSAGE).fill("短")
                page.locator(SEND).click()
                self.assertIn("2000", page.locator(".feedbackfin-status").inner_text())
                navigate(page, site, target)
                page.locator(BUTTON).click()
                self.assertEqual(page.locator(MESSAGE).input_value(), "短")
                self.assertEqual(page.locator(".feedbackfin-status").inner_text(), "")
                self.assertEqual(store.report()["feedback"], [])

    def test_late_receipt_does_not_confirm_the_next_page(self):
        for site, start, target, tool in PAGE_CHANGES:
            with self.subTest(site=site), self.site(site) as (page, store, _):
                held = []
                page.route(FEEDBACK, lambda r: held.append(r) if r.request.method == "POST" else r.fallback())
                page.goto(origin(site) + start, wait_until="networkidle")
                page.locator(BUTTON).click()
                page.locator(MESSAGE).fill(TEXT)
                with page.expect_request(lambda r: r.url == FEEDBACK and r.method == "POST"):
                    page.locator(SEND).click()
                navigate(page, site, target)
                page.locator(BUTTON).click()
                self.assertTrue(page.locator(SEND).is_disabled())
                self.assertIn("上一页", page.locator(SEND).inner_text())
                with submitted(page) as response:
                    held.pop().fallback()
                self.assertEqual(response.value.status, 201)
                page.locator(SEND + ":enabled").wait_for()
                self.assertEqual([row["tool"] for row in store.report()["feedback"]], [tool])
                self.assertEqual(page.locator(MESSAGE).input_value(), "")
                self.assertEqual(page.locator(".feedbackfin-status").inner_text(), "")

    def test_feedback_waiting_for_catalog_keeps_original_tool(self):
        for site, start, target, tool in [
            ("tools", "/json-prettify", "/json-to-csv", "json-prettify"),
            ("convert", "/", "/image/", "home"),
            ("check", "/", "/ssl", "home"),
        ]:
            with self.subTest(site=site), self.site(site) as (page, store, _):
                held = []
                page.route("**/engagement/catalog-*.json", lambda route: held.append(route))
                page.goto(origin(site) + start, wait_until="domcontentloaded")
                page.locator(BUTTON).click()
                page.locator(MESSAGE).fill(TEXT)
                page.locator(SEND).click()
                self.assertTrue(page.locator(SEND).is_disabled())
                navigate(page, site, target)
                self.assertEqual(len(held), 1)
                with submitted(page) as reply:
                    held[0].fulfill(path=asset(site, "/engagement/catalog.json"))
                self.assertEqual(reply.value.status, 201)
                self.assertEqual([item["tool"] for item in store.report()["feedback"]], [tool])

    def test_unconfirmed_retry_after_navigation(self):
        for site, start, target, tool in PAGE_CHANGES:
            with self.subTest(site=site), self.site(site) as (page, store, _):
                def lose_receipt(route):
                    if route.request.method != "POST":
                        return route.fallback()
                    store.receive(origin(site), "feedback", route.request.post_data_json, "127.0.0.1")
                    route.abort()

                page.route(FEEDBACK, lose_receipt)
                page.goto(origin(site) + start, wait_until="networkidle")
                page.locator(BUTTON).click()
                page.locator(MESSAGE).fill(TEXT)
                page.locator(SEND).click()
                page.get_by_text("发送未确认", exact=False).wait_for()
                page.unroute(FEEDBACK, lose_receipt)
                original, = store.report()["feedback"]
                self.assertEqual(original["tool"], tool)
                navigate(page, site, target)
                page.locator(BUTTON).click()
                self.assertEqual(page.locator(MESSAGE).input_value(), TEXT)
                self.assertIn("发送未确认", page.locator(".feedbackfin-status").inner_text())
                with submitted(page) as retry:
                    page.locator(SEND).click()
                self.assertEqual(retry.value.status, 201)
                self.assertEqual(retry.value.request.post_data_json["id"], original["id"])
                self.assertEqual(store.report()["feedback"], [original])
                page.locator(".feedbackfin-status").filter(has_text="已收到").wait_for()
                page.locator(".feedbackfin-submit:enabled").wait_for()
                self.assertEqual(page.locator(MESSAGE).input_value(), "")

    def test_edit_after_failure_creates_new_request_for_current_tool(self):
        with self.site("tools") as (page, store, _):
            page.goto(origin("tools") + "/json-prettify", wait_until="networkidle")
            page.locator(BUTTON).click()
            page.locator(MESSAGE).fill(TEXT)
            page.route(FEEDBACK, lambda r: r.fulfill(status=503, json={}) if r.request.method == "POST" else r.fallback())
            with submitted(page) as failed:
                page.locator(SEND).click()
            page.get_by_text("发送未确认", exact=False).wait_for()
            page.unroute(FEEDBACK)
            navigate(page, "tools", "/json-to-csv")
            page.locator(BUTTON).click()
            page.locator(MESSAGE).fill("New question about CSV")
            with submitted(page) as sent:
                page.locator(SEND).click()
            self.assertEqual(sent.value.status, 201)
            result, = store.report()["feedback"]
            self.assertNotEqual(result["id"], failed.value.request.post_data_json["id"])
            self.assertEqual(result["tool"], "json-to-csv")

    def test_slow_catalog_preserves_each_eligible_visit(self):
        with self.site("tools") as (page, store, entries):
            held = []
            page.route("**/engagement/catalog-*.json", lambda route: held.append(route))
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage', 'yes-v2')")
            page.goto(origin("tools") + "/json-prettify", wait_until="domcontentloaded")
            navigate(page, "tools", "/json-to-csv")
            page.go_back(wait_until="commit")
            page.wait_for_url(origin("tools") + "/json-prettify")
            page.locator("textarea:visible").first.wait_for()
            self.assertEqual((len(held), entries), (1, []))
            held[0].fulfill(path=asset("tools", "/engagement/catalog.json"))
            page.wait_for_load_state("networkidle")
            self.assertCountEqual(entries, ["json-prettify", "json-to-csv", "json-prettify"])
            totals = {row["tool"]: row["total"] for row in store.report()["counts"]}
            self.assertEqual(totals, {"json-prettify": 2, "json-to-csv": 1})

    def test_catalog_recovers_on_navigation_or_operation(self):
        for action in ("navigate", "copy", "edit_and_copy", "withdraw"):
            with self.subTest(action=action), self.site("tools") as (page, store, entries):
                requests = []

                def catalog(route):
                    requests.append(route.request.method)
                    if len(requests) == 1:
                        return route.fulfill(status=503, json={})
                    route.fallback()

                page.route("**/engagement/catalog-*.json", catalog)
                page.add_init_script("""
                    localStorage.setItem('afeiii-anonymous-usage', 'yes-v2');
                    Object.defineProperty(navigator, 'clipboard', {value: {writeText: async () => {}}});
                """)
                page.goto(origin("tools") + "/json-prettify", wait_until="networkidle")
                self.assertEqual((requests, entries), (["GET"], []))
                if action in ("copy", "edit_and_copy"):
                    if action == "edit_and_copy":
                        page.locator("textarea:visible").first.fill('{"value":"' + MARKER + '"}')
                        page.locator("code.n-code").filter(has_text=MARKER).first.wait_for()
                    with receipt(page, "entry"), receipt(page, "start"), receipt(page, "success"):
                        page.get_by_role("button", name="复制到剪贴板").first.click()
                elif action == "withdraw":
                    page.locator(BUTTON).click()
                    page.locator(CONSENT).uncheck()
                    navigate(page, "tools", "/json-to-csv")
                    page.locator(BUTTON).click()
                    with receipt(page, "entry", "json-to-csv"):
                        page.locator(CONSENT).check()
                else:
                    with receipt(page, "entry", "json-prettify"), receipt(page, "entry", "json-to-csv"):
                        navigate(page, "tools", "/json-to-csv")
                page.wait_for_load_state("networkidle")
                self.assertEqual(requests, ["GET", "GET"])
                totals = {(row["tool"], row["phase"]): row["total"] for row in store.report()["counts"]}
                expected = {("json-prettify", "entry"): 1}
                if action in ("copy", "edit_and_copy"):
                    expected.update({("json-prettify", "start"): 1, ("json-prettify", "success"): 1})
                    if action == "edit_and_copy":
                        expected["json-prettify", "format_ok"] = 1
                else:
                    if action == "withdraw":
                        expected.clear()
                    expected["json-to-csv", "entry"] = 1
                self.assertEqual(totals, expected)

    def test_cached_back_is_a_fresh_visit(self):
        for site, start, target, key, second in [
            ("", "/", "/guides/", "home", "guides"),
            ("pdf", "/zh/merge-pdf", "/zh/privacy", "merge-pdf", "privacy"),
        ]:
            with self.subTest(site=site), self.site(site) as (page, _, entries):
                page.add_init_script("""
                    localStorage.setItem('afeiii-anonymous-usage', 'yes-v2');
                    addEventListener('pageshow', event => window.restored = event.persisted);
                """)
                page.goto(origin(site) + start, wait_until="networkidle")
                original = page.evaluate("performance.timeOrigin")
                page.goto(origin(site) + target, wait_until="networkidle")
                with receipt(page, "entry") as returned:
                    page.evaluate("history.back()")
                    page.wait_for_url(origin(site) + start, wait_until="commit")
                    page.wait_for_function("window.restored === true")
                self.assertEqual(returned.value.status, 200)
                self.assertEqual(page.evaluate("performance.timeOrigin"), original)
                page.wait_for_load_state("networkidle")
                self.assertEqual(entries, [key, second, key])

    def test_resume_return_only_records_the_homepage(self):
        with self.site("resume") as (page, store, entries):
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage', 'yes-v2')")
            page.goto(origin("resume") + "/ats-checker", wait_until="networkidle")
            self.assertEqual(entries, [])
            with receipt(page, "entry") as entered:
                navigate(page, "resume", "/")
            self.assertEqual(entered.value.status, 200)
            page.wait_for_load_state("networkidle")
            self.assertEqual(entries, ["home"])
            page.go_back(wait_until="commit")
            page.wait_for_url(origin("resume") + "/ats-checker")
            page.wait_for_load_state("networkidle")
            self.assertEqual(entries, ["home"])
            with receipt(page, "entry") as entered:
                navigate(page, "resume", "/")
            self.assertEqual(entered.value.status, 200)
            page.wait_for_load_state("networkidle")
            self.assertEqual(entries, ["home", "home"])
            self.assertEqual(store.report()["counts"][0]["total"], 2)

    def test_feedback_validation_matches_receiver(self):
        for path, email_hint in [("/zh/merge-pdf", "邮箱"), ("/merge-pdf", "email"), ("/ar/merge-pdf", "البريد")]:
            with self.subTest(path=path), self.site("pdf") as (page, store, _):
                sent = []
                page.on("request", lambda r: sent.append(r) if r.url == FEEDBACK and r.method == "POST" else None)
                page.goto(origin("pdf") + path, wait_until="networkidle")
                page.locator(BUTTON).click()
                message = page.locator(MESSAGE)
                email = page.locator('#feedbackfin-dialog [name=contact]')
                status = page.locator(".feedbackfin-status")
                for invalid in ("  🙂🙂🙂🙂  ", "文" * 2001):
                    message.fill(invalid)
                    page.locator(SEND).click()
                    self.assertTrue(message.evaluate("e => e === document.activeElement"))
                    self.assertIn("2000", status.inner_text())
                    self.assertEqual(len(sent), 0)
                message.fill("问题🙂🙂🙂")
                for invalid in ("a@example", "a@b..com", ".a@b.org", "a.@b.org", "a@b.org.",
                                "a@@b.org", "a b@c.org", "a" * 115 + "@b.org"):
                    email.fill(invalid)
                    page.locator(SEND).click()
                    self.assertTrue(email.evaluate("e => e === document.activeElement"))
                    self.assertIn(email_hint, status.inner_text().lower())
                    self.assertEqual(len(sent), 0)
                email.fill("test+form@example.org")
                with submitted(page) as result:
                    page.locator(SEND).click()
                self.assertEqual(result.value.status, 201)
                page.locator(".feedbackfin-submit:enabled").wait_for()
                message.fill("🙂" * 2000)
                email.fill("a" * 114 + "@b.org")
                with submitted(page) as result:
                    page.locator(SEND).click()
                self.assertEqual(result.value.status, 201)
                self.assertEqual(len(sent), 2)
                rows = store.report()["feedback"]
                self.assertCountEqual([len(row["message"]) for row in rows], [5, 2000])
                self.assertCountEqual([row["contact"] for row in rows], ["test+form@example.org", "a" * 114 + "@b.org"])

    def test_rejected_feedback_is_distinct_from_lost_receipt(self):
        with self.site("") as (page, store, _):
            page.goto(origin(""), wait_until="networkidle")
            page.locator(BUTTON).click()
            page.locator(MESSAGE).fill(TEXT)
            for code, hint in [(400, "检查"), (413, "检查"), (429, "频繁"), (503, "发送未确认")]:
                page.route(FEEDBACK, lambda r: r.fulfill(status=code, json={"error": "do not echo"}))
                with submitted(page):
                    page.locator(SEND).click()
                page.locator(".feedbackfin-submit:enabled").wait_for()
                self.assertIn(hint, page.locator(".feedbackfin-status").inner_text())
                self.assertNotIn("do not echo", page.locator(".feedbackfin-status").inner_text())
                self.assertEqual(page.locator(MESSAGE).input_value(), TEXT)
                page.unroute(FEEDBACK)
            self.assertEqual(store.report()["feedback"], [])

    def test_slow_catalog_consent_must_cover_entry(self):
        for action in ("other-tab", "revoke-and-reenable", "this-tab", "already-allowed"):
            with self.subTest(action=action), self.site("tools") as (page, store, entries):
                other = page.context.new_page()
                other.goto(origin("tools") + "/", wait_until="networkidle")
                other.locator(BUTTON).click()
                if action in ("already-allowed", "revoke-and-reenable"):
                    with receipt(other, "entry"):
                        other.locator(CONSENT).check()
                held = []
                page.route("**/engagement/catalog-*.json", lambda route: held.append(route))
                page.goto(origin("tools") + "/json-prettify", wait_until="domcontentloaded")
                page.locator(BUTTON).click()
                if action == "this-tab":
                    page.locator(CONSENT).check()
                elif action == "revoke-and-reenable":
                    other.locator(CONSENT).uncheck()
                    page.wait_for_function("() => !document.querySelector('.feedbackfin-preference input').checked")
                    other.locator(CONSENT).check()
                elif action == "other-tab":
                    other.locator(CONSENT).check()
                page.wait_for_function("() => document.querySelector('.feedbackfin-preference input').checked")
                self.assertEqual(len(held), 1)
                held[0].fulfill(path=asset("tools", "/engagement/catalog.json"))
                page.wait_for_load_state("networkidle")
                expected = int(action in ("already-allowed", "this-tab"))
                self.assertEqual(entries.count("json-prettify"), expected)
                self.assertEqual(sum(row["total"] for row in store.report()["counts"]
                                     if row["tool"] == "json-prettify"), expected)


if __name__ == "__main__":
    unittest.main()
