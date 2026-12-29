"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  CUSTOM_ROSTER_KEY,
  loadCustomRosterNames,
  saveCustomRosterNames,
  normalizePlayerMatchKey,
  stripNameSuffix,
  matchPlayersFromPool,
  aggregateRosterAvgStats,
} = require("../../docs/js/roster-utils.js");
const {
  MAX_SIDE_PLAYERS,
  encodeCompareHash,
  decodeCompareHash,
} = require("../../docs/js/share-codec.js");

function createMockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
  };
}

describe("docs/js/share-codec.js (XSS-safe compare URL hash)", () => {
  it("1. round-trips valid numeric player IDs and whitelisted punt cats", () => {
    const hash = encodeCompareHash({
      sideAIds: ["10094", "6022"],
      sideBIds: ["10285"],
      puntCats: ["to", "ftPct", "INVALID_CAT"],
    });
    assert.equal(hash, "#cmp=a:10094,6022|b:10285&p=to,ftPct");
    assert.deepEqual(decodeCompareHash(hash), {
      sideAIds: ["10094", "6022"],
      sideBIds: ["10285"],
      puntCats: ["to", "ftPct"],
    });
  });

  it("2. rejects XSS payloads, non-numeric IDs, empty/oversized hashes", () => {
    assert.equal(
      encodeCompareHash({ sideAIds: ["<script>alert(1)</script>", "../etc"], sideBIds: [] }),
      ""
    );
    assert.equal(decodeCompareHash("#cmp=a:<script>|b:abc&p=<svg>"), null);
    assert.equal(decodeCompareHash("#other=123"), null);
    assert.equal(decodeCompareHash(""), null);
    assert.equal(decodeCompareHash("#cmp=a:" + "1,".repeat(300)), null);
  });

  it("3. deduplicates and caps each side to MAX_SIDE_PLAYERS", () => {
    const ids = ["1", "2", "2", "3", "4", "5", "6", "7", "8"];
    const decoded = decodeCompareHash(encodeCompareHash({ sideAIds: ids, sideBIds: ["9"] }));
    assert.equal(decoded.sideAIds.length, MAX_SIDE_PLAYERS);
    assert.deepEqual(decoded.sideAIds, ["1", "2", "3", "4", "5", "6"]);
    assert.deepEqual(decoded.sideBIds, ["9"]);
  });
});

describe("docs/js/roster-utils.js (custom roster & fuzzy matching)", () => {
  const samplePool = [
    { yahooId: "5467", player: "Nikola Jokić", nbaTeam: "DEN", positions: "C", fgm: 10, fga: 16, ftm: 5, fta: 6, pts: 28, reb: 12, ast: 9 },
    { yahooId: "4612", player: "Stephen Curry", nbaTeam: "GSW", positions: "PG", fgm: 8, fga: 18, ftm: 4, fta: 4, pts: 25, reb: 4, ast: 6 },
    { yahooId: "6015", player: "Jaren Jackson Jr.", nbaTeam: "MEM", positions: "PF,C", fgm: 7, fga: 15, ftm: 4, fta: 5, pts: 21, reb: 6, ast: 2 },
  ];

  it("4. normalizes accents and suffixes during fuzzy match", () => {
    assert.equal(normalizePlayerMatchKey("Nikola Jokić"), "nikola jokic");
    assert.equal(stripNameSuffix("jaren jackson jr"), "jaren jackson");
    const res = matchPlayersFromPool(
      ["Nikola Jokic", "Jaren Jackson", "nikola jokic", "Unknown Ghost"],
      samplePool
    );
    assert.deepEqual(res.matched.map((p) => p.player), ["Nikola Jokić", "Jaren Jackson Jr."]);
    assert.deepEqual(res.unmatched, ["Unknown Ghost"]);
  });

  it("5. saves/loads deduplicated custom roster capped at 30 players", () => {
    const store = createMockStorage();
    const names = Array.from({ length: 35 }, (_, i) => `Player ${i + 1}`);
    names.push("player 1");
    const saved = saveCustomRosterNames(names, store);
    assert.equal(saved.length, 30);
    assert.deepEqual(loadCustomRosterNames(store).slice(0, 2), ["Player 1", "Player 2"]);
    assert.ok(store.getItem(CUSTOM_ROSTER_KEY));
  });

  it("6. aggregates exact volume-weighted FG% and FT%", () => {
    const stats = aggregateRosterAvgStats([
      { avg: { fgm: 1, fga: 10, ftm: 0, fta: 0, pts: 2 } },
      { avg: { fgm: 10, fga: 10, ftm: 4, fta: 5, pts: 24 } },
    ]);
    // Weighted FG% = 11 / 20 = 0.550 (NOT unweighted mean 0.55 vs skewed volumes)
    assert.equal(stats.fgPct, 0.55);
    assert.equal(stats.ftPct, 0.8);
    assert.equal(stats.pts, 26);
  });
});
