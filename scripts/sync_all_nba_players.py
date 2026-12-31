"""Fetch the COMPLETE Yahoo Fantasy 2026-27 NBA player pool (all owned + unowned players)
from D-League's public /players pages using pure Python stdlib.

Outputs:
  - data/all-nba-players.json
  - data/all-nba-players.csv
  - docs/data/all-players.json
  - docs/data/all-players.js (offline/file:// fallback)
"""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from pathlib import Path
import csv
import json
import os
import re
import time

# Reuse the battle-tested HTML parser & cleaners from sync_yahoo_public.py
from sync_yahoo_public import (
    BASE_URL,
    DATA_DIR,
    TST,
    extract_tables,
    fetch_html,
    find_stat_col_indices,
    parse_float,
    parse_int,
    parse_player_cell,
    parse_ratio,
)

ROOT = Path(__file__).resolve().parent.parent
DOCS_DATA_DIR = ROOT / "docs" / "data"
MAX_PAGES = 32  # up to 800 players (NBA pool is typically ~520-650)


def load_league_ownership() -> dict[str, dict]:
    """Build exact player -> D-League team/slot/keeper map from data/league-data.json."""
    ld_path = DATA_DIR / "league-data.json"
    if not ld_path.exists():
        return {}
    ld = json.loads(ld_path.read_text(encoding="utf-8"))
    own: dict[str, dict] = {}
    for t in ld.get("teams", []):
        for p in t.get("roster", []):
            own[p["player"]] = {
                "teamId": t["id"],
                "teamName": t["name"],
                "slot": p.get("slot", ""),
                "isKeeper": bool(p.get("isKeeper")),
            }
    return own


