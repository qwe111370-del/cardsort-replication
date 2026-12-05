import json
import subprocess
import sys

import numpy as np
import pandas as pd
import pytest

from cardsort_analysis.data import REF, ROOT, VARIANTS, cards, load, payload_frames, screen
from cardsort_analysis.pipeline import analyze
from cardsort_analysis.statistics import theme_stats
from cardsort_analysis.structure import UPPER, bmm, contributions, similarity, square
from run_analysis import write_report


def payload(who, v="E30", passed=True):
    names = cards(v[0])[:int(v[1:])]
    answers = dict(crt1="5 pence", crt2="100 minutes", crt3="47 days", att1="Salad" if passed else "Pizza",
                   att2="30", labelClarity=3, sortDifficulty=4, concentration=5, timeAmount=3, cardQuantity=3,
                   note="PRIVATE_NOTE")
    answers.update({f"bf{i}": 2 for i in range(1, 16)})
    return {"respondent": who, "variant": v, "answers": answers, "scores": {"att1Pass": True}, "time": 123,
            "cardsShown": names, "sort": [{"categoryId": i, "name": "PRIVATE_LABEL",
            "cards": [{"card": name, "order": j} for j, name in enumerate(names) if j%2==i]} for i in range(2)]}


def test_payload_scoring_and_exclusion():
    items = [payload("id1"), payload("id2", passed=False), payload("id3")]
    items[2]["answers"]["att2"] = "12"
    people, rows = payload_frames(items)
    assert len(rows) == 90 and people.crt.tolist() == [2]*3
    assert people.loc[0,["bfExtra","bfAgree","bfConsc","bfNegEmo","bfOpenMind"]].tolist() == [8,8,10,8,8]
    assert rows.iloc[1].order == 2
    # 預設依論文原作全數納入，只回報未通過人數
    kept, sorts, meta = screen(people, rows)
    assert meta == {"received":3,"excluded":0,"duplicates":0,"attentionFailed":2,"excludeAttention":False}
    assert kept.respondent.tolist() == ["id1","id2","id3"]
    valid, sorts, meta = screen(people, rows, exclude_attention=True)
    assert meta["excluded"] == 2
    assert valid.respondent.tolist() == ["id1"] and set(sorts.respondent) == {"id1"}


def test_duplicates_and_file_envelopes(tmp_path):
    first, retry = payload("same"), payload("same","B50")
    for data in ([first,retry], {"ok":True,"submissions":[first,retry]}, first, {"payload":first}):
        path = tmp_path/"input.json"
        path.write_text(json.dumps(data))
        people, sorts, meta = screen(*load("file", path))
        assert len(people) == 1 and len(sorts) == 30 and set(sorts.variant) == {"E30"}
        assert meta["duplicates"] == int(isinstance(data,list) or "submissions" in data)


@pytest.mark.parametrize("count", [0,1,3])
def test_sparse_and_private(tmp_path, count):
    items = [payload(f"PRIVATE_ID_{v}_{i}",v) for v in VARIANTS for i in range(count)]
    result = analyze(payload_frames(items), "file", True, tmp_path/"uncoded.csv")
    assert result["meta"]["n"] == dict.fromkeys(VARIANTS,count)
    assert result["rq1"]["B"]["required"] == 4 and result["rq2"]["B30"]["required"] == 4
    assert result["rq4"]["E50"]["required"] == 4 and result["rq3"]["B50"]["bfAgree"]["required"] == 4
    assert len(result["matrices"]["E30"]["similarity"]) == 50
    if count < 2:
        assert result["matrices"]["E30"]["similarity"][1][0] is None
        assert result["themes"]["E30"]["count"] is None
    assert result["uncodedLabels"] == (1 if count else 0)
    assert not any(token in json.dumps(result,allow_nan=False).lower() for token in ["private","respondent","interactions"])


def test_reviewed_theme_counts_people_once(tmp_path):
    _, rows = payload_frames([payload("one"),payload("two")])
    manual = tmp_path/"coding.csv"
    manual.write_text("label,theme\nprivate label,Approved\n")
    result, pending = theme_stats(rows, tmp_path/"pending.csv", manual)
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
    assert len(people) == 1 and len(sorts) == 30


def test_publish_only_changes(tmp_path):
    dest = tmp_path / "results.json"
    write_report(dest, {"meta": {"generatedAt": "first"}, "value": 1})
    write_report(dest, {"meta": {"generatedAt": "second"}, "value": 1})
    assert json.loads(dest.read_text())["meta"]["generatedAt"] == "first"
    write_report(dest, {"meta": {"generatedAt": "third"}, "value": 2})
    assert json.loads(dest.read_text())["meta"]["generatedAt"] == "third"


def test_reject_incomplete_sort():
    data = payload("incomplete")
    data["sort"][0]["cards"].pop()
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
        np.testing.assert_allclose(pd.read_csv(REF/"matrices"/f"similarity{v}.csv",index_col=0).values[UPPER],vector)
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
