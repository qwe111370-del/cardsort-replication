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

from mock_server import DB, MAX_BYTES, VARIANTS, create_server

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
        return {"respondent": str(uuid.uuid4()), "collector": "ran", "variant": "E30",
                "answers": {"att1": "Salad", "att2": "30"}, "scores": {"att1Pass": False},
                "sort": [{"categoryId": 1, "name": "=Kitchen", "cards": [{"card": "Juicers", "order": 3}]}],
                "interactions": [{"t": 4, "type": "move", "card": "Juicers"}], **changes}

    def assign(self, respondent=None):
        return self.get("assign", collector="ran", respondent=respondent or str(uuid.uuid4()))

    def test_ping_and_static_file(self):
        self.assertEqual(self.get("ping"), {"ok": True, "version": "1.0.0"})
        with urlopen(self.url.replace("/api", "/vendor/qrcode.js"), timeout=5) as r:
            self.assertGreater(len(r.read()), 0)

    def test_balance_eight_and_repeat(self):
        first_id = str(uuid.uuid4())
        first = self.assign(first_id)
        self.assertEqual(sum(first["counts"].values()), 0)
        self.assertEqual(self.assign(first_id)["variant"], first["variant"])
        variants = [first["variant"]] + [self.assign()["variant"] for _ in range(7)]
        self.assertEqual(Counter(variants), dict.fromkeys(VARIANTS, 2))

    def test_expiry_and_completion(self):
        p = self.payload()
        first = self.assign(p["respondent"])
        db = json.loads(self.db.read_text())
        db["assignments"][0]["assignedAt"] = "2000-01-01T00:00:00.000Z"
        self.db.write_text(json.dumps(db))
        self.assertEqual(sum(self.assign()["counts"].values()), 0)
        p["variant"] = first["variant"]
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
        self.assertEqual(exported[0]["sort"], p["sort"])

    def test_stats_use_answers(self):
        self.assertIsNone(self.get("stats")["lastSubmissionAt"])
        people = [self.payload(), self.payload(collector="lian", variant="B50",
                  answers={"att1": "Salad", "att2": 30}, scores={"att1Pass": True, "att2Pass": True})]
        for p in people:
            self.assertFalse(self.submit(p)["duplicate"])
        self.assertTrue(self.submit(people[0])["duplicate"])
        s = self.get("stats")
        self.assertEqual(set(s), {"ok", "total", "valid", "byCollector", "byVariant",
                                   "byCollectorVariant", "lastSubmissionAt", "updatedAt"})
        self.assertEqual((s["total"], s["valid"]), (2, 1))
        self.assertEqual(s["byVariant"], {"E30": 1, "B50": 1, "B30": 0, "E50": 0})
        self.assertEqual(s["byCollector"], {"ran": 1, "lian": 1, "wang": 0, "tseng": 0, "other": 0})
        self.assertEqual(s["byCollectorVariant"]["lian"]["B50"], 1)
        self.assertTrue(s["lastSubmissionAt"])
        self.assertEqual([x["respondent"] for x in self.get("export")["submissions"]],
                         [x["respondent"] for x in people])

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
        for changes in [{"collector": "bad"}, {"variant": "E40"}, {"respondent": ""},
                        {"sort": [{"cards": "bad"}]}, {"interactions": [1]}]:
            self.assertFalse(self.submit(self.payload(**changes))["ok"])
        self.assertFalse(self.get("assign", collector="bad", respondent="a")["ok"])
        self.assertFalse(self.post(b"bad json")["ok"])
        self.assertEqual(self.get("stats")["total"], 0)

    def test_body_limit(self):
        body = json.dumps({"action": "submit", "payload": self.payload()}).encode()
        self.assertTrue(self.post(body.ljust(MAX_BYTES))["ok"])
        self.assertEqual(self.post(body.ljust(MAX_BYTES + 1))["error"], "payload too large")


if __name__ == "__main__":
    unittest.main(verbosity=2)
