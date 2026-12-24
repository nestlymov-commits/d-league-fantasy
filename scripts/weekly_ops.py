"""Automated Weekly Operations Pipeline for D-League Fantasy Basketball.

Pure Python 3 standard library script supporting three modes:
  - preview:  Pre-week build (run Saturday 10:00 TST, ~2 days before week ends).
              1. Updates reports/week{cur:02d}-matchups.md with weekend sprint live scores,
                 Sunday projections, remaining active starts, closest swing categories,
                 and trade-ledger parity check.
              2. Pre-builds reports/week{next:02d}-matchups.md skeleton with next week's
                 NBA Light Nights, 4-game advantage teams, and <=2-game disadvantage teams.
  - rollover: Post-settlement archive (run Monday 16:45 TST after Yahoo settles week).
              1. Exports data/standings-week{completed:02d}.csv (with conservation guards).
              2. Updates settled reports/week{completed:02d}-matchups.md if 6 final matchups
                 exist in data/weekly-history.json.
              3. Populates official reports/week{cur:02d}-matchups.md if 6 matchups exist
                 for currentWeek in data/league-data.json.
  - status:   Read-only summary of week state, snapshots, reports, and trade-ledger parity.
"""
from __future__ import annotations

import argparse
import csv
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
REPORTS_DIR = ROOT / "reports"
RECORDS_DIR = ROOT / "records"
TST = timezone(timedelta(hours=8))

OUT_STATUSES = {"O", "INJ", "OFS"}
Q_STATUSES = {"Q", "GTD"}

CATS = [
    ("fgPct", "FG%", False),
    ("ftPct", "FT%", False),
    ("tpm", "3PTM", False),
    ("pts", "PTS", False),
    ("reb", "REB", False),
    ("ast", "AST", False),
    ("st", "ST", False),
    ("blk", "BLK", False),
    ("to", "TO", True),
]

SWING_SCALES = {
    "fgPct": 0.012,
    "ftPct": 0.018,
    "tpm": 2.2,
    "pts": 18.0,
    "reb": 7.0,
    "ast": 5.0,
    "st": 1.5,
    "blk": 1.2,
    "to": 2.5,
}


def load_json(path: Path, default=None):
    if not path.exists():
        return {} if default is None else default
    return json.loads(path.read_text(encoding="utf-8"))


def exact_cat_val(key: str, st: dict) -> float | None:
    """Return unrounded fgm/fga or ftm/fta for exact 9-Cat comparison."""
    if key == "fgPct":
        fga = float(st.get("fga") or 0)
        if fga > 0:
            return float(st.get("fgm") or 0) / fga
    elif key == "ftPct":
        fta = float(st.get("fta") or 0)
        if fta > 0:
            return float(st.get("ftm") or 0) / fta
    v = st.get(key)
    return float(v) if v is not None else None


def cmp_cat(key: str, lower_better: bool, st_a: dict, st_b: dict) -> int:
    va = exact_cat_val(key, st_a)
    vb = exact_cat_val(key, st_b)
    if va is None and vb is None:
        return 0
    if va is None:
        return -1
    if vb is None:
        return 1
    if abs(va - vb) < 1e-12:
        return 0
    if lower_better:
        return 1 if va < vb else -1
    return 1 if va > vb else -1


def fmt_pct(v: float | None) -> str:
    if v is None:
        return "—"
    return f"{v:.3f}".lstrip("0") if 0 <= v < 1 else f"{v:.3f}"


def fmt_rec(w: int, l: int, t: int) -> str:
    return f"{w}-{l}-{t}"


def fmt_score(a: int, b: int, t: int) -> str:
    return f"{a}-{b}-{t}" if t else f"{a}-{b}"


