/* BasketHub — H2H Live & Projected Standings Engine (Zero-Build, CSP-safe) */
(function (root) {
  "use strict";

  function escHtml(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeNum(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function fmtSignedInt(v) {
    const n = Math.trunc(safeNum(v, 0));
    return n > 0 ? `+${n}` : `${n}`;
  }

  function fmtSignedFloat1(v) {
    const n = Number(safeNum(v, 0).toFixed(1));
    if (n === 0) return "0";
    return n > 0 ? `+${n}` : `${n}`;
  }

  function lookupPair(projectedByPair, m) {
    if (!projectedByPair || !m) return null;
    const k1 = `${m.teamAId}-${m.teamBId}`;
    const k2 = `${m.teamBId}-${m.teamAId}`;
    if (typeof projectedByPair.get === "function") {
      if (projectedByPair.has(k1)) return { proj: projectedByPair.get(k1), flipped: false };
      if (projectedByPair.has(k2)) return { proj: projectedByPair.get(k2), flipped: true };
      return null;
    }
    if (Object.prototype.hasOwnProperty.call(projectedByPair, k1)) {
      return { proj: projectedByPair[k1], flipped: false };
    }
    if (Object.prototype.hasOwnProperty.call(projectedByPair, k2)) {
      return { proj: projectedByPair[k2], flipped: true };
    }
    return null;
  }

  function buildOfficialFallback(safeTeams, playoffTeams, mode) {
    const rows = safeTeams
      .map((t, idx) => {
        const baseRank = safeNum(t.rank, idx + 1);
        const w = safeNum(t.wins, 0);
        const l = safeNum(t.losses, 0);
        const ties = safeNum(t.ties, 0);
        const total = w + l + ties;
        const pct = t.pct != null && Number.isFinite(Number(t.pct)) ? Number(t.pct) : (total > 0 ? (w + 0.5 * ties) / total : 0);
        const baseGb = safeNum(t.gb, 0);
        const basePF = t.pointsFor != null && Number.isFinite(Number(t.pointsFor)) ? Number(t.pointsFor) : null;
        return {
          teamId: t.id,
          teamName: String(t.name || ""),
          baseRank,
          liveRank: baseRank,
          rankDelta: 0,
          baseWins: w,
          baseLosses: l,
          baseTies: ties,
          wins: w,
          losses: l,
          ties,
          pct,
          baseGb,
          liveGb: baseGb,
          gbDelta: 0,
          basePointsFor: basePF,
          livePointsFor: basePF,
          weekScoreLabel: "",
          weekResultLabel: "",
          weekSource: "none",
          cutlineShift: baseRank <= playoffTeams ? "safe" : "out",
          cutlineGap: null,
        };
      })
      .sort((a, b) => a.baseRank - b.baseRank);

    if (rows.length > playoffTeams) {
      const safeRef = rows[playoffTeams - 1];
      const outRef = rows[playoffTeams];
      for (const r of rows) {
        r.cutlineGap = r.liveRank <= playoffTeams
          ? Number((((r.wins - outRef.wins) + (outRef.losses - r.losses)) / 2).toFixed(1))
          : Number((((r.wins - safeRef.wins) + (safeRef.losses - r.losses)) / 2).toFixed(1));
      }
    }

    const byTeamId = Object.create(null);
    for (const r of rows) byTeamId[String(r.teamId)] = r;
    return {
      requestedMode: mode || "official",
      effectiveMode: "official",
      liveAvailable: false,
      rows,
      byTeamId,
      movedCount: 0,
      enteredTeams: [],
      droppedTeams: [],
      leader: rows[0] || null,
    };
  }

  function hasNonZeroScore(m) {
    return safeNum(m?.scoreA) !== 0 || safeNum(m?.scoreB) !== 0 || safeNum(m?.ties) !== 0;
  }

  function computeLiveStandings(opts) {
    const {
      teams = [],
      liveMatchups = [],
      projectedByPair = null,
      rules = {},
      completedWeeks = 0,
      currentWeek = 0,
      mode = "live",
    } = opts || {};

    const safeTeams = Array.isArray(teams) ? teams.filter(Boolean) : [];
    const playoffTeams = Math.max(1, Math.trunc(safeNum(rules.playoffTeams, 6)));
    const reqMode = (mode === "projected" || mode === "official") ? mode : "live";
    const curWkNum = safeNum(currentWeek, 0);
    const doneWkNum = safeNum(completedWeeks, 0);
    const isSingleWin = Boolean(rules.isOneWin || rules.isPoints || rules.isHighScore);
    const isPoints = Boolean(rules.isPoints || rules.isHighScore);
    const catCount = Math.max(0, Math.trunc(safeNum(rules.catCount, Array.isArray(rules.categories) ? rules.categories.length : 0)));

    // Keep only matchups matching currentWeek (when week field is present) to prevent rollover double-counting
    const alignedMatchups = Array.isArray(liveMatchups)
      ? liveMatchups.filter((m) => m && (m.week == null || safeNum(m.week, curWkNum) === curWkNum))
      : [];

    // Guard against Monday rollover where Yahoo already rolled week N into official W-L-T
    const looksAlreadyRolled = curWkNum > 0 && (
      isSingleWin
        ? safeTeams.some((t) => (safeNum(t.wins) + safeNum(t.losses) + safeNum(t.ties)) >= curWkNum)
        : (catCount > 0 && safeTeams.some((t) => (safeNum(t.wins) + safeNum(t.losses) + safeNum(t.ties)) >= curWkNum * catCount))
    );

    const isEligible = !rules.isSeasonLong
      && !rules.isPreDraft
      && alignedMatchups.length > 0
      && curWkNum > doneWkNum
      && !looksAlreadyRolled;

    if (!isEligible || reqMode === "official") {
      const fb = buildOfficialFallback(safeTeams, playoffTeams, reqMode);
      if (isEligible) {
        const hasLive = alignedMatchups.some(hasNonZeroScore);
        fb.liveAvailable = hasLive || alignedMatchups.some((m) => Boolean(lookupPair(projectedByPair, m)));
      }
      return fb;
    }

    const hasAnyLiveScore = alignedMatchups.some(hasNonZeroScore);
    const hasAnyProj = alignedMatchups.some((m) => Boolean(lookupPair(projectedByPair, m)));

    if ((reqMode === "live" && !hasAnyLiveScore) || (reqMode === "projected" && !hasAnyProj && !hasAnyLiveScore)) {
      return buildOfficialFallback(safeTeams, playoffTeams, reqMode);
    }

    const effectiveMode = (reqMode === "projected" && !hasAnyProj) ? "live" : reqMode;

    const matchupByTeam = new Map();
    for (const m of alignedMatchups) {
      matchupByTeam.set(String(m.teamAId), { m, isA: true });
      matchupByTeam.set(String(m.teamBId), { m, isA: false });
    }

    const rows = safeTeams.map((t, idx) => {
      const baseRank = safeNum(t.rank, idx + 1);
      const baseW = safeNum(t.wins, 0);
      const baseL = safeNum(t.losses, 0);
      const baseT = safeNum(t.ties, 0);
      const baseGb = safeNum(t.gb, 0);
      const basePF = t.pointsFor != null && Number.isFinite(Number(t.pointsFor)) ? Number(t.pointsFor) : null;

      let addW = 0;
      let addL = 0;
      let addT = 0;
      let livePF = basePF;
      let weekScoreLabel = "";
      let weekResultLabel = "";
      let weekSource = "none";

      const entry = matchupByTeam.get(String(t.id));
      if (entry) {
        const { m, isA } = entry;
        let mySc = safeNum(isA ? m.scoreA : m.scoreB, 0);
        let oppSc = safeNum(isA ? m.scoreB : m.scoreA, 0);
        let ties = safeNum(m.ties, 0);
        let usedSource = "live";

        if (reqMode === "projected") {
          const hit = lookupPair(projectedByPair, m);
          if (hit && hit.proj) {
            const p = hit.proj;
            const takeA = hit.flipped ? !isA : isA;
            mySc = safeNum(takeA ? p.scoreA : p.scoreB, mySc);
            oppSc = safeNum(takeA ? p.scoreB : p.scoreA, oppSc);
            ties = safeNum(p.ties, 0);
            usedSource = "projected";
          } else if (mySc === 0 && oppSc === 0 && ties === 0) {
            usedSource = "none";
          }
        } else if (mySc === 0 && oppSc === 0 && ties === 0) {
          usedSource = "none";
        }

        if (usedSource !== "none") {
          weekSource = usedSource;
          if (isSingleWin) {
            if (mySc > oppSc + 1e-9) {
              addW = 1;
              weekResultLabel = "W";
            } else if (mySc + 1e-9 < oppSc) {
              addL = 1;
              weekResultLabel = "L";
            } else {
              addT = 1;
              weekResultLabel = "T";
            }
            if (isPoints) {
              livePF = Number(((basePF ?? 0) + mySc).toFixed(1));
              weekScoreLabel = `${mySc.toFixed(1)}-${oppSc.toFixed(1)}`;
            } else {
              weekScoreLabel = `${mySc}-${oppSc}${ties ? `-${ties}` : ""}`;
            }
          } else {
            addW = mySc;
            addL = oppSc;
            addT = ties;
            weekScoreLabel = `${mySc}-${oppSc}${ties ? `-${ties}` : ""}`;
            weekResultLabel = mySc > oppSc ? "W" : mySc < oppSc ? "L" : "T";
          }
        }
      }

      const wins = baseW + addW;
      const losses = baseL + addL;
      const ties = baseT + addT;
      const total = wins + losses + ties;
      const pct = total > 0 ? (wins + 0.5 * ties) / total : 0;

      return {
        teamId: t.id,
        teamName: String(t.name || ""),
        baseRank,
        liveRank: baseRank,
        rankDelta: 0,
        baseWins: baseW,
        baseLosses: baseL,
        baseTies: baseT,
        wins,
        losses,
        ties,
        pct,
        baseGb,
        liveGb: baseGb,
        gbDelta: 0,
        basePointsFor: basePF,
        livePointsFor: livePF,
        weekScoreLabel,
        weekResultLabel,
        weekSource,
        cutlineShift: "out",
        cutlineGap: null,
      };
    });

    rows.sort((a, b) => {
      if (Math.abs(b.pct - a.pct) > 1e-9) return b.pct - a.pct;
      if (isPoints) {
        const pfDiff = safeNum(b.livePointsFor, 0) - safeNum(a.livePointsFor, 0);
        if (Math.abs(pfDiff) > 1e-9) return pfDiff;
      } else {
        if (b.wins !== a.wins) return b.wins - a.wins;
      }
      return a.baseRank - b.baseRank;
    });

    const leader = rows[0] || null;
    const enteredTeams = [];
    const droppedTeams = [];
    let movedCount = 0;

    rows.forEach((r, idx) => {
      r.liveRank = idx + 1;
      r.rankDelta = r.baseRank - r.liveRank;
      if (r.rankDelta !== 0) movedCount += 1;
      if (leader) {
        r.liveGb = Math.max(0, Number((((leader.wins - r.wins) + (r.losses - leader.losses)) / 2).toFixed(1)));
        r.gbDelta = Number((r.liveGb - r.baseGb).toFixed(1));
      }
      if (rows.length > playoffTeams) {
        const wasIn = r.baseRank <= playoffTeams;
        const nowIn = r.liveRank <= playoffTeams;
        if (!wasIn && nowIn) {
          r.cutlineShift = "entered";
          enteredTeams.push(r);
        } else if (wasIn && !nowIn) {
          r.cutlineShift = "dropped";
          droppedTeams.push(r);
        } else {
          r.cutlineShift = nowIn ? "safe" : "out";
        }
      } else {
        r.cutlineShift = "safe";
      }
    });

    if (rows.length > playoffTeams) {
      const safeRef = rows[playoffTeams - 1];
      const outRef = rows[playoffTeams];
      for (const r of rows) {
        r.cutlineGap = r.liveRank <= playoffTeams
          ? Number((((r.wins - outRef.wins) + (outRef.losses - r.losses)) / 2).toFixed(1))
          : Number((((r.wins - safeRef.wins) + (safeRef.losses - r.losses)) / 2).toFixed(1));
      }
    }

    const byTeamId = Object.create(null);
    for (const r of rows) byTeamId[String(r.teamId)] = r;

    return {
      requestedMode: reqMode,
      effectiveMode,
      liveAvailable: true,
      rows,
      byTeamId,
      movedCount,
      enteredTeams,
      droppedTeams,
      leader,
    };
  }

  function formatRankDeltaBadge(delta) {
    const n = Math.trunc(safeNum(delta, 0));
    if (n > 0) return `<span class="pill pill-green" style="font-size:0.68rem;padding:1px 5px;" title="較官方排名上升 ${n} 名">▲${escHtml(fmtSignedInt(n))}</span>`;
    if (n < 0) return `<span class="pill pill-red" style="font-size:0.68rem;padding:1px 5px;" title="較官方排名下降 ${Math.abs(n)} 名">▼${escHtml(fmtSignedInt(n))}</span>`;
    return `<span class="muted-xs" title="名次持平">—</span>`;
  }

  function formatCutlineBadge(entry, playoffTeams) {
    if (!entry) return "";
    const n = Math.max(1, Math.trunc(safeNum(playoffTeams, 6)));
    if (entry.cutlineShift === "entered") {
      return `<span class="pill pill-green" style="font-size:0.68rem;padding:1px 6px;">🔥 搶進前 ${escHtml(n)}</span>`;
    }
    if (entry.cutlineShift === "dropped") {
      return `<span class="pill pill-red" style="font-size:0.68rem;padding:1px 6px;">⚠️ 跌出前 ${escHtml(n)}</span>`;
    }
    return "";
  }

  function buildHeroLiveRankPill(liveEntry, projEntry, rules) {
    if (!liveEntry || (rules && (rules.isSeasonLong || rules.isPreDraft))) return "";
    const playoffTeams = Math.max(1, Math.trunc(safeNum(rules?.playoffTeams, 6)));
    const deltaStr = liveEntry.rankDelta !== 0
      ? ` (${liveEntry.rankDelta > 0 ? "▲" : "▼"}${fmtSignedInt(liveEntry.rankDelta)})`
      : "";
    const parts = [`⚡ 即時 #${liveEntry.liveRank}${deltaStr}`];
    if (projEntry && projEntry.weekSource === "projected") {
      parts.push(`🔮 預估 #${projEntry.liveRank}`);
    }
    if (liveEntry.cutlineGap != null && Number.isFinite(liveEntry.cutlineGap)) {
      const gapPrefix = liveEntry.liveRank <= playoffTeams ? "領先晉級線 " : `距前 ${playoffTeams} `;
      parts.push(`${gapPrefix}${fmtSignedFloat1(liveEntry.cutlineGap)} 勝`);
    }
    const cls = liveEntry.cutlineShift === "entered"
      ? "pill-green"
      : liveEntry.cutlineShift === "dropped"
        ? "pill-red"
        : liveEntry.rankDelta > 0
          ? "pill-green"
          : liveEntry.rankDelta < 0
            ? "pill-amber"
            : "pill-purple";
    return `<span class="pill ${cls}" id="heroLiveRankPill">${escHtml(parts.join(" · "))}</span>`;
  }

  const api = {
    computeLiveStandings,
    formatRankDeltaBadge,
    formatCutlineBadge,
    buildHeroLiveRankPill,
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.__BASKETHUB__ = Object.assign(root.__BASKETHUB__ || {}, api);
  }
})(typeof window !== "undefined" ? window : globalThis);
