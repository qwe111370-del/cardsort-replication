"""基本差異、詞形正規化與主題統計。"""
import re
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import mannwhitneyu

from .data import BASIC, REF, ROOT, PAPER


def insufficient(n):
    return {"status": "insufficient", "required": n}


def basic_stats(people, design):
    output = {}
    for domain in "EB":
        rows = {}
        for field in BASIC:
            samples = [pd.to_numeric(people.loc[people.variant.eq(v), field]).dropna()
                       for v in design.roles[domain].values()]
            a, b = map(len, samples)
            if min(a, b) < 2:
                rows[field] = insufficient(2)
                continue
            u, p = mannwhitneyu(*samples, alternative="two-sided")
            z = (u-a*b/2) / np.sqrt(a*b*(a+b+1)/12)
            rows[field] = dict(full=samples[0].median(), subset=samples[1].median(),
                               u=u, p=p, r=z/np.sqrt(a+b))
        output[domain] = rows
    return output


CJK = re.compile(r"[㐀-鿿]")
ZH_SUFFIX = ("相關", "類別", "類", "區")


def normalize(label):
    text = str(label).casefold()
    if CJK.search(text):
        # 中文類別名稱：去掉空白與標點，再去掉「類、相關」等不影響語意的字尾
        text = "".join(re.findall(r"[^\W_]+", text))
        for suffix in ZH_SUFFIX:
            if len(text) > len(suffix) + 1 and text.endswith(suffix):
                text = text[:-len(suffix)]
                break
        return text
    words = re.findall(r"[^\W_]+", text)
    def stem(word):
        if len(word) > 4 and word.endswith("ies"):
            return word[:-3]+"y"
        if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
            return word[:-1]
        return word
    return " ".join(map(stem, words))


def theme_stats(sorts, output, coding=None, design=PAPER):
    reference = pd.read_csv(REF / "results.csv", usecols=["variant", "categoryEdited", "categoryStandardized"])
    dictionary = defaultdict(set)
    for row in reference.dropna().drop_duplicates().itertuples():
        dictionary[row.variant[0], normalize(row.categoryEdited)].add(row.categoryStandardized)
    # 人工編碼表：theme_coding.csv（組員複核）優先於 theme_coding_zh.csv（中文同義詞預設表）；
    # 可選的 domain 欄（E／B）限定只用於該領域，留空則兩個領域通用
    overrides = {}
    for path in ([coding] if coding else [ROOT / "theme_coding_zh.csv", ROOT / "theme_coding.csv"]):
        manual = pd.read_csv(path, dtype=str, keep_default_na=False)
        for row in manual.itertuples():
            if row.label.strip() and row.theme.strip():
                overrides[getattr(row, "domain", "").strip().upper(), normalize(row.label)] = row.theme.strip()
    pending = set()
    themes = {v: defaultdict(set) for v in design.variants}
    for row in sorts.drop_duplicates(["respondent", "categoryId"]).itertuples():
        label = normalize(getattr(row, "categoryEdited", row.category))
        theme = (overrides.get((row.variant[0], label)) or overrides.get(("", label))
                 or getattr(row, "categoryStandardized", None))
        if pd.isna(theme):
            candidates = dictionary[row.variant[0], label]
            theme = next(iter(candidates)) if len(candidates) == 1 else None
        if theme:
            themes[row.variant][theme].add(row.respondent)
        else:
            pending.add(label)
    path = Path(output)
    path.parent.mkdir(parents=True, exist_ok=True)
    pd.DataFrame({"label": sorted(pending), "theme": [""]*len(pending)}).to_csv(path, index=False)
    result = {}
    for v, groups in themes.items():
        ranked = sorted(groups, key=lambda k: (-len(groups[k]), k))
        result[v] = {"count": len(groups), "top": [{"theme": k, "people": len(groups[k])} for k in ranked[:10]]}
    return result, len(pending)