def project_matchup_remaining(
    matchup: dict,
    team_a: dict,
    team_b: dict,
    sched: dict,
    pregame: dict,
    full_week_only: bool = False,
) -> dict | None:
    """Replicate docs/app.js projectWeekMatchup() using exact fgm/fga & ftm/fta."""
    grid = sched.get("currentWeekGrid") or {}
    days = grid.get("days") or []
    nba_teams = grid.get("teams") or []
    if not days or not nba_teams:
        return None
    if not full_week_only:
        sched_wk = sched.get("currentWeek")
        m_wk = matchup.get("week")
        if sched_wk and m_wk and int(sched_wk) != int(m_wk):
            return None

    sched_by_nba = {x["team"]: x.get("days") or [] for x in nba_teams}
    pg_status_by_name = {
        str(x.get("player") or "").lower(): str(x.get("status") or "")
        for x in (pregame.get("injuries") or [])
    }
    game_state_by_dt: dict[str, str] = {}
    slate_dt = pregame.get("slateDateEst")
    if slate_dt and isinstance(pregame.get("games"), list):
        for g in pregame["games"]:
            if g.get("away"):
                game_state_by_dt[f"{slate_dt}|{g['away']}"] = g.get("state") or "pre"
            if g.get("home"):
                game_state_by_dt[f"{slate_dt}|{g['home']}"] = g.get("state") or "pre"

    def project_side(team: dict, live: dict) -> dict:
        add = {k: 0.0 for k in ("fgm", "fga", "ftm", "fta", "tpm", "pts", "reb", "ast", "st", "blk", "to")}
        rem_starts = 0.0
        eligible = []
        for p in (team.get("roster") or []):
            if p.get("slot") == "IL":
                continue
            avg = p.get("avg") or {}
            if avg.get("pts") is None:
                continue
            st = str(p.get("status") or "")
            pg_st = pg_status_by_name.get(str(p.get("player") or "").lower(), "")
            avail = 1.0
            if st in OUT_STATUSES or st == "NA" or re.search(r"\b(out|ofs|suspend)", pg_st, re.I):
                avail = 0.0
            elif st == "D" or re.search(r"\bdoubtful\b", pg_st, re.I):
                avail = 0.25
            elif st in Q_STATUSES or re.search(r"(questionable|day-to-day|gtd)", pg_st, re.I):
                avail = 0.65
            if avail > 0:
                eligible.append((p, avail))

        for d_idx, day in enumerate(days):
            if not full_week_only and day.get("isPast"):
                continue
            playing_today = []
            for p, avail in eligible:
                nba_days = sched_by_nba.get(p.get("nbaTeam") or "")
                if not nba_days or d_idx >= len(nba_days) or not nba_days[d_idx]:
                    continue
                g_state = game_state_by_dt.get(f"{day.get('date')}|{p.get('nbaTeam')}")
                if not full_week_only and g_state == "post":
                    continue
                g_weight = 0.5 if (not full_week_only and g_state == "in") else 1.0
                playing_today.append((p, avail * g_weight))
            playing_today.sort(key=lambda item: (item[0].get("rank") if item[0].get("rank") is not None else 999))
            for p, w in playing_today[:11]:
                a = p.get("avg") or {}
                rem_starts += w
                for k in add:
                    add[k] += float(a.get(k) or 0.0) * w

        fgm = float(live.get("fgm") or 0.0) + add["fgm"]
        fga = float(live.get("fga") or 0.0) + add["fga"]
        ftm = float(live.get("ftm") or 0.0) + add["ftm"]
        fta = float(live.get("fta") or 0.0) + add["fta"]
        stats = {
            "fgm": fgm,
            "fga": fga,
            "fgPct": fgm / fga if fga > 0 else live.get("fgPct"),
            "ftm": ftm,
            "fta": fta,
            "ftPct": ftm / fta if fta > 0 else live.get("ftPct"),
            "tpm": float(live.get("tpm") or 0.0) + add["tpm"],
            "pts": float(live.get("pts") or 0.0) + add["pts"],
            "reb": float(live.get("reb") or 0.0) + add["reb"],
            "ast": float(live.get("ast") or 0.0) + add["ast"],
            "st": float(live.get("st") or 0.0) + add["st"],
            "blk": float(live.get("blk") or 0.0) + add["blk"],
            "to": float(live.get("to") or 0.0) + add["to"],
        }
        return {"remStarts": rem_starts, "stats": stats}

    live_a = {} if full_week_only else (matchup.get("liveStatsA") or {})
    live_b = {} if full_week_only else (matchup.get("liveStatsB") or {})
    if not full_week_only and (not live_a or not live_b):
        return None

    side_a = project_side(team_a, live_a)
    side_b = project_side(team_b, live_b)

    score_a = score_b = ties = 0
    flippable = []
    for key, label, lower_better in CATS:
        c = cmp_cat(key, lower_better, side_a["stats"], side_b["stats"])
        if c > 0:
            score_a += 1
        elif c < 0:
            score_b += 1
        else:
            ties += 1
        va = exact_cat_val(key, side_a["stats"])
        vb = exact_cat_val(key, side_b["stats"])
        if va is not None and vb is not None:
            abs_diff = abs(va - vb)
            norm = abs_diff / SWING_SCALES.get(key, 2.0)
            if abs_diff < 1e-9:
                diff_txt = "平手"
            elif key in ("fgPct", "ftPct"):
                diff_txt = f"差 {abs_diff * 100:.1f}%"
            else:
                diff_txt = f"差 {abs_diff:.1f}"
            leader = team_a["name"] if c > 0 else (team_b["name"] if c < 0 else "平手")
            flippable.append({"key": key, "cat": label, "diffTxt": diff_txt, "leader": leader, "norm": norm})

    flippable.sort(key=lambda x: x["norm"])
    return {
        "scoreA": score_a,
        "scoreB": score_b,
        "ties": ties,
        "remStartsA": side_a["remStarts"],
        "remStartsB": side_b["remStarts"],
        "statsA": side_a["stats"],
        "statsB": side_b["stats"],
        "flippable": flippable,
    }


