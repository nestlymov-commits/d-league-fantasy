"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  LeagueError,
  normalizeRosterSlot,
  loadHtmlSafe,
  parseSettingsHtml,
  parseHomeHtml,
  parseHeadToHeadTable,
  parseRosterHtml,
  parseFaPageHtml,
  parseMatchupBoxscoreHtml,
  parseScoreboardPairings,
  parseTransactionsHtml,
  computeSeasonDerived,
} = require("../yahooParser");

function buildSettingsHtml(leagueName, rows) {
  const trHtml = rows.map(([k, v]) => `<tr><td>${k}:</td><td>${v}</td></tr>`).join("\n");
  return `<!doctype html><html><head><title>${leagueName} | Settings</title></head><body><h1>${leagueName}</h1><table>${trHtml}</table></body></html>`;
}

function buildHomeStandingsTable(leagueId, headers, rows, extraLinks = "") {
  const ths = headers.map((h) => `<th>${h}</th>`).join("");
  const trs = rows
    .map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`)
    .join("\n");
  return `<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>${extraLinks}`;
}

describe("Yahoo Multi-League HTML Contract Matrix (12 Official Scenarios)", () => {
  it("1. H2H Each Cat (9-Cat standard league: settings, standings, h2h stats, matchup, FA, tx)", () => {
    const settingsHtml = buildSettingsHtml("Classic 9-Cat League", [
      ["Scoring Type", "Head-to-Head"],
      ["Scoring Categories", "Field Goal Percentage (FG%), Free Throw Percentage (FT%), 3-point Shots Made (3PTM), Points Scored (PTS), Total Rebounds (REB), Assists (AST), Steals (ST), Blocked Shots (BLK), Turnovers (TO)"],
      ["Roster Positions", "PG, SG, G, SF, PF, F, C, C, Util, Util, BN, BN, BN, IL, IL"],
      ["Max Acquisitions per Week", "4"],
      ["Weekly Deadline", "Daily - Today"],
      ["Playoffs", "6 teams - Weeks 21, 22, and 23 (ends April 11)"],
      ["Max Teams", "12"],
    ]);
    const settings = parseSettingsHtml(settingsHtml, "1116", "2026-27");
    assert.equal(settings.scoringFormat, "h2h_cat");
    assert.equal(settings.isPoints, false);
    assert.equal(settings.isRoto, false);
    assert.equal(settings.isHighScore, false);
    assert.equal(settings.isSeasonLong, false);
    assert.equal(settings.isWeeklyLock, false);
    assert.equal(settings.categories.length, 9);
    assert.deepEqual(settings.playoffWeeks, [21, 22, 23]);
    assert.equal(settings.maxAcquisitionsPerWeek, 4);

    const homeHtml = `<html><head><title>Classic 9-Cat League</title></head><body><h1>Classic 9-Cat League</h1>` +
      buildHomeStandingsTable(
        "1116",
        ["Rank", "Team", "W-L-T", "Pct", "GB", "Last Week", "Moves"],
        [
          ["1", `<a href="/nba/1116/1">Alpha Squad</a>`, "48-24-0", ".667", "-", "6-3-0", "14"],
          ["2", `<a href="/nba/1116/2">Beta Ballers</a>`, "44-28-0", ".611", "4.0", "5-4-0", "19"],
          ["3", `<a href="/nba/1116/3">Gamma Crew</a>`, "36-36-0", ".500", "12.0", "4-5-0", "11"],
          ["4", `<a href="/nba/1116/4">Delta Five</a>`, "16-56-0", ".222", "32.0", "3-6-0", "8"],
        ],
        `<a href="/nba/1116/matchup?week=9&mid1=1&mid2=2">Live Matchup</a>`
      ) +
      `</body></html>`;
    const home = parseHomeHtml(homeHtml, "1116", settings);
    assert.equal(home.teams.length, 4);
    assert.equal(home.currentWeek, 9);
    assert.equal(home.activePairings.length, 1);
    assert.equal(home.teams[0].wins, 48);

    const h2hStatsHtml = `<table><tr><th>Team</th><th>FGM/A*</th><th>FG%</th><th>FTM/A*</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th></tr>` +
      `<tr><td><a href="/nba/1116/1">Alpha</a></td><td>100/200</td><td>.500</td><td>50/60</td><td>.833</td><td>30</td><td>280</td><td>100</td><td>60</td><td>20</td><td>15</td><td>30</td></tr>` +
      `<tr><td><a href="/nba/1116/2">Beta</a></td><td>90/180</td><td>.500</td><td>40/50</td><td>.800</td><td>25</td><td>245</td><td>95</td><td>55</td><td>18</td><td>12</td><td>32</td></tr></table>`;
    const h2hParsed = parseHeadToHeadTable(h2hStatsHtml, "1116", false);
    assert.equal(h2hParsed.data[1].fgm, 100);
    assert.equal(h2hParsed.data[1].fga, 200);
    assert.equal(h2hParsed.data[1].pts, 280);

    const matchupHtml = `<html><body><div>15/30 (12 Rem) vs 14/30 (10 Rem)</div>` +
      `<table><tr><th>Team</th><th>FGM/A*</th><th>FG%</th><th>FTM/A*</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th></tr>` +
      `<tr><td>Alpha</td><td>50/101</td><td>.495</td><td>25/30</td><td>.833</td><td>15</td><td>140</td><td>50</td><td>30</td><td>10</td><td>7</td><td>14</td></tr>` +
      `<tr><td>Beta</td><td>49/99</td><td>.495</td><td>20/25</td><td>.800</td><td>12</td><td>128</td><td>48</td><td>25</td><td>11</td><td>6</td><td>16</td></tr></table></body></html>`;
    const box = parseMatchupBoxscoreHtml(matchupHtml, { week: 9, teamAId: 1, teamBId: 2 }, settings.categories, false);
    assert.equal(box.gamesRemA, 12);
    assert.equal(box.gamesRemB, 10);
    // Exact FGM/FGA check: 50/101 = 0.4950495 > 49/99 = 0.4949495 even though both display .495
    assert.equal(box.scoreA + box.scoreB + box.ties, 9);
    assert.equal(box.scoreA, 8);
    assert.equal(box.scoreB, 1);

    const faHtml = `<table><tr><th>Players</th><th>Roster Status</th><th>Current</th><th>%Ros</th><th>FGM/A</th><th>FG%</th><th>FTM/A</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th></tr>` +
      `<tr><td><a href="https://sports.yahoo.com/nba/players/7001">Malik Monk</a> SAC - PG,SG</td><td>FA</td><td>98</td><td>45%</td><td>5.2/11.5</td><td>.452</td><td>2.1/2.5</td><td>.840</td><td>2.2</td><td>14.7</td><td>3.4</td><td>5.1</td><td>0.9</td><td>0.4</td><td>2.1</td></tr>` +
      `<tr><td><a href="https://sports.yahoo.com/nba/players/7002">Josh Hart</a> NYK - SG,SF</td><td>W (Dec 28)</td><td>76</td><td>68%</td><td>4.8/9.2</td><td>.522</td><td>2.4/3.1</td><td>.774</td><td>1.1</td><td>13.1</td><td>8.8</td><td>5.2</td><td>1.4</td><td>0.3</td><td>1.8</td></tr>` +
      `<tr><td><a href="https://sports.yahoo.com/nba/players/7003">Alex Caruso</a> OKC - PG,SG</td><td>FA</td><td>110</td><td>32%</td><td>3.1/6.8</td><td>.456</td><td>1.2/1.5</td><td>.800</td><td>1.3</td><td>8.7</td><td>3.2</td><td>2.9</td><td>1.8</td><td>0.5</td><td>1.0</td></tr>` +
      `<tr><td><a href="https://sports.yahoo.com/nba/players/7004">Naz Reid</a> MIN - PF,C</td><td>FA</td><td>85</td><td>62%</td><td>5.4/11.2</td><td>.482</td><td>1.5/1.9</td><td>.789</td><td>2.1</td><td>14.4</td><td>5.9</td><td>1.7</td><td>0.7</td><td>0.9</td><td>1.3</td></tr></table>`;
    const fa = parseFaPageHtml(faHtml);
    assert.equal(fa.length, 4);
    assert.equal(fa[0].player, "Malik Monk");
    assert.equal(fa[0].yahooId, "7001");

    const txHtml = `<table><tbody><tr><td><div>Added <a href="https://sports.yahoo.com/nba/players/7001">Malik Monk</a> (SAC - PG,SG) from FA</div><div>Dropped <a href="https://sports.yahoo.com/nba/players/7099">Sample Bench</a> (BKN - SF) to Waivers</div></td><td><a href="/nba/1116/1">Alpha Squad</a></td><td>Dec 26, 2:15 pm</td></tr></tbody></table>`;
    const txs = parseTransactionsHtml(txHtml, "1116", home.teams);
    assert.equal(txs.length, 1);
    assert.equal(txs[0].type, "add_drop");
    assert.equal(txs[0].moves.length, 2);
  });

  it("2. H2H Each Cat (11-Cat with DD, TD, A/TO, 3PT%, OREB)", () => {
    const html = buildSettingsHtml("Deep 11-Cat League", [
      ["Scoring Type", "Head-to-Head"],
      ["Scoring Categories", "FG%, FT%, 3PTM, 3-Point Percentage (3PT%), PTS, Offensive Rebounds (OREB), REB, AST, Assist/Turnover Ratio (A/TO), Double-Doubles (DD), Triple-Doubles (TD)"],
      ["Max Acquisitions per Week", "5"],
    ]);
    const settings = parseSettingsHtml(html, "20001", "2026-27");
    assert.equal(settings.scoringFormat, "h2h_cat");
    assert.equal(settings.categories.length, 11);
    assert.ok(settings.categories.includes("DD"));
    assert.ok(settings.categories.includes("TD"));
    assert.ok(settings.categories.includes("A/TO"));
    assert.ok(settings.categories.includes("3PT%"));
    assert.ok(settings.categories.includes("OREB"));

    const h2hHtml = `<table><tr><th>Team</th><th>FG%</th><th>FT%</th><th>3PTM</th><th>3PT%</th><th>PTS</th><th>OREB</th><th>REB</th><th>AST</th><th>A/TO</th><th>DD</th><th>TD</th></tr>` +
      `<tr><td><a href="/nba/20001/1">T1</a></td><td>.488</td><td>.812</td><td>40</td><td>.391</td><td>320</td><td>24</td><td>110</td><td>80</td><td>2.45</td><td>5</td><td>1</td></tr>` +
      `<tr><td><a href="/nba/20001/2">T2</a></td><td>.465</td><td>.790</td><td>32</td><td>.352</td><td>290</td><td>18</td><td>98</td><td>72</td><td>1.95</td><td>3</td><td>0</td></tr></table>`;
    const parsed = parseHeadToHeadTable(h2hHtml, "20001", false);
    assert.equal(parsed.data[1].ato, 2.45);
    assert.equal(parsed.data[1].dd, 5);
    assert.equal(parsed.data[1].td, 1);
  });

  it("3. H2H One Win with 2-part W-L standings (8-2 without ties)", () => {
    const settings = parseSettingsHtml(
      buildSettingsHtml("One Win League", [
        ["Scoring Type", "Head-to-Head - One Win"],
        ["Scoring Categories", "FG%, FT%, 3PTM, PTS, REB, AST, ST, BLK"],
      ]),
      "20002",
      "2026-27"
    );
    assert.equal(settings.scoringFormat, "h2h_one_win");
    assert.equal(settings.isOneWin, true);
    assert.equal(settings.isSeasonLong, false);

    const home = parseHomeHtml(
      `<html><head><title>One Win League</title></head><body>` +
        buildHomeStandingsTable(
          "20002",
          ["Rank", "Team", "W-L", "GB", "Moves"],
          [
            ["1", `<a href="/nba/20002/1">Team One</a>`, "8-2", "-", "12"],
            ["2", `<a href="/nba/20002/2">Team Two</a>`, "6-4", "2.0", "10"],
            ["3", `<a href="/nba/20002/3">Team Three</a>`, "4-6", "4.0", "7"],
            ["4", `<a href="/nba/20002/4">Team Four</a>`, "2-8", "6.0", "5"],
          ]
        ) +
        `</body></html>`,
      "20002",
      settings
    );
    assert.equal(home.teams.length, 4);
    assert.equal(home.teams[0].wins, 8);
    assert.equal(home.teams[0].losses, 2);
    assert.equal(home.teams[0].ties, 0);
    assert.equal(home.teams[0].pct, 0.8);
  });

  it("4. H2H Points (custom negative weights, FAN PTS header, noisy matchup DOM, PF-based power rank)", () => {
    const settings = parseSettingsHtml(
      buildSettingsHtml("Custom H2H Points", [
        ["Scoring Type", "Head-to-Head - Points"],
        ["Field Goals Attempted (FGA)", "-0.5"],
        ["Points Scored (PTS)", "1.0"],
        ["Total Rebounds (REB)", "1.2"],
        ["Assists (AST)", "1.5"],
        ["Steals (ST)", "3.0"],
        ["Blocked Shots (BLK)", "3.0"],
        ["Turnovers (TO)", "-1.5"],
        ["Max Acquisitions per Week", "5"],
      ]),
      "20003",
      "2026-27"
    );
    assert.equal(settings.scoringFormat, "h2h_points");
    assert.equal(settings.isPoints, true);
    assert.equal(settings.isPointsOnly, false);
    assert.equal(settings.pointWeights.fga, -0.5);
    assert.equal(settings.pointWeights.to, -1.5);

    // Compact roster table with FAN PTS column
    const rosterHtml = `<table><tr><th>Pos</th><th>Players</th><th>Fan Pts</th><th>PTS</th><th>REB</th><th>AST</th></tr>` +
      `<tr><td>PG</td><td><a href="https://sports.yahoo.com/nba/players/6001">Shai Gilgeous-Alexander</a> OKC - PG</td><td>54.2</td><td>31.2</td><td>5.5</td><td>6.4</td></tr>` +
      `<tr><td>SG</td><td><a href="https://sports.yahoo.com/nba/players/6002">Anthony Edwards</a> MIN - PG,SG</td><td>44.8</td><td>26.1</td><td>5.9</td><td>4.7</td></tr>` +
      `<tr><td>BN</td><td><a href="https://sports.yahoo.com/nba/players/6003">Coby White</a> CHI - PG,SG</td><td>31.5</td><td>19.1</td><td>4.2</td><td>5.0</td></tr></table>`;
    const roster = parseRosterHtml(rosterHtml);
    assert.equal(roster.length, 3);
    assert.equal(roster[0].avg.fpts, 54.2);

    // Matchup page with noisy rank/week numbers alongside scoreboard table
    const matchupHtml = `<html><body>` +
      `<div class="Fz-xxxl">#1</div><div class="Fz-xxxl">Week 10</div><div>10/18 (6 Rem) vs 11/18 (5 Rem)</div>` +
      `<table><tr><td><a href="/nba/20003/1">Team A</a></td><td>512.50</td></tr>` +
      `<tr><td><a href="/nba/20003/2">Team B</a></td><td>488.25</td></tr></table>` +
      `</body></html>`;
    const box = parseMatchupBoxscoreHtml(matchupHtml, { week: 10, teamAId: 1, teamBId: 2 }, [], true);
    assert.equal(box.scoreA, 512.5);
    assert.equal(box.scoreB, 488.25);
    assert.equal(box.gamesRemA, 6);
    assert.equal(box.gamesRemB, 5);

    const teams = [
      { id: 1, rank: 1, wins: 7, losses: 3, ties: 0, pointsFor: 4200 },
      { id: 2, rank: 2, wins: 6, losses: 4, ties: 0, pointsFor: 4950 },
      { id: 3, rank: 3, wins: 4, losses: 6, ties: 0, pointsFor: 3800 },
      { id: 4, rank: 4, wins: 3, losses: 7, ties: 0, pointsFor: 3500 },
    ];
    computeSeasonDerived(teams, [], settings);
    assert.equal(teams[1].scheduleLuck.truePowerRank, 1);
    assert.equal(teams[1].scheduleLuck.allPlayPct, 1);
    assert.ok(Math.abs(teams[1].scheduleLuck.luckDelta - (-4.0)) < 1e-6);
  });

  it("5. Points Only (season-long, NO W-L-T column -> succeeds without 404)", () => {
    const settings = parseSettingsHtml(
      buildSettingsHtml("Season Points Only", [
        ["Scoring Type", "Points Only"],
        ["Max Games Played", "82"],
      ]),
      "20004",
      "2026-27"
    );
    assert.equal(settings.scoringFormat, "points_only");
    assert.equal(settings.isPointsOnly, true);
    assert.equal(settings.isPoints, true);
    assert.equal(settings.isSeasonLong, true);
    assert.equal(settings.maxGamesPlayed, 82);

    const home = parseHomeHtml(
      `<html><head><title>Season Points Only</title></head><body>` +
        buildHomeStandingsTable(
          "20004",
          ["Rank", "Team", "Total Pts", "Moves"],
          [
            ["1", `<a href="/nba/20004/1">Peak Scorers</a>`, "8120.5", "22"],
            ["2", `<a href="/nba/20004/2">Bucket Chasers</a>`, "7990.0", "18"],
            ["3", `<a href="/nba/20004/3">Iron Roster</a>`, "7650.2", "14"],
            ["4", `<a href="/nba/20004/4">Rising Stars</a>`, "7400.0", "25"],
          ]
        ) +
        `</body></html>`,
      "20004",
      settings
    );
    assert.equal(home.teams.length, 4);
    assert.equal(home.teams[0].totalPoints, 8120.5);
    assert.equal(home.teams[0].pointsFor, 8120.5);
    assert.equal(home.teams[0].rotoPoints, null);

    computeSeasonDerived(home.teams, [], settings);
    assert.equal(home.teams[0].scheduleLuck.luckDelta, 0);
  });

  it("6. Rotisserie (8-Cat + Max Games Played 82)", () => {
    const settings = parseSettingsHtml(
      buildSettingsHtml("Roto Classic 8-Cat", [
        ["Scoring Type", "Rotisserie"],
        ["Scoring Categories", "FG%, FT%, 3PTM, PTS, REB, AST, ST, BLK"],
        ["Max Games Played", "82"],
      ]),
      "20005",
      "2026-27"
    );
    assert.equal(settings.scoringFormat, "roto");
    assert.equal(settings.isRoto, true);
    assert.equal(settings.isSeasonLong, true);
    assert.equal(settings.maxGamesPlayed, 82);

    const home = parseHomeHtml(
      `<html><head><title>Roto Classic</title></head><body>` +
        buildHomeStandingsTable(
          "20005",
          ["Rank", "Team", "FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK", "Total Pts", "Chg"],
          [
            ["1", `<a href="/nba/20005/1">Roto King</a>`, ".485", ".820", "520", "6400", "2100", "1300", "410", "290", "82.5", "+1.5"],
            ["2", `<a href="/nba/20005/2">Roto Runner</a>`, ".472", ".810", "490", "6200", "2050", "1250", "395", "270", "71.0", "-0.5"],
            ["3", `<a href="/nba/20005/3">Roto Third</a>`, ".461", ".790", "470", "6000", "1990", "1180", "370", "250", "58.5", "0"],
            ["4", `<a href="/nba/20005/4">Roto Fourth</a>`, ".450", ".770", "440", "5800", "1900", "1100", "350", "230", "46.0", "-1.0"],
          ]
        ) +
        `</body></html>`,
      "20005",
      settings
    );
    assert.equal(home.teams.length, 4);
    assert.equal(home.teams[0].rotoPoints, 82.5);
    assert.equal(home.teams[0].stats.pts, 6400);
  });

  it("7. High Score official default (2025-26+: 1/1/2/3/3, NO TO penalty, G/G/FC/FC/FC/Util/BNx4/IL+)", () => {
    const settings = parseSettingsHtml(
      buildSettingsHtml("Yahoo High Score Public", [
        ["Scoring Type", "Head-to-Head - High Score"],
        ["Max Acquisitions per Week", "4"],
        ["Weekly Deadline", "Daily - Today"],
      ]),
      "20006",
      "2026-27"
    );
    assert.equal(settings.scoringFormat, "high_score");
    assert.equal(settings.isHighScore, true);
    assert.equal(settings.isPoints, true);
    assert.equal(settings.isSeasonLong, false);
    assert.deepEqual(settings.pointWeights, { pts: 1, reb: 1, ast: 2, st: 3, blk: 3 });
    assert.equal(settings.pointWeights.to, undefined);
    assert.deepEqual(settings.rosterPositions, ["G", "G", "FC", "FC", "FC", "Util", "BN", "BN", "BN", "BN", "IL+"]);
  });

  it("8. High Score custom weights override default cleanly", () => {
    const settings = parseSettingsHtml(
      buildSettingsHtml("Custom High Score Plus 3s", [
        ["Scoring Type", "Head-to-Head - High Score"],
        ["Points Scored (PTS)", "1"],
        ["Total Rebounds (REB)", "1.2"],
        ["Assists (AST)", "2"],
        ["Steals (ST)", "3"],
        ["Blocked Shots (BLK)", "3"],
        ["3-point Shots Made (3PTM)", "1"],
        ["Roster Positions", "G, G, FC, FC, FC, Util, BN, BN, BN, BN, IL+, IL+"],
      ]),
      "20007",
      "2026-27"
    );
    assert.equal(settings.scoringFormat, "high_score");
    assert.equal(settings.pointWeights.reb, 1.2);
    assert.equal(settings.pointWeights.tpm, 1);
    assert.equal(settings.rosterPositions.filter((p) => p === "IL+").length, 2);
  });

  it("9. Two Divisions 12-team league merges all tables without dropping Division 2", () => {
    const div1Rows = Array.from({ length: 6 }, (_, i) => [
      String(i + 1),
      `<a href="/nba/20008/${i + 1}">East ${i + 1}</a>`,
      `${30 - i * 3}-${20 + i * 3}-0`,
      `.${String(Math.round(((30 - i * 3) / 50) * 1000)).padStart(3, "0")}`,
      "-",
      "5-4-0",
      "10",
    ]);
    const div2Rows = Array.from({ length: 6 }, (_, i) => [
      String(i + 1),
      `<a href="/nba/20008/${i + 7}">West ${i + 1}</a>`,
      `${32 - i * 3}-${18 + i * 3}-0`,
      `.${String(Math.round(((32 - i * 3) / 50) * 1000)).padStart(3, "0")}`,
      "-",
      "6-3-0",
      "12",
    ]);
    const homeHtml = `<html><head><title>Divisions League</title></head><body>` +
      `<h3>East Division</h3>` +
      buildHomeStandingsTable("20008", ["Rank", "Team", "W-L-T", "Pct", "GB", "Last Week", "Moves"], div1Rows) +
      `<h3>West Division</h3>` +
      buildHomeStandingsTable("20008", ["Rank", "Team", "W-L-T", "Pct", "GB", "Last Week", "Moves"], div2Rows) +
      `</body></html>`;
    const home = parseHomeHtml(homeHtml, "20008", { scoringFormat: "h2h_cat" });
    assert.equal(home.teams.length, 12);
    assert.equal(new Set(home.teams.map((t) => t.id)).size, 12);
    assert.equal(home.teams[0].name, "West 1");
    assert.deepEqual(home.teams.map((t) => t.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("10. Roster preserves NA, IL+, F/C, and G/F slots normalized cleanly", () => {
    const settings = parseSettingsHtml(
      buildSettingsHtml("Keeper NA League", [
        ["Scoring Type", "Head-to-Head"],
        ["Roster Positions", "PG, G/F, F/C, C, Util, BN, BN, IL+, NA, NA"],
      ]),
      "20009",
      "2026-27"
    );
    assert.deepEqual(settings.rosterPositions, ["PG", "GF", "FC", "C", "Util", "BN", "BN", "IL+", "NA", "NA"]);
    assert.equal(normalizeRosterSlot("f/c"), "FC");
    assert.equal(normalizeRosterSlot("g/f"), "GF");
    assert.equal(normalizeRosterSlot("UTIL"), "Util");
    assert.equal(normalizeRosterSlot("na"), "NA");

    const rosterHtml = `<table><tr><th>Pos</th><th>Players</th><th>FG%</th><th>PTS</th><th>REB</th><th>AST</th></tr>` +
      `<tr><td>G/F</td><td><a href="https://sports.yahoo.com/nba/players/5001">Wing Star</a> BOS - SG,SF</td><td>.470</td><td>22.1</td><td>5.8</td><td>3.2</td></tr>` +
      `<tr><td>F/C</td><td><a href="https://sports.yahoo.com/nba/players/5002">Big Flex</a> CLE - PF,C</td><td>.545</td><td>19.4</td><td>10.2</td><td>2.8</td></tr>` +
      `<tr><td>IL+</td><td><a href="https://sports.yahoo.com/nba/players/5003">Guard Hurt</a> MEM - PG GTD</td><td>.455</td><td>24.0</td><td>4.1</td><td>7.2</td></tr>` +
      `<tr><td>NA</td><td><a href="https://sports.yahoo.com/nba/players/5004">Stash Prospect</a> SAS - SF,PF NA</td><td>.420</td><td>8.5</td><td>4.4</td><td>1.1</td></tr></table>`;
    const roster = parseRosterHtml(rosterHtml);
    assert.equal(roster.length, 4);
    assert.deepEqual(roster.map((p) => p.slot), ["GF", "FC", "IL+", "NA"]);
    assert.equal(roster[3].player, "Stash Prospect");
  });

  it("11. Weekly - Monday lock + Continuous Waivers + Max Moves=0 + Season Cap=40", () => {
    const settings = parseSettingsHtml(
      buildSettingsHtml("Weekly Continuous League", [
        ["Scoring Type", "Head-to-Head - One Win"],
        ["Weekly Deadline", "Weekly - Monday"],
        ["Waiver Type", "Continuous"],
        ["Waiver Time", "2 days"],
        ["Max Acquisitions per Week", "None"],
        ["Max Acquisitions for Entire Season", "40"],
      ]),
      "20010",
      "2026-27"
    );
    assert.equal(settings.isWeeklyLock, true);
    assert.equal(settings.isContinuousWaivers, true);
    assert.equal(settings.maxAcquisitionsPerWeek, 0);
    assert.equal(settings.maxAcquisitionsSeason, 40);
    assert.equal(settings.waiverTimeDays, 2);
  });

  it("12. Edge defenses: Pre-Draft zero records, Private 404, loadHtmlSafe 5MiB cap & unpaired surrogates", () => {
    const preDraftHome = parseHomeHtml(
      `<html><head><title>Pre-Draft League</title></head><body>` +
        buildHomeStandingsTable(
          "20011",
          ["Rank", "Team", "W-L-T", "Pct", "GB", "Moves"],
          [
            ["1", `<a href="/nba/20011/1">Team A</a>`, "0-0-0", ".000", "-", "0"],
            ["2", `<a href="/nba/20011/2">Team B</a>`, "0-0-0", ".000", "-", "0"],
            ["3", `<a href="/nba/20011/3">Team C</a>`, "0-0-0", ".000", "-", "0"],
            ["4", `<a href="/nba/20011/4">Team D</a>`, "0-0-0", ".000", "-", "0"],
          ]
        ) +
        `</body></html>`,
      "20011",
      { scoringFormat: "h2h_cat" }
    );
    assert.equal(preDraftHome.teams.length, 4);
    computeSeasonDerived(preDraftHome.teams, ["FG%", "FT%", "PTS"], { scoringFormat: "h2h_cat" });
    assert.equal(preDraftHome.teams[0].scheduleLuck.luckDelta, 0);

    assert.throws(
      () => parseHomeHtml(`<html><body><h1>Sign in to Yahoo</h1><p>You are not allowed to view this private league.</p></body></html>`, "20012", {}),
      (err) => err instanceof LeagueError && err.code === "PRIVATE_OR_NOT_FOUND" && err.status === 404
    );

    const safeDoc = loadHtmlSafe(`<html><body><p>Hello \uD800 World</p></body></html>`);
    assert.ok(safeDoc.text().includes("Hello"));

    const oversizedHtml = `<html><body>${"a".repeat(6 * 1024 * 1024)}</body></html>`;
    assert.throws(
      () => loadHtmlSafe(oversizedHtml),
      (err) => err instanceof LeagueError && err.code === "YAHOO_FETCH_FAILED" && err.status === 502
    );
  });

  it("13. Scoreboard pairings parser: extracts deduplicated matchups for target week only", () => {
    const html = `
      <div>
        <a href="/nba/999999/matchup?week=7&mid1=1&mid2=4">W7 M1</a>
        <a href="/nba/999999/matchup?week=7&mid1=4&mid2=1">W7 M1 dup</a>
        <a href="/nba/999999/matchup?week=7&mid1=2&mid2=3">W7 M2</a>
        <a href="/nba/999999/matchup?week=8&mid1=1&mid2=2">W8 M1</a>
      </div>
    `;
    const w7 = parseScoreboardPairings(html, 7);
    assert.equal(w7.length, 2);
    assert.deepEqual(w7[0], { week: 7, teamAId: 1, teamBId: 4 });
    assert.deepEqual(w7[1], { week: 7, teamAId: 2, teamBId: 3 });
  });

  it("14. Matchup parser: asymmetric Yahoo Games Played / Remaining header & trade tx extraction", () => {
    const html = `
      <div>24 Remaining 18/42 Games Played 16/39 Remaining 23</div>
      <table>
        <tr><th>Team</th><th>FGM/A*</th><th>FG%</th><th>FTM/A*</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th></tr>
        <tr><td>Team 1</td><td>50/100</td><td>.500</td><td>20/25</td><td>.800</td><td>10</td><td>130</td><td>40</td><td>30</td><td>8</td><td>5</td><td>10</td></tr>
        <tr><td>Team 2</td><td>45/100</td><td>.450</td><td>18/25</td><td>.720</td><td>8</td><td>116</td><td>38</td><td>25</td><td>7</td><td>4</td><td>12</td></tr>
      </table>
    `;
    const m = parseMatchupBoxscoreHtml(html, { week: 10, teamAId: 1, teamBId: 2 }, ["FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK", "TO"], false);
    assert.ok(m);
    assert.equal(m.gamesPlayedA, 18);
    assert.equal(m.gamesRemA, 24);
    assert.equal(m.gamesPlayedB, 16);
    assert.equal(m.gamesRemB, 23);

    const legacyHtml = `<div>6/42 (36 Rem) vs 7/40 (33 Rem)</div><table>
      <tr><th>Team</th><th>FGM/A*</th><th>FG%</th><th>FTM/A*</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th></tr>
      <tr><td>Team 1</td><td>50/100</td><td>.500</td><td>20/25</td><td>.800</td><td>10</td><td>130</td><td>40</td><td>30</td><td>8</td><td>5</td><td>10</td></tr>
      <tr><td>Team 2</td><td>45/100</td><td>.450</td><td>18/25</td><td>.720</td><td>8</td><td>116</td><td>38</td><td>25</td><td>7</td><td>4</td><td>12</td></tr>
    </table>`;
    const mLegacy = parseMatchupBoxscoreHtml(legacyHtml, { week: 10, teamAId: 1, teamBId: 2 }, ["FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK", "TO"], false);
    assert.equal(mLegacy.gamesPlayedA, 6);
    assert.equal(mLegacy.gamesRemA, 36);
    assert.equal(mLegacy.gamesPlayedB, 7);
    assert.equal(mLegacy.gamesRemB, 33);

    const txHtml = `<table><tr>
      <td>Traded <a href="https://sports.yahoo.com/nba/players/6001">Nikola Jokic</a> DEN - C</td>
      <td><a href="/nba/999999/1">Squad A</a> / <a href="/nba/999999/2">Squad B</a></td>
      <td>Dec 29, 10:00 am</td>
    </tr></table>`;
    const txs = parseTransactionsHtml(txHtml, "999999", [{ id: 1, name: "Squad A" }, { id: 2, name: "Squad B" }]);
    assert.equal(txs.length, 1);
    assert.equal(txs[0].type, "trade");
  });

  it("15. Draft results (Snake+Keeper/Auction), stat corrections, starting rosters, and computeDraftAnalytics", () => {
    const {
      parseDraftResultsHtml,
      parseStatCorrectionsHtml,
      parseStartingRostersAlertsHtml,
    } = require("../yahooParser");
    const { computeDraftAnalytics, renderDraftResultsView } = require("../../docs/js/draft-results");

    const teams = [{ id: 1, name: "Alpha", roster: [{ player: "Tyrese Maxey", yahooId: "6301", rank: 10 }] }, { id: 2, name: "Beta", roster: [{ player: "Bust Guy", yahooId: "6302", rank: 80 }] }];
    const snakeHtml = `
      <table>
        <tr><th colspan="3">Round 2</th></tr>
        <tr><td>2.</td><td><a href="https://sports.yahoo.com/nba/players/6302">Bust Guy</a> <span>(BKN - SF)</span></td><td><a href="/nba/999999/2">Renamed Beta</a></td></tr>
      </table>
      <table>
        <tr><th colspan="3">Round 1</th></tr>
        <tr><td>1.</td><td><a href="https://sports.yahoo.com/nba/players/6301">Tyrese Maxey</a> <span title="This player is a keeper.">&#xe03e;</span> <span>(PHI - PG)</span></td><td><a href="/nba/999999/1">Alpha</a></td></tr>
      </table>`;
    const dr = parseDraftResultsHtml(snakeHtml, teams, "2026-27");
    assert.equal(dr.picks.length, 2);
    assert.equal(dr.picks[0].round, 1);
    assert.equal(dr.picks[0].overallPick, 1);
    assert.equal(dr.picks[0].isKeeper, true);
    assert.equal(dr.picks[0].teamId, 1);
    assert.equal(dr.picks[1].round, 2);
    assert.equal(dr.picks[1].overallPick, 2);
    assert.equal(dr.picks[1].teamId, 2);
    assert.equal(dr.picks[1].isKeeper, false);

    const auctionHtml = `
      <table>
        <tr><th colspan="4">Round 1</th></tr>
        <tr><td>1.</td><td><a href="https://sports.yahoo.com/nba/players/6301">Tyrese Maxey</a> (PHI - PG)</td><td>$45</td><td>Alpha</td></tr>
        <tr><td>2.</td><td><a href="https://sports.yahoo.com/nba/players/6302">Bust Guy</a> (BKN - SF)</td><td>$60</td><td>Beta</td></tr>
      </table>`;
    const drAuc = parseDraftResultsHtml(auctionHtml, teams, "2026-27");
    assert.equal(drAuc.draftType, "Auction");
    assert.equal(drAuc.picks[0].cost, 45);
    assert.equal(drAuc.picks[1].cost, 60);
    const daAuc = computeDraftAnalytics(drAuc, teams, { players: [{ player: "Tyrese Maxey", yahooId: "6301", rank: 10 }, { player: "Bust Guy", yahooId: "6302", rank: 80 }] });
    const maxeyAuc = daAuc.picks.find((p) => p.player === "Tyrese Maxey");
    const bustAuc = daAuc.picks.find((p) => p.player === "Bust Guy");
    assert.equal(bustAuc.expectedRank, 1);
    assert.equal(maxeyAuc.expectedRank, 2);
    assert.equal(bustAuc.valueDelta, 1 - 80);

    const scHtml = `<table>
      <tr><th>Date</th><th>Player</th><th>Action</th><th>Roster Status</th><th>Stat</th><th>Change</th></tr>
      <tr><td>Dec 23</td><td><a href="https://sports.yahoo.com/nba/players/6417">Immanuel Quickley</a> TOR - PG</td><td></td><td></td><td>Alpha</td><td>FGA</td><td>-1</td></tr>
    </table>`;
    const sc = parseStatCorrectionsHtml(scHtml);
    assert.equal(sc.length, 1);
    assert.equal(sc[0].stat, "FGA");
    assert.equal(sc[0].change, "-1");

    const srHtml = `<table><tr><th>Ignore</th><th>Other</th></tr><tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table>
      <a href="/nba/999999/1">Alpha</a><table>
      <tr><th>Pos</th><th>Player</th></tr>
      <tr><td>PG</td><td><a href="https://sports.yahoo.com/nba/players/6301">Tyrese Maxey</a> PHI - PG <span class="F-injury">O</span> @ BOS 7:30 pm</td></tr>
      <tr><td>SG</td><td><a href="https://sports.yahoo.com/nba/players/6303">Offday Injured</a> HOU - SG <span class="F-injury">O</span></td></tr>
      <tr><td>BN</td><td><a href="https://sports.yahoo.com/nba/players/6304">Doubtful Guy</a> LAL - PF <span class="F-injury">D</span> @ GSW 10:00 pm</td></tr>
      <tr><td>BN</td><td><a href="https://sports.yahoo.com/nba/players/6302">Bust Guy</a> BKN - SF @ BOS 7:30 pm</td></tr>
    </table>`;
    const sr = parseStartingRostersAlertsHtml(srHtml, teams);
    assert.equal(sr.length, 1);
    assert.equal(sr[0].outInStarter.length, 1);
    assert.equal(sr[0].outInStarter[0].player, "Tyrese Maxey");
    assert.equal(sr[0].benchedActive.length, 1);
    assert.equal(sr[0].benchedActive[0].player, "Bust Guy");

    const da = computeDraftAnalytics(dr, teams, { players: [{ player: "Tyrese Maxey", yahooId: "6301", rank: 10 }, { player: "Bust Guy", yahooId: "6302", rank: 80 }] });
    assert.equal(da.biggestSteal.player, "Tyrese Maxey");
    assert.equal(da.biggestSteal.valueDelta, 1 - 10);
    assert.equal(da.teamSummaries[0].retentionPct, 100);
    const rendered = renderDraftResultsView({ draftResults: dr, teams, allPlayers: { players: [{ player: "Tyrese Maxey", yahooId: "6301", rank: 10 }, { player: "Bust Guy", yahooId: "6302", rank: 80 }] }, rules: { leagueName: "Test" } });
    assert.ok(!rendered.includes("+-"), "Signed deltas must never render '+-'");
  });

  it("16. Phase 2 public endpoints: waiverWire, tradingBlock, teamLog, validation & whitelist", async () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const {
      parseWaiverWireHtml,
      parseTradingBlockHtml,
      parseTeamLogHtml,
      fetchPublicYahooTeamLog,
    } = require("../yahooParser");

    const wwHtml = `<table>
      <tr><th></th><th></th><th>Players</th><th>Opp</th><th>Roster Status</th><th>GP*</th><th>Pre-Season</th><th>Current</th><th>% Ros</th><th>Pos Rank</th><th>MPG</th><th>FGM/A*</th><th>FG%</th><th>FTM/A*</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th><th></th></tr>
      <tr><td></td><td></td><td><a href="https://sports.yahoo.com/nba/players/6169">Coby White</a> <span class="F-injury">O</span> CHA - PG,SG</td><td>SAS</td><td>W (Jan 2)</td><td>21</td><td>80</td><td>121</td><td>82%</td><td>42</td><td>25:31</td><td>5.9/14.3</td><td>.413</td><td>3.9/4.1</td><td>.942</td><td>2.4</td><td>18.1</td><td>2.5</td><td>4.2</td><td>0.8</td><td>0.3</td><td>2.6</td><td></td></tr>
    </table>`;
    const ww = parseWaiverWireHtml(wwHtml);
    assert.equal(ww.length, 1);
    assert.equal(ww[0].player, "Coby White");
    assert.equal(ww[0].clearDate, "W (Jan 2)");
    assert.equal(ww[0].pctRos, 82);

    const tbHtml = `<table>
      <tr><th>Team Name</th><th>Players Available</th><th>Positions Available</th><th>Stats Available</th><th>Positions Wanted</th><th>Stats Wanted</th><th>Note</th><th>Last Updated</th><th>Action</th></tr>
      <tr><td>Empty Team</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td>Trade</td></tr>
      <tr><td>ActiveGM</td><td>Player X</td><td>SG</td><td>3PTM</td><td>C</td><td>BLK</td><td>Need bigs</td><td>Dec 31</td><td>Trade</td></tr>
    </table>`;
    const tb = parseTradingBlockHtml(tbHtml);
    assert.equal(tb.length, 1);
    assert.equal(tb[0].teamName, "ActiveGM");
    assert.equal(tb[0].statsWanted, "BLK");

    const tlHtml = `<table>
      <tr><th></th><th>Name</th><th></th><th>GP*</th><th>MIN*</th><th>FGM/A*</th><th>FG%</th><th>FTM/A*</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th><th></th></tr>
      <tr><td></td><td><a href="https://sports.yahoo.com/nba/players/6403">Devin Vassell</a> SAS - SG,SF</td><td></td><td>32</td><td>-</td><td>135/327</td><td>.413</td><td>55/63</td><td>.873</td><td>57</td><td>382</td><td>124</td><td>99</td><td>49</td><td>18</td><td>24</td><td></td></tr>
    </table>`;
    const tl = parseTeamLogHtml(tlHtml);
    assert.equal(tl.length, 1);
    assert.equal(tl[0].player, "Devin Vassell");
    assert.equal(tl[0].gp, 32);
    assert.equal(tl[0].pts, 382);
    assert.equal(tl[0].fgm, 135);
    assert.equal(tl[0].fga, 327);

    // Non-9-Cat: 11-Cat with extra OREB & DD columns (must NOT shift PTS/REB/AST/TO!)
    const tl11Html = `<table>
      <tr><th colspan="2">Name</th><th>GP</th><th>FG%</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>OREB</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th><th>DD</th></tr>
      <tr><td></td><td><a href="https://sports.yahoo.com/nba/players/6403">Devin Vassell</a> SAS - SG,SF</td><td>10</td><td>.500</td><td>.800</td><td>20</td><td>200</td><td>15</td><td>60</td><td>40</td><td>12</td><td>5</td><td>14</td><td>2</td></tr>
    </table>`;
    const tl11 = parseTeamLogHtml(tl11Html);
    assert.equal(tl11.length, 1);
    assert.equal(tl11[0].gp, 10);
    assert.equal(tl11[0].pts, 200);
    assert.equal(tl11[0].reb, 60);
    assert.equal(tl11[0].to, 14);

    // Points Team Log with FAN PTS header
    const tlPtsHtml = `<table>
      <tr><th>Name</th><th>GP</th><th>FAN PTS</th><th>PTS</th></tr>
      <tr><td><a href="https://sports.yahoo.com/nba/players/6403">Devin Vassell</a> SAS - SG,SF</td><td>10</td><td>412.5</td><td>200</td></tr>
    </table>`;
    const tlPts = parseTeamLogHtml(tlPtsHtml);
    assert.equal(tlPts.length, 1);
    assert.equal(tlPts[0].fpts, 412.5);
    assert.equal(tlPts[0].reb, null);

    await assert.rejects(
      () => fetchPublicYahooTeamLog("bad-id", "1"),
      (err) => err instanceof LeagueError && err.status === 400
    );
    await assert.rejects(
      () => fetchPublicYahooTeamLog("1116", "99"),
      (err) => err instanceof LeagueError && err.status === 400
    );

    const srvSrc = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
    for (const f of ["yahoo-research.json", "yahoo-research.js", "team-logs.json", "team-logs.js"]) {
      assert.ok(srvSrc.includes(`"${f}"`), `server.js ALLOWED_DATA_FILES must include ${f}`);
    }
    assert.ok(srvSrc.includes("teamlog:${leagueId}:${teamId}"), "server.js must isolate teamlog negCache key");
    assert.ok(srvSrc.includes("activeTeamLogScrapes"), "server.js must guard teamlog concurrency");
  });
});
