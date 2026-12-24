"""D-League GM Decision Coach Briefing Script (Pure Python 3 stdlib).

Produces neutral, team-agnostic, mathematically verified GM briefings directly
from the repository's data/*.json files, mirroring docs/app.js and
scripts/weekly_ops.py rules:
  - Exact unrounded FGM/FGA & FTM/FTA 9-Cat comparison (TO lower-better)
  - 11-starter daily cap Sunday projection & availability weights
  - IL health checks (healthyInIl lock alert, free IL add, Q/D/GTD non-IL rule)
  - League discipline protection (Keepers, non-OFS Top-80, non-OFS pctRos >= 80)
  - Greedy sequential 1-4 add streaming plan with distinct drops & TO deltas
  - Complementary Scouting trade partner finder & Playoff W21-23 / Keeper summary

Strictly NO hardcoded personal/default team IDs (must pass --team-id or --team-name).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re

# Resolve repo root: .agents/skills/dleague-gm-coach/scripts/gm_brief.py -> 5 levels up
ROOT = Path(__file__).resolve().parents[4]
DATA_DIR = ROOT / "data"

OUT_STATUSES = {"O", "INJ", "OFS"}
Q_STATUSES = {"Q", "D", "GTD"}

CATS = [
    ("fgPct", "FG%", False),
    ("ftPct", "FT%", False),
    ("tpm", "3PTM", False),
    ("pts", "PTS", False),
    ("reb", "REB", False),
    ("ast", "AST", False),
    ("st", "ST", False),
    ("blk", "BLK", False),
    ("to", "TO", True),
]

SWING_SCALES = {
    "fgPct": 0.012,
    "ftPct": 0.018,
    "tpm": 2.2,
    "pts": 18.0,
    "reb": 7.0,
    "ast": 5.0,
    "st": 1.5,
    "blk": 1.2,
    "to": 2.5,
}


def load_json(name: str) -> dict:
    p = DATA_DIR / name
    if not p.exists():
        return {}
    return json.loads(p.read_text(encoding="utf-8"))


def exact_cat_val(key: str, st: dict) -> float | None:
    if key == "fgPct":
        fga = float(st.get("fga") or 0)
        if fga > 0:
            return float(st.get("fgm") or 0) / fga
    elif key == "ftPct":
        fta = float(st.get("fta") or 0)
        if fta > 0:
            return float(st.get("ftm") or 0) / fta
    v = st.get(key)
    return float(v) if v is not None else None


def cmp_cat(key: str, lower_better: bool, st_a: dict, st_b: dict) -> int:
    va = exact_cat_val(key, st_a)
    vb = exact_cat_val(key, st_b)
    if va is None and vb is None:
        return 0
    if va is None:
        return -1
    if vb is None:
        return 1
    if abs(va - vb) < 1e-12:
        return 0
    return (1 if va < vb else -1) if lower_better else (1 if va > vb else -1)


def is_out(status: str | None) -> bool:
    return (status or "") in OUT_STATUSES


def is_q(status: str | None) -> bool:
    return (status or "") in Q_STATUSES


def is_injured(status: str | None) -> bool:
    return is_out(status) or is_q(status)


def fmt_score(a: int, b: int, t: int) -> str:
    return f"{a}-{b}-{t}" if t else f"{a}-{b}"


def fmt_diff(key: str, abs_diff: float) -> str:
    if abs_diff < 1e-9:
        return "平手"
    if key in ("fgPct", "ftPct"):
        return f"差 {abs_diff * 100:.1f}%"
    return f"差 {abs_diff:.1f}"


def compute_cat_ranks(teams: list[dict]) -> dict[int, dict[str, int]]:
    """Compute 1..12 ranks per team using exact fgm/fga & ftm/fta."""
    ranks: dict[int, dict[str, int]] = {t["id"]: {} for t in teams}
    for key, _label, lower_better in CATS:
        ordered = sorted(
            teams,
            key=lambda t: (
                exact_cat_val(key, t.get("stats") or {}) is None,
                (exact_cat_val(key, t.get("stats") or {}) or 0.0) * (1 if lower_better else -1),
                t["rank"],
            ),
        )
        for idx, t in enumerate(ordered, 1):
            ranks[t["id"]][key] = idx
    return ranks


def resolve_team(teams: list[dict], team_id: int | None, team_name: str | None) -> dict:
    if team_id is not None:
        for t in teams:
            if int(t["id"]) == int(team_id):
                return t
        raise SystemExit(f"ERROR: Team ID {team_id} not found (valid: 1..12).")
    if team_name:
        q = team_name.strip().lower()
        hits = [t for t in teams if q in t["name"].lower()]
        if len(hits) == 1:
            return hits[0]
        if len(hits) > 1:
            opts = ", ".join(f"{t['id']}:{t['name']}" for t in hits)
            raise SystemExit(f"ERROR: Ambiguous --team-name '{team_name}', matches: {opts}")
        raise SystemExit(f"ERROR: No team matching '{team_name}'.")
    listing = "\n".join(f"  id={t['id']:2}  #{t['rank']:2}  {t['name']}" for t in sorted(teams, key=lambda x: x["rank"]))
    raise SystemExit(f"ERROR: Please provide --team-id or --team-name.\nAvailable teams:\n{listing}")


def project_matchup(matchup: dict, team_a: dict, team_b: dict, sched: dict, pregame: dict) -> dict | None:
    grid = sched.get("currentWeekGrid") or {}
    days = grid.get("days") or []
    nba_teams = grid.get("teams") or []
    live_a = matchup.get("liveStatsA") or {}
    live_b = matchup.get("liveStatsB") or {}
    if not days or not nba_teams or not live_a or not live_b:
        return None
    if sched.get("currentWeek") and matchup.get("week") and int(sched["currentWeek"]) != int(matchup["week"]):
        return None

    sched_by_nba = {x["team"]: x.get("days") or [] for x in nba_teams}
    pg_status = {str(x.get("player") or "").lower(): str(x.get("status") or "") for x in (pregame.get("injuries") or [])}
    game_state: dict[str, str] = {}
    slate_dt = pregame.get("slateDateEst")
    if slate_dt and isinstance(pregame.get("games"), list):
        for g in pregame["games"]:
            if g.get("away"):
                game_state[f"{slate_dt}|{g['away']}"] = g.get("state") or "pre"
            if g.get("home"):
                game_state[f"{slate_dt}|{g['home']}"] = g.get("state") or "pre"

    def sim_side(team: dict, live: dict) -> dict:
        add = {k: 0.0 for k in ("fgm", "fga", "ftm", "fta", "tpm", "pts", "reb", "ast", "st", "blk", "to")}
        rem_starts = 0.0
        elig = []
        for p in team.get("roster") or []:
            if p.get("slot") == "IL":
                continue
            avg = p.get("avg") or {}
            if avg.get("pts") is None:
                continue
            st = str(p.get("status") or "")
            pg_st = pg_status.get(str(p.get("player") or "").lower(), "")
            avail = 1.0
            if is_out(st) or st == "NA" or re.search(r"\b(out|ofs|suspend)", pg_st, re.I):
                avail = 0.0
            elif st == "D" or re.search(r"\bdoubtful\b", pg_st, re.I):
                avail = 0.25
            elif st in ("Q", "GTD") or re.search(r"(questionable|day-to-day|gtd)", pg_st, re.I):
                avail = 0.65
            if avail > 0:
                elig.append((p, avail))

        for d_idx, day in enumerate(days):
            if day.get("isPast"):
                continue
            playing = []
            for p, avail in elig:
                nd = sched_by_nba.get(p.get("nbaTeam") or "")
                if not nd or d_idx >= len(nd) or not nd[d_idx]:
                    continue
                gs = game_state.get(f"{day.get('date')}|{p.get('nbaTeam')}")
                if gs == "post":
                    continue
                gw = 0.5 if gs == "in" else 1.0
                playing.append((p, avail * gw))
            playing.sort(key=lambda item: item[0].get("rank") if item[0].get("rank") is not None else 999)
            for p, w in playing[:11]:
                a = p.get("avg") or {}
                rem_starts += w
                for k in add:
                    add[k] += float(a.get(k) or 0.0) * w

        fgm = float(live.get("fgm") or 0.0) + add["fgm"]
        fga = float(live.get("fga") or 0.0) + add["fga"]
        ftm = float(live.get("ftm") or 0.0) + add["ftm"]
        fta = float(live.get("fta") or 0.0) + add["fta"]
        return {
            "remStarts": rem_starts,
            "stats": {
                "fgm": fgm, "fga": fga, "fgPct": fgm / fga if fga > 0 else live.get("fgPct"),
                "ftm": ftm, "fta": fta, "ftPct": ftm / fta if fta > 0 else live.get("ftPct"),
                "tpm": float(live.get("tpm") or 0.0) + add["tpm"],
                "pts": float(live.get("pts") or 0.0) + add["pts"],
                "reb": float(live.get("reb") or 0.0) + add["reb"],
                "ast": float(live.get("ast") or 0.0) + add["ast"],
                "st": float(live.get("st") or 0.0) + add["st"],
                "blk": float(live.get("blk") or 0.0) + add["blk"],
                "to": float(live.get("to") or 0.0) + add["to"],
            },
        }

    sa = sim_side(team_a, live_a)
    sb = sim_side(team_b, live_b)
    score_a = score_b = ties = 0
    cats_out = []
    for key, label, lower_better in CATS:
        c = cmp_cat(key, lower_better, sa["stats"], sb["stats"])
        if c > 0:
            score_a += 1
        elif c < 0:
            score_b += 1
        else:
            ties += 1
        va = exact_cat_val(key, sa["stats"])
        vb = exact_cat_val(key, sb["stats"])
        abs_diff = abs(va - vb) if (va is not None and vb is not None) else 0.0
        norm = abs_diff / SWING_SCALES.get(key, 2.0)
        cats_out.append({
            "key": key, "label": label, "cmp": c, "va": va, "vb": vb,
            "diffTxt": fmt_diff(key, abs_diff), "norm": norm,
            "leader": team_a["name"] if c > 0 else (team_b["name"] if c < 0 else "平手"),
        })
    cats_out.sort(key=lambda x: x["norm"])
    return {"scoreA": score_a, "scoreB": score_b, "ties": ties, "remStartsA": sa["remStarts"], "remStartsB": sb["remStarts"], "cats": cats_out}


def build_streaming(
    team: dict,
    cur_wk: int,
    sched: dict,
    pregame: dict,
    all_players: dict,
    player_analytics: dict,
    recent_form: dict,
    ranks_map: dict[int, dict[str, int]],
    proj: dict | None,
    week_target: str,
    moves_left: int,
    include_waivers: bool,
) -> dict:
    is_next = week_target == "next"
    grid = (sched.get("nextWeekGrid") if is_next else sched.get("currentWeekGrid")) or {}
    days = grid.get("days") or []
    sched_by_nba = {x["team"]: x for x in (grid.get("teams") or [])}
    pg_status = {str(x.get("player") or "").lower(): str(x.get("status") or "") for x in (pregame.get("injuries") or [])}
    game_state: dict[str, str] = {}
    if not is_next and pregame.get("slateDateEst"):
        dt = pregame["slateDateEst"]
        for g in pregame.get("games") or []:
            if g.get("away"):
                game_state[f"{dt}|{g['away']}"] = g.get("state") or "pre"
            if g.get("home"):
                game_state[f"{dt}|{g['home']}"] = g.get("state") or "pre"

    roster = team.get("roster") or []
    il_players = [p for p in roster if p.get("slot") == "IL"]
    healthy_in_il = [p for p in il_players if not is_injured(p.get("status"))]
    out_not_in_il = [p for p in roster if p.get("slot") != "IL" and is_out(p.get("status"))]
    q_not_in_il = [p for p in roster if p.get("slot") != "IL" and is_q(p.get("status"))]

    # Target categories: closest swing cats in current matchup, else middle-ranked categories
    target_keys = []
    if not is_next and proj:
        target_keys = [x["key"] for x in proj["cats"][:4]]
    if not target_keys:
        tranks = ranks_map.get(team["id"], {})
        target_keys = [k for k, _l, _lb in sorted(CATS, key=lambda c: abs((tranks.get(c[0], 6)) - 6.5))[:3]]

    # 11-starter daily cap
    active_roster = []
    for p in roster:
        if p.get("slot") == "IL" or is_out(p.get("status")) or p.get("status") == "NA":
            continue
        if not is_next:
            pg_st = pg_status.get(str(p.get("player") or "").lower(), "")
            if re.search(r"\b(out|ofs|suspend)", pg_st, re.I):
                continue
        active_roster.append(p)

    day_slots = []
    for d_idx, d in enumerate(days):
        inactive = (not is_next) and bool(d.get("isPast"))
        cnt = 0
        if not inactive:
            for p in active_roster:
                nd = (sched_by_nba.get(p.get("nbaTeam") or {}) or {}).get("days") or []
                if d_idx >= len(nd) or not nd[d_idx]:
                    continue
                if not is_next and game_state.get(f"{d.get('date')}|{p.get('nbaTeam')}") == "post":
                    continue
                cnt += 1
        day_slots.append({**d, "dIdx": d_idx, "inactive": inactive, "playingCount": cnt, "openSlots": 0 if inactive else max(0, 11 - cnt)})

    z_by_name = {str(p.get("player") or "").lower(): p for p in (player_analytics.get("zPlayers") or [])}
    rf_by_name = recent_form.get("byPlayer") or {}

    # Discipline-safe drop candidates
    drops = []
    for p in roster:
        if p.get("slot") == "IL":
            continue
        is_keeper = bool(p.get("isKeeper"))
        st = str(p.get("status") or "")
        rk = p.get("rank")
        ros = p.get("pctRos")
        is_top80 = st != "OFS" and rk is not None and rk <= 80
        is_high_ros = st != "OFS" and ros is not None and ros >= 80
        prot = "Keeper 保護" if is_keeper else ("Top 80 核心" if is_top80 else ("持有率 ≥80%" if is_high_ros else ""))
        nd = (sched_by_nba.get(p.get("nbaTeam") or {}) or {}).get("days") or []
        rem_days = []
        for ds in day_slots:
            if not ds["inactive"] and ds["dIdx"] < len(nd) and nd[ds["dIdx"]]:
                if not (not is_next and game_state.get(f"{ds.get('date')}|{p.get('nbaTeam')}") == "post"):
                    rem_days.append(ds["dIdx"])
        zp = z_by_name.get(str(p.get("player") or "").lower())
        z_tot = zp.get("zTotal") if zp else None
        score = (120 if is_keeper else 0) + (80 if (is_top80 or is_high_ros) else 0) + len(rem_days) * 1.4 + (z_tot * 1.2 if z_tot is not None else -0.5) + max(0.0, (240 - (rk if rk is not None else 300)) / 45.0)
        drops.append({"player": p["player"], "slot": p.get("slot"), "rank": rk, "pctRos": ros, "status": st, "remDays": rem_days, "protected": prot, "dropScore": score})
    drops.sort(key=lambda x: x["dropScore"])
    unprotected = [d for d in drops if not d["protected"]]

    # Available candidate pool
    pool = []
    for p in (all_players.get("players") or []):
        if not p.get("isAvailable"):
            continue
        if is_out(p.get("status")) or p.get("status") == "NA":
            continue
        if p.get("pts") is None:
            continue
        zp = z_by_name.get(str(p.get("player") or "").lower())
        gp = p.get("gp") if p.get("gp") is not None else (zp.get("gp") if zp else None)
        if gp is not None and gp < 3:
            continue
        if not is_next:
            pg_st = pg_status.get(str(p.get("player") or "").lower(), "")
            if re.search(r"\b(out|ofs|suspend)", pg_st, re.I):
                continue
        if not include_waivers and str(p.get("availability") or "FA").upper().startswith("W"):
            continue
        if p.get("rank") is not None and p["rank"] > 360:
            continue
        pool.append(p)

    def metrics(p: dict, avail_slots: list[int]) -> dict | None:
        nd = (sched_by_nba.get(p.get("nbaTeam") or {}) or {}).get("days") or []
        play_days = []
        tot_g = eff_light = 0
        for ds in day_slots:
            if ds["inactive"] or ds["dIdx"] >= len(nd) or not nd[ds["dIdx"]]:
                continue
            if not is_next and game_state.get(f"{ds.get('date')}|{p.get('nbaTeam')}") == "post":
                continue
            tot_g += 1
            if avail_slots[ds["dIdx"]] > 0:
                play_days.append(ds["dIdx"])
                if ds.get("isLightNight"):
                    eff_light += 1
        eff_g = len(play_days)
        if eff_g == 0 and tot_g == 0:
            return None
        b2b = 0
        for i in range(len(day_slots) - 1):
            if day_slots[i]["inactive"] or day_slots[i + 1]["inactive"]:
                continue
            if not is_next and game_state.get(f"{day_slots[i].get('date')}|{p.get('nbaTeam')}") == "post":
                continue
            if i + 1 < len(nd) and nd[i] and nd[i + 1]:
                b2b += 1
        zp = z_by_name.get(str(p.get("player") or "").lower())
        rf = rf_by_name.get(str(p.get("player") or "").lower())
        if zp and isinstance(zp.get("z"), dict):
            cat_fit = sum(float(zp["z"].get(k) or 0.0) for k in target_keys) / max(1, len(target_keys))
        elif p.get("rank") is not None:
            cat_fit = max(-1.0, (220 - p["rank"]) / 140.0)
        else:
            cat_fit = 0.0
        l7_z = ((rf or {}).get("l7") or {}).get("zTotal")
        l7_bonus = max(-0.5, min(1.2, float(l7_z) * 0.25)) if l7_z is not None else 0.0
        rk_bonus = max(0.0, (260 - p["rank"]) / 70.0) if p.get("rank") is not None else 0.0
        impact = round(eff_g * 3.1 + eff_light * 1.4 + b2b * 0.9 + cat_fit * 2.2 + l7_bonus + rk_bonus, 2)
        return {
            "player": p["player"], "nbaTeam": p.get("nbaTeam", ""), "positions": p.get("positions", ""),
            "availability": p.get("availability", "FA"), "rank": p.get("rank"),
            "playDays": play_days, "effGames": eff_g, "totGames": tot_g, "effLight": eff_light, "b2b": b2b,
            "catFit": round(cat_fit, 2), "impact": impact,
            "pts": float(p.get("pts") or 0), "tpm": float(p.get("tpm") or 0), "reb": float(p.get("reb") or 0),
            "ast": float(p.get("ast") or 0), "st": float(p.get("st") or 0), "blk": float(p.get("blk") or 0),
            "to": float(p.get("to") or 0),
        }

    # Greedy sequential plan using exact daily headcount tracking
    sim_counts = [ds["playingCount"] for ds in day_slots]
    used_names: set[str] = set()
    used_drop_idx = 0
    free_il_cap = min(max(0, 2 - len(il_players)), len(out_not_in_il))
    il_moved_names = {p["player"] for p in out_not_in_il[:free_il_cap]}
    unprotected_for_drop = [d for d in unprotected if d["player"] not in il_moved_names]
    active_names = {p["player"] for p in active_roster}
    plan = []
    for step in range(max(1, min(4, moves_left))):
        is_free_il = step < free_il_cap
        drop_cand = None if is_free_il else (unprotected_for_drop[used_drop_idx] if used_drop_idx < len(unprotected_for_drop) else None)
        trial_counts = list(sim_counts)
        if drop_cand and drop_cand["player"] in active_names:
            for d_idx in drop_cand["remDays"]:
                trial_counts[d_idx] = max(0, trial_counts[d_idx] - 1)
        trial_open = [0 if day_slots[i]["inactive"] else max(0, 11 - trial_counts[i]) for i in range(len(day_slots))]
        best = None
        for p in pool:
            if p["player"] in used_names:
                continue
            m = metrics(p, trial_open)
            if not m or m["effGames"] <= 0:
                continue
            if best is None or (m["impact"], -(m["rank"] or 999)) > (best["impact"], -(best["rank"] or 999)):
                best = m
        if not best:
            break
        used_names.add(best["player"])
        sim_counts = trial_counts
        for d_idx in best["playDays"]:
            sim_counts[d_idx] += 1
        if not is_free_il and drop_cand:
            used_drop_idx += 1
        plan.append({
            "step": step + 1, **best,
            "daysTxt": "、".join(f"{day_slots[i]['label']}{day_slots[i]['weekday']}" for i in best["playDays"]),
            "isFreeIl": is_free_il,
            "dropTxt": "IL 空位直撿（免丟人）" if is_free_il else (f"丟 {drop_cand['player']} (#{drop_cand['rank'] or '—'})" if drop_cand else "無低風險可裁人選（建議用交易）"),
        })

    return {
        "weekLabel": f"Week {cur_wk + 1}" if is_next else f"Week {cur_wk}",
        "targetCats": [next(lbl for key, lbl, _ in CATS if key == k) for k in target_keys],
        "ilUsed": len(il_players), "healthyInIl": healthy_in_il, "outNotInIl": out_not_in_il, "qNotInIl": q_not_in_il,
        "daySlots": day_slots, "drops": drops, "plan": plan,
    }


def find_trade_partners(team: dict, teams: list[dict], ranks_map: dict[int, dict[str, int]]) -> list[dict]:
    my_r = ranks_map[team["id"]]
    partners = []
    for opp in teams:
        if opp["id"] == team["id"]:
            continue
        op_r = ranks_map[opp["id"]]
        we_offer = [lbl for key, lbl, _ in CATS if my_r[key] <= 5 and op_r[key] >= 8]
        they_offer = [lbl for key, lbl, _ in CATS if op_r[key] <= 5 and my_r[key] >= 8]
        mutual = min(len(we_offer), len(they_offer))
        if mutual == 0 and len(we_offer) + len(they_offer) < 3:
            continue
        partners.append({
            "team": opp["name"], "rank": opp["rank"], "mutual": mutual,
            "score": mutual * 4 + len(we_offer) + len(they_offer),
            "weOffer": we_offer, "theyOffer": they_offer,
        })
    partners.sort(key=lambda x: (-x["score"], x["rank"]))
    return partners[:4]


def main() -> None:
    ap = argparse.ArgumentParser(description="D-League GM Decision Coach briefing tool (pure stdlib).")
    ap.add_argument("--team-id", type=int, help="Target D-League team ID (1..12).")
    ap.add_argument("--team-name", type=str, help="Substring of target D-League team name.")
    ap.add_argument("--mode", choices=["matchup", "stream", "trade", "full"], default="full")
    ap.add_argument("--week", choices=["current", "next"], default="current")
    ap.add_argument("--moves", type=int, default=4, help="Remaining weekly adds (1..4).")
    ap.add_argument("--include-waivers", action="store_true", help="Include Waiver players in streaming pool.")
    args = ap.parse_args()

    ld = load_json("league-data.json")
    sched = load_json("nba-schedule.json")
    pregame = load_json("pregame-status.json")
    all_p = load_json("all-nba-players.json")
    pa = load_json("player-analytics.json")
    rf = load_json("recent-form.json")

    teams = ld.get("teams") or []
    team = resolve_team(teams, args.team_id, args.team_name)
    meta = ld.get("meta") or {}
    cur_wk = int(meta.get("currentWeek") or 9)
    ranks_map = compute_cat_ranks(teams)
    team_by_id = {t["id"]: t for t in teams}

    print(f"# D-League GM 簡報｜#{team['rank']} {team['name']}（id={team['id']}）")
    print(f"- 資料更新：{meta.get('lastUpdated', '—')}｜比分同步：{meta.get('matchupsUpdatedAt', '—')}｜目前賽程：Week {cur_wk}（戰績 {team['wins']}-{team['losses']}-{team['ties']}）")
    sl = team.get("scheduleLuck") or {}
    if sl:
        print(f"- 真實戰力：All-Play #{sl.get('truePowerRank', '?')}（勝率 {sl.get('allPlayPct', '—')}，運氣差 {sl.get('luckDelta', 0):+.2f} 勝）｜近 3 週：{((team.get('recent3') or {}).get('record', '—'))}")

    # Matchup projection
    matchup = next((m for m in (ld.get("week9Matchups") or []) if int(m.get("week") or 0) == cur_wk and team["id"] in (m["teamAId"], m["teamBId"])), None)
    proj = None
    if matchup:
        ta, tb = team_by_id[matchup["teamAId"]], team_by_id[matchup["teamBId"]]
        proj = project_matchup(matchup, ta, tb, sched, pregame)

    if args.mode in ("matchup", "full"):
        print("\n## 1. 本週對戰衝刺（Matchup Sprint）")
        if matchup:
            is_a = matchup["teamAId"] == team["id"]
            opp = team_by_id[matchup["teamBId"] if is_a else matchup["teamAId"]]
            cur_sc = fmt_score(matchup["scoreA"] if is_a else matchup["scoreB"], matchup["scoreB"] if is_a else matchup["scoreA"], matchup.get("ties") or 0)
            print(f"- 對手：#{opp['rank']} {opp['name']}｜目前比分：`{cur_sc}`")
            if proj:
                p_sc = fmt_score(proj["scoreA"] if is_a else proj["scoreB"], proj["scoreB"] if is_a else proj["scoreA"], proj["ties"])
                my_rem = proj["remStartsA"] if is_a else proj["remStartsB"]
                op_rem = proj["remStartsB"] if is_a else proj["remStartsA"]
                print(f"- 預估週日比分（11 先發制）：`{p_sc}`｜預估剩餘出賽：{my_rem:.1f} vs {op_rem:.1f}")
                print("- 拉鋸／翻盤優先序（依 `SWING_SCALES`）：")
                for c in proj["cats"][:5]:
                    tag = "🔥可翻盤" if c["norm"] <= 0.75 else ("⚡關鍵拉鋸" if c["norm"] <= 1.2 else "差距較大")
                    print(f"  - {c['label']:<4}：{c['leader']} 領先（{c['diffTxt']}，norm={c['norm']:.2f}）[{tag}]")
        else:
            print("- 找不到當週對戰配對資料。")

    if args.mode in ("stream", "full"):
        s = build_streaming(team, cur_wk, sched, pregame, all_p, pa, rf, ranks_map, proj, args.week, args.moves, args.include_waivers)
        print(f"\n## 2. {s['weekLabel']} 撿人與 IL 診斷（目標比項：{'・'.join(s['targetCats'])}）")
        print(f"- IL 使用：{s['ilUsed']}/2 格")
        if s["healthyInIl"]:
            print(f"  - 🚨 IL 鎖定警示：{', '.join(p['player'] for p in s['healthyInIl'])} 已無傷病仍佔 IL，會鎖死 Add/Drop！")
        if s["outNotInIl"] and s["ilUsed"] < 2:
            print(f"  - 💡 免丟人直撿機會：{', '.join(p['player'] + '(' + str(p.get('status')) + ')' for p in s['outNotInIl'])} 可移入 IL！")
        if s["qNotInIl"]:
            print(f"  - ⚠️ 不可放 IL（Q/D/GTD）：{', '.join(p['player'] + '(' + str(p.get('status')) + ')' for p in s['qNotInIl'])}")
        print("- 每日 11 先發空缺：" + " ｜ ".join(
            f"{d['label']}{d['weekday']}:{'已過' if d['inactive'] else str(d['playingCount']) + '/11(空' + str(d['openSlots']) + ')'}"
            + ("⭐" if d.get("isLightNight") and not d["inactive"] else "")
            for d in s["daySlots"]
        ))
        print(f"- 建議序列方案（上限 {args.moves} 次）：")
        if not s["plan"]:
            print("  - 所選窗口內無空餘先發格可供補場。")
        for m in s["plan"]:
            eg = m["effGames"]
            print(f"  {m['step']}. {m['player']} ({m['nbaTeam']} · {m['positions']} · #{m['rank'] or '—'} · {m['availability']})｜有效+{eg}場（{m['daysTxt']}）｜+{m['pts']*eg:.0f} PTS +{m['tpm']*eg:.1f} 3P +{m['reb']*eg:.1f} REB +{m['ast']*eg:.1f} AST +{m['st']*eg:.1f} ST +{m['blk']*eg:.1f} BLK +{m['to']*eg:.1f} TO｜{m['dropTxt']}")
        print("- 可裁／保護名單（前 5 末端）：")
        for d in s["drops"][:5]:
            print(f"  - {d['player']} (#{d['rank'] or '—'}, ROS={d['pctRos'] if d['pctRos'] is not None else '—'}%, {d['slot']}{('/' + d['status']) if d['status'] else ''}) -> {d['protected'] or '可釋放候選'}")
        # Also report protected non-OFS injured stars explicitly when relevant
        prot_inj = [d for d in s["drops"] if d["protected"] and is_out(d["status"])]
        if prot_inj:
            print("- 受傷但受紀律保護之核心：" + "、".join(
                f"{d['player']}({d['status']}, #{d['rank'] or '—'}, ROS={d['pctRos'] if d['pctRos'] is not None else '—'}%, {d['protected']})"
                for d in prot_inj
            ))

    if args.mode in ("trade", "full"):
        print("\n## 3. 互補交易偵察（Scouting Trade Finder）")
        my_r = ranks_map[team["id"]]
        strengths = [lbl for k, lbl, _ in CATS if my_r[k] <= 4]
        weaknesses = [lbl for k, lbl, _ in CATS if my_r[k] >= 9]
        print(f"- 強項（前 4）：{'、'.join(strengths) or '無'}｜弱項（後 4）：{'、'.join(weaknesses) or '無'}")
        partners = find_trade_partners(team, teams, ranks_map)
        for pt in partners:
            print(f"  - #{pt['rank']} {pt['team']}（互補分 {pt['score']}）：我方輸出 {'/'.join(pt['weOffer']) or '—'} ↔ 換回對方 {'/'.join(pt['theyOffer']) or '—'}")
        if not partners:
            print("  - 暫無高度互補對象。")

    if args.mode == "full":
        print("\n## 4. Keeper 27–28 與季後賽 W21–23")
        keepers = team.get("keepers") or []
        if keepers:
            for k in keepers:
                surplus_val = k.get("roundSurplus")
                surplus_txt = f"{surplus_val:+.1f}" if surplus_val is not None else "—"
                print(f"  - Keeper：{k['player']}（本季 R{k.get('round')}#{k.get('pick')} → 現排 #{k.get('currentRank') or '—'}，溢價 {surplus_txt} 輪，27–28 代價：{k.get('nextSeasonCost')}）")
        else:
            print("  - 目前無標記 Keeper。")
        po_teams = ((sched.get("playoffs") or {}).get("dleagueTeams")) or []
        po_row = next((x for x in po_teams if x.get("teamId") == team["id"]), None)
        if po_row:
            po_rk = po_teams.index(po_row) + 1
            print(f"  - 季後賽 W21–23 現役總場次：{po_row['total']} 場（W21:{po_row['w21']} / W22:{po_row['w22']} / W23:{po_row['w23']}，全聯盟 #{po_rk}/12）")


if __name__ == "__main__":
    main()
