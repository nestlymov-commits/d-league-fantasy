# D-League Fantasy Basketball 管理專案與聯盟網站

本專案用於集中管理 **Yahoo Fantasy Basketball — D-League（2026–27 賽季）** 的聯盟資料、戰績追蹤、Keeper 與選秀權紀錄，並內建**純靜態聯盟官網與 9-Cat 數據分析室**（`docs/`）。

- **聯盟網址**：https://basketball.fantasysports.yahoo.com/nba/1116
- **賽制**：12 隊 H2H 9-Cat（啟用 Keeper 與選秀權交易）

## 目錄結構

```text
d-league-fantasy/
├── GEMINI.md                     # 專案專屬規則（自動載入聯盟設定與分析準則）
├── README.md                     # 專案說明
├── data/
│   ├── league-config.json        # 聯盟規則與 12 支球隊基本設定
│   ├── league-data.json          # 網站主資料檔（戰績、9-Cat 數據、對戰、名單、Keeper、交易）
│   └── standings-week08.csv      # Week 8 結算戰績快照
├── docs/                         # 純靜態網頁（可直接部署至 GitHub Pages / Vercel / Cloudflare Pages）
│   ├── index.html                # 網站入口（支援直接雙擊開啟或 HTTP 靜態託管）
│   ├── styles.css                # 深色運動數據儀表板樣式（RWD 支援手機）
│   ├── app.js                    # 戰績榜、本週對戰、9-Cat 分析室、陣容與 Keeper 模組
│   └── data/
│       ├── league-data.json      # 供線上網頁讀取的同步資料檔
│       └── league-data.js        # 供本機直接開啟 index.html 使用的離線備援資料
├── scripts/
│   └── sync_web_data.py          # 將 data/league-data.json 同步至 docs/data/
├── records/
│   └── keepers-and-picks.md      # Keeper 名單與選秀權交易追蹤表
└── reports/
    └── week09-matchups.md        # Week 9 對戰組合與追蹤紀錄
```

## 檢視與更新網站

- **本機快速檢視**：直接雙擊開啟 `docs/index.html`，或在專案根目錄執行 `python -m http.server 8000 -d docs` 後開啟 `http://localhost:8000`。
- **更新資料**：更新 `data/league-data.json` 後執行 `python scripts/sync_web_data.py` 即可同步前端資料。
- **免費部署上線（分享給盟友）**：
  - **GitHub Pages**：推送到 GitHub Repo 後，於 Settings → Pages 將 Source 設為 `main` 分支的 `/docs` 資料夾即可上線。
  - **Vercel / Cloudflare Pages**：直接將 `docs/` 資料夾拖拉或連結 Repo 部署（免建置指令）。
