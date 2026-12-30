# BasketHub（NBA Fantasy 戰情室）長期普及與持續精進藍圖

> **定案方向**：品牌定位 **1B（BasketHub 通用主入口）** ＋ 路線策略 **2C（雙軌平衡推進）** ＋ **四層 PDCA 自動化反覆驗證排程**。

---

## 一、品牌定位與雙入口策略（1B）

| 入口 | 預設模式 | D-League 直達方式 | 定位 |
| :--- | :--- | :--- | :--- |
| `https://fb-yahoo-baskethub.cloud.run/` | **BasketHub 全 NBA 通用模式（`league=nba`）** | `/l/1116`、`/?league=1116` 或一鍵切換 | 面向所有中文 NBA Fantasy 玩家（含私人 Yahoo / ESPN / Sleeper 聯盟） |
| GitHub Pages 靜態站 | D-League（`#1116`） | 預設即達；`?league=nba` 或一鍵切換通用模式 | 保留既有盟友書籤零破壞相容 |

- **公開匿名中立紅線**：全站維持 100% 公開中立，個人自訂名單與聚焦球隊僅存於使用者瀏覽器 `localStorage`，絕不寫入追蹤檔案。

---

## 二、四層 PDCA 自動化反覆驗證飛輪

```mermaid
flowchart LR
    P["1. Plan 假設與 KPI"] --> B["2. Build 最小增量 (Timo)"]
    B --> V["3. Verify 四維把關<br/>TONY · Chris · Maya · Owen"]
    V --> S["4. Ship PR + CI → Pages / Cloud Run"]
    S --> M["5. Measure 客觀回測<br/>eval_predictions.py → eval-log.json"]
    M --> P
```

| 層級 | 執行頻率（TST） | 執行代理／工作流 | 驗證重點與產出 |
| :--- | :--- | :--- | :--- |
| **L1 日常守門** | 每日 08:30 / 09:00 | Chris + TONY | 機密／隱私零外洩、威脅情資、數據守恆、24h diff 玩家體驗審查 |
| **L2 每週實戰回測** | 每週一 10:00 / 16:45 / 18:00 | `multi-league-canary.yml` + `weekly-ops.yml` + `scripts/eval_predictions.py` | 跨賽制活體聯盟探針；自動保存週中預測快照並比對週一結算結果（9-Cat 命中率、MAE、NMU 替補與低買高賣兌現率），輸出 `data/eval-log.json` 與 `reports/eval-summary.md` |
| **L3 雙週衝刺閘門** | 每 2 週 1 個小版本 | Timo → TONY + Chris + CI | PR 必過 `TONY Frontend E2E & Data Quality Gate`（Layer 1–3）與 `Security SAST, Secrets & OSV Scan`（CodeQL / Gitleaks / OSV） |
| **L4 月度架構回顧** | 每月 1 日 10:00 | Owen × Maya | 檢視前端體積與首屏 LCP 預算、免費額度水位、手機 390px 體驗密度、預測準確率趨勢，產出下月 Top 3 優化清單 |

---

## 三、分階段長期路線圖（Phase I – IV，策略 2C）

### Phase I｜普及門檻解除與回測閉環（第 1–4 週・地基期）
- **Sprint 1A（本次執行）**：
  - [x] 建立 `ROADMAP.md` 長期治理藍圖。
  - [x] 建立零相依預測回測引擎 `scripts/eval_predictions.py`，整合進 `weekly-ops.yml` 並產出 Week 10 基線快照。
  - [x] 啟用「每週一 18:00 TST 回測與 Canary 總檢」與「每月 1 日 10:00 TST Owen × Maya 健檢」排程（`multi-league-canary.yml` + `monthly-owen-maya-audit.yml`）。
  - [x] 實作 **1B BasketHub 全 NBA 通用模式（`?league=nba` / `/nba`）** 與 **私人聯盟自訂名單（`localStorage`）**，服務非公開 Yahoo／ESPN／Sleeper 玩家。
  - [x] 補齊 Open Graph / Twitter Card 社群預覽圖（`docs/icons/og-card.png`）與更新 `docs/manifest.json`。
  - [x] 新增通用模式＋自訂名單 Playwright E2E 回歸驗證（含手機 390px 零溢位與零 D-League 資訊外洩）。
