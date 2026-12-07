"""以標準函式庫提供卡片分類實驗的本機 API 與靜態網頁。"""

import argparse
import json
import math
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
VARIANTS = ("E30", "E18", "B30", "B18")
ARMS = ("E30-B18", "B18-E30", "E18-B30", "B30-E18")
STUDY_CARDS = json.loads((ROOT / "analysis/study_cards.json").read_text(encoding="utf-8"))
FEEDBACK = ("labelClarity", "sortDifficulty", "concentration", "timeAmount", "cardQuantity")
GROUPS = {"E": [["home", "居家家電"], ["kitchen", "廚房家電"], ["computer", "電腦與周邊"], ["mobile", "手機與行動裝置"], ["entertainment", "影音娛樂與遊戲"]], "B": [["accounts", "帳戶與支付"], ["savings", "儲蓄與投資"], ["borrowing", "貸款與信用"], ["insurance", "保險與退休"], ["support", "安全與理財協助"]]}
COLLECTORS = ("R", "L", "T", "W", "other")
MAX_BYTES = 1024 * 1024
REFRESH_COOLDOWN = 300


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
    if p.get("materialsVersion") != "zh-TW-closed-4":
        raise ValueError("網站已更新，請重新整理頁面後再開始")
    if p.get("arm") not in ARMS:
        raise ValueError("invalid arm")
    a = p.get("answers")
    text_keys = ("age", "gender", "education", "income", "domainE", "domainB", "crt1", "crt2",
                 "crt3", "crtSeen", "crtSeenWhich", "att1", "att2", "note")
    if (p.get("design") != "within-domain-v1"
            or p.get("locale") != "zh-TW" or p.get("sortType") != "closed"
            or p.get("assignMethod") not in ("local", "server") or type(p.get("kiosk")) is not bool
            or not isinstance(p.get("client"), dict) or not isinstance(p.get("pageTimes"), dict)
            or not all(duration(t) for t in p["pageTimes"].values()) or not duration(p.get("totalTime"))
            or not isinstance(a, dict) or not all(isinstance(a.get(k), str) for k in text_keys)
            or not all(rating(a.get(f"bf{i}")) for i in range(1, 16))):
        raise ValueError("invalid payload")
    try:
        datetime.fromisoformat(str(p.get("startedAt")).replace("Z", "+00:00"))
    except ValueError:
        raise ValueError("invalid payload") from None
    if not isinstance(p.get("sorts"), list) or len(p["sorts"]) != 2:
        raise ValueError("invalid sorts")
    for index, variant in enumerate(p["arm"].split("-"), 1):
        validate_sort(p["sorts"][index-1], index, variant)


def duration(value):
    return type(value) in (float, int) and value >= 0 and value % 1 == 0


def rating(value):
    return duration(value) and 1 <= value <= 5


def validate_sort(r, index, variant):
    domain, size = variant[0], int(variant[1:])
    if (not isinstance(r, dict) or r.get("variant") != variant or r.get("domain") != domain
            or not duration(r.get("order")) or r["order"] != index or not duration(r.get("time"))
            or not isinstance(r.get("cardsShown"), list) or len(r["cardsShown"]) != size
            or not all(c in STUDY_CARDS[domain] for c in r["cardsShown"]) or len(set(r["cardsShown"])) != size
            or not isinstance(r.get("feedback"), dict) or not all(rating(r["feedback"].get(k)) for k in FEEDBACK)
            or not isinstance(r.get("interactions"), list) or not all(isinstance(e, dict) for e in r["interactions"])
            or not isinstance(r.get("sort"), list) or not duration(r.get("categories"))
            or r["categories"] != len(r["sort"])):
        raise ValueError("invalid sorts")
    seen, groups = set(), set()
    for g in r["sort"]:
        if not isinstance(g, dict) or not duration(g.get("categoryId")) or not 1 <= g["categoryId"] <= len(GROUPS[domain]):
            raise ValueError("invalid sorts")
        key, name = GROUPS[domain][int(g["categoryId"])-1]
        if (g.get("key") != key or g.get("name") != name or key in groups
                or not isinstance(g.get("cards"), list) or not g["cards"]):
            raise ValueError("invalid sorts")
        groups.add(key)
        for position, item in enumerate(g["cards"], 1):
            if (not isinstance(item, dict) or not duration(item.get("order")) or item["order"] != position
                    or item.get("card") not in r["cardsShown"] or item["card"] in seen):
                raise ValueError("invalid sorts")
            seen.add(item["card"])
    if len(seen) != size:
        raise ValueError("invalid sorts")


