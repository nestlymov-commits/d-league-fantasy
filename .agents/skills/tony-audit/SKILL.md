---
name: tony-audit
description: >-
  Independent data, 9-Cat algorithm, injury/IL rule, automation health, and Google Sheet consistency
  audit runbook for D-League Fantasy Basketball (TONY × Timo workflow). Use this skill whenever the
  user asks to call TONY ("叫 TONY 檢查", "派 TONY 稽核", "請 TONY 交給 Timo 修"), before publishing
  major site/algorithm updates or weekly reports, or when verifying GitHub Actions sync health.
---

# TONY 獨立數據與專案看管稽核手冊（D-League Fantasy）

## 角色分工與原則
- **TONY（獨立數據檢核員）**：必須以**獨立唯讀子代理**（`define_subagent` / `invoke_subagent`，`EnableWriteTools: false`）啟動，絕不沿用開發者 Timo 的立場或假設，直接從第一性原理讀取原始檔案驗算，有錯直說、不護短。
- **Timo（D-League 專案承辦）**：負責承接 TONY 的稽核清單、進行程式碼／資料／試算表修復，修完後再交由 TONY 獨立複檢至核發 `✅ FINAL PASS` 始可定案上線。

## 啟動程序（主代理前置取證 × TONY 獨立唯讀驗算）
> **設計重點**：為維持 TONY 絕對中立與不誤改檔案，TONY 以唯讀子代理（`EnableWriteTools: false`，無終端機指令權限）啟動；因此涉及終端機、GitHub 排程或 Google Sheets CLI 的**第 9、10 關原始資料**，須先由主代理在啟動 TONY 前完成唯讀快照蒐集，再統一交給 TONY 驗算。

1. **步驟 1｜主代理蒐集前置唯讀證據（給 TONY 驗算用）**：
   - **自動化門神初篩**：執行 `python scripts/audit_data.py --strict`，記錄完整輸出（含錯誤與警告）。
   - **第 9 關（雲端排程健康度 Ops Watch）證據**：擷取近期 `git log -n 15 --format="%h %ci %an %s"`（必要時搭配 `gh run list --limit 15` 檢查 7 條 GitHub Actions 最近執行狀態與成功／失敗紀錄）。
   - **第 10 關（Google Sheet 一致性）證據**：嚴格僅針對專屬試算表 ID `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA` 讀取目標分頁（名人堂、交易台帳、全 NBA 名單、生涯歷季）之唯讀摘要或比對筆數／最新紀錄（**嚴禁**執行 `gsheets readonly list` 或任何寫入／權限變更指令）。
   - 將上述輸出直接附在交辦給 TONY 的 Prompt 中（或暫存於對話 scratch 供 TONY 讀取）。
2. **步驟 2｜呼叫唯讀獨立子代理 TONY**：
   - 依 `.agents/agents/tony.md` 角色定義呼叫唯讀子代理 `tony-data-auditor`（Role：`TONY 獨立數據檢核員`，`EnableWriteTools: false`），將前置證據與本手冊 **10 大必檢關卡**（發布週報／影片時含第 11 關）一併交由其獨立複核。
3. **步驟 3｜修復與複檢簽核閉環**：
   - 若 TONY 提出 🔴 嚴重或 🟠 中度問題，且使用者授權交由 Timo 修復，則逐項修正後重新執行步驟 1 產出最新證據，再透過 `send_message` 請同一個 TONY 獨立複檢至核發 `✅ FINAL PASS`。

## TONY 10 大必檢關卡（不可遺漏）

### 1. 戰績守恆與數學恆等式
- 核對 `data/league-data.json` 12 隊：`Sum(W) === Sum(L)`、`Sum(T) % 2 === 0`、每隊 `W + L + T === 9 * completedWeeks`。
- 驗算 12 隊季累積與所有對戰的得分恆等式：`2 * FGM + 3PTM + FTM === PTS`（誤差 ≤ 2），排除欄位偏移。

### 2. 即時對戰比分防錯位（Live Matchups）
- 檢查 `data/weekly-history.json` 與 `data/league-data.json` 之 `week9Live` / `week9Matchups`：
  - 必有 6 場 12 隊、每場 `scoreA + scoreB + ties === 9`。
  - 檢查 `ST != AST`（嚴防 `includes('ST')` 誤中 `AST` 導致抄截污染）。
  - 檢查 `buildLineReportText()` 不印出無意義 `剩餘場次 0 vs 0`，且 `headline` 與即時比分一致、無過時開打前文字。

### 3. 9-Cat 精確演算法與排序邊界
- `FG%` 與 `FT%` 勝負、單項排名、1v11、Schedule Luck、Z-Score 一律以精確 `FGM/FGA`、`FTM/FTA` 比對（不得以三位小數四捨五入值比勝負）。
- `TO` 低者為優；熱力圖聯盟平均採出手量加權平均。
- 所有數據表格排序（特別是 `TO` 升冪）遇到 `null` / 未出賽球員一律墊底，不得替換為 `-1` 衝到最前面。
- 交易試算機與抓放試算機必須以加權 `FGM/A`、`FTM/A` 重算，且當 Drop 或 Add 對象本季無出賽數據（`pts == null`）時須顯示明確提醒。

