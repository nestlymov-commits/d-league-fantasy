"""Zero-secret NBA 2026-27 Schedule Grid, Light-Night Streaming & Playoff (W21-23) Strength Sync.

Fetches all 30 NBA teams' official 2026-27 regular-season schedules from ESPN's public JSON API,
computes:
  1. Current Week (Mon-Sun) daily grid, Light Nights (<=6 NBA games), Remaining games & B2B pairs
  2. Next Week (Mon-Sun) daily grid for Sunday Waiver prep
  3. Fantasy Playoffs Week 21-23 (2027-03-22 to 2027-04-11) game counts per NBA team & D-League roster
  4. Top Streaming FA targets for the rest of the current week

Outputs:
  - data/nba-schedule.json
  - docs/data/nba-schedule.json
  - docs/data/nba-schedule.js (offline/file:// fallback)
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
import time

try:
    from zoneinfo import ZoneInfo
    NBA_TZ = ZoneInfo("America/New_York")
except Exception:
    NBA_TZ = timezone(timedelta(hours=-5))

from sync_yahoo_public import DATA_DIR, TST, fetch_html

ROOT = Path(__file__).resolve().parent.parent
DOCS_DATA_DIR = ROOT / "docs" / "data"

ESPN_TEAMS_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams"
ESPN_TEAM_SCHED_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/{tid}/schedule?season=2027"

# Normalize ESPN abbreviations to Yahoo 3-letter NBA tricodes
ESPN_TO_YAHOO = {
    "GS": "GSW",
    "NO": "NOP",
    "NY": "NYK",
    "SA": "SAS",
    "UTAH": "UTA",
    "WSH": "WAS",
    "PHO": "PHX",
}

# Fallback constant kept for compatibility; NBA_TZ handles EST/EDT transitions automatically
EST = NBA_TZ

# D-League 2026-27 Fantasy Playoffs (Weeks 21-23 ending Sun 2027-04-11)
PLAYOFF_WEEKS = [
    ("W21", "2027-03-22", "2027-03-28"),
    ("W22", "2027-03-29", "2027-04-04"),
    ("W23", "2027-04-05", "2027-04-11"),
]

# Universal Fantasy Playoffs range (Weeks 18-24) for multi-league support
ALL_PLAYOFF_WEEKS = [
    (18, "W18", "2027-03-01", "2027-03-07"),
    (19, "W19", "2027-03-08", "2027-03-14"),
    (20, "W20", "2027-03-15", "2027-03-21"),
    (21, "W21", "2027-03-22", "2027-03-28"),
    (22, "W22", "2027-03-29", "2027-04-04"),
    (23, "W23", "2027-04-05", "2027-04-11"),
    (24, "W24", "2027-04-12", "2027-04-18"),
]

WEEKDAY_ZH = ["一", "二", "三", "四", "五", "六", "日"]


def norm_abbr(abbr: str) -> str:
    a = (abbr or "").upper().strip()
    return ESPN_TO_YAHOO.get(a, a)


def fetch_all_games() -> tuple[list[str], dict[str, dict[str, str]]]:
    """Return sorted 30 NBA tricodes and team_games[team][YYYY-MM-DD] = 'vs OPP' / '@OPP'."""
    teams_data = json.loads(fetch_html(ESPN_TEAMS_URL))
    team_entries = teams_data.get("sports", [{}])[0].get("leagues", [{}])[0].get("teams", [])

    team_games: dict[str, dict[str, str]] = {}
    for entry in team_entries:
        t = entry.get("team", {})
        tid = t.get("id")
        abbr = norm_abbr(t.get("abbreviation", ""))
        if not tid or not abbr:
            continue
        team_games.setdefault(abbr, {})
        try:
            sched = json.loads(fetch_html(ESPN_TEAM_SCHED_URL.format(tid=tid)))
        except Exception as exc:
            print(f"  [WARN] Failed to fetch schedule for {abbr} (tid={tid}): {exc}")
            team_games.pop(abbr, None)
            continue
        for ev in sched.get("events", []):
            # Keep regular season games only (seasonType.type == 2 or default regular season Oct 2026 - Apr 2027)
            st_type = (ev.get("seasonType") or {}).get("type")
            if st_type is not None and int(st_type) != 2:
                continue
            dt_str = ev.get("date") or ""
            if not dt_str:
                continue
            dt_utc = datetime.fromisoformat(dt_str.replace("Z", "+00:00"))
            game_date = dt_utc.astimezone(EST).strftime("%Y-%m-%d")

            comps = (ev.get("competitions") or [{}])[0].get("competitors", [])
            opp_label = "OPP"
            for c in comps:
                c_abbr = norm_abbr((c.get("team") or {}).get("abbreviation", ""))
                if c_abbr and c_abbr != abbr:
                    is_home = any(
                        norm_abbr((me.get("team") or {}).get("abbreviation", "")) == abbr and me.get("homeAway") == "home"
                        for me in comps
                    )
                    opp_label = f"vs {c_abbr}" if is_home else f"@{c_abbr}"
                    break
            team_games[abbr][game_date] = opp_label
        time.sleep(0.08)

    return sorted(team_games.keys()), team_games


def build_week_grid(start_date: datetime, today_est_str: str, teams: list[str], team_games: dict[str, dict[str, str]]) -> dict:
    days = [(start_date + timedelta(days=i)) for i in range(7)]
    day_strs = [d.strftime("%Y-%m-%d") for d in days]

    day_summaries = []
    light_day_set = set()
    for d, ds in zip(days, day_strs):
        playing = [tm for tm in teams if ds in team_games[tm]]
        g_cnt = len(playing) // 2
        is_light = 0 < g_cnt <= 6
        if is_light:
            light_day_set.add(ds)
        day_summaries.append({
            "date": ds,
            "label": f"{d.month}/{d.day}",
            "weekday": f"週{WEEKDAY_ZH[d.weekday()]}",
            "gamesCount": g_cnt,
            "isLightNight": is_light,
            "isPast": ds < today_est_str,
            "isToday": ds == today_est_str,
        })

    team_rows = []
    for tm in teams:
        gmap = team_games[tm]
        schedule_cells = [gmap.get(ds, "") for ds in day_strs]
        total_g = sum(1 for c in schedule_cells if c)
        rem_g = sum(1 for ds, c in zip(day_strs, schedule_cells) if c and ds >= today_est_str)
        light_g = sum(1 for ds, c in zip(day_strs, schedule_cells) if c and ds in light_day_set)
        rem_light_g = sum(1 for ds, c in zip(day_strs, schedule_cells) if c and ds in light_day_set and ds >= today_est_str)
        b2b = sum(1 for i in range(6) if schedule_cells[i] and schedule_cells[i + 1])
        # Remaining B2B requires BOTH games to be on or after today (never count yesterday + today)
        rem_b2b = sum(
            1 for i in range(6)
            if schedule_cells[i] and schedule_cells[i + 1] and day_strs[i] >= today_est_str
        )
        team_rows.append({
            "team": tm,
            "games": total_g,
            "remGames": rem_g,
            "lightGames": light_g,
            "remLightGames": rem_light_g,
            "b2b": b2b,
            "remB2b": rem_b2b,
            "days": schedule_cells,
        })

    team_rows.sort(key=lambda r: (-r["remGames"], -r["remLightGames"], -r["games"], r["team"]))
    return {
        "startDate": day_strs[0],
        "endDate": day_strs[-1],
        "days": day_summaries,
        "teams": team_rows,
    }


def build_playoff_grid(teams: list[str], team_games: dict[str, dict[str, str]]) -> dict:
    def count_in_range(gmap: dict[str, str], d0: str, d1: str) -> int:
        return sum(1 for ds in gmap if d0 <= ds <= d1)

    nba_rows = []
    po_map: dict[str, dict] = {}
    for tm in teams:
        gmap = team_games[tm]
        by_week = {
            str(wk_num): count_in_range(gmap, d0, d1)
            for wk_num, _lbl, d0, d1 in ALL_PLAYOFF_WEEKS
        }
        w21 = by_week["21"]
        w22 = by_week["22"]
        w23 = by_week["23"]
        tot = w21 + w22 + w23
        row = {
            "team": tm,
            "w18": by_week["18"],
            "w19": by_week["19"],
            "w20": by_week["20"],
            "w21": w21,
            "w22": w22,
            "w23": w23,
            "w24": by_week["24"],
            "byWeek": by_week,
            "total": tot,
        }
        nba_rows.append(row)
        po_map[tm] = row

    nba_rows.sort(key=lambda r: (-r["total"], -r["w23"], -r["w22"], r["team"]))

    # Also project D-League 12 teams' active roster playoff games (excluding IL/IL+ slots)
    dleague_proj = []
    ld_path = DATA_DIR / "league-data.json"
    if ld_path.exists():
        ld = json.loads(ld_path.read_text(encoding="utf-8"))
        for t in ld.get("teams", []):
            active_roster = [p for p in t.get("roster", []) if p.get("slot") not in ("IL", "IL+")]
            by_week = {
                str(wk_num): sum(po_map.get(p.get("nbaTeam", ""), {}).get("byWeek", {}).get(str(wk_num), 0) for p in active_roster)
                for wk_num, _lbl, _d0, _d1 in ALL_PLAYOFF_WEEKS
            }
            w21 = by_week["21"]
            w22 = by_week["22"]
            w23 = by_week["23"]
            dleague_proj.append({
                "teamId": t["id"],
                "teamName": t["name"],
                "rank": t["rank"],
                "activeCount": len(active_roster),
                "w21": w21,
                "w22": w22,
                "w23": w23,
                "byWeek": by_week,
                "total": w21 + w22 + w23,
            })
        dleague_proj.sort(key=lambda x: (-x["total"], x["rank"]))

    return {
        "weeks": [
            {"label": lbl, "start": d0, "end": d1}
            for lbl, d0, d1 in PLAYOFF_WEEKS
        ],
        "allWeeks": [
            {"week": wk_num, "label": lbl, "start": d0, "end": d1}
            for wk_num, lbl, d0, d1 in ALL_PLAYOFF_WEEKS
        ],
        "nbaTeams": nba_rows,
        "dleagueTeams": dleague_proj,
    }


def build_streaming_targets(cur_grid: dict, next_grid: dict) -> list[dict]:
    all_path = DATA_DIR / "all-nba-players.json"
    if not all_path.exists():
        return []
    all_p = json.loads(all_path.read_text(encoding="utf-8")).get("players", [])
    cur_by_tm = {r["team"]: r for r in cur_grid["teams"]}
    next_by_tm = {r["team"]: r for r in next_grid["teams"]}

    targets = []
    for p in all_p:
        if not p.get("isAvailable"):
            continue
        if p.get("status") in ("O", "INJ", "OFS", "NA"):
            continue
        if p.get("pts") is None or (p.get("rank") or 999) > 320:
            continue
        tm_info = cur_by_tm.get(p.get("nbaTeam", ""))
        nxt_info = next_by_tm.get(p.get("nbaTeam", ""))
        if not tm_info or tm_info["remGames"] < 2:
            continue
        # Streaming Score: remaining games * 2.5 + light-night games * 1.8 + B2B * 1.2 + rank quality
        rk = p.get("rank") or 300
        stream_score = round(
            tm_info["remGames"] * 2.6
            + tm_info["remLightGames"] * 1.8
            + tm_info["remB2b"] * 1.1
            + max(0.0, (260 - rk) / 45.0),
            2,
        )
        targets.append({
            "player": p["player"],
            "yahooId": p.get("yahooId"),
            "nbaTeam": p.get("nbaTeam", ""),
            "positions": p.get("positions", ""),
            "status": p.get("status") or "",
            "availability": p.get("availability", "FA"),
            "rank": rk,
            "pctRos": p.get("pctRos"),
            "remGames": tm_info["remGames"],
            "remLightGames": tm_info["remLightGames"],
            "remB2b": tm_info["remB2b"],
            "nextWeekGames": nxt_info["games"] if nxt_info else 0,
            "streamScore": stream_score,
            "pts": p.get("pts"),
            "reb": p.get("reb"),
            "ast": p.get("ast"),
            "tpm": p.get("tpm"),
            "st": p.get("st"),
            "blk": p.get("blk"),
            "fgPct": p.get("fgPct"),
            "ftPct": p.get("ftPct"),
            "to": p.get("to"),
        })

    targets.sort(key=lambda x: (-x["streamScore"], x["rank"]))
    return targets[:40]


def main() -> None:
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    now_est = datetime.now(EST)
    today_est_str = now_est.strftime("%Y-%m-%d")
    # Current Fantasy Week Monday (weekday() == 0 is Monday)
    monday = (now_est - timedelta(days=now_est.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    next_monday = monday + timedelta(days=7)

    try:
        teams, team_games = fetch_all_games()
    except Exception as exc:
        print(f"[WARN] ESPN schedule fetch failed ({exc}); preserving existing nba-schedule.json.")
        return

    if len(teams) < 30:
        print(f"[WARN] Only fetched {len(teams)}/30 NBA teams; preserving existing nba-schedule.json.")
        return
    cur_grid = build_week_grid(monday, today_est_str, teams, team_games)
    next_grid = build_week_grid(next_monday, today_est_str, teams, team_games)
    playoffs = build_playoff_grid(teams, team_games)
    streamers = build_streaming_targets(cur_grid, next_grid)

    ld_path = DATA_DIR / "league-data.json"
    cur_wk = json.loads(ld_path.read_text(encoding="utf-8")).get("meta", {}).get("currentWeek", 9) if ld_path.exists() else 9

    payload = {
        "updatedAt": now_tst,
        "todayEst": today_est_str,
        "currentWeek": cur_wk,
        "source": "ESPN Public 2026-27 NBA Official Regular Season Schedule",
        "currentWeekGrid": cur_grid,
        "nextWeekGrid": next_grid,
        "playoffs": playoffs,
        "streamingTargets": streamers,
    }

    out_min = json.dumps(payload, ensure_ascii=False)
    (DATA_DIR / "nba-schedule.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA_DIR / "nba-schedule.json").write_text(out_min + "\n", encoding="utf-8")
    (DOCS_DATA_DIR / "nba-schedule.js").write_text(
        "// Auto-generated 2026-27 NBA schedule grid & playoff strength for offline/file:// fallback.\n"
        f"window.__DLEAGUE_SCHEDULE__ = {out_min};\n",
        encoding="utf-8",
    )

    total_games = sum(len(v) for v in team_games.values()) // 2
    light_cnt = sum(1 for d in cur_grid["days"] if d["isLightNight"])
    print(
        f"NBA_SCHEDULE_OK teams={len(teams)} season_games={total_games} "
        f"cur_week_lights={light_cnt} streamers={len(streamers)} at={now_tst}"
    )


if __name__ == "__main__":
    main()
