"""Zero-secret Yahoo Fantasy Last 7 Days (L7) & Last 14 Days (L14) Hot/Cold Form Sync.

Fetches public Yahoo Fantasy D-League /players pages with stat1=S_AL7 and stat1=S_AL14
(top 250 active players per window = 10 pages each, ~10s total), cross-references with
data/all-nba-players.json season baselines to surface:
  - Breakout FA targets (minutes + rank + scoring surge over L7/L14)
  - Hot / Cold badges & L7/L14 splits for site-wide Hover Popover & Waiver Radar

Outputs:
  - data/recent-form.json
  - docs/data/recent-form.json
  - docs/data/recent-form.js (offline/file:// fallback)
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
import json
import re
import time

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
MAX_PAGES_WINDOW = 10  # Top 250 active players per window (L7 / L14)


def parse_mpg(val: str) -> float | None:
    s = (val or "").strip()
    if not s or s in ("-", "—"):
        return None
    if ":" in s:
        parts = s.split(":")
        try:
            return round(int(parts[0]) + int(parts[1]) / 60.0, 1)
        except Exception:
            return None
    return parse_float(s)


def fetch_window(stat_code: str, max_pages: int = MAX_PAGES_WINDOW) -> dict[str, dict]:
    """Fetch top active players for a Yahoo public stat window (S_AL7 or S_AL14)."""
    out: dict[str, dict] = {}
    for page_idx in range(max_pages):
        count = page_idx * 25
        url = f"{BASE_URL}/players?status=ALL&pos=P&stat1={stat_code}&sort=AR&sdir=1&count={count}"
        html_text = fetch_html(url)
        tables = extract_tables(html_text)
        added = 0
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
                key = pinfo["player"].lower()
                if key in out:
                    continue

                tail = row[-11:]
                fgm, fga = parse_ratio(tail[0]["text"])
                ftm, fta = parse_ratio(tail[2]["text"])
                gp = parse_int(row[gp_idx]["text"]) if gp_idx is not None and gp_idx < len(row) else None
                mpg_str = row[mpg_idx]["text"].strip() if mpg_idx is not None and mpg_idx < len(row) else ""
                cur_rank = parse_int(row[col_map["rank"]]["text"]) if "rank" in col_map and col_map["rank"] < len(row) else None

                pts = parse_float(tail[5]["text"])
                if gp is None or gp <= 0 or pts is None:
                    continue

                out[key] = {
                    "player": pinfo["player"],
                    "yahooId": pinfo.get("yahooId"),
                    "nbaTeam": pinfo.get("nbaTeam", ""),
                    "rank": cur_rank,
                    "gp": gp,
                    "mpg": parse_mpg(mpg_str),
                    "fgm": fgm,
                    "fga": fga,
                    "fgPct": parse_float(tail[1]["text"]),
                    "ftm": ftm,
                    "fta": fta,
                    "ftPct": parse_float(tail[3]["text"]),
                    "tpm": parse_float(tail[4]["text"]),
                    "pts": pts,
                    "reb": parse_float(tail[6]["text"]),
                    "ast": parse_float(tail[7]["text"]),
                    "st": parse_float(tail[8]["text"]),
                    "blk": parse_float(tail[9]["text"]),
                    "to": parse_float(tail[10]["text"]),
                }
                added += 1
        if added == 0:
            break
        time.sleep(0.15)
    return out


def main() -> None:
    now_tst = datetime.now(TST).strftime("%Y-%m-%d %H:%M (TST)")
    all_path = DATA_DIR / "all-nba-players.json"
    if not all_path.exists():
        raise FileNotFoundError("data/all-nba-players.json missing")
    all_players = json.loads(all_path.read_text(encoding="utf-8")).get("players", [])
    season_by_key = {p["player"].lower(): p for p in all_players}

    try:
        l7_map = fetch_window("S_AL7")
        l14_map = fetch_window("S_AL14")
    except Exception as exc:
        print(f"[WARN] Recent form fetch failed ({exc}); preserving existing recent-form.json.")
        return

    if len(l7_map) < 50 or len(l14_map) < 50:
        print(f"[WARN] Incomplete recent form fetch (l7={len(l7_map)}, l14={len(l14_map)}); preserving existing file.")
        return

    by_player: dict[str, dict] = {}
    records: list[dict] = []

    all_keys = set(l7_map.keys()) | set(l14_map.keys())
    for key in all_keys:
        base = season_by_key.get(key)
        if not base:
            continue
        w7 = l7_map.get(key)
        w14 = l14_map.get(key)

        s_rank = base.get("rank")
        s_mpg = parse_mpg(base.get("mpg", ""))
        s_pts = base.get("pts")

        rank_delta_7 = (s_rank - w7["rank"]) if (w7 and s_rank and w7.get("rank")) else None
        mpg_delta_7 = round(w7["mpg"] - s_mpg, 1) if (w7 and w7.get("mpg") is not None and s_mpg is not None) else None
        pts_delta_7 = round(w7["pts"] - s_pts, 1) if (w7 and w7.get("pts") is not None and s_pts is not None) else None

        rank_delta_14 = (s_rank - w14["rank"]) if (w14 and s_rank and w14.get("rank")) else None
        mpg_delta_14 = round(w14["mpg"] - s_mpg, 1) if (w14 and w14.get("mpg") is not None and s_mpg is not None) else None
        pts_delta_14 = round(w14["pts"] - s_pts, 1) if (w14 and w14.get("pts") is not None and s_pts is not None) else None

        # Classify Hot / Cold temperature (require >= 2 GP in L7 or >= 4 GP in L14; never mark steep rank drops as hot)
        temp = "steady"
        if w7 and w7["gp"] >= 2:
            steep_drop_7 = rank_delta_7 is not None and rank_delta_7 <= -25
            if not steep_drop_7 and (
                (rank_delta_7 is not None and rank_delta_7 >= 40 and (w7.get("rank") or 999) <= 180)
                or (mpg_delta_7 is not None and mpg_delta_7 >= 4.5 and (rank_delta_7 is None or rank_delta_7 >= 0))
                or (pts_delta_7 is not None and pts_delta_7 >= 5.0 and (rank_delta_7 is None or rank_delta_7 >= 0))
            ):
                temp = "hot"
            elif (
                (rank_delta_7 is not None and rank_delta_7 <= -45)
                or (mpg_delta_7 is not None and mpg_delta_7 <= -4.5 and (rank_delta_7 is None or rank_delta_7 <= 0))
                or (pts_delta_7 is not None and pts_delta_7 <= -4.5 and (rank_delta_7 is None or rank_delta_7 <= 0))
            ):
                temp = "cold"
        elif w14 and w14["gp"] >= 4:
            steep_drop_14 = rank_delta_14 is not None and rank_delta_14 <= -25
            if not steep_drop_14 and (
                (rank_delta_14 is not None and rank_delta_14 >= 40 and (w14.get("rank") or 999) <= 180)
                or (mpg_delta_14 is not None and mpg_delta_14 >= 4.5 and (rank_delta_14 is None or rank_delta_14 >= 0))
            ):
                temp = "hot"
            elif (rank_delta_14 is not None and rank_delta_14 <= -45) or (mpg_delta_14 is not None and mpg_delta_14 <= -4.5 and (rank_delta_14 is None or rank_delta_14 <= 0)):
                temp = "cold"

        rec = {
            "player": base["player"],
            "yahooId": base.get("yahooId"),
            "nbaTeam": base.get("nbaTeam", ""),
            "positions": base.get("positions", ""),
            "status": base.get("status") or "",
            "owner": base.get("owner", "FA"),
            "teamId": base.get("teamId"),
            "isAvailable": bool(base.get("isAvailable", True)),
            "seasonRank": s_rank,
            "seasonMpg": s_mpg,
            "seasonPts": s_pts,
            "temp": temp,
            "rankDelta7": rank_delta_7,
            "mpgDelta7": mpg_delta_7,
            "ptsDelta7": pts_delta_7,
            "rankDelta14": rank_delta_14,
            "mpgDelta14": mpg_delta_14,
            "ptsDelta14": pts_delta_14,
            "l7": {k: w7[k] for k in ("rank", "gp", "mpg", "fgm", "fga", "fgPct", "ftm", "fta", "ftPct", "tpm", "pts", "reb", "ast", "st", "blk", "to")} if w7 else None,
            "l14": {k: w14[k] for k in ("rank", "gp", "mpg", "fgm", "fga", "fgPct", "ftm", "fta", "ftPct", "tpm", "pts", "reb", "ast", "st", "blk", "to")} if w14 else None,
        }
        by_player[key] = {
            "temp": temp,
            "rankDelta7": rank_delta_7,
            "mpgDelta7": mpg_delta_7,
            "ptsDelta7": pts_delta_7,
            "rankDelta14": rank_delta_14,
            "mpgDelta14": mpg_delta_14,
            "ptsDelta14": pts_delta_14,
            "l7": rec["l7"],
            "l14": rec["l14"],
        }
        records.append(rec)

    INACTIVE_STATUSES = ("O", "INJ", "OFS", "NA")

    hot_fa = sorted(
        [r for r in records if r["isAvailable"] and r["l7"] and r["l7"]["gp"] >= 2 and r["status"] not in INACTIVE_STATUSES and r["temp"] != "cold"],
        key=lambda r: (r["l7"]["rank"] if r["l7"]["rank"] is not None else 9999),
    )[:30]

    hot_risers = sorted(
        [r for r in records if r["temp"] == "hot" and r["l7"] and r["l7"]["gp"] >= 2],
        key=lambda r: (-(r["rankDelta7"] or 0), -(r["mpgDelta7"] or 0)),
    )[:30]

    cold_owned = sorted(
        [r for r in records if not r["isAvailable"] and r["temp"] == "cold" and r["l7"] and r["l7"]["gp"] >= 2],
        key=lambda r: ((r["rankDelta7"] or 0), (r["mpgDelta7"] or 0)),
    )[:25]

    hot_fa_14 = sorted(
        [r for r in records if r["isAvailable"] and r["l14"] and r["l14"]["gp"] >= 3 and r["status"] not in INACTIVE_STATUSES and r["temp"] != "cold"],
        key=lambda r: (r["l14"]["rank"] if r["l14"]["rank"] is not None else 9999),
    )[:30]

    hot_risers_14 = sorted(
        [r for r in records if r["l14"] and r["l14"]["gp"] >= 3 and ((r["rankDelta14"] or 0) >= 30 or (r["mpgDelta14"] or 0) >= 4.0) and (r["rankDelta14"] or 0) > -25],
        key=lambda r: (-(r["rankDelta14"] or 0), -(r["mpgDelta14"] or 0)),
    )[:30]

    cold_owned_14 = sorted(
        [r for r in records if not r["isAvailable"] and r["l14"] and r["l14"]["gp"] >= 3 and ((r["rankDelta14"] or 0) <= -35 or (r["mpgDelta14"] or 0) <= -4.0)],
        key=lambda r: ((r["rankDelta14"] or 0), (r["mpgDelta14"] or 0)),
    )[:25]

    # Playing Time Trends (biggest MPG risers & fallers vs season average)
    mpg_risers_7 = sorted(
        [r for r in records if r["l7"] and r["l7"]["gp"] >= 2 and r["mpgDelta7"] is not None and r["mpgDelta7"] >= 2.5 and r["status"] not in INACTIVE_STATUSES],
        key=lambda r: -r["mpgDelta7"],
    )[:30]
    mpg_risers_14 = sorted(
        [r for r in records if r["l14"] and r["l14"]["gp"] >= 3 and r["mpgDelta14"] is not None and r["mpgDelta14"] >= 2.5 and r["status"] not in INACTIVE_STATUSES],
        key=lambda r: -r["mpgDelta14"],
    )[:30]

    # Compute exact volume-weighted 9-Cat Z-Scores for L7 & L14 (same formula as build_player_analytics.py)
    def build_window_z_players(win_key: str, min_gp: int) -> list[dict]:
        cands = [r for r in records if r[win_key] and (r[win_key].get("gp") or 0) >= min_gp and r[win_key].get("pts") is not None]
        if len(cands) < 30:
            return []
        base_pool = sorted(cands, key=lambda r: (r[win_key]["rank"] if r[win_key].get("rank") is not None else 9999))[:180]

        def mean_std(vals: list[float]) -> tuple[float, float]:
            if not vals:
                return 0.0, 1.0
            m = sum(vals) / len(vals)
            var = sum((v - m) ** 2 for v in vals) / max(1, len(vals))
            return m, (var ** 0.5) or 1.0

        tot_fga = sum((r[win_key].get("fga") or 0.0) for r in base_pool)
        tot_fgm = sum((r[win_key].get("fgm") or 0.0) for r in base_pool)
        lg_fg = (tot_fgm / tot_fga) if tot_fga > 0 else 0.465

        tot_fta = sum((r[win_key].get("fta") or 0.0) for r in base_pool)
        tot_ftm = sum((r[win_key].get("ftm") or 0.0) for r in base_pool)
        lg_ft = (tot_ftm / tot_fta) if tot_fta > 0 else 0.785

        fg_imp = [
            ((r[win_key]["fgPct"] if r[win_key].get("fgPct") is not None else lg_fg) - lg_fg) * (r[win_key].get("fga") or 0.0)
            for r in base_pool
        ]
        ft_imp = [
            ((r[win_key]["ftPct"] if r[win_key].get("ftPct") is not None else lg_ft) - lg_ft) * (r[win_key].get("fta") or 0.0)
            for r in base_pool
        ]
        fg_m, fg_s = mean_std(fg_imp)
        ft_m, ft_s = mean_std(ft_imp)

        counting_keys = ("tpm", "pts", "reb", "ast", "st", "blk", "to")
        c_stats: dict[str, tuple[float, float]] = {}
        for ck in counting_keys:
            vals = [float(r[win_key][ck]) for r in base_pool if r[win_key].get(ck) is not None]
            c_stats[ck] = mean_std(vals)

        z_out: list[dict] = []
        for r in cands:
            w = r[win_key]
            zmap: dict[str, float] = {}
            fga = w.get("fga") or 0.0
            fta = w.get("fta") or 0.0
            cur_fg = w["fgPct"] if w.get("fgPct") is not None else lg_fg
            cur_ft = w["ftPct"] if w.get("ftPct") is not None else lg_ft
            zmap["fgPct"] = round((((cur_fg - lg_fg) * fga) - fg_m) / fg_s, 2) if fga > 0 else 0.0
            zmap["ftPct"] = round((((cur_ft - lg_ft) * fta) - ft_m) / ft_s, 2) if fta > 0 else 0.0
            for ck in counting_keys:
                m, s = c_stats[ck]
                v = float(w.get(ck) or 0.0)
                z = (v - m) / s
                if ck == "to":
                    z = -z
                zmap[ck] = round(z, 2)
            z_tot = round(sum(zmap.values()), 2)
            z_out.append({
                "player": r["player"],
                "yahooId": r["yahooId"],
                "nbaTeam": r["nbaTeam"],
                "positions": r["positions"],
                "status": r["status"],
                "owner": r["owner"],
                "teamId": r["teamId"],
                "isAvailable": r["isAvailable"],
                "rank": w.get("rank"),
                "seasonRank": r["seasonRank"],
                "gp": w.get("gp"),
                "mpg": f"{w['mpg']:.1f}" if w.get("mpg") is not None else "",
                "fgm": w.get("fgm"),
                "fga": w.get("fga"),
                "fgPct": w.get("fgPct"),
                "ftm": w.get("ftm"),
                "fta": w.get("fta"),
                "ftPct": w.get("ftPct"),
                "tpm": w.get("tpm"),
                "pts": w.get("pts"),
                "reb": w.get("reb"),
                "ast": w.get("ast"),
                "st": w.get("st"),
                "blk": w.get("blk"),
                "to": w.get("to"),
                "z": zmap,
                "zTotal": z_tot,
            })
        z_out.sort(key=lambda x: -x["zTotal"])
        for idx, item in enumerate(z_out, 1):
            item["zRank"] = idx
        return z_out

    l7_z_players = build_window_z_players("l7", min_gp=2)
    l14_z_players = build_window_z_players("l14", min_gp=3)

    payload = {
        "updatedAt": now_tst,
        "summary": {
            "l7Count": len(l7_map),
            "l14Count": len(l14_map),
            "matchedPlayers": len(records),
            "hotCount": sum(1 for r in records if r["temp"] == "hot"),
            "coldCount": sum(1 for r in records if r["temp"] == "cold"),
            "hotFaCount": len(hot_fa),
        },
        "hotFa": hot_fa,
        "hotRisers": hot_risers,
        "coldOwned": cold_owned,
        "hotFa14": hot_fa_14,
        "hotRisers14": hot_risers_14,
        "coldOwned14": cold_owned_14,
        "mpgRisers7": mpg_risers_7,
        "mpgRisers14": mpg_risers_14,
        "l7ZPlayers": l7_z_players,
        "l14ZPlayers": l14_z_players,
        "byPlayer": by_player,
    }

    out_min = json.dumps(payload, ensure_ascii=False)
    (DATA_DIR / "recent-form.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    DOCS_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DATA_DIR / "recent-form.json").write_text(out_min + "\n", encoding="utf-8")
    (DOCS_DATA_DIR / "recent-form.js").write_text(
        "// Auto-generated Yahoo L7/L14 player recent form for offline/file:// fallback.\n"
        f"window.__DLEAGUE_RECENT_FORM__ = {out_min};\n",
        encoding="utf-8",
    )
    print(
        f"RECENT_FORM_OK l7={len(l7_map)} l14={len(l14_map)} matched={len(records)} "
        f"hot={payload['summary']['hotCount']} cold={payload['summary']['coldCount']} hot_fa={len(hot_fa)} at={now_tst}"
    )


if __name__ == "__main__":
    main()
