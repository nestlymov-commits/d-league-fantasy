"""Merge league-data.json, weekly-history.json, and player-stats.json, compute advanced metrics, and sync to docs/data/."""
from pathlib import Path
import json
import math

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
DOCS_DATA_DIR = ROOT / "docs" / "data"

CATS = [
    ("fgPct", False),
    ("ftPct", False),
    ("tpm", False),
    ("pts", False),
    ("reb", False),
    ("ast", False),
    ("st", False),
    ("blk", False),
    ("to", True),
]


def exact_cat_val(key: str, st: dict) -> float | None:
    """Return unrounded fgm/fga or ftm/fta for exact 9-Cat tie-free comparison."""
    if key == "fgPct":
        fga = st.get("fga")
        if fga:
            return float(st.get("fgm") or 0) / float(fga)
    elif key == "ftPct":
        fta = st.get("fta")
        if fta:
            return float(st.get("ftm") or 0) / float(fta)
    v = st.get(key)
    return float(v) if v is not None else None


def cmp_cat(key: str, lower_better: bool, st_a: dict, st_b: dict) -> int:
    a_val = exact_cat_val(key, st_a)
    b_val = exact_cat_val(key, st_b)
    if a_val is None and b_val is None:
        return 0
    if a_val is None:
        return -1
    if b_val is None:
        return 1
    if abs(a_val - b_val) < 1e-12:
        return 0
    if lower_better:
        return 1 if a_val < b_val else -1
    return 1 if a_val > b_val else -1


