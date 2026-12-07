# 卡片分類復現實驗：系統規格書（SPEC）

> **實作後的變更（2026-12-05）**
> - 不用個人專屬連結；初始問卷加必填「實驗主持人」下拉選單（R、L、T、W，以組員姓氏英文字首代表）。
> - 匯出改為公開匿名匯出（去除文字意見與瀏覽器資訊），排程分析不需任何 secret。
> - 依論文原作：Mantel 用 Pearson、主分析不排除注意力檢查未通過者（已用論文資料重現 r = .933／.783）。
> - 受試者為台灣人：網站全面繁體中文化，英文原文可切換顯示；卡片顯示中文譯名，但送出資料仍以英文原名為識別；CRT 第 1 題改用新台幣、收入改台灣級距（存值見 `materials.js`）。中文類別名稱以 `analysis/theme_coding_zh.csv` 預設對照，其餘由組員在 `analysis/theme_coding.csv` 補編碼。
> - 改為**封閉式卡片分類**（使用者決定）：電商、銀行各 5 類（2026-12-05 由 10／11 類精簡），由研究者預先定義；卡片可拖曳或點選放入。sort 每組帶 `key`（英文代碼）與 `name`（中文），payload 有 `sortType: "closed"`。網站只顯示繁中，移除英文原文切換。
> - 受試者編號：`assign` 依序配發 `participantNo`（P001…），submit 未帶編號時後端補配發；Apps Script 需執行一次 `upgradeSheets()` 更新表頭。
> - 受試者最多約 25 人 → 改為**受試者內領域設計**：每人分類電商與銀行各一次，一個領域 30 張、另一個隨機 18 張（30 張清單見 `analysis/study_cards.json`），四種分派組平衡；資料格式見 payload v2（`arm`、`sorts[]`）。新增練習／測試模式（`?test=1`）。
> - 結果儀表板可切換「本次收集／論文原始資料（驗證）」，人數不足時預設顯示後者。


復現對象：Kuric, Demcak & Krajcovic (2026). *Card Sorting with Fewer Cards and the Same Mental Models? A Re-examination of an Established Practice.* IJHCI. DOI 10.1080/10447318.2025.2603633
原始材料與資料：https://github.com/cardsort-research/card-sorting-design（CC BY-NC 4.0），本機副本在 `_refs/paper-card-sorting-design/`（唯讀參考，不進 repo）與 `analysis/reference/`。

**最高原則：按論文原文復現。** 卡片標籤、問卷題目、選項、歡迎詞、指導語一律用論文 repo README 的英文原文逐字呈現（見第 4 節）。中文只當「輔助翻譯」，以較小、較淡的字放在英文下方，可用右上角「中文輔助 開／關」切換（預設開）。**卡片本身只顯示英文原文，不加中文**（避免改變刺激材料）。

部署網址（預定）：`https://qwe111370-del.github.io/cardsort-replication/`
GitHub Pages 從 `main` 分支的 `/docs` 資料夾發布。純靜態、不需建置（no build step），不得依賴 npm／bundler；外部字型可用 Google Fonts CDN，其餘函式庫一律放 `docs/vendor/`（已放好 `docs/vendor/qrcode.js`，MIT，kazuhikoarase/qrcode-generator 1.4.4）。

---

## 1. 專案結構與負責人

```
cardsort-replication/
├─ SPEC.md                    本檔（唯讀）
├─ docs/                      GitHub Pages 根目錄
│  ├─ index.html              實驗主程式（受試者）            ← Codex A
│  ├─ collect.html            收集人員中心（連結、QR、進度）    ← Codex A
│  ├─ config.js               API 端點設定                    ← Codex A
│  ├─ assets/                 app.js、cardsort.js、style.css… ← Codex A
│  ├─ vendor/qrcode.js        已放好
│  ├─ results.html            復現結果儀表板                   ← Codex B
│  ├─ assets/results.*        儀表板專用 js/css（檔名以 results 開頭）← Codex B
│  └─ results/                分析輸出 results.json（由分析程式產生）
├─ backend/                   Google Apps Script 後端          ← Codex C
├─ tools/mock_server.py       本機模擬後端（同一套 API）        ← Codex C
├─ analysis/                  Python 分析管線與測試            ← Codex B
└─ .github/workflows/         自動分析排程                     ← Codex B
```

