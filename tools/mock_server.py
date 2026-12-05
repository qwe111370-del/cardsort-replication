"""以標準函式庫提供卡片分類實驗的本機 API 與靜態網頁。"""

import argparse
import json
import os
import re
import random
import tempfile
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "tools/mock_data/db.json"
VARIANTS = ("E50", "E30", "B50", "B30")
COLLECTORS = ("ran", "lian", "tseng", "wang", "other")
MAX_BYTES = 1024 * 1024


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def validate_identity(p, allow_blank_collector=False):
    if not isinstance(p.get("respondent"), str) or not p["respondent"].strip():
        raise ValueError("invalid respondent")
    if len(p["respondent"].encode("utf-16-le", errors="surrogatepass")) > 100000:
        raise ValueError("invalid respondent")
    # 分派發生在受試者選擇實驗主持人之前，所以 assign 允許 collector 留空
    if allow_blank_collector and p.get("collector") in (None, ""):
        return
    if p.get("collector") not in COLLECTORS:
        raise ValueError("invalid collector")


def validate_payload(p):
    if not isinstance(p, dict):
        raise ValueError("invalid payload")
    validate_identity(p)
    number = p.get("participantNo", "")
    if not isinstance(number, str) or (number and not re.fullmatch(r"P[0-9]{3,6}", number)):
        raise ValueError("invalid participantNo")
    if p.get("variant") not in VARIANTS:
        raise ValueError("invalid variant")
    if not isinstance(p.get("answers"), dict) or not isinstance(p.get("sort"), list):
        raise ValueError("invalid payload")
    if any(isinstance(p["answers"].get(key), (dict, list)) for key in ("att1", "att2")):
        raise ValueError("invalid payload")
    for group in p["sort"]:
        if (not isinstance(group, dict) or not isinstance(group.get("cards"), list)
                or not all(isinstance(card, dict) for card in group["cards"])):
            raise ValueError("invalid payload")
    if not isinstance(p.get("interactions"), list) or not all(isinstance(i, dict) for i in p["interactions"]):
        raise ValueError("invalid payload")


class Store:
    def __init__(self, path, reset=False):
        self.path = Path(path)
        self.lock = Lock()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if reset or not self.path.exists():
            self.save({"assignments": [], "submissions": []})

    def save(self, db):
        with tempfile.NamedTemporaryFile(dir=self.path.parent, delete=False, mode="w", encoding="utf-8") as f:
            tmp = Path(f.name)
        try:
            tmp.write_text(json.dumps(db, ensure_ascii=True, separators=(",", ":")), encoding="utf-8")
            os.replace(tmp, self.path)
        finally:
            tmp.unlink(missing_ok=True)

    def request(self, action, p):
        with self.lock:
            db = json.loads(self.path.read_text(encoding="utf-8"))
            submissions = db["submissions"]
            if action == "assign":
                return self.assign(db, p)
            if action == "stats":
                return stats(submissions)
            if action == "export":
                return {"ok": True, "submissions": [sanitize(s["payload"]) for s in submissions]}
            respondent = p["respondent"]
            for entry in submissions:
                original = entry["payload"]
                if original["respondent"] == respondent:
                    return {"ok": True, "respondent": respondent, "duplicate": True,
                            "participantNo": original["participantNo"]}
            number = self.number_for(db, respondent)
            if not any(a["respondent"] == respondent for a in db["assignments"]):
                self.record_assignment(db, p, p["variant"], number)
            p["participantNo"] = number
            submissions.append({"receivedAt": timestamp(), "payload": p})
            self.save(db)
            return {"ok": True, "respondent": respondent, "duplicate": False, "participantNo": number}

    @staticmethod
    def number_for(db, respondent):
        people = {}
        for row in db["assignments"]:
            if row["respondent"] not in people:
                people[row["respondent"]] = row.get("participantNo") or f"P{len(people)+1:03d}"
        return people.get(respondent, f"P{len(people)+1:03d}")

    @staticmethod
    def record_assignment(db, q, variant, number):
        db["assignments"].append({"assignedAt": timestamp(), "respondent": q["respondent"],
                                  "collector": q.get("collector", ""), "variant": variant, "participantNo": number})

    def assign(self, db, q):
        occupied = {s["payload"]["respondent"]: s["payload"]["variant"] for s in db["submissions"]}
        cutoff = datetime.now(timezone.utc) - timedelta(hours=2)
        for a in reversed(db["assignments"]):
            if datetime.fromisoformat(a["assignedAt"].replace("Z", "+00:00")) > cutoff:
                occupied.setdefault(a["respondent"], a["variant"])
        counts = dict.fromkeys(VARIANTS, 0)
        for variant in occupied.values():
            counts[variant] += 1
        number = self.number_for(db, q["respondent"])
        variant = occupied.get(q["respondent"])
        if variant is None:
            minimum = min(counts.values())
            variant = random.choice([v for v in VARIANTS if counts[v] == minimum])
            self.record_assignment(db, q, variant, number)
            self.save(db)
        return {"ok": True, "variant": variant, "counts": counts, "participantNo": number}