def main() -> None:
    base = json.loads((DATA_DIR / "league-data.json").read_text(encoding="utf-8"))
    hist = json.loads((DATA_DIR / "weekly-history.json").read_text(encoding="utf-8"))
    pstats = json.loads((DATA_DIR / "player-stats.json").read_text(encoding="utf-8"))
    arch_path = DATA_DIR / "historical-seasons.json"
    arch = json.loads(arch_path.read_text(encoding="utf-8")) if arch_path.exists() else {"hallOfFame": [], "archivedSeasons": []}
    all_nba_path = DATA_DIR / "all-nba-players.json"
    all_nba_ids: dict[str, str] = {}
    if all_nba_path.exists():
        all_nba_raw = json.loads(all_nba_path.read_text(encoding="utf-8"))
        for ap in all_nba_raw.get("players", []):
            if ap.get("yahooId"):
                all_nba_ids[ap["player"].lower()] = str(ap["yahooId"])

    # Update metadata accurately (distinguish league sync time vs live matchups sync time)
    current_wk = int(hist.get("currentWeek") or base["meta"].get("currentWeek") or 9)
    base["meta"]["currentWeek"] = current_wk
    base["meta"]["lastUpdated"] = hist.get("capturedAt") or base["meta"].get("lastUpdated", "")
    matchups_ts = hist.get("matchupsUpdatedAt") or hist.get("capturedAt") or base["meta"]["lastUpdated"]
    base["meta"]["matchupsUpdatedAt"] = matchups_ts
    base["meta"]["yahooTimestamp"] = hist.get("standingsTimestamp", base["meta"].get("yahooTimestamp", ""))
    base["meta"]["statusNote"] = f"Week {current_wk} 進行中｜對戰比分同步：{matchups_ts}"

    team_by_id = {t["id"]: t for t in base["teams"]}

    for tid, team in team_by_id.items():
        keeper_names = {k["player"] for k in team.get("keepers", [])}
        fresh_roster = pstats.get(str(tid), [])
        enriched_roster = []
        for p in fresh_roster:
            yid = p.get("yahooId") or all_nba_ids.get(p["player"].lower())
            enriched_roster.append({
                "slot": p["slot"],
                "player": p["player"],
                "yahooId": yid,
                "nbaTeam": p["nbaTeam"],
                "positions": p["positions"],
                "status": p["status"],
                "isKeeper": p["player"] in keeper_names,
                "rank": p["rank"],
                "preRank": p["preRank"],
                "pctRos": p["pctRos"],
                "avg": {
                    "fgm": p["fgm"],
                    "fga": p["fga"],
                    "fgPct": p["fgPct"],
                    "ftm": p["ftm"],
                    "fta": p["fta"],
                    "ftPct": p["ftPct"],
                    "tpm": p["tpm"],
                    "pts": p["pts"],
                    "reb": p["reb"],
                    "ast": p["ast"],
                    "st": p["st"],
                    "blk": p["blk"],
                    "to": p["to"],
                },
            })
        team["roster"] = enriched_roster

        # Enrich keeper objects with current rank, round surplus, and 27-28 next-season cost (per 26-27 rules)
        def next_keeper_cost(cur_round: int) -> str:
            if cur_round <= 1:
                return "不可保留"
            if cur_round <= 3:
                return "第 1 輪"
            if cur_round <= 6:
                return "第 3 輪"
            if cur_round <= 9:
                return "第 6 輪"
            if cur_round <= 13:
                return "第 9 輪"
            return "第 10 輪"

        roster_by_name = {p["player"]: p for p in enriched_roster}
        for k in team.get("keepers", []):
            rp = roster_by_name.get(k["player"])
            cur_rank = rp["rank"] if rp else None
            k["currentRank"] = cur_rank
            k["yahooId"] = (rp.get("yahooId") if rp else None) or all_nba_ids.get(k["player"].lower())
            k["preRank"] = rp["preRank"] if rp else None
            k["nextSeasonCost"] = next_keeper_cost(k["round"])
            if cur_rank is not None:
                # Expected round value (1-based float): rank 1 -> 1.0, rank 13 -> 2.0
                actual_round_exact = 1.0 + (cur_rank - 1) / 12.0
                draft_slot_round_exact = k["round"] + (k["pick"] - 1) / 12.0
                k["actualRoundValue"] = round(actual_round_exact, 1)
                k["roundSurplus"] = round(draft_slot_round_exact - actual_round_exact, 1)
            else:
                k["actualRoundValue"] = None
                k["roundSurplus"] = None

    # Build weekly stats lookup from all completed weeks
    weeks_data = hist["weeks1to8"]
    completed_weeks_nums = sorted({m["week"] for m in weeks_data})
    max_wk = max(completed_weeks_nums) if completed_weeks_nums else 8
    recent_start = max(1, max_wk - 2)
    week_team_stats = {w: {} for w in completed_weeks_nums}
    week_team_results = {w: {} for w in completed_weeks_nums}

    # Also accumulate exact shooting volume (fgm/fga, ftm/fta) across completed weeks
    vol = {tid: {"fgm": 0, "fga": 0, "ftm": 0, "fta": 0} for tid in team_by_id}

    for m in weeks_data:
        w = m["week"]
        a_id, b_id = m["teamAId"], m["teamBId"]
        week_team_stats[w][a_id] = m["statsA"]
        week_team_stats[w][b_id] = m["statsB"]
        week_team_results[w][a_id] = {"oppId": b_id, "w": m["scoreA"], "l": m["scoreB"], "t": m["ties"]}
        week_team_results[w][b_id] = {"oppId": a_id, "w": m["scoreB"], "l": m["scoreA"], "t": m["ties"]}

        for tid, st in ((a_id, m["statsA"]), (b_id, m["statsB"])):
            vol[tid]["fgm"] += int(st.get("fgm") or 0)
            vol[tid]["fga"] += int(st.get("fga") or 0)
            vol[tid]["ftm"] += int(st.get("ftm") or 0)
            vol[tid]["fta"] += int(st.get("fta") or 0)

    for tid, team in team_by_id.items():
        team["stats"]["fgm"] = vol[tid]["fgm"]
        team["stats"]["fga"] = vol[tid]["fga"]
        team["stats"]["ftm"] = vol[tid]["ftm"]
        team["stats"]["fta"] = vol[tid]["fta"]

    # Compute Week-by-Week Cumulative Standings, Schedule Luck, and Last 3 Weeks Form
    cum = {tid: {"w": 0, "l": 0, "t": 0} for tid in team_by_id}
    weekly_history = {tid: [] for tid in team_by_id}
    allplay_totals = {tid: {"expW": 0.0, "expL": 0.0, "expT": 0.0, "apW": 0, "apL": 0, "apT": 0} for tid in team_by_id}
    recent3 = {tid: {"w": 0, "l": 0, "t": 0} for tid in team_by_id}

    for w in completed_weeks_nums:
        # 1. Update cumulative actual W-L-T
        for tid in team_by_id:
            r = week_team_results[w][tid]
            cum[tid]["w"] += r["w"]
            cum[tid]["l"] += r["l"]
            cum[tid]["t"] += r["t"]
            if w >= recent_start:
                recent3[tid]["w"] += r["w"]
                recent3[tid]["l"] += r["l"]
                recent3[tid]["t"] += r["t"]

        # 2. Rank teams after week w by win pct (tiebreak by wins, then final rank)
        ordered = sorted(
            team_by_id.keys(),
            key=lambda tid: (
                -(cum[tid]["w"] + 0.5 * cum[tid]["t"]) / max(1, cum[tid]["w"] + cum[tid]["l"] + cum[tid]["t"]),
                -cum[tid]["w"],
                team_by_id[tid]["rank"],
            ),
        )
        rank_after_w = {tid: idx + 1 for idx, tid in enumerate(ordered)}

        # 3. Week w All-Play (each team vs all other 11 teams in Week w)
        for tid in team_by_id:
            st_a = week_team_stats[w][tid]
            ap_w = ap_l = ap_t = 0
            for opp_id in team_by_id:
                if opp_id == tid:
                    continue
                st_b = week_team_stats[w][opp_id]
                for key, lower_better in CATS:
                    c = cmp_cat(key, lower_better, st_a, st_b)
                    if c > 0:
                        ap_w += 1
                    elif c < 0:
                        ap_l += 1
                    else:
                        ap_t += 1
            exp_w = ap_w / 11.0
            exp_l = ap_l / 11.0
            exp_t = ap_t / 11.0
            allplay_totals[tid]["expW"] += exp_w
            allplay_totals[tid]["expL"] += exp_l
            allplay_totals[tid]["expT"] += exp_t
            allplay_totals[tid]["apW"] += ap_w
            allplay_totals[tid]["apL"] += ap_l
            allplay_totals[tid]["apT"] += ap_t

            r = week_team_results[w][tid]
            c_tot = cum[tid]["w"] + cum[tid]["l"] + cum[tid]["t"]
            weekly_history[tid].append({
                "week": w,
                "oppId": r["oppId"],
                "w": r["w"],
                "l": r["l"],
                "t": r["t"],
                "cumW": cum[tid]["w"],
                "cumL": cum[tid]["l"],
                "cumT": cum[tid]["t"],
                "cumPct": round((cum[tid]["w"] + 0.5 * cum[tid]["t"]) / max(1, c_tot), 3),
                "rank": rank_after_w[tid],
                "expW": round(exp_w, 2),
                "apPct": round((ap_w + 0.5 * ap_t) / 99.0, 3),
                "pts": st_a["pts"],
            })

    # Compute Schedule Luck & Last 3 Weeks form (warn instead of crashing if Yahoo standings lag mid-rollover)
    for tid, team in team_by_id.items():
        if (cum[tid]["w"], cum[tid]["l"], cum[tid]["t"]) != (team["wins"], team["losses"], team["ties"]):
            print(f"[WARN] Cumulative history ({cum[tid]['w']}-{cum[tid]['l']}-{cum[tid]['t']}) differs from Yahoo standings ({team['wins']}-{team['losses']}-{team['ties']}) for {team['name']}")

        ap = allplay_totals[tid]
        exp_pts = ap["expW"] + 0.5 * ap["expT"]
        act_pts = cum[tid]["w"] + 0.5 * cum[tid]["t"]
        r3 = recent3[tid]
        r3_tot = r3["w"] + r3["l"] + r3["t"]

        team["weeklyHistory"] = weekly_history[tid]
        team["scheduleLuck"] = {
            "actualWins": round(act_pts, 1),
            "expectedWins": round(exp_pts, 2),
            "luckDelta": round(act_pts - exp_pts, 2),
            "allPlayW": ap["apW"],
            "allPlayL": ap["apL"],
            "allPlayT": ap["apT"],
            "allPlayPct": round((ap["apW"] + 0.5 * ap["apT"]) / (ap["apW"] + ap["apL"] + ap["apT"]), 3),
        }
        team["recent3"] = {
            "w": r3["w"],
            "l": r3["l"],
            "t": r3["t"],
            "pct": round((r3["w"] + 0.5 * r3["t"]) / max(1, r3_tot), 3),
            "record": f"{r3['w']}-{r3['l']}-{r3['t']}",
        }

    # Rank teams by true weekly All-Play strength
    ap_order = sorted(base["teams"], key=lambda t: (-t["scheduleLuck"]["allPlayPct"], t["rank"]))
    for idx, t in enumerate(ap_order):
        t["scheduleLuck"]["truePowerRank"] = idx + 1

    # Merge current week live stats into week9Matchups (supports dynamic week rollover to Week 10+!)
    live_list = hist.get("week9Live", [])
    existing_meta_map = {(m["teamAId"], m["teamBId"]): m for m in base.get("week9Matchups", [])}
    rebuilt_live = []
    for idx, live in enumerate(live_list, start=1):
        pair = (live["teamAId"], live["teamBId"])
        old = existing_meta_map.get(pair) or {}
        wk_num = live.get("week") or current_wk
        a_team = team_by_id.get(live["teamAId"], {})
        b_team = team_by_id.get(live["teamBId"], {})
        rem_a = int(live.get("gamesRemA") or 0)
        rem_b = int(live.get("gamesRemB") or 0)
        rem_note = f"，剩餘出賽場次 {rem_a} vs {rem_b}" if (rem_a > 0 or rem_b > 0) else ""
        pts_a = live.get("statsA", {}).get("pts", 0)
        pts_b = live.get("statsB", {}).get("pts", 0)
        ties_txt = f"-{live['ties']}" if live.get("ties") else ""
        dynamic_headline = (
            f"#{a_team.get('rank', '?')} {a_team.get('name', '')} 對決 "
            f"#{b_team.get('rank', '?')} {b_team.get('name', '')}｜"
            f"目前比數 {live['scoreA']}-{live['scoreB']}{ties_txt}（得分 {pts_a} vs {pts_b}{rem_note}）。"
        )
        rebuilt_live.append({
            "id": idx,
            "week": wk_num,
            "teamAId": live["teamAId"],
            "teamBId": live["teamBId"],
            "scoreA": live["scoreA"],
            "scoreB": live["scoreB"],
            "ties": live["ties"],
            "gamesPlayedA": live.get("gamesPlayedA", 0),
            "gamesRemA": rem_a,
            "gamesPlayedB": live.get("gamesPlayedB", 0),
            "gamesRemB": rem_b,
            "matchupUrl": f"https://basketball.fantasysports.yahoo.com/nba/1116/matchup?week={wk_num}&mid1={live['teamAId']}&mid2={live['teamBId']}",
            "tag": old.get("tag") if old.get("week") == wk_num else f"Week {wk_num}",
            "headline": dynamic_headline,
            "liveStatsA": live["statsA"],
            "liveStatsB": live["statsB"],
        })
    if rebuilt_live:
        base["week9Matchups"] = rebuilt_live
    base["meta"]["completedWeeks"] = max_wk

    # Add historical matchups archive & latest 2026-27 league bylaws (from Notion)
    base["weeklyMatchups"] = weeks_data
    base["leagueLore"] = {
        "rulesUpdatedAt": "2026/12/11（含 2026/09/30 選秀與 Keeper 修訂、2026/11/10 紀律公告）",
        "keeperRulesNote": "每隊最多保留 2 名球員（含本隊保留與 NTR 合計上限 2 名）；前季第 1 輪選秀球員不可保留；採嚴格輪次對應制與身分延續逐年漲價條款。",
        "draftOrderRules": {
            "lottery": "第 1–6 順位（樂透區）：上季未晉級季後賽 6 隊，依例行賽排名低者優先（戰績越差順位越好）。",
            "playoff": "第 7–12 順位（季後賽區）：上季晉級季後賽 6 隊，依季後賽最終名次倒序排列（冠軍第 12 順位、亞軍第 11 順位…）。",
        },
        "keeperCostTable": [
            {"source": "第 1 輪", "cost": "不可保留（強制釋出）", "tier": "banned"},
            {"source": "第 2 – 3 輪", "cost": "第 1 輪", "tier": "high"},
            {"source": "第 4 – 6 輪", "cost": "第 3 輪", "tier": "mid"},
            {"source": "第 7 – 9 輪", "cost": "第 6 輪", "tier": "mid"},
            {"source": "第 10 – 13 輪", "cost": "第 9 輪", "tier": "low"},
            {"source": "自由球員 (FA)", "cost": "第 10 輪（留 2 名 FA 為第 10、11 輪）", "tier": "fa"},
        ],
        "keeperProgression": ["FA 撿入", "R10", "R9", "R6", "R3", "R1", "不可保留"],
        "keeperSpecialClauses": [
            {
                "title": "身分延續（逐年漲價條款）",
                "desc": "凡經保留（含 NTR）之球員，次年即視同在該保留輪次被選中，代價逐年依表遞增，直到升至第 1 輪後次年強制釋出。",
            },
            {
                "title": "FA 配置與回鍋認定",
                "desc": "保留 1 名 FA 放第 10 輪；保留 2 名 FA 放第 10、11 輪（由 GM 指定，未指定則隨機）。若季中丟掉自己原本選的球員又撿回，仍維持原始選秀輪次，不計為 FA。",
            },
            {
                "title": "嚴格對應制（缺籤與撞籤）",
                "desc": "手邊必須持有對應輪次選秀籤方可保留（含 NTR）；已把該輪籤交易出去即喪失保留資格，不可用他輪遞補。若撞籤且僅有一支該輪籤只能擇一；透過交易拿到多支同輪籤則可同時保留。",
            },
        ],
        "ntrRules": {
            "summary": "季後賽 6 隊（獵人）享有優先搶奪未晉級季後賽 6 隊（獵物）季末名單球員的專屬權利，優先於基本保留權。",
            "points": [
                "資格與範圍：限上季晉級季後賽 6 隊對未晉級 6 隊季末名單發動（季後賽球隊彼此之間不可互搶）。",
                "順位依據：依上季季後賽最終排名決定（冠軍 NTR #1、亞軍 NTR #2…至第 6 名）。",
                "額度與代價：NTR 搶來之球員計入該隊 2 名 Keeper 總上限（例如 NTR 1 名＋自留 1 名），代價比照原隊伍來源輪次。",
                "時效與限制：限當季使用，不可交易、不可轉讓、不可累積；第一階段宣告期依順位每日 23:59 截止，逾時未宣告視同放棄。",
            ],
        },
        "disciplineRules": {
            "effectiveDate": "2026/11/10 公告並納入規章",
            "title": "不合理大規模丟棄主力球員之處理辦法",
            "criteria": [
                "丟棄高持有率健康球星：無故丟棄 Yahoo 持有率達 80% 以上，且非「賽季報銷（Out For Season）」或長期傷病之核心球員。",
                "丟棄高 Keeper 價值球員：將前季前 5 輪選秀身分或明顯具備前段班 Keeper 價值之球員丟至 Waiver / FA 市場。",
                "不合常理的大規模裁員：24 小時內連續丟棄 2 名以上陣中主力先發，且操作無益於當週戰績、不符正常 Fantasy 邏輯。",
            ],
            "penalties": [
                "第一時間強制復原：聯盟長不經事前警告，直接將被丟棄球星放回原隊陣容並維持原有保留代價。",
                "再犯沒收次年建隊權益：經第一次警告與強制復原後，同季第二次違規者，直接剝奪下一賽季 2 個 Keeper 保留額度與季後賽專屬 NTR 優先權。",
            ],
        },
        "rulesFaq": [
            {
                "q": "季後賽球隊可以把 NTR 權利交易或轉讓給別人嗎？",
                "a": "不行。NTR 屬於該名次球隊專屬權利，不使用只能選擇放棄，不可交易、不可轉讓、不可累積到明年。",
            },
            {
                "q": "用 NTR 搶了別隊 1 個人之後，自己隊上還能留幾人？",
                "a": "只能再留 1 人。每隊 Keeper 總上限為 2 人（含自留＋NTR，1＋1＝2）。",
            },
            {
                "q": "錯過自己那一天的 NTR 宣告截止時間（23:59）怎麼辦？",
                "a": "視同放棄 NTR 權利，直接輪到下一順位，不予補救。",
            },
            {
                "q": "去年用第 10 輪保留的 FA，今年還是算 FA 嗎？",
                "a": "不算。依「身分延續條款」，去年用第 10 輪留他，今年即視為第 10 輪選秀球員，今年續留代價升為第 9 輪。",
            },
            {
                "q": "季中把自己第 5 輪選的球員丟掉，季末又撿回來算 FA 嗎？",
                "a": "不算。只要是回鍋自己原本選進的球員，代價一律維持「原始選秀輪次」。",
            },
            {
                "q": "想留需要第 9 輪代價的球員，但第 9 輪籤已交易出去，能用第 8 輪代墊嗎？",
                "a": "不行。本盟採「嚴格對應制」，手中沒有該輪選秀籤即喪失保留資格；但若透過交易取得兩支第 9 輪籤，即可同時保留兩名需付第 9 輪代價的球員。",
            },
        ],
        "hallOfFame": [
            (
                {
                    **row,
                    "champion": f"賽季進行中（Week {current_wk}）",
                    "regSeasonNo1": f"進行中（目前 {base['teams'][0]['name']} 領先）",
                }
                if row.get("season") == "2026–27"
                else row
            )
            for row in arch.get("hallOfFame", [])
        ],
    }

    # Build multi-year Keeper lineage across 24-25, 25-26, 26-27
    keeper_history_by_player = {}
    for s in reversed(arch.get("archivedSeasons", [])):
        for k in s.get("keepers", []):
            keeper_history_by_player.setdefault(k["player"], []).append({
                "season": s["season"],
                "teamName": k["teamName"],
                "round": k["round"],
                "pick": k["pick"],
            })
    for t in base["teams"]:
        for k in t.get("keepers", []):
            keeper_history_by_player.setdefault(k["player"], []).append({
                "season": "2026–27",
                "teamName": t["name"],
                "round": k["round"],
                "pick": k["pick"],
            })

    multi_year_keepers = [
        {"player": pname, "count": len(entries), "history": entries}
        for pname, entries in keeper_history_by_player.items()
        if len(entries) >= 2
    ]
    multi_year_keepers.sort(key=lambda x: (-x["count"], x["player"]))

    base["archivedSeasons"] = arch.get("archivedSeasons", [])
    base["multiYearKeepers"] = multi_year_keepers

    fa_path = DATA_DIR / "fa-pool.json"
    if fa_path.exists():
        fa_obj = json.loads(fa_path.read_text(encoding="utf-8"))
        for fp in fa_obj.get("players", []):
            if not fp.get("yahooId"):
                fp["yahooId"] = all_nba_ids.get(fp["player"].lower())
        base["faPool"] = fa_obj
    else:
        base["faPool"] = {"updatedAt": "", "source": "", "count": 0, "players": []}

    # Merge Yahoo public draft results (with official Keeper flags)
    dr_path = DATA_DIR / "draft-results.json"
    if dr_path.exists():
        try:
            dr_obj = json.loads(dr_path.read_text(encoding="utf-8"))
            if isinstance(dr_obj, dict) and dr_obj.get("picks"):
                base["draftResults"] = dr_obj
        except Exception:
            pass

    # Merge Yahoo public extras: statCorrections, cantCutIds, startingLineupAlerts
    extras_path = DATA_DIR / "yahoo-extras.json"
    cant_cut_ids: list[str] = []
    if extras_path.exists():
        try:
            ex_obj = json.loads(extras_path.read_text(encoding="utf-8"))
            if isinstance(ex_obj, dict):
                base["statCorrections"] = ex_obj.get("statCorrections", [])
                cant_cut_ids = [str(x).strip() for x in (ex_obj.get("cantCutIds") or []) if str(x).strip().isdigit()]
                base["cantCutIds"] = cant_cut_ids
                base["startingLineupAlerts"] = ex_obj.get("startingLineupAlerts", [])
                base["waiverWire"] = ex_obj.get("waiverWire", [])
                base["tradingBlock"] = ex_obj.get("tradingBlock", [])
                if ex_obj.get("draftMeta") and isinstance(base.get("settings"), dict):
                    dm = ex_obj["draftMeta"]
                    for k in ("draftType", "draftTime", "lockBenchedPlayers"):
                        if dm.get(k):
                            base["settings"][k] = dm[k]
        except Exception:
            pass

    # Save master JSON & sync to docs/data/
    out_text = json.dumps(base, ensure_ascii=False, indent=2)
    (DATA_DIR / "league-data.json").write_text(out_text + "\n", encoding="utf-8")

    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA_DIR / "league-data.json").write_text(out_text + "\n", encoding="utf-8")
    (DOCS_DATA_DIR / "league-data.js").write_text(
        "// Auto-generated from data/league-data.json for offline/file:// fallback.\n"
        f"window.__DLEAGUE_DATA__ = {out_text};\n",
        encoding="utf-8",
    )

    # Propagate Yahoo platform-wide cantCutIds into data/all-nba-players.json & docs/data/all-players.{json,js}
    ap_path = DOCS_DATA_DIR / "all-players.json"
    data_ap_path = DATA_DIR / "all-nba-players.json"
    if cant_cut_ids and ap_path.exists():
        try:
            ap_obj = json.loads(ap_path.read_text(encoding="utf-8"))
            if ap_obj.get("cantCutIds") != cant_cut_ids:
                ap_obj["cantCutIds"] = cant_cut_ids
                ap_text = json.dumps(ap_obj, ensure_ascii=False, separators=(",", ":"))
                ap_path.write_text(ap_text + "\n", encoding="utf-8")
                (DOCS_DATA_DIR / "all-players.js").write_text(
                    "// Auto-generated from data/all-nba-players.json for offline/file:// fallback.\n"
                    f"window.__DLEAGUE_ALL_PLAYERS__ = {ap_text};\n",
                    encoding="utf-8",
                )
            if data_ap_path.exists():
                d_ap = json.loads(data_ap_path.read_text(encoding="utf-8"))
                if d_ap.get("cantCutIds") != cant_cut_ids:
                    d_ap["cantCutIds"] = cant_cut_ids
                    data_ap_path.write_text(json.dumps(d_ap, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        except Exception:
            pass

    # Print quick summary of Luck & Keeper Surplus for verification
    print(f"BUILD_OK! Built 12 teams x {len(completed_weeks_nums)} completed weeks (through Week {max_wk}).")
    print("\n--- Schedule Luck Ranking (Actual W - Expected W) ---")
    for t in sorted(base["teams"], key=lambda x: -x["scheduleLuck"]["luckDelta"]):
        sl = t["scheduleLuck"]
        print(f"  {t['name']:<12} Rank #{t['rank']:<2} | TruePower #{sl['truePowerRank']:<2} | Act {sl['actualWins']:>4.1f} vs Exp {sl['expectedWins']:>5.2f} | Luck {sl['luckDelta']:+6.2f} | L3W {t['recent3']['record']}")

    print("\n--- Top Keeper Surplus ---")
    keepers = []
    for t in base["teams"]:
        for k in t["keepers"]:
            keepers.append((t["name"], k))
    for tname, k in sorted(keepers, key=lambda x: -(x[1]["roundSurplus"] or -99))[:8]:
        print(f"  {k['player']:<22} ({tname}) R{k['round']}#{k['pick']} -> Rank #{k['currentRank']} (Surplus {k['roundSurplus']:+.1f} rds)")


if __name__ == "__main__":
    main()
