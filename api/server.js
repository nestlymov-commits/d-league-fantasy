"use strict";

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const express = require("express");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { LeagueError, fetchPublicYahooLeague, fetchPublicYahooWeekMatchups, fetchPublicYahooTeamLog } = require("./yahooParser");
const {
  SHORT_WEEK_CACHE_TTL_MS,
  MIN_REFRESH_INTERVAL_MS,
  isTaiwanGameHours,
  getDynamicCacheTtlMs,
  getRefreshCooldownSec,
  resolveTrustedLeagueMeta,
  shouldPersistWeekMatchups,
} = require("./weekCachePolicy");

const app = express();
app.disable("x-powered-by");
const PORT = Number.parseInt(process.env.PORT || "8080", 10);
const HOST = process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1";
const MAX_CONCURRENT_SCRAPES = 2;
let activeScrapes = 0;
const ALLOWED_CORS_ORIGINS = new Set([
  "https://fb-yahoo-baskethub.cloud.run",
]);
const LOCAL_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://*.yimg.com https://yahoofantasysports-res.cloudinary.com https://*.yahoosports.com https://cdn.nba.com https://a.espncdn.com",
  "connect-src 'self' https://fb-yahoo-baskethub.cloud.run",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  ...(process.env.K_SERVICE ? ["upgrade-insecure-requests"] : []),
].join("; ");
const PUBLIC_DIR = fs.existsSync(path.join(__dirname, "public"))
  ? path.join(__dirname, "public")
  : path.join(__dirname, "..", "docs");
const UPSTREAM_DATA_BASE = String(process.env.UPSTREAM_DATA_BASE || "").trim().replace(/\/+$/, "");
const DATA_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const DATA_FALLBACK_TTL_MS = 60 * 1000; // retry upstream after 1 min on transient error
const DATA_FETCH_TIMEOUT_MS = 8000;
const ALLOWED_DATA_FILES = new Set([
  "all-players.js",
  "all-players.json",
  "career-history.json",
  "league-data.js",
  "league-data.json",
  "nba-dvp.js",
  "nba-dvp.json",
  "nba-news.js",
  "nba-news.json",
  "nba-schedule.js",
  "nba-schedule.json",
  "player-analytics.js",
  "player-analytics.json",
  "pregame-status.js",
  "pregame-status.json",
  "recent-form.js",
  "recent-form.json",
  "team-logs.js",
  "team-logs.json",
  "trends.js",
  "trends.json",
  "yahoo-research.js",
  "yahoo-research.json",
]);
const dataCache = new Map();
const dataInFlight = new Map();
const DB_ID = process.env.FIRESTORE_DATABASE_ID || "dleague-api-db";
const CACHE_COLLECTION = "league_cache";
const MAX_PAYLOAD_BYTES = 850 * 1024; // stay safely below Firestore 1 MiB doc limit

const l1Cache = new Map();
const inFlight = new Map();
const WEEK_CACHE_COLLECTION = "league_week_cache";
const WEEK_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days for completed historical weeks
const MAX_WEEK_L1_ENTRIES = 40;
const weekL1Cache = new Map();
const weekInFlight = new Map();

let firestoreDb = null;
let firestoreWarned = false;

function getDb() {
  if (firestoreDb) return firestoreDb;
  try {
    const adminApp = getApps().length ? getApps()[0] : initializeApp();
    firestoreDb = getFirestore(adminApp, DB_ID);
    return firestoreDb;
  } catch (err) {
    if (!firestoreWarned) {
      firestoreWarned = true;
      console.warn(`[WARN] Firestore unavailable (${DB_ID}); using L1 memory cache only: ${err.message}`);
    }
    return null;
  }
}

const MAX_L1_ENTRIES = 64;

function pruneL1Cache() {
  const now = Date.now();
  for (const [k, v] of l1Cache.entries()) {
    if (!v || v.expiresAt <= now) l1Cache.delete(k);
  }
  while (l1Cache.size > MAX_L1_ENTRIES) {
    const oldestKey = l1Cache.keys().next().value;
    if (oldestKey === undefined) break;
    l1Cache.delete(oldestKey);
  }
}

