"""Optional zero-API sync from the D-League Google Sheet CMS into local JSON data files.

Works automatically when the spreadsheet owner enables Google Sheets 'File -> Share -> Publish to web'
(read-only public CSV). If the spreadsheet remains private, this script exits cleanly without error
so GitHub Actions continues unaffected; you can also sync privately on demand via the `gsheets` CLI.

Spreadsheet ID: 1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA
"""
from __future__ import annotations

from pathlib import Path
import csv
import io
import json
import os
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"

SPREADSHEET_ID = os.environ.get(
    "DLEAGUE_SHEET_ID",
    "1PG0YGh-Or8P7ZOI68ZcIOgEvhLPCm7ydnx7mQIsPqAA",
).strip()

GIDS = {
    "hof": 0,
    "trades": 2074905724,
    "cost": 2082354377,
    "rules": 1633184095,
}


def fetch_csv_rows(gid: int) -> list[dict] | None:
    url = f"https://docs.google.com/spreadsheets/d/{SPREADSHEET_ID}/export?format=csv&gid={gid}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            ctype = resp.headers.get("Content-Type", "")
            raw = resp.read().decode("utf-8-sig", errors="replace")
            if "text/html" in ctype or raw.lstrip().startswith("<!DOCTYPE"):
                return None
            return list(csv.DictReader(io.StringIO(raw)))
    except Exception:
        return None


def main() -> None:
    hof_rows = fetch_csv_rows(GIDS["hof"])
    if hof_rows is None:
        print("[INFO] Google Sheet is private (not published as CSV); skipping automatic Sheet sync.")
        return

    arch_path = DATA_DIR / "historical-seasons.json"
    arch = json.loads(arch_path.read_text(encoding="utf-8"))
    if hof_rows:
        arch["hallOfFame"] = [
            {
                "season": r.get("賽季", "").strip(),
                "champion": r.get("總冠軍", "").strip(),
                "runnerUp": r.get("亞軍", "").strip(),
                "thirdPlace": r.get("季軍", "").strip(),
                "regSeasonNo1": r.get("例行賽第一", "").strip(),
                "leagueId": r.get("Yahoo League ID", "").strip(),
                "url": r.get("聯盟連結", "").strip(),
                "note": r.get("賽季備註", "").strip(),
            }
            for r in hof_rows
            if r.get("賽季", "").strip()
        ]
        arch_path.write_text(json.dumps(arch, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"[INFO] Synced {len(arch['hallOfFame'])} Hall of Fame rows from Google Sheet.")

    trade_rows = fetch_csv_rows(GIDS["trades"])
    if trade_rows is not None:
        ld_path = DATA_DIR / "league-data.json"
        ld = json.loads(ld_path.read_text(encoding="utf-8"))
        name_to_id = {t["name"]: t["id"] for t in ld["teams"]}
        new_trades = []
        new_picks = []
        for r in trade_rows:
            dt = r.get("日期", "").strip()
            if not dt:
                continue
            ta = r.get("球隊A", "").strip()
            tb = r.get("球隊B", "").strip()
            picks_flag = r.get("涉及選秀權", "").strip() in ("是", "Y", "Yes", "true", "TRUE", "1")
            if r.get("類型", "").strip() == "選秀權異動":
                new_picks.append({
                    "date": dt,
                    "fromTeam": ta,
                    "received": r.get("球隊A獲得", "").strip(),
                    "toTeam": tb,
                    "sent": r.get("球隊B獲得", "").strip(),
                    "note": r.get("備註", "").strip(),
                })
            elif ta in name_to_id and tb in name_to_id:
                new_trades.append({
                    "date": dt,
                    "teamAId": name_to_id[ta],
                    "teamAReceived": [x.strip() for x in r.get("球隊A獲得", "").split("、") if x.strip()],
                    "teamBId": name_to_id[tb],
                    "teamBReceived": [x.strip() for x in r.get("球隊B獲得", "").split("、") if x.strip()],
                    "picksIncluded": picks_flag,
                    "note": r.get("備註", "").strip(),
                })
        if new_trades:
            ld["trades"] = new_trades
        ld["tradedPicks"] = new_picks
        ld_path.write_text(json.dumps(ld, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"[INFO] Synced {len(new_trades)} trades and {len(new_picks)} pick trades from Google Sheet.")

    print("GSHEET_CSV_SYNC_OK")


if __name__ == "__main__":
    main()
