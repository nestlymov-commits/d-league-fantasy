"""Automated Yahoo Fantasy API sync script for D-League (League ID: 1116).

Designed to run inside GitHub Actions (or locally) using OAuth 2.0 Refresh Token:
  Required env vars:
    YAHOO_CLIENT_ID
    YAHOO_CLIENT_SECRET
    YAHOO_REFRESH_TOKEN
  Optional env vars:
    YAHOO_REDIRECT_URI
    YAHOO_LEAGUE_ID (default: 1116)
    YAHOO_LEAGUE_KEY (optional override, e.g. 466.l.1116)

Updates:
  - data/league-data.json (standings, season 9-Cat totals, moves, waivers)
  - data/weekly-history.json (live current-week scoreboard + newly completed weeks)
  - data/player-stats.json (all 12 teams' current rosters & 9-Cat season averages)
  - data/fa-pool.json (Top 75 Available FA / Waiver players with 9-Cat averages)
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
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
TST = timezone(timedelta(hours=8))

TOKEN_URL = "https://api.login.yahoo.com/oauth2/get_token"
API_BASE = "https://fantasysports.yahooapis.com/fantasy/v2"
LEAGUE_ID = os.environ.get("YAHOO_LEAGUE_ID", "1116").strip() or "1116"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

# Yahoo NBA standard stat_id mapping for 9-Cat
STAT_ID_MAP = {
    "0": "gp",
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
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return data["access_token"]
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        print(f"[ERROR] Token refresh failed HTTP {exc.code}: {err_body}")
        raise


def api_get(path: str, token: str) -> dict:
    sep = "&" if "?" in path else "?"
    url = f"{API_BASE}/{path}{sep}format=json"
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
            "User-Agent": USER_AGENT,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        print(f"[ERROR] Yahoo API GET {path} -> HTTP {exc.code}: {err_body[:600]}")
        raise


def resolve_league_key(token: str) -> str:
    override = os.environ.get("YAHOO_LEAGUE_KEY", "").strip()
    if override and not override.startswith("nba."):
        return override

    # 1. Resolve current active NBA numeric game_key from Yahoo
    try:
        g_raw = api_get("game/nba", token)
        g_node = g_raw["fantasy_content"]["game"]
        g_meta = g_node[0] if isinstance(g_node, list) else g_node
        game_key = str(g_meta.get("game_key", "")).strip()
        if game_key:
            lk = f"{game_key}.l.{LEAGUE_ID}"
            print(f"[INFO] Resolved active NBA league_key via game/nba: {lk}")
            return lk
    except Exception as exc:
        print(f"[WARN] game/nba lookup failed ({exc}), trying user leagues lookup...")

    # 2. Fallback: find matching league_id from authenticated user's NBA leagues
    u_raw = api_get("users;use_login=1/games;game_codes=nba/leagues", token)
    games_obj = u_raw["fantasy_content"]["users"]["0"]["user"][1]["games"]
    for gk, gv in games_obj.items():
        if gk == "count":
            continue
        g_arr = gv["game"]
        for chunk in g_arr[1:]:
            if isinstance(chunk, dict) and "leagues" in chunk:
                for lk_idx, lv in chunk["leagues"].items():
                    if lk_idx == "count":
                        continue
                    l_meta = lv["league"][0]
                    if str(l_meta.get("league_id")) == LEAGUE_ID:
                        found = l_meta["league_key"]
                        print(f"[INFO] Resolved league_key via user leagues: {found}")
                        return found

    return override or f"nba.l.{LEAGUE_ID}"


def flatten_meta(items: list) -> dict:
    out: dict = {}
    for entry in items:
        if isinstance(entry, dict):
            out.update(entry)
    return out


def find_dict_key(arr: list, key: str):
    for chunk in arr:
        if isinstance(chunk, dict) and key in chunk:
            return chunk[key]
    return None


def parse_float(v) -> float | None:
    if v in (None, "", "-", "-/-"):
        return None
    try:
        return float(str(v).replace("*", ""))
    except ValueError:
        return None


def parse_stats_list(stats_arr: list, per_game_fallback: bool = False) -> dict:
    res: dict = {
        "fgm": None, "fga": None, "fgPct": None,
        "ftm": None, "fta": None, "ftPct": None,
        "tpm": None, "pts": None, "reb": None,
        "ast": None, "st": None, "blk": None, "to": None,
    }
    gp = None
    for wrap in stats_arr or []:
        st = wrap.get("stat", wrap)
        sid = str(st.get("stat_id", ""))
        val = st.get("value")
        key = STAT_ID_MAP.get(sid)
        if not key:
            continue
        if key == "gp":
            gp = parse_float(val)
        elif key == "fgm_fga" and isinstance(val, str) and "/" in val:
            a, b = val.split("/", 1)
            res["fgm"], res["fga"] = parse_float(a), parse_float(b)
        elif key == "ftm_fta" and isinstance(val, str) and "/" in val:
            a, b = val.split("/", 1)
            res["ftm"], res["fta"] = parse_float(a), parse_float(b)
        else:
            res[key] = parse_float(val)

    # If Yahoo returned season totals instead of averages (detect via pts > 60 and gp > 1)
    if per_game_fallback and gp and gp > 1 and (res["pts"] or 0) > 65:
        for k in ("fgm", "fga", "ftm", "fta", "tpm", "pts", "reb", "ast", "st", "blk", "to"):
            if res[k] is not None:
                res[k] = round(res[k] / gp, 1)
    return res


def parse_matchups_block(sb_matchups: dict, week_num: int) -> list[dict]:
    out = []
    for k, v in sb_matchups.items():
        if k == "count":
            continue
        m_obj = v["matchup"]
        t_map = m_obj["0"]["teams"]
        t0 = t_map["0"]["team"]
        t1 = t_map["1"]["team"]
        tm0, tm1 = flatten_meta(t0[0]), flatten_meta(t1[0])
        ts0 = find_dict_key(t0[1:], "team_stats") or {}
        ts1 = find_dict_key(t1[1:], "team_stats") or {}
        st0 = parse_stats_list(ts0.get("stats", []))
        st1 = parse_stats_list(ts1.get("stats", []))
        gp0 = (find_dict_key(t0[1:], "team_remaining_games") or {}).get("total", {})
        gp1 = (find_dict_key(t1[1:], "team_remaining_games") or {}).get("total", {})

        s0 = s1 = ties = 0
        for sw in m_obj.get("stat_winners", []):
            win = sw.get("stat_winner", {})
            if win.get("is_tied"):
                ties += 1
            elif str(win.get("winner_team_key", "")).endswith(f".t.{tm0['team_id']}"):
                s0 += 1
            elif str(win.get("winner_team_key", "")).endswith(f".t.{tm1['team_id']}"):
                s1 += 1

        out.append({
            "week": week_num,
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
    return out


def sync_standings_and_scoreboard(league_key: str, token: str) -> tuple[int, dict, list[dict]]:
    raw = api_get(f"league/{league_key};out=standings,scoreboard", token)
    league_arr = raw["fantasy_content"]["league"]
    league_meta = league_arr[0]
    current_week = int(league_meta.get("current_week", 9))

    standings_val = find_dict_key(league_arr[1:], "standings")
    standings_block = standings_val[0]["teams"]
    teams_updates: dict[int, dict] = {}
    for k, v in standings_block.items():
        if k == "count":
            continue
        t_node = v["team"]
        tm = flatten_meta(t_node[0])
        tid = int(tm["team_id"])
        st_info = find_dict_key(t_node[1:], "team_standings") or {}
        ot = st_info.get("outcome_totals", {})
        ts_node = find_dict_key(t_node[1:], "team_stats")
        upd = {
            "rank": int(st_info.get("rank", 0)),
            "wins": int(ot.get("wins", 0)),
            "losses": int(ot.get("losses", 0)),
            "ties": int(ot.get("ties", 0)),
            "pct": float(ot.get("percentage", 0)),
            "gb": 0.0 if st_info.get("games_back") in ("-", "", None) else float(st_info["games_back"]),
            "waiver": int(tm.get("waiver_priority", 0)),
            "moves": int(tm.get("number_of_moves", 0)),
        }
        if ts_node:
            parsed_tot = parse_stats_list(ts_node.get("stats", []))
            upd["_seasonStats"] = parsed_tot
        teams_updates[tid] = upd

    scoreboard_val = find_dict_key(league_arr[1:], "scoreboard")
    sb_matchups = scoreboard_val["0"]["matchups"]
    live_matchups = parse_matchups_block(sb_matchups, current_week)
    return current_week, teams_updates, live_matchups


def fetch_player_avg_stats(league_key: str, player_keys: list[str], token: str) -> dict[str, dict]:
    if not player_keys:
        return {}
    keys_str = ",".join(player_keys)
    raw = api_get(f"league/{league_key}/players;player_keys={keys_str}/stats;type=average_season", token)
    p_node = find_dict_key(raw["fantasy_content"]["league"][1:], "players") or {}
    stats_map = {}
    for k, v in p_node.items():
        if k == "count":
            continue
        arr = v["player"]
        meta = flatten_meta(arr[0])
        pkey = meta.get("player_key")
        ps = find_dict_key(arr[1:], "player_stats") or {}
        if pkey:
            stats_map[pkey] = parse_stats_list(ps.get("stats", []), per_game_fallback=True)
    return stats_map


def parse_basic_player(p_node: list, include_slot: bool = True) -> dict:
    meta = flatten_meta(p_node[0])
    pkey = meta.get("player_key") or ""
    name = (meta.get("name") or {}).get("full") or ""
    nba_team = meta.get("editorial_team_abbr") or ""
    positions = meta.get("display_position") or ""
    status = meta.get("status") or None

    slot = "FA"
    pct_ros = None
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

    return {
        "_key": pkey,
        "slot": slot,
        "player": name,
        "nbaTeam": nba_team,
        "positions": positions,
        "status": status,
        "pctRos": pct_ros,
    }


def sync_rosters(league_key: str, token: str, existing_pstats: dict) -> dict:
    updated = {}
    rank_lookup = {}
    for plist in existing_pstats.values():
        for p in plist:
            rank_lookup[p["player"]] = (p.get("rank"), p.get("preRank"))

    for tid in range(1, 13):
        raw = api_get(f"team/{league_key}.t.{tid}/roster/players;out=percent_owned", token)
        roster_val = find_dict_key(raw["fantasy_content"]["team"][1:], "roster")
        players_node = roster_val["0"]["players"]
        basics = []
        for k, v in players_node.items():
            if k == "count":
                continue
            basics.append(parse_basic_player(v["player"], include_slot=True))

        avg_map = fetch_player_avg_stats(league_key, [b["_key"] for b in basics if b["_key"]], token)
        plist = []
        for b in basics:
            pkey = b.pop("_key")
            st = avg_map.get(pkey, parse_stats_list([]))
            old_rank, old_pre = rank_lookup.get(b["player"], (None, None))
            b["rank"] = old_rank
            b["preRank"] = old_pre
            b.update(st)
            plist.append(b)
        updated[str(tid)] = plist
    return updated


def sync_fa_pool(league_key: str, token: str) -> dict:
    fa_list = []
    for start in (0, 25, 50):
        raw = api_get(
            f"league/{league_key}/players;status=A;sort=AR;start={start};count=25;out=percent_owned",
            token,
        )
        players_node = find_dict_key(raw["fantasy_content"]["league"][1:], "players") or {}
        basics = []
        for k, v in players_node.items():
            if k == "count":
                continue
            basics.append(parse_basic_player(v["player"], include_slot=False))
        avg_map = fetch_player_avg_stats(league_key, [b["_key"] for b in basics if b["_key"]], token)
        for b in basics:
            pkey = b.pop("_key")
            st = avg_map.get(pkey, parse_stats_list([]))
            b["availability"] = "FA"
            b["rank"] = len(fa_list) + 1
            b.update(st)
            fa_list.append(b)
    return {
        "updatedAt": datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)"),
        "source": "Yahoo Fantasy API (Available Players)",
        "count": len(fa_list),
        "players": fa_list[:75],
    }


def main() -> None:
    token = refresh_access_token()
    league_key = resolve_league_key(token)
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")

    current_week, teams_updates, live_matchups = sync_standings_and_scoreboard(league_key, token)

    # Update league-data.json standings
    ld_path = DATA_DIR / "league-data.json"
    ld = json.loads(ld_path.read_text(encoding="utf-8"))
    ld["meta"]["currentWeek"] = current_week
    ld["meta"]["completedWeeks"] = max(8, current_week - 1)
    ld["meta"]["lastUpdated"] = now_tst
    for t in ld["teams"]:
        upd = teams_updates.get(t["id"])
        if upd:
            season_st = upd.pop("_seasonStats", None)
            t.update(upd)
            if season_st and season_st.get("pts"):
                for k in ("fgPct", "ftPct", "tpm", "pts", "reb", "ast", "st", "blk", "to"):
                    if season_st.get(k) is not None:
                        t["stats"][k] = season_st[k]
    ld["teams"].sort(key=lambda x: x["rank"])
    ld_path.write_text(json.dumps(ld, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update weekly-history.json: append any newly completed weeks & refresh live current week
    wh_path = DATA_DIR / "weekly-history.json"
    wh = json.loads(wh_path.read_text(encoding="utf-8"))
    wh["capturedAt"] = now_tst
    existing_weeks = {m["week"] for m in wh.get("weeks1to8", [])}
    for wk in range(1, current_week):
        if wk not in existing_weeks:
            print(f"[INFO] Fetching newly completed Week {wk} scoreboard...")
            wk_raw = api_get(f"league/{league_key}/scoreboard;week={wk}", token)
            sb = find_dict_key(wk_raw["fantasy_content"]["league"][1:], "scoreboard")
            if sb:
                wh["weeks1to8"].extend(parse_matchups_block(sb["0"]["matchups"], wk))
    wh["week9Live"] = live_matchups
    wh_path.write_text(json.dumps(wh, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update player-stats.json
    ps_path = DATA_DIR / "player-stats.json"
    existing_ps = json.loads(ps_path.read_text(encoding="utf-8")) if ps_path.exists() else {}
    new_ps = sync_rosters(league_key, token, existing_ps)
    ps_path.write_text(json.dumps(new_ps, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update fa-pool.json
    fa_payload = sync_fa_pool(league_key, token)
    (DATA_DIR / "fa-pool.json").write_text(json.dumps(fa_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Rebuild derived metrics & sync docs/data/
    subprocess.run([sys.executable, str(ROOT / "scripts" / "build_league_data.py")], check=True)
    print(f"YAHOO_API_SYNC_OK league_key={league_key} week={current_week} fa_count={fa_payload['count']} at={now_tst}")


if __name__ == "__main__":
    main()
