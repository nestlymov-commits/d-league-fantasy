(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.__BASKETHUB__ = Object.assign(root.__BASKETHUB__ || {}, api);
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const CUSTOM_ROSTER_KEY = "baskethub_custom_roster_v1";
  const MAX_CUSTOM_ROSTER = 30;

  function loadCustomRosterNames(storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store || typeof store.getItem !== "function") return [];
    try {
      const raw = store.getItem(CUSTOM_ROSTER_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr)
        ? arr.map((s) => String(s || "").trim()).filter(Boolean).slice(0, MAX_CUSTOM_ROSTER)
        : [];
    } catch {
      return [];
    }
  }

  function saveCustomRosterNames(names, storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    const clean = [];
    const seen = new Set();
    for (const raw of names || []) {
      const nm = String(raw || "").trim();
      const key = nm.toLowerCase();
      if (!nm || seen.has(key)) continue;
      seen.add(key);
      clean.push(nm);
      if (clean.length >= MAX_CUSTOM_ROSTER) break;
    }
    if (store && typeof store.setItem === "function") {
      try { store.setItem(CUSTOM_ROSTER_KEY, JSON.stringify(clean)); } catch {}
    }
    return clean;
  }

  function normalizePlayerMatchKey(raw) {
    return String(raw || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function stripNameSuffix(norm) {
    return String(norm || "").replace(/\s+(?:jr|sr|ii|iii|iv|v)$/i, "").trim();
  }

  function matchPlayersFromPool(rawNames, pool) {
    const list = Array.isArray(pool) ? pool : [];
    const exactMap = new Map();
    const nosufMap = new Map();
    for (const p of list) {
      const nk = normalizePlayerMatchKey(p.player);
      if (!nk) continue;
      if (!exactMap.has(nk)) exactMap.set(nk, p);
      const ns = stripNameSuffix(nk);
      if (ns && !nosufMap.has(ns)) nosufMap.set(ns, p);
    }
    const matched = [];
    const unmatched = [];
    const seenIds = new Set();
    for (const raw of rawNames || []) {
      const label = String(raw || "").trim();
      if (!label) continue;
      const nk = normalizePlayerMatchKey(label);
      if (!nk) continue;
      let hit = exactMap.get(nk) || nosufMap.get(stripNameSuffix(nk)) || null;
      if (!hit && nk.length >= 4) {
        const cands = list.filter((p) => normalizePlayerMatchKey(p.player).includes(nk));
        if (cands.length === 1) hit = cands[0];
      }
      if (hit) {
        const dedupKey = hit.yahooId ? `id:${hit.yahooId}` : `nm:${normalizePlayerMatchKey(hit.player)}`;
        if (!seenIds.has(dedupKey)) {
          seenIds.add(dedupKey);
          matched.push(hit);
        }
      } else {
        unmatched.push(label);
      }
    }
    return { matched, unmatched };
  }

  function aggregateRosterAvgStats(roster) {
    const totals = { fgm: 0, fga: 0, ftm: 0, fta: 0, tpm: 0, pts: 0, reb: 0, ast: 0, st: 0, blk: 0, to: 0 };
    for (const p of roster || []) {
      const a = p.avg || p;
      totals.fgm += Number(a.fgm) || 0;
      totals.fga += Number(a.fga) || 0;
      totals.ftm += Number(a.ftm) || 0;
      totals.fta += Number(a.fta) || 0;
      totals.tpm += Number(a.tpm) || 0;
      totals.pts += Number(a.pts) || 0;
      totals.reb += Number(a.reb) || 0;
      totals.ast += Number(a.ast) || 0;
      totals.st += Number(a.st) || 0;
      totals.blk += Number(a.blk) || 0;
      totals.to += Number(a.to) || 0;
    }
    return {
      fgm: Number(totals.fgm.toFixed(1)),
      fga: Number(totals.fga.toFixed(1)),
      fgPct: totals.fga > 0 ? Number((totals.fgm / totals.fga).toFixed(3)) : 0,
      ftm: Number(totals.ftm.toFixed(1)),
      fta: Number(totals.fta.toFixed(1)),
      ftPct: totals.fta > 0 ? Number((totals.ftm / totals.fta).toFixed(3)) : 0,
      tpm: Number(totals.tpm.toFixed(1)),
      pts: Number(totals.pts.toFixed(1)),
      reb: Number(totals.reb.toFixed(1)),
      ast: Number(totals.ast.toFixed(1)),
      st: Number(totals.st.toFixed(1)),
      blk: Number(totals.blk.toFixed(1)),
      to: Number(totals.to.toFixed(1)),
    };
  }

  return {
    CUSTOM_ROSTER_KEY,
    MAX_CUSTOM_ROSTER,
    loadCustomRosterNames,
    saveCustomRosterNames,
    normalizePlayerMatchKey,
    stripNameSuffix,
    matchPlayersFromPool,
    aggregateRosterAvgStats,
  };
});
