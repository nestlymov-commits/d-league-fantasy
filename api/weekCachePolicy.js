"use strict";

const LEAGUE_META_TRUST_MS = 24 * 60 * 60 * 1000; // 24 hours; prevents cross-season stale currentWeek
const SHORT_WEEK_CACHE_TTL_MS = 60 * 1000; // 60s L1-only TTL when week completion cannot be proven
const GAME_HOURS_TTL_MS = 5 * 60 * 1000; // 5 minutes during Taiwan NBA live window (07:00-15:30 TST)
const OFF_PEAK_TTL_MS = 15 * 60 * 1000; // 15 minutes outside live games
const MIN_REFRESH_INTERVAL_MS = 3 * 60 * 1000; // 3 minutes hard per-league manual refresh cooldown

function isTaiwanGameHours(nowMs = Date.now()) {
  const tst = new Date(Number(nowMs) + 8 * 60 * 60 * 1000);
  const mins = tst.getUTCHours() * 60 + tst.getUTCMinutes();
  return mins >= 7 * 60 && mins <= 15 * 60 + 30;
}

function getDynamicCacheTtlMs(nowMs = Date.now()) {
  return isTaiwanGameHours(nowMs) ? GAME_HOURS_TTL_MS : OFF_PEAK_TTL_MS;
}

function getRefreshCooldownSec(fetchedAt, nowMs = Date.now()) {
  const ts = Number(fetchedAt) || 0;
  if (ts <= 0) return 0;
  return Math.max(0, Math.ceil((MIN_REFRESH_INTERVAL_MS - (Number(nowMs) - ts)) / 1000));
}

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
  GAME_HOURS_TTL_MS,
  OFF_PEAK_TTL_MS,
  MIN_REFRESH_INTERVAL_MS,
  isTaiwanGameHours,
  getDynamicCacheTtlMs,
  getRefreshCooldownSec,
  resolveTrustedLeagueMeta,
  shouldPersistWeekMatchups,
};