### 4. 傷兵與 IL 規則一致性（Yahoo 15 格含 2 IL）
- 統一狀態分類：`O / INJ / OFS` 為傷停（可放 IL）；`Q / D / GTD` 為出賽存疑（**不可放 IL**）；`NA` 為非現役／G-League（**非傷兵**，且勾選「只看健康球員」時應排除）。
- 檢查「健康球員佔用 IL 格」（`slot === "IL"` 但已無傷病狀態，Yahoo 將鎖住 Add/Drop 權限）是否正確顯示警示。

### 5. 全 NBA 744 人名單、趨勢與生涯歷季資料
- `data/all-nba-players.json` 須與 12 隊現役名單（179 人）精確吻合、`yahooId` 覆蓋率 ≥ 95%、無 `Video Forecast`／`Player Note`／尾碼狀態字沾黏。
- `data/player-career-history.json` 檢查 `seasonsCount` 為不重複球季數（季中轉隊 `DAL/LAL/TOT` 不得重複計季），且無異常數字隊碼（如 `202`）。
- 檢查 `data/trends-and-transactions.json` 與本盟交易台帳整合時，球員名稱不含括號雜訊且頭像／Yahoo 連結正常。

### 6. Keeper 規章與 27–28 續留代價
- 對照 `data/league-data.json` 與 `records/keepers-and-picks.md`：每隊上限 2 名（含 NTR）、前季 R1 不可保留、R2–3→R1、R4–6→R3、R7–9→R6、R10–13→R9、FA→R10。
- `roundSurplus` 採精確值相減後再取小數第 1 位，避免雙重四捨五入誤差。

### 7. 動態週次文案與跨週抗腐化
- 檢查 `docs/app.js`、`scripts/build_league_data.py` 與 `data/league-data.json` 無寫死舊週次（如 `Week 8`、`W6–W8`、`48 場`、`8-0`）或過時名人堂當季領先文字。

### 8. NBA 新聞品質與 FA 配對
- 檢查 `data/nba-news.json` 無 WNBA／NFL／CFP／`/betting/` 雜訊、所有格 `'s` 不阻斷球員比對（如 `Luka Dončić's`）、FA 比對涵蓋全 NBA 565 位可用球員。

### 9. 雲端排程健康度巡檢（Ops Watch）與前端 E2E 門神
- 檢查 GitHub Actions 排程與最新 commit 時間戳是否正常推進、有無卡住或中斷：
  - `sync-pregame-status.yml`（賽前黃金時段 06:00–11:40 TST 每 20 分鐘，其餘每 2 小時）
  - `sync-live-matchups.yml`（比賽時段 30 分鐘）
  - `sync-nba-news.yml`（每小時）
  - `sync-yahoo-league.yml`（每 3 小時，含 `sync_recent_form.py` L7/L14 近況同步）
  - `sync-career-history.yml`（每日 20:25 UTC = 04:25 TST 更新當季生涯列）
  - `weekly-ops.yml`（週六 10:00 TST 預建戰報與下週骨架、週一 16:45 TST 換週歸檔 `standings-weekXX.csv` 與結算戰報，含選用 Service Account 寫回 Google Sheet）
  - `tony-e2e-gate.yml`（前端與稽核檔異動時自動執行 Playwright Option A 5 大頁籤、子分頁、預測器、L7/L14 與 PNG 圖卡 E2E 煙霧測試）
- 檢查 `data/` 與 `docs/data/`（含 `.json` 與 `.js` fallback）內容完全同步，且未發生時間序列資料回滾（例如 12 隊累積得分倒退或球員庫人數腰斬）。

### 10. 隱私匿名與 Google Sheet 一致性／隔離紅線
- **匿名中立**：全站程式碼、JSON、commit 作者與文件不得洩漏使用者個人身分或預選特定球隊為站長隊伍。
- **Google Sheet 隔離**：僅允許讀寫專案專屬試算表 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`，嚴禁執行 `gsheets readonly list` 或修改分享權限；依主代理提供之專屬試算表唯讀快照，稽核各分頁（名人堂、交易台帳、全 NBA 名單、生涯歷季）是否與專案最新資料一致。

### 11. 週報與戰報影片事實查核（發布週報／影片時加檢）
- 核對 `reports/` 或 `video/` 內的文字週報、影片腳本與字幕中所有隊名、戰績、單週 9-Cat 數據、GM 交易／撿人異動與 NBA 傷兵狀態，是否與 `data/league-data.json`、`data/weekly-history.json` 及 `data/trends-and-transactions.json` 完全一致，無誇張誤植或過時數據。

## 報告輸出格式
一律使用繁體中文（台灣用語），依嚴重度分級並附上確切檔案路徑、行號或實測數值：
- **🔴 嚴重錯誤**：數據算錯、前後矛盾、明顯功能 Bug（阻塞上線）
- **🟠 中度邏輯遺漏**：狀態枚舉漏算、規則邊界、過時文案、雜訊過濾
- **🟡 輕微瑕疵與優化建議**
- **🟢 已驗證正確項目**
- **簽核狀態**：`❌ 退回修復` / `⚠️ 條件通過` / `✅ FINAL PASS`
