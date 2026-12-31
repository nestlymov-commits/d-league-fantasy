"""Zero-secret headless Playwright sync for JS-rendered Yahoo D-League Matchups & Trades.

Runs on GitHub Actions (ubuntu-latest) against public D-League pages (no login required):
  1. Detects active current week & 6 matchup pairings from /nba/1116
  2. Scrapes all 6 live matchup pages (/nba/1116/matchup?week=W&mid1=...&mid2=...)
     for exact live 9-Cat box scores (FGM/A, FG%, FTM/A, FT%, 3PTM, PTS, REB, AST, ST, BLK, TO),
     live matchup score (scoreA-scoreB-ties), and Games Played / Remaining.
  3. Automatically archives any newly completed week (1 .. current_week - 1) into
     data/weekly-history.json so weekly rank trajectory & Schedule Luck stay updated all season.
"""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from pathlib import Path
import json
import os
import re

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
TST = timezone(timedelta(hours=8))

LEAGUE_ID = os.environ.get("YAHOO_LEAGUE_ID", "1116").strip() or "1116"
BASE_URL = f"https://basketball.fantasysports.yahoo.com/nba/{LEAGUE_ID}"

EXTRACT_MATCHUP_JS = r"""
() => {
  const txt = (el) => (el ? el.innerText.replace(/\s+/g, ' ').trim() : '');
  const bodyText = document.body.innerText || '';

  // Find the 9-Cat scoreboard table containing FG%, FT%, 3PTM, PTS, REB, AST, ST, BLK, TO
  const tables = Array.from(document.querySelectorAll('table'));
  let scoreTable = null;
  for (const tbl of tables) {
    const t = tbl.innerText || '';
    if (t.includes('FG%') && t.includes('3PTM') && t.includes('PTS') && t.includes('REB') && t.includes('TO')) {
      scoreTable = tbl;
      break;
    }
  }
  if (!scoreTable) return { error: 'score_table_not_found' };

  const rows = Array.from(scoreTable.querySelectorAll('tr'))
    .map(tr => Array.from(tr.querySelectorAll('th, td')).map(c => txt(c)));

  let headerIdx = -1;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].some(c => c === 'FG%') && rows[i].some(c => c === 'PTS')) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) return { error: 'header_row_not_found', rows: rows.slice(0, 5) };

  const hdr = rows[headerIdx];
  const dataRows = rows.slice(headerIdx + 1).filter(r => r.length >= 9);
  if (dataRows.length < 2) return { error: 'data_rows_missing', hdr, dataRows };

  const parseRatio = (s) => {
    if (!s || !s.includes('/')) return [null, null];
    const [a, b] = s.split('/');
    const na = parseFloat(a), nb = parseFloat(b);
    return [isNaN(na) ? null : na, isNaN(nb) ? null : nb];
  };
  const parseNum = (s) => {
    if (!s) return null;
    const clean = s.replace(/[*%,]/g, '').trim();
    if (!clean || clean === '-' || clean === '–') return null;
    const n = parseFloat(clean);
    return isNaN(n) ? null : n;
  };

  // Exact header match after stripping whitespace/icons/asterisks so 'ST' NEVER matches 'AST'!
  const normHdr = hdr.map(h => h.replace(/[\*\s\uE000-\uF8FF]/g, '').toUpperCase());
  const colIdx = (names) => normHdr.findIndex(h => names.includes(h));
  const iFgmA = colIdx(['FGM/A', 'FGMA']);
  const iFg = colIdx(['FG%']);
  const iFtmA = colIdx(['FTM/A', 'FTMA']);
  const iFt = colIdx(['FT%']);
  const iTpm = colIdx(['3PTM', '3PM']);
  const iPts = colIdx(['PTS']);
  const iReb = colIdx(['REB']);
  const iAst = colIdx(['AST']);
  const iSt = colIdx(['ST', 'STL']);
  const iBlk = colIdx(['BLK']);
  const iTo = colIdx(['TO', 'TOV']);
  const iScore = colIdx(['SCORE']);

  const extractTeamStats = (r) => {
    const [fgm, fga] = iFgmA >= 0 ? parseRatio(r[iFgmA]) : [null, null];
    const [ftm, fta] = iFtmA >= 0 ? parseRatio(r[iFtmA]) : [null, null];
    return {
      fgm: fgm ?? 0,
      fga: fga ?? 0,
      fgPct: iFg >= 0 ? parseNum(r[iFg]) : null,
      ftm: ftm ?? 0,
      fta: fta ?? 0,
      ftPct: iFt >= 0 ? parseNum(r[iFt]) : null,
      tpm: iTpm >= 0 ? (parseNum(r[iTpm]) ?? 0) : 0,
      pts: iPts >= 0 ? (parseNum(r[iPts]) ?? 0) : 0,
      reb: iReb >= 0 ? (parseNum(r[iReb]) ?? 0) : 0,
      ast: iAst >= 0 ? (parseNum(r[iAst]) ?? 0) : 0,
      st: iSt >= 0 ? (parseNum(r[iSt]) ?? 0) : 0,
      blk: iBlk >= 0 ? (parseNum(r[iBlk]) ?? 0) : 0,
      to: iTo >= 0 ? (parseNum(r[iTo]) ?? 0) : 0,
      rawScore: iScore >= 0 ? parseNum(r[iScore]) : null,
    };
  };

  const statsA = extractTeamStats(dataRows[0]);
  const statsB = extractTeamStats(dataRows[1]);

  // Extract Games Played / Remaining markers
  // Primary Yahoo live format: "24 Remaining 18/42 Games Played 16/39 Remaining 23"
  let gpA = 0, remA = 0, gpB = 0, remB = 0;
  const asymMatch = bodyText.match(/(\d+)\s+Remaining\s+(\d+)\s*\/\s*(\d+)\s+Games\s+Played\s+(\d+)\s*\/\s*(\d+)\s+Remaining\s+(\d+)/i);
  if (asymMatch) {
    remA = parseInt(asymMatch[1], 10);
    gpA = parseInt(asymMatch[2], 10);
    gpB = parseInt(asymMatch[4], 10);
    remB = parseInt(asymMatch[6], 10);
  } else {
    const remMatches = Array.from(bodyText.matchAll(/(\d+)\s*\/\s*(\d+)\s*\((\d+)\s*Rem\)/gi));
    if (remMatches.length >= 2) {
      gpA = parseInt(remMatches[0][1], 10);
      remA = parseInt(remMatches[0][3], 10);
      gpB = parseInt(remMatches[1][1], 10);
      remB = parseInt(remMatches[1][3], 10);
    } else {
      const simpleMatches = Array.from(bodyText.matchAll(/(\d+)\s*Rem\b/gi));
      if (simpleMatches.length >= 2) {
        remA = parseInt(simpleMatches[0][1], 10);
        remB = parseInt(simpleMatches[1][1], 10);
      } else {
        const gpMatches = Array.from(bodyText.matchAll(/Games\s*Played[^0-9]*(\d+)\s*\/\s*(\d+)/gi));
        if (gpMatches.length >= 2) {
          gpA = parseInt(gpMatches[0][1], 10);
          remA = Math.max(0, parseInt(gpMatches[0][2], 10) - gpA);
          gpB = parseInt(gpMatches[1][1], 10);
          remB = Math.max(0, parseInt(gpMatches[1][2], 10) - gpB);
        }
      }
    }
  }

  // Compute exact 9-Cat score using exact fgm/fga & ftm/fta ratios (not 3-decimal rounded values)
  const exactVal = (st, k) => {
    if (k === 'fgPct') return st.fga > 0 ? st.fgm / st.fga : st.fgPct;
    if (k === 'ftPct') return st.fta > 0 ? st.ftm / st.fta : st.ftPct;
    return st[k];
  };
  const cats = [
    ['fgPct', false], ['ftPct', false], ['tpm', false], ['pts', false],
    ['reb', false], ['ast', false], ['st', false], ['blk', false], ['to', true],
  ];
  let scoreA = 0, scoreB = 0, ties = 0;
  for (const [k, lowerBetter] of cats) {
    const a = exactVal(statsA, k), b = exactVal(statsB, k);
    if (a == null && b == null) { ties++; continue; }
    if (a == null) { scoreB++; continue; }
    if (b == null) { scoreA++; continue; }
    if (Math.abs(a - b) < 1e-12) { ties++; continue; }
    const aWins = lowerBetter ? (a < b) : (a > b);
    if (aWins) scoreA++; else scoreB++;
  }

  delete statsA.rawScore;
  delete statsB.rawScore;

  return {
    scoreA, scoreB, ties,
    gamesPlayedA: gpA, gamesRemA: remA,
    gamesPlayedB: gpB, gamesRemB: remB,
    statsA, statsB,
  };
}
"""