def _strip_player_paren(label: str) -> str:
    return re.sub(r"\s*\(.*?\)\s*$", "", str(label or "")).strip()


def _extract_trade_ledger_section(keepers_md_text: str) -> str:
    """Slice strictly the '## 本季交易紀錄' section so Keeper roster rows never mask repeat trades."""
    m = re.search(r"##\s*本季交易紀錄[^\n]*\n(.*?)(?:\n---|\n##\s|\Z)", keepers_md_text, flags=re.S)
    return m.group(1) if m else ""


def _date_variants(dt_raw: str) -> list[str]:
    s = str(dt_raw or "").strip()
    if not s:
        return []
    variants = [s, s.replace("-", "/"), s.replace("/", "-")]
    m_iso = re.search(r"(\d{4})[-/](\d{1,2})[-/](\d{1,2})", s)
    if m_iso:
        y, mo, d = int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))
        variants.extend([f"{y}/{mo:02d}/{d:02d}", f"{y}-{mo:02d}-{d:02d}", f"{y}/{mo}/{d}", f"{mo:02d}/{d:02d}", f"{mo}/{d}"])
    else:
        m_md = re.search(r"\b(\d{1,2})/(\d{1,2})\b", s)
        if m_md:
            mo, d = int(m_md.group(1)), int(m_md.group(2))
            variants.extend([f"{mo:02d}/{d:02d}", f"{mo}/{d}"])
    return list(dict.fromkeys(v for v in variants if v))


def check_unrecorded_trades(league_data: dict, trends_data: dict, keepers_md_text: str) -> list[dict]:
    """Return trades from league-data.json and trends-and-transactions.json absent from the trade ledger section."""
    team_name = {t["id"]: t["name"] for t in league_data.get("teams", [])}
    ledger_text = _extract_trade_ledger_section(keepers_md_text)
    ledger_lines = [ln for ln in ledger_text.splitlines() if ln.strip().startswith("|")]
    unrecorded = []
    seen_keys = set()

    def matches_ledger_row(date_raw: str, names: list[str]) -> bool:
        if not names:
            return False
        dvars = _date_variants(date_raw)
        for ln in ledger_lines:
            ln_low = ln.lower()
            if all(n.lower() in ln_low for n in names) and (not dvars or any(dv in ln for dv in dvars)):
                return True
        return False

    # 1. Structured trades in league-data.json
    for tr in league_data.get("trades", []):
        dt = str(tr.get("date") or "").strip()
        a_players = [_strip_player_paren(p) for p in (tr.get("teamAReceived") or [])]
        b_players = [_strip_player_paren(p) for p in (tr.get("teamBReceived") or [])]
        all_names = [n for n in a_players + b_players if n]
        if not (dt and matches_ledger_row(dt, all_names)):
            key = f"ld:{dt}:{','.join(sorted(all_names))}"
            if key not in seen_keys:
                seen_keys.add(key)
                unrecorded.append({
                    "source": "league-data.json",
                    "date": dt.replace("-", "/") or "未知日期",
                    "teamA": team_name.get(tr.get("teamAId"), str(tr.get("teamAId", ""))),
                    "teamB": team_name.get(tr.get("teamBId"), str(tr.get("teamBId", ""))),
                    "summary": f"{', '.join(tr.get('teamAReceived') or [])} ↔ {', '.join(tr.get('teamBReceived') or [])}",
                })

    # 2. Trade transactions in trends-and-transactions.json
    for tx in (trends_data.get("transactions") or []):
        tx_type = str(tx.get("type") or "").lower()
        if "trade" not in tx_type:
            continue
        dt_raw = str(tx.get("timestamp") or tx.get("date") or "").strip()
        players: list[str] = []
        if isinstance(tx.get("moves"), list):
            for mv in tx["moves"]:
                nm = _strip_player_paren(mv.get("player") or "")
                if nm:
                    players.append(nm)
        elif tx.get("player"):
            nm = _strip_player_paren(tx["player"])
            if nm:
                players.append(nm)
        if not (dt_raw and matches_ledger_row(dt_raw, players)):
            key = f"tx:{dt_raw}:{','.join(sorted(players))}"
            if key not in seen_keys:
                seen_keys.add(key)
                unrecorded.append({
                    "source": "trends-and-transactions.json",
                    "date": dt_raw or "未知日期",
                    "teamA": str(tx.get("teamName") or tx.get("teamA") or ""),
                    "teamB": str(tx.get("otherTeam") or tx.get("teamB") or ""),
                    "summary": ", ".join(players) if players else str(tx.get("summary") or tx.get("detail") or "交易異動"),
                })

    return unrecorded


