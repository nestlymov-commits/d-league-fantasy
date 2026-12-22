"""Incremental, resumable NBA player career season-by-season stats sync.

Uses ESPN's public JSON athlete stats API (zero auth, zero scraping) cross-matched
against D-League's 744-player Yahoo NBA pool (data/all-nba-players.json).

Design:
  - Processes players in Yahoo Rank order (#1 -> #744) in configurable batches (--batch-size).
  - Persists progress in data/player-career-history.json so interrupted or scheduled runs
    resume seamlessly without re-fetching completed players.
  - Once all 744 players are captured, subsequent scheduled runs exit cleanly in <1s.

Outputs:
  - data/espn-id-cache.json          (cached name -> ESPN athlete ID map)
  - data/player-career-history.json  (resumable master JSON)
  - data/player-career-history.csv   (flat table for Excel / Google Sheets)
  - docs/data/career-history.json    (compact JSON for web frontend)
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
import argparse
import csv
import json
import re
import time
import unicodedata
import urllib.parse

from sync_yahoo_public import DATA_DIR, TST, fetch_html

ROOT = Path(__file__).resolve().parent.parent
DOCS_DATA_DIR = ROOT / "docs" / "data"

ESPN_TEAMS_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams"
ESPN_ROSTER_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/{team_id}/roster"
ESPN_SEARCH_URL = "https://site.web.api.espn.com/apis/common/v3/search?query={q}&limit=6&type=player&sport=basketball&league=nba"
ESPN_STATS_URL = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/{espn_id}/stats"

TEAM_SLUG_MAP = {
    "atlanta-hawks": "ATL",
    "boston-celtics": "BOS",
    "brooklyn-nets": "BKN",
    "new-jersey-nets": "NJN",
    "charlotte-hornets": "CHA",
    "charlotte-bobcats": "CHA",
    "chicago-bulls": "CHI",
    "cleveland-cavaliers": "CLE",
    "dallas-mavericks": "DAL",
    "denver-nuggets": "DEN",
    "detroit-pistons": "DET",
    "golden-state-warriors": "GSW",
    "houston-rockets": "HOU",
    "indiana-pacers": "IND",
    "la-clippers": "LAC",
    "los-angeles-clippers": "LAC",
    "los-angeles-lakers": "LAL",
    "memphis-grizzlies": "MEM",
    "miami-heat": "MIA",
    "milwaukee-bucks": "MIL",
    "minnesota-timberwolves": "MIN",
    "new-orleans-pelicans": "NOP",
    "new-orleans-hornets": "NOH",
    "new-york-knicks": "NYK",
    "oklahoma-city-thunder": "OKC",
    "seattle-supersonics": "SEA",
    "orlando-magic": "ORL",
    "philadelphia-76ers": "PHI",
    "phoenix-suns": "PHX",
    "portland-trail-blazers": "POR",
    "sacramento-kings": "SAC",
    "san-antonio-spurs": "SAS",
    "toronto-raptors": "TOR",
    "utah-jazz": "UTA",
    "washington-wizards": "WAS",
}


def norm_name(name: str) -> str:
    """Fold accents & punctuation so 'Luka Dončić' matches 'Luka Doncic'."""
    s = unicodedata.normalize("NFKD", name or "")
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("’", "'").replace(".", "").replace("-", " ")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def norm_name_no_suffix(name: str) -> str:
    s = norm_name(name)
    return re.sub(r"\s+(jr|sr|ii|iii|iv|v)$", "", s).strip()


def fetch_json(url: str) -> dict:
    return json.loads(fetch_html(url))


def build_or_load_espn_roster_index(cache_path: Path) -> dict[str, str]:
    """Load cached name -> espnId map; seed from all 30 NBA team rosters if cache is empty."""
    cache: dict[str, str] = {}
    if cache_path.exists():
        try:
            cache = json.loads(cache_path.read_text(encoding="utf-8"))
        except Exception:
            cache = {}

    if len(cache) >= 400:
        return cache

    print("[INFO] Seeding ESPN athlete ID index from all 30 NBA team rosters...")
    teams_data = fetch_json(ESPN_TEAMS_URL)
    teams = teams_data.get("sports", [{}])[0].get("leagues", [{}])[0].get("teams", [])
    for item in teams:
        tid = item.get("team", {}).get("id")
        if not tid:
            continue
        try:
            roster = fetch_json(ESPN_ROSTER_URL.format(team_id=tid))
            for ath in roster.get("athletes", []):
                eid = str(ath.get("id") or "")
                fname = ath.get("fullName") or ath.get("displayName") or ""
                if eid and fname:
                    cache[norm_name(fname)] = eid
                    cache[norm_name_no_suffix(fname)] = eid
        except Exception as exc:
            print(f"  [WARN] Roster team {tid} failed: {exc}")
        time.sleep(0.1)

    cache_path.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[INFO] Seeded {len(cache)} ESPN name keys across 30 NBA rosters.")
    return cache


def resolve_espn_id(player_name: str, cache: dict[str, str]) -> str | None:
    k1 = norm_name(player_name)
    if k1 in cache:
        return cache[k1]
    k2 = norm_name_no_suffix(player_name)
    if k2 in cache:
        return cache[k2]

    # Fallback: ESPN public search API
    try:
        q = urllib.parse.quote(k1)
        data = fetch_json(ESPN_SEARCH_URL.format(q=q))
        items = data.get("items", [])
        # Prefer exact normalized name match
        for it in items:
            dn = it.get("displayName") or ""
            if norm_name(dn) == k1 or norm_name_no_suffix(dn) == k2:
                eid = str(it.get("id") or "")
                if eid:
                    cache[k1] = eid
                    cache[k2] = eid
                    return eid
        # Otherwise accept top NBA player result if last name matches
        last = k2.split()[-1] if k2 else ""
        for it in items:
            dn = norm_name_no_suffix(it.get("displayName") or "")
            if last and last in dn.split():
                eid = str(it.get("id") or "")
                if eid:
                    cache[k1] = eid
                    return eid
    except Exception:
        pass
    return None


def split_made_att(val: str) -> tuple[float | None, float | None]:
    if not val or "-" not in val:
        return None, None
    a, b = val.split("-", 1)
    try:
        return float(a), float(b)
    except ValueError:
        return None, None


def to_float(val: str | None) -> float | None:
    if val is None or val in ("", "-", "--", "N/A"):
        return None
    try:
        return float(val)
    except ValueError:
        return None


def to_int(val: str | None) -> int | None:
    f = to_float(val)
    return int(round(f)) if f is not None else None


def parse_stat_row(labels: list[str], vals: list[str]) -> dict:
    m = {labels[i]: (vals[i] if i < len(vals) else "") for i in range(len(labels))}
    fgm, fga = split_made_att(m.get("FG", ""))
    tpm, tpa = split_made_att(m.get("3PT", ""))
    ftm, fta = split_made_att(m.get("FT", ""))
    fg_pct = to_float(m.get("FG%"))
    tp_pct = to_float(m.get("3P%"))
    ft_pct = to_float(m.get("FT%"))
    return {
        "gp": to_int(m.get("GP")),
        "gs": to_int(m.get("GS")),
        "mpg": to_float(m.get("MIN")),
        "fgm": fgm,
        "fga": fga,
        "fgPct": round(fg_pct / 100.0, 3) if fg_pct is not None and fg_pct > 1 else fg_pct,
        "tpm": tpm,
        "tpa": tpa,
        "tpPct": round(tp_pct / 100.0, 3) if tp_pct is not None and tp_pct > 1 else tp_pct,
        "ftm": ftm,
        "fta": fta,
        "ftPct": round(ft_pct / 100.0, 3) if ft_pct is not None and ft_pct > 1 else ft_pct,
        "orb": to_float(m.get("OR")),
        "drb": to_float(m.get("DR")),
        "reb": to_float(m.get("REB")),
        "ast": to_float(m.get("AST")),
        "stl": to_float(m.get("STL")),
        "blk": to_float(m.get("BLK")),
        "pf": to_float(m.get("PF")),
        "to": to_float(m.get("TO")),
        "pts": to_float(m.get("PTS")),
    }


def fetch_player_career(espn_id: str) -> tuple[list[dict], dict | None]:
    raw = fetch_json(ESPN_STATS_URL.format(espn_id=espn_id))
    team_abbr_by_id = {
        str(k): v.get("abbreviation", "")
        for k, v in (raw.get("teams") or {}).items()
        if isinstance(v, dict)
    }

    avg_cat = next((c for c in raw.get("categories", []) if c.get("name") == "averages"), None)
    if not avg_cat:
        return [], None

    labels = avg_cat.get("labels", [])
    seasons: list[dict] = []
    for row in avg_cat.get("statistics", []):
        season_disp = (row.get("season") or {}).get("displayName") or str((row.get("season") or {}).get("year") or "")
        tid = str(row.get("teamId") or "")
        slug = row.get("teamSlug") or ""
        team_abbr = team_abbr_by_id.get(tid) or TEAM_SLUG_MAP.get(slug) or "TOT"
        parsed = parse_stat_row(labels, row.get("stats", []))
        seasons.append({
            "season": season_disp,
            "team": team_abbr,
            **parsed,
        })

    totals_vals = avg_cat.get("totals") or []
    career = parse_stat_row(labels, totals_vals) if totals_vals else None
    return seasons, career


def export_outputs(history: dict) -> tuple[int, int]:
    """Write master JSON, compact web JSON, and flat CSV for Google Sheets/Excel."""
    master_path = DATA_DIR / "player-career-history.json"
    master_path.write_text(json.dumps(history, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA_DIR / "career-history.json").write_text(
        json.dumps(history, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # Sort players by current Yahoo Rank ascending
    plist = sorted(
        history["players"].values(),
        key=lambda x: (x.get("currentRank") if x.get("currentRank") is not None else 9999, x.get("player", "")),
    )

    headers = [
        "目前Rank", "球員姓名", "聯盟歸屬", "賽季", "球隊",
        "GP", "GS", "MPG",
        "FGM", "FGA", "FG%", "3PTM", "3PTA", "3P%", "FTM", "FTA", "FT%",
        "REB", "AST", "STL", "BLK", "TO", "PTS",
    ]
    rows: list[list] = [headers]
    for p in plist:
        rank_v = p.get("currentRank") if p.get("currentRank") is not None else ""
        name = p["player"]
        owner = p.get("owner", "FA")
        # Most recent season first for readability in Sheets
        for s in reversed(p.get("seasons", [])):
            rows.append([
                rank_v, name, owner, s["season"], s["team"],
                s["gp"] if s["gp"] is not None else "",
                s["gs"] if s["gs"] is not None else "",
                s["mpg"] if s["mpg"] is not None else "",
                s["fgm"] if s["fgm"] is not None else "",
                s["fga"] if s["fga"] is not None else "",
                f"{s['fgPct']:.3f}" if s["fgPct"] is not None else "",
                s["tpm"] if s["tpm"] is not None else "",
                s["tpa"] if s["tpa"] is not None else "",
                f"{s['tpPct']:.3f}" if s["tpPct"] is not None else "",
                s["ftm"] if s["ftm"] is not None else "",
                s["fta"] if s["fta"] is not None else "",
                f"{s['ftPct']:.3f}" if s["ftPct"] is not None else "",
                s["reb"] if s["reb"] is not None else "",
                s["ast"] if s["ast"] is not None else "",
                s["stl"] if s["stl"] is not None else "",
                s["blk"] if s["blk"] is not None else "",
                s["to"] if s["to"] is not None else "",
                s["pts"] if s["pts"] is not None else "",
            ])
        car = p.get("career")
        if car:
            distinct_seasons = len({s["season"] for s in p.get("seasons", []) if s.get("season")})
            rows.append([
                rank_v, name, owner, "生涯平均 (Career)", f"{distinct_seasons} 季",
                car["gp"] if car["gp"] is not None else "",
                car["gs"] if car["gs"] is not None else "",
                car["mpg"] if car["mpg"] is not None else "",
                car["fgm"] if car["fgm"] is not None else "",
                car["fga"] if car["fga"] is not None else "",
                f"{car['fgPct']:.3f}" if car["fgPct"] is not None else "",
                car["tpm"] if car["tpm"] is not None else "",
                car["tpa"] if car["tpa"] is not None else "",
                f"{car['tpPct']:.3f}" if car["tpPct"] is not None else "",
                car["ftm"] if car["ftm"] is not None else "",
                car["fta"] if car["fta"] is not None else "",
                f"{car['ftPct']:.3f}" if car["ftPct"] is not None else "",
                car["reb"] if car["reb"] is not None else "",
                car["ast"] if car["ast"] is not None else "",
                car["stl"] if car["stl"] is not None else "",
                car["blk"] if car["blk"] is not None else "",
                car["to"] if car["to"] is not None else "",
                car["pts"] if car["pts"] is not None else "",
            ])

    csv_path = DATA_DIR / "player-career-history.csv"
    with csv_path.open("w", newline="", encoding="utf-8-sig") as f:
        csv.writer(f).writerows(rows)

    return len(plist), len(rows) - 1


def main() -> None:
    ap = argparse.ArgumentParser(description="Incremental NBA career stats fetcher")
    ap.add_argument("--batch-size", type=int, default=60, help="Players to fetch per run (default: 60)")
    args = ap.parse_args()

    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    all_players_raw = json.loads((DATA_DIR / "all-nba-players.json").read_text(encoding="utf-8"))
    all_players = sorted(
        all_players_raw.get("players", []),
        key=lambda p: (p.get("rank") if p.get("rank") is not None else 9999, p["player"]),
    )

    master_path = DATA_DIR / "player-career-history.json"
    if master_path.exists():
        history = json.loads(master_path.read_text(encoding="utf-8"))
    else:
        history = {
            "updatedAt": now_tst,
            "source": "ESPN Public NBA Career Regular Season Averages (matched to Yahoo 744-player pool)",
            "totalPoolCount": len(all_players),
            "completedCount": 0,
            "players": {},
        }

    # Always refresh currentRank & D-League owner on already-fetched players
    for p in all_players:
        key = str(p.get("yahooId") or p["player"])
        if key in history["players"]:
            history["players"][key]["currentRank"] = p.get("rank")
            history["players"][key]["owner"] = p.get("owner", "FA")

    pending = [p for p in all_players if str(p.get("yahooId") or p["player"]) not in history["players"]]
    if not pending:
        history["updatedAt"] = now_tst
        history["totalPoolCount"] = len(all_players)
        history["completedCount"] = len(history["players"])
        done_cnt, row_cnt = export_outputs(history)
        print(f"CAREER_SYNC_COMPLETE done={done_cnt}/{len(all_players)} rows={row_cnt} at={now_tst}")
        return

    cache_path = DATA_DIR / "espn-id-cache.json"
    espn_cache = build_or_load_espn_roster_index(cache_path)

    batch = pending[: max(1, args.batch_size)]
    fetched = 0
    matched_stats = 0
    for idx, p in enumerate(batch, 1):
        key = str(p.get("yahooId") or p["player"])
        eid = resolve_espn_id(p["player"], espn_cache)
        seasons: list[dict] = []
        career: dict | None = None
        if eid:
            try:
                seasons, career = fetch_player_career(eid)
                if seasons:
                    matched_stats += 1
            except Exception as exc:
                print(f"  [WARN] {p['player']} (espn={eid}): {exc}")
            time.sleep(0.12)

        history["players"][key] = {
            "player": p["player"],
            "yahooId": p.get("yahooId"),
            "espnId": eid,
            "nbaTeam": p.get("nbaTeam", ""),
            "positions": p.get("positions", ""),
            "currentRank": p.get("rank"),
            "owner": p.get("owner", "FA"),
            "seasonsCount": len({s["season"] for s in seasons if s.get("season")}),
            "seasons": seasons,
            "career": career,
            "fetchedAt": now_tst,
        }
        fetched += 1
        if idx % 20 == 0 or idx == len(batch):
            print(f"  progress {idx}/{len(batch)}: {p['player']} -> {len(seasons)} seasons (espn={eid})")

    cache_path.write_text(json.dumps(espn_cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    history["updatedAt"] = now_tst
    history["totalPoolCount"] = len(all_players)
    history["completedCount"] = len(history["players"])
    done_cnt, row_cnt = export_outputs(history)
    remaining = max(0, len(all_players) - done_cnt)
    print(
        f"CAREER_SYNC_OK fetched={fetched} with_stats={matched_stats} "
        f"done={done_cnt}/{len(all_players)} remaining={remaining} rows={row_cnt} at={now_tst}"
    )


if __name__ == "__main__":
    main()
