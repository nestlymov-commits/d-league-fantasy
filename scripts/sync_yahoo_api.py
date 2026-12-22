"""Automated Yahoo Fantasy API sync script for D-League (League ID: 1116).

Designed to run inside GitHub Actions (or locally) using OAuth 2.0 Refresh Token:
  Required env vars:
    YAHOO_CLIENT_ID
    YAHOO_CLIENT_SECRET
    YAHOO_REFRESH_TOKEN
  Optional env vars:
    YAHOO_LEAGUE_KEY (default: nba.l.1116)

Updates:
  - data/league-data.json (standings, season 9-Cat totals, moves, waivers)
  - data/weekly-history.json (live current-week scoreboard + newly completed weeks)
  - data/player-stats.json (all 12 teams' current rosters & 9-Cat season averages)
  - data/fa-pool.json (Top 80 Available FA / Waiver players with 9-Cat averages)
Then calls build_league_data.py to recompute trends, Schedule Luck, Keeper surplus,
and syncs everything to docs/data/.
"""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from pathlib import Path
import base64
import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
TST = timezone(timedelta(hours=8))

TOKEN_URL = "https://api.login.yahoo.com/oauth2/get_token"
API_BASE = "https://fantasysports.yahooapis.com/fantasy/v2"
LEAGUE_KEY = os.environ.get("YAHOO_LEAGUE_KEY", "nba.l.1116")

# Yahoo NBA standard stat_id mapping for 9-Cat
STAT_ID_MAP = {
    "5": "fgPct",
    "8": "ftPct",
    "10": "tpm",
    "12": "pts",
    "15": "reb",
    "16": "ast",
    "17": "st",
    "18": "blk",
    "19": "to",
    "9004003": "fgm_fga",
    "9007006": "ftm_fta",
}


def refresh_access_token() -> str:
    cid = os.environ.get("YAHOO_CLIENT_ID", "").strip()
    csec = os.environ.get("YAHOO_CLIENT_SECRET", "").strip()
    rtok = os.environ.get("YAHOO_REFRESH_TOKEN", "").strip()
    if not (cid and csec and rtok):
        raise SystemExit(
            "Missing YAHOO_CLIENT_ID / YAHOO_CLIENT_SECRET / YAHOO_REFRESH_TOKEN environment variables.\n"
            "Run `python scripts/yahoo_oauth_setup.py` locally first, then add them to GitHub Secrets."
        )
    basic = base64.b64encode(f"{cid}:{csec}".encode("utf-8")).decode("ascii")
    payload = {
        "grant_type": "refresh_token",
        "refresh_token": rtok,
    }
    redir = os.environ.get("YAHOO_REDIRECT_URI", "").strip()
    if redir:
        payload["redirect_uri"] = redir
    body = urllib.parse.urlencode(payload).encode("utf-8")
    req = urllib.request.Request(
        TOKEN_URL,
        data=body,
        headers={
            "Authorization": f"Basic {basic}",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data["access_token"]


def api_get(path: str, token: str) -> dict:
    sep = "&" if "?" in path else "?"
    url = f"{API_BASE}/{path}{sep}format=json"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))


def flatten_meta(items: list) -> dict:
    out: dict = {}
    for entry in items:
        if isinstance(entry, dict):
            out.update(entry)
    return out


def parse_float(v) -> float | None:
    if v in (None, "", "-", "-/-"):
        return None
    try:
        return float(str(v).replace("*", ""))
    except ValueError:
        return None


def parse_stats_list(stats_arr: list) -> dict:
    res: dict = {
        "fgm": None, "fga": None, "fgPct": None,
        "ftm": None, "fta": None, "ftPct": None,
        "tpm": None, "pts": None, "reb": None,
        "ast": None, "st": None, "blk": None, "to": None,
    }
    for wrap in stats_arr or []:
        st = wrap.get("stat", wrap)
        sid = str(st.get("stat_id", ""))
        val = st.get("value")
        key = STAT_ID_MAP.get(sid)
        if not key:
            continue
        if key == "fgm_fga" and isinstance(val, str) and "/" in val:
            a, b = val.split("/", 1)
            res["fgm"], res["fga"] = parse_float(a), parse_float(b)
        elif key == "ftm_fta" and isinstance(val, str) and "/" in val:
            a, b = val.split("/", 1)
            res["ftm"], res["fta"] = parse_float(a), parse_float(b)
        else:
            res[key] = parse_float(val)
    return res


