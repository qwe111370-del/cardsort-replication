"""從指定來源產生可公開的彙總 JSON。"""
import argparse
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

# 小型矩陣採單執行緒，避免線性代數平行化的額外開銷。
for variable in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[variable] = "1"

from cardsort_analysis.data import ROOT, load
from cardsort_analysis.pipeline import analyze


def write_report(path, report):
    # 若只有計算時間改變，保留上次發布版本，避免排程產生空洞更新。
    if path.is_file():
        try:
            previous = json.loads(path.read_text(encoding="utf8"))
            previous["meta"]["generatedAt"] = report["meta"]["generatedAt"]
            if previous == report:
                return
        except (ValueError, KeyError, TypeError):
            pass
    data = json.dumps(report, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf8") as handle:
        handle.write(data+"\n")
    os.replace(handle.name, path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", choices=("api", "file", "paper"), required=True)
    parser.add_argument("--file", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT.parent / "docs/results/results.json")
    parser.add_argument("--quick", action="store_true")
    parser.add_argument("--exclude-attention", action="store_true",
                        help="敏感度分析：排除注意力檢查未通過者（論文主分析未排除）")
    parser.add_argument("--uncoded-out", type=Path, default=ROOT / "output/uncoded_labels.csv")
    args = parser.parse_args()
    if args.source == "file" and args.file is None:
        parser.error("--source file 需要 --file")
    report = analyze(load(args.source, args.file), args.source, args.quick, args.uncoded_out,
                     exclude_attention=args.exclude_attention)
    write_report(args.out, report)
    print(json.dumps({"meta": report["meta"], "rq1": report["rq1"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