async function readCache(leagueId) {
  const now = Date.now();
  const mem = l1Cache.get(leagueId);
  if (mem && mem.expiresAt > now) {
    return mem;
  }
  const db = getDb();
  if (!db) return mem || null;

  try {
    const snap = await db.collection(CACHE_COLLECTION).doc(leagueId).get();
    if (!snap.exists) return mem || null;
    const docData = snap.data();
    if (!docData || typeof docData.payloadJson !== "string") return null;
    const entry = {
      leagueId,
      fetchedAt: Number(docData.fetchedAt) || 0,
      expiresAt: Number(docData.expiresAt) || 0,
      data: JSON.parse(docData.payloadJson),
    };
    l1Cache.set(leagueId, entry);
    pruneL1Cache();
    return entry;
  } catch (err) {
    if (!firestoreWarned) {
      firestoreWarned = true;
      console.warn(`[WARN] Firestore read failed: ${err.message}`);
    }
    return mem || null;
  }
}

async function writeCache(leagueId, data) {
  const isPartial = Boolean(data?.meta?.partialData);
  const fetchedAt = Date.now();
  const ttlMs = isPartial ? 60 * 1000 : getDynamicCacheTtlMs(fetchedAt); // 5m game hours / 15m off-peak / 1m partial
  const expiresAt = fetchedAt + ttlMs;
  const entry = { leagueId, fetchedAt, expiresAt, ttlMs, data };
  l1Cache.set(leagueId, entry);
  pruneL1Cache();

  if (isPartial) {
    console.warn(`[WARN] League ${leagueId} marked partialData; skipping Firestore cache write.`);
    return entry;
  }

  const db = getDb();
  if (!db) return entry;

  let toStore = data;
  let payloadJson = JSON.stringify(toStore);
  if (Buffer.byteLength(payloadJson, "utf8") > MAX_PAYLOAD_BYTES && Array.isArray(toStore.tradingBlock) && toStore.tradingBlock.length) {
    toStore = { ...toStore, tradingBlock: [] };
    payloadJson = JSON.stringify(toStore);
  }
  if (Buffer.byteLength(payloadJson, "utf8") > MAX_PAYLOAD_BYTES && Array.isArray(toStore.waiverWire) && toStore.waiverWire.length) {
    toStore = { ...toStore, waiverWire: [] };
    payloadJson = JSON.stringify(toStore);
  }
  if (Buffer.byteLength(payloadJson, "utf8") > MAX_PAYLOAD_BYTES && Array.isArray(toStore.transactions) && toStore.transactions.length) {
    toStore = { ...toStore, transactions: toStore.transactions.slice(0, 10) };
    payloadJson = JSON.stringify(toStore);
  }
  if (Buffer.byteLength(payloadJson, "utf8") > MAX_PAYLOAD_BYTES && toStore.faPool && Array.isArray(toStore.faPool.players)) {
    toStore = {
      ...toStore,
      faPool: {
        ...toStore.faPool,
        players: toStore.faPool.players.slice(0, 40),
        count: toStore.faPool.players.slice(0, 40).length,
      },
    };
    payloadJson = JSON.stringify(toStore);
  }
  if (Buffer.byteLength(payloadJson, "utf8") > MAX_PAYLOAD_BYTES && Array.isArray(toStore.transactions) && toStore.transactions.length) {
    toStore = { ...toStore, transactions: [] };
    payloadJson = JSON.stringify(toStore);
  }
  if (Buffer.byteLength(payloadJson, "utf8") > MAX_PAYLOAD_BYTES && toStore.draftResults) {
    toStore = { ...toStore, draftResults: null };
    payloadJson = JSON.stringify(toStore);
  }
  if (Buffer.byteLength(payloadJson, "utf8") > MAX_PAYLOAD_BYTES) {
    console.warn(`[WARN] League ${leagueId} payload exceeds ${MAX_PAYLOAD_BYTES} bytes; kept in L1 only.`);
    return entry;
  }

  try {
    await db.collection(CACHE_COLLECTION).doc(leagueId).set({
      leagueId,
      fetchedAt,
      expiresAt,
      leagueName: String(data?.meta?.leagueName || `Yahoo League ${leagueId}`).slice(0, 200),
      numTeams: Number(data?.settings?.numTeams || data?.teams?.length || 0),
      categoryCount: Number(data?.settings?.categories?.length || 0),
      payloadJson,
    });
  } catch (err) {
    console.warn(`[WARN] Firestore write failed for league ${leagueId}: ${err.message}`);
  }
  return entry;
}