def format_trade_check_section(unrecorded: list[dict], recorded_count: int) -> str:
    lines = ["## 交易台帳核對（`records/keepers-and-picks.md`）", ""]
    if not unrecorded:
        lines.append(f"- ✅ 已核對 `league-data.json`（{recorded_count} 筆）與 `trends-and-transactions.json`：無未補登之新交易。")
    else:
        lines.append(f"- ⚠️ 偵測到 **{len(unrecorded)} 筆**可能尚未補登至 `records/keepers-and-picks.md` 的交易（請人工確認是否含選秀權）：")
        for item in unrecorded:
            parties = " ↔ ".join(x for x in (item["teamA"], item["teamB"]) if x)
            prefix = f"{parties}｜" if parties else ""
            lines.append(f"  - `{item['date']}`（{item['source']}）{prefix}{item['summary']}")
    return "\n".join(lines)


def format_schedule_section(grid: dict, week_num: int, title_prefix: str = "") -> str:
    if not grid or not grid.get("days"):
        return f"## {title_prefix}Week {week_num} NBA 賽程密度\n\n- 暫無 `nba-schedule.json` 賽程資料。"
    days = grid.get("days") or []
    teams = grid.get("teams") or []
    start_d = grid.get("startDate", "")
    end_d = grid.get("endDate", "")
    light_days = [f"{d['label']}（{d['weekday']}，{d['gamesCount']} 場）" for d in days if d.get("isLightNight")]
    four_plus = [f"{r['team']}（{r['games']} 場 / 輕賽 {r['lightGames']}）" for r in sorted(teams, key=lambda x: (-x["games"], -x["lightGames"], x["team"])) if r.get("games", 0) >= 4]
    two_less = [f"{r['team']}（{r['games']} 場）" for r in sorted(teams, key=lambda x: (x["games"], x["team"])) if r.get("games", 0) <= 2]

    lines = [
        f"## {title_prefix}Week {week_num} NBA 賽程密度與輕賽日（{start_d} ～ {end_d}，EST）",
        "",
        "| 日期 | 星期 | NBA 場次 | 輕賽日（≤6 場，先發不卡位） |",
        "|---|---|---:|---|",
    ]
    for d in days:
        tag = "⭐ 輕賽日" if d.get("isLightNight") else ("休兵日" if d.get("gamesCount", 0) == 0 else "常規日")
        lines.append(f"| {d['label']} | {d['weekday']} | {d['gamesCount']} | {tag} |")

    lines.extend([
        "",
        f"- **輕賽日摘要**：{'、'.join(light_days) if light_days else '本週無輕賽日'}",
        f"- **4 場（含）以上優勢 NBA 球隊（{len(four_plus)} 隊）**：{'、'.join(four_plus) if four_plus else '無'}",
        f"- **2 場（含）以下偏少 NBA 球隊（{len(two_less)} 隊）**：{'、'.join(two_less) if two_less else '無'}",
    ])
    return "\n".join(lines)


