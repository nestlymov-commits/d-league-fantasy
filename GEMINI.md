## 通用互動原則
- 一律使用繁體中文回覆，所有檔案名稱與說明也優先使用繁體中文（專有名詞除外）。
- 回答保持精簡扼要、重點條列，不要講太多廢話。
- 修改檔案或執行腳本前，先用一句話說明計畫，確認安全再動手。

# D-League Fantasy Basketball 專案規則

- **聯盟核心**：Yahoo D-League（League ID `1116`、`https://basketball.fantasysports.yahoo.com/nba/1116`），12 隊 H2H 9-Cat（含 `TO`）、11 先發 + 2 BN + 2 IL、每週 4 次撿人、Keeper / NTR 與選秀權交易，季後賽 W21–23。細則見 `data/league-config.json` 與 `.agents/skills/dleague-gm-coach/`。
- **公開匿名中立（最高紅線）**：本專案為公開 Repo，**嚴禁**在任何追蹤檔案、程式碼、報告或 commit 暴露使用者個人身分或預設標記站長球隊；個人視角僅可存於 `.local-profile.md`（`.gitignore`）或瀏覽器 `localStorage`。
- **Google Sheets 權限隔離**：**僅允許**讀寫專案專屬試算表 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`，**嚴禁**執行 `gsheets readonly list` 或存取雲端硬碟其他檔案。
- **雙端同步**：若 `SessionStart` Hook 未能同步遠端，修改或查詢最新戰況前應主動補跑 `git pull --rebase --autostash origin main`；重大改版簽核後同步推回 `origin main`（排除 `video/`、`.local-profile.md` 與密鑰）。
- **技能分工（Timo × TONY × Chris × Maya × Owen × Sam）**：
  - 工程開發與送檢前自檢（Timo）：`.agents/skills/timo-fantasy-dev/SKILL.md`（送交前必先完成語法、數據、安全與 E2E 自檢）
  - 前端 UI/UX 設計與圖表：一律使用 `.agents/skills/ui-ux-pro-max/SKILL.md`（略過內建 `web-app-development`）
  - GM 對戰／撿人／交易策略：`.agents/skills/dleague-gm-coach/SKILL.md`
  - 早上需求與體驗覆檢（TONY，唯讀）：`.agents/skills/tony-audit/SKILL.md`（重大改版必獲 `FINAL PASS`）
  - 每日資安與隱私顧問（Chris，唯讀）：`.agents/skills/chris-security-advisor/SKILL.md`（發布前必跑 `python3 scripts/chris_security_audit.py --live`）
  - UX 視覺與體驗審查（Maya，按需唯讀）：`.agents/skills/maya-ux-critic/SKILL.md`（手機版面與資訊密度審查）
  - 雲端效能與免費額度守門（Owen，按需唯讀）：`.agents/skills/owen-sre-finops/SKILL.md`（Cloud Run／排程／LCP 巡檢）
  - 聯盟主編與週報／影片腳本（Sam，純 Skill）：`.agents/skills/sam-league-editor/SKILL.md`（寫完重要週報交 TONY 第 11 關查核）
  - 集中維運中控室與閉環修復（排程專用）：`.agents/skills/ops-commander/SKILL.md`（零 Token 巡檢＋分級自動修復與匿名 Issue 追蹤）
- **額度控管鐵則**：所有 Agent 先跑零 Token 腳本／CI，全綠燈即精簡結案；僅針對失敗項或 `git diff` 局部讀檔，善用輕量模型執行例行巡檢。
