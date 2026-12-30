/**
 * BasketHub Zero-Build B2B, Projected Starting Lineups & Daily Start/Sit Engine (UMD).
 * Compatible with both browser <script defer> (window.__BASKETHUB__) and Node tests.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./dvp-momentum.js"));
  } else {
    root.__BASKETHUB__ = Object.assign(root.__BASKETHUB__ || {}, factory(root.__BASKETHUB__));
  }
}(typeof self !== "undefined" ? self : this, function (dvpHelper) {
  "use strict";

  var POSITIONS = ["PG", "SG", "SF", "PF", "C"];

  function normNameKey(name) {
    return String(name || "")
      .toLowerCase()
      .replace(/\./g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function classifyInjuryStatus(status) {
    var s = String(status || "").trim().toLowerCase();
    if (!s) return { status: "", isOut: false, isQuestionable: false };
    var isOut = s === "o" || s === "out" || s === "inj" || s === "ofs" || s === "d" || s === "na"
      || s.indexOf("out") === 0 || s.indexOf("doubtful") === 0;
    var isQ = !isOut && (
      s === "q" || s === "gtd" || s === "dtd"
      || s.indexOf("questionable") === 0 || s.indexOf("day-to-day") === 0
    );
    return { status: String(status || "").trim(), isOut: isOut, isQuestionable: isQ };
  }

  function getTodayB2bMap(scheduleData) {
    var grid = scheduleData && scheduleData.currentWeekGrid;
    if (!grid || !Array.isArray(grid.days) || !Array.isArray(grid.teams)) return {};
    var todayIdx = -1;
    for (var i = 0; i < grid.days.length; i++) {
      if (grid.days[i] && grid.days[i].isToday) {
        todayIdx = i;
        break;
      }
    }
    if (todayIdx < 0) return {};
    var out = {};
    for (var j = 0; j < grid.teams.length; j++) {
      var row = grid.teams[j];
      if (!row || !row.team || !Array.isArray(row.days)) continue;
      if (!row.days[todayIdx]) continue;
      var playedYest = todayIdx > 0 && Boolean(row.days[todayIdx - 1]);
      var playsTom = todayIdx + 1 < grid.days.length && Boolean(row.days[todayIdx + 1]);
      if (playedYest) out[row.team] = "leg2";
      else if (playsTom) out[row.team] = "leg1";
      else out[row.team] = "none";
    }
    return out;
  }

  function buildProjectedLineups(pregameData) {
    if (!pregameData || !Array.isArray(pregameData.games) || !pregameData.depthCharts) return [];
    var depthCharts = pregameData.depthCharts;
    var injMap = {};
    var injuries = Array.isArray(pregameData.injuries) ? pregameData.injuries : [];
    for (var i = 0; i < injuries.length; i++) {
      var inj = injuries[i];
      if (!inj || !inj.player) continue;
      injMap[normNameKey(inj.player)] = classifyInjuryStatus(inj.status);
    }

    function pickTeamLineup(teamAbbr) {
      var dc = depthCharts[teamAbbr];
      if (!dc) return [];
      var used = {};
      var starters = [];
      for (var p = 0; p < POSITIONS.length; p++) {
        var pos = POSITIONS[p];
        var list = Array.isArray(dc[pos]) ? dc[pos] : [];
        var chosen = null;
        for (var idx = 0; idx < list.length; idx++) {
          var cand = list[idx];
          var key = normNameKey(cand);
          if (!key || used[key]) continue;
          var st = injMap[key];
          if (st && st.isOut) continue;
          chosen = {
            pos: pos,
            player: cand,
            promoted: idx > 0,
            questionable: Boolean(st && st.isQuestionable),
            status: st ? st.status : "",
          };
          used[key] = true;
          break;
        }
        if (chosen) starters.push(chosen);
      }
      return starters;
    }

    var gamesOut = [];
    for (var g = 0; g < pregameData.games.length; g++) {
      var game = pregameData.games[g];
      if (!game || !game.away || !game.home) continue;
      var awayLineup = pickTeamLineup(game.away);
      var homeLineup = pickTeamLineup(game.home);
      if (!awayLineup.length && !homeLineup.length) continue;
      gamesOut.push({
        away: game.away,
        home: game.home,
        tipoffTst: game.tipoffTst || "",
        state: game.state || "pre",
        awayLineup: awayLineup,
        homeLineup: homeLineup,
      });
    }
    return gamesOut;
  }

  function buildStartSitDecisions(opts) {
    var cfg = opts || {};
    var roster = Array.isArray(cfg.roster) ? cfg.roster : [];
    var playingSet = cfg.playingSet || new Set();
    var oppMap = cfg.oppMap || {};
    var b2bMap = cfg.b2bMap || {};
    var dvpData = cfg.dvpData || null;
    var teamGameEnv = cfg.teamGameEnv || {};
    var analyticsByKey = cfg.analyticsByKey || {};
    var needCats = Array.isArray(cfg.needCats) ? cfg.needCats : [];
    var starterLimit = Number.isFinite(cfg.starterLimit) && cfg.starterLimit > 0 ? cfg.starterLimit : 11;

    var active = [];
    var sitInj = [];

    for (var i = 0; i < roster.length; i++) {
      var p = roster[i];
      if (!p || !p.nbaTeam) continue;
      var playsToday = typeof playingSet.has === "function"
        ? playingSet.has(p.nbaTeam)
        : Boolean(playingSet[p.nbaTeam]);
      if (!playsToday) continue;

      var inj = classifyInjuryStatus(p.status);
      var opp = oppMap[p.nbaTeam] || "";
      var b2b = b2bMap[p.nbaTeam] || "none";
      var aObj = (p.yahooId && analyticsByKey[String(p.yahooId)]) || analyticsByKey[normNameKey(p.player)] || null;

      if (inj.isOut) {
        sitInj.push({
          player: p.player,
          yahooId: p.yahooId,
          nbaTeam: p.nbaTeam,
          positions: p.positions || "",
          status: inj.status,
          opp: opp,
          b2b: b2b,
          tier: "SIT_INJ",
          tierLabel: "傷病休戰",
          score: -999,
          reasons: ["傷病/未登錄（" + inj.status + "）"],
        });
        continue;
      }

      var avg = p.avg || p;
      var baseVal = (aObj && Number.isFinite(aObj.zTotal))
        ? aObj.zTotal
        : (
          (Number(avg.pts) || 0) * 0.14
          + (Number(avg.reb) || 0) * 0.18
          + (Number(avg.ast) || 0) * 0.25
          + (Number(avg.tpm) || 0) * 0.4
          + (Number(avg.st) || 0) * 0.8
          + (Number(avg.blk) || 0) * 0.8
          - (Number(avg.to) || 0) * 0.25
        );

      var reasons = [];
      var score = baseVal;

      // DvP matchup adjustment
      var dvpBadge = (dvpHelper && dvpHelper.getPlayerDvPBadge && opp)
        ? dvpHelper.getPlayerDvPBadge(dvpData, opp, p.positions)
        : null;
      if (dvpBadge) {
        if (dvpBadge.tier === "soft") {
          score += 1.2;
          reasons.push("🟢 軟防 #" + dvpBadge.rank + " (" + dvpBadge.pos + ")");
        } else if (dvpBadge.tier === "hard") {
          score -= 1.0;
          reasons.push("🔴 硬仗 #" + dvpBadge.rank + " (" + dvpBadge.pos + ")");
        }
      }

      // ESPN Game Environment (O/U & Blowout spread)
      var ge = teamGameEnv[p.nbaTeam];
      if (ge) {
        if (ge.paceTier === "high" && ge.overUnder != null) {
          score += 0.8;
          reasons.push("🔥 高節奏 O/U " + ge.overUnder);
        }
        if (ge.blowoutRisk && ge.absSpread != null) {
          score -= 0.7;
          reasons.push("⚠️ 分差 " + ge.absSpread);
        }
      }

      // Momentum / Role Trend
      var trend = aObj && aObj.momentum && aObj.momentum.roleTrend;
      if (trend === "surge") {
        score += 0.8;
        reasons.push("🚀 角色暴衝");
      } else if (trend === "rising") {
        score += 0.4;
        reasons.push("📈 角色升溫");
      } else if (trend === "dropping") {
        score -= 0.5;
        reasons.push("📉 時間下滑");
      }

      // B2B rest risk
      if (b2b === "leg2") {
        if (inj.isQuestionable) {
          score -= 1.8;
          reasons.push("🛌 B2B第2戰 + " + inj.status + " 輪休高風險");
        } else {
          score -= 0.6;
          reasons.push("🛌 B2B第2戰");
        }
      } else if (b2b === "leg1") {
        score -= 0.2;
        reasons.push("📅 B2B第1戰");
      } else if (inj.isQuestionable) {
        score -= 0.9;
        reasons.push("⏳ 賽前 " + inj.status);
      }

      // Need-category synergy from H2H matchup
      if (needCats.length && aObj && aObj.z) {
        var matchedNeeds = 0;
        for (var k = 0; k < needCats.length; k++) {
          var ck = needCats[k];
          if (Number.isFinite(aObj.z[ck]) && aObj.z[ck] >= 0.5) {
            matchedNeeds++;
          }
        }
        if (matchedNeeds > 0) {
          var bonus = Math.min(1.2, matchedNeeds * 0.4);
          score += bonus;
          reasons.push("🎯 補齊落後項 ×" + matchedNeeds);
        }
      }

      if (!reasons.length) reasons.push("穩定先發輪換");

      active.push({
        player: p.player,
        yahooId: p.yahooId,
        nbaTeam: p.nbaTeam,
        positions: p.positions || "",
        slot: p.slot || "",
        status: p.status || "",
        opp: opp,
        b2b: b2b,
        dvpBadge: dvpBadge,
        score: Number.isFinite(score) ? Math.round(score * 100) / 100 : 0,
        reasons: reasons,
      });
    }

    active.sort(function (a, b) {
      return b.score - a.score || String(a.player).localeCompare(String(b.player));
    });

    for (var m = 0; m < active.length; m++) {
      if (m < starterLimit) {
        active[m].tier = "START";
        active[m].tierLabel = "必排先發";
      } else if (m < starterLimit + 2) {
        active[m].tier = "FLEX";
        active[m].tierLabel = "板凳候補";
      } else {
        active[m].tier = "SIT";
        active[m].tierLabel = "建議觀望";
      }
    }

    return active.concat(sitInj);
  }

  return {
    classifyInjuryStatus: classifyInjuryStatus,
    getTodayB2bMap: getTodayB2bMap,
    buildProjectedLineups: buildProjectedLineups,
    buildStartSitDecisions: buildStartSitDecisions,
  };
}));
