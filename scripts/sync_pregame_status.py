"""Zero-secret high-frequency NBA Pre-Game Availability, Injury Report & Daily Slate Sync.

Fetches in 2 fast JSON calls (~2s total):
  1. ESPN NBA League-wide Live Injury & Pre-Game Availability Report
     (Out / Doubtful / Questionable / Day-To-Day / Probable + beat-reporter comment + timestamp)
  2. ESPN NBA Scoreboard for Today's (or next upcoming) NBA game day with Taiwan tip-off times

Cross-references all entries against D-League's 744-player pool (data/all-nba-players.json)
and recent NBA news (data/nba-news.json) to power:
  - Daily GM Briefing ("☀️ 今日戰情") pre-game availability ticker
  - Site-wide Player Hover News & Pre-Game Status Popover

Outputs:
  - data/pregame-status.json
  - docs/data/pregame-status.json
  - docs/data/pregame-status.js (offline/file:// fallback)
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
import re
import unicodedata

from sync_yahoo_public import DATA_DIR, TST, fetch_html

try:
    from zoneinfo import ZoneInfo
    NBA_TZ = ZoneInfo("America/New_York")
except Exception:
    NBA_TZ = timezone(timedelta(hours=-5))

ROOT = Path(__file__).resolve().parent.parent
DOCS_DATA_DIR = ROOT / "docs" / "data"

ESPN_INJURIES_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries"
ESPN_SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates={yyyymmdd}"
ESPN_SUMMARY_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event={event_id}"
ESPN_TEAMS_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams"
ESPN_DEPTHCHART_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/{team_id}/depthcharts"

ESPN_TO_YAHOO = {
    "GS": "GSW",
    "NO": "NOP",
    "NY": "NYK",
    "SA": "SAS",
    "UTAH": "UTA",
    "WSH": "WAS",
    "PHO": "PHX",
}

TEAM_NAME_TO_ABBR = {
    "atlanta hawks": "ATL", "boston celtics": "BOS", "brooklyn nets": "BKN",
    "charlotte hornets": "CHA", "chicago bulls": "CHI", "cleveland cavaliers": "CLE",
    "dallas mavericks": "DAL", "denver nuggets": "DEN", "detroit pistons": "DET",
    "golden state warriors": "GSW", "houston rockets": "HOU", "indiana pacers": "IND",
    "la clippers": "LAC", "los angeles clippers": "LAC", "los angeles lakers": "LAL",
    "memphis grizzlies": "MEM", "miami heat": "MIA", "milwaukee bucks": "MIL",
    "minnesota timberwolves": "MIN", "new orleans pelicans": "NOP", "new york knicks": "NYK",
    "oklahoma city thunder": "OKC", "orlando magic": "ORL", "philadelphia 76ers": "PHI",
    "phoenix suns": "PHX", "portland trail blazers": "POR", "sacramento kings": "SAC",
    "san antonio spurs": "SAS", "toronto raptors": "TOR", "utah jazz": "UTA",
    "washington wizards": "WAS",
}


def norm_abbr(abbr: str) -> str:
    a = (abbr or "").upper().strip()
    return ESPN_TO_YAHOO.get(a, a)


def norm_name(name: str) -> str:
    s = unicodedata.normalize("NFKD", name or "")
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("’", "'").replace(".", "").replace("-", " ")
    return re.sub(r"\s+", " ", s).strip()


def norm_name_no_suffix(name: str) -> str:
    return re.sub(r"\s+(jr|sr|ii|iii|iv|v)$", "", norm_name(name)).strip()


def fmt_tst(iso_str: str) -> tuple[str, float]:
    if not iso_str:
        return "", 0.0
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return dt.astimezone(TST).strftime("%m/%d %H:%M"), dt.timestamp()
    except Exception:
        return iso_str[:16], 0.0


def parse_game_env(comp: dict) -> dict | None:
    """Extract pure game-pace environment indicators (O/U total & spread margin) from ESPN scoreboard competition odds."""
    odds_list = comp.get("odds") or []
    if not odds_list or not isinstance(odds_list[0], dict):
        return None
    odds = odds_list[0]
    ou = None
    try:
        if odds.get("overUnder") is not None:
            ou = round(float(odds["overUnder"]), 1)
    except (TypeError, ValueError):
        ou = None
    spread = None
    try:
        if odds.get("spread") is not None:
            spread = round(float(odds["spread"]), 1)
    except (TypeError, ValueError):
        spread = None
    if spread is None:
        details = str(odds.get("details") or "")
        m = re.search(r"([+-]?\d+(?:\.\d+)?)\s*$", details.strip())
        if m:
            try:
                spread = round(float(m.group(1)), 1)
            except ValueError:
                spread = None
    if ou is None and spread is None:
        return None
    abs_spread = round(abs(spread), 1) if spread is not None else None
    pace_tier = "high" if (ou is not None and ou >= 234.0) else ("low" if (ou is not None and ou <= 216.0) else "normal")
    blowout_risk = bool(abs_spread is not None and abs_spread >= 12.5)
    return {
        "overUnder": ou,
        "spread": spread,
        "absSpread": abs_spread,
        "paceTier": pace_tier,
        "blowoutRisk": blowout_risk,
    }


def fetch_slate(target_dt: datetime) -> tuple[str, list[dict], set[str]]:
    """Fetch NBA games for target_dt (rolling up to 7 days ahead across holidays/All-Star breaks)."""
    for offset in range(7):
        d = target_dt + timedelta(days=offset)
        ds_api = d.strftime("%Y%m%d")
        ds_iso = d.strftime("%Y-%m-%d")
        data = json.loads(fetch_html(ESPN_SCOREBOARD_URL.format(yyyymmdd=ds_api)))
        events = data.get("events", [])
        if not events:
            continue
        games = []
        playing_teams: set[str] = set()
        for ev in events:
            comp = (ev.get("competitions") or [{}])[0]
            comps = comp.get("competitors", [])
            away = next((c for c in comps if c.get("homeAway") == "away"), {})
            home = next((c for c in comps if c.get("homeAway") == "home"), {})
            away_abbr = norm_abbr((away.get("team") or {}).get("abbreviation", ""))
            home_abbr = norm_abbr((home.get("team") or {}).get("abbreviation", ""))
            if away_abbr:
                playing_teams.add(away_abbr)
            if home_abbr:
                playing_teams.add(home_abbr)
            tip_tst, ts = fmt_tst(ev.get("date") or "")
            st = (ev.get("status") or {}).get("type") or {}
            games.append({
                "id": ev.get("id"),
                "away": away_abbr,
                "home": home_abbr,
                "tipoffTst": tip_tst,
                "state": st.get("state", "pre"),  # "pre" | "in" | "post"
                "detail": st.get("shortDetail", ""),
                "awayScore": away.get("score") if st.get("state") != "pre" else None,
                "homeScore": home.get("score") if st.get("state") != "pre" else None,
                "ts": ts,
                "gameEnv": parse_game_env(comp),
            })
        games.sort(key=lambda g: g["ts"])
        # If today's entire slate is already Final ('post'), automatically roll forward to next upcoming game day
        if offset == 0 and games and all(g["state"] == "post" for g in games):
            continue
        return ds_iso, games, playing_teams
    return target_dt.strftime("%Y-%m-%d"), [], set()


def _parse_made_att(raw: str) -> tuple[int, int]:
    if not raw or "-" not in raw:
        return 0, 0
    try:
        a, b = raw.split("-", 1)
        return int(a), int(b)
    except Exception:
        return 0, 0


def _safe_int(raw: str) -> int:
    try:
        return int(raw)
    except Exception:
        return 0


def fetch_last_night_top_performers(
    now_nba: datetime,
    exact_lookup: dict[str, dict],
    nosuf_lookup: dict[str, dict],
) -> dict:
    """Fetch Top 15 single-game 9-Cat performers from the most recent completed NBA slate."""
    for offset in (0, 1, 2, 3):
        d = now_nba - timedelta(days=offset)
        ds_api = d.strftime("%Y%m%d")
        ds_iso = d.strftime("%Y-%m-%d")
        try:
            sb = json.loads(fetch_html(ESPN_SCOREBOARD_URL.format(yyyymmdd=ds_api)))
        except Exception:
            continue
        all_events = sb.get("events", [])
        post_events = [
            ev for ev in all_events
            if ((ev.get("status") or {}).get("type") or {}).get("state") == "post"
        ]
        # Keep previous full completed slate while today's slate is still partially in progress
        if not post_events or (offset == 0 and len(post_events) < len(all_events)):
            continue

        def load_event(ev: dict) -> list[dict]:
            eid = ev.get("id")
            if not eid:
                return []
            try:
                summ = json.loads(fetch_html(ESPN_SUMMARY_URL.format(event_id=eid)))
            except Exception:
                return []
            rows: list[dict] = []
            box = summ.get("boxscore") or {}
            for team_block in box.get("players", []):
                t_abbr = norm_abbr((team_block.get("team") or {}).get("abbreviation", ""))
                stats_groups = team_block.get("statistics") or []
                if not stats_groups:
                    continue
                grp = stats_groups[0]
                labels = [str(lb).upper() for lb in (grp.get("labels") or [])]
                idx = {lb: i for i, lb in enumerate(labels)}
                for ath_row in grp.get("athletes", []):
                    if ath_row.get("didNotPlay"):
                        continue
                    stats = ath_row.get("stats") or []
                    if len(stats) < 8:
                        continue
                    ath = ath_row.get("athlete") or {}
                    pname_espn = ath.get("displayName") or ""
                    if not pname_espn:
                        continue
                    get_s = lambda k: stats[idx[k]] if k in idx and idx[k] < len(stats) else ""
                    fgm, fga = _parse_made_att(get_s("FG"))
                    tpm, tpa = _parse_made_att(get_s("3PT"))
                    ftm, fta = _parse_made_att(get_s("FT"))
                    pts = _safe_int(get_s("PTS"))
                    reb = _safe_int(get_s("REB"))
                    ast = _safe_int(get_s("AST"))
                    stl = _safe_int(get_s("STL"))
                    blk = _safe_int(get_s("BLK"))
                    to = _safe_int(get_s("TO"))
                    mins = get_s("MIN")

                    # Balanced 9-Cat single-game explosion score
                    score = round(
                        pts + 1.2 * reb + 1.5 * ast + 3.0 * stl + 3.0 * blk + 1.2 * tpm - 1.5 * to
                        + 1.5 * (fgm - 0.46 * fga) + 1.2 * (ftm - 0.78 * fta),
                        1,
                    )
                    matched = exact_lookup.get(norm_name(pname_espn)) or nosuf_lookup.get(norm_name_no_suffix(pname_espn))
                    rows.append({
                        "player": matched["player"] if matched else pname_espn,
                        "yahooId": matched.get("yahooId") if matched else None,
                        "nbaTeam": (matched.get("nbaTeam") if matched else "") or t_abbr,
                        "positions": matched.get("positions", "") if matched else "",
                        "owner": matched.get("owner", "FA") if matched else "FA",
                        "teamId": matched.get("teamId") if matched else None,
                        "isAvailable": bool(matched.get("isAvailable", True)) if matched else True,
                        "min": mins,
                        "fgm": fgm, "fga": fga,
                        "ftm": ftm, "fta": fta,
                        "tpm": tpm, "pts": pts, "reb": reb, "ast": ast, "st": stl, "blk": blk, "to": to,
                        "gameScore": score,
                    })
            return rows

        all_perf: list[dict] = []
        with ThreadPoolExecutor(max_workers=6) as pool:
            for chunk in pool.map(load_event, post_events):
                all_perf.extend(chunk)
        all_perf.sort(key=lambda r: (-r["gameScore"], -r["pts"]))
        return {
            "dateEst": ds_iso,
            "gamesCount": len(post_events),
            "topPerformers": all_perf[:15],
        }
    return {"dateEst": "", "gamesCount": 0, "topPerformers": []}


def fetch_depth_charts(
    target_abbrs: set[str],
    exact_lookup: dict[str, dict],
    nosuf_lookup: dict[str, dict],
) -> dict[str, dict[str, list[str]]]:
    """Fetch ESPN NBA team depth charts for target teams; individual team failures fail silently."""
    if not target_abbrs:
        return {}
    try:
        teams_raw = json.loads(fetch_html(ESPN_TEAMS_URL))
    except Exception:
        return {}
    id_by_abbr: dict[str, str] = {}
    for sp in teams_raw.get("sports", []):
        for lg in sp.get("leagues", []):
            for t_wrap in lg.get("teams", []):
                t = t_wrap.get("team") or {}
                abbr = norm_abbr(t.get("abbreviation", ""))
                tid = str(t.get("id") or "").strip()
                if abbr and tid and abbr in target_abbrs:
                    id_by_abbr[abbr] = tid

    def _norm_player(raw_name: str) -> str:
        if not raw_name:
            return ""
        matched = exact_lookup.get(norm_name(raw_name)) or nosuf_lookup.get(norm_name_no_suffix(raw_name))
        return matched["player"] if matched else raw_name

    def load_one(item: tuple[str, str]) -> tuple[str, dict[str, list[str]]]:
        abbr, tid = item
        try:
            dc = json.loads(fetch_html(ESPN_DEPTHCHART_URL.format(team_id=tid)))
        except Exception:
            return abbr, {}
        out: dict[str, list[str]] = {}
        for grp in dc.get("depthchart", []) or dc.get("items", []):
            positions = grp.get("positions") or {}
            if not isinstance(positions, dict):
                continue
            for pos_key, pos_obj in positions.items():
                pos_lbl = str(pos_key or "").upper().strip()
                if pos_lbl not in {"PG", "SG", "SF", "PF", "C"}:
                    continue
                names: list[str] = []
                for ath_entry in (pos_obj or {}).get("athletes", [])[:5]:
                    raw_nm = ""
                    if isinstance(ath_entry, dict):
                        ath_obj = ath_entry.get("athlete") if isinstance(ath_entry.get("athlete"), dict) else ath_entry
                        raw_nm = str(ath_obj.get("displayName") or ath_entry.get("displayName") or "").strip()
                    if raw_nm:
                        nm = _norm_player(raw_nm)
                        if nm and nm not in names:
                            names.append(nm)
                if names and pos_lbl not in out:
                    out[pos_lbl] = names
        return abbr, out

    result: dict[str, dict[str, list[str]]] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        for abbr, chart in pool.map(load_one, sorted(id_by_abbr.items())):
            if chart:
                result[abbr] = chart
    return result


def build_team_game_env(games: list[dict]) -> dict[str, dict]:
    """Index per-team game environment (O/U total, spread, pace tier, blowout risk) for today's slate."""
    env_map: dict[str, dict] = {}
    for g in games:
        ge = g.get("gameEnv")
        if not ge:
            continue
        away = g.get("away") or ""
        home = g.get("home") or ""
        if away:
            env_map[away] = {
                "opponent": home,
                "isHome": False,
                "overUnder": ge.get("overUnder"),
                "spread": ge.get("spread"),
                "absSpread": ge.get("absSpread"),
                "paceTier": ge.get("paceTier", "normal"),
                "blowoutRisk": bool(ge.get("blowoutRisk")),
            }
        if home:
            env_map[home] = {
                "opponent": away,
                "isHome": True,
                "overUnder": ge.get("overUnder"),
                "spread": ge.get("spread"),
                "absSpread": ge.get("absSpread"),
                "paceTier": ge.get("paceTier", "normal"),
                "blowoutRisk": bool(ge.get("blowoutRisk")),
            }
    return env_map


