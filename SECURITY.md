# 資安政策與漏洞回報｜Security Policy

本專案採**公開匿名、零帳號密碼、唯讀公開資料**架構，致力於保護所有盟友與訪客的瀏覽安全與隱私。

## 資安架構原則｜Security Architecture

- **零帳密與公開匿名**：不儲存任何使用者密碼、Cookie、Token 或個人身分資訊（個人檢視視角僅存於訪客本機瀏覽器 `localStorage`）。
- **嚴格安全標頭與隔離**：`api/server.js` 強制啟用 CSP（`script-src 'self'; script-src-attr 'none'`，全站零 inline event handler）、HSTS、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`、CORS 白名單、請求並發上限與 `/data/` 檔案白名單。
- **Firestore 最小權限**：`api/firestore.rules` 採用 default-deny（`allow read, write: if false;`），僅允許後端透過 Admin SDK 讀寫快取。
- **供應鏈與自動化稽核**：
  - 每日執行 `chris-daily-security.yml`（靜態外洩掃描、線上標頭／CORS 驗證、`npm audit`、CISA KEV／OSV 情資追蹤與上游修復監控）。
  - 持續執行 `security-codeql-osv.yml`（CodeQL SAST、Gitleaks 機密掃描、OSV-Scanner 依賴掃描）與 Dependabot 每週套件更新檢查。
  - 所有 GitHub Actions 工作流皆採最小權限（明確宣告 `permissions:`）。

## 支援版本｜Supported Versions

| 分支 / 服務 | 支援狀態 |
| :--- | :---: |
| `main` 分支（GitHub Pages & Cloud Run 線上服務） | ✅ 支援中 |
| 歷史提交 / 非 `main` 測試分支 | ❌ 不提供安全更新 |

## 通報漏洞｜Reporting a Vulnerability

> **請勿直接公開開啟 Issue 揭露尚未修復的資安漏洞。**
> **Please do NOT open a public issue for undisclosed security vulnerabilities.**

請改用 GitHub 原生私密通報功能：

1. 前往本儲存庫的 **Security** 分頁。
2. 點選 **Advisories** → **Report a vulnerability**（Private Vulnerability Reporting）。
3. 請簡述受影響檔案／端點、重現步驟與潛在影響（請勿附上真實金鑰或他人的個人資料）。

我們會在確認通報後盡速評估風險等級（P0 / P1 / P2），並透過安全更新 PR 修復與公開致謝（除非通報者希望匿名）。
