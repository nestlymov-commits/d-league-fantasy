"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  LEAGUE_META_TRUST_MS,
  resolveTrustedLeagueMeta,
  shouldPersistWeekMatchups,
} = require("../weekCachePolicy");

const sampleCompleted = [
  {
    week: 9,
    teamAId: 1,
    teamBId: 2,
    scoreA: 5,
    scoreB: 4,
    ties: 0,
    statsA: { pts: 500 },
    statsB: { pts: 480 },
  },
];

describe("weekCachePolicy (fail-closed historical week caching)", () => {
  it("1. cold start with unknown leagueCurWeek (null/undefined) never persists long", () => {
    assert.equal(
      shouldPersistWeekMatchups({ week: 9, leagueCurWeek: null, matchups: sampleCompleted }),
      false
    );
    assert.equal(
      shouldPersistWeekMatchups({ week: 9, leagueCurWeek: undefined, matchups: sampleCompleted }),
      false
    );
  });

  it("2. ongoing week (week === leagueCurWeek) never persists long", () => {
    assert.equal(
      shouldPersistWeekMatchups({ week: 10, leagueCurWeek: 10, matchups: sampleCompleted }),
      false
    );
  });

  it("3. future week (week > leagueCurWeek) never persists long", () => {
    assert.equal(
      shouldPersistWeekMatchups({ week: 11, leagueCurWeek: 10, matchups: sampleCompleted }),
      false
    );
  });

  it("4. week 1 when leagueCurWeek is 1 never persists long", () => {
    assert.equal(
      shouldPersistWeekMatchups({ week: 1, leagueCurWeek: 1, matchups: sampleCompleted }),
      false
    );
  });

  it("5. completed historical week (week < leagueCurWeek) with box score or score persists long", () => {
    assert.equal(
      shouldPersistWeekMatchups({ week: 9, leagueCurWeek: 10, matchups: sampleCompleted }),
      true
    );
    assert.equal(
      shouldPersistWeekMatchups({
        week: 8,
        leagueCurWeek: 10,
        matchups: [{ week: 8, teamAId: 1, teamBId: 2, scoreA: 6, scoreB: 3, statsA: null }],
      }),
      true
    );
  });

  it("6. empty matchups or empty placeholder boxes never persist long", () => {
    assert.equal(
      shouldPersistWeekMatchups({ week: 9, leagueCurWeek: 10, matchups: [] }),
      false
    );
    assert.equal(
      shouldPersistWeekMatchups({
        week: 9,
        leagueCurWeek: 10,
        matchups: [{ week: 9, teamAId: 1, teamBId: 2, scoreA: 0, scoreB: 0, statsA: null }],
      }),
      false
    );
  });

  it("7. resolveTrustedLeagueMeta enforces 24h trust window and validates fetchedAt/currentWeek", () => {
    const now = 1_800_000_000_000;
    const settings = { numTeams: 12, categories: ["PTS"] };

    // Fresh (5 min ago)
    const fresh = resolveTrustedLeagueMeta(
      { fetchedAt: now - 5 * 60 * 1000, data: { meta: { currentWeek: 10 }, settings } },
      now
    );
    assert.deepEqual(fresh, { settings, currentWeek: 10 });

    // Stale (> 24h ago)
    const stale = resolveTrustedLeagueMeta(
      { fetchedAt: now - LEAGUE_META_TRUST_MS - 1000, data: { meta: { currentWeek: 10 }, settings } },
      now
    );
    assert.deepEqual(stale, { settings: null, currentWeek: null });

    // Missing/invalid fetchedAt or entry
    assert.deepEqual(resolveTrustedLeagueMeta(null, now), { settings: null, currentWeek: null });
    assert.deepEqual(
      resolveTrustedLeagueMeta({ fetchedAt: 0, data: { meta: { currentWeek: 10 }, settings } }, now),
      { settings: null, currentWeek: null }
    );
    assert.deepEqual(
      resolveTrustedLeagueMeta({ fetchedAt: "bad", data: { meta: { currentWeek: 10 }, settings } }, now),
      { settings: null, currentWeek: null }
    );
    assert.deepEqual(
      resolveTrustedLeagueMeta({ fetchedAt: now - 1000, data: { meta: { currentWeek: 0 }, settings } }, now),
      { settings, currentWeek: null }
    );
  });
});
