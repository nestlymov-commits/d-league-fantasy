# Yahoo 官方 OAuth 2.0 申請指引與私人聯盟架構藍圖

> 本文件為公開匿名技術藍圖，不含任何個人帳號、Email、Token、Client Secret 或雲端專案識別碼。目前私人聯盟 OAuth 功能**尚未啟用程式碼**，待 Yahoo 官方核准並核發憑證後再進入實作階段。

---

## 1. 2026 Yahoo Fantasy Sports API 政策實況

- **取消自助開通**：Developer Portal 僅建立 App 取得 Client ID 並不會自動啟用 Fantasy Sports 權限；必須提交申請表並完成 API 使用協議人工審核（無保證 SLA，實務上常需數週）。
- **新 App 僅核發唯讀權限**：目前核准的新應用程式通常僅開放唯讀 scope（`fspt-r`），不提供寫入排陣／自動撿人／交易送出等權限。
- **Scope 與開通延遲常見現象**：收到核准通知後，若 OAuth 授權頁出現 `invalid_scope` 或呼叫回傳 `403`，多屬官方尚未將 `fspt-r` 綁定至該 Client ID，需回信提供 App ID 與錯誤訊息請客服確認啟用。
- **能力邊界**：
  - 官方 API **強項**：讀取私人聯盟（Private Leagues）、指定日期歷史陣容、FAAB 剩餘預算與當日球員數據。
  - 官方 API **限制**：不提供球員剩餘賽季預測（ROS），仍須搭配公開端點（如 `S_PSR`）與全 NBA 共用底庫。
- **現階段建議**：公開聯盟持續優先採用免登入公開端點；官方 OAuth API 專責解鎖未來的「私人聯盟唯讀檢視」。

---

## 2. Yahoo Developer 申請表英文填寫範本（Copy-Paste Ready）

```text
Application Name:
BasketHub Fantasy Companion

Application Type:
Web Application

Homepage URL:
https://fb-yahoo-baskethub.cloud.run

Redirect URI (OAuth Callback URL):
https://fb-yahoo-baskethub.cloud.run/api/auth/yahoo/callback

Requested API Permission / Scope:
Fantasy Sports - Read (fspt-r) — strictly read-only

Intended Use Description:
BasketHub Fantasy Companion is a non-commercial, read-only web dashboard built for Yahoo Fantasy Basketball managers. Users who explicitly sign in with their own Yahoo account can view their private league standings, live matchups, rosters, transactions, and draft results alongside personal analytics (9-Cat Z-score, schedule balance, start/sit tips, and trade evaluation). The application does NOT submit roster moves, add/drop claims, or trades, and does NOT sell, redistribute, or expose any user's private league data to other users.

Data Caching, Rate Limiting & Privacy Commitment:
- Strictly read-only OAuth 2.0 Authorization Code flow using per-user encrypted tokens stored server-side.
- Strict per-user session isolation: private league payloads are never stored in shared/public caches.
- Aggressive TTL caching (5 min during active NBA game hours, 15 min off-peak, 7 days for completed weeks), request coalescing, and exponential backoff / stop-on-429 to minimize Yahoo API traffic.
- One-click disconnect deletes the user's OAuth tokens and private session immediately.
```

> **送件提醒**：
> - 若審核表要求填寫聯絡方式或隱私權政策網址，請自行於 Yahoo 後台填報（**切勿提交至公開 Repo**）。
> - 送出後保留 App ID 與審核信件，以便核准後比對 `fspt-r` 是否已正式綁定。

---

## 3. 私人聯盟 OAuth 2.0 端對端架構

```mermaid
sequenceDiagram
  autonumber
  actor User as "玩家瀏覽器"
  participant API as "BasketHub API (Cloud Run)"
  participant Store as "Firestore (加密隔離層)"
  participant Yahoo as "Yahoo OAuth / Fantasy API"

  User->>API: GET /api/auth/yahoo/start
  API->>Store: 寫入短效 CSRF state (5m TTL)
  API-->>User: 302 導向 Yahoo 授權頁 (scope=fspt-r, state)
  User->>Yahoo: 登入並同意唯讀授權
  Yahoo-->>User: 302 Callback (?code=...&state=...)
  User->>API: GET /api/auth/yahoo/callback
  API->>Store: 驗證並銷毀一次性 state
  API->>Yahoo: POST /oauth2/get_token (換取 access/refresh token)
  API->>Store: AES-256-GCM 加密儲存 Token（獨立 user_tokens 集合）
  API-->>User: Set-Cookie session (HttpOnly; Secure; SameSite=Lax)

  User->>API: GET /api/private/league/:id (附帶 Session Cookie)
  API->>Store: 讀取本人 Token；若過期則以單飛鎖 Refresh
  API->>Yahoo: GET /fantasy/v2/league/{key}/... (Bearer Token)
  Yahoo-->>API: XML / JSON 私人聯盟資料
  API-->>User: 僅回傳本人可讀資料（Cache-Control: private, no-store）
```

