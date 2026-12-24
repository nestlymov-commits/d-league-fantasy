# D-League Fantasy Basketball 管理專案與聯盟戰情室

本專案用於集中管理 **Yahoo Fantasy Basketball — D-League（2026–27 賽季）** 的聯盟資料、即時比分、9-Cat 數據分析、Keeper 與選秀權紀錄，並內建 **零建置純靜態聯盟官網與 GM 戰情室**（`docs/`），透過 GitHub Actions 24 小時全自動更新並部署於 GitHub Pages。

- **線上聯盟戰情室**：https://nestlymov-commits.github.io/d-league-fantasy/
- **Yahoo 聯盟網址**：https://basketball.fantasysports.yahoo.com/nba/1116
- **賽制**：12 隊 H2H 9-Cat（啟用 Keeper、NTR 與選秀權交易；每週 4 次撿人、2 格 IL）

## 網站核心模組（`docs/`）
全站採 **100% 公開中立視角**（個人檢視球隊僅存於瀏覽器 `localStorage`），支援 PWA 安裝、全域 744 位 NBA 球員搜尋與 PNG 戰報卡匯出：

1. **☀️ 今日戰情**：賽前傷兵與出賽狀態速報、Next Man Up 受惠替補、Last Night 焦點球星、NBA 球員最新動態。
2. **🏆 戰績與對戰**：12 隊即時戰績榜、本週 6 組 9-Cat 即時盒狀比分、Sunday 9-Cat 結算預測器、逐週歷史走勢與賽程運氣榜。
3. **🎯 市場與陣容**：12 隊現役陣容與 IL 狀態檢核、Top 75 自由球員／Waiver 池、L7 / L14 近期狀態熱度、聯盟交易與撿放動態。
4. **📊 策略分析室**：Hashtag 風格 9-Cat Punt Z-Score 引擎、1v11／All-Play 模擬、Scouting / Trade Finder、真實出手量加權交易與抓放試算機、**⚡ 4 次撿人策略最佳化（Streaming Optimizer）**。
5. **📜 聯盟檔案**：Keeper 27–28 續留代價追蹤、選秀權交易台帳、歷屆冠軍名人堂與 26–27 現行規章。

## 目錄結構

```text
d-league-fantasy/
├── GEMINI.md                         # 專案專屬規則、隱私中立原則與 Timo × TONY 分工制度
├── README.md                         # 專案總覽與快速啟動指南
├── DEPLOY_GUIDE.md                   # GitHub Actions 7 條自動排程與部署維護說明
├── .github/workflows/                # 雲端自動化排程、每週預建／歸檔與 TONY E2E 品質門神
├── .agents/skills/                   # 專案專屬 Skill 技能包（4 套）
│   ├── timo-fantasy-dev/             # 開發工程手冊與踩坑紅線
│   ├── tony-audit/                   # 獨立唯讀數據與排程 11 關稽核手冊
│   ├── ui-ux-pro-max/                # 開源 UI/UX 設計規範與圖表搜尋引擎（已安全稽核）
│   └── dleague-gm-coach/             # 自建 GM 實戰決策教練（含 gm_brief.py 與規章權重表）
├── data/                             # 原始與衍生結構化資料庫（聯盟、744 球員、生涯歷季、新聞、傷兵）
├── docs/                             # 純靜態網頁（HTML/CSS/Vanilla JS + PWA + 離線 .js 備援）
│   ├── index.html                    # 網站入口
│   ├── styles.css                    # 深色運動數據儀表板樣式（RWD）
│   ├── app.js                        # 五大分頁與分析引擎（含 4 次撿人策略最佳化）
│   └── data/                         # 與 data/ 同步之前端 JSON 與離線備援 JS
├── scripts/                          # Python 同步、分析、每週維運、Google Sheet 匯出、稽核與 E2E 腳本
│   ├── audit_data.py                 # TONY 自動數據品質與守恆門神（--strict）
│   ├── e2e_smoke_test.py             # 無頭瀏覽器前端 E2E 冒煙測試
│   ├── weekly_ops.py                 # 週六賽前 2 天預建戰報與週一換週自動歸檔腳本
│   ├── sync_yahoo_public.py          # Yahoo 聯盟戰績、陣容與 FA 池同步
│   ├── sync_yahoo_matchups.py        # 本週 6 組即時 9-Cat 對戰比分同步
│   ├── sync_pregame_status.py        # 賽前傷兵與今日賽程同步
│   ├── fetch_nba_news.py             # NBA 球員新聞同步與所屬標註
│   ├── sync_all_nba_players.py       # 全 NBA 744 名球員清單同步
│   ├── sync_career_history.py        # 744 名球員歷季生涯數據同步
│   ├── build_player_analytics.py     # 9-Cat Z-Score / Punt / Next Man Up 分析建置
│   ├── build_league_data.py          # 彙整主資料並雙輸出至 docs/data/
│   └── sync_gsheet_all.py            # 雙模式（CLI / Service Account）一鍵同步 8 分頁 Google Sheet
├── records/
│   └── keepers-and-picks.md          # Keeper 規則、保留名單與選秀權交易台帳
└── reports/
    └── weekXX-matchups.md            # 每週對戰預覽與戰報
```

## 本機檢視與品質驗證

- **本機預覽**：在專案根目錄執行 `python3 -m http.server 8000 -d docs`（或直接雙擊 `docs/index.html` 離線檢視）。
- **完整品質檢查（推送前必跑）**：
  ```bash
  python3 -m py_compile scripts/*.py .agents/skills/dleague-gm-coach/scripts/*.py
  python3 scripts/audit_data.py --strict
  ```
- **雲端排程與部署細節**：詳見 [DEPLOY_GUIDE.md](./DEPLOY_GUIDE.md)。