def write_standings_csv(league_data: dict, completed_wk: int, force: bool = False) -> Path | None:
    """Validate standings conservation and write data/standings-weekXX.csv."""
    teams = sorted(league_data.get("teams", []), key=lambda t: t["rank"])
    if len(teams) != 12:
        raise ValueError(f"Expected 12 teams for standings snapshot, got {len(teams)}")

    sum_w = sum(int(t["wins"]) for t in teams)
    sum_l = sum(int(t["losses"]) for t in teams)
    sum_t = sum(int(t["ties"]) for t in teams)
    if sum_w != sum_l:
        raise ValueError(f"Standings conservation failed: sum(W)={sum_w} != sum(L)={sum_l}")
    if sum_t % 2 != 0:
        raise ValueError(f"Standings conservation failed: sum(T)={sum_t} is odd")
    for t in teams:
        tot = int(t["wins"]) + int(t["losses"]) + int(t["ties"])
        if tot != 9 * completed_wk:
            raise ValueError(f"Standings mismatch for {t['name']}: W+L+T={tot} != {9 * completed_wk}")

    out_path = DATA_DIR / f"standings-week{completed_wk:02d}.csv"
    if out_path.exists() and not force:
        print(f"[SKIP] {out_path.name} already exists (preserving historical snapshot).")
        return out_path

    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["rank", "team", "wins", "losses", "ties", "pct", "gb", "last_week", "waiver", "moves"])
        for t in teams:
            gb_val = float(t.get("gb") or 0)
            gb_str = "0" if gb_val == 0 else f"{gb_val:.1f}"
            writer.writerow([
                t["rank"],
                t["name"],
                t["wins"],
                t["losses"],
                t["ties"],
                f"{float(t.get('pct') or 0):.3f}",
                gb_str,
                t.get("lastWeek", ""),
                t.get("waiver", ""),
                t.get("moves", ""),
            ])
    print(f"[OK] Wrote {out_path.relative_to(ROOT)} ({len(teams)} teams, completedWeeks={completed_wk}).")
    return out_path


def render_preview_current_md(
    cur_wk: int,
    league_data: dict,
    sched: dict,
    pregame: dict,
    unrecorded: list[dict],
    now_tst: str,
) -> str:
    team_by_id = {t["id"]: t for t in league_data["teams"]}
    meta = league_data["meta"]
    matchups = [m for m in (league_data.get("week9Matchups") or []) if int(m.get("week") or 0) == cur_wk]
    matchups_ts = meta.get("matchupsUpdatedAt") or meta.get("lastUpdated") or now_tst

    lines = [
        f"# D-League Week {cur_wk} 週末衝刺即時戰報（自動預建版）",
        "",
        f"- **報告生成時間**：{now_tst}",
        f"- **即時比分同步時間**：{matchups_ts}",
        f"- **聯盟戰績基準**：Week {meta.get('completedWeeks')} 結算完畢／Week {cur_wk} 進行中",
        f"- **聯盟網址**：{meta.get('yahooUrl', 'https://basketball.fantasysports.yahoo.com/nba/1116')}",
        "",
        f"## Week {cur_wk} 即時對戰與週日結算預測（{len(matchups)} 組）",
        "",
        "| # | 對戰組合 | 目前比分 | 即時 PTS | 預估剩餘出賽（11先發制） | 預估週日比分 | 最接近翻盤比項（Top 3） |",
        "|---:|---|---|---:|---:|---|---|",
    ]

    closest_notes = []
    for idx, m in enumerate(matchups, 1):
        ta = team_by_id[m["teamAId"]]
        tb = team_by_id[m["teamBId"]]
        sa = m.get("liveStatsA") or {}
        sb = m.get("liveStatsB") or {}
        cur_a, cur_b, cur_t = int(m["scoreA"]), int(m["scoreB"]), int(m.get("ties") or 0)
        cur_sc = fmt_score(cur_a, cur_b, cur_t)
        pts_txt = f"{sa.get('pts', 0)} vs {sb.get('pts', 0)}"
        proj = project_matchup_remaining(m, ta, tb, sched, pregame, full_week_only=False)
        if proj:
            starts_txt = f"{proj['remStartsA']:.1f} vs {proj['remStartsB']:.1f}"
            proj_sc = fmt_score(proj["scoreA"], proj["scoreB"], proj["ties"])
            top3 = "、".join(f"{x['cat']}（{x['diffTxt']}）" for x in proj["flippable"][:3])
            close_cats = [x for x in proj["flippable"] if x["norm"] <= 1.2][:3]
            is_close = bool(proj["flippable"] and proj["flippable"][0]["norm"] <= 0.75)
            is_lead_flip = (cur_a - cur_b) * (proj["scoreA"] - proj["scoreB"]) < 0
            if is_close or is_lead_flip:
                swing_txt = "、".join(f"{x['cat']}（{x['diffTxt']}）" for x in close_cats) if close_cats else top3
                flip_tag = f"（預估逆轉 `{cur_sc}` → `{proj_sc}`）" if is_lead_flip else f"（預估 `{proj_sc}`）"
                closest_notes.append(f"- **{ta['name']} vs {tb['name']}**：{flip_tag}，關鍵拉鋸項：{swing_txt}。")
        else:
            starts_txt = "—"
            proj_sc = "—"
            top3 = "暫無剩餘賽程預測"
        pair_txt = f"**{ta['name']}**（#{ta['rank']}）vs **{tb['name']}**（#{tb['rank']}）"
        lines.append(f"| {idx} | {pair_txt} | `{cur_sc}` | {pts_txt} | {starts_txt} | `{proj_sc}` | {top3} |")

    if closest_notes:
        lines.extend(["", "### 週末焦點翻盤對戰", ""] + closest_notes)

    lines.extend([
        "",
        "---",
        "",
        format_schedule_section(sched.get("currentWeekGrid") or {}, cur_wk, title_prefix="本週 "),
        "",
        "---",
        "",
        format_trade_check_section(unrecorded, len(league_data.get("trades", []))),
        "",
        "> 備註：下週骨架檔案 `reports/week" + f"{cur_wk + 1:02d}" + "-matchups.md` 已同步預建，週一 16:45（TST）換週結算後將自動補滿正式對戰組合。",
        "",
    ])
    return "\n".join(lines)