const negCache = new Map();
const NEG_CACHE_TTL_MS = 90 * 1000;
const MAX_NEG_CACHE_ENTRIES = 500;

function readNegCache(leagueId) {
  const rec = negCache.get(leagueId);
  if (!rec) return null;
  if (rec.expiresAt <= Date.now()) {
    negCache.delete(leagueId);
    return null;
  }
  return rec.err;
}

function writeNegCache(leagueId, err) {
  negCache.set(leagueId, { err, expiresAt: Date.now() + NEG_CACHE_TTL_MS });
  while (negCache.size > MAX_NEG_CACHE_ENTRIES) {
    const oldest = negCache.keys().next().value;
    if (oldest === undefined) break;
    negCache.delete(oldest);
  }
}

async function getLeagueCoalesced(leagueId, forceRefresh) {
  const negErr = readNegCache(leagueId);
  if (negErr) throw negErr;

  // Check inFlight synchronously BEFORE any await to eliminate cold-start TOCTOU races
  if (inFlight.has(leagueId)) {
    const shared = await inFlight.get(leagueId);
    const now = Date.now();
    return {
      cached: true,
      cacheAgeSec: Math.max(0, Math.round((now - shared.fetchedAt) / 1000)),
      ttlSec: Math.round((shared.ttlMs || getDynamicCacheTtlMs(now)) / 1000),
      isGameHours: isTaiwanGameHours(now),
      refreshCooldownSec: getRefreshCooldownSec(shared.fetchedAt, now),
      data: shared.data,
    };
  }

  const job = (async () => {
    const now = Date.now();
    const existing = await readCache(leagueId);
    if (existing && existing.expiresAt > now) {
      const canRefresh = forceRefresh && now - existing.fetchedAt >= MIN_REFRESH_INTERVAL_MS;
      if (!canRefresh) {
        return { entry: existing, cached: true };
      }
    }
    if (activeScrapes >= MAX_CONCURRENT_SCRAPES) {
      throw new LeagueError(
        "SERVER_BUSY",
        503,
        "目前同時查詢的公開聯盟較多，請稍候 10 秒再試。"
      );
    }
    activeScrapes += 1;
    let data;
    try {
      data = await fetchPublicYahooLeague(leagueId, {
        prevDraftResults: existing?.data?.draftResults || null,
      });
    } catch (err) {
      if (err instanceof LeagueError && err.code === "PRIVATE_OR_NOT_FOUND") {
        writeNegCache(leagueId, err);
      }
      throw err;
    } finally {
      activeScrapes = Math.max(0, activeScrapes - 1);
    }
    negCache.delete(leagueId);
    const entry = await writeCache(leagueId, data);
    return { entry, cached: false };
  })();

  const entryPromise = job.then((r) => r.entry);
  entryPromise.catch(() => {});
  inFlight.set(leagueId, entryPromise);
  try {
    const res = await job;
    const now = Date.now();
    const ttlMs = res.entry.ttlMs || Math.max(0, (res.entry.expiresAt || 0) - (res.entry.fetchedAt || 0)) || getDynamicCacheTtlMs(now);
    return {
      cached: res.cached,
      cacheAgeSec: res.cached ? Math.max(0, Math.round((now - res.entry.fetchedAt) / 1000)) : 0,
      ttlSec: Math.round(ttlMs / 1000),
      isGameHours: isTaiwanGameHours(now),
      refreshCooldownSec: getRefreshCooldownSec(res.entry.fetchedAt, now),
      data: res.entry.data,
    };
  } finally {
    inFlight.delete(leagueId);
  }
}

app.set("trust proxy", 1);

const MAX_RATE_KEYS = 1000;
const LEAGUE_WINDOW_MS = 60 * 1000;
const LEAGUE_MAX_PER_WINDOW = 20;
const REFRESH_WINDOW_MS = 5 * 60 * 1000;
const REFRESH_MAX_PER_WINDOW = 6;

const leagueHits = new Map();
const refreshHits = new Map();

