## 通用互動原則
- 一律使用繁體中文回覆，所有檔案名稱與說明也優先使用繁體中文（專有名詞除外）。
- 回答保持精簡扼要、重點條列，不要講太多廢話。
- 修改檔案或執行腳本前，先用一句話說明計畫，確認安全再動手。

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

## 使用者身分與隱私中立規範
- **公開 Repo 100% 匿名中立**：本專案為公開託管之聯盟網站與資料庫，**嚴禁**在 `GEMINI.md`、程式碼、資料檔、報告或 Git commit 中寫入或暴露使用者個人身分、真實姓名或預設標記站長球隊。
- **本機私密視角（選用）**：若使用者希望在日常對話中以個人球隊進行客製化交易／撿人分析，僅可記錄於已列入 `.gitignore` 之本機私密檔 `.local-profile.md`（永不進入版本控制）；官網檢視視角則一律僅存於個人瀏覽器 `localStorage`。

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
  - 若開場 Hook 因離線或沙盒限制未能拉取遠端，代理在修改專案檔案或查詢最新戰況前應主動補跑 `git pull --rebase --autostash origin main`；完成重大改版並通過 TONY 簽核後亦應同步推送回 `origin main`（排除 `video/`、`.local-profile.md` 與任何密鑰檔）。

## 專案分工與獨立檢核制度（Timo × TONY）
- **D-League 專案承辦 — `Timo`**：負責系統開發、資料抓取腳本、網頁功能實作、Google Sheet 同步與 GitHub Actions 自動化維護。
- **獨立數據檢核員 — `TONY`**：
  - 身分：獨立唯讀子代理（`define_subagent` / `invoke_subagent`，`EnableWriteTools: false`、不沿用開發立場），完整 10 大稽核關卡與輸出標準詳見專案專屬 Skill：`.agents/skills/tony-audit/SKILL.md`。
  - **核心看管範圍**：
    1. 數據守恆、即時對戰防錯位（`ST != AST`）、精確 `FGM/FGA` & `FTM/FTA`、9-Cat 演算法、傷兵／IL 規則、Keeper 27–28 續留代價、新聞過濾與隱私中立性。
    2. **雲端排程健康度巡檢（Ops Watch）**：定期檢視 7 條 GitHub Actions 工作流（即時對戰 30m、賽前傷兵 20m/2h、NBA 新聞 1h、全聯盟同步 3h、744 人生涯歷季每日更新、每週預建與換週歸檔 `weekly-ops.yml`、TONY 前端 E2E 品質門神）之最新同步時間戳與健康狀態，確認 `data/` 與 `docs/data/` 一致。
    3. **Google Sheet 與網站一致性稽核**：確認專屬試算表 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA` 內各分頁（名人堂、交易台帳、全 NBA 名單、生涯歷季等 8 分頁）與線上官網一致且嚴守權限隔離。
  - **隨時呼叫**：當使用者在任何對話說「叫 TONY 檢查」、「派 TONY 稽核」或「請 TONY 交給 Timo 修」時，必須立即讀取 `.agents/skills/tony-audit/SKILL.md` 並啟動獨立子代理 TONY 執行驗算，交由 Timo 修復後再由 TONY 複檢簽核 `FINAL PASS`。
  - **自動檢查把關**：每次完成重大功能改版、演算法調整、或發布正式週報／分析報告前，推送上線前應先通過 `python scripts/audit_data.py --strict`（TONY 24 小時雲端自動門神），並在重大變動時由獨立子代理 TONY 複檢簽核。
- **新功能規劃與專屬技能原則**：規劃重大新功能或版面改版前，先檢索並善用已安裝之專案專屬 Skill（`.agents/skills/ui-ux-pro-max` 介面與圖表規範、`.agents/skills/dleague-gm-coach` GM 實戰決策與 `gm_brief.py`、`.agents/skills/timo-fantasy-dev` 工程規範、`.agents/skills/tony-audit` 獨立稽核），並與使用者討論方向後再動工。
