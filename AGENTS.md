# 給改這個 repo 的 AI 助手（Claude、Duet 等）

開始改之前先讀這份和 `README.md`。這份只放通用規則；功能需求與進度由專案擁有者另外提供。

## 絕對不能做的
- **這個 repo 是公開的。** 不要把任何真實帳目、金額、人名、帳號、token、原始檔或截圖放進程式、測試、PR 描述、commit 訊息或歷史紀錄。測試一律用假資料（例如「小美」「阿哲」「₫400.000」）。**金額、店名、品名、日期也要自己編，不要從帳本或截圖抄過來再改一兩個字。**
- 不要改帳本資料 repo（private）；這個 repo 只放程式。
- 不要用 inline 事件（`onclick="…"`），一律用 `data-act`；不要從外部網域載入 script（`index.html` 有 CSP，會被擋）。
- 不要改會讓使用者需要清除網站資料（PWA）的東西；token 只存在裝置的瀏覽器。

## 每個 PR 都要做
（只改說明文件、不影響 App 的 PR 不用改版本號和 CHANGELOG。）

1. **版本號**：同時改 `index.html` 三個 `<script>` 的 `?v=`，以及 `sw.js` 的 `ASSETS`（含 `jsQR.js?v=`）。用腳本一次改好：
   ```
   node scripts/bump.cjs 1.25.0     # 或 patch／minor／major
   ```
   它會改好上面這些地方、在 CHANGELOG 最上面插入空段落，並跑完第 3 步的全部測試。
2. **CHANGELOG.md** 最上面加一段 `## x.y.z — YYYY-MM-DD`，用白話寫「使用者會看到什麼改變」（把腳本插入的「- 」補上內容）。
3. **測試全過**：
   ```
   node tests/engine.test.cjs
   node tests/store.test.cjs
   node tests/bump.test.cjs
   node tests/xlsx.test.cjs
   node --check engine.js && node --check store.js && node --check app.js
   ```
   開 PR 前可以跑 `node scripts/bump.cjs --check`：確認版本號一致、CHANGELOG 最上面是這個版本而且不是空的，再跑一次全部測試。
   新的計算或判斷邏輯盡量放 `engine.js`，並在 `tests/engine.test.cjs` 補測試。
   改到畫面的話也要跑瀏覽器測試（真的 Chromium＋假的 GitHub，約 1 分鐘），並替新功能或修好的 bug 補一個：
   ```
   npm install --no-save playwright && npx playwright install chromium   # 第一次才要
   node tests/browser/run.cjs          # 全部
   node tests/browser/run.cjs 旅行     # 只跑名稱或檔名有「旅行」的；SHOTS=資料夾 會存沒過的截圖
   ```
   開 PR 之後 GitHub 會自動再跑一次，沒過就不要請人合併。
4. **PR 描述**：Before／After／How，加上測試結果。資料結構有變（新欄位、新的 ovr kind）要在描述裡寫清楚。

