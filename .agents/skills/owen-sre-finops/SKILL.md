---
name: owen-sre-finops
description: >-
  On-demand read-only Cloud SRE and FinOps runbook for Owen (D-League Fantasy Basketball).
  Use when the user calls Owen ("叫 Owen 查額度", "請 Owen 看效能") or when modifying api/
  (Cloud Run / Firestore), GitHub Actions cron schedules, scraping concurrency, or frontend bundle/data sizes.
---

# Owen 雲端效能與免費額度巡檢手冊

## 分工定位（與 Chris 互補）
- **Chris**：安全標頭、CSP/CORS、XSS/URL 白名單、機密外洩與防惡意盜連。
- **Owen**：Cloud Run 免費額度與冷啟動、Firestore 讀寫次數、上游 429 限流、GitHub Actions 分鐘數、前端載入速度（LCP）。

## 零 Token 優先流程
1. 先檢查客觀指標：`.github/workflows/*.yml` cron 頻率、`gh run list --limit 15` 執行耗時與失敗率、`docs/data/` 檔案大小與 `api/server.js` 快取設定。
2. 全部健康 → 精簡 4～6 行結案；發現異常或更動 `api/`／排程 → 僅針對相關段落提出具體量化調整建議交由 Timo。

## 五大巡檢維度
1. **Cloud Run 與免費額度**：確認記憶體／CPU 上限、併發設定、`max-instances` 上限（防爆帳單）與冷啟動依賴精簡度（`api/package.json`）。
2. **Firestore 與快取策略**：檢查快取 TTL、單次查詢讀寫次數，避免高頻輪詢把免費額度打滿。
3. **上游抓取抗限流**：確認 Yahoo／ESPN 請求具備逾時（timeout）、並發上限（`MAX_CONCURRENT_SCRAPES`）與錯誤退避／舊檔保留機制。
4. **GitHub Actions 排程效率**：檢查各 `.yml` 是否錯峰、共用 `concurrency: dleague-data-push`、無無意義每小時重跑已飽和任務（如 `sync-career-history.yml` 每日一次）。
   - **NBA 跨時區排程覆蓋鐵則**：即時比分須涵蓋美東冬夏令早開（台灣 `07:00`）與西岸 OT／結算收尾（台灣 `15:30`）；賽前傷兵延至 `12:40` 覆蓋西岸 Late Scratch；週末凌晨早場（台灣週六～一 `01:00–07:00`）採週末限定排程、平日凌晨停跑；排程分鐘錯開整點 `:00` 避開 GitHub Actions 排隊。
   - **零空 Commit 原則**：高頻同步腳本（如 15 分鐘即時比分）須比對實質資料 diff，數值未變動時不得僅因時間戳改寫檔案或產出空 commit。
5. **前端載入效能（LCP）**：確認核心首頁資料與次要大檔（`all-players`、`player-analytics`、`career-history`）維持兩階段延遲載入，不阻塞首屏渲染。
