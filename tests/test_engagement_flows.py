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
    def site(self, site, *, denied=False):
        with local_receiver() as (server, store):
            context = self.browser.new_context(locale="zh-CN", service_workers="block",
                                               viewport={"width": 1366, "height": 830})
            try:
                violations, entries = [], []
                serve_build(context, site, server, violations, entries)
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
                page.route("**/engagement/catalog.json", lambda route: held.append(route))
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
            page.route("**/engagement/catalog.json", lambda route: held.append(route))
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage', 'yes')")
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
        for action in ("navigate", "copy", "withdraw"):
            with self.subTest(action=action), self.site("tools") as (page, store, entries):
                requests = []

                def catalog(route):
                    requests.append(route.request.method)
                    if len(requests) == 1:
                        return route.fulfill(status=503, json={})
                    route.fallback()

                page.route("**/engagement/catalog.json", catalog)
                page.add_init_script("""
                    localStorage.setItem('afeiii-anonymous-usage', 'yes');
                    Object.defineProperty(navigator, 'clipboard', {value: {writeText: async () => {}}});
                """)
                page.goto(origin("tools") + "/json-prettify", wait_until="networkidle")
                self.assertEqual((requests, entries), (["GET"], []))
                if action == "copy":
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
                if action == "copy":
                    expected.update({("json-prettify", "start"): 1, ("json-prettify", "success"): 1})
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
                    localStorage.setItem('afeiii-anonymous-usage', 'yes');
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
            page.add_init_script("localStorage.setItem('afeiii-anonymous-usage', 'yes')")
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
                page.route("**/engagement/catalog.json", lambda route: held.append(route))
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