def render_prebuild_next_md(
    next_wk: int,
    league_data: dict,
    sched: dict,
    unrecorded: list[dict],
    now_tst: str,
) -> str:
    meta = league_data["meta"]
    nxt_grid = sched.get("nextWeekGrid") or {}
    lines = [
        f"# D-League Week {next_wk} 對戰預覽（賽前 2 天自動預建版）",
        "",
        f"- **預建時間**：{now_tst}",
        f"- **賽程區間（EST）**：{nxt_grid.get('startDate', '待更新')} ～ {nxt_grid.get('endDate', '待更新')}",
        f"- **聯盟網址**：{meta.get('yahooUrl', 'https://basketball.fantasysports.yahoo.com/nba/1116')}",
        "- **狀態**：⏳ 預建骨架（待下週一 16:45 TST `weekly_ops.py --mode rollover` 自動補滿 Yahoo 正式 6 組對戰組合與開週場次）",
        "",
        format_schedule_section(nxt_grid, next_wk),
        "",
        "---",
        "",
        f"## Week {next_wk} 正式對戰組合（待換週自動寫入）",
        "",
        "| 對戰 | 球隊 A（排名｜戰績｜預估出賽） | 球隊 B（排名｜戰績｜預估出賽） | 焦點看點 |",
        "|---:|---|---|---|",
        "| 1–6 | _將於週一 16:45（TST）換週後自動寫入_ | — | — |",
        "",
        "---",
        "",
        format_trade_check_section(unrecorded, len(league_data.get("trades", []))),
        "",
    ]
    return "\n".join(lines)


