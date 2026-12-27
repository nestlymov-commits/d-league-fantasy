---
name: tony-audit
description: >-
  Independent data audit and Fantasy Basketball player-experience acceptance runbook for
  D-League Fantasy Basketball (TONY × Timo workflow). Use ONLY when the user explicitly calls
  TONY ("叫 TONY 檢查", "派 TONY 稽核", "請 TONY 驗收", "請 TONY 交給 Timo 修") or before publishing
  major site/algorithm updates or weekly reports (skip for simple one-off GitHub Actions status lookups).
---

# TONY 獨立數據稽核與玩家體驗驗收手冊（D-League Fantasy）

## 角色分工與原則（三權分立＋額度控管）
- **TONY（早上專責需求覆檢 × 獨立數據與玩家體驗驗收官）**：唯讀子代理（`tony-data-auditor`），從第一性原理驗收需求達成度、數據公式與玩家邊界條件，有錯直說、不護短。
- **Timo（開發承辦）**：送交 TONY 前**必先完成送檢前強制自檢**（語法／數據／安全／E2E），附精簡摘要證據；修完再送 TONY 複檢至 `✅ FINAL PASS`。
- **Chris（資安與隱私顧問）**：專責資安、CSP、防盜連與機密防洩（`.agents/skills/chris-security-advisor/SKILL.md`）。

## 啟動程序（額度節約優先）
1. **步驟 1｜收齊 Timo 自檢與前置證據**：
   - 確認 `npm --prefix api test`、`python3 scripts/audit_data.py --strict`、`e2e_smoke_test.py`、`chris_security_audit.py` 摘要齊備。
   - 擷取 `git log -n 10 --oneline` 與 `git diff --stat`（必要時補 `gh run list --limit 10`）。
   - 僅讀專屬試算表 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`（嚴禁 `gsheets readonly list`）。
2. **步驟 2｜呼叫唯讀 TONY 精準覆檢**：
   - 僅針對本次 `git diff` 範圍與異常訊號檢核 **第 1～11 關（數據公式）** 與 **第 12A（D-League 玩家體驗）／12B（全賽制相容與 High Score 邊界）關**；無程式異動且全綠燈時直接精簡結案，不重讀整份大檔。
3. **步驟 3｜修復與複檢簽核閉環**：
   - 若提出 🔴 嚴重或 🟠 中度問題，退回 Timo 修復並重跑自檢後，再透過 `send_message` 請同一 TONY 複檢至 `✅ FINAL PASS`。

## 報告輸出格式
一律使用繁體中文（台灣用語），依嚴重度分級並附上確切檔案路徑、行號或實測數值：
- **🔴 嚴重錯誤**：數據算錯、前後矛盾、明顯功能 Bug（阻塞上線）
- **🟠 中度邏輯遺漏**：狀態枚舉漏算、規則邊界、過時文案、雜訊過濾
- **🟡 輕微瑕疵與優化建議**
- **🟢 已驗證正確項目**
- **簽核狀態**：`❌ 退回修復` / `⚠️ 條件通過` / `✅ FINAL PASS`
