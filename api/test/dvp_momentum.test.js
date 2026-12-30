const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseMpgMinutes,
  resolvePrimaryPosition,
  getPlayerDvPBadge,
  calcPer36Stats,
  formatMomentumBadge,
  sortDvpTeams,
} = require("../../docs/js/dvp-momentum.js");

test("docs/js/dvp-momentum.js (DvP, Per-36 & Momentum helpers)", async (t) => {
  await t.test("1. parseMpgMinutes & resolvePrimaryPosition handle mm:ss, numeric, and multi-pos", () => {
    assert.ok(Math.abs(parseMpgMinutes("30:00") - 30.0) < 1e-6);
    assert.ok(Math.abs(parseMpgMinutes("24:30") - 24.5) < 1e-6);
    assert.equal(parseMpgMinutes("-"), null);
    assert.equal(resolvePrimaryPosition("SG,SF"), "SG");
    assert.equal(resolvePrimaryPosition("G"), "PG");
    assert.equal(resolvePrimaryPosition("F"), "SF");
    assert.equal(resolvePrimaryPosition(""), null);
  });

  await t.test("2. getPlayerDvPBadge classifies hard (#1-6), soft (#25-30), and neutral tiers", () => {
    const dvp = {
      teams: {
        BOS: { overallRank: 2, positions: { PG: { rank: 1, pts: 18.2, reb: 4.1, ast: 6.0, tpm: 2.1, fgPct: 0.43 } } },
        LAL: { overallRank: 29, positions: { PG: { rank: 30, pts: 26.4, reb: 5.5, ast: 8.8, tpm: 3.4, fgPct: 0.49 } } },
        MIA: { overallRank: 15, positions: { PG: { rank: 15, pts: 22.0, reb: 4.5, ast: 7.0, tpm: 2.6, fgPct: 0.46 } } },
      },
    };
    const hard = getPlayerDvPBadge(dvp, "BOS", "PG,SG");
    assert.equal(hard.tier, "hard");
    assert.equal(hard.rank, 1);
    assert.match(hard.label, /硬仗 #1/);

    const soft = getPlayerDvPBadge(dvp, "lal", "PG");
    assert.equal(soft.tier, "soft");
    assert.equal(soft.rank, 30);
    assert.match(soft.label, /軟防 #30/);

    const neutral = getPlayerDvPBadge(dvp, "MIA", "PG");
    assert.equal(neutral.tier, "neutral");
    assert.equal(getPlayerDvPBadge(dvp, "UNKNOWN", "PG"), null);
  });

  await t.test("3. calcPer36Stats scales accurately and guards MPG < 10 against micro-sample explosion", () => {
    assert.equal(calcPer36Stats({ mpg: "8:30", pts: 6.0 }), null);
    assert.equal(calcPer36Stats({ mpg: 0, pts: 0 }), null);

    const res = calcPer36Stats({
      mpg: "18:00",
      pts: 12.0,
      tpm: 1.5,
      reb: 4.0,
      ast: 3.0,
      st: 1.0,
      blk: 0.5,
      to: 1.5,
      fgPct: 0.5,
      ftPct: 0.85,
    });
    assert.ok(res);
    assert.equal(res.mpg, 18);
    assert.equal(res.pts, 24);
    assert.equal(res.tpm, 3);
    assert.equal(res.reb, 8);
    assert.equal(res.ast, 6);
    assert.equal(res.st, 2);
    assert.equal(res.blk, 1);
    assert.equal(res.to, 3);
    assert.equal(res.fgPct, 0.5);
  });

  await t.test("4. formatMomentumBadge & sortDvpTeams return expected labels and order", () => {
    const surge = formatMomentumBadge({ momentum: { roleTrend: "surge", mpgSlope7: 4.2, usgDelta7: 0.09, fgaPerMin: 0.62 } });
    assert.equal(surge.trend, "surge");
    assert.match(surge.text, /角色暴衝 \+4\.2m/);
    assert.equal(formatMomentumBadge({ momentum: { roleTrend: "steady" } }), null);

    const dvp = {
      teams: {
        BOS: { overallRank: 1, positions: { C: { rank: 2 } } },
        WAS: { overallRank: 30, positions: { C: { rank: 29 } } },
      },
    };
    const softFirst = sortDvpTeams(dvp, "C", "desc");
    assert.deepEqual(softFirst.map((x) => x.team), ["WAS", "BOS"]);
    const hardFirst = sortDvpTeams(dvp, "C", "asc");
    assert.deepEqual(hardFirst.map((x) => x.team), ["BOS", "WAS"]);
  });

  await t.test("5. api/server.js ALLOWED_DATA_FILES whitelists every file in docs/data/ (incl. nba-dvp)", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const serverSrc = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
    const match = serverSrc.match(/const\s+ALLOWED_DATA_FILES\s*=\s*new\s+Set\(\[([\s\S]*?)\]\);/);
    assert.ok(match, "ALLOWED_DATA_FILES Set not found in api/server.js");
    const allowed = new Set([...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]));
    const docsDataFiles = fs
      .readdirSync(path.join(__dirname, "..", "..", "docs", "data"))
      .filter((f) => /\.(?:json|js)$/i.test(f));
    assert.ok(docsDataFiles.includes("nba-dvp.json"), "docs/data/nba-dvp.json must exist");
    assert.ok(docsDataFiles.includes("nba-dvp.js"), "docs/data/nba-dvp.js must exist");
    for (const file of docsDataFiles) {
      assert.ok(allowed.has(file), `api/server.js ALLOWED_DATA_FILES missing ${file}`);
    }
  });
});