# 公開匯出（不需金鑰）：去除自由文字作答與瀏覽器資訊，只留分析所需的匿名欄位
PRIVATE_ANSWERS = ("note", "crtSeenWhich")


def sanitize(p):
    out = {k: v for k, v in p.items() if k != "client"}
    out["answers"] = {k: v for k, v in p.get("answers", {}).items() if k not in PRIVATE_ANSWERS}
    return out


def stats(submissions):
    variants = dict.fromkeys(VARIANTS, 0)
    collectors = dict.fromkeys(COLLECTORS, 0)
    cross = {c: variants.copy() for c in COLLECTORS}
    valid = 0
    for entry in submissions:
        p = entry["payload"]
        variants[p["variant"]] += 1
        collectors[p["collector"]] += 1
        cross[p["collector"]][p["variant"]] += 1
        a = p["answers"]
        valid += a.get("att1") == "Salad" and a.get("att2") == "30"
    return {"ok": True, "total": len(submissions), "valid": valid, "byVariant": variants,
            "byCollector": collectors, "byCollectorVariant": cross, "updatedAt": timestamp(),
            "lastSubmissionAt": submissions[-1]["receivedAt"] if submissions else None}


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def reply(self, result):
        data = json.dumps(result, ensure_ascii=True, separators=(",", ":")).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_request(self, code="-", size="-"):
        self.log_message("%s %s %s", self.command, urlsplit(self.path).path, code)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != "/api":
            return super().do_GET()
        q = {k: v[0] for k, v in parse_qs(url.query, keep_blank_values=True).items()}
        action = q.get("action")
        if action == "ping":
            return self.reply({"ok": True, "version": "1.0.0"})
        if action not in ("assign", "stats", "export"):
            return self.reply({"ok": False, "error": "unknown action"})
        if action == "assign":
            try:
                validate_identity(q, allow_blank_collector=True)
            except ValueError as err:
                return self.reply({"ok": False, "error": str(err)})
        self.dispatch(action, q)

    def dispatch(self, action, data):
        try:
            result = self.server.store.request(action, data)
        except (OSError, ValueError, KeyError):
            result = {"ok": False, "error": "storage error"}
        self.reply(result)

    def do_POST(self):
        if urlsplit(self.path).path != "/api":
            return self.send_error(404)
        try:
            size = int(self.headers.get("Content-Length", "-1"))
            if size < 0:
                raise ValueError
            if size > MAX_BYTES:
                return self.reply({"ok": False, "error": "payload too large"})
            body = json.loads(self.rfile.read(size).decode("utf-8"), parse_constant=reject_constant)
        except (ValueError, RecursionError):
            return self.reply({"ok": False, "error": "invalid JSON"})
        if not isinstance(body, dict) or body.get("action") != "submit":
            return self.reply({"ok": False, "error": "unknown action"})
        try:
            validate_payload(body.get("payload"))
        except ValueError as err:
            return self.reply({"ok": False, "error": str(err)})
        self.dispatch("submit", body["payload"])


def reject_constant(value):
    raise ValueError("invalid JSON")


def create_server(port, path=DB, reset=False, docs=ROOT / "docs"):
    store = Store(path, reset)
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(docs)))
    server.store = store
    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--reset", action="store_true", help="清空本機模擬資料庫")
    args = parser.parse_args()
    with create_server(args.port, reset=args.reset) as server:
        print(f"本機網址 http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
