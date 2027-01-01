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
if not re.fullmatch(r"\d{1,10}", LEAGUE_ID):
    raise ValueError(f"Invalid YAHOO_LEAGUE_ID: {LEAGUE_ID!r}")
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
        self._cur_titles: list[str] = []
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
            self._cur_titles = []
        elif self._in_cell and tag == "a":
            href = attr_map.get("href") or ""
            if href:
                self._cur_links.append(href)
            title = attr_map.get("title") or ""
            if title:
                self._cur_titles.append(title)
            self._cur_text.append(" ")
        elif self._in_cell and tag in ("i", "img"):
            title = attr_map.get("title") or ""
            if title:
                self._cur_titles.append(title)
        elif self._in_cell and tag == "span":
            cls = attr_map.get("class") or ""
            title = attr_map.get("title") or ""
            if title:
                self._cur_titles.append(title)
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
                "titles": self._cur_titles,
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


MAX_HTML_BYTES = 5 * 1024 * 1024


def fetch_html(url: str, retries: int = 2) -> str:
    import urllib.error
    import urllib.parse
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
                final_host = (urllib.parse.urlparse(resp.geturl() or url).hostname or "").lower()
                if not (final_host == "yahoo.com" or final_host.endswith(".yahoo.com")):
                    raise urllib.error.HTTPError(url, 403, f"Unexpected redirect host: {final_host}", resp.headers, None)
                cl = resp.headers.get("Content-Length")
                if cl and cl.isdigit() and int(cl) > MAX_HTML_BYTES:
                    raise RuntimeError(f"HTML response exceeds {MAX_HTML_BYTES} bytes")
                raw = resp.read(MAX_HTML_BYTES + 1)
                if len(raw) > MAX_HTML_BYTES:
                    raise RuntimeError(f"HTML response exceeded {MAX_HTML_BYTES} bytes cap")
                return raw.decode("utf-8", errors="ignore")
        except urllib.error.HTTPError as exc:
            last_err = exc
            if exc.code in (401, 403, 404, 429):
                raise RuntimeError(f"HTTP {exc.code} (no retry) for {url}") from exc
            if attempt < retries:
                time.sleep(1.5)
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


def parse_draft_meta_from_settings(settings_html: str) -> dict:
    """Extract Draft Type, Draft Time, and Lock Benched Players from /settings."""
    out: dict[str, str] = {}
    for tbl in extract_tables(settings_html):
        for row in tbl:
            if len(row) < 2:
                continue
            k = row[0]["text"].rstrip(":").strip().lower()
            v = row[1]["text"].strip()
            if k == "draft type" and v:
                out["draftType"] = v
            elif k == "draft time" and v:
                out["draftTime"] = v
            elif k == "lock benched players" and v:
                out["lockBenchedPlayers"] = v
    return out


