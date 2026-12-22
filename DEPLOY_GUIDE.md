# D-League 全自動上線與維護說明（零密鑰公開同步版）

本專案已全面採用 **零密鑰、免 Yahoo API 白名單** 的公開同步架構，部署在 **GitHub Pages + GitHub Actions**（100% 免費、關機也會 24 小時自動運行）：

- **公開網址**：`https://nestlymov-commits.github.io/d-league-fantasy/`
- **每小時自動更新**（`.github/workflows/sync-nba-news.yml`）：抓 Rotowire / CBS Sports / RealGM 最新 NBA 傷兵與先發動態，並自動標註 D-League 所屬球隊與 FA 機會。
- **每 3 小時自動更新**（`.github/workflows/sync-yahoo-league.yml`）：透過 `scripts/sync_yahoo_public.py` 直接讀取 D-League 公開頁面，同步戰績榜、9-Cat 團隊數據、12 隊現役陣容與傷兵、Top 75 可用 FA / Waiver 池，並經 `scripts/audit_data.py --strict` 品質閘門檢查通過後自動發布上線。

## 安全性
- **不需要任何 Yahoo API Key、Client Secret 或 GitHub Secrets**（若先前曾建立 Yahoo Secrets，可安心全部刪除）。
- Git 提交作者已設定為本機專案專屬匿名身分（`d-league-admin`）。

## 自動更新範圍與靜態區塊說明
- **自動更新（每 1～3 小時）**：戰績榜、9-Cat 團隊累積與單項勝負、12 隊陣容／傷兵／場均／排名、Keeper 超值溢價、Top 75 FA 池、NBA 即時球員動態。
- **按週／手動更新（非即時呼叫）**：
  1. 本週（Week 9）進行中 9-Cat 盒狀比分與剩餘場次（Yahoo 對戰頁為前端動態渲染，每週換週或需刷新當週比分時請由助理透過瀏覽器同步）。
  2. 新結束週次寫入逐週歷史走勢與賽程運氣榜（每週一換週時同步一次）。
  3. 聯盟新交易紀錄與跨季選秀權交易台帳。
  4. 歷屆冠軍名人堂、歷屆 Keeper 檔案庫與 26–27 規章（屬靜態長期資料）。
