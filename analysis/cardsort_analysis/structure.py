"""矩陣、BMM 與分群的演算法依 Kuric 等人 paper_utils.py（CC BY-NC 4.0）重新實作。"""
import numpy as np
from kneed import KneeLocator
from sklearn.cluster import KMeans
from sklearn.manifold import MDS
from sklearn.metrics import adjusted_mutual_info_score

from scipy.spatial.distance import squareform


def contributions(people, sorts, names):
    ids = {who: i for i, who in enumerate(people.respondent)}
    positions = {name: i for i, name in enumerate(names)}
    membership = np.full((len(ids), len(names)), -1)
    for row in sorts.itertuples():
        p, c = ids[row.respondent], positions[row.card]
        if membership[p, c] != -1:
            raise ValueError("同一張卡出現兩次")
        membership[p, c] = int(row.categoryId)
    left, right = (membership[:, col] for col in np.triu_indices(len(names), 1))
    seen = (left >= 0) & (right >= 0)
    return np.stack([seen & (left == right), seen], axis=1)


def similarity(counts):
    paired, seen = counts
    return np.divide(paired, seen, out=np.zeros_like(seen, dtype=float), where=seen > 0) * 100


def square(vector):
    return squareform(vector)


def bmm(vector):
    weights = square(vector)
    groups = [[i] for i in range(len(weights))]
    while len(groups) > 1:
        np.fill_diagonal(weights, -1)
        i, j = np.unravel_index(weights.argmax(), weights.shape)
        groups[i].extend(groups.pop(j))
        merged = np.maximum(weights[i], weights[j])
        weights[i, :] = weights[:, i] = merged
        weights = np.delete(np.delete(weights, j, axis=0), j, axis=1)
    return groups[0]


def clusters(vector, stop):
    if np.ptp(vector) == 0:
        return None
    distances = 100 - square(vector)
    # 與論文套件版本、初始化及距離矩陣一致。
    embedding = MDS(n_components=3, dissimilarity="precomputed", random_state=2,
                    n_init=4, normalized_stress=False).fit_transform(distances)
    ks = range(2, stop)
    fits = [KMeans(n_clusters=k, n_init=1, random_state=0).fit(embedding) for k in ks]
    elbow = KneeLocator(ks, [fit.inertia_ for fit in fits], curve="convex", direction="decreasing").elbow
    return None if elbow is None else fits[int(elbow)-2].labels_


def ami(first, second):
    if first is not None and second is not None:
        return float(adjusted_mutual_info_score(first, second))


def unit_scores(vector):
    # 論文以 scikit-bio mantel() 預設值計算，即 Pearson 相關（見原作 3_statistical-tests.ipynb）
    values = np.asarray(vector, dtype=float) - np.mean(vector)
    norm = np.linalg.norm(values)
    return values / norm if norm else None


def correlation(first, second):
    a, b = unit_scores(first), unit_scores(second)
    return None if a is None or b is None else float(np.clip(a @ b, -1, 1))


def mantel(first, second, rng, permutations, progress):
    a, b = unit_scores(first), unit_scores(second)
    if a is None or b is None:
        progress.update(permutations)
        return None, None
    observed = float(a @ b)
    ranked = square(b)
    upper = np.triu_indices(len(ranked), 1)
    extreme = 0
    for _ in range(permutations):
        perm = rng.permutation(len(ranked))
        sample = ranked[perm[upper[0]], perm[upper[1]]]
        extreme += abs(a @ sample) >= abs(observed)-1e-14
        progress.update()
    return observed, float((extreme+1)/(permutations+1))
