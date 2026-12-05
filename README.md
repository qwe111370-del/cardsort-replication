# 卡片分類復現實驗（認知人因 第 9 組）

線上復現 Kuric, Demcak & Krajcovic (2026)〈Card Sorting with Fewer Cards and the Same Mental Models? A Re-examination of an Established Practice〉，*International Journal of Human–Computer Interaction*，DOI [10.1080/10447318.2025.2603633](https://doi.org/10.1080/10447318.2025.2603633)。

| 頁面 | 網址 | 給誰用 |
|---|---|---|
| 實驗（受試者） | https://qwe111370-del.github.io/cardsort-replication/ | 受試者，免登入 |
| 收集人員中心 | https://qwe111370-del.github.io/cardsort-replication/collect.html | 組員：共用連結、QR code、即時進度 |
| 復現結果儀表板 | https://qwe111370-del.github.io/cardsort-replication/results.html | 所有人：論文 vs 本次復現 |

## 實驗設計（按論文原文）

- 2 × 2 受試者間設計：電商（E）／銀行（B）卡片集 × 完整 50 張／隨機子集 30 張，四組各 40 人，共 160 人；後端平衡分派。
- 流程：歡迎與知情同意 → 初始問卷（實驗主持人、人口統計、CRT 3 題、注意力檢查）→ 指導語 → 開放式卡片分類 → 最終問卷（5 題主觀感受、BFI-2-XS 15 題、注意力檢查、意見）。
- 卡片、題目、選項、歡迎詞與指導語逐字使用論文 repo 的英文原文；中文僅為可關閉的輔助翻譯，卡片本身只顯示英文。
- 「實驗主持人」欄位是本復現新增的行政欄位（冉云豪、連顥哲、曾孟薰、王浩宇），用來統計各組員收集的人數。

## 架構

```
受試者瀏覽器 ──(assign / submit)──▶ Google Apps Script ──▶ Google 試算表（原始資料，不公開）
                                          ▲
GitHub Actions（每小時）──(export + 金鑰)──┘──▶ Python 分析 ──▶ docs/results/results.json ──▶ 結果儀表板
```

- `docs/`：GitHub Pages 靜態網站（實驗、收集人員中心、結果儀表板）。
- `backend/`：Google Apps Script 後端與部署教學（`backend/README.md`）。
- `analysis/`：Python 分析管線（相似度矩陣、Mantel 檢定、MDS + k-means + AMI、組內／組間 bootstrap、Big-5／CRT 高低分組、主題分析）。`python analysis/run_analysis.py --source paper` 可用論文原始資料驗證程式。
- `tools/mock_server.py`：本機模擬後端，`python tools/mock_server.py` 後開 http://127.0.0.1:8765/ 。
- 公開的只有彙總結果；原始作答只存在研究者的 Google 試算表。

## 測試

```
node --test docs/tests-frontend/*.test.js
python tools/test_mock_server.py
python -m pytest analysis/tests -q
```

## 來源與授權

- 卡片清單、問卷原文、論文原始資料（`analysis/reference/`）與分析方法來自 [cardsort-research/card-sorting-design](https://github.com/cardsort-research/card-sorting-design)，© Kuric, Demcak & Krajcovic，依 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 使用；本專案為非商業的課程復現研究。分析程式依論文 `utils.py` 的演算法重新實作。
- QR code：[kazuhikoarase/qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4（MIT）。
- 本專案其餘程式碼為課程作業，非商業使用。