class _StartingRostersParser(HTMLParser):
    """Linear-time O(n) HTML parser pairing each roster table with its preceding team reference."""

    def __init__(self) -> None:
        super().__init__()
        self.blocks: list[dict] = []
        self._recent_anchors: list[tuple[str, str]] = []
        self._recent_headings: list[str] = []
        self._in_a = False
        self._a_href = ""
        self._a_buf: list[str] = []
        self._in_h = False
        self._h_buf: list[str] = []
        self._in_table = False
        self._tbl_depth = 0
        self._in_row = False
        self._in_cell = False
        self._cur_rows: list[list[dict]] = []
        self._cur_row: list[dict] = []
        self._cur_text: list[str] = []
        self._cur_links: list[str] = []
        self._cur_spans: list[tuple[str, str]] = []
        self._in_span_cls: str | None = None
        self._span_buf: list[str] = []
        self._pending_anchors: list[tuple[str, str]] = []
        self._pending_headings: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        am = dict(attrs)
        if tag == "table":
            if not self._in_table:
                self._in_table = True
                self._tbl_depth = 1
                self._cur_rows = []
                self._pending_anchors = list(self._recent_anchors[-6:])
                self._pending_headings = list(self._recent_headings[-6:])
            else:
                self._tbl_depth += 1
            return
        if self._in_table:
            if tag == "tr":
                self._in_row = True
                self._cur_row = []
            elif self._in_row and tag in ("td", "th"):
                self._in_cell = True
                self._cur_text = []
                self._cur_links = []
                self._cur_spans = []
            elif self._in_cell and tag == "a":
                href = am.get("href") or ""
                if href:
                    self._cur_links.append(href)
                self._cur_text.append(" ")
            elif self._in_cell and tag == "span":
                self._in_span_cls = am.get("class") or ""
                self._span_buf = []
                self._cur_text.append(" ")
        else:
            if tag == "a":
                self._in_a = True
                self._a_href = am.get("href") or ""
                self._a_buf = []
            elif tag in ("h1", "h2", "h3", "h4"):
                self._in_h = True
                self._h_buf = []

    def handle_endtag(self, tag: str) -> None:
        if self._in_table:
            if tag == "span" and self._in_cell and self._in_span_cls is not None:
                txt = " ".join("".join(self._span_buf).split())
                if txt:
                    self._cur_spans.append((self._in_span_cls, txt))
                self._in_span_cls = None
                self._span_buf = []
                self._cur_text.append(" ")
            elif tag in ("td", "th") and self._in_cell:
                self._cur_row.append({
                    "text": " ".join("".join(self._cur_text).split()),
                    "links": self._cur_links,
                    "spans": self._cur_spans,
                })
                self._in_cell = False
            elif tag == "tr" and self._in_row:
                if self._cur_row:
                    self._cur_rows.append(self._cur_row)
                self._in_row = False
            elif tag == "table":
                self._tbl_depth -= 1
                if self._tbl_depth <= 0:
                    self._in_table = False
                    self.blocks.append({
                        "rows": self._cur_rows,
                        "anchors": self._pending_anchors,
                        "headings": self._pending_headings,
                    })
                    self._recent_anchors = []
                    self._recent_headings = []
        else:
            if tag == "a" and self._in_a:
                txt = " ".join("".join(self._a_buf).split())
                if self._a_href:
                    self._recent_anchors.append((self._a_href, txt))
                    if len(self._recent_anchors) > 12:
                        self._recent_anchors = self._recent_anchors[-12:]
                self._in_a = False
            elif tag in ("h1", "h2", "h3", "h4") and self._in_h:
                txt = " ".join("".join(self._h_buf).split())
                if txt:
                    self._recent_headings.append(txt)
                    if len(self._recent_headings) > 12:
                        self._recent_headings = self._recent_headings[-12:]
                self._in_h = False

    def handle_data(self, data: str) -> None:
        if self._in_table:
            if self._in_cell:
                self._cur_text.append(data)
                if self._in_span_cls is not None:
                    self._span_buf.append(data)
        else:
            if self._in_a:
                self._a_buf.append(data)
            if self._in_h:
                self._h_buf.append(data)


def parse_draft_results(team_name_to_id: dict[str, int], season_label: str, draft_type: str = "") -> dict | None:
    """Parse /draftresults round tables (Snake or Auction) including official Keeper flags."""
    dr_html = fetch_html(f"{BASE_URL}/draftresults")
    tables = extract_tables(dr_html)
    picks: list[dict] = []
    for tbl in tables:
        if len(tbl) < 2:
            continue
        hdr_txt = tbl[0][0]["text"].strip()
        rm = re.match(r"^Round\s+(\d+)$", hdr_txt, re.I)
        if not rm:
            continue
        rnd = int(rm.group(1))
        for row in tbl[1:]:
            if len(row) < 3:
                continue
            pick_m = re.match(r"^(\d+)", row[0]["text"].strip())
            if not pick_m:
                continue
            pick_in_round = int(pick_m.group(1))
            pcell = row[1]
            praw = pcell["text"][:300]
            yid = extract_yahoo_player_id(pcell.get("links", []))
            pm = re.match(r"^([^()]{1,120}?)\s*\(([A-Z]{2,3})\s*-\s*([A-Z,]{1,20})\)", praw)
            if not pm:
                continue
            pname = re.sub(r"[\ue000-\uf8ff]", " ", pm.group(1))
            pname = " ".join(pname.split())
            nba_team = pm.group(2)
            positions = pm.group(3)
            titles_blob = " ".join(pcell.get("titles", [])).lower()
            is_keeper = ("keeper" in titles_blob) or ("\ue03e" in praw) or ("&#xe03e;" in praw)

            team_cell = row[-1]
            team_name = team_cell["text"].strip()
            cost = None
            if len(row) >= 4:
                cm = re.search(r"\$(\d+)", row[2]["text"])
                if cm:
                    cost = int(cm.group(1))
                    team_cell = row[3]
                    team_name = team_cell["text"].strip()
            tid = extract_team_id(team_cell.get("links", [])) or team_name_to_id.get(team_name.lower())
            picks.append({
                "round": rnd,
                "pickInRound": pick_in_round,
                "overallPick": 0,
                "player": pname,
                "yahooId": yid,
                "nbaTeam": nba_team,
                "positions": positions,
                "teamName": team_name,
                "teamId": tid,
                "isKeeper": is_keeper,
                **({"cost": cost} if cost is not None else {}),
            })
    if not picks:
        return None
    picks.sort(key=lambda x: (x["round"], x["pickInRound"]))
    for idx, pk in enumerate(picks, start=1):
        pk["overallPick"] = idx
    detected_type = draft_type or ("Auction" if any("cost" in p for p in picks) else "Snake")
    return {
        "season": season_label,
        "draftType": detected_type,
        "totalPicks": len(picks),
        "updatedAt": datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)"),
        "picks": picks,
    }