def fetch_all_yahoo_players(ownership: dict[str, dict]) -> list[dict]:
    players: list[dict] = []
    seen: set[str] = set()

    for page_idx in range(MAX_PAGES):
        count = page_idx * 25
        url = f"{BASE_URL}/players?status=ALL&pos=P&stat1=S_AS_2026&sort=AR&sdir=1&count={count}"
        html_text = fetch_html(url)
        tables = extract_tables(html_text)

        page_added = 0
        for tbl in tables:
            if len(tbl) < 3:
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

            # Also locate GP and MPG columns
            hdr_row = tbl[hdr_idx]
            gp_idx = next((i for i, c in enumerate(hdr_row) if re.sub(r"[\ue000-\uf8ff*]", "", c["text"]).strip() == "GP"), None)
            mpg_idx = next((i for i, c in enumerate(hdr_row) if re.sub(r"[\ue000-\uf8ff*]", "", c["text"]).strip() == "MPG"), None)

            for raw_row in tbl[hdr_idx + 1:]:
                row = list(raw_row)
                while row and not row[-1]["text"]:
                    row.pop()
                if len(row) < 15:
                    continue
                pinfo = parse_player_cell(row[col_map["player"]])
                if not pinfo:
                    continue
                dedup_key = f"{pinfo['player']}|{pinfo['nbaTeam']}"
                if dedup_key in seen:
                    continue
                seen.add(dedup_key)

                # Last 11 cells after trimming empty tail are ALWAYS:
                # [FGM/A, FG%, FTM/A, FT%, 3PTM, PTS, REB, AST, ST, BLK, TO]
                tail = row[-11:]
                fgm, fga = parse_ratio(tail[0]["text"])
                ftm, fta = parse_ratio(tail[2]["text"])

                avail_raw = row[col_map["avail"]]["text"].strip() if "avail" in col_map and col_map["avail"] < len(row) else ""
                pre_rank = parse_int(row[col_map["preRank"]]["text"]) if "preRank" in col_map and col_map["preRank"] < len(row) else None
                cur_rank = parse_int(row[col_map["rank"]]["text"]) if "rank" in col_map and col_map["rank"] < len(row) else None
                pct_ros = parse_int(row[col_map["pctRos"]]["text"]) if "pctRos" in col_map and col_map["pctRos"] < len(row) else None
                gp = parse_int(row[gp_idx]["text"]) if gp_idx is not None and gp_idx < len(row) else None
                mpg = row[mpg_idx]["text"].strip() if mpg_idx is not None and mpg_idx < len(row) else ""

                own_info = ownership.get(pinfo["player"])
                if own_info:
                    owner_label = own_info["teamName"]
                    owner_team_id = own_info["teamId"]
                    slot = own_info["slot"]
                    is_keeper = own_info["isKeeper"]
                    is_available = False
                else:
                    owner_label = avail_raw or "FA"
                    owner_team_id = None
                    slot = "FA" if owner_label == "FA" else "W"
                    is_keeper = False
                    is_available = True

                players.append({
                    **pinfo,
                    "owner": owner_label,
                    "teamId": owner_team_id,
                    "slot": slot,
                    "isKeeper": is_keeper,
                    "isAvailable": is_available,
                    "availability": avail_raw or ("Owned" if own_info else "FA"),
                    "rank": cur_rank,
                    "preRank": pre_rank,
                    "pctRos": pct_ros,
                    "gp": gp,
                    "mpg": mpg,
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
                page_added += 1
            break

        print(f"  page {page_idx + 1:2d} (count={count:3d}): +{page_added} players (total={len(players)})")
        if page_added < 5:
            break
        time.sleep(0.25)

    return players


def main() -> None:
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    ownership = load_league_ownership()
    players = fetch_all_yahoo_players(ownership)

    owned_cnt = sum(1 for p in players if not p["isAvailable"])
    avail_cnt = sum(1 for p in players if p["isAvailable"])

    cant_cut_ids: list[str] = []
    extras_path = DATA_DIR / "yahoo-extras.json"
    if extras_path.exists():
        try:
            ex_obj = json.loads(extras_path.read_text(encoding="utf-8"))
            cant_cut_ids = [str(x).strip() for x in (ex_obj.get("cantCutIds") or []) if str(x).strip().isdigit()]
        except Exception:
            cant_cut_ids = []

    payload = {
        "updatedAt": now_tst,
        "source": "Yahoo Fantasy D-League Full NBA Player Pool (status=ALL)",
        "totalCount": len(players),
        "ownedCount": owned_cnt,
        "availableCount": avail_cnt,
        **({"cantCutIds": cant_cut_ids} if cant_cut_ids else {}),
        "players": players,
    }

    # Save JSON
    out_json = json.dumps(payload, ensure_ascii=False)
    (DATA_DIR / "all-nba-players.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA_DIR / "all-players.json").write_text(out_json + "\n", encoding="utf-8")
    (DOCS_DATA_DIR / "all-players.js").write_text(
        "// Auto-generated full Yahoo NBA player pool for offline/file:// fallback.\n"
        f"window.__DLEAGUE_ALL_PLAYERS__ = {out_json};\n",
        encoding="utf-8",
    )

    # Save CSV
    csv_path = DATA_DIR / "all-nba-players.csv"
    headers = [
        "Yahoo Rank", "Pre-Rank", "球員姓名", "NBA 球隊", "位置", "傷兵狀態",
        "聯盟歸屬/狀態", "陣容位置", "Keeper", "持有率%", "出賽(GP)", "場均時間(MPG)",
        "FGM", "FGA", "FG%", "FTM", "FTA", "FT%",
        "3PTM", "PTS", "REB", "AST", "ST", "BLK", "TO",
    ]
    with csv_path.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(headers)
        for p in players:
            w.writerow([
                p["rank"] if p["rank"] is not None else "",
                p["preRank"] if p["preRank"] is not None else "",
                p["player"],
                p["nbaTeam"],
                p["positions"],
                p["status"] or "",
                p["owner"],
                p["slot"],
                "是" if p["isKeeper"] else "",
                p["pctRos"] if p["pctRos"] is not None else "",
                p["gp"] if p["gp"] is not None else "",
                p["mpg"],
                p["fgm"] if p["fgm"] is not None else "",
                p["fga"] if p["fga"] is not None else "",
                f"{p['fgPct']:.3f}" if p["fgPct"] is not None else "",
                p["ftm"] if p["ftm"] is not None else "",
                p["fta"] if p["fta"] is not None else "",
                f"{p['ftPct']:.3f}" if p["ftPct"] is not None else "",
                p["tpm"] if p["tpm"] is not None else "",
                p["pts"] if p["pts"] is not None else "",
                p["reb"] if p["reb"] is not None else "",
                p["ast"] if p["ast"] is not None else "",
                p["st"] if p["st"] is not None else "",
                p["blk"] if p["blk"] is not None else "",
                p["to"] if p["to"] is not None else "",
            ])

    print(f"ALL_NBA_PLAYERS_OK total={len(players)} owned={owned_cnt} available={avail_cnt} at={now_tst}")


if __name__ == "__main__":
    main()
