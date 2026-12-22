"""Audit data/league-data.json, player-stats.json, fa-pool.json, and nba-news.json for anomalies."""
from pathlib import Path
import json

DATA = Path(__file__).resolve().parent.parent / "data"
d = json.loads((DATA / "league-data.json").read_text(encoding="utf-8"))
ps = json.loads((DATA / "player-stats.json").read_text(encoding="utf-8"))
fa = json.loads((DATA / "fa-pool.json").read_text(encoding="utf-8"))
nw = json.loads((DATA / "nba-news.json").read_text(encoding="utf-8"))

print("=== META ===")
for k, v in d["meta"].items():
    print(f"  {k}: {v}")

print("\n=== TEAMS (12) ===")
for t in d["teams"]:
    s = t["stats"]
    print(f"  #{t['rank']:2} id={t['id']:2} {t['name']:<12} {t['wins']}-{t['losses']}-{t['ties']} moves={t['moves']:2} roster={len(t['roster']):2} pts={s['pts']} fg={s['fgPct']} ft={s['ftPct']}")

print("\n=== ROSTER ANOMALIES ===")
bad_names = []
null_ranks = []
weird_stats = []
for tid, plist in ps.items():
    for p in plist:
        nm = p["player"]
        if any(ord(c) > 0xE000 for c in nm) or "Note" in nm or "Video" in nm or nm.endswith((" O", " Q", " P", " D", " OFS")) or len(nm) > 35:
            bad_names.append((tid, nm, p["status"]))
        if p.get("rank") is None:
            null_ranks.append((tid, nm))
        if p.get("pts") is not None and (p["pts"] > 50 or (p.get("fgPct") or 0) > 1.0 or (p.get("ftPct") or 0) > 1.0):
            weird_stats.append((tid, nm, p["pts"], p["fgPct"], p["ftPct"]))

print("  bad_names:", len(bad_names), bad_names[:15])
print("  null_ranks:", len(null_ranks), null_ranks[:15])
print("  weird_stats:", len(weird_stats), weird_stats[:15])
print("  sample Team 1 (first 4):")
for p in ps["1"][:4]:
    print("   ", p["slot"], "|", p["player"], "| st=", p["status"], "| rk=", p["rank"], "pre=", p["preRank"], "| pts=", p["pts"], "fg=", p["fgPct"], f"({p['fgm']}/{p['fga']})")

print("\n=== KEEPER MATCH CHECK ===")
for t in d["teams"]:
    rnames = {p["player"] for p in t["roster"]}
    for k in t["keepers"]:
        if k["player"] not in rnames:
            print(f"  [KEEPER NOT FOUND IN ROSTER] {t['name']} -> {k['player']}")
        elif k.get("currentRank") is None:
            print(f"  [KEEPER NULL RANK] {t['name']} -> {k['player']}")

print("\n=== FA POOL CHECK ===")
print("  count:", len(fa["players"]), "updatedAt:", fa["updatedAt"])
fa_bad = [
    p for p in fa["players"]
    if any(ord(c) > 0xE000 for c in p["player"])
    or "Note" in p["player"]
    or "Video" in p["player"]
    or p.get("pts") is None
    or (p.get("fgPct") or 0) > 1
    or p.get("rank") is None
]
print("  fa_bad:", len(fa_bad), [(p["player"], p["status"], p["availability"], p["rank"], p["pts"], p["fgPct"]) for p in fa_bad[:10]])
print("  sample FA (first 5):")
for p in fa["players"][:5]:
    print("   ", p["player"], "| st=", p["status"], "| avail=", p["availability"], "| rk=", p["rank"], "| ros=", p["pctRos"], "| pts=", p["pts"], "fg=", p["fgPct"])

print("\n=== NEWS CHECK ===")
print(f"  total={nw['totalItems']} rostered_hits={nw['rosteredHits']} fa_hits={nw['faHits']} updated={nw['updatedAt']}")

# Strict sanity checks (used by GitHub Actions as data quality gate)
if "--strict" in __import__("sys").argv:
    assert len(d["teams"]) == 12, "Expected 12 teams"
    assert len(bad_names) == 0, f"Bad player names detected: {bad_names[:5]}"
    assert len(weird_stats) == 0, f"Weird roster stats detected: {weird_stats[:5]}"
    assert len(fa_bad) == 0, f"Bad FA pool entries detected: {fa_bad[:5]}"
    all_pts = [p["pts"] for pl in ps.values() for p in pl if p.get("pts") is not None]
    assert sum(all_pts) / max(1, len(all_pts)) > 11.0, "Average roster PTS suspiciously low (possible column shift)"
    for t in d["teams"]:
        rnames = {p["player"] for p in t["roster"]}
        for k in t["keepers"]:
            assert k["player"] in rnames, f"Keeper {k['player']} missing from {t['name']} roster"
    print("\nSTRICT_AUDIT_PASSED")
