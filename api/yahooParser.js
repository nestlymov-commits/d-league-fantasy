"use strict";

const cheerio = require("cheerio");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const YAHOO_BASE = "https://basketball.fantasysports.yahoo.com/nba";

// Canonical mapping from normalized Yahoo header tokens (uppercase, stripped of icons/*)
// to internal stat keys and display labels.
const STAT_HEADER_MAP = {
  "FG%": { key: "fgPct", label: "FG%", isPct: true },
  "FT%": { key: "ftPct", label: "FT%", isPct: true },
  "3PTM": { key: "tpm", label: "3PTM" },
  "3PM": { key: "tpm", label: "3PTM" },
  "3PT%": { key: "tpPct", label: "3PT%", isPct: true },
  "3P%": { key: "tpPct", label: "3PT%", isPct: true },
  "PTS": { key: "pts", label: "PTS" },
  "REB": { key: "reb", label: "REB" },
  "OREB": { key: "oreb", label: "OREB" },
  "DREB": { key: "dreb", label: "DREB" },
  "AST": { key: "ast", label: "AST" },
  "ST": { key: "st", label: "ST" },
  "STL": { key: "st", label: "ST" },
  "BLK": { key: "blk", label: "BLK" },
  "TO": { key: "to", label: "TO", lowerBetter: true },
  "TOV": { key: "to", label: "TO", lowerBetter: true },
  "A/TO": { key: "ato", label: "A/TO", isRatioDec: true },
  "DD": { key: "dd", label: "DD" },
  "TD": { key: "td", label: "TD" },
  "FGM": { key: "fgm", label: "FGM" },
  "FGA": { key: "fga", label: "FGA" },
  "FGMI": { key: "fgmi", label: "FGMI", lowerBetter: true },
  "FTM": { key: "ftm", label: "FTM" },
  "FTA": { key: "fta", label: "FTA" },
  "FTMI": { key: "ftmi", label: "FTMI", lowerBetter: true },
  "3PTA": { key: "tpa", label: "3PTA" },
  "3PA": { key: "tpa", label: "3PTA" },
  "PF": { key: "pf", label: "PF", lowerBetter: true },
  "MIN": { key: "min", label: "MIN" },
  "TECH": { key: "tech", label: "TECH", lowerBetter: true },
  "TF": { key: "tech", label: "TECH", lowerBetter: true },
};

// Map long category names found on Yahoo /settings page to canonical labels.
const SETTINGS_CAT_NAME_MAP = {
  "field goal percentage (fg%)": "FG%",
  "fg%": "FG%",
  "free throw percentage (ft%)": "FT%",
  "ft%": "FT%",
  "3-point shots made (3ptm)": "3PTM",
  "3-point field goals made (3ptm)": "3PTM",
  "3ptm": "3PTM",
  "3pm": "3PTM",
  "3-point percentage (3pt%)": "3PT%",
  "3pt%": "3PT%",
  "points scored (pts)": "PTS",
  "points (pts)": "PTS",
  "pts": "PTS",
  "total rebounds (reb)": "REB",
  "rebounds (reb)": "REB",
  "reb": "REB",
  "offensive rebounds (oreb)": "OREB",
  "oreb": "OREB",
  "defensive rebounds (dreb)": "DREB",
  "dreb": "DREB",
  "assists (ast)": "AST",
  "ast": "AST",
  "steals (st)": "ST",
  "steals (stl)": "ST",
  "st": "ST",
  "stl": "ST",
  "blocked shots (blk)": "BLK",
  "blocks (blk)": "BLK",
  "blk": "BLK",
  "turnovers (to)": "TO",
  "turnovers (tov)": "TO",
  "to": "TO",
  "tov": "TO",
  "assist/turnover ratio (a/to)": "A/TO",
  "a/to": "A/TO",
  "double-doubles (dd)": "DD",
  "dd": "DD",
  "triple-doubles (td)": "TD",
  "td": "TD",
  "field goals made (fgm)": "FGM",
  "fgm": "FGM",
  "field goals attempted (fga)": "FGA",
  "fga": "FGA",
  "field goals missed (fgmi)": "FGMI",
  "fgmi": "FGMI",
  "free throws made (ftm)": "FTM",
  "ftm": "FTM",
  "free throws attempted (fta)": "FTA",
  "fta": "FTA",
  "free throws missed (ftmi)": "FTMI",
  "ftmi": "FTMI",
  "3-point field goals attempted (3pta)": "3PTA",
  "3-point shots attempted (3pta)": "3PTA",
  "3pta": "3PTA",
  "personal fouls (pf)": "PF",
  "pf": "PF",
  "minutes played (min)": "MIN",
  "min": "MIN",
  "technical fouls (tech)": "TECH",
  "tech": "TECH",
};

const VALID_ROSTER_SLOTS = new Set([
  "PG", "SG", "G", "SF", "PF", "F", "C", "FC", "F/C", "GF", "G/F", "Util", "UTIL", "BN", "IL", "IL+", "NA",
]);

function normalizeRosterSlot(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (!s) return "";
  if (s === "UTIL") return "Util";
  if (s === "F/C") return "FC";
  if (s === "G/F") return "GF";
  if (s === "IL+") return "IL+";
  return s;
}

const ABBR_FIXES = {
  "N. Alexander-Walker": "Nickeil Alexander-Walker",
  "K. Caldwell-Pope": "Kentavious Caldwell-Pope",
  "S. Gilgeous-Alexander": "Shai Gilgeous-Alexander",
  "G. Antetokounmpo": "Giannis Antetokounmpo",
  "S. Mamukelashvili": "Sandro Mamukelashvili",
  "K. Towns": "Karl-Anthony Towns",
};

class LeagueError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = "LeagueError";
    this.code = code;
    this.status = status;
  }
}

const ALLOWED_LOGO_HOSTS = ["yimg.com", "yahoofantasysports-res.cloudinary.com", "yahoosports.com"];
const ALLOWED_YAHOO_HOSTS = ["yahoo.com"];

function safeHttpUrl(raw, allowedHostSuffixes = null) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:") return "";
    if (Array.isArray(allowedHostSuffixes) && allowedHostSuffixes.length) {
      const host = u.hostname.toLowerCase();
      const ok = allowedHostSuffixes.some((sfx) => host === sfx || host.endsWith(`.${sfx}`));
      if (!ok) return "";
    }
    return u.href;
  } catch {
    return "";
  }
}

const MAX_HTML_CHARS = 5 * 1024 * 1024; // 5 MiB guard against oversized HTML DoS

function loadHtmlSafe(html) {
  const raw = String(html || "");
  if (raw.length > MAX_HTML_CHARS) {
    throw new LeagueError("YAHOO_FETCH_FAILED", 502, "Yahoo 回傳頁面超過安全上限，已中止解析。");
  }
  // Normalize lone/malformed UTF-16 surrogates (mitigates parse5 CVE-2026-133245 RangeError crash)
  const safe = typeof raw.toWellFormed === "function" ? raw.toWellFormed() : raw;
  return cheerio.load(safe);
}

function getCurrentSeasonInfo(now = new Date()) {
  // NBA Fantasy season year in Yahoo URLs uses the fall starting year (e.g., 2026 for 2026-27)
  const month = now.getUTCMonth(); // 0-indexed; Aug=7, Sep=8
  const seasonYear = month >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const seasonLabel = `${seasonYear}-${String((seasonYear + 1) % 100).padStart(2, "0")}`;
  return { seasonYear, seasonLabel };
}

