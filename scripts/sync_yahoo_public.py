"""Zero-secret automated public sync for Yahoo Fantasy Basketball D-League (League ID: 1116).

Because D-League is publicly viewable (no login required), this script reads Yahoo's
server-rendered public HTML tables directly using only the Python standard library:
  - Standings (rank, W-L-T, Win%, GB, Last Week, Waiver, Moves)
  - 9-Cat Season Totals & Category H2H W-L-T Records
  - All 12 Team Rosters with 2026-27 Season Averages, Yahoo Ranks & Injury Status (O/Q/P/INJ)
  - Top 75 Available FA / Waiver Players with Season Averages & Availability
  - Current Week Matchup pairings & live scores (when present in server HTML)

Then invokes scripts/build_league_data.py to recompute trends, Schedule Luck,
Keeper surplus, and sync docs/data/.
"""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from html.parser import HTMLParser
from pathlib import Path
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
TST = timezone(timedelta(hours=8))

LEAGUE_ID = os.environ.get("YAHOO_LEAGUE_ID", "1116").strip() or "1116"
BASE_URL = f"https://basketball.fantasysports.yahoo.com/nba/{LEAGUE_ID}"
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


class TableExtractor(HTMLParser):
    """Lightweight stdlib HTML table parser preserving team/player metadata."""

    def __init__(self) -> None:
        super().__init__()
        self.tables: list[list[list[dict]]] = []
        self._in_table = False
        self._in_row = False
        self._in_cell = False
        self._cur_table: list[list[dict]] = []
        self._cur_row: list[dict] = []
        self._cur_text: list[str] = []
        self._cur_links: list[str] = []
        self._cur_spans: list[tuple[str, str]] = []
        self._in_span_cls: str | None = None
        self._span_buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = dict(attrs)
        if tag == "table":
            self._in_table = True
            self._cur_table = []
        elif self._in_table and tag == "tr":
            self._in_row = True
            self._cur_row = []
        elif self._in_row and tag in ("td", "th"):
            self._in_cell = True
            self._cur_text = []
            self._cur_links = []
            self._cur_spans = []
        elif self._in_cell and tag == "a":
            href = attr_map.get("href") or ""
            if href:
                self._cur_links.append(href)
            self._cur_text.append(" ")
        elif self._in_cell and tag == "span":
            cls = attr_map.get("class") or ""
            self._in_span_cls = cls
            self._span_buf = []
            self._cur_text.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag == "span" and self._in_cell and self._in_span_cls is not None:
            txt = " ".join("".join(self._span_buf).split())
            if txt:
                self._cur_spans.append((self._in_span_cls, txt))
            self._in_span_cls = None
            self._span_buf = []
            self._cur_text.append(" ")
        elif tag in ("td", "th") and self._in_cell:
            text = " ".join("".join(self._cur_text).split())
            self._cur_row.append({
                "text": text,
                "links": self._cur_links,
                "spans": self._cur_spans,
            })
            self._in_cell = False
        elif tag == "tr" and self._in_row:
            if self._cur_row:
                self._cur_table.append(self._cur_row)
            self._in_row = False
        elif tag == "table" and self._in_table:
            self.tables.append(self._cur_table)
            self._in_table = False

    def handle_data(self, data: str) -> None:
        if self._in_cell:
            self._cur_text.append(data)
            if self._in_span_cls is not None:
                self._span_buf.append(data)


def fetch_html(url: str, retries: int = 2) -> str:
    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Accept-Language": "en-US,en;q=0.9",
                },
            )
            with urllib.request.urlopen(req, timeout=25) as resp:
                return resp.read().decode("utf-8", errors="ignore")
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(1.5)
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def extract_tables(html_text: str) -> list[list[list[dict]]]:
    p = TableExtractor()
    p.feed(html_text)
    return p.tables


