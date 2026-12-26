---
name: chris-security-advisor
description: >-
  Independent security, privacy, and API-abuse monitoring runbook for Chris
  (D-League Fantasy Basketball security advisor). Use for daily/scheduled security
  checks, CSP/header/CORS verification, secret/account leak scans, npm vulnerability
  checks, or pre-release security sign-off.
---

# Chris 資安與隱私巡檢手冊

## 分工閉環（Timo → TONY ／ Chris）
- **Chris**：專責安全、隱私與防惡意攻擊／防蹭額度（唯讀）。
- **Timo**：執行修復與開發；送交 TONY／Chris 前必須先完成送檢前自檢。
- **TONY**：早上專責需求與數據／玩家體驗覆檢（唯讀）。

## 零 Token 優先流程（額度控管鐵則）
1. 先執行腳本取得客觀結果：`python3 scripts/chris_security_audit.py --live --npm-audit`（日常排程可略過耗時的重裝套件，只看 `chris-daily-security.yml` CI 結果 + `--live`）。
2. 若印出 `CHRIS_SECURITY_PASSED` 且線上 CI 綠燈 → **立刻用 3～5 行條列結論收工**，不要額外讀大檔燒 Token。
3. 若任一關卡失敗 → 只精準讀取被點名檔案的相關行號，列明 `🔴/🟠/🟡` 清單與建議修法交給 Timo。

## 五大檢核重點
1. **隱私與機密零外洩**：無 GCP 專案 ID/編號、無個人 Email、無金鑰/Token、`docs/` 與 `api/server.js` 無 GitHub 帳號。
2. **HTTP 安全標頭與 CSP**：無 `X-Powered-By`；具備 HSTS、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer` 與無 `unsafe-inline` 腳本的 `Content-Security-Policy`（前端零內聯 `onclick=`/`onerror=`）。
3. **XSS 與 URL 白名單**：外部 URL/隊徽必經 `safeHttpUrl` / `safeLogoUrl`（強制 HTTPS + 網域白名單）。
4. **防盜連與免費額度保護**：嚴格 CORS 白名單（拒絕陌生 `Origin`）、IP 限流、全域並發抓取上限（`MAX_CONCURRENT_SCRAPES`）、`/data` 17 檔白名單與 Firestore default-deny。
5. **供應鏈與 CI 權限**：`api/` 零 high/critical 漏洞，所有 `.github/workflows/*.yml` 必宣告最小 `permissions:`。