function formatTstNow(now = new Date()) {
  const tst = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const y = tst.getUTCFullYear();
  const m = String(tst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(tst.getUTCDate()).padStart(2, "0");
  const hh = String(tst.getUTCHours()).padStart(2, "0");
  const mm = String(tst.getUTCMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm} (TST)`;
}

function cleanText(s) {
  return String(s || "")
    .replace(/[\ue000-\uf8ff]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normHeader(s) {
  return cleanText(s).replace(/\*/g, "").replace(/\s+/g, "").toUpperCase();
}

function parseFloatVal(val) {
  const s = String(val || "").trim().replace(/[*%,]/g, "");
  if (!s || s === "-" || s === "–" || s === "N/A") return null;
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function parseIntVal(val) {
  const f = parseFloatVal(val);
  return f == null ? null : Math.round(f);
}

function parseRatio(val) {
  const s = String(val || "").trim();
  if (!s.includes("/")) return [null, null];
  const [a, b] = s.split("/", 2);
  return [parseFloatVal(a), parseFloatVal(b)];
}

function parseRecord(recStr) {
  const parts = String(recStr || "0-0-0").split("-").map((x) => Number.parseInt(x, 10) || 0);
  const [w = 0, l = 0, t = 0] = parts;
  const total = w + l + t;
  return { w, l, t, total, pct: total > 0 ? (w + t * 0.5) / total : 0 };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPrivateOrNotFoundHtml(html, finalUrl = "") {
  if (/login\.yahoo\.com/i.test(finalUrl)) return true;
  const lower = String(html || "").toLowerCase();
  const markers = [
    "you are not allowed to view this page",
    "this league is not publicly viewable",
    "not publicly viewable",
    "you are not in this league",
    "league not found",
    "there was a problem",
  ];
  return markers.some((m) => lower.includes(m));
}

async function fetchYahooHtml(url, { retries = 2, timeoutMs = 15000 } = {}) {
  const MAX_HTML_BYTES = 5 * 1024 * 1024;
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (resp.status === 404 || resp.status === 403 || resp.status === 401) {
        if (resp.status === 403 || resp.status === 401) {
          throw new LeagueError(
            "PRIVATE_OR_NOT_FOUND",
            404,
            "無法存取此 Yahoo 聯盟（可能為私人聯盟，或 Yahoo 暫時限制存取）。請確認聯盟已開啟 Make League Publicly Viewable。"
          );
        }
        throw new LeagueError(
          "PRIVATE_OR_NOT_FOUND",
          404,
          "找不到此 Yahoo 聯盟 ID，請確認數字是否正確且為本季公開聯盟。"
        );
      }
      if (resp.status === 429) {
        // Stop blind retries immediately to avoid worsening Yahoo rate-limit / IP block
        throw new LeagueError(
          "YAHOO_RATE_LIMITED",
          503,
          "Yahoo 暫時限制請求頻率，請稍候 1 分鐘再試。"
        );
      }
      if (resp.status >= 500) {
        throw new Error(`HTTP ${resp.status} from Yahoo`);
      }
      const cl = Number(resp.headers.get("content-length") || 0);
      if (cl > MAX_HTML_BYTES) {
        throw new LeagueError("YAHOO_FETCH_FAILED", 502, "Yahoo 回傳頁面體積異常，已略過解析。");
      }
      let html = "";
      if (resp.body && typeof resp.body.getReader === "function") {
        const reader = resp.body.getReader();
        const chunks = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX_HTML_BYTES) {
            await reader.cancel().catch(() => {});
            throw new LeagueError("YAHOO_FETCH_FAILED", 502, "Yahoo 回傳頁面體積異常，已略過解析。");
          }
          chunks.push(Buffer.from(value));
        }
        html = Buffer.concat(chunks).toString("utf-8");
      } else {
        const raw = await resp.text();
        if (Buffer.byteLength(raw, "utf-8") > MAX_HTML_BYTES) {
          throw new LeagueError("YAHOO_FETCH_FAILED", 502, "Yahoo 回傳頁面體積異常，已略過解析。");
        }
        html = raw;
      }
      const finalUrl = resp.url || url;
      if (!safeHttpUrl(finalUrl, ALLOWED_YAHOO_HOSTS)) {
        throw new LeagueError(
          "PRIVATE_OR_NOT_FOUND",
          404,
          "此 Yahoo 聯盟尚未公開或發生異常重導向。"
        );
      }
      return { html, finalUrl };
    } catch (err) {
      if (err instanceof LeagueError) throw err;
      lastErr = err;
      if (attempt < retries) {
        await sleep(800 * (attempt + 1));
      }
    }
  }
  throw new Error(`Failed to fetch ${url}: ${lastErr ? lastErr.message : "unknown"}`);
}

async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const workerCount = Math.min(concurrency, items.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

function extractTables($) {
  const tables = [];
  $("table").each((_, tblEl) => {
    const rows = [];
    $(tblEl)
      .find("tr")
      .each((__, trEl) => {
        // Only direct td/th inside this row (skip nested table pollution)
        const cells = [];
        $(trEl)
          .children("td, th")
          .each((___, cellEl) => {
            const $cell = $(cellEl);
            const links = [];
            let playerLinkText = "";
            $cell.find("a[href]").each((____, aEl) => {
              const href = $(aEl).attr("href") || "";
              links.push(href);
              if (!playerLinkText && /sports\.yahoo\.com\/nba\/players\/\d+/.test(href)) {
                playerLinkText = cleanText($(aEl).text());
              }
            });
            const spans = [];
            $cell.find("span").each((____, spEl) => {
              const $sp = $(spEl);
              const txt = cleanText($sp.text());
              if (txt) spans.push({ cls: $sp.attr("class") || "", text: txt });
            });
            const img = $cell.find("img[src]").first();
            cells.push({
              text: cleanText($cell.text()),
              playerLinkText,
              links,
              spans,
              img: img.length ? img.attr("src") || "" : "",
              colspan: Number.parseInt($cell.attr("colspan") || "1", 10) || 1,
            });
          });
        if (cells.length) rows.push(cells);
      });
    if (rows.length) tables.push(rows);
  });
  return tables;
}

function extractTeamId(links, leagueId) {
  const pat = new RegExp(`/nba/${leagueId}/(\\d+)(?:[/?#]|$)`);
  for (const href of links || []) {
    const m = pat.exec(href);
    if (m) return Number.parseInt(m[1], 10);
  }
  return null;
}

function extractYahooPlayerId(links) {
  for (const href of links || []) {
    const m = /sports\.yahoo\.com\/nba\/players\/(\d+)/.exec(href);
    if (m) return m[1];
  }
  return null;
}

function parsePlayerCell(cell) {
  const raw = cell && cell.text ? cell.text : "";
  if (!raw || raw.includes("Empty")) return null;
  const m = /\b([A-Z]{2,3})\s*-\s*([A-Z,]+)\b/.exec(raw);
  if (!m) return null;

  const nbaTeam = m[1].slice(0, 5);
  const positions = m[2].slice(0, 24);
  let prefix = raw.slice(0, m.index).trim();
  prefix = prefix
    .replace(/\b(No new player Notes|New Player Note|Player Note|Video Forecast)\b/gi, "")
    .replace(/[\ue000-\uf8ff]/g, " ")
    .trim();

  let status = null;
  const validStatuses = new Set(["O", "Q", "P", "D", "INJ", "OFS", "GTD", "NA"]);
  for (const sp of cell.spans || []) {
    if (/injury/i.test(sp.cls) && validStatuses.has(sp.text)) {
      status = sp.text;
      break;
    }
  }
  if (!status) {
    const sm = /(?:\s+|(?<=[a-z.]))(OFS|INJ|GTD|NA|O|Q|P|D)$/.exec(prefix);
    if (sm) {
      status = sm[1];
      prefix = prefix.slice(0, sm.index).trim();
    }
  } else {
    const sm = /(?:\s+|(?<=[a-z.]))(OFS|INJ|GTD|NA|O|Q|P|D)$/.exec(prefix);
    if (sm) prefix = prefix.slice(0, sm.index).trim();
  }

  // Strip glued Yahoo note suffixes ("New", "Player Note", "No new") when falling back to raw text
  let playerName = cleanText(cell.playerLinkText || "");
  if (!playerName) {
    playerName = cleanText(
      prefix.replace(/(?:No new player Notes|New Player Note|Player Note|Video Forecast|New)$/i, "")
    );
  }
  if (ABBR_FIXES[playerName]) playerName = ABBR_FIXES[playerName];
  if (!playerName) return null;

  return {
    player: playerName,
    yahooId: extractYahooPlayerId(cell.links),
    nbaTeam,
    positions,
    status,
  };
}

function parseLeagueName($, leagueId) {
  const h1Text = cleanText($("h1").first().text());
  if (h1Text && !/yahoo|fantasy basketball/i.test(h1Text) && h1Text.length <= 120) {
    return h1Text;
  }
  const title = cleanText($("title").first().text());
  if (title) {
    const cleaned = title
      .replace(/\|\s*Fantasy Basketball.*$/i, "")
      .replace(/-\s*Yahoo.*$/i, "")
      .trim();
    if (cleaned && cleaned.length <= 120) return cleaned;
  }
  return `Yahoo League ${leagueId}`;
}

function parseSettingsHtml(html, leagueId, seasonLabel) {
  const $ = loadHtmlSafe(html);
  const kv = new Map();
  $("table tr").each((_, tr) => {
    const cells = $(tr).children("td, th");
    if (cells.length >= 2) {
      const k = cleanText($(cells[0]).text()).replace(/:$/, "").toLowerCase();
      const v = cleanText($(cells[1]).text());
      if (k && v && !kv.has(k)) kv.set(k, v);
    }
  });

  const getSetting = (patterns) => {
    for (const pat of patterns) {
      for (const [k, v] of kv.entries()) {
        if (pat.test(k)) return v;
      }
    }
    return null;
  };

  const scoringTypeRaw = getSetting([/^scoring type$/i, /scoring/i]) || "";
  if (!scoringTypeRaw) {
    throw new LeagueError(
      "UNSUPPORTED_SCORING",
      422,
      "讀取不到此聯盟的 Scoring Type 設定，請確認 League ID 正確且已設為公開。"
    );
  }
  const isHighScore = /\bhigh\s*score\b/i.test(scoringTypeRaw);
  const isRoto = !isHighScore && /\b(roto|rotisserie)\b/i.test(scoringTypeRaw);
  const isPointsOnly = !isHighScore && !isRoto && (
    /\bpoints\s*only\b/i.test(scoringTypeRaw) ||
    (/\bpoints\b/i.test(scoringTypeRaw) && !/head-?to-?head|h2h/i.test(scoringTypeRaw) && !/categories/i.test(scoringTypeRaw))
  );
  const isH2hPoints = !isHighScore && !isRoto && !isPointsOnly &&
    /\bpoints\b/i.test(scoringTypeRaw) && !/categories/i.test(scoringTypeRaw);
  const isPoints = isHighScore || isPointsOnly || isH2hPoints;
  const isOneWin = !isPoints && !isRoto && /\bone\s*win\b/i.test(scoringTypeRaw);
  const isSeasonLong = isRoto || isPointsOnly;
  const scoringFormat = isHighScore
    ? "high_score"
    : isRoto
      ? "roto"
      : isPointsOnly
        ? "points_only"
        : isH2hPoints
          ? "h2h_points"
          : isOneWin
            ? "h2h_one_win"
            : "h2h_cat";

  // Categories
  const rawCats = getSetting([/^scoring categories$/i, /^players stat categories$/i, /stat categories/i]) || "";
  const categories = [];
  if (rawCats) {
    const parts = rawCats.split(",").map((x) => cleanText(x)).filter(Boolean);
    for (const part of parts) {
      const low = part.toLowerCase();
      let mapped = SETTINGS_CAT_NAME_MAP[low];
      if (!mapped) {
        const paren = /\(([^)]+)\)/.exec(part);
        if (paren) {
          const code = paren[1].trim().toUpperCase();
          if (STAT_HEADER_MAP[code]) mapped = STAT_HEADER_MAP[code].label;
        }
      }
      if (mapped && !categories.includes(mapped)) {
        categories.push(mapped);
      }
    }
  }

  // Roster positions
  const rawRoster = getSetting([/^roster positions$/i, /roster/i]) || "";
  const rosterPositions = [];
  if (rawRoster) {
    const parts = rawRoster.split(",").map((x) => cleanText(x)).filter(Boolean);
    for (const part of parts) {
      // Handle formats like "PG (1)", "Util", "IL+", "NA", "F/C", "G/F", "C, C"
      const m = /^(PG|SG|G|SF|PF|F|C|FC|F\/C|G\/F|GF|Util|UTIL|BN|IL\+|IL|NA)(?:\s*[x×]\s*(\d+)|\s*\((\d+)\))?$/i.exec(part);
      if (m) {
        const slot = normalizeRosterSlot(m[1]);
        const cnt = Number.parseInt(m[2] || m[3] || "1", 10) || 1;
        for (let i = 0; i < Math.min(cnt, 20); i++) rosterPositions.push(slot);
      }
    }
  }

  // Max acquisitions per week (preserve 0 as explicit "no adds allowed" and null as "unlimited")
  const rawMaxAcq = getSetting([/max acquisitions per week/i, /weekly acquisitions/i]);
  let maxAcquisitionsPerWeek = 4;
  if (rawMaxAcq != null) {
    if (/no max|unlimited/i.test(rawMaxAcq)) maxAcquisitionsPerWeek = null;
    else if (/^none$/i.test(rawMaxAcq.trim())) maxAcquisitionsPerWeek = 0;
    else {
      const n = parseIntVal(rawMaxAcq);
      if (n != null && n >= 0) maxAcquisitionsPerWeek = n;
    }
  }

  // Max acquisitions for entire season (null if unlimited/missing)
  const rawMaxAcqSeason = getSetting([/max acquisitions for entire season/i, /season acquisitions/i]);
  let maxAcquisitionsSeason = null;
  if (rawMaxAcqSeason != null && !/no max|unlimited/i.test(rawMaxAcqSeason)) {
    if (/^none$/i.test(rawMaxAcqSeason.trim())) maxAcquisitionsSeason = 0;
    else {
      const n = parseIntVal(rawMaxAcqSeason);
      if (n != null && n >= 0) maxAcquisitionsSeason = n;
    }
  }

  // Max games played (Roto / Points Only)
  const rawMaxGames = getSetting([/max games played/i, /maximum games/i]);
  let maxGamesPlayed = null;
  if (rawMaxGames != null && !/no max|unlimited|none/i.test(rawMaxGames)) {
    const n = parseIntVal(rawMaxGames);
    if (n != null && n > 0) maxGamesPlayed = n;
  }

  const weeklyDeadline = getSetting([/^weekly deadline$/i, /roster changes/i]) || "Daily - Today";
  const isWeeklyLock = /\bweekly\b/i.test(weeklyDeadline);
  const waiverType = getSetting([/^waiver type$/i]) || "Continual rolling list";
  const isContinuousWaivers = /\bcontinuous\b/i.test(waiverType);
  const rawWaiverTime = getSetting([/^waiver time$/i]);
  const waiverTimeDays = rawWaiverTime ? (parseIntVal(rawWaiverTime) ?? 1) : 1;
  const rawInjDirect = getSetting([/allow injured players.*waivers|allow injured.*il/i]);
  const allowInjuredDirectToIl = rawInjDirect ? /yes|true/i.test(rawInjDirect) : true;
  const rawTradeDeadline = getSetting([/^trade deadline$/i, /^trade end date$/i, /trade\s*(?:deadline|end\s*date)/i]);
  const tradeDeadline = rawTradeDeadline && !/no trade/i.test(rawTradeDeadline) ? rawTradeDeadline : "—";
  const tradeReview = getSetting([/^trade review$/i]) || "League Votes";
  const rawPickTrades = getSetting([/allow draft pick trades/i]);
  const allowDraftPickTrades = rawPickTrades ? /\b(yes|true)\b/i.test(rawPickTrades) : false;
  const rawKeeper = getSetting([/keeper/i]);
  const keeperEnabled = rawKeeper ? !/\b(no|none|disabled)\b/i.test(rawKeeper) : false;

  // Playoffs
  const rawPlayoffs = getSetting([/^playoffs$/i, /playoff teams/i]) || "";
  let playoffTeams = null;
  let playoffWeeks = [];
  let playoffEndDate = null;
  if (rawPlayoffs) {
    const tmMatch = /(\d+)\s*teams?/i.exec(rawPlayoffs);
    if (tmMatch) playoffTeams = Number.parseInt(tmMatch[1], 10);
    // Support "Weeks 21, 22, and 23", "Weeks 20-22", "Weeks 20, 21 and 22", "Week 23"
    const wkClause = /week(?:s)?\s+([0-9,\s–\-and]+)/i.exec(rawPlayoffs);
    if (wkClause) {
      const rangeM = /(\d+)\s*[-–]\s*(\d+)/.exec(wkClause[1]);
      if (rangeM) {
        const startW = Number.parseInt(rangeM[1], 10);
        const endW = Number.parseInt(rangeM[2], 10);
        if (Number.isFinite(startW) && Number.isFinite(endW) && endW >= startW && endW - startW <= 6) {
          for (let w = startW; w <= endW; w++) playoffWeeks.push(w);
        }
      } else {
        const nums = [...wkClause[1].matchAll(/\d+/g)]
          .map((x) => Number.parseInt(x[0], 10))
          .filter((n) => Number.isFinite(n) && n >= 1 && n <= 30);
        playoffWeeks = [...new Set(nums)].slice(0, 6);
      }
    }
    const endMatch = /ends?\s+(?:[A-Za-z]+,\s*)?([A-Za-z]+\s+\d+(?:,?\s*\d{4})?|\d{4}-\d{2}-\d{2})/i.exec(rawPlayoffs);
    if (endMatch) playoffEndDate = endMatch[1];
  }
  const rawReseed = getSetting([/playoff re-?seeding/i]);
  const playoffReseeding = rawReseed ? /\b(yes|true)\b/i.test(rawReseed) : true;
  const playoffTiebreaker = getSetting([/playoff tie-?breaker/i]) || "Higher seed wins";

  // Point weights for Points / Points Only / High Score leagues (scanned from /settings scoring table)
  let pointWeights = null;
  if (isPoints) {
    const parsedWeights = {};
    $("table tr").each((_, tr) => {
      const cells = $(tr).children("td, th");
      if (cells.length < 2) return;
      const rawName = cleanText($(cells[0]).text()).replace(/:$/, "");
      const rawVal = cleanText($(cells[1]).text());
      // Skip non-weight setting rows such as "Max Acquisitions per Week" or "Playoffs"
      const numVal = parseFloatVal(rawVal);
      if (numVal == null) return;
      const low = rawName.toLowerCase();
      let label = SETTINGS_CAT_NAME_MAP[low];
      if (!label) {
        const paren = /\(([^)]+)\)/.exec(rawName);
        if (paren && STAT_HEADER_MAP[paren[1].trim().toUpperCase()]) {
          label = STAT_HEADER_MAP[paren[1].trim().toUpperCase()].label;
        }
      }
      const statInfo = label ? STAT_HEADER_MAP[label.toUpperCase()] : null;
      if (statInfo && statInfo.key && !statInfo.isPct) {
        parsedWeights[statInfo.key] = numVal;
      }
    });
    pointWeights = Object.keys(parsedWeights).length >= 3
      ? parsedWeights
      : isHighScore
        ? { pts: 1, reb: 1, ast: 2, st: 3, blk: 3 }
        : { pts: 1, reb: 1.2, ast: 1.5, st: 3, blk: 3, to: -1 };
  }

  const catCount = categories.length || 9;
  const scoringMode = scoringFormat;
  const scoringType = isHighScore
    ? (/\bhigh\s*score\b/i.test(scoringTypeRaw) ? scoringTypeRaw : "Head-to-Head - High Score")
    : isPointsOnly
      ? (/\bpoints/i.test(scoringTypeRaw) ? scoringTypeRaw : "Points Only")
      : isH2hPoints
        ? (/\bpoints\b/i.test(scoringTypeRaw) ? scoringTypeRaw : "Head-to-Head - Points")
        : isRoto
          ? (/\(\d+-Cat\)/i.test(scoringTypeRaw) ? scoringTypeRaw : `${scoringTypeRaw} (${catCount}-Cat)`)
          : (/\(\d+-Cat\)/i.test(scoringTypeRaw) ? scoringTypeRaw : `${scoringTypeRaw} (${catCount}-Cat)`);
  const startYear = Number.parseInt(String(seasonLabel).slice(0, 4), 10) || new Date().getUTCFullYear();
  const defaultRoster = isHighScore
    ? ["G", "G", "FC", "FC", "FC", "Util", "BN", "BN", "BN", "BN", "IL+"]
    : ["PG", "SG", "G", "SF", "PF", "F", "C", "C", "FC", "Util", "Util", "BN", "BN", "IL", "IL"];

  return {
    scoringType,
    rawScoringType: scoringTypeRaw,
    scoringFormat,
    scoringMode,
    isOneWin,
    isPoints,
    isPointsOnly,
    isHighScore,
    isRoto,
    isSeasonLong,
    pointWeights,
    categories: categories.length ? categories : ["FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK", "TO"],
    rosterPositions: rosterPositions.length ? rosterPositions : defaultRoster,
    maxAcquisitionsPerWeek,
    maxAcquisitionsSeason,
    maxGamesPlayed,
    weeklyDeadline,
    isWeeklyLock,
    waiverType,
    isContinuousWaivers,
    waiverTimeDays,
    allowInjuredDirectToIl,
    tradeDeadline,
    tradeReview,
    allowDraftPickTrades,
    keeperEnabled,
    playoffTeams,
    playoffWeeks: playoffWeeks.length ? playoffWeeks : [21, 22, 23],
    playoffEndDate: playoffEndDate || `${startYear + 1}-04-11`,
    playoffReseeding,
    playoffTiebreaker,
    draftType: getSetting([/^draft type$/i]) || "",
    draftTime: getSetting([/^draft time$/i]) || "",
    lockBenchedPlayers: getSetting([/^lock benched players$/i]) || "",
    cantCutProvider: getSetting([/^can't cut list provider$/i]) || "",
    numTeams: parseIntVal(getSetting([/^max teams$/i, /teams/i]) || "") || null,
    leagueName: parseLeagueName($, leagueId),
  };
}

function parseHomeHtml(html, leagueId, settings = {}) {
  const $ = loadHtmlSafe(html);
  const tables = extractTables($);
  const leagueName = parseLeagueName($, leagueId);
  const isRoto = Boolean(settings?.isRoto || settings?.scoringFormat === "roto");
  const isPointsOnly = Boolean(settings?.isPointsOnly || settings?.scoringFormat === "points_only");
  const isSeasonLong = Boolean(settings?.isSeasonLong || isRoto || isPointsOnly);

  const teams = [];
  const seenTeamIds = new Set();
  for (const tbl of tables) {
    if (tbl.length < 3) continue;
    const hdr = tbl[0].map((c) => normHeader(c.text));
    const idxTeam = hdr.findIndex((h) => h === "TEAM");
    const idxWlt = hdr.findIndex((h) => h === "W-L-T" || h === "RECORD" || h === "W-L");
    let idxTotalPts = hdr.findIndex(
      (h) => h === "TOTALPTS" || h === "TOTAL" || h === "TOT" || h === "POINTS" || h === "PF" || h === "PTSFOR" || h === "POINTSFOR" || h === "SCORE"
    );
    if (idxTotalPts < 0 && isSeasonLong) {
      idxTotalPts = hdr.lastIndexOf("PTS");
    }
    if (idxTeam < 0) continue;
    if (!isSeasonLong && idxWlt < 0) continue;
    if (isSeasonLong && idxWlt < 0 && idxTotalPts < 0) continue;

    const idxRank = hdr.findIndex((h) => h === "RANK" || h === "#");
    const idxPct = hdr.findIndex((h) => h === "PCT" || h === "WIN%");
    const idxGb = hdr.findIndex((h) => h === "GB");
    const idxLast = hdr.findIndex((h) => h.includes("LAST"));
    const idxWaiver = hdr.findIndex((h) => h === "WAIVER" || h === "WAV");
    const idxMoves = hdr.findIndex((h) => h === "MOVES");
    const idxPf = hdr.findIndex((h) => h === "PF" || h === "PTSFOR" || h === "POINTSFOR");
    const idxPa = hdr.findIndex((h) => h === "PA" || h === "PTSAGAINST" || h === "POINTSAGAINST");
    const idxChg = hdr.findIndex((h) => h === "CHG" || h === "CHANGE");

    const statCols = [];
    if (isRoto) {
      hdr.forEach((h, idx) => {
        if (idx === idxTotalPts) return;
        const st = STAT_HEADER_MAP[h];
        if (st) statCols.push({ idx, stat: st });
      });
    }

    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (row.length <= idxTeam) continue;
      const tid = extractTeamId(row[idxTeam].links, leagueId);
      if (tid == null || seenTeamIds.has(tid)) continue;
      let wins = 0, losses = 0, ties = 0;
      if (!isSeasonLong && idxWlt >= 0 && idxWlt < row.length) {
        const wltText = row[idxWlt].text.trim();
        if (!/^\d+-\d+(?:-\d+)?$/.test(wltText)) continue;
        const parts = wltText.split("-").map((n) => Number.parseInt(n, 10));
        wins = parts[0] || 0;
        losses = parts[1] || 0;
        ties = parts[2] || 0;
      } else if (isSeasonLong && idxWlt >= 0 && idxWlt < row.length) {
        const wltText = row[idxWlt].text.trim();
        if (/^\d+-\d+(?:-\d+)?$/.test(wltText)) {
          const parts = wltText.split("-").map((n) => Number.parseInt(n, 10));
          wins = parts[0] || 0;
          losses = parts[1] || 0;
          ties = parts[2] || 0;
        }
      }
      const rank = idxRank >= 0 ? (parseIntVal(row[idxRank].text) || r) : r;
      const pctRaw = idxPct >= 0 ? parseFloatVal(row[idxPct].text) : null;
      const totalGames = wins + losses + ties;
      const pct = pctRaw != null ? pctRaw : (totalGames > 0 ? (wins + ties * 0.5) / totalGames : 0);
      const gbRaw = idxGb >= 0 ? row[idxGb].text.trim() : "";
      const gb = !gbRaw || gbRaw === "-" || gbRaw === "–" ? 0 : (parseFloatVal(gbRaw) ?? 0);
      const lastWeek = idxLast >= 0 ? row[idxLast].text.trim() : "0-0-0";
      const waiver = idxWaiver >= 0 ? (parseIntVal(row[idxWaiver].text) ?? 0) : 0;
      const moves = idxMoves >= 0 ? (parseIntVal(row[idxMoves].text) ?? 0) : 0;
      let pointsFor = idxPf >= 0 && idxPf < row.length ? parseFloatVal(row[idxPf].text) : null;
      const pointsAgainst = idxPa >= 0 && idxPa < row.length ? parseFloatVal(row[idxPa].text) : null;
      const totalPoints = isPointsOnly && idxTotalPts >= 0 && idxTotalPts < row.length
        ? parseFloatVal(row[idxTotalPts].text)
        : null;
      if (isPointsOnly && pointsFor == null && totalPoints != null) pointsFor = totalPoints;
      const rotoPoints = isRoto && idxTotalPts >= 0 && idxTotalPts < row.length ? parseFloatVal(row[idxTotalPts].text) : null;
      const rotoChange = isRoto && idxChg >= 0 && idxChg < row.length ? (parseFloatVal(row[idxChg].text) ?? 0) : 0;
      const name = cleanText(row[idxTeam].text) || `Team ${tid}`;
      const logo = safeHttpUrl(row[idxTeam].img || "", ALLOWED_LOGO_HOSTS);
      const stats = {};
      for (const sc of statCols) {
        if (sc.idx < row.length) {
          const val = parseFloatVal(row[sc.idx].text);
          if (val != null) stats[sc.stat.key] = val;
        }
      }

      seenTeamIds.add(tid);
      teams.push({
        id: tid,
        rank,
        divisionRank: rank,
        name,
        wins,
        losses,
        ties,
        pct,
        gb,
        lastWeek,
        waiver,
        moves,
        pointsFor,
        pointsAgainst,
        totalPoints,
        rotoPoints,
        rotoChange,
        logo,
        yahooTeamUrl: safeHttpUrl(`${YAHOO_BASE}/${leagueId}/${tid}`, ALLOWED_YAHOO_HOSTS),
        stats,
        catRecords: {},
        keepers: [],
        roster: [],
        weeklyHistory: [],
        recent3: { record: lastWeek || "0-0-0", pct: parseRecord(lastWeek).pct },
      });
    }
  }

  // Merge multi-division duplicate ranks cleanly into overall ranks 1..N
  if (teams.length > 0) {
    const rankSet = new Set(teams.map((t) => t.rank));
    if (rankSet.size < teams.length) {
      teams.sort((a, b) => {
        if (isRoto) return ((b.rotoPoints ?? -1) - (a.rotoPoints ?? -1)) || (a.rank - b.rank) || (a.id - b.id);
        if (isPointsOnly) return ((b.pointsFor ?? b.totalPoints ?? -1) - (a.pointsFor ?? a.totalPoints ?? -1)) || (a.rank - b.rank) || (a.id - b.id);
        return (b.pct - a.pct) || (b.wins - a.wins) || ((b.pointsFor ?? -1) - (a.pointsFor ?? -1)) || (a.rank - b.rank) || (a.id - b.id);
      });
      teams.forEach((t, idx) => { t.rank = idx + 1; });
    } else {
      teams.sort((a, b) => a.rank - b.rank);
    }
  }

  if (!teams.length) {
    throw new LeagueError(
      "PRIVATE_OR_NOT_FOUND",
      404,
      "讀取不到此聯盟的公開戰績表，請確認 League ID 正確，且聯盟已在 Yahoo 設定開啟 Make League Publicly Viewable。"
    );
  }

  // Current week detection & matchup pairings from links
  const weekNums = [];
  const pairings = [];
  const seenPairs = new Set();
  $('a[href*="matchup?week="]').each((_, aEl) => {
    const href = $(aEl).attr("href") || "";
    const wm = /week=(\d+)/.exec(href);
    const m1 = /mid1=(\d+)/.exec(href);
    const m2 = /mid2=(\d+)/.exec(href);
    if (wm) {
      const w = Number.parseInt(wm[1], 10);
      if (Number.isFinite(w)) weekNums.push(w);
      if (m1 && m2) {
        const a = Number.parseInt(m1[1], 10);
        const b = Number.parseInt(m2[1], 10);
        const key = `${w}:${Math.min(a, b)}:${Math.max(a, b)}`;
        if (!seenPairs.has(key)) {
          seenPairs.add(key);
          pairings.push({ week: w, teamAId: a, teamBId: b });
        }
      }
    }
  });
  const currentWeek = weekNums.length ? Math.max(...weekNums) : 1;
  const activePairings = pairings.filter((p) => p.week === currentWeek);

  return { leagueName, teams, currentWeek, activePairings };
}

function parseHeadToHeadTable(html, leagueId, isRecord) {
  const $ = loadHtmlSafe(html);
  const tables = extractTables($);
  const out = {};
  const detectedLabels = [];

  for (const tbl of tables) {
    if (tbl.length < 3) continue;
    const hdrRow = tbl[0];
    const mappedCols = [];
    for (let i = 0; i < hdrRow.length; i++) {
      const h = normHeader(hdrRow[i].text);
      if (h === "FGM/A" || h === "FGMA") {
        mappedCols.push({ idx: i, ratioType: "fg" });
      } else if (h === "FTM/A" || h === "FTMA") {
        mappedCols.push({ idx: i, ratioType: "ft" });
      } else if (STAT_HEADER_MAP[h]) {
        mappedCols.push({ idx: i, stat: STAT_HEADER_MAP[h] });
      }
    }
    if (mappedCols.length < 4) continue;

    for (const mc of mappedCols) {
      if (mc.stat && !detectedLabels.includes(mc.stat.label)) {
        detectedLabels.push(mc.stat.label);
      }
    }

    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      const tid = extractTeamId(row[0] && row[0].links, leagueId);
      if (tid == null) continue;
      const obj = {};
      for (const mc of mappedCols) {
        if (mc.idx >= row.length) continue;
        const txt = row[mc.idx].text.trim();
        if (mc.ratioType === "fg" && !isRecord) {
          const [fgm, fga] = parseRatio(txt);
          if (fgm != null) obj.fgm = fgm;
          if (fga != null) obj.fga = fga;
        } else if (mc.ratioType === "ft" && !isRecord) {
          const [ftm, fta] = parseRatio(txt);
          if (ftm != null) obj.ftm = ftm;
          if (fta != null) obj.fta = fta;
        } else if (mc.stat) {
          if (isRecord) {
            obj[mc.stat.key] = txt;
          } else {
            const v = parseFloatVal(txt);
            obj[mc.stat.key] =
              v == null
                ? null
                : mc.stat.isPct || mc.stat.isRatioDec
                  ? v
                  : Math.round(v);
          }
        }
      }
      out[tid] = obj;
    }
    if (Object.keys(out).length >= 2) break;
  }

  return { data: out, detectedLabels };
}

function findPlayerTableHeader(tbl) {
  for (let i = 0; i < Math.min(3, tbl.length); i++) {
    const row = tbl[i];
    // Expand colspan so column indices match actual rendered columns
    const expanded = [];
    for (const c of row) {
      const span = Math.max(1, c.colspan || 1);
      for (let s = 0; s < span; s++) expanded.push(normHeader(c.text));
    }
    const hasPlayer = expanded.some((h) => h.includes("PLAYERS") || h === "PLAYER");
    const hasFpts = expanded.some((h) => h === "FANPTS" || h === "FPTS" || h === "FANTASYPTS");
    const statCount = expanded.filter((h) => STAT_HEADER_MAP[h] || h === "FGM/A" || h === "FTM/A").length;
    if (hasPlayer && (statCount >= 3 || (hasFpts && statCount >= 1) || (hasFpts && expanded.length >= 6))) {
      const colMap = { stats: [] };
      expanded.forEach((h, idx) => {
        if (h === "POS" && colMap.slot == null) colMap.slot = idx;
        else if ((h.includes("PLAYERS") || h === "PLAYER") && colMap.player == null) colMap.player = idx;
        else if (h.includes("ROSTERSTATUS") && colMap.avail == null) colMap.avail = idx;
        else if (h === "PRE-SEASON" && colMap.preRank == null) colMap.preRank = idx;
        else if (h.startsWith("CURRENT") && colMap.rank == null) colMap.rank = idx;
        else if (h.includes("%ROS") || h === "%ROSTERED") colMap.pctRos = idx;
        else if ((h === "FANPTS" || h === "FPTS" || h === "FANTASYPTS") && colMap.fpts == null) colMap.fpts = idx;
        else if (h === "FGM/A" || h === "FGMA") colMap.fgmA = idx;
        else if (h === "FTM/A" || h === "FTMA") colMap.ftmA = idx;
        else if (STAT_HEADER_MAP[h]) colMap.stats.push({ idx, stat: STAT_HEADER_MAP[h] });
      });
      return { hdrIdx: i, hdrLen: expanded.length, colMap };
    }
  }
  return null;
}

function expandRowCells(rawRow) {
  const expanded = [];
  for (const c of rawRow) {
    expanded.push(c);
    const span = Math.max(1, c.colspan || 1);
    for (let s = 1; s < span; s++) expanded.push({ text: "", links: [], spans: [] });
  }
  return expanded;
}

function readRowStats(row, colMap) {
  const avg = {};
  if (colMap.fgmA != null && colMap.fgmA < row.length) {
    const [fgm, fga] = parseRatio(row[colMap.fgmA].text);
    avg.fgm = fgm;
    avg.fga = fga;
  }
  if (colMap.ftmA != null && colMap.ftmA < row.length) {
    const [ftm, fta] = parseRatio(row[colMap.ftmA].text);
    avg.ftm = ftm;
    avg.fta = fta;
  }
  if (colMap.fpts != null && colMap.fpts < row.length) {
    avg.fpts = parseFloatVal(row[colMap.fpts].text);
  }
  for (const sc of colMap.stats) {
    if (sc.idx < row.length) {
      avg[sc.stat.key] = parseFloatVal(row[sc.idx].text);
    }
  }
  return avg;
}

function parseRosterHtml(html) {
  const $ = loadHtmlSafe(html);
  const tables = extractTables($);
  for (const tbl of tables) {
    if (tbl.length < 4) continue;
    const found = findPlayerTableHeader(tbl);
    if (!found) continue;
    const { hdrIdx, hdrLen, colMap } = found;
    const players = [];

    for (let r = hdrIdx + 1; r < tbl.length; r++) {
      const row = expandRowCells(tbl[r]);
      if (row.length < Math.min(6, hdrLen - 3)) continue;
      const slotRaw = colMap.slot != null && colMap.slot < row.length ? row[colMap.slot].text.trim() : "";
      const slot = normalizeRosterSlot(slotRaw);
      if (!VALID_ROSTER_SLOTS.has(slot) && !VALID_ROSTER_SLOTS.has(slotRaw)) continue;
      const pinfo = parsePlayerCell(row[colMap.player]);
      if (!pinfo) continue;

      const avg = readRowStats(row, colMap);
      const curRank = colMap.rank != null && colMap.rank < row.length ? parseIntVal(row[colMap.rank].text) : null;
      const preRank = colMap.preRank != null && colMap.preRank < row.length ? parseIntVal(row[colMap.preRank].text) : null;
      const pctRos = colMap.pctRos != null && colMap.pctRos < row.length ? parseIntVal(row[colMap.pctRos].text) : null;

      players.push({
        slot,
        ...pinfo,
        isKeeper: false,
        rank: curRank,
        preRank,
        pctRos,
        avg,
      });
    }
    if (players.length) return players;
  }
  return [];
}

function parseFaPageHtml(html) {
  const $ = loadHtmlSafe(html);
  const tables = extractTables($);
  const out = [];
  for (const tbl of tables) {
    if (tbl.length < 5) continue;
    const found = findPlayerTableHeader(tbl);
    if (!found) continue;
    const { hdrIdx, colMap } = found;
    for (let r = hdrIdx + 1; r < tbl.length; r++) {
      const row = expandRowCells(tbl[r]);
      if (row.length < 8 || colMap.player >= row.length) continue;
      const pinfo = parsePlayerCell(row[colMap.player]);
      if (!pinfo) continue;
      const avg = readRowStats(row, colMap);
      const avail =
        colMap.avail != null && colMap.avail < row.length
          ? row[colMap.avail].text.trim() || "FA"
          : "FA";
      const curRank = colMap.rank != null && colMap.rank < row.length ? parseIntVal(row[colMap.rank].text) : null;
      const pctRos = colMap.pctRos != null && colMap.pctRos < row.length ? parseIntVal(row[colMap.pctRos].text) : null;

      out.push({
        ...pinfo,
        availability: avail,
        rank: curRank,
        pctRos,
        ...avg,
        avg,
      });
    }
    if (out.length) break;
  }
  return out;
}

function parseMatchupBoxscoreHtml(html, pairing, categories, isPoints = false, pointWeights = null) {
  const $ = loadHtmlSafe(html);
  const tables = extractTables($);
  const activeLabels = new Set((categories || []).map((x) => normHeader(x)));
  const bodyText = cleanText($.root().text());
  let gamesPlayedA = 0;
  let gamesRemA = 0;
  let gamesPlayedB = 0;
  let gamesRemB = 0;
  const asymMatch = bodyText.match(/(\d+)\s+Remaining\s+(\d+)\s*\/\s*(\d+)\s+Games\s+Played\s+(\d+)\s*\/\s*(\d+)\s+Remaining\s+(\d+)/i);
  if (asymMatch) {
    gamesRemA = Number.parseInt(asymMatch[1], 10) || 0;
    gamesPlayedA = Number.parseInt(asymMatch[2], 10) || 0;
    gamesPlayedB = Number.parseInt(asymMatch[4], 10) || 0;
    gamesRemB = Number.parseInt(asymMatch[6], 10) || 0;
  } else {
    const remMatches = [...bodyText.matchAll(/(\d+)\s*\/\s*(\d+)\s*\((\d+)\s*Rem\)/gi)];
    if (remMatches.length >= 2) {
      gamesPlayedA = Number.parseInt(remMatches[0][1], 10) || 0;
      gamesRemA = Number.parseInt(remMatches[0][3], 10) || 0;
      gamesPlayedB = Number.parseInt(remMatches[1][1], 10) || 0;
      gamesRemB = Number.parseInt(remMatches[1][3], 10) || 0;
    }
  }

  if (isPoints) {
    const parseCleanScore = (raw) => {
      const txt = cleanText(raw);
      if (!txt || /#|week\s*\d+|rem|\d+\/\d+|^\d+-\d+/i.test(txt)) return null;
      const m = /^(\d+(?:\.\d{1,2})?)$/.exec(txt.replace(/,/g, ""));
      if (!m) return null;
      const v = Number.parseFloat(m[1]);
      return Number.isFinite(v) && v >= 0 && v < 10000 ? v : null;
    };

    // 1. Prefer scoreboard/summary table rows referencing teamAId / teamBId directly
    let scoreA = null;
    let scoreB = null;
    for (const tbl of tables) {
      if (tbl.length < 2) continue;
      for (const row of tbl) {
        const rowLinks = row.flatMap((c) => c.links || []);
        const hasA = rowLinks.some((href) => new RegExp(`/${pairing.teamAId}(?:\\b|\\?)`).test(href));
        const hasB = rowLinks.some((href) => new RegExp(`/${pairing.teamBId}(?:\\b|\\?)`).test(href));
        if (hasA && !hasB) {
          for (let i = row.length - 1; i >= 0; i--) {
            const v = parseCleanScore(row[i].text);
            if (v != null) { scoreA = v; break; }
          }
        } else if (hasB && !hasA) {
          for (let i = row.length - 1; i >= 0; i--) {
            const v = parseCleanScore(row[i].text);
            if (v != null) { scoreB = v; break; }
          }
        }
      }
      if (scoreA != null && scoreB != null) {
        return {
          week: pairing.week,
          teamAId: pairing.teamAId,
          teamBId: pairing.teamBId,
          scoreA,
          scoreB,
          ties: 0,
          gamesPlayedA,
          gamesRemA,
          gamesPlayedB,
          gamesRemB,
          liveStatsA: null,
          liveStatsB: null,
        };
      }
    }

    // 2. Next check explicit scoreboard attributes/classes (skipping dates, ranks, week badges)
    const explicitCandidates = [];
    $("[data-tst*='score'], .MatchupScore, .TeamScore").each((_, el) => {
      const v = parseCleanScore($(el).text());
      if (v != null) explicitCandidates.push(v);
    });
    if (explicitCandidates.length >= 2) {
      return {
        week: pairing.week,
        teamAId: pairing.teamAId,
        teamBId: pairing.teamBId,
        scoreA: explicitCandidates[0],
        scoreB: explicitCandidates[1],
        ties: 0,
        gamesPlayedA,
        gamesRemA,
        gamesPlayedB,
        gamesRemB,
        liveStatsA: null,
        liveStatsB: null,
      };
    }

    // 3. Narrow fallback to Yahoo large score typography inside scoreboard/header
    const fallbackCandidates = [];
    $(".MatchupHeader [class*='Fz-xxxl'], header [class*='Fz-xxxl'], [class*='Matchup'] [class*='Fz-xxxl'], [class*='Fz-xxxl']").each((_, el) => {
      const v = parseCleanScore($(el).text());
      if (v != null) fallbackCandidates.push(v);
    });
    if (fallbackCandidates.length >= 2) {
      return {
        week: pairing.week,
        teamAId: pairing.teamAId,
        teamBId: pairing.teamBId,
        scoreA: fallbackCandidates[0],
        scoreB: fallbackCandidates[1],
        ties: 0,
        gamesPlayedA,
        gamesRemA,
        gamesPlayedB,
        gamesRemB,
        liveStatsA: null,
        liveStatsB: null,
      };
    }
  }

  for (const tbl of tables) {
    if (tbl.length < 3) continue;
    const hdrRow = expandRowCells(tbl[0]);
    const cols = [];
    for (let i = 0; i < hdrRow.length; i++) {
      const h = normHeader(hdrRow[i].text);
      if (h === "FGM/A" || h === "FGMA") cols.push({ idx: i, ratioType: "fg" });
      else if (h === "FTM/A" || h === "FTMA") cols.push({ idx: i, ratioType: "ft" });
      else if (STAT_HEADER_MAP[h]) cols.push({ idx: i, stat: STAT_HEADER_MAP[h] });
    }
    if (cols.filter((c) => c.stat).length < 4) continue;

    const dataRows = tbl.slice(1).map(expandRowCells).filter((r) => r.length >= 6);
    if (dataRows.length < 2) continue;

    const readSide = (row) => {
      const st = {};
      for (const c of cols) {
        if (c.idx >= row.length) continue;
        const txt = row[c.idx].text.trim();
        if (c.ratioType === "fg") {
          const [fgm, fga] = parseRatio(txt);
          st.fgm = fgm ?? 0;
          st.fga = fga ?? 0;
        } else if (c.ratioType === "ft") {
          const [ftm, fta] = parseRatio(txt);
          st.ftm = ftm ?? 0;
          st.fta = fta ?? 0;
        } else if (c.stat) {
          st[c.stat.key] = parseFloatVal(txt) ?? 0;
        }
      }
      return st;
    };

    const stA = readSide(dataRows[0]);
    const stB = readSide(dataRows[1]);
    let scoreA = 0;
    let scoreB = 0;
    let ties = 0;

    if (isPoints) {
      const w = (pointWeights && Object.keys(pointWeights).length)
        ? pointWeights
        : { pts: 1, reb: 1.2, ast: 1.5, st: 3, blk: 3, to: -1 };
      const sumFpts = (st) => {
        const enriched = { ...st };
        if (enriched.fgmi == null && enriched.fga != null && enriched.fgm != null) {
          enriched.fgmi = Math.max(0, enriched.fga - enriched.fgm);
        }
        if (enriched.ftmi == null && enriched.fta != null && enriched.ftm != null) {
          enriched.ftmi = Math.max(0, enriched.fta - enriched.ftm);
        }
        let tot = 0;
        for (const [k, mult] of Object.entries(w)) {
          if (enriched[k] != null && Number.isFinite(Number(enriched[k]))) {
            tot += Number(enriched[k]) * Number(mult);
          }
        }
        return Number(tot.toFixed(1));
      };
      scoreA = sumFpts(stA);
      scoreB = sumFpts(stB);
    } else {
      const catMeta = cols
        .filter((c) => c.stat && (!activeLabels.size || activeLabels.has(normHeader(c.stat.label))))
        .map((c) => c.stat);

      const exactVal = (st, s) => {
        if (s.key === "fgPct" && st.fga > 0) return st.fgm / st.fga;
        if (s.key === "ftPct" && st.fta > 0) return st.ftm / st.fta;
        return st[s.key];
      };
      for (const s of catMeta) {
        const a = exactVal(stA, s);
        const b = exactVal(stB, s);
        if (a == null || b == null || Math.abs(a - b) < 1e-12) ties++;
        else if (s.lowerBetter ? a < b : a > b) scoreA++;
        else scoreB++;
      }
    }

    return {
      week: pairing.week,
      teamAId: pairing.teamAId,
      teamBId: pairing.teamBId,
      scoreA,
      scoreB,
      ties,
      gamesPlayedA,
      gamesRemA,
      gamesPlayedB,
      gamesRemB,
      liveStatsA: stA,
      liveStatsB: stB,
    };
  }
  return null;
}

function parseTransactionsHtml(html, leagueId, teams) {
  if (!html) return [];
  const $ = loadHtmlSafe(html);
  const teamById = new Map((teams || []).map((t) => [Number(t.id), t.name]));
  const out = [];

  $("table tbody tr").each((_, trEl) => {
    if (out.length >= 25) return false;
    const $tr = $(trEl);
    const tds = $tr.children("td");
    if (tds.length < 2) return;

    const rowText = cleanText($tr.text());
    if (!rowText) return;

    const moves = [];
    const teamRefs = [];
    $tr.find("a[href]").each((__, aEl) => {
      const href = $(aEl).attr("href") || "";
      const mTeam = new RegExp(`/nba/${leagueId}/(\\d+)\\b`).exec(href);
      if (mTeam) {
        const tid = Number.parseInt(mTeam[1], 10);
        const tname = cleanText($(aEl).text()) || teamById.get(tid) || `Team ${tid}`;
        if (!teamRefs.some((x) => x.teamId === tid)) {
          teamRefs.push({ teamId: tid, teamName: tname });
        }
      }
    });

    // Extract player move lines from each cell or paragraph inside the transaction row
    $tr.find("a[href*='/nba/players/']").each((__, pEl) => {
      const $a = $(pEl);
      const href = $a.attr("href") || "";
      const idM = /\/nba\/players\/(\d+)/.exec(href);
      const yahooId = idM ? idM[1] : null;
      const playerName = ABBR_FIXES[cleanText($a.text())] || cleanText($a.text());
      if (!playerName) return;

      const $block = $a.closest("div, li, p, td");
      let $scope = $block;
      let blockText = cleanText($block.text());
      // If a single <td> separates Add/Drop lines with <br> without inner block tags, isolate the line containing this player
      if ($block.is("td") && $block.find("br").length > 0) {
        const rawHtml = $block.html() || "";
        const segs = rawHtml.split(/<br\s*\/?>/i);
        const idBoundRe = yahooId ? new RegExp(`/nba/players/${yahooId}(?=["'\\s/?#]|$)`) : null;
        const matchSeg = segs.find((s) => (idBoundRe ? idBoundRe.test(s) : s.includes(href)) || s.includes(playerName));
        if (matchSeg) {
          $scope = cheerio.load(matchSeg).root();
          blockText = cleanText($scope.text());
        }
      }
      const teamPosM = /\(([A-Z]{2,3})\s*[-–]\s*([A-Z,]+)\)/.exec(blockText);
      const nbaTeam = teamPosM ? teamPosM[1] : "";
      const positions = teamPosM ? teamPosM[2] : "";

      let action = "add";
      if (/\btrade[d]?\b/i.test(blockText) || /\btrade\b/i.test(rowText)) action = "trade";
      else if (/\bdrop(?:ped)?\b/i.test(blockText) || $scope.find("[title*='Drop'], .F-drop, [class*='drop']").length > 0) action = "drop";
      else if (/\bwaiver\b/i.test(blockText)) action = "waiver";

      let source = "";
      if (action === "add" || action === "waiver") {
        source = /\bwaivers?\b/i.test(blockText) ? "From Waivers" : "From FA";
      } else if (action === "drop") {
        source = /\bwaivers?\b/i.test(blockText) ? "To Waivers" : "To FA";
      }

      moves.push({
        action,
        player: playerName,
        yahooId,
        nbaTeam,
        positions,
        status: "",
        source,
      });
    });

    if (!moves.length) return;

    const primaryTeam = teamRefs[0] || { teamId: null, teamName: "League Move" };
    const isTrade = moves.some((m) => m.action === "trade") || teamRefs.length >= 2;
    const isDropOnly = !isTrade && moves.every((m) => m.action === "drop");
    const isAddOnly = !isTrade && moves.every((m) => m.action === "add" || m.action === "waiver");
    const type = isTrade ? "trade" : isDropOnly ? "drop" : isAddOnly ? "add" : "add_drop";

    // Last cell usually contains timestamp like "Dec 26, 2:15 pm"
    const lastCellTxt = cleanText($(tds[tds.length - 1]).text());
    const timestamp = lastCellTxt && lastCellTxt.length <= 40 ? lastCellTxt : "";

    out.push({
      type,
      timestamp,
      teamId: primaryTeam.teamId,
      teamName: teamRefs.length >= 2 ? `${teamRefs[0].teamName} ⇄ ${teamRefs[1].teamName}` : primaryTeam.teamName,
      teams: teamRefs,
      moves,
    });
  });

  return out;
}

function computeSeasonDerived(teams, categories, settings = {}) {
  const isPoints = Boolean(settings?.isPoints || settings?.isHighScore || settings?.scoringFormat === "h2h_points" || settings?.scoringFormat === "points_only" || settings?.scoringFormat === "high_score");
  const isSeasonLong = Boolean(settings?.isSeasonLong || settings?.isRoto || settings?.scoringFormat === "roto" || settings?.scoringFormat === "points_only");
  const catObjs = (categories || [])
    .map((lbl) => STAT_HEADER_MAP[normHeader(lbl)])
    .filter(Boolean);
  const allPlay = {};
  for (const t of teams) {
    let w = 0;
    let l = 0;
    let tie = 0;
    for (const opp of teams) {
      if (opp.id === t.id) continue;
      if (isPoints) {
        const aPf = t.pointsFor ?? t.totalPoints;
        const bPf = opp.pointsFor ?? opp.totalPoints;
        if (aPf == null || bPf == null || Math.abs(aPf - bPf) < 1e-9) tie++;
        else if (aPf > bPf) w++;
        else l++;
      } else {
        for (const c of catObjs) {
          const aVal =
            c.key === "fgPct" && t.stats.fga > 0
              ? t.stats.fgm / t.stats.fga
              : c.key === "ftPct" && t.stats.fta > 0
                ? t.stats.ftm / t.stats.fta
                : t.stats[c.key];
          const bVal =
            c.key === "fgPct" && opp.stats.fga > 0
              ? opp.stats.fgm / opp.stats.fga
              : c.key === "ftPct" && opp.stats.fta > 0
                ? opp.stats.ftm / opp.stats.fta
                : opp.stats[c.key];
          if (aVal == null || bVal == null || Math.abs(aVal - bVal) < 1e-12) tie++;
          else if (c.lowerBetter ? aVal < bVal : aVal > bVal) w++;
          else l++;
        }
      }
    }
    const tot = w + l + tie;
    allPlay[t.id] = tot > 0 ? (w + tie * 0.5) / tot : 0;
  }

  const ordered = [...teams].sort((a, b) => allPlay[b.id] - allPlay[a.id] || a.rank - b.rank);
  const rankMap = {};
  ordered.forEach((t, idx) => {
    rankMap[t.id] = idx + 1;
  });

  for (const t of teams) {
    const allPlayPct = allPlay[t.id] ?? 0;
    const totalGames = (t.wins || 0) + (t.losses || 0) + (t.ties || 0);
    const actualWins = (t.wins || 0) + (t.ties || 0) * 0.5;
    const expectedWins = (isSeasonLong || totalGames === 0) ? actualWins : allPlayPct * totalGames;
    const luckDelta = (isSeasonLong || totalGames === 0) ? 0 : actualWins - expectedWins;
    t.scheduleLuck = {
      allPlayPct,
      truePowerRank: rankMap[t.id] || t.rank,
      actualWins,
      expectedWins,
      luckDelta,
      isSeasonApprox: true,
    };
  }
}

async function fetchPublicYahooLeague(leagueId, opts = {}) {
  const safeId = String(leagueId || "").trim();
  if (!/^\d{1,10}$/.test(safeId)) {
    throw new LeagueError("INVALID_LEAGUE_ID", 400, "請輸入有效的純數字 Yahoo League ID（1～10 碼）。");
  }
  const { seasonYear, seasonLabel } = getCurrentSeasonInfo();
  const baseUrl = `${YAHOO_BASE}/${safeId}`;
  const nowTst = formatTstNow();

  // Fetch home + settings in parallel first to validate access & scoring type immediately
  const [homeRes, settingsRes] = await Promise.all([
    fetchYahooHtml(baseUrl),
    fetchYahooHtml(`${baseUrl}/settings`),
  ]);

  if (isPrivateOrNotFoundHtml(homeRes.html, homeRes.finalUrl) || isPrivateOrNotFoundHtml(settingsRes.html, settingsRes.finalUrl)) {
    throw new LeagueError(
      "PRIVATE_OR_NOT_FOUND",
      404,
      "此 Yahoo 聯盟尚未公開或找不到該 ID。若為你的聯盟，請盟主至 League → Settings 開啟 Make League Publicly Viewable。"
    );
  }

  const settings = parseSettingsHtml(settingsRes.html, safeId, seasonLabel);
  const home = parseHomeHtml(homeRes.html, safeId, settings);
  const teams = home.teams.sort((a, b) => a.rank - b.rank);
  const leagueName = home.leagueName || settings.leagueName || `Yahoo League ${safeId}`;
  settings.numTeams = teams.length;
  if (!settings.playoffTeams) {
    settings.playoffTeams = Math.min(6, Math.max(2, Math.floor(teams.length / 2)));
  }

  // Fetch H2H totals & category records (skipped for season-long Roto / Points Only; records skipped for Points / High Score)
  const [totalsRes, recordsRes] = await Promise.all([
    settings.isSeasonLong
      ? Promise.resolve({ html: "" })
      : fetchYahooHtml(`${baseUrl}/headtoheadstats?pt=P&type=stats`).catch(() => ({ html: "" })),
    (settings.isSeasonLong || settings.isPoints)
      ? Promise.resolve({ html: "" })
      : fetchYahooHtml(`${baseUrl}/headtoheadstats?pt=P&type=record`).catch(() => ({ html: "" })),
  ]);

  const totalsParsed = totalsRes.html
    ? parseHeadToHeadTable(totalsRes.html, safeId, false)
    : { data: {}, detectedLabels: [] };
  const recordsParsed = recordsRes.html
    ? parseHeadToHeadTable(recordsRes.html, safeId, true)
    : { data: {}, detectedLabels: [] };

  // Prefer detected table categories if /settings returned fewer than 4 categories (category leagues only)
  if (!settings.isPoints && settings.categories.length < 4 && totalsParsed.detectedLabels.length >= 4) {
    settings.categories = totalsParsed.detectedLabels;
    settings.scoringType = `${settings.rawScoringType} (${settings.categories.length}-Cat)`;
  }

  for (const t of teams) {
    if (totalsParsed.data[t.id]) t.stats = totalsParsed.data[t.id];
    if (recordsParsed.data[t.id]) t.catRecords = recordsParsed.data[t.id];
  }

  // Fetch all team rosters (concurrency = 4) and FA pool pages (0, 25, 50)
  let failedRosters = 0;
  const rosterTask = mapWithConcurrency(teams, 4, async (t) => {
    try {
      const r = await fetchYahooHtml(`${baseUrl}/${t.id}?stat1=AS&stat2=AS_${seasonYear}`);
      const parsed = parseRosterHtml(r.html);
      if (!parsed.length) failedRosters++;
      t.roster = parsed;
    } catch {
      failedRosters++;
      t.roster = [];
    }
  });

  const faTask = mapWithConcurrency([0, 25, 50], 3, async (offset) => {
    try {
      const r = await fetchYahooHtml(
        `${baseUrl}/players?status=A&pos=P&stat1=S_AS_${seasonYear}&sort=AR&sdir=1&count=${offset}`
      );
      return parseFaPageHtml(r.html);
    } catch {
      return [];
    }
  });

  const matchupsTask = settings.isSeasonLong
    ? Promise.resolve([])
    : mapWithConcurrency(home.activePairings, 4, async (pair) => {
        const matchupUrl = safeHttpUrl(`${baseUrl}/matchup?week=${pair.week}&mid1=${pair.teamAId}&mid2=${pair.teamBId}`, ALLOWED_YAHOO_HOSTS);
        try {
          const r = await fetchYahooHtml(matchupUrl);
          const parsed = parseMatchupBoxscoreHtml(r.html, pair, settings.categories, settings.isPoints, settings.pointWeights);
          if (parsed) return { ...parsed, matchupUrl, isPointsMatchup: Boolean(settings.isPoints), isHighScoreMatchup: Boolean(settings.isHighScore) };
        } catch {
          // Fallback to pairing-only below
        }
        return {
          week: pair.week,
          teamAId: pair.teamAId,
          teamBId: pair.teamBId,
          scoreA: 0,
          scoreB: 0,
          ties: 0,
          gamesPlayedA: 0,
          gamesRemA: 0,
          gamesPlayedB: 0,
          gamesRemB: 0,
          liveStatsA: null,
          liveStatsB: null,
          matchupUrl,
          isPointsMatchup: Boolean(settings.isPoints),
          isHighScoreMatchup: Boolean(settings.isHighScore),
        };
      });

  const prevDr = opts?.prevDraftResults;
  const canReuseDraft = Boolean(
    prevDr &&
    prevDr.season === seasonLabel &&
    Array.isArray(prevDr.picks) &&
    prevDr.picks.length >= 50
  );

  // Wait for primary roster/FA/matchups batch BEFORE running secondary extras to prevent socket burst against Yahoo
  const [, faPages, week9Matchups] = await Promise.all([rosterTask, faTask, matchupsTask]);
  const extraJobs = [
    async () => ({ key: "tx", val: await fetchYahooHtml(`${baseUrl}/transactions`).then((r) => parseTransactionsHtml(r.html, safeId, teams)).catch(() => []) }),
    async () => ({
      key: "dr",
      val: canReuseDraft
        ? prevDr
        : await fetchYahooHtml(`${baseUrl}/draftresults`).then((r) => parseDraftResultsHtml(r.html, teams, seasonLabel, settings.draftType || "")).catch(() => null),
    }),
    async () => ({ key: "sc", val: await fetchYahooHtml(`${baseUrl}/statcorrections`).then((r) => parseStatCorrectionsHtml(r.html)).catch(() => []) }),
    async () => ({ key: "sr", val: await fetchYahooHtml(`${baseUrl}/startingrosters`).then((r) => parseStartingRostersAlertsHtml(r.html, teams)).catch(() => []) }),
    async () => ({ key: "ww", val: await fetchYahooHtml(`${baseUrl}/players?status=W&pos=P`).then((r) => parseWaiverWireHtml(r.html)).catch(() => []) }),
    async () => ({ key: "tb", val: await fetchYahooHtml(`${baseUrl}/tradingblock`).then((r) => parseTradingBlockHtml(r.html)).catch(() => []) }),
  ];
  const extraResults = await mapWithConcurrency(extraJobs, 2, async (jobFn) => {
    const out = await jobFn();
    await sleep(200);
    return out;
  });
  const extrasMap = Object.fromEntries(extraResults.map((x) => [x.key, x.val]));
  const transactions = extrasMap.tx || [];
  const draftResults = extrasMap.dr || null;
  const statCorrections = extrasMap.sc || [];
  const startingLineupAlerts = extrasMap.sr || [];
  const waiverWire = extrasMap.ww || [];
  const tradingBlock = extrasMap.tb || [];

  // Backfill official Yahoo Keeper flags from /draftresults onto team rosters & keepers list
  if (draftResults && Array.isArray(draftResults.picks) && teams.length) {
    const nTeams = teams.length;
    const keeperByYid = new Map();
    const keeperByName = new Map();
    for (const pk of draftResults.picks) {
      if (!pk.isKeeper) continue;
      if (pk.yahooId) keeperByYid.set(String(pk.yahooId), pk);
      keeperByName.set(String(pk.player || "").toLowerCase(), pk);
    }
    if (keeperByYid.size || keeperByName.size) {
      for (const t of teams) {
        const kList = [];
        for (const p of t.roster || []) {
          const hit = (p.yahooId && keeperByYid.get(String(p.yahooId))) || keeperByName.get(String(p.player || "").toLowerCase());
          if (hit) {
            p.isKeeper = true;
            const actualRd = p.rank ? (1.0 + (p.rank - 1) / nTeams) : null;
            const draftRd = hit.round + ((hit.pickInRound || 1) - 1) / nTeams;
            kList.push({
              player: p.player,
              yahooId: p.yahooId || hit.yahooId || null,
              round: hit.round,
              pick: hit.pickInRound,
              overallPick: hit.overallPick,
              currentRank: p.rank ?? null,
              actualRoundValue: actualRd != null ? Number(actualRd.toFixed(1)) : null,
              roundSurplus: actualRd != null ? Number((draftRd - actualRd).toFixed(1)) : null,
            });
          }
        }
        if (kList.length) t.keepers = kList;
      }
    }
  }

  const seenFa = new Set();
  const faPlayers = [];
  for (const pageList of faPages) {
    for (const p of pageList) {
      const key = p.player.toLowerCase();
      if (seenFa.has(key)) continue;
      seenFa.add(key);
      faPlayers.push(p);
    }
  }

  const isPreDraft =
    teams.length >= 2 &&
    teams.every(
      (t) =>
        t.wins === 0 &&
        t.losses === 0 &&
        t.ties === 0 &&
        (t.pointsFor ?? 0) === 0 &&
        (t.rotoPoints ?? 0) === 0
    ) &&
    home.activePairings.length === 0 &&
    failedRosters === teams.length;

  const missingTotals = (settings.isSeasonLong || settings.isPoints || isPreDraft)
    ? 0
    : teams.filter((t) => Object.keys(t.stats || {}).length < 4).length;
  const partialData = !isPreDraft && (failedRosters > 0 || missingTotals > 0);
  if (!isPreDraft && failedRosters >= Math.ceil(teams.length / 2) && missingTotals >= Math.ceil(teams.length / 2)) {
    throw new LeagueError(
      "YAHOO_FETCH_FAILED",
      502,
      "Yahoo 暫時限制存取，無法取得完整聯盟陣容與數據，請稍後再試。"
    );
  }

  // Compute league-level derived power ranks & luck using format-aware rules
  computeSeasonDerived(teams, settings.categories, settings);

  const hasLiveBoxscores = week9Matchups.some((m) => m.liveStatsA != null || (settings.isPoints && (m.scoreA > 0 || m.scoreB > 0)));
  const partialNote = partialData
    ? `（⚠️ 部分資料暫缺：${failedRosters ? `${failedRosters} 隊陣容` : ""}${failedRosters && missingTotals ? "、" : ""}${missingTotals ? `${missingTotals} 隊總數據` : ""}，將於 1 分鐘後可重試）`
    : "";
  return {
    meta: {
      leagueName,
      platform: "Yahoo Fantasy Basketball",
      season: seasonLabel,
      leagueId: safeId,
      yahooUrl: safeHttpUrl(baseUrl, ALLOWED_YAHOO_HOSTS),
      currentWeek: home.currentWeek,
      completedWeeks: Math.max(0, home.currentWeek - 1),
      lastUpdated: nowTst,
      matchupsUpdatedAt: nowTst,
      partialData,
      isPreDraft,
      failedRosters: isPreDraft ? 0 : failedRosters,
      missingTotals,
      statusNote: isPreDraft
        ? `選秀前／待開季公開聯盟（尚無球隊名單與對戰紀錄）：${nowTst}`
        : (hasLiveBoxscores
          ? `Week ${home.currentWeek} 即時公開資料同步：${nowTst}`
          : `Week ${home.currentWeek} 公開戰績與陣容同步：${nowTst}（本週逐項即時比分需依 Yahoo SSR 頁面提供）`) + partialNote,
      isExternal: safeId !== "1116",
    },
    settings,
    teams,
    week9Matchups,
    transactions,
    trades: (transactions || [])
      .filter((tx) => tx.type === "trade")
      .map((tx, idx) => ({
        id: `tx-trade-${idx + 1}`,
        date: tx.timestamp || "",
        teams: tx.teams || [],
        moves: tx.moves || [],
        summary: (tx.moves || []).map((m) => m.player).filter(Boolean).join(" / "),
      })),
    tradedPicks: [],
    weeklyMatchups: [],
    leagueLore: null,
    archivedSeasons: [],
    multiYearKeepers: [],
    draftResults: draftResults || null,
    statCorrections: statCorrections || [],
    startingLineupAlerts: startingLineupAlerts || [],
    waiverWire: waiverWire || [],
    tradingBlock: tradingBlock || [],
    faPool: {
      updatedAt: nowTst,
      source: "Yahoo Fantasy Public Pages (FA + Waivers)",
      count: faPlayers.length,
      players: faPlayers,
    },
  };
}

function parseScoreboardPairings(html, targetWeek) {
  const $ = loadHtmlSafe(html);
  const wNum = Number.parseInt(String(targetWeek), 10);
  const pairings = [];
  const seen = new Set();
  $('a[href*="matchup?week="]').each((_, aEl) => {
    const href = $(aEl).attr("href") || "";
    const wm = /week=(\d+)/.exec(href);
    const m1 = /mid1=(\d+)/.exec(href);
    const m2 = /mid2=(\d+)/.exec(href);
    if (!wm || !m1 || !m2) return;
    const w = Number.parseInt(wm[1], 10);
    if (Number.isFinite(wNum) && w !== wNum) return;
    const a = Number.parseInt(m1[1], 10);
    const b = Number.parseInt(m2[1], 10);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return;
    const key = `${w}:${Math.min(a, b)}:${Math.max(a, b)}`;
    if (seen.has(key)) return;
    seen.add(key);
    pairings.push({ week: w, teamAId: a, teamBId: b });
  });
  return pairings.slice(0, 16);
}

async function fetchPublicYahooWeekMatchups(leagueId, week, opts = {}) {
  const cleanLeagueId = String(leagueId || "").trim();
  if (!/^\d{1,10}$/.test(cleanLeagueId)) {
    throw new LeagueError("INVALID_LEAGUE_ID", 400, "無效的聯盟 ID（需為 1～10 位數字）。");
  }
  const wk = Number.parseInt(String(week), 10);
  if (!Number.isFinite(wk) || wk < 1 || wk > 30) {
    throw new LeagueError("INVALID_WEEK", 400, "無效的週次參數（需為 1～30 的整數）。");
  }
  const baseUrl = `${YAHOO_BASE}/${cleanLeagueId}`;
  let settings = opts.settings || null;
  const scoreboardRes = await fetchYahooHtml(`${baseUrl}/scoreboard?week=${wk}`).catch(() => ({ html: "", finalUrl: "" }));
  if (scoreboardRes.html && isPrivateOrNotFoundHtml(scoreboardRes.html, scoreboardRes.finalUrl)) {
    throw new LeagueError(
      "PRIVATE_OR_NOT_FOUND",
      404,
      "此 Yahoo 聯盟尚未公開或找不到該歷史週次。"
    );
  }
  let pairings = scoreboardRes.html ? parseScoreboardPairings(scoreboardRes.html, wk) : [];
  if (!pairings.length) {
    const fallbackRes = await fetchYahooHtml(`${baseUrl}?week=${wk}`).catch(() => ({ html: "", finalUrl: "" }));
    if (fallbackRes.html && isPrivateOrNotFoundHtml(fallbackRes.html, fallbackRes.finalUrl)) {
      throw new LeagueError("PRIVATE_OR_NOT_FOUND", 404, "此 Yahoo 聯盟尚未公開或找不到該歷史週次。");
    }
    if (fallbackRes.html) pairings = parseScoreboardPairings(fallbackRes.html, wk);
  }
  if (!pairings.length) {
    return { leagueId: cleanLeagueId, week: wk, matchups: [] };
  }
  if (!settings) {
    const { seasonLabel } = getCurrentSeasonInfo();
    const sRes = await fetchYahooHtml(`${baseUrl}/settings`).catch(() => ({ html: "" }));
    if (sRes.html) {
      try {
        settings = parseSettingsHtml(sRes.html, cleanLeagueId, seasonLabel);
      } catch {
        settings = null;
      }
    }
  }
  const categories = settings?.categories || [];
  const isPoints = Boolean(settings?.isPoints);
  const pointWeights = settings?.pointWeights || null;

  const matchups = await mapWithConcurrency(pairings, 4, async (pair) => {
    const matchupUrl = safeHttpUrl(`${baseUrl}/matchup?week=${wk}&mid1=${pair.teamAId}&mid2=${pair.teamBId}`, ALLOWED_YAHOO_HOSTS);
    try {
      const r = await fetchYahooHtml(matchupUrl);
      const parsed = parseMatchupBoxscoreHtml(r.html, pair, categories, isPoints, pointWeights);
      if (parsed) {
        return {
          week: wk,
          teamAId: parsed.teamAId,
          teamBId: parsed.teamBId,
          scoreA: parsed.scoreA,
          scoreB: parsed.scoreB,
          ties: parsed.ties || 0,
          statsA: parsed.liveStatsA || null,
          statsB: parsed.liveStatsB || null,
          matchupUrl,
        };
      }
    } catch {
      // Fallback below
    }
    return {
      week: wk,
      teamAId: pair.teamAId,
      teamBId: pair.teamBId,
      scoreA: 0,
      scoreB: 0,
      ties: 0,
      statsA: null,
      statsB: null,
      matchupUrl,
    };
  });

  return { leagueId: cleanLeagueId, week: wk, matchups };
}

function parseDraftResultsHtml(html, teams = [], seasonLabel = "2026-27", draftType = "") {
  const $ = loadHtmlSafe(html);
  const nameToId = new Map((teams || []).map((t) => [String(t.name || "").trim().toLowerCase(), Number(t.id)]));
  const picks = [];

  $("table").each((_, tblEl) => {
    const rows = $(tblEl).find("tr");
    if (rows.length < 2) return;
    const hdrTxt = cleanText($(rows[0]).text());
    const rm = /^Round\s+(\d+)$/i.exec(hdrTxt);
    if (!rm) return;
    const round = Number.parseInt(rm[1], 10);
    rows.slice(1).each((__, trEl) => {
      const cells = $(trEl).find("td, th");
      if (cells.length < 3) return;
      const pickTxt = cleanText($(cells[0]).text()).slice(0, 40);
      const pmPick = /^(\d+)/.exec(pickTxt);
      if (!pmPick) return;
      const pickInRound = Number.parseInt(pmPick[1], 10);
      const pTd = $(cells[1]);
      const pRawTxt = cleanText(pTd.text()).slice(0, 300);
      const pm = /^([^()]{1,120}?)\s*\(([A-Z]{2,3})\s*-\s*([A-Z,]{1,20})\)/.exec(pRawTxt);
      if (!pm) return;
      const player = cleanText(pm[1].replace(/[\ue000-\uf8ff]/g, " "));
      const nbaTeam = pm[2];
      const positions = pm[3];
      const href = pTd.find('a[href*="/players/"]').first().attr("href") || "";
      const ym = /\/players\/(\d+)/.exec(href);
      const yahooId = ym ? ym[1] : null;
      const hasKeeperTitle = pTd.find("[title]").toArray().some((el) => /keeper/i.test($(el).attr("title") || ""));
      const isKeeper = hasKeeperTitle || /\ue03e|&#xe03e;/i.test(pTd.text());

      let teamCell = $(cells[cells.length - 1]);
      let teamName = cleanText(teamCell.text()).slice(0, 120);
      let cost = null;
      if (cells.length >= 4) {
        const cm = /\$(\d+)/.exec(cleanText($(cells[2]).text()).slice(0, 40));
        if (cm) {
          cost = Number.parseInt(cm[1], 10);
          teamCell = $(cells[3]);
          teamName = cleanText(teamCell.text()).slice(0, 120);
        }
      }
      const teamHref = teamCell.find('a[href*="/nba/"]').first().attr("href") || "";
      const tmTeam = /\/nba\/\d+\/(\d+)(?:\b|\?|$)/.exec(teamHref);
      const parsedTeamId = tmTeam ? Number.parseInt(tmTeam[1], 10) : null;
      const teamId = (parsedTeamId != null && Number.isFinite(parsedTeamId) && parsedTeamId > 0)
        ? parsedTeamId
        : (nameToId.get(teamName.toLowerCase()) ?? null);
      const rec = {
        round,
        pickInRound,
        overallPick: 0,
        player,
        yahooId,
        nbaTeam,
        positions,
        teamName,
        teamId,
        isKeeper,
      };
      if (cost != null) rec.cost = cost;
      picks.push(rec);
    });
  });

  if (!picks.length) return null;
  picks.sort((a, b) => (a.round - b.round) || (a.pickInRound - b.pickInRound));
  picks.forEach((p, idx) => {
    p.overallPick = idx + 1;
  });
  const detectedType = draftType || (picks.some((p) => p.cost != null) ? "Auction" : "Snake");
  return {
    season: seasonLabel,
    draftType: detectedType,
    totalPicks: picks.length,
    picks,
  };
}

function parseStatCorrectionsHtml(html) {
  const $ = loadHtmlSafe(html);
  const tables = extractTables($);
  const out = [];
  for (const tbl of tables) {
    if (tbl.length < 2) continue;
    const hdr = tbl[0].map((c) => normHeader(c.text));
    if (!hdr.includes("STAT") || !hdr.includes("CHANGE")) continue;
    for (const row of tbl.slice(1)) {
      if (row.length < 5) continue;
      const pInfo = parsePlayerCell(row[1]);
      const links = row[1].links || [];
      const ym = links.map((l) => /\/players\/(\d+)/.exec(l)).find(Boolean);
      out.push({
        date: cleanText(row[0].text).slice(0, 40),
        player: cleanText(pInfo ? pInfo.player : row[1].text).slice(0, 80),
        yahooId: (pInfo && pInfo.yahooId) || (ym ? ym[1] : null),
        nbaTeam: (pInfo ? pInfo.nbaTeam : "").slice(0, 5),
        owner: cleanText((row.length >= 6 ? row[row.length - 3] : row[2]).text).slice(0, 80),
        stat: cleanText(row[row.length - 2].text).slice(0, 24),
        change: cleanText(row[row.length - 1].text).slice(0, 24),
      });
    }
    break;
  }
  return out.slice(0, 25);
}

function parseStartingRostersAlertsHtml(html, teams = []) {
  const $ = loadHtmlSafe(html);
  const nameToTeam = new Map((teams || []).map((t) => [String(t.name || "").trim().toLowerCase(), t]));
  const alerts = [];
  let matchedIdx = 0;
  $("table").each((_, tblEl) => {
    const rows = $(tblEl).find("tr");
    if (rows.length < 3) return;
    const hdrCells = $(rows[0]).find("th, td").map((__, el) => normHeader($(el).text())).get();
    if (!(hdrCells.length >= 2 && hdrCells[0] === "POS" && hdrCells[1].includes("PLAYER"))) return;

    let teamObj = null;
    const prevBlock = $(tblEl).prevAll().slice(0, 3);
    prevBlock.each((__, el) => {
      if (teamObj) return;
      const lk = $(el).find('a[href*="/nba/"]').addBack('a[href*="/nba/"]').first();
      const href = lk.attr("href") || "";
      const tm = /\/nba\/\d+\/(\d+)/.exec(href);
      if (tm) {
        const tid = Number.parseInt(tm[1], 10);
        teamObj = teams.find((t) => Number(t.id) === tid) || null;
      }
      if (!teamObj) {
        const cand = cleanText($(el).text()).toLowerCase();
        if (nameToTeam.has(cand)) teamObj = nameToTeam.get(cand);
      }
    });
    if (!teamObj && matchedIdx < teams.length) teamObj = teams[matchedIdx];
    matchedIdx += 1;
    if (!teamObj) return;

    const benchedActive = [];
    const outInStarter = [];
    rows.slice(1).each((__, trEl) => {
      const tds = $(trEl).find("td, th");
      if (tds.length < 2) return;
      const slot = normalizeRosterSlot(cleanText($(tds[0]).text()));
      const pTd = $(tds[1]);
      const links = pTd.find("a").map((___, a) => $(a).attr("href") || "").get();
      const spans = pTd.find("span").map((___, sp) => ({ cls: $(sp).attr("class") || "", text: cleanText($(sp).text()) })).get();
      const rawTxt = cleanText(pTd.text()).slice(0, 300);
      const pInfo = parsePlayerCell({ text: rawTxt, links, spans });
      if (!pInfo) return;
      const st = String(pInfo.status || "").toUpperCase();
      const isOut = st === "O" || st === "INJ" || st === "OFS";
      const isNaOrD = st === "NA" || st === "D";
      const hasGameToday = /\b(?:W,|L,|Q[1-4]|Final|Halftime|\d+:\d+\s*(?:am|pm)|@\s*[A-Z]{2,3}|vs\s+[A-Z]{2,3})\b/i.test(rawTxt);
      if (slot === "BN" && hasGameToday && !isOut && !isNaOrD) {
        benchedActive.push({ player: pInfo.player, yahooId: pInfo.yahooId || null, nbaTeam: pInfo.nbaTeam, status: pInfo.status || null });
      } else if (!["BN", "IL", "IL+", "NA"].includes(slot) && isOut && hasGameToday) {
        outInStarter.push({ slot, player: pInfo.player, yahooId: pInfo.yahooId || null, nbaTeam: pInfo.nbaTeam, status: pInfo.status || null });
      }
    });
    if (outInStarter.length || benchedActive.length) {
      alerts.push({
        teamId: teamObj.id,
        teamName: teamObj.name,
        outInStarter,
        benchedActive,
      });
    }
  });
  return alerts;
}

function parseWaiverWireHtml(html) {
  const $ = loadHtmlSafe(html);
  const tables = extractTables($);
  const out = [];
  const seen = new Set();
  for (const tbl of tables) {
    if (tbl.length < 2) continue;
    const found = findPlayerTableHeader(tbl);
    if (!found) continue;
    const { hdrIdx, colMap } = found;
    for (const rawRow of tbl.slice(hdrIdx + 1)) {
      const row = expandRowCells(rawRow);
      if (row.length < 8 || colMap.player >= row.length) continue;
      const pInfo = parsePlayerCell(row[colMap.player]);
      if (!pInfo) continue;
      const key = String(pInfo.yahooId || pInfo.player || "").toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const stats = readRowStats(row, colMap);
      const clearDate = colMap.avail != null && colMap.avail < row.length ? cleanText(row[colMap.avail].text).slice(0, 40) : "W";
      out.push({
        player: cleanText(pInfo.player).slice(0, 80),
        yahooId: pInfo.yahooId || null,
        nbaTeam: pInfo.nbaTeam || "",
        positions: pInfo.positions || "",
        status: pInfo.status || null,
        clearDate: clearDate || "W",
        rank: colMap.rank != null && colMap.rank < row.length ? parseIntVal(row[colMap.rank].text) : null,
        preRank: colMap.preRank != null && colMap.preRank < row.length ? parseIntVal(row[colMap.preRank].text) : null,
        pctRos: colMap.pctRos != null && colMap.pctRos < row.length ? parseIntVal(row[colMap.pctRos].text) : null,
        pts: stats.pts ?? null,
        reb: stats.reb ?? null,
        ast: stats.ast ?? null,
      });
      if (out.length >= 50) break;
    }
    if (out.length) break;
  }
  return out;
}

function parseTradingBlockHtml(html) {
  const $ = loadHtmlSafe(html);
  const tables = extractTables($);
  const out = [];
  for (const tbl of tables) {
    if (tbl.length < 2) continue;
    const hdr = tbl[0].map((c) => normHeader(c.text));
    if (!hdr.some((h) => h.includes("TEAMNAME")) || !hdr.some((h) => h.includes("AVAILABLE"))) continue;
    for (const row of tbl.slice(1)) {
      if (row.length < 7) continue;
      const teamName = cleanText(row[0].text).slice(0, 80);
      const playersAvail = cleanText(row[1].text).slice(0, 200);
      const posAvail = cleanText(row[2].text).slice(0, 80);
      const statsAvail = cleanText(row[3].text).slice(0, 120);
      const posWanted = cleanText(row[4].text).slice(0, 80);
      const statsWanted = cleanText(row[5].text).slice(0, 120);
      const note = cleanText(row[6].text).slice(0, 200);
      const updatedAt = row[7] ? cleanText(row[7].text).slice(0, 60) : "";
      if (playersAvail || posAvail || statsAvail || posWanted || statsWanted || note) {
        out.push({ teamName, playersAvail, posAvail, statsAvail, posWanted, statsWanted, note, updatedAt });
      }
      if (out.length >= 30) break;
    }
    if (out.length) break;
  }
  return out;
}

function parseTeamLogHtml(html) {
  const $ = loadHtmlSafe(html);
  const tables = extractTables($);
  for (const tbl of tables) {
    if (tbl.length < 2) continue;
    let hdrIdx = -1;
    let cols = {};
    for (let i = 0; i < Math.min(3, tbl.length); i++) {
      const expandedHdr = expandRowCells(tbl[i]);
      const norms = expandedHdr.map((c) => normHeader(c.text).replace(/[\ue000-\uf8ff]/g, "").trim());
      const pIdx = norms.findIndex((t) => t === "NAME" || t === "PLAYERS" || t === "PLAYER");
      const gIdx = norms.findIndex((t) => t === "GP");
      const hasScoreCol = norms.some((t) => t === "PTS" || t === "FANPTS" || t === "FPTS");
      if (pIdx >= 0 && gIdx >= 0 && hasScoreCol) {
        hdrIdx = i;
        cols = {
          player: pIdx,
          playerSpan: Math.max(1, expandedHdr[pIdx].colspan || 1),
          gp: gIdx,
          fgma: norms.findIndex((t) => t === "FGM/A"),
          fgPct: norms.findIndex((t) => t === "FG%"),
          ftma: norms.findIndex((t) => t === "FTM/A"),
          ftPct: norms.findIndex((t) => t === "FT%"),
          tpm: norms.findIndex((t) => t === "3PTM" || t === "3PM"),
          pts: norms.findIndex((t) => t === "PTS"),
          reb: norms.findIndex((t) => t === "REB"),
          ast: norms.findIndex((t) => t === "AST"),
          st: norms.findIndex((t) => t === "ST" || t === "STL"),
          blk: norms.findIndex((t) => t === "BLK"),
          to: norms.findIndex((t) => t === "TO" || t === "TOV"),
          fpts: norms.findIndex((t) => t === "FANPTS" || t === "FPTS"),
        };
        break;
      }
    }
    if (hdrIdx < 0) continue;
    const out = [];
    for (const rawRow of tbl.slice(hdrIdx + 1)) {
      const row = expandRowCells(rawRow);
      while (row.length && !row[row.length - 1].text) row.pop();
      if (row.length <= cols.player) continue;
      let pInfo = null;
      for (let k = cols.player; k < Math.min(row.length, cols.player + (cols.playerSpan || 1)); k++) {
        pInfo = parsePlayerCell(row[k]);
        if (pInfo) break;
      }
      if (!pInfo) continue;
      const [fgm, fga] = cols.fgma >= 0 && cols.fgma < row.length ? parseRatio(row[cols.fgma].text || "") : [null, null];
      const [ftm, fta] = cols.ftma >= 0 && cols.ftma < row.length ? parseRatio(row[cols.ftma].text || "") : [null, null];
      const valAt = (idx) => (idx >= 0 && idx < row.length ? parseFloatVal(row[idx].text) : null);
      out.push({
        player: cleanText(pInfo.player).slice(0, 80),
        yahooId: pInfo.yahooId || null,
        nbaTeam: (pInfo.nbaTeam || "").slice(0, 5),
        positions: (pInfo.positions || "").slice(0, 24),
        status: pInfo.status || null,
        gp: cols.gp >= 0 && cols.gp < row.length ? parseIntVal(row[cols.gp].text) : null,
        fgm,
        fga,
        fgPct: valAt(cols.fgPct),
        ftm,
        fta,
        ftPct: valAt(cols.ftPct),
        tpm: valAt(cols.tpm),
        pts: valAt(cols.pts),
        reb: valAt(cols.reb),
        ast: valAt(cols.ast),
        st: valAt(cols.st),
        blk: valAt(cols.blk),
        to: valAt(cols.to),
        ...(cols.fpts >= 0 ? { fpts: valAt(cols.fpts) } : {}),
      });
      if (out.length >= 120) break;
    }
    if (out.length) return out;
  }
  return [];
}

async function fetchPublicYahooTeamLog(leagueId, teamId) {
  const safeLeagueId = String(leagueId || "").trim();
  if (!/^\d{1,10}$/.test(safeLeagueId)) {
    throw new LeagueError("INVALID_LEAGUE_ID", 400, "請輸入有效的純數字 Yahoo League ID（1～10 碼）。");
  }
  const rawTid = String(teamId || "").trim();
  const tid = /^\d{1,2}$/.test(rawTid) ? Number.parseInt(rawTid, 10) : NaN;
  if (!Number.isFinite(tid) || tid < 1 || tid > 30) {
    throw new LeagueError("INVALID_TEAM_ID", 400, "請輸入有效的球隊編號（1～30）。");
  }
  let r;
  try {
    r = await fetchYahooHtml(`${YAHOO_BASE}/${safeLeagueId}/${tid}/teamlog`, { retries: 0, timeoutMs: 8000 });
  } catch (err) {
    if (err instanceof LeagueError && err.code === "PRIVATE_OR_NOT_FOUND") {
      // Single missing team (404) must NOT poison the whole league negCache
      throw new LeagueError("TEAM_LOG_NOT_FOUND", 404, "找不到該隊 Team Log（可能隊號不存在或尚未公開）。");
    }
    throw err;
  }
  const finalLower = String(r.finalUrl || "").toLowerCase();
  const bodyLower = String(r.html || "").toLowerCase();
  const isLeaguePrivate = finalLower.includes("login.yahoo.com")
    || bodyLower.includes("not allowed to view this league")
    || bodyLower.includes("you are not allowed")
    || bodyLower.includes("not publicly viewable");
  if (isLeaguePrivate) {
    throw new LeagueError("PRIVATE_OR_NOT_FOUND", 404, "此 Yahoo 聯盟尚未公開。");
  }
  if (isPrivateOrNotFoundHtml(r.html, r.finalUrl)) {
    throw new LeagueError("TEAM_LOG_NOT_FOUND", 404, "找不到該隊 Team Log（可能隊號不存在或尚未公開）。");
  }
  return {
    leagueId: safeLeagueId,
    teamId: tid,
    updatedAt: formatTstNow(),
    players: parseTeamLogHtml(r.html),
  };
}

module.exports = {
  LeagueError,
  normalizeRosterSlot,
  loadHtmlSafe,
  fetchPublicYahooLeague,
  fetchPublicYahooWeekMatchups,
  fetchPublicYahooTeamLog,
  parseSettingsHtml,
  parseHomeHtml,
  parseHeadToHeadTable,
  parseRosterHtml,
  parseFaPageHtml,
  parseMatchupBoxscoreHtml,
  parseScoreboardPairings,
  parseTransactionsHtml,
  parseDraftResultsHtml,
  parseStatCorrectionsHtml,
  parseStartingRostersAlertsHtml,
  parseWaiverWireHtml,
  parseTradingBlockHtml,
  parseTeamLogHtml,
  computeSeasonDerived,
};
