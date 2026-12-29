#!/usr/bin/env python3
"""D-League / BasketHub 預測準確率自動回測與評估引擎（純 Python stdlib）。

功能：
  - snapshot : 儲存本週進行中對戰之 9-Cat 週日結算預測、Next Man Up 替補候選與低買高賣訊號基線快照。
  - evaluate : 比對已結算歷史週快照 vs weekly-history.json 真實結果（含精確 FGM/A、FTM/A 比較），
               更新 data/eval-log.json 與 reports/eval-summary.md，並補建當前進行中週次快照。
  - report   : 唯讀輸出目前回測日誌與快照摘要（不寫檔）。
  - auto     : 執行 evaluate（含確保當週快照存在），印出 EVAL_PREDICTIONS_OK。
"""

from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SNAPSHOT_DIR = DATA_DIR / "eval-snapshots"
EVAL_LOG_PATH = DATA_DIR / "eval-log.json"
EVAL_REPORT_PATH = ROOT / "reports" / "eval-summary.md"

TST = timezone(timedelta(hours=8))
STARTER_SLOTS = 11
COUNTING_CATS = ("tpm", "pts", "reb", "ast", "st", "blk", "to")
ALL_CATS = ("fgPct", "ftPct", "tpm", "pts", "reb", "ast", "st", "blk", "to")
PCT_VOLUME = {"fgPct": ("fgm", "fga"), "ftPct": ("ftm", "fta")}
OUT_STATUS_RE = re.compile(r"^(?:O|INJ|OFS|OUT|NA|SUSP|SUSPENDED)$", re.I)
Q_STATUS_RE = re.compile(r"^(?:Q|D|GTD|DD|QUESTIONABLE|DOUBTFUL|DAY-TO-DAY)$", re.I)


def load_json(path: Path, default):
    if not path.is_file():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def save_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def parse_mpg(raw) -> float | None:
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        return float(raw)
    s = str(raw).strip()
    if ":" in s:
        parts = s.split(":", 1)
        try:
            return float(parts[0]) + float(parts[1]) / 60.0
        except ValueError:
            return None
    try:
        return float(s)
    except ValueError:
        return None


def norm_abbr(abbr: str) -> str:
    a = str(abbr or "").upper().strip()
    return {"GS": "GSW", "NY": "NYK", "NO": "NOP", "SA": "SAS", "UTAH": "UTA", "WSH": "WAS"}.get(a, a)


def exact_cat_cmp(cat: str, a: dict, b: dict) -> int:
    """Return 1 if team A wins cat, -1 if team B wins, 0 if tie (exact FGM/FGA & FTM/FTA)."""
    if cat in PCT_VOLUME:
        mk, ak = PCT_VOLUME[cat]
        ma = float(a.get(mk) or 0.0)
        aa = float(a.get(ak) or 0.0)
        mb = float(b.get(mk) or 0.0)
        ab = float(b.get(ak) or 0.0)
        if aa <= 0 and ab <= 0:
            return 0
        if aa <= 0:
            return -1
        if ab <= 0:
            return 1
        cross_a = ma * ab
        cross_b = mb * aa
        if abs(cross_a - cross_b) < 1e-9:
            return 0
        return 1 if cross_a > cross_b else -1

    va = float(a.get(cat) or 0.0)
    vb = float(b.get(cat) or 0.0)
    if abs(va - vb) < 1e-9:
        return 0
    if cat == "to":
        return 1 if va < vb else -1
    return 1 if va > vb else -1


def settled_weeks_map(weekly_history: dict) -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = {}
    for m in weekly_history.get("weeks1to8") or []:
        wk = m.get("week")
        if wk is None:
            continue
        out.setdefault(int(wk), []).append(m)
    return out