def parse_stat_corrections() -> list[dict]:
    """Parse /statcorrections Table 0 rows."""
    sc_html = fetch_html(f"{BASE_URL}/statcorrections")
    out: list[dict] = []
    for tbl in extract_tables(sc_html):
        if len(tbl) < 2:
            continue
        hdr = [c["text"].strip().lower() for c in tbl[0]]
        if "stat" not in hdr or "change" not in hdr:
            continue
        for row in tbl[1:]:
            if len(row) < 5:
                continue
            p_info = parse_player_cell(row[1])
            date_txt = row[0]["text"].strip()
            owner_txt = row[-3]["text"].strip() if len(row) >= 6 else row[2]["text"].strip()
            stat_txt = row[-2]["text"].strip()
            change_txt = row[-1]["text"].strip()
            out.append({
                "date": date_txt,
                "player": p_info["player"] if p_info else row[1]["text"].strip(),
                "yahooId": p_info.get("yahooId") if p_info else extract_yahoo_player_id(row[1].get("links", [])),
                "nbaTeam": p_info.get("nbaTeam", "") if p_info else "",
                "owner": owner_txt,
                "stat": stat_txt,
                "change": change_txt,
            })
        break
    return out[:25]


def parse_cant_cut_list() -> tuple[list[str], list[str]]:
    """Parse /cantcutlist Table 0 returning (cantCutIds, cantCutNames)."""
    cc_html = fetch_html(f"{BASE_URL}/cantcutlist")
    ids: list[str] = []
    names: list[str] = []
    seen_ids: set[str] = set()
    seen_names: set[str] = set()
    for tbl in extract_tables(cc_html):
        if len(tbl) < 2:
            continue
        hdr_blob = " ".join(c["text"].lower() for c in tbl[0])
        if "player" not in hdr_blob or "roster" not in hdr_blob:
            continue
        for row in tbl[1:]:
            for cell in row:
                yid = extract_yahoo_player_id(cell.get("links", []))
                if yid and yid.isdigit():
                    if yid not in seen_ids:
                        seen_ids.add(yid)
                        ids.append(yid)
                    p_info = parse_player_cell(cell)
                    if p_info and p_info["player"] not in seen_names:
                        seen_names.add(p_info["player"])
                        names.append(p_info["player"])
                    break
        break
    return sorted(ids), sorted(names)