def fetch_week_matchups(page, week: int, pairs: list[tuple[int, int]]) -> list[dict]:
    results = []
    for mid1, mid2 in pairs:
        url = f"{BASE_URL}/matchup?week={week}&mid1={mid1}&mid2={mid2}"
        page.goto(url, wait_until="domcontentloaded", timeout=35000)
        try:
            page.wait_for_selector("table", timeout=12000)
            page.wait_for_timeout(1200)
        except Exception:
            pass
        data = page.evaluate(EXTRACT_MATCHUP_JS)
        if "error" in data:
            print(f"[WARN] Week {week} matchup {mid1} vs {mid2} parse issue: {data.get('error')}")
            continue
        results.append({
            "week": week,
            "teamAId": mid1,
            "teamBId": mid2,
            **data,
        })
        print(f"  W{week} {mid1} vs {mid2}: {data['scoreA']}-{data['scoreB']}-{data['ties']} (PTS {data['statsA']['pts']}-{data['statsB']['pts']}, Rem {data['gamesRemA']}-{data['gamesRemB']})")
    return results


def discover_week_pairs(page, week: int | None = None) -> tuple[int, list[tuple[int, int]]]:
    url = BASE_URL if week is None else f"{BASE_URL}?week={week}"
    page.goto(url, wait_until="domcontentloaded", timeout=35000)
    page.wait_for_timeout(1500)
    html = page.content()
    found = re.findall(r"matchup\?week=(\d+)&(?:amp;)?mid1=(\d+)&(?:amp;)?mid2=(\d+)", html)
    if not found:
        return (week or 9), []
    target_wk = week if week is not None else max(int(w) for w, _, _ in found)
    pairs: list[tuple[int, int]] = []
    seen = set()
    for w, a, b in found:
        if int(w) != target_wk:
            continue
        pair = (int(a), int(b))
        if pair not in seen:
            seen.add(pair)
            pairs.append(pair)
    return target_wk, pairs