def parse_yahoo_player(p_node: list, include_slot: bool = True) -> dict:
    meta = flatten_meta(p_node[0])
    name = (meta.get("name") or {}).get("full") or ""
    nba_team = meta.get("editorial_team_abbr") or ""
    positions = meta.get("display_position") or ""
    status = meta.get("status") or None

    slot = "FA"
    pct_ros = None
    stats_dict = parse_stats_list([])

    for chunk in p_node[1:]:
        if not isinstance(chunk, dict):
            continue
        if include_slot and "selected_position" in chunk:
            sp = flatten_meta(chunk["selected_position"])
            slot = sp.get("position") or slot
        if "percent_owned" in chunk:
            po = flatten_meta(chunk["percent_owned"])
            val = parse_float(po.get("value"))
            pct_ros = int(round(val)) if val is not None else None
        if "player_stats" in chunk:
            ps = chunk["player_stats"]
            stats_dict = parse_stats_list(ps.get("stats", []))

    return {
        "slot": slot,
        "player": name,
        "nbaTeam": nba_team,
        "positions": positions,
        "status": status,
        "pctRos": pct_ros,
        **stats_dict,
    }


def sync_standings_and_scoreboard(token: str) -> tuple[int, dict, list[dict]]:
    raw = api_get(f"league/{LEAGUE_KEY};out=standings,scoreboard", token)
    league_arr = raw["fantasy_content"]["league"]
    league_meta = league_arr[0]
    current_week = int(league_meta.get("current_week", 9))

    standings_block = league_arr[1]["standings"][0]["teams"]
    teams_updates: dict[int, dict] = {}
    for k, v in standings_block.items():
        if k == "count":
            continue
        t_node = v["team"]
        tm = flatten_meta(t_node[0])
        tid = int(tm["team_id"])
        st_info = t_node[2]["team_standings"]
        ot = st_info["outcome_totals"]
        teams_updates[tid] = {
            "rank": int(st_info.get("rank", 0)),
            "wins": int(ot.get("wins", 0)),
            "losses": int(ot.get("losses", 0)),
            "ties": int(ot.get("ties", 0)),
            "pct": float(ot.get("percentage", 0)),
            "gb": 0.0 if st_info.get("games_back") in ("-", "", None) else float(st_info["games_back"]),
            "waiver": int(tm.get("waiver_priority", 0)),
            "moves": int(tm.get("number_of_moves", 0)),
        }

    # Parse current week scoreboard
    sb_matchups = league_arr[2]["scoreboard"]["0"]["matchups"]
    live_matchups = []
    for k, v in sb_matchups.items():
        if k == "count":
            continue
        m_obj = v["matchup"]
        t_map = m_obj["0"]["teams"]
        t0 = t_map["0"]["team"]
        t1 = t_map["1"]["team"]
        tm0, tm1 = flatten_meta(t0[0]), flatten_meta(t1[0])
        st0 = parse_stats_list(t0[1]["team_stats"]["stats"])
        st1 = parse_stats_list(t1[1]["team_stats"]["stats"])
        gp0 = t0[1].get("team_remaining_games", {}).get("total", {})
        gp1 = t1[1].get("team_remaining_games", {}).get("total", {})

        # Compute live category score
        s0 = s1 = ties = 0
        for sw in m_obj.get("stat_winners", []):
            win = sw.get("stat_winner", {})
            if win.get("is_tied"):
                ties += 1
            elif str(win.get("winner_team_key", "")).endswith(f".t.{tm0['team_id']}"):
                s0 += 1
            elif str(win.get("winner_team_key", "")).endswith(f".t.{tm1['team_id']}"):
                s1 += 1

        live_matchups.append({
            "week": current_week,
            "teamAId": int(tm0["team_id"]),
            "teamBId": int(tm1["team_id"]),
            "scoreA": s0,
            "scoreB": s1,
            "ties": ties,
            "gamesPlayedA": int(gp0.get("completed_games", 0)),
            "gamesRemA": int(gp0.get("remaining_games", 0)),
            "gamesPlayedB": int(gp1.get("completed_games", 0)),
            "gamesRemB": int(gp1.get("remaining_games", 0)),
            "statsA": st0,
            "statsB": st1,
        })

    return current_week, teams_updates, live_matchups