def render_settled_week_md(
    wk: int,
    wk_matchups: list[dict],
    league_data: dict,
    now_tst: str,
) -> str:
    team_by_id = {t["id"]: t for t in league_data["teams"]}
    teams_sorted = sorted(league_data["teams"], key=lambda t: t["rank"])
    lines = [
        f"# D-League Week {wk} 結算戰報（自動歸檔版）",
        "",
        f"- **歸檔時間**：{now_tst}",
        f"- **結算後戰績快照**：`data/standings-week{wk:02d}.csv`",
        f"- **聯盟網址**：{league_data['meta'].get('yahooUrl', 'https://basketball.fantasysports.yahoo.com/nba/1116')}",
        "",
        f"## Week {wk} 最終 9-Cat 對戰結果（6 組）",
        "",
        "| # | 球隊 A | 最終比分 | 球隊 B | 得分（A vs B） | FG% | FT% | 3PTM | REB | AST | ST | BLK | TO |",
        "|---:|---|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for idx, m in enumerate(wk_matchups, 1):
        ta = team_by_id[m["teamAId"]]
        tb = team_by_id[m["teamBId"]]
        sa = m.get("statsA") or {}
        sb = m.get("statsB") or {}
        sc = fmt_score(int(m["scoreA"]), int(m["scoreB"]), int(m.get("ties") or 0))
        lines.append(
            f"| {idx} | **{ta['name']}** | `{sc}` | **{tb['name']}** | "
            f"{sa.get('pts', 0)}-{sb.get('pts', 0)} | "
            f"{fmt_pct(exact_cat_val('fgPct', sa))}/{fmt_pct(exact_cat_val('fgPct', sb))} | "
            f"{fmt_pct(exact_cat_val('ftPct', sa))}/{fmt_pct(exact_cat_val('ftPct', sb))} | "
            f"{sa.get('tpm', 0)}/{sb.get('tpm', 0)} | "
            f"{sa.get('reb', 0)}/{sb.get('reb', 0)} | "
            f"{sa.get('ast', 0)}/{sb.get('ast', 0)} | "
            f"{sa.get('st', 0)}/{sb.get('st', 0)} | "
            f"{sa.get('blk', 0)}/{sb.get('blk', 0)} | "
            f"{sa.get('to', 0)}/{sb.get('to', 0)} |"
        )

    lines.extend([
        "",
        f"## Week {wk} 結算後戰績榜",
        "",
        "| 排名 | 球隊 | 戰績 | 勝率 | 勝差 | 異動數 |",
        "|---:|---|---|---:|---:|---:|",
    ])
    for t in teams_sorted:
        lines.append(
            f"| #{t['rank']} | {t['name']} | {fmt_rec(t['wins'], t['losses'], t['ties'])} | "
            f"{float(t.get('pct') or 0):.3f} | {t.get('gb', 0)} | {t.get('moves', 0)} |"
        )
    lines.append("")
    return "\n".join(lines)


def render_official_rollover_week_md(
    cur_wk: int,
    matchups: list[dict],
    league_data: dict,
    sched: dict,
    pregame: dict,
    unrecorded: list[dict],
    now_tst: str,
) -> str:
    team_by_id = {t["id"]: t for t in league_data["teams"]}
    meta = league_data["meta"]
    lines = [
        f"# D-League Week {cur_wk} 對戰總覽（換週自動同步版）",
        "",
        f"- **同步時間**：{now_tst}",
        f"- **戰績基準**：Week {meta.get('completedWeeks')} 結算完畢／Week {cur_wk} 開打",
        f"- **聯盟網址**：{meta.get('yahooUrl', 'https://basketball.fantasysports.yahoo.com/nba/1116')}",
        "",
        f"## Week {cur_wk} 對戰組合（6 組）",
        "",
        "| 對戰 | 球隊 A（排名｜戰績｜預估出賽） | 球隊 B（排名｜戰績｜預估出賽） | 目前比分 | 焦點看點 |",
        "|---:|---|---|---:|---|",
    ]
    for idx, m in enumerate(matchups, 1):
        ta = team_by_id[m["teamAId"]]
        tb = team_by_id[m["teamBId"]]
        proj = project_matchup_remaining(m, ta, tb, sched, pregame, full_week_only=True)
        sa_cnt = f"{proj['remStartsA']:.1f} 場" if proj else "—"
        sb_cnt = f"{proj['remStartsB']:.1f} 場" if proj else "—"
        sc = fmt_score(int(m.get("scoreA") or 0), int(m.get("scoreB") or 0), int(m.get("ties") or 0))
        story = f"排名 #{ta['rank']} vs #{tb['rank']}"
        if proj:
            gap = proj["remStartsA"] - proj["remStartsB"]
            if abs(gap) >= 2.0:
                lead_nm = ta["name"] if gap > 0 else tb["name"]
                story += f"；{lead_nm} 預估多 {abs(gap):.1f} 場出賽"
        lines.append(
            f"| {idx} | **{ta['name']}**（#{ta['rank']}｜{fmt_rec(ta['wins'], ta['losses'], ta['ties'])}｜{sa_cnt}） | "
            f"**{tb['name']}**（#{tb['rank']}｜{fmt_rec(tb['wins'], tb['losses'], tb['ties'])}｜{sb_cnt}） | "
            f"`{sc}` | {story} |"
        )

    lines.extend([
        "",
        "---",
        "",
        format_schedule_section(sched.get("currentWeekGrid") or {}, cur_wk),
        "",
        "---",
        "",
        format_trade_check_section(unrecorded, len(league_data.get("trades", []))),
        "",
    ])
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser(description="D-League automated weekly ops pipeline.")
    ap.add_argument("--mode", choices=["preview", "rollover", "status"], required=True)
    ap.add_argument("--force-csv", action="store_true", help="Overwrite existing standings-weekXX.csv in rollover mode.")
    args = ap.parse_args()

    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    league_data = load_json(DATA_DIR / "league-data.json")
    wh = load_json(DATA_DIR / "weekly-history.json")
    sched = load_json(DATA_DIR / "nba-schedule.json")
    pregame = load_json(DATA_DIR / "pregame-status.json")
    trends = load_json(DATA_DIR / "trends-and-transactions.json")
    keepers_path = RECORDS_DIR / "keepers-and-picks.md"
    keepers_md = keepers_path.read_text(encoding="utf-8") if keepers_path.exists() else ""

    meta = league_data["meta"]
    cur_wk = int(meta.get("currentWeek") or 9)
    completed_wk = int(meta.get("completedWeeks") or (cur_wk - 1))
    unrecorded = check_unrecorded_trades(league_data, trends, keepers_md)

    if args.mode == "status":
        csvs = sorted(p.name for p in DATA_DIR.glob("standings-week*.csv"))
        reps = sorted(p.name for p in REPORTS_DIR.glob("week*-matchups.md"))
        print(f"currentWeek={cur_wk} completedWeeks={completed_wk}")
        print(f"standings_snapshots={csvs}")
        print(f"reports={reps}")
        print(f"unrecorded_trades={len(unrecorded)}")
        for item in unrecorded:
            print(f"  - {item}")
        return

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    if args.mode == "preview":
        cur_report = REPORTS_DIR / f"week{cur_wk:02d}-matchups.md"
        cur_md = render_preview_current_md(cur_wk, league_data, sched, pregame, unrecorded, now_tst)
        cur_report.write_text(cur_md, encoding="utf-8")
        print(f"[OK] Updated {cur_report.relative_to(ROOT)} (weekend sprint preview).")

        next_wk = cur_wk + 1
        next_report = REPORTS_DIR / f"week{next_wk:02d}-matchups.md"
        next_md = render_prebuild_next_md(next_wk, league_data, sched, unrecorded, now_tst)
        next_report.write_text(next_md, encoding="utf-8")
        print(f"[OK] Pre-built {next_report.relative_to(ROOT)} (next-week skeleton).")
        if unrecorded:
            print(f"[WARN] {len(unrecorded)} trade(s) not matched in records/keepers-and-picks.md.")
        print(f"WEEKLY_OPS_PREVIEW_OK cur=W{cur_wk} next=W{next_wk}")
        return

    if args.mode == "rollover":
        # 1. Export standings snapshot for completed_wk (skip existing unless --force-csv)
        try:
            write_standings_csv(league_data, completed_wk, force=args.force_csv)
        except ValueError as exc:
            print(f"[WARN] Skipped standings-week{completed_wk:02d}.csv: {exc}", file=sys.stderr)

        # 2. Archive settled report if completed_wk >= 9 and 6 matchups are present in weekly-history.json
        if completed_wk >= 9:
            wk_settled = [m for m in wh.get("weeks1to8", []) if int(m.get("week") or 0) == completed_wk]
            if len(wk_settled) == 6:
                settled_path = REPORTS_DIR / f"week{completed_wk:02d}-matchups.md"
                settled_path.write_text(
                    render_settled_week_md(completed_wk, wk_settled, league_data, now_tst),
                    encoding="utf-8",
                )
                print(f"[OK] Archived settled {settled_path.relative_to(ROOT)}.")
            else:
                print(f"[INFO] Week {completed_wk} has {len(wk_settled)}/6 settled matchups in weekly-history.json; skipping settled report overwrite.")

        # 3. Populate official current-week matchups report if 6 matchups exist for cur_wk
        cur_matchups = [m for m in (league_data.get("week9Matchups") or []) if int(m.get("week") or 0) == cur_wk]
        if len(cur_matchups) == 6:
            cur_path = REPORTS_DIR / f"week{cur_wk:02d}-matchups.md"
            cur_path.write_text(
                render_official_rollover_week_md(cur_wk, cur_matchups, league_data, sched, pregame, unrecorded, now_tst),
                encoding="utf-8",
            )
            print(f"[OK] Updated official {cur_path.relative_to(ROOT)} (6 matchups).")
        else:
            print(f"[INFO] Current Week {cur_wk} has {len(cur_matchups)}/6 matchups; keeping existing report.")
        print(f"WEEKLY_OPS_ROLLOVER_OK completed=W{completed_wk} current=W{cur_wk}")


if __name__ == "__main__":
    main()
