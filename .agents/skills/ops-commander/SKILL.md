---
name: ops-commander
description: >-
  Centralized daily/weekly ops commander and closed-loop auto-remediation runbook for
  D-League / BasketHub. Use ONLY during scheduled daily/weekly ops runs, when setting up
  the dedicated ops hub conversation, or when the user explicitly asks to run the ops
  backlog triage and auto-fix loop (e.g. '跑維運閉環', '處理 ops 待辦', '掛載中控室排程').
  Do NOT trigger for regular feature development or one-off manual audits.
---

# 集中維運中控室與閉環修復手冊（`ops-commander`）

本手冊統一協調 **Chris（資安）× TONY（數據與體驗）× Owen×Maya（效能與月檢）× Timo（修復）** 的每日／每週排程，集中回報於**單一中控對話框**，並透過公開匿名 GitHub Issues 維持跨日追蹤與自動閉環。

## 紅線與護欄（不可妥協）
1. **公開匿名鐵則**：建立或更新任何 GitHub Issue／PR 前，**強制執行**：
   `printf '%s' "$BODY" | python3 scripts/ops_daily_check.py --check-anonymity -`
   確認印出 `ANONYMITY_CHECK_PASSED` 才可送出。嚴禁出現個人身分、Email、GCP Project ID、Token 或站長隊伍標記。
