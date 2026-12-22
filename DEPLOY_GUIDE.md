# D-League 方案 C：全自動完全體部署指南

完成以下 **3 個一次性步驟（約 5～8 分鐘）** 後，D-League 網站就會在 GitHub Pages **24 小時免費上線**，而且你關機也沒關係，GitHub Actions 會自動定時更新：
- **每小時自動更新**：Rotowire / CBS Sports / RealGM 最新 NBA 傷兵與先發動態（自動標註聯盟球隊與 FA）
- **每 3 小時自動更新（＋可隨時手動一鍵觸發）**：透過 Yahoo Fantasy API 同步最新戰績、即時比分、傷兵名單與 **Top 80 自由球員池**

---

## 步驟一：建立 GitHub Repository 並開啟 GitHub Pages（免費上線）

1. 登入 [GitHub](https://github.com/)，右上角點 **New repository**（例如取名 `d-league-fantasy`，設為 **Public**，公開倉庫享有免費 GitHub Pages 與無上限 GitHub Actions）。
2. 在本機專案資料夾 `d-league-fantasy` 打開終端機執行：
   ```powershell
   git init
   git add .
   git commit -m "feat: launch D-League Fantasy Basketball Hub"
   git branch -M main
   git remote add origin https://github.com/<你的GitHub帳號>/d-league-fantasy.git
   git push -u origin main
   ```
3. 到該 GitHub Repo 的 **Settings → Pages**：
   - **Source**：選擇 `Deploy from a branch`
   - **Branch**：選擇 `main`，資料夾選擇 **`/docs`**，點 **Save**。
4. 等約 1～2 分鐘，頁面就會出現你的公開網址：
   `https://<你的GitHub帳號>.github.io/d-league-fantasy/`  
   這個連結可以直接丟到 LINE 群組分享給 12 位盟友！（此時「每小時自動更新 NBA 動態」就已經開始運作了！）

---

## 步驟二：申請免費 Yahoo Developer App 並取得 Refresh Token

1. 前往 [Yahoo Developer Network — Create App](https://developer.yahoo.com/apps/create/) 並登入你的 Yahoo 帳號。
2. 填寫表單（完全免費）：
   - **Application Name**：`D-League Fantasy Sync`（可自訂）
   - **Application Type**：選 `Installed Application`（或 `Web Application`）
   - **Redirect URI(s)**：填入 `oob`
   - **API Permissions**：勾選 **Fantasy Sports** → 選 **Read**（唯讀即可，最安全）
3. 點擊 **Create App**，記下畫面提供的 **`Client ID`** 與 **`Client Secret`**。
4. 在本機專案資料夾執行授權精靈：
   ```powershell
   python scripts/yahoo_oauth_setup.py
   ```
5. 依照畫面指示貼上 `Client ID`、`Client Secret`，在自動打開的 Yahoo 視窗點「同意」，把顯示的驗證碼（Code）貼回終端機，程式就會印出 **`YAHOO_REFRESH_TOKEN`**！

> ⚠️ **安全提醒**：切勿把 `Client Secret` 或 `Refresh Token` 寫進程式碼或公開檔案（本專案 `.gitignore` 已自動排除 `.env` 與 `yahoo_token.json`）。

---

## 步驟三：把 3 組密鑰貼入 GitHub Secrets（啟動全自動 Yahoo 同步）

1. 到你的 GitHub Repo → **Settings → Secrets and variables → Actions** → 點 **New repository secret**，依序新增以下 3 筆：
   - `YAHOO_CLIENT_ID`
   - `YAHOO_CLIENT_SECRET`
   - `YAHOO_REFRESH_TOKEN`
2. 確認 **Settings → Actions → General → Workflow permissions** 已勾選 **Read and write permissions**（允許排程機器人自動將最新 JSON 寫回倉庫）。
3. 到 Repo 上方 **Actions** 分頁：
   - 點 `Sync Yahoo Fantasy D-League Data` → 右側按 **Run workflow** 馬上測試一次！
   - 綠燈跑完後，網站就會自動開始每 3 小時同步最新比分、傷兵名單與 FA 池，同時每小時更新最新 NBA 動態！

---

## 補充：若日後想換季（例如 2027–28 賽季）
只需修改 `.github/workflows/sync-yahoo-league.yml` 裡的 `YAHOO_LEAGUE_KEY`（改為新賽季的 `nba.l.<新LeagueID>`）即可繼續沿用整套自動化！