同一個檔案只由一個代理負責；不得修改別人的檔案、SPEC.md、`_refs/`、`analysis/reference/`、`docs/vendor/`。

---

## 2. 實驗設計（依論文）

- 2 × 2 受試者間設計：卡片集 E（電商，電器產品）／B（銀行，金融概念）× 完整 50 張／隨機子集 30 張（60%）。
- 四個情境代碼：`E50`、`E30`、`B50`、`B30`，目標各 40 人，共 160 人。每人只做一種情境。
- 情境分派：向後端 `assign` 取得目前人數最少的情境（平衡分派）；後端無法連線時改為前端均勻隨機，並在資料中記錄 `assignMethod: "server" | "random-fallback"`。
- 子集：從 50 張中均勻隨機抽 30 張（不放回）。
- 卡片呈現順序：每位受試者隨機打亂。
- 收集人員（來自 PPT 封面的四位組員）：

| code | 說明 |
|---|---|
| `R` | 組員 R |
| `L` | 組員 L |
| `T` | 組員 T |
| `W` | 組員 W |
| `other` | 其他 |

  **不使用專屬連結**：所有人用同一個網址。在受試者資料頁（Initial questionnaire 的 Demographics 區塊最上方）加一個必填下拉欄位「Experimenter / 實驗主持人」，選項為上表代碼（畫面只顯示 R、L、T、W，不顯示姓名），預設為「請選擇」。前端只送代碼。此欄是本復現新增的行政欄位，不屬於論文原文題目，畫面上以小標「For the research team / 研究人員用」區隔。
- 專屬連結（2026-12-06 新增）：`?c=R`（或 `L`、`T`、`W`，大小寫不拘）時主持人固定為該代碼，資料頁不顯示下拉欄；其他值視同一般連結。可與 `kiosk`、`test` 併用。
- 現場施測模式：`?kiosk=1`。完成頁顯示「下一位受試者」按鈕，清除本機進度並回到歡迎頁；kiosk 模式下記住上一次選的實驗主持人作為下一位的預設值（仍可改）。

## 3. 流程（依論文 README「Experiment」一節；每步一頁，頂端顯示步驟條）

1. **Welcome**：論文 Welcome message 原文＋中文輔助；下方加上知情同意（中文為主，因屬本課程倫理需求）：說明匿名、不收姓名與聯絡方式、約 20 分鐘、可隨時退出、資料僅供本復現研究分析、彙總結果會公開在網站上。勾選「我已滿 18 歲並同意參加 / I am 18 or older and agree to participate」才能繼續。
2. **Initial questionnaire**：實驗主持人下拉欄（必填，見第 2 節）→ Demographics（5 題；第 5 題依情境的卡片集顯示 e-commerce 或 bank 版本）→ CRT 3 題 → 是否看過這三題（Yes/No）→ 若看過，說明是哪幾題（選填自由文字）→ Attention check 1。全部單選必填（自由文字除外）。
3. **Instructions**：論文 Instructions 原文，`fifty (50)` 或 `thirty (30)` 依情境替換；四個 Step 用圖示卡片呈現。
4. **Card sort**（開放式，見第 5 節）。
5. **Final questionnaire**：Feedback 5 題（5 點量表）→ Big-5 15 題（5 點量表，題序照原文）→ Attention check 2 → 「Is there anything else you'd like to tell us regarding this study?」（選填）。
6. **Thank you**：感謝頁，顯示上傳狀態（上傳中／已送出／失敗可重試／下載備份檔）。