2. **Google Sheet 隔離**：僅允許存取專案專屬試算表 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`，**嚴禁**執行 `gsheets readonly list`。
3. **止血上限**：每次排程最多自動修復 **3 筆** `ops:auto-fix`（由舊至新）；每筆驗證失敗最多重試 **2 次**。
4. **獨立複驗**：Timo 修復後必派對應唯讀子代理獨立複驗 `git diff`，絕不自行簽核合併。

---

## 5 步閉環標準流程

### Step 0｜零 Token 前置巡檢（省額度第一道）
1. `git pull --rebase --autostash origin main`
2. 執行零 Token 整合腳本：
   - 每日 09:00：`python3 scripts/ops_daily_check.py --mode daily`
   - 每週一 17:00：`python3 scripts/ops_daily_check.py --mode weekly`
3. **短路結案**：若輸出 `OPS_STATUS=ALL_GREEN` 且 `COMMITS_24H=0`（週一模式額外確認無未同步事項），**立即輸出 3 行極簡平安報收工**，不讀大檔、不派子代理。

### Step 1｜差異覆檢與匿名去重開單
1. 若 `COMMITS_24H > 0`：僅擷取近 24h `git diff`，派唯讀子代理 `tony-data-auditor` 覆檢需求與 Fantasy 邊界（IL／Waiver／Trade／手機版／跨賽制）。
2. 若有任何新發現異常（來自 Chris 資安／威脅情資、TONY 覆檢、Owen×Maya 月檢報告 `reports/monthly-health.md` 超標、Multi-League Canary 或任意 CI 失敗）：
   - 先於 `ops_daily_check.py` 回報的 Open `ops:*` Issues 中比對隱藏指紋 `<!-- ops-key:<source>:<slug> -->`。
   - **已有同指紋 Open Issue**：僅用 `gh issue comment` 補充最新狀態，不重複開單。
   - **無同指紋**：通過 `--check-anonymity` 後執行 `gh issue create`，內文含 `<!-- ops-key:<source>:<slug> -->`、確切檔案路徑／證據與來源標籤（`ops:security`／`ops:data-ux`／`ops:sre-ux`）及分流標籤。

### Step 2｜三級分流
| 分級 | 標籤 | 條件 | 動作 |
| :--- | :--- | :--- | :--- |
| **Tier 1** | `ops:auto-fix` | 小 Bug、測試補齊、文案微調、資料修正、低風險安全補丁；單筆必符合 **`≤ 5` 檔、`≤ 300` 行**（`git diff --numstat`），且**不碰** `api/`、`.github/workflows/`、核心計分／Z-Score／High Score 公式、權限／安全規則與 `GEMINI.md` | Timo 自動修 → 閘門＋獨立複驗 → 建 PR 並自動 Squash 合併 `main` → 自動關單 |
| **Tier 2** | `ops:ready-review` | 涉及 `api/`（合併後需部署 Cloud Run）、核心公式、`.github/workflows/` 或超過 Tier 1 幅度但修復明確 | Timo 自動修 → 閘門＋獨立複驗 → 建 PR 標 `ops:ready-review`（**不自動合併**） |
| **Tier 3** | `ops:needs-decision` | 架構調整、賽制規則詮釋、P0 高危安全漏洞、外部授權／費用／GCP 設定異動 | **不動主程式** → 整理 2～3 個選項與建議置頂提報 |

### Step 3｜Timo 修復＋全套閘門＋獨立複驗（上限 3 筆／次、重試 ≤ 2 次）
對每筆待修 `ops:auto-fix`（依建立時間由舊至新，最多 3 筆）：
1. 確認工作樹乾淨，切出分支：`git checkout -b ops/fix-<issue>-<slug> main`。
2. 依 `.agents/skills/timo-fantasy-dev/SKILL.md` 完成最小必要修復，確認變更規模符合 Tier 1 或降級為 Tier 2。
3. 執行全套送檢前閘門（逐檔檢查 JS）：
   - `python3 -m py_compile scripts/*.py`
   - `for f in api/server.js api/yahooParser.js api/weekCachePolicy.js api/test/dvp_momentum.test.js docs/app.js docs/js/*.js; do node --check "$f" || exit 1; done`
   - `npm --prefix api test`
   - `python3 scripts/audit_data.py --strict`
   - `python3 scripts/chris_security_audit.py --npm-audit`
   - 若改動 `docs/` 或 `api/`：`python3 scripts/e2e_smoke_test.py`（必達 0 errors）
4. 若失敗，最多修正重試 **2 次**；仍失敗則放棄分支（`git checkout main && git branch -D <branch>`），通過匿名檢查後將精簡失敗原因留言至 Issue，改標 `ops:blocked` 並停止該筆。
5. 閘門全綠後，派唯讀子代理複驗 `git diff`（依領域選派 `tony-data-auditor`／`chris-security-advisor`／`maya-ux-critic`／`owen-sre-finops`），取得 `✅ FINAL PASS`／`🟢 通過放行` 才進入 Step 4；退回亦計入 2 次重試上限。

### Step 4｜分級落地
1. **Tier 1**：通過匿名檢查後執行 `git push -u origin <branch>` → `gh pr create`（內文含 `Closes #<N>` 與驗證證據）→ `gh pr merge --squash --delete-branch` → `git checkout main && git pull --rebase origin main`。
2. **Tier 2**：通過匿名檢查後執行 `git push -u origin <branch>` → `gh pr create --label ops:ready-review`（**不自動 merge**；若含 `api/` 變更，於 PR 與提報註明合併後需重新部署 Cloud Run）→ `git checkout main`。

### Step 5｜中控室統一提報格式（繁體中文・台灣用語）
- **全綠燈無待辦（3 行極簡平安報）**：
  - `✅ [YYYY-MM-DD HH:mm] 每日維運全綠燈`
  - `資安 / 數據 / CI / 月檢與 Canary 皆通過，無新增異常。`
  - `未結案 ops 待辦：0 筆。`
- **有待辦或重大提案**：
  - **🚨 待您拍板 / 待審 PR**（置頂）：首次出現簡列選項與建議；**次日起每筆僅 1 行摘要＋Issue/PR 連結**，避免重複洗版，直到您回覆或關單。
  - **🔧 已自動修復並驗收結案**：條列 `Issue # → PR # → 修復摘要與複驗結果`。
  - **⛔ 已阻斷（`ops:blocked`）**：條列原因與建議下一步。

---

## 週一 17:00 週維運補充
- 使用 `python3 scripts/ops_daily_check.py --mode weekly` 確認週切換快照（`data/standings-weekXX.csv`）、新週報（`reports/weekXX-matchups.md`）、交易帳本一致性。
- 若已連線 `gsheets` CLI，僅執行 `python3 scripts/sync_gsheet_all.py --auth cli --skip-if-no-auth`（嚴禁 `gsheets readonly list`）同步專屬試算表 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`；未連線則精簡提醒 1 行。

---

## 中控室一鍵掛載規格（Bootstrap Spec）
當使用者在**新開的乾淨「每日維運中控室」對話框**要求掛載排程時，依序呼叫 `create_trigger` 建立以下 2 支排程（皆必須設 `resume_current_conversation: true`、`skip_if_still_running: true`、`schedule_type: "cron"`、`time_zone: "Asia/Taipei"`）：

1. **每日整合巡檢與閉環修復（每日 09:00 TST）**
   - `cron_expression`: `"0 9 * * *"`
   - `prompt`:
     > Scheduled daily centralized ops loop the user set up for the Ops Hub conversation (every day at 09:00 Asia/Taipei):
     > In `/home/antigravity/nestlymov-commits/d-league-fantasy`, strictly follow `.agents/skills/ops-commander/SKILL.md`:
     > 1. Run `git pull --rebase --autostash origin main` and `python3 scripts/ops_daily_check.py --mode daily`.
     > 2. If `OPS_STATUS=ALL_GREEN` and `COMMITS_24H=0`, reply with the 3-line Traditional Chinese green summary and stop immediately.
     > 3. Otherwise inspect only 24h `git diff` (via read-only `tony-data-auditor`) and flagged findings (Chris security/threat intel, CI, Owen×Maya monthly health, Multi-League Canary), deduplicate by `<!-- ops-key:... -->` after passing `--check-anonymity`, and upsert anonymous GitHub Issues (`ops:*` labels).
     > 4. Triage into Tier 1 (`ops:auto-fix`, max 3 issues, ≤5 files, ≤300 lines, excluding `api/`, `.github/workflows/`, core scoring formulas, security rules, `GEMINI.md`), Tier 2 (`ops:ready-review` PR without auto-merge), or Tier 3 (`ops:needs-decision`, no code changes). Max 2 retries per fix; on failure label `ops:blocked` and discard the branch.
     > 5. For each Tier 1/2 fix, follow `.agents/skills/timo-fantasy-dev/SKILL.md`, pass all gates (`py_compile`, `node --check` loop, `npm --prefix api test`, `audit_data.py --strict`, `chris_security_audit.py --npm-audit`, and `e2e_smoke_test.py` if touching `docs/` or `api/`), get independent read-only subagent sign-off, then squash-merge Tier 1 PRs or leave Tier 2 PRs ready for review.
     > 6. Report in concise Traditional Chinese: pin unresolved `ops:needs-decision` / `ops:ready-review` / `ops:blocked` at top (1 line each after first report), then list auto-fixed closed items. Never leak GCP Project IDs, emails, tokens, usernames, or owner team identity.

2. **每週一週維運檢查（每週一 17:00 TST）**
   - `cron_expression`: `"0 17 * * 1"`
   - `prompt`:
     > Scheduled weekly ops check the user set up for the Ops Hub conversation (every Monday at 17:00 Asia/Taipei):
     > In `/home/antigravity/nestlymov-commits/d-league-fantasy`, strictly follow `.agents/skills/ops-commander/SKILL.md` weekly supplement:
     > 1. Run `git pull --rebase --autostash origin main` and `python3 scripts/ops_daily_check.py --mode weekly`.
     > 2. Verify Monday rollover snapshot, new week report, trade-ledger parity, and all workflow health (including `Multi-League Public Yahoo Canary` and `Monthly Owen x Maya Health & Budget Audit`).
     > 3. If `gsheets` CLI is available and connected, run `python3 scripts/sync_gsheet_all.py --auth cli --skip-if-no-auth` (strictly ONLY spreadsheet ID `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`; NEVER run `gsheets readonly list`). Otherwise add a 1-line reminder.
     > 4. Triage any failures via the same anonymous `ops:*` GitHub Issue closed-loop rules (respecting Tier 1/2/3 limits and `--check-anonymity`).
     > 5. Report a concise Traditional Chinese weekly ops summary in this hub conversation. Never leak GCP Project IDs, emails, tokens, usernames, or owner team identity.
