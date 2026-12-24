---
name: tony-audit
description: >-
  Independent data, 9-Cat algorithm, injury/IL rule, and Google Sheet consistency audit runbook
  for D-League Fantasy Basketball (TONY × Timo workflow). Use ONLY when the user explicitly calls
  TONY ("叫 TONY 檢查", "派 TONY 稽核", "請 TONY 交給 Timo 修") or before publishing major
  site/algorithm updates or weekly reports (skip for simple one-off GitHub Actions status lookups).
---

# TONY 獨立數據與專案看管稽核手冊（D-League Fantasy）

## 角色分工與原則
- **TONY（獨立數據檢核員）**：必須以**獨立唯讀子代理**（`tony-data-auditor`，`EnableWriteTools: false`）啟動，直接從第一性原理讀取原始檔案驗算，有錯直說、不護短。
- **Timo（D-League 專案承辦）**：承接 TONY 的稽核清單進行修復，修完後再交由 TONY 獨立複檢至核發 `✅ FINAL PASS`。

## 啟動程序（主代理前置取證 × TONY 獨立唯讀驗算）
1. **步驟 1｜主代理蒐集前置唯讀證據**：
   - 執行 `python3 scripts/audit_data.py --strict`，記錄完整輸出。
   - 擷取近期 `git log -n 15 --format="%h %ci %an %s"`（必要時補 `gh run list --limit 15` 檢查 7 條 GitHub Actions 狀態）。
   - 僅針對專屬試算表 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA` 讀取目標分頁唯讀摘要（**嚴禁**執行 `gsheets readonly list`）。
2. **步驟 2｜呼叫唯讀獨立子代理 TONY**：
   - 依 `.agents/agents/tony.md` 呼叫 `tony-data-auditor`，請其對照 `.agents/skills/tony-audit/references/audit-checklist.md` 的 **11 大必檢關卡** 獨立複核。
3. **步驟 3｜修復與複檢簽核閉環**：
   - 若提出 🔴 嚴重或 🟠 中度問題，由 Timo 修復並重新取證後，透過 `send_message` 請同一 TONY 複檢至 `✅ FINAL PASS`。

## 報告輸出格式
一律使用繁體中文（台灣用語），依嚴重度分級並附上確切檔案路徑、行號或實測數值：
- **🔴 嚴重錯誤**：數據算錯、前後矛盾、明顯功能 Bug（阻塞上線）
- **🟠 中度邏輯遺漏**：狀態枚舉漏算、規則邊界、過時文案、雜訊過濾
- **🟡 輕微瑕疵與優化建議**
- **🟢 已驗證正確項目**
- **簽核狀態**：`❌ 退回修復` / `⚠️ 條件通過` / `✅ FINAL PASS`