def parse_starting_rosters(teams_list: list[dict], playing_teams: set[str]) -> list[dict]:
    """Parse /startingrosters tables in O(n) time to detect game-day lineup alerts."""
    sr_html = fetch_html(f"{BASE_URL}/startingrosters")
    parser = _StartingRostersParser()
    parser.feed(sr_html)
    name_to_team = {str(t["name"]).strip().lower(): t for t in teams_list}
    alerts: list[dict] = []
    matched_idx = 0
    for block in parser.blocks:
        tbl = block["rows"]
        if len(tbl) < 3:
            continue
        hdr = [c["text"].strip().lower() for c in tbl[0]]
        if not (len(hdr) >= 2 and hdr[0] == "pos" and "player" in hdr[1]):
            continue

        team_obj = None
        for href, _txt in reversed(block["anchors"]):
            tm = re.search(r"/nba/\d+/(\d+)(?:\b|\?|$)", href)
            if tm:
                tid = int(tm.group(1))
                found = next((t for t in teams_list if int(t["id"]) == tid), None)
                if found:
                    team_obj = found
                    break
        if not team_obj:
            for htxt in reversed(block["headings"]):
                cand = htxt.strip().lower()
                if cand in name_to_team:
                    team_obj = name_to_team[cand]
                    break
        if not team_obj and matched_idx < len(teams_list):
            team_obj = teams_list[matched_idx]
        matched_idx += 1
        if not team_obj:
            continue

        benched_active: list[dict] = []
        out_in_starter: list[dict] = []
        for row in tbl[1:]:
            if len(row) < 2:
                continue
            slot = row[0]["text"].strip().upper()
            p_info = parse_player_cell(row[1])
            if not p_info:
                continue
            st = (p_info.get("status") or "").upper()
            is_out = st in ("O", "INJ", "OFS")
            is_na_or_d = st in ("NA", "D")
            raw_txt = row[1]["text"][:300]
            has_game_today = (
                p_info["nbaTeam"].upper() in playing_teams
                if playing_teams
                else bool(re.search(r"\b(?:W,|L,|Q[1-4]|Final|Halftime|\d+:\d+\s*(?:am|pm)|@\s*[A-Z]{2,3}|vs\s+[A-Z]{2,3})\b", raw_txt, re.I))
            )
            if slot == "BN" and has_game_today and not is_out and not is_na_or_d:
                benched_active.append({
                    "player": p_info["player"],
                    "yahooId": p_info.get("yahooId"),
                    "nbaTeam": p_info["nbaTeam"],
                    "status": p_info.get("status"),
                })
            elif slot not in ("BN", "IL", "IL+", "NA") and is_out and has_game_today:
                out_in_starter.append({
                    "slot": slot,
                    "player": p_info["player"],
                    "yahooId": p_info.get("yahooId"),
                    "nbaTeam": p_info["nbaTeam"],
                    "status": p_info.get("status"),
                })
        if out_in_starter or benched_active:
            alerts.append({
                "teamId": team_obj["id"],
                "teamName": team_obj["name"],
                "outInStarter": out_in_starter,
                "benchedActive": benched_active,
            })
    return alerts


DOCS_DATA_DIR = ROOT / "docs" / "data"


def _trim_cell(s: object, limit: int = 200) -> str:
    return re.sub(r"\s+", " ", str(s or "")).strip()[:limit]


def parse_waiver_wire() -> list[dict]:
    """Parse /players?status=W&pos=P for locked waiver players and clear dates."""
    html_text = fetch_html(f"{BASE_URL}/players?status=W&pos=P")
    tables = extract_tables(html_text)
    out: list[dict] = []
    seen: set[str] = set()
    for tbl in tables:
        if len(tbl) < 2:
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
            if len(row) < 12:
                continue
            pinfo = parse_player_cell(row[col_map["player"]])
            if not pinfo:
                continue
            key = str(pinfo.get("yahooId") or pinfo["player"]).lower()
            if key in seen:
                continue
            seen.add(key)
            tail = row[-11:]
            avail = _trim_cell(row[col_map["avail"]]["text"], 40) if "avail" in col_map and col_map["avail"] < len(row) else "W"
            pre_rank = parse_int(row[col_map["preRank"]]["text"]) if "preRank" in col_map and col_map["preRank"] < len(row) else None
            cur_rank = parse_int(row[col_map["rank"]]["text"]) if "rank" in col_map and col_map["rank"] < len(row) else None
            pct_ros = parse_int(row[col_map["pctRos"]]["text"]) if "pctRos" in col_map and col_map["pctRos"] < len(row) else None
            out.append({
                "player": _trim_cell(pinfo["player"], 80),
                "yahooId": pinfo.get("yahooId"),
                "nbaTeam": pinfo.get("nbaTeam", ""),
                "positions": pinfo.get("positions", ""),
                "status": pinfo.get("status"),
                "clearDate": avail or "W",
                "rank": cur_rank,
                "preRank": pre_rank,
                "pctRos": pct_ros,
                "pts": parse_float(tail[5]["text"]),
                "reb": parse_float(tail[6]["text"]),
                "ast": parse_float(tail[7]["text"]),
            })
            if len(out) >= 50:
                break
        if out:
            break
    return out