def main() -> None:
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    now_nba = datetime.now(NBA_TZ)

    # Load 744-player lookup (separate exact vs suffix-stripped dicts so suffixes never overwrite exact matches)
    exact_lookup: dict[str, dict] = {}
    nosuf_lookup: dict[str, dict] = {}
    all_path = DATA_DIR / "all-nba-players.json"
    if all_path.exists():
        for p in json.loads(all_path.read_text(encoding="utf-8")).get("players", []):
            exact_lookup[norm_name(p["player"])] = p
            nosuf_lookup.setdefault(norm_name_no_suffix(p["player"]), p)

    try:
        slate_date, games, playing_teams = fetch_slate(now_nba)
        inj_raw = json.loads(fetch_html(ESPN_INJURIES_URL))
        last_night = fetch_last_night_top_performers(now_nba, exact_lookup, nosuf_lookup)
    except Exception as exc:
        print(f"[WARN] Pre-game status fetch failed ({exc}); preserving existing pregame-status.json.")
        return

    injuries: list[dict] = []
    for t_entry in inj_raw.get("injuries", []):
        t_name = (t_entry.get("displayName") or "").lower().strip()
        fallback_abbr = TEAM_NAME_TO_ABBR.get(t_name, "")
        for it in t_entry.get("injuries", []):
            ath = it.get("athlete") or {}
            pname_espn = ath.get("displayName") or ""
            if not pname_espn:
                continue
            matched = exact_lookup.get(norm_name(pname_espn)) or nosuf_lookup.get(norm_name_no_suffix(pname_espn))
            pname = matched["player"] if matched else pname_espn
            nba_team = (matched.get("nbaTeam") if matched else "") or fallback_abbr
            yid = matched.get("yahooId") if matched else None
            st_raw = it.get("status") or ""
            st_abbr = (it.get("type") or {}).get("abbreviation") or ("O" if "Out" in st_raw else "DTD")
            upd_tst, ts = fmt_tst(it.get("date") or "")
            comment = (it.get("shortComment") or it.get("longComment") or "").strip()[:240]
            playing_today = nba_team in playing_teams

            injuries.append({
                "player": pname,
                "yahooId": yid,
                "nbaTeam": nba_team,
                "positions": matched.get("positions", "") if matched else "",
                "owner": matched.get("owner", "FA") if matched else "FA",
                "teamId": matched.get("teamId") if matched else None,
                "isAvailable": matched.get("isAvailable", True) if matched else True,
                "rank": matched.get("rank") if matched else None,
                "status": st_raw,
                "statusAbbr": st_abbr,
                "playingToday": playing_today,
                "updatedAt": upd_tst,
                "ts": ts,
                "comment": comment,
            })

    # Sort: playing today first -> D-League rostered first -> most recent update first -> better Yahoo rank
    injuries.sort(
        key=lambda x: (
            0 if x["playingToday"] else 1,
            0 if not x["isAvailable"] else 1,
            -x["ts"],
            x["rank"] if x["rank"] is not None else 9999,
        )
    )

    # Fetch ESPN Depth Charts for today's teams + teams with key Out/Doubtful players
    dc_targets = set(playing_teams)
    for x in injuries:
        if x["nbaTeam"] and re.search(r"\b(out|doubtful|ofs|suspend)\b", x["status"], re.I):
            if x["rank"] is None or x["rank"] <= 200:
                dc_targets.add(x["nbaTeam"])
    depth_charts = fetch_depth_charts(dc_targets, exact_lookup, nosuf_lookup)
    team_game_env = build_team_game_env(games)

    # Build fast hover index by player name (lowercase) merging pre-game injury status + latest RSS news
    hover_by_player: dict[str, dict] = {}
    for inj in injuries:
        key = inj["player"].lower()
        hover_by_player[key] = {
            "pregame": {
                "status": inj["status"],
                "statusAbbr": inj["statusAbbr"],
                "playingToday": inj["playingToday"],
                "updatedAt": inj["updatedAt"],
                "comment": inj["comment"],
            },
            "news": [],
        }

    news_path = DATA_DIR / "nba-news.json"
    if news_path.exists():
        nw = json.loads(news_path.read_text(encoding="utf-8"))
        for item in nw.get("items", []):
            for mp in item.get("matchedPlayers", []):
                pk = (mp.get("player") or "").lower()
                if not pk:
                    continue
                bucket = hover_by_player.setdefault(pk, {"pregame": None, "news": []})
                if len(bucket["news"]) < 2:
                    bucket["news"].append({
                        "category": item.get("category", "news"),
                        "source": item.get("source", ""),
                        "publishedAt": item.get("publishedAt", ""),
                        "title": item.get("title", ""),
                        "summary": item.get("summary", ""),
                        "url": item.get("url", ""),
                    })

    playing_rostered_inj = sum(1 for x in injuries if x["playingToday"] and not x["isAvailable"])
    fin_games = sum(1 for g in games if g["state"] == "post")
    live_games = sum(1 for g in games if g["state"] == "in")
    pre_games = sum(1 for g in games if g["state"] == "pre")
    slate_short = slate_date[5:].replace("-", "/") if len(slate_date) >= 10 else slate_date
    if live_games > 0 and fin_games > 0:
        prog_label = f"{slate_short} GAMES · {fin_games} 完賽 · {live_games} 進行中 / 共 {len(games)} 場"
    elif live_games > 0:
        prog_label = f"{slate_short} GAMES · {live_games} 進行中 / 共 {len(games)} 場"
    elif fin_games > 0:
        prog_label = f"{slate_short} GAMES · {fin_games}/{len(games)} 已完賽"
    else:
        prog_label = f"{slate_short} GAMES · 0/{len(games)} 尚未開打"

    payload = {
        "updatedAt": now_tst,
        "slateDateEst": slate_date,
        "gamesCount": len(games),
        "isLightNight": 0 < len(games) <= 6,
        "slateProgress": {
            "total": len(games),
            "finished": fin_games,
            "live": live_games,
            "upcoming": pre_games,
            "label": prog_label,
        },
        "playingTeams": sorted(playing_teams),
        "games": games,
        "teamGameEnv": team_game_env,
        "depthCharts": depth_charts,
        "lastNight": last_night,
        "summary": {
            "totalInjuries": len(injuries),
            "playingTodayInjuries": sum(1 for x in injuries if x["playingToday"]),
            "playingTodayRostered": playing_rostered_inj,
            "hoverIndexedPlayers": len(hover_by_player),
            "lastNightGames": last_night.get("gamesCount", 0),
            "depthChartsCount": len(depth_charts),
            "oddsGamesCount": sum(1 for g in games if g.get("gameEnv")),
        },
        "injuries": injuries,
        "hoverByPlayer": hover_by_player,
    }

    out_min = json.dumps(payload, ensure_ascii=False)
    (DATA_DIR / "pregame-status.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA_DIR / "pregame-status.json").write_text(out_min + "\n", encoding="utf-8")
    (DOCS_DATA_DIR / "pregame-status.js").write_text(
        "// Auto-generated NBA pre-game availability & player hover news index for offline/file:// fallback.\n"
        f"window.__DLEAGUE_PREGAME__ = {out_min};\n",
        encoding="utf-8",
    )

    print(
        f"PREGAME_SYNC_OK slate={slate_date} games={len(games)} odds={payload['summary']['oddsGamesCount']} "
        f"depth_charts={len(depth_charts)} injuries={len(injuries)} "
        f"playing_rostered_inj={playing_rostered_inj} hover_players={len(hover_by_player)} at={now_tst}"
    )


if __name__ == "__main__":
    main()
