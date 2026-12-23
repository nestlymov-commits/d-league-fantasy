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
            })
        games.sort(key=lambda g: g["ts"])
        # If today's entire slate is already Final ('post'), automatically roll forward to next upcoming game day
        if offset == 0 and games and all(g["state"] == "post" for g in games):
            continue
        return ds_iso, games, playing_teams
    return target_dt.strftime("%Y-%m-%d"), [], set()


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
    payload = {
        "updatedAt": now_tst,
        "slateDateEst": slate_date,
        "gamesCount": len(games),
        "isLightNight": 0 < len(games) <= 6,
        "playingTeams": sorted(playing_teams),
        "games": games,
        "summary": {
            "totalInjuries": len(injuries),
            "playingTodayInjuries": sum(1 for x in injuries if x["playingToday"]),
            "playingTodayRostered": playing_rostered_inj,
            "hoverIndexedPlayers": len(hover_by_player),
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
        f"PREGAME_SYNC_OK slate={slate_date} games={len(games)} injuries={len(injuries)} "
        f"playing_rostered_inj={playing_rostered_inj} hover_players={len(hover_by_player)} at={now_tst}"
    )


if __name__ == "__main__":
    main()