def parse_trading_block() -> list[dict]:
    """Parse /tradingblock and keep only teams with active trade block entries."""
    html_text = fetch_html(f"{BASE_URL}/tradingblock")
    tables = extract_tables(html_text)
    out: list[dict] = []
    for tbl in tables:
        if len(tbl) < 2:
            continue
        hdr = [re.sub(r"\s+", " ", c["text"]).strip().lower() for c in tbl[0]]
        if not any("team name" in h for h in hdr) or not any("available" in h for h in hdr):
            continue
        for row in tbl[1:]:
            if len(row) < 7:
                continue
            team_name = _trim_cell(row[0]["text"], 80)
            players_avail = _trim_cell(row[1]["text"], 200)
            pos_avail = _trim_cell(row[2]["text"], 80)
            stats_avail = _trim_cell(row[3]["text"], 120)
            pos_wanted = _trim_cell(row[4]["text"], 80)
            stats_wanted = _trim_cell(row[5]["text"], 120)
            note = _trim_cell(row[6]["text"], 200)
            updated_at = _trim_cell(row[7]["text"], 60) if len(row) > 7 else ""
            if any((players_avail, pos_avail, stats_avail, pos_wanted, stats_wanted, note)):
                out.append({
                    "teamName": team_name,
                    "playersAvail": players_avail,
                    "posAvail": pos_avail,
                    "statsAvail": stats_avail,
                    "posWanted": pos_wanted,
                    "statsWanted": stats_wanted,
                    "note": note,
                    "updatedAt": updated_at,
                })
        break
    return out


def _extract_player_ids(links: list[str]) -> list[str]:
    ids: list[str] = []
    for lk in links or []:
        m = re.search(r"/players/(\d+)(?:\b|/|\?|$)", lk)
        if m and m.group(1) not in ids:
            ids.append(m.group(1))
    return ids


def parse_research_overview(now_tst: str) -> dict:
    """Parse Yahoo platform-wide /research (hot adds, market trades, champion % owned)."""
    html_text = fetch_html(f"{BASE_URL}/research")
    tables = extract_tables(html_text)
    hot_adds: list[dict] = []
    trade_market: list[dict] = []
    champ_owned: list[dict] = []

    for tbl in tables:
        if len(tbl) < 2:
            continue
        hdr = [re.sub(r"\s+", " ", c["text"]).strip().lower() for c in tbl[0]]
        if any("adds drops" in h for h in hdr) or ("% ros" in hdr and "% start" in hdr):
            for row in tbl[1:]:
                if len(row) < 7:
                    continue
                p_cell = next((c for c in row[:3] if any("/players/" in lk for lk in c.get("links", []))), row[1])
                pinfo = parse_player_cell(p_cell)
                if not pinfo:
                    continue
                hot_adds.append({
                    "player": _trim_cell(pinfo["player"], 80),
                    "yahooId": pinfo.get("yahooId"),
                    "nbaTeam": pinfo.get("nbaTeam", ""),
                    "positions": pinfo.get("positions", ""),
                    "status": pinfo.get("status"),
                    "pctRos": parse_int(row[4]["text"].replace("%", "")) if len(row) > 4 else None,
                    "pctStart": parse_int(row[5]["text"].replace("%", "")) if len(row) > 5 else None,
                    "adds": parse_int(row[6]["text"].replace(",", "")) if len(row) > 6 else None,
                    "total": parse_int(row[7]["text"].replace(",", "")) if len(row) > 7 else None,
                })
                if len(hot_adds) >= 10:
                    break
        elif "traded for" in hdr:
            for row in tbl[1:]:
                if len(row) < 5:
                    continue
                side_a = _trim_cell(re.sub(r"\bView More\b", "", row[0]["text"]), 160)
                side_b = _trim_cell(re.sub(r"\bView More\b", "", row[2]["text"]), 160)
                date_str = _trim_cell(row[4]["text"], 40)
                pids = _extract_player_ids(row[0].get("links", []) + row[2].get("links", []))
                if side_a and side_b:
                    trade_market.append({
                        "sideA": side_a,
                        "sideB": side_b,
                        "date": date_str,
                        "playerIds": pids,
                    })
                if len(trade_market) >= 15:
                    break
        elif "percent" in hdr and any("roster status" in h for h in hdr):
            for row in tbl[1:]:
                if len(row) < 5:
                    continue
                p_cell = next((c for c in row[:3] if any("/players/" in lk for lk in c.get("links", []))), row[1])
                pinfo = parse_player_cell(p_cell)
                if not pinfo:
                    continue
                champ_owned.append({
                    "player": _trim_cell(pinfo["player"], 80),
                    "yahooId": pinfo.get("yahooId"),
                    "nbaTeam": pinfo.get("nbaTeam", ""),
                    "positions": pinfo.get("positions", ""),
                    "status": pinfo.get("status"),
                    "pct": parse_float(row[4]["text"].replace("%", "")),
                })
                if len(champ_owned) >= 10:
                    break

    return {
        "updatedAt": now_tst,
        "source": "Yahoo Fantasy Public /research (Platform-Wide)",
        "hotAdds": hot_adds,
        "tradeMarket": trade_market,
        "champOwned": champ_owned,
    }