計時：`time` = 卡片分類頁開始到按下 Finish sort 的秒數（整數）。另記整體開始、結束時間與各頁停留秒數。

## 4. 原文材料（逐字使用；中文輔助由 Codex A 翻譯，力求忠實）

卡片清單：`analysis/reference/cards/cardsE.csv`、`cardsB.csv`（各 50 張，取 `title` 欄）。前端請把兩份清單寫成 `docs/assets/materials.js` 的常數，字串必須與 CSV 完全一致（含大小寫、標點）。

### Demographics
| id | Question | Options |
|---|---|---|
| age | How old are you? | 18 - 24 / 25 - 34 / 35 - 44 / 45 - 54 / 55 |
| gender | Which gender do you identify as? | Man / Woman / Nonbinary |
| education | What is the highest education level you have completed? | None completed / Secondary education / High school diploma / Technical/community college / Undergraduate degree / Graduate degree / Doctoral degree |
| income | What is your personal income per year, after tax? | No income / £0 - £9,999 / £10,000 - £19,999 / £20,000 - £29,999 / £30,000 - £39,999 / £40,000 - £49,999 / £50,000 - £74,999 / £75,000 - £100,000 / More than £100,000 |
| domain | E: How often do you visit e-commerce websites selling electronics? ／ B: How often do you visit your bank’s website or other banks’ websites for personal or business use? | Multiple times a day / At least once a day / At least once a week / At least once a month / Less often |

（`55` 選項照原文；中文輔助寫「55 歲以上」。收入選項照原文英鎊；中文輔助可附「約新台幣」換算，以 1 英鎊 ≈ 40 新台幣估，例如「約 0–40 萬元」。）

### CRT
| id | Question | Options（正確答案） |
|---|---|---|
| crt1 | A bat and a ball cost £1.10 in total. The bat costs £1.00 more than the ball. How much does the ball cost? | 5 pence / 10 pence / 9 pence / 1 pence（5 pence） |
| crt2 | If it takes 5 machines 5 minutes to make 5 widgets, how long would it take 100 machines to make 100 widgets? | 5 minutes / 100 minutes / 20 minutes / 500 minutes（5 minutes） |
| crt3 | In a lake, there is a patch of lily pads. Every day, the patch doubles in size. If it takes 48 days for the patch to cover the entire lake, how long would it take for the patch to cover half of the lake? | 47 days / 24 days / 12 days / 36 days（47 days） |
| crtSeen | Have you encountered any of the previous three mathematical questions (MQ1 - MQ3) prior to taking this survey? | Yes / No |
| crtSeenWhich | If you answered "Yes" to the previous question, elaborate on which specific questions you have encountered. Otherwise, feel free to ignore this question. | 自由文字（選填） |

`crt` 分數 = 答對題數（0–3）。

### Attention check 1（正確：Salad）
You may love pizza or ice cream. But when we ask you what you would order in the restaurant, you need to choose a salad. Based on the text above, what is a meal you would order in a restaurant?
選項：Pizza / Ice cream / Spaghetti / Salad / Fish and chips / Hamburger / Lasagna / Other

### Feedback（5 點，左端 = 1，右端 = 5）
| id | Question | 1 → 5 |
|---|---|---|
| labelClarity | How clear or unclear was it to understand the card labels? | Very unclear → Very clear |
| sortDifficulty | How easy or difficult was it to categorise the cards? | Very difficult → Very easy |
| concentration | How did you find it to maintain concentration while sorting cards? | Very challenging → Very easy |
| timeAmount | How would you rate the amount of time it took you to complete the card sorting activity? | Much too long → Much too short |
| cardQuantity | What's your opinion of the number of cards that you were asked to sort? | Too many cards → Too few cards |

5 點標示：只標兩端錨點，中間 2、3、4 顯示數字（3 可標 Neutral）。

