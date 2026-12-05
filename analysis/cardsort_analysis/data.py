"""資料讀取、去重與注意力篩選。"""
import json
import os
import sys
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "reference"
VARIANTS = ("E50", "E30", "B50", "B30")
BASIC = ("time", "categories", "labelClarity", "sortDifficulty", "concentration", "timeAmount", "cardQuantity")
TRAITS = {"bfExtra": (-1, 6, 11), "bfAgree": (2, -7, 12), "bfConsc": (-3, -8, 13),
          "bfNegEmo": (4, 9, -14), "bfOpenMind": (5, -10, 15)}
PERSON = ["respondent", "variant", *BASIC, "age", "gender", "education", "income", "domain", "crt", *TRAITS, "att1", "att2"]
SORT = ["respondent", "variant", "card", "category", "categoryId", "order"]


def cards(domain):
    return pd.read_csv(REF / "cards" / f"cards{domain}.csv").title.tolist()


def payload_frames(items):
    people, sorts, seen = [], [], set()
    catalogs = {d: set(cards(d)) for d in "EB"}
    for p in items:
        who = p["respondent"]
        if who in seen:
            people.append({"respondent": who})
            continue
        variant, a = p["variant"], p["answers"]
        if variant not in VARIANTS or not who:
            raise ValueError("情境或識別碼無效")
        row = {k: a.get(k) for k in PERSON}
        row.update(respondent=who, variant=variant, time=p["time"], categories=len(p["sort"]))
        row["crt"] = sum(a[f"crt{i}"] == key for i, key in enumerate(("5 pence", "5 minutes", "47 days"), 1))
        for trait, indices in TRAITS.items():
            values = [int(a[f"bf{abs(i)}"]) for i in indices]
            row[trait] = sum(v if i > 0 else 6-v for i, v in zip(indices, values))
        people.append(row)
        seen.add(who)
        sorted_cards = [item["card"] for group in p["sort"] for item in group["cards"]]
        shown = set(p["cardsShown"])
        if (len(sorted_cards) != int(variant[1:]) or len(shown) != len(sorted_cards)
                or set(sorted_cards) != shown or not shown <= catalogs[variant[0]]):
            raise ValueError("分類結果與情境或出示卡片不符")
        for group in p["sort"]:
            for item in group["cards"]:
                sorts.append([who, variant, item["card"], group["name"], group["categoryId"], item["order"]])
    return pd.DataFrame(people, columns=PERSON), pd.DataFrame(sorts, columns=SORT)


def load(source, path=None):
    if source == "paper":
        frames = [pd.read_csv(REF / f"{name}.csv", index_col=0) for name in ("respondents", "results")]
        # 論文的受試者流水號只在各情境內唯一。
        for frame in frames:
            frame["respondent"] = frame.variant + "/" + frame.respondent.astype(str)
        return frames
    if source == "api":
        try:
            response = requests.get(os.environ["CARDSORT_API_URL"], params={
                "action": "export", "key": os.environ["CARDSORT_EXPORT_KEY"]}, timeout=(10, 120))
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
    # 自動排程不可因單筆格式錯誤而整體中止：逐筆檢查，略過不合格者並記錄筆數
    good, skipped = [], 0
    for item in data:
        try:
            payload_frames([item])
            good.append(item)
        except (ValueError, KeyError, TypeError, AttributeError):
            skipped += 1
    if skipped:
        print(f"[警告] 略過 {skipped} 筆格式不符的資料", file=sys.stderr)
    return payload_frames(good)


def screen(people, sorts):
    unique = people.drop_duplicates("respondent")
    valid = unique[unique.att1.eq("Salad") & unique.att2.astype(str).eq("30")]
    return (valid.reset_index(drop=True), sorts[sorts.respondent.isin(valid.respondent)].copy(),
            {"received": len(people), "duplicates": len(people)-len(unique), "excluded": len(unique)-len(valid)})
