"use strict";

const fs = require("fs");
const path = require("path");
const { fetchPublicYahooLeague, parseSettingsHtml } = require("../yahooParser");

const YAHOO_BASE = "https://basketball.fantasysports.yahoo.com/nba";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const PACING_MS = 1500;
const TARGET_FORMATS = ["high_score", "h2h_points", "roto", "h2h_one_win", "points_only"];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(argv) {
  const args = { ids: null, discover: false, strict: false };
  for (const a of argv) {
    if (a.startsWith("--ids=")) {
      args.ids = a
        .slice(6)
        .split(",")
        .map((x) => x.trim())
        .filter((x) => /^\d{1,10}$/.test(x));
    } else if (a === "--discover") {
      args.discover = true;
    } else if (a === "--strict") {
      args.strict = true;
    }
  }
  return args;
}

async function probeSettingsLightweight(leagueId) {
  const url = `${YAHOO_BASE}/${leagueId}/settings`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return null;
    const html = await res.text();
    if (/sign\s*in|private\s+league|not\s+allowed\s+to\s+view/i.test(html.slice(0, 6000))) return null;
    const settings = parseSettingsHtml(html, leagueId, "2026-27");
    return { id: leagueId, format: settings.scoringFormat, scoringType: settings.scoringType };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function checkInvariants(data, expectedFormat) {
  const checks = [];
  const fmt = data?.settings?.scoringFormat || "";
  const validFormats = new Set(["h2h_cat", "h2h_one_win", "h2h_points", "points_only", "roto", "high_score"]);
  checks.push({
    name: "scoringFormat",
    ok: validFormats.has(fmt) && (expectedFormat === "auto" || !expectedFormat || fmt === expectedFormat),
    val: fmt || "MISSING",
  });
  const teamsLen = Array.isArray(data?.teams) ? data.teams.length : 0;
  checks.push({ name: "teams>=4", ok: teamsLen >= 4, val: String(teamsLen) });
  const isPreDraft = Boolean(data?.meta?.isPreDraft);
  const nonEmptyRosters = (data?.teams || []).filter((t) => Array.isArray(t.roster) && t.roster.length > 0).length;
  checks.push({ name: "rosters", ok: isPreDraft || nonEmptyRosters > 0, val: isPreDraft ? "pre-draft" : `${nonEmptyRosters}/${teamsLen}` });
  const faCount = Number(data?.faPool?.count || 0);
  checks.push({ name: "faPool>0", ok: faCount > 0, val: String(faCount) });
  const jsonText = JSON.stringify(data || {});
  const hasBadToken = /"\s*NaN\s*"|:NaN\b/.test(jsonText);
  checks.push({ name: "noNaN", ok: !hasBadToken, val: hasBadToken ? "NaN" : "clean" });
  checks.push({ name: "partialData", ok: !data?.meta?.partialData, val: data?.meta?.partialData ? "partial" : "full" });
  return checks;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfgPath = path.join(__dirname, "canary_leagues.json");
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));

  const targets = args.ids && args.ids.length
    ? args.ids.map((id) => ({ id, expectedFormat: "auto", label: `Manual #${id}` }))
    : [...(cfg.leagues || [])];

  const foundFormats = new Set();
  const discoveryNotes = [];

  const results = [];
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (i > 0) await sleep(PACING_MS);
    try {
      const data = await fetchPublicYahooLeague(t.id);
      const checks = checkInvariants(data, t.expectedFormat);
      const allOk = checks.every((c) => c.ok);
      foundFormats.add(data.settings.scoringFormat);
      results.push({
        id: t.id,
        label: t.label,
        format: data.settings.scoringFormat,
        teams: data.teams.length,
        faCount: data.faPool.count,
        status: allOk ? "PASS" : "WARN",
        detail: checks.map((c) => `${c.name}=${c.val}${c.ok ? "" : "!"}`).join(", "),
      });
    } catch (err) {
      results.push({
        id: t.id,
        label: t.label,
        format: "—",
        teams: 0,
        faCount: 0,
        status: "WARN",
        detail: `${err.code || "ERR"}: ${err.message}`,
      });
    }
  }

  if (args.discover) {
    const pool = (cfg.discoverPool || []).slice(0, 12);
    const missing = new Set(TARGET_FORMATS.filter((f) => !foundFormats.has(f)));
    for (const cid of pool) {
      if (!missing.size) break;
      if (results.some((r) => r.id === cid)) continue;
      await sleep(PACING_MS);
      const probe = await probeSettingsLightweight(cid);
      if (!probe) {
        discoveryNotes.push(`- #${cid}: private/unavailable/non-standard`);
        continue;
      }
      discoveryNotes.push(`- #${cid}: detected **${probe.format}** (${probe.scoringType})`);
      if (missing.has(probe.format) || !foundFormats.has(probe.format)) {
        missing.delete(probe.format);
        foundFormats.add(probe.format);
        await sleep(PACING_MS);
        try {
          const data = await fetchPublicYahooLeague(cid);
          const checks = checkInvariants(data, probe.format);
          const allOk = checks.every((c) => c.ok);
          results.push({
            id: cid,
            label: `Discovered (${probe.format})`,
            format: data.settings.scoringFormat,
            teams: data.teams.length,
            faCount: data.faPool.count,
            status: allOk ? "PASS" : "WARN",
            detail: checks.map((c) => `${c.name}=${c.val}${c.ok ? "" : "!"}`).join(", "),
          });
        } catch (err) {
          results.push({
            id: cid,
            label: `Discovered (${probe.format})`,
            format: probe.format,
            teams: 0,
            faCount: 0,
            status: "WARN",
            detail: `${err.code || "ERR"}: ${err.message}`,
          });
        }
      }
    }
  }

  const coveredFormats = new Set(results.filter((r) => r.status === "PASS").map((r) => r.format).filter(Boolean));
  const coverageLine = `CANARY_COVERAGE formats_covered=${coveredFormats.size}/6 [${[...coveredFormats].sort().join(", ")}]`;
  const lines = [
    "### Layer 3 Multi-League Public Yahoo Canary Report",
    "",
    `- **賽制覆蓋**：\`${coveredFormats.size}/6\`（${[...coveredFormats].sort().join("、") || "無"}）`,
    "",
    "| League ID | Label | Format | Teams | FA | Status | Invariants |",
    "| :--- | :--- | :--- | ---: | ---: | :---: | :--- |",
    ...results.map((r) => `| ${r.id} | ${r.label} | \`${r.format}\` | ${r.teams} | ${r.faCount} | ${r.status === "PASS" ? "✅ PASS" : "⚠️ WARN"} | ${r.detail} |`),
  ];
  if (discoveryNotes.length) {
    lines.push("", "#### Lightweight `/settings` Discovery Notes", ...discoveryNotes);
  }
  const md = lines.join("\n") + "\n";
  console.log(md);
  console.log(coverageLine);

  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    fs.appendFileSync(summaryFile, md, "utf8");
  }

  const warns = results.filter((r) => r.status !== "PASS");
  if (warns.length) {
    console.warn(`::warning::Multi-league canary reported ${warns.length} warning(s).`);
    if (args.strict) process.exit(1);
  }
}

main().catch((err) => {
  console.error("Canary fatal error:", err);
  process.exit(1);
});