### Big-5（BFI-2-XS，15 題，5 點：1 Disagree strongly、2 Disagree a little、3 Neutral; no opinion、4 Agree a little、5 Agree strongly）
共同題幹：「I am someone who …」。題目依序：
1 tends to be quiet. ／ 2 is compassionate, has a soft heart. ／ 3 tends to be disorganized. ／ 4 worries a lot. ／ 5 is fascinated by art, music, or literature. ／ 6 is dominant, acts as a leader. ／ 7 is sometimes rude to others. ／ 8 has difficulty getting started on tasks. ／ 9 tends to feel depressed, blue. ／ 10 has little interest in abstract ideas. ／ 11 is full of energy. ／ 12 assumes the best about people. ／ 13 is reliable, can always be counted on. ／ 14 is emotionally stable, not easily upset. ／ 15 is original, comes up with new ideas.

計分（每特質 3 題加總，範圍 3–15；R = 反向，6 − 原分）：
- `bfExtra` = 1R + 6 + 11
- `bfAgree` = 2 + 7R + 12
- `bfConsc` = 3R + 8R + 13
- `bfNegEmo` = 4 + 9 + 14R
- `bfOpenMind` = 5 + 10R + 15

### Attention check 2（正確：30）
How many months are there in a year? Even though the correct answer is twelve, make sure to choose the option thirty.
選項：1 / 7 / 12 / 30 / 365 / Other

### Welcome message
Welcome to this research study, and thank you for agreeing to participate. The whole study shouldn't take longer than 20 minutes to complete. Please pay close attention to the instructions to ensure that your participation is valid. If asked to, please answer the questions in as much detail as you can. The more effort you make, the more useful your answers will be to us.

Please answer honestly, your opinion is what matters the most. Thank you for participating.

### Instructions
You will be presented with a list of *fifty (50) [thirty (30)]* cards. Follow the instructions on the next screen to sort all cards into categories in a way that makes sense to you. If you change your mind about anything while sorting, you can adjust it to your liking at any time.

This is not a test of your ability, there are no right or wrong answers.
That's it, let's get started!

1. Step — Take note of the list of cards on the left. / Please, split these cards into categories that feel "right" to you. / There's no actual right or wrong way to do it. Simply sort them by intuition.
2. Step — Drag a card from the left and drop it here. This will create a new category.
3. Step — To rename a new category, click its title and type.
4. Step — Drop more cards into a category to add more than one card into the group. / To create more categories, drag cards over empty space and drop them there. / Once you're finished, click "Finish sort" on the right. Enjoy!

---

## 5. 卡片分類介面（UXtweak 風格，論文 Figure 1）

- 版面：左欄「待分類卡片」清單（上方顯示 `n cards left`），右側寬畫布放類別，類別以卡片式欄位排列並自動換行；右上角 `Finish sort` 主按鈕。
- 互動：
  - 拖曳卡片到右側空白處或「Drop here to create a new category」區 → 建立新類別，預設名稱空白，標題輸入框自動聚焦，placeholder「Name this category」。
  - 拖到既有類別 → 加入；類別之間可互相拖曳；可拖回左欄取消分類。
  - 點類別標題即可改名；類別可刪除（卡片回到左欄）。
  - 用 Pointer Events 自己實作拖放（滑鼠、觸控、觸控筆都要能用），不要用 HTML5 原生 DnD（手機不支援）。拖曳時卡片跟手、目標高亮、放下有短暫動畫。
  - 無障礙／手機替代操作：點一下卡片會選取並跳出「移到…」選單（列出所有類別＋「新類別」＋「放回未分類」）。鍵盤可操作（Tab 選卡、Enter 開選單）。
- 完成條件：所有卡片都已分類，且每個類別都有名稱（去掉空白後非空）。未完成時按 Finish sort 要明確提示還差什麼，並把問題處高亮。
- 自動存檔：整個流程的狀態（目前頁、作答、分類結果、計時）存在 localStorage，重新整理可接續；完成上傳後清除。
- 互動紀錄 `interactions`：每次動作記一筆 `{t: 距分類開始毫秒, type: "move"|"create"|"rename"|"delete", card, from, to, categoryId, name}`。
- 螢幕寬度 < 768px 時，在分類頁頂端顯示提醒「建議使用電腦或平板以獲得最佳體驗」，但仍可完成。