def parse_team_log_table(html_text: str) -> list[dict]:
    """Parse /{tid}/teamlog season cumulative player contributions table using header names."""
    tables = extract_tables(html_text)
    for tbl in tables:
        if len(tbl) < 2:
            continue
        hdr_idx = None
        col_map: dict[str, int] = {}
        for i in range(min(3, len(tbl))):
            row_norm = [re.sub(r"[\ue000-\uf8ff*\s]", "", c["text"]).strip().upper() for c in tbl[i]]
            has_player = any(t in ("NAME", "PLAYERS", "PLAYER") for t in row_norm)
            has_score = any(t in ("PTS", "FANPTS", "FPTS") for t in row_norm)
            if has_player and "GP" in row_norm and has_score:
                hdr_idx = i
                for idx, txt in enumerate(row_norm):
                    if txt in ("NAME", "PLAYERS", "PLAYER"):
                        col_map["player"] = idx
                    elif txt == "GP":
                        col_map["gp"] = idx
                    elif txt == "FGM/A":
                        col_map["fgma"] = idx
                    elif txt == "FG%":
                        col_map["fgPct"] = idx
                    elif txt == "FTM/A":
                        col_map["ftma"] = idx
                    elif txt == "FT%":
                        col_map["ftPct"] = idx
                    elif txt in ("3PTM", "3PM"):
                        col_map["tpm"] = idx
                    elif txt == "PTS":
                        col_map["pts"] = idx
                    elif txt == "REB":
                        col_map["reb"] = idx
                    elif txt == "AST":
                        col_map["ast"] = idx
                    elif txt in ("ST", "STL"):
                        col_map["st"] = idx
                    elif txt == "BLK":
                        col_map["blk"] = idx
                    elif txt in ("TO", "TOV"):
                        col_map["to"] = idx
                    elif txt in ("FANPTS", "FPTS"):
                        col_map["fpts"] = idx
                break
        if hdr_idx is None or "player" not in col_map:
            continue
        out: list[dict] = []
        for raw_row in tbl[hdr_idx + 1:]:
            row = list(raw_row)
            while row and not row[-1]["text"]:
                row.pop()
            if len(row) <= col_map["player"]:
                continue
            p_cell = row[col_map["player"]]
            pinfo = parse_player_cell(p_cell)
            if not pinfo:
                continue
            fgm, fga = parse_ratio(row[col_map["fgma"]]["text"]) if "fgma" in col_map and col_map["fgma"] < len(row) else (None, None)
            ftm, fta = parse_ratio(row[col_map["ftma"]]["text"]) if "ftma" in col_map and col_map["ftma"] < len(row) else (None, None)
            gp = parse_int(row[col_map["gp"]]["text"]) if "gp" in col_map and col_map["gp"] < len(row) else None
            val_at = lambda k: parse_float(row[col_map[k]]["text"]) if k in col_map and col_map[k] < len(row) else None
            rec = {
                "player": _trim_cell(pinfo["player"], 80),
                "yahooId": pinfo.get("yahooId"),
                "nbaTeam": _trim_cell(pinfo.get("nbaTeam", ""), 5),
                "positions": _trim_cell(pinfo.get("positions", ""), 24),
                "status": pinfo.get("status"),
                "gp": gp,
                "fgm": fgm,
                "fga": fga,
                "fgPct": val_at("fgPct"),
                "ftm": ftm,
                "fta": fta,
                "ftPct": val_at("ftPct"),
                "tpm": val_at("tpm"),
                "pts": val_at("pts"),
                "reb": val_at("reb"),
                "ast": val_at("ast"),
                "st": val_at("st"),
                "blk": val_at("blk"),
                "to": val_at("to"),
            }
            if "fpts" in col_map:
                rec["fpts"] = val_at("fpts")
            out.append(rec)
            if len(out) >= 120:
                break
        if out:
            return out
    return []