def project_team_week(team: dict, live_stats: dict, rem_by_team: dict[str, int], rem_days: int) -> dict:
    players_eff = []
    for p in team.get("roster") or []:
        slot = str(p.get("slot") or "").upper()
        if slot in ("IL", "IL+", "NA"):
            continue
        status = str(p.get("status") or "").strip()
        if status and OUT_STATUS_RE.match(status):
            continue
        avg = p.get("avg") or {}
        if avg.get("pts") is None and avg.get("reb") is None and avg.get("ast") is None:
            continue
        nba_t = norm_abbr(p.get("nbaTeam") or "")
        rem_g = float(rem_by_team.get(nba_t, 0))
        if rem_g <= 0:
            continue
        mult = 0.65 if (status and Q_STATUS_RE.match(status)) else 1.0
        players_eff.append((avg, rem_g * mult))

    raw_total_games = sum(g for _, g in players_eff)
    max_cap = float(STARTER_SLOTS * max(1, rem_days))
    scale = min(1.0, max_cap / raw_total_games) if raw_total_games > 0 else 0.0

    proj = {
        k: float((live_stats or {}).get(k) or 0.0)
        for k in ("fgm", "fga", "ftm", "fta", "tpm", "pts", "reb", "ast", "st", "blk", "to")
    }
    for avg, g in players_eff:
        eff = g * scale
        for k in ("fgm", "fga", "ftm", "fta", "tpm", "pts", "reb", "ast", "st", "blk", "to"):
            proj[k] += float(avg.get(k) or 0.0) * eff

    proj["fgPct"] = round(proj["fgm"] / proj["fga"], 4) if proj["fga"] > 0 else 0.0
    proj["ftPct"] = round(proj["ftm"] / proj["fta"], 4) if proj["fta"] > 0 else 0.0
    for k in ("fgm", "fga", "ftm", "fta", "tpm", "pts", "reb", "ast", "st", "blk", "to"):
        proj[k] = round(proj[k], 2)
    return proj


def build_nmu_candidates(pregame: dict, all_players: dict, limit: int = 8) -> list[dict]:
    pool = all_players.get("players") or []
    dc = pregame.get("depthCharts") or {}
    out_stars = []
    seen_inj = set()
    for inj in pregame.get("injuries") or []:
        nm = str(inj.get("player") or "").strip()
        if not nm:
            continue
        seen_inj.add(nm.lower())
        st = str(inj.get("status") or inj.get("statusAbbr") or "")
        if re.search(r"\b(out|doubtful|ofs|suspend)\b", st, re.I):
            rk = inj.get("rank")
            if rk is None or rk <= 200 or not inj.get("isAvailable"):
                out_stars.append(inj)
    out_stars.sort(key=lambda x: (0 if x.get("playingToday") else 1, x.get("rank") if x.get("rank") is not None else 999))

    candidates: list[dict] = []
    seen_backup = set()
    for star in out_stars:
        team_abbr = norm_abbr(star.get("nbaTeam") or "")
        if not team_abbr:
            continue
        star_lower = str(star.get("player") or "").lower()
        star_pos = {s.strip() for s in str(star.get("positions") or "").split(",") if s.strip()}
        team_dc = dc.get(team_abbr) or {}
        dc_hits = {}
        for pos_lbl, names in team_dc.items():
            if not isinstance(names, list):
                continue
            lowers = [str(n or "").lower() for n in names]
            if star_lower in lowers:
                s_idx = lowers.index(star_lower)
                for offset, rank_lbl in ((1, 2), (2, 3)):
                    if s_idx + offset < len(names):
                        bn = lowers[s_idx + offset]
                        if bn not in dc_hits or rank_lbl < dc_hits[bn]:
                            dc_hits[bn] = rank_lbl

        mates = []
        for p in pool:
            pn = str(p.get("player") or "").strip()
            pl = pn.lower()
            if not pn or pl == star_lower or pl in seen_inj or pl in seen_backup:
                continue
            if norm_abbr(p.get("nbaTeam") or "") != team_abbr:
                continue
            st = str(p.get("status") or "")
            if st and (OUT_STATUS_RE.match(st) or st.upper() == "NA"):
                continue
            if (p.get("gp") or 0) < 3:
                continue
            p_pos = {s.strip() for s in str(p.get("positions") or "").split(",") if s.strip()}
            overlap = len(star_pos & p_pos) if star_pos else 1
            dc_rk = dc_hits.get(pl)
            if overlap == 0 and dc_rk is None:
                continue
            score = (45 if dc_rk == 2 else (20 if dc_rk == 3 else 0)) + overlap * 3
            rk_val = p.get("rank")
            if rk_val is not None:
                score += max(0.0, (320 - float(rk_val)) / 30.0)
            mates.append((score, p))

        mates.sort(key=lambda pair: -pair[0])
        for _, m in mates[:2]:
            mn = str(m.get("player") or "").strip()
            seen_backup.add(mn.lower())
            candidates.append({
                "injuredStar": star.get("player"),
                "nbaTeam": team_abbr,
                "backupPlayer": mn,
                "yahooId": m.get("yahooId"),
                "baselineMpg": round(parse_mpg(m.get("mpg")) or 0.0, 2),
                "baselinePts": round(float(m.get("pts") or 0.0), 2),
                "isAvailable": bool(m.get("isAvailable")),
            })
            if len(candidates) >= limit:
                return candidates
    return candidates