### 關鍵設計重點
- **與公開盟徹底分軌**：公開盟沿用免登入快取池（`league_cache`）；私人盟資料**絕不進入共用快取**，回傳標頭固定 `Cache-Control: private, no-store` 且 `Vary: Cookie`。
- **單飛 Refresh 鎖**：同一使用者並發請求時僅刷新一次 `refresh_token`，防止 Yahoo 作廢舊 Token 造成競態登出。
- **最小欄位落地**：預設僅保存加密後的 Token 與短效 Session ID，不長期儲存私人聯盟成員名單或個資。

---

## 4. 資安紅線（Chris）與免費額度（Owen）檢核表

| 面向 | 強制要求 | 驗證方式 |
| :--- | :--- | :--- |
| **密鑰保護** | `YAHOO_CLIENT_ID`、`YAHOO_CLIENT_SECRET`、`YAHOO_TOKEN_ENC_KEY` 一律存放 Cloud Secret Manager，嚴禁寫入 Git 或前端 JS。 | `chris_security_audit.py` 掃描零外洩 |
| **CSRF / XSS / Cookie / PKCE** | 強制驗證一次性 `state` 並綁定發起端短效 Pre-auth `HttpOnly` Cookie（防 Login CSRF），且若 Yahoo 授權端點支援則啟用 PKCE（`S256`）；Session Cookie 設定 `HttpOnly; Secure; SameSite=Lax; Path=/`；嚴禁將 Token 存入 `localStorage`。 | 滲透測試與標頭檢查 |
| **資料隔離（IDOR 防護）** | `/api/private/*` 必先驗證 Session，再向 Yahoo API 以**該使用者本人 Token** 取數；絕不允許用他人的 League Key 跨權讀取快取。 | 跨帳號 403/404 負向測試 |
| **防濫用與 429** | 私人端點套用單人速率限制＋3 分鐘手動刷新冷卻；遇 `429` 立即停止重試並回 `Retry-After`。 | 壓測與單元測試 |
| **撤銷與刪除** | 提供 `POST /api/auth/yahoo/disconnect`，一鍵清除 Session Cookie 與 Firestore 加密 Token。 | E2E 驗證撤銷後必回 `401` |
| **免費額度守門** | 不長期落盤大量私人聯盟文件（只做記憶體短快取＋極少量加密 Token 文件），確保 Firestore 讀寫維持零超支。 | Owen FinOps 月檢 |

---

## 5. 取得 Yahoo 核准後的開工清單

1. 於 Cloud Secret Manager 建立密鑰：`YAHOO_CLIENT_ID`、`YAHOO_CLIENT_SECRET`、`YAHOO_TOKEN_ENC_KEY`（32-byte random base64）與 `YAHOO_OAUTH_REDIRECT_URI`。
2. 確認 Feature Flag：`YAHOO_OAUTH_ENABLED=true` 才註冊 `/api/auth/yahoo/*` 與 `/api/private/*` 路由（未核准前預設關閉）。
3. 新增後端模組：
   - `api/yahooOAuth.js`：OAuth 換票、`state` 驗證、AES-256-GCM 加解密、單飛 Refresh 鎖與 Disconnect。
   - `api/yahooApiParser.js`：解析 Yahoo Fantasy v2 XML/JSON（`user/games/leagues`、`settings`、`standings`、`scoreboard`、`teams/roster`、`transactions`、`draftresults`），輸出對齊現有統一 Schema。
4. 前端整合：於聯盟切換彈窗新增「🔐 連結私人聯盟（Yahoo 官方唯讀授權）」按鈕與一鍵中斷授權控制項。
5. 驗證與簽核：補齊 Mock OAuth/XML 單元測試、`chris_security_audit.py --live`、Chris 紅隊複核與 TONY 數據一致性驗收後，再正式對外開放。