## 6. 資料格式與後端 API（Codex A 與 C 都要嚴格遵守）

### 送出的 payload（一位受試者一筆 JSON）
```json
{
  "schema": 1,
  "respondent": "uuid-v4",
  "collector": "R",
  "variant": "E30",
  "domainSet": "E",
  "assignMethod": "server",
  "lang": "zh-aux-on",
  "startedAt": "ISO8601", "sortStartedAt": "ISO8601", "sortFinishedAt": "ISO8601", "finishedAt": "ISO8601",
  "time": 543, "totalTime": 1100, "pageTimes": {"welcome": 30, "initial": 120, "instructions": 20, "sort": 543, "final": 90},
  "categories": 6,
  "answers": {
    "age": "18 - 24", "gender": "Woman", "education": "Undergraduate degree", "income": "No income", "domain": "At least once a week",
    "crt1": "5 pence", "crt2": "5 minutes", "crt3": "47 days", "crtSeen": "No", "crtSeenWhich": "",
    "att1": "Salad",
    "labelClarity": 4, "sortDifficulty": 3, "concentration": 5, "timeAmount": 3, "cardQuantity": 3,
    "bf1": 2, "bf2": 4, "...": "...", "bf15": 4,
    "att2": "30", "note": ""
  },
  "scores": {"crt": 3, "bfExtra": 10, "bfAgree": 12, "bfConsc": 11, "bfNegEmo": 8, "bfOpenMind": 12, "att1Pass": true, "att2Pass": true},
  "cardsShown": ["Laptops", "..."],
  "sort": [{"categoryId": 1, "name": "Kitchen", "cards": [{"card": "Juicers", "order": 3}]}],
  "interactions": [],
  "client": {"userAgent": "...", "screen": "1920x1080", "viewport": "1280x720", "touch": false, "tz": "Asia/Taipei", "kiosk": false}
}
```
`order` = 該卡片被放進最後所屬類別的先後序（全域遞增整數，對應論文 results.csv 的 `order`）。

### API（Google Apps Script Web App；`docs/config.js` 的 `window.CARDSORT_CONFIG.apiUrl`）
所有回應都是 JSON。前端呼叫方式固定如下，避免 CORS 預檢：
- `GET  {apiUrl}?action=assign&collector=ran&respondent=<uuid>` → `{"ok":true,"variant":"E30","counts":{"E50":3,"E30":2,"B50":3,"B30":3}}`
  後端以「已完成筆數 + 2 小時內已分派但未完成的筆數」為準，選最少的情境；同數時隨機。要用 LockService 避免同時分派。並把分派記錄寫入 `assignments` 工作表。
- `POST {apiUrl}`，`Content-Type: text/plain;charset=utf-8`，body = `JSON.stringify({"action":"submit","payload":{...}})` → `{"ok":true,"respondent":"uuid","duplicate":false}`
  以 `respondent` 去重（重送同一筆回 `duplicate:true`，不重複寫入）。
- `GET  {apiUrl}?action=stats` → 只給彙總、不含個資：
  `{"ok":true,"total":12,"valid":11,"byVariant":{"E50":3,...},"byCollector":{"R":4,...},"lastSubmissionAt":"ISO8601","updatedAt":"ISO8601"}`
  `valid` = 兩題注意力檢查都通過的人數。
- `GET  {apiUrl}?action=export` → `{"ok":true,"submissions":[payload, ...]}`。公開、不需金鑰；已移除 `answers.note`、`answers.crtSeenWhich` 與 `client`。
- `GET  {apiUrl}?action=ping` → `{"ok":true,"version":"1.0.0"}`

