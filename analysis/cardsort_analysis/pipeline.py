"""跨來源共用分析；輸出限制為群體統計與固定卡名。"""
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from tqdm import tqdm

from .data import REF, ROOT, TRAITS, LIVE, PAPER, cards, screen
from .statistics import basic_stats, insufficient, theme_stats
from .structure import ami, bmm, clusters, contributions, correlation, mantel, similarity, square

MIN_N = 4
SEED = 2026


def average(values):
    valid = [x for x in values if x is not None]
    return float(np.mean(valid)) if valid else None


def sample_curves(parts, targets, is_subset, repetitions, rng, bar):
    n = len(parts)
    if n < MIN_N:
        return insufficient(MIN_N)
    samples = {key: [[] for _ in range(n-1)] for key in targets}
    for _ in range(repetitions):
        cumulative = parts[rng.permutation(n)].cumsum(axis=0)
        for i, counts in enumerate(cumulative[1:]):
            vector = similarity(counts)
            labels = clusters(vector, 14) if i+2 < n else targets["within"][1]
            for key, (reference, reference_labels) in targets.items():
                samples[key][i].append((correlation(vector, reference), ami(labels, reference_labels)))
            bar.update()
    result = {}
    for key, series in samples.items():
        curve = [{"n": i, "r": average(row[0] for row in draws),
                  "ami": average(row[1] for row in draws)} for i, draws in enumerate(series, 2)]
        result[key] = {"curve": curve}
        for metric, threshold in (("r", .9), ("ami", .7)):
            result[key][metric+"N"] = next((p["n"] for p in curve
                                            if p[metric] is not None and p[metric] >= threshold), None)
    if is_subset and "between" not in result:
        result["between"] = insufficient(MIN_N)
    return result


def halves(people, parts, repeats, rng):
    output = {}
    for field in [*TRAITS, "crt"]:
        scores = people[field].dropna().sort_values(kind="stable")
        n = len(scores)
        if n < MIN_N:
            output[field] = insufficient(MIN_N)
            continue
        def split(indices):
            groups = np.array_split(indices, [n//2])
            return correlation(*(similarity(parts[g].sum(axis=0)) for g in groups))
        order = scores.index.to_numpy(dtype=int)
        output[field] = {"r": split(order), "randomMean": average(split(rng.permutation(order)) for _ in range(repeats)),
                         "lowN": n//2, "highN": n-n//2}
    return output


def analyze(frames, source, quick=False, uncoded=ROOT / "output/uncoded_labels.csv", exclude_attention=False):
    design = PAPER if source == "paper" else LIVE
    roles = design.roles
    people, sorts, meta = screen(*frames, design=design, exclude_attention=exclude_attention)
    repeats, permutations = (1, 1) if quick else (20, 999)
    rng = np.random.default_rng(SEED)
    groups, parts, vectors, matrices, clusterings = {}, {}, {}, {}, {}
    for v in design.variants:
        names = cards(v[0], design)
        group = people[people.variant.eq(v)].reset_index(drop=True)
        groups[v] = group
        parts[v] = contributions(group, sorts[sorts.variant.eq(v)], names)
        counts = parts[v].sum(axis=0)
        vector = vectors[v] = similarity(counts)
        order = bmm(vector)
        matrices[v] = {"cards": [names[i] for i in order],
                       "similarity": square(vector)[np.ix_(order, order)].round(1).tolist(),
                       "unseenPairs": int((counts[1] == 0).sum())}
        if len(group) < 2:
            matrices[v] = {**insufficient(2), "cards": names, "similarity": [[None]*len(names) for _ in names]}
        if len(group) >= MIN_N:
            clusterings[v] = clusters(vector, 14)
    ns = meta["n"]
    total = sum((n-1)*repeats for n in ns.values() if n >= MIN_N)
    total += sum(permutations for d in "EB" if min(ns[v] for v in roles[d].values()) >= MIN_N)
    rq1, rq2, rq3, rq4 = {}, {}, {}, {}
    with tqdm(total=total, desc="Total", mininterval=2) as bar:
        for domain in "EB":
            a, b = roles[domain]["full"], roles[domain]["subset"]
            if min(ns[a], ns[b]) < MIN_N:
                rq1[domain] = insufficient(MIN_N)
                continue
            bar.set_description("Total / Mantel "+domain)
            r, p = mantel(vectors[a], vectors[b], rng, permutations, bar)
            labels = [clusters(vectors[k], len(cards(domain, design))-1) for k in (a, b)]
            rq1[domain] = {"r": r, "p": p, "ami": ami(*labels),
                           "k": [len(set(x)) if x is not None else None for x in labels]}
        for v in design.variants:
            bar.set_description("Total / bootstrap "+v)
            targets = {"within": (vectors[v], clusterings.get(v))}
            full = roles[v[0]]["full"]
            is_subset = v == roles[v[0]]["subset"]
            if is_subset and ns[full] >= MIN_N:
                targets["between"] = vectors[full], clusterings[full]
            rq2[v] = sample_curves(parts[v], targets, is_subset, repeats, rng, bar)
            splits = halves(groups[v], parts[v], repeats, rng)
            rq4[v] = splits.pop("crt")
            rq3[v] = splits
    themes, pending = theme_stats(sorts, uncoded, design=design)
    for v in design.variants:
        if ns[v] < 2:
            themes[v] = {**insufficient(2), "count": None, "top": []}
    basic = basic_stats(people, design)
    comparison = []
    def compare(scope, metric, paper, value, paper_variant=None, current_variant=None):
        comparison.append(dict(scope=scope, metric=metric, paper=paper, current=value,
                               paperVariant=paper_variant, currentVariant=current_variant))
    for domain, r, score in [("E", .93, .71), ("B", .78, .49)]:
        compare(domain, "r", r, rq1[domain].get("r"))
        compare(domain, "ami", score, rq1[domain].get("ami"))
    benchmarks = {"E": {"full": (633, 39, 5), "subset": (543, 59, 15)},
                  "B": {"full": (748.5, 93, 14), "subset": (539.5, 91, 25)}}
    for domain, domain_roles in roles.items():
        for role, v in domain_roles.items():
            time, count, threshold = benchmarks[domain][role]
            scope = f"{domain}-{role}"
            variants = PAPER.roles[domain][role], v
            compare(scope, "time", time, basic[domain]["time"].get(role), *variants)
            compare(scope, "themes", count, themes[v]["count"], *variants)
            compare(scope, "withinR90", threshold, rq2[v].get("within", {}).get("rN"), *variants)
    meta.update(dataSource="paper-demo" if source == "paper" else source, design=design.name, variants=design.variants,
                variantTitles=design.titles, roles=roles, quick=quick,
                generatedAt=datetime.now(timezone.utc).isoformat(), permutations=permutations,
                resamples=repeats, seed=SEED, minimumN=MIN_N)
    report = dict(meta=meta, matrices=matrices, rq1=rq1, rq2=rq2, rq3=rq3, rq4=rq4, basic=basic,
                  themes=themes, uncodedLabels=pending, comparison=comparison)
    if source == "paper":
        audit = {}
        for d in "EB":
            size = len(cards(d, design))
            upper = np.triu_indices(size, 1)
            full, subset = [pd.read_csv(REF / "matrices" / f"similarity{v}.csv", index_col=0).values[upper]
                            for v in roles[d].values()]
            audit[d] = {"pearson": float(np.corrcoef(full, subset)[0, 1]), "spearman": correlation(full, subset),
                        "ami": ami(clusters(full, size-1), clusters(subset, size-1))}
        report["publishedMatrixCheck"] = audit
    return report