function pruneRateMap(map, now, windowMs) {
  for (const [key, timestamps] of map.entries()) {
    const active = timestamps.filter((t) => now - t < windowMs);
    if (active.length) map.set(key, active);
    else map.delete(key);
  }
  while (map.size > MAX_RATE_KEYS) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

function consumeRateSlot(map, key, maxCount, windowMs) {
  const now = Date.now();
  if (map.size > MAX_RATE_KEYS) {
    pruneRateMap(map, now, windowMs);
  }
  const active = (map.get(key) || []).filter((t) => now - t < windowMs);
  if (active.length >= maxCount) {
    map.set(key, active);
    return false;
  }
  active.push(now);
  map.set(key, active);
  return true;
}

// Security headers & strict CORS allowlist (no wildcard cross-origin API leeching)
app.use((req, res, next) => {
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  res.setHeader("Content-Security-Policy", CSP_HEADER);

  const origin = String(req.headers.origin || "").trim();
  if (origin) {
    const isAllowedOrigin = ALLOWED_CORS_ORIGINS.has(origin) || (!process.env.K_SERVICE && LOCAL_ORIGIN_RE.test(origin));
    if (!isAllowedOrigin) {
      if (req.method === "OPTIONS") {
        return res.status(403).end();
      }
      if (req.path.startsWith("/api/")) {
        return res.status(403).json({
          error: "FORBIDDEN_ORIGIN",
          message: "未授權的跨網域來源。",
        });
      }
      return next();
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  return next();
});

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "dleague-api",
    cacheEntries: l1Cache.size,
    activeScrapes,
    now: new Date().toISOString(),
  });
});

function appendVary(res, token) {
  const prev = String(res.getHeader("Vary") || "").trim();
  if (!prev) {
    res.setHeader("Vary", token);
    return;
  }
  const parts = prev.split(",").map((s) => s.trim().toLowerCase());
  if (!parts.includes(token.toLowerCase())) {
    res.setHeader("Vary", `${prev}, ${token}`);
  }
}

function sendJsonMaybeGzip(req, res, payloadObj) {
  const raw = Buffer.from(JSON.stringify(payloadObj), "utf8");
  const acceptGzip = String(req.headers["accept-encoding"] || "").toLowerCase().includes("gzip");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (acceptGzip && raw.length >= 1024) {
    appendVary(res, "Accept-Encoding");
    res.setHeader("Content-Encoding", "gzip");
    return res.send(zlib.gzipSync(raw, { level: 6 }));
  }
  return res.send(raw);
}

app.get("/api/league", async (req, res) => {
  const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
  if (!consumeRateSlot(leagueHits, clientIp, LEAGUE_MAX_PER_WINDOW, LEAGUE_WINDOW_MS)) {
    res.setHeader("Retry-After", "60");
    return res.status(429).json({
      error: "RATE_LIMITED",
      message: "查詢過於頻繁，請稍候 1 分鐘再試。",
    });
  }
  const leagueId = String(req.query.id || "").trim();
  if (!/^\d{1,10}$/.test(leagueId)) {
    return res.status(400).json({
      error: "INVALID_LEAGUE_ID",
      message: "請輸入有效的純數字 Yahoo League ID（1～10 碼，例如 123456）。",
    });
  }
  const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
  if (forceRefresh && !consumeRateSlot(refreshHits, clientIp, REFRESH_MAX_PER_WINDOW, REFRESH_WINDOW_MS)) {
    res.setHeader("Retry-After", "60");
    return res.status(429).json({
      error: "RATE_LIMITED",
      message: "查詢過於頻繁，請稍候 1 分鐘再試。",
    });
  }
  try {
    const result = await getLeagueCoalesced(leagueId, forceRefresh);
    res.setHeader("Cache-Control", "public, max-age=60");
    return sendJsonMaybeGzip(req, res, result);
  } catch (err) {
    if (err instanceof LeagueError) {
      if (err.status === 503) res.setHeader("Retry-After", "10");
      return res.status(err.status).json({
        error: err.code,
        message: err.message,
      });
    }
    console.error(`[ERROR] /api/league?id=${leagueId}: ${err.message}`);
    return res.status(502).json({
      error: "YAHOO_FETCH_FAILED",
      message: "目前無法連線 Yahoo Fantasy 讀取該聯盟資料，請稍後再試。",
    });
  }
});

