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

## 專案分工與獨立檢核制度（Timo × TONY）
- **D-League 專案承辦 — `Timo`**：負責系統開發、資料抓取腳本、網頁功能實作、Google Sheet 同步與 GitHub Actions 自動化維護。
- **獨立數據檢核員 — `TONY`**：
  - 身分：獨立子代理（`define_subagent` / `invoke_subagent`，唯讀權限、不沿用開發立場），以批判性與第一性原理交叉驗算所有數據檔、傷兵／IL 規則、9-Cat 演算法（含精確 `FGM/FGA`、`FTM/FTA`、`TO` 低者為優、Schedule Luck、Keeper 27–28 續留代價）、週報文案與隱私中立性。
  - **隨時呼叫**：當使用者在任何對話說「叫 TONY 檢查」、「派 TONY 稽核」或「請 TONY 交給 Timo 修」時，必須立即啟動獨立子代理 TONY 執行驗算，並將發現交由 Timo 修復後再由 TONY 複檢。
  - **自動檢查把關**：每次完成重大功能改版、演算法調整、或發布正式週報／分析報告前，推送上線前應先通過 `python scripts/audit_data.py --strict`（TONY 24 小時雲端自動門神），並在重大變動時由獨立子代理 TONY 複檢簽核。