def take_snapshot(force: bool = True) -> Path | None:
    ld = load_json(DATA_DIR / "league-data.json", {})
    wh = load_json(DATA_DIR / "weekly-history.json", {})
    sc = load_json(DATA_DIR / "nba-schedule.json", {})
    pg = load_json(DATA_DIR / "pregame-status.json", {})
    pa = load_json(DATA_DIR / "player-analytics.json", {})
    ap = load_json(DATA_DIR / "all-nba-players.json", {})

    meta = ld.get("meta") or {}
    cur_week = int(meta.get("currentWeek") or 0)
    if cur_week <= 0:
        return None
    settled = settled_weeks_map(wh)
    if cur_week in settled:
        # Never overwrite an already settled week with live data
        return SNAPSHOT_DIR / f"week{cur_week:02d}.json"

    out_path = SNAPSHOT_DIR / f"week{cur_week:02d}.json"
    if out_path.is_file() and not force:
        return out_path

    teams_by_id = {int(t["id"]): t for t in ld.get("teams") or [] if t.get("id") is not None}
    grid_teams = (sc.get("currentWeekGrid") or {}).get("teams") or []
    rem_by_team = {norm_abbr(g.get("team") or ""): int(g.get("remGames") or 0) for g in grid_teams}
    max_rem = max(rem_by_team.values(), default=1)
    rem_days = min(7, max(1, max_rem))

    matchup_snaps = []
    for m in ld.get("week9Matchups") or []:
        tid_a = int(m.get("teamAId") or 0)
        tid_b = int(m.get("teamBId") or 0)
        ta = teams_by_id.get(tid_a)
        tb = teams_by_id.get(tid_b)
        if not ta or not tb:
            continue
        proj_a = project_team_week(ta, m.get("liveStatsA") or {}, rem_by_team, rem_days)
        proj_b = project_team_week(tb, m.get("liveStatsB") or {}, rem_by_team, rem_days)
        cat_winners = {}
        score_a = 0
        score_b = 0
        ties = 0
        for cat in ALL_CATS:
            res = exact_cat_cmp(cat, proj_a, proj_b)
            cat_winners[cat] = "A" if res > 0 else ("B" if res < 0 else "TIE")
            if res > 0:
                score_a += 1
            elif res < 0:
                score_b += 1
            else:
                ties += 1
        winner = "A" if score_a > score_b else ("B" if score_b > score_a else "TIE")
        matchup_snaps.append({
            "teamAId": tid_a,
            "teamBId": tid_b,
            "teamAName": ta.get("name"),
            "teamBName": tb.get("name"),
            "projectedA": proj_a,
            "projectedB": proj_b,
            "predictedScoreA": score_a,
            "predictedScoreB": score_b,
            "predictedTies": ties,
            "predictedWinner": winner,
            "predictedCatWinners": cat_winners,
        })

    buy_low = [
        {
            "player": x.get("player"),
            "yahooId": x.get("yahooId"),
            "curFg": x.get("curFg"),
            "carFg": x.get("carFg"),
            "fgDelta": x.get("fgDelta"),
            "devScore": x.get("devScore"),
        }
        for x in (pa.get("buyLow") or [])[:10]
    ]
    sell_high = [
        {
            "player": x.get("player"),
            "yahooId": x.get("yahooId"),
            "curFg": x.get("curFg"),
            "carFg": x.get("carFg"),
            "fgDelta": x.get("fgDelta"),
            "devScore": x.get("devScore"),
        }
        for x in (pa.get("sellHigh") or [])[:10]
    ]

    snap = {
        "week": cur_week,
        "season": meta.get("season", "2026-27"),
        "capturedAt": datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)"),
        "scheduleTodayEst": sc.get("todayEst", ""),
        "matchups": matchup_snaps,
        "nextManUp": build_nmu_candidates(pg, ap, limit=8),
        "buyLow": buy_low,
        "sellHigh": sell_high,
    }
    save_json(out_path, snap)
    return out_path


