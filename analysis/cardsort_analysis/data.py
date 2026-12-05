"""資料讀取、去重與注意力篩選。"""
from dataclasses import dataclass
from functools import lru_cache
import math
import json
import os
import re
import sys
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "reference"


@dataclass(frozen=True)
class Design:
    name: str
    full: int
    subset: int

    @property
    def roles(self):
        return {d: {"full": f"{d}{self.full}", "subset": f"{d}{self.subset}"} for d in "EB"}

    @property
    def variants(self):
        return [v for roles in self.roles.values() for v in roles.values()]

    @property
    def titles(self):
        return {v: f"{domain} · {role} {v[1:]} 張"
                for d, domain in (("E", "電商"), ("B", "銀行"))
                for role, v in zip(("完整", "子集"), self.roles[d].values())}


PAPER = Design("between-50-30", 50, 30)
LIVE = Design("within-domain-30-18", 30, 18)

BASIC = ("time", "categories", "labelClarity", "sortDifficulty", "concentration", "timeAmount", "cardQuantity")
TRAITS = {"bfExtra": (-1, 6, 11), "bfAgree": (2, -7, 12), "bfConsc": (-3, -8, 13),
          "bfNegEmo": (4, 9, -14), "bfOpenMind": (5, -10, 15)}
PERSON = ["respondent", "originalRespondent", "variant", *BASIC, "age", "gender", "education", "income", "domain", "crt", *TRAITS, "att1", "att2"]
SORT = ["respondent", "variant", "card", "category", "categoryId", "order"]


@lru_cache
def cards(domain, design=PAPER):
    if design == PAPER:
        return tuple(pd.read_csv(REF / "cards" / f"cards{domain}.csv").title)
    return tuple(json.loads((ROOT / "study_cards.json").read_text(encoding="utf8"))[domain])


def rating(value):
    if type(value) is not int or not 1 <= value <= 5:
        raise ValueError("量表分數必須為 1–5 的整數")
    return value


def expand(payload):
    who, answers = payload["respondent"], payload["answers"]
    if not isinstance(who, str) or not who.strip() or payload["design"] != "within-domain-v1" or payload["sortType"] != "closed":
        raise ValueError("設計或識別碼無效")
    sessions = payload["sorts"]
    variants = payload["arm"].split("-")
    if (not isinstance(sessions, list) or len(sessions) != 2 or len(variants) != 2 or any(v not in LIVE.variants for v in variants)
            or variants[0][0] == variants[1][0] or variants[0][1:] == variants[1][1:]):
        raise ValueError("分派組不符")
    shared = {k: answers.get(k) for k in ("age", "gender", "education", "income")}
    shared.update(originalRespondent=who, att1=answers["att1"], att2=answers["att2"])
    shared["crt"] = sum(answers[f"crt{i}"] == key for i, key in enumerate(("5 pence", "5 minutes", "47 days"), 1))
    for trait, indices in TRAITS.items():
        values = [rating(answers[f"bf{abs(i)}"]) for i in indices]
        shared[trait] = sum(v if i > 0 else 6-v for i, v in zip(indices, values))

    people, rows = [], []
    for order, (variant, session) in enumerate(zip(variants, sessions), 1):
        domain = variant[0]
        if (session["variant"] != variant or session["domain"] != domain
                or type(session["order"]) is not int or session["order"] != order):
            raise ValueError("分類順序與分派組不符")
        shown, groups = session["cardsShown"], session["sort"]
        if not isinstance(shown, list) or not isinstance(groups, list):
            raise ValueError("分類或出示卡片格式不符")
        sorted_cards = [item["card"] for group in groups for item in group["cards"]]
        size = int(variant[1:])
        if (len(shown) != size or len(set(shown)) != size or len(sorted_cards) != size
                or set(sorted_cards) != set(shown) or not set(shown).issubset(cards(domain, LIVE))):
            raise ValueError("分類結果與出示卡片不符")
        duration, count = session["time"], session["categories"]
        if (type(duration) not in (float, int) or not math.isfinite(duration) or duration < 0
                or type(count) is not int or count != sum(bool(g["cards"]) for g in groups)):
            raise ValueError("分類時間或類別數無效")
        key = f"{who}#{domain}"
        feedback = {k: rating(session["feedback"][k]) for k in BASIC[2:]}
        people.append(dict(shared, **feedback, respondent=key, variant=variant, time=duration,
                           categories=count, domain=answers["domain"+domain]))
        ids = set()
        for group in groups:
            gid = group["categoryId"]
            if type(gid) is not int or gid < 0 or gid in ids or not isinstance(group["name"], str):
                raise ValueError("類別無效")
            ids.add(gid)
            for item in group["cards"]:
                rows.append([key, variant, item["card"], group["name"], gid, item["order"]])
    return who, people, rows