class Store:
    def __init__(self, path, reset=False, refresh_cooldown=REFRESH_COOLDOWN):
        self.path = Path(path)
        self.lock = Lock()
        self.refresh_cooldown = refresh_cooldown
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
            if action == "refresh":
                return self.refresh(db)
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
                self.record_assignment(db, p, p["arm"], number)
            p["participantNo"] = number
            submissions.append({"receivedAt": timestamp(), "payload": p})
            self.save(db)
            return {"ok": True, "respondent": respondent, "duplicate": False, "participantNo": number}

    def refresh(self, db):
        last_refresh = db.get("lastRefreshAt")
        if last_refresh:
            previous = datetime.fromisoformat(last_refresh.replace("Z", "+00:00"))
            elapsed = (datetime.now(timezone.utc) - previous).total_seconds()
            remaining = math.ceil(self.refresh_cooldown - elapsed)
            if remaining > 0:
                return {"ok": True, "triggered": False, "lastRefreshAt": last_refresh,
                        "retryAfter": remaining}
        db["lastRefreshAt"] = timestamp()
        self.save(db)
        return {"ok": True, "triggered": True, "lastRefreshAt": db["lastRefreshAt"],
                "retryAfter": self.refresh_cooldown}

    @staticmethod
    def number_for(db, respondent):
        people = {}
        for row in db["assignments"]:
            if row["respondent"] not in people:
                people[row["respondent"]] = row.get("participantNo") or f"P{len(people)+1:03d}"
        return people.get(respondent, f"P{len(people)+1:03d}")

    @staticmethod
    def record_assignment(db, q, arm, number):
        db["assignments"].append({"assignedAt": timestamp(), "respondent": q["respondent"],
                                  "collector": q.get("collector", ""), "arm": arm, "participantNo": number})

    def assign(self, db, q):
        occupied = {s["payload"]["respondent"]: s["payload"]["arm"] for s in db["submissions"]
                    if s["payload"].get("arm") in ARMS}
        cutoff = datetime.now(timezone.utc) - timedelta(hours=2)
        for a in reversed(db["assignments"]):
            if a.get("arm") in ARMS and datetime.fromisoformat(a["assignedAt"].replace("Z", "+00:00")) > cutoff:
                occupied.setdefault(a["respondent"], a["arm"])
        counts = dict.fromkeys(ARMS, 0)
        for arm in occupied.values():
            counts[arm] += 1
        number = self.number_for(db, q["respondent"])
        arm = occupied.get(q["respondent"])
        if arm is None:
            minimum = min(counts.values())
            arm = random.choice([v for v in ARMS if counts[v] == minimum])
            self.record_assignment(db, q, arm, number)
            self.save(db)
        return {"ok": True, "arm": arm, "counts": counts, "participantNo": number}


# 公開匯出（不需金鑰）：去除自由文字作答與瀏覽器資訊，只留分析所需的匿名欄位
PRIVATE_ANSWERS = ("note", "crtSeenWhich")


def sanitize(p):
    out = {k: v for k, v in p.items() if k != "client"}
    out["answers"] = {k: v for k, v in p.get("answers", {}).items() if k not in PRIVATE_ANSWERS}
    return out


def stats(submissions):
    variants = dict.fromkeys(VARIANTS, 0)
    collectors = dict.fromkeys(COLLECTORS, 0)
    arms = dict.fromkeys(ARMS, 0)
    valid = legacy = 0
    last_submission = None
    for entry in submissions:
        p = entry["payload"]
        if p.get("arm") not in ARMS:
            legacy += 1
            continue
        last_submission = entry["receivedAt"]
        arms[p["arm"]] += 1
        for r in p["sorts"]:
            if r.get("variant") in variants:
                variants[r["variant"]] += 1
        if p.get("collector") in collectors:
            collectors[p["collector"]] += 1
        a = p["answers"]
        valid += a.get("att1") == "Salad" and a.get("att2") == "30"
    return {"ok": True, "total": len(submissions) - legacy, "legacy": legacy, "valid": valid, "byVariant": variants,
            "byCollector": collectors, "byArm": arms, "updatedAt": timestamp(),
            "lastSubmissionAt": last_submission}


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
        if action not in ("assign", "stats", "export", "refresh"):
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


def create_server(port, path=DB, reset=False, docs=ROOT / "docs", refresh_cooldown=REFRESH_COOLDOWN):
    store = Store(path, reset, refresh_cooldown)
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(docs)))
    server.store = store
    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--reset", action="store_true", help="清空本機模擬資料庫")
    parser.add_argument("--refresh-cooldown", type=int, default=REFRESH_COOLDOWN,
                        help="手動更新的冷卻秒數（預設 300）")
    args = parser.parse_args()
    if args.refresh_cooldown < 0:
        parser.error("--refresh-cooldown 必須為非負整數")
    with create_server(args.port, reset=args.reset, refresh_cooldown=args.refresh_cooldown) as server:
        print(f"本機網址 http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