def main() -> None:
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    wh_path = DATA_DIR / "weekly-history.json"
    wh = json.loads(wh_path.read_text(encoding="utf-8"))
    prev_live = wh.get("week9Live")
    prev_hist_len = len(wh.get("weeks1to8", []))
    prev_week = wh.get("currentWeek")
    changed = False

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            viewport={"width": 1366, "height": 900},
        )
        page = ctx.new_page()

        current_week, live_pairs = discover_week_pairs(page, week=None)
        print(f"[INFO] Discovered currentWeek={current_week}, live_pairs={live_pairs}")

        # 1. Backfill any newly completed weeks (e.g., once Week 10 starts, archive Week 9!)
        existing_weeks = {m["week"] for m in wh.get("weeks1to8", [])}
        for wk in range(1, current_week):
            if wk not in existing_weeks:
                print(f"[INFO] Archiving newly completed Week {wk}...")
                _, wk_pairs = discover_week_pairs(page, week=wk)
                if len(wk_pairs) == 6:
                    wk_res = fetch_week_matchups(page, wk, wk_pairs)
                    if len(wk_res) == 6:
                        wh["weeks1to8"].extend(wk_res)
                        changed = True
                        print(f"[INFO] Archived 6 matchups for Week {wk}.")

        # 2. Fetch all 6 current-week live matchups
        if len(live_pairs) == 6:
            live_res = fetch_week_matchups(page, current_week, live_pairs)
            if len(live_res) == 6:
                if live_res != prev_live or current_week != prev_week or len(wh.get("weeks1to8", [])) != prev_hist_len:
                    wh["week9Live"] = live_res
                    wh["currentWeek"] = current_week
                    wh["matchupsUpdatedAt"] = now_tst
                    wh["capturedAt"] = now_tst
                    changed = True
                    print(f"[INFO] Updated all 6 live matchups for Week {current_week} at {now_tst}.")
                else:
                    print("[INFO] Matchup scores, stats, and games remaining unchanged since last sync.")
            else:
                print(f"[WARN] Only parsed {len(live_res)}/6 live matchups; preserving previous live snapshot.")
        else:
            print(f"[WARN] Found {len(live_pairs)} pairs on league home; skipping live matchup overwrite.")

        browser.close()

    if not changed:
        print("MATCHUPS_UNCHANGED_SKIP_REBUILD")
        return

    wh_path.write_text(json.dumps(wh, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("MATCHUPS_SYNC_OK")


if __name__ == "__main__":
    main()