## 程式慣例
- 讀 Excel 用 `E.readXlsx(buffer)`（只支援 .xlsx、只拿原始值，日期是序號）。不要再加外部的 Excel 套件；要支援新格式就改這裡並在 `tests/xlsx.test.cjs` 補例子。
- 外幣金額字串一律用 `E.fxAmount(字串, 幣別)` 讀（越南盾／日幣／韓元的 `450.000` 是 450,000）；幣別符號用 `E.curSym`、名稱用 `E.CUR_NAME`。
- 旅行設定一律用 `E.tripList(config)`／`E.tripById`，不要直接讀 `config.main.trip`（舊欄位）。
- 匯率一律用 `E.tripRate(字串, 幣別)` 讀（可以反過來打），畫面用 `rateText(t)` 顯示。分帳有兩種，只能擇一：`Q.split`（點人頭平分）和下面「代墊／分攤」自己填；存進帳的欄位一樣是 `myShare`／`splits`／`paidBy`。
- 旅行類別的常見字放 `engine.js` 的 `TRIP_WORDS`，越上面越優先；使用者以前記過一模一樣的描述永遠優先。
- 照片佇列走 `store.js` 的 photoq（IndexedDB）；`queuePhoto` 是 async，回傳有沒有存進裝置。
- 存資料走 `write(path, data)`／`remove(path)`／`saveConfig(patch)`：按下去就套用並存進裝置、背景上傳，斷線也算存好；回傳 false＝內容不對沒有存。只有匯入、還原這種要等真的傳上去的才直接 `await S.db.doc(...).set(...)`。要把整個檔原樣存進資料 repo 時用 `S.db.putText(...)`。不要直接呼叫 GitHub API。
- 改一筆現有的帳，一定要先確認拿得到原本那筆（`manualById(id) || 打開視窗時記住的那筆`）再展開複製，拿不到就停下來。`{ ...undefined }` 存回去會把整筆蓋成空殼（2026-12 真的發生過）；`GitStore.validManual` 會擋沒有日期或金額的帳。
- 打開 App 先用這台裝置的快取（IndexedDB `finance-ledger-cache`，key＝`帳號/repo|路徑`）畫出來，`connect()` 再到背景確認權限、拿最新的。`mustVerify` 還沒過之前不准上傳（repo 可能被改成公開）。不要再把大東西放 localStorage：只有約 5 MB，而且跟同網域的 Stock Claude 共用。
- `index.html` 的 `<head>` 不要放任何外部網站的樣式或字型：對方慢幾秒，整頁就空白幾秒（1.29.1 修過）。`sw.js` 開頁一律先給存好的 `index.html`，新版靠背景更新後自動重新載入。
- 背景觸發的重畫（同步完成、計時器、離開輸入框）要包 `calm(名稱, 函式)`：手指按著時把按鈕換掉，那一下會沒反應。
- 首頁「要處理的」由 `todos()` 產生。新的檢查放 `E.healthCheck`，只抓幾乎一定有問題的，而且每一種都要有能直接處理的按鈕；正常的帳不要一直提醒。
- 連點兩下由 `doubleTap()` 擋：視窗開關（`sheetState()`）或換分頁後 0.4 秒內、同一個位置的第二下不算。瀏覽器測試要連按「再按一次確認」時，中間隔 0.4 秒以上。
- 頁面會因為同步整頁重畫：頁面裡的輸入欄一定要有 `id`，`keepView`／`restoreView` 才能保留打到一半的內容。
- 視窗用 `openSheet(html)`／`closeSheet()`；最後一個元素放 `<div class="acts">` 就會固定在底部。點外面、Esc、Android 返回鍵都走 `closeTop()`→`askClose()`（有打東西會先問）。清單類的視窗用 `openSheet(html, again)`，`again` 是重開自己的函式：從它點進別的視窗，關掉或存好後會回到它；要全部關掉用 `closeAll()`。疊在視窗上面的圖層（像看照片）要加進 `topLayer()`，開關後呼叫 `sheetState()`。
- 會改到或刪掉東西的動作用 `change([[路徑, 內容或 null], …])` 寫，再用 `doneUndo(訊息, r.was)` 提示，使用者可以馬上復原；不能復原的事（刪照片）放 `later` 參數。收款、還款的紀錄一律用 `settleOp()` 產生。
- 代墊收款／還款（ovr `settle`、`paysettle`）的 `txKey`：對到的那筆入帳或轉出的 key；`bank:<戳記>`＝轉帳了但明細還沒匯入，**同一次轉帳的幾筆要用同一個**，匯入後 `E.compute` 才對得上總額；`cash:`＝現金（會算進錢包盤點）；`offset:`＝互抵。
- `GitStore.write()` 當下就通知畫面，上傳順利不會再通知一次；上傳狀態看 `onStatus`。
- 從外面帶進來的內容（分享、連結）一律走 `quickFrom()`：只先填表單，**絕對不能自動存**。Android 分享由 `sw.js` 的 `takeShare()` 收進 Cache `fl-share`（名字不能用 `finance-ledger-` 開頭，會被當舊版清掉），`openShared()` 拿完就刪。
- 表單裡等照片辨識之類的非同步工作，回來時要先確認還是同一筆（看 `Q.reading`），不然會套到下一筆。
- 記一筆的分類：`Q.picked`＝使用者自己選過，選過就不能再用 `guessFromDesc()` 蓋掉。
- `app.js` 包在 IIFE 裡，瀏覽器測試時 `page.evaluate` 拿不到內部函式；請用畫面操作（點 `data-act` 按鈕）測。共用動作（`t.quick`、`t.save`、`t.sure`、`t.undo`…）在 `tests/browser/lib.cjs`，假資料在 `fake.cjs`。

## 一次開多個 PR（疊著開）
- 彼此不相關、或只有一個 PR：從 `main` 開。
- 有先後關係：第二個以後從前一個 PR 的分支開，PR 的 base 設成前一個分支，描述寫「疊在 #N 上面」。
- **從最底下那個開始依序合併。** 這個 repo 用 **squash 合併**，所以底下那個合併後，上面的分支要接到新的 main，只留自己的 commit：
  ```
  git fetch origin
  git rebase --onto origin/main <底下分支合併前的 head> <上面分支>
  git push --force-with-lease origin <上面分支>
  ```
  然後把那個 PR 的 base 改成 `main`，測試過了再合併。
- **全部合完之前不要刪底下的分支**（base 不見，上面的 PR 可能被 GitHub 關掉）。
- **同一時間只讓一方動分支。** 動之前先 `git fetch`；遠端有別人的新 commit 就以遠端為準，不要 force push 蓋掉別人的 commit。

## Review
PR 開好後由專案擁有者轉給另一個 Claude 對話 review。合併前會再跑一次上面的測試，並在瀏覽器實際操作新功能。
