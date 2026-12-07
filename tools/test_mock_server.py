"""透過隨機埠測試 HTTP 介面，資料只寫入暫存目錄。"""

import json
import tempfile
import threading
import unittest
import uuid
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import ProxyHandler, Request, build_opener

from mock_server import DB, MAX_BYTES, ARMS, FEEDBACK, GROUPS, STUDY_CARDS, create_server

# 所有請求都是回送位址，直接連線可避免系統代理影響驗收。
urlopen = build_opener(ProxyHandler({})).open


class MockTests(unittest.TestCase):
    def setUp(self):
        DB.parent.mkdir(parents=True, exist_ok=True)
        temp = tempfile.TemporaryDirectory(dir=DB.parent)
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / "db.json"
        self.server = create_server(0, path=self.db)
        thread = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": .02})
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)
        self.url = f"http://127.0.0.1:{self.server.server_port}/api"

    def get(self, action, **params):
        with urlopen(self.url + "?" + urlencode(dict(action=action, **params)), timeout=5) as r:
            self.assertEqual(r.headers["Access-Control-Allow-Origin"], "*")
            return json.load(r)

    def post(self, data):
        req = Request(self.url, data=data, headers={"Content-Type": "text/plain;charset=utf-8"})
        with urlopen(req, timeout=5) as r:
            return json.load(r)

    def submit(self, p):
        return self.post(json.dumps({"action": "submit", "payload": p}).encode())

    def payload(self, **changes):
        arm = changes.pop("arm", ARMS[0])
        answers = dict.fromkeys(("age", "gender", "education", "income", "domainE", "domainB",
                                "crt1", "crt2", "crt3", "crtSeen", "crtSeenWhich", "note"), "")
        answers.update({f"bf{i}": 3 for i in range(1, 16)})
        answers.update(att1="Salad", att2="30")
        sorts = []
        for order, variant in enumerate(arm.split("-"), 1):
            domain = variant[0]
            cards = STUDY_CARDS[domain][:int(variant[1:])]
            key, name = GROUPS[domain][0]
            group = {"key": key, "name": name, "categoryId": 1,
                     "cards": [{"card": c, "order": i} for i, c in enumerate(cards, 1)]}
            sorts.append({"variant": variant, "domain": domain, "order": order, "time": 12,
                          "categories": 1, "cardsShown": cards, "sort": [group], "interactions": [],
                          "feedback": dict.fromkeys(FEEDBACK, 3)})
        return {"respondent": str(uuid.uuid4()), "collector": "R", "arm": arm,
                "assignMethod": "local", "locale": "zh-TW", "sortType": "closed",
                "materialsVersion": "zh-TW-closed-4", "design": "within-domain-v1", "client": {},
                "kiosk": False, "startedAt": "2026-12-05T00:00:00Z", "totalTime": 120, "pageTimes": {},
                "answers": answers, "sorts": sorts, **changes}

    def assign(self, respondent=None):
        return self.get("assign", collector="R", respondent=respondent or str(uuid.uuid4()))

    def test_ping_and_static_file(self):
        self.assertEqual(self.get("ping"), {"ok": True, "version": "1.0.0"})
        with urlopen(self.url.replace("/api", "/vendor/qrcode.js"), timeout=5) as r:
            self.assertGreater(len(r.read()), 0)

    def test_refresh_cooldown(self):
        first = self.get("refresh")
        self.assertTrue(first["ok"])
        self.assertIs(first["triggered"], True)
        self.assertEqual(first["retryAfter"], 300)
        self.assertRegex(first["lastRefreshAt"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
        second = self.get("refresh")
        self.assertTrue(second["ok"])
        self.assertIs(second["triggered"], False)
        self.assertEqual(second["lastRefreshAt"], first["lastRefreshAt"])
        self.assertGreater(second["retryAfter"], 0)
        self.assertLessEqual(second["retryAfter"], first["retryAfter"])

    def test_balance_eight_and_repeat(self):
        first_id = str(uuid.uuid4())
        first = self.assign(first_id)
        self.assertEqual(sum(first["counts"].values()), 0)
        self.assertEqual(self.assign(first_id)["arm"], first["arm"])
        variants = [first["arm"]] + [self.assign()["arm"] for _ in range(7)]
        self.assertEqual(Counter(variants), dict.fromkeys(ARMS, 2))

    def test_expiry_and_completion(self):
        p = self.payload()
        first = self.assign(p["respondent"])
        db = json.loads(self.db.read_text())
        db["assignments"][0]["assignedAt"] = "2000-01-01T00:00:00.000Z"
        self.db.write_text(json.dumps(db))
        self.assertEqual(sum(self.assign()["counts"].values()), 0)
        p = self.payload(respondent=p["respondent"], arm=first["arm"])
        self.submit(p)
        self.assertEqual(sum(self.assign(p["respondent"])["counts"].values()), 2)

    def test_duplicate_concurrent_and_export(self):
        p = self.payload()
        p["answers"]["note"] = "意見🙂" * 18000
        with ThreadPoolExecutor(max_workers=4) as pool:
            responses = list(pool.map(self.submit, [p] * 4))
        self.assertCountEqual([r["duplicate"] for r in responses], [False, True, True, True])
        # 公開匯出不需金鑰，且去除自由文字作答與 client
        exported = self.get("export")["submissions"]
        self.assertEqual(len(exported), 1)
        self.assertNotIn("note", exported[0]["answers"])
        self.assertNotIn("client", exported[0])
        self.assertNotIn("crtSeenWhich", exported[0]["answers"])
        self.assertEqual(exported[0]["arm"], p["arm"])
        self.assertEqual(exported[0]["sorts"], p["sorts"])

    def test_stats_use_answers(self):
        self.assertIsNone(self.get("stats")["lastSubmissionAt"])
        people = [self.payload(), self.payload(collector="L", arm="B30-E18")]
        people[1]["answers"]["att2"] = "12"
        for p in people:
            self.assertFalse(self.submit(p)["duplicate"])
        self.assertTrue(self.submit(people[0])["duplicate"])
        s = self.get("stats")
        self.assertEqual(set(s), {"ok", "total", "valid", "byCollector", "byVariant",
                                   "byArm", "legacy", "lastSubmissionAt", "updatedAt"})
        self.assertEqual((s["total"], s["valid"]), (2, 1))
        self.assertEqual(s["byVariant"], {"E30": 1, "B30": 1, "B18": 1, "E18": 1})
        self.assertEqual(s["byCollector"], {"R": 1, "L": 1, "W": 0, "T": 0, "other": 0})
        self.assertEqual(s["byArm"]["B30-E18"], 1)
        self.assertTrue(s["lastSubmissionAt"])
        self.assertEqual([x["respondent"] for x in self.get("export")["submissions"]],
                         [x["respondent"] for x in people])

    def test_legacy_submission_and_assignments(self):
        self.assign("old-complete")
        self.assign("old-pending")
        legacy = self.payload(respondent="old-complete", arm="B35-E20",
                              materialsVersion="zh-TW-closed-3", participantNo="P001")
        db = json.loads(self.db.read_text())
        for assignment in db["assignments"]:
            assignment["arm"] = legacy["arm"]
        db["submissions"].append({"receivedAt": "2026-12-01", "payload": legacy})
        self.db.write_text(json.dumps(db))
        self.assertEqual(self.submit(legacy)["error"], "網站已更新，請重新整理頁面後再開始")
        new = self.assign("new")
        self.assertIn(new["arm"], ARMS)
        self.assertEqual(new["counts"], dict.fromkeys(ARMS, 0))
        self.assertEqual(new["participantNo"], "P003")
        self.submit(self.payload(respondent="new", arm=new["arm"]))
        s = self.get("stats")
        json.dumps(s, allow_nan=False)
        self.assertEqual((s["legacy"], s["total"], s["valid"]), (1, 1, 1))
        self.assertEqual(s["byArm"], {arm: int(arm == new["arm"]) for arm in ARMS})
        self.assertEqual(sum(s["byVariant"].values()), 2)
        self.assertEqual(sum(s["byCollector"].values()), 1)

    def test_participant_numbers(self):
        self.assertEqual(self.assign("first")["participantNo"], "P001")
        self.assertEqual(self.assign("second")["participantNo"], "P002")
        self.assertEqual(self.assign("first")["participantNo"], "P001")
        p = self.payload(respondent="offline")
        self.assertEqual(self.submit(p)["participantNo"], "P003")
        receipt = self.submit(dict(p, participantNo="P099"))
        self.assertTrue(receipt["duplicate"])
        self.assertEqual(receipt["participantNo"], "P003")
        self.assertEqual(self.assign("offline")["participantNo"], "P003")
        self.assertEqual(self.submit(self.payload(participantNo=""))["participantNo"], "P004")
        self.assertEqual(self.submit(self.payload(respondent="first"))["participantNo"], "P001")
        self.assertEqual([p["participantNo"] for p in self.get("export")["submissions"]],
                         ["P003", "P004", "P001"])
        for invalid in [None, 3, "P01", "P1234567", "p001", "P００１", "P001\\n"]:
            self.assertEqual(self.submit(self.payload(participantNo=invalid))["error"], "invalid participantNo")

    def test_validation(self):
        for changes in [{"collector": "bad"}, {"respondent": ""}, {"sorts": []}]:
            self.assertFalse(self.submit(self.payload(**changes))["ok"])
        for field, value in [("order", 2), ("domain", "B"), ("variant", "E18"), ("feedback", {}),
                             ("categories", 2), ("cardsShown", ["Cameras"] * 30)]:
            p = self.payload()
            p["sorts"][0][field] = value
            self.assertEqual(self.submit(p)["error"], "invalid sorts")
        for mutation in ("unknown", "missing", "duplicate", "arm"):
            p = self.payload()
            r = p["sorts"][0]
            if mutation == "unknown":
                r["cardsShown"][0] = "outside study"
            elif mutation == "missing":
                r["sort"][0]["cards"].pop()
            elif mutation == "duplicate":
                r["sort"][0]["cards"][-1]["card"] = r["cardsShown"][0]
            else:
                p["arm"] = "B18-E30"
            self.assertEqual(self.submit(p)["error"], "invalid sorts")
        self.assertFalse(self.get("assign", collector="bad", respondent="a")["ok"])
        self.assertFalse(self.post(b"bad json")["ok"])
        self.assertEqual(self.get("stats")["total"], 0)

    def test_body_limit(self):
        body = json.dumps({"action": "submit", "payload": self.payload()}).encode()
        self.assertTrue(self.post(body.ljust(MAX_BYTES))["ok"])
        self.assertEqual(self.post(body.ljust(MAX_BYTES + 1))["error"], "payload too large")


if __name__ == "__main__":
    unittest.main(verbosity=2)
