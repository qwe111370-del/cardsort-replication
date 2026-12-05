import json
import subprocess
import sys

import numpy as np
import pandas as pd
import pytest

from cardsort_analysis.data import REF, ROOT, LIVE, cards, load, payload_frames, screen
from cardsort_analysis.pipeline import analyze
from cardsort_analysis.statistics import theme_stats
from cardsort_analysis.structure import bmm, contributions, similarity, square
from run_analysis import write_report


ARMS = ("E30-B18", "B18-E30", "E18-B30", "B30-E18")


def payload(who, arm=ARMS[0], passed=True, seed=0):
    rng = np.random.default_rng(seed)
    answers = dict(crt1="5 pence", crt2="100 minutes", crt3="47 days", att1="Salad" if passed else "Pizza",
                   att2="30", domainE="weekly", domainB="monthly", note="PRIVATE_NOTE")
    answers.update({f"bf{i}": 2 for i in range(1, 16)})
    sessions = []
    for order, v in enumerate(arm.split("-"), 1):
        catalog = cards(v[0], LIVE)
        names = rng.choice(catalog, size=int(v[1:]), replace=False).tolist()
        groups = []
        assignments = {name: (catalog.index(name)%4 if rng.random() < .7 else int(rng.integers(4)))
                       for name in names}
        for i in range(4):
            selected = [name for name in names if assignments[name] == i]
            if selected:
                groups.append({"categoryId": i+1, "name": "PRIVATE_LABEL", "key": f"group{i}",
                               "cards": [{"card": name, "order": j} for j, name in enumerate(selected, 1)]})
        sessions.append(dict(order=order, variant=v, domain=v[0], time=120+order, categories=len(groups),
                             cardsShown=names, sort=groups, interactions=[],
                             feedback=dict(labelClarity=order, sortDifficulty=4, concentration=5, timeAmount=3, cardQuantity=3)))
    return dict(respondent=who, design="within-domain-v1", sortType="closed", arm=arm, sorts=sessions,
                participantNo="", collector="other", assignMethod="local", locale="zh-TW", materialsVersion="zh-TW-closed-4",
                startedAt="2026-12-05T10:00:00Z", totalTime=300, pageTimes={}, kiosk=False, answers=answers)


def balanced_sample():
    labels = {"E": [("home","居家家電"), ("kitchen","廚房家電"), ("computer","電腦與周邊"), ("mobile","手機與行動裝置")],
              "B": [("accounts","帳戶與支付"), ("savings","儲蓄與投資"), ("borrowing","貸款與信用"), ("insurance","保險與退休")]}
    items = [payload(f"PRIVATE_ID_{i}", arm=ARMS[i%4], seed=i) for i in range(12)]
    for item in items:
        for session in item["sorts"]:
            for group in session["sort"]:
                group["key"], group["name"] = labels[session["domain"]][group["categoryId"]-1]
    return items


def test_payload_scoring_and_exclusion():
    items = [payload("id1"), payload("id2", passed=False), payload("id3")]
    items[2]["answers"]["att2"] = "12"
    people, rows = payload_frames(items)
    assert len(rows) == 144 and people.crt.tolist() == [2]*6
    assert people.loc[0,["bfExtra","bfAgree","bfConsc","bfNegEmo","bfOpenMind"]].tolist() == [8,8,10,8,8]
    assert rows.iloc[1].order == 2
    assert people.domain.tolist() == ["weekly","monthly"]*3
    assert people.labelClarity.tolist() == [1,2]*3 and people.time.tolist() == [121,122]*3
    kept, sorts, meta = screen(people, rows)
    assert meta == dict(received=3, participants=3, excluded=0, duplicates=0, skipped=0, attentionFailed=2,
                        excludeAttention=False, n=dict(E30=3,E18=0,B30=0,B18=3))
    assert kept.originalRespondent.tolist() == ["id1","id1","id2","id2","id3","id3"]
    valid, sorts, meta = screen(people, rows, exclude_attention=True)
    assert meta["excluded"] == 2 and meta["participants"] == 1
    assert valid.respondent.tolist() == ["id1#E","id1#B"] and set(sorts.respondent) == set(valid.respondent)


