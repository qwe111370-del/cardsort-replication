# 卡片分類復現實驗

線上復現 Kuric, Demcak & Krajcovic (2026)〈Card Sorting with Fewer Cards and the Same Mental Models? A Re-examination of an Established Practice〉，*International Journal of Human–Computer Interaction*，DOI [10.1080/10447318.2025.2603633](https://doi.org/10.1080/10447318.2025.2603633)。

| 頁面 | 網址 | 給誰用 |
|---|---|---|
| 實驗（受試者） | https://qwe111370-del.github.io/cardsort-replication/ | 受試者，免登入 |
| 收集人員中心 | https://qwe111370-del.github.io/cardsort-replication/collect.html | 組員：共用連結、QR code、即時進度 |
| 復現結果儀表板 | https://qwe111370-del.github.io/cardsort-replication/results.html | 所有人：論文 vs 本次復現 |

在結果頁選擇「本次收集」後，任何人都能按「↻ 手動更新結果」要求重新分析。所有人共用 5 分鐘冷卻時間，頁面會在新結果發布後自動顯示。

## 實驗設計（按論文原文）

- **本次設計（受試者最多約 25 人）**：每位受試者分類電商與銀行各一次；一個領域看完整 30 張、另一個領域從同一份 30 張隨機抽 18 張，順序與張數由後端平衡分派成四組（E30-B18、B18-E30、E18-B30、B30-E18）。四個條件（E30／E18／B30／B18）各約 12–13 人。30 張卡清單見 `analysis/study_cards.json`。
- 論文原設計為 2 × 2 受試者間（50 張／隨機 30 張，各 40 人），結果頁可切換顯示以論文資料驗證的結果。
- 練習／測試：首頁「練習／測試」按鈕或網址加 `?test=1`，資料不送出、不佔編號。
- 流程：歡迎與知情同意 → 初始問卷（實驗主持人、人口統計、CRT 3 題、注意力檢查）→ 指導語 → 封閉式卡片分類 → 最終問卷（5 題主觀感受、BFI-2-XS 15 題、注意力檢查、意見）。
- 卡片、題目、選項與指導語譯自論文 repo 的英文原文，網站只顯示繁體中文（受試者為台灣人）；送出資料仍以英文卡名為識別，分析與論文可直接對照。CRT 第 1 題改用新台幣、收入改為台灣級距。
- **與論文最大的差異：改為封閉式卡片分類。**類別由研究者預先定義（電商、銀行各 5 類，見 `docs/assets/materials.js` 的 `categories`），受試者把卡片拖曳或「先點卡片再點類別」放入。
- 受試者編號：按「開始研究」時由後端依序配發（P001、P002…），畫面右上角與完成頁都會顯示，並存進資料。
- 「實驗主持人」欄位是本復現新增的行政欄位（以組員姓氏英文字首代表：R、L、T、W），用來統計各組員收集的人數。一般連結由受試者選擇；專屬連結在網址加 `?c=R`（或 `L`、`T`、`W`），主持人固定、受試者看不到選單，例如 https://qwe111370-del.github.io/cardsort-replication/?c=R 。

## 架構

```
受試者瀏覽器 ──(assign / submit)──▶ Google Apps Script ──▶ Google 試算表（原始資料，不公開）
                                          ▲
GitHub Actions（每小時）──(匿名 export)──┘──▶ Python 分析 ──▶ docs/results/results.json ──▶ 結果儀表板
```

- `docs/`：GitHub Pages 靜態網站（實驗、收集人員中心、結果儀表板）。
- `backend/`：Google Apps Script 後端與部署教學（`backend/README.md`）。
- `analysis/`：Python 分析管線（相似度矩陣、Mantel 檢定、MDS + k-means + AMI、組內／組間 bootstrap、Big-5／CRT 高低分組、主題分析）。`python analysis/run_analysis.py --source paper` 可用論文原始資料驗證程式。
- `tools/mock_server.py`：本機模擬後端，`python tools/mock_server.py` 後開 http://127.0.0.1:8765/ 。
- 原始作答存在研究者的 Google 試算表；公開的是彙總結果與匿名匯出（已移除文字意見與瀏覽器資訊）。

## 主題編碼

封閉式分類的類別名稱固定，已在 `analysis/theme_coding_zh.csv` 對應到論文的標準化主題，不需要人工編碼。表中其餘的中文同義詞，是保留給舊版開放式資料用的。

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
