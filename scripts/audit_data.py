"""TONY Automated Data Auditor Gatekeeper for D-League Fantasy Basketball.

Validates:
  1. Standings conservation (sum(W) == sum(L), each team W+L+T == 9 * completedWeeks)
  2. Team season 9-Cat mathematical identity (2*FGM + 3PTM + FTM == PTS)
  3. Live matchups (weekly-history.json): detects AST/ST column collision & PTS math identity
  4. Roster & FA pool name cleanliness (O/Q/P/D/INJ/OFS/GTD/NA suffix & Yahoo UI noise)
  5. Full 744-player pool (all-nba-players.json) ownership & yahooId coverage
  6. Career history (player-career-history.json) distinct season counts & valid team codes
  7. Sync consistency between data/league-data.json and docs/data/league-data.json
"""
from __future__ import annotations

from pathlib import Path
import json
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
DOCS_DATA = ROOT / "docs" / "data"

BAD_SUFFIX_RE = re.compile(r"\s+(OFS|INJ|GTD|NA|O|Q|P|D)$")


def is_bad_name(nm: str) -> bool:
    return (
        any(ord(c) > 0xE000 for c in nm)
        or "Note" in nm
        or "Video" in nm
        or bool(BAD_SUFFIX_RE.search(nm))
        or len(nm) > 40
    )


