"use strict";

const LEAGUE_META_TRUST_MS = 24 * 60 * 60 * 1000; // 24 hours; prevents cross-season stale currentWeek
const SHORT_WEEK_CACHE_TTL_MS = 60 * 1000; // 60s L1-only TTL when week completion cannot be proven

function resolveTrustedLeagueMeta(leagueEntry, now = Date.now(), maxAgeMs = LEAGUE_META_TRUST_MS) {
  if (!leagueEntry || typeof leagueEntry !== "object") {
    return { settings: null, currentWeek: null };
  }
  const fetchedAt = Number(leagueEntry.fetchedAt);
  if (!Number.isFinite(fetchedAt) || fetchedAt <= 0 || (now - fetchedAt) > maxAgeMs) {
    return { settings: null, currentWeek: null };
  }
  const rawCurWeek = Number(leagueEntry.data?.meta?.currentWeek);
  const currentWeek = Number.isInteger(rawCurWeek) && rawCurWeek >= 1 ? rawCurWeek : null;
  return {
    settings: leagueEntry.data?.settings || null,
    currentWeek,
  };
}

function shouldPersistWeekMatchups({ week, leagueCurWeek, matchups }) {
  const wk = Number(week);
  const curWk = Number(leagueCurWeek);
  if (!Number.isInteger(wk) || wk < 1 || wk > 30) return false;
  if (!Number.isInteger(curWk) || curWk < 2) return false;
  if (wk >= curWk) return false;
  if (!Array.isArray(matchups) || matchups.length === 0) return false;
  return matchups.some((m) => m && (m.statsA != null || Number(m.scoreA) > 0 || Number(m.scoreB) > 0));
}

module.exports = {
  LEAGUE_META_TRUST_MS,
  SHORT_WEEK_CACHE_TTL_MS,
  resolveTrustedLeagueMeta,
  shouldPersistWeekMatchups,
};
