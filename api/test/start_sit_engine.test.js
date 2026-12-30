const test = require("node:test");
const assert = require("node:assert/strict");
const {
  classifyInjuryStatus,
  getTodayB2bMap,
  buildProjectedLineups,
  buildStartSitDecisions,
} = require("../../docs/js/start-sit-engine.js");

test("docs/js/start-sit-engine.js (B2B, Projected Lineups & Start/Sit)", async (t) => {
  await t.test("1. classifyInjuryStatus & getTodayB2bMap detect leg2, leg1, and none accurately", () => {
    assert.equal(classifyInjuryStatus("Out").isOut, true);
    assert.equal(classifyInjuryStatus("Q").isQuestionable, true);
    assert.equal(classifyInjuryStatus("").isOut, false);

    const scheduleData = {
      currentWeekGrid: {
        days: [
          { isToday: false },
          { isToday: true },
          { isToday: false },
        ],
        teams: [
          { team: "BOS", days: ["@NYK", "vs CLE", ""] },      // leg2
          { team: "LAL", days: ["", "vs GSW", "@SAC"] },     // leg1
          { team: "SAS", days: ["", "vs OKC", ""] },         // none
          { team: "MIA", days: ["@ORL", "", "vs PHI"] },     // not playing today
        ],
      },
    };
    const b2b = getTodayB2bMap(scheduleData);
    assert.equal(b2b.BOS, "leg2");
    assert.equal(b2b.LAL, "leg1");
    assert.equal(b2b.SAS, "none");
    assert.equal(b2b.MIA, undefined);
  });

  await t.test("2. buildProjectedLineups skips Out players, promotes backups, and deduplicates", () => {
    const pregameData = {
      games: [{ away: "BOS", home: "LAL", tipoffTst: "12/30 11:00", state: "pre" }],
      injuries: [
        { player: "Jrue Holiday", status: "Out" },
        { player: "Anthony Davis", status: "Q" },
      ],
      depthCharts: {
        BOS: {
          PG: ["Jrue Holiday", "Payton Pritchard"],
          SG: ["Derrick White", "Payton Pritchard"],
          SF: ["Jaylen Brown"],
          PF: ["Jayson Tatum"],
          C: ["Kristaps Porzingis"],
        },
        LAL: {
          PG: ["D'Angelo Russell"],
          SG: ["Austin Reaves"],
          SF: ["Rui Hachimura"],
          PF: ["LeBron James"],
          C: ["Anthony Davis"],
        },
      },
    };
    const games = buildProjectedLineups(pregameData);
    assert.equal(games.length, 1);
    assert.equal(games[0].awayLineup[0].player, "Payton Pritchard");
    assert.equal(games[0].awayLineup[0].promoted, true);
    assert.equal(games[0].awayLineup[1].player, "Derrick White");
    assert.equal(games[0].homeLineup[4].player, "Anthony Davis");
    assert.equal(games[0].homeLineup[4].questionable, true);
  });

  await t.test("3. buildStartSitDecisions ranks active players by matchup/B2B/momentum and separates injured", () => {
    const res = buildStartSitDecisions({
      roster: [
        { player: "Player Soft", yahooId: "1", nbaTeam: "SAS", positions: "PG", status: "", avg: { pts: 20, reb: 5, ast: 6, tpm: 2, st: 1, blk: 0.5, to: 2 } },
        { player: "Player B2BQ", yahooId: "2", nbaTeam: "BOS", positions: "C", status: "Q", avg: { pts: 20, reb: 5, ast: 6, tpm: 2, st: 1, blk: 0.5, to: 2 } },
        { player: "Player Out", yahooId: "3", nbaTeam: "LAL", positions: "PF", status: "Out", avg: { pts: 25, reb: 8, ast: 4, tpm: 1, st: 1, blk: 1, to: 2 } },
      ],
      playingSet: new Set(["SAS", "BOS", "LAL"]),
      oppMap: { SAS: "LAL", BOS: "MIA", LAL: "SAS" },
      b2bMap: { SAS: "none", BOS: "leg2", LAL: "leg1" },
      dvpData: {
        teams: {
          LAL: { positions: { PG: { rank: 30, pts: 26, reb: 5, ast: 8, tpm: 3, fgPct: 0.49 } } },
          MIA: { positions: { C: { rank: 2, pts: 18, reb: 9, ast: 2, tpm: 1, fgPct: 0.44 } } },
        },
      },
      teamGameEnv: { SAS: { paceTier: "high", overUnder: 238.5 } },
      analyticsByKey: {
        "1": { zTotal: 4.5, momentum: { roleTrend: "surge" }, z: { ast: 1.2 } },
        "2": { zTotal: 4.5, momentum: { roleTrend: "steady" }, z: {} },
      },
      needCats: ["ast"],
      starterLimit: 1,
    });

    assert.equal(res.length, 3);
    assert.equal(res[0].player, "Player Soft");
    assert.equal(res[0].tier, "START");
    assert.ok(res[0].score > res[1].score);
    assert.equal(res[1].player, "Player B2BQ");
    assert.equal(res[1].tier, "FLEX");
    assert.equal(res[2].player, "Player Out");
    assert.equal(res[2].tier, "SIT_INJ");
  });
});