def payload_frames(items, skip_invalid=False):
    people, sorts, seen = [], [], set()
    skipped = duplicates = 0
    for item in items:
        try:
            who, pair, rows = expand(item)
        except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
            if not skip_invalid:
                raise
            skipped += 1
            continue
        if who in seen:
            duplicates += 1
            continue
        seen.add(who)
        people.extend(pair)
        sorts.extend(rows)
    if skipped:
        print(f"[警告] 略過 {skipped} 筆格式不符的資料", file=sys.stderr)
    frame = pd.DataFrame(people, columns=PERSON)
    frame.attrs.update(duplicates=duplicates, skipped=skipped)
    return frame, pd.DataFrame(sorts, columns=SORT)


def api_url():
    """API 網址：優先用環境變數，否則讀網站設定 docs/config.js 的 apiUrl。"""
    if os.environ.get("CARDSORT_API_URL"):
        return os.environ["CARDSORT_API_URL"].strip()
    config = ROOT.parent / "docs" / "config.js"
    match = re.search(r"apiUrl\s*:\s*['\"]([^'\"]*)['\"]", config.read_text(encoding="utf-8")) if config.exists() else None
    return match.group(1).strip() if match else ""


def load(source, path=None):
    if source == "paper":
        frames = [pd.read_csv(REF / f"{name}.csv", index_col=0) for name in ("respondents", "results")]
        # 論文的受試者流水號只在各情境內唯一。
        for frame in frames:
            frame["respondent"] = frame.variant + "/" + frame.respondent.astype(str)
        return frames
    if source == "api":
        url = api_url()
        if not url:
            raise ValueError("尚未設定 API 網址（docs/config.js 的 apiUrl 或環境變數 CARDSORT_API_URL）")
        try:
            # 公開匯出端點不需金鑰（後端已去除自由文字與瀏覽器資訊）
            response = requests.get(url, params={"action": "export"}, timeout=(10, 120))
            response.raise_for_status()
            data = response.json()
        except requests.RequestException:
            raise ValueError("匯出連線失敗，請確認端點與權限") from None
        if not isinstance(data, dict) or data.get("ok") is not True:
            raise ValueError("API 未成功匯出")
    else:
        data = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    if isinstance(data, dict):
        data = data["submissions"] if "submissions" in data else [data.get("payload", data)]
    return payload_frames(data, skip_invalid=True)


def screen(people, sorts, exclude_attention=False, design=None):
    design = design or (LIVE if "originalRespondent" in people else PAPER)
    column = "originalRespondent" if design == LIVE else "respondent"
    unique = people.drop_duplicates(column)
    passed = unique.att1.eq("Salad") & unique.att2.astype(str).eq("30")
    included = unique.loc[passed, column] if exclude_attention else unique[column]
    kept = people[people[column].isin(included)].drop_duplicates("respondent")
    duplicates = people.attrs.get("duplicates", 0)
    meta = dict(received=len(unique)+duplicates, duplicates=duplicates, skipped=people.attrs.get("skipped", 0),
                participants=len(included), attentionFailed=int((~passed).sum()), excluded=len(unique)-len(included),
                excludeAttention=bool(exclude_attention), n=kept.variant.value_counts().reindex(design.variants, fill_value=0).to_dict())
    return kept.reset_index(drop=True), sorts[sorts.respondent.isin(kept.respondent)].copy(), meta
