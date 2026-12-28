"""Fetch free real-time NBA news/injury feeds (Rotowire RSS, ESPN NBA RSS, CBS Sports NBA RSS, RealGM Wiretap),
tag every item with D-League team ownership or FA availability, and save to docs/data/."""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
import html
import json
import re
import unicodedata
import urllib.request
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
DOCS_DATA_DIR = ROOT / "docs" / "data"

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

RSS_FEEDS = [
    ("Rotowire", "https://www.rotowire.com/rss/news.php?sport=NBA", 35),
    ("ESPN", "https://www.espn.com/espn/rss/nba/news", 25),
    ("CBS Sports", "https://www.cbssports.com/rss/headlines/nba/", 25),
    ("RealGM", "https://basketball.realgm.com/rss/wiretap/0/0.xml", 20),
]

TST = timezone(timedelta(hours=8))


def norm_name(s: str) -> str:
    """Normalize player name (strip possessives, accents, punctuation, lowercase) for reliable matching."""
    nfkd = unicodedata.normalize("NFKD", s or "")
    ascii_only = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    ascii_only = re.sub(r"['’]s\b", "", ascii_only, flags=re.I)
    return re.sub(r"[^a-z0-9 ]+", " ", ascii_only.lower()).strip()


def clean_text(raw: str) -> str:
    txt = html.unescape(raw or "")
    txt = re.sub(r"<[^>]+>", " ", txt)
    return re.sub(r"\s+", " ", txt).strip()


INJURY_RE = re.compile(
    r"\b(?:ruled out|won't play|will not play|out for|out indefinitely|out vs|out against|"
    r"will miss|to miss|misses|missed|sidelined|surgery|injury|injured|injuries|"
    r"sprain|sprained|strain|strained|fracture|fractured|concussion|torn|tear|"
    r"questionable|doubtful|gtd|day-to-day|illness|soreness|swelling|contusion|"
    r"hamstring|ankle|knee|calf|groin|shoulder|wrist|back spasms|back tightness|lower back|"
    r"achilles|quad|hip|foot|toe|thumb|finger|elbow|ribs|rib|placed on il|placed on ir)\b",
    re.I,
)
LINEUP_RE = re.compile(
    r"\b(?:starting lineup|in the starting|will start|expected to start|gets the start|"
    r"coming off the bench|minutes restriction|cleared to play|cleared for|available to play|"
    r"probable to play|back in the lineup|off injury report|double-double|triple-double|"
    r"career-high|season-high|drops \d+)\b",
    re.I,
)
TX_RE = re.compile(
    r"\b(?:trade|traded|waived|waiver|signed|signing|contract|10-day|two-way|buyout|recall|recalled|assigned)\b",
    re.I,
)
NON_NBA_URL_RE = re.compile(
    r"/(?:nfl|wnba|mlb|nhl|college-football|college-basketball|soccer|golf|tennis|mma|boxing|betting|prediction|picks|odds|sportsbook|promo)/",
    re.I,
)
PROMO_NOISE_RE = re.compile(
    r"\b(?:kalshi|polymarket|promo code|bonus bets?|betting odds|draftkings|fanduel|betmgm|caesars sportsbook|"
    r"best bets|parlay picks?|against the spread|moneyline picks?|odds,\s*picks|picks,\s*odds)\b",
    re.I,
)
NON_NBA_TXT_RE = re.compile(
    r"\b(?:nfl|steelers|patriots|chiefs|quarterback|touchdown|mnf|wnba|chicago sky|new york liberty|"
    r"las vegas aces|indiana fever|minnesota lynx|seattle storm|phoenix mercury|connecticut sun|"
    r"atlanta dream|dallas wings|los angeles sparks|la sparks|washington mystics|golden state valkyries|"
    r"mercury coaching|college football|cfp|heisman|mlb|nhl)\b",
    re.I,
)


def classify_category(title: str, summary: str) -> str:
    txt = f"{title} {summary}"
    if INJURY_RE.search(txt):
        return "injury"
    if TX_RE.search(txt):
        return "transaction"
    if LINEUP_RE.search(txt):
        return "lineup"
    return "news"


def is_nba_item(title: str, summary: str, url: str) -> bool:
    if url and NON_NBA_URL_RE.search(url):
        return False
    blob = f"{title} {summary}"
    if PROMO_NOISE_RE.search(blob):
        return False
    if NON_NBA_TXT_RE.search(blob):
        return False
    return True