def main() -> None:
    strict = "--strict" in sys.argv
    d = json.loads((DATA / "league-data.json").read_text(encoding="utf-8"))
    ps = json.loads((DATA / "player-stats.json").read_text(encoding="utf-8"))
    fa = json.loads((DATA / "fa-pool.json").read_text(encoding="utf-8"))
    nw = json.loads((DATA / "nba-news.json").read_text(encoding="utf-8"))
    wh = json.loads((DATA / "weekly-history.json").read_text(encoding="utf-8"))

    print("=== META ===")
    for k, v in d["meta"].items():
        print(f"  {k}: {v}")

    # 1. Standings & Team 9-Cat math identity
    teams = d["teams"]
    cw = int(d["meta"].get("completedWeeks") or 8)
    sum_w = sum(t["wins"] for t in teams)
    sum_l = sum(t["losses"] for t in teams)
    sum_t = sum(t["ties"] for t in teams)
    standings_errs = []
    math_errs = []
    print(f"\n=== TEAMS ({len(teams)}) | completedWeeks={cw} ===")
    for t in teams:
        s = t["stats"]
        tot = t["wins"] + t["losses"] + t["ties"]
        if tot != 9 * cw:
            standings_errs.append(f"{t['name']}: W+L+T={tot} != {9 * cw}")
        calc_pts = 2 * int(s.get("fgm") or 0) + int(s.get("tpm") or 0) + int(s.get("ftm") or 0)
        if s.get("fgm") and abs(calc_pts - int(s.get("pts") or 0)) > 2:
            math_errs.append(f"{t['name']}: 2*fgm+3pm+ftm={calc_pts} != pts={s.get('pts')}")
        print(f"  #{t['rank']:2} id={t['id']:2} {t['name']:<12} {t['wins']}-{t['losses']}-{t['ties']} moves={t['moves']:2} roster={len(t['roster']):2} pts={s['pts']} fg={s['fgPct']} ft={s['ftPct']}")

    if sum_w != sum_l:
        standings_errs.append(f"Sum(W)={sum_w} != Sum(L)={sum_l}")
    if sum_t % 2 != 0:
        standings_errs.append(f"Sum(T)={sum_t} is odd (must be even)")
    print("  standings_errs:", standings_errs)
    print("  team_math_errs:", math_errs)

    # 2. Live Matchups (week9Live) sanity check
    live_matches = wh.get("week9Live", [])
    live_ast_st_collisions = 0
    live_math_errs = []
    for m in live_matches:
        sc_sum = int(m.get("scoreA") or 0) + int(m.get("scoreB") or 0) + int(m.get("ties") or 0)
        if sc_sum != 9:
            live_math_errs.append(("score_sum!=9", m.get("teamAId"), m.get("teamBId"), sc_sum))
        for side in ("statsA", "statsB"):
            st = m.get(side) or {}
            fgm = int(st.get("fgm") or 0)
            tpm = int(st.get("tpm") or 0)
            ftm = int(st.get("ftm") or 0)
            pts = int(st.get("pts") or 0)
            ast = int(st.get("ast") or 0)
            stl = int(st.get("st") or 0)
            if fgm > 0 and abs((2 * fgm + tpm + ftm) - pts) > 1:
                live_math_errs.append((m.get("teamAId"), m.get("teamBId"), side, 2 * fgm + tpm + ftm, pts))
            if ast >= 6 and stl == ast:
                live_ast_st_collisions += 1
    print(f"\n=== LIVE MATCHUPS ({len(live_matches)}) ===")
    print(f"  live_math_errs={len(live_math_errs)} ast_eq_st_collisions={live_ast_st_collisions}/12")

    # 3. Roster anomalies
    bad_names = []
    weird_stats = []
    rostered_count = 0
    for tid, plist in ps.items():
        rostered_count += len(plist)
        for p in plist:
            nm = p["player"]
            if is_bad_name(nm):
                bad_names.append((tid, nm, p.get("status")))
            if p.get("pts") is not None and (p["pts"] > 50 or (p.get("fgPct") or 0) > 1.0 or (p.get("ftPct") or 0) > 1.0):
                weird_stats.append((tid, nm, p["pts"], p["fgPct"], p["ftPct"]))
    print("\n=== ROSTER ANOMALIES ===")
    print(f"  rostered={rostered_count} bad_names={len(bad_names)} weird_stats={len(weird_stats)}")

    # 4. Keeper check (warn only so mid-season Keeper trade/drop never breaks Actions!)
    print("\n=== KEEPER MATCH CHECK ===")
    for t in teams:
        rnames = {p["player"] for p in t["roster"]}
        for k in t["keepers"]:
            if k["player"] not in rnames:
                print(f"  [WARN: KEEPER NOT IN ROSTER] {t['name']} -> {k['player']} (may have been traded/dropped)")

    # 5. FA pool check
    fa_bad = [
        p for p in fa["players"]
        if is_bad_name(p["player"]) or p.get("pts") is None or (p.get("fgPct") or 0) > 1 or p.get("rank") is None
    ]
    print(f"\n=== FA POOL CHECK === count={len(fa['players'])} fa_bad={len(fa_bad)}")

    # 6. Full NBA 744-player pool check
    all_nba_errs = []
    all_nba_path = DATA / "all-nba-players.json"
    if all_nba_path.exists():
        all_p = json.loads(all_nba_path.read_text(encoding="utf-8"))
        plist_all = all_p.get("players", [])
        bad_all = [p["player"] for p in plist_all if is_bad_name(p["player"])]
        yid_cnt = sum(1 for p in plist_all if p.get("yahooId"))
        if len(plist_all) < 700:
            all_nba_errs.append(f"count too low: {len(plist_all)}")
        if bad_all:
            all_nba_errs.append(f"bad names: {bad_all[:5]}")
        if yid_cnt < int(len(plist_all) * 0.95):
            all_nba_errs.append(f"low yahooId coverage: {yid_cnt}/{len(plist_all)}")
        print(f"=== ALL NBA POOL === total={len(plist_all)} owned={all_p.get('ownedCount')} yid={yid_cnt} errs={all_nba_errs}")

    # 7. Career history check
    career_errs = []
    career_path = DATA / "player-career-history.json"
    if career_path.exists():
        ch = json.loads(career_path.read_text(encoding="utf-8"))
        for rec in ch.get("players", {}).values():
            seasons = rec.get("seasons", [])
            distinct = len({s.get("season") for s in seasons if s.get("season")})
            if rec.get("seasonsCount") != distinct:
                career_errs.append(f"{rec.get('player')}: seasonsCount={rec.get('seasonsCount')} != distinct={distinct}")
            for s in seasons:
                tm = str(s.get("team") or "")
                if any(c.isdigit() for c in tm):
                    career_errs.append(f"{rec.get('player')} {s.get('season')}: bad team={tm}")
        print(f"=== CAREER HISTORY === done={ch.get('completedCount')}/{ch.get('totalPoolCount')} errs={len(career_errs)}")

    # 8. data/ vs docs/data/ sync check & Data Contract (.js fallbacks + schema keys + new analytics/schedule files)
    docs_ld_path = DOCS_DATA / "league-data.json"
    sync_ok = docs_ld_path.exists() and (DATA / "league-data.json").read_text(encoding="utf-8") == docs_ld_path.read_text(encoding="utf-8")
    contract_errs = []
    for req_key in ("meta", "settings", "teams", "week9Matchups", "weeklyMatchups", "leagueLore", "faPool"):
        if req_key not in d:
            contract_errs.append(f"league-data missing key: {req_key}")
    for fname in ("league-data.js", "nba-news.js", "all-players.js", "trends.js", "nba-schedule.js", "player-analytics.js", "pregame-status.js", "recent-form.js", "nba-dvp.js", "yahoo-research.js", "team-logs.js"):
        fp = DOCS_DATA / fname
        if not fp.exists() or fp.stat().st_size < 100:
            contract_errs.append(f"docs/data/{fname} missing or empty")

    # Verify cross-folder JSON sync & quality for all core datasets (missing file = hard contract error)
    sched_path = DATA / "nba-schedule.json"
    docs_sched_path = DOCS_DATA / "nba-schedule.json"
    if not sched_path.exists():
        contract_errs.append("data/nba-schedule.json missing")
    else:
        sc = json.loads(sched_path.read_text(encoding="utf-8"))
        if len(sc.get("currentWeekGrid", {}).get("teams", [])) != 30:
            contract_errs.append("nba-schedule currentWeekGrid teams != 30")
        if len(sc.get("playoffs", {}).get("dleagueTeams", [])) != 12:
            contract_errs.append("nba-schedule playoffs dleagueTeams != 12")
        if not docs_sched_path.exists() or json.loads(docs_sched_path.read_text(encoding="utf-8")).get("updatedAt") != sc.get("updatedAt"):
            contract_errs.append("nba-schedule.json out of sync with docs/data/")

    pa_path = DATA / "player-analytics.json"
    docs_pa_path = DOCS_DATA / "player-analytics.json"
    if not pa_path.exists():
        contract_errs.append("data/player-analytics.json missing")
    else:
        pa = json.loads(pa_path.read_text(encoding="utf-8"))
        zp = pa.get("zPlayers", [])
        if len(zp) < 700:
            contract_errs.append(f"player-analytics zPlayers count too low: {len(zp)}")
        bad_yid = [x["player"] for x in zp if x.get("yahooId") is not None and not str(x["yahooId"]).isdigit()]
        if bad_yid:
            contract_errs.append(f"player-analytics non-numeric yahooId: {bad_yid[:5]}")
        missing_vol = [x["player"] for x in zp if (x.get("gp") or 0) > 0 and x.get("pts") is not None and ("fga" not in x or "fta" not in x)]
        if missing_vol:
            contract_errs.append(f"player-analytics missing fgm/fga/ftm/fta volume fields: {missing_vol[:5]}")
        if not docs_pa_path.exists() or json.loads(docs_pa_path.read_text(encoding="utf-8")).get("updatedAt") != pa.get("updatedAt"):
            contract_errs.append("player-analytics.json out of sync with docs/data/")

    pg_path = DATA / "pregame-status.json"
    docs_pg_path = DOCS_DATA / "pregame-status.json"
    if not pg_path.exists():
        contract_errs.append("data/pregame-status.json missing")
    else:
        pg = json.loads(pg_path.read_text(encoding="utf-8"))
        if not isinstance(pg.get("injuries"), list) or not isinstance(pg.get("hoverByPlayer"), dict):
            contract_errs.append("pregame-status.json missing injuries/hoverByPlayer")
        if not (pg.get("slateProgress") or {}).get("label"):
            contract_errs.append("pregame-status.json missing slateProgress.label")
        ln = pg.get("lastNight") or {}
        if not isinstance(ln.get("topPerformers"), list):
            contract_errs.append("pregame-status.json missing lastNight.topPerformers")
        else:
            bad_ln = [
                p.get("player") for p in ln["topPerformers"]
                if 2 * int(p.get("fgm") or 0) + int(p.get("tpm") or 0) + int(p.get("ftm") or 0) != int(p.get("pts") or 0)
            ]
            if bad_ln:
                contract_errs.append(f"lastNight scoring identity failed: {bad_ln[:5]}")
        if not docs_pg_path.exists() or json.loads(docs_pg_path.read_text(encoding="utf-8")).get("updatedAt") != pg.get("updatedAt"):
            contract_errs.append("pregame-status.json out of sync with docs/data/")

    rf_path = DATA / "recent-form.json"
    docs_rf_path = DOCS_DATA / "recent-form.json"
    if not rf_path.exists():
        contract_errs.append("data/recent-form.json missing")
    else:
        rf = json.loads(rf_path.read_text(encoding="utf-8"))
        rf_sum = rf.get("summary") or {}
        if (rf_sum.get("l7Count") or 0) < 100 or (rf_sum.get("l14Count") or 0) < 100:
            contract_errs.append(f"recent-form.json sample too small: {rf_sum}")
        if not isinstance(rf.get("hotFa"), list) or not isinstance(rf.get("byPlayer"), dict):
            contract_errs.append("recent-form.json missing hotFa/byPlayer")
        if len(rf.get("l7ZPlayers") or []) < 50 or len(rf.get("l14ZPlayers") or []) < 50:
            contract_errs.append("recent-form.json missing l7ZPlayers/l14ZPlayers")
        for mk in ("mpgRisers7", "mpgRisers14"):
            mlist = rf.get(mk)
            if not isinstance(mlist, list):
                contract_errs.append(f"recent-form.json missing {mk}")
            else:
                bad_m = [x.get("player") for x in mlist if x.get("status") in ("O", "INJ", "OFS", "NA")]
                if bad_m:
                    contract_errs.append(f"recent-form.json {mk} includes inactive players: {bad_m[:5]}")
        if not docs_rf_path.exists() or json.loads(docs_rf_path.read_text(encoding="utf-8")).get("updatedAt") != rf.get("updatedAt"):
            contract_errs.append("recent-form.json out of sync with docs/data/")

    # 8b. NBA 30-Team DvP (Defense vs. Position) contract
    dvp_path = ROOT / "data" / "nba-dvp.json"
    docs_dvp_path = ROOT / "docs" / "data" / "nba-dvp.json"
    if not dvp_path.exists():
        contract_errs.append("Missing data/nba-dvp.json")
    else:
        dvp = json.loads(dvp_path.read_text(encoding="utf-8"))
        dvp_teams = dvp.get("teams") or {}
        if len(dvp_teams) != 30:
            contract_errs.append(f"nba-dvp.json expected 30 teams, got {len(dvp_teams)}")
        for pos_k in ("PG", "SG", "SF", "PF", "C"):
            ranks = [((t_obj.get("positions") or {}).get(pos_k) or {}).get("rank") for t_obj in dvp_teams.values()]
            if sorted(r for r in ranks if isinstance(r, int)) != list(range(1, 31)):
                contract_errs.append(f"nba-dvp.json {pos_k} ranks not 1..30")
        if not docs_dvp_path.exists() or json.loads(docs_dvp_path.read_text(encoding="utf-8")).get("updatedAt") != dvp.get("updatedAt"):
            contract_errs.append("nba-dvp.json out of sync with docs/data/")

    for pwa_rel in ("manifest.json", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"):
        if not (ROOT / "docs" / pwa_rel).exists():
            contract_errs.append(f"Missing PWA asset docs/{pwa_rel}")

    # 9. Time-series anti-regression guard (compare against git HEAD snapshot when available)
    regression_errs = []
    try:
        prev_raw = subprocess.check_output(
            ["git", "show", "HEAD:data/league-data.json"],
            cwd=str(ROOT),
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
        )
        prev_ld = json.loads(prev_raw)
        if prev_ld.get("meta", {}).get("season") == d.get("meta", {}).get("season"):
            prev_pts = {t["id"]: int(t.get("stats", {}).get("pts") or 0) for t in prev_ld.get("teams", [])}
            for t in teams:
                cur_p = int(t.get("stats", {}).get("pts") or 0)
                old_p = prev_pts.get(t["id"], 0)
                if old_p > 0 and cur_p < old_p - 5:
                    regression_errs.append(f"{t['name']} season PTS dropped: {old_p} -> {cur_p}")
    except Exception:
        pass

    print(f"=== SYNC & CONTRACT === data==docs/data: {sync_ok} contract_errs={contract_errs} regression_errs={regression_errs}")
    print(f"=== NEWS CHECK === total={nw['totalItems']} rostered_hits={nw['rosteredHits']} fa_hits={nw['faHits']}")

    if strict:
        assert len(teams) == 12, "Expected 12 teams"
        assert not standings_errs, f"Standings conservation error: {standings_errs}"
        assert not math_errs, f"Team 9-Cat math error: {math_errs}"
        assert len(live_matches) == 6, f"Expected 6 live matchups, got {len(live_matches)}"
        assert not live_math_errs, f"Live matchup math error: {live_math_errs}"
        assert live_ast_st_collisions < 4, f"Live matchup AST/ST column collision detected ({live_ast_st_collisions}/12 teams have st==ast)!"
        assert len(bad_names) == 0, f"Bad player names detected: {bad_names[:5]}"
        assert len(weird_stats) == 0, f"Weird roster stats detected: {weird_stats[:5]}"
        assert len(fa_bad) == 0, f"Bad FA pool entries detected: {fa_bad[:5]}"
        assert not all_nba_errs, f"All NBA pool errors: {all_nba_errs}"
        assert not career_errs, f"Career history errors: {career_errs[:5]}"
        assert not contract_errs, f"Data contract errors: {contract_errs}"
        assert not regression_errs, f"Time-series regression errors: {regression_errs}"
        assert sync_ok, "data/league-data.json and docs/data/league-data.json are out of sync!"
        all_pts = [p["pts"] for pl in ps.values() for p in pl if p.get("pts") is not None]
        assert sum(all_pts) / max(1, len(all_pts)) > 11.0, "Average roster PTS suspiciously low"
        print("\nSTRICT_AUDIT_PASSED")


if __name__ == "__main__":
    main()