前端送出策略：最多重試 5 次（指數退避），失敗時保留 localStorage 佇列，下次開啟網頁自動補送；感謝頁提供「下載備份檔（JSON）」按鈕。`apiUrl` 為空字串時視為「離線示範模式」：用前端隨機分派，資料只存本機並提供下載，頁面頂端顯示黃色提示條「示範模式：資料不會上傳」。

### Google 試算表（後端寫入）
- `submissions`：每人一列。欄位：receivedAt、respondent、collector、variant、assignMethod、time、totalTime、categories、age、gender、education、income、domain、crt1-3、crt、crtSeen、crtSeenWhich、att1、att2、att1Pass、att2Pass、labelClarity、sortDifficulty、concentration、timeAmount、cardQuantity、bf1-bf15、bfExtra、bfAgree、bfConsc、bfNegEmo、bfOpenMind、note、userAgent、screen、touch、kiosk、payloadJson（完整 JSON 字串；超過單格 50,000 字元時切到 `payloadJson2…` 欄）。
- `results`：每張卡一列（論文 results.csv 格式）：respondent、card、category、categoryId、order、variant、collector。
- `interactions`：每筆互動一列。
- `assignments`：分派紀錄 assignedAt、respondent、collector、variant。
試算表不存在就自動建立（存 Script Properties 的 `SHEET_ID`）。

## 7. 分析管線（Codex B）

依論文方法實作，資料欄位與論文 `respondents.csv`／`results.csv` 對齊：
1. 讀取資料：`--source api`（呼叫匿名 export；URL 取環境變數 `CARDSORT_API_URL`，未設定時讀 `docs/config.js`）、`--source file <json>`、`--source paper`（論文原始資料 `analysis/reference/`，用來驗證程式正確）。
2. 篩選：同一 respondent 只取一筆。依論文原作，主分析納入全部受試者，另報告注意力檢查未通過人數；`--exclude-attention` 可做排除後的敏感度分析。
3. 結構分析（RQ1）：每個情境建立 paired、seen、similarity（paired ÷ seen × 100，子集用這個分母校正）矩陣；Full vs Subset 用 Mantel 檢定（Pearson，與論文所用 skbio 預設相同，雙尾置換 999 次）求 r 與 p；MDS(3 維, dissimilarity = 100 − similarity) + k-means，用 elbow（kneed）選 k，再算 AMI。演算法照 `analysis/reference/paper_utils.py`（可閱讀，不要整段複製；需要沿用之處註明來源）。
4. 基本差異：time、categories、5 題 feedback 的中位數，Mann–Whitney U 與效果量 r。
5. 語言／主題（RQ1）：類別名稱正規化（小寫、去標點、詞形還原或簡易 stemming）。主題標準化：用論文 results.csv 的 `categoryEdited → categoryStandardized` 對照表當自動字典；查不到的列為「待人工編碼」，輸出 `analysis/output/uncoded_labels.csv`，組員可在 `analysis/theme_coding.csv`（欄位 label, theme）補上，下次分析自動套用。報告各情境主題數與前十大主題人數。
6. RQ2 樣本數：組內 bootstrap（n = 2…N，每個 n 重抽 20 次，與該組全體矩陣算相關與 AMI，找 r ≥ .90、AMI ≥ .70 所需人數）；組間 bootstrap（子集抽 n 人對完整組全體）。人數不足時跳過並標註。
7. RQ3／RQ4：依 Big-5 各特質與 CRT 分高／低兩半（照 `getHalves`；人數依實際樣本調整），算高低組矩陣相關，並與 20 次隨機分兩半的平均相關比較。
8. 輸出 `docs/results/results.json`（不含任何個人層級資料，只含彙總與矩陣），以及與論文數值的對照（論文值：E r=.93、B r=.78、AMI E=.71、B=.49；E time 633 vs 543 s、B 748.5 vs 539.5 s；主題數 E 39→59、B 93→91；組內 bootstrap r≥.90 所需人數 Full-E 5、Subset-E 15、Full-B 14、Subset-B 25 等）。
9. 長時間步驟（bootstrap、置換）用 tqdm 顯示進度，含總進度。
10. 測試：用 `--source paper` 跑，Full-E vs Subset-E 矩陣相關應約 .93、Full-B vs Subset-B 約 .78（容許 ±0.02）。pytest 放 `analysis/tests/`。

