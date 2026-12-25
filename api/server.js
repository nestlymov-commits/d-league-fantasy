"use strict";

const express = require("express");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { LeagueError, fetchPublicYahooLeague } = require("./yahooParser");

const app = express();
const PORT = Number.parseInt(process.env.PORT || "8080", 10);
const HOST = process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1";
const DB_ID = process.env.FIRESTORE_DATABASE_ID || "dleague-api-db";
const CACHE_COLLECTION = "league_cache";
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MIN_REFRESH_INTERVAL_MS = 60 * 1000; // 60 seconds cooldown on ?refresh=1
const MAX_PAYLOAD_BYTES = 850 * 1024; // stay safely below Firestore 1 MiB doc limit

const l1Cache = new Map();
const inFlight = new Map();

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
  const ttlMs = isPartial ? 60 * 1000 : CACHE_TTL_MS; // short 1-min TTL if partial, never poison 15-min cache
  const expiresAt = fetchedAt + ttlMs;
  const entry = { leagueId, fetchedAt, expiresAt, data };
  l1Cache.set(leagueId, entry);
  pruneL1Cache();

  if (isPartial) {
    console.warn(`[WARN] League ${leagueId} marked partialData; skipping Firestore 15m cache write.`);
    return entry;
  }

  const db = getDb();
  if (!db) return entry;

  let toStore = data;
  let payloadJson = JSON.stringify(toStore);
  if (Buffer.byteLength(payloadJson, "utf8") > MAX_PAYLOAD_BYTES && toStore.faPool && Array.isArray(toStore.faPool.players)) {
    toStore = {
      ...toStore,
      faPool: {
        ...toStore.faPool,
        players: toStore.faPool.players.slice(0, 40),
        count: Math.min(toStore.faPool.count || 0, 40),
      },
    };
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

async function getLeagueCoalesced(leagueId, forceRefresh) {
  // Check inFlight synchronously BEFORE any await to eliminate cold-start TOCTOU races
  if (inFlight.has(leagueId)) {
    const shared = await inFlight.get(leagueId);
    return {
      cached: true,
      cacheAgeSec: Math.max(0, Math.round((Date.now() - shared.fetchedAt) / 1000)),
      ttlSec: Math.round(CACHE_TTL_MS / 1000),
      data: shared.data,
    };
  }

  const job = (async () => {
    const now = Date.now();
    const existing = await readCache(leagueId);
    if (existing && existing.expiresAt > now) {
      const canRefresh = forceRefresh && now - existing.fetchedAt > MIN_REFRESH_INTERVAL_MS;
      if (!canRefresh) {
        return { entry: existing, cached: true };
      }
    }
    const data = await fetchPublicYahooLeague(leagueId);
    const entry = await writeCache(leagueId, data);
    return { entry, cached: false };
  })();

  const entryPromise = job.then((r) => r.entry);
  entryPromise.catch(() => {});
  inFlight.set(leagueId, entryPromise);
  try {
    const res = await job;
    return {
      cached: res.cached,
      cacheAgeSec: res.cached ? Math.max(0, Math.round((Date.now() - res.entry.fetchedAt) / 1000)) : 0,
      ttlSec: Math.round(CACHE_TTL_MS / 1000),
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

// Permissive CORS for read-only public Yahoo league proxy (no cookies/auth)
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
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
    now: new Date().toISOString(),
  });
});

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
      message: "請輸入有效的純數字 Yahoo League ID（1～10 碼，例如 1116）。",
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
    return res.json(result);
  } catch (err) {
    if (err instanceof LeagueError) {
      return res.status(err.status).json({
        error: err.code,
        message: err.message,
      });
    }
    console.error(`[ERROR] /api/league?id=${leagueId}:`, err);
    return res.status(502).json({
      error: "YAHOO_FETCH_FAILED",
      message: "目前無法連線 Yahoo Fantasy 讀取該聯盟資料，請稍後再試。",
    });
  }
});

app.use((_req, res) => {
  res.status(404).json({ error: "NOT_FOUND", message: "Endpoint not found." });
});

app.listen(PORT, HOST, () => {
  console.log(`dleague-api listening on http://${HOST}:${PORT} (db=${DB_ID})`);
});
