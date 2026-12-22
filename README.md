# 家計帳簿

個人收支、銀行對帳、信用卡對帳與資產負債的網頁 App（GitHub Pages，可加到手機主畫面）。

- **這個 repo 是公開的，只放程式。** 帳本資料放在另一個 Private repo，網頁用使用者自己的 fine-grained token 直接讀寫 GitHub API；token 只存在各裝置的瀏覽器。
- 不要把任何真實帳目、帳號、檔案放進這個 repo、它的測試或歷史紀錄。

## 每月流程
1. 月底把原始檔放進電腦的 Finance 資料夾：`APP_RAW/`（記帳 APP，`YYYY-MM_帳本.xlsx`）、`BANK_RAW/兆豐/`、`BANK_RAW/玉山/`、`CARD_RAW/玉山/`（信用卡帳單 xlsx）、`INVEST_RAW/APP/`（Stock Ledger JSON）。
2. 電腦打開 App →「匯入」→ 選擇資料夾 → 寫入。沒變更的檔案會略過。
3. 手機上處理「對帳」：銀行待分類、信用卡配對；到「資產」填月底快照。

## 從別的地方開始記帳
都只會先填好「記一筆」，按「記下來」才會存。
- 主畫面圖示長按：記一筆、拍收據等捷徑。
- Android 分享選單：照片（可以多張）或文字分享給「家計帳簿」。
- 連結：`?go=quick&amt=120&desc=店名&acct=帳戶&date=2030-05-01`，或 `?go=quick&text=整段通知`（金額、店名、日期由 `E.parsePay` 抓，抓不準就留空）。

## 資料 repo 結構
```
state.json          設定、分類規則、手動修改、手動紀錄、月底快照
raw/YYYY-MM.json    匯入後的原始明細（每月一檔）
raw/invest.json     投資快照
backup/stock-claude.json Stock Claude 整份紀錄的備份（有改動才存，可直接匯入；啟動時不下載）
photos/YYYY-MM/*.jpg 收據照片（記一筆拍照時先存在裝置的 IndexedDB，有網路就上傳）
（載具發票 CSV 匯入後存在 raw/YYYY-MM.json，id 開頭 einvoice.）
```
每次儲存是一個 commit，GitHub 上可以看到完整修改歷史。兩台裝置同時改到同一個檔案時，App 會重新讀取再套用自己的修改。

每台裝置會把上次的內容存在 IndexedDB `finance-ledger-cache`，打開時先顯示它，再到背景更新；登出會清掉。還沒上傳的編輯存在 `localStorage['fin.pending:<帳號>/<repo>']`。

## 計算規則
- 生活消費以消費日認列；信用卡只拿來對帳，不重複計入。
- 繳卡費、自有帳戶互轉＝轉帳，不算收支；投資買賣不算生活支出。
- BANK 啟用日（設定 `bankStart`）起，收入／負債／投資以銀行明細為準；之前以 APP 為準。
- 手動記的收入：現金和銀行看不到的帳戶一直算；存進銀行帳戶的，等那個月的明細匯入後換成銀行那筆。
- 銀行支出若 APP 沒有同金額（±2 天）紀錄，會自動補入總帳。
- 朋友還的代墊款和還給旅伴的錢不算收入或支出：對到的銀行明細會改成轉帳；先記「轉帳了」的，匯入後用總額（±1 元、±10 天、只有一筆符合時）自動對上。
- 旅行（`config.main.trips[]`）：`heads`＝我這邊幾個人、`mates: [{who, n}]`＝旅伴和人數，分帳照人數算（`E.headSplit`）；`cashPaid: {month, twd}`＝拿錢包現金換外幣的錢，只影響那個月的錢包盤點，不算支出。
- 手動紀錄的發票狀態 `receipt`：`carrier`（載具）／`paper`（紙本）／`none`（無發票）。紙本與無發票只有在金額和店名都一樣時才會跟載具發票自動配對；標載具但雲端沒有的會列在對帳頁。
- 整家不用對的發票存成 ovr `{kind:'einvskip', sellerId, seller}`；單張的決定是 `{kind:'einv', inv, action:'link'｜'ignore'｜'nosuggest'}`，手動對過的優先。
- 分類優先序：拆分規則 > 特殊規則 > 帳本對照；銀行：手動覆寫 > 自有帳戶 > 對手方規則 > 文字規則 > 待分類。

## 開發
用 AI 助手改程式前，請先讀 [`AGENTS.md`](AGENTS.md)（公開 repo 的規則、發版步驟、疊 PR 的合併方式）。

不需要 build。`index.html` 依序載入 `engine.js`（解析與計算）、`store.js`（GitHub 資料層）、`app.js`（介面）。
發版時用 `node scripts/bump.cjs <版本>` 更新 `index.html` / `sw.js` 的版本字串（會順便跑全部測試）。只想檢查時跑：

```
node scripts/bump.cjs --check        # 版本號、CHANGELOG、單元測試
node tests/browser/run.cjs           # 瀏覽器測試（第一次先 npm install --no-save playwright && npx playwright install chromium）
```
每個 PR 會由 GitHub Actions 自動跑一次（`.github/workflows/test.yml`）。