def evaluate_snapshot(snap: dict, actual_list: list[dict], recent_form: dict) -> dict:
    actual_by_pair = {}
    for am in actual_list:
        a_id = int(am.get("teamAId") or 0)
        b_id = int(am.get("teamBId") or 0)
        actual_by_pair[(a_id, b_id)] = am
        actual_by_pair[(b_id, a_id)] = {
            "teamAId": b_id,
            "teamBId": a_id,
            "scoreA": am.get("scoreB"),
            "scoreB": am.get("scoreA"),
            "statsA": am.get("statsB"),
            "statsB": am.get("statsA"),
        }

    cat_correct = 0
    cat_total = 0
    matchup_correct = 0
    matchup_total = 0
    abs_errs: dict[str, list[float]] = {k: [] for k in ALL_CATS}

    for pm in snap.get("matchups") or []:
        key = (int(pm["teamAId"]), int(pm["teamBId"]))
        am = actual_by_pair.get(key)
        if not am or not am.get("statsA") or not am.get("statsB"):
            continue
        act_a = am["statsA"]
        act_b = am["statsB"]
        proj_a = pm.get("projectedA") or {}
        proj_b = pm.get("projectedB") or {}

        for cat in ALL_CATS:
            act_res = exact_cat_cmp(cat, act_a, act_b)
            act_lbl = "A" if act_res > 0 else ("B" if act_res < 0 else "TIE")
            pred_lbl = (pm.get("predictedCatWinners") or {}).get(cat)
            if pred_lbl in ("A", "B", "TIE"):
                cat_total += 1
                if pred_lbl == act_lbl:
                    cat_correct += 1
            for pr, ac in ((proj_a, act_a), (proj_b, act_b)):
                if pr.get(cat) is not None and ac.get(cat) is not None:
                    diff = abs(float(pr[cat]) - float(ac[cat]))
                    abs_errs[cat].append(diff * 100.0 if cat in PCT_VOLUME else diff)

        act_sa = int(am.get("scoreA") or 0)
        act_sb = int(am.get("scoreB") or 0)
        act_winner = "A" if act_sa > act_sb else ("B" if act_sb > act_sa else "TIE")
        matchup_total += 1
        if pm.get("predictedWinner") == act_winner:
            matchup_correct += 1

    mae = {
        cat: (round(sum(vals) / len(vals), 2) if vals else None)
        for cat, vals in abs_errs.items()
    }

    by_player = recent_form.get("byPlayer") or {}
    nmu_checked = 0
    nmu_mpg_up = 0
    nmu_pts_deltas = []
    for cand in snap.get("nextManUp") or []:
        rf_item = by_player.get(str(cand.get("backupPlayer") or "").lower()) or {}
        l7 = rf_item.get("l7") or {}
        if l7.get("mpg") is not None:
            nmu_checked += 1
            if float(l7["mpg"]) > float(cand.get("baselineMpg") or 0.0):
                nmu_mpg_up += 1
            if l7.get("pts") is not None:
                nmu_pts_deltas.append(float(l7["pts"]) - float(cand.get("baselinePts") or 0.0))

    bl_checked = 0
    bl_rebound = 0
    for b in snap.get("buyLow") or []:
        rf_item = by_player.get(str(b.get("player") or "").lower()) or {}
        l7 = rf_item.get("l7") or {}
        if l7.get("fgPct") is not None and b.get("curFg") is not None:
            bl_checked += 1
            if float(l7["fgPct"]) > float(b["curFg"]):
                bl_rebound += 1

    sh_checked = 0
    sh_cooled = 0
    for s in snap.get("sellHigh") or []:
        rf_item = by_player.get(str(s.get("player") or "").lower()) or {}
        l7 = rf_item.get("l7") or {}
        if l7.get("fgPct") is not None and s.get("curFg") is not None:
            sh_checked += 1
            if float(l7["fgPct"]) < float(s["curFg"]):
                sh_cooled += 1

    return {
        "week": int(snap["week"]),
        "evaluatedAt": datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)"),
        "snapshotCapturedAt": snap.get("capturedAt", ""),
        "catCorrect": cat_correct,
        "catTotal": cat_total,
        "catAccuracyPct": round(cat_correct / cat_total * 100.0, 1) if cat_total else None,
        "matchupCorrect": matchup_correct,
        "matchupTotal": matchup_total,
        "matchupWinPct": round(matchup_correct / matchup_total * 100.0, 1) if matchup_total else None,
        "mae": mae,
        "nmuChecked": nmu_checked,
        "nmuMpgUpRatePct": round(nmu_mpg_up / nmu_checked * 100.0, 1) if nmu_checked else None,
        "nmuAvgPtsDelta": round(sum(nmu_pts_deltas) / len(nmu_pts_deltas), 2) if nmu_pts_deltas else None,
        "buyLowChecked": bl_checked,
        "buyLowReboundPct": round(bl_rebound / bl_checked * 100.0, 1) if bl_checked else None,
        "sellHighChecked": sh_checked,
        "sellHighCoolPct": round(sh_cooled / sh_checked * 100.0, 1) if sh_checked else None,
    }