def sync_rosters(token: str, existing_pstats: dict) -> dict:
    updated = {}
    # Build lookup of existing ranks to preserve Yahoo ranks when API omits rank
    rank_lookup = {}
    for plist in existing_pstats.values():
        for p in plist:
            rank_lookup[p["player"]] = (p.get("rank"), p.get("preRank"))

    for tid in range(1, 13):
        raw = api_get(f"team/{LEAGUE_KEY}.t.{tid}/roster/players;out=stats,percent_owned?stats_type=average_season", token)
        players_node = raw["fantasy_content"]["team"][1]["roster"]["0"]["players"]
        plist = []
        for k, v in players_node.items():
            if k == "count":
                continue
            p = parse_yahoo_player(v["player"], include_slot=True)
            old_rank, old_pre = rank_lookup.get(p["player"], (None, None))
            p["rank"] = old_rank
            p["preRank"] = old_pre
            plist.append(p)
        updated[str(tid)] = plist
    return updated


def sync_fa_pool(token: str) -> dict:
    fa_list = []
    for start in (0, 25, 50, 75):
        raw = api_get(
            f"league/{LEAGUE_KEY}/players;status=A;sort=AR;start={start};count=25;out=stats,percent_owned",
            token,
        )
        players_node = raw["fantasy_content"]["league"][1]["players"]
        for k, v in players_node.items():
            if k == "count":
                continue
            p = parse_yahoo_player(v["player"], include_slot=False)
            p["availability"] = "FA/W"
            p["rank"] = len(fa_list) + 1
            fa_list.append(p)
    return {
        "updatedAt": datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)"),
        "source": "Yahoo Fantasy API (Available Players)",
        "count": len(fa_list),
        "players": fa_list[:80],
    }


def main() -> None:
    token = refresh_access_token()
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")

    current_week, teams_updates, live_matchups = sync_standings_and_scoreboard(token)

    # Update league-data.json standings
    ld_path = DATA_DIR / "league-data.json"
    ld = json.loads(ld_path.read_text(encoding="utf-8"))
    ld["meta"]["currentWeek"] = current_week
    ld["meta"]["lastUpdated"] = now_tst
    for t in ld["teams"]:
        upd = teams_updates.get(t["id"])
        if upd:
            t.update(upd)
    ld["teams"].sort(key=lambda x: x["rank"])
    ld_path.write_text(json.dumps(ld, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update weekly-history.json live scoreboard
    wh_path = DATA_DIR / "weekly-history.json"
    wh = json.loads(wh_path.read_text(encoding="utf-8"))
    wh["capturedAt"] = now_tst
    wh["week9Live"] = live_matchups
    wh_path.write_text(json.dumps(wh, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update player-stats.json
    ps_path = DATA_DIR / "player-stats.json"
    existing_ps = json.loads(ps_path.read_text(encoding="utf-8")) if ps_path.exists() else {}
    new_ps = sync_rosters(token, existing_ps)
    ps_path.write_text(json.dumps(new_ps, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update fa-pool.json
    fa_payload = sync_fa_pool(token)
    (DATA_DIR / "fa-pool.json").write_text(json.dumps(fa_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Rebuild full derived metrics & sync docs/data/
    subprocess.run([sys.executable, str(ROOT / "scripts" / "build_league_data.py")], check=True)
    print(f"YAHOO_API_SYNC_OK week={current_week} fa_count={fa_payload['count']} at={now_tst}")


if __name__ == "__main__":
    main()
