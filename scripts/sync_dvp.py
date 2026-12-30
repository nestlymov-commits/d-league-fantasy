"""Zero-secret NBA 30-Team DvP (Defense vs. Position) Engine.

Fetches public ESPN NBA Scoreboard & Event Summary Boxscores over a 21-day
rolling window with an incremental event cache (data/dvp-event-cache.json),
so daily runs only fetch newly completed games (~5-10 requests).

Outputs:
  - data/nba-dvp.json
  - docs/data/nba-dvp.json
  - docs/data/nba-dvp.js (offline/file:// fallback)
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from pathlib import Path
import argparse
import json
import math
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
CACHE_PATH = DATA_DIR / "dvp-event-cache.json"

ESPN_SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates={yyyymmdd}"
ESPN_SUMMARY_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event={event_id}"

POSITIONS = ("PG", "SG", "SF", "PF", "C")
ALL_NBA_TEAMS = (
    "ATL", "BOS", "BKN", "CHA", "CHI", "CLE", "DAL", "DEN", "DET", "GSW",
    "HOU", "IND", "LAC", "LAL", "MEM", "MIA", "MIL", "MIN", "NOP", "NYK",
    "OKC", "ORL", "PHI", "PHX", "POR", "SAC", "SAS", "TOR", "UTA", "WAS",
)
ESPN_TO_YAHOO = {
    "GS": "GSW",
    "NO": "NOP",
    "NY": "NYK",
    "SA": "SAS",
    "UTAH": "UTA",
    "WSH": "WAS",
    "PHO": "PHX",
}
STAT_KEYS = ("pts", "tpm", "reb", "ast", "stl", "blk", "to", "fgm", "fga")
WINDOW_DAYS = 21
MIN_MINUTES = 10.0


def norm_abbr(abbr: str) -> str:
    a = (abbr or "").upper().strip()
    return ESPN_TO_YAHOO.get(a, a)


def norm_name(name: str) -> str:
    s = unicodedata.normalize("NFKD", name or "")
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("’", "'").replace(".", "").replace("-", " ")
    return re.sub(r"\s+", " ", s).strip()


def load_player_pos_lookup() -> dict[str, list[str]]:
    """Build normalized player name -> primary/eligible Yahoo positions lookup."""
    lookup: dict[str, list[str]] = {}
    pool_path = DATA_DIR / "all-nba-players.json"
    if not pool_path.exists():
        return lookup
    try:
        pool = json.loads(pool_path.read_text(encoding="utf-8"))
        for p in pool.get("players") or []:
            name = norm_name(p.get("player") or "")
            if not name:
                continue
            pos_str = str(p.get("positions") or "").upper()
            pos_list = [tok.strip() for tok in pos_str.split(",") if tok.strip() in POSITIONS]
            if pos_list:
                lookup[name] = pos_list
    except Exception:
        pass
    return lookup


def resolve_positions(player_name: str, espn_pos: str, pos_lookup: dict[str, list[str]]) -> list[str]:
    """Resolve 1-2 canonical positions (PG/SG/SF/PF/C) for a boxscore athlete."""
    yahoo_pos = pos_lookup.get(norm_name(player_name))
    if yahoo_pos:
        return [yahoo_pos[0]]
    ep = (espn_pos or "").upper().strip()
    if ep in POSITIONS:
        return [ep]
    if ep == "G":
        return ["PG", "SG"]
    if ep == "F":
        return ["SF", "PF"]
    return ["SF"]


def parse_minutes(val: str) -> float:
    s = (val or "").strip()
    if not s or s in ("--", "-", "DNP"):
        return 0.0
    if ":" in s:
        parts = s.split(":", 1)
        try:
            return float(parts[0]) + float(parts[1]) / 60.0
        except ValueError:
            return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def parse_made_att(val: str) -> tuple[float, float]:
    s = (val or "").strip()
    if "-" not in s:
        return 0.0, 0.0
    left, right = s.split("-", 1)
    try:
        return float(left), float(right)
    except ValueError:
        return 0.0, 0.0


def parse_float_safe(val: str) -> float:
    try:
        return float((val or "").strip())
    except ValueError:
        return 0.0


def fetch_json(url: str) -> dict:
    raw = fetch_html(url)
    return json.loads(raw)


def fetch_date_events(ds_api: str, ds_iso: str) -> list[dict]:
    """Return completed regular-season/cup NBA event IDs for a date."""
    try:
        sb = fetch_json(ESPN_SCOREBOARD_URL.format(yyyymmdd=ds_api))
    except Exception:
        return []
    out = []
    for ev in sb.get("events") or []:
        eid = str(ev.get("id") or "").strip()
        status = ((ev.get("status") or {}).get("type") or {})
        if not eid or not status.get("completed"):
            continue
        season_type = ((ev.get("season") or {}).get("type"))
        # Exclude preseason (type 1)
        if season_type == 1:
            continue
        out.append({"eventId": eid, "date": ds_iso})
    return out


def parse_event_boxscore(event_id: str, date_iso: str, pos_lookup: dict[str, list[str]]) -> dict | None:
    """Fetch ESPN summary and aggregate opponent-conceded stats by defending team & position."""
    try:
        sm = fetch_json(ESPN_SUMMARY_URL.format(event_id=event_id))
    except Exception:
        return None
    bp = (sm.get("boxscore") or {}).get("players") or []
    if len(bp) != 2:
        return None

    teams_abbr = [norm_abbr((t.get("team") or {}).get("abbreviation") or "") for t in bp]
    if teams_abbr[0] not in ALL_NBA_TEAMS or teams_abbr[1] not in ALL_NBA_TEAMS:
        return None

    conceded: dict[str, dict[str, dict[str, float]]] = {}
    for idx, offense_team in enumerate(bp):
        def_team = teams_abbr[1 - idx]
        def_bucket = conceded.setdefault(def_team, {})
        stats_groups = offense_team.get("statistics") or []
        if not stats_groups:
            continue
        grp = stats_groups[0]
        names = [str(n).upper() for n in (grp.get("names") or [])]
        col = {name: i for i, name in enumerate(names)}
        if "MIN" not in col or "PTS" not in col:
            continue

        for ath in grp.get("athletes") or []:
            if ath.get("didNotPlay"):
                continue
            vals = ath.get("stats") or []
            if len(vals) < len(names):
                continue
            mins = parse_minutes(vals[col["MIN"]])
            if mins < MIN_MINUTES:
                continue
            info = ath.get("athlete") or {}
            name = info.get("displayName") or ""
            espn_pos = ((info.get("position") or {}).get("abbreviation") or "")
            mapped_pos = resolve_positions(name, espn_pos, pos_lookup)
            w = 1.0 / len(mapped_pos)

            fgm, fga = parse_made_att(vals[col["FG"]]) if "FG" in col else (0.0, 0.0)
            tpm, _ = parse_made_att(vals[col["3PT"]]) if "3PT" in col else (0.0, 0.0)
            pts = parse_float_safe(vals[col["PTS"]])
            reb = parse_float_safe(vals[col["REB"]]) if "REB" in col else 0.0
            ast = parse_float_safe(vals[col["AST"]]) if "AST" in col else 0.0
            stl = parse_float_safe(vals[col["STL"]]) if "STL" in col else 0.0
            blk = parse_float_safe(vals[col["BLK"]]) if "BLK" in col else 0.0
            to = parse_float_safe(vals[col["TO"]]) if "TO" in col else 0.0

            row_vals = {
                "gp": 1.0,
                "pts": pts,
                "tpm": tpm,
                "reb": reb,
                "ast": ast,
                "stl": stl,
                "blk": blk,
                "to": to,
                "fgm": fgm,
                "fga": fga,
            }
            for pos in mapped_pos:
                pb = def_bucket.setdefault(pos, {k: 0.0 for k in ("gp", *STAT_KEYS)})
                for k, v in row_vals.items():
                    pb[k] = round(pb[k] + v * w, 4)

    if not conceded:
        return None
    return {"date": date_iso, "conceded": conceded}


def z_scores(values: list[float]) -> list[float]:
    if not values:
        return []
    m = sum(values) / len(values)
    var = sum((x - m) ** 2 for x in values) / len(values)
    sd = math.sqrt(var)
    if sd < 1e-9:
        return [0.0 for _ in values]
    return [(x - m) / sd for x in values]


def build_dvp_payload(events_map: dict[str, dict], window_start_iso: str, window_end_iso: str) -> dict:
    """Aggregate cached events into 30-team x 5-position DvP ratings & ranks."""
    agg: dict[str, dict[str, dict[str, float]]] = {
        team: {pos: {"gp": 0.0, "games": 0, **{k: 0.0 for k in STAT_KEYS}} for pos in POSITIONS}
        for team in ALL_NBA_TEAMS
    }

    for ev in events_map.values():
        conceded = ev.get("conceded") or {}
        for def_team, pos_map in conceded.items():
            if def_team not in agg:
                continue
            for pos, stats in pos_map.items():
                if pos not in agg[def_team]:
                    continue
                gp = float(stats.get("gp") or 0.0)
                if gp <= 0:
                    continue
                dst = agg[def_team][pos]
                dst["gp"] += gp
                dst["games"] += 1
                for k in STAT_KEYS:
                    dst[k] += float(stats.get(k) or 0.0)

    # Compute per-player-game averages for every team & position
    per_pos_rows: dict[str, dict[str, dict]] = {pos: {} for pos in POSITIONS}
    for team in ALL_NBA_TEAMS:
        for pos in POSITIONS:
            b = agg[team][pos]
            gp = b["gp"]
            if gp > 0:
                fg_pct = round(b["fgm"] / b["fga"], 3) if b["fga"] > 0 else 0.46
                per_pos_rows[pos][team] = {
                    "games": b["games"],
                    "samples": round(gp, 1),
                    "pts": round(b["pts"] / gp, 1),
                    "tpm": round(b["tpm"] / gp, 2),
                    "reb": round(b["reb"] / gp, 1),
                    "ast": round(b["ast"] / gp, 1),
                    "stl": round(b["stl"] / gp, 2),
                    "blk": round(b["blk"] / gp, 2),
                    "to": round(b["to"] / gp, 2),
                    "fgPct": fg_pct,
                }
            else:
                per_pos_rows[pos][team] = {
                    "games": 0, "samples": 0.0,
                    "pts": 0.0, "tpm": 0.0, "reb": 0.0, "ast": 0.0,
                    "stl": 0.0, "blk": 0.0, "to": 0.0, "fgPct": 0.46,
                }

    # Rank 1..30 per position (1 = toughest defense, 30 = softest defense / best matchup)
    teams_out: dict[str, dict] = {team: {"positions": {}, "overallRank": 15} for team in ALL_NBA_TEAMS}
    for pos in POSITIONS:
        active_teams = [t for t in ALL_NBA_TEAMS if per_pos_rows[pos][t]["samples"] > 0]
        if len(active_teams) >= 2:
            z_pts = z_scores([per_pos_rows[pos][t]["pts"] for t in active_teams])
            z_tpm = z_scores([per_pos_rows[pos][t]["tpm"] for t in active_teams])
            z_reb = z_scores([per_pos_rows[pos][t]["reb"] for t in active_teams])
            z_ast = z_scores([per_pos_rows[pos][t]["ast"] for t in active_teams])
            z_stl = z_scores([per_pos_rows[pos][t]["stl"] for t in active_teams])
            z_blk = z_scores([per_pos_rows[pos][t]["blk"] for t in active_teams])
            z_fg = z_scores([per_pos_rows[pos][t]["fgPct"] for t in active_teams])
            z_to = z_scores([per_pos_rows[pos][t]["to"] for t in active_teams])

            toughness = {}
            for i, t in enumerate(active_teams):
                # Lower conceded counting/pct & higher forced TO = tougher defense
                score = -(z_pts[i] + z_tpm[i] + z_reb[i] + z_ast[i] + z_stl[i] + z_blk[i] + z_fg[i]) + z_to[i]
                toughness[t] = round(score, 2)
        else:
            toughness = {t: 0.0 for t in ALL_NBA_TEAMS}

        ordered = sorted(ALL_NBA_TEAMS, key=lambda t: (-toughness.get(t, -999.0), t))
        for rank_idx, team in enumerate(ordered, start=1):
            row = dict(per_pos_rows[pos][team])
            row["rank"] = rank_idx
            row["toughness"] = toughness.get(team, 0.0)
            row["tier"] = "hard" if rank_idx <= 6 else ("soft" if rank_idx >= 25 else "neutral")
            teams_out[team]["positions"][pos] = row

    # Overall defensive rank across all 5 positions
    avg_ranks = {
        t: sum(teams_out[t]["positions"][p]["rank"] for p in POSITIONS) / len(POSITIONS)
        for t in ALL_NBA_TEAMS
    }
    overall_order = sorted(ALL_NBA_TEAMS, key=lambda t: (avg_ranks[t], t))
    for idx, t in enumerate(overall_order, start=1):
        teams_out[t]["overallRank"] = idx

    return {
        "updatedAt": datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)"),
        "windowDays": WINDOW_DAYS,
        "windowStart": window_start_iso,
        "windowEnd": window_end_iso,
        "eventCount": len(events_map),
        "positions": list(POSITIONS),
        "teams": teams_out,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync 21-day rolling NBA 30-team DvP ratings.")
    parser.add_argument("--full", action="store_true", help="Scan all 21 days of ESPN Scoreboard instead of recent 3-day incremental scan.")
    args = parser.parse_args()

    pos_lookup = load_player_pos_lookup()
    now_nba = datetime.now(NBA_TZ)
    dates = []
    for offset in range(1, WINDOW_DAYS + 1):
        d = now_nba - timedelta(days=offset)
        dates.append((d.strftime("%Y%m%d"), d.strftime("%Y-%m-%d")))

    window_end_iso = dates[0][1]
    window_start_iso = dates[-1][1]

    cache: dict[str, dict] = {}
    if CACHE_PATH.exists():
        try:
            raw_cache = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
            cache = raw_cache.get("events") or {}
        except Exception:
            cache = {}

    # Prune events outside the 21-day window
    valid_dates = {d_iso for _, d_iso in dates}
    cache = {eid: ev for eid, ev in cache.items() if ev.get("date") in valid_dates}

    # Incremental FinOps mode: when >= 100 cached events exist, only scan last 3 days
    scan_dates = dates if (args.full or len(cache) < 100) else dates[:3]
    discovered: list[dict] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(fetch_date_events, ds_api, ds_iso) for ds_api, ds_iso in scan_dates]
        for fut in as_completed(futs):
            discovered.extend(fut.result())

    missing = [ev for ev in discovered if ev["eventId"] not in cache]
    mode_lbl = f"full-{len(scan_dates)}d" if len(scan_dates) > 3 else f"inc-{len(scan_dates)}d"
    print(f"DvP window {window_start_iso}..{window_end_iso} ({mode_lbl}): scanned={len(discovered)} cached={len(cache)} missing={len(missing)}")

    if missing:
        with ThreadPoolExecutor(max_workers=6) as pool:
            futs = {
                pool.submit(parse_event_boxscore, ev["eventId"], ev["date"], pos_lookup): ev["eventId"]
                for ev in missing
            }
            for fut in as_completed(futs):
                eid = futs[fut]
                res = fut.result()
                if res:
                    cache[eid] = res

    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_PATH.write_text(
        json.dumps({"updatedAt": datetime.now(TST).isoformat(), "events": cache}, ensure_ascii=False),
        encoding="utf-8",
    )

    payload = build_dvp_payload(cache, window_start_iso, window_end_iso)
    json_str = json.dumps(payload, ensure_ascii=False, indent=2)
    min_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))

    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "nba-dvp.json").write_text(json_str, encoding="utf-8")
    (DOCS_DATA_DIR / "nba-dvp.json").write_text(min_json, encoding="utf-8")
    (DOCS_DATA_DIR / "nba-dvp.js").write_text(f"window.__NBA_DVP__ = {min_json};\n", encoding="utf-8")

    # Quick summary
    sample_pg = sorted(ALL_NBA_TEAMS, key=lambda t: payload["teams"][t]["positions"]["PG"]["rank"])
    print(f"Saved nba-dvp.json ({len(min_json)/1024:.1f} KB, events={payload['eventCount']})")
    print(f"  PG toughest: {sample_pg[:3]} | softest: {sample_pg[-3:]}")


if __name__ == "__main__":
    main()
