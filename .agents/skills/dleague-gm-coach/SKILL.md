---
name: dleague-gm-coach
description: D-League Fantasy Basketball (12-team H2H 9-Cat Keeper/NTR) GM decision coach. Use whenever the user asks for weekly matchup sprint strategy, 4-add streaming plans, waiver wire add/drop evaluation, weighted 9-Cat trade/counter-offer analysis, Punt build planning, or Keeper/NTR/Playoff W21-23 roadmap advice.
---
# D-League GM 實戰決策教練（`dleague-gm-coach`）

## 隱私中立與資料隔離紅線（最高優先）
1. **100% 公開匿名**：嚴禁在任何受 Git 追蹤的檔案、網頁、報告或 commit 中寫入使用者個人身分、真實姓名或預設標記站長球隊。
2. **本機私密視角（選用）**：僅在日常私密對話回答個人策略問題時，可唯讀檢查專案根目錄已列入 `.gitignore` 的 `.local-profile.md` 以取得 `--team-id`；若使用者點名其他球隊，一律以使用者指定隊伍為準。
3. **Google Sheet 隔離**：若需搭配試算表資料，嚴格僅允許存取 `1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA`，嚴禁執行 `gsheets readonly list`。

## 標準作業流程（4 步決策）

### 步驟 1｜確認資料新鮮度
- 先檢查 `data/league-data.json`（`meta.currentWeek`、`meta.lastUpdated`、`meta.matchupsUpdatedAt`）與 `data/nba-schedule.json`（`todayEst`、`updatedAt`）；若遠端可能有更新且允許同步，可先執行 `git pull --rebase --autostash origin main`。

### 步驟 2｜執行量化戰情腳本 `scripts/gm_brief.py`
以純 Python 3 stdlib 產出精確 9-Cat、11 先發席位擁擠度、IL 健康檢查、紀律保護、4 次撿人貪婪序列、互補交易速配與季後賽賽程摘要（無寫死預設隊伍，必傳 `--team-id` 或 `--team-name`）：

```bash
# 完整總體檢（本週對戰 + 4 次撿人 + 交易速配 + Keeper/季後賽）
python3 .agents/skills/dleague-gm-coach/scripts/gm_brief.py --team-id <ID> --mode full

# 專注當週或下週 4 次撿人排程
python3 .agents/skills/dleague-gm-coach/scripts/gm_brief.py --team-id <ID> --mode stream --week current --moves 4
python3 .agents/skills/dleague-gm-coach/scripts/gm_brief.py --team-id <ID> --mode stream --week next --moves 4 --include-waivers

# 專注本週翻盤與 9-Cat 對戰差距
python3 .agents/skills/dleague-gm-coach/scripts/gm_brief.py --team-id <ID> --mode matchup

# 專注交易談判對象與籌碼評估
python3 .agents/skills/dleague-gm-coach/scripts/gm_brief.py --team-id <ID> --mode trade
```

### 步驟 3｜對照聯盟規章與 Punt 權重參考
- 讀取 `.agents/skills/dleague-gm-coach/references/dleague-rules-and-weights.md`，確保所有建議均符合：
  - **12 隊 H2H 9-Cat**（精確 `FGM/FGA`、`FTM/FTA`，`TO` 低者為優）
  - **15 格陣容（11 先發 + 2 BN + 2 IL）**：`O/INJ/OFS` 可放 IL，`Q/D/GTD` **不可放 IL**，`NA` 非傷兵；健康球員佔用 IL 會鎖死 Add/Drop。
  - **每週 4 次撿人（`Daily - Today`）**與 **1 天 Waiver（Continual rolling list）**
  - **紀律條款（2026/11/10）**：絕不建議任意丟棄 Keeper、非 `OFS` 之 Top-80 或持有率 ≥80% 核心球員。
  - **Keeper 逐年漲價與 NTR 嚴格輪次對應制**、**交易截止日 `2027-03-18`**、**季後賽 Week 21–23（前 6 名、Reseed、平手高種子勝）**。

### 步驟 4｜套用 4 大實戰劇本回覆（繁體中文）
1. **本週對戰衝刺劇本（Matchup Sprint）**：標示目前比分、週日預估比分、預估剩餘有效出賽數、最接近的拉鋸比項（`norm <= 1.2`）與「放掉強敵鎖死項／集中火力搶翻盤項」策略。
2. **4 次撿人操作劇本（4-Add Streaming）**：先處理 IL 鎖定或免費 `IL` 空位（0-drop），再列出不卡 11 先發格的有效補場序列（`effectiveGames` / `effectiveLightGames`）、獨立可裁名單（排除保護球員）與預期 9-Cat 增減（含 `TO` 與命中率風險提醒）。
3. **交易談判與籌碼劇本（Trade & Scouting）**：列出最佳互補對手、我方強項補對方弱項的 1v1 / 2v1 提案方向、對本季衝冠與 27–28 Keeper 續留代價的雙重影響（若涉選秀權異動提醒嚴格對應制）。
4. **季後賽與 Keeper 長線佈局（Playoff W21–23 & Keeper/NTR）**：盤點本隊現役季後賽出賽總數、Keeper 續留代價與超值溢價，並指出 `2027-03-18` 截止日前的買低賣高時機。

## 數據驗算一致性原則
- 若回覆涉及正式週報發布或重大數字結論，提醒或配合 `python3 scripts/audit_data.py --strict` 與 `.agents/skills/tony-audit/SKILL.md` 進行獨立覆核，杜絕過時數據與口誤。
