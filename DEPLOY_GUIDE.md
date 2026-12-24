# D-League 全自動上線與維護說明（零密鑰公開同步版）

本專案已全面採用 **零密鑰、免 Yahoo API 白名單** 的公開同步架構，部署在 **GitHub Pages + GitHub Actions**（100% 免費、24 小時全自動運行與自動品質把關）：

- **公開網址**：https://nestlymov-commits.github.io/d-league-fantasy/

## 雲端自動化工作流總覽（`.github/workflows/` 共 7 條）

所有寫回 `main` 分支的排程均共用 `concurrency: { group: dleague-data-push, cancel-in-progress: false }` 並先執行 `git pull --rebase origin main`，防止併發推送衝突：

| 工作流 | 檔案 | 執行頻率 | 負責同步內容 |
|---|---|---|---|
| **即時對戰比分** | `sync-live-matchups.yml` | 比賽時段每 30 分鐘（TST 08:00–14:30）＋週末早場（02:00、05:00） | 透過 Playwright 同步本週 6 組即時 9-Cat 盒狀比分與剩餘場次 |
| **賽前傷兵速報** | `sync-pregame-status.yml` | 賽前尖峰每 20 分鐘（TST 06:00–11:40）、離峰每 2 小時 | 今日 NBA 賽程、官方傷兵名單與出賽狀態（`O/INJ/Q/GTD`） |
| **NBA 球員新聞** | `sync-nba-news.yml` | 每小時（`:15 UTC`） | 抓取最新 NBA 傷兵與先發動態，自動標註 D-League 所屬球隊與 FA 機會 |
| **全聯盟大同步** | `sync-yahoo-league.yml` | 每 3 小時（`:10 UTC`） | 同步 Google Sheet CSV、即時對戰、12 隊戰績與陣容、Top 75 FA、744 球員、L7/L14 狀態、賽程、9-Cat 分析、新聞、傷兵，並強制通過 `audit_data.py --strict` 與 `e2e_smoke_test.py` |
| **744 人生涯歷季** | `sync-career-history.yml` | 每日一次（TST 04:25） | 增量更新全 NBA 744 位球員之本季與歷季生涯數據（目前已 744/744 完整補齊） |
| **每週預建與歸檔** | `weekly-ops.yml` | 每週六 10:00 TST（預建）＋每週一 16:45 TST（換週歸檔） | 執行 `scripts/weekly_ops.py`：週六更新週末衝刺戰報與下週賽程骨架；週一完整同步後自動匯出 `data/standings-weekXX.csv`、結算戰報與新週對戰報告，並支援選用 Service Account 自動寫回 Google Sheet |
| **TONY 前端 E2E 門神** | `tony-e2e-gate.yml` | 每次推送前端或核心腳本（含 `weekly_ops.py`）至 `main` | 自動執行 `audit_data.py --strict` 與 Playwright 無頭瀏覽器 E2E 驗證 |

## 安全性與隱私中立
- **零 Yahoo 密鑰**：不需要任何 Yahoo API Key、Client Secret 或 Yahoo GitHub Secrets。
- **公開中立性**：Git 提交作者採專案匿名身分（`d-league-bot` / `d-league-admin`），且嚴禁在公開檔案暴露個人身分或預設球隊；本機私密設定僅可存放於已忽略之 `.local-profile.md`。
- **Google Sheet 隔離**：專屬資料庫 ID 為 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`，由 `scripts/sync_google_sheet_csv.py`（唯讀 CSV 匯入）與 `scripts/sync_gsheet_all.py`（雙模式寫回 8 分頁）維護。

## Google Sheet 8 分頁同步與每週維運
1. **雲端全自動寫回（選用）**：於 GitHub Repo Secrets 設定專案專屬匿名服務帳號金鑰 `GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON`（並將該試算表編輯權限僅授予該服務帳號 Email），`weekly-ops.yml` 將於每週六／週一自動透過純 stdlib + OpenSSL JWT 寫回 8 分頁；未設定時會安全跳過（`[SKIP]`）。
2. **本機 / Antigravity CLI 同步**：在已連線 `gsheets` CLI 的環境執行 `python3 scripts/sync_gsheet_all.py --auth cli --skip-if-no-auth`（可配合 Antigravity 每週一 17:00 TST 定時巡檢排程提醒與核對）。
3. **跨季選秀權交易與規章修訂**：`scripts/weekly_ops.py` 會自動比對 `trends-and-transactions.json` 與 `records/keepers-and-picks.md`，若偵測到新交易會於週報中主動提示人工補登選秀權細節。
