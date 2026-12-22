"""Zero-secret automated sync for Yahoo Fantasy NBA Transaction Trends (Buzz Index)
and D-League League Transactions (Adds / Drops / Waivers / Trades).

Fetches public server-rendered Yahoo HTML pages using pure Python stdlib:
  1. Global Yahoo NBA Buzz Index:
     - Top 50 Most Added   (sort=BI_A)
     - Top 50 Most Dropped (sort=BI_D)
     - Top 50 Most Traded  (sort=BI_T)
     Cross-referenced against D-League's 744-player pool to tag D-League owner / FA status & 9-Cat averages!
  2. D-League Recent Transactions (/nba/1116/transactions):
     - Recent Adds, Drops, Waiver Claims & Trades across all 12 teams.

Outputs:
  - data/trends-and-transactions.json
  - docs/data/trends.json
  - docs/data/trends.js (offline/file:// fallback)
"""
from __future__ import annotations

from datetime import datetime
from html import unescape
from pathlib import Path
import json
import re
import time

from sync_yahoo_public import (
    BASE_URL,
    DATA_DIR,
    TST,
    extract_tables,
    extract_yahoo_player_id,
    fetch_html,
    parse_int,
)

ROOT = Path(__file__).resolve().parent.parent
DOCS_DATA_DIR = ROOT / "docs" / "data"
BUZZ_BASE = "https://basketball.fantasysports.yahoo.com/nba/buzzindex"


def load_player_lookup() -> dict[str, dict]:
    """Load D-League ownership & 9-Cat averages from data/all-nba-players.json (fallback: league-data.json)."""
    lookup: dict[str, dict] = {}
    all_path = DATA_DIR / "all-nba-players.json"
    if all_path.exists():
        raw = json.loads(all_path.read_text(encoding="utf-8"))
        for p in raw.get("players", []):
            lookup[p["player"].lower()] = p
        return lookup

    ld_path = DATA_DIR / "league-data.json"
    if ld_path.exists():
        ld = json.loads(ld_path.read_text(encoding="utf-8"))
        for t in ld.get("teams", []):
            for p in t.get("roster", []):
                lookup[p["player"].lower()] = {
                    "player": p["player"],
                    "nbaTeam": p.get("nbaTeam", ""),
                    "positions": p.get("positions", ""),
                    "status": p.get("status", ""),
                    "owner": t["name"],
                    "teamId": t["id"],
                    "isAvailable": False,
                    "availability": "Owned",
                    "rank": p.get("rank"),
                    **(p.get("avg") or {}),
                }
    return lookup


def parse_buzz_player_cell(cell_text: str) -> dict | None:
    """Parse Buzz Index player cell text like:
    'Ajay Mitchell OFS Video Forecast Player Note OKC - PG,SG,SF W, 136-102'
    """
    txt = re.sub(r"[\ue000-\uf8ff]", " ", cell_text)
    txt = re.sub(r"\s+", " ", txt).strip()

    # Match NBA team & positions (2-3 uppercase letters + '-' + valid NBA positions)
    m = re.search(r"\b([A-Z]{2,3})\s*-\s*((?:PG|SG|SF|PF|C|G|F)(?:,(?:PG|SG|SF|PF|C|G|F))*)\b", txt)
    if not m:
        return None

    name_part = txt[:m.start()].strip()
    nba_team = m.group(1)
    positions = m.group(2)

    # Strip Yahoo note / video labels BEFORE parsing trailing status token
    name_part = re.sub(
        r"\b(?:Video\s+Forecast|No\s+new\s+player\s+Notes?|New\s+Player\s+Notes?|Player\s+Notes?)\b",
        "",
        name_part,
        flags=re.I,
    )
    name_part = re.sub(r"\s+", " ", name_part).strip()

    status = ""
    sm = re.match(r"^(.*?)\s+(OFS|INJ|GTD|NA|O|Q|P|D)$", name_part)
    if sm:
        name_part = sm.group(1).strip()
        status = sm.group(2)

    if not name_part or len(name_part) < 2:
        return None
    return {
        "player": name_part,
        "nbaTeam": nba_team,
        "positions": positions,
        "status": status,
    }


