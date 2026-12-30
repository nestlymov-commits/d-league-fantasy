/**
 * BasketHub Zero-Build DvP & Momentum/Per-36 Helpers (UMD).
 * Compatible with both browser <script defer> (window.__BASKETHUB__) and Node tests.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.__BASKETHUB__ = Object.assign(root.__BASKETHUB__ || {}, factory());
  }
}(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var VALID_POS = ["PG", "SG", "SF", "PF", "C"];

  function parseMpgMinutes(val) {
    if (val === null || val === undefined || val === "") return null;
    if (typeof val === "number") return Number.isFinite(val) && val > 0 ? val : null;
    var s = String(val).trim();
    if (!s || s === "-" || s === "—") return null;
    if (s.indexOf(":") >= 0) {
      var parts = s.split(":");
      var mins = parseFloat(parts[0]);
      var secs = parseFloat(parts[1]);
      if (!Number.isFinite(mins) || !Number.isFinite(secs)) return null;
      return mins + secs / 60;
    }
    var n = parseFloat(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function resolvePrimaryPosition(positions) {
    if (Array.isArray(positions)) {
      for (var i = 0; i < positions.length; i++) {
        var p = String(positions[i] || "").toUpperCase().trim();
        if (VALID_POS.indexOf(p) >= 0) return p;
      }
      return null;
    }
    var tokens = String(positions || "").toUpperCase().split(/[\s,/]+/);
    for (var j = 0; j < tokens.length; j++) {
      var t = tokens[j].trim();
      if (VALID_POS.indexOf(t) >= 0) return t;
      if (t === "G") return "PG";
      if (t === "F") return "SF";
    }
    return null;
  }

  function getPlayerDvPBadge(dvpData, oppTeam, positions) {
    if (!dvpData || !dvpData.teams || !oppTeam) return null;
    var teamCode = String(oppTeam).toUpperCase().trim();
    var teamEntry = dvpData.teams[teamCode];
    if (!teamEntry || !teamEntry.positions) return null;
    var pos = resolvePrimaryPosition(positions);
    if (!pos) return null;
    var row = teamEntry.positions[pos];
    if (!row || !Number.isFinite(row.rank)) return null;
    var rank = row.rank;
    var tier = rank <= 6 ? "hard" : (rank >= 25 ? "soft" : "neutral");
    var label = tier === "soft"
      ? ("🟢 軟防 #" + rank + " (" + pos + ")")
      : (tier === "hard" ? ("🔴 硬仗 #" + rank + " (" + pos + ")") : ("DvP #" + rank + " (" + pos + ")"));
    var pillClass = tier === "soft" ? "pill-green" : (tier === "hard" ? "pill-red" : "pill-slate");
    return {
      oppTeam: teamCode,
      pos: pos,
      rank: rank,
      tier: tier,
      label: label,
      pillClass: pillClass,
      pts: Number.isFinite(row.pts) ? row.pts : 0,
      tpm: Number.isFinite(row.tpm) ? row.tpm : 0,
      reb: Number.isFinite(row.reb) ? row.reb : 0,
      ast: Number.isFinite(row.ast) ? row.ast : 0,
      stl: Number.isFinite(row.stl) ? row.stl : 0,
      blk: Number.isFinite(row.blk) ? row.blk : 0,
      to: Number.isFinite(row.to) ? row.to : 0,
      fgPct: Number.isFinite(row.fgPct) ? row.fgPct : 0.46,
    };
  }

  function calcPer36Stats(player) {
    if (!player) return null;
    var mpg = parseMpgMinutes(player.mpg !== undefined && player.mpg !== "" ? player.mpg : player.min);
    if (!Number.isFinite(mpg) || mpg < 10) return null;
    var factor = 36 / mpg;
    function scale(v, digits) {
      var n = Number(v);
      if (!Number.isFinite(n)) return 0;
      var p = Math.pow(10, digits || 1);
      return Math.round(n * factor * p) / p;
    }
    return {
      mpg: Math.round(mpg * 10) / 10,
      pts: scale(player.pts, 1),
      tpm: scale(player.tpm, 1),
      reb: scale(player.reb, 1),
      ast: scale(player.ast, 1),
      st: scale(player.st, 1),
      blk: scale(player.blk, 1),
      to: scale(player.to, 1),
      fgPct: Number.isFinite(Number(player.fgPct)) ? Number(player.fgPct) : null,
      ftPct: Number.isFinite(Number(player.ftPct)) ? Number(player.ftPct) : null,
    };
  }

  function formatMomentumBadge(player) {
    if (!player || !player.momentum) return null;
    var m = player.momentum;
    var trend = m.roleTrend || "steady";
    var parts = [];
    if (Number.isFinite(m.mpgSlope7)) {
      parts.push("L7 MPG " + (m.mpgSlope7 >= 0 ? "+" : "") + m.mpgSlope7.toFixed(1));
    }
    if (Number.isFinite(m.usgDelta7)) {
      parts.push("球權/分 " + (m.usgDelta7 >= 0 ? "+" : "") + m.usgDelta7.toFixed(2));
    }
    if (Number.isFinite(m.fgaPerMin)) {
      parts.push("FGA/m " + m.fgaPerMin.toFixed(2));
    }
    var detail = parts.join(" · ");
    if (trend === "surge") {
      return {
        trend: trend,
        text: "🚀 角色暴衝" + (Number.isFinite(m.mpgSlope7) ? " " + (m.mpgSlope7 >= 0 ? "+" : "") + m.mpgSlope7.toFixed(1) + "m" : ""),
        title: detail,
        pillClass: "pill-green",
      };
    }
    if (trend === "rising") {
      return {
        trend: trend,
        text: "📈 升溫" + (Number.isFinite(m.mpgSlope7) ? " " + (m.mpgSlope7 >= 0 ? "+" : "") + m.mpgSlope7.toFixed(1) + "m" : ""),
        title: detail,
        pillClass: "pill-blue",
      };
    }
    if (trend === "dropping") {
      return {
        trend: trend,
        text: "📉 下滑" + (Number.isFinite(m.mpgSlope7) ? " " + m.mpgSlope7.toFixed(1) + "m" : ""),
        title: detail,
        pillClass: "pill-amber",
      };
    }
    return null;
  }

  function sortDvpTeams(dvpData, posKey, dir) {
    if (!dvpData || !dvpData.teams) return [];
    var pos = VALID_POS.indexOf(posKey) >= 0 ? posKey : "OVERALL";
    var mul = dir === "asc" ? 1 : -1; // desc = softest (#30) first by default
    return Object.keys(dvpData.teams).map(function (team) {
      var entry = dvpData.teams[team];
      var rank = pos === "OVERALL"
        ? (entry.overallRank || 15)
        : ((entry.positions && entry.positions[pos] && entry.positions[pos].rank) || 15);
      return {
        team: team,
        overallRank: entry.overallRank || 15,
        positions: entry.positions || {},
        sortRank: rank,
      };
    }).sort(function (a, b) {
      if (a.sortRank !== b.sortRank) return (a.sortRank - b.sortRank) * mul;
      return a.team.localeCompare(b.team);
    });
  }

  return {
    parseMpgMinutes: parseMpgMinutes,
    resolvePrimaryPosition: resolvePrimaryPosition,
    getPlayerDvPBadge: getPlayerDvPBadge,
    calcPer36Stats: calcPer36Stats,
    formatMomentumBadge: formatMomentumBadge,
    sortDvpTeams: sortDvpTeams,
  };
}));