function pruneWeekL1Cache() {
  const now = Date.now();
  for (const [k, v] of weekL1Cache.entries()) {
    if (!v || v.expiresAt <= now) weekL1Cache.delete(k);
  }
  while (weekL1Cache.size > MAX_WEEK_L1_ENTRIES) {
    const oldest = weekL1Cache.keys().next().value;
    if (oldest === undefined) break;
    weekL1Cache.delete(oldest);
  }
}

async function getWeekMatchupsCoalesced(leagueId, week) {
  const key = `${leagueId}_w${week}`;
  if (weekInFlight.has(key)) {
    const shared = await weekInFlight.get(key);
    return {
      cached: true,
      persistLong: Boolean(shared.persistLong),
      week,
      matchups: shared.matchups,
    };
  }
  const job = (async () => {
    const now = Date.now();
    const mem = weekL1Cache.get(key);
    if (mem && mem.expiresAt > now) {
      return { cached: true, persistLong: Boolean(mem.persistLong), matchups: mem.matchups };
    }
    const db = getDb();
    if (db) {
      try {
        const snap = await db.collection(WEEK_CACHE_COLLECTION).doc(key).get();
        if (snap.exists) {
          const doc = snap.data();
          if (doc && Number(doc.expiresAt) > now && typeof doc.payloadJson === "string") {
            const parsed = JSON.parse(doc.payloadJson);
            weekL1Cache.set(key, { matchups: parsed, expiresAt: Number(doc.expiresAt), persistLong: true });
            pruneWeekL1Cache();
            return { cached: true, persistLong: true, matchups: parsed };
          }
        }
      } catch (err) {
        console.warn(`[WARN] Week cache read failed (${key}): ${err.message}`);
      }
    }
    const leagueEntry = await readCache(leagueId);
    const { settings: cachedSettings, currentWeek: leagueCurWeek } = resolveTrustedLeagueMeta(leagueEntry);
    if (activeScrapes >= MAX_CONCURRENT_SCRAPES) {
      throw new LeagueError("SERVER_BUSY", 503, "目前同時查詢的公開聯盟較多，請稍候 10 秒再試。");
    }
    activeScrapes += 1;
    let resData;
    try {
      resData = await fetchPublicYahooWeekMatchups(leagueId, week, { settings: cachedSettings });
    } finally {
      activeScrapes = Math.max(0, activeScrapes - 1);
    }
    const matchups = Array.isArray(resData.matchups) ? resData.matchups : [];
    const canPersistLong = shouldPersistWeekMatchups({ week, leagueCurWeek, matchups });
    const expiresAt = Date.now() + (canPersistLong ? WEEK_CACHE_TTL_MS : SHORT_WEEK_CACHE_TTL_MS);
    weekL1Cache.set(key, { matchups, expiresAt, persistLong: canPersistLong });
    pruneWeekL1Cache();
    if (db && canPersistLong) {
      const payloadJson = JSON.stringify(matchups);
      if (Buffer.byteLength(payloadJson, "utf8") <= MAX_PAYLOAD_BYTES) {
        try {
          await db.collection(WEEK_CACHE_COLLECTION).doc(key).set({
            leagueId: String(leagueId),
            week: Number(week),
            fetchedAt: Date.now(),
            expiresAt,
            payloadJson,
          });
        } catch (err) {
          console.warn(`[WARN] Week cache write failed (${key}): ${err.message}`);
        }
      }
    }
    return { cached: false, persistLong: canPersistLong, matchups };
  })();

  weekInFlight.set(key, job);
  try {
    const out = await job;
    return {
      cached: out.cached,
      persistLong: Boolean(out.persistLong),
      week,
      matchups: out.matchups,
    };
  } finally {
    weekInFlight.delete(key);
  }
}