def fetch_buzz_board(sort_key: str, player_lookup: dict[str, dict], limit: int = 50) -> list[dict]:
    url = f"{BUZZ_BASE}?pos=ALL&src=combined&sort={sort_key}&sdir=1"
    html_text = fetch_html(url)
    tables = extract_tables(html_text)
    if not tables:
        return []

    tbl = tables[0]
    if len(tbl) < 2:
        return []

    hdr = [re.sub(r"[\ue000-\uf8ff*]", "", c["text"]).strip() for c in tbl[0]]
    def col(name: str, default: int) -> int:
        for i, h in enumerate(hdr):
            if h.lower() == name.lower():
                return i
        return default

    i_player = col("Player", 0)
    i_ros = col("% Ros", 1)
    i_start = col("% Start", 2)
    i_drops = col("Drops", 3)
    i_adds = col("Adds", 4)
    i_trades = col("Trades", 5)
    i_total = col("Total", 6)

    items: list[dict] = []
    for row in tbl[1:limit + 1]:
        if len(row) < 7:
            continue
        pinfo = parse_buzz_player_cell(row[i_player]["text"])
        if not pinfo:
            continue

        adds = parse_int(row[i_adds]["text"]) or 0
        drops = parse_int(row[i_drops]["text"]) or 0
        trades = parse_int(row[i_trades]["text"]) or 0
        total = parse_int(row[i_total]["text"]) or (adds + drops + trades)
        pct_ros = parse_int(row[i_ros]["text"])
        pct_start = parse_int(row[i_start]["text"])

        match = player_lookup.get(pinfo["player"].lower())
        yid = extract_yahoo_player_id(row[i_player].get("links", [])) or (match.get("yahooId") if match else None)
        items.append({
            **pinfo,
            "yahooId": yid,
            "pctRos": pct_ros,
            "pctStart": pct_start,
            "adds": adds,
            "drops": drops,
            "trades": trades,
            "netAdds": adds - drops,
            "total": total,
            "isAvailable": match["isAvailable"] if match else True,
            "owner": match["owner"] if match else "FA",
            "teamId": match["teamId"] if match else None,
            "availability": match.get("availability", "FA") if match else "FA",
            "rank": match.get("rank") if match else None,
            "fgPct": match.get("fgPct") if match else None,
            "ftPct": match.get("ftPct") if match else None,
            "tpm": match.get("tpm") if match else None,
            "pts": match.get("pts") if match else None,
            "reb": match.get("reb") if match else None,
            "ast": match.get("ast") if match else None,
            "st": match.get("st") if match else None,
            "blk": match.get("blk") if match else None,
            "to": match.get("to") if match else None,
        })
    return items