def write_markdown_report(eval_log: dict, snapshots: list[dict], settled_count: int) -> None:
    snap_labels = ", ".join(f"W{s['week']}" for s in snapshots) or "尚無"
    lines = [
        "# 預測準確率與訊號回測總表（`eval-summary.md`）",
        "",
        f"- **更新時間**：{eval_log.get('updatedAt', '—')}",
        f"- **已結算歷史週次（`weekly-history.json`）**：{settled_count} 週",
        f"- **已保存基線快照**：{len(snapshots)} 份（{snap_labels}）",
        "",
    ]
    weeks = eval_log.get("weeks") or []
    if not weeks:
        lines += [
            "## 狀態說明",
            "",
            "- 目前已建立首份進行中週次預測基線快照；將於下週一換週（`weekly-ops.yml` rollover 模式）自動比對真實結算比分與 L7 球員數據，並填入下方回測表。",
            "",
        ]
    else:
        lines += [
            "## 逐週回測結果",
            "",
            "| 週次 | 9-Cat 命中率 | 對戰勝負準確率 | PTS MAE | REB MAE | AST MAE | FG% MAE (pp) | NMU 時間上升率 | 低買反彈率 | 高賣降溫率 |",
            "| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
        for w in weeks:
            mae = w.get("mae") or {}
            lines.append(
                f"| W{w['week']} | {w['catAccuracyPct'] if w['catAccuracyPct'] is not None else '—'}% ({w['catCorrect']}/{w['catTotal']}) "
                f"| {w['matchupWinPct'] if w['matchupWinPct'] is not None else '—'}% ({w['matchupCorrect']}/{w['matchupTotal']}) "
                f"| {mae.get('pts', '—')} | {mae.get('reb', '—')} | {mae.get('ast', '—')} | {mae.get('fgPct', '—')} "
                f"| {w['nmuMpgUpRatePct'] if w['nmuMpgUpRatePct'] is not None else '—'}% "
                f"| {w['buyLowReboundPct'] if w['buyLowReboundPct'] is not None else '—'}% "
                f"| {w['sellHighCoolPct'] if w['sellHighCoolPct'] is not None else '—'}% |"
            )
        lines.append("")

    EVAL_REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    EVAL_REPORT_PATH.write_text("\n".join(lines), encoding="utf-8")


def run_evaluate() -> None:
    wh = load_json(DATA_DIR / "weekly-history.json", {})
    rf = load_json(DATA_DIR / "recent-form.json", {})
    settled = settled_weeks_map(wh)
    eval_log = load_json(EVAL_LOG_PATH, {"updatedAt": "", "weeks": []})
    by_week = {int(x["week"]): x for x in eval_log.get("weeks") or [] if x.get("week") is not None}

    snapshots = []
    if SNAPSHOT_DIR.is_dir():
        for sp in sorted(SNAPSHOT_DIR.glob("week*.json")):
            snap = load_json(sp, None)
            if not snap or snap.get("week") is None:
                continue
            snapshots.append(snap)
            wk = int(snap["week"])
            if wk in settled:
                by_week[wk] = evaluate_snapshot(snap, settled[wk], rf)

    # Ensure current ongoing week always has a baseline snapshot for next rollover
    new_snap_path = take_snapshot(force=False)
    if new_snap_path and new_snap_path.is_file():
        wk_nums = {int(s["week"]) for s in snapshots}
        new_snap = load_json(new_snap_path, None)
        if new_snap and int(new_snap.get("week") or 0) not in wk_nums:
            snapshots.append(new_snap)
    snapshots.sort(key=lambda s: int(s.get("week") or 0))

    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    eval_log = {
        "updatedAt": now_tst,
        "settledHistoryWeeks": len(settled),
        "snapshotWeeks": [int(s["week"]) for s in snapshots],
        "weeks": [by_week[k] for k in sorted(by_week)],
    }
    save_json(EVAL_LOG_PATH, eval_log)
    write_markdown_report(eval_log, snapshots, len(settled))
    print(
        f"EVAL_PREDICTIONS_OK snapshots={len(snapshots)} evaluated_weeks={len(eval_log['weeks'])} "
        f"settled_history={len(settled)} at={now_tst}"
    )


def run_report() -> None:
    eval_log = load_json(EVAL_LOG_PATH, {"updatedAt": "尚未建立", "weeks": [], "snapshotWeeks": []})
    weeks = eval_log.get("weeks") or []
    snap_weeks = eval_log.get("snapshotWeeks") or []
    if not weeks:
        print(
            f"EVAL_REPORT_OK updated={eval_log.get('updatedAt')} snapshots={snap_weeks} "
            "evaluated=0 status=awaiting_first_monday_rollover"
        )
        return
    latest = weeks[-1]
    mae = latest.get("mae") or {}
    print(
        f"EVAL_REPORT_OK updated={eval_log.get('updatedAt')} snapshots={snap_weeks} "
        f"evaluated={len(weeks)} latest=W{latest['week']} "
        f"catAcc={latest.get('catAccuracyPct')}% matchupAcc={latest.get('matchupWinPct')}% "
        f"ptsMAE={mae.get('pts')} fgMAEpp={mae.get('fgPct')} "
        f"nmuUp={latest.get('nmuMpgUpRatePct')}% buyLowReb={latest.get('buyLowReboundPct')}% "
        f"sellHighCool={latest.get('sellHighCoolPct')}%"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Backtest & evaluate NBA Fantasy predictions.")
    parser.add_argument(
        "--mode",
        choices=("auto", "snapshot", "evaluate", "report"),
        default="auto",
        help="Execution mode (default: auto)",
    )
    args = parser.parse_args()
    if args.mode == "snapshot":
        p = take_snapshot(force=True)
        print(f"EVAL_SNAPSHOT_OK path={p.relative_to(ROOT) if p else 'none'}")
    elif args.mode == "report":
        run_report()
    else:
        run_evaluate()


if __name__ == "__main__":
    main()
