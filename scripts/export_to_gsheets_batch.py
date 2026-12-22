"""Generate gsheets batch write JSON from data/league-data.json for D-League Google Sheet CMS."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "league-data.json"
OUT = Path(r"C:\Users\weile\.gemini\antigravity\brain\9977b1a3-e04d-4a22-8393-70537d9d2ed9\scratch\gsheets_seed.json")


def main() -> None:
    d = json.loads(DATA.read_text(encoding="utf-8"))
    team_name = {t["id"]: t["name"] for t in d["teams"]}
    lore = d["leagueLore"]

    # 1. 歷屆名人堂
    hof_rows = [["賽季", "總冠軍", "亞軍", "季軍", "例行賽第一", "Yahoo League ID", "聯盟連結", "賽季備註"]]
    for h in lore.get("hallOfFame", []):
        hof_rows.append([
            h.get("season", ""),
            h.get("champion", ""),
            h.get("runnerUp", ""),
            h.get("thirdPlace", ""),
            h.get("regSeasonNo1", ""),
            str(h.get("leagueId", "")),
            h.get("url", ""),
            h.get("note", ""),
        ])

    # 2. 交易與選秀權
    trade_rows = [["日期", "類型", "球隊A", "球隊A獲得", "球隊B", "球隊B獲得", "涉及選秀權", "備註"]]
    for tr in d.get("trades", []):
        trade_rows.append([
            tr.get("date", ""),
            "球員交易" if not tr.get("picksIncluded") else "含選秀權交易",
            team_name.get(tr.get("teamAId"), str(tr.get("teamAId", ""))),
            "、".join(tr.get("teamAReceived", [])),
            team_name.get(tr.get("teamBId"), str(tr.get("teamBId", ""))),
            "、".join(tr.get("teamBReceived", [])),
            "是" if tr.get("picksIncluded") else "否",
            tr.get("note", ""),
        ])
    for pk in d.get("tradedPicks", []):
        trade_rows.append([
            pk.get("date", ""),
            "選秀權異動",
            pk.get("fromTeam", ""),
            pk.get("received", ""),
            pk.get("toTeam", ""),
            pk.get("sent", ""),
            "是",
            pk.get("note", ""),
        ])

    # 3. Keeper代價表
    cost_rows = [["上季球員來源", "下季保留代價", "層級代碼", "補充說明"]]
    notes_map = {
        "banned": "前季第 1 輪選秀球員強制釋出，不可保留",
        "high": "最高保留成本層級",
        "mid": "26-27 修訂新增第 3 輪層級，讓成本曲線更平滑",
        "low": "後段選秀低成本紅利",
        "fa": "留 1 名 FA 放第 10 輪；留 2 名 FA 分別放第 10、11 輪",
    }
    for c in lore.get("keeperCostTable", []):
        cost_rows.append([
            c.get("source", ""),
            c.get("cost", ""),
            c.get("tier", ""),
            notes_map.get(c.get("tier", ""), ""),
        ])

    # 4. 規章與FAQ
    rules_rows = [["分類", "項目／問題", "內容／解答"]]
    rules_rows.append(["版本", "規章最後修訂日", lore.get("rulesUpdatedAt", "")])
    rules_rows.append(["核心", "Keeper 基本上限", lore.get("keeperRulesNote", "")])
    rules_rows.append(["選秀順位", "第 1–6 順位（樂透區）", lore.get("draftOrderRules", {}).get("lottery", "")])
    rules_rows.append(["選秀順位", "第 7–12 順位（季後賽區）", lore.get("draftOrderRules", {}).get("playoff", "")])
    for cl in lore.get("keeperSpecialClauses", []):
        rules_rows.append(["Keeper條款", cl["title"], cl["desc"]])
    ntr = lore.get("ntrRules", {})
    if ntr:
        rules_rows.append(["NTR機制", "機制總覽", ntr.get("summary", "")])
        for i, pt in enumerate(ntr.get("points", []), 1):
            rules_rows.append(["NTR機制", f"規則 {i}", pt])
    disc = lore.get("disciplineRules", {})
    if disc:
        rules_rows.append(["紀律條款", f"{disc.get('title', '')}（{disc.get('effectiveDate', '')}）", "以下判定基準符合任一項即可能觸發聯盟處置"])
        for i, c in enumerate(disc.get("criteria", []), 1):
            rules_rows.append(["紀律判定", f"判定標準 {i}", c])
        for i, p in enumerate(disc.get("penalties", []), 1):
            rules_rows.append(["紀律懲處", f"處置 {i}", p])
    for fq in lore.get("rulesFaq", []):
        rules_rows.append(["FAQ", fq["q"], fq["a"]])

    # 5. 本季Keeper總表
    cur_k_rows = [["所屬球隊", "Keeper 球員", "NBA 球隊", "位置", "本季保留輪次", "順位", "目前 Yahoo Rank", "超值溢價(輪)", "27-28 續留代價"]]
    all_cur_k = []
    for t in d["teams"]:
        for k in t.get("keepers", []):
            all_cur_k.append((t["name"], k))
    all_cur_k.sort(key=lambda x: -(x[1].get("roundSurplus") if x[1].get("roundSurplus") is not None else -99))
    for tname, k in all_cur_k:
        cur_k_rows.append([
            tname,
            k.get("player", ""),
            k.get("nbaTeam", ""),
            k.get("positions", ""),
            f"R{k.get('round', '')}",
            f"#{k.get('pick', '')}",
            f"#{k['currentRank']}" if k.get("currentRank") else "—",
            f"{k['roundSurplus']:+.1f}" if k.get("roundSurplus") is not None else "—",
            k.get("nextSeasonCost", ""),
        ])

    # 6. 歷屆Keeper檔案
    arch_k_rows = [["賽季", "保留球隊", "Keeper 球員", "保留輪次", "順位"]]
    for s in d.get("archivedSeasons", []):
        for k in s.get("keepers", []):
            arch_k_rows.append([
                s["season"],
                k["teamName"],
                k["player"],
                f"R{k['round']}",
                f"#{k['pick']}",
            ])

    ops = [
        {"op": "write", "range": "'歷屆名人堂'!A1", "data": hof_rows},
        {"op": "write", "range": "'交易與選秀權'!A1", "data": trade_rows},
        {"op": "write", "range": "'Keeper代價表'!A1", "data": cost_rows},
        {"op": "write", "range": "'規章與FAQ'!A1", "data": rules_rows},
        {"op": "write", "range": "'本季Keeper總表'!A1", "data": cur_k_rows},
        {"op": "write", "range": "'歷屆Keeper檔案'!A1", "data": arch_k_rows},
    ]

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(ops, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"SEED_JSON_OK ops={len(ops)} rows={[len(o['data']) for o in ops]}")


if __name__ == "__main__":
    main()