def clean_html_text(s: str) -> str:
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def fetch_league_transactions(max_pages: int = 2) -> list[dict]:
    """Parse D-League recent transactions from /nba/1116/transactions."""
    tx_list: list[dict] = []
    seen_keys: set[str] = set()

    for page_idx in range(max_pages):
        url = f"{BASE_URL}/transactions" if page_idx == 0 else f"{BASE_URL}/transactions?count={page_idx * 25}"
        html_text = fetch_html(url)
        # Find the main transactions table
        tables = re.findall(r"<table[^>]*>(.*?)</table>", html_text, re.S)
        target_tbl = None
        for t in tables:
            if "Tst-team-name" in t and "sports.yahoo.com/nba/players/" in t:
                target_tbl = t
                break
        if not target_tbl:
            break

        trs = re.findall(r"<tr[^>]*>(.*?)</tr>", target_tbl, re.S)
        added_this_page = 0
        for tr in trs:
            tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
            if len(tds) < 3:
                continue

            # 1. Action icons in td[0]
            titles = re.findall(r'title="([^"]+)"', tds[0])
            actions: list[str] = []
            for ti in titles:
                tl = ti.lower()
                if "add" in tl:
                    actions.append("add")
                elif "drop" in tl:
                    actions.append("drop")
                elif "trade" in tl:
                    actions.append("trade")

            # 2. Team & timestamp in last td
            team_td = tds[-1]
            team_matches = re.findall(
                r'<a[^>]*class="[^"]*Tst-team-name[^"]*"[^>]*href="[^"]*/nba/\d+/(\d+)"[^>]*>(.*?)</a>',
                team_td,
                re.S,
            )
            teams_involved = [
                {"teamId": int(tid), "teamName": clean_html_text(tname)}
                for tid, tname in team_matches
            ]
            ts_m = re.search(r'class="[^"]*F-timestamp[^"]*"[^>]*>(.*?)</span>', team_td, re.S)
            timestamp = clean_html_text(ts_m.group(1)) if ts_m else ""

            # 3. Player blocks in td[1]
            blocks = re.findall(r'<div[^>]*class="[^"]*Pbot-xs[^"]*"[^>]*>(.*?)</div>', tds[1], re.S)
            moves: list[dict] = []
            for idx, blk in enumerate(blocks):
                pm = re.search(r'<a[^>]*href="https://sports\.yahoo\.com/nba/players/(\d+)"[^>]*>(.*?)</a>', blk, re.S)
                if not pm:
                    continue
                yid = pm.group(1)
                pname = clean_html_text(pm.group(2))
                pos_m = re.search(r'class="[^"]*F-position[^"]*"[^>]*>(.*?)</span>', blk, re.S)
                pos_txt = clean_html_text(pos_m.group(1)) if pos_m else ""
                nba_team, positions = "", ""
                if " - " in pos_txt:
                    nba_team, positions = [x.strip() for x in pos_txt.split(" - ", 1)]
                inj_m = re.search(r'class="[^"]*F-injury[^"]*"[^>]*>(.*?)</span>', blk, re.S)
                status = clean_html_text(inj_m.group(1)) if inj_m else ""
                src_m = re.search(r"<h6[^>]*>(.*?)</h6>", blk, re.S)
                source_txt = clean_html_text(src_m.group(1)) if src_m else ""

                act = actions[idx] if idx < len(actions) else ("trade" if len(teams_involved) >= 2 else "add")
                moves.append({
                    "action": act,  # "add" | "drop" | "trade"
                    "player": pname,
                    "yahooId": yid,
                    "nbaTeam": nba_team,
                    "positions": positions,
                    "status": status,
                    "source": source_txt,  # e.g. "Free Agent", "Waivers", "To Waivers"
                })

            if not moves:
                continue

            tx_type = (
                "trade" if any(m["action"] == "trade" for m in moves) or len(teams_involved) >= 2
                else "add_drop" if (any(m["action"] == "add" for m in moves) and any(m["action"] == "drop" for m in moves))
                else moves[0]["action"]
            )
            primary_team = teams_involved[0] if teams_involved else {"teamId": None, "teamName": "—"}
            dedup_key = f"{timestamp}|{primary_team['teamName']}|{'/'.join(m['action'] + ':' + m['player'] for m in moves)}"
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)

            tx_list.append({
                "type": tx_type,
                "timestamp": timestamp,
                "teamId": primary_team["teamId"],
                "teamName": primary_team["teamName"],
                "teams": teams_involved,
                "moves": moves,
            })
            added_this_page += 1

        if added_this_page < 5:
            break
        time.sleep(0.35)

    return tx_list


def main() -> None:
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    lookup = load_player_lookup()

    most_added = fetch_buzz_board("BI_A", lookup, limit=50)
    time.sleep(0.35)
    most_dropped = fetch_buzz_board("BI_D", lookup, limit=50)
    time.sleep(0.35)
    most_traded = fetch_buzz_board("BI_T", lookup, limit=50)
    time.sleep(0.35)
    transactions = fetch_league_transactions(max_pages=2)

    hot_fa_count = sum(1 for p in most_added if p["isAvailable"])
    drop_alert_count = sum(1 for p in most_dropped if not p["isAvailable"])

    payload = {
        "updatedAt": now_tst,
        "source": "Yahoo Fantasy Global Buzz Index & D-League Transactions",
        "summary": {
            "mostAddedCount": len(most_added),
            "mostDroppedCount": len(most_dropped),
            "mostTradedCount": len(most_traded),
            "hotFaCount": hot_fa_count,
            "dropAlertCount": drop_alert_count,
            "transactionsCount": len(transactions),
        },
        "mostAdded": most_added,
        "mostDropped": most_dropped,
        "mostTraded": most_traded,
        "transactions": transactions,
    }

    out_min = json.dumps(payload, ensure_ascii=False)
    (DATA_DIR / "trends-and-transactions.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA_DIR / "trends.json").write_text(out_min + "\n", encoding="utf-8")
    (DOCS_DATA_DIR / "trends.js").write_text(
        "// Auto-generated Yahoo Buzz Index Trends & D-League Transactions for offline/file:// fallback.\n"
        f"window.__DLEAGUE_TRENDS__ = {out_min};\n",
        encoding="utf-8",
    )

    print(
        f"TRENDS_SYNC_OK added={len(most_added)} (hotFA={hot_fa_count}) "
        f"dropped={len(most_dropped)} (rosteredAlerts={drop_alert_count}) "
        f"traded={len(most_traded)} tx={len(transactions)} at={now_tst}"
    )


if __name__ == "__main__":
    main()