def test_duplicates_and_file_envelopes(tmp_path):
    first, retry = payload("same"), payload("same", ARMS[-1])
    for data in ([first,retry], {"ok":True,"submissions":[first,retry]}, first, {"payload":first}):
        path = tmp_path/"input.json"
        path.write_text(json.dumps(data))
        people, sorts, meta = screen(*load("file", path))
        assert len(people) == 2 and len(sorts) == 48 and set(sorts.variant) == {"E30","B18"}
        assert meta["duplicates"] == int(isinstance(data,list) or "submissions" in data)


@pytest.mark.parametrize("count", [0,1,3])
def test_sparse_and_private(tmp_path, count):
    items = [payload(f"PRIVATE_ID_{arm}_{i}",arm) for arm in ARMS[::2] for i in range(count)]
    result = analyze(payload_frames(items), "file", True, tmp_path/"uncoded.csv")
    assert result["meta"]["n"] == dict.fromkeys(LIVE.variants,count)
    assert result["rq1"]["B"]["required"] == 4 and result["rq2"]["B18"]["required"] == 4
    assert result["rq4"]["E30"]["required"] == 4 and result["rq3"]["B30"]["bfAgree"]["required"] == 4
    assert len(result["matrices"]["E18"]["similarity"]) == 30
    if count < 2:
        assert result["matrices"]["E18"]["similarity"][1][0] is None
        assert result["themes"]["E18"]["count"] is None
    assert result["uncodedLabels"] == (1 if count else 0)
    assert not any(token in json.dumps(result,allow_nan=False).lower() for token in ["private","respondent","interactions"])


@pytest.mark.parametrize("field,value", [("variant","E18"), ("domain","E"), ("order",1),
                                        ("time",-1), ("categories",0), ("cardsShown",[])])
def test_bad_second_sort_is_atomic(tmp_path, field, value):
    invalid = payload("paired")
    invalid["sorts"][1][field] = value
    path = tmp_path/"export.json"
    path.write_text(json.dumps([invalid, payload("paired")]))
    people, rows, meta = screen(*load("file",path))
    assert meta["skipped"] == 1 and meta["duplicates"] == 0
    assert len(people) == 2 and len(rows) == 48


def test_legacy_submission_is_skipped(tmp_path):
    legacy = payload("old", ARMS[-1])
    legacy["arm"] = "B35-E20"
    for session, variant in zip(legacy["sorts"], legacy["arm"].split("-")):
        session["variant"] = variant
    path = tmp_path/"export.json"
    path.write_text(json.dumps([legacy, payload("current")]))
    people, rows, meta = screen(*load("file", path))
    assert meta["skipped"] == 1 and meta["participants"] == 1
    assert set(people.originalRespondent) == {"current"}
    assert set(rows.variant) == {"E30", "B18"}


def test_balanced_export(tmp_path, capsys):
    items = balanced_sample()
    invalid = payload("invalid")
    invalid["sorts"][1]["feedback"]["labelClarity"] = 0
    path = tmp_path/"export.json"
    path.write_text(json.dumps({"ok": True, "submissions": items+[invalid]}))
    report = analyze(load("file",path), "file", True, tmp_path/"uncoded.csv")
    assert "略過 1 筆" in capsys.readouterr().err
    meta = report["meta"]
    assert meta["participants"] == 12 and meta["n"] == dict.fromkeys(LIVE.variants,6)
    assert meta["skipped"] == 1 and meta["variants"] == ["E30","E18","B30","B18"]
    assert meta["design"] == "within-domain-30-18" and meta["variantTitles"]["B18"] == "銀行 · 子集 18 張"
    for v in meta["variants"]:
        assert np.shape(report["matrices"][v]["similarity"]) == (30,30)
    for domain in "EB":
        assert np.isfinite(report["rq1"][domain]["r"])
        for role, old_size in (("full",50),("subset",30)):
            v = meta["roles"][domain][role]
            row = next(x for x in report["comparison"] if x["scope"] == f"{domain}-{role}" and x["metric"] == "time")
            assert (row["paperVariant"], row["currentVariant"]) == (f"{domain}{old_size}", v)
            assert row["current"] == report["basic"][domain]["time"][role]
    assert report["comparison"][4]["paper"] == 633
    assert report["uncodedLabels"] == 0 and report["themes"]["E30"]["count"] == 4


def test_reviewed_theme_counts_people_once(tmp_path):
    _, rows = payload_frames([payload("one"),payload("two")])
    manual = tmp_path/"coding.csv"
    manual.write_text("label,theme\nprivate label,Approved\n")
    result, pending = theme_stats(rows, tmp_path/"pending.csv", manual, design=LIVE)
    assert pending == 0 and result["E30"]["top"] == [{"theme":"Approved","people":2}]


