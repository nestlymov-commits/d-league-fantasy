---
name: timo-fantasy-dev
description: >-
  Engineering and architecture runbook for Timo (D-League Fantasy Basketball project engineer).
  Use this skill whenever implementing new features, editing Python sync/analytics scripts,
  updating the static GitHub Pages frontend (docs/), modifying GitHub Actions workflows, or
  fixing findings handed off by TONY.
---

# Timo 開發工程手冊（D-League Fantasy Basketball）

## 架構原則（不可違背）
- **零建置靜態前端（Zero-Build Static Site）**：`docs/` 僅使用純 HTML / CSS / Vanilla JS（不引入 Node/Webpack/React 建置步驟），維持 0 相依與 GitHub Pages 秒開體驗。
- **純 Python 標準函式庫優先**：資料抓取與計算腳本（`scripts/*.py`）除雲端即時對戰需 Playwright Chromium 外，一律優先使用 Python 3 stdlib（`urllib`, `html.parser`, `json`, `csv`, `re`, `unicodedata`）。
- **雙輸出離線相容（`.json` + `.js`）**：所有前端讀取的 `docs/data/*.json`（搭配 `?t=${Date.now()}` 防快取）均應同時產出 `window.__DLEAGUE_*__` 的 `.js` 備援檔，確保本機雙擊 `index.html` 也能正常運作。
- **100% 匿名中立與 Google Sheet 隔離**：
  - 嚴禁在程式碼、資料檔、文件或 Git commit 中暴露使用者個人身分或預設標記站長球隊。
  - Google Sheets 僅允許讀寫指定 ID `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`，嚴禁執行 `gsheets readonly list` 或更動分享設定。

## 踩坑防呆紅線（歷史 Bug 永久封殺）
1. **Yahoo 表格欄位擷取**：
   - Roster 與 `/players` 表格必先去除尾部空儲存格（`while row and not row[-1]["text"]: row.pop()`），再取 `row[-11:]` 對應 9-Cat。
   - 即時對戰表標頭比對（`sync_yahoo_matchups.py`）必須採**精確匹配**（`names.includes(h)`），嚴禁用 `.includes('ST')` 導致誤中 `'AST'`！
   - 球員姓名解析必先清除 `Video Forecast` / `Player Note` / 私有區圖示，再抽離尾碼狀態（`OFS|INJ|GTD|NA|O|Q|P|D`）。
2. **9-Cat 精確演算法**：
   - `FG%` 與 `FT%` 勝負、排名、1v11、All-Play、Schedule Luck 與 Z-Score 必須以精確 `FGM/FGA` 與 `FTM/FTA` 比較，絕不用四捨五入後三位小數比勝負。
   - 交易與抓放試算機必須以真實出手量加權重算命中率，且雙方任一人無出賽數據（`pts == null`）時須提示使用者。
   - 所有表格排序遇到 `null` 一律使用 `cmpNullable` 墊底（特別是 `TO` 升冪不可用 `-1` 衝前段）。
3. **傷兵與 IL 規則統一**：
   - 僅使用 `isOutStatus`（`O/INJ/OFS`，可放 IL）、`isQStatus`（`Q/D/GTD`，不可放 IL）、`isInjuredStatus`（不含 `NA`）。
   - 健康球員佔用 IL 格時（Yahoo 將鎖定 Add/Drop）須顯示警示。
4. **跨週動態化與輸入法體驗**：
   - 禁止寫死 `Week 8` / `W6–W8` / `48 場` / `8-0`，一律以 `meta.completedWeeks`、`meta.currentWeek` 與實際陣列長度計算。
   - 所有搜尋框必須實作 `compositionstart` / `compositionend` + `e.isComposing` 保護中文注音／倉頡輸入。
5. **GitHub Actions 防衝突**：
   - 所有寫回 `main` 的排程必須共用 `concurrency: { group: dleague-data-push, cancel-in-progress: false }`，且 `git push` 前必先 `git pull --rebase origin main`。
6. **Yahoo 資料源選型、端點分層與前端模組化**：
   - **公開優先 vs 官方 API（2026 實況）**：Yahoo 官方 OAuth API 已取消自助開通（須人工審核數週、僅核發唯讀 `fspt-r`、無球員預測），僅保留供未來私人聯盟讀取；公開聯盟一律優先使用免登入已驗證端點：`/draftresults`（官方 `title="This player is a keeper."` 永久 Keeper 標記）、`/statcorrections`、`/cantcutlist`、`/startingrosters`、`/players?status=W`（Waiver 讓渡與解鎖日）、`/players?stat1=S_PSR`（官方 ROS 剩餘賽季預測）、`/research`（全站熱撿與真實交易市價）、`/tradingblock`、`/{tid}/teamlog`（註：`/viewkeepers` 季中為空，僅作 Pre-Draft fallback；對戰場次格式為 `<remA> Remaining <gpA>/<totA> Games Played <gpB>/<totB> Remaining <remB>`）。
   - **爬蟲零放大分層鐵則**：NBA 全域共享資料（`S_PSR` ROS、`/research` 全站榜與成交市價）一律由 GitHub Actions 同步至共用靜態檔（Cloud Run 零額外請求）；重度單隊頁（`/{tid}/teamlog`）在外部聯盟僅按需單隊抓取＋長效快取，嚴禁併入初始載入批次；所有單盟副頁維持低併發節流與 `MAX_PAYLOAD_BYTES` 裁切。
   - `docs/app.js` 已破萬行，新增獨立功能視圖一律優先拆檔至 `docs/js/*.js`（掛載 `window.__BASKETHUB__`），禁止無上限堆肥主檔。

## 送交 TONY 前強制自檢關卡（Pre-TONY Self-Check Gate）
送交 **TONY** 覆檢或 **Chris** 資安簽核前，Timo **必須先自行複驗全部項目並附上摘要證據**（嚴禁把未自檢的半成品丟給審核代理浪費額度）：
1. **需求對焦核對**：逐條比對使用者本次需求，確認無遺漏、無擅自刪減舊功能或破壞既有選擇器。
2. **語法檢查**：`python3 -m py_compile scripts/*.py` 及 `node --check docs/app.js api/server.js api/yahooParser.js api/test/yahoo_matrix.test.js api/test/canary_runner.js`。
3. **數據、契約與安全閘門**：
   - `npm --prefix api test`（Layer 1 Yahoo HTML 12 組契約測試必全綠）
   - `python3 scripts/audit_data.py --strict`（必印 `STRICT_AUDIT_PASSED`）
   - `python3 scripts/chris_security_audit.py --npm-audit`（必印 `CHRIS_SECURITY_PASSED`，零內聯事件／零機密外洩）
4. **互動實測（Layer 2 多賽制矩陣）**：`python3 scripts/e2e_smoke_test.py`（必達 `0 page_errors`、`0 content_errors`，涵蓋 D-League 及 High Score / Points Only / 11-Cat+NA / One Win+Weekly / Pre-Draft 等多賽制與 390px 手機防溢出）。
5. **額度節約原則**：讀檔優先用 `rg` 定位後僅讀目標行號區段，禁止重複全檔讀取 `docs/app.js` 等大檔；附上精簡 `git diff --stat` 與實測數據再送交 TONY／Chris。