app.get("/api/matchups", async (req, res) => {
  const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
  if (!consumeRateSlot(leagueHits, clientIp, LEAGUE_MAX_PER_WINDOW, LEAGUE_WINDOW_MS)) {
    res.setHeader("Retry-After", "60");
    return res.status(429).json({
      error: "RATE_LIMITED",
      message: "查詢過於頻繁，請稍候 1 分鐘再試。",
    });
  }
  const leagueId = String(req.query.id || "").trim();
  if (!/^\d{1,10}$/.test(leagueId)) {
    return res.status(400).json({
      error: "INVALID_LEAGUE_ID",
      message: "請輸入有效的純數字 Yahoo League ID（1～10 碼）。",
    });
  }
  const rawWeek = String(req.query.week || "").trim();
  const week = /^\d{1,2}$/.test(rawWeek) ? Number.parseInt(rawWeek, 10) : NaN;
  if (!Number.isFinite(week) || week < 1 || week > 30) {
    return res.status(400).json({
      error: "INVALID_WEEK",
      message: "請輸入有效的週次（1～30）。",
    });
  }
  try {
    const result = await getWeekMatchupsCoalesced(leagueId, week);
    res.setHeader("Cache-Control", result.persistLong ? "public, max-age=300" : "public, max-age=60");
    return sendJsonMaybeGzip(req, res, {
      cached: result.cached,
      week: result.week,
      matchups: result.matchups,
    });
  } catch (err) {
    if (err instanceof LeagueError) {
      if (err.status === 503) res.setHeader("Retry-After", "10");
      return res.status(err.status).json({
        error: err.code,
        message: err.message,
      });
    }
    console.error(`[ERROR] /api/matchups?id=${leagueId}&week=${week}: ${err.message}`);
    return res.status(502).json({
      error: "YAHOO_FETCH_FAILED",
      message: "目前無法讀取該歷史週次對戰資料，請稍後再試。",
    });
  }
});

const TEAM_LOG_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const TEAM_LOG_EMPTY_TTL_MS = 10 * 60 * 1000; // 10 min for empty snapshot
const MAX_TEAM_LOG_L1_ENTRIES = 40;
const TEAM_LOG_MAX_PER_WINDOW = 10;
const TEAM_LOG_WINDOW_MS = 60 * 1000;
const teamLogHits = new Map();
const teamLogL1Cache = new Map();
const teamLogInFlight = new Map();
let activeTeamLogScrapes = 0;

function pruneTeamLogL1Cache() {
  while (teamLogL1Cache.size > MAX_TEAM_LOG_L1_ENTRIES) {
    const oldest = teamLogL1Cache.keys().next().value;
    if (oldest === undefined) break;
    teamLogL1Cache.delete(oldest);
  }
}