def test_export_contract(monkeypatch):
    class Reply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"ok": True, "submissions": [payload("api-id")]}

    def fetch(url, params, timeout):
        assert url == "https://example.invalid/export"
        assert params == {"action": "export"}  # 公開匯出不需金鑰
        return Reply()

    monkeypatch.setenv("CARDSORT_API_URL", "https://example.invalid/export")
    monkeypatch.setattr("cardsort_analysis.data.requests.get", fetch)
    people, sorts = load("api")
    assert len(people) == 2 and len(sorts) == 48


def test_publish_only_changes(tmp_path):
    dest = tmp_path / "results.json"
    write_report(dest, {"meta": {"generatedAt": "first"}, "value": 1})
    write_report(dest, {"meta": {"generatedAt": "second"}, "value": 1})
    assert json.loads(dest.read_text())["meta"]["generatedAt"] == "first"
    write_report(dest, {"meta": {"generatedAt": "third"}, "value": 2})
    assert json.loads(dest.read_text())["meta"]["generatedAt"] == "third"


def test_reject_incomplete_sort():
    data = payload("incomplete")
    data["sorts"][1]["sort"][0]["cards"].pop()
    with pytest.raises(ValueError, match="出示卡片"):
        payload_frames([data])


@pytest.mark.parametrize("domain,expected", [("E",.93),("B",.78)])
def test_published_correlations_from_sorts(domain, expected):
    people, rows = load("paper")
    vectors = []
    for v in (domain+"50",domain+"30"):
        names = cards(domain)
        counts = contributions(people[people.variant==v], rows[rows.variant==v], names).sum(axis=0)
        vector = similarity(counts)
        for i,kind in enumerate(["paired","seen"]):
            reference = pd.read_csv(REF/"matrices"/f"{kind}{v}.csv",index_col=0)
            np.testing.assert_array_equal(square(counts[i]),reference.values)
        np.testing.assert_allclose(pd.read_csv(REF/"matrices"/f"similarity{v}.csv",index_col=0).values[np.triu_indices(len(names),1)],vector)
        reference_order = pd.read_csv(REF/"matrices"/f"C-similarity{v}.csv",index_col=0).columns.tolist()
        assert [names[i] for i in bmm(vector)] == reference_order
        vectors.append(vector)
    assert np.corrcoef(*vectors)[0,1] == pytest.approx(expected,abs=.02)


def test_cli_paper(tmp_path):
    dest = tmp_path/"report.json"
    subprocess.run([sys.executable,str(ROOT/"run_analysis.py"),"--source","paper","--quick","--out",str(dest),
                    "--uncoded-out",str(tmp_path/"uncoded.csv")],check=True)
    report = json.loads(dest.read_text("utf8"))
    assert report["meta"]["dataSource"] == "paper-demo"
    assert report["meta"]["n"] == {"E50":40,"E30":40,"B50":40,"B30":40}
    for d,published in [("E",.932833),("B",.782868)]:
        assert report["publishedMatrixCheck"][d]["pearson"] == pytest.approx(published,abs=.02)
        # 與原作 skbio mantel（Pearson）輸出一致
        assert report["rq1"][d]["r"] == pytest.approx(published,abs=.0005)
    assert report["rq2"]["E50"]["within"]["curve"][-1]["r"] == pytest.approx(1)
    assert report["rq2"]["B30"]["between"]["curve"][-1]["r"] == pytest.approx(report["rq1"]["B"]["r"])


def test_chinese_labels_use_domain_dictionary(tmp_path):
    from cardsort_analysis.statistics import normalize
    assert normalize("居家 用品類") == normalize("居家用品") == "居家用品"
    rows = pd.DataFrame({"respondent": ["a", "b", "c"], "categoryId": [1, 1, 1],
                         "variant": ["E30", "E50", "B30"], "category": ["廚房類", "廚房 相關", "其他"]})
    result, pending = theme_stats(rows, tmp_path/"pending.csv")
    assert pending == 0
    assert result["E30"]["top"] == [{"theme": "Kitchen", "people": 1}]
    assert result["E50"]["top"] == [{"theme": "Kitchen", "people": 1}]
    assert result["B30"]["top"] == [{"theme": "Others", "people": 1}]
