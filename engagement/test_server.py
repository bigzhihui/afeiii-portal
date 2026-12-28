import concurrent.futures
import datetime as dt
import hashlib
import http.client
import json
from pathlib import Path
import re
import smtplib
import sqlite3
import tempfile
import threading
import unittest
from unittest.mock import patch
import uuid

from server import ORIGINS, Store, Rejected, make_server


class FeedbackTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory(prefix="afeiii-engagement-test-")
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)
        catalog = self.root / "catalog.json"
        catalog.write_text(json.dumps({"portal": {"home": "首页"}, "convert": {"convert": "转换"}}))
        self.store = Store(self.root / "state", catalog)

    def feedback(self, **extra):
        return {"id": str(uuid.uuid4()), "site": "portal", "tool": "home", "kind": "issue", "message": "测试反馈内容", "contact": "", **extra}

    def receive(self, data):
        return self.store.receive("https://afeiii.com", "feedback", data, "127.0.0.1")

    def rejected(self, status, data, channel="feedback", origin="https://afeiii.com"):
        with self.assertRaises(Rejected) as error:
            self.store.receive(origin, channel, data, "127.0.0.2")
        self.assertEqual(error.exception.status, status)

    def test_public_catalog_accepts_the_search_directory_and_operation_keys(self):
        root = Path(__file__).resolve().parents[1]
        entries = json.loads((root / "data/tool-catalog.json").read_text(encoding="utf-8"))["entries"]
        store = Store(self.root / "public", root / "public/engagement/catalog.json")
        expected = {(site, "home") for site in ORIGINS.values()}
        expected.update({("convert", "convert"), ("check", "scan"), ("resume", "export")})
        for item in entries:
            if item["id"] not in {"check:website", "resume:editor"}:
                expected.add((item["site"], item["id"].split(":")[1]))
        information = {
            "portal": "guides about privacy terms",
            "tools": "about privacy support",
            "convert": "formats about contact privacy terms",
            "check": "about checks faq privacy-policy terms",
            "pdf": ("about contact faq privacy terms tools pdf-converter pdf-editor pdf-merge-split "
                    "pdf-security compress-pdf-for-email compress-pdf-to-100kb compress-pdf-to-200kb "
                    "compress-pdf-to-500kb compress-pdf-to-1mb compress-pdf-to-2mb"),
        }
        pages = {(site, key) for site, keys in information.items() for key in keys.split()}
        expected.update(pages)
        for index, (site, key) in enumerate(sorted(expected)):
            with self.subTest(site=site, key=key):
                origin = next(o for o, s in ORIGINS.items() if s == site)
                data = self.feedback(site=site, tool=key)
                ip = f"192.0.2.{1 + index // 10}"
                self.assertEqual(store.receive(origin, "feedback", data, ip)["id"], data["id"])
                event = {"site": site, "tool": key, "phase": "entry" if (site, key) in pages else "start",
                         "id": str(uuid.uuid4())}
                self.assertTrue(store.receive(origin, "events", event, ip)["received"])
        self.assertEqual(store.report()["mail_pending"], len(expected))
        self.assertEqual(len(store.report()["counts"]), len(expected))
        manual = {(site, "other") for site in ORIGINS.values()} | {("resume", "privacy")}
        self.assertEqual({(s, k) for s, keys in store.catalog.items() for k in keys}, expected | manual)
        for origin, site in ORIGINS.items():
            data = self.feedback(site=site, tool="other")
            self.assertTrue(store.receive(origin, "feedback", data, "127.0.0.1")["received"])
            with self.assertRaises(Rejected) as denied:
                store.receive(origin, "events", {"site": site, "tool": "other", "phase": "entry",
                                                "id": str(uuid.uuid4())}, "127.0.0.1")
            self.assertEqual(denied.exception.status, 400)
        origin = "https://resume.afeiii.com"
        data = self.feedback(site="resume", tool="privacy")
        self.assertTrue(store.receive(origin, "feedback", data, "127.0.0.1")["received"])
        with self.assertRaises(Rejected) as failure:
            store.receive(origin, "events", {"site": "resume", "tool": "privacy", "phase": "entry",
                                              "id": str(uuid.uuid4())}, "127.0.0.1")
        self.assertEqual(failure.exception.status, 400)

    def test_retired_pdf_tool_is_visible_only_in_history(self):
        root = Path(__file__).resolve().parents[1]
        store = Store(self.root / "history", root / "public/engagement/catalog.json")
        with store.connect() as db:
            db.execute("INSERT INTO counts VALUES(?, 'pdf', 'remove-restrictions', 'start', 2)",
                       (dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date().isoformat(),))
        report = store.report()
        self.assertEqual(report["counts"][0]["total"], 2)
        self.assertIn("移除限制", report["catalog"]["pdf"]["remove-restrictions"])
        self.assertNotIn("remove-restrictions", store.catalog["pdf"])
        with self.assertRaises(Rejected) as failure:
            store.receive("https://pdf.afeiii.com", "feedback",
                          self.feedback(site="pdf", tool="remove-restrictions"), "127.0.0.1")
        self.assertEqual(failure.exception.status, 400)

    def test_feedback_acknowledged_only_after_commit_and_idempotent(self):
        data = self.feedback(message="<script>alert('x')</script> 用户主动填写")
        self.assertTrue(self.receive(data)["received"])
        self.assertTrue(self.receive(data)["received"])
        report = self.store.report()
        self.assertEqual(len(report["feedback"]), 1)
        self.assertEqual(report["feedback"][0]["message"], data["message"])
        self.assertEqual(report["mail_pending"], 1)
        self.rejected(409, {**data, "message": "不相同的新内容"})

    def test_origin_and_site_must_match_exactly(self):
        for origin in ("https://evil.example", "null", "https://afeiii.com.evil.example", "http://afeiii.com", ""):
            with self.subTest(origin=origin):
                self.rejected(403, self.feedback(), origin=origin)
        self.rejected(403, self.feedback(site="convert"))

    def test_unknown_automatic_fields_rejected(self):
        for key in ("url", "path", "query", "filename", "file", "content", "user", "userAgent", "referrer", "resume", "error", "target"):
            with self.subTest(field=key):
                self.rejected(400, self.feedback(**{key: "SECRET"}))
        self.assertEqual(self.store.report()["feedback"], [])

    def test_validation_and_honeypot(self):
        for extra in ({"kind": []}, {"kind": "spam"}, {"message": "短"}, {"message": "x" * 2001}, {"contact": "a@b.com\r\nBcc:x@y.com"}, {"tool": "private/SECRET"}, {"id": "invalid"}, {"website": "spam"}, {"site": []}):
            with self.subTest(extra=extra): self.rejected(400 if extra != {"site": []} else 403, self.feedback(**extra))

    def test_feedback_character_limits_and_contact(self):
        for message in ("🙂" * 4, "  1234  ", "🙂" * 2001):
            self.rejected(400, self.feedback(message=message))
        for email in ("a@example", "a@b..org", "a@.example.org", ".a@b.org", "a.@b.org", "a@b.org.",
                      "a@@b.org", "a b@c.org", "a" * 115 + "@b.org"):
            self.rejected(400, self.feedback(contact=email))
        for message, contact in (("🙂" * 5, "test+form@example.org"), ("🙂" * 2000, "a" * 114 + "@b.org")):
            self.assertTrue(self.receive(self.feedback(message=message, contact=contact))["received"])
        self.assertCountEqual([len(r["message"]) for r in self.store.report()["feedback"]], [5, 2000])

    def test_throttled_feedback_keeps_received_items(self):
        for _ in range(12): self.receive(self.feedback())
        with self.assertRaises(Rejected) as error: self.receive(self.feedback())
        self.assertEqual(error.exception.status, 429)
        self.assertEqual(len(self.store.report()["feedback"]), 12)

    def test_events_only_store_counts_and_short_lived_digests(self):
        item = {"id": str(uuid.uuid4()), "site": "convert", "tool": "convert", "phase": "start"}
        for _ in range(2): self.store.receive("https://convert.afeiii.com", "events", item, "1.2.3.4")
        self.store.receive("https://convert.afeiii.com", "events", {**item, "phase": "success"}, "1.2.3.4")
        self.assertEqual([row["total"] for row in self.store.report()["counts"]], [1, 1])
        with self.store.connect() as db:
            self.assertNotIn(item["id"], str([tuple(r) for r in db.execute("SELECT * FROM dedup")]))
            self.assertNotIn("1.2.3.4", str([tuple(r) for r in db.execute("SELECT * FROM counts")]))
        self.rejected(400, {**item, "phase": "file_name"}, "events", "https://convert.afeiii.com")
        self.rejected(400, {**item, "filename": "SECRET.pdf"}, "events", "https://convert.afeiii.com")

    def test_event_signature_covers_client_phases_scopes_and_outcome_deduplication(self):
        import server
        root = Path(__file__).resolve().parents[1]
        widget = (root / "public/engagement/feedbackfin.js").read_text("utf-8")
        # The release checks all six widget copies against this source.
        def client_set(name):
            declaration = re.search(r"const " + name + r" = new Set\(\[(.*?)\]\)", widget)
            self.assertIsNotNone(declaration)
            return set(re.findall(r"'([a-z_]+)'", declaration[1]))
        outcomes = client_set("outcomes")
        search = re.search(r"\^search_\(([^)]+)\)_\(([^)]+)\)\$", widget)
        self.assertIsNotNone(search)
        expected = {f"search_{action}_{group}" for action in search[1].split("|") for group in search[2].split("|")}
        self.assertEqual(expected, server.SEARCH_PHASES)
        self.assertEqual(outcomes, server.OUTCOMES)
        self.assertEqual(client_set("phases") | outcomes, server.PHASES | set(server.SCOPED_PHASES))
        catalog = json.loads((root / "public/engagement/catalog.json").read_bytes())
        current = server.event_signature(catalog)
        self.assertEqual(current, server.event_signature(dict(reversed(list(catalog.items())))))
        original = server.valid_phase
        for missing in ("search_hit_pdf", "format_error", "no_saving", "cancel", "guide_to_tool", "tool_to_guide"):
            with self.subTest(missing=missing), patch.object(server, "valid_phase",
                    lambda site, tool, phase: phase != missing and original(site, tool, phase)):
                self.assertNotEqual(current, server.event_signature(catalog))
        with patch.object(server, "OUTCOMES", server.OUTCOMES - {"cancel"}):
            self.assertNotEqual(current, server.event_signature(catalog))

    def test_scoped_business_counts_and_first_outcome_win(self):
        store = Store(self.root / "business", Path(__file__).resolve().parents[1] / "public/engagement/catalog.json")
        for site, tool, phase in [
            ("portal", "home", "search_hit_pdf"), ("portal", "home", "search_empty_other"),
            ("portal", "home", "search_open_image"), ("portal", "image-under-200kb", "guide_to_tool"),
            ("tools", "json-prettify", "tool_to_guide"), ("tools", "json-prettify", "format_ok"),
            ("tools", "json-prettify", "format_error"), ("pdf", "compress-pdf", "no_saving"),
            ("convert", "convert", "cancel"), ("resume", "ats-checker", "success"),
            ("check", "ssl", "success"),
        ]:
            origin = next(o for o, s in ORIGINS.items() if s == site)
            event = {"id": str(uuid.uuid4()), "site": site, "tool": tool, "phase": phase}
            for _ in range(2):
                store.receive(origin, "events", event, "127.0.0.1")
            if phase in {"no_saving", "cancel", "success"}:
                store.receive(origin, "events", {**event, "phase": "failure"}, "127.0.0.1")
        rows = store.report()["counts"]
        self.assertEqual(len(rows), 11)
        self.assertTrue(all(row["total"] == 1 and row["phase"] != "failure" for row in rows))
        for site, tool, phase in [
            ("portal", "home", "search_empty_my-query"), ("portal", "home", "guide_to_tool"),
            ("portal", "about", "search_hit_pdf"), ("portal", "privacy", "guide_to_tool"),
            ("pdf", "merge-pdf", "no_saving"), ("pdf", "home", "format_error"),
            ("tools", "json-diff", "format_ok"), ("tools", "home", "search_open_image"),
            ("resume", "privacy", "tool_to_guide"), ("portal", "home", "cancel"),
        ]:
            origin = next(o for o, s in ORIGINS.items() if s == site)
            with self.assertRaises(Rejected):
                store.receive(origin, "events", {"id": str(uuid.uuid4()), "site": site, "tool": tool,
                                                 "phase": phase}, "127.0.0.1")

    def test_parallel_retries_count_once(self):
        data = {"id": str(uuid.uuid4()), "site": "convert", "tool": "convert", "phase": "success"}
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda _: self.store.receive("https://convert.afeiii.com", "events", data, "1.2.3.4"), range(16)))
        self.assertEqual(len(results), 16)
        self.assertEqual(self.store.report()["counts"][0]["total"], 1)

    def test_weekly_comparison_uses_two_complete_beijing_weeks_and_keeps_the_28_day_report(self):
        # Exactly midnight on 2 January in China. Neither the new day nor future rows belong to a week.
        now = dt.datetime(2027, 1, 1, 16, 0, tzinfo=dt.timezone.utc)
        rows = [
            ("2026-12-05", "portal", "home", "entry", 800),
            ("2026-12-06", "portal", "home", "entry", 100),
            ("2026-12-18", "portal", "home", "entry", 50),
            ("2026-12-19", "portal", "home", "entry", 2),
            ("2026-12-25", "portal", "home", "entry", 3),
            ("2026-12-25", "portal", "home", "search_empty_image", 1),
            ("2026-12-26", "portal", "home", "entry", 7),
            ("2027-01-01", "portal", "home", "entry", 4),
            ("2027-01-01", "convert", "convert", "success", 6),
            ("2027-01-02", "portal", "home", "entry", 500),
            ("2027-01-03", "portal", "home", "entry", 900),
        ]
        with self.store.connect() as db:
            db.executemany("INSERT INTO counts VALUES(?,?,?,?,?)", rows)
        with patch("server.dt.datetime", wraps=dt.datetime) as clock:
            clock.now.side_effect = lambda zone: now.astimezone(zone)
            self.store.maintain()
        report = json.loads((self.store.state / "report.json").read_text(encoding="utf-8"))
        def totals(period):
            return {(r["site"], r["tool"], r["phase"]): r["total"] for r in period["counts"]}
        self.assertEqual((report["start_day"], report["end_day"]), ("2026-12-06", "2027-01-02"))
        self.assertEqual(totals(report)[("portal", "home", "entry")], 666)
        current, previous = report["weekly"]["current"], report["weekly"]["previous"]
        self.assertEqual((current["start_day"], current["end_day"]), ("2026-12-26", "2027-01-01"))
        self.assertEqual((previous["start_day"], previous["end_day"]), ("2026-12-19", "2026-12-25"))
        self.assertEqual(totals(current), {("portal", "home", "entry"): 11, ("convert", "convert", "success"): 6})
        self.assertEqual(totals(previous), {("portal", "home", "entry"): 5, ("portal", "home", "search_empty_image"): 1})

    def test_weekly_totals_do_not_backfill_absent_events_or_duplicate_feedback(self):
        self.receive(self.feedback(contact="private@example.test"))
        event = {"id": str(uuid.uuid4()), "site": "portal", "tool": "home", "phase": "search_hit_pdf"}
        for _ in range(2):
            self.store.receive("https://afeiii.com", "events", event, "127.0.0.1")
        report = self.store.report()
        self.assertEqual(report["counts"][0]["total"], 1)
        for period in report["weekly"].values():
            self.assertEqual(period["counts"], [])
            self.assertNotIn("feedback", period)
        self.assertNotIn("private@example.test", json.dumps(report["weekly"]))
        self.assertEqual(len(report["feedback"]), 1)

    def test_retention_and_private_report(self):
        self.receive(self.feedback())
        with self.store.connect() as db:
            db.execute("UPDATE feedback SET created='2000-01-01T00:00:00+00:00'")
            db.execute("INSERT INTO counts VALUES('2000-01-01','portal','home','entry',1)")
            db.execute("INSERT INTO dedup VALUES('expired',0)")
        self.store.maintain()
        self.assertEqual(self.store.report()["feedback"], [])
        self.assertEqual(self.store.report()["counts"], [])
        self.assertTrue((self.store.state / "report.json").is_file())

    def test_smtp_failure_preserves_feedback_and_does_not_claim_delivery(self):
        self.receive(self.feedback())
        config = self.root / "mail.json"
        config.write_text(json.dumps(dict(host="localhost", port=465, username="test", password="SECRET", **{"from": "test@example.com", "to": "owner@example.com"})))
        config.chmod(0o600)
        with patch("server.smtplib.SMTP_SSL", side_effect=smtplib.SMTPException("SECRET")):
            self.store.deliver(config)
        self.assertEqual(self.store.report()["mail_pending"], 1)
        self.assertEqual(self.store.report()["feedback"][0]["mail_state"], "failed")
        with self.store.connect() as db: db.execute("UPDATE feedback SET next_attempt=0")
        with patch("server.smtplib.SMTP_SSL") as smtp:
            smtp.return_value.__enter__.return_value.send_message.return_value = {}
            self.store.deliver(config)
        self.assertEqual(self.store.report()["mail_pending"], 0)

    def test_count_retention_uses_ninety_beijing_calendar_days(self):
        today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
        retained = str(today - dt.timedelta(days=89))
        expired = str(today - dt.timedelta(days=90))
        with self.store.connect() as db:
            for day in (retained, expired):
                db.execute("INSERT INTO counts VALUES(?,'portal','home','entry',1)", (day,))
        self.store.maintain()
        with self.store.connect() as db:
            self.assertEqual([r[0] for r in db.execute("SELECT day FROM counts")], [retained])

    def test_http_cors_body_limits_and_no_public_report(self):
        server = make_server(self.store, 0)
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        def request(method, path, body=None, headers=None):
            conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
            self.addCleanup(conn.close)
            conn.request(method, path, body=body, headers=headers or {})
            response = conn.getresponse()
            content = response.read()
            return response.status, dict(response.headers), content
        headers = {"Origin": "https://afeiii.com", "Content-Type": "application/json"}
        status, cors, _ = request("POST", "/engagement/v1/feedback", json.dumps(self.feedback()), headers)
        self.assertEqual(status, 201)
        self.assertEqual(cors["Access-Control-Allow-Origin"], "https://afeiii.com")
        status, _, health = request("GET", "/healthz")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(health)["catalog_sha256"], hashlib.sha256((self.root / "catalog.json").read_bytes()).hexdigest())
        self.assertRegex(json.loads(health)["events_sha256"], "^[a-f0-9]{64}$")
        self.assertEqual(json.loads(health)["events_sha256"], self.store.events_sha256)
        self.assertEqual(request("GET", "/report")[0], 404)
        self.assertEqual(request("GET", "/report.json")[0], 404)
        event = {"id": str(uuid.uuid4()), "site": "portal", "tool": "home", "phase": "entry"}
        self.assertEqual(request("POST", "/engagement/v1/events", json.dumps(event).ljust(12000), headers)[0], 200)
        # Both rejections must happen before the body is read. Wait for the response to the
        # headers so a late body cannot race the server closing the socket on Windows.
        oversized = {**headers, "Content-Length": "12001", "Expect": "100-continue"}
        no_origin = {"Content-Type": "application/json", "Content-Length": "2", "Expect": "100-continue"}
        self.assertEqual(request("POST", "/engagement/v1/events", headers=oversized)[0], 413)
        self.assertEqual(request("POST", "/engagement/v1/feedback", "{", headers)[0], 400)
        self.assertEqual(request("POST", "/engagement/v1/feedback", headers=no_origin)[0], 403)
        self.assertEqual(request("OPTIONS", "/engagement/v1/feedback", headers={"Origin": "https://afeiii.com", "Access-Control-Request-Method": "POST"})[0], 204)
        self.assertEqual(request("OPTIONS", "/engagement/v1/feedback", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})[0], 403)
        self.assertNotIn("receiver", json.loads(health))
        self.assertEqual(request("POST", "/engagement/v1/events", json.dumps(event), headers)[0], 200)
        self.assertEqual(request("POST", "/engagement/v1/events", "{}", {})[0], 403)
        with patch.object(self.store, "receive", side_effect=sqlite3.OperationalError()):
            self.assertEqual(request("POST", "/engagement/v1/events", json.dumps(event), headers)[0], 503)
        self.store.maintain()
        report = json.loads((self.store.state / "report.json").read_text(encoding="utf8"))
        health = report["receiver"]
        self.assertEqual(set(health), {"since", "accepted", "duplicate", "rejected", "failed", "last_accepted"})
        self.assertEqual([health[k] for k in ("accepted", "duplicate", "rejected", "failed")], [1, 1, 2, 1])
        self.assertLessEqual(health["since"], health["last_accepted"])
        self.assertEqual(report["counts"][0]["total"], 1)
        with self.store.connect() as db:
            db.execute("DROP TABLE counts")
        self.assertEqual(request("GET", "/healthz")[0], 503)


if __name__ == "__main__":
    unittest.main()
