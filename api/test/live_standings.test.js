"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  computeLiveStandings,
  formatRankDeltaBadge,
  formatCutlineBadge,
  buildHeroLiveRankPill,
} = require("../../docs/js/live-standings");

describe("docs/js/live-standings.js (H2H Live & Projected Standings)", () => {
  const baseTeams = [
    { id: 1, name: "Leader", rank: 1, wins: 50, losses: 30, ties: 1, pct: 0.623, gb: 0 },
    { id: 2, name: "Contender", rank: 2, wins: 48, losses: 32, ties: 1, pct: 0.599, gb: 2.0 },
    { id: 3, name: "Safe6", rank: 3, wins: 42, losses: 38, ties: 1, pct: 0.525, gb: 8.0 },
    { id: 4, name: "BubbleOut", rank: 4, wins: 40, losses: 40, ties: 1, pct: 0.500, gb: 10.0 },
  ];

  it("1. H2H Each Category adds live scoreA/scoreB/ties and computes exact GB", () => {
    const res = computeLiveStandings({
      teams: baseTeams,
      liveMatchups: [
        { teamAId: 1, teamBId: 2, scoreA: 2, scoreB: 7, ties: 0 },
        { teamAId: 3, teamBId: 4, scoreA: 2, scoreB: 7, ties: 0 },
      ],
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: false, playoffTeams: 2 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "live",
    });
    assert.equal(res.effectiveMode, "live");
    assert.equal(res.liveAvailable, true);
    assert.equal(res.leader.teamId, 2);
    assert.equal(res.byTeamId["2"].wins, 55);
    assert.equal(res.byTeamId["2"].losses, 34);
    assert.equal(res.byTeamId["1"].wins, 52);
    assert.equal(res.byTeamId["1"].losses, 37);
    // Exact GB: ((55-52)+(37-34))/2 = 3.0
    assert.equal(res.byTeamId["1"].liveGb, 3.0);
  });

  it("2. Tracks rankDelta (+n/-n) and playoff cutline entered/dropped shifts", () => {
    const res = computeLiveStandings({
      teams: baseTeams,
      liveMatchups: [
        { teamAId: 1, teamBId: 3, scoreA: 8, scoreB: 1, ties: 0 },
        { teamAId: 2, teamBId: 4, scoreA: 1, scoreB: 8, ties: 0 },
      ],
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: false, playoffTeams: 3 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "live",
    });
    // Team 4 (48-41-1) leaps over Team 3 (43-46-1) into playoff top 3!
    assert.equal(res.byTeamId["4"].liveRank, 3);
    assert.equal(res.byTeamId["4"].rankDelta, 1);
    assert.equal(res.byTeamId["4"].cutlineShift, "entered");
    assert.equal(res.byTeamId["3"].liveRank, 4);
    assert.equal(res.byTeamId["3"].rankDelta, -1);
    assert.equal(res.byTeamId["3"].cutlineShift, "dropped");
    assert.ok(res.byTeamId["4"].cutlineGap > 0);
    assert.ok(res.byTeamId["3"].cutlineGap < 0);
    assert.equal(res.enteredTeams.length, 1);
    assert.equal(res.droppedTeams.length, 1);
  });

  it("3. H2H One Win adds strictly +1W / +1L / +1T per week", () => {
    const teams = [
      { id: 1, name: "A", rank: 1, wins: 6, losses: 3, ties: 0, gb: 0 },
      { id: 2, name: "B", rank: 2, wins: 5, losses: 4, ties: 0, gb: 1 },
    ];
    const res = computeLiveStandings({
      teams,
      liveMatchups: [{ teamAId: 1, teamBId: 2, scoreA: 2, scoreB: 7, ties: 0 }],
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: true, isPoints: false, playoffTeams: 1 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "live",
    });
    assert.equal(res.byTeamId["2"].wins, 6);
    assert.equal(res.byTeamId["2"].losses, 4);
    assert.equal(res.byTeamId["1"].wins, 6);
    assert.equal(res.byTeamId["1"].losses, 4);
  });

  it("4. H2H Points adds +1W/-1L and breaks ties using livePointsFor", () => {
    const teams = [
      { id: 1, name: "P1", rank: 1, wins: 5, losses: 4, ties: 0, pointsFor: 1000, gb: 0 },
      { id: 2, name: "P2", rank: 2, wins: 4, losses: 5, ties: 0, pointsFor: 980, gb: 1 },
    ];
    const res = computeLiveStandings({
      teams,
      liveMatchups: [{ teamAId: 1, teamBId: 2, scoreA: 100, scoreB: 150, ties: 0 }],
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: true, playoffTeams: 1 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "live",
    });
    // Both become 5-5; P2 has livePF 1130 vs P1 1100 -> P2 takes #1!
    assert.equal(res.byTeamId["2"].wins, 5);
    assert.equal(res.byTeamId["2"].livePointsFor, 1130);
    assert.equal(res.byTeamId["1"].livePointsFor, 1100);
    assert.equal(res.leader.teamId, 2);
  });

  it("5. High Score projected mode uses projectedByPair totals", () => {
    const teams = [
      { id: 1, name: "H1", rank: 1, wins: 5, losses: 4, ties: 0, pointsFor: 2000, gb: 0 },
      { id: 2, name: "H2", rank: 2, wins: 5, losses: 4, ties: 0, pointsFor: 1990, gb: 0 },
    ];
    const projMap = new Map([["1-2", { scoreA: 310.5, scoreB: 345.2, ties: 0 }]]);
    const res = computeLiveStandings({
      teams,
      liveMatchups: [{ teamAId: 1, teamBId: 2, scoreA: 120, scoreB: 110, ties: 0 }],
      projectedByPair: projMap,
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: true, isHighScore: true, playoffTeams: 1 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "projected",
    });
    assert.equal(res.effectiveMode, "projected");
    assert.equal(res.leader.teamId, 2);
    assert.equal(res.byTeamId["2"].weekSource, "projected");
    assert.equal(res.byTeamId["2"].livePointsFor, 2335.2);
  });

  it("6. Monday Rollover guard falls back to official when currentWeek <= completedWeeks", () => {
    const res = computeLiveStandings({
      teams: baseTeams,
      liveMatchups: [{ teamAId: 1, teamBId: 2, scoreA: 9, scoreB: 0, ties: 0 }],
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: false, playoffTeams: 2 },
      completedWeeks: 10,
      currentWeek: 10,
      mode: "live",
    });
    assert.equal(res.effectiveMode, "official");
    assert.equal(res.liveAvailable, false);
    assert.equal(res.byTeamId["1"].wins, 50);
  });

  it("7. Season-Long (Roto / Points Only) disables live standings cleanly", () => {
    const roto = computeLiveStandings({
      teams: baseTeams,
      liveMatchups: [{ teamAId: 1, teamBId: 2, scoreA: 9, scoreB: 0, ties: 0 }],
      rules: { isSeasonLong: true, isRoto: true, playoffTeams: 3 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "live",
    });
    assert.equal(roto.effectiveMode, "official");
    assert.equal(roto.liveAvailable, false);
  });

  it("8. Formatting helpers escape HTML and never emit '+-'", () => {
    const up = formatRankDeltaBadge(2);
    const dn = formatRankDeltaBadge(-3);
    assert.ok(up.includes("▲+2") && !up.includes("+-"));
    assert.ok(dn.includes("▼-3") && !dn.includes("+-"));
    assert.ok(formatCutlineBadge({ cutlineShift: "entered" }, 6).includes("搶進前 6"));
    assert.ok(formatCutlineBadge({ cutlineShift: "dropped" }, 6).includes("跌出前 6"));

    const pill = buildHeroLiveRankPill(
      { liveRank: 5, rankDelta: -2, cutlineGap: -1.5, cutlineShift: "dropped" },
      { liveRank: 4, weekSource: "projected" },
      { isSeasonLong: false, isPreDraft: false, playoffTeams: 6 }
    );
    assert.ok(pill.includes("即時 #5 (▼-2)"));
    assert.ok(pill.includes("預估 #4"));
    assert.ok(pill.includes("領先晉級線 -1.5 勝"));
    assert.ok(!pill.includes("+-"));

    const pillOut = buildHeroLiveRankPill(
      { liveRank: 8, rankDelta: 0, cutlineGap: -2.0, cutlineShift: "out" },
      null,
      { isSeasonLong: false, isPreDraft: false, playoffTeams: 6 }
    );
    assert.ok(pillOut.includes("距前 6 -2 勝"));

    // Explicit XSS escaping test
    const xssPill = buildHeroLiveRankPill(
      { liveRank: 1, rankDelta: 1, cutlineGap: 1, cutlineShift: "safe" },
      null,
      { isSeasonLong: false, isPreDraft: false, playoffTeams: "<script>alert(1)</script>" }
    );
    assert.ok(!xssPill.includes("<script>"));
    assert.equal(Object.getPrototypeOf(
      computeLiveStandings({ teams: baseTeams, liveMatchups: [], rules: {}, completedWeeks: 9, currentWeek: 10 }).byTeamId
    ), null);
  });

  it("9. Rejects mismatched m.week and already-rolled Each-Cat double-count", () => {
    const mismatch = computeLiveStandings({
      teams: baseTeams,
      liveMatchups: [{ week: 9, teamAId: 1, teamBId: 2, scoreA: 9, scoreB: 0, ties: 0 }],
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: false, catCount: 9, playoffTeams: 2 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "live",
    });
    assert.equal(mismatch.effectiveMode, "official");
    assert.equal(mismatch.liveAvailable, false);

    // baseTotal = 50+30+1 = 81; if currentWeek=9 and catCount=9 -> 9*9=81 -> looksAlreadyRolled!
    const rolled = computeLiveStandings({
      teams: baseTeams,
      liveMatchups: [{ week: 9, teamAId: 1, teamBId: 2, scoreA: 6, scoreB: 3, ties: 0 }],
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: false, catCount: 9, playoffTeams: 2 },
      completedWeeks: 8,
      currentWeek: 9,
      mode: "live",
    });
    assert.equal(rolled.effectiveMode, "official");
    assert.equal(rolled.liveAvailable, false);
  });

  it("10. Supports official mode keeping liveAvailable=true, projected->live fallback, and negative Points scores", () => {
    const offRes = computeLiveStandings({
      teams: baseTeams,
      liveMatchups: [{ week: 10, teamAId: 1, teamBId: 2, scoreA: 5, scoreB: 4, ties: 0 }],
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: false, catCount: 9, playoffTeams: 2 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "official",
    });
    assert.equal(offRes.effectiveMode, "official");
    assert.equal(offRes.liveAvailable, true);

    const fbProj = computeLiveStandings({
      teams: baseTeams,
      liveMatchups: [{ week: 10, teamAId: 1, teamBId: 2, scoreA: 5, scoreB: 4, ties: 0 }],
      projectedByPair: new Map(),
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: false, catCount: 9, playoffTeams: 2 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "projected",
    });
    assert.equal(fbProj.effectiveMode, "live");

    const negPts = computeLiveStandings({
      teams: [
        { id: 1, name: "A", rank: 1, wins: 5, losses: 4, ties: 0, pointsFor: 100, gb: 0 },
        { id: 2, name: "B", rank: 2, wins: 5, losses: 4, ties: 0, pointsFor: 100, gb: 0 },
      ],
      liveMatchups: [{ week: 10, teamAId: 1, teamBId: 2, scoreA: -2.5, scoreB: 0, ties: 0 }],
      rules: { isSeasonLong: false, isPreDraft: false, isOneWin: false, isPoints: true, playoffTeams: 1 },
      completedWeeks: 9,
      currentWeek: 10,
      mode: "live",
    });
    assert.equal(negPts.effectiveMode, "live");
    assert.equal(negPts.leader.teamId, 2);
  });
});
