# D-League Fantasy Basketball 專案規則

本專案專門用於管理與分析 **Yahoo Fantasy Basketball — D-League** 聯盟資料、每週戰報、對戰策略、Keeper 與選秀權紀錄。

## 聯盟核心設定（2026–27 賽季）
- **聯盟名稱**：D-League（League ID: `1116`）
- **聯盟網址**：`https://basketball.fantasysports.yahoo.com/nba/1116`（公開檢視，免登入可讀取）
- **自訂網址**：`https://basketball.fantasysports.yahoo.com/league/doggytw`
- **隊伍數量**：12 隊（無分區）
- **賽制**：Head-to-Head - Categories（9-Cat）
- **九大比項**：`FG%`、`FT%`、`3PTM`、`PTS`、`REB`、`AST`、`ST`、`BLK`、`TO`
- **陣容配置**：`PG, SG, G, SF, PF, F, C, C, FC, Util, Util, BN, BN, IL, IL`（11 先發、2 板凳、2 IL；支援 Injured / Out / Out For Season；可直接撿傷兵進 IL）
- **撿人與 Waiver**：每週最多 4 次撿人（`Daily - Today` 生效），1 天 Waiver（Continual rolling list）
- **交易規則**：交易截止日 `2027-03-18`；聯盟投票審核（1 天）；**允許交易選秀權**
- **Keeper 制度**：已啟用（本季 Keeper 截止日為 `2026-10-14`）
- **季後賽**：前 6 名晉級，第 21–23 週（至 `2027-04-11`），啟用 Reseed，平手由高種子勝出

## 使用者身分與球隊（待補充）
- **我的球隊名稱**：`（尚未填寫，請在對話中告訴我後更新）`
- **我的身分**：`（盟主 Commissioner / 球隊經理 GM，待確認）`

## 專案目錄與作業規範
- `data/league-config.json`：聯盟設定與 12 隊名單的結構化資料（供腳本與分析使用）。
- `data/standings-weekXX.csv`：各週戰績快照，方便追蹤排名與勝差變化。
- `records/keepers-and-picks.md`：Keeper 保留名單與選秀權交易紀錄。
- `reports/`：每週對戰整理、戰報、Power Rankings 與交易分析報告。
- 進行球員價值、交易或對戰分析時，務必以 **12 隊 H2H 9-Cat**（含 `TO`，且需注意每週 4 次撿人限制與 2 格 IL 規則）為基準，並同時考量 Keeper 與選秀權價值。
- 讀取即時 Yahoo 聯盟資料時，直接透過內建瀏覽器前往 `https://basketball.fantasysports.yahoo.com/nba/1116` 取得最新資訊。
- **Google Sheets 權限隔離規範（嚴格遵守）**：
  - 本專案專屬的 Google Sheet 資料庫 ID 為：`1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`（位於使用者指定之 Google Drive 目錄下，透過使用者已連線之專屬匿名 Google 帳號存取）。
  - 本專案**僅允許讀寫上述指定試算表**（或未來使用者明確貼上連結的同目錄試算表），**嚴禁**執行 `gsheets readonly list` 搜尋或存取使用者雲端硬碟中的任何其他檔案。
- **雙端自動同步規範（筆電 ↔ 雲端）**：
  - 本專案已於 `.agents/hooks.json` 啟用 `SessionStart` 自動同步 Hook（`.agents/hooks/auto_sync.py`），開啟新對話時會自動執行 `git pull --rebase --autostash origin main`。
  - 若開場 Hook 因離線或沙盒限制未能拉取遠端，代理在修改專案檔案或查詢最新戰況前應主動補跑 `git pull --rebase --autostash origin main`；完成重大改版並通過 TONY 簽核後亦應同步推送回 `origin main`（排除 `video/` 與任何密鑰檔）。

## 專案分工與獨立檢核制度（Timo × TONY）
- **D-League 專案承辦 — `Timo`**：負責系統開發、資料抓取腳本、網頁功能實作、Google Sheet 同步與 GitHub Actions 自動化維護。
- **獨立數據檢核員 — `TONY`**：
  - 身分：獨立唯讀子代理（`define_subagent` / `invoke_subagent`，`EnableWriteTools: false`、不沿用開發立場），完整 10 大稽核關卡與輸出標準詳見專案專屬 Skill：`.agents/skills/tony-audit/SKILL.md`。
  - **核心看管範圍**：
    1. 數據守恆、即時對戰防錯位（`ST != AST`）、精確 `FGM/FGA` & `FTM/FTA`、9-Cat 演算法、傷兵／IL 規則、Keeper 27–28 續留代價、新聞過濾與隱私中立性。
    2. **雲端排程健康度巡檢（Ops Watch）**：定期檢視 4 條 GitHub Actions 排程（即時比分 30m、新聞 1h、全聯盟 3h、744 人生涯補齊 1h）之最新同步時間戳與健康狀態，確認 `data/` 與 `docs/data/` 同步。
    3. **Google Sheet 與網站一致性稽核**：確認專屬試算表 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA` 內各分頁（名人堂、交易台帳、全 NBA 名單、生涯歷季）與線上官網一致且嚴守權限隔離。
  - **隨時呼叫**：當使用者在任何對話說「叫 TONY 檢查」、「派 TONY 稽核」或「請 TONY 交給 Timo 修」時，必須立即讀取 `.agents/skills/tony-audit/SKILL.md` 並啟動獨立子代理 TONY 執行驗算，交由 Timo 修復後再由 TONY 複檢簽核 `FINAL PASS`。
  - **自動檢查把關**：每次完成重大功能改版、演算法調整、或發布正式週報／分析報告前，推送上線前應先通過 `python scripts/audit_data.py --strict`（TONY 24 小時雲端自動門神），並在重大變動時由獨立子代理 TONY 複檢簽核。
- **新功能規劃原則**：規劃重大新功能或版面改版前，先主動檢索是否有合適的 Skill 或外掛（如 Stitch Design、GitHub 等）並與使用者討論方向後再動工。