## 8. 自動化（Codex B）

結果頁的「手動更新結果」按鈕透過 Apps Script 的 `GET ?action=refresh` 觸發分析，所有人共用 5 分鐘冷卻時間。頁面每 15 秒檢查一次 `results.json`，偵測到 `meta.generatedAt` 改變後顯示新版「本次收集」結果，最多等待 8 分鐘。

`.github/workflows/analyze.yml`：每小時（cron `17 * * * *`）＋手動觸發。步驟：checkout → 安裝 Python 3.12 與 `analysis/requirements.txt` → 從 secrets `CARDSORT_API_URL`、`CARDSORT_EXPORT_KEY` 抓資料 → 跑分析 → 若 `docs/results/` 有變動才 commit & push（commit 訊息 `chore: update results [skip ci]`）。secrets 未設定時印出提示並以 0 結束。原始資料不得 commit 進 repo。

## 9. UI／UX 設計規範（「做好看一點」）
- 風格：乾淨、現代、學術研究工具質感（參考 UXtweak、Linear、Notion 的簡潔度）。大量留白、柔和陰影、圓角 12–16px、細邊框。
- 字型：英文 Inter，中文 Noto Sans TC（Google Fonts），系統字型作備援。英文主文 16–17px；中文輔助 13–14px、灰色（#6B7280）。
- 色彩：背景 #F7F8FC；主色靛藍 #4F46E5（hover #4338CA）；成功 #10B981；警告 #F59E0B；錯誤 #EF4444；文字 #111827／#374151。類別欄位用 8 種柔和底色輪替（淡藍、淡綠、淡紫、淡橘、淡粉、淡青、淡黃、淡灰），卡片白底。
- 頂部：細進度條＋步驟條（Welcome → Questionnaire → Instructions → Card sort → Final questionnaire → Done），目前步驟高亮。
- 問卷：一題一張卡片、選項為大面積可點擊的選項卡（radio card），已選時主色邊框＋淡底；5 點量表做成橫向 5 個圓鈕，兩端顯示錨點文字；手機上量表維持一列。必填未填時題卡紅框並捲動到該題。
- 按鈕：主按鈕實心靛藍、次按鈕外框；鍵盤 focus 樣式清楚。
- 微互動：頁面切換淡入、卡片拖曳陰影放大、放下彈性動畫；尊重 `prefers-reduced-motion`。
- RWD：桌機、平板、手機（375px）都不破版。
- collect.html 與 results.html 沿用同一套設計語言（共用 CSS 變數；B 可讀取 A 的 `docs/assets/style.css` 的變數，但自己的樣式寫在 `docs/assets/results.css`）。

## 10. collect.html（收集人員中心，Codex A）
- 單一共用受試者連結（`index.html`）＋一鍵複製、QR code（用 `docs/vendor/qrcode.js` 畫 SVG／canvas，可下載 PNG）、現場施測模式連結（`index.html?kiosk=1`）。不做個人專屬連結。
- 即時進度（呼叫 `stats`，每 30 秒更新）：總進度 x / 160、四情境各 x / 40 的進度條、四位實驗主持人各自已收人數（目標每人 40，依受試者頁選的實驗主持人統計）、有效人數、最後一筆時間。API 無法連線時顯示友善錯誤。
- 連到 results.html 的入口。

## 11. 驗收共通要求
- 不含任何帳密或金鑰；`docs/config.js` 的 `apiUrl` 已填入正式後端網址。
- 程式註解用繁體中文；識別字用英文。
- 引用他人程式處註明來源與授權。
