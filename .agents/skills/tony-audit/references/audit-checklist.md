# TONY 11 大稽核關卡明細（按需讀取）

> 本檔由 `.agents/skills/tony-audit/SKILL.md` 抽離，僅在執行完整 TONY 稽核或修復特定關卡時讀取。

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
- 檢查 `data/nba-news.json` 無 WNBA／NFL／CFP／`/betting/` 雜訊、所有格 `'s` 不阻斷球員比對（如 `Luka Dončić's`）、FA 比對涵蓋全 NBA 可用球員。

### 9. 雲端排程健康度巡檢（Ops Watch）與前端 E2E 門神
- 檢查 7 條 GitHub Actions 排程與最新 commit 時間戳是否正常推進、有無卡住或中斷：
  - `sync-pregame-status.yml`（賽前 06:00–11:40 TST 20m，其餘 2h）
  - `sync-live-matchups.yml`（比賽時段 30m）
  - `sync-nba-news.yml`（1h）
  - `sync-yahoo-league.yml`（3h，含 `sync_recent_form.py`）
  - `sync-career-history.yml`（每日 20:25 UTC = 04:25 TST）
  - `weekly-ops.yml`（週六 10:00 TST 預建戰報、週一 16:45 TST 換週歸檔與 Google Sheet 同步）
  - `tony-e2e-gate.yml`（前端、Layer 1 契約測試與稽核檔異動時自動執行）
  - `multi-league-canary.yml`（每週一 10:00 TST 非阻塞巡檢真實 Yahoo 公開盟 DOM 健康度）
- 檢查 `data/` 與 `docs/data/`（含 `.json` 與 `.js` fallback）內容完全同步，且未發生時間序列資料回滾。

### 10. 隱私匿名與 Google Sheet 一致性／隔離紅線
- **匿名中立**：全站程式碼、JSON、commit 作者與文件不得洩漏使用者個人身分或預選特定球隊為站長隊伍。
- **Google Sheet 隔離**：僅允許讀寫專案專屬試算表 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`，嚴禁執行 `gsheets readonly list` 或修改分享權限；依主代理提供之專屬試算表唯讀快照，稽核各分頁（名人堂、交易台帳、全 NBA 名單、生涯歷季）是否與專案最新資料一致。

### 11. 週報與戰報影片事實查核（發布週報／影片時加檢）
- 核對 `reports/` 或 `video/` 內的文字週報、影片腳本與字幕中所有隊名、戰績、單週 9-Cat 數據、GM 交易／撿人異動與 NBA 傷兵狀態，是否與 `data/league-data.json`、`data/weekly-history.json` 及 `data/trends-and-transactions.json` 完全一致，無誇張誤植或過時數據。

### 12A. Fantasy Basketball 玩家體驗驗收（第二階段｜D-League 真實 GM 視角）
1. **操作動線與可理解性**：
   - 從「想看本週賽況 → 找撿人／補場 → 試算交易 → 查規則與術語」檢視頁籤切換、手機版操作（44px 觸控、無橫向溢出）與台灣球友白話說明（術語辭典、`?` 提示）是否順暢易懂。
2. **賽制與真實規則貼合度**：
   - 確認 11 先發 + 2 BN + 2 IL、每週 4 次撿人（`Daily - Today`）、輕賽日（≤6 場）、Keeper 漲價／NTR 與 W21–23 季後賽規則在前端互動與文案上均無誤導。
3. **傷病名單／讓渡／交易邊界條件**：
   - **傷病名單（IL）**：`O/INJ/OFS` 可進 IL 免丟人直撿、`Q/D/GTD` 不可進 IL、健康球員佔 IL 格鎖死 Add/Drop 警示、已移入 IL 球員不可再被建議釋出。
   - **讓渡名單（Waiver）**：區分可秒撿 FA 與 1 天 Waiver 保護期球員（Continual rolling list 排序提醒）。
   - **交易（Trade）**：1v1 / 2v1 / 3v2 雙方名單人數變化、無出賽數據球員提示、選秀權嚴格對應制與 Punt 切換後判讀是否符合實戰邏輯。

### 12B. Yahoo 全賽制相容性與 High Score 演算法邊界查核（方案 A）
1. **Layer 1 契約測試（`npm --prefix api test`）**：12 組官方 HTML 情境全綠，涵蓋 6 種官方賽制（`h2h_cat`、`h2h_one_win`、`h2h_points`、`points_only`、`roto`、`high_score`）、多分區合併、`NA`/`IL+`/`GF`/`FC` 席位、2 段 `W-L`、`Weekly Lock`、`Continuous Waivers`、`Max Moves = 0` 與 `Pre-Draft`。
2. **Layer 2 多賽制 E2E（`scripts/e2e_smoke_test.py`）**：確認所有積分賽制（`High Score`、`H2H Points`、`Points Only`）全分析子頁絕不誤落回 `9-Cat`；確認 `NA` 席位不誤觸 IL 鎖人；確認 `Points Only` / `Roto` 正確隱藏對戰子頁；確認 390px 手機版 High Score 頁面零橫向溢出。
3. **High Score 演算法透明度與紅線**：
   - 統計模型估算（Order Statistics `Peak(k)`、`≥50` 炸分機率）必明確標示「統計模型估算」。
   - 必置頂「撤下已得分先發將永久歸零」警示；交易試算採先發陣容集中淨變化（不等量交易補入 FA 基準）；抓放試算區分「升級先發」與「僅坐板凳（Δ=0）」。
4. **Layer 3 金絲雀巡檢**：週期追蹤 `.github/workflows/multi-league-canary.yml` 報告，若出現真實 Yahoo DOM 改版警訊即派 Timo 跟進修復。