app.get("/api/teamlog", async (req, res) => {
  const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
  if (!consumeRateSlot(teamLogHits, clientIp, TEAM_LOG_MAX_PER_WINDOW, TEAM_LOG_WINDOW_MS)) {
    res.setHeader("Retry-After", "60");
    return res.status(429).json({
      error: "RATE_LIMITED",
      message: "查詢過於頻繁，請稍候 1 分鐘再試。",
    });
  }
  const leagueId = String(req.query.id || "").trim();
  if (!/^\d{1,10}$/.test(leagueId)) {
    return res.status(400).json({
      error: "INVALID_LEAGUE_ID",
      message: "請輸入有效的純數字 Yahoo League ID（1～10 碼）。",
    });
  }
  const rawTid = String(req.query.teamId || "").trim();
  const teamId = /^\d{1,2}$/.test(rawTid) ? Number.parseInt(rawTid, 10) : NaN;
  if (!Number.isFinite(teamId) || teamId < 1 || teamId > 30) {
    return res.status(400).json({
      error: "INVALID_TEAM_ID",
      message: "請輸入有效的球隊編號（1～30）。",
    });
  }
  const leagueNegErr = readNegCache(leagueId);
  if (leagueNegErr) {
    return res.status(leagueNegErr.status).json({ error: leagueNegErr.code, message: leagueNegErr.message });
  }
  const teamNegKey = `teamlog:${leagueId}:${teamId}`;
  const teamNegErr = readNegCache(teamNegKey);
  if (teamNegErr) {
    return res.status(teamNegErr.status).json({ error: teamNegErr.code, message: teamNegErr.message });
  }
  const key = `${leagueId}:${teamId}`;
  const now = Date.now();
  const cached = teamLogL1Cache.get(key);
  if (cached && cached.expiresAt > now) {
    res.setHeader("Cache-Control", "public, max-age=600");
    return sendJsonMaybeGzip(req, res, { cached: true, ...cached.payload });
  }
  // Reject out-of-range teamId immediately when league size is already cached
  const cachedLeague = await readCache(leagueId);
  const knownNumTeams = Number(cachedLeague?.data?.settings?.numTeams || cachedLeague?.data?.teams?.length || 0);
  if (knownNumTeams > 0 && teamId > knownNumTeams) {
    return res.status(404).json({
      error: "TEAM_LOG_NOT_FOUND",
      message: "找不到該隊 Team Log（超出此聯盟球隊數）。",
    });
  }
  try {
    let promise = teamLogInFlight.get(key);
    if (!promise) {
      promise = (async () => {
        try {
          if (activeTeamLogScrapes >= 1 || activeScrapes >= MAX_CONCURRENT_SCRAPES - 1) {
            throw new LeagueError("SERVER_BUSY", 503, "目前同時查詢的公開聯盟較多，請稍候 10 秒再試。");
          }
          activeTeamLogScrapes += 1;
          activeScrapes += 1;
          let payload;
          try {
            payload = await fetchPublicYahooTeamLog(leagueId, teamId);
          } catch (err) {
            if (err instanceof LeagueError && err.code === "PRIVATE_OR_NOT_FOUND") {
              writeNegCache(leagueId, err);
            } else if (err instanceof LeagueError && err.code === "TEAM_LOG_NOT_FOUND") {
              writeNegCache(teamNegKey, err);
            }
            throw err;
          } finally {
            activeTeamLogScrapes = Math.max(0, activeTeamLogScrapes - 1);
            activeScrapes = Math.max(0, activeScrapes - 1);
          }
          const ttlMs = Array.isArray(payload.players) && payload.players.length > 0 ? TEAM_LOG_CACHE_TTL_MS : TEAM_LOG_EMPTY_TTL_MS;
          teamLogL1Cache.set(key, { payload, expiresAt: Date.now() + ttlMs });
          pruneTeamLogL1Cache();
          return { cached: false, payload };
        } finally {
          teamLogInFlight.delete(key);
        }
      })();
      promise.catch(() => {});
      teamLogInFlight.set(key, promise);
    }
    const result = await promise;
    res.setHeader("Cache-Control", "public, max-age=600");
    return sendJsonMaybeGzip(req, res, { cached: result.cached, ...result.payload });
  } catch (err) {
    if (err instanceof LeagueError) {
      if (err.status === 503) res.setHeader("Retry-After", "10");
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    console.error(`[ERROR] /api/teamlog?id=${leagueId}&teamId=${teamId}: ${err.message}`);
    return res.status(502).json({
      error: "YAHOO_FETCH_FAILED",
      message: "目前無法讀取該隊賽季貢獻履歷，請稍後再試。",
    });
  }
});

async function getStaticDataFile(filename) {
  const now = Date.now();
  const cached = dataCache.get(filename);
  if (cached && cached.expiresAt > now) {
    return {
      body: cached.body,
      gzipBody: cached.gzipBody,
      contentType: cached.contentType,
      source: cached.fromUpstream ? "upstream-cache" : "bundled-cache",
    };
  }

  // Check inFlight synchronously BEFORE any await to coalesce concurrent requests
  if (dataInFlight.has(filename)) {
    const shared = await dataInFlight.get(filename);
    return {
      body: shared.body,
      gzipBody: shared.gzipBody,
      contentType: shared.contentType,
      source: shared.source,
    };
  }

  const contentType = filename.endsWith(".json")
    ? "application/json; charset=utf-8"
    : "application/javascript; charset=utf-8";

  const job = (async () => {
    if (UPSTREAM_DATA_BASE) {
      try {
        const resp = await fetch(`${UPSTREAM_DATA_BASE}/${filename}`, {
          signal: AbortSignal.timeout(DATA_FETCH_TIMEOUT_MS),
          headers: { "User-Agent": "dleague-api/1.0" },
        });
        if (resp.ok) {
          const MAX_STATIC_BYTES = 10 * 1024 * 1024;
          const cl = Number(resp.headers.get("content-length") || 0);
          if (cl > MAX_STATIC_BYTES) {
            throw new Error(`Static response exceeds ${MAX_STATIC_BYTES} bytes`);
          }
          const buf = Buffer.from(await resp.arrayBuffer());
          if (buf.length > MAX_STATIC_BYTES) {
            throw new Error(`Static response body exceeded ${MAX_STATIC_BYTES} bytes`);
          }
          const validNonEmpty = buf.length > 0;
          let validFormat = true;
          if (filename.endsWith(".json")) {
            const head = buf.subarray(0, 64).toString("utf8").trimStart();
            validFormat = head.startsWith("{") || head.startsWith("[");
          }
          if (validNonEmpty && validFormat) {
            const gzipBody = zlib.gzipSync(buf, { level: 6 });
            const entry = {
              body: buf,
              gzipBody,
              contentType,
              fromUpstream: true,
              expiresAt: Date.now() + DATA_CACHE_TTL_MS,
            };
            dataCache.set(filename, entry);
            return { body: buf, gzipBody, contentType, source: "upstream-live" };
          }
        }
        console.warn(`[WARN] Upstream /data/${filename} invalid response (status=${resp.status})`);
      } catch (err) {
        console.warn(`[WARN] Upstream /data/${filename} fetch failed: ${err.message}`);
      }
    }

    if (cached && cached.fromUpstream) {
      const refreshed = {
        ...cached,
        expiresAt: Date.now() + DATA_FALLBACK_TTL_MS,
      };
      dataCache.set(filename, refreshed);
      return { body: refreshed.body, gzipBody: refreshed.gzipBody, contentType: refreshed.contentType, source: "upstream-stale" };
    }

    const fallbackPath = path.join(PUBLIC_DIR, "data", filename);
    const buf = await fs.promises.readFile(fallbackPath);
    const gzipBody = zlib.gzipSync(buf, { level: 6 });
    const entry = {
      body: buf,
      gzipBody,
      contentType,
      fromUpstream: false,
      expiresAt: Date.now() + DATA_FALLBACK_TTL_MS,
    };
    dataCache.set(filename, entry);
    return { body: buf, gzipBody, contentType, source: "bundled-fallback" };
  })();

  job.catch(() => {});
  dataInFlight.set(filename, job);
  try {
    return await job;
  } finally {
    dataInFlight.delete(filename);
  }
}

app.get("/data/:filename", async (req, res) => {
  const filename = String(req.params.filename || "");
  if (!ALLOWED_DATA_FILES.has(filename)) {
    return res.status(404).json({ error: "NOT_FOUND", message: "Data file not found." });
  }
  try {
    const result = await getStaticDataFile(filename);
    res.setHeader("Content-Type", result.contentType);
    res.setHeader("Cache-Control", "public, max-age=180");
    res.setHeader("X-Data-Source", result.source);
    const acceptGzip = String(req.headers["accept-encoding"] || "").toLowerCase().includes("gzip");
    if (acceptGzip && result.gzipBody) {
      appendVary(res, "Accept-Encoding");
      res.setHeader("Content-Encoding", "gzip");
      return res.send(result.gzipBody);
    }
    return res.send(result.body);
  } catch (err) {
    console.error(`[ERROR] /data/${filename}:`, err.message);
    return res.status(502).json({ error: "DATA_UNAVAILABLE", message: "Unable to load data file." });
  }
});

// Prevent non-whitelisted /data/... paths from falling through to express.static
app.use("/data", (_req, res) => {
  res.status(404).json({ error: "NOT_FOUND", message: "Data file not found." });
});

app.get("/nba", (_req, res) => {
  return res.redirect(302, "/?league=nba");
});

app.get("/l/:leagueId", (req, res) => {
  const leagueId = String(req.params.leagueId || "").trim();
  if (/^\d{1,10}$/.test(leagueId)) {
    return res.redirect(302, `/?league=${leagueId}`);
  }
  return res.status(404).send("Invalid league ID");
});

app.use(express.static(PUBLIC_DIR, {
  index: "index.html",
  dotfiles: "ignore",
  setHeaders(res, filePath) {
    if (filePath.endsWith("index.html")) {
      res.setHeader("Cache-Control", "no-cache");
    } else if (/\.(?:png|svg|ico|webp)$/i.test(filePath)) {
      res.setHeader("Cache-Control", "public, max-age=86400");
    } else {
      res.setHeader("Cache-Control", "public, max-age=300");
    }
  },
}));

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "NOT_FOUND", message: "Endpoint not found." });
});

app.use((_req, res) => {
  res.status(404).json({ error: "NOT_FOUND", message: "Endpoint not found." });
});

app.listen(PORT, HOST, () => {
  console.log(`dleague-api listening on http://${HOST}:${PORT} (db=${DB_ID}, public=${PUBLIC_DIR})`);
});