def parse_team_logs(teams_list: list[dict]) -> dict[str, list[dict]]:
    logs: dict[str, list[dict]] = {}
    for t in teams_list:
        tid = int(t["id"])
        try:
            html_text = fetch_html(f"{BASE_URL}/{tid}/teamlog")
            rows = parse_team_log_table(html_text)
            if rows:
                logs[str(tid)] = rows
            print(f"  [teamlog] team {tid:2d}: {len(rows)} players")
        except Exception as exc:
            print(f"[WARN] teamlog {tid} skipped: {exc}")
        time.sleep(0.4)
    return logs


def main() -> None:
    force_draft = "--force-draft" in sys.argv
    force_teamlog = "--force-teamlog" in sys.argv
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

    # 4b. Draft Results (cached once >= 100 picks unless --force-draft) & Yahoo Extras
    team_name_to_id = {str(t["name"]).strip().lower(): int(t["id"]) for t in ld["teams"]}
    season_label = str(ld["meta"].get("season") or "2026-27")
    extras_path = DATA_DIR / "yahoo-extras.json"
    prev_extras = json.loads(extras_path.read_text(encoding="utf-8")) if extras_path.exists() else {}
    draft_meta = dict(prev_extras.get("draftMeta") or {})
    try:
        st_html = fetch_html(f"{BASE_URL}/settings")
        parsed_dm = parse_draft_meta_from_settings(st_html)
        if parsed_dm:
            draft_meta = parsed_dm
    except Exception as exc:
        print(f"[WARN] settings draftMeta fetch skipped: {exc}")
    time.sleep(0.35)

    dr_path = DATA_DIR / "draft-results.json"
    need_draft = force_draft or (not dr_path.exists())
    if not need_draft:
        try:
            cur_dr = json.loads(dr_path.read_text(encoding="utf-8"))
            if cur_dr.get("season") != season_label or len(cur_dr.get("picks", [])) < 100:
                need_draft = True
        except Exception:
            need_draft = True
    if need_draft:
        try:
            dr_obj = parse_draft_results(team_name_to_id, season_label, draft_meta.get("draftType", ""))
            if dr_obj and len(dr_obj["picks"]) >= 50:
                dr_path.write_text(json.dumps(dr_obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                print(f"[INFO] Draft results synced: {len(dr_obj['picks'])} picks (keepers={sum(1 for p in dr_obj['picks'] if p.get('isKeeper'))})")
        except Exception as exc:
            print(f"[WARN] draftresults fetch skipped: {exc}")
        time.sleep(0.35)

    playing_teams: set[str] = set()
    pg_path = DATA_DIR / "pregame-status.json"
    if pg_path.exists():
        try:
            pg_obj = json.loads(pg_path.read_text(encoding="utf-8"))
            playing_teams = {str(x).upper() for x in (pg_obj.get("playingTeams") or [])}
        except Exception:
            pass

    stat_corrections = prev_extras.get("statCorrections", [])
    cant_cut_ids = prev_extras.get("cantCutIds", [])
    cant_cut_names = prev_extras.get("cantCutNames", [])
    lineup_alerts = prev_extras.get("startingLineupAlerts", [])
    try:
        stat_corrections = parse_stat_corrections()
        print(f"[INFO] Stat corrections synced: {len(stat_corrections)}")
    except Exception as exc:
        print(f"[WARN] statcorrections fetch skipped: {exc}")
    time.sleep(0.35)
    try:
        cc_ids, cc_names = parse_cant_cut_list()
        if cc_ids:
            cant_cut_ids, cant_cut_names = cc_ids, cc_names
            print(f"[INFO] Can't Cut List synced: {len(cant_cut_ids)} players")
    except Exception as exc:
        print(f"[WARN] cantcutlist fetch skipped: {exc}")
    time.sleep(0.35)
    try:
        lineup_alerts = parse_starting_rosters(ld["teams"], playing_teams)
        print(f"[INFO] Starting roster alerts synced: {len(lineup_alerts)} teams with alerts")
    except Exception as exc:
        print(f"[WARN] startingrosters fetch skipped: {exc}")
    time.sleep(0.35)

    waiver_wire = prev_extras.get("waiverWire", [])
    trading_block = prev_extras.get("tradingBlock", [])
    try:
        waiver_wire = parse_waiver_wire()
        print(f"[INFO] Waiver wire synced: {len(waiver_wire)} players")
    except Exception as exc:
        print(f"[WARN] waiver wire fetch skipped: {exc}")
    time.sleep(0.35)
    try:
        trading_block = parse_trading_block()
        print(f"[INFO] Trading block synced: {len(trading_block)} active teams")
    except Exception as exc:
        print(f"[WARN] tradingblock fetch skipped: {exc}")
    time.sleep(0.35)

    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    research_path = DATA_DIR / "yahoo-research.json"
    try:
        research_obj = parse_research_overview(now_tst)
        if research_obj.get("hotAdds") or research_obj.get("tradeMarket") or research_obj.get("champOwned"):
            r_text = json.dumps(research_obj, ensure_ascii=False, indent=2)
            research_path.write_text(r_text + "\n", encoding="utf-8")
            r_min = json.dumps(research_obj, ensure_ascii=False, separators=(",", ":"))
            (DOCS_DATA_DIR / "yahoo-research.json").write_text(r_min + "\n", encoding="utf-8")
            (DOCS_DATA_DIR / "yahoo-research.js").write_text(
                "// Auto-generated from Yahoo /research for offline/file:// fallback.\n"
                f"window.__DLEAGUE_YAHOO_RESEARCH__ = {r_min};\n",
                encoding="utf-8",
            )
            print(f"[INFO] Research synced: hotAdds={len(research_obj['hotAdds'])} trades={len(research_obj['tradeMarket'])} champ={len(research_obj['champOwned'])}")
    except Exception as exc:
        print(f"[WARN] /research fetch skipped: {exc}")

    # Heavy /{tid}/teamlog (12 pages) throttled to >=12h unless --force-teamlog
    tl_path = DATA_DIR / "team-logs.json"
    now_epoch = int(time.time())
    prev_tl_teams: dict[str, list[dict]] = {}
    need_teamlog = force_teamlog or (not tl_path.exists())
    try:
        if tl_path.exists():
            prev_tl = json.loads(tl_path.read_text(encoding="utf-8"))
            if isinstance(prev_tl.get("teams"), dict):
                prev_tl_teams = prev_tl["teams"]
            if not need_teamlog and (now_epoch - int(prev_tl.get("updatedAtEpoch") or 0) >= 12 * 3600 or len(prev_tl_teams) < 6):
                need_teamlog = True
    except Exception:
        need_teamlog = True
    if need_teamlog:
        time.sleep(0.35)
        fresh_tl = parse_team_logs(ld["teams"])
        tl_map = {**prev_tl_teams, **fresh_tl}
        if fresh_tl and tl_map:
            tl_obj = {
                "updatedAt": now_tst,
                "updatedAtEpoch": now_epoch,
                "source": "Yahoo Fantasy Public /{tid}/teamlog",
                "teams": tl_map,
            }
            tl_path.write_text(json.dumps(tl_obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            tl_min = json.dumps(tl_obj, ensure_ascii=False, separators=(",", ":"))
            (DOCS_DATA_DIR / "team-logs.json").write_text(tl_min + "\n", encoding="utf-8")
            (DOCS_DATA_DIR / "team-logs.js").write_text(
                "// Auto-generated from Yahoo /{tid}/teamlog for offline/file:// fallback.\n"
                f"window.__DLEAGUE_TEAM_LOGS__ = {tl_min};\n",
                encoding="utf-8",
            )
            print(f"[INFO] Team logs synced: {len(fresh_tl)} refreshed / {len(tl_map)} total teams")

    extras_obj = {
        "updatedAt": now_tst,
        "draftMeta": draft_meta,
        "statCorrections": stat_corrections,
        "cantCutIds": cant_cut_ids,
        "cantCutNames": cant_cut_names,
        "startingLineupAlerts": lineup_alerts,
        "waiverWire": waiver_wire,
        "tradingBlock": trading_block,
    }
    extras_path.write_text(json.dumps(extras_obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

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
