# 部署卡片分類實驗後端

請用打算保管研究資料的 Google 帳號操作。完成後會有兩個網址。組員把網頁應用程式的 `/exec` 網址填進實驗網站，試算表網址則由資料管理者保管。

1. **產生部署檔。** 在專案資料夾開啟 PowerShell，執行 `python tools/make_backend.py`。工具會產生 `backend/Code.filled.gs` 和 `backend/export_key.txt`。後者是下載全部原始作答的金鑰，請私下保管。再次執行會沿用同一把金鑰。這兩個檔案都已列入 Git 忽略清單。
2. **建立專案。** 登入 Google 後開啟 [Apps Script 新專案](https://script.new)，把專案命名為「第 9 組卡片分類實驗」。點左邊的「編輯器」，選取預設的 `Code.gs`（或「程式碼.gs」），用記事本開啟本機的 `backend/Code.filled.gs`，將全部內容複製並取代編輯器內的範例程式，儲存。
3. **貼上設定檔。** 點左側齒輪「專案設定」，在「一般設定」勾選「在編輯器中顯示『appsscript.json』資訊清單檔案」。回到「編輯器」，點 `appsscript.json`，以本機 `backend/appsscript.json` 的全部內容取代並儲存。此設定會啟用 Google Sheets 進階服務。若專案連到自行管理的 Google Cloud 專案，也要在該專案啟用 Google Sheets API。 [Google 進階服務說明](https://developers.google.com/apps-script/guides/services/advanced)
4. **建立資料表並授權。** 點回程式碼檔，在上方函式選單選 `setup`，按「執行」。首次執行時點「審查權限」，選部署帳號，確認專案名稱並允許存取試算表。打開「執行記錄」中的試算表網址，確認有 `submissions`、`results`、`interactions`、`assignments` 四個分頁。再次執行會印出同一份試算表網址。
5. **部署。** 右上角點「部署」→「新增部署作業」，在「選取類型」旁點齒輪，選「網頁應用程式」。執行身分選「我」，存取權選「所有人」，按「部署」。若學校帳號沒有「所有人」選項，需要管理員開放匿名存取，或改用允許此設定的研究用帳號。 [Google 網頁應用程式說明](https://developers.google.com/apps-script/guides/web)
6. **驗證並交給整合者。** 複製結尾為 `/exec` 的「網頁應用程式網址」。以無痕視窗開啟該網址並在末尾加上 `?action=ping`，應看到 `{"ok":true,"version":"1.0.0"}`。再改成 `?action=stats` 確認可讀取彙總，新表應顯示 `total: 0`。請整合者把原本的 `/exec` 網址填入 `docs/config.js` 的 `apiUrl`。排程分析使用的 `CARDSORT_EXPORT_KEY` 取自金鑰檔，只填入私密設定。
7. **日後更新並保留網址。** 重新執行產生工具，貼入更新後的程式與設定並儲存。點「部署」→「管理部署作業」→ 選原本的部署 →「編輯」（鉛筆）→ 在版本選單選「新版本」→「部署」。這樣原來的網址和試算表都能繼續使用。

## 本機驗收

在專案資料夾執行 `python tools/mock_server.py`，開啟 `http://127.0.0.1:8765/` 即可瀏覽 `docs/`，本機 API 網址為 `http://127.0.0.1:8765/api`。可用 `--port 8766` 改埠、`--key 自訂值` 改本機匯出金鑰。預設測試金鑰為 `devkey`。按 Ctrl+C 結束，再開啟時會沿用 `tools/mock_data/db.json`。加上 `--reset` 啟動會清空本機模擬資料。每份模擬資料庫一次只開一個伺服器程序。

執行 `python tools/test_mock_server.py` 可在隨機埠、獨立暫存資料庫測試。正式與本機的 `assign.counts` 都是本次選擇前的人數，`stats` 只計已送出的受試者。POST 請用 `text/plain;charset=utf-8` 傳送 JSON，整個請求上限為 1,048,576 個 UTF-8 位元組。

試算表內超過單格上限的自由文字會在一般欄位截短。完整內容保存在 `payloadJson` 及其後續欄位，匯出時自動接回。請保留原本的工作表與欄位順序，以維持程式讀寫對應。
