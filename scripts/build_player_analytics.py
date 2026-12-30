"""Build D-League 9-Cat Weighted Z-Score Engine (all 744 NBA players) & Career Buy-Low/Sell-High Radar.

Pure local computation from:
  - data/all-nba-players.json (744 NBA players, 2026-27 season averages & D-League ownership)
  - data/player-career-history.json (744 NBA players, full career year-by-year stats)

Methodology:
  1. 9-Cat Weighted Z-Scores (Basketball Monster / NineCat standard):
     - Reference baseline: Top 180 active NBA players with GP >= 8 (12 teams x 15 roster slots),
       preventing 2-3 game micro-samples from skewing league standard deviations.
     - FG% & FT% use volume-weighted impact: (pct - baselineMeanPct) * attempts, then Z-normalized.
     - Counting stats (3PTM, PTS, REB, AST, ST, BLK) use standard Z-scores; TO is inverted (-Z).
     - Frontend dynamically sums any non-punted subset of the 9 Z-scores to re-rank all active players!
  2. Recent-3-Season Efficiency Regression Radar (Buy Low / Sell High):
     - Compares 2026-27 current averages vs Recent 3 Prior Seasons (deduplicated TOT rows,
       excluding 2026-27) for veterans with >= 10 GP this season, >= 2 prior NBA seasons,
       >= 60 prior GP in those 3 seasons, and stable playing time (curMpg >= recentMpg - 4.5,
       excluding aging/benched role drops).
     - Anchors primarily on volume-qualified shooting efficiency (FG% with FGA >= 6.0, FT% with FTA >= 2.0)
       rather than raw career PPG, surfacing genuine mean-reversion Buy Low / Sell High targets.

Outputs:
  - data/player-analytics.json
  - docs/data/player-analytics.json
  - docs/data/player-analytics.js (offline/file:// fallback)
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
import json
import math

from sync_yahoo_public import DATA_DIR, TST

ROOT = Path(__file__).resolve().parent.parent
DOCS_DATA_DIR = ROOT / "docs" / "data"

COUNT_CATS = ["tpm", "pts", "reb", "ast", "st", "blk", "to"]


def mean_std(vals: list[float]) -> tuple[float, float]:
    if not vals:
        return 0.0, 1.0
    m = sum(vals) / len(vals)
    var = sum((x - m) ** 2 for x in vals) / len(vals)
    s = math.sqrt(var)
    return m, (s if s > 1e-9 else 1.0)


def parse_mpg_float(mpg_val) -> float | None:
    if mpg_val is None or mpg_val == "":
        return None
    if isinstance(mpg_val, (int, float)):
        return float(mpg_val)
    s = str(mpg_val).strip()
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


def dedup_career_seasons(seasons: list[dict]) -> list[dict]:
    """For traded seasons (e.g. DAL + LAL + TOT), keep ONLY the combined TOT row so charts never double-count."""
    by_season: dict[str, list[dict]] = {}
    for s in seasons:
        yr = s.get("season")
        if yr:
            by_season.setdefault(yr, []).append(s)

    clean: list[dict] = []
    for yr in sorted(by_season.keys()):
        rows = by_season[yr]
        if len(rows) == 1:
            clean.append(rows[0])
        else:
            tot = next((r for r in rows if r.get("team") == "TOT"), None)
            clean.append(tot or max(rows, key=lambda r: r.get("gp") or 0))
    return clean


def compute_recent_prior_avg(clean_seasons: list[dict], max_prior_seasons: int = 3) -> dict | None:
    """Compute GP-weighted averages across the most recent 3 NBA seasons PRIOR to 2026-27."""
    all_prior = [s for s in clean_seasons if s.get("season") != "2026-27" and (s.get("gp") or 0) > 0]
    if len(all_prior) < 2:
        return None
    recent = all_prior[-max_prior_seasons:]
    tot_gp = sum(s["gp"] for s in recent)
    if tot_gp < 60:
        return None

    def wavg(key: str) -> float | None:
        num = sum((s.get(key) or 0.0) * s["gp"] for s in recent if s.get(key) is not None)
        den = sum(s["gp"] for s in recent if s.get(key) is not None)
        return round(num / den, 2) if den > 0 else None

    tot_fgm = sum((s.get("fgm") or 0.0) * s["gp"] for s in recent)
    tot_fga = sum((s.get("fga") or 0.0) * s["gp"] for s in recent)
    tot_ftm = sum((s.get("ftm") or 0.0) * s["gp"] for s in recent)
    tot_fta = sum((s.get("fta") or 0.0) * s["gp"] for s in recent)

    return {
        "priorTotalSeasons": len(all_prior),
        "windowSeasons": len(recent),
        "gp": tot_gp,
        "mpg": wavg("mpg"),
        "fgPct": round(tot_fgm / tot_fga, 3) if tot_fga > 0 else None,
        "ftPct": round(tot_ftm / tot_fta, 3) if tot_fta > 0 else None,
        "tpm": wavg("tpm"),
        "pts": wavg("pts"),
        "reb": wavg("reb"),
        "ast": wavg("ast"),
        "st": wavg("stl"),
        "blk": wavg("blk"),
        "to": wavg("to"),
    }


def main() -> None:
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    all_raw = json.loads((DATA_DIR / "all-nba-players.json").read_text(encoding="utf-8"))
    players = all_raw.get("players", [])

    career_path = DATA_DIR / "player-career-history.json"
    career_map = {}
    if career_path.exists():
        career_map = json.loads(career_path.read_text(encoding="utf-8")).get("players", {})

    rf_path = DATA_DIR / "recent-form.json"
    rf_by_player: dict[str, dict] = {}
    if rf_path.exists():
        try:
            rf_by_player = json.loads(rf_path.read_text(encoding="utf-8")).get("byPlayer", {}) or {}
        except Exception:
            rf_by_player = {}

    # 1. Baseline pool: Top 180 active NBA players with GP >= 8 (excludes 2-3 game micro-samples)
    active_pool = [
        p for p in players
        if p.get("pts") is not None and (p.get("gp") or 0) >= 8
    ]
    active_pool.sort(key=lambda p: (p.get("rank") if p.get("rank") is not None else 9999, -(p.get("pts") or 0)))
    baseline = active_pool[:180]

    # Volume-weighted baseline FG% & FT%
    base_fg_num = sum((p.get("fgm") or 0.0) for p in baseline)
    base_fg_den = sum((p.get("fga") or 0.0) for p in baseline)
    base_fg_pct = base_fg_num / base_fg_den if base_fg_den > 0 else 0.475

    base_ft_num = sum((p.get("ftm") or 0.0) for p in baseline)
    base_ft_den = sum((p.get("fta") or 0.0) for p in baseline)
    base_ft_pct = base_ft_num / base_ft_den if base_ft_den > 0 else 0.790

    # Explicitly check `is not None` so 0.0% shooting is NEVER treated as falsy!
    fg_impacts = [
        ((p["fgPct"] if p.get("fgPct") is not None else base_fg_pct) - base_fg_pct) * (p.get("fga") or 0.0)
        for p in baseline
    ]
    ft_impacts = [
        ((p["ftPct"] if p.get("ftPct") is not None else base_ft_pct) - base_ft_pct) * (p.get("fta") or 0.0)
        for p in baseline
    ]
    fg_imp_mean, fg_imp_std = mean_std(fg_impacts)
    ft_imp_mean, ft_imp_std = mean_std(ft_impacts)

    cat_params: dict[str, tuple[float, float]] = {}
    for k in COUNT_CATS:
        vals = [float(p.get(k) or 0.0) for p in baseline]
        cat_params[k] = mean_std(vals)

    # Pre-index 2026-27 career rows for extended 10-12 Cat stats (tpa, tpPct, oreb, dreb, pf)
    cur_season_ext: dict[str, dict] = {}
    for p in players:
        raw_yid = p.get("yahooId")
        lkey = str(raw_yid) if raw_yid is not None else p["player"]
        crec = career_map.get(lkey) or career_map.get(p["player"])
        if crec and crec.get("seasons"):
            clean_s = dedup_career_seasons(crec["seasons"])
            s27 = next((s for s in reversed(clean_s) if s.get("season") == "2026-27"), None)
            if s27:
                cur_season_ext[lkey] = {
                    "tpa": s27.get("tpa"),
                    "tpPct": s27.get("tpPct"),
                    "oreb": s27.get("orb"),
                    "dreb": s27.get("drb"),
                    "pf": s27.get("pf"),
                }

    base_ext_rows = [
        cur_season_ext.get(str(p.get("yahooId")) if p.get("yahooId") is not None else p["player"], {})
        for p in baseline
    ]
    base_tp_num = sum((p.get("tpm") or 0.0) for p, ext in zip(baseline, base_ext_rows) if ext.get("tpa") is not None)
    base_tp_den = sum(float(ext.get("tpa") or 0.0) for ext in base_ext_rows if ext.get("tpa") is not None)
    base_tp_pct = base_tp_num / base_tp_den if base_tp_den > 0 else 0.365
    tp_impacts = [
        ((ext["tpPct"] if ext.get("tpPct") is not None else base_tp_pct) - base_tp_pct) * float(ext.get("tpa") or 0.0)
        for ext in base_ext_rows
    ]
    tp_imp_mean, tp_imp_std = mean_std(tp_impacts)
    ext_cat_params: dict[str, tuple[float, float]] = {}
    for ek in ("tpa", "oreb", "dreb", "pf"):
        evals = [float(ext.get(ek) or 0.0) for ext in base_ext_rows if ext.get(ek) is not None]
        ext_cat_params[ek] = mean_std(evals) if len(evals) >= 20 else (0.0, 1.0)
    base_min_vals = [m for m in (parse_mpg_float(p.get("mpg")) for p in baseline) if m is not None]
    ext_cat_params["min"] = mean_std(base_min_vals) if len(base_min_vals) >= 20 else (0.0, 1.0)

    # 2. Score all 744 players + compute Buy Low / Sell High vs Recent 3 Prior Seasons
    z_players: list[dict] = []
    buy_low: list[dict] = []
    sell_high: list[dict] = []
    career_slim: dict[str, dict] = {}

    for p in players:
        raw_yid = p.get("yahooId")
        lookup_key = str(raw_yid) if raw_yid is not None else p["player"]
        has_stats = p.get("pts") is not None and (p.get("gp") or 0) > 0

        ext = cur_season_ext.get(lookup_key, {})
        cur_min_num = parse_mpg_float(p.get("mpg"))
        if has_stats:
            fga = float(p.get("fga") or 0.0)
            fta = float(p.get("fta") or 0.0)
            cur_fg_val = p["fgPct"] if p.get("fgPct") is not None else base_fg_pct
            cur_ft_val = p["ftPct"] if p.get("ftPct") is not None else base_ft_pct
            fg_imp = (cur_fg_val - base_fg_pct) * fga
            ft_imp = (cur_ft_val - base_ft_pct) * fta
            z_fg = round((fg_imp - fg_imp_mean) / fg_imp_std, 2)
            z_ft = round((ft_imp - ft_imp_mean) / ft_imp_std, 2)
            z_map = {"fgPct": z_fg, "ftPct": z_ft}
            for k in COUNT_CATS:
                m, s = cat_params[k]
                raw_z = (float(p.get(k) or 0.0) - m) / s
                z_map[k] = round(-raw_z if k == "to" else raw_z, 2)
            # Keep core 9-Cat zTotal invariant; append extended 10-12 Cat Z-scores separately into z_map
            z_total = round(sum(z_map.values()), 2)
            if ext.get("tpa") is not None:
                cur_tp_val = ext["tpPct"] if ext.get("tpPct") is not None else base_tp_pct
                tp_imp = (cur_tp_val - base_tp_pct) * float(ext.get("tpa") or 0.0)
                z_map["tpPct"] = round((tp_imp - tp_imp_mean) / tp_imp_std, 2)
            for ek in ("tpa", "oreb", "dreb", "pf"):
                if ext.get(ek) is not None:
                    em, es = ext_cat_params[ek]
                    eraw_z = (float(ext[ek]) - em) / es
                    z_map[ek] = round(-eraw_z if ek == "pf" else eraw_z, 2)
            if cur_min_num is not None:
                mm, ms = ext_cat_params["min"]
                z_map["min"] = round((cur_min_num - mm) / ms, 2)
        else:
            z_map = None
            z_total = None

        # Career regression & compact modal bundle (recent 12 deduplicated seasons)
        crec = career_map.get(lookup_key) or career_map.get(p["player"])
        recent_avg = None
        reg_signal = None
        if crec and crec.get("seasons"):
            clean_seasons = dedup_career_seasons(crec["seasons"])
            recent_avg = compute_recent_prior_avg(clean_seasons, max_prior_seasons=3)
            if raw_yid is not None:
                career_slim[str(raw_yid)] = {
                    "seasonsCount": len(clean_seasons),
                    "career": crec.get("career"),
                    "seasons": [
                        {
                            "s": s.get("season"),
                            "t": s.get("team"),
                            "gp": s.get("gp"),
                            "mpg": s.get("mpg"),
                            "fg": s.get("fgPct"),
                            "ft": s.get("ftPct"),
                            "tpm": s.get("tpm"),
                            "pts": s.get("pts"),
                            "reb": s.get("reb"),
                            "ast": s.get("ast"),
                            "st": s.get("stl"),
                            "blk": s.get("blk"),
                            "to": s.get("to"),
                        }
                        for s in clean_seasons[-12:]
                    ],
                }

            cur_mpg = parse_mpg_float(p.get("mpg"))
            rec_mpg = recent_avg["mpg"] if recent_avg else None
            # Require stable role (exclude aging/benched vets whose MPG plunged > 4.5 min)
            role_stable = (
                cur_mpg is not None
                and cur_mpg >= 20.0
                and (rec_mpg is None or cur_mpg >= rec_mpg - 4.5)
            )
            fga_v = float(p.get("fga") or 0.0)
            fta_v = float(p.get("fta") or 0.0)

            if (
                has_stats
                and recent_avg
                and role_stable
                and (p.get("gp") or 0) >= 10
                and fga_v >= 6.0
                and (p.get("rank") or 999) <= 240
            ):
                fg_d = round(((p["fgPct"] - recent_avg["fgPct"]) * 100), 1) if p.get("fgPct") is not None and recent_avg["fgPct"] is not None else 0.0
                ft_d = round(((p["ftPct"] - recent_avg["ftPct"]) * 100), 1) if (p.get("ftPct") is not None and recent_avg["ftPct"] is not None and fta_v >= 2.0) else 0.0
                pts_d = round((p.get("pts") or 0.0) - (recent_avg["pts"] or 0.0), 1) if recent_avg["pts"] is not None else 0.0
                tpm_d = round((p.get("tpm") or 0.0) - (recent_avg["tpm"] or 0.0), 1) if recent_avg["tpm"] is not None else 0.0
                # Efficiency-anchored mean reversion score (weighted primarily on FG% & FT% vs recent 3-season norm)
                eff_score = round(fg_d * 0.85 + ft_d * 0.35 + max(-3.0, min(3.0, pts_d)) * 0.15, 2)

                reg_entry = {
                    "player": p["player"],
                    "yahooId": raw_yid,
                    "nbaTeam": p.get("nbaTeam", ""),
                    "positions": p.get("positions", ""),
                    "status": p.get("status") or "",
                    "owner": p.get("owner", "FA"),
                    "teamId": p.get("teamId"),
                    "isAvailable": p.get("isAvailable", True),
                    "rank": p.get("rank"),
                    "preRank": p.get("preRank"),
                    "gp": p.get("gp"),
                    "mpg": round(cur_mpg, 1),
                    "priorMpg": rec_mpg,
                    "priorSeasons": recent_avg["priorTotalSeasons"],
                    "windowSeasons": recent_avg["windowSeasons"],
                    "priorGp": recent_avg["gp"],
                    "curFg": p.get("fgPct"),
                    "carFg": recent_avg["fgPct"],
                    "fgDelta": fg_d,
                    "curFt": p.get("ftPct"),
                    "carFt": recent_avg["ftPct"],
                    "ftDelta": ft_d,
                    "curPts": p.get("pts"),
                    "carPts": recent_avg["pts"],
                    "ptsDelta": pts_d,
                    "curTpm": p.get("tpm"),
                    "carTpm": recent_avg["tpm"],
                    "tpmDelta": tpm_d,
                    "devScore": eff_score,
                }
                # Buy Low: shooting significantly colder than recent 3-year efficiency with stable minutes
                if eff_score <= -2.5 and (fg_d <= -2.5 or ft_d <= -5.0):
                    reg_signal = "buy_low"
                    buy_low.append(reg_entry)
                # Sell High: shooting unsustainably hotter than recent 3-year efficiency (exclude young 2nd/3rd-yr breakouts unless FG% spike >= +5.5%)
                elif eff_score >= 3.2 and (fg_d >= 3.5 or ft_d >= 6.0):
                    if recent_avg["priorTotalSeasons"] >= 3 or fg_d >= 5.5:
                        reg_signal = "sell_high"
                        sell_high.append(reg_entry)

        # Compute minutes slope, usage density proxy & role trend (zero extra network calls)
        momentum_obj = None
        if has_stats and cur_min_num is not None and cur_min_num >= 5.0:
            s_fga = float(p.get("fga") or 0.0)
            s_fta = float(p.get("fta") or 0.0)
            s_to = float(p.get("to") or 0.0)
            fga_per_min = round(s_fga / cur_min_num, 3)
            usg_proxy = round((s_fga + 0.44 * s_fta + s_to) / cur_min_num, 3)
            rf_entry = rf_by_player.get((p.get("player") or "").lower()) or {}
            l7 = rf_entry.get("l7") or {}
            l14 = rf_entry.get("l14") or {}
            l7_mpg = parse_mpg_float(l7.get("mpg"))
            l14_mpg = parse_mpg_float(l14.get("mpg"))
            mpg_slope7 = round(l7_mpg - cur_min_num, 1) if l7_mpg is not None else None
            mpg_accel = round(l7_mpg - l14_mpg, 1) if (l7_mpg is not None and l14_mpg is not None) else None
            l7_usg = None
            if l7_mpg is not None and l7_mpg >= 5.0 and l7.get("fga") is not None:
                l7_usg = round(
                    (float(l7.get("fga") or 0.0) + 0.44 * float(l7.get("fta") or 0.0) + float(l7.get("to") or 0.0))
                    / l7_mpg,
                    3,
                )
            usg_delta7 = round(l7_usg - usg_proxy, 3) if l7_usg is not None else None
            if (mpg_slope7 is not None and mpg_slope7 >= 3.5) or (usg_delta7 is not None and usg_delta7 >= 0.08):
                role_trend = "surge"
            elif (mpg_slope7 is not None and mpg_slope7 >= 1.5) or (usg_delta7 is not None and usg_delta7 >= 0.04):
                role_trend = "rising"
            elif (mpg_slope7 is not None and mpg_slope7 <= -3.0) or (usg_delta7 is not None and usg_delta7 <= -0.07):
                role_trend = "dropping"
            else:
                role_trend = "steady"
            momentum_obj = {
                "mpgSlope7": mpg_slope7,
                "mpgAccel": mpg_accel,
                "roleTrend": role_trend,
                "fgaPerMin": fga_per_min,
                "usgProxy": usg_proxy,
                "usgDelta7": usg_delta7,
            }

        z_players.append({
            "player": p["player"],
            "yahooId": raw_yid,
            "nbaTeam": p.get("nbaTeam", ""),
            "positions": p.get("positions", ""),
            "status": p.get("status") or "",
            "owner": p.get("owner", "FA"),
            "teamId": p.get("teamId"),
            "isAvailable": p.get("isAvailable", True),
            "rank": p.get("rank"),
            "gp": p.get("gp"),
            "mpg": p.get("mpg", ""),
            "zTotal": z_total,
            "z": z_map,
            "signal": reg_signal,
            "momentum": momentum_obj,
            "fgm": p.get("fgm"),
            "fga": p.get("fga"),
            "fgPct": p.get("fgPct"),
            "ftm": p.get("ftm"),
            "fta": p.get("fta"),
            "ftPct": p.get("ftPct"),
            "tpm": p.get("tpm"),
            "tpa": ext.get("tpa"),
            "tpPct": ext.get("tpPct"),
            "pts": p.get("pts"),
            "reb": p.get("reb"),
            "oreb": ext.get("oreb"),
            "dreb": ext.get("dreb"),
            "ast": p.get("ast"),
            "st": p.get("st"),
            "blk": p.get("blk"),
            "to": p.get("to"),
            "pf": ext.get("pf"),
            "min": round(cur_min_num, 1) if cur_min_num is not None else None,
        })

    # Assign Z-Score overall rank among active players
    z_sorted = sorted(
        [x for x in z_players if x["zTotal"] is not None],
        key=lambda x: -x["zTotal"],
    )
    for idx, x in enumerate(z_sorted, 1):
        x["zRank"] = idx
    for x in z_players:
        if "zRank" not in x:
            x["zRank"] = None
    z_players.sort(key=lambda x: (x["zRank"] if x["zRank"] is not None else 9999, x.get("rank") or 9999))

    buy_low.sort(key=lambda x: x["devScore"])
    sell_high.sort(key=lambda x: -x["devScore"])

    payload = {
        "updatedAt": now_tst,
        "baselinePoolSize": len(baseline),
        "baselineMinGp": 8,
        "baselineAvg": {
            "fgPct": round(base_fg_pct, 3),
            "ftPct": round(base_ft_pct, 3),
            **{k: round(cat_params[k][0], 2) for k in COUNT_CATS},
        },
        "zPlayers": z_players,
        "buyLow": buy_low[:40],
        "sellHigh": sell_high[:40],
        "careerByYahooId": career_slim,
    }

    out_min = json.dumps(payload, ensure_ascii=False)
    (DATA_DIR / "player-analytics.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA_DIR / "player-analytics.json").write_text(out_min + "\n", encoding="utf-8")
    (DOCS_DATA_DIR / "player-analytics.js").write_text(
        "// Auto-generated 9-Cat weighted Z-Scores, Buy Low/Sell High & career trends for offline/file:// fallback.\n"
        f"window.__DLEAGUE_ANALYTICS__ = {out_min};\n",
        encoding="utf-8",
    )

    print(
        f"PLAYER_ANALYTICS_OK z_ranked={len(z_sorted)}/{len(z_players)} "
        f"buy_low={len(buy_low)} sell_high={len(sell_high)} careers={len(career_slim)} at={now_tst}"
    )


if __name__ == "__main__":
    main()
