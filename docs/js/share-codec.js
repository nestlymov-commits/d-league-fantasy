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

  const MAX_SIDE_PLAYERS = 6;
  const MAX_PUNT_CATS = 8;
  const NUMERIC_ID_RE = /^\d{1,10}$/;
  const ALLOWED_PUNT_CATS = new Set([
    "fgPct", "ftPct", "tpm", "pts", "reb", "ast", "st", "blk", "to",
    "oreb", "dreb", "tpa", "tpPct", "ato", "dd", "td", "pf", "min",
  ]);

  function sanitizeIdList(rawList) {
    const out = [];
    const seen = new Set();
    for (const item of rawList || []) {
      const s = String(item || "").trim();
      if (!NUMERIC_ID_RE.test(s) || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
      if (out.length >= MAX_SIDE_PLAYERS) break;
    }
    return out;
  }

  function sanitizePuntList(rawList) {
    const out = [];
    const seen = new Set();
    for (const item of rawList || []) {
      const s = String(item || "").trim();
      if (!ALLOWED_PUNT_CATS.has(s) || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
      if (out.length >= MAX_PUNT_CATS) break;
    }
    return out;
  }

  function encodeCompareHash(opts) {
    const cfg = opts || {};
    const sideA = sanitizeIdList(cfg.sideAIds);
    const sideB = sanitizeIdList(cfg.sideBIds);
    if (!sideA.length && !sideB.length) return "";
    const punts = sanitizePuntList(cfg.puntCats);
    let hash = `#cmp=a:${sideA.join(",")}|b:${sideB.join(",")}`;
    if (punts.length) hash += `&p=${punts.join(",")}`;
    return hash;
  }

  function decodeCompareHash(hashStr) {
    const raw = String(hashStr || "").trim();
    if (!raw || raw.length > 512) return null;
    const stripped = raw.startsWith("#") ? raw.slice(1) : raw;
    if (!stripped.startsWith("cmp=")) return null;
    const body = stripped.slice(4);
    const [pairPart, ...restParts] = body.split("&");
    const segments = String(pairPart || "").split("|");
    let rawA = [];
    let rawB = [];
    for (const seg of segments) {
      if (seg.startsWith("a:")) {
        rawA = seg.slice(2).split(",");
      } else if (seg.startsWith("b:")) {
        rawB = seg.slice(2).split(",");
      }
    }
    let rawP = [];
    for (const extra of restParts) {
      if (extra.startsWith("p=")) {
        rawP = extra.slice(2).split(",");
      }
    }
    const sideAIds = sanitizeIdList(rawA);
    const sideBIds = sanitizeIdList(rawB);
    if (!sideAIds.length && !sideBIds.length) return null;
    return {
      sideAIds,
      sideBIds,
      puntCats: sanitizePuntList(rawP),
    };
  }

  return {
    MAX_SIDE_PLAYERS,
    ALLOWED_PUNT_CATS,
    encodeCompareHash,
    decodeCompareHash,
  };
});