- **Sprint 1B（本次執行）**：
  - [x] 全 NBA 自由交易／球員比較器與交易試算 URL Hash 一鍵分享還原（`#cmp=...`）。
  - [x] `api/test/canary_runner.js` 補強 6 大官方賽制覆蓋率摘要（`CANARY_COVERAGE`），搭配每週一 Canary 監控。
  - [x] 零建置漸進模組化第一步：抽離 `docs/js/roster-utils.js` 與 `docs/js/share-codec.js`（經典 `defer` + `window.__BASKETHUB__`，相容 `file://` 雙擊與嚴格 CSP）。
- **Phase I DoD**：私人聯盟玩家可於 30 秒內貼上名單完成診斷；`eval-log.json` 連續產出真實結算回測數據。

### Phase II｜NBA Fantasy 資訊維度深化（第 5–10 週・資訊護城河期）
- [x] **DvP（Defense vs. Position）對手防位強弱表**，整合進今日賽程與 Streaming FA 推薦（`scripts/sync_dvp.py` + `nba-dvp.json`）。
- [x] **上場時間／球權斜率與 Per-36**（L7 / L14 `MPG` 斜率、`FGA/min`、`usgProxy` 動能指標與 Per-36 一鍵切換）。
- [x] **B2B 連戰與輪休風險警示**，搭配 **Projected Starting Lineups（先發五人預測）** 與傷兵回歸時間線（`docs/js/start-sit-engine.js`）。
- [x] **每日 Start / Sit 決策建議卡**（滿賽日依落後比項＋DvP＋盤口 O/U＋B2B 風險排序）。
- **Phase II DoD**：`eval_predictions.py` 回測顯示新指標加入後，Streaming／NMU 命中率優於 Phase I 基準線，且雲端免費額度與 LCP 維持達標。

### Phase III｜跨平台整合與社群普及（第 11–18 週・擴散成長期）
- [ ] **Sleeper NBA 官方公開 API 原生整合**（免爬蟲支援 Lock-In / Game Pick）。
- [ ] **季後賽與 Silly Season 專區**（支援自訂 W19–W23 賽程矩陣與擺爛練兵／輪休預警）。
- [ ] **全 NBA 通用版每週內容飛輪**（Sam 主編驅動，100% 匿名中立可公開轉發至 PTT / Discord / LINE）。
- [ ] 頁尾輕量 GitHub Issue 回饋與新賽制許願通道。
- **Phase III DoD**：至少支援 2 大平台（Yahoo 公開＋Sleeper 原生）＋通用自訂名單模式。

### Phase IV｜休賽季選秀與全年長青閉環（第 19–26 週・選秀期）
- [ ] **季前選秀戰情室（Draft Kit）**：ADP 價值差、互動 Punt 模擬選秀板、Auction 美元估值、Keeper / Dynasty 年齡折價。
- [ ] 輕量 Service Worker 離線快取增強與雙語（`zh-Hant` / `en`）架構評估。

---

## 四、量化衡量指標（KPI 基準）

| 維度 | 追蹤指標 | 目標基準 |
| :--- | :--- | :--- |
| **預測品質** | 9-Cat 單項預測命中率、對戰勝負準確率、計數 MAE、NMU 與低買高賣兌現率 | 由 `eval-log.json` 每週追蹤，每 2 個 Sprint 穩定改善 |
| **跨賽制覆蓋** | Layer 1 契約測試數、Layer 3 Canary 覆蓋賽制數 | Yahoo 6 賽制 + BasketHub 通用模式 + Sleeper，CI 綠燈率 ≥ 98% |
| **效能與成本** | 390px 手機零橫向溢出、核心首屏體積、Cloud Run / Firestore 免費額度水位 | 核心 JS/JSON gzip 後 < 400KB，雲端成本維持免費額度內 |
| **安全性** | 靜態資安、CodeQL、Gitleaks、OSV、匿名隔離 | 零 🔴 漏洞、零個人身分或私密試算表外洩 |