def fetch_url(url: str, timeout: int = 15) -> bytes:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/xml, text/xml, */*",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def parse_rss_feed(source_name: str, url: str, limit: int) -> list[dict]:
    items: list[dict] = []
    try:
        raw = fetch_url(url)
        root = ET.fromstring(raw)
        for item in root.findall(".//item")[:limit]:
            title = clean_text(item.findtext("title") or "")
            link = (item.findtext("link") or "").strip()
            desc = clean_text(item.findtext("description") or "")
            pub_raw = (item.findtext("pubDate") or "").strip()
            ts_iso = ""
            ts_sort = 0.0
            if pub_raw:
                try:
                    dt = parsedate_to_datetime(pub_raw)
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    ts_sort = dt.timestamp()
                    ts_iso = dt.astimezone(TST).strftime("%m/%d %H:%M")
                except Exception:
                    ts_iso = pub_raw[:16]
            if title and is_nba_item(title, desc, link):
                items.append({
                    "source": source_name,
                    "title": title,
                    "summary": desc[:260],
                    "url": link,
                    "publishedAt": ts_iso,
                    "ts": ts_sort,
                })
    except Exception as exc:
        print(f"[WARN] {source_name} RSS fetch failed: {exc}")
    return items


def load_player_ownership() -> tuple[list[tuple[str, str, int, str]], list[tuple[str, str, int | None]]]:
    rostered: list[tuple[str, str, int, str]] = []
    fa_players: list[tuple[str, str, int | None]] = []

    ld_path = DATA_DIR / "league-data.json"
    if ld_path.exists():
        ld = json.loads(ld_path.read_text(encoding="utf-8"))
        for team in ld.get("teams", []):
            for p in team.get("roster", []):
                nn = norm_name(p["player"])
                if len(nn) >= 5:
                    rostered.append((nn, p["player"], team["id"], team["name"]))

    # Match FA against the full 565+ available NBA pool (fallback to top 75 fa-pool.json)
    all_nba_path = DATA_DIR / "all-nba-players.json"
    if all_nba_path.exists():
        all_data = json.loads(all_nba_path.read_text(encoding="utf-8"))
        for p in all_data.get("players", []):
            if not p.get("isAvailable"):
                continue
            nn = norm_name(p["player"])
            if len(nn) >= 5:
                fa_players.append((nn, p["player"], p.get("rank")))
    else:
        fa_path = DATA_DIR / "fa-pool.json"
        if fa_path.exists():
            fa_data = json.loads(fa_path.read_text(encoding="utf-8"))
            for p in fa_data.get("players", []):
                nn = norm_name(p["player"])
                if len(nn) >= 5:
                    fa_players.append((nn, p["player"], p.get("rank")))

    rostered.sort(key=lambda x: -len(x[0]))
    fa_players.sort(key=lambda x: -len(x[0]))
    return rostered, fa_players


def match_news_to_league(item: dict, rostered: list, fa_players: list) -> dict:
    hay = f" {norm_name(item['title'])} {norm_name(item['summary'])} "
    matched_players = []
    seen = set()

    for nn, orig_name, team_id, team_name in rostered:
        if f" {nn} " in hay and orig_name not in seen:
            seen.add(orig_name)
            matched_players.append({
                "player": orig_name,
                "status": "rostered",
                "teamId": team_id,
                "teamName": team_name,
            })

    for nn, orig_name, rank in fa_players:
        if f" {nn} " in hay and orig_name not in seen:
            seen.add(orig_name)
            matched_players.append({
                "player": orig_name,
                "status": "fa",
                "rank": rank,
            })

    item["category"] = classify_category(item["title"], item["summary"])
    item["matchedPlayers"] = matched_players
    if any(m["status"] == "rostered" for m in matched_players):
        item["scope"] = "rostered"
    elif any(m["status"] == "fa" for m in matched_players):
        item["scope"] = "fa"
    else:
        item["scope"] = "nba"
    return item


def main() -> None:
    rostered, fa_players = load_player_ownership()
    raw_items: list[dict] = []
    active_sources: list[str] = []

    for src_name, url, lim in RSS_FEEDS:
        got = parse_rss_feed(src_name, url, lim)
        if got:
            active_sources.append(src_name)
            raw_items.extend(got)

    deduped = []
    seen_titles = set()
    for it in sorted(raw_items, key=lambda x: -x.get("ts", 0)):
        key = norm_name(it["title"])[:48]
        if key in seen_titles:
            continue
        seen_titles.add(key)
        deduped.append(match_news_to_league(it, rostered, fa_players))

    payload = {
        "updatedAt": datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)"),
        "sources": active_sources or [s[0] for s in RSS_FEEDS],
        "totalItems": len(deduped),
        "rosteredHits": sum(1 for x in deduped if x["scope"] == "rostered"),
        "faHits": sum(1 for x in deduped if x["scope"] == "fa"),
        "items": deduped[:60],
    }

    out_text = json.dumps(payload, ensure_ascii=False, indent=2)
    (DATA_DIR / "nba-news.json").write_text(out_text + "\n", encoding="utf-8")
    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA_DIR / "nba-news.json").write_text(out_text + "\n", encoding="utf-8")
    (DOCS_DATA_DIR / "nba-news.js").write_text(
        "// Auto-generated NBA news feed for offline/file:// fallback.\n"
        f"window.__DLEAGUE_NEWS__ = {out_text};\n",
        encoding="utf-8",
    )
    print(f"NBA_NEWS_OK sources={active_sources} total={payload['totalItems']} rostered_hits={payload['rosteredHits']} fa_hits={payload['faHits']}")


if __name__ == "__main__":
    main()