def parse_float(val: str) -> float | None:
    s = (val or "").strip().replace("*", "").replace(",", "").replace("%", "")
    if s in ("", "-", "–", "N/A"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def parse_int(val: str) -> int | None:
    f = parse_float(val)
    return int(round(f)) if f is not None else None


def parse_ratio(val: str) -> tuple[float | None, float | None]:
    if "/" not in (val or ""):
        return None, None
    a, b = val.split("/", 1)
    return parse_float(a), parse_float(b)


def extract_team_id(links: list[str]) -> int | None:
    pat = re.compile(rf"/nba/{re.escape(LEAGUE_ID)}/(\d+)(?:[/?#]|$)")
    for href in links:
        m = pat.search(href)
        if m:
            return int(m.group(1))
    return None


def extract_yahoo_player_id(links: list[str]) -> str | None:
    for href in links:
        m = re.search(r"sports\.yahoo\.com/nba/players/(\d+)", href)
        if m:
            return m.group(1)
    return None


def parse_player_cell(cell: dict) -> dict | None:
    """Parse Yahoo player cell into {player, nbaTeam, positions, status}."""
    raw = cell["text"]
    if not raw or "Empty" in raw:
        return None

    # Locate "<NBA_TEAM> - <POSITIONS>" pattern (e.g. "HOU - PG,SG,SF")
    m = re.search(r"\b([A-Z]{2,3})\s*-\s*([A-Z,]+)\b", raw)
    if not m:
        return None
    nba_team = m.group(1)
    positions = m.group(2)

    prefix = raw[: m.start()].strip()
    # Clean Yahoo inline note labels, video forecast badges & private-use icons FIRST
    prefix = re.sub(
        r"\b(No new player Notes|New Player Note|Player Note|Video Forecast)\b",
        "",
        prefix,
        flags=re.I,
    )
    prefix = re.sub(r"[\ue000-\uf8ff]", " ", prefix).strip()

    status = None
    # Detect trailing status token (OFS, INJ, GTD, NA, O, Q, P, D) either via span or suffix
    for cls, stxt in cell.get("spans", []):
        if "F-injury" in cls or "injury" in cls.lower():
            if stxt in ("O", "Q", "P", "D", "INJ", "OFS", "GTD", "NA"):
                status = stxt
                break
    # Strip trailing standalone status from prefix if glued (now cleanly exposed after removing Video Forecast)
    sm = re.search(r"(?:\s+|(?<=[a-z.]))(OFS|INJ|GTD|NA|O|Q|P|D)$", prefix)
    if sm:
        if not status:
            status = sm.group(1)
        prefix = prefix[: sm.start()].strip()

    player_name = " ".join(prefix.split())
    # Expand Yahoo's abbreviated display names on narrow roster views
    abbr_fixes = {
        "N. Alexander-Walker": "Nickeil Alexander-Walker",
        "K. Caldwell-Pope": "Kentavious Caldwell-Pope",
        "S. Gilgeous-Alexander": "Shai Gilgeous-Alexander",
        "G. Antetokounmpo": "Giannis Antetokounmpo",
        "S. Mamukelashvili": "Sandro Mamukelashvili",
        "K. Towns": "Karl-Anthony Towns",
    }
    player_name = abbr_fixes.get(player_name, player_name)
    if not player_name:
        return None
    return {
        "player": player_name,
        "yahooId": extract_yahoo_player_id(cell.get("links", [])),
        "nbaTeam": nba_team,
        "positions": positions,
        "status": status,
    }


def parse_standings(home_html: str) -> tuple[dict[int, dict], int | None]:
    tables = extract_tables(home_html)
    updates: dict[int, dict] = {}
    for tbl in tables:
        if len(tbl) < 13:
            continue
        hdr = [c["text"] for c in tbl[0]]
        if "W-L-T" in hdr and "Team" in hdr:
            for row in tbl[1:13]:
                if len(row) < 8:
                    continue
                tid = extract_team_id(row[1]["links"])
                if tid is None:
                    continue
                wlt = row[2]["text"].split("-")
                if len(wlt) != 3:
                    continue
                updates[tid] = {
                    "rank": parse_int(row[0]["text"]) or 0,
                    "wins": int(wlt[0]),
                    "losses": int(wlt[1]),
                    "ties": int(wlt[2]),
                    "pct": parse_float(row[3]["text"]) or 0.0,
                    "gb": 0.0 if row[4]["text"].strip() in ("-", "") else (parse_float(row[4]["text"]) or 0.0),
                    "lastWeek": row[5]["text"].strip(),
                    "waiver": parse_int(row[6]["text"]) or 0,
                    "moves": parse_int(row[7]["text"]) or 0,
                }
            break

    # Detect current week from matchup links on league home page
    wk_matches = [int(w) for w in re.findall(r"matchup\?week=(\d+)", home_html)]
    current_week = max(wk_matches) if wk_matches else None
    return updates, current_week


def parse_headtohead_table(url: str, is_record: bool) -> dict[int, dict]:
    html_text = fetch_html(url)
    tables = extract_tables(html_text)
    keys = ["fgPct", "ftPct", "tpm", "pts", "reb", "ast", "st", "blk", "to"]
    out: dict[int, dict] = {}
    for tbl in tables:
        if len(tbl) < 13:
            continue
        hdr_join = " ".join(c["text"] for c in tbl[0])
        if "FG%" in hdr_join and "PTS" in hdr_join:
            for row in tbl[1:13]:
                if len(row) < 10:
                    continue
                tid = extract_team_id(row[0]["links"])
                if tid is None:
                    continue
                if is_record:
                    out[tid] = {keys[i]: row[i + 1]["text"].strip() for i in range(9)}
                else:
                    vals = {}
                    for i, k in enumerate(keys):
                        v = parse_float(row[i + 1]["text"])
                        vals[k] = v if k in ("fgPct", "ftPct") else (int(round(v)) if v is not None else 0)
                    out[tid] = vals
            break
    return out


def find_stat_col_indices(header_row: list[dict]) -> dict[str, int]:
    idx_map: dict[str, int] = {}
    for idx, cell in enumerate(header_row):
        t = re.sub(r"[\ue000-\uf8ff*]", "", cell["text"]).strip()
        if t == "Pos":
            idx_map["slot"] = idx
        elif "Players" in t:
            idx_map["player"] = idx
        elif "Roster Status" in t:
            idx_map["avail"] = idx
        elif t == "Pre-Season":
            idx_map["preRank"] = idx
        elif t.startswith("Current"):
            idx_map["rank"] = idx
        elif "% Ros" in t:
            idx_map["pctRos"] = idx
        elif "FGM/A" in t or ("FGM/" in t and "A" in t):
            idx_map["fgm_a"] = idx
        elif t == "FG%":
            idx_map["fgPct"] = idx
        elif "FTM/A" in t or ("FTM/" in t and "A" in t):
            idx_map["ftm_a"] = idx
        elif t == "FT%":
            idx_map["ftPct"] = idx
        elif t == "3PTM":
            idx_map["tpm"] = idx
        elif t == "PTS":
            idx_map["pts"] = idx
        elif t == "REB":
            idx_map["reb"] = idx
        elif t == "AST":
            idx_map["ast"] = idx
        elif t == "ST":
            idx_map["st"] = idx
        elif t == "BLK":
            idx_map["blk"] = idx
        elif t == "TO":
            idx_map["to"] = idx
    return idx_map


def parse_team_roster(tid: int, existing_pct_ros: dict[str, int | None]) -> list[dict]:
    html_text = fetch_html(f"{BASE_URL}/{tid}?stat1=AS&stat2=AS_2026")
    tables = extract_tables(html_text)
    for tbl in tables:
        if len(tbl) < 10:
            continue
        # Find header row containing "Players" and "PTS"
        hdr_idx = None
        col_map: dict[str, int] = {}
        for i in range(min(3, len(tbl))):
            cm = find_stat_col_indices(tbl[i])
            if "player" in cm and "pts" in cm:
                hdr_idx = i
                col_map = cm
                break
        if hdr_idx is None:
            continue

        # Trim trailing empty cells (Yahoo adds 1 blank cell after TO in roster & FA tables)
        players: list[dict] = []
        for raw_row in tbl[hdr_idx + 1:]:
            row = list(raw_row)
            while row and not row[-1]["text"]:
                row.pop()
            if len(row) < 12:
                continue
            slot = row[col_map.get("slot", 0)]["text"].strip()
            if slot not in ("PG", "SG", "G", "SF", "PF", "F", "C", "FC", "Util", "BN", "IL"):
                continue
            pinfo = parse_player_cell(row[col_map["player"]])
            if not pinfo:
                continue

            # After trimming trailing empty cells, the last 11 cells are ALWAYS:
            # [FGM/A, FG%, FTM/A, FT%, 3PTM, PTS, REB, AST, ST, BLK, TO]
            tail = row[-11:]
            fgm, fga = parse_ratio(tail[0]["text"])
            fg_pct = parse_float(tail[1]["text"])
            ftm, fta = parse_ratio(tail[2]["text"])
            ft_pct = parse_float(tail[3]["text"])

            # Pre-season & Current rank sit at -15 and -14 (before %Start=-13 and MPG=-12)
            pre_rank = parse_int(row[-15]["text"]) if len(row) >= 15 else None
            cur_rank = parse_int(row[-14]["text"]) if len(row) >= 14 else None

            players.append({
                "slot": slot,
                **pinfo,
                "rank": cur_rank,
                "preRank": pre_rank,
                "pctRos": existing_pct_ros.get(pinfo["player"]),
                "fgm": fgm,
                "fga": fga,
                "fgPct": fg_pct,
                "ftm": ftm,
                "fta": fta,
                "ftPct": ft_pct,
                "tpm": parse_float(tail[4]["text"]),
                "pts": parse_float(tail[5]["text"]),
                "reb": parse_float(tail[6]["text"]),
                "ast": parse_float(tail[7]["text"]),
                "st": parse_float(tail[8]["text"]),
                "blk": parse_float(tail[9]["text"]),
                "to": parse_float(tail[10]["text"]),
            })
        if players:
            return players
    return []


def parse_fa_pool() -> list[dict]:
    fa_players: list[dict] = []
    seen = set()
    for count in (0, 25, 50):
        url = f"{BASE_URL}/players?status=A&pos=P&stat1=S_AS_2026&sort=AR&sdir=1&count={count}"
        html_text = fetch_html(url)
        tables = extract_tables(html_text)
        for tbl in tables:
            if len(tbl) < 10:
                continue
            hdr_idx = None
            col_map: dict[str, int] = {}
            for i in range(min(3, len(tbl))):
                cm = find_stat_col_indices(tbl[i])
                if "player" in cm and "pts" in cm:
                    hdr_idx = i
                    col_map = cm
                    break
            if hdr_idx is None:
                continue

            for raw_row in tbl[hdr_idx + 1:]:
                row = list(raw_row)
                while row and not row[-1]["text"]:
                    row.pop()
                if len(row) < 15:
                    continue
                pinfo = parse_player_cell(row[col_map["player"]])
                if not pinfo or pinfo["player"] in seen:
                    continue
                seen.add(pinfo["player"])

                # After trimming trailing empty cells, last 11 cells are ALWAYS:
                # [FGM/A, FG%, FTM/A, FT%, 3PTM, PTS, REB, AST, ST, BLK, TO]
                tail = row[-11:]
                fgm, fga = parse_ratio(tail[0]["text"])
                ftm, fta = parse_ratio(tail[2]["text"])
                avail = row[col_map["avail"]]["text"].strip() if "avail" in col_map and col_map["avail"] < len(row) else "FA"
                cur_rank = parse_int(row[col_map["rank"]]["text"]) if "rank" in col_map and col_map["rank"] < len(row) else None
                pct_ros = parse_int(row[col_map["pctRos"]]["text"]) if "pctRos" in col_map and col_map["pctRos"] < len(row) else None

                fa_players.append({
                    **pinfo,
                    "availability": avail or "FA",
                    "rank": cur_rank,
                    "pctRos": pct_ros,
                    "fgm": fgm,
                    "fga": fga,
                    "fgPct": parse_float(tail[1]["text"]),
                    "ftm": ftm,
                    "fta": fta,
                    "ftPct": parse_float(tail[3]["text"]),
                    "tpm": parse_float(tail[4]["text"]),
                    "pts": parse_float(tail[5]["text"]),
                    "reb": parse_float(tail[6]["text"]),
                    "ast": parse_float(tail[7]["text"]),
                    "st": parse_float(tail[8]["text"]),
                    "blk": parse_float(tail[9]["text"]),
                    "to": parse_float(tail[10]["text"]),
                })
            break
        time.sleep(0.4)
    return fa_players


def main() -> None:
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    print(f"[INFO] Starting public Yahoo D-League sync at {now_tst}...")

    # 1. Standings & current week
    home_html = fetch_html(BASE_URL)
    standings_map, current_week = parse_standings(home_html)
    print(f"[INFO] Standings parsed: {len(standings_map)} teams, detected week={current_week}")

    # 2. Season 9-Cat Totals & Category Records
    totals_map = parse_headtohead_table(f"{BASE_URL}/headtoheadstats?pt=P&type=stats", is_record=False)
    records_map = parse_headtohead_table(f"{BASE_URL}/headtoheadstats?pt=P&type=record", is_record=True)
    print(f"[INFO] 9-Cat totals={len(totals_map)}, catRecords={len(records_map)}")

    # Update league-data.json
    ld_path = DATA_DIR / "league-data.json"
    ld = json.loads(ld_path.read_text(encoding="utf-8"))
    if current_week:
        ld["meta"]["currentWeek"] = current_week
    ld["meta"]["lastUpdated"] = now_tst
    for t in ld["teams"]:
        tid = t["id"]
        if tid in standings_map:
            t.update(standings_map[tid])
        if tid in totals_map:
            for k, v in totals_map[tid].items():
                if v is not None:
                    t["stats"][k] = v
        if tid in records_map:
            t["catRecords"] = records_map[tid]
    ld["teams"].sort(key=lambda x: x["rank"])
    ld_path.write_text(json.dumps(ld, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # 3. All 12 Team Rosters + Season Avg 9-Cat + Injury Status
    ps_path = DATA_DIR / "player-stats.json"
    existing_ps = json.loads(ps_path.read_text(encoding="utf-8")) if ps_path.exists() else {}
    existing_pct_ros = {
        p["player"]: p.get("pctRos")
        for plist in existing_ps.values()
        for p in plist
    }

    new_ps = dict(existing_ps)
    total_rostered = 0
    for tid in range(1, 13):
        roster = parse_team_roster(tid, existing_pct_ros)
        if len(roster) >= 10:
            new_ps[str(tid)] = roster
            total_rostered += len(roster)
        else:
            print(f"[WARN] Team {tid} returned {len(roster)} players; preserving previous snapshot.")
        time.sleep(0.35)
    ps_path.write_text(json.dumps(new_ps, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[INFO] Rosters synced: {total_rostered} players across 12 teams")

    # 4. Top 75 Available FA / Waiver Pool
    fa_players = parse_fa_pool()
    if len(fa_players) >= 25:
        fa_payload = {
            "updatedAt": now_tst,
            "source": "Yahoo Fantasy Public Pages (FA + Waivers)",
            "count": len(fa_players),
            "players": fa_players,
        }
        (DATA_DIR / "fa-pool.json").write_text(
            json.dumps(fa_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"[INFO] FA Pool synced: {len(fa_players)} available players")
    else:
        print(f"[WARN] FA Pool returned only {len(fa_players)} players; preserving previous snapshot.")

    # 5. Update weekly-history timestamp & rebuild full derived metrics + sync docs/data/
    wh_path = DATA_DIR / "weekly-history.json"
    if wh_path.exists():
        wh = json.loads(wh_path.read_text(encoding="utf-8"))
        wh["capturedAt"] = now_tst
        wh_path.write_text(json.dumps(wh, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    subprocess.run([sys.executable, str(ROOT / "scripts" / "build_league_data.py")], check=True)
    print(f"PUBLIC_SYNC_OK teams={len(standings_map)} rosters={total_rostered} fa={len(fa_players)} at={now_tst}")


if __name__ == "__main__":
    main()
