# 卡片分類實驗後端（Google Apps Script）

## 目前的正式部署

| 項目 | 內容 |
|---|---|
| 擁有者 | 研究團隊（組員 R）的 Google 帳號 |
| 網頁應用程式 | `docs/config.js` 的 `apiUrl`（結尾 `/exec`），執行身分「我」、存取權「所有人」 |
| 資料表 | Google 試算表「卡片分類實驗」，分頁 `submissions`、`results`、`interactions`、`assignments`（不公開） |
| 程式 | 本資料夾的 `Code.gs`；專案另加入「Google Sheets API」進階服務（識別碼 `Sheets`） |

## API

| 動作 | 方法 | 說明 |
|---|---|---|
| `?action=ping` | GET | 健康檢查 |
| `?action=assign&respondent=…` | GET | 平衡分派 E30-B18、B18-E30、E18-B30、B30-E18（已完成＋2 小時內已分派人數最少者） |
| `POST {action:"submit", payload}` | POST（`text/plain`） | 寫入一位受試者；同一 respondent 重送不會重複 |
| `?action=stats` | GET | 現行設計的總數、有效人數及各組與主持人人數；舊組別的提交筆數另列於 `legacy` |
| `?action=refresh` | GET | 要求重新執行 `analyze.yml`。所有訪客共用 5 分鐘冷卻時間，回傳是否觸發、上次觸發時間與剩餘秒數。 |
| `?action=export` | GET | 公開匿名匯出，**不需金鑰**；已移除自由文字（`answers.note`、`answers.crtSeenWhich`）與瀏覽器資訊（`client`） |

GitHub Actions 每小時呼叫 `export` 重跑分析，不需任何 secret。

## 手動更新按鈕設定

1. 在 GitHub 的「Settings」→「Developer settings」→「Personal access tokens」→「Fine-grained tokens」建立細粒度個人存取權杖。Resource owner 選 `qwe111370-del`，Repository access 選「Only select repositories」，只勾選 `cardsort-replication`。在 Repository permissions 將 Actions 設為「Read and write」。
2. 到 Apps Script 的「專案設定」→「指令碼屬性」，新增 `GITHUB_TOKEN`，將權杖貼入屬性值並儲存。
3. 更新 `Code.gs` 與 `appsscript.json`。若編輯器未顯示後者，可在「專案設定」勾選顯示資訊清單檔案。依下節將原部署更新為新版本，並以部署者帳號重新授權新增的外部連線權限。

結果頁讀取 GitHub Pages 已發布的 `results/results.json`。若 Pages 設定為從 `main` 的 `/docs` 發布，現行 `analyze.yml` 使用 Actions 預設權杖推回的提交不會觸發 Pages 建置。此時還需要一次 Pages 部署，訪客才會看到新的分析時間。[GitHub Pages 分支發布說明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#troubleshooting-publishing-from-a-branch)

## 更新程式但保留網址

1. 開啟 Apps Script 專案，用新版 `Code.gs` 全文取代編輯器內容並儲存。
2. 「部署」→「管理部署作業」→ 選原本的部署 →「編輯」（鉛筆）→ 版本選「新版本」→「部署」。
3. 網址不變；用 `?action=ping`、`?action=stats` 確認。

## 從零重建（換帳號時）

1. 到 https://script.new 建立專案，貼上 `Code.gs`；左側「服務」＋ 加入「Google Sheets API」。
2. 函式選單選 `setup` 執行並授權；執行記錄會印出新試算表網址。
3. 「部署」→「新增部署作業」→ 類型「網頁應用程式」，執行身分「我」、存取權「所有人」。
4. 把新的 `/exec` 網址填進 `docs/config.js` 並推送；網站與排程分析會自動改用新網址。

## 清除測試資料

在試算表四個分頁中，刪除（或清除內容）第 2 列以下屬於測試的列即可；第 1 列標題與欄位順序請勿更動。之後 `?action=stats` 會反映新的人數。

## 本機模擬

`python tools/mock_server.py --reset` 後開 http://127.0.0.1:8765/ ，本機 API 為 `/api`，行為與正式後端相同（含匿名匯出）。`python tools/test_mock_server.py` 執行測試。
