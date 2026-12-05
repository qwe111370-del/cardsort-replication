"""基本差異、詞形正規化與主題統計。"""
import re
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import mannwhitneyu

from .data import BASIC, REF, ROOT, VARIANTS


def insufficient(n):
    return {"status": "insufficient", "required": n}


def basic_stats(people):
    output = {}
    for domain in "EB":
        rows = {}
        for field in BASIC:
            samples = [pd.to_numeric(people.loc[people.variant.eq(domain+k), field]).dropna()
                       for k in ("50", "30")]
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


def normalize(label):
    words = re.findall(r"[^\W_]+", str(label).casefold())
    def stem(word):
        if len(word) > 4 and word.endswith("ies"):
            return word[:-3]+"y"
        if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
            return word[:-1]
        return word
    return " ".join(map(stem, words))


def theme_stats(sorts, output, coding=None):
    reference = pd.read_csv(REF / "results.csv", usecols=["variant", "categoryEdited", "categoryStandardized"])
    dictionary = defaultdict(set)
    for row in reference.dropna().drop_duplicates().itertuples():
        dictionary[row.variant[0], normalize(row.categoryEdited)].add(row.categoryStandardized)
    manual = pd.read_csv(coding or ROOT / "theme_coding.csv").dropna()
    overrides = {normalize(row.label): row.theme for row in manual.itertuples()}
    pending = set()
    themes = {v: defaultdict(set) for v in VARIANTS}
    for row in sorts.drop_duplicates(["respondent", "categoryId"]).itertuples():
        label = normalize(getattr(row, "categoryEdited", row.category))
        theme = overrides.get(label) or getattr(row, "categoryStandardized", None)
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
