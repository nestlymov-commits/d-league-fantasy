(function () {
  "use strict";

  const fmtPctCat = (v) => (v == null ? "—" : Number(v).toFixed(3).replace(/^0/, ""));
  const fmtIntCat = (v) => (v == null ? "—" : Number(v).toLocaleString());
  const fmtDecCat = (v) => (v == null ? "—" : Number(v).toFixed(2));

  const DEFAULT_CATS = [
    { key: "fgPct", label: "FG%", short: "FG", lowerBetter: false, format: fmtPctCat },
    { key: "ftPct", label: "FT%", short: "FT", lowerBetter: false, format: fmtPctCat },
    { key: "tpm", label: "3PTM", short: "3P", lowerBetter: false, format: fmtIntCat },
    { key: "pts", label: "PTS", short: "PT", lowerBetter: false, format: fmtIntCat },
    { key: "reb", label: "REB", short: "RB", lowerBetter: false, format: fmtIntCat },
    { key: "ast", label: "AST", short: "AS", lowerBetter: false, format: fmtIntCat },
    { key: "st", label: "ST", short: "ST", lowerBetter: false, format: fmtIntCat },
    { key: "blk", label: "BLK", short: "BK", lowerBetter: false, format: fmtIntCat },
    { key: "to", label: "TO", short: "TO", lowerBetter: true, format: fmtIntCat },
  ];

  const CATEGORY_CATALOG = {
    "FG%": DEFAULT_CATS[0],
    "FT%": DEFAULT_CATS[1],
    "3PTM": DEFAULT_CATS[2],
    "3PM": DEFAULT_CATS[2],
    "3PT%": { key: "tpPct", label: "3PT%", short: "3%", lowerBetter: false, format: fmtPctCat },
    "3P%": { key: "tpPct", label: "3PT%", short: "3%", lowerBetter: false, format: fmtPctCat },
    "PTS": DEFAULT_CATS[3],
    "REB": DEFAULT_CATS[4],
    "OREB": { key: "oreb", label: "OREB", short: "OR", lowerBetter: false, format: fmtIntCat },
    "DREB": { key: "dreb", label: "DREB", short: "DR", lowerBetter: false, format: fmtIntCat },
    "AST": DEFAULT_CATS[5],
    "ST": DEFAULT_CATS[6],
    "STL": DEFAULT_CATS[6],
    "BLK": DEFAULT_CATS[7],
    "TO": DEFAULT_CATS[8],
    "TOV": DEFAULT_CATS[8],
    "A/TO": { key: "ato", label: "A/TO", short: "AT", lowerBetter: false, format: fmtDecCat },
    "DD": { key: "dd", label: "DD", short: "DD", lowerBetter: false, format: fmtIntCat },
    "TD": { key: "td", label: "TD", short: "TD", lowerBetter: false, format: fmtIntCat },
    "FGM": { key: "fgm", label: "FGM", short: "FM", lowerBetter: false, format: fmtIntCat },
    "FGA": { key: "fga", label: "FGA", short: "FA", lowerBetter: false, format: fmtIntCat },
    "FGMI": { key: "fgmi", label: "FGMI", short: "FI", lowerBetter: true, format: fmtIntCat },
    "FTM": { key: "ftm", label: "FTM", short: "TM", lowerBetter: false, format: fmtIntCat },
    "FTA": { key: "fta", label: "FTA", short: "TA", lowerBetter: false, format: fmtIntCat },
    "FTMI": { key: "ftmi", label: "FTMI", short: "TI", lowerBetter: true, format: fmtIntCat },
    "3PTA": { key: "tpa", label: "3PTA", short: "3A", lowerBetter: false, format: fmtIntCat },
    "PF": { key: "pf", label: "PF", short: "PF", lowerBetter: true, format: fmtIntCat },
    "MIN": { key: "min", label: "MIN", short: "MN", lowerBetter: false, format: fmtIntCat },
    "TECH": { key: "tech", label: "TECH", short: "TC", lowerBetter: true, format: fmtIntCat },
    "TF": { key: "tech", label: "TECH", short: "TC", lowerBetter: true, format: fmtIntCat },
  };

  let CATS = DEFAULT_CATS.slice();

  const DEFAULT_LEAGUE_ID = "1116";
  const UNIVERSAL_LEAGUE_ID = "nba";
  const BH = (typeof window !== "undefined" && window.__BASKETHUB__) || {};
  const CUSTOM_ROSTER_KEY = BH.CUSTOM_ROSTER_KEY || "baskethub_custom_roster_v1";
  const loadCustomRosterNames = BH.loadCustomRosterNames || (() => []);
  const saveCustomRosterNames = BH.saveCustomRosterNames || ((arr) => arr || []);
  const matchPlayersFromPool = BH.matchPlayersFromPool || (() => ({ matched: [], unmatched: [] }));
  const aggregateRosterAvgStats = BH.aggregateRosterAvgStats || (() => ({}));
  const encodeCompareHash = BH.encodeCompareHash || (() => "");
  const decodeCompareHash = BH.decodeCompareHash || (() => null);
  const PUBLIC_LEAGUE_API_BASE = "https://fb-yahoo-baskethub.cloud.run";
  const RECENT_LEAGUES_KEY = "dleague_recent_leagues_v1";
  const isBasketHubHost = () => (
    typeof window !== "undefined" && /(?:^|\.)cloud\.run$/i.test(window.location.hostname || "")
  );

  const PALETTE = [
    "#fbbf24", "#38bdf8", "#34d399", "#f472b6", "#a78bfa", "#fb923c",
    "#22d3ee", "#facc15", "#f87171", "#4ade80", "#c084fc", "#94a3b8",
  ];

  const STORAGE_KEY = "dleague_preferred_team_id";

  const state = {
    data: null,
    activeLeagueId: DEFAULT_LEAGUE_ID,
    externalCacheInfo: null,
    baseDatasets: {
      pregame: null,
      schedule: null,
      news: null,
      allPlayers: null,
      trends: null,
      playerAnalytics: null,
      recentForm: null,
    },
    news: null,
    allPlayers: null,
    trends: null,
    schedule: null,
    playerAnalytics: null,
    pregame: null,
    recentForm: null,
    secondaryLoaded: false,
    secondaryPromise: null,
    analyticsLoaded: false,
    analyticsPromise: null,
    playerIdMap: new Map(),
    playerTeamMap: new Map(),
    activeTab: "today", // "today" | "league" | "market" | "analytics" | "keepers"
    todaySubTab: "brief", // "brief" | "action" | "recap"
    leagueSubTab: "standings", // "standings" | "trends" | "matchups"
    marketSubTab: "radar", // "radar" | "form" | "trends" | "tx" | "schedule" | "rosters"
    keepersSubTab: "rules", // "rules" | "draft" | "keepers" | "hof" | "glossary"
    draftViewMode: "round",
    draftRound: 1,
    draftTeamId: "ALL",
    draftSearch: "",
    focusTeamId: null, // null = neutral league-wide; saved locally only
    standingsSort: { col: "rank", dir: "asc" },
    standingsMode: "live", // "live" | "projected" | "official"
    yahooResearch: null,
    teamLogsCache: {},
    teamLogLoadingKey: null,
    teamLogError: "",
    teamPanelMode: "current", // "current" | "teamlog"
    tradeMarketSearch: "",
    trendFilter: "top6", // "top6" | "bubble" | "all"
    trendFocusId: null,
    matchupWeek: 9,
    matchupViewMode: "live", // "live" | "projected"
    matchupWeekLoading: null,
    loadedExternalWeeks: new Set(),
    externalWeekError: null,
    analyticsMode: "profile", // "profile" | "h2h" | "heatmap" | "zscore" | "trade" | "stream"
    streamTeamId: null,
    streamMovesLeft: 4, // 1..4 remaining weekly adds
    streamMode: "auto", // "auto" | "custom"
    streamTargetCats: new Set(),
    streamWeekTarget: "current", // "current" | "next"
    streamIncludeWaivers: false,
    hsStreamStrategy: "balanced", // "balanced" | "boom"
    selectedTeamId: null,
    rememberTeam: false,
    h2hTeamAId: null,
    h2hTeamBId: null,
    puntedCats: new Set(),
    tradePuntCats: new Set(),
    zPuntCats: new Set(),
    zWeights: { fgPct: 1, ftPct: 1, tpm: 1, pts: 1, reb: 1, ast: 1, st: 1, blk: 1, to: 0.25 },
    zModel: "h2h", // "h2h" | "standard" | "minus1"
    zWindow: "season", // "season" | "l7" | "l14"
    zShowMode: "stats", // "stats" | "per36" | "z"
    zPosFilter: "ALL",
    zNbaTeamFilter: "ALL",
    zScope: "all", // "all" | "owned" | "available"
    zMinGpFilter: true, // default exclude GP < 8 micro-samples
    zSearch: "",
    zLimit: 30,
    schedWeekMode: "current", // "current" | "next"
    dvp: null,
    dvpSort: { pos: "PG", dir: "desc" },
    waiverPer36: false,
    startSitTeamId: null,
    regMode: "buy_low", // "buy_low" | "sell_high"
    heatmapMode: "totals", // "totals" | "records"
    heatmapSort: { col: "rank", dir: "asc" },
    tradeTeamAId: null,
    tradeTeamBId: null,
    tradeSendA: new Set(),
    tradeSendB: new Set(),
    freeCompareA: new Set(),
    freeCompareB: new Set(),
    pendingCompareHash: null,
    waiverTeamId: null,
    waiverDropPlayer: null,
    waiverAddPlayer: null,
    waiverPreset: "all", // "all" | "tpm" | "big" | "ast" | "stl" | "eff" | "il"
    waiverPos: "ALL",
    waiverHealthyOnly: false,
    waiverSort: { col: "rank", dir: "asc" },
    waiverSearch: "",
    waiverScope: "top75", // "top75" | "all"
    waiverLimit: 25,
    waiverSimOpen: null, // null = responsive default (open >760px, collapsed <=760px); true/false = explicit user state
    todayInjExpanded: false,
    newsExpanded: false,
    nmuFaOnly: true,
    waiverSubTab: "radar", // legacy sync mirror: "radar" | "form" | "trends" | "tx" | "schedule"
    formBoard: "hotFa", // "hotFa" | "hotRisers" | "coldOwned" | "mpgRisers" | "nmu"
    formWindow: "l7", // "l7" | "l14"
    trendBoard: "added", // "added" | "dropped" | "traded"
    trendAvailFilter: "all", // "all" | "available" | "owned"
    txTeamId: "ALL",
    txTypeFilter: "all", // "all" | "add" | "drop" | "trade"
    newsFilter: "all", // "all" | "rostered" | "fa" | "injury" | "lineup"
    newsTeamId: "ALL",
    rosterViewMode: "team", // "team" | "league" | "allnba"
    rosterTeamId: null,
    rosterFilter: "all", // "all" | "injured" | "keeper"
    allNbaStatusFilter: "all", // "all" | "owned" | "available"
    allPlayersLimit: 30,
    rosterSort: { col: "slot", dir: "asc" },
    leaguePlayerSort: { col: "rank", dir: "asc" },
    playerSearch: "",
    archiveSeason: "2025–26",
    glossaryShowAll: false,
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const ALLOWED_LOGO_HOSTS = ["yimg.com", "yahoofantasysports-res.cloudinary.com", "yahoosports.com", "cdn.nba.com", "a.espncdn.com"];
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

  function safeLogoUrl(raw) {
    return safeHttpUrl(raw, ALLOWED_LOGO_HOSTS);
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function parseRecord(recStr) {
    const [w = 0, l = 0, t = 0] = String(recStr || "0-0-0").split("-").map(Number);
    const total = w + l + t;
    return { w, l, t, total, pct: total > 0 ? (w + t * 0.5) / total : 0 };
  }

  function compareCatValues(cat, aVal, bVal) {
    if (aVal == null && bVal == null) return 0;
    if (aVal == null) return -1;
    if (bVal == null) return 1;
    if (aVal === bVal) return 0;
    if (cat.lowerBetter) return aVal < bVal ? 1 : -1;
    return aVal > bVal ? 1 : -1;
  }

  function getTeamById(id) {
    return state.data.teams.find((t) => t.id === Number(id)) || state.data.teams[0];
  }

  function isIlSlot(slot) {
    return slot === "IL" || slot === "IL+";
  }

  function isNaSlot(slot) {
    return String(slot || "").toUpperCase() === "NA";
  }

  function isReserveSlot(slot) {
    return slot === "BN" || isIlSlot(slot) || isNaSlot(slot);
  }

  function leagueFocusKey(leagueId = state.activeLeagueId) {
    const lid = String(leagueId || DEFAULT_LEAGUE_ID);
    return lid === DEFAULT_LEAGUE_ID ? STORAGE_KEY : `${STORAGE_KEY}_${lid}`;
  }

  function syncCatsFromSettings(settings) {
    const rawCats = Array.isArray(settings?.categories) ? settings.categories : [];
    const next = [];
    const seen = new Set();
    for (const raw of rawCats) {
      const token = String(raw || "").trim().toUpperCase();
      const def = CATEGORY_CATALOG[token];
      if (def && !seen.has(def.key)) {
        seen.add(def.key);
        next.push(def);
      }
    }
    CATS = next.length >= 4 ? next : DEFAULT_CATS.slice();
    const validKeys = new Set(CATS.map((c) => c.key));
    const nextWeights = {};
    for (const c of CATS) {
      nextWeights[c.key] = state.zWeights[c.key] ?? (c.key === "to" ? 0.25 : 1);
    }
    state.zWeights = nextWeights;
    [state.puntedCats, state.tradePuntCats, state.zPuntCats, state.streamTargetCats].forEach((setObj) => {
      [...setObj].forEach((k) => { if (!validKeys.has(k)) setObj.delete(k); });
    });
  }

  function getLeagueRules() {
    const data = state.data || {};
    const meta = data.meta || {};
    const settings = data.settings || {};
    const teams = Array.isArray(data.teams) ? data.teams : [];
    const leagueId = String(meta.leagueId || state.activeLeagueId || DEFAULT_LEAGUE_ID);
    const isDLeague = leagueId === DEFAULT_LEAGUE_ID;
    const isUniversal = leagueId === UNIVERSAL_LEAGUE_ID;
    const rawScoringStr = String(settings.rawScoringType || settings.scoringType || "");
    const isHighScore = Boolean(settings.isHighScore || settings.scoringFormat === "high_score" || /\bhigh\s*score\b/i.test(rawScoringStr));
    const isRoto = Boolean(!isHighScore && (settings.isRoto || settings.scoringFormat === "roto" || /\b(roto|rotisserie)\b/i.test(rawScoringStr)));
    const isPointsOnly = Boolean(!isHighScore && !isRoto && (
      settings.isPointsOnly ||
      settings.scoringFormat === "points_only" ||
      /\bpoints\s*only\b/i.test(rawScoringStr) ||
      (/\bpoints\b/i.test(rawScoringStr) && !/head-?to-?head|h2h/i.test(rawScoringStr) && !/categories/i.test(rawScoringStr))
    ));
    const isH2hPoints = Boolean(!isHighScore && !isRoto && !isPointsOnly && (
      settings.scoringFormat === "h2h_points" ||
      (settings.isPoints && !isPointsOnly) ||
      (/\bpoints\b/i.test(rawScoringStr) && !/categories/i.test(rawScoringStr))
    ));
    const isPoints = isHighScore || isPointsOnly || isH2hPoints;
    const isOneWin = Boolean(!isPoints && !isRoto && (settings.isOneWin || settings.scoringMode === "h2h_one_win" || /\bone\s*win\b/i.test(rawScoringStr)));
    const isSeasonLong = Boolean(settings.isSeasonLong || isRoto || isPointsOnly);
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
    const positions = Array.isArray(settings.rosterPositions) && settings.rosterPositions.length
      ? settings.rosterPositions
      : (isHighScore
        ? ["G", "G", "FC", "FC", "FC", "Util", "BN", "BN", "BN", "BN", "IL+"]
        : ["PG", "SG", "G", "SF", "PF", "F", "C", "C", "FC", "Util", "Util", "BN", "BN", "IL", "IL"]);
    const benchSlots = positions.filter((p) => p === "BN").length;
    const ilOnlySlots = positions.filter((p) => p === "IL").length;
    const ilPlusSlots = positions.filter((p) => p === "IL+").length;
    const naSlots = positions.filter(isNaSlot).length;
    const ilSlots = ilOnlySlots + ilPlusSlots;
    const hasIlPlus = ilPlusSlots > 0;
    const starterPositionList = positions.filter((p) => !isReserveSlot(p));
    const starterSlots = Math.max(1, starterPositionList.length);
    const maxMovesRaw = settings.maxAcquisitionsPerWeek;
    const maxMoves = maxMovesRaw === null ? null : (Number.isFinite(Number(maxMovesRaw)) && Number(maxMovesRaw) >= 0 ? Number(maxMovesRaw) : 4);
    const maxMovesSeasonRaw = settings.maxAcquisitionsSeason;
    const maxMovesSeason = (maxMovesSeasonRaw != null && Number.isFinite(Number(maxMovesSeasonRaw)) && Number(maxMovesSeasonRaw) >= 0) ? Number(maxMovesSeasonRaw) : null;
    const maxGamesRaw = settings.maxGamesPlayed;
    const maxGamesPlayed = (maxGamesRaw != null && Number.isFinite(Number(maxGamesRaw)) && Number(maxGamesRaw) > 0) ? Number(maxGamesRaw) : null;
    const weeklyDeadline = settings.weeklyDeadline || "Daily - Today";
    const isNextDayDeadline = /tomorrow/i.test(weeklyDeadline);
    const isWeeklyLock = Boolean(settings.isWeeklyLock || /\bweekly\b/i.test(weeklyDeadline));
    const isContinuousWaivers = Boolean(settings.isContinuousWaivers || /\bcontinuous\b/i.test(settings.waiverType || ""));
    const numTeams = teams.length || Number(settings.numTeams) || 12;
    const playoffTeams = Number(settings.playoffTeams) || Math.min(6, Math.max(2, Math.floor(numTeams / 2)));
    const playoffWeeks = Array.isArray(settings.playoffWeeks) && settings.playoffWeeks.length ? settings.playoffWeeks : [21, 22, 23];
    const pointWeights = (settings.pointWeights && typeof settings.pointWeights === "object" && Object.keys(settings.pointWeights).length)
      ? settings.pointWeights
      : (isHighScore
        ? { pts: 1, reb: 1, ast: 2, st: 3, blk: 3 }
        : { pts: 1, reb: 1.2, ast: 1.5, st: 3, blk: 3, to: -1 });
    const formatLabel = isHighScore
      ? "High Score"
      : isPointsOnly
        ? "Points Only"
        : isH2hPoints
          ? "H2H Points"
          : isRoto
            ? `Rotisserie (${CATS.length}-Cat)`
            : `H2H ${CATS.length}-Cat${isOneWin ? " · One Win" : ""}`;
    const keeperEnabled = Boolean(settings.keeperEnabled || isDLeague);
    return {
      leagueId,
      leagueName: meta.leagueName || (isDLeague ? "D-League" : (isUniversal ? "BasketHub 全 NBA 戰情室" : `Yahoo League ${leagueId}`)),
      isDLeague,
      isUniversal,
      isPreDraft: Boolean(meta.isPreDraft),
      isOneWin,
      isPoints,
      isPointsOnly,
      isHighScore,
      isRoto,
      isSeasonLong,
      scoringFormat,
      pointWeights,
      formatLabel,
      isFab: /\b(fab|faab)\b/i.test(settings.waiverType || ""),
      isContinuousWaivers,
      keeperEnabled,
      numTeams,
      catCount: CATS.length,
      catLabel: isHighScore ? "High Score" : isPointsOnly ? "Points Only" : isH2hPoints ? "FPTS" : `${CATS.length}-Cat`,
      positions,
      starterPositionList,
      totalSlots: positions.length,
      starterSlots,
      benchSlots,
      ilOnlySlots,
      ilPlusSlots,
      ilSlots,
      naSlots,
      hasIlPlus,
      ilSlotSummary: [
        ilPlusSlots && ilOnlySlots ? `${ilOnlySlots} IL + ${ilPlusSlots} IL+` : (ilPlusSlots ? `${ilPlusSlots} IL+` : `${ilOnlySlots} IL`),
        ...(naSlots ? [`${naSlots} NA`] : []),
      ].join(" + "),
      ilBadgeLabel: ilPlusSlots && ilOnlySlots ? "IL/IL+" : (ilPlusSlots ? "IL+" : "IL"),
      maxMoves,
      maxMovesSeason,
      maxGamesPlayed,
      maxMovesLabel: maxMoves === null ? "無上限" : (maxMoves === 0 ? "0 次" : `${maxMoves} 次`),
      plannerMaxMoves: maxMoves === 0 ? 0 : Math.min(6, maxMoves === null ? 4 : maxMoves),
      weeklyDeadline,
      isNextDayDeadline,
      isWeeklyLock,
      playoffTeams,
      playoffWeeks,
    };
  }

  function getLeagueCapabilities(rules = getLeagueRules()) {
    const teams = state.data?.teams || [];
    const myRosterLen = (teams[0]?.roster || []).length;
    const hasCustomRoster = !rules.isUniversal || myRosterLen > 0;
    const showMatchups = !rules.isSeasonLong && !rules.isUniversal;
    const showPlayoffs = !rules.isSeasonLong && !rules.isUniversal;
    const showReportCard = !rules.isSeasonLong && !rules.isUniversal;
    const showLeagueTx = !rules.isUniversal;
    const showMultiTeamAnalytics = !rules.isUniversal && teams.length > 1;
    const showH2hCompare = !rules.isUniversal && !rules.isSeasonLong && teams.length > 1;
    const showCatMetrics = !rules.isPoints;
    const showTradeFinder = !rules.isUniversal && !rules.isPoints && teams.length > 1;
    const showStreamingTools = rules.maxMoves !== 0 && (!rules.isUniversal || hasCustomRoster);
    const showWaiverSimulator = rules.maxMoves !== 0;
    const showKeeperControls = Boolean(rules.keeperEnabled);
    const showIlControls = rules.ilSlots > 0;
    const hasWeeklyHistory = teams.some((t) => (t.weeklyHistory || []).length >= 2);
    return {
      myRosterLen,
      hasCustomRoster,
      showMatchups,
      showPlayoffs,
      showReportCard,
      showLeagueTx,
      showMultiTeamAnalytics,
      showH2hCompare,
      showCatMetrics,
      showTradeFinder,
      showStreamingTools,
      showWaiverSimulator,
      showKeeperControls,
      showIlControls,
      hasWeeklyHistory,
    };
  }

  function safeLuck(team) {
    if (team && team.scheduleLuck) return team.scheduleLuck;
    const actualWins = (team?.wins || 0) + (team?.ties || 0) * 0.5;
    return { allPlayPct: team?.pct || 0, truePowerRank: team?.rank || 1, actualWins, expectedWins: actualWins, luckDelta: 0, isSeasonApprox: true };
  }

  function safeRecent3(team) {
    if (team && team.recent3) return team.recent3;
    const r = parseRecord(team?.lastWeek || "0-0-0");
    return { record: team?.lastWeek || "0-0-0", pct: r.pct };
  }

  function parseLeagueInput(raw) {
    const s = String(raw || "").trim();
    if (!s) return null;
    if (/^\d{1,10}$/.test(s)) return s;
    const m = /fantasysports\.yahoo\.com\/nba\/(\d{1,10})(?:[/?#]|$)/i.exec(s);
    if (m) return m[1];
    const m2 = /\/nba\/(\d{1,10})(?:[/?#]|$)/i.exec(s);
    if (m2) return m2[1];
    return null;
  }

  function loadRecentLeagues() {
    try {
      const parsed = JSON.parse(localStorage.getItem(RECENT_LEAGUES_KEY) || "[]");
      if (Array.isArray(parsed)) return parsed.filter((x) => x && /^\d{1,10}$/.test(String(x.id))).slice(0, 5);
    } catch {}
    return [];
  }

  function saveRecentLeague(id, name, catLabel) {
    const lid = String(id || "");
    if (!/^\d{1,10}$/.test(lid) || lid === DEFAULT_LEAGUE_ID) return;
    const list = loadRecentLeagues().filter((x) => String(x.id) !== lid);
    list.unshift({ id: lid, name: String(name || `League ${lid}`).slice(0, 40), catLabel: String(catLabel || "") });
    try { localStorage.setItem(RECENT_LEAGUES_KEY, JSON.stringify(list.slice(0, 5))); } catch {}
  }

  function getCantCutSet() {
    const ids = new Set();
    for (const id of (state.data?.cantCutIds || [])) if (id) ids.add(String(id));
    for (const id of (state.allPlayers?.cantCutIds || [])) if (id) ids.add(String(id));
    return ids;
  }

  function isCantCutPlayer(p) {
    if (!p || !p.yahooId) return false;
    return getCantCutSet().has(String(p.yahooId));
  }

  function getRemainingRefreshCooldownSec() {
    const c = state.externalCacheInfo;
    if (!c || !c.refreshCooldownSec) return 0;
    const elapsedMs = Date.now() - (c.fetchedAtMs || Date.now());
    return Math.max(0, Math.ceil((c.refreshCooldownSec * 1000 - elapsedMs) / 1000));
  }

  function getRosMeta(playerObj) {
    if (!playerObj) return null;
    if (playerObj.rosRank != null) return { rosRank: playerObj.rosRank, rosGp: playerObj.rosGp ?? null, rank: playerObj.rank ?? null };
    const pool = state.baseDatasets.allPlayers?.players || state.allPlayers?.players || [];
    const yid = playerObj.yahooId ? String(playerObj.yahooId) : "";
    const nm = String(playerObj.player || "").trim().toLowerCase();
    const hit = (yid && pool.find((x) => x.yahooId && String(x.yahooId) === yid))
      || (nm && pool.find((x) => String(x.player || "").trim().toLowerCase() === nm));
    if (!hit || hit.rosRank == null) return null;
    return { rosRank: hit.rosRank, rosGp: hit.rosGp ?? null, rank: playerObj.rank ?? hit.rank ?? null };
  }

  function renderRosBadgeForPlayer(playerObj) {
    const meta = getRosMeta(playerObj);
    if (!meta || !window.__BASKETHUB__?.formatRosBadge) return "";
    return window.__BASKETHUB__.formatRosBadge(meta.rosRank, meta.rank, meta.rosGp, esc);
  }

  function getStandingsComputation(requestedMode = state.standingsMode) {
    const bh = window.__BASKETHUB__;
    const { teams, week9Matchups, meta } = state.data || {};
    const rules = getLeagueRules();
    if (!bh?.computeLiveStandings || !Array.isArray(teams)) return null;
    const projMap = new Map();
    if (requestedMode === "projected" && Array.isArray(week9Matchups) && !rules.isSeasonLong) {
      for (const m of week9Matchups) {
        const pr = projectWeekMatchup(m);
        if (pr) projMap.set(`${m.teamAId}-${m.teamBId}`, pr);
      }
    }
    return bh.computeLiveStandings({
      teams,
      liveMatchups: week9Matchups || [],
      projectedByPair: projMap,
      rules: { ...rules, catCount: CATS.length },
      completedWeeks: meta?.completedWeeks ?? 0,
      currentWeek: meta?.currentWeek ?? 0,
      mode: requestedMode,
    });
  }

  function buildExternalLeagueBanner() {
    const rules = getLeagueRules();
    if (rules.isDLeague) return "";
    if (rules.isUniversal) {
      const myCount = (state.data?.teams?.[0]?.roster || []).length;
      return `
        <div class="external-league-banner" id="externalLeagueBanner">
          <div class="external-league-banner-info">
            <span class="pill pill-amber">🏀 BasketHub 全 NBA 通用模式</span>
            <span class="pill pill-blue">我的陣容 ${myCount} 人（純本機）</span>
            <span class="pill pill-slate">744 球員即時底庫</span>
            <span class="muted-xs">私人 Yahoo / ESPN / Sleeper 玩家免公開聯盟即可使用</span>
          </div>
          <div class="external-league-banner-actions">
            <button type="button" class="btn btn-xs btn-primary" id="openCustomRosterBtn">✏️ 編輯我的陣容</button>
            <button type="button" class="btn btn-xs" id="bannerSwitchLeagueBtn">🌐 匯入公開 Yahoo 聯盟</button>
            <button type="button" class="btn btn-xs" id="copyLeagueShareBtn">📋 複製分享連結</button>
          </div>
        </div>`;
    }
    const c = state.externalCacheInfo;
    const remCd = getRemainingRefreshCooldownSec();
    const ttlMin = c?.ttlSec ? Math.round(c.ttlSec / 60) : (c?.isGameHours ? 5 : 15);
    const cacheModePill = c ? `<span class="pill ${c.isGameHours ? "pill-green" : "pill-slate"}">${c.isGameHours ? `${ttlMin}m 比賽快取` : `${ttlMin}m 快取`}</span>` : "";
    const cacheTxt = c
      ? (c.cached ? `快取快照（${Math.max(1, Math.round((c.cacheAgeSec || 0) / 60))} 分鐘前更新）` : "剛剛即時抓取")
      : `同步時間：${state.data.meta.lastUpdated || ""}`;
    const refreshBtnTxt = remCd > 0 ? `⏳ 冷卻 ${remCd}s` : "🔄 立即刷新";
    const extraPills = [
      ...(rules.isWeeklyLock ? [`<span class="pill pill-red">🔒 Weekly 週鎖</span>`] : []),
      ...(rules.isContinuousWaivers ? [`<span class="pill pill-purple">⏳ Continuous Waivers</span>`] : []),
      ...(rules.maxGamesPlayed ? [`<span class="pill pill-slate">場次上限 ${rules.maxGamesPlayed}</span>`] : []),
      ...(state.data.meta.isPreDraft ? [`<span class="pill pill-amber">🗓 選秀前／待開季</span>`] : []),
    ].join("");
    return `
      <div class="external-league-banner" id="externalLeagueBanner">
        <div class="external-league-banner-info">
          <span class="pill pill-blue">🌐 公開聯盟 #${esc(rules.leagueId)}</span>
          <strong>${esc(rules.leagueName)}</strong>
          <span class="pill pill-amber">${rules.numTeams} 隊 · ${esc(rules.formatLabel)}</span>
          <span class="pill pill-slate">${rules.starterSlots} 先發 / ${rules.benchSlots} BN / ${esc(rules.ilSlotSummary)}</span>
          ${extraPills}
          ${cacheModePill}
          <span class="muted-xs">${esc(cacheTxt)}</span>
        </div>
        <div class="external-league-banner-actions">
          <button type="button" class="btn btn-xs" id="copyLeagueShareBtn">📋 複製分享連結</button>
          <button type="button" class="btn btn-xs" id="refreshExternalLeagueBtn">${refreshBtnTxt}</button>
          <button type="button" class="btn btn-xs" id="bannerSwitchLeagueBtn">🌐 切換聯盟</button>
          <button type="button" class="btn btn-xs" id="returnUniversalBtn">🏀 回到全 NBA 通用模式</button>
        </div>
      </div>`;
  }

  const NBA_TEAM_COLORS = {
    ATL: ["#C8102E", "#FDB927", "#FFFFFF"],
    BOS: ["#007A33", "#BA9653", "#FFFFFF"],
    BKN: ["#1E293B", "#94A3B8", "#F8FAFC"],
    CHA: ["#00788C", "#A1A1A4", "#FFFFFF"],
    CHI: ["#CE1141", "#334155", "#FFFFFF"],
    CLE: ["#860038", "#FDBB30", "#FDBB30"],
    DAL: ["#00538C", "#B8C4CA", "#FFFFFF"],
    DEN: ["#0E2240", "#FEC524", "#FEC524"],
    DET: ["#C8102E", "#1D42BA", "#FFFFFF"],
    GSW: ["#1D428A", "#FFC72C", "#FFC72C"],
    GS: ["#1D428A", "#FFC72C", "#FFC72C"],
    HOU: ["#CE1141", "#C4CED4", "#FFFFFF"],
    IND: ["#002D62", "#FDBB30", "#FDBB30"],
    LAC: ["#1D428A", "#C8102E", "#FFFFFF"],
    LAL: ["#552583", "#FDB927", "#FDB927"],
    MEM: ["#5D76A9", "#1E293B", "#FFFFFF"],
    MIA: ["#98002E", "#F9A01B", "#FFFFFF"],
    MIL: ["#00471B", "#EEE1C6", "#EEE1C6"],
    MIN: ["#0C2340", "#78BE20", "#FFFFFF"],
    NOP: ["#0C2340", "#B4975A", "#F8FAFC"],
    NO: ["#0C2340", "#B4975A", "#F8FAFC"],
    NYK: ["#006BB6", "#F58426", "#FFFFFF"],
    NY: ["#006BB6", "#F58426", "#FFFFFF"],
    OKC: ["#007AC1", "#EF3B24", "#FFFFFF"],
    ORL: ["#0077C0", "#C4CED4", "#FFFFFF"],
    PHI: ["#006BB6", "#ED174C", "#FFFFFF"],
    PHX: ["#1D1160", "#E56020", "#F9AD1B"],
    PHO: ["#1D1160", "#E56020", "#F9AD1B"],
    POR: ["#E03A3E", "#334155", "#FFFFFF"],
    SAC: ["#5A2D81", "#94A3B8", "#FFFFFF"],
    SAS: ["#1F2937", "#C4CED4", "#F8FAFC"],
    SA: ["#1F2937", "#C4CED4", "#F8FAFC"],
    TOR: ["#CE1141", "#A1A1A4", "#FFFFFF"],
    UTA: ["#002B5C", "#F9A01B", "#F9A01B"],
    WAS: ["#002B5C", "#E31837", "#FFFFFF"],
    WSH: ["#002B5C", "#E31837", "#FFFFFF"],
  };

  function playerInitials(name) {
    const parts = String(name || "?")
      .replace(/[.'’]/g, "")
      .split(/\s+/)
      .filter((w) => w && !["JR", "SR", "II", "III", "IV", "V"].includes(w.toUpperCase()));
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return String(parts[0] || "?").slice(0, 2).toUpperCase();
  }

  function playerAvatar(name, nbaTeam, size = "md") {
    const code = String(nbaTeam || state.playerTeamMap.get(String(name || "").toLowerCase()) || "").toUpperCase();
    const [bg, bd, fg] = NBA_TEAM_COLORS[code] || ["#1e293b", "#475569", "#e2e8f0"];
    const init = playerInitials(name);
    return `<span class="player-avatar player-avatar-${size}" style="background:${bg};border-color:${bd};color:${fg};" title="${esc(code || "NBA")}">${esc(init)}</span>`;
  }

  function resolveYahooId(name, directId) {
    if (directId) return String(directId);
    return state.playerIdMap.get(String(name || "").toLowerCase()) || "";
  }

  function playerYahooUrl(name, directId) {
    const yid = resolveYahooId(name, directId);
    if (yid) return `https://sports.yahoo.com/nba/players/${encodeURIComponent(yid)}`;
    return `https://sports.yahoo.com/search?p=${encodeURIComponent(`${name} NBA`)}`;
  }

  function helpTip(text) {
    return `<span class="help-tip" tabindex="0" data-tip="${esc(text)}" aria-label="${esc(text)}">?</span>`;
  }

  function playerNewsDot(name) {
    const info = state.pregame?.hoverByPlayer?.[String(name || "").toLowerCase()];
    if (!info || (!info.pregame && !(info.news && info.news.length))) return "";
    let cls = "news-dot-blue";
    if (info.pregame) {
      const st = String(info.pregame.status || "").toLowerCase();
      if (st.includes("out") || st.includes("susp")) cls = "news-dot-red";
      else if (st.includes("prob")) cls = "news-dot-green";
      else cls = "news-dot-amber";
    } else if (info.news?.[0]?.category === "injury") {
      cls = "news-dot-red";
    } else if (info.news?.[0]?.category === "lineup") {
      cls = "news-dot-green";
    }
    return `<button type="button" class="news-dot-btn" data-hover-player="${esc(name)}" aria-label="查看 ${esc(name)} 最新動態"><span class="news-dot ${cls}"></span></button>`;
  }

  let _popoverHideTimer = null;
  function hidePlayerPopover() {
    const pop = document.getElementById("playerPopover");
    if (pop) { pop.hidden = true; pop.innerHTML = ""; }
  }

  function showPlayerPopover(anchorEl, playerName) {
    clearTimeout(_popoverHideTimer);
    const pop = document.getElementById("playerPopover");
    const info = state.pregame?.hoverByPlayer?.[String(playerName || "").toLowerCase()];
    if (!pop || !info) return;

    const nbaTeam = state.playerTeamMap.get(String(playerName || "").toLowerCase()) || "";
    const pg = info.pregame;
    const pgHtml = pg
      ? `<div style="padding:8px 10px;border-radius:9px;background:rgba(244,63,94,0.1);border:1px solid rgba(244,63,94,0.3);margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;flex-wrap:wrap;">
            <span class="pill ${String(pg.status).toLowerCase().includes("out") ? "pill-red" : "pill-amber"}">賽前狀態：${esc(pg.status)}</span>
            ${pg.playingToday ? `<span class="pill pill-green">🔥 今日有賽</span>` : ""}
            <span style="font-size:0.75rem;color:var(--text-dim);font-family:var(--font-num);">${esc(pg.updatedAt || "")}</span>
          </div>
          ${pg.comment ? `<div style="color:#e2e8f0;font-size:0.76rem;">${esc(pg.comment)}</div>` : ""}
        </div>`
      : "";

    const newsHtml = (info.news || []).length
      ? info.news.map((n) => `
          <div style="padding-top:6px;border-top:1px solid rgba(148,163,184,0.12);margin-top:6px;">
            <div style="display:flex;justify-content:space-between;gap:6px;font-size:0.75rem;color:var(--text-dim);margin-bottom:2px;">
              <span>${esc(n.source)}</span><span>${esc(n.publishedAt)}</span>
            </div>
            <div style="font-weight:700;font-size:0.78rem;margin-bottom:2px;">
              ${safeHttpUrl(n.url) ? `<a href="${esc(safeHttpUrl(n.url))}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;text-decoration:none;">${esc(n.title)} ↗</a>` : esc(n.title)}
            </div>
            ${n.summary ? `<div style="color:var(--text-muted);font-size:0.75rem;">${esc(n.summary.slice(0, 140))}${n.summary.length > 140 ? "…" : ""}</div>` : ""}
          </div>`).join("")
      : "";

    const rf = state.recentForm?.byPlayer?.[String(playerName || "").toLowerCase()];
    const popPlayerObj = state.allPlayers?.players?.find((x) => x.player?.toLowerCase() === String(playerName || "").toLowerCase()) || { player: playerName, nbaTeam, positions: "" };
    const popDvpBadge = renderDvpBadgeForPlayer(nbaTeam, popPlayerObj.positions);
    const popMomBadge = renderMomentumPill(popPlayerObj);
    const popRosBadge = renderRosBadgeForPlayer(popPlayerObj);
    const dvpMomHtml = (popDvpBadge || popMomBadge || popRosBadge)
      ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">${popDvpBadge}${popMomBadge}${popRosBadge}</div>`
      : "";
    const rfHtml = rf && (rf.l7 || rf.l14)
      ? (() => {
          const isL7 = Boolean(rf.l7);
          const w = isL7 ? rf.l7 : rf.l14;
          const lbl = isL7 ? `近 7 天 (${w.gp}G)` : `近 14 天 (${w.gp}G)`;
          const mpgD = isL7 ? rf.mpgDelta7 : rf.mpgDelta14;
          const badge = rf.temp === "hot"
            ? `<span class="pill pill-green">🔥 近期發燙${mpgD != null && mpgD >= 3 ? ` (+${mpgD}m)` : ""}</span>`
            : rf.temp === "cold"
              ? `<span class="pill pill-red">❄️ 近期低迷</span>`
              : `<span class="pill pill-slate">近況平穩</span>`;
          return `<div style="padding:7px 9px;border-radius:9px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.22);margin-bottom:8px;font-size:0.75rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:3px;flex-wrap:wrap;">
              <strong style="color:#7dd3fc;">${lbl}｜Rank #${w.rank ?? "—"}</strong>${badge}
            </div>
            <div style="color:#cbd5e1;font-family:var(--font-num);">${w.mpg != null ? `${w.mpg}m · ` : ""}${fmtAvg(w.pts)}分 ${fmtAvg(w.reb)}板 ${fmtAvg(w.ast)}助 ${fmtAvg(w.tpm)}三分 · FG ${fmtPct(w.fgPct)}</div>
          </div>`;
        })()
      : "";

    pop.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
        <div class="player-cell" style="gap:7px;">
          ${playerAvatar(playerName, nbaTeam, "sm")}
          <strong style="font-size:0.86rem;">${esc(playerName)}</strong>
        </div>
        <button type="button" class="btn" style="padding:2px 7px;font-size:0.75rem;" id="closePopBtn">✕</button>
      </div>
      ${dvpMomHtml}
      ${pgHtml}${rfHtml}${newsHtml}`;

    pop.hidden = false;
    const rect = anchorEl.getBoundingClientRect();
    const popW = pop.offsetWidth || 350;
    const popH = pop.offsetHeight || 200;
    let left = Math.min(window.innerWidth - popW - 12, Math.max(12, rect.left - 20));
    let top = rect.bottom + 8;
    if (top + popH > window.innerHeight - 12 && rect.top - popH - 8 >= 12) top = rect.top - popH - 8;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    document.getElementById("closePopBtn")?.addEventListener("click", hidePlayerPopover);
  }

  function playerExtLinks(name, directId) {
    const q = encodeURIComponent(name || "");
    const yid = resolveYahooId(name, directId);
    const hasCareer = yid && state.playerAnalytics?.careerByYahooId?.[yid]?.seasons?.length;
    const careerBtn = hasCareer
      ? ` · <button type="button" class="career-btn" data-career-id="${esc(yid)}" data-career-name="${esc(name)}" title="查看 ${esc(name)} 完整 NBA 生涯歷季走勢">📈生涯</button>`
      : "";
    return `<span class="player-ext-links">· <a href="https://www.nba.com/search?q=${q}" target="_blank" rel="noopener noreferrer" title="在 NBA.com 查看 ${esc(name)}">NBA</a> · <a href="https://www.espn.com/search/_/q/${q}" target="_blank" rel="noopener noreferrer" title="在 ESPN 查看 ${esc(name)}">ESPN</a>${careerBtn}</span>`;
  }

  function playerNameLink(name, directId) {
    const yid = resolveYahooId(name, directId) || "";
    return `<button type="button" class="player-link player-link-btn" data-player-modal="${esc(name)}" data-player-yid="${esc(yid)}" title="查看 ${esc(name)} 完整戰情資料卡">${esc(name)}</button>${playerNewsDot(name)}`;
  }

  function closeCareerModal() {
    const modal = document.getElementById("careerModal");
    if (modal) { modal.hidden = true; modal.innerHTML = ""; }
  }

  async function openCareerModal(yahooId, playerName, initialTab = "career") {
    const modal = document.getElementById("careerModal");
    if (!modal) return;
    if (!state.analyticsLoaded) {
      modal.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" style="max-width:460px;text-align:center;padding:28px 20px;"><p style="font-weight:700;margin-bottom:8px;">⏳ 正在載入 ${esc(playerName || "球員")} 生涯與 Z-Score 數據…</p><p class="text-muted" style="font-size:0.8rem;">初次開啟進階資料庫約需 1 秒，之後將快取於本機。</p></div>`;
      modal.hidden = false;
      await ensurePlayerAnalytics();
      if (modal.hidden) return;
    }
    const nameKey = String(playerName || "").toLowerCase();
    const yid = String(yahooId || resolveYahooId(playerName) || "");
    const allP = (state.allPlayers?.players || []).find((p) => (yid && String(p.yahooId) === yid) || String(p.player || "").toLowerCase() === nameKey);
    const zP = (state.playerAnalytics?.zPlayers || []).find((p) => (yid && String(p.yahooId) === yid) || String(p.player || "").toLowerCase() === nameKey);
    const rf = state.recentForm?.byPlayer?.[nameKey] || null;
    const hoverInfo = state.pregame?.hoverByPlayer?.[nameKey] || null;
    const rec = yid ? state.playerAnalytics?.careerByYahooId?.[yid] : null;
    const hasCareer = Boolean(rec && rec.seasons?.length);
    if (!allP && !zP && !rf && !hoverInfo && !hasCareer) {
      showToast("正在載入球員資料，請稍候再點一次");
      if (!state.secondaryLoaded && !state.secondaryPromise) {
        state.secondaryPromise = hydrateSecondaryData();
      }
      return;
    }

    const nbaTeam = allP?.nbaTeam || zP?.nbaTeam || state.playerTeamMap.get(nameKey) || (hasCareer ? rec.seasons[rec.seasons.length - 1]?.t : "") || "";
    const posTxt = allP?.positions || zP?.positions || "—";
    const statusTxt = allP?.status || zP?.status || "";
    const rankVal = allP?.rank ?? zP?.rank ?? null;
    const rosVal = allP?.pctRos ?? null;
    const ownerTxt = allP?.isAvailable === false && allP?.owner
      ? `🏀 ${allP.owner}`
      : (allP?.availability ? `🟢 ${allP.availability}` : "—");
    const stSrc = allP || zP || {};
    const modalRules = getLeagueRules();
    const modalCaps = getLeagueCapabilities(modalRules);

    // Tab 1: Summary (Format-aware metrics + Schedule)
    const sumStats = modalRules.isHighScore
      ? [
          ["PTS", fmtAvg(stSrc.pts)], ["REB", fmtAvg(stSrc.reb)], ["AST", fmtAvg(stSrc.ast)],
          ["ST", fmtAvg(stSrc.st ?? stSrc.stl)], ["BLK", fmtAvg(stSrc.blk)],
          ["GP / MPG", `${stSrc.gp ?? "—"}G · ${stSrc.mpg ? fmtAvg(parseMpgNum(stSrc.mpg)) : "—"}m`],
        ]
      : [
          ["PTS", fmtAvg(stSrc.pts)], ["REB", fmtAvg(stSrc.reb)], ["AST", fmtAvg(stSrc.ast)],
          ["3PTM", fmtAvg(stSrc.tpm)], ["ST", fmtAvg(stSrc.st ?? stSrc.stl)], ["BLK", fmtAvg(stSrc.blk)],
          ["FG%", fmtPct(stSrc.fgPct)], ["FT%", fmtPct(stSrc.ftPct)], ["TO", fmtAvg(stSrc.to)],
          ["GP / MPG", `${stSrc.gp ?? "—"}G · ${stSrc.mpg ? fmtAvg(parseMpgNum(stSrc.mpg)) : "—"}m`],
        ];
    const zBlock = modalRules.isHighScore
      ? (() => {
          const hs = calcHighScoreProfile(stSrc, 3.5, modalRules, playerName);
          if (hs.muSeason == null) return "";
          return `<div class="diagnosis-box" style="margin-bottom:12px;">
            <div><strong>🔥 High Score 爆發估值（標準週 3.5 場，統計模型估算）：</strong></div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
              <span class="pill pill-blue">HS μ ${hs.muEff.toFixed(1)}</span>
              <span class="pill pill-slate">波動 σ ±${hs.sigma.toFixed(1)}</span>
              <span class="pill pill-amber">Peak(3.5) ${hs.peak.toFixed(1)}</span>
              <span class="pill ${hs.boomProb >= 0.45 ? "pill-green" : "pill-slate"}">≥${hs.boomThreshold} 炸分 ${Math.round(hs.boomProb * 100)}%</span>
            </div>
          </div>`;
        })()
      : modalRules.isPoints
        ? (() => {
            const fp = calcPlayerFpts(stSrc, modalRules.pointWeights);
            if (fp == null) return "";
            const normStat = { ...stSrc, st: stSrc.st ?? stSrc.stl };
            return `<div class="diagnosis-box" style="margin-bottom:12px;">
              <div><strong>⚡ 貴盟積分估值：FPTS/G ${fp.toFixed(1)} 分</strong></div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
                ${Object.entries(modalRules.pointWeights).map(([k, w]) => {
                  const v = normStat[k];
                  const contrib = v != null && Number.isFinite(Number(v)) ? Number(v) * Number(w) : null;
                  if (contrib == null) return "";
                  const cls = contrib > 0.5 ? "pill-green" : contrib < -0.5 ? "pill-red" : "pill-slate";
                  return `<span class="pill ${cls}">${esc(k.toUpperCase())} ${contrib >= 0 ? "+" : ""}${contrib.toFixed(1)}</span>`;
                }).join("")}
              </div>
            </div>`;
          })()
        : zP?.z
          ? `<div class="diagnosis-box" style="margin-bottom:12px;">
              <div><strong>🧮 ${esc(modalRules.catLabel)} Z-Score 強弱指標（總 Z：${zP.zTotal != null ? zP.zTotal.toFixed(2) : "—"}）：</strong></div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
                ${CATS.map((c) => {
                  const zv = zP.z[c.key];
                  const cls = zv >= 0.75 ? "pill-green" : zv <= -0.5 ? "pill-red" : "pill-slate";
                  return `<span class="pill ${cls}">${c.label} ${zv != null ? (zv >= 0 ? "+" : "") + zv.toFixed(2) : "—"}</span>`;
                }).join("")}
              </div>
            </div>`
          : "";
    const nbaSchedCur = (state.schedule?.currentWeekGrid?.teams || []).find((x) => x.team === nbaTeam);
    const nbaSchedNext = (state.schedule?.nextWeekGrid?.teams || []).find((x) => x.team === nbaTeam);
    const schedBlock = (nbaSchedCur || nbaSchedNext)
      ? `<div class="rule-box" style="padding:10px 12px;">
          <div class="rule-key">📅 ${esc(nbaTeam)} 本週／下週 NBA 賽程</div>
          <div class="rule-val">${nbaSchedCur ? `本週共 ${nbaSchedCur.games} 場（輕賽日 ${nbaSchedCur.lightGames}）` : "—"}${nbaSchedNext ? ` ｜ 下週共 ${nbaSchedNext.games} 場（輕賽日 ${nbaSchedNext.lightGames}）` : ""}</div>
        </div>`
      : "";
    const summaryTabHtml = `
      <div class="player-modal-stats">
        ${sumStats.map(([k, v]) => `<div class="player-modal-stat"><div class="player-modal-stat-k">${k}</div><div class="player-modal-stat-v">${v}</div></div>`).join("")}
      </div>
      ${zBlock}
      ${schedBlock}
    `;

    // Tab 2: Recent Form (Season vs L14 vs L7)
    const formRows = [
      ["整季場均", stSrc.gp ?? "—", stSrc.mpg ? fmtAvg(parseMpgNum(stSrc.mpg)) : "—", rankVal ? `#${rankVal}` : "—", fmtPct(stSrc.fgPct), fmtPct(stSrc.ftPct), fmtAvg(stSrc.tpm), fmtAvg(stSrc.pts), fmtAvg(stSrc.reb), fmtAvg(stSrc.ast), fmtAvg(stSrc.st ?? stSrc.stl), fmtAvg(stSrc.blk), fmtAvg(stSrc.to)],
      ...(rf?.l14 ? [["近 14 天 (L14)", rf.l14.gp ?? "—", fmtAvg(rf.l14.mpg), rf.l14.rank ? `#${rf.l14.rank}` : "—", fmtPct(rf.l14.fgPct), fmtPct(rf.l14.ftPct), fmtAvg(rf.l14.tpm), fmtAvg(rf.l14.pts), fmtAvg(rf.l14.reb), fmtAvg(rf.l14.ast), fmtAvg(rf.l14.st), fmtAvg(rf.l14.blk), fmtAvg(rf.l14.to)]] : []),
      ...(rf?.l7 ? [["近 7 天 (L7)", rf.l7.gp ?? "—", fmtAvg(rf.l7.mpg), rf.l7.rank ? `#${rf.l7.rank}` : "—", fmtPct(rf.l7.fgPct), fmtPct(rf.l7.ftPct), fmtAvg(rf.l7.tpm), fmtAvg(rf.l7.pts), fmtAvg(rf.l7.reb), fmtAvg(rf.l7.ast), fmtAvg(rf.l7.st), fmtAvg(rf.l7.blk), fmtAvg(rf.l7.to)]] : []),
    ];
    const formTabHtml = `
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th class="align-left">區間</th><th>GP</th><th>MPG</th><th>Rank</th><th>FG%</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th></tr></thead>
          <tbody>${formRows.map((r) => `<tr><td class="align-left"><strong>${r[0]}</strong></td>${r.slice(1).map((c) => `<td class="num">${c}</td>`).join("")}</tr>`).join("")}</tbody>
        </table>
      </div>
      ${!rf?.l7 && !rf?.l14 ? `<p class="muted-xs" style="margin-top:10px;">此球員近 7 / 14 天尚無足夠出賽樣本。</p>` : ""}
    `;

    // Tab 3: Career History (existing SVG + table)
    let careerTabHtml = `<p class="muted-xs" style="padding:14px;">此球員暫無 NBA 生涯歷季數據。</p>`;
    if (hasCareer) {
      const seasons = rec.seasons;
      const car = rec.career || {};
      const w = 660, h = 195, padL = 38, padR = 40, padT = 20, padB = 30;
      const plotW = w - padL - padR, plotH = h - padT - padB;
      const maxPts = Math.max(15, ...seasons.map((s) => s.pts || 0)) * 1.15;
      const barSlot = plotW / Math.max(1, seasons.length);
      const barW = Math.min(34, Math.max(10, barSlot * 0.56));
      const xCenter = (i) => padL + barSlot * (i + 0.5);
      const yPts = (v) => padT + plotH - ((v || 0) / maxPts) * plotH;
      const yFg = (v) => padT + plotH - (Math.max(0.25, Math.min(0.70, v || 0.45)) - 0.25) / 0.45 * plotH;
      const bars = seasons.map((s, i) => {
        const cx = xCenter(i), y = yPts(s.pts || 0), bh = Math.max(2, padT + plotH - y), isCur = s.s === "2026-27";
        return `<rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${isCur ? "#fbbf24" : "rgba(56,189,248,0.45)"}"><title>${esc(s.s)} (${esc(s.t)}): ${fmtAvg(s.pts)} PTS / FG ${fmtPct(s.fg)} / ${s.gp ?? "—"}G</title></rect><text x="${cx.toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" fill="${isCur ? "#fbbf24" : "#cbd5e1"}" font-size="9.5" font-family="Space Grotesk, sans-serif">${fmtAvg(s.pts)}</text><text x="${cx.toFixed(1)}" y="${h - 9}" text-anchor="middle" fill="#94a3b8" font-size="9.5" font-family="Space Grotesk, sans-serif">${esc(String(s.s || "").slice(2))}</text>`;
      }).join("");
      const fgPtsStr = seasons.map((s, i) => (s.fg != null ? `${xCenter(i).toFixed(1)},${yFg(s.fg).toFixed(1)}` : null)).filter(Boolean).join(" ");
      const fgDots = seasons.map((s, i) => (s.fg != null ? `<circle cx="${xCenter(i).toFixed(1)}" cy="${yFg(s.fg).toFixed(1)}" r="3.2" fill="#34d399" stroke="#0f172a" stroke-width="1.2"><title>${esc(s.s)} FG%: ${fmtPct(s.fg)}</title></circle>` : "")).join("");
      const fgAxisTicks = [0.60, 0.45, 0.30].map((v) => `<text x="${w - 4}" y="${(yFg(v) + 3).toFixed(1)}" text-anchor="end" fill="#34d399" font-size="9" opacity="0.8" font-family="Space Grotesk, sans-serif">${fmtPct(v)}</text>`).join("");
      const spanNote = rec.seasonsCount > seasons.length
        ? `共 ${rec.seasonsCount} 季例行賽（圖表顯示近 ${seasons.length} 季，季中轉隊合併為 TOT）`
        : `共 ${rec.seasonsCount} 季例行賽（季中轉隊自動合併為 TOT）`;
      const rowsHtml = [...seasons].reverse().map((s) => `
        <tr style="${s.s === "2026-27" ? "background:rgba(245,158,11,0.09);" : ""}">
          <td class="align-left"><strong>${esc(s.s)}</strong></td><td class="align-left">${esc(s.t || "—")}</td>
          <td class="num">${s.gp ?? "—"}</td><td class="num">${fmtAvg(s.mpg)}</td><td class="num">${fmtPct(s.fg)}</td><td class="num">${fmtPct(s.ft)}</td>
          <td class="num">${fmtAvg(s.tpm)}</td><td class="num"><strong>${fmtAvg(s.pts)}</strong></td><td class="num">${fmtAvg(s.reb)}</td>
          <td class="num">${fmtAvg(s.ast)}</td><td class="num">${fmtAvg(s.st)}</td><td class="num">${fmtAvg(s.blk)}</td><td class="num">${fmtAvg(s.to)}</td>
        </tr>`).join("");
      const carRow = car.gp != null ? `
        <tr style="background:rgba(15,23,42,0.95);font-weight:800;border-top:2px solid rgba(245,158,11,0.4);">
          <td class="align-left text-accent">生涯平均</td><td class="align-left text-muted">${rec.seasonsCount} 季</td>
          <td class="num">${car.gp ?? "—"}</td><td class="num">${fmtAvg(car.mpg)}</td><td class="num">${fmtPct(car.fgPct)}</td><td class="num">${fmtPct(car.ftPct)}</td>
          <td class="num">${fmtAvg(car.tpm)}</td><td class="num text-accent">${fmtAvg(car.pts)}</td><td class="num">${fmtAvg(car.reb)}</td>
          <td class="num">${fmtAvg(car.ast)}</td><td class="num">${fmtAvg(car.stl)}</td><td class="num">${fmtAvg(car.blk)}</td><td class="num">${fmtAvg(car.to)}</td>
        </tr>` : "";
      careerTabHtml = `
        <p class="muted-xs" style="margin-bottom:8px;">${spanNote}｜藍柱＝歷季 PTS、金柱＝2026–27 本季、綠線＝FG%（右軸）</p>
        <div style="overflow-x:auto;margin-bottom:14px;background:rgba(2,6,23,0.45);border:1px solid var(--border);border-radius:12px;padding:8px;">
          <svg viewBox="0 0 ${w} ${h}" style="width:100%;max-height:200px;display:block;">${bars}${fgPtsStr ? `<polyline fill="none" stroke="#34d399" stroke-width="2" points="${fgPtsStr}" />` : ""}${fgDots}${fgAxisTicks}</svg>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th class="align-left">賽季</th><th class="align-left">球隊</th><th>GP</th><th>MPG</th><th>FG%</th><th>FT%</th><th>3PTM</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th></tr></thead>
            <tbody>${rowsHtml}${carRow}</tbody>
          </table>
        </div>`;
    }

    // Tab 4: Player Notes & News
    const pgNote = hoverInfo?.pregame;
    const newsItems = hoverInfo?.news || (state.news?.items || []).filter((n) => (n.matchedPlayers || []).some((m) => String(m.player || "").toLowerCase() === nameKey)).slice(0, 5);
    const newsTabHtml = `
      ${pgNote ? `
        <div class="rule-box" style="padding:10px 12px;margin-bottom:10px;border-color:rgba(244,63,94,0.35);">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <span class="pill ${String(pgNote.status).toLowerCase().includes("out") ? "pill-red" : "pill-amber"}">賽前傷兵狀態：${esc(pgNote.status)}</span>
            <span class="dim-xs">${esc(pgNote.updatedAt || "")} TST</span>
          </div>
          ${pgNote.comment ? `<div style="font-size:0.82rem;color:#e2e8f0;">${esc(pgNote.comment)}</div>` : ""}
        </div>` : ""}
      ${newsItems.length
        ? newsItems.map((n) => `
            <div class="rule-box" style="padding:10px 12px;margin-bottom:8px;">
              <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:4px;"><span class="pill pill-slate">${esc(n.source || "News")}</span><span class="dim-xs">${esc(n.publishedAt || "")}</span></div>
              <div style="font-weight:700;font-size:0.86rem;margin-bottom:4px;">${safeHttpUrl(n.url) ? `<a href="${esc(safeHttpUrl(n.url))}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;">${esc(n.title)} ↗</a>` : esc(n.title)}</div>
              ${n.summary ? `<div class="muted-xs">${esc(n.summary)}</div>` : ""}
            </div>`).join("")
        : (!pgNote ? `<p class="muted-xs" style="padding:14px;">近期無重大傷兵或 Player Notes 更新。</p>` : "")}
    `;

    const activeTab = (initialTab === "career" && !hasCareer) ? "summary" : initialTab;
    const renderModalTab = (tabKey) => {
      modal.querySelectorAll("#playerModalTabs button").forEach((b) => b.classList.toggle("active", b.dataset.ptab === tabKey));
      const host = document.getElementById("playerModalBody");
      if (!host) return;
      host.innerHTML = tabKey === "form" ? formTabHtml : tabKey === "career" ? careerTabHtml : tabKey === "news" ? newsTabHtml : summaryTabHtml;
    };

    modal.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="${esc(playerName)} 球員資料卡">
        <div class="modal-sticky-top">
          <div class="section-head" style="margin-bottom:10px;">
            <div class="player-cell">
              ${playerAvatar(playerName, nbaTeam, "md")}
              <div>
                <h3 class="section-title">${esc(playerName)} ${statusTxt ? `<span class="pill ${isOutStatus(statusTxt) ? "pill-red" : isQStatus(statusTxt) ? "pill-amber" : "pill-slate"}">${esc(statusTxt)}</span>` : ""}</h3>
                <p class="section-sub">${esc(nbaTeam || "—")} · ${esc(posTxt)} ｜ Rank #${rankVal ?? "—"} ｜ Ros ${rosVal != null ? `${rosVal}%` : "—"} ｜ ${ownerTxt}</p>
              </div>
            </div>
            <div class="flex-wrap-gap">
              ${allP?.isAvailable && modalCaps.showWaiverSimulator ? `<button type="button" class="btn btn-primary btn-xs" id="modalJumpFaBtn">⚡ 抓放試算</button>` : ""}
              <a class="btn btn-xs" href="${esc(playerYahooUrl(playerName, yid))}" target="_blank" rel="noopener noreferrer">Yahoo ↗</a>
              <button type="button" class="btn btn-xs" id="closeCareerModalBtn">✕ 關閉</button>
            </div>
          </div>
          <div class="segmented" id="playerModalTabs">
            <button type="button" class="${activeTab === "summary" ? "active" : ""}" data-ptab="summary">📋 總覽</button>
            <button type="button" class="${activeTab === "form" ? "active" : ""}" data-ptab="form">🔥 近況 L7/L14</button>
            <button type="button" class="${activeTab === "career" ? "active" : ""}" data-ptab="career">📈 NBA 生涯歷季</button>
            <button type="button" class="${activeTab === "news" ? "active" : ""}" data-ptab="news">📰 動態${newsItems.length ? ` (${newsItems.length})` : ""}</button>
          </div>
        </div>
        <div id="playerModalBody"></div>
      </div>`;
    modal.hidden = false;
    renderModalTab(activeTab);
    modal.querySelectorAll("#playerModalTabs button").forEach((b) => {
      b.addEventListener("click", () => renderModalTab(b.dataset.ptab));
    });
    document.getElementById("closeCareerModalBtn")?.addEventListener("click", closeCareerModal);
    document.getElementById("modalJumpFaBtn")?.addEventListener("click", () => {
      closeCareerModal();
      state.waiverAddPlayer = playerName;
      state.waiverScope = "all";
      state.waiverSimOpen = true;
      navigateWithSecondary(() => { state.activeTab = "market"; state.marketSubTab = "radar"; state.waiverSubTab = "radar"; });
    });
  }

  function rebuildPlayerLookups() {
    state.playerIdMap = new Map();
    state.playerTeamMap = new Map();
    const register = (p) => {
      if (!p || !p.player) return;
      const k = p.player.toLowerCase();
      if (p.yahooId && !state.playerIdMap.has(k)) state.playerIdMap.set(k, String(p.yahooId));
      if (p.nbaTeam && !state.playerTeamMap.has(k)) state.playerTeamMap.set(k, p.nbaTeam);
    };
    if (state.allPlayers?.players) state.allPlayers.players.forEach(register);
    if (state.data?.teams) {
      for (const t of state.data.teams) {
        (t.roster || []).forEach(register);
        (t.keepers || []).forEach(register);
      }
    }
    if (state.data?.faPool?.players) state.data.faPool.players.forEach(register);
    if (state.trends) {
      (state.trends.mostAdded || []).forEach(register);
      (state.trends.mostDropped || []).forEach(register);
      (state.trends.mostTraded || []).forEach(register);
      (state.trends.transactions || []).forEach((tx) => (tx.moves || []).forEach(register));
    }
  }

  function avatarImg(team, extraClass = "") {
    const initial = esc((team.name || "?").slice(0, 1));
    const fallbackSvg = `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="20" fill="#1e293b"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#fbbf24" font-size="18" font-family="sans-serif" font-weight="700">${initial}</text></svg>`
    )}`;
    const safeSrc = safeLogoUrl(team.logo) || fallbackSvg;
    return `<img class="team-avatar ${extraClass}" src="${esc(safeSrc)}" data-fallback-src="${esc(fallbackSvg)}" alt="${esc(team.name)}" loading="lazy" />`;
  }

  const OUT_STATUSES = new Set(["O", "INJ", "OFS"]);
  const Q_STATUSES = new Set(["Q", "D", "GTD"]);

  function isOutStatus(s) { return OUT_STATUSES.has(s); }
  function isQStatus(s) { return Q_STATUSES.has(s); }
  function isInjuredStatus(s) { return OUT_STATUSES.has(s) || Q_STATUSES.has(s); }

  function isIlSlotViolation(p) {
    if (!isIlSlot(p?.slot)) return false;
    // IL+ allows O/INJ/OFS + Q/D/GTD; regular IL strictly requires O/INJ/OFS (Q/D/GTD or NA locks Yahoo Add/Drop!)
    if (p.slot === "IL+") return !isOutStatus(p.status) && !isQStatus(p.status);
    return !isOutStatus(p.status);
  }

  function getFreeIlBreakdown(roster, rules) {
    const usedIl = roster.filter((p) => p.slot === "IL").length;
    const usedIlPlus = roster.filter((p) => p.slot === "IL+").length;
    const freeIl = Math.max(0, rules.ilOnlySlots - usedIl);
    const freeIlPlus = Math.max(0, rules.ilPlusSlots - usedIlPlus);
    const outEligible = roster.filter((p) => !isIlSlot(p.slot) && isOutStatus(p.status));
    const qEligible = roster.filter((p) => !isIlSlot(p.slot) && isQStatus(p.status));
    const outToIl = outEligible.slice(0, freeIl);
    const remOut = outEligible.slice(outToIl.length);
    const toIlPlus = [...remOut, ...qEligible].slice(0, freeIlPlus);
    return { usedIl, usedIlPlus, freeIl, freeIlPlus, movable: [...outToIl, ...toIlPlus], qBlocked: freeIlPlus > 0 ? [] : qEligible };
  }

  function injurySummary(team) {
    const out = team.roster.filter((p) => isOutStatus(p.status)).length;
    const q = team.roster.filter((p) => isQStatus(p.status)).length;
    const healthyInIl = team.roster.filter((p) => isIlSlotViolation(p)).length;
    return { out, q, total: out + q, healthyInIl };
  }

  function exactStatValue(cat, statsObj) {
    if (!statsObj) return null;
    if (cat.key === "fgPct" && statsObj.fga > 0) return statsObj.fgm / statsObj.fga;
    if (cat.key === "ftPct" && statsObj.fta > 0) return statsObj.ftm / statsObj.fta;
    return statsObj[cat.key];
  }

  function compareStatObjects(cat, stA, stB) {
    const aVal = exactStatValue(cat, stA);
    const bVal = exactStatValue(cat, stB);
    if (aVal == null && bVal == null) return 0;
    if (aVal == null) return -1;
    if (bVal == null) return 1;
    if (Math.abs(aVal - bVal) < 1e-12) return 0;
    if (cat.lowerBetter) return aVal < bVal ? 1 : -1;
    return aVal > bVal ? 1 : -1;
  }

  function cmpNullable(a, b, mult) {
    const aNull = a == null || Number.isNaN(a);
    const bNull = b == null || Number.isNaN(b);
    if (aNull && bNull) return 0;
    if (aNull) return 1;
    if (bNull) return -1;
    return (a - b) * mult;
  }

  function daysUntil(dateStr) {
    let raw = String(dateStr || "").trim();
    if (!raw || raw === "—" || raw === "-") return null;
    if (!/\d{4}/.test(raw) && /^[A-Za-z]+\s+\d{1,2}$/.test(raw)) {
      const now = new Date();
      const cand = new Date(`${raw}, ${now.getFullYear()} 23:59:59`);
      if (!Number.isNaN(cand.getTime())) {
        if (cand.getTime() < now.getTime() - 1000 * 60 * 60 * 24 * 60) {
          cand.setFullYear(now.getFullYear() + 1);
        }
        return Math.ceil((cand - now) / (1000 * 60 * 60 * 24));
      }
    }
    const target = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59`) : new Date(`${raw} 23:59:59`);
    if (Number.isNaN(target.getTime())) return null;
    return Math.ceil((target - new Date()) / (1000 * 60 * 60 * 24));
  }

  function fmtAvg(v, decimals = 1) {
    if (v == null || Number.isNaN(v)) return "—";
    return Number(v).toFixed(decimals);
  }

  function fmtPct(v) {
    if (v == null || Number.isNaN(v)) return "—";
    return Number(v).toFixed(3).replace(/^0/, "");
  }

  function computeAnalytics(teams) {
    const catStats = {};
    for (const cat of CATS) {
      const vals = teams.map((t) => exactStatValue(cat, t.stats) ?? 0);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
      const std = Math.sqrt(variance) || 1;
      let weightedMean = mean;
      if (cat.key === "fgPct") {
        const totFgm = teams.reduce((s, t) => s + (t.stats.fgm || 0), 0);
        const totFga = teams.reduce((s, t) => s + (t.stats.fga || 0), 0);
        if (totFga > 0) weightedMean = totFgm / totFga;
      } else if (cat.key === "ftPct") {
        const totFtm = teams.reduce((s, t) => s + (t.stats.ftm || 0), 0);
        const totFta = teams.reduce((s, t) => s + (t.stats.fta || 0), 0);
        if (totFta > 0) weightedMean = totFtm / totFta;
      }
      const sorted = [...teams].sort((a, b) => {
        const diff = compareStatObjects(cat, a.stats, b.stats);
        if (diff !== 0) return -diff;
        return a.rank - b.rank;
      });
      const rankMap = {};
      sorted.forEach((t, idx) => { rankMap[t.id] = idx + 1; });
      catStats[cat.key] = { mean, weightedMean, std, rankMap, leader: sorted[0] };
    }

    const allPlay = {};
    for (const t of teams) {
      let w = 0, l = 0, tie = 0;
      const vs = [];
      for (const opp of teams) {
        if (opp.id === t.id) continue;
        let mw = 0, ml = 0, mt = 0;
        const details = [];
        for (const cat of CATS) {
          const res = compareStatObjects(cat, t.stats, opp.stats);
          if (res > 0) { mw++; details.push({ cat, res: "w" }); }
          else if (res < 0) { ml++; details.push({ cat, res: "l" }); }
          else { mt++; details.push({ cat, res: "t" }); }
        }
        w += mw; l += ml; tie += mt;
        vs.push({ opp, mw, ml, mt, details });
      }
      const total = w + l + tie;
      allPlay[t.id] = {
        w, l, tie,
        pct: total ? (w + tie * 0.5) / total : 0,
        vs: vs.sort((a, b) => a.opp.rank - b.opp.rank),
      };
    }

    const powerOrder = [...teams].sort((a, b) => allPlay[b.id].pct - allPlay[a.id].pct);
    powerOrder.forEach((t, idx) => { allPlay[t.id].simRank = idx + 1; });

    return { catStats, allPlay };
  }

  // ---------- BUMP CHART (DYNAMIC WEEKLY RANK TRAJECTORY) ----------
  function buildBumpChartSvg(teams) {
    const w = 680, h = 330;
    const padL = 42, padR = 132, padT = 26, padB = 30;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const hasHist = teams.some((t) => (t.weeklyHistory || []).length >= 2);
    if (!hasHist) {
      return `<div style="padding:26px 14px;text-align:center;color:var(--text-muted);font-size:0.84rem;border:1px dashed var(--border);border-radius:12px;">📈 外部公開聯盟目前僅同步賽季累積戰績與總數據，暫無逐週歷史排名軌跡圖。</div>`;
    }
    const rules = getLeagueRules();
    const maxWeek = Math.max(2, ...teams.map((t) => (t.weeklyHistory || []).length));
    const weeks = Array.from({ length: maxWeek }, (_, i) => i + 1);
    const xOf = (wk) => padL + ((wk - 1) / Math.max(1, maxWeek - 1)) * plotW;
    const yOf = (rk) => padT + ((rk - 1) / Math.max(1, rules.numTeams - 1)) * plotH;

    const visibleTeams = teams.filter((t) => {
      if (state.trendFilter === "top6") return t.rank <= rules.playoffTeams;
      if (state.trendFilter === "bubble") return t.rank >= Math.max(1, rules.playoffTeams - 1) && t.rank <= Math.min(rules.numTeams, rules.playoffTeams + 4);
      return true;
    });

    const gridLines = weeks.map((wk) => {
      const x = xOf(wk);
      return `
        <line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${h - padB}" stroke="rgba(148,163,184,0.12)" stroke-width="1" />
        <text x="${x.toFixed(1)}" y="${h - 9}" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="Space Grotesk, sans-serif">W${wk}</text>`;
    }).join("");

    const nT = Math.max(2, rules.numTeams);
    const poT = Math.max(1, Math.min(nT, rules.playoffTeams));
    const tickSet = new Set([1, Math.round(nT / 4), poT, Math.min(nT, poT + 1), Math.round((nT * 3) / 4), nT].filter((x) => x >= 1 && x <= nT));
    const yLabels = [...tickSet].sort((a, b) => a - b).map((rk) => {
      const y = yOf(rk);
      return `<text x="26" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="10.5" font-family="Space Grotesk, sans-serif">#${rk}</text>`;
    }).join("");

    const cutoffLine = poT < nT
      ? (() => {
          const cutoffY = (yOf(poT) + yOf(poT + 1)) / 2;
          return `
      <line x1="${padL}" y1="${cutoffY.toFixed(1)}" x2="${w - padR}" y2="${cutoffY.toFixed(1)}" stroke="rgba(245,158,11,0.6)" stroke-width="1.3" stroke-dasharray="5 4" />
      <text x="${padL + 6}" y="${(cutoffY - 5).toFixed(1)}" fill="#fbbf24" font-size="9.5" font-weight="700">▲ 季後賽前 ${poT} 線</text>`;
        })()
      : "";

    const lines = visibleTeams.map((t) => {
      const color = PALETTE[(t.rank - 1) % PALETTE.length];
      const isFocused = state.trendFocusId === t.id;
      const dimmed = state.trendFocusId && !isFocused;
      const opacity = dimmed ? 0.16 : isFocused ? 1 : 0.88;
      const strokeW = isFocused ? 3.5 : 2.2;
      const hist = t.weeklyHistory || [];
      if (!hist.length) return "";

      const pts = hist.map((hw) => `${xOf(hw.week).toFixed(1)},${yOf(hw.rank).toFixed(1)}`).join(" ");
      const dots = hist.map((hw) =>
        `<circle cx="${xOf(hw.week).toFixed(1)}" cy="${yOf(hw.rank).toFixed(1)}" r="${isFocused ? 4.2 : 3}" fill="${color}" stroke="#090d16" stroke-width="1.2">
          <title>${esc(t.name)} W${hw.week}: #${hw.rank}（當週 ${hw.w}-${hw.l}-${hw.t}｜累積 ${hw.cumW}-${hw.cumL}-${hw.cumT}）</title>
        </circle>`
      ).join("");

      const last = hist[hist.length - 1];
      const label = `<text x="${(w - padR + 8).toFixed(1)}" y="${(yOf(last.rank) + 4).toFixed(1)}" fill="${color}" font-size="11" font-weight="${isFocused ? "800" : "700"}">#${t.rank} ${esc(t.name)}</text>`;
      return `<g opacity="${opacity}"><polyline fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-linejoin="round" stroke-linecap="round" points="${pts}" />${dots}${label}</g>`;
    }).join("");

    return `<svg class="bump-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Week 1 至 Week ${maxWeek} 排名走勢圖">${gridLines}${yLabels}${cutoffLine}${lines}</svg>`;
  }

  // ---------- TAB 0: DAILY GM HUB ("☀️ 今日戰情") ----------
  function buildQuickJumpBar(items) {
    if (!items || !items.length) return "";
    return `<nav class="quick-jump-bar" aria-label="本頁快速跳轉">${items.map((it) => `<button type="button" class="quick-jump-chip" data-jump-target="${esc(it.id)}">${esc(it.label)}</button>`).join("")}</nav>`;
  }

  function renderGameEnvBadges(nbaTeam) {
    const ge = nbaTeam ? state.pregame?.teamGameEnv?.[nbaTeam] : null;
    if (!ge) return "";
    let out = "";
    if (ge.paceTier === "high" && ge.overUnder != null) {
      out += ` <span class="pill pill-amber game-env-pill" title="今日比賽預期總分偏高，進攻節奏快">🔥 O/U ${ge.overUnder}</span>`;
    }
    if (ge.blowoutRisk && ge.absSpread != null) {
      out += ` <span class="pill pill-red game-env-pill" title="讓分差達 ${ge.absSpread} 分，末節恐有垃圾時間風險">⚠️ 分差 ${ge.absSpread}</span>`;
    }
    return out;
  }

  function getTodayOppMap() {
    const map = {};
    for (const g of state.pregame?.games || []) {
      if (g.away && g.home) {
        map[g.away] = g.home;
        map[g.home] = g.away;
      }
    }
    return map;
  }

  function renderDvpBadgeForPlayer(nbaTeam, positions) {
    const bh = window.__BASKETHUB__;
    if (!bh?.getPlayerDvPBadge || !state.dvp || !nbaTeam) return "";
    const opp = getTodayOppMap()[nbaTeam];
    if (!opp) return "";
    const info = bh.getPlayerDvPBadge(state.dvp, opp, positions);
    if (!info) return "";
    if (info.tier === "neutral") return "";
    const tip = `今日對 ${opp}（近 21 天對 ${info.pos} 防守 #${info.rank}/30：場均失 ${info.pts}P / ${info.reb}R / ${info.ast}A / ${info.tpm} 3PM，對手 FG% ${fmtPct(info.fgPct)}）`;
    return ` <span class="pill ${info.pillClass} game-env-pill" title="${esc(tip)}">${esc(info.label)}</span>`;
  }

  function renderB2bBadge(nbaTeam) {
    const bh = window.__BASKETHUB__;
    if (!bh?.getTodayB2bMap || !nbaTeam || !state.schedule) return "";
    const b2b = bh.getTodayB2bMap(state.schedule)[nbaTeam];
    if (b2b === "leg2") {
      return ` <span class="pill pill-red game-env-pill" title="昨日已出賽、今日背靠背第 2 戰，輪休或限時風險較高">🛌 B2B第2戰</span>`;
    }
    if (b2b === "leg1") {
      return ` <span class="pill pill-slate game-env-pill" title="今日出賽且明日連戰（背靠背第 1 戰）">📅 B2B連戰</span>`;
    }
    return "";
  }

  function renderMomentumPill(playerObj) {
    const bh = window.__BASKETHUB__;
    if (!bh?.formatMomentumBadge) return "";
    let target = playerObj;
    if (!target?.momentum && state.playerAnalytics?.zPlayers) {
      const yid = target?.yahooId ? String(target.yahooId) : "";
      const found = state.playerAnalytics.zPlayers.find((z) => (yid && String(z.yahooId) === yid) || z.player === target?.player);
      if (found?.momentum) target = found;
    }
    const mb = bh.formatMomentumBadge(target);
    if (!mb) return "";
    return ` <span class="pill ${mb.pillClass}" title="${esc(mb.title)}">${esc(mb.text)}</span>`;
  }

  function renderTodayHub(analytics) {
    const { teams, week9Matchups, meta } = state.data;
    const rules = getLeagueRules();
    const caps = getLeagueCapabilities(rules);
    const pg = state.pregame || { updatedAt: "尚未同步", slateDateEst: "", gamesCount: 0, isLightNight: false, playingTeams: [], games: [], injuries: [] };
    const sched = state.schedule;
    const focusTeam = state.focusTeamId ? getTeamById(state.focusTeamId) : null;
    const playingSet = new Set(pg.playingTeams || []);

    // 1. Healthy players sitting in IL slots (locks Yahoo Add/Drop!)
    const ilAlerts = [];
    for (const t of teams) {
      if (focusTeam && t.id !== focusTeam.id) continue;
      for (const p of t.roster) {
        if (isIlSlotViolation(p)) {
          ilAlerts.push({ team: t, player: p });
        }
      }
    }

    // 2. Pre-game injuries (prioritize playing today & rostered; universal mode prioritizes custom roster then today's NBA slate)
    let allInj;
    if (rules.isUniversal) {
      const myInj = (pg.injuries || []).filter((x) => !x.isAvailable);
      const otherToday = (pg.injuries || []).filter((x) => x.isAvailable && x.playingToday);
      allInj = myInj.length || otherToday.length ? [...myInj, ...otherToday] : (pg.injuries || []);
    } else {
      const relevantInj = (pg.injuries || []).filter((x) => {
        if (focusTeam) return x.teamId === focusTeam.id;
        return x.playingToday && !x.isAvailable;
      });
      allInj = focusTeam
        ? relevantInj
        : (relevantInj.length ? relevantInj : (pg.injuries || []).filter((x) => !x.isAvailable));
    }
    const shownInj = state.todayInjExpanded ? allInj.slice(0, 20) : allInj.slice(0, 5);
    const hasMoreInj = allInj.length > 5;

    const gamesChips = (pg.games || []).map((g) => {
      const scoreOrTime = g.state === "pre"
        ? esc(g.tipoffTst.replace(/^\d+\/\d+\s+/, ""))
        : `${esc(g.awayScore ?? "")}-${esc(g.homeScore ?? "")} ${esc(g.detail)}`;
      const ge = g.gameEnv;
      const ouTxt = ge?.overUnder != null
        ? ` <span class="game-env-pill ${ge.paceTier === "high" ? "pill pill-amber" : "text-dim"}" title="預期總分 O/U ${ge.overUnder}${ge.blowoutRisk ? ` · 讓分差 ${ge.absSpread}（末節垃圾時間風險）` : ""}">${ge.paceTier === "high" ? "🔥 " : ""}O/U ${ge.overUnder}${ge.blowoutRisk ? " ⚠️" : ""}</span>`
        : "";
      return `<span class="slate-pill"><strong>${esc(g.away)} @ ${esc(g.home)}</strong><span class="text-muted">${scoreOrTime}</span>${ouTxt}</span>`;
    }).join("");

    const injRowsHtml = shownInj.length
      ? shownInj.map((x) => {
          const stCls = String(x.status).toLowerCase().includes("out") ? "pill-red" : String(x.status).toLowerCase().includes("prob") ? "pill-green" : "pill-amber";
          return `
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.75);border:1px solid var(--border);flex-wrap:wrap;">
              <div style="flex:1;min-width:220px;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
                  ${playerAvatar(x.player, x.nbaTeam, "sm")}
                  ${playerNameLink(x.player, x.yahooId)}
                  <span class="pill ${stCls}">${esc(x.status)}</span>
                  ${x.playingToday ? `<span class="pill pill-green">🔥 今日有賽</span>` : ""}
                  ${x.teamId ? `<button class="team-name-btn" data-roster-team="${x.teamId}" style="font-size:0.75rem;color:#7dd3fc;">🏀 ${esc(x.owner)}</button>` : `<span class="pill pill-slate">FA</span>`}
                </div>
                ${x.comment ? `<div class="muted-xs inj-comment" role="button" tabindex="0" aria-expanded="false" title="點擊展開／收合完整說明">${esc(x.comment)}</div>` : ""}
              </div>
              <span style="font-size:0.75rem;color:var(--text-dim);font-family:var(--font-num);white-space:nowrap;">${esc(x.updatedAt)} TST</span>
            </div>`;
        }).join("")
      : `<p style="font-size:0.8rem;color:#6ee7b7;">🎉 ${focusTeam ? `${esc(focusTeam.name)} ` : ""}今日賽前傷兵名單無重大缺陣更新！</p>`;

    // 3. Compact Week Live Matchups with 2 tightest categories highlighted
    const tightestTwo = (stA, stB) => {
      if (!stA || !stB) return [];
      const diffs = [];
      for (const cat of CATS) {
        const a = exactStatValue(cat, stA);
        const b = exactStatValue(cat, stB);
        if (a == null || b == null) continue;
        const absDiff = Math.abs(a - b);
        const normScale = cat.key === "fgPct" || cat.key === "ftPct" ? absDiff / 0.015 : cat.key === "pts" ? absDiff / 15 : cat.key === "reb" ? absDiff / 6 : cat.key === "ast" ? absDiff / 5 : absDiff / 2.2;
        const labelVal = absDiff < 1e-9 ? "平手" : (cat.key === "fgPct" || cat.key === "ftPct" || cat.key === "tpPct") ? `差 ${(absDiff * 100).toFixed(1)}%` : (cat.key === "ato" ? `差 ${absDiff.toFixed(2)}` : `差 ${Math.round(absDiff)}`);
        diffs.push({ label: `${cat.label} ${labelVal}`, score: normScale });
      }
      diffs.sort((x, y) => x.score - y.score);
      return diffs.slice(0, 2);
    };

    const miniMatchups = (week9Matchups || []).map((m) => {
      const a = getTeamById(m.teamAId);
      const b = getTeamById(m.teamBId);
      const isFocused = focusTeam && (a.id === focusTeam.id || b.id === focusTeam.id);
      const proj = projectWeekMatchup(m);
      const tight = proj ? proj.flippable.slice(0, 2) : tightestTwo(m.liveStatsA, m.liveStatsB);
      return `
        <div class="daily-matchup-mini ${isFocused ? "focused-team" : ""}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              ${avatarImg(a)}<strong style="font-size:0.82rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(a.name)}</strong>
            </div>
            <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
              <span class="pill pill-blue" style="font-family:var(--font-num);font-weight:800;">${m.scoreA} - ${m.scoreB}${m.ties ? ` - ${m.ties}` : ""}</span>
              ${proj ? `<span class="pill pill-purple" style="font-family:var(--font-num);font-weight:700;" title="週日結算預估比分（依剩餘出賽 ${proj.remStartsA.toFixed(0)} vs ${proj.remStartsB.toFixed(0)} 場模擬）">🔮 ${proj.scoreA}-${proj.scoreB}${proj.ties ? `-${proj.ties}` : ""}</span>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <strong style="font-size:0.82rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(b.name)}</strong>${avatarImg(b)}
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              ${tight.map((t) => `<span class="pill pill-amber text-xs">🔥 ${esc(t.label)}</span>`).join("")}
            </div>
            <button class="btn" style="padding:2px 8px;font-size:0.75rem;" data-open-matchups="1">${rules.isPoints ? "看 FPTS 預測 →" : `看 ${rules.catLabel} 預測 →`}</button>
          </div>
        </div>`;
    }).join("");

    // 4. Today's Top Streaming FA (boost players whose NBA team plays on current slate!)
    const streamers = [...((sched && sched.streamingTargets) || [])]
      .sort((a, b) => ((playingSet.has(b.nbaTeam) ? 1 : 0) - (playingSet.has(a.nbaTeam) ? 1 : 0)) || b.streamScore - a.streamScore)
      .slice(0, 6);

    const streamMini = streamers.map((p) => {
      const fpMini = rules.isPoints ? calcPlayerFpts(p, rules.pointWeights) : null;
      const hsMini = rules.isHighScore ? calcHighScoreProfile(p, Math.max(1, p.remGames || 1), rules, p.player) : null;
      const metricChip = rules.isHighScore && hsMini?.muSeason != null
        ? `<span class="mini-stat-chip is-hi">Peak ${hsMini.peak.toFixed(1)}</span>`
        : rules.isPoints && fpMini != null
          ? `<span class="mini-stat-chip is-hi">${fpMini.toFixed(1)} FPTS</span>`
          : "";
      return `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.78);border:1px solid var(--border);flex-wrap:wrap;">
        <div class="player-cell">
          ${playerAvatar(p.player, p.nbaTeam, "sm")}
          <div>
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:0.83rem;">
              ${playerNameLink(p.player, p.yahooId)}
              ${playingSet.has(p.nbaTeam) ? `<span class="pill pill-green">🔥 今日</span>` : ""}
              ${renderGameEnvBadges(p.nbaTeam)}
              ${renderDvpBadgeForPlayer(p.nbaTeam, p.positions)}
              ${renderB2bBadge(p.nbaTeam)}
              <span class="pill ${p.availability === "FA" ? "pill-green" : "pill-amber"}">${esc(p.availability || "FA")}</span>
            </div>
            <div class="mini-stat-row">
              <span class="mini-stat-chip">${esc(p.nbaTeam)} · ${esc(p.positions)}</span>
              <span class="mini-stat-chip is-hi">${p.remGames}G${p.remLightGames ? ` (${p.remLightGames}輕)` : ""}</span>
              ${metricChip}
              <span class="mini-stat-nums">${fmtAvg(p.pts)}P · ${fmtAvg(p.tpm)}T · ${fmtAvg(p.reb)}R · ${fmtAvg(p.ast)}A</span>
            </div>
          </div>
        </div>
        ${caps.showWaiverSimulator ? `<button class="btn" style="padding:4px 9px;font-size:0.75rem;" data-jump-fa="${esc(p.player)}">⚡ 試算</button>` : ""}
      </div>`;
    }).join("");

    // 5. Last Night NBA Top Performers & Next Man Up preview
    const ln = pg.lastNight || { dateEst: "", gamesCount: 0, topPerformers: [] };
    const lnRows = (ln.topPerformers || []).slice(0, 10).map((p, idx) => {
      const ownerCell = p.isAvailable
        ? (caps.showWaiverSimulator
          ? `<button class="btn" style="padding:2px 8px;font-size:0.75rem;border-color:rgba(16,185,129,0.45);color:#6ee7b7;" data-jump-fa="${esc(p.player)}">FA · ⚡試算</button>`
          : `<span class="pill pill-green">FA</span>`)
        : `<button class="team-name-btn" data-roster-team="${p.teamId}" style="font-size:0.76rem;color:#7dd3fc;">🏀 ${esc(p.owner)}</button>`;
      return `
        <tr>
          <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
          <td class="align-left">
            <div class="player-cell">
              ${playerAvatar(p.player, p.nbaTeam, "sm")}
              <div>
                <div style="font-weight:700;font-size:0.81rem;">${playerNameLink(p.player, p.yahooId)}</div>
                <div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions || "—")}${p.min ? ` · ${esc(p.min)}m` : ""}</div>
              </div>
            </div>
          </td>
          <td class="align-left">${ownerCell}</td>
          <td class="num"><strong>${p.pts}</strong></td>
          <td class="num">${p.reb}</td>
          <td class="num">${p.ast}</td>
          <td class="num">${p.tpm}</td>
          <td class="num">${p.st}</td>
          <td class="num">${p.blk}</td>
          <td class="num">${p.fgm}/${p.fga}</td>
          <td class="num">${p.ftm}/${p.fta}</td>
          <td class="num">${p.to}</td>
        </tr>`;
    }).join("");

    const nmuPreview = computeNextManUp(4);
    const nmuMiniHtml = nmuPreview.length
      ? `<div class="nmu-grid">${nmuPreview.map((item) => `
          <div class="nmu-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
              <div class="player-cell">
                ${playerAvatar(item.injured.player, item.injured.nbaTeam, "sm")}
                <div>
                  <div style="font-size:0.81rem;font-weight:800;">🏥 ${playerNameLink(item.injured.player, item.injured.yahooId)} <span class="pill pill-red">${esc(item.injured.status)}</span></div>
                  <div class="muted-xs">${esc(item.injured.nbaTeam)} · ${esc(item.injured.positions)} · 原排 #${item.injured.rank ?? "—"}</div>
                </div>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:5px;">
              ${item.beneficiaries.map((b) => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 8px;border-radius:8px;background:rgba(2,6,23,0.55);font-size:0.75rem;flex-wrap:wrap;">
                  <div>
                    <strong class="text-green">↳ ${playerNameLink(b.player, b.yahooId)}</strong>
                    ${b.depthBackupRank ? `<span class="pill pill-blue depth-badge">📊 深度表 ${esc(b.depthPos)} #${b.depthBackupRank}</span>` : ""}
                    ${renderDvpBadgeForPlayer(b.nbaTeam, b.positions)}${renderMomentumPill(b)}
                    <span class="text-muted">(${esc(b.positions)}${b.mpgDelta7 != null ? ` · L7 ${b.mpgDelta7 >= 0 ? "+" : ""}${b.mpgDelta7.toFixed(1)}m` : ""})</span>
                  </div>
                  ${b.isAvailable
                    ? (caps.showWaiverSimulator
                      ? `<button class="btn" style="padding:2px 7px;font-size:0.75rem;color:#6ee7b7;border-color:rgba(16,185,129,0.4);" data-jump-fa="${esc(b.player)}">FA · ⚡試算</button>`
                      : `<span class="pill pill-green">FA</span>`)
                    : `<button class="team-name-btn" data-roster-team="${b.teamId}" style="font-size:0.75rem;color:#7dd3fc;">${esc(b.owner)}</button>`}
                </div>`).join("")}
            </div>
          </div>`).join("")}</div>`
      : "";

    const progPill = pg.slateProgress?.label
      ? `<span class="pill ${pg.slateProgress.live > 0 ? "pill-green" : "pill-blue"}" style="font-family:var(--font-num);">🏀 ${esc(pg.slateProgress.label)}</span>`
      : "";

    // 6. Scheme 1: Yahoo-style "My Matchup" Hero Card (neutral quick-picker when focusTeam is unset)
    let heroHtml = "";
    if (rules.isUniversal) {
      const myRoster = teams[0]?.roster || [];
      const myPlaying = myRoster.filter((p) => !isIlSlot(p.slot) && !isNaSlot(p.slot) && !isOutStatus(p.status) && p.status !== "NA" && playingSet.has(p.nbaTeam)).length;
      const myInjCount = myRoster.filter((p) => isOutStatus(p.status) || isQStatus(p.status)).length;
      heroHtml = `
        <section class="my-matchup-hero" id="todayHeroSec">
          <div class="hero-matchup-top">
            <div>
              <h2 class="section-title">🏀 BasketHub 全 NBA 戰情室</h2>
              <p class="section-sub">免綁定公開聯盟即可使用全 NBA 744 球員即時傷兵、盤口 O/U、賽程密度與 Z-Score 分析；私人 Yahoo / ESPN / Sleeper 玩家可貼上名單啟用個人陣容追蹤（僅存本機 <code>localStorage</code>）。</p>
            </div>
          </div>
          <div class="hero-actions-row" style="margin-top:10px;">
            <div class="flex-wrap-gap">
              <span class="pill pill-amber">📅 ${esc(pg.slateDateEst || "今日")} · ${pg.gamesCount || 0} 場</span>
              ${myRoster.length
                ? `<span class="pill pill-blue">我的陣容 ${myRoster.length} 人</span><span class="pill pill-green">🏀 今日出賽 ${myPlaying}</span>${myInjCount ? `<span class="pill pill-red">🚑 傷兵異動 ${myInjCount}</span>` : ""}`
                : `<span class="pill pill-slate">尚未匯入個人陣容</span>`}
            </div>
            <div class="flex-wrap-gap">
              <button type="button" class="btn btn-primary" data-open-custom-roster="1">✏️ ${myRoster.length ? "管理我的陣容" : "建立我的陣容"}</button>
              <button type="button" class="btn" data-open-league-modal="1">🌐 匯入公開 Yahoo 聯盟</button>
              <button type="button" class="btn" data-open-zscore="1">🧮 9-Cat Z-Score 排行</button>
            </div>
          </div>
        </section>`;
    } else if (!focusTeam) {
      const pickerChips = teams.map((t) => `<button type="button" class="quick-jump-chip" data-focus-pick="${t.id}">#${t.rank} ${esc(t.name)}</button>`).join("");
      heroHtml = `
        <section class="my-matchup-hero" id="todayHeroSec">
          <div class="hero-matchup-top mb-0">
            <div>
              <h2 class="section-title">${rules.isSeasonLong ? "🎯 選擇你的球隊，一進來就看季賽總積分與今日出賽" : "🎯 選擇你的球隊，一進來就看本週即時戰績"}</h2>
              <p class="section-sub">本網站採 100% 公開中立視角；點選你的隊伍後僅會記在個人瀏覽器（<code>localStorage</code>），下次打開即優先顯示你的${rules.isSeasonLong ? "季賽總積分排名、今日出賽數與傷兵動態" : `本週對戰比分與 ${esc(rules.catLabel)} 狀態條`}。</p>
            </div>
          </div>
          <div class="hero-picker-chips">${pickerChips}</div>
        </section>`;
    } else {
      const myM = (week9Matchups || []).find((m) => m.teamAId === focusTeam.id || m.teamBId === focusTeam.id);
      const roster = focusTeam.roster || [];
      const playingCount = roster.filter((p) => !isIlSlot(p.slot) && !isNaSlot(p.slot) && !isOutStatus(p.status) && p.status !== "NA" && playingSet.has(p.nbaTeam)).length;
      const ilUsed = roster.filter((p) => isIlSlot(p.slot)).length;
      const naUsed = roster.filter((p) => isNaSlot(p.slot)).length;
      const ilInfo = getFreeIlBreakdown(roster, rules);
      const outNotInIl = ilInfo.movable;
      const healthyInIl = roster.filter((p) => isIlSlotViolation(p));

      let versusBlock = rules.isPointsOnly
        ? (() => {
            const sortedPts = [...teams].sort((a, b) => ((b.pointsFor ?? b.totalPoints ?? 0) - (a.pointsFor ?? a.totalPoints ?? 0)));
            const topPts = sortedPts[0]?.pointsFor ?? sortedPts[0]?.totalPoints ?? 0;
            const myPts = focusTeam.pointsFor ?? focusTeam.totalPoints ?? 0;
            const gap = Math.max(0, topPts - myPts);
            return `<div class="diagnosis-box" style="margin:8px 0;"><strong>🏆 Points Only 季賽總積分：</strong>目前 <strong>${myPts.toLocaleString()}</strong> 分（#${focusTeam.rank}，${gap <= 0 ? "領先全盟" : `落後 #1 差 ${gap.toFixed(1)} 分`}）${rules.maxGamesPlayed ? `｜每格場次上限 ${rules.maxGamesPlayed} 場` : ""}</div>`;
          })()
        : rules.isRoto
          ? `<div class="diagnosis-box" style="margin:8px 0;"><strong>🏆 Rotisserie 季賽總積分：</strong>目前 <strong>${(focusTeam.rotoPoints ?? 0).toFixed(1).replace(/\.0$/, "")}</strong> 分（#${focusTeam.rank}）${rules.maxGamesPlayed ? `｜每格場次上限 ${rules.maxGamesPlayed} 場` : ""}</div>`
          : `<div class="muted-xs">找不到 Week ${meta.currentWeek} 對戰配對資料。</div>`;
      let catsStrip = "";
      if (myM && !rules.isSeasonLong) {
        const isA = myM.teamAId === focusTeam.id;
        const opp = getTeamById(isA ? myM.teamBId : myM.teamAId);
        const mySc = isA ? myM.scoreA : myM.scoreB;
        const oppSc = isA ? myM.scoreB : myM.scoreA;
        const ties = myM.ties || 0;
        const mySt = isA ? myM.liveStatsA : myM.liveStatsB;
        const oppSt = isA ? myM.liveStatsB : myM.liveStatsA;
        const proj = projectWeekMatchup(myM);
        const myProj = proj ? (isA ? proj.scoreA : proj.scoreB) : null;
        const oppProj = proj ? (isA ? proj.scoreB : proj.scoreA) : null;
        const myRem = proj ? (isA ? proj.remStartsA : proj.remStartsB) : null;
        const oppRem = proj ? (isA ? proj.remStartsB : proj.remStartsA) : null;
        const tightLabels = new Set((proj && !proj.isPoints ? proj.flippable : tightestTwo(mySt, oppSt)).slice(0, 2).map((x) => x.label.split(" ")[0]));

        versusBlock = `
          <div class="hero-versus">
            <div class="hero-side">
              ${avatarImg(focusTeam)}
              <div style="min-width:0;">
                <div class="hero-side-name">${esc(focusTeam.name)}</div>
                <div class="hero-side-meta">#${focusTeam.rank} · ${focusTeam.wins}-${focusTeam.losses}${focusTeam.ties ? `-${focusTeam.ties}` : ""}</div>
              </div>
            </div>
            <div class="hero-score-center">
              <div class="hero-score-big">${mySc} - ${oppSc}${ties ? ` - ${ties}` : ""}</div>
              <div class="hero-score-sub">
                ${proj ? (proj.isHighScore ? `🔮 週高分預估 ${myProj} - ${oppProj}（統計模型估算）` : proj.isPoints ? `🔮 週日預估 ${myProj} - ${oppProj} FPTS` : `🔮 週日預估 ${myProj}-${oppProj}${proj.ties ? `-${proj.ties}` : ""} ｜ 剩餘 ${myRem.toFixed(0)} vs ${oppRem.toFixed(0)} 場`) : `Week ${meta.currentWeek} ${rules.isPoints ? "即時總積分 (FPTS)" : "即時比分"}`}
              </div>
            </div>
            <div class="hero-side right">
              <div style="min-width:0;">
                <div class="hero-side-name">${esc(opp.name)}</div>
                <div class="hero-side-meta">#${opp.rank} · ${opp.wins}-${opp.losses}${opp.ties ? `-${opp.ties}` : ""}</div>
              </div>
              ${avatarImg(opp)}
            </div>
          </div>`;

        if (mySt && oppSt && !rules.isPoints) {
          const fmtVal = (cat, v) => (cat.key === "fgPct" || cat.key === "ftPct" || cat.key === "tpPct") ? `${(v * 100).toFixed(1)}%` : (cat.key === "ato" ? Number(v).toFixed(2) : String(Math.round(v)));
          catsStrip = `
            <div class="hero-cat-grid">
              ${CATS.map((cat) => {
                const va = exactStatValue(cat, mySt);
                const vb = exactStatValue(cat, oppSt);
                let cls = "is-tie";
                if (va != null && vb != null && Math.abs(va - vb) >= 1e-9) {
                  const win = cat.lowerBetter ? va < vb : va > vb;
                  cls = win ? "is-win" : "is-loss";
                }
                const tightMark = tightLabels.has(cat.label) ? " is-tight" : "";
                return `
                  <div class="hero-cat-pill ${cls}${tightMark}" title="${cat.label}${tightMark ? "（咬最緊可翻盤項）" : ""}">
                    <div class="hero-cat-lbl">${cat.label}${tightMark ? " ⚡" : ""}</div>
                    <div class="hero-cat-vals">${va != null ? fmtVal(cat, va) : "—"} : ${vb != null ? fmtVal(cat, vb) : "—"}</div>
                  </div>`;
              }).join("")}
            </div>`;
        }
      }

      const hsHeroStrip = rules.isHighScore
        ? (() => {
            const solved = solveHighScoreLineup(roster, rules.starterPositionList, "current", rules);
            const targetLine = rules.starterSlots * 50;
            const weak = solved.weakestSlot;
            return `
              <div class="hs-danger-strip" role="alert">
                🚨 <strong>High Score 不可逆歸零紅線</strong>：已打出高分的先發切勿移至板凳或釋出，否則該場高分將永久作廢無法計入本週總分！
              </div>
              <div class="hs-hero-metrics">
                <div class="hs-metric-card"><div class="hs-metric-lbl">最適 ${rules.starterSlots} 先發預估週高分</div><div class="hs-metric-val">${solved.totalPeak.toFixed(1)}</div><div class="muted-xs">對標基準 ${targetLine}+（統計模型估算）</div></div>
                <div class="hs-metric-card"><div class="hs-metric-lbl">剩餘炸分抽獎次數</div><div class="hs-metric-val">${solved.totalDraws.toFixed(1)} 場</div><div class="muted-xs">破 ${solved.boomThreshold}+ 潛力 ${solved.boomCount} 人</div></div>
                <div class="hs-metric-card"><div class="hs-metric-lbl">目前最弱先發短板</div><div class="hs-metric-val" style="color:#fda4af;">${weak ? `${esc(weak.slotLabel)} · ${weak.peak.toFixed(1)}` : "—"}</div><div class="muted-xs">${weak?.assigned ? esc(weak.assigned.player) : "待補人"}</div></div>
              </div>`;
          })()
        : "";

      const ilLbl = rules.ilBadgeLabel;
      const heroLiveCalc = (!rules.isSeasonLong && !rules.isPreDraft) ? getStandingsComputation("live") : null;
      const heroProjCalc = (!rules.isSeasonLong && !rules.isPreDraft) ? getStandingsComputation("projected") : null;
      const heroLivePill = (heroLiveCalc?.liveAvailable && window.__BASKETHUB__?.buildHeroLiveRankPill)
        ? window.__BASKETHUB__.buildHeroLiveRankPill(
            heroLiveCalc.byTeamId[String(focusTeam.id)],
            heroProjCalc?.effectiveMode === "projected" ? heroProjCalc.byTeamId[String(focusTeam.id)] : null,
            rules
          )
        : "";
      const statusBadges = [
        ...(heroLivePill ? [heroLivePill] : []),
        `<span class="pill pill-blue">🏀 今日出賽 ${playingCount}/${rules.starterSlots}</span>`,
        ...(caps.showIlControls || ilUsed > 0 ? [`<span class="pill pill-slate">${ilLbl} ${ilUsed}/${rules.ilSlots}</span>`] : []),
        ...(rules.naSlots ? [`<span class="pill pill-slate">NA ${naUsed}/${rules.naSlots}</span>`] : []),
        ...(healthyInIl.length ? [`<span class="pill pill-red">🚨 ${healthyInIl.length} 位不符資格球員佔 ${ilLbl}（鎖死撿人）</span>`] : []),
        ...(caps.showIlControls && outNotInIl.length ? [`<span class="pill pill-green">🆓 ${esc(outNotInIl[0].player)} 可進 ${ilLbl} 免丟直撿</span>`] : []),
      ].join("");

      heroHtml = `
        <section class="my-matchup-hero" id="todayHeroSec">
          <div class="hero-matchup-top">
            <div>
              <h2 class="section-title">🏆 我的 Week ${meta.currentWeek} 本週戰情（${esc(focusTeam.name)}）</h2>
              <p class="section-sub">${rules.isHighScore ? "🔥 High Score 週最高單場爆發制（統計模型估算）" : rules.isSeasonLong ? `🏆 ${esc(rules.formatLabel)} 季賽累計戰情` : "🟢 領先 · 🔴 落後 · ⚡ 可翻盤"}</p>
            </div>
            <button type="button" class="btn btn-xs" data-focus-pick="ALL">切回全聯盟中立</button>
          </div>
          ${versusBlock}
          ${hsHeroStrip}
          ${catsStrip}
          <div class="hero-actions-row">
            <div class="flex-wrap-gap">${statusBadges}</div>
            <div class="flex-wrap-gap">
              ${caps.showStreamingTools ? `<button type="button" class="btn btn-primary" data-open-stream="1">⚡ ${rules.isHighScore ? "短板升級模擬器" : rules.maxMoves === null ? "不限次撿人規劃" : `${rules.maxMoves} 次撿人規劃`}</button>` : ""}
              ${caps.showMatchups ? `<button type="button" class="btn" data-open-matchups="1">⚔️ 完整對戰看板 →</button>` : ""}
            </div>
          </div>
        </section>`;
    }

    const hsGlobalBanner = (rules.isHighScore && !focusTeam)
      ? `<div class="hs-danger-strip" role="alert" style="margin-bottom:14px;">🚨 <strong>High Score 不可逆歸零提醒</strong>：本盟採「每位先發取當週單場最高分」制。<strong>已出賽並打出高分的先發切勿移至板凳或釋出</strong>，否則該場高分將永久歸零！</div>`
      : "";
    const preDraftBanner = (!rules.isUniversal && (meta.isPreDraft || (teams.length > 0 && teams.every((t) => !(t.roster || []).length))))
      ? `<section class="panel" style="margin-bottom:16px;border-color:rgba(245,158,11,0.45);background:rgba(245,158,11,0.08);"><h3 class="section-title">🗓 選秀前／待開季公開聯盟</h3><p class="section-sub">此聯盟目前尚未完成選秀或尚無球員名單與比賽紀錄。完成選秀並開季後，點擊頂部「🔄 重新整理」即可同步即時戰績與推薦分析。</p></section>`
      : "";

    const isDesktop = typeof window === "undefined" || window.innerWidth > 760;

    const injuriesSecHtml = `
      <section class="daily-alert-strip" id="todayInjuriesSec">
        <div class="section-head" style="margin-bottom:8px;">
          <div>
            <h2 class="section-title">🚨 今日傷兵速報${focusTeam ? `（${esc(focusTeam.name)}）` : ""}${helpTip("賽前黃金時段（06:00–11:40）每 20 分鐘自動更新；點傷兵英文備註可展開全文，滑鼠移至彩色小點可預覽動態氣泡。")}</h2>
            <p class="section-sub">📅 ${esc(pg.slateDateEst || "—")} · <strong>${pg.gamesCount}</strong> 場${pg.isLightNight ? ` <span class="pill pill-amber">⭐ 輕賽日</span>` : ""}</p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${caps.showReportCard ? `<button type="button" class="btn" id="openReportCardBtn" style="padding:5px 10px;font-size:0.75rem;">🖼️ 戰報圖卡</button>` : ""}
            ${progPill}
            <span class="pill pill-slate">🕒 ${esc(pg.updatedAt)}</span>
          </div>
        </div>
        ${ilAlerts.length ? `
          <div style="padding:9px 12px;border-radius:10px;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.45);margin-bottom:10px;font-size:0.8rem;color:#fde68a;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div>⚠️ <strong>IL 格健康球員警示（鎖住撿人）</strong>：${ilAlerts.map((a) => `<button class="team-name-btn" data-roster-team="${a.team.id}" style="color:#fbbf24;font-size:0.8rem;margin:0 4px;">${esc(a.team.name)}（${esc(a.player.player)}）</button>`).join("、")}</div>
          </div>` : ""}
        ${gamesChips ? `<div class="slate-chips" style="margin-bottom:12px;">${gamesChips}</div>` : ""}
        <div style="display:flex;flex-direction:column;gap:7px;">${injRowsHtml}</div>
        ${hasMoreInj ? `<div class="glossary-more-wrap"><button type="button" class="btn" id="toggleTodayInjBtn">${state.todayInjExpanded ? "收合傷兵速報 ▲" : `展開更多（${shownInj.length} / ${allInj.length}） ▾`}</button></div>` : ""}
      </section>`;

    if (state.todaySubTab === "action") {
      const bh = window.__BASKETHUB__;
      const oppMap = getTodayOppMap();
      const b2bMap = bh?.getTodayB2bMap && sched ? bh.getTodayB2bMap(sched) : {};
      const ssTeam = (state.startSitTeamId != null ? getTeamById(state.startSitTeamId) : null) || focusTeam || teams[0] || null;
      const analyticsByKey = {};
      for (const z of (analytics?.zPlayers || state.playerAnalytics?.zPlayers || [])) {
        if (z.yahooId) analyticsByKey[String(z.yahooId)] = z;
        if (z.player) analyticsByKey[String(z.player).toLowerCase()] = z;
      }
      // Find trailing categories in active team's current H2H matchup (if available)
      const needCats = [];
      if (!rules.isPoints && !rules.isUniversal && ssTeam) {
        const curM = (week9Matchups || []).find((m) => m.teamAId === ssTeam.id || m.teamBId === ssTeam.id);
        if (curM && curM.liveStatsA && curM.liveStatsB) {
          const isA = curM.teamAId === ssTeam.id;
          const myS = isA ? curM.liveStatsA : curM.liveStatsB;
          const opS = isA ? curM.liveStatsB : curM.liveStatsA;
          for (const c of CATS) {
            const mv = Number(myS[c.key]);
            const ov = Number(opS[c.key]);
            if (Number.isFinite(mv) && Number.isFinite(ov)) {
              const trailing = c.lowerBetter ? mv > ov : mv < ov;
              if (trailing) needCats.push(c.key);
            }
          }
        }
      }
      const ssDecisions = (ssTeam && bh?.buildStartSitDecisions)
        ? bh.buildStartSitDecisions({
            roster: ssTeam.roster || [],
            playingSet,
            oppMap,
            b2bMap,
            dvpData: state.dvp,
            teamGameEnv: pg.teamGameEnv || {},
            analyticsByKey,
            needCats,
            starterLimit: rules.starterSlots || 11,
          })
        : [];
      const ssTeamSelectHtml = (!rules.isUniversal && teams.length > 1)
        ? `<select id="startSitTeamSelect" class="select-control" style="padding:5px 9px;font-size:0.76rem;max-width:190px;" aria-label="選擇 Start/Sit 球隊">
            ${teams.map((t) => `<option value="${t.id}" ${ssTeam && t.id === ssTeam.id ? "selected" : ""}>#${t.rank} ${esc(t.name)}</option>`).join("")}
          </select>`
        : "";
      const ssRowsHtml = ssDecisions.length
        ? ssDecisions.map((d) => {
            const tierCls = d.tier === "START" ? "pill-green" : d.tier === "FLEX" ? "pill-blue" : d.tier === "SIT" ? "pill-amber" : "pill-red";
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.78);border:1px solid var(--border);flex-wrap:wrap;">
                <div class="player-cell">
                  ${playerAvatar(d.player, d.nbaTeam, "sm")}
                  <div>
                    <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:0.83rem;">
                      <span class="pill ${tierCls}">${esc(d.tierLabel)}</span>
                      ${playerNameLink(d.player, d.yahooId)}
                      ${d.status ? `<span class="pill pill-amber">${esc(d.status)}</span>` : ""}
                      ${(d.slot === "IL" || d.slot === "IL+" || d.slot === "NA") ? `<span class="pill pill-red" title="此球員目前仍在 ${esc(d.slot)} 格位，需移出才算先發">${esc(d.slot)}格</span>` : ""}
                      ${renderB2bBadge(d.nbaTeam)}
                    </div>
                    <div class="muted-xs">${esc(d.nbaTeam)}${d.opp ? ` vs ${esc(d.opp)}` : ""} · ${esc(d.positions)} · ${d.reasons.map((r) => esc(r)).join(" · ")}</div>
                  </div>
                </div>
                ${d.tier !== "SIT_INJ" ? `<span class="pill pill-slate" style="font-family:var(--font-num);">綜合 ${d.score >= 0 ? "+" : ""}${d.score.toFixed(1)}</span>` : ""}
              </div>`;
          }).join("")
        : `<p class="text-muted">${ssTeam ? "此球隊今日沒有出賽球員。" : "請先選擇或匯入球隊名單以產生 Start / Sit 建議。"}</p>`;

      const projGames = bh?.buildProjectedLineups ? bh.buildProjectedLineups(pg) : [];
      const projLineupsHtml = projGames.length
        ? `<section class="panel" id="todayProjLineupsSec" style="margin-top:16px;">
            <details id="projLineupsDetails" class="mobile-collapse">
              <summary>
                <span>📋 今日先發五人預測（Projected Starting Lineups · ${projGames.length} 場）</span>
                <span class="mobile-collapse-hint"></span>
              </summary>
              <div class="nmu-grid" style="margin-top:10px;">
                ${projGames.map((g) => `
                  <div class="nmu-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                      <strong style="font-size:0.83rem;">${esc(g.away)} @ ${esc(g.home)}</strong>
                      <span class="dim-xs">${esc(g.tipoffTst)}</span>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:0.75rem;">
                      ${[
                        { abbr: g.away, list: g.awayLineup },
                        { abbr: g.home, list: g.homeLineup },
                      ].map((side) => `
                        <div style="background:rgba(2,6,23,0.45);padding:6px 8px;border-radius:8px;min-width:0;">
                          <div style="font-weight:800;color:#7dd3fc;margin-bottom:4px;">${esc(side.abbr)}${renderB2bBadge(side.abbr)}</div>
                          ${side.list.map((s) => `
                            <div style="display:flex;justify-content:space-between;gap:4px;padding:2px 0;">
                              <span class="dim-xs" style="min-width:22px;">${esc(s.pos)}</span>
                              <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s.player)}${s.promoted ? " ⬆️" : ""}${s.questionable ? ` <span class="text-amber">(${esc(s.status || "Q")})</span>` : ""}</span>
                            </div>`).join("")}
                        </div>`).join("")}
                    </div>
                  </div>`).join("")}
              </div>
            </details>
          </section>`
        : "";

      const ssTipTxt = caps.showMatchups && !rules.isPoints
        ? "綜合球員戰力、今日 DvP 防位軟硬、ESPN O/U 盤口、L7 角色動能、B2B 連戰輪休風險與本週 H2H 落後比項排序。"
        : "綜合球員戰力、今日 DvP 防位軟硬、ESPN O/U 盤口、L7 角色動能與 B2B 連戰輪休風險排序。";
      const startSitSecHtml = (rules.isUniversal && !caps.hasCustomRoster)
        ? `<section class="panel" id="todayStartSitSec" style="margin-bottom:16px;">
            <div class="section-head">
              <div>
                <h3 class="section-title">🎯 每日 Start / Sit 決策建議卡</h3>
                <p class="section-sub">貼上你的私人名單（純本機儲存），即可自動對照今日 DvP、ESPN 盤口 O/U 與 B2B 輪休風險產生先發建議！</p>
              </div>
              <button type="button" class="btn btn-primary" data-open-custom-roster="1">✏️ 建立我的陣容</button>
            </div>
          </section>`
        : `<section class="panel" id="todayStartSitSec" style="margin-bottom:16px;">
            <div class="section-head">
              <div>
                <h3 class="section-title">🎯 每日 Start / Sit 決策建議卡${helpTip(ssTipTxt)}</h3>
                <p class="section-sub">${ssTeam ? `目標球隊：<strong>${esc(ssTeam.name)}</strong>${needCats.length ? ` · 優先補強：${needCats.slice(0, 3).map((ck) => esc(CATS.find((c) => c.key === ck)?.label || ck)).join("、")}` : ""}` : "請選擇球隊查看今日先發建議"}</p>
              </div>
              ${ssTeamSelectHtml}
            </div>
            ${rules.isHighScore ? `<div class="hs-danger-strip" role="alert" style="margin-bottom:10px;">🚨 <strong>High Score 規則提醒</strong>：切勿依以下 SIT 建議撤下「本週已打出高分」的先發，否則該場高分將永久歸零；本卡僅供尚未鎖定高分的先發格參考。</div>` : ""}
            ${rules.isWeeklyLock ? `<div class="daily-alert-strip" style="margin-bottom:10px;font-size:0.8rem;">🔒 <strong>Weekly - Monday 週鎖提醒</strong>：本盟陣容每週一鎖定，本卡僅供評估下週排陣參考。</div>` : ""}
            <div style="display:flex;flex-direction:column;gap:7px;">${ssRowsHtml}</div>
          </section>`;
      const todayStreamSecHtml = rules.maxMoves === 0
        ? ""
        : `<section class="panel" id="todayStreamSec" style="margin-bottom:16px;">
            <div class="section-head">
              <div>
                <h3 class="section-title">⭐ 今日補場 FA Top 6${helpTip("優先排序今日有賽、本週剩餘場數多且輕賽日多的健康可用球員；🔥 O/U 標註高節奏飆分戰、⚠️ 分差提示末節垃圾時間風險。")}</h3>
                <p class="section-sub">${rules.isUniversal ? `<span class="pill pill-slate">全 NBA 輕賽日＆盤口推薦</span>` : `<span class="pill pill-slate">每週上限 ${esc(rules.maxMovesLabel)}</span>`}${rules.isWeeklyLock ? ` <span class="pill pill-red">🔒 週鎖：下週一生效</span>` : ""}</p>
              </div>
              <button class="btn" data-open-schedule="1">完整賽程 →</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">${streamMini || `<p class="text-muted">目前無推薦 Streaming 名單。</p>`}</div>
          </section>`;
      const allLineupAlerts = (!rules.isUniversal && !rules.isPreDraft && Array.isArray(state.data?.startingLineupAlerts))
        ? state.data.startingLineupAlerts
        : [];
      const shownLineupAlerts = state.focusTeamId
        ? allLineupAlerts.filter((a) => Number(a.teamId) === Number(state.focusTeamId))
        : allLineupAlerts;
      const lineupAlertsSecHtml = shownLineupAlerts.length
        ? `<section class="panel" id="todayLineupAlertsSec" style="margin-bottom:16px;border-color:rgba(244,63,94,0.35);">
            <div class="section-head">
              <div>
                <h3 class="section-title">🚨 今日實際先發漏排警示（/startingrosters）</h3>
                <p class="section-sub">偵測到「有賽健康放板凳（BN）」或「Out 傷兵佔住先發格」；共 ${shownLineupAlerts.length} 隊需留意。</p>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${shownLineupAlerts.slice(0, state.focusTeamId ? 4 : 6).map((a) => {
                const outTags = (a.outInStarter || []).map((x) => `<span class="pill pill-red">⚠️ ${esc(x.slot)}:${esc(x.player)}(${esc(x.status || "O")})</span>`).join(" ");
                const bnTags = (a.benchedActive || []).map((x) => `<span class="pill pill-amber">🪑 BN:${esc(x.player)}</span>`).join(" ");
                return `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.82rem;padding:7px 10px;border-radius:10px;background:rgba(15,23,42,0.55);border:1px solid var(--border);"><strong style="min-width:92px;">${esc(a.teamName)}</strong>${outTags}${bnTags}</div>`;
              }).join("")}
            </div>
          </section>`
        : "";
      return `
        ${preDraftBanner}
        ${hsGlobalBanner}
        ${lineupAlertsSecHtml}
        ${startSitSecHtml}
        ${todayStreamSecHtml}

        ${nmuMiniHtml ? `
          <section class="panel" id="todayNmuSec">
            <div class="section-head">
              <div>
                <h3 class="section-title">🏥 傷兵替補雷達（Next Man Up）${helpTip("自動掃描今日 Out／Doubtful 的主力輪換，優先對照 ESPN 球隊深度表順位與近 7 天上場時間增幅。")}</h3>
              </div>
              <button class="btn" data-open-nmu="1">完整雷達 →</button>
            </div>
            ${nmuMiniHtml}
          </section>` : `<section class="panel"><p class="text-muted">今日暫無主力缺陣替補機會。</p></section>`}
        ${projLineupsHtml}
      `;
    }

    if (state.todaySubTab === "recap") {
      return `
        ${preDraftBanner}
        ${rules.isUniversal ? `
          <section class="panel" id="todayMatchupsSec" style="margin-bottom:16px;">
            <div class="section-head">
              <div>
                <h3 class="section-title">🌐 匯入公開 Yahoo 聯盟，解鎖即時對戰比分</h3>
                <p class="section-sub">全 NBA 通用模式已即時提供昨夜 Top 10 球星與最新動態；貼上任何公開 Yahoo 聯盟 ID 即可同步本週即時對戰、週日結算預測與戰報圖卡。</p>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary" data-open-league-modal="1">🌐 匯入公開聯盟</button>
                <button type="button" class="btn" data-open-custom-roster="1">✏️ 編輯我的陣容</button>
              </div>
            </div>
          </section>` : rules.isPointsOnly ? `
          <section class="panel" id="todayMatchupsSec" style="margin-bottom:16px;">
            <div class="section-head">
              <div><h3 class="section-title">🏆 Points Only 總積分領先榜（Top 4）</h3></div>
              <button class="btn" data-open-standings="1">完整積分榜 →</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${[...teams].sort((a, b) => (b.pointsFor ?? b.totalPoints ?? 0) - (a.pointsFor ?? a.totalPoints ?? 0) || a.rank - b.rank).slice(0, 4).map((t, idx) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.75);border:1px solid var(--border);gap:8px;">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                    <span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span>
                    <strong style="font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.name)}</strong>
                  </div>
                  <span class="pill pill-amber">${Number(t.pointsFor ?? t.totalPoints ?? 0).toLocaleString()} 分</span>
                </div>`).join("")}
            </div>
          </section>` : rules.isRoto ? `
          <section class="panel" id="todayMatchupsSec" style="margin-bottom:16px;">
            <div class="section-head">
              <div><h3 class="section-title">🏆 Roto 總積分領先榜（Top 4）</h3></div>
              <button class="btn" data-open-standings="1">完整 Roto 積分 →</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${[...teams].sort((a, b) => (b.rotoPoints ?? (rules.numTeams - b.rank)) - (a.rotoPoints ?? (rules.numTeams - a.rank)) || a.rank - b.rank).slice(0, 4).map((t, idx) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.75);border:1px solid var(--border);gap:8px;">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                    <span class="rank-badge ${idx < 3 ? "top3" : ""}">${t.rank}</span>
                    <strong style="font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.name)}</strong>
                  </div>
                  <span class="pill pill-amber">${t.rotoPoints != null ? `${t.rotoPoints} 分` : `#${t.rank}`}</span>
                </div>`).join("")}
            </div>
          </section>` : `
          <section class="panel" id="todayMatchupsSec" style="margin-bottom:16px;">
            <div class="section-head">
              <div>
                <h3 class="section-title">⚔️ Week ${meta.currentWeek} 比分焦點${helpTip(rules.isHighScore ? "顯示各組本週已開出最高分總和與統計模型預估週高分。" : rules.isPoints ? "顯示各組本週即時累積 FPTS 與剩餘出賽預估總分。" : "每場自動標註咬最緊 2 項可翻盤比項，方便決定今日補強方向。")}</h3>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${caps.showReportCard ? `<button class="btn" id="openReportCardBtn" style="padding:5px 10px;font-size:0.75rem;">🖼️ 戰報圖卡</button>` : ""}
                <button class="btn" data-open-matchups="1">對戰看板 →</button>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">${miniMatchups}</div>
          </section>`}

        ${lnRows ? `
          <section class="panel" id="todayLastNightSec">
            <details class="mobile-collapse" ${isDesktop ? "open" : ""}>
              <summary>
                <span>🌙 ${ln.dateEst && ln.dateEst === pg.slateDateEst ? "今日完賽" : "昨夜"}單場 Top 10（${esc(ln.dateEst)} · ${ln.gamesCount} 場）</span>
                <span class="mobile-collapse-hint"></span>
              </summary>
              <div class="table-wrap" style="margin-top:8px;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th class="align-left">#</th><th class="align-left">球員</th><th class="align-left">${rules.isUniversal ? "我的名單狀態" : "本盟歸屬"}</th>
                      <th>PTS</th><th>REB</th><th>AST</th><th>3PTM</th><th>ST</th><th>BLK</th><th>FG</th><th>FT</th><th>TO</th>
                    </tr>
                  </thead>
                  <tbody>${lnRows}</tbody>
                </table>
              </div>
            </details>
          </section>` : ""}

        ${renderNews()}
      `;
    }

    return `
      ${preDraftBanner}
      ${hsGlobalBanner}
      ${heroHtml}
      ${injuriesSecHtml}
    `;
  }

  function calcPlayerFpts(statObj, weights = getLeagueRules().pointWeights) {
    if (!statObj) return null;
    const w = weights || {};
    const pts = statObj.pts ?? null;
    if (pts == null && statObj.reb == null && statObj.ast == null) return null;
    const fgmi = statObj.fgmi != null ? statObj.fgmi : (statObj.fga != null && statObj.fgm != null ? Math.max(0, statObj.fga - statObj.fgm) : 0);
    const ftmi = statObj.ftmi != null ? statObj.ftmi : (statObj.fta != null && statObj.ftm != null ? Math.max(0, statObj.fta - statObj.ftm) : 0);
    let total = 0;
    const add = (k, v) => { if (w[k] != null && v != null && Number.isFinite(Number(v))) total += Number(v) * Number(w[k]); };
    add("pts", statObj.pts);
    add("reb", statObj.reb);
    add("ast", statObj.ast);
    add("st", statObj.st);
    add("blk", statObj.blk);
    add("to", statObj.to);
    add("tpm", statObj.tpm);
    add("fgm", statObj.fgm);
    add("fga", statObj.fga);
    add("fgmi", fgmi);
    add("ftm", statObj.ftm);
    add("fta", statObj.fta);
    add("ftmi", ftmi);
    add("oreb", statObj.oreb);
    add("dreb", statObj.dreb);
    add("dd", statObj.dd);
    add("td", statObj.td);
    add("pf", statObj.pf);
    return Number(total.toFixed(2));
  }

  // ---------- YAHOO HIGH SCORE CUSTOM ENGINE (ORDER STATISTICS + SOLVER) ----------
  const ORDER_STAT_C = [0, 0.0, 0.5642, 0.8463, 1.0294, 1.1630, 1.2672];

  function orderStatC(k) {
    const x = Number(k) || 0;
    if (x <= 1) return 0;
    if (x >= 6) return ORDER_STAT_C[6];
    const lo = Math.floor(x);
    const hi = Math.ceil(x);
    const frac = x - lo;
    return ORDER_STAT_C[lo] + (ORDER_STAT_C[hi] - ORDER_STAT_C[lo]) * frac;
  }

  function normalCdf(z) {
    const x = Number(z) || 0;
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * ax);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return 0.5 * (1 + sign * y);
  }

  function getPlayerWeekGames(player, weekTarget = "current") {
    const nbaTeam = String(player?.nbaTeam || "").trim().toUpperCase();
    const status = String(player?.status || "").trim().toUpperCase();
    if (isOutStatus(status) || status === "NA") return 0;
    const healthMult = isQStatus(status) ? 0.6 : 1.0;
    if (weekTarget === "standard") {
      return Number((3.5 * healthMult).toFixed(1));
    }
    const sched = state.schedule;
    const isNext = weekTarget === "next";
    const grid = sched ? (isNext ? sched.nextWeekGrid : sched.currentWeekGrid) : null;
    if (grid && Array.isArray(grid.teams) && nbaTeam) {
      const teamRow = grid.teams.find((t) => String(t.team || t.nbaTeam || "").toUpperCase() === nbaTeam);
      if (teamRow) {
        const dayArr = Array.isArray(teamRow.days) ? teamRow.days : (Array.isArray(teamRow.games) ? teamRow.games : []);
        if (!isNext && Array.isArray(grid.days) && dayArr.length) {
          const pgDate = state.pregame?.slateDateEst || "";
          const rules = getLeagueRules();
          let rem = 0;
          for (let i = 0; i < grid.days.length; i++) {
            const d = grid.days[i];
            const isPast = Boolean(d.isPast) || (pgDate && d.date && d.date < pgDate);
            const skipTomorrow = rules.isNextDayDeadline && ((pgDate && d.date === pgDate) || Boolean(d.isToday));
            if (!isPast && !skipTomorrow && dayArr[i]) rem++;
          }
          return Number((rem * healthMult).toFixed(1));
        }
        const total = Number(teamRow.totalGames ?? teamRow.gamesCount ?? dayArr.filter(Boolean).length);
        if (Number.isFinite(total) && total >= 0) {
          return Number((total * healthMult).toFixed(1));
        }
      }
    }
    return Number(((isNext ? 3.4 : 2.5) * healthMult).toFixed(1));
  }

  function getHighScoreEvalTarget() {
    const grid = state.schedule?.currentWeekGrid;
    if (grid && Array.isArray(grid.days)) {
      const pgDate = state.pregame?.slateDateEst || "";
      const rules = getLeagueRules();
      const anyLeft = grid.days.some((d) => {
        const isPast = Boolean(d.isPast) || (pgDate && d.date && d.date < pgDate);
        const skipTomorrow = rules.isNextDayDeadline && ((pgDate && d.date === pgDate) || Boolean(d.isToday));
        return !isPast && !skipTomorrow;
      });
      return anyLeft ? "current" : "standard";
    }
    return "standard";
  }

  function getHighScoreStatSource(playerOrStat) {
    if (!playerOrStat) return null;
    if (playerOrStat.avg && playerOrStat.avg.pts != null) return playerOrStat.avg;
    if (playerOrStat.pts != null || playerOrStat.reb != null || playerOrStat.ast != null) return playerOrStat;
    const key = String(playerOrStat.player || "").toLowerCase();
    const pa = (state.playerAnalytics?.zPlayers || []).find((z) => String(z.player || "").toLowerCase() === key);
    if (pa) return pa;
    const ap = (state.allPlayers?.players || []).find((z) => String(z.player || "").toLowerCase() === key);
    return ap || null;
  }

  function calcHighScoreProfile(playerOrStat, gamesCount, rules = getLeagueRules(), playerNameOpt = "") {
    const stat = getHighScoreStatSource(playerOrStat);
    const w = rules.pointWeights || { pts: 1, reb: 1, ast: 2, st: 3, blk: 3 };
    const muSeason = calcPlayerFpts(stat, w);
    const boomThreshold = Math.round(300 / Math.max(4, Math.min(8, rules.starterSlots || 6)));
    if (muSeason == null) {
      return { muSeason: null, muEff: null, sigma: null, games: 0, peak: 0, ceiling90: 0, boomProb: 0, boomThreshold, hasL7: false };
    }
    const nameKey = String(playerNameOpt || playerOrStat?.player || "").toLowerCase();
    const rfEntry = nameKey ? state.recentForm?.byPlayer?.[nameKey]?.l7 : null;
    let l7Mu = null;
    if (rfEntry && (rfEntry.gp || 0) >= 2) {
      l7Mu = calcPlayerFpts(rfEntry, w);
    }
    const muEff = l7Mu != null ? (0.78 * muSeason + 0.22 * l7Mu) : muSeason;
    const vPts = (Number(w.pts ?? 1) * 0.34 * Number(stat.pts || 0)) ** 2;
    const vReb = (Number(w.reb ?? 1) * 0.38 * Number(stat.reb || 0)) ** 2;
    const vAst = (Number(w.ast ?? 2) * 0.42 * Number(stat.ast || 0)) ** 2;
    const vSt = (Number(w.st ?? 3) * 0.85 * Number(stat.st || 0)) ** 2;
    const vBlk = (Number(w.blk ?? 3) * 0.90 * Number(stat.blk || 0)) ** 2;
    const vTpm = w.tpm != null ? (Number(w.tpm) * 0.72 * Number(stat.tpm || 0)) ** 2 : 0;
    const sigmaBase = Math.max(4.5, Math.sqrt(vPts + vReb + vAst + vSt + vBlk + vTpm));
    let volBoost = 1.0;
    if (l7Mu != null && muSeason > 0) {
      const relDev = Math.min(0.15, Math.abs(l7Mu - muSeason) / Math.max(15, muSeason) * 0.5);
      volBoost = 1 + relDev;
    }
    const sigma = Number((sigmaBase * volBoost).toFixed(1));
    const k = Math.max(0, Number(gamesCount) || 0);
    const peak = k > 0 ? Number((muEff + orderStatC(k) * sigma).toFixed(1)) : 0;
    const ceiling90 = Number((muEff + 1.2816 * sigma).toFixed(1));
    const boomProb = k > 0
      ? Math.max(0, Math.min(0.99, 1 - Math.pow(normalCdf((boomThreshold - muEff) / sigma), k)))
      : 0;
    return {
      muSeason: Number(muSeason.toFixed(1)),
      muEff: Number(muEff.toFixed(1)),
      sigma,
      games: k,
      peak,
      ceiling90,
      boomProb: Number(boomProb.toFixed(3)),
      boomThreshold,
      hasL7: l7Mu != null,
    };
  }

  function canFillSlot(positionsStr, slotRaw) {
    const slot = String(slotRaw || "").trim().toUpperCase();
    if (!slot || slot === "UTIL") return true;
    const posSet = new Set(
      String(positionsStr || "")
        .toUpperCase()
        .split(/[,/\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    );
    if (!posSet.size) return slot === "UTIL";
    if (slot === "G") return posSet.has("PG") || posSet.has("SG");
    if (slot === "FC" || slot === "F/C") return posSet.has("SF") || posSet.has("PF") || posSet.has("C");
    if (slot === "F") return posSet.has("SF") || posSet.has("PF");
    if (slot === "GF" || slot === "G/F") return posSet.has("SG") || posSet.has("SF");
    return posSet.has(slot);
  }

  function solveHighScoreLineup(rosterPlayers, starterSlotList, weekTarget = "current", rules = getLeagueRules()) {
    const slots = (starterSlotList && starterSlotList.length)
      ? starterSlotList
      : ["G", "G", "FC", "FC", "FC", "Util"];
    const pool = (rosterPlayers || [])
      .filter((p) => p && !isIlSlot(p.slot) && !isNaSlot(p.slot))
      .map((p, idx) => {
        const g = getPlayerWeekGames(p, weekTarget);
        const prof = calcHighScoreProfile(p, g, rules, p.player);
        return { idx, player: p, profile: prof, peak: prof.peak || 0 };
      });
    // Order slots by fewest eligible players first (exact branch-and-bound pruning)
    const slotMeta = slots.map((slot, origIdx) => {
      const cands = pool
        .filter((c) => canFillSlot(c.player.positions, slot))
        .sort((a, b) => b.peak - a.peak);
      return { slot, origIdx, cands };
    }).sort((a, b) => a.cands.length - b.cands.length);

    // Precompute optimistic suffix upper bound for pruning
    const slotMax = slotMeta.map((s) => (s.cands[0]?.peak || 0));
    const suffixMax = new Array(slotMeta.length + 1).fill(0);
    for (let i = slotMeta.length - 1; i >= 0; i--) suffixMax[i] = suffixMax[i + 1] + slotMax[i];

    let bestTotal = -1;
    let bestPick = new Array(slotMeta.length).fill(null);
    const used = new Set();
    const curPick = new Array(slotMeta.length).fill(null);
    let nodes = 0;

    const dfs = (pos, curSum) => {
      if (nodes++ > 12000) return;
      if (curSum + suffixMax[pos] <= bestTotal + 1e-9) return;
      if (pos === slotMeta.length) {
        if (curSum > bestTotal) {
          bestTotal = curSum;
          bestPick = curPick.slice();
        }
        return;
      }
      const cands = slotMeta[pos].cands;
      let tried = 0;
      for (const c of cands) {
        if (used.has(c.idx)) continue;
        used.add(c.idx);
        curPick[pos] = c;
        dfs(pos + 1, curSum + c.peak);
        used.delete(c.idx);
        curPick[pos] = null;
        tried++;
        if (tried >= 6) break;
      }
      // Allow leaving slot empty if no candidate available
      if (tried === 0) dfs(pos + 1, curSum);
    };
    dfs(0, 0);

    // Rebuild in original slot order with numbered labels (G #1, G #2, FC #1...)
    const labelCounts = {};
    const assignments = new Array(slots.length);
    for (let i = 0; i < slotMeta.length; i++) {
      const sm = slotMeta[i];
      assignments[sm.origIdx] = {
        slot: sm.slot,
        origIdx: sm.origIdx,
        assigned: bestPick[i] ? bestPick[i].player : null,
        profile: bestPick[i] ? bestPick[i].profile : { muSeason: null, muEff: null, sigma: null, games: 0, peak: 0, ceiling90: 0, boomProb: 0, boomThreshold: 50 },
        peak: bestPick[i] ? bestPick[i].peak : 0,
      };
    }
    const assignedNames = new Set();
    for (const a of assignments) {
      labelCounts[a.slot] = (labelCounts[a.slot] || 0) + 1;
      a.slotLabel = `${a.slot} #${labelCounts[a.slot]}`;
      if (a.assigned) assignedNames.add(a.assigned.player);
    }
    const totalPeak = Number(Math.max(0, bestTotal).toFixed(1));
    const totalDraws = Number(assignments.reduce((s, a) => s + (a.profile?.games || 0), 0).toFixed(1));
    const totalFloor = Number(assignments.reduce((s, a) => s + (a.profile?.muEff || 0), 0).toFixed(1));
    const totalCeil90 = Number(assignments.reduce((s, a) => s + (a.profile?.ceiling90 || 0), 0).toFixed(1));
    const boomThreshold = Math.round(300 / Math.max(4, Math.min(8, slots.length)));
    const boomCount = assignments.filter((a) => (a.profile?.boomProb || 0) >= 0.45).length;
    const weakestSlot = [...assignments].sort((a, b) => a.peak - b.peak)[0] || null;
    const benchPlayers = pool.filter((c) => !assignedNames.has(c.player.player)).sort((a, b) => b.peak - a.peak);
    const benchUpgrades = benchPlayers.filter((bp) => assignments.some((a) => canFillSlot(bp.player.positions, a.slot) && bp.peak > a.peak + 0.5));
    return {
      assignments,
      totalPeak,
      totalFloor,
      totalCeil90,
      totalDraws,
      boomCount,
      boomThreshold,
      weakestSlot,
      benchPlayers,
      benchUpgrades,
    };
  }

  function computeRotoMatrix(teams) {
    const n = teams.length;
    const catRanks = {};
    const teamTotals = new Map(teams.map((t) => [t.id, 0]));
    for (const cat of CATS) {
      const vals = teams.map((t) => ({ id: t.id, val: exactStatValue(cat, t.stats || {}) }));
      const sorted = [...vals].sort((a, b) => {
        if (a.val == null && b.val == null) return 0;
        if (a.val == null) return 1;
        if (b.val == null) return -1;
        return cat.lowerBetter ? a.val - b.val : b.val - a.val;
      });
      const ptsById = {};
      let i = 0;
      while (i < sorted.length) {
        let j = i + 1;
        while (j < sorted.length && sorted[j].val != null && sorted[i].val != null && Math.abs(sorted[j].val - sorted[i].val) < 1e-9) {
          j++;
        }
        // Average Roto points across tied teams (top team gets N, bottom gets 1)
        const avgPts = ((n - i) + (n - j + 1)) / 2;
        for (let k = i; k < j; k++) {
          const p = sorted[k].val == null ? 1 : avgPts;
          ptsById[sorted[k].id] = p;
          teamTotals.set(sorted[k].id, (teamTotals.get(sorted[k].id) || 0) + p);
        }
        i = j;
      }
      catRanks[cat.key] = { sorted, ptsById };
    }
    return { catRanks, teamTotals };
  }

  // ---------- TAB 1: STANDINGS & TRENDS ----------
  function renderStandings(analytics) {
    const { teams, settings } = state.data;
    const rules = getLeagueRules();

    if (rules.isPointsOnly) {
      const ranked = [...teams]
        .map((t) => ({ ...t, seasonPts: Number(t.pointsFor ?? t.totalPoints ?? 0) }))
        .sort((a, b) => b.seasonPts - a.seasonPts || a.rank - b.rank);
      const topPts = ranked[0]?.seasonPts || 0;
      const ptsRows = ranked.map((t, idx) => {
        const gap = topPts - t.seasonPts;
        const activeCount = (t.roster || []).filter((p) => !isIlSlot(p.slot) && !isNaSlot(p.slot)).length;
        const teamFptsG = (t.roster || []).filter((p) => !isIlSlot(p.slot) && !isNaSlot(p.slot)).reduce((s, p) => s + (calcPlayerFpts(p.avg, rules.pointWeights) || 0), 0);
        return `
          <tr>
            <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
            <td class="align-left"><div class="team-cell">${avatarImg(t)}<button class="team-name-btn" data-inspect-team="${t.id}">${esc(t.name)}</button></div></td>
            <td class="num"><strong style="color:#fbbf24;">${t.seasonPts.toLocaleString(undefined, { maximumFractionDigits: 1 })}</strong></td>
            <td class="num">${gap <= 0 ? "—" : `-${gap.toFixed(1)}`}</td>
            <td class="num">${activeCount ? teamFptsG.toFixed(1) : "—"}</td>
            <td class="num">${t.moves ?? 0}</td>
          </tr>`;
      }).join("");
      const weightCards = Object.entries(rules.pointWeights).map(([k, w]) => `<div class="leader-card"><div><div class="leader-cat">${esc(k.toUpperCase())}</div><div class="leader-team" style="color:${Number(w) < 0 ? "#fb7185" : "#34d399"};">${Number(w) > 0 ? `+${w}` : w} 分</div></div></div>`).join("");
      return `
        <section class="panel" id="standingsTableSec">
          <div class="section-head">
            <div>
              <h2 class="section-title">🏆 Points Only 季賽總積分榜（${rules.numTeams} 隊）</h2>
              <p class="section-sub">無每週對戰；整季累積總積分越高排名越前${rules.maxGamesPlayed ? `（每先發格上限 ${rules.maxGamesPlayed} 場）` : ""}。</p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="align-left">#</th><th class="align-left">球隊</th><th>總積分</th><th>落後第 1</th><th>陣容場均 FPTS</th><th>異動</th>
                </tr>
              </thead>
              <tbody>${ptsRows}</tbody>
            </table>
          </div>
        </section>
        <section class="panel" id="standingsLeadersSec" style="margin-top:20px;">
          <div class="section-head">
            <div>
              <h2 class="section-title">⚡ 聯盟積分權重規則卡（Points Only Scoring）</h2>
              <p class="section-sub">依貴盟設定加總所有上場球員整季數據：</p>
            </div>
          </div>
          <div class="leaders-grid">${weightCards}</div>
        </section>`;
    }

    if (rules.isRoto) {
      const { catRanks, teamTotals } = computeRotoMatrix(teams);
      const ranked = [...teams].map((t) => ({
        ...t,
        calcRoto: t.rotoPoints != null ? t.rotoPoints : (teamTotals.get(t.id) || 0),
      })).sort((a, b) => b.calcRoto - a.calcRoto || a.rank - b.rank);
      const topPts = ranked[0]?.calcRoto || 0;
      const focusT = getTeamById(state.focusTeamId || state.selectedTeamId || ranked[0]?.id);

      const rotoRows = ranked.map((t, idx) => {
        const gap = topPts - t.calcRoto;
        return `
          <tr>
            <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
            <td class="align-left"><div class="team-cell">${avatarImg(t)}<button class="team-name-btn" data-inspect-team="${t.id}">${esc(t.name)}</button></div></td>
            <td class="num"><strong style="color:#fbbf24;">${t.calcRoto.toFixed(1).replace(/\.0$/, "")}</strong></td>
            <td class="num">${gap <= 0 ? "—" : `-${gap.toFixed(1).replace(/\.0$/, "")}`}</td>
            ${CATS.map((c) => {
              const rPts = catRanks[c.key]?.ptsById?.[t.id] ?? 0;
              const rawVal = t.stats?.[c.key];
              return `<td class="num">${rawVal != null ? esc(c.format(rawVal)) : "—"} <span class="dim-xs">(${rPts.toFixed(1).replace(/\.0$/, "")})</span></td>`;
            }).join("")}
            <td class="num">${t.moves ?? 0}</td>
          </tr>`;
      }).join("");

      const climbCards = CATS.map((c) => {
        const sorted = catRanks[c.key]?.sorted || [];
        const idx = sorted.findIndex((x) => x.id === focusT.id);
        const cur = idx >= 0 ? sorted[idx] : null;
        const above = idx > 0 ? sorted[idx - 1] : null;
        const below = idx >= 0 && idx < sorted.length - 1 ? sorted[idx + 1] : null;
        const diffAbove = (above && cur && above.val != null && cur.val != null) ? Math.abs(above.val - cur.val) : null;
        const diffBelow = (below && cur && below.val != null && cur.val != null) ? Math.abs(cur.val - below.val) : null;
        const fmtGap = (g) => g == null ? "—" : (c.key.endsWith("Pct") ? g.toFixed(3) : Number(g).toFixed(1).replace(/\.0$/, ""));
        return `
          <div class="leader-card">
            <div>
              <div class="leader-cat">${c.label} · 目前 #${idx >= 0 ? idx + 1 : "—"}（${(catRanks[c.key]?.ptsById?.[focusT.id] ?? 0).toFixed(1).replace(/\.0$/, "")} 分）</div>
              <div class="leader-team">${above ? `追前一名差 ${fmtGap(diffAbove)}` : "🥇 目前該項第一"}</div>
              <div class="leader-rec">${below ? `領先後一名 ${fmtGap(diffBelow)}` : "⚠️ 目前該項墊底"}</div>
            </div>
          </div>`;
      }).join("");

      return `
        <section class="panel" id="standingsTableSec">
          <div class="section-head">
            <div>
              <h2 class="section-title">🏆 Rotisserie 總積分矩陣（${rules.numTeams} 隊 · ${rules.catLabel}）</h2>
              <p class="section-sub">括號內為該比項 Roto 積分（第 1 名 ${rules.numTeams} 分 ～ 墊底 1 分）；總分越高排名越前。</p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="align-left">#</th><th class="align-left">球隊</th><th>總積分</th><th>落後</th>
                  ${CATS.map((c) => `<th>${c.label}</th>`).join("")}
                  <th>異動</th>
                </tr>
              </thead>
              <tbody>${rotoRows}</tbody>
            </table>
          </div>
        </section>
        <section class="panel" id="standingsLeadersSec" style="margin-top:20px;">
          <div class="section-head">
            <div>
              <h2 class="section-title">🎯 Roto 單項追分距離雷達（${esc(focusT.name)}）</h2>
              <p class="section-sub">顯示各比項「追過上一名（+1 分）」所需差距，以及「領先下一名（-1 分）」安全緩衝。</p>
            </div>
          </div>
          <div class="leaders-grid">${climbCards}</div>
        </section>`;
    }
    const pointsPowerRankMap = new Map();
    if (rules.isPoints) {
      const scoredTeams = [...teams].map((t) => {
        const rosterFpts = (t.roster || []).reduce((acc, p) => acc + (calcPlayerFpts(p.avg, rules.pointWeights) || 0), 0);
        const val = t.pointsFor != null ? Number(t.pointsFor) : rosterFpts;
        return { id: t.id, val, rank: t.rank };
      }).sort((a, b) => b.val - a.val || a.rank - b.rank);
      scoredTeams.forEach((st, idx) => pointsPowerRankMap.set(st.id, { rank: idx + 1, val: st.val }));
    }

    const liveCalc = !rules.isSeasonLong ? getStandingsComputation(state.standingsMode) : null;
    const effMode = liveCalc ? liveCalc.effectiveMode : "official";
    const canSwitchStandingsMode = Boolean(!rules.isSeasonLong && !rules.isPreDraft && liveCalc?.liveAvailable);
    const getLiveRec = (t) => (liveCalc?.byTeamId?.[String(t.id)] || null);
    const viewRank = (t) => (getLiveRec(t)?.liveRank ?? t.rank);
    const viewWins = (t) => (getLiveRec(t)?.wins ?? t.wins);
    const viewPct = (t) => (getLiveRec(t)?.pct ?? t.pct);
    const viewGb = (t) => (getLiveRec(t)?.liveGb ?? t.gb);

    const getPowerRank = (t) => (rules.isPoints && pointsPowerRankMap.has(t.id) ? pointsPowerRankMap.get(t.id).rank : safeLuck(t).truePowerRank);
    const sortedTeams = [...teams].sort((a, b) => {
      const { col, dir } = state.standingsSort;
      const mult = dir === "asc" ? 1 : -1;
      if (col === "rank") return (viewRank(a) - viewRank(b)) * mult;
      if (col === "wins") return (viewWins(a) - viewWins(b)) * mult;
      if (col === "pct") return (viewPct(a) - viewPct(b)) * mult;
      if (col === "gb") return (viewGb(a) - viewGb(b)) * mult;
      if (col === "truePower") return (getPowerRank(a) - getPowerRank(b)) * mult;
      if (col === "luck") return (safeLuck(a).luckDelta - safeLuck(b).luckDelta) * mult;
      if (col === "recent3") return (safeRecent3(a).pct - safeRecent3(b).pct) * mult;
      if (col === "inj") return (injurySummary(a).out - injurySummary(b).out) * mult;
      if (col === "name") return a.name.localeCompare(b.name, "zh-Hant") * mult;
      return ((a[col] ?? 0) - (b[col] ?? 0)) * mult;
    });

    const leader = [...teams].sort((a, b) => viewRank(a) - viewRank(b))[0] || teams.find((t) => t.rank === 1);
    const leaderRec = leader ? getLiveRec(leader) : null;
    const hottest3w = [...teams].sort((a, b) => safeRecent3(b).pct - safeRecent3(a).pct)[0];
    const truePower1 = [...teams].sort((a, b) => getPowerRank(a) - getPowerRank(b))[0];
    const deadlineDays = daysUntil(settings.tradeDeadline);
    const mostMoves = [...teams].sort((a, b) => b.moves - a.moves)[0];

    const sortArrow = (col) => (state.standingsSort.col === col ? (state.standingsSort.dir === "asc" ? " ▲" : " ▼") : "");
    const showCutoffLine = state.standingsSort.col === "rank" && state.standingsSort.dir === "asc";
    const bhStandings = window.__BASKETHUB__;

    const rowsHtml = sortedTeams.map((t) => {
      const lr = getLiveRec(t);
      const dispRank = lr ? lr.liveRank : t.rank;
      const dispW = lr ? lr.wins : t.wins;
      const dispL = lr ? lr.losses : t.losses;
      const dispT = lr ? lr.ties : t.ties;
      const dispPct = lr ? lr.pct : t.pct;
      const dispGb = lr ? lr.liveGb : t.gb;
      const dispPF = lr && lr.livePointsFor != null ? lr.livePointsFor : t.pointsFor;
      const lw = parseRecord(t.lastWeek);
      const lwClass = lw.w > lw.l ? "pill-green" : lw.w < lw.l ? "pill-red" : "pill-slate";
      const rankClass = dispRank <= 3 ? "top3" : dispRank <= rules.playoffTeams ? "playoff" : "";
      const deltaBadge = (effMode !== "official" && lr && bhStandings?.formatRankDeltaBadge)
        ? ` ${bhStandings.formatRankDeltaBadge(lr.rankDelta)}`
        : "";
      const cutBadge = (effMode !== "official" && lr && bhStandings?.formatCutlineBadge)
        ? ` ${bhStandings.formatCutlineBadge(lr, rules.playoffTeams)}`
        : "";
      const weekSubTxt = (effMode !== "official" && lr && lr.weekScoreLabel)
        ? `<div class="dim-xs">${lr.weekSource === "projected" ? "預估" : "本週"} ${esc(lr.weekScoreLabel)}</div>`
        : "";
      const sl = safeLuck(t);
      const ptsInfo = pointsPowerRankMap.get(t.id);
      const effPowerRank = rules.isPoints && ptsInfo ? ptsInfo.rank : sl.truePowerRank;
      const r3 = safeRecent3(t);
      const luckCls = sl.luckDelta >= 2 ? "pill-green" : sl.luckDelta <= -2 ? "pill-red" : "pill-slate";
      const r3Cls = r3.pct >= 0.6 ? "pill-green" : r3.pct <= 0.4 ? "pill-red" : "pill-slate";
      const inj = injurySummary(t);

      const row = `
        <tr>
          <td class="align-left" style="white-space:nowrap;"><span class="rank-badge ${rankClass}">${dispRank}</span>${deltaBadge}</td>
          <td class="align-left">
            <div class="team-cell">
              ${avatarImg(t)}
              <button class="team-name-btn" data-inspect-team="${t.id}" title="查看 ${esc(t.name)} ${rules.isPoints ? "積分" : esc(rules.catLabel)} 診斷">${esc(t.name)}</button>${cutBadge}
            </div>
          </td>
          <td class="num"><strong>${dispW}-${dispL}-${dispT}</strong>${weekSubTxt}${rules.isPoints && dispPF != null ? `<div class="dim-xs">PF ${Number(dispPF).toLocaleString()}</div>` : ""}</td>
          <td class="num">
            <div class="pct-bar-wrap">
              <span>${dispPct.toFixed(3).replace(/^0/, "")}</span>
              <span class="pct-bar"><span class="pct-bar-fill" style="width:${Math.round(dispPct * 100)}%"></span></span>
            </div>
          </td>
          <td class="num">${dispGb === 0 ? "—" : dispGb.toFixed(1)}</td>
          <td class="num"><span class="pill ${lwClass}">${esc(t.lastWeek)}</span></td>
          <td class="num"><span class="pill ${r3Cls}">${esc(r3.record)}</span></td>
          <td class="num"><span class="pill ${effPowerRank <= rules.playoffTeams ? "pill-blue" : "pill-slate"}">${rules.isPoints && ptsInfo ? `#${ptsInfo.rank} (${ptsInfo.val.toFixed(0)}分)` : `#${sl.truePowerRank} (${(sl.allPlayPct * 100).toFixed(0)}%)`}</span></td>
          <td class="num"><span class="pill ${luckCls}">${sl.luckDelta >= 0 ? "+" : ""}${sl.luckDelta.toFixed(1)}</span></td>
          <td class="num">#${t.waiver} / ${t.moves}</td>
          <td class="num">${inj.out > 0 ? `<span class="pill pill-red">${inj.out} O${inj.q ? ` · ${inj.q} Q` : ""}</span>` : inj.q > 0 ? `<span class="pill pill-amber">${inj.q} Q</span>` : `<span class="pill pill-green">健康</span>`}</td>
        </tr>`;

      if (showCutoffLine && dispRank === rules.playoffTeams && teams.length > rules.playoffTeams) {
        return row + `<tr class="playoff-cutoff-row"><td colspan="11">▲ 季後賽晉級線（前 ${rules.playoffTeams} 名晉級 Week ${rules.playoffWeeks.join("–")}｜${esc(settings.playoffTiebreaker || "高種子平手勝出")}） ▼</td></tr>`;
      }
      return row;
    }).join("");

    // Luck list sorted by luckDelta descending
    const luckSorted = [...teams].sort((a, b) => safeLuck(b).luckDelta - safeLuck(a).luckDelta);
    const maxAbsLuck = Math.max(8, ...luckSorted.map((t) => Math.abs(safeLuck(t).luckDelta)));
    const luckRowsHtml = luckSorted.map((t) => {
      const sl = safeLuck(t);
      const pctW = Math.min(48, (Math.abs(sl.luckDelta) / maxAbsLuck) * 48);
      const isPos = sl.luckDelta >= 0;
      return `
        <div class="luck-row">
          <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;" title="#${t.rank} ${esc(t.name)}（真實實力 #${sl.truePowerRank}）">
            ${esc(t.name)}
            <span style="font-size:0.75rem;color:var(--text-dim);display:block;font-weight:400;">官方 #${t.rank} · 實力 #${sl.truePowerRank}</span>
          </div>
          <div>
            <div class="luck-bar-track">
              <div class="luck-bar-center"></div>
              <div class="luck-bar-fill ${isPos ? "pos" : "neg"}" style="width:${pctW.toFixed(1)}%"></div>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:0.75rem;color:var(--text-dim);margin-top:2px;font-family:var(--font-num);">
              <span>實 ${sl.actualWins.toFixed(1)}</span>
              <span>期 ${sl.expectedWins.toFixed(1)}</span>
            </div>
          </div>
          <div style="text-align:right;font-family:var(--font-num);font-weight:700;color:${isPos ? "#34d399" : "#fb7185"};">
            ${isPos ? "+" : ""}${sl.luckDelta.toFixed(2)}
          </div>
        </div>`;
    }).join("");

    const legendChips = teams.map((t) => {
      const color = PALETTE[(t.rank - 1) % PALETTE.length];
      return `<button class="legend-chip ${state.trendFocusId === t.id ? "active" : ""}" data-trend-focus="${t.id}"><span class="legend-dot" style="background:${color}"></span>#${t.rank} ${esc(t.name)}</button>`;
    }).join("");

    const cw = state.data.meta.completedWeeks || Math.max(1, ...teams.map((t) => (t.weeklyHistory || []).length));
    const r3Start = Math.max(1, cw - 2);
    const streaks = [];
    for (const t of teams) {
      for (const cat of CATS) {
        const r = parseRecord(t.catRecords?.[cat.key] || "0-0-0");
        if (r.l === 0 && r.w >= Math.max(5, cw - 1)) streaks.push({ team: t, cat, rec: t.catRecords[cat.key] });
      }
    }

    const leadersHtml = CATS.map((cat) => {
      const top = analytics.catStats[cat.key].leader;
      const volTxt = cat.key === "fgPct" && top.stats.fga != null ? `${top.stats.fgm}/${top.stats.fga}` : cat.key === "ftPct" && top.stats.fta != null ? `${top.stats.ftm}/${top.stats.fta}` : `單項 ${top.catRecords?.[cat.key] || "—"}`;
      return `
        <div class="leader-card">
          <div>
            <div class="leader-cat">${cat.label} ${cat.lowerBetter ? "最低" : "聯盟第一"}</div>
            <div class="leader-team">${esc(top.name)}</div>
          </div>
          <div>
            <div class="leader-val">${cat.format(top.stats[cat.key])}</div>
            <div class="leader-rec">${esc(volTxt)}</div>
          </div>
        </div>`;
    }).join("");

    const trendsAndLuckHtml = `
      <section class="trend-grid">
        <div class="panel mb-0" id="standingsTrendSec">
          <div class="section-head">
            <div>
              <h3 class="section-title">📈 Week 1–${state.data.meta.completedWeeks ?? 8} 排名走勢圖</h3>
              <p class="section-sub">點下方球隊膠囊可高亮單一球隊軌跡（滑鼠移到圓點看當週比分）。</p>
            </div>
            <div class="segmented" id="trendFilterSwitch">
              <button class="${state.trendFilter === "top6" ? "active" : ""}" data-tfilter="top6">前 ${rules.playoffTeams} 強</button>
              <button class="${state.trendFilter === "bubble" ? "active" : ""}" data-tfilter="bubble">中段卡位</button>
              <button class="${state.trendFilter === "all" ? "active" : ""}" data-tfilter="all">全 ${rules.numTeams} 隊</button>
            </div>
          </div>
          <div class="bump-chart-wrap">${buildBumpChartSvg(teams)}</div>
          <div class="chart-legend">${legendChips}${state.trendFocusId ? `<button class="legend-chip" data-trend-focus="clear">✕ 取消聚焦</button>` : ""}</div>
        </div>

        <div class="panel mb-0" id="standingsLuckSec">
          <div class="section-head">
            <div>
              <h3 class="section-title">🍀 賽程運氣榜（Schedule Luck）</h3>
              <p class="section-sub">正值＝常逢對手低潮賺到勝場；負值＝數據夠強卻頻撞魔王週苦主。</p>
            </div>
          </div>
          <div class="luck-list">${luckRowsHtml}</div>
        </div>
      </section>`;

    if (state.leagueSubTab === "trends" && !rules.isSeasonLong) {
      return trendsAndLuckHtml;
    }

    return `
      <section class="kpi-grid">
        <div class="kpi-card" style="--kpi-color:${effMode === "live" ? "#34d399" : effMode === "projected" ? "#a78bfa" : "#fbbf24"}">
          <div class="kpi-label"><span>${effMode === "live" ? "⚡ 即時戰績龍頭" : effMode === "projected" ? "🔮 週日預估龍頭" : "🏆 官方戰績龍頭"}</span><span>${effMode === "official" ? `Week ${cw} 結算` : `含 Week ${state.data.meta.currentWeek} ${effMode === "projected" ? "預估" : "即時"}`}</span></div>
          <div class="kpi-value">${esc(leader.name)}</div>
          <div class="kpi-meta">${(leaderRec ? `${leaderRec.wins}-${leaderRec.losses}-${leaderRec.ties}` : `${leader.wins}-${leader.losses}-${leader.ties}`)}（勝率 ${(((leaderRec?.pct ?? leader.pct) * 100).toFixed(1))}%）${effMode !== "official" && liveCalc?.movedCount ? ` · ${liveCalc.movedCount} 隊異動` : ""}</div>
        </div>
        <div class="kpi-card" style="--kpi-color:#38bdf8">
          ${rules.isPoints
            ? `<div class="kpi-label"><span>💎 賽季總積分 (PF) 領先 #1</span><span>火力基準</span></div>
               <div class="kpi-value">${esc(truePower1.name)}</div>
               <div class="kpi-meta">PF ${(pointsPowerRankMap.get(truePower1.id)?.val ?? 0).toLocaleString(undefined, { maximumFractionDigits: 1 })} 分</div>`
            : `<div class="kpi-label"><span>💎 週別 All-Play 真實實力 #1</span><span>排除賽程運氣</span></div>
               <div class="kpi-value">${esc(truePower1.name)}</div>
               <div class="kpi-meta">期望 ${safeLuck(truePower1).expectedWins.toFixed(1)} 勝（All-Play ${(safeLuck(truePower1).allPlayPct * 100).toFixed(1)}%）</div>`}
        </div>
        <div class="kpi-card" style="--kpi-color:#10b981">
          <div class="kpi-label"><span>🔥 近 3 週最燙（W${r3Start}–W${cw}）</span><span>近期動能</span></div>
          <div class="kpi-value">${esc(hottest3w.name)}</div>
          <div class="kpi-meta">近期 ${esc(safeRecent3(hottest3w).record)}（勝率 ${(safeRecent3(hottest3w).pct * 100).toFixed(1)}%）</div>
        </div>
        <div class="kpi-card" style="--kpi-color:#f97316">
          <div class="kpi-label"><span>⏳ 交易截止倒數</span><span>${esc(settings.tradeDeadline)}</span></div>
          <div class="kpi-value">${deadlineDays == null ? "—" : deadlineDays > 0 ? `剩餘 ${deadlineDays} 天` : "已截止"}</div>
          <div class="kpi-meta">最活躍操盤：${esc(mostMoves.name)}（${mostMoves.moves} 次）</div>
        </div>
      </section>

      <section class="panel" id="standingsTableSec">
        <div class="section-head">
          <div>
            <h2 class="section-title">${effMode === "live" ? "⚡ 即時動態戰績榜" : effMode === "projected" ? "🔮 週日預估戰績榜" : "聯盟戰績榜"}（含近 3 週動能、真實實力與運氣值）</h2>
            <p class="section-sub">${effMode !== "official" ? `${effMode === "live" ? `即時併入 Week ${state.data.meta.currentWeek} 對戰比分` : `套用 Week ${state.data.meta.currentWeek} 週日結算預測`}；` : ""}點選欄位標題可排序；${rules.isPoints ? "「積分實力」依累積／陣容 FPTS 總分排序" : `「週別實力」係以 Week 1–${cw} 每週獨立 1v${Math.max(1, rules.numTeams - 1)} All-Play 計算`}，「運氣 Δ」＝實際勝場 − 期望勝場。</p>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            ${canSwitchStandingsMode ? `
              <div class="segmented" id="standingsModeSwitch">
                <button type="button" class="${effMode === "live" ? "active" : ""}" data-stmode="live">⚡ 即時動態</button>
                <button type="button" class="${effMode === "projected" ? "active" : ""}" data-stmode="projected">🔮 週日預估</button>
                <button type="button" class="${effMode === "official" ? "active" : ""}" data-stmode="official">📘 官方結算 (W${cw})</button>
              </div>` : ""}
            <button class="btn" id="resetStandingsSort">重設排名排序</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="align-left sortable ${state.standingsSort.col === "rank" ? "sorted" : ""}" data-sort="rank">#${sortArrow("rank")}</th>
                <th class="align-left sortable ${state.standingsSort.col === "name" ? "sorted" : ""}" data-sort="name">球隊${sortArrow("name")}</th>
                <th class="sortable ${state.standingsSort.col === "wins" ? "sorted" : ""}" data-sort="wins">戰績${sortArrow("wins")}</th>
                <th class="sortable ${state.standingsSort.col === "pct" ? "sorted" : ""}" data-sort="pct">勝率${sortArrow("pct")}</th>
                <th class="sortable ${state.standingsSort.col === "gb" ? "sorted" : ""}" data-sort="gb">GB${sortArrow("gb")}</th>
                <th>上週</th>
                <th class="sortable ${state.standingsSort.col === "recent3" ? "sorted" : ""}" data-sort="recent3">近 3 週${sortArrow("recent3")}</th>
                <th class="sortable ${state.standingsSort.col === "truePower" ? "sorted" : ""}" data-sort="truePower">${rules.isPoints ? "積分實力" : "週別實力"}${sortArrow("truePower")}</th>
                <th class="sortable ${state.standingsSort.col === "luck" ? "sorted" : ""}" data-sort="luck">運氣 Δ${sortArrow("luck")}</th>
                <th class="sortable ${state.standingsSort.col === "moves" ? "sorted" : ""}" data-sort="moves">Wvr / 異動${sortArrow("moves")}</th>
                <th class="sortable ${state.standingsSort.col === "inj" ? "sorted" : ""}" data-sort="inj">傷兵${sortArrow("inj")}</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </section>

      <section class="panel" id="standingsLeadersSec" style="margin-top:20px;">
        <div class="section-head">
          <div>
            <h2 class="section-title">${rules.isHighScore ? "⚡ High Score 積分權重規則卡（無失誤扣分）" : rules.isPoints ? "⚡ 聯盟積分權重規則卡（Points Scoring）" : `${rules.catLabel} 單項霸主與不敗金身（Week 1–${cw}）`}</h2>
            <p class="section-sub">${rules.isHighScore ? "High Score 採單週單場最高分，計分權重如下（無失誤扣分）：" : rules.isPoints ? "H2H Points 依下列各項計分倍率加總選手單週總積分：" : (streaks.length ? `不敗項目：${streaks.map((s) => `${s.team.name}（${s.cat.label} ${s.rec}）`).join("、")}` : "")}</p>
          </div>
        </div>
        ${rules.isPoints
          ? `<div class="leaders-grid">${Object.entries(rules.pointWeights).map(([k, w]) => `<div class="leader-card"><div><div class="leader-cat">${esc(k.toUpperCase())}</div><div class="leader-team" style="color:${Number(w) < 0 ? "#fb7185" : "#34d399"};">${Number(w) > 0 ? `+${w}` : w} 分</div></div></div>`).join("")}</div>`
          : `<div class="leaders-grid">${leadersHtml}</div>`}
      </section>
    `;
  }

  // ---------- WEEK SUNDAY 9-CAT MATCHUP PROJECTOR ----------
  function projectWeekMatchup(m) {
    const projRules = getLeagueRules();
    const teamA = getTeamById(m.teamAId);
    const teamB = getTeamById(m.teamBId);
    if (!teamA || !teamB) return null;

    if (projRules.isHighScore) {
      const target = state.schedule?.currentWeekGrid ? "current" : "standard";
      const solA = solveHighScoreLineup(teamA.roster || [], projRules.starterPositionList, target, projRules);
      const solB = solveHighScoreLineup(teamB.roster || [], projRules.starterPositionList, target, projRules);
      return {
        isPoints: true,
        isHighScore: true,
        scoreA: Number(Math.max(m.scoreA || 0, solA.totalPeak).toFixed(1)),
        scoreB: Number(Math.max(m.scoreB || 0, solB.totalPeak).toFixed(1)),
        ties: 0,
        remStartsA: solA.totalDraws,
        remStartsB: solB.totalDraws,
        statsA: null,
        statsB: null,
        flippable: [],
      };
    }

    const grid = state.schedule && state.schedule.currentWeekGrid;
    if (!grid || !Array.isArray(grid.days) || !Array.isArray(grid.teams) || !m.liveStatsA || !m.liveStatsB) return null;
    if (state.schedule.currentWeek && m.week && Number(state.schedule.currentWeek) !== Number(m.week)) return null;

    const schedByNba = new Map(grid.teams.map((x) => [x.team, x.days || []]));
    const pg = state.pregame || {};
    const pgStatusByName = new Map((pg.injuries || []).map((x) => [String(x.player || "").toLowerCase(), String(x.status || "")]));
    const gameStateByDateTeam = new Map();
    if (pg.slateDateEst && Array.isArray(pg.games)) {
      for (const g of pg.games) {
        if (g.away) gameStateByDateTeam.set(`${pg.slateDateEst}|${g.away}`, g.state || "pre");
        if (g.home) gameStateByDateTeam.set(`${pg.slateDateEst}|${g.home}`, g.state || "pre");
      }
    }

    const projectSide = (team, live) => {
      const add = { fgm: 0, fga: 0, ftm: 0, fta: 0, tpm: 0, pts: 0, reb: 0, ast: 0, st: 0, blk: 0, to: 0 };
      let remStarts = 0;
      const eligible = (team.roster || [])
        .filter((p) => !isIlSlot(p.slot) && !isNaSlot(p.slot) && p.avg && p.avg.pts != null)
        .map((p) => {
          const pgSt = pgStatusByName.get(String(p.player || "").toLowerCase()) || "";
          let avail = 1.0;
          if (isOutStatus(p.status) || p.status === "NA" || /\b(out|ofs|suspend)/i.test(pgSt)) avail = 0;
          else if (p.status === "D" || /\bdoubtful\b/i.test(pgSt)) avail = 0.25;
          else if (isQStatus(p.status) || /(questionable|day-to-day|gtd)/i.test(pgSt)) avail = 0.65;
          return { p, avail };
        })
        .filter((x) => x.avail > 0);

      grid.days.forEach((day, dIdx) => {
        if (day.isPast) return;
        const playingToday = [];
        for (const item of eligible) {
          const nbaDays = schedByNba.get(item.p.nbaTeam);
          if (!nbaDays || !nbaDays[dIdx]) continue;
          const gState = gameStateByDateTeam.get(`${day.date}|${item.p.nbaTeam}`);
          if (gState === "post") continue; // already counted in liveStats
          const gWeight = gState === "in" ? 0.5 : 1.0;
          playingToday.push({ p: item.p, weight: item.avail * gWeight });
        }
        // Dynamic daily active roster cap (e.g. 11 starters)
        const projRules = getLeagueRules();
        playingToday.sort((x, y) => (x.p.rank ?? 999) - (y.p.rank ?? 999));
        for (const starter of playingToday.slice(0, projRules.starterSlots)) {
          const a = starter.p.avg;
          const w = starter.weight;
          remStarts += w;
          add.fgm += (a.fgm || 0) * w;
          add.fga += (a.fga || 0) * w;
          add.ftm += (a.ftm || 0) * w;
          add.fta += (a.fta || 0) * w;
          add.tpm += (a.tpm || 0) * w;
          add.pts += (a.pts || 0) * w;
          add.reb += (a.reb || 0) * w;
          add.ast += (a.ast || 0) * w;
          add.st += (a.st || 0) * w;
          add.blk += (a.blk || 0) * w;
          add.to += (a.to || 0) * w;
        }
      });

      const extraProj = {};
      for (const c of CATS) {
        if (!["fgPct", "ftPct", "tpm", "pts", "reb", "ast", "st", "blk", "to"].includes(c.key) && live[c.key] != null) {
          extraProj[c.key] = live[c.key];
        }
      }
      const fgm = (live.fgm || 0) + add.fgm;
      const fga = (live.fga || 0) + add.fga;
      const ftm = (live.ftm || 0) + add.ftm;
      const fta = (live.fta || 0) + add.fta;
      return {
        remStarts,
        stats: {
          fgm, fga, fgPct: fga > 0 ? fgm / fga : live.fgPct,
          ftm, fta, ftPct: fta > 0 ? ftm / fta : live.ftPct,
          tpm: (live.tpm || 0) + add.tpm,
          pts: (live.pts || 0) + add.pts,
          reb: (live.reb || 0) + add.reb,
          ast: (live.ast || 0) + add.ast,
          st: (live.st || 0) + add.st,
          blk: (live.blk || 0) + add.blk,
          to: (live.to || 0) + add.to,
          ...extraProj,
        },
      };
    };

    const sideA = projectSide(teamA, m.liveStatsA);
    const sideB = projectSide(teamB, m.liveStatsB);

    if (projRules.isPoints) {
      const addA = {};
      const addB = {};
      for (const k of ["fgm", "fga", "ftm", "fta", "tpm", "pts", "reb", "ast", "st", "blk", "to"]) {
        addA[k] = (sideA.stats[k] || 0) - (m.liveStatsA[k] || 0);
        addB[k] = (sideB.stats[k] || 0) - (m.liveStatsB[k] || 0);
      }
      const projScoreA = Number(((m.scoreA || 0) + (calcPlayerFpts(addA, projRules.pointWeights) || 0)).toFixed(1));
      const projScoreB = Number(((m.scoreB || 0) + (calcPlayerFpts(addB, projRules.pointWeights) || 0)).toFixed(1));
      return {
        isPoints: true,
        scoreA: projScoreA,
        scoreB: projScoreB,
        ties: 0,
        remStartsA: sideA.remStarts,
        remStartsB: sideB.remStarts,
        statsA: sideA.stats,
        statsB: sideB.stats,
        flippable: [],
      };
    }

    let scoreA = 0, scoreB = 0, ties = 0;
    const flippable = [];
    const swingScales = { fgPct: 0.012, ftPct: 0.018, tpm: 2.2, pts: 18, reb: 7, ast: 5, st: 1.5, blk: 1.2, to: 2.5 };

    for (const cat of CATS) {
      const cmp = compareStatObjects(cat, sideA.stats, sideB.stats);
      if (cmp > 0) scoreA++;
      else if (cmp < 0) scoreB++;
      else ties++;
      const va = exactStatValue(cat, sideA.stats);
      const vb = exactStatValue(cat, sideB.stats);
      if (va != null && vb != null) {
        const absDiff = Math.abs(va - vb);
        const norm = absDiff / (swingScales[cat.key] || 2);
        const diffTxt = absDiff < 1e-9
          ? "預估平手"
          : (cat.key === "fgPct" || cat.key === "ftPct")
            ? `預估差 ${(absDiff * 100).toFixed(1)}%`
            : `預估差 ${absDiff.toFixed(1)}`;
        flippable.push({
          cat: cat.label,
          label: `${cat.label} ${diffTxt}`,
          leader: cmp > 0 ? teamA.name : cmp < 0 ? teamB.name : "平手",
          norm,
        });
      }
    }
    flippable.sort((x, y) => x.norm - y.norm);

    return {
      scoreA, scoreB, ties,
      remStartsA: sideA.remStarts,
      remStartsB: sideB.remStarts,
      statsA: sideA.stats,
      statsB: sideB.stats,
      flippable,
    };
  }

  // ---------- TAB 2: MATCHUPS (WEEK 9 LIVE + WEEK 1-8 ARCHIVE) ----------
  function buildBoxScoreTable(teamA, teamB, stA, stB, isProjected = false, rules = getLeagueRules()) {
    if (!stA || !stB) return "";
    const cols = rules.isHighScore
      ? ["pts", "reb", "ast", "st", "blk"].map((k) => DEFAULT_CATS.find((c) => c.key === k)).filter(Boolean)
      : CATS;
    const fmtVal = (cat, v) => {
      if (v == null) return "—";
      if (!isProjected || cat.key === "fgPct" || cat.key === "ftPct") return cat.format(v);
      return Number(v).toFixed(1);
    };
    const cellPair = (cat) => {
      const a = stA[cat.key];
      const b = stB[cat.key];
      const cmp = rules.isPoints ? 0 : compareStatObjects(cat, stA, stB);
      const clsA = rules.isPoints ? "" : (cmp > 0 ? "win-cell" : cmp === 0 ? "tie-cell" : "");
      const clsB = rules.isPoints ? "" : (cmp < 0 ? "win-cell" : cmp === 0 ? "tie-cell" : "");
      const fNum = (n) => (isProjected ? Math.round(n) : n);
      const subA = cat.key === "fgPct" && stA.fga != null ? `<span class="box-sub">${fNum(stA.fgm)}/${fNum(stA.fga)}</span>` : cat.key === "ftPct" && stA.fta != null ? `<span class="box-sub">${fNum(stA.ftm)}/${fNum(stA.fta)}</span>` : "";
      const subB = cat.key === "fgPct" && stB.fga != null ? `<span class="box-sub">${fNum(stB.fgm)}/${fNum(stB.fga)}</span>` : cat.key === "ftPct" && stB.fta != null ? `<span class="box-sub">${fNum(stB.ftm)}/${fNum(stB.fta)}</span>` : "";
      return {
        tdA: `<td class="${clsA}">${fmtVal(cat, a)}${subA}</td>`,
        tdB: `<td class="${clsB}">${fmtVal(cat, b)}${subB}</td>`,
      };
    };

    const pairs = cols.map(cellPair);
    return `
      <div class="live-box-wrap">
        <table class="box-table">
          <thead>
            <tr>
              <th style="text-align:left;padding-left:9px;">球隊</th>
              ${cols.map((c) => `<th>${c.label}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            <tr><td class="team-col">${esc(teamA.name)}</td>${pairs.map((p) => p.tdA).join("")}</tr>
            <tr><td class="team-col">${esc(teamB.name)}</td>${pairs.map((p) => p.tdB).join("")}</tr>
          </tbody>
        </table>
      </div>`;
  }

  function buildLineReportText() {
    const { teams, week9Matchups, meta } = state.data;
    const rules = getLeagueRules();
    const top6 = teams.filter((t) => t.rank <= rules.playoffTeams);
    if (rules.isPointsOnly) {
      return [
        `🏀 ${rules.leagueName} Points Only 季賽總積分榜（${rules.numTeams} 隊）`,
        `📅 更新時間：${meta.lastUpdated}`,
        "",
        "🏆 【前段排名】",
        ...top6.map((t) => `${t.rank}. ${t.name}（${(t.pointsFor ?? t.totalPoints ?? 0).toLocaleString()} 分）`),
        "",
        `🔗 Yahoo 聯盟頁：${meta.yahooUrl}`,
      ].join("\n");
    }
    if (rules.isRoto) {
      return [
        `🏀 ${rules.leagueName} Rotisserie 戰報（${rules.numTeams} 隊 ${rules.catLabel}）`,
        `📅 更新時間：${meta.lastUpdated}`,
        "",
        "🏆 【前段排名】",
        ...top6.map((t) => `${t.rank}. ${t.name}（${(t.rotoPoints ?? 0).toFixed(1).replace(/\.0$/, "")} 分）`),
        "",
        `🔗 Yahoo 聯盟頁：${meta.yahooUrl}`,
      ].join("\n");
    }
    const luckTop = [...teams].sort((a, b) => safeLuck(b).luckDelta - safeLuck(a).luckDelta)[0];
    const luckBot = [...teams].sort((a, b) => safeLuck(a).luckDelta - safeLuck(b).luckDelta)[0];
    const lines = [
      `🏀 ${rules.leagueName} 第 ${meta.currentWeek} 週即時戰報（${rules.numTeams} 隊 ${rules.formatLabel}）`,
      `📅 更新時間：${meta.lastUpdated}`,
      "",
      `🏆 【前 ${rules.playoffTeams} 強】`,
      ...top6.map((t) => `${t.rank}. ${t.name}（${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}${rules.isPoints && t.pointsFor != null ? `｜PF ${t.pointsFor.toLocaleString()}` : `｜近期 ${safeRecent3(t).record}`}｜真實實力 #${safeLuck(t).truePowerRank}）`),
      ...(luckTop && luckBot && !rules.isSeasonLong ? [
        "",
        `🍀 賽程天選之王：${luckTop.name}（運氣 +${safeLuck(luckTop).luckDelta.toFixed(1)} 勝）`,
        `💀 賽程最大苦主：${luckBot.name}（運氣 ${safeLuck(luckBot).luckDelta.toFixed(1)} 勝）`,
      ] : []),
      "",
      `⚔️ 【Week ${meta.currentWeek} 即時比分】`,
      ...week9Matchups.map((m, i) => {
        const a = getTeamById(m.teamAId);
        const b = getTeamById(m.teamBId);
        const hasRem = (m.gamesRemA || 0) > 0 || (m.gamesRemB || 0) > 0;
        const remTxt = hasRem ? `（剩餘場次 ${m.gamesRemA} vs ${m.gamesRemB}）` : "";
        return `${i + 1}. ${a.name} ${m.scoreA}-${m.scoreB}${m.ties ? `-${m.ties}` : ""} ${b.name}${remTxt}`;
      }),
      "",
      `🔗 Yahoo 聯盟頁：${meta.yahooUrl}`,
    ];
    return lines.join("\n");
  }

  function renderMatchups() {
    const { week9Matchups, weeklyMatchups, meta } = state.data;
    const rules = getLeagueRules();
    const curWk = meta.currentWeek || 9;
    if (!state.matchupWeek || state.matchupWeek > curWk) state.matchupWeek = curWk;
    const wk = state.matchupWeek;
    const isLiveWeek = wk === curWk;

    const hasWeeklyHistory = (Array.isArray(weeklyMatchups) && weeklyMatchups.length > 0) || (!rules.isDLeague && !rules.isSeasonLong && !meta.isPreDraft && curWk > 1);
    const weekChips = hasWeeklyHistory
      ? Array.from({ length: curWk }, (_, i) => curWk - i).map((w) =>
          `<button class="week-chip ${wk === w ? "active" : ""} ${w === curWk ? "live" : ""}" data-mweek="${w}">Week ${w}</button>`
        ).join("")
      : `<button class="week-chip active live" data-mweek="${curWk}">Week ${curWk}（即時）</button>`;

    let cardsHtml = "";
    if (isLiveWeek) {
      const showProj = state.matchupViewMode === "projected";
      cardsHtml = week9Matchups.map((m) => {
        const a = getTeamById(m.teamAId);
        const b = getTeamById(m.teamBId);
        const proj = projectWeekMatchup(m);
        const remA = proj ? proj.remStartsA : (m.gamesRemA || 0);
        const remB = proj ? proj.remStartsB : (m.gamesRemB || 0);
        const hasRem = remA > 0 || remB > 0;
        const totalGames = Math.max(1, remA + remB);
        const pctA = Math.round((remA / totalGames) * 100);
        const diff = Math.round((remA - remB) * 10) / 10;
        const diffBadge = !hasRem
          ? `<span class="pill pill-slate">即時同步：${esc(String(meta.matchupsUpdatedAt || meta.lastUpdated || "").replace(/^\d{4}-/, "").replace(" (TST)", ""))}</span>`
          : Math.abs(diff) < 0.2
            ? `<span class="pill pill-slate">預計剩餘場次相當</span>`
            : diff > 0
              ? `<span class="pill pill-blue">${esc(a.name)} 預計 +${diff.toFixed(1)} 場</span>`
              : `<span class="pill pill-amber">${esc(b.name)} 預計 +${Math.abs(diff).toFixed(1)} 場</span>`;

        const remBlock = hasRem
          ? `<div class="games-bar-block">
              <div class="games-bar-labels">
                <span style="color:#7dd3fc">${rules.isHighScore ? "剩餘抽獎場次" : "預計剩餘出賽"}：<strong>${remA.toFixed(1)}</strong> 場</span>
                <span style="color:#fcd34d">${rules.isHighScore ? "剩餘抽獎場次" : "預計剩餘出賽"}：<strong>${remB.toFixed(1)}</strong> 場</span>
              </div>
              <div class="games-bar-track">
                <div class="games-bar-a" style="width:${pctA}%"></div>
                <div class="games-bar-b" style="width:${100 - pctA}%"></div>
              </div>
            </div>`
          : "";

        const projStrip = proj
          ? `<div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(139,92,246,0.1);border:1px solid rgba(139,92,246,0.3);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.75rem;">
              <div>
                <strong style="color:#ddd6fe;">${proj.isHighScore ? `🔮 High Score 週高分預估：${proj.scoreA} - ${proj.scoreB}（統計模型估算）` : `🔮 週日結算預估：${proj.scoreA} - ${proj.scoreB}${proj.ties ? ` - ${proj.ties}` : ""}`}</strong>
                ${proj.flippable && proj.flippable.length ? `<span style="color:var(--text-muted);margin-left:6px;">翻盤焦點：</span>${proj.flippable.slice(0, 2).map((f) => `<span class="pill pill-amber" style="font-size:0.75rem;margin-right:4px;">🔥 ${esc(f.label)}</span>`).join("")}` : ""}
              </div>
            </div>`
          : "";

        const dispScoreA = showProj && proj ? proj.scoreA : m.scoreA;
        const dispScoreB = showProj && proj ? proj.scoreB : m.scoreB;
        const dispTies = showProj && proj ? proj.ties : m.ties;
        const dispStA = showProj && proj ? proj.statsA : m.liveStatsA;
        const dispStB = showProj && proj ? proj.statsB : m.liveStatsB;

        return `
          <article class="matchup-card">
            <div class="matchup-top">
              <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
                <span class="pill ${showProj ? "pill-purple" : "pill-green"}">${showProj ? "🔮 週日結算預測" : `● LIVE · ${esc(m.tag || "Week " + wk)}`}</span>
                ${rules.isOneWin ? `<span class="pill pill-purple">One Win · 贏多項拿 1 勝</span>` : ""}
              </div>
              ${diffBadge}
            </div>
            <div class="matchup-versus">
              <div class="matchup-team">
                <div class="matchup-team-head">${avatarImg(a)}<span class="matchup-team-name">${esc(a.name)}</span></div>
                <div class="matchup-team-rec">#${a.rank} · ${a.wins}-${a.losses}-${a.ties}</div>
              </div>
              <div class="matchup-score-box">
                <div class="matchup-score-num"><span class="text-blue">${dispScoreA}</span> - <span class="text-accent">${dispScoreB}</span></div>
                <div class="matchup-score-sub">${rules.isHighScore ? (showProj ? "預估週高分 (High Score)" : "即時週高分 (High Score)") : rules.isPoints ? (showProj ? "預估週日總積分 (FPTS)" : "即時總積分 (FPTS)") : (showProj ? `預估週日 ${rules.catLabel}` : `即時 ${rules.catLabel}`)}${dispTies ? `｜${dispTies} 平` : ""}</div>
              </div>
              <div class="matchup-team right">
                <div class="matchup-team-head">${avatarImg(b)}<span class="matchup-team-name">${esc(b.name)}</span></div>
                <div class="matchup-team-rec">#${b.rank} · ${b.wins}-${b.losses}-${b.ties}</div>
              </div>
            </div>
            ${dispStA && dispStB ? buildBoxScoreTable(a, b, dispStA, dispStB, showProj && !!proj, rules) : `<div class="muted-xs" style="padding:8px 0;">Yahoo 頁面未提供此場即時盒狀數據，可點下方「Yahoo 對戰頁 ↗」查看或直接比較兩隊賽季累積數據。</div>`}
            ${remBlock}
            ${projStrip}
            <div class="matchup-actions">
              <button class="btn" data-compare-pair="${a.id},${b.id}">⚔️ 1v1 季數據比較</button>
              <a class="btn" href="${esc(safeHttpUrl(m.matchupUrl || `${meta.yahooUrl}/matchup?week=${wk}&mid1=${a.id}&mid2=${b.id}`, ALLOWED_YAHOO_HOSTS) || "https://basketball.fantasysports.yahoo.com/nba")}" target="_blank" rel="noopener noreferrer">Yahoo 對戰頁 ↗</a>
            </div>
          </article>`;
      }).join("");
    } else {
      const list = (weeklyMatchups || []).filter((m) => m.week === wk);
      if (!rules.isDLeague && state.matchupWeekLoading === wk) {
        cardsHtml = `<div class="panel" style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:28px;">⏳ 正在按需抓取 Week ${wk} 公開對戰盒狀數據…</div>`;
      } else if (!rules.isDLeague && state.externalWeekError && !list.length) {
        cardsHtml = `<div class="panel" style="grid-column:1/-1;text-align:center;color:#fda4af;padding:24px;">⚠️ ${esc(state.externalWeekError)}</div>`;
      } else {
        cardsHtml = list.length ? list.map((m) => {
          const a = getTeamById(m.teamAId);
          const b = getTeamById(m.teamBId);
          const winnerBadge = m.scoreA > m.scoreB
            ? `<span class="pill pill-green">${esc(a.name)} 勝</span>`
            : m.scoreB > m.scoreA
              ? `<span class="pill pill-amber">${esc(b.name)} 勝</span>`
              : `<span class="pill pill-slate">平手</span>`;
          return `
            <article class="matchup-card">
              <div class="matchup-top">
                <span class="pill pill-slate">Week ${wk} 完賽紀錄</span>
                ${winnerBadge}
              </div>
              <div class="matchup-versus">
                <div class="matchup-team">
                  <div class="matchup-team-head">${avatarImg(a)}<span class="matchup-team-name">${esc(a.name)}</span></div>
                </div>
                <div class="matchup-score-box">
                  <div class="matchup-score-num"><span class="text-blue">${m.scoreA}</span> - <span class="text-accent">${m.scoreB}</span></div>
                  <div class="matchup-score-sub">最終 ${rules.isPoints ? "FPTS" : rules.catLabel}${m.ties ? `｜${m.ties} 平` : ""}</div>
                </div>
                <div class="matchup-team right">
                  <div class="matchup-team-head">${avatarImg(b)}<span class="matchup-team-name">${esc(b.name)}</span></div>
                </div>
              </div>
              ${m.statsA && m.statsB ? buildBoxScoreTable(a, b, m.statsA, m.statsB, false, rules) : `<div class="muted-xs" style="padding:8px 0;">Yahoo 未提供該場歷史盒狀數據，可點下方開啟 Yahoo 歷史對戰頁。</div>`}
              <div class="matchup-actions">
                <button class="btn" data-compare-pair="${a.id},${b.id}">⚔️ 比較這兩隊</button>
                <a class="btn" href="${esc(safeHttpUrl(m.matchupUrl || `${meta.yahooUrl}/matchup?week=${wk}&mid1=${a.id}&mid2=${b.id}`, ALLOWED_YAHOO_HOSTS) || "https://basketball.fantasysports.yahoo.com/nba")}" target="_blank" rel="noopener noreferrer">Yahoo 歷史對戰頁 ↗</a>
              </div>
            </article>`;
        }).join("") : `<div class="panel" style="grid-column:1/-1;text-align:center;color:var(--text-muted);">目前尚未歸檔 Week ${wk} 的歷史對戰盒狀數據。</div>`;
      }
    }

    return `
      <div class="section-head">
        <div>
          <h2 class="section-title">${isLiveWeek ? `Week ${wk} 即時對戰＆週日結算預測${helpTip(rules.isHighScore ? "High Score 預估公式：對每位先發以本週剩餘比賽場次 k 與場均波動 σ 套用順序統計量，估算單場最高分期望值 Peak(k) 加總。" : rules.isPoints ? `積分預估公式：目前累積 FPTS + 剩餘比賽日現役球員場均 × 貴盟權重（每日嚴格套用 ${rules.starterSlots} 先發上限、排除 ${rules.hasIlPlus ? "IL/IL+" : "IL"} 與 Out 傷兵）。` : `結算預測公式：目前累積實戰數據 + 剩餘比賽日現役球員場均預期產出（每日嚴格套用 ${rules.starterSlots} 先發上限、排除 ${rules.hasIlPlus ? "IL/IL+" : "IL"} 與 Out 傷兵、GTD/Q 折算 0.65 場、進行中比賽折算 0.5 場，並以真實 FGM/FGA 與 FTM/FTA 加權重算命中率）。`)}` : `Week ${wk} 歷史戰況回顧`}</h2>
          <p class="section-sub">${isLiveWeek ? esc(meta.statusNote) : (rules.isDLeague ? `已完整收錄 Week 1～Week ${meta.completedWeeks || Math.max(1, curWk - 1)} 共 ${(weeklyMatchups || []).length} 場完整 9-Cat 單週盒狀數據（含 FGM/A、FTM/A）。` : `按需載入公開聯盟 Week ${wk} 歷史對戰盒狀數據（後端快取 7 天）。`)}</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${isLiveWeek ? `
            <div class="segmented" id="matchupViewSwitch">
              <button class="${state.matchupViewMode === "live" ? "active" : ""}" data-mview="live">● 即時累積</button>
              <button class="${state.matchupViewMode === "projected" ? "active" : ""}" data-mview="projected">🔮 週日結算預測</button>
            </div>` : ""}
          <button class="btn" id="openReportCardBtn">🖼️ 下載戰報圖卡 (PNG)</button>
          <button class="btn btn-primary" id="copyLineReportBtn">📋 複製 LINE 戰報</button>
        </div>
      </div>
      <div class="week-selector-bar">${weekChips}</div>
      <div class="matchups-grid">${cardsHtml}</div>
    `;
  }

  // ---------- RADAR SVG ----------
  function buildRadarSvg(team, analytics, compareTeam = null) {
    const rules = getLeagueRules();
    const cx = 165, cy = 160, rMax = 112;
    const count = CATS.length;
    const getPoint = (idx, ratio) => {
      const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
      return { x: cx + Math.cos(angle) * rMax * ratio, y: cy + Math.sin(angle) * rMax * ratio };
    };
    const rings = [0.25, 0.5, 0.75, 1.0].map((ratio) => {
      const pts = CATS.map((_, i) => { const p = getPoint(i, ratio); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(" ");
      return `<polygon points="${pts}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="1" />`;
    }).join("");
    const axes = CATS.map((cat, i) => {
      const outer = getPoint(i, 1);
      const lbl = getPoint(i, 1.2);
      return `<line x1="${cx}" y1="${cy}" x2="${outer.x.toFixed(1)}" y2="${outer.y.toFixed(1)}" stroke="rgba(148,163,184,0.15)" stroke-width="1" />
        <text x="${lbl.x.toFixed(1)}" y="${lbl.y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="#cbd5e1" font-size="11" font-weight="700" font-family="Space Grotesk, sans-serif">${cat.label}</text>`;
    }).join("");
    const rankToRatio = (rank) => 0.16 + ((rules.numTeams - rank) / Math.max(1, rules.numTeams - 1)) * 0.84;
    const teamPoly = (t, stroke, fill, shape = "circle") => {
      const pts = CATS.map((cat, i) => {
        const p = getPoint(i, rankToRatio(analytics.catStats[cat.key].rankMap[t.id]));
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(" ");
      const markers = CATS.map((cat, i) => {
        const rk = analytics.catStats[cat.key].rankMap[t.id];
        const p = getPoint(i, rankToRatio(rk));
        const val = cat.format(t.stats[cat.key]);
        const tip = `${esc(t.name)} · ${cat.label}：#${rk}/${rules.numTeams}（${val}）`;
        if (shape === "diamond") {
          const d = 4.3;
          const dPts = `${p.x.toFixed(1)},${(p.y - d).toFixed(1)} ${(p.x + d).toFixed(1)},${p.y.toFixed(1)} ${p.x.toFixed(1)},${(p.y + d).toFixed(1)} ${(p.x - d).toFixed(1)},${p.y.toFixed(1)}`;
          return `<polygon class="radar-pt" tabindex="0" points="${dPts}" fill="${stroke}" stroke="#0b0f17" stroke-width="1"><title>${tip}</title></polygon>`;
        }
        return `<circle class="radar-pt" tabindex="0" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.8" fill="${stroke}" stroke="#0b0f17" stroke-width="1"><title>${tip}</title></circle>`;
      }).join("");
      const dash = shape === "diamond" ? ' stroke-dasharray="5 3"' : "";
      return `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="2.2"${dash} />${markers}`;
    };
    const avgPts = CATS.map((_, i) => { const p = getPoint(i, rankToRatio((rules.numTeams + 1) / 2)); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(" ");
    const labelTxt = compareTeam ? `${esc(team.name)} 與 ${esc(compareTeam.name)} ${rules.catLabel} 雷達圖` : `${esc(team.name)} ${rules.catLabel} 雷達圖`;
    return `<svg class="radar-svg" viewBox="0 0 330 320" role="img" aria-label="${labelTxt}">${rings}${axes}<polygon points="${avgPts}" fill="none" stroke="rgba(148,163,184,0.45)" stroke-width="1.2" stroke-dasharray="4 3" />${compareTeam ? teamPoly(compareTeam, "#fbbf24", "rgba(245,158,11,0.18)", "diamond") : ""}${teamPoly(team, "#38bdf8", "rgba(56,189,248,0.22)", "circle")}</svg>`;
  }

  function buildRadarTableFallback(team, analytics, compareTeam = null) {
    const rules = getLeagueRules();
    const rows = CATS.map((cat) => {
      const rkA = analytics.catStats[cat.key].rankMap[team.id];
      const valA = cat.format(team.stats[cat.key]);
      if (compareTeam) {
        const rkB = analytics.catStats[cat.key].rankMap[compareTeam.id];
        const valB = cat.format(compareTeam.stats[cat.key]);
        return `<tr><td>${cat.label}</td><td>#${rkA} (${valA})</td><td>#${rkB} (${valB})</td></tr>`;
      }
      return `<tr><td>${cat.label}</td><td>#${rkA}/${rules.numTeams}</td><td>${valA}</td></tr>`;
    }).join("");
    const headCols = compareTeam
      ? `<th>比項</th><th>● ${esc(team.name)}</th><th>◆ ${esc(compareTeam.name)}</th>`
      : `<th>比項</th><th>排名</th><th>數據</th>`;
    return `<details class="radar-table-fallback"><summary><span>${rules.catLabel} 數據對照表</span><span>▾</span></summary><table class="radar-mini-table"><thead><tr>${headCols}</tr></thead><tbody>${rows}</tbody></table></details>`;
  }

  // ---------- FB GLOSSARY (動態術語辭典) ----------
  function buildGlossaryEntries(rules = getLeagueRules(), showAll = false) {
    const hasTo = CATS.some((c) => c.key === "to");
    const isH2h = !rules.isSeasonLong && !rules.isUniversal;
    const ilNote = rules.hasIlPlus
      ? `本盟設有 ${rules.ilSlotSummary}（IL 僅可放 O/INJ/OFS，IL+ 可額外放入 Q/D/GTD）。`
      : `IL（傷兵名單）可放 ${rules.ilSlots} 名受傷球員騰出空間直接撿人。`;
    const formatEntry = rules.isHighScore
      ? { cat: "比項與賽制", term: "High Score（單週最高分爆發制）", aka: "Yahoo 2025–26 官方預設賽制", desc: "每週與一位對手對決，但每位先發只自動採計「當週單場最高分」的那一場，而非整週場次加總；失誤預設不扣分，因此追求單場爆發天花板遠比堆疊場次重要。" }
      : rules.isPointsOnly
        ? { cat: "比項與賽制", term: "Points Only（季賽總積分制）", aka: "Season-Long Points Only", desc: "沒有每週對戰；整季累積所有上場球員的 Fantasy Points 總分，季末總分最高者奪冠。" }
        : rules.isPoints
          ? { cat: "比項與賽制", term: "H2H Points（每週總積分制）", aka: "Head-to-Head Points", desc: "每週將全隊先發所有出賽場次依權重換算 Fantasy Points 加總，總分高者拿 1 勝。" }
          : rules.isRoto
            ? { cat: "比項與賽制", term: `Rotisserie（${rules.catLabel} 季賽積分排名制）`, aka: "Roto Season-Long", desc: `沒有每週對戰；依整季各比項排名給分（第 1 名 ${rules.numTeams} 分 ～ 墊底 1 分），總分最高者奪冠。` }
            : { cat: "比項與賽制", term: `H2H ${rules.catLabel}${rules.isOneWin ? "（One Win 單勝制）" : "（逐項比拚制）"}`, aka: rules.isOneWin ? "Head-to-Head One Win" : `Head-to-Head ${rules.catCount} Categories`, desc: rules.isOneWin ? `每週跟一位對手比 ${rules.catCount} 項數據（${CATS.map((c) => c.label).join("、")}），當週贏較多項者整週拿 1 勝（1-0-0）。` : `每週跟一位對手比 ${rules.catCount} 項數據（${CATS.map((c) => c.label).join("、")}），贏一項拿 1 勝，週日結算例如 6-3-0。` };
    const list = [
      formatEntry,
      ...(showAll || rules.isPoints ? [{ cat: "比項與賽制", term: "FPTS（Fantasy Points 積分權重）", aka: "積分制計分基準", desc: "將球員每場得分、籃板、助攻、抄截、阻攻與失誤乘上聯盟自訂權重加總為單場分數（FPTS），直接反映對勝負的總貢獻。" }] : []),
      ...(showAll || rules.isHighScore ? [
        { cat: "比項與賽制", term: "Peak(k) 週高分期望值", aka: "High Score 統計模型指標", desc: "代表一位球員本週打 k 場時，「這 k 場裡面最高那一場」的預期分數。公式以場均結構方差與順序統計量（Order Statistics）估算，並標示 ≥50 分炸分機率。" },
        { cat: "比項與賽制", term: "撤下先發歸零陷阱（Benching Reset）", aka: "High Score 不可逆紅線", desc: "在 Yahoo High Score 中，一旦你把已經打過比賽並取得高分的先發移到板凳（BN）或釋出，該場高分會立即作廢且永久無法恢復！務必只替換本週尚未爆發或傷停的格子。" },
      ] : []),
      ...(showAll || rules.isWeeklyLock ? [{ cat: "比項與賽制", term: "Weekly Lock（每週一鎖陣容）", aka: "Weekly - Monday", desc: "全聯盟陣容於每週一開打前一次鎖定，週中撿進的新球員要等到「下週一」才會開始計分，因此不適用當週每日補場 Streaming。" }] : []),
      ...(showAll || !rules.isPoints ? [
        { cat: "比項與賽制", term: "FG% / FT%（投籃／罰球命中率）", aka: "加權命中率", desc: "計算整週總進球 ÷ 總出手數（非每人平均值直接平均）。出手量大又準的球星對團隊命中率影響遠大於低出手替補。" },
        ...(showAll || hasTo ? [{ cat: "比項與賽制", term: "TO（失誤）", aka: "Turnovers · 越低越好", desc: "比項中少見的「越少越贏」項目！持球核心失誤多容易拖累 TO，因此部分雙能衛在 9-Cat 價值會略低於 8-Cat。" }] : []),
        { cat: "比項與賽制", term: "3PTM / ST / BLK", aka: "三分球／抄截／阻攻", desc: "最稀缺也最容易透過「撿人（Streaming）」在週五～週日搶翻盤的三大防守與外線比項。" },
      ] : []),
      ...(rules.isUniversal ? [] : [{ cat: "陣容與傷兵", term: `${rules.starterSlots} 先發 + ${rules.benchSlots} BN${rules.ilSlots > 0 ? ` + ${rules.ilSlotSummary}` : ""}`, aka: `本盟 ${rules.totalSlots} 人名單`, desc: `每天最多只能排 ${rules.starterSlots} 人上場賺數據；BN（板凳）不上場不算分${rules.ilSlots > 0 ? `，${ilNote}` : "。"}` }]),
      ...(showAll || rules.ilSlots > 0 ? [
        { cat: "陣容與傷兵", term: "O / INJ / OFS（可進 IL）", aka: "Out / Injured / Out For Season", desc: "確定缺賽或報銷的標籤，Yahoo 允許直接放進 IL 或 IL+ 格，不佔現役名額，還能免費補進 1 名健康球員。" },
        { cat: "陣容與傷兵", term: rules.hasIlPlus ? "Q / D / GTD（僅 IL+ 可放）" : "Q / D / GTD（不可進 IL）", aka: "Questionable / Doubtful / 賽前決定", desc: rules.hasIlPlus ? "出賽存疑狀態不可放一般 IL 格，但若本盟有 IL+ 格即可暫放騰出位置。" : "出賽存疑狀態，Yahoo 系統不給放進一般 IL；若這類球員塞滿且剛好健康球員又佔著 IL，會鎖死你的撿人權限。" },
        { cat: "陣容與傷兵", term: "IL 鎖定警示", aka: "健康球員佔住 IL 格", desc: "原本受傷放進 IL 的球員康復後若沒移回現役名單，Yahoo 會暫時鎖住你的 Add/Drop 撿人按鈕，必須先清出空間。" },
      ] : []),
      ...(showAll || rules.naSlots > 0 ? [{ cat: "陣容與傷兵", term: "NA 儲備席（非現役）", aka: "Not Active / G-League", desc: "被下放發展聯盟、停賽或尚未登錄名單，不算傷兵也無法放一般 IL；若聯盟設有 NA 格則可暫放囤積新秀，不影響健康佔 IL 警示。" }] : []),
      { cat: "撿人與市場", term: "FA（自由球員）", aka: "Free Agent · 隨時秒撿", desc: `目前無人持有且過了保護期的球員，只要本週還有撿人次數，點下去立刻進陣容（${rules.weeklyDeadline} 生效）。` },
      { cat: "撿人與市場", term: "Waiver（讓渡保護期）", aka: "Waiver Claims", desc: "剛被其他 GM 丟掉的球員會進入 Waiver 保護期，需依聯盟規則競標或排隊（優先序／FAB）。" },
      ...(showAll || rules.maxMoves !== 0 ? [
        { cat: "撿人與市場", term: "Streaming（補場撿人）", aka: rules.isUniversal ? "短租賽程佳 FA" : `本盟每週上限 ${rules.maxMovesLabel}`, desc: "把名單最後 1～2 個輪替位拿來「短租」本週賽程好、有輕賽日出賽的 FA，在每週配額內換取最多額外上場次數。" },
        { cat: "撿人與市場", term: "輕賽日（Light Night）", aka: "當日 NBA ≤ 6 場比賽", desc: `大多數球隊那天都不會排滿 ${rules.starterSlots} 個先發，在輕賽日撿人上場最不會跟主力撞期坐板凳。` },
        { cat: "撿人與市場", term: "有效場次（Effective Games）", aka: "扣掉撞期與已開打", desc: `比「總場數」更準的指標！只算「還沒開打」且「你那天先發 ${rules.starterSlots} 格還有空位」的實際可上場數。` },
      ] : []),
      { cat: "撿人與市場", term: "ROS%（持有率）", aka: "Rostered %", desc: "Yahoo 全球聯盟有多少比例的隊伍持有該球員（例如 95% 代表幾乎人人必留的核心主力）。" },
      { cat: "撿人與市場", term: "B2B（背靠背）", aka: "Back-to-Back", desc: "NBA 球隊連續兩天出賽；對補場來說 B2B 球員一次就能賺兩天數據，但老將偶爾會輪休。" },
      { cat: "撿人與市場", term: "Next Man Up（替補上位）", aka: "傷兵受益雷達", desc: "當球隊主力 Out／Doubtful 時，同位置原本打替補的球員上場時間暴增，常能從 FA 撿到短期準先發數據。" },
      ...(showAll || !rules.isPoints ? [
        { cat: "進階分析", term: "Z-Score（標準差價值）", aka: "高出聯盟平均幾個標準差", desc: "把得分、籃板、命中率等不同單位統一換成同一把尺：0 是聯盟平均，+1.5 以上屬頂尖球星，方便跨項目比較誰更全面。" },
        { cat: "進階分析", term: "Punt（策略性放推）", aka: "棄 1～2 項換整體更強", desc: "刻意放棄最弱的 1～2 項，把資源全押在剩下優勢比項，追求穩定勝出。" },
        { cat: "進階分析", term: "Minus 1（扣掉最弱 1 項）", aka: "去極值綜合排名", desc: "計算每位球員總價值時，自動幫他忽略最差的那一項數據（例如幫 Giannis 扣掉 FT%），看出他在放推陣容中的真實威力。" },
      ] : []),
      ...(showAll || isH2h ? [
        { cat: "進階分析", term: "All-Play（全聯盟逐隊模擬）", aka: "真實戰力指標", desc: `假設你每週同時跟其餘 ${Math.max(1, rules.numTeams - 1)} 隊對戰一次所累積的勝率，用來排除「剛好每週都撞到弱隊或大魔王」的賽程運氣。` },
        { cat: "進階分析", term: "Schedule Luck（賽程運氣值）", aka: "實際勝場 − 期望勝場", desc: "正值代表對手常低潮、賺到幸運勝；負值代表數據其實很強，卻總是在對手爆發週輸球（苦主）。" },
      ] : []),
      { cat: "進階分析", term: "L7 / L14（近況熱度）", aka: "Last 7 / Last 14 Days", desc: "球員近 7 天與近 14 天的場均數據與排名變化，用來抓剛打出狀態的飆升股或找逢低買進（Buy-Low）目標。" },
      ...(showAll || isH2h ? [{ cat: "Keeper 與季後賽", term: "Reseed（季後賽重排種子）", aka: `Week ${rules.playoffWeeks.join("–")} · 前 ${rules.playoffTeams} 名晉級`, desc: "每輪季後賽結束後重新配對，讓第 1 種子永遠對上剩餘最低種子；若雙方打成平手，由種子序較高者勝出。" }] : []),
    ];
    if (rules.isDLeague) {
      list.push(
        { cat: "Keeper 與季後賽", term: "Keeper（保留球員與階梯代價）", aka: "每隊上限 2 名 · 嚴格輪次對應制", desc: "前季 R1 不可留；保留採階梯漲價（R2–3→R1、R4–6→R3、R7–9→R6、R10–13→R9、FA→R10，留 2 名 FA 則佔 R10＋R11），且手邊須有對應輪次選秀籤才可保留。" },
        { cat: "Keeper 與季後賽", term: "NTR（橫刀奪愛機制）", aka: "季後賽 6 強專屬搶人權", desc: "上季晉級季後賽 6 隊可依名次（冠軍 #1 起）優先搶奪未晉級 6 隊季末名單中的球員；佔用 2 名總保留額度、不可交易轉讓累積，逾時未選視同放棄。" }
      );
    } else if (rules.keeperEnabled || showAll) {
      list.push(
        { cat: "Keeper 與季後賽", term: "Keeper（保留球員制度）", aka: "跨季保留名單", desc: "啟用 Keeper 制度的聯盟可跨季保留指定名額的核心球員，具體保留輪次與代價依各盟設定與盟主公告為準。" }
      );
    }
    return list;
  }

  function renderGlossaryBlockHtml(prefix, activeCat = "全部", query = "", expanded = false, showAll = state.glossaryShowAll) {
    const entries = buildGlossaryEntries(getLeagueRules(), showAll);
    const cats = ["全部", ...new Set(entries.map((e) => e.cat))];
    const effCat = cats.includes(activeCat) ? activeCat : "全部";
    const q = String(query || "").trim().toLowerCase();
    const list = entries.filter((item) => {
      if (effCat !== "全部" && item.cat !== effCat) return false;
      if (!q) return true;
      return `${item.term} ${item.aka} ${item.desc} ${item.cat}`.toLowerCase().includes(q);
    });
    const showCompact = prefix === "page" && effCat === "全部" && !q && !expanded && list.length > 6;
    const shownList = showCompact ? list.slice(0, 6) : list;
    const chips = cats.map((c) => `<button type="button" class="${c === effCat ? "active" : ""}" data-gcat="${esc(c)}">${esc(c)}</button>`).join("");
    const cards = shownList.length
      ? shownList.map((item) => `
          <article class="glossary-card">
            <div class="glossary-card-head">
              <div>
                <div class="glossary-term">${esc(item.term)}</div>
                <div class="glossary-aka">${esc(item.aka)}</div>
              </div>
              <span class="pill pill-slate">${esc(item.cat)}</span>
            </div>
            <p class="glossary-desc">${esc(item.desc)}</p>
          </article>`).join("")
      : `<div class="muted-xs" style="padding:18px;text-align:center;">找不到符合「${esc(query)}」的術語，換個關鍵字試試！</div>`;
    const toggleBtn = (prefix === "page" && effCat === "全部" && !q && list.length > 6)
      ? `<div class="glossary-more-wrap"><button type="button" class="btn" id="${prefix}GlossaryToggleBtn">${expanded ? "收合術語列表 ▲" : `展開全部 ${list.length} 條術語 ▾`}</button></div>`
      : "";
    return `
      <div class="glossary-toolbar">
        <div class="segmented" id="${prefix}GlossaryCats">${chips}</div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;flex:0 1 auto;">
          <label class="remember-label" style="white-space:nowrap;"><input type="checkbox" id="${prefix}GlossaryShowAllChk" ${showAll ? "checked" : ""} /> 顯示全部賽制術語</label>
          <input id="${prefix}GlossarySearch" class="input-control" type="search" value="${esc(query)}" placeholder="🔍 搜尋術語（如 IL、B2B、ROS%）..." aria-label="搜尋 Fantasy 術語" style="min-width:200px;flex:0 1 250px;" />
        </div>
      </div>
      <div class="glossary-grid" id="${prefix}GlossaryGrid">${cards}</div>
      ${toggleBtn}
    `;
  }

  function wireGlossaryEvents(container, prefix) {
    if (!container) return;
    let curCat = "全部";
    let curQ = "";
    let curExpanded = false;
    let curShowAll = Boolean(state.glossaryShowAll);
    let composing = false;
    const refresh = () => {
      const box = container.querySelector(`#${prefix}GlossaryHost`);
      if (!box) return;
      box.innerHTML = renderGlossaryBlockHtml(prefix, curCat, curQ, curExpanded, curShowAll);
      bindInputs();
    };
    const bindInputs = () => {
      container.querySelectorAll(`#${prefix}GlossaryCats button`).forEach((btn) => {
        btn.addEventListener("click", () => { curCat = btn.dataset.gcat || "全部"; refresh(); });
      });
      container.querySelector(`#${prefix}GlossaryToggleBtn`)?.addEventListener("click", () => {
        curExpanded = !curExpanded;
        refresh();
      });
      container.querySelector(`#${prefix}GlossaryShowAllChk`)?.addEventListener("change", (e) => {
        curShowAll = Boolean(e.target.checked);
        state.glossaryShowAll = curShowAll;
        curCat = "全部";
        refresh();
      });
      const inp = container.querySelector(`#${prefix}GlossarySearch`);
      if (inp) {
        inp.addEventListener("compositionstart", () => { composing = true; });
        inp.addEventListener("compositionend", () => { composing = false; curQ = inp.value; refresh(); });
        inp.addEventListener("input", (e) => {
          if (e.isComposing || composing) return;
          const pos = inp.selectionStart;
          curQ = inp.value;
          refresh();
          const newInp = container.querySelector(`#${prefix}GlossarySearch`);
          if (newInp) { newInp.focus(); try { newInp.setSelectionRange(pos, pos); } catch {} }
        });
      }
    };
    bindInputs();
  }

  function openGlossaryModal() {
    const modal = document.getElementById("glossaryModal");
    if (!modal) return;
    const rules = getLeagueRules();
    const entries = buildGlossaryEntries(rules);
    modal.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="glossaryModalTitle" style="max-width:860px;">
        <div class="modal-head">
          <div>
            <h2 id="glossaryModalTitle" style="font-size:1.08rem;font-weight:800;">📖 Fantasy Basketball 術語辭典</h2>
            <p class="muted-xs">依目前「${esc(rules.leagueName)}」設定整理之 ${esc(rules.catLabel)} 規則、傷兵標籤與進階數據白話說明（共 ${entries.length} 條）</p>
          </div>
          <button type="button" class="btn" id="closeGlossaryModalBtn" aria-label="關閉術語辭典">✕ 關閉</button>
        </div>
        <div class="modal-body" id="modalGlossaryHost">${renderGlossaryBlockHtml("modal")}</div>
      </div>
    `;
    modal.hidden = false;
    document.getElementById("closeGlossaryModalBtn")?.addEventListener("click", closeGlossaryModal);
    wireGlossaryEvents(modal, "modal");
  }

  function closeGlossaryModal() {
    const modal = document.getElementById("glossaryModal");
    if (modal) modal.hidden = true;
  }

  // ---------- HASHTAG-INSPIRED PURE ANALYTICS HELPERS ----------
  function zHeatClass(v) {
    if (v == null || Number.isNaN(v)) return "hm-avg";
    if (v >= 1.5) return "hm-elite";
    if (v >= 0.75) return "hm-vgood";
    if (v >= 0.2) return "hm-good";
    if (v <= -1.5) return "hm-ngood";
    if (v <= -0.5) return "hm-bavg";
    return "hm-avg";
  }

  function parseMpgNum(mpg) {
    if (mpg == null) return 0;
    if (typeof mpg === "number") return mpg;
    const s = String(mpg).trim();
    if (!s || s === "-" || s === "—") return 0;
    if (s.includes(":")) {
      const [m, sec] = s.split(":").map(Number);
      return Number.isFinite(m) ? m + (Number.isFinite(sec) ? sec / 60 : 0) : 0;
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }

  function computeNextManUp(limit = 12, faOnly = true) {
    const injuries = state.pregame?.injuries || [];
    const pool = state.allPlayers?.players || [];
    const rfMap = state.recentForm?.byPlayer || {};
    if (!injuries.length || !pool.length) return [];

    const poolByName = new Map(pool.map((p) => [p.player.toLowerCase(), p]));
    const outStars = [];
    const seenInj = new Set();
    for (const inj of injuries) {
      const st = String(inj.status || "");
      if (!/\b(out|doubtful|ofs|suspend)/i.test(st)) continue;
      const key = String(inj.player || "").toLowerCase();
      if (!key || seenInj.has(key)) continue;
      seenInj.add(key);
      const base = poolByName.get(key);
      const rank = inj.rank ?? base?.rank ?? null;
      const mpg = parseMpgNum(base?.mpg);
      if ((rank != null && rank <= 200) || mpg >= 20) {
        outStars.push({
          ...inj,
          positions: inj.positions || base?.positions || "",
          rank,
          mpg,
        });
      }
    }
    outStars.sort((a, b) => (a.playingToday === b.playingToday ? 0 : a.playingToday ? -1 : 1) || ((a.rank ?? 999) - (b.rank ?? 999)));

    const depthCharts = state.pregame?.depthCharts || {};
    const results = [];
    for (const star of outStars) {
      if (!star.nbaTeam) continue;
      const starLower = star.player.toLowerCase();
      const teamDc = depthCharts[star.nbaTeam] || {};
      const starDcPositions = [];
      for (const [posLbl, names] of Object.entries(teamDc)) {
        if (!Array.isArray(names)) continue;
        const sIdx = names.findIndex((n) => String(n || "").toLowerCase() === starLower);
        if (sIdx >= 0) starDcPositions.push({ posLbl, sIdx, names });
      }
      const starPos = new Set(String(star.positions || "").split(",").map((s) => s.trim()).filter(Boolean));
      const mates = pool
        .filter((p) =>
          p.nbaTeam === star.nbaTeam
          && (!faOnly || p.isAvailable)
          && p.player.toLowerCase() !== starLower
          && !seenInj.has(p.player.toLowerCase())
          && !isOutStatus(p.status)
          && p.status !== "NA"
          && (p.gp || 0) >= 3
        )
        .map((p) => {
          const pLower = p.player.toLowerCase();
          let depthPos = "";
          let depthBackupRank = null;
          let depthBonus = 0;
          for (const d of starDcPositions) {
            const pIdx = d.names.findIndex((n) => String(n || "").toLowerCase() === pLower);
            if (pIdx === d.sIdx + 1) {
              if (!depthBackupRank || 2 < depthBackupRank) { depthBackupRank = 2; depthPos = d.posLbl; depthBonus = 45; }
            } else if (pIdx === d.sIdx + 2) {
              if (!depthBackupRank || 3 < depthBackupRank) { depthBackupRank = 3; depthPos = d.posLbl; depthBonus = 20; }
            }
          }
          const pPos = String(p.positions || "").split(",").map((s) => s.trim()).filter(Boolean);
          const posOverlap = starPos.size === 0 ? 1 : pPos.filter((x) => starPos.has(x)).length;
          if (posOverlap === 0 && !depthBackupRank) return null;
          const rf = rfMap[pLower];
          const mpgDelta7 = rf?.mpgDelta7 ?? null;
          const l7Pts = rf?.l7?.pts ?? null;
          const rankScore = p.rank != null ? Math.max(0, (320 - p.rank) / 30) : 0;
          const surgeScore = mpgDelta7 != null ? mpgDelta7 * 1.4 : 0;
          const faBonus = p.isAvailable ? 2.5 : 0;
          return {
            player: p.player,
            yahooId: p.yahooId,
            nbaTeam: p.nbaTeam,
            positions: p.positions,
            owner: p.owner,
            teamId: p.teamId,
            isAvailable: p.isAvailable,
            rank: p.rank,
            mpg: parseMpgNum(p.mpg),
            mpgDelta7,
            l7Pts,
            depthPos,
            depthBackupRank,
            score: posOverlap * 3 + surgeScore + rankScore + faBonus + depthBonus,
          };
        })
        .filter(Boolean)
        .sort((a, b) => ((b.isAvailable ? 1 : 0) - (a.isAvailable ? 1 : 0)) || (b.score - a.score))
        .slice(0, 3);

      if (mates.length) {
        results.push({ injured: star, beneficiaries: mates });
      }
      if (results.length >= limit) break;
    }
    return results;
  }

  function buildLeagueScouting(analytics) {
    return state.data.teams.map((t) => {
      const ranks = {};
      const items = CATS.map((cat) => {
        const rk = analytics.catStats[cat.key].rankMap[t.id];
        ranks[cat.key] = rk;
        return { cat, rank: rk };
      });
      const n = Math.max(4, (state.data?.teams || []).length);
      const topCut = Math.max(2, Math.ceil(n / 3));
      const botCut = Math.min(n - 1, Math.floor((n * 2) / 3) + 1);
      const strengths = items.filter((x) => x.rank <= topCut).sort((a, b) => a.rank - b.rank);
      const weaknesses = items.filter((x) => x.rank >= botCut).sort((a, b) => b.rank - a.rank);

      let archetype = "⚖️ 彈性均衡型";
      if (strengths.length >= Math.max(4, Math.ceil(CATS.length * 0.65))) archetype = "👑 全能強權";
      else if (ranks.blk <= topCut && ranks.reb <= topCut && ranks.ftPct >= botCut) archetype = "🗼 禁區雙塔・天然 Punt FT%";
      else if (ranks.tpm <= topCut && ranks.ast <= topCut && ranks.fgPct >= botCut) archetype = "🏹 外線控衛・天然 Punt FG%";
      else if (ranks.st <= topCut && ranks.blk <= topCut) archetype = "🛡️ 防守鐵壁大隊";
      else if (ranks.fgPct <= topCut && ranks.ftPct <= topCut) archetype = "🎯 雙命中高效流";
      else if (ranks.pts <= topCut && ranks.tpm <= topCut && ranks.to >= botCut) archetype = "🔥 火力全開・Punt TO 型";
      else if (weaknesses.length >= Math.max(4, Math.ceil(CATS.length * 0.55))) archetype = "🛠️ 重建調整・需補強主力";

      return { team: t, ranks, strengths, weaknesses, archetype };
    });
  }

  function findBestTradePartners(teamA, analytics) {
    const zByName = new Map(((state.playerAnalytics && state.playerAnalytics.zPlayers) || []).map((p) => [p.player.toLowerCase(), p]));
    const scoutMap = new Map(buildLeagueScouting(analytics).map((s) => [s.team.id, s]));
    const scoutA = scoutMap.get(teamA.id);
    if (!scoutA) return [];

    const pickTopFitting = (roster, targetCats) => {
      const cands = (roster || []).filter((p) => !isIlSlot(p.slot) && !isOutStatus(p.status) && p.status !== "NA" && p.avg?.pts != null);
      if (!cands.length) return [];
      return cands.map((p) => {
        const zp = zByName.get(p.player.toLowerCase());
        const fit = zp?.z ? targetCats.reduce((acc, c) => acc + (zp.z[c.key] || 0), 0) : (p.rank ? (200 - p.rank) / 40 : 0);
        return { p, fit, zTot: zp?.zTotal ?? null, rank: p.rank ?? 150 };
      }).sort((x, y) => y.fit - x.fit).slice(0, 5);
    };

    const pickBalancedPair = (rosterA, catsA, rosterB, catsB) => {
      const topA = pickTopFitting(rosterA, catsA);
      const topB = pickTopFitting(rosterB, catsB);
      if (!topA.length || !topB.length) return [topA[0]?.p || null, topB[0]?.p || null];
      let best = [topA[0].p, topB[0].p];
      let bestGap = Infinity;
      for (const a of topA) {
        for (const b of topB) {
          const gap = (a.zTot != null && b.zTot != null)
            ? Math.abs(a.zTot - b.zTot)
            : Math.abs(a.rank - b.rank) / 25;
          if (gap < bestGap) { bestGap = gap; best = [a.p, b.p]; }
        }
      }
      return best;
    };

    const matches = [];
    for (const opp of state.data.teams) {
      if (opp.id === teamA.id) continue;
      const scoutB = scoutMap.get(opp.id);
      if (!scoutB) continue;
      const tn = Math.max(4, state.data.teams.length);
      const offerMax = Math.max(2, Math.floor(tn * 0.45));
      const needMin = Math.min(tn, Math.ceil(tn * 0.62));
      const aOffers = CATS.filter((c) => scoutA.ranks[c.key] <= offerMax && scoutB.ranks[c.key] >= needMin);
      const bOffers = CATS.filter((c) => scoutB.ranks[c.key] <= offerMax && scoutA.ranks[c.key] >= needMin);
      const mutual = Math.min(aOffers.length, bOffers.length);
      if (mutual === 0 && aOffers.length + bOffers.length < 3) continue;
      const score = mutual * 4 + aOffers.length + bOffers.length;
      const [suggestA, suggestB] = pickBalancedPair(
        teamA.roster, aOffers.length ? aOffers : CATS.slice(0, 3),
        opp.roster, bOffers.length ? bOffers : CATS.slice(0, 3),
      );
      matches.push({ opp, scoutB, aOffers, bOffers, mutual, score, suggestA, suggestB });
    }
    matches.sort((x, y) => y.score - x.score);
    return matches.slice(0, 3);
  }

  // ---------- TAB 3: 9-CAT ANALYTICS ----------
  function renderAnalytics(analytics) {
    const { teams } = state.data;
    const rules = getLeagueRules();
    const caps = getLeagueCapabilities(rules);
    const modeBar = `
      <div class="section-head" style="margin-bottom:12px;">
        <div>
          <h2 class="section-title">${rules.isUniversal ? "全 NBA" : esc(rules.catLabel)} 數據分析室</h2>
          <p class="section-sub">${rules.isUniversal ? `全 NBA 744 球員 9-Cat Z-Score 權重排行與自由比較器${caps.hasCustomRoster ? "，並已啟用個人自訂名單補場最佳化。" : "（建立個人陣容後可自動解鎖補場最佳化）。"}` : rules.isHighScore ? `Yahoo High Score 客製引擎：最適 ${rules.starterSlots} 先發排陣、單週最高分期望值 Peak(k)、爆發天花板排行、巨星集中交易試算與短板升級模擬。` : rules.isPointsOnly ? `Points Only 季賽總積分分析：單隊 FPTS 結構、全聯盟積分戰力表、FPTS/G 排行與交易／補場最佳化。` : rules.isPoints ? `積分賽制戰力分析：單隊 FPTS 結構、1v1 總分對決、全聯盟積分戰力表、FPTS/G 排行與交易／補場最佳化。` : rules.isRoto ? `Rotisserie 季賽分析：單隊 Roto 積分診斷與追分雷達、${rules.numTeams} 隊熱力圖、權重 Z-Score 排行與交易速配。` : `中立全聯盟分析：單隊診斷、1v1 捉對、${rules.numTeams} 隊熱力圖與偵察報告、Hashtag 級權重 Z-Score 排行與自動交易速配。`}</p>
        </div>
      </div>`;

    if (rules.isUniversal && (state.analyticsMode === "profile" || state.analyticsMode === "h2h" || state.analyticsMode === "heatmap")) {
      return `${modeBar}
        <section class="panel" style="padding:20px;">
          <h3 class="section-title">🌐 此功能需要多隊聯盟資料</h3>
          <p class="section-sub" style="margin:8px 0 14px;">目前為「BasketHub 全 NBA 通用模式」（僅含你的自訂陣容，無對手陣容）。貼上任何公開 Yahoo 聯盟 ID 即可立即解鎖 1v1 捉對與全聯盟熱力圖！</p>
          <div class="flex-wrap-gap">
            <button type="button" class="btn btn-primary" data-open-league-modal="1">🌐 匯入公開 Yahoo 聯盟</button>
            <button type="button" class="btn" data-open-zscore="1">🧮 前往全 NBA Z-Score 排行</button>
            <button type="button" class="btn" data-open-stream="1">⚡ 4 次補場最佳化</button>
            <button type="button" class="btn" data-open-custom-roster="1">✏️ 編輯我的陣容</button>
          </div>
        </section>`;
    }

    if (state.analyticsMode === "stream") {
      return `${modeBar}${renderStreamingOptimizer(analytics)}`;
    }

    if (state.analyticsMode === "trade") {
      return `${modeBar}${rules.isUniversal ? renderFreeTradeComparator() : renderTradeCalculator(analytics)}`;
    }

    if (state.analyticsMode === "zscore") {
      if (rules.isHighScore) {
        const pa = state.playerAnalytics || { zPlayers: [] };
        const rf = state.recentForm || {};
        const winKey = state.zWindow;
        let rawPool = winKey === "l7" ? (rf.l7ZPlayers || []) : winKey === "l14" ? (rf.l14ZPlayers || []) : (pa.zPlayers || []);
        if (!rawPool.length) {
          rawPool = [
            ...teams.flatMap((t) => (t.roster || []).map((p) => ({ ...p, ...(p.avg || {}), owner: t.name, teamId: t.id, isAvailable: false }))),
            ...((state.data.faPool?.players || []).map((p) => ({ ...p, ...(p.avg || {}), owner: "FA", teamId: null, isAvailable: true }))),
          ];
        }
        const evalTarget = getHighScoreEvalTarget();
        const minGp = winKey === "l7" ? 2 : winKey === "l14" ? 3 : (pa.baselineMinGp || 8);
        const zq = state.zSearch.trim().toLowerCase();
        const scoredHs = rawPool
          .filter((p) => (winKey !== "season" || !state.zMinGpFilter || p.gp == null || (p.gp || 0) >= minGp))
          .map((p) => {
            const g = getPlayerWeekGames(p, evalTarget);
            const prof = calcHighScoreProfile(p, g > 0 ? g : 3.5, rules, p.player);
            return { ...p, hs: prof, hsGames: g };
          })
          .filter((p) => p.hs.muSeason != null)
          .sort((a, b) => (b.hs.peak - a.hs.peak) || (b.hs.ceiling90 - a.hs.ceiling90))
          .map((p, idx) => ({ ...p, hsRank: idx + 1 }));
        const filteredHs = scoredHs.filter((p) => {
          if (state.zScope === "owned" && p.isAvailable) return false;
          if (state.zScope === "available" && !p.isAvailable) return false;
          if (state.zPosFilter !== "ALL" && !canFillSlot(p.positions, state.zPosFilter)) return false;
          if (zq && !(p.player.toLowerCase().includes(zq) || (p.nbaTeam || "").toLowerCase().includes(zq) || (p.owner || "").toLowerCase().includes(zq))) return false;
          return true;
        });
        const visibleHs = filteredHs.slice(0, state.zLimit);
        const boomT = Math.round(300 / Math.max(4, Math.min(8, rules.starterSlots || 6)));
        const hsRows = visibleHs.map((p) => `
          <tr>
            <td class="align-left"><span class="rank-badge ${p.hsRank <= rules.numTeams ? "top3" : ""}">${p.hsRank}</span></td>
            <td class="align-left"><div class="player-cell">${playerAvatar(p.player, p.nbaTeam, "sm")}<div><div style="font-weight:700;">${playerNameLink(p.player, p.yahooId)}</div><div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)} · ${p.gp ?? "—"}G</div></div></div></td>
            <td class="align-left">${p.isAvailable ? (caps.showWaiverSimulator ? `<button class="btn" style="padding:3px 8px;font-size:0.75rem;border-color:rgba(16,185,129,0.45);color:#6ee7b7;" data-jump-fa="${esc(p.player)}">FA · ⚡試算</button>` : `<span class="pill pill-green">FA</span>`) : `<span style="color:#7dd3fc;font-size:0.79rem;">${esc(p.owner)}</span>`}</td>
            <td class="num">${p.hs.muEff.toFixed(1)}</td>
            <td class="num">±${p.hs.sigma.toFixed(1)}</td>
            <td class="num">${p.hs.games.toFixed(1)} 場</td>
            <td class="num"><strong style="color:#fbbf24;">${p.hs.peak.toFixed(1)}</strong></td>
            <td class="num"><span class="pill ${p.hs.boomProb >= 0.5 ? "pill-green" : p.hs.boomProb >= 0.25 ? "pill-amber" : "pill-slate"}">${Math.round(p.hs.boomProb * 100)}%</span></td>
          </tr>`).join("");
        return `
          ${modeBar}
          <section class="panel">
            <div class="section-head">
              <div>
                <h3 class="section-title">🔥 High Score 爆發天花板排行（共 ${filteredHs.length} 人）</h3>
                <p class="section-sub">依「預估單週最高分 Peak(k)」排序（權重無失誤扣分；${evalTarget === "standard" ? "標準整週 3.5 場" : "本週剩餘場次"}計算，統計模型估算）。</p>
              </div>
              <div class="segmented" id="zWindowSwitch">
                <button class="${winKey === "season" ? "active" : ""}" data-zwin="season">整季</button>
                <button class="${winKey === "l7" ? "active" : ""}" data-zwin="l7">近 7 天</button>
                <button class="${winKey === "l14" ? "active" : ""}" data-zwin="l14">近 14 天</button>
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
              <div class="segmented" id="zScopeSwitch">
                <button class="${state.zScope === "all" ? "active" : ""}" data-zscope="all">全 NBA (${scoredHs.length})</button>
                <button class="${state.zScope === "owned" ? "active" : ""}" data-zscope="owned">聯盟現役</button>
                <button class="${state.zScope === "available" ? "active" : ""}" data-zscope="available">🟢 可用 FA</button>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <select id="zPosSelect" class="select-control" style="padding:5px 8px;font-size:0.76rem;">
                  <option value="ALL" ${state.zPosFilter === "ALL" ? "selected" : ""}>全部位置</option>
                  ${["G", "FC", "PG", "SG", "SF", "PF", "C"].map((pos) => `<option value="${pos}" ${state.zPosFilter === pos ? "selected" : ""}>${pos}</option>`).join("")}
                </select>
                <input id="zSearchInput" class="input-control" type="search" value="${esc(state.zSearch)}" placeholder="搜尋球員 / NBA 隊 / 持有者..." style="max-width:240px;" />
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th class="align-left">#</th><th class="align-left">球員</th><th class="align-left">歸屬 / FA</th><th>HS 場均 μ</th><th>波動 σ</th><th>場次 k</th><th>Peak(k)</th><th>≥${boomT} 機率</th></tr></thead>
                <tbody>${hsRows || `<tr><td colspan="8" style="text-align:center;padding:18px;color:var(--text-muted);">沒有符合條件的球員。</td></tr>`}</tbody>
              </table>
            </div>
            ${filteredHs.length > visibleHs.length ? `<div style="display:flex;justify-content:center;gap:10px;margin-top:14px;"><button class="btn" id="zShowMoreBtn">顯示更多（目前 ${visibleHs.length} / ${filteredHs.length}）</button><button class="btn" id="zShowAllBtn">顯示全部 ${filteredHs.length} 人</button></div>` : ""}
          </section>`;
      }
      if (rules.isPoints) {
        const pa = state.playerAnalytics || { zPlayers: [] };
        const rf = state.recentForm || {};
        const winKey = state.zWindow;
        const rawPool = winKey === "l7" ? (rf.l7ZPlayers || []) : winKey === "l14" ? (rf.l14ZPlayers || []) : (pa.zPlayers || []);
        const minGp = winKey === "l7" ? 2 : winKey === "l14" ? 3 : (pa.baselineMinGp || 8);
        const zq = state.zSearch.trim().toLowerCase();
        const scoredPts = rawPool
          .filter((p) => (winKey !== "season" || !state.zMinGpFilter || (p.gp || 0) >= minGp))
          .map((p) => ({ ...p, fpts: calcPlayerFpts(p, rules.pointWeights) }))
          .filter((p) => p.fpts != null)
          .sort((a, b) => b.fpts - a.fpts)
          .map((p, idx) => ({ ...p, fptsRank: idx + 1 }));
        const filteredPts = scoredPts.filter((p) => {
          if (state.zScope === "owned" && p.isAvailable) return false;
          if (state.zScope === "available" && !p.isAvailable) return false;
          if (state.zPosFilter !== "ALL" && !String(p.positions || "").split(",").map((s) => s.trim()).includes(state.zPosFilter)) return false;
          if (zq && !(p.player.toLowerCase().includes(zq) || (p.nbaTeam || "").toLowerCase().includes(zq) || (p.owner || "").toLowerCase().includes(zq))) return false;
          return true;
        });
        const visiblePts = filteredPts.slice(0, state.zLimit);
        const ptsRows = visiblePts.map((p) => `
          <tr>
            <td class="align-left"><span class="rank-badge ${p.fptsRank <= rules.numTeams ? "top3" : ""}">${p.fptsRank}</span></td>
            <td class="align-left"><div class="player-cell">${playerAvatar(p.player, p.nbaTeam, "sm")}<div><div style="font-weight:700;">${playerNameLink(p.player, p.yahooId)}</div><div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)} · ${p.gp ?? "—"}G</div></div></div></td>
            <td class="align-left">${p.isAvailable ? (caps.showWaiverSimulator ? `<button class="btn" style="padding:3px 8px;font-size:0.75rem;border-color:rgba(16,185,129,0.45);color:#6ee7b7;" data-jump-fa="${esc(p.player)}">FA · ⚡試算</button>` : `<span class="pill pill-green">FA</span>`) : `<span style="color:#7dd3fc;font-size:0.79rem;">${esc(p.owner)}</span>`}</td>
            <td class="num"><strong style="color:#fbbf24;">${p.fpts.toFixed(1)}</strong></td>
            <td class="num">${fmtAvg(p.pts)}</td><td class="num">${fmtAvg(p.reb)}</td><td class="num">${fmtAvg(p.ast)}</td><td class="num">${fmtAvg(p.st)}</td><td class="num">${fmtAvg(p.blk)}</td><td class="num">${fmtAvg(p.to)}</td>
          </tr>`).join("");
        return `
          ${modeBar}
          <section class="panel">
            <div class="section-head">
              <div>
                <h3 class="section-title">⚡ FPTS/G 積分價值排行（共 ${filteredPts.length} 人）</h3>
                <p class="section-sub">依貴盟積分權重自動計算每位球員場均 Fantasy Points（支援整季 / 近 7 天 / 近 14 天與可用 FA 篩選）。</p>
              </div>
              <div class="segmented" id="zWindowSwitch">
                <button class="${winKey === "season" ? "active" : ""}" data-zwin="season">整季</button>
                <button class="${winKey === "l7" ? "active" : ""}" data-zwin="l7">近 7 天</button>
                <button class="${winKey === "l14" ? "active" : ""}" data-zwin="l14">近 14 天</button>
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
              <div class="segmented" id="zScopeSwitch">
                <button class="${state.zScope === "all" ? "active" : ""}" data-zscope="all">全 NBA (${scoredPts.length})</button>
                <button class="${state.zScope === "owned" ? "active" : ""}" data-zscope="owned">聯盟現役</button>
                <button class="${state.zScope === "available" ? "active" : ""}" data-zscope="available">🟢 可用 FA</button>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <select id="zPosSelect" class="select-control" style="padding:5px 8px;font-size:0.76rem;">
                  <option value="ALL" ${state.zPosFilter === "ALL" ? "selected" : ""}>全部位置</option>
                  ${["PG", "SG", "SF", "PF", "C"].map((pos) => `<option value="${pos}" ${state.zPosFilter === pos ? "selected" : ""}>${pos}</option>`).join("")}
                </select>
                <input id="zSearchInput" class="input-control" type="search" value="${esc(state.zSearch)}" placeholder="搜尋球員 / NBA 隊 / 持有者..." style="max-width:240px;" />
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th class="align-left">#</th><th class="align-left">球員</th><th class="align-left">歸屬 / FA</th><th>FPTS/G</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th></tr></thead>
                <tbody>${ptsRows || `<tr><td colspan="10" style="text-align:center;padding:18px;color:var(--text-muted);">沒有符合條件的球員。</td></tr>`}</tbody>
              </table>
            </div>
            ${filteredPts.length > visiblePts.length ? `<div style="display:flex;justify-content:center;gap:10px;margin-top:14px;"><button class="btn" id="zShowMoreBtn">顯示更多（目前 ${visiblePts.length} / ${filteredPts.length}）</button><button class="btn" id="zShowAllBtn">顯示全部 ${filteredPts.length} 人</button></div>` : ""}
          </section>`;
      }
      const pa = state.playerAnalytics || { zPlayers: [], baselinePoolSize: 180, updatedAt: "—" };
      const rf = state.recentForm || {};
      const winKey = state.zWindow; // "season" | "l7" | "l14"
      const rawPool = winKey === "l7"
        ? (rf.l7ZPlayers || [])
        : winKey === "l14"
          ? (rf.l14ZPlayers || [])
          : (pa.zPlayers || []);
      const minGp = winKey === "l7" ? 2 : winKey === "l14" ? 3 : (pa.baselineMinGp || 8);

      // Compute Tier-2 derivable Z-scores on demand (fgm, fga, ftm, fta, ato, fgmi, ftmi)
      const derivedSpecs = {
        fgm: (p) => p.fgm,
        fga: (p) => p.fga,
        ftm: (p) => p.ftm,
        fta: (p) => p.fta,
        fgmi: (p) => (p.fga != null && p.fgm != null ? Math.max(0, p.fga - p.fgm) : null),
        ftmi: (p) => (p.fta != null && p.ftm != null ? Math.max(0, p.fta - p.ftm) : null),
        ato: (p) => (p.ato != null ? p.ato : (p.ast != null && p.to > 0 ? p.ast / p.to : null)),
      };
      const baseSampleZ = rawPool.find((p) => p && p.z)?.z || {};
      const missingDerivable = CATS.filter((c) => baseSampleZ[c.key] == null && derivedSpecs[c.key]);
      if (missingDerivable.length && rawPool.length) {
        const baselinePool = rawPool.filter((p) => winKey !== "season" || (p.gp || 0) >= minGp);
        for (const c of missingDerivable) {
          const getter = derivedSpecs[c.key];
          const vals = baselinePool.map(getter).filter((v) => v != null && Number.isFinite(v));
          if (vals.length < 10) continue;
          const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
          const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
          const std = Math.sqrt(variance) || 1;
          for (const p of rawPool) {
            const v = getter(p);
            if (p.z && v != null && Number.isFinite(v)) {
              const rawZ = (v - mean) / std;
              p.z[c.key] = Number((c.lowerBetter ? -rawZ : rawZ).toFixed(3));
              if (c.key === "fgmi") p.fgmi = v;
              if (c.key === "ftmi") p.ftmi = v;
              if (c.key === "ato") p.ato = v;
            }
          }
        }
      }

      const sampleZ = rawPool.find((p) => p && p.z)?.z || {};
      const supportedZKeys = new Set(Object.keys(sampleZ));
      const unsupportedZCats = CATS.filter((c) => supportedZKeys.size > 0 && !supportedZKeys.has(c.key));
      const activeCats = CATS.filter((c) => (!supportedZKeys.size || supportedZKeys.has(c.key)) && !state.zPuntCats.has(c.key) && (state.zWeights[c.key] ?? 1) > 0);
      const zq = state.zSearch.trim().toLowerCase();
      const nbaTeamsList = [...new Set(rawPool.map((p) => p.nbaTeam).filter(Boolean))].sort();

      const scored = rawPool
        .filter((p) => p.z != null && (winKey !== "season" || !state.zMinGpFilter || (p.gp || 0) >= minGp))
        .map((p) => {
          const contributions = activeCats.map((c) => {
            const rawZ = p.z[c.key];
            if (rawZ == null || Number.isNaN(rawZ)) return null;
            const cappedZ = state.zModel === "h2h" ? Math.max(-2.2, rawZ) : rawZ;
            const w = state.zWeights[c.key] ?? 1;
            return { key: c.key, label: c.label, val: cappedZ * w };
          }).filter(Boolean);
          let autoDropKey = null;
          let autoDropLabel = "";
          if (state.zModel === "minus1" && contributions.length > 1) {
            let worst = contributions[0];
            for (const item of contributions) {
              if (item.val < worst.val) worst = item;
            }
            autoDropKey = worst.key;
            autoDropLabel = worst.label;
          }
          const puntTotal = contributions.reduce((acc, item) => acc + (item.key === autoDropKey ? 0 : item.val), 0);
          return { ...p, puntTotal, autoDropKey, autoDropLabel };
        })
        .sort((a, b) => b.puntTotal - a.puntTotal)
        .map((p, idx) => ({ ...p, puntRank: idx + 1 }));

      const filtered = scored.filter((p) => {
        if (state.zScope === "owned" && p.isAvailable) return false;
        if (state.zScope === "available" && !p.isAvailable) return false;
        if (state.zPosFilter !== "ALL" && !String(p.positions || "").split(",").map((s) => s.trim()).includes(state.zPosFilter)) return false;
        if (state.zNbaTeamFilter !== "ALL" && p.nbaTeam !== state.zNbaTeamFilter) return false;
        if (zq && !(p.player.toLowerCase().includes(zq) || p.nbaTeam.toLowerCase().includes(zq) || p.positions.toLowerCase().includes(zq) || (p.owner || "").toLowerCase().includes(zq))) return false;
        return true;
      });
      const visible = filtered.slice(0, state.zLimit);
      const hasMore = filtered.length > visible.length;

      const zCls = (v) => (v >= 1.5 ? "z-hi" : v >= 0.3 ? "z-pos" : v <= -1.5 ? "z-lo" : v <= -0.3 ? "z-neg" : "");
      const fmtZ = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}`);
      const multOpts = [0.25, 0.5, 0.75, 1, 1.5, 2];

      const weightMatrixHtml = `
        <div class="weight-matrix">
          ${CATS.map((cat) => {
            const isPunted = state.zPuntCats.has(cat.key);
            const curW = state.zWeights[cat.key] ?? 1;
            return `
              <div class="weight-card ${isPunted ? "is-punted" : ""}">
                <label class="weight-card-top">
                  <input type="checkbox" data-zcheck-cat="${cat.key}" ${isPunted ? "" : "checked"} />
                  <span>${cat.label}${cat.lowerBetter ? "↓" : ""}</span>
                </label>
                <select class="weight-select" data-zweight-cat="${cat.key}" ${isPunted ? "disabled" : ""} aria-label="${cat.label} 權重">
                  ${multOpts.map((m) => `<option value="${m}" ${Math.abs(curW - m) < 0.001 ? "selected" : ""}>×${m}</option>`).join("")}
                </select>
              </div>`;
          }).join("")}
        </div>`;

      const rowsHtml = visible.map((p) => {
        const refRank = p.zRank ?? p.rank;
        const delta = refRank != null ? refRank - p.puntRank : 0;
        const deltaPill = state.zModel === "minus1" && p.autoDropLabel
          ? `<span class="pill pill-purple" title="Minus 1 自動忽略此球員最弱項">去 ${p.autoDropLabel}</span>`
          : delta >= 15
            ? `<span class="pill pill-green">▲ +${delta}</span>`
            : delta <= -15
              ? `<span class="pill pill-red">▼ ${delta}</span>`
              : `<span class="text-muted">${refRank ? `#${refRank}` : "—"}</span>`;
        const ownerCell = p.isAvailable
          ? (caps.showWaiverSimulator
            ? `<button class="btn" style="padding:3px 8px;font-size:0.75rem;border-color:rgba(16,185,129,0.45);color:#6ee7b7;" data-jump-fa="${esc(p.player)}">${esc(p.owner || "FA")} · ⚡試算</button>`
            : `<span class="pill pill-green">${esc(p.owner || "FA")}</span>`)
          : `<button class="team-name-btn" data-roster-team="${p.teamId}" style="font-size:0.79rem;color:#7dd3fc;">${esc(p.owner)}</button>`;
        const stBadge = isOutStatus(p.status) ? `<span class="pill pill-red">${esc(p.status)}</span>` : isQStatus(p.status) ? `<span class="pill pill-amber">${esc(p.status)}</span>` : "";

        const p36 = state.zShowMode === "per36" ? window.__BASKETHUB__?.calcPer36Stats?.(p) : null;
        const statCells = CATS.map((c) => {
          const isPunted = state.zPuntCats.has(c.key) || p.autoDropKey === c.key;
          const zVal = p.z[c.key];
          const hmCls = isPunted ? "" : zHeatClass(zVal);
          let mainTxt = fmtZ(zVal);
          let volSub = "";
          if (state.zShowMode === "per36") {
            if (!p36) {
              mainTxt = "—";
            } else if (c.key === "fgPct" || c.key === "ftPct") {
              mainTxt = fmtPct(p[c.key]);
            } else if (c.key === "tpPct") {
              mainTxt = p.tpPct != null ? fmtPct(p.tpPct) : "—";
            } else if (c.key === "ato") {
              mainTxt = p36.to > 0 ? fmtDecCat(p36.ast / p36.to) : "—";
            } else {
              mainTxt = p36[c.key] != null ? fmtAvg(p36[c.key]) : "—";
            }
          } else if (state.zShowMode === "stats") {
            if (c.key === "fgPct") {
              mainTxt = fmtPct(p.fgPct);
              if (p.fgm != null && p.fga != null) volSub = `<span class="cell-vol">${Number(p.fgm).toFixed(1)}/${Number(p.fga).toFixed(1)}</span>`;
            } else if (c.key === "ftPct") {
              mainTxt = fmtPct(p.ftPct);
              if (p.ftm != null && p.fta != null) volSub = `<span class="cell-vol">${Number(p.ftm).toFixed(1)}/${Number(p.fta).toFixed(1)}</span>`;
            } else if (c.key === "tpPct") {
              mainTxt = p.tpPct != null ? fmtPct(p.tpPct) : "—";
            } else if (c.key === "ato") {
              mainTxt = p.ato != null ? fmtDecCat(p.ato) : (p.ast != null && p.to > 0 ? fmtDecCat(p.ast / p.to) : "—");
            } else {
              mainTxt = p[c.key] != null ? fmtAvg(p[c.key]) : "—";
            }
          }
          return `<td class="num ${hmCls}" title="${c.label} Z-Score: ${fmtZ(zVal)}" style="${isPunted ? "opacity:0.28;text-decoration:line-through;" : ""}">${mainTxt}${volSub}</td>`;
        }).join("");

        return `
          <tr>
            <td class="align-left"><span class="rank-badge ${p.puntRank <= rules.numTeams ? "top3" : p.puntRank <= rules.numTeams * 3 ? "playoff" : ""}">${p.puntRank}</span> <span class="dim-xs">R${Math.ceil(p.puntRank / rules.numTeams)}</span></td>
            <td class="align-left">
              <div class="player-cell">
                ${playerAvatar(p.player, p.nbaTeam, "sm")}
                <div>
                  <div style="font-weight:700;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                    ${playerNameLink(p.player, p.yahooId)}${stBadge}${renderMomentumPill(p)}${winKey === "season" && (p.gp || 0) < minGp ? `<span class="pill pill-slate" title="出賽場數較少，小樣本僅供參考">${p.gp}G小樣本</span>` : ""}
                  </div>
                  <div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)} · ${p.gp ?? "—"}G${p.mpg ? ` · ${esc(p.mpg)}m` : ""}${playerExtLinks(p.player, p.yahooId)}</div>
                </div>
              </div>
            </td>
            <td class="align-left">${ownerCell}</td>
            <td class="num">${deltaPill}</td>
            <td class="num"><strong class="${zCls(p.puntTotal / 3)}">${fmtZ(p.puntTotal)}</strong></td>
            ${statCells}
          </tr>`;
      }).join("");

      return `
        ${modeBar}
        <section class="panel">
          <div class="section-head">
            <div>
              ${unsupportedZCats.length ? `<div class="muted-xs" style="margin-bottom:6px;color:#fde68a;">ℹ️ 進階 Z-Score 底庫目前含基礎 9-Cat，以下自訂比項暫不納入總分與 Minus 1：${unsupportedZCats.map((c) => esc(c.label)).join("、")}</div>` : ""}<h3 class="section-title">🧮 ${rules.catLabel} 權重價值排行（Z-Score）（共 ${filtered.length} 人）${helpTip(`參考 Hashtag Basketball ${rules.catLabel} 標準差模型，支援即時調整權重並重算！預設 TO 權重 ×0.25 降低高球權球星失誤懲罰；H2H 模式將單項極端負分封頂於 -2.2；Minus 1 自動扣除每位球員最弱 1 項以評估 Punt-1 天花板；儲存格底色以 6 階 Z-Score 熱圖呈現（綠強紅弱）。`)}</h3>
              <p class="section-sub">支援自訂 ${rules.catCount} 項權重倍率、H2H 負分封頂／Minus 1 自動去最弱項、6 階色彩熱圖與「整季 / L7 / L14」即時切換，切換免等待！</p>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <div class="segmented" id="zWindowSwitch">
                <button class="${winKey === "season" ? "active" : ""}" data-zwin="season">整季</button>
                <button class="${winKey === "l7" ? "active" : ""}" data-zwin="l7">近 7 天</button>
                <button class="${winKey === "l14" ? "active" : ""}" data-zwin="l14">近 14 天</button>
              </div>
              <div class="segmented" id="zModelSwitch">
                <button class="${state.zModel === "h2h" ? "active" : ""}" data-zmodel="h2h" title="單項極端負分封頂 -2.2">H2H</button>
                <button class="${state.zModel === "standard" ? "active" : ""}" data-zmodel="standard" title="標準 Z-Score 加權加總">Standard</button>
                <button class="${state.zModel === "minus1" ? "active" : ""}" data-zmodel="minus1" title="自動忽略每位球員最弱 1 項（Punt-1 天花板）">Minus 1</button>
              </div>
              <div class="segmented" id="zShowModeSwitch">
                <button class="${state.zShowMode === "stats" ? "active" : ""}" data-zshow="stats">數值＋量</button>
                <button class="${state.zShowMode === "per36" ? "active" : ""}" data-zshow="per36" title="依上場時間換算每 36 分鐘產能（過濾 MPG < 10）">Per-36</button>
                <button class="${state.zShowMode === "z" ? "active" : ""}" data-zshow="z">Z-Score</button>
              </div>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <span style="font-size:0.75rem;color:var(--text-muted);font-weight:700;">勾選＝計分（取消即 Punt 放棄）｜可自訂各比項倍率（預設 TO ×0.25）：</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn btn-xs" id="zPresetHtbBtn">預設 (TO×0.25)</button>
              <button class="btn btn-xs" id="zPresetStdBtn">標準 (全×1.0)</button>
              ${state.zPuntCats.size ? `<button class="btn btn-xs" id="clearZPuntBtn">解除 Punt</button>` : ""}
            </div>
          </div>
          ${weightMatrixHtml}

          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
            <div class="segmented" id="zScopeSwitch">
              <button class="${state.zScope === "all" ? "active" : ""}" data-zscope="all">全 NBA (${scored.length})</button>
              <button class="${state.zScope === "owned" ? "active" : ""}" data-zscope="owned">聯盟現役</button>
              <button class="${state.zScope === "available" ? "active" : ""}" data-zscope="available">🟢 可用 FA</button>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <select id="zPosSelect" class="select-control" style="padding:5px 8px;font-size:0.76rem;">
                <option value="ALL" ${state.zPosFilter === "ALL" ? "selected" : ""}>全部位置</option>
                ${["PG", "SG", "SF", "PF", "C"].map((pos) => `<option value="${pos}" ${state.zPosFilter === pos ? "selected" : ""}>${pos}</option>`).join("")}
              </select>
              <select id="zNbaTeamSelect" class="select-control" style="padding:5px 8px;font-size:0.76rem;">
                <option value="ALL" ${state.zNbaTeamFilter === "ALL" ? "selected" : ""}>全部 NBA 隊</option>
                ${nbaTeamsList.map((tm) => `<option value="${tm}" ${state.zNbaTeamFilter === tm ? "selected" : ""}>${tm}</option>`).join("")}
              </select>
              ${winKey === "season" ? `<label class="remember-label"><input type="checkbox" id="zMinGpChk" ${state.zMinGpFilter ? "checked" : ""} /> 排除 GP&lt;${minGp}</label>` : ""}
              <input id="zSearchInput" class="input-control" type="search" placeholder="搜尋球員 / 歸屬" value="${esc(state.zSearch)}" style="min-width:170px;" />
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="align-left">${state.zPuntCats.size || state.zModel === "minus1" ? "調整#" : "總#"}</th>
                  <th class="align-left">球員</th>
                  <th class="align-left">歸屬 / FA</th>
                  <th>${state.zModel === "minus1" ? "自動排除" : "變動 / 原#"}</th>
                  <th>加權總分</th>
                  ${CATS.map((c) => `<th style="${state.zPuntCats.has(c.key) ? "opacity:0.35;text-decoration:line-through;" : ""}">${c.label}${(state.zWeights[c.key] ?? 1) !== 1 && !state.zPuntCats.has(c.key) ? `<span style="font-size:0.75rem;color:#fbbf24;">×${state.zWeights[c.key]}</span>` : ""}</th>`).join("")}
                </tr>
              </thead>
              <tbody>${rowsHtml || `<tr><td colspan="${5 + CATS.length}" style="text-align:center;color:var(--text-muted);padding:18px;">目前篩選條件下無符合球員。</td></tr>`}</tbody>
            </table>
          </div>
          ${hasMore ? `
            <div style="display:flex;justify-content:center;gap:10px;margin-top:14px;flex-wrap:wrap;">
              <button class="btn" id="zShowMoreBtn">顯示更多（目前 ${visible.length} / ${filtered.length}）</button>
              <button class="btn" id="zShowAllBtn">顯示全部 ${filtered.length} 人</button>
            </div>` : ""}
        </section>`;
    }

    if (state.analyticsMode === "profile") {
      const team = getTeamById(state.selectedTeamId);
      const sl = safeLuck(team);
      const optionsHtml = teams.map((t) => `<option value="${t.id}" ${t.id === team.id ? "selected" : ""}>#${t.rank} ${esc(t.name)}${rules.isPointsOnly ? `（${(t.pointsFor ?? t.totalPoints ?? 0).toLocaleString()} 分）` : rules.isRoto ? `（${(t.rotoPoints ?? 0).toFixed(1).replace(/\.0$/, "")} 分）` : `（${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}）`}</option>`).join("");
      if (rules.isHighScore) {
        const evalTarget = getHighScoreEvalTarget();
        const sol = solveHighScoreLineup(team.roster || [], rules.starterPositionList, evalTarget, rules);
        const slotRows = sol.assignments.map((a) => {
          const isWeak = sol.weakestSlot && a.origIdx === sol.weakestSlot.origIdx;
          const p = a.assigned;
          return `
            <tr>
              <td class="align-left"><span class="pill ${isWeak ? "pill-red" : "pill-blue"}">${esc(a.slotLabel)}</span>${isWeak ? ` <span class="muted-xs" style="color:#fda4af;">短板</span>` : ""}</td>
              <td class="align-left">${p ? `<div class="player-cell">${playerAvatar(p.player, p.nbaTeam, "sm")}<div><div style="font-weight:700;">${playerNameLink(p.player, p.yahooId)}</div><div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)}${p.status ? ` · ${esc(p.status)}` : ""}</div></div></div>` : `<span class="text-muted">（無合適人選）</span>`}</td>
              <td class="num">${a.profile.muEff != null ? a.profile.muEff.toFixed(1) : "—"}</td>
              <td class="num">${a.profile.sigma != null ? `±${a.profile.sigma.toFixed(1)}` : "—"}</td>
              <td class="num">${a.profile.games.toFixed(1)} 場</td>
              <td class="num"><strong style="color:#fbbf24;">${a.peak.toFixed(1)}</strong></td>
              <td class="num"><span class="pill ${a.profile.boomProb >= 0.5 ? "pill-green" : a.profile.boomProb >= 0.25 ? "pill-amber" : "pill-slate"}">${Math.round(a.profile.boomProb * 100)}%</span></td>
            </tr>`;
        }).join("");
        const benchRows = sol.benchPlayers.slice(0, 8).map((bp) => {
          const isUp = sol.benchUpgrades.some((u) => u.player.player === bp.player.player);
          return `<tr><td class="align-left">${esc(bp.player.slot)}</td><td class="align-left">${esc(bp.player.player)} <span class="muted-xs">(${esc(bp.player.nbaTeam)} · ${esc(bp.player.positions)})</span>${isUp ? ` <span class="pill pill-green">可拉高短板</span>` : ""}</td><td class="num">${bp.profile.muEff != null ? bp.profile.muEff.toFixed(1) : "—"}</td><td class="num">${bp.profile.games.toFixed(1)}</td><td class="num">${bp.peak.toFixed(1)}</td></tr>`;
        }).join("");
        return `
          ${modeBar}
          <section class="panel">
            <div class="team-picker-bar mb-4">
              <label for="profileTeamSelect" style="font-size:0.84rem;font-weight:700;color:var(--text-muted);">分析球隊：</label>
              <select id="profileTeamSelect" class="select-control">${optionsHtml}</select>
              <label class="remember-label"><input type="checkbox" id="rememberTeamChk" ${state.rememberTeam ? "checked" : ""} /> 僅於本機瀏覽器記住視角</label>
              <span class="pill pill-amber">PF 實力 #${sl.truePowerRank}</span>
            </div>
            <div class="hs-danger-strip" role="alert" style="margin-bottom:12px;">🚨 <strong>撤下歸零警示</strong>：已出賽並創下當週高分的先發切勿移至板凳或釋出，否則該場高分將永久作廢。</div>
            <div class="hs-hero-metrics" style="margin-bottom:14px;">
              <div class="hs-metric-card"><div class="hs-metric-lbl">最適 ${rules.starterSlots} 先發總 Peak</div><div class="hs-metric-val">${sol.totalPeak.toFixed(1)}</div><div class="muted-xs">對標基準 ${rules.starterSlots * 50}+（${evalTarget === "standard" ? "標準整週 3.5 場" : "本週剩餘場次"}）</div></div>
              <div class="hs-metric-card"><div class="hs-metric-lbl">均地板總和 / 90% 天花板</div><div class="hs-metric-val" style="font-size:1.15rem;">${sol.totalFloor.toFixed(1)} / ${sol.totalCeil90.toFixed(1)}</div><div class="muted-xs">破 ${sol.boomThreshold}+ 潛力 ${sol.boomCount} 人</div></div>
              <div class="hs-metric-card"><div class="hs-metric-lbl">板凳可升級警示</div><div class="hs-metric-val" style="color:${sol.benchUpgrades.length ? "#34d399" : "#94a3b8"};">${sol.benchUpgrades.length} 人</div><div class="muted-xs">統計模型估算（非逐場紀錄）</div></div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th class="align-left">先發席位</th><th class="align-left">最佳指派球員</th><th>HS 場均 μ</th><th>波動 σ</th><th>場次 k</th><th>Peak(k)</th><th>≥${sol.boomThreshold} 機率</th></tr></thead>
                <tbody>${slotRows}</tbody>
              </table>
            </div>
          </section>
          <section class="panel" style="margin-top:16px;">
            <h3 class="section-title" style="margin-bottom:10px;">🪑 板凳儲備與替補爆發潛力</h3>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th class="align-left">原格位</th><th class="align-left">球員</th><th>HS 場均 μ</th><th>場次 k</th><th>Peak(k)</th></tr></thead>
                <tbody>${benchRows || `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:14px;">目前無可用板凳球員。</td></tr>`}</tbody>
              </table>
            </div>
          </section>`;
      }
      if (rules.isPoints) {
        const active = (team.roster || []).filter((p) => !isIlSlot(p.slot) && !isNaSlot(p.slot) && p.slot !== "BN");
        const bench = (team.roster || []).filter((p) => p.slot === "BN");
        const starterFpts = active.reduce((s, p) => s + (calcPlayerFpts(p.avg, rules.pointWeights) || 0), 0);
        const benchFpts = bench.reduce((s, p) => s + (calcPlayerFpts(p.avg, rules.pointWeights) || 0), 0);
        const rosterRows = [...(team.roster || [])]
          .map((p) => ({ p, fp: calcPlayerFpts(p.avg, rules.pointWeights) }))
          .sort((a, b) => (b.fp ?? -1) - (a.fp ?? -1))
          .map(({ p, fp }) => `<tr><td class="align-left">${esc(p.slot)}</td><td class="align-left">${playerNameLink(p.player, p.yahooId)} <span class="muted-xs">(${esc(p.nbaTeam)} · ${esc(p.positions)}${p.status ? ` · ${esc(p.status)}` : ""})</span></td><td class="num"><strong style="color:#fbbf24;">${fp != null ? fp.toFixed(1) : "—"}</strong></td><td class="num">${fmtAvg(p.avg?.pts)}</td><td class="num">${fmtAvg(p.avg?.reb)}</td><td class="num">${fmtAvg(p.avg?.ast)}</td><td class="num">${fmtAvg(p.avg?.st)}</td><td class="num">${fmtAvg(p.avg?.blk)}</td><td class="num">${fmtAvg(p.avg?.to)}</td></tr>`).join("");
        return `
          ${modeBar}
          <section class="panel">
            <div class="team-picker-bar mb-4">
              <label for="profileTeamSelect" style="font-size:0.84rem;font-weight:700;color:var(--text-muted);">分析球隊：</label>
              <select id="profileTeamSelect" class="select-control">${optionsHtml}</select>
              <label class="remember-label"><input type="checkbox" id="rememberTeamChk" ${state.rememberTeam ? "checked" : ""} /> 僅於本機瀏覽器記住視角</label>
              <span class="pill pill-blue">PF 實力 #${sl.truePowerRank}</span>
            </div>
            <div class="hs-hero-metrics" style="margin-bottom:14px;">
              <div class="hs-metric-card"><div class="hs-metric-lbl">賽季累積總積分 PF</div><div class="hs-metric-val">${(team.pointsFor ?? team.totalPoints ?? 0).toLocaleString()}</div><div class="muted-xs">${rules.isPointsOnly ? "季賽總分制" : `失分 PA ${(team.pointsAgainst ?? 0).toLocaleString()}`}</div></div>
              <div class="hs-metric-card"><div class="hs-metric-lbl">現役先發場均 FPTS 總和</div><div class="hs-metric-val">${starterFpts.toFixed(1)}</div><div class="muted-xs">共 ${active.length} 名先發格球員</div></div>
              <div class="hs-metric-card"><div class="hs-metric-lbl">板凳輪替場均 FPTS 總和</div><div class="hs-metric-val">${benchFpts.toFixed(1)}</div><div class="muted-xs">共 ${bench.length} 名板凳球員</div></div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th class="align-left">格位</th><th class="align-left">球員</th><th>FPTS/G</th><th>PTS</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>TO</th></tr></thead>
                <tbody>${rosterRows || `<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:16px;">目前尚無球員資料。</td></tr>`}</tbody>
              </table>
            </div>
          </section>`;
      }
      const sim = analytics.allPlay[team.id];
      const rotoInfo = rules.isRoto ? computeRotoMatrix(teams) : null;
      const rotoTotalFor = (t) => (t.rotoPoints != null ? t.rotoPoints : (rotoInfo?.teamTotals.get(t.id) || 0));

      const catItems = CATS.map((cat) => {
        const info = analytics.catStats[cat.key];
        const rank = info.rankMap[team.id];
        const rawZ = ((exactStatValue(cat, team.stats) ?? 0) - info.mean) / info.std;
        const z = cat.lowerBetter ? -rawZ : rawZ;
        const rPts = rotoInfo ? (rotoInfo.catRanks[cat.key]?.ptsById?.[team.id] ?? 0) : null;
        return { cat, rank, z, val: team.stats[cat.key], rec: team.catRecords?.[cat.key], rPts };
      });
      const strongCats = [...catItems].sort((a, b) => a.rank - b.rank).slice(0, 3);
      const weakCats = [...catItems].sort((a, b) => b.rank - a.rank).slice(0, 2);

      const cardsHtml = catItems.map(({ cat, rank, z, val, rec, rPts }) => {
        const lowCutoff = Math.max(3, rules.numTeams - 3);
        const tier = rank <= 3 ? "tier-high" : rank > lowCutoff ? "tier-low" : "";
        const rankPill = rank <= 3 ? "pill-green" : rank > lowCutoff ? "pill-red" : "pill-slate";
        const extra = cat.key === "fgPct" ? ` (${team.stats.fgm}/${team.stats.fga})` : cat.key === "ftPct" ? ` (${team.stats.ftm}/${team.stats.fta})` : "";
        const footLeft = rules.isRoto
          ? `Roto ${(rPts ?? 0).toFixed(1).replace(/\.0$/, "")} 分`
          : `H2H ${esc(rec || "—")}`;
        return `
          <div class="cat-stat-card ${tier}">
            <div class="cat-stat-top">
              <span class="cat-stat-name">${cat.label}${cat.lowerBetter ? " ↓" : ""}</span>
              <span class="pill ${rankPill}">#${rank}</span>
            </div>
            <div class="cat-stat-val">${cat.format(val)}<span style="font-size:0.75rem;color:var(--text-dim);font-weight:500;">${extra}</span></div>
            <div class="cat-stat-foot">
              <span>${footLeft}</span>
              <span>Z ${z >= 0 ? "+" : ""}${z.toFixed(2)}</span>
            </div>
          </div>`;
      }).join("");

      const weeklyMini = (team.weeklyHistory || []).map((hw) => {
        const opp = getTeamById(hw.oppId);
        const cls = hw.w > hw.l ? "pill-green" : hw.w < hw.l ? "pill-red" : "pill-slate";
        return `<div style="background:rgba(15,23,42,0.75);border:1px solid var(--border);border-radius:9px;padding:7px 9px;min-width:105px;">
          <div style="display:flex;justify-content:space-between;font-size:0.75rem;color:var(--text-muted);margin-bottom:3px;"><span>W${hw.week}</span><span>#${hw.rank}</span></div>
          <div><span class="pill ${cls}">${hw.w}-${hw.l}${hw.t ? `-${hw.t}` : ""}</span></div>
          <div style="font-size:0.75rem;color:var(--text-dim);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">vs ${esc(opp.name)}</div>
          <div style="font-size:0.75rem;color:#7dd3fc;font-family:var(--font-num);">期 ${hw.expW.toFixed(1)} 勝</div>
        </div>`;
      }).join("");

      const simRowsHtml = sim.vs.map(({ opp, mw, ml, mt, details }) => {
        const outcomeClass = mw > ml ? "pill-green" : mw < ml ? "pill-red" : "pill-slate";
        const dots = details.map((d) => `<span class="sim-dot ${d.res}" title="${d.cat.label}: ${d.res.toUpperCase()}">${d.cat.short}</span>`).join("");
        return `
          <tr>
            <td class="align-left">
              <div class="team-cell">
                ${avatarImg(opp)}
                <button class="team-name-btn" data-compare-pair="${team.id},${opp.id}">#${opp.rank} ${esc(opp.name)}</button>
              </div>
            </td>
            <td class="num"><span class="pill ${outcomeClass}">${mw}-${ml}-${mt}</span></td>
            <td class="align-left"><div class="sim-dots">${dots}</div></td>
          </tr>`;
      }).join("");

      return `
        ${modeBar}
        <section class="panel">
          <div class="team-picker-bar mb-4">
            <label for="profileTeamSelect" style="font-size:0.84rem;font-weight:700;color:var(--text-muted);">分析球隊：</label>
            <select id="profileTeamSelect" class="select-control">${optionsHtml}</select>
            <label class="remember-label">
              <input type="checkbox" id="rememberTeamChk" ${state.rememberTeam ? "checked" : ""} />
              僅於本機瀏覽器記住視角
            </label>
            ${rules.isRoto
              ? `<span class="pill pill-amber">🏆 Roto 總積分 ${rotoTotalFor(team).toFixed(1).replace(/\.0$/, "")} 分</span>`
              : `<span class="pill pill-blue">${sl.isSeasonApprox ? "賽季" : "週別"}真實實力 #${sl.truePowerRank}（運氣 ${sl.luckDelta >= 0 ? "+" : ""}${sl.luckDelta.toFixed(1)}）</span>
                 <span class="pill pill-slate">近期 ${esc(safeRecent3(team).record)}</span>`}
          </div>

          <div class="analytics-hero-grid">
            <div class="radar-wrap">
              ${buildRadarSvg(team, analytics)}
              <div class="radar-legend">
                <span class="text-blue">● ${esc(team.name)}</span>
                <span>--- 聯盟中位線</span>
              </div>
              ${buildRadarTableFallback(team, analytics)}
            </div>
            <div>
              <div class="cat-cards-grid">${cardsHtml}</div>
              ${rules.isRoto
                ? (() => {
                    const chaseList = CATS.map((c) => {
                      const sorted = rotoInfo.catRanks[c.key]?.sorted || [];
                      const idx = sorted.findIndex((x) => x.id === team.id);
                      const cur = idx >= 0 ? sorted[idx] : null;
                      const above = idx > 0 ? sorted[idx - 1] : null;
                      const below = idx >= 0 && idx < sorted.length - 1 ? sorted[idx + 1] : null;
                      const gapUp = (above && cur && above.val != null && cur.val != null) ? Math.abs(above.val - cur.val) : null;
                      const gapDown = (below && cur && below.val != null && cur.val != null) ? Math.abs(cur.val - below.val) : null;
                      const fmtGap = (g) => g == null ? "—" : (c.key.endsWith("Pct") ? g.toFixed(3) : Number(g).toFixed(1).replace(/\.0$/, ""));
                      return { c, idx, rPts: rotoInfo.catRanks[c.key]?.ptsById?.[team.id] ?? 0, val: cur?.val ?? null, gapUp, gapDown, fmtGap, norm: gapUp != null ? gapUp / (analytics.catStats[c.key]?.std || 1) : 99 };
                    });
                    const topChase = [...chaseList].filter((x) => x.gapUp != null).sort((a, b) => a.norm - b.norm).slice(0, 3);
                    return `<div class="diagnosis-box">
                      <div><strong>🟢 核心強項：</strong>${strongCats.map((c) => `${c.cat.label}（#${c.rank}｜${(c.rPts ?? 0).toFixed(1).replace(/\.0$/, "")}分）`).join("、")}</div>
                      <div><strong>🔴 弱項／追分空間：</strong>${weakCats.map((c) => `${c.cat.label}（#${c.rank}｜${(c.rPts ?? 0).toFixed(1).replace(/\.0$/, "")}分）`).join("、")}</div>
                      <div><strong>🎯 最接近追分（+1 分）：</strong>${topChase.length ? topChase.map((x) => `${x.c.label} 差 ${x.fmtGap(x.gapUp)}`).join("、") : "多項已居第一"}</div>
                    </div>`;
                  })()
                : `<div class="diagnosis-box">
                    <div><strong>🟢 核心強項：</strong>${strongCats.map((c) => `${c.cat.label}（#${c.rank}｜H2H ${c.rec}）`).join("、")}</div>
                    <div><strong>🔴 弱項／Punt 候選：</strong>${weakCats.map((c) => `${c.cat.label}（#${c.rank}｜H2H ${c.rec}）`).join("、")}</div>
                    <div><strong>📈 賽程運氣解讀：</strong>實際拿 <strong>${sl.actualWins.toFixed(1)}</strong> 勝 vs 週別 All-Play 期望 <strong>${sl.expectedWins.toFixed(1)}</strong> 勝（運氣 <strong>${sl.luckDelta >= 0 ? "+" : ""}${sl.luckDelta.toFixed(2)}</strong>）。</div>
                  </div>`}
            </div>
          </div>

          ${!rules.isRoto && (team.weeklyHistory || []).length > 0 ? `
          <div style="margin-top:6px;">
            <div style="font-size:0.8rem;font-weight:700;color:var(--text-muted);margin-bottom:8px;">Week 1～Week ${state.data.meta.completedWeeks || (team.weeklyHistory || []).length} 逐週戰績與單週期望勝場</div>
            <div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;">${weeklyMini}</div>
          </div>` : ""}
        </section>

        ${rules.isRoto
          ? `<section class="panel">
              <div class="section-head">
                <div>
                  <h3 class="section-title">🎯 Roto 各比項追分距離表（${esc(team.name)}）</h3>
                  <p class="section-sub">顯示每個比項距離前一名（+1 分）與後一名（-1 分）的實際差距。</p>
                </div>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th class="align-left">比項</th><th>目前值</th><th>名次</th><th>Roto 分</th><th>追前一名 (+1)</th><th>領先後一名 (-1)</th></tr></thead>
                  <tbody>
                    ${CATS.map((c) => {
                      const sorted = rotoInfo.catRanks[c.key]?.sorted || [];
                      const idx = sorted.findIndex((x) => x.id === team.id);
                      const cur = idx >= 0 ? sorted[idx] : null;
                      const above = idx > 0 ? sorted[idx - 1] : null;
                      const below = idx >= 0 && idx < sorted.length - 1 ? sorted[idx + 1] : null;
                      const fmtGap = (g) => g == null ? "—" : (c.key.endsWith("Pct") ? g.toFixed(3) : Number(g).toFixed(1).replace(/\.0$/, ""));
                      const gUp = (above && cur && above.val != null && cur.val != null) ? fmtGap(Math.abs(above.val - cur.val)) : "🥇 已居第一";
                      const gDn = (below && cur && below.val != null && cur.val != null) ? fmtGap(Math.abs(cur.val - below.val)) : "⚠️ 墊底無緩衝";
                      return `<tr>
                        <td class="align-left"><strong>${c.label}${c.lowerBetter ? " ↓" : ""}</strong></td>
                        <td class="num">${cur?.val != null ? esc(c.format(cur.val)) : "—"}</td>
                        <td class="num">#${idx >= 0 ? idx + 1 : "—"}</td>
                        <td class="num"><strong>${(rotoInfo.catRanks[c.key]?.ptsById?.[team.id] ?? 0).toFixed(1).replace(/\.0$/, "")}</strong></td>
                        <td class="num">${gUp}</td>
                        <td class="num">${gDn}</td>
                      </tr>`;
                    }).join("")}
                  </tbody>
                </table>
              </div>
            </section>`
          : `<section class="panel">
              <div class="section-head">
                <div>
                  <h3 class="section-title">全聯盟逐隊模擬（All-Play 1v${Math.max(1, rules.numTeams - 1)}）（${esc(team.name)} vs 其他 ${Math.max(1, rules.numTeams - 1)} 隊）</h3>
                  <p class="section-sub">總模擬戰績 ${sim.w}-${sim.l}-${sim.tie}（${(sim.pct * 100).toFixed(1)}%）；點選對手隊名可進 1v1 比較。</p>
                </div>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th class="align-left">對手</th><th>模擬比分</th><th class="align-left">${rules.catLabel} 勝負分布</th></tr></thead>
                  <tbody>${simRowsHtml}</tbody>
                </table>
              </div>
            </section>`}
      `;
    }

    if (state.analyticsMode === "h2h") {
      const teamA = getTeamById(state.h2hTeamAId);
      const teamB = getTeamById(state.h2hTeamBId);
      const optA = teams.map((t) => `<option value="${t.id}" ${t.id === teamA.id ? "selected" : ""}>#${t.rank} ${esc(t.name)}</option>`).join("");
      const optB = teams.map((t) => `<option value="${t.id}" ${t.id === teamB.id ? "selected" : ""}>#${t.rank} ${esc(t.name)}</option>`).join("");
      if (rules.isHighScore) {
        const evalTarget = getHighScoreEvalTarget();
        const solA = solveHighScoreLineup(teamA.roster || [], rules.starterPositionList, evalTarget, rules);
        const solB = solveHighScoreLineup(teamB.roster || [], rules.starterPositionList, evalTarget, rules);
        const diff = Number((solA.totalPeak - solB.totalPeak).toFixed(1));
        const slotCompRows = solA.assignments.map((a, idx) => {
          const b = solB.assignments[idx];
          const winA = a.peak > (b?.peak || 0) + 0.1;
          const winB = (b?.peak || 0) > a.peak + 0.1;
          return `
            <tr>
              <td class="align-left"><span class="pill pill-slate">${esc(a.slotLabel)}</span></td>
              <td class="align-left">${a.assigned ? esc(a.assigned.player) : "—"} <span class="muted-xs">${a.profile.games.toFixed(1)}G</span></td>
              <td class="num"><strong style="color:${winA ? "#34d399" : "#e2e8f0"};">${a.peak.toFixed(1)}</strong></td>
              <td class="num"><strong style="color:${winB ? "#fbbf24" : "#e2e8f0"};">${(b?.peak || 0).toFixed(1)}</strong></td>
              <td class="align-left">${b?.assigned ? esc(b.assigned.player) : "—"} <span class="muted-xs">${(b?.profile.games || 0).toFixed(1)}G</span></td>
            </tr>`;
        }).join("");
        return `
          ${modeBar}
          <section class="panel">
            <div class="h2h-pickers">
              <select id="h2hSelectA" class="select-control">${optA}</select>
              <button class="btn" id="h2hSwapBtn">⇄ VS</button>
              <select id="h2hSelectB" class="select-control">${optB}</select>
            </div>
            <div class="h2h-score-banner">
              <div class="team-cell">${avatarImg(teamA, "team-avatar-lg")}<div><div style="font-weight:800;color:#7dd3fc;">${esc(teamA.name)}</div><div class="muted-xs">總抽獎 ${solA.totalDraws.toFixed(1)} 場｜≥${solA.boomThreshold} 潛力 ${solA.boomCount} 人</div></div></div>
              <div style="text-align:center;"><div style="font-family:var(--font-num);font-size:1.55rem;font-weight:700;"><span class="text-blue">${solA.totalPeak.toFixed(1)}</span> - <span class="text-accent">${solB.totalPeak.toFixed(1)}</span></div><div class="muted-xs">預估週高分差 ${diff >= 0 ? "+" : ""}${diff.toFixed(1)}（統計模型估算）</div></div>
              <div class="team-cell" style="flex-direction:row-reverse;text-align:right;">${avatarImg(teamB, "team-avatar-lg")}<div><div style="font-weight:800;color:#fcd34d;">${esc(teamB.name)}</div><div class="muted-xs">總抽獎 ${solB.totalDraws.toFixed(1)} 場｜≥${solB.boomThreshold} 潛力 ${solB.boomCount} 人</div></div></div>
            </div>
            <div class="table-wrap" style="margin-top:14px;">
              <table class="data-table">
                <thead><tr><th class="align-left">席位</th><th class="align-left">${esc(teamA.name)}</th><th>Peak(k)</th><th>Peak(k)</th><th class="align-left">${esc(teamB.name)}</th></tr></thead>
                <tbody>${slotCompRows}</tbody>
              </table>
            </div>
          </section>`;
      }
      if (rules.isPoints) {
        const calcTeamSum = (t) => {
          const active = (t.roster || []).filter((p) => !isIlSlot(p.slot) && !isNaSlot(p.slot) && p.slot !== "BN");
          const sum = active.reduce((s, p) => s + (calcPlayerFpts(p.avg, rules.pointWeights) || 0), 0);
          const tops = [...active].map((p) => ({ p, fp: calcPlayerFpts(p.avg, rules.pointWeights) || 0 })).sort((x, y) => y.fp - x.fp).slice(0, 5);
          return { sum, tops };
        };
        const aInf = calcTeamSum(teamA);
        const bInf = calcTeamSum(teamB);
        const diff = aInf.sum - bInf.sum;
        const topRows = Array.from({ length: 5 }, (_, i) => {
          const ta = aInf.tops[i];
          const tb = bInf.tops[i];
          return `<tr><td class="align-left">#${i + 1}</td><td class="align-left">${ta ? esc(ta.p.player) : "—"}</td><td class="num">${ta ? ta.fp.toFixed(1) : "—"}</td><td class="num">${tb ? tb.fp.toFixed(1) : "—"}</td><td class="align-left">${tb ? esc(tb.p.player) : "—"}</td></tr>`;
        }).join("");
        return `
          ${modeBar}
          <section class="panel">
            <div class="h2h-pickers">
              <select id="h2hSelectA" class="select-control">${optA}</select>
              <button class="btn" id="h2hSwapBtn">⇄ VS</button>
              <select id="h2hSelectB" class="select-control">${optB}</select>
            </div>
            <div class="h2h-score-banner">
              <div class="team-cell">${avatarImg(teamA, "team-avatar-lg")}<div><div style="font-weight:800;color:#7dd3fc;">${esc(teamA.name)}</div><div class="muted-xs">PF ${(teamA.pointsFor ?? teamA.totalPoints ?? 0).toLocaleString()}</div></div></div>
              <div style="text-align:center;"><div style="font-family:var(--font-num);font-size:1.55rem;font-weight:700;"><span class="text-blue">${aInf.sum.toFixed(1)}</span> - <span class="text-accent">${bInf.sum.toFixed(1)}</span></div><div class="muted-xs">先發單日場均 FPTS/G 差 ${diff >= 0 ? "+" : ""}${diff.toFixed(1)}</div></div>
              <div class="team-cell" style="flex-direction:row-reverse;text-align:right;">${avatarImg(teamB, "team-avatar-lg")}<div><div style="font-weight:800;color:#fcd34d;">${esc(teamB.name)}</div><div class="muted-xs">PF ${(teamB.pointsFor ?? teamB.totalPoints ?? 0).toLocaleString()}</div></div></div>
            </div>
            <div class="table-wrap" style="margin-top:14px;">
              <table class="data-table">
                <thead><tr><th class="align-left">核心</th><th class="align-left">${esc(teamA.name)}</th><th>FPTS/G</th><th>FPTS/G</th><th class="align-left">${esc(teamB.name)}</th></tr></thead>
                <tbody>${topRows}</tbody>
              </table>
            </div>
          </section>`;
      }

      let wA = 0, wB = 0, ties = 0;
      const rows = CATS.map((cat) => {
        const punted = state.puntedCats.has(cat.key);
        const cmp = compareStatObjects(cat, teamA.stats, teamB.stats);
        if (!punted) { if (cmp > 0) wA++; else if (cmp < 0) wB++; else ties++; }
        const rankA = analytics.catStats[cat.key].rankMap[teamA.id];
        const rankB = analytics.catStats[cat.key].rankMap[teamB.id];
        return `
          <div class="h2h-row ${punted ? "punted-row" : ""}">
            <div class="h2h-side left">
              <span class="muted-xs">#${rankA} · ${esc(teamA.catRecords[cat.key])}</span>
              <span class="h2h-val ${cmp > 0 ? "win-a" : ""}">${cat.format(teamA.stats[cat.key])}</span>
            </div>
            <div class="h2h-cat-center">${cat.label}${cat.lowerBetter ? " ↓" : ""}</div>
            <div class="h2h-side">
              <span class="h2h-val ${cmp < 0 ? "win-b" : ""}">${cat.format(teamB.stats[cat.key])}</span>
              <span class="muted-xs">#${rankB} · ${esc(teamB.catRecords[cat.key])}</span>
            </div>
          </div>`;
      }).join("");

      const puntChips = CATS.map((cat) => `<button class="punt-chip ${state.puntedCats.has(cat.key) ? "punted" : ""}" data-punt-cat="${cat.key}">${cat.label}</button>`).join("");

      return `
        ${modeBar}
        <section class="panel">
          <div class="h2h-pickers">
            <select id="h2hSelectA" class="select-control">${optA}</select>
            <button class="btn" id="h2hSwapBtn">⇄ VS</button>
            <select id="h2hSelectB" class="select-control">${optB}</select>
          </div>
          <div class="h2h-score-banner">
            <div class="team-cell">
              ${avatarImg(teamA, "team-avatar-lg")}
              <div>
                <div style="font-weight:800;color:#7dd3fc;">${esc(teamA.name)}</div>
                <div class="muted-xs">#${teamA.rank}｜實力 #${teamA.scheduleLuck.truePowerRank}｜傷兵 ${injurySummary(teamA).out} O${injurySummary(teamA).q ? ` · ${injurySummary(teamA).q} Q` : ""}</div>
              </div>
            </div>
            <div style="text-align:center;">
              <div style="font-family:var(--font-num);font-size:1.7rem;font-weight:700;">
                <span class="text-blue">${wA}</span> - <span class="text-accent">${wB}</span>${ties ? ` - ${ties}` : ""}
              </div>
              <div class="muted-xs">季累積 ${rules.catLabel} 模擬${state.puntedCats.size ? `（已 Punt ${state.puntedCats.size} 項）` : ""}</div>
            </div>
            <div class="team-cell" style="flex-direction:row-reverse;text-align:right;">
              ${avatarImg(teamB, "team-avatar-lg")}
              <div>
                <div style="font-weight:800;color:#fcd34d;">${esc(teamB.name)}</div>
                <div class="muted-xs">#${teamB.rank}｜實力 #${teamB.scheduleLuck.truePowerRank}｜傷兵 ${injurySummary(teamB).out} O${injurySummary(teamB).q ? ` · ${injurySummary(teamB).q} Q` : ""}</div>
              </div>
            </div>
          </div>
          <div class="punt-bar">
            <span style="font-size:0.77rem;color:var(--text-muted);font-weight:700;">模擬 Punt（點選排除）：</span>
            ${puntChips}
            ${state.puntedCats.size ? `<button class="btn btn-xs" id="clearPuntBtn">重設</button>` : ""}
          </div>
          <div class="analytics-hero-grid mb-0">
            <div class="radar-wrap">
              ${buildRadarSvg(teamA, analytics, teamB)}
              <div class="radar-legend">
                <span class="text-blue">● ${esc(teamA.name)}</span>
                <span class="text-accent">◆ ${esc(teamB.name)}</span>
              </div>
              ${buildRadarTableFallback(teamA, analytics, teamB)}
            </div>
            <div>${rows}</div>
          </div>
        </section>
      `;
    }

    // Heatmap
    if (rules.isHighScore) {
      const evalTarget = getHighScoreEvalTarget();
      const rowsHs = teams.map((t) => {
        const sol = solveHighScoreLineup(t.roster || [], rules.starterPositionList, evalTarget, rules);
        return { team: t, sol };
      }).sort((a, b) => b.sol.totalPeak - a.sol.totalPeak);
      const tbody = rowsHs.map(({ team: t, sol }, idx) => `
        <tr>
          <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : idx < rules.playoffTeams ? "playoff" : ""}">${idx + 1}</span></td>
          <td class="align-left"><div class="team-cell">${avatarImg(t)}<button class="team-name-btn" data-inspect-team="${t.id}">${esc(t.name)}</button></div></td>
          <td class="num"><strong style="color:#fbbf24;">${sol.totalPeak.toFixed(1)}</strong></td>
          <td class="num">${sol.totalFloor.toFixed(1)}</td>
          <td class="num">${sol.totalCeil90.toFixed(1)}</td>
          <td class="num">${sol.totalDraws.toFixed(1)} 場</td>
          <td class="num"><span class="pill ${sol.boomCount >= 3 ? "pill-green" : "pill-amber"}">${sol.boomCount} 人</span></td>
          <td class="num">${t.pointsFor != null ? t.pointsFor.toLocaleString() : "—"}</td>
        </tr>`).join("");
      return `
        ${modeBar}
        <section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">🏆 全聯盟 High Score 爆發力總表（${rules.numTeams} 隊）</h3>
              <p class="section-sub">依各隊最適 ${rules.starterSlots} 先發「預估週高分 Peak(k)」排序（${evalTarget === "standard" ? "標準整週 3.5 場" : "本週剩餘場次"}；統計模型估算）。</p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th class="align-left">#</th><th class="align-left">球隊</th><th>最適 Peak</th><th>均地板和</th><th>90% 天花板</th><th>抽獎場次</th><th>≥${rowsHs[0]?.sol.boomThreshold || 50} 人數</th><th>季 PF</th></tr></thead>
              <tbody>${tbody}</tbody>
            </table>
          </div>
        </section>`;
    }
    if (rules.isPoints) {
      const rowsPts = teams.map((t) => {
        const active = (t.roster || []).filter((p) => !isIlSlot(p.slot) && !isNaSlot(p.slot) && p.slot !== "BN");
        const bench = (t.roster || []).filter((p) => p.slot === "BN");
        const startFp = active.reduce((s, p) => s + (calcPlayerFpts(p.avg, rules.pointWeights) || 0), 0);
        const benchFp = bench.reduce((s, p) => s + (calcPlayerFpts(p.avg, rules.pointWeights) || 0), 0);
        const pf = Number(t.pointsFor ?? t.totalPoints ?? 0);
        return { team: t, startFp, benchFp, pf, sl: safeLuck(t) };
      }).sort((a, b) => (b.pf - a.pf) || (b.startFp - a.startFp));
      const tbody = rowsPts.map(({ team: t, startFp, benchFp, pf, sl }, idx) => `
        <tr>
          <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
          <td class="align-left"><div class="team-cell">${avatarImg(t)}<button class="team-name-btn" data-inspect-team="${t.id}">${esc(t.name)}</button></div></td>
          <td class="num"><strong style="color:#fbbf24;">${pf.toLocaleString()}</strong></td>
          <td class="num">${startFp.toFixed(1)}</td>
          <td class="num">${benchFp.toFixed(1)}</td>
          <td class="num">#${sl.truePowerRank}</td>
          <td class="num">${t.moves ?? 0}</td>
        </tr>`).join("");
      return `
        ${modeBar}
        <section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">🏆 全聯盟積分戰力總表（${rules.numTeams} 隊）</h3>
              <p class="section-sub">比較各隊賽季總積分 PF、現役先發與板凳場均 FPTS/G 深度及 PF 實力排名。</p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th class="align-left">#</th><th class="align-left">球隊</th><th>總積分 PF</th><th>先發 FPTS/G</th><th>板凳 FPTS/G</th><th>實力 #</th><th>異動</th></tr></thead>
              <tbody>${tbody}</tbody>
            </table>
          </div>
        </section>`;
    }
    const effHMode = rules.isRoto ? "totals" : state.heatmapMode;
    const sortedTeams = [...teams].sort((a, b) => {
      const { col, dir } = state.heatmapSort;
      const mult = dir === "asc" ? 1 : -1;
      if (col === "rank") return (a.rank - b.rank) * mult;
      const cat = CATS.find((c) => c.key === col);
      if (cat) {
        if (effHMode === "records") return (parseRecord(a.catRecords[col]).pct - parseRecord(b.catRecords[col]).pct) * mult;
        return -compareStatObjects(cat, a.stats, b.stats) * mult;
      }
      return 0;
    });
    const heatClass = (rank) => { const pct = (rank - 1) / Math.max(1, rules.numTeams - 1); return pct <= 0.15 ? "heat-1" : pct <= 0.35 ? "heat-2" : pct <= 0.65 ? "heat-3" : pct <= 0.85 ? "heat-4" : "heat-5"; };
    const hArrow = (col) => (state.heatmapSort.col === col ? (state.heatmapSort.dir === "asc" ? " ▲" : " ▼") : "");
    const headerCols = CATS.map((cat) => `<th class="sortable ${state.heatmapSort.col === cat.key ? "sorted" : ""}" data-hsort="${cat.key}">${cat.label}${cat.lowerBetter ? "↓" : ""}${hArrow(cat.key)}</th>`).join("");
    const bodyRows = sortedTeams.map((t) => {
      const cells = CATS.map((cat) => {
        if (effHMode === "records") {
          const r = parseRecord(t.catRecords?.[cat.key] || "0-0-0");
          const cls = r.pct >= 0.75 ? "heat-1" : r.pct >= 0.6 ? "heat-2" : r.pct >= 0.4 ? "heat-3" : r.pct >= 0.25 ? "heat-4" : "heat-5";
          return `<td class="heat-cell ${cls}">${esc(t.catRecords[cat.key])}</td>`;
        }
        const rank = analytics.catStats[cat.key].rankMap[t.id];
        return `<td class="heat-cell ${heatClass(rank)}" title="#${rank}">${cat.format(t.stats[cat.key])}</td>`;
      }).join("");
      const badgeCls = rules.isRoto ? (t.rank <= 3 ? "top3" : "") : (t.rank <= rules.playoffTeams ? "playoff" : "");
      return `<tr><td class="align-left"><div class="team-cell"><span class="rank-badge ${badgeCls}">${t.rank}</span><button class="team-name-btn" data-inspect-team="${t.id}">${esc(t.name)}</button></div></td>${cells}</tr>`;
    }).join("");
    const avgRow = effHMode === "totals"
      ? `<tr style="background:rgba(15,23,42,0.92);font-weight:700;"><td class="align-left text-accent">${rules.numTeams} 隊聯盟平均（命中率加權）</td>${CATS.map((cat) => {
          const m = analytics.catStats[cat.key].weightedMean;
          return `<td class="num" style="color:#cbd5e1;">${(cat.key === "fgPct" || cat.key === "ftPct" || cat.key === "tpPct" || cat.key === "ato") ? cat.format(m) : Math.round(m).toLocaleString()}</td>`;
        }).join("")}</tr>` : "";

    const scouting = buildLeagueScouting(analytics);
    const scoutCardsHtml = scouting.map((s) => `
      <div class="scout-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <div style="display:flex;align-items:center;gap:7px;min-width:0;">
            ${avatarImg(s.team)}
            <button class="team-name-btn" data-inspect-team="${s.team.id}" style="font-size:0.86rem;">#${s.team.rank} ${esc(s.team.name)}</button>
          </div>
          <span style="font-size:0.75rem;color:var(--text-muted);font-family:var(--font-num);">${rules.isRoto ? `${(s.team.rotoPoints ?? 0).toFixed(1).replace(/\.0$/, "")} 分` : `${s.team.wins}-${s.team.losses}-${s.team.ties}`}</span>
        </div>
        <div><span class="pill pill-purple text-xs">${s.archetype}</span></div>
        <div style="font-size:0.75rem;color:#86efac;">
          <strong>🟢 強項：</strong>${s.strengths.length ? s.strengths.slice(0, 4).map((x) => `${x.cat.label}(#${x.rank})`).join("、") : "均衡無極端"}
        </div>
        <div style="font-size:0.75rem;color:#fda4af;">
          <strong>🔴 ${rules.isRoto ? "弱項／追分空間" : "弱項/Punt"}：</strong>${s.weaknesses.length ? s.weaknesses.slice(0, 3).map((x) => `${x.cat.label}(#${x.rank})`).join("、") : "無明顯破口"}
        </div>
      </div>`).join("");

    return `
      ${modeBar}
      <section class="panel">
        <div class="section-head">
          <div>
            <h3 class="section-title">全聯盟 ${rules.numTeams} × ${rules.catCount} 數據熱力矩陣</h3>
            <p class="section-sub">綠＝聯盟前段強項、紅＝後段弱項；點選比項欄位即可排序（TO 越低排越前）。</p>
          </div>
          ${rules.isRoto ? "" : `<div class="segmented" id="heatmapModeSwitch">
            <button class="${effHMode === "totals" ? "active" : ""}" data-hmode="totals">本季累積總計</button>
            <button class="${effHMode === "records" ? "active" : ""}" data-hmode="records">單項 H2H 戰績</button>
          </div>`}
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th class="align-left sortable ${state.heatmapSort.col === "rank" ? "sorted" : ""}" data-hsort="rank">球隊${hArrow("rank")}</th>${headerCols}</tr></thead>
            <tbody>${bodyRows}${avgRow}</tbody>
          </table>
        </div>
      </section>

      <details class="panel sim-collapse">
        <summary>
          <span>🕵️ ${rules.numTeams} 隊強弱與談判方向總覽（Scouting）</span>
          <span class="sim-collapse-hint"></span>
        </summary>
        <div class="sim-collapse-body">
          <p class="section-sub" style="margin-bottom:12px;">自動診斷每隊的天然建隊風格、前 4 強項與後 4 弱項（天然 Punt 方向），方便賽前備戰與談交易找互補對象！</p>
          <div class="scouting-grid">${scoutCardsHtml}</div>
        </div>
      </details>`;
  }

  // ---------- STREAMING OPTIMIZER (4-ADD WEEKLY PLANNER) ----------
  function buildStreamingPlan(team, analytics) {
    const rules = getLeagueRules();
    const sched = state.schedule;
    const isNext = state.streamWeekTarget === "next";
    const grid = sched ? (isNext ? sched.nextWeekGrid : sched.currentWeekGrid) : null;
    const curWk = Number(state.data.meta.currentWeek || 9);
    const targetWkLabel = isNext ? `Week ${curWk + 1}` : `Week ${curWk}`;
    const roster = team.roster || [];

    // 1. IL & Roster Health Check (strictly per Yahoo 15-slot / 2-IL rules)
    const ilPlayers = roster.filter((p) => isIlSlot(p.slot));
    const ilUsed = ilPlayers.length;
    const ilInfo = getFreeIlBreakdown(roster, rules);
    const healthyInIl = ilPlayers.filter((p) => isIlSlotViolation(p));
    const outNotInIl = ilInfo.movable;
    const qNotInIl = ilInfo.qBlocked;

    // 2. Matchup Context & Auto Target Categories
    const matchups = state.data.week9Matchups || [];
    const curMatchup = matchups.find((m) => Number(m.week || curWk) === curWk && (m.teamAId === team.id || m.teamBId === team.id)) || null;
    let oppTeam = null;
    let matchupProj = null;
    let autoTargetCats = [];
    if (!isNext && curMatchup) {
      const isA = curMatchup.teamAId === team.id;
      oppTeam = getTeamById(isA ? curMatchup.teamBId : curMatchup.teamAId);
      matchupProj = projectWeekMatchup(curMatchup);
      if (matchupProj && Array.isArray(matchupProj.flippable)) {
        autoTargetCats = matchupProj.flippable
          .slice(0, 4)
          .map((item) => CATS.find((c) => c.label === item.cat)?.key)
          .filter(Boolean);
      }
    }
    if (!autoTargetCats.length) {
      const scout = buildLeagueScouting(analytics).find((s) => s.team.id === team.id);
      if (scout) {
        // Focus on middle/swing categories ranked #4-#9 (highest ROI to flip)
        const midRk = (rules.numTeams + 1) / 2;
        const swingRanks = CATS
          .map((c) => ({ key: c.key, rk: scout.ranks[c.key] ?? midRk }))
          .sort((a, b) => Math.abs(a.rk - midRk) - Math.abs(b.rk - midRk))
          .slice(0, 3);
        autoTargetCats = swingRanks.map((x) => x.key);
      } else {
        autoTargetCats = ["pts", "tpm", "reb"];
      }
    }
    const targetCatKeys = (state.streamMode === "custom" && state.streamTargetCats.size > 0)
      ? [...state.streamTargetCats]
      : autoTargetCats;
    const targetCatObjs = targetCatKeys.map((k) => CATS.find((c) => c.key === k)).filter(Boolean);

    if (!grid || !Array.isArray(grid.days) || !Array.isArray(grid.teams)) {
      return {
        grid: null, targetWkLabel, isNext, ilUsed, healthyInIl, outNotInIl, qNotInIl,
        oppTeam, curMatchup, matchupProj, targetCatKeys, targetCatObjs, autoTargetCats,
        daySlots: [], dropCandidates: [], recommendations: [], plan: [],
      };
    }

    const schedByNba = new Map(grid.teams.map((x) => [x.team, x]));
    const pg = state.pregame || {};
    const pgStatusByName = new Map((pg.injuries || []).map((x) => [String(x.player || "").toLowerCase(), String(x.status || "")]));
    const gameStateByDateTeam = new Map();
    if (!isNext && pg.slateDateEst && Array.isArray(pg.games)) {
      for (const g of pg.games) {
        if (g.away) gameStateByDateTeam.set(`${pg.slateDateEst}|${g.away}`, g.state || "pre");
        if (g.home) gameStateByDateTeam.set(`${pg.slateDateEst}|${g.home}`, g.state || "pre");
      }
    }

    // 3. 7-Day Starter Slot Congestion (11-Starter Daily Cap)
    // Only apply single-day pregame.injuries Out/Suspend during current week; never leak today's rest into next week!
    const activeRoster = roster.filter((p) => {
      if (isIlSlot(p.slot) || isOutStatus(p.status) || p.status === "NA") return false;
      if (!isNext) {
        const pgSt = pgStatusByName.get(String(p.player || "").toLowerCase()) || "";
        if (/\b(out|ofs|suspend)/i.test(pgSt)) return false;
      }
      return true;
    });

    const daySlots = grid.days.map((d, dIdx) => {
      const inactive = !isNext && Boolean(d.isPast);
      let playingCount = 0;
      if (!inactive) {
        for (const p of activeRoster) {
          const nba = schedByNba.get(p.nbaTeam);
          if (!nba || !nba.days || !nba.days[dIdx]) continue;
          const gState = gameStateByDateTeam.get(`${d.date}|${p.nbaTeam}`);
          if (!isNext && gState === "post") continue;
          playingCount++;
        }
      }
      const skipForTomorrow = rules.isNextDayDeadline && !isNext && ((pg.slateDateEst && d.date === pg.slateDateEst) || Boolean(d.isToday));
      const openSlots = inactive ? 0 : Math.max(0, rules.starterSlots - playingCount);
      return {
        ...d,
        dIdx,
        inactive,
        playingCount,
        openSlots,
        addBlockedToday: skipForTomorrow,
      };
    });

    // 4. Player analytics & recent-form lookups
    const zByName = new Map(((state.playerAnalytics && state.playerAnalytics.zPlayers) || []).map((p) => [String(p.player || "").toLowerCase(), p]));
    const rfByName = (state.recentForm && state.recentForm.byPlayer) || {};

    // 5. Recommended Drop Candidates (strictly protect Keepers, non-OFS Top-80 stars, and >=80% rostered core per discipline rules)
    const dropCandidates = roster
      .filter((p) => !isIlSlot(p.slot))
      .map((p) => {
        const isCantCut = isCantCutPlayer(p);
        const isProtectedKeeper = Boolean(p.isKeeper);
        const isTop80 = p.status !== "OFS" && p.rank != null && p.rank <= 80;
        const isHighRos = p.status !== "OFS" && p.pctRos != null && p.pctRos >= 80;
        const protectedReason = isCantCut
          ? "🔒 Can't Cut 鎖定"
          : isProtectedKeeper
            ? "Keeper 保護"
            : isTop80
              ? "Top 80 核心"
              : isHighRos
                ? "持有率 ≥80%"
                : "";
        const nba = schedByNba.get(p.nbaTeam);
        const remPlayDays = [];
        if (nba && Array.isArray(nba.days)) {
          daySlots.forEach((ds) => {
            if (!ds.inactive && nba.days[ds.dIdx]) {
              const gState = gameStateByDateTeam.get(`${ds.date}|${p.nbaTeam}`);
              if (!(!isNext && gState === "post")) remPlayDays.push(ds.dIdx);
            }
          });
        }
        const remGames = remPlayDays.length;
        const zp = zByName.get(String(p.player || "").toLowerCase());
        const zVal = zp?.zTotal ?? null;
        const rkVal = p.rank ?? 300;
        const dropScore = (isCantCut ? 140 : 0) + (isProtectedKeeper ? 120 : 0) + ((isTop80 || isHighRos) ? 80 : 0)
          + remGames * 1.4
          + (zVal != null ? zVal * 1.2 : -0.5)
          + Math.max(0, (240 - rkVal) / 45);
        return { p, remGames, remPlayDays, zVal, dropScore, protectedReason };
      })
      .sort((a, b) => a.dropScore - b.dropScore);

    const unprotectedDrops = dropCandidates.filter((c) => !c.protectedReason);
    const primaryDrop = unprotectedDrops[0] || null;

    // 6. Candidate FA Pool (exclude Out/INJ/OFS/NA, missing stats, gp<3 micro-samples, & optionally Waivers)
    const allPool = (state.allPlayers && Array.isArray(state.allPlayers.players) && state.allPlayers.players.length)
      ? state.allPlayers.players.filter((p) => p.isAvailable)
      : (state.data.faPool?.players || []).map((p) => ({ ...p, isAvailable: true }));

    const nextByNba = new Map(((sched.nextWeekGrid && sched.nextWeekGrid.teams) || []).map((x) => [x.team, x]));

    const buildCandidateMetrics = (p, availSlotsByIdx) => {
      const nba = schedByNba.get(p.nbaTeam);
      if (!nba || !Array.isArray(nba.days)) return null;
      const playDays = [];
      let totalRemGames = 0;
      let lightGames = 0;
      let effectiveLightGames = 0;
      for (const ds of daySlots) {
        if (ds.inactive || ds.addBlockedToday || !nba.days[ds.dIdx]) continue;
        const gState = gameStateByDateTeam.get(`${ds.date}|${p.nbaTeam}`);
        if (!isNext && gState === "post") continue;
        totalRemGames++;
        if (ds.isLightNight) lightGames++;
        if (availSlotsByIdx[ds.dIdx] > 0) {
          playDays.push(ds.dIdx);
          if (ds.isLightNight) effectiveLightGames++;
        }
      }
      const effectiveGames = playDays.length;
      if (effectiveGames === 0 && totalRemGames === 0) return null;

      let b2bCount = 0;
      for (let i = 0; i < daySlots.length - 1; i++) {
        if (daySlots[i].inactive || daySlots[i].addBlockedToday || daySlots[i + 1].inactive || daySlots[i + 1].addBlockedToday) continue;
        const gState0 = gameStateByDateTeam.get(`${daySlots[i].date}|${p.nbaTeam}`);
        if (!isNext && gState0 === "post") continue;
        if (nba.days[i] && nba.days[i + 1]) b2bCount++;
      }
      const nxtInfo = nextByNba.get(p.nbaTeam);
      const zp = zByName.get(String(p.player || "").toLowerCase());
      const rf = rfByName[String(p.player || "").toLowerCase()];

      const isPtsStream = rules.isPoints && !rules.isHighScore;
      const fptsG = isPtsStream ? (calcPlayerFpts(p, rules.pointWeights) ?? 0) : 0;
      const l7Fpts = (isPtsStream && rf?.l7) ? calcPlayerFpts(rf.l7, rules.pointWeights) : null;
      const projFpts = isPtsStream ? Number((fptsG * effectiveGames).toFixed(1)) : 0;
      let catFitScore = 0;
      if (!isPtsStream) {
        if (zp && zp.z) {
          catFitScore = targetCatKeys.reduce((acc, k) => acc + (zp.z[k] ?? 0), 0) / Math.max(1, targetCatKeys.length);
        } else if (p.rank != null) {
          catFitScore = Math.max(-1.0, (220 - p.rank) / 140);
        }
      }
      const l7Bonus = isPtsStream
        ? (l7Fpts != null ? Math.max(-4, Math.min(8, (l7Fpts - fptsG) * 0.45)) : 0)
        : (rf?.l7?.zTotal != null ? Math.max(-0.5, Math.min(1.2, rf.l7.zTotal * 0.25)) : 0);
      const rankBonus = p.rank != null ? Math.max(0, (260 - p.rank) / 70) : 0;
      const impactScore = isPtsStream
        ? Number((projFpts + effectiveLightGames * 3.5 + b2bCount * 2.0 + l7Bonus).toFixed(2))
        : Number((
            effectiveGames * 3.1
            + effectiveLightGames * 1.4
            + b2bCount * 0.9
            + catFitScore * 2.2
            + l7Bonus
            + rankBonus
          ).toFixed(2));

      return {
        player: p.player,
        yahooId: p.yahooId,
        nbaTeam: p.nbaTeam || "",
        positions: p.positions || "",
        status: p.status || "",
        availability: p.availability || "FA",
        rank: p.rank,
        pctRos: p.pctRos,
        pts: p.pts,
        tpm: p.tpm,
        reb: p.reb,
        ast: p.ast,
        st: p.st,
        blk: p.blk,
        fgPct: p.fgPct,
        ftPct: p.ftPct,
        to: p.to,
        playDays,
        totalRemGames,
        effectiveGames,
        lightGames,
        effectiveLightGames,
        b2bCount,
        nextWeekGames: nxtInfo ? nxtInfo.games : 0,
        catFitScore: Number(catFitScore.toFixed(2)),
        fptsG: Number(fptsG.toFixed(1)),
        projFpts,
        l7Pts: rf?.l7?.pts ?? null,
        impactScore,
      };
    };

    const filteredPool = allPool.filter((p) => {
      if (isOutStatus(p.status) || p.status === "NA") return false;
      if (p.pts == null) return false;
      const zp = zByName.get(String(p.player || "").toLowerCase());
      const gp = p.gp ?? zp?.gp ?? null;
      if (gp != null && gp < 3) return false;
      if (!isNext) {
        const pgSt = pgStatusByName.get(String(p.player || "").toLowerCase()) || "";
        if (/\b(out|ofs|suspend)/i.test(pgSt)) return false;
      }
      if (!state.streamIncludeWaivers && String(p.availability || "FA").toUpperCase().startsWith("W")) return false;
      if (p.rank != null && p.rank > 360) return false;
      return true;
    });

    const baseSlots = daySlots.map((d) => d.openSlots);
    const recommendations = filteredPool
      .map((p) => buildCandidateMetrics(p, baseSlots))
      .filter(Boolean)
      .sort((a, b) => (b.impactScore - a.impactScore) || cmpNullable(a.rank, b.rank, 1))
      .slice(0, 15);

    // 7. Greedy Sequential Plan (exact daily headcount tracking; mirrors gm_brief.py)
    const simCounts = daySlots.map((d) => d.playingCount);
    const openFromCounts = (counts) => counts.map((c, i) => (daySlots[i].inactive ? 0 : Math.max(0, rules.starterSlots - c)));
    const usedNames = new Set();
    let usedDropIdx = 0;
    const plan = [];
    const freeIlCapacity = outNotInIl.length;
    // Players moved into IL by the free steps must not reappear as later drop candidates
    const ilMovedNames = new Set(outNotInIl.slice(0, freeIlCapacity).map((p) => p.player));
    const dropPool = unprotectedDrops.filter((c) => !ilMovedNames.has(c.p.player));
    const maxMoves = rules.plannerMaxMoves === 0 ? 0 : Math.max(1, Math.min(rules.plannerMaxMoves, Number(state.streamMovesLeft || rules.plannerMaxMoves)));
    for (let step = 0; step < maxMoves; step++) {
      const isFreeIlMove = step < freeIlCapacity;
      const dropCand = isFreeIlMove ? null : (dropPool[usedDropIdx] || null);
      const trialCounts = [...simCounts];
      if (dropCand && activeRoster.some((rp) => rp.player === dropCand.p.player)) {
        for (const dIdx of dropCand.remPlayDays) {
          trialCounts[dIdx] = Math.max(0, trialCounts[dIdx] - 1);
        }
      }
      const stepSlots = openFromCounts(trialCounts);
      let best = null;
      for (const p of filteredPool) {
        if (usedNames.has(p.player)) continue;
        const m = buildCandidateMetrics(p, stepSlots);
        if (!m || m.effectiveGames <= 0) continue;
        if (!best || m.impactScore > best.impactScore || (m.impactScore === best.impactScore && cmpNullable(m.rank, best.rank, 1) < 0)) {
          best = m;
        }
      }
      if (!best) break;
      usedNames.add(best.player);
      // Commit drop headcount change (if any) then add the new player's effective games
      for (let i = 0; i < simCounts.length; i++) simCounts[i] = trialCounts[i];
      for (const dIdx of best.playDays) simCounts[dIdx]++;
      if (!isFreeIlMove && dropCand) usedDropIdx++;
      const eg = best.effectiveGames;
      const suggestDrop = isFreeIlMove
        ? "IL 空位直撿（免丟人）"
        : (dropCand ? `建議釋出：${dropCand.p.player}` : "無低風險可裁人選（建議保留陣容或用交易）");
      const jumpDrop = isFreeIlMove ? "__IL_FREE__" : (dropCand ? dropCand.p.player : "");
      plan.push({
        step: step + 1,
        ...best,
        dayLabels: best.playDays.map((dIdx) => `${daySlots[dIdx].label}${daySlots[dIdx].weekday}`),
        extra: {
          pts: (best.pts || 0) * eg,
          tpm: (best.tpm || 0) * eg,
          reb: (best.reb || 0) * eg,
          ast: (best.ast || 0) * eg,
          st: (best.st || 0) * eg,
          blk: (best.blk || 0) * eg,
          to: (best.to || 0) * eg,
          fpts: Number(((best.fptsG || 0) * eg).toFixed(1)),
        },
        isFreeIlMove,
        suggestDrop,
        jumpDrop,
      });
    }

    return {
      grid, targetWkLabel, isNext, ilUsed, healthyInIl, outNotInIl, qNotInIl,
      oppTeam, curMatchup, matchupProj, targetCatKeys, targetCatObjs, autoTargetCats,
      daySlots, dropCandidates, primaryDrop, recommendations, plan,
    };
  }

  function renderStreamingOptimizer(analytics) {
    const { teams } = state.data;
    const rules = getLeagueRules();
    const team = getTeamById(state.streamTeamId || state.selectedTeamId || teams[0].id);
    const teamOpts = teams.map((t) => `<option value="${t.id}" ${t.id === team.id ? "selected" : ""}>#${t.rank} ${esc(t.name)}</option>`).join("");

    if (rules.isHighScore) {
      const target = state.streamWeekTarget === "next" ? "next" : "current";
      const sol = solveHighScoreLineup(team.roster || [], rules.starterPositionList, target, rules);
      const isBoom = state.hsStreamStrategy === "boom";
      const faPool = (state.data.faPool?.players || []).filter((p) => {
        if (isOutStatus(p.status) || p.status === "NA") return false;
        if (!state.streamIncludeWaivers && String(p.availability || "FA").toUpperCase().startsWith("W")) return false;
        return true;
      });
      const rankedUps = faPool
        .map((fa) => {
          const g = getPlayerWeekGames(fa, target);
          if (g <= 0) return null;
          const prof = calcHighScoreProfile(fa, g, rules, fa.player);
          if (prof.muSeason == null) return null;
          let bestGain = -999;
          let bestSlot = null;
          for (const a of sol.assignments) {
            if (!canFillSlot(fa.positions, a.slot)) continue;
            const gain = prof.peak - a.peak;
            if (gain > bestGain) { bestGain = gain; bestSlot = a; }
          }
          if (!bestSlot) return null;
          return { fa, prof, bestSlot, deltaPeak: Number(bestGain.toFixed(1)) };
        })
        .filter(Boolean)
        .sort((a, b) => isBoom ? (b.prof.ceiling90 - a.prof.ceiling90) || (b.deltaPeak - a.deltaPeak) : (b.deltaPeak - a.deltaPeak) || (b.prof.peak - a.prof.peak))
        .slice(0, 15);
      const slotRows = sol.assignments.map((a) => {
        const isWeak = sol.weakestSlot && a.origIdx === sol.weakestSlot.origIdx;
        return `<tr><td class="align-left"><span class="pill ${isWeak ? "pill-red" : "pill-blue"}">${esc(a.slotLabel)}</span>${isWeak ? ` <span class="muted-xs" style="color:#fda4af;">優先升級</span>` : ""}</td><td class="align-left">${a.assigned ? esc(a.assigned.player) : "—"} <span class="muted-xs">${a.assigned ? esc(a.assigned.positions) : ""}</span></td><td class="num">${a.profile.games.toFixed(1)} 場</td><td class="num"><strong style="color:#fbbf24;">${a.peak.toFixed(1)}</strong></td><td class="num">${Math.round(a.profile.boomProb * 100)}%</td></tr>`;
      }).join("");
      const upRows = rankedUps.map((u) => `
        <tr>
          <td class="align-left"><div class="player-cell">${playerAvatar(u.fa.player, u.fa.nbaTeam, "sm")}<div><div style="font-weight:700;display:flex;align-items:center;gap:4px;flex-wrap:wrap;">${playerNameLink(u.fa.player, u.fa.yahooId)}${renderGameEnvBadges(u.fa.nbaTeam)}</div><div class="muted-xs">${esc(u.fa.nbaTeam)} · ${esc(u.fa.positions)} · ${esc(u.fa.availability || "FA")}</div></div></div></td>
          <td class="num">${u.prof.games.toFixed(1)} 場</td>
          <td class="num">${u.prof.muEff.toFixed(1)}</td>
          <td class="num">${u.prof.ceiling90.toFixed(1)}</td>
          <td class="num"><strong style="color:#fbbf24;">${u.prof.peak.toFixed(1)}</strong></td>
          <td class="align-left"><span class="pill ${u.deltaPeak > 0 ? "pill-green" : "pill-slate"} hs-slot-upgrade">可升級 ${esc(u.bestSlot.slotLabel)} ${u.deltaPeak >= 0 ? "+" : ""}${u.deltaPeak.toFixed(1)}</span></td>
          <td class="num"><button class="btn" style="padding:3px 8px;font-size:0.75rem;" data-jump-fa="${esc(u.fa.player)}">⚡試算</button></td>
        </tr>`).join("");
      return `
        <section class="panel mb-4">
          <div class="section-head">
            <div>
              <h3 class="section-title">🎯 High Score 短板升級模擬器（Peak-Slot Optimizer）</h3>
              <p class="section-sub">High Score 只取每位先發「單週最高單場」；本工具找出最弱先發短板並評估市場 FA 替補後的淨 Peak 增益（統計模型估算）。</p>
            </div>
            <div class="flex-wrap-gap">
              <select id="streamTeamSelect" class="select-control" aria-label="選擇分析球隊">${teamOpts}</select>
              <div class="segmented" id="streamWeekSwitch">
                <button class="${target === "current" ? "active" : ""}" data-sweek="current">本週衝刺</button>
                <button class="${target === "next" ? "active" : ""}" data-sweek="next">下週佈局</button>
              </div>
              <div class="segmented" id="hsStrategySwitch">
                <button class="${!isBoom ? "active" : ""}" data-hs-strat="balanced">📈 穩健拉高短板</button>
                <button class="${isBoom ? "active" : ""}" data-hs-strat="boom">💥 末段炸分拚天花板</button>
              </div>
              ${rules.plannerMaxMoves === 0 ? `<span class="pill pill-red">本盟每週 0 次</span>` : `<span class="pill pill-slate">每週上限 ${esc(rules.maxMovesLabel)}</span>`}
            </div>
          </div>
          ${rules.isWeeklyLock ? `<div class="daily-alert-strip mb-4" style="font-size:0.81rem;">🔒 <strong>Weekly - Monday 週鎖提醒</strong>：本盟陣容每週一鎖定，本週撿人無法立即上場，建議切換至【下週佈局】規劃。</div>` : ""}
          <div class="hs-danger-strip" role="alert" style="margin-bottom:14px;">
            🚨 <strong>撤下先發歸零紅線</strong>：執行替換前，請務必確認目標先發格 <strong>本週尚未打出高分</strong>（或傷停未出賽）；撤下已得分先發將使該場高分永久歸零！
          </div>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.79rem;color:var(--text-muted);cursor:pointer;margin-bottom:10px;">
            <input type="checkbox" id="streamWaiverChk" ${state.streamIncludeWaivers ? "checked" : ""} /> 含 Waiver 球員
          </label>
          <h4 style="font-size:0.86rem;margin:8px 0 8px;">目前最適 ${rules.starterSlots} 先發短板盤點（總預估 Peak：${sol.totalPeak.toFixed(1)}）</h4>
          <div class="table-wrap" style="margin-bottom:16px;">
            <table class="data-table">
              <thead><tr><th class="align-left">席位</th><th class="align-left">目前先發</th><th>場次 k</th><th>Peak(k)</th><th>≥${sol.boomThreshold} 機率</th></tr></thead>
              <tbody>${slotRows}</tbody>
            </table>
          </div>
          <h4 style="font-size:0.86rem;margin:8px 0 8px;">${isBoom ? "💥 單場天花板（90%）最高候選 FA" : "📈 最能拉高短板淨 Peak 的候選 FA"}</h4>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th class="align-left">候選球員</th><th>場次 k</th><th>HS 場均</th><th>90% 上限</th><th>Peak(k)</th><th class="align-left">對應先發升級</th><th>操作</th></tr></thead>
              <tbody>${upRows || `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:16px;">目前可用 FA 池暫無符合條件人選。</td></tr>`}</tbody>
            </table>
          </div>
        </section>`;
    }

    const caps = getLeagueCapabilities(rules);
    const isPtsStream = rules.isPoints && !rules.isHighScore;
    const res = buildStreamingPlan(team, analytics);
    const topDropName = res.primaryDrop ? res.primaryDrop.p.player : "";

    const controlsHtml = `
      <section class="panel mb-4">
        <div class="section-head">
          <div>
            <h3 class="section-title">⚡ ${rules.isUniversal ? "自訂陣容補場最佳化" : `${rules.maxMoves === null ? "不限次" : `${rules.maxMoves} 次`}撿人策略最佳化`}（Streaming Optimizer）${helpTip(isPtsStream ? `結合未來每日 ${rules.starterSlots} 先發席位擁擠度、輕賽日（≤6 場）與貴盟權重 FPTS/G，直接最大化可補進的預估總積分！` : `結合本隊未來每日 ${rules.starterSlots} 先發席位擁擠度、輕賽日（≤6 場）${caps.showIlControls ? `、${rules.hasIlPlus ? "IL/IL+" : "IL"} 空位` : ""}與 ${rules.catLabel} Z-Score，幫你把每週撿人配額精準排進不卡位的出賽日。`)}</h3>
            <p class="section-sub">${rules.isUniversal ? "依你的個人自訂陣容計算每日空位與最佳補場 FA（純本機名單）。" : `中立視角工具：任意切換 ${rules.numTeams} 隊模擬本週衝刺或下週佈局（${esc(rules.weeklyDeadline)}），一鍵帶入抓放試算機。`}</p>
          </div>
          <div class="flex-wrap-gap">
            ${rules.isUniversal ? "" : `<select id="streamTeamSelect" class="select-control" aria-label="選擇分析球隊">${teamOpts}</select>`}
            <div class="segmented" id="streamWeekSwitch">
              <button class="${state.streamWeekTarget === "current" ? "active" : ""}" data-sweek="current">本週衝刺</button>
              <button class="${state.streamWeekTarget === "next" ? "active" : ""}" data-sweek="next">下週佈局</button>
            </div>
            <div class="segmented" id="streamMovesSwitch">
              ${rules.plannerMaxMoves === 0 ? `<span class="pill pill-red">本盟每週 0 次</span>` : Array.from({ length: rules.plannerMaxMoves }, (_, i) => i + 1).map((n) => `<button class="${Math.min(rules.plannerMaxMoves, Number(state.streamMovesLeft || rules.plannerMaxMoves)) === n ? "active" : ""}" data-smoves="${n}">剩 ${n} 次</button>`).join("")}
            </div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${isPtsStream ? "" : `<div class="segmented" id="streamModeSwitch">
              <button class="${state.streamMode === "auto" ? "active" : ""}" data-smode="auto">🤖 自動偵測翻盤項</button>
              <button class="${state.streamMode === "custom" ? "active" : ""}" data-smode="custom">🎯 自訂目標 ${rules.catLabel}</button>
            </div>`}
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.79rem;color:var(--text-muted);cursor:pointer;">
              <input type="checkbox" id="streamWaiverChk" ${state.streamIncludeWaivers ? "checked" : ""} /> 含 Waiver 球員
            </label>
          </div>
          <span class="pill pill-blue">${isPtsStream ? `${esc(res.targetWkLabel)}｜FPTS 積分最大化模式（有效場次 × FPTS/G）` : `${esc(res.targetWkLabel)}｜目標比項：${res.targetCatObjs.map((c) => c.label).join("・") || "全能"}`}</span>
        </div>
        ${isPtsStream ? "" : `<div class="stream-chip-row">
          ${CATS.map((c) => {
            const isSel = res.targetCatKeys.includes(c.key);
            return `<button type="button" class="btn" style="padding:4px 10px;font-size:0.75rem;${isSel ? "border-color:rgba(245,158,11,0.7);background:rgba(245,158,11,0.16);color:#fde68a;" : ""}" data-stream-cat="${c.key}">${c.label}${isSel ? " ✓" : ""}</button>`;
          }).join("")}
        </div>`}
      </section>`;

    if (!res.grid) {
      return `${controlsHtml}<section class="panel"><p class="text-muted">NBA 賽程資料載入中或尚未同步，請稍後重試。</p></section>`;
    }

    // IL & Health Banner
    const alerts = [];
    if (res.healthyInIl.length) {
      alerts.push(`🚨 <strong>IL 鎖定警示</strong>：${res.healthyInIl.map((p) => esc(p.player)).join("、")} 已無傷病狀態卻仍佔用 IL 格，Yahoo 將暫停本隊 Add/Drop 權限，請先移出 IL！`);
    }
    const ilLblS = rules.hasIlPlus ? "IL/IL+" : "IL";
    if (rules.isWeeklyLock && !res.isNext) {
      alerts.push(`🔒 <strong>Weekly - Monday 週鎖提醒</strong>：本盟陣容每週一鎖定，本週撿人將於下週一生效，建議切換至【下週佈局】規劃。`);
    } else if (rules.isNextDayDeadline && !res.isNext) {
      alerts.push(`🕒 <strong>Daily - Tomorrow 提醒</strong>：本盟今日撿人將於明日才會生效，已自動略過今日場次，僅計算明日之後的有效補場。`);
    }
    if (res.outNotInIl.length && res.ilUsed < rules.ilSlots) {
      alerts.push(`💡 <strong>免丟人直撿機會</strong>：目前 ${ilLblS} 僅用 ${res.ilUsed}/${rules.ilSlots} 格，將 ${res.outNotInIl.map((p) => `${esc(p.player)}（${esc(p.status)}）`).join("、")} 移入 ${ilLblS} 即可多空出 ${Math.min(rules.ilSlots - res.ilUsed, res.outNotInIl.length)} 格免費補人。`);
    }
    if (res.qNotInIl.length) {
      alerts.push(`⚠️ <strong>不可放 IL 提醒</strong>：${res.qNotInIl.map((p) => `${esc(p.player)}（${esc(p.status)}）`).join("、")} 屬 Q/D/GTD 存疑狀態，依規無法放入一般 IL。`);
    }
    const alertHtml = alerts.length
      ? `<div class="daily-alert-strip mb-4">${alerts.map((a) => `<div style="font-size:0.81rem;line-height:1.55;">${a}</div>`).join("")}</div>`
      : (caps.showIlControls ? `<div style="margin-bottom:14px;font-size:0.79rem;color:var(--text-muted);">✅ ${ilLblS} 狀態正常（已使用 ${res.ilUsed}/${rules.ilSlots} 格，無健康球員佔格問題）。</div>` : "");

    // Matchup context summary
    let matchupCtxHtml = "";
    if (!res.isNext && res.oppTeam && res.curMatchup) {
      const isA = res.curMatchup.teamAId === team.id;
      const mySc = isA ? res.curMatchup.scoreA : res.curMatchup.scoreB;
      const opSc = isA ? res.curMatchup.scoreB : res.curMatchup.scoreA;
      const ties = res.curMatchup.ties || 0;
      const curTxt = ties ? `${mySc}-${opSc}-${ties}` : `${mySc}-${opSc}`;
      let projTxt = "";
      if (res.matchupProj) {
        const pm = isA ? res.matchupProj.scoreA : res.matchupProj.scoreB;
        const po = isA ? res.matchupProj.scoreB : res.matchupProj.scoreA;
        const pt = res.matchupProj.ties || 0;
        projTxt = ` ｜ 預估週日：<strong>${pt ? `${pm}-${po}-${pt}` : `${pm}-${po}`}</strong>`;
      }
      matchupCtxHtml = `<div style="font-size:0.81rem;margin-bottom:8px;color:#e2e8f0;">本週對手：<strong>#${res.oppTeam.rank} ${esc(res.oppTeam.name)}</strong> ｜ 目前比分：<strong>${curTxt}</strong>${projTxt}</div>`;
    }

    // 7-day daily cap strip
    const dayCardsHtml = res.daySlots.map((d) => {
      const cls = [
        "stream-day-card",
        d.isLightNight ? "is-light" : "",
        d.inactive ? "is-past" : "",
        d.isToday ? "is-today" : "",
        (!d.inactive && d.openSlots === 0) ? "is-full" : "",
      ].filter(Boolean).join(" ");
      const slotTxt = d.inactive
        ? `<span class="dim-xs">已結束</span>`
        : d.addBlockedToday
          ? `<span class="pill text-xs pill-amber">明日生效</span>`
          : (d.gamesCount === 0
            ? `<span class="dim-xs">NBA 休兵</span>`
            : `<span class="pill text-xs ${d.openSlots >= 3 ? "pill-green" : d.openSlots === 0 ? "pill-red" : "pill-blue"}">${d.openSlots === 0 ? "先發已滿" : `空 ${d.openSlots} 格`}</span>`);
      return `
        <div class="${cls}">
          <div style="font-weight:800;font-size:0.79rem;">${esc(d.label)} ${esc(d.weekday)}</div>
          <div class="muted-xs">${d.gamesCount} 場${d.isLightNight ? " ⭐" : ""}</div>
          <div style="font-family:var(--font-num);font-size:0.8rem;">${d.inactive ? "—" : `${d.playingCount}/${rules.starterSlots}`}</div>
          <div>${slotTxt}</div>
        </div>`;
    }).join("");

    // Sequential plan cards
    const totalExtra = res.plan.reduce((acc, m) => ({
      starts: acc.starts + m.effectiveGames,
      pts: acc.pts + m.extra.pts,
      tpm: acc.tpm + m.extra.tpm,
      reb: acc.reb + m.extra.reb,
      ast: acc.ast + m.extra.ast,
      st: acc.st + m.extra.st,
      blk: acc.blk + m.extra.blk,
      to: acc.to + m.extra.to,
      fpts: acc.fpts + (m.extra.fpts || 0),
    }), { starts: 0, pts: 0, tpm: 0, reb: 0, ast: 0, st: 0, blk: 0, to: 0, fpts: 0 });

    const planCardsHtml = res.plan.length
      ? res.plan.map((m) => `
        <div class="stream-move-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span class="pill pill-green">第 ${m.step} 步撿人</span>
            <span class="pill ${m.availability === "FA" ? "pill-blue" : "pill-amber"}">${esc(m.availability)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            ${playerAvatar(m.player, m.nbaTeam, "sm")}
            <div>
              <div style="font-weight:800;font-size:0.85rem;display:flex;align-items:center;gap:4px;flex-wrap:wrap;">${playerNameLink(m.player, m.yahooId)}${renderDvpBadgeForPlayer(m.nbaTeam, m.positions)}${renderMomentumPill(m)}</div>
              <div class="muted-xs">${esc(m.nbaTeam)} · ${esc(m.positions)}${m.rank != null ? ` · #${m.rank}` : ""}</div>
            </div>
          </div>
          <div style="font-size:0.75rem;color:#cbd5e1;">
            有效補場：<strong>+${m.effectiveGames} 場</strong>（${esc(m.dayLabels.join("、"))}）${m.effectiveLightGames > 0 ? ` · ⭐${m.effectiveLightGames} 有效輕賽` : ""}
          </div>
          <div style="font-size:0.75rem;color:var(--text-muted);font-family:var(--font-num);">
            ${isPtsStream ? `<strong style="color:#fbbf24;">+${(m.extra.fpts || 0).toFixed(1)} 預估 FPTS</strong>（${m.fptsG.toFixed(1)}/G） · +${m.extra.pts.toFixed(0)}P +${m.extra.reb.toFixed(1)}R +${m.extra.ast.toFixed(1)}A` : `+${m.extra.pts.toFixed(0)} 分 · +${m.extra.tpm.toFixed(1)} 三分 · +${m.extra.reb.toFixed(1)} 板 · +${m.extra.ast.toFixed(1)} 助 · +${m.extra.st.toFixed(1)} 抄 · +${m.extra.blk.toFixed(1)} 鍋 · +${m.extra.to.toFixed(1)} 失誤`}
          </div>
          <div style="font-size:0.75rem;color:#fcd34d;">${esc(m.suggestDrop)}</div>
          <button class="btn" style="padding:4px 9px;font-size:0.75rem;margin-top:auto;" data-jump-fa="${esc(m.player)}" data-jump-team="${team.id}" data-jump-drop="${esc(m.jumpDrop)}">${m.isFreeIlMove ? "⚡ 帶入補人試算（免丟人）" : "⚡ 帶入抓放試算"}</button>
        </div>`).join("")
      : `<p style="color:var(--text-muted);font-size:0.82rem;">目前所選窗口內沒有剩餘空餘先發格可供補場（可切換至「下週佈局」提前規劃）。</p>`;

    const dropChipsHtml = res.dropCandidates.slice(0, 5).map((dc) => `
      <span class="pill text-xs ${dc.protectedReason ?"pill-slate" : "pill-amber"}">
        ${esc(dc.p.player)}（剩 ${dc.remGames} 場${dc.p.rank != null ? ` · #${dc.p.rank}` : ""}${dc.protectedReason ? ` · ${esc(dc.protectedReason)}` : ""}）
      </span>`).join("");

    const recRows = res.recommendations.map((p, idx) => `
      <tr>
        <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
        <td class="align-left">
          <div class="player-cell">
            ${playerAvatar(p.player, p.nbaTeam, "sm")}
            <div>
              <div style="font-weight:700;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                ${playerNameLink(p.player, p.yahooId)}${p.status ? `<span class="pill ${isQStatus(p.status) ? "pill-amber" : "pill-slate"}">${esc(p.status)}</span>` : ""}${renderGameEnvBadges(p.nbaTeam)}${renderDvpBadgeForPlayer(p.nbaTeam, p.positions)}${renderMomentumPill(p)}
              </div>
              <div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)}${p.rank != null ? ` · #${p.rank}` : ""}${playerExtLinks(p.player, p.yahooId)}</div>
            </div>
          </div>
        </td>
        <td class="align-left"><span class="pill ${p.availability === "FA" ? "pill-green" : "pill-amber"}">${esc(p.availability)}</span></td>
        <td class="num"><span class="pill ${p.effectiveGames >= 2 ? "pill-green" : "pill-slate"}">${p.effectiveGames}/${p.totalRemGames}</span></td>
        <td class="num">${p.lightGames > 0 ? `<span class="pill pill-amber">${p.lightGames}</span>` : "0"}</td>
        <td class="num">${p.b2bCount > 0 ? `${p.b2bCount}` : "—"}</td>
        <td class="num">${p.nextWeekGames}</td>
        <td class="num" style="color:${isPtsStream ? "#fbbf24" : p.catFitScore >= 0.4 ? "#34d399" : p.catFitScore <= -0.3 ? "#fca5a5" : "inherit"};font-weight:700;">${isPtsStream ? p.fptsG.toFixed(1) : `${p.catFitScore >= 0 ? "+" : ""}${p.catFitScore.toFixed(2)}`}</td>
        <td class="num"><strong>${isPtsStream ? `+${p.projFpts.toFixed(1)}` : fmtAvg(p.pts)}</strong></td>
        <td class="num">${isPtsStream ? fmtAvg(p.pts) : fmtAvg(p.tpm)}</td>
        <td class="num">${fmtAvg(p.reb)}</td>
        <td class="num">${fmtAvg(p.ast)}</td>
        <td class="num">${fmtAvg(p.st)}</td>
        <td class="num">${fmtAvg(p.blk)}</td>
        <td class="num"><strong>${p.impactScore.toFixed(1)}</strong></td>
        <td class="num"><button class="btn" style="padding:3px 8px;font-size:0.75rem;" data-jump-fa="${esc(p.player)}" data-jump-team="${team.id}" data-jump-drop="${esc(topDropName)}">⚡ 試算</button></td>
      </tr>`).join("");

    return `
      ${controlsHtml}
      ${alertHtml}
      <section class="panel mb-4">
        <div class="section-head">
          <div>
            <h3 class="section-title">📅 ${esc(res.targetWkLabel)} 每日 ${rules.starterSlots} 先發席位空缺圖（${esc(team.name)}）</h3>
            ${matchupCtxHtml}
          </div>
          <span class="pill pill-slate">賽程基準（EST）：${esc(res.grid.startDate)} ～ ${esc(res.grid.endDate)}</span>
        </div>
        <div class="stream-days-grid">${dayCardsHtml}</div>
      </section>

      <section class="panel mb-4">
        <div class="section-head">
          <div>
            <h3 class="section-title">🧠 建議序列方案（${res.plan.length} 步預計補進 +${totalExtra.starts} 有效先發場次）</h3>
            <p class="section-sub" style="font-family:var(--font-num);">${isPtsStream ? `<strong style="color:#fbbf24;">+${totalExtra.fpts.toFixed(1)} 預估 FPTS</strong> · +${totalExtra.pts.toFixed(0)}P · +${totalExtra.reb.toFixed(1)}R · +${totalExtra.ast.toFixed(1)}A` : `+${totalExtra.pts.toFixed(0)}P · +${totalExtra.tpm.toFixed(1)}T · +${totalExtra.reb.toFixed(1)}R · +${totalExtra.ast.toFixed(1)}A · +${totalExtra.st.toFixed(1)}S · +${totalExtra.blk.toFixed(1)}B`}</p>
          </div>
        </div>
        <div class="stream-plan-grid">${planCardsHtml}</div>
        <div style="margin-top:12px;display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
          <span style="font-size:0.76rem;color:var(--text-muted);font-weight:700;">可釋放評估（自動標註${caps.showKeeperControls ? " Keeper 與 " : " "}Top 80 及高持有率核心保護）：</span>
          ${dropChipsHtml}
        </div>
      </section>

      <section class="panel">
        <div class="section-head">
          <div>
            <h3 class="section-title">🔥 補場候選球員排行 Top ${res.recommendations.length}</h3>
            <p class="section-sub">${isPtsStream ? `「有效/總場」只算落在空餘先發格（&lt;${rules.starterSlots} 人）的出賽日；預估補分＝FPTS/G × 有效補場數。` : `「有效/總場」只算落在空餘先發格（&lt;${rules.starterSlots} 人）的出賽日；目標適配為所選 ${rules.catLabel} 的平均 Z-Score。`}</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="align-left">#</th><th class="align-left">可用 FA / W</th><th class="align-left">狀態</th>
                <th>有效/總場</th><th>輕賽日</th><th>B2B</th><th>下週場</th><th>${isPtsStream ? "FPTS/G" : "目標適配"}</th>
                <th>${isPtsStream ? "預估補分" : "PTS"}</th><th>${isPtsStream ? "PTS" : "3PTM"}</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>綜合分</th><th>動作</th>
              </tr>
            </thead>
            <tbody>${recRows || `<tr><td colspan="16" style="text-align:center;color:var(--text-muted);padding:18px;">目前無符合篩選條件的可用球員。</td></tr>`}</tbody>
          </table>
        </div>
      </section>`;
  }

  // ---------- TAB 4: WEIGHTED 9-CAT TRADE CALCULATOR ----------
  function sumPlayersWeighted(players) {
    let fgm = 0, fga = 0, ftm = 0, fta = 0, tpm = 0, tpa = 0, pts = 0, reb = 0, oreb = 0, dreb = 0, ast = 0, st = 0, blk = 0, to = 0, dd = 0, td = 0, pf = 0;
    let hasTpa = false, hasOreb = false, hasDreb = false, hasDd = false, hasTd = false, hasPf = false;
    let rankSum = 0, rankCnt = 0;
    for (const p of players) {
      const a = p.avg || {};
      if (a.pts == null) continue;
      fgm += a.fgm || 0; fga += a.fga || 0;
      ftm += a.ftm || 0; fta += a.fta || 0;
      tpm += a.tpm || 0; pts += a.pts || 0; reb += a.reb || 0;
      ast += a.ast || 0; st += a.st || 0; blk += a.blk || 0; to += a.to || 0;
      if (a.tpa != null) { tpa += a.tpa; hasTpa = true; }
      if (a.oreb != null) { oreb += a.oreb; hasOreb = true; }
      if (a.dreb != null) { dreb += a.dreb; hasDreb = true; }
      if (a.dd != null) { dd += a.dd; hasDd = true; }
      if (a.td != null) { td += a.td; hasTd = true; }
      if (a.pf != null) { pf += a.pf; hasPf = true; }
      if (p.rank != null) { rankSum += p.rank; rankCnt++; }
    }
    return {
      count: players.length,
      fgm, fga, fgPct: fga > 0 ? fgm / fga : null,
      fgmi: Math.max(0, fga - fgm),
      ftm, fta, ftPct: fta > 0 ? ftm / fta : null,
      ftmi: Math.max(0, fta - ftm),
      tpm, tpa: hasTpa ? tpa : null, tpPct: hasTpa && tpa > 0 ? tpm / tpa : null,
      pts, reb, oreb: hasOreb ? oreb : null, dreb: hasDreb ? dreb : null,
      ast, st, blk, to, ato: to > 0 ? ast / to : null,
      dd: hasDd ? dd : null, td: hasTd ? td : null, pf: hasPf ? pf : null,
      avgRank: rankCnt ? rankSum / rankCnt : null,
    };
  }

  function getFreeComparePool() {
    const ap = state.baseDatasets.allPlayers?.players || state.allPlayers?.players || [];
    const zp = state.playerAnalytics?.zPlayers || state.baseDatasets.playerAnalytics?.zPlayers || [];
    const zById = new Map();
    const zByName = new Map();
    for (const z of zp) {
      if (z.yahooId) zById.set(String(z.yahooId), z);
      if (z.player) zByName.set(String(z.player).toLowerCase(), z);
    }
    const src = ap.length ? ap : zp;
    return src.map((p) => {
      const z = (p.yahooId && zById.get(String(p.yahooId))) || zByName.get(String(p.player || "").toLowerCase()) || null;
      const avg = p.avg || {
        fgm: p.fgm ?? null, fga: p.fga ?? null, fgPct: p.fgPct ?? null,
        ftm: p.ftm ?? null, fta: p.fta ?? null, ftPct: p.ftPct ?? null,
        tpm: p.tpm ?? null, tpa: p.tpa ?? null, pts: p.pts ?? null,
        reb: p.reb ?? null, oreb: p.oreb ?? null, dreb: p.dreb ?? null,
        ast: p.ast ?? null, st: p.st ?? null, blk: p.blk ?? null,
        to: p.to ?? null, pf: p.pf ?? null,
      };
      return {
        ...p,
        avg,
        zTotal: z?.zTotal ?? null,
      };
    });
  }

  function renderFreeTradeComparator() {
    const pool = getFreeComparePool();
    const byName = new Map(pool.map((p) => [String(p.player || ""), p]));
    const sideAPlayers = [...state.freeCompareA].map((nm) => byName.get(nm)).filter(Boolean);
    const sideBPlayers = [...state.freeCompareB].map((nm) => byName.get(nm)).filter(Boolean);
    const pkgA = sumPlayersWeighted(sideAPlayers);
    const pkgB = sumPlayersWeighted(sideBPlayers);
    const hasSelection = sideAPlayers.length > 0 || sideBPlayers.length > 0;

    const zSum = (arr) => {
      let total = 0;
      let hasAny = false;
      for (const p of arr) {
        if (p.zTotal != null && Number.isFinite(Number(p.zTotal))) {
          total += Number(p.zTotal);
          hasAny = true;
        }
      }
      return hasAny ? total : null;
    };
    const zA = zSum(sideAPlayers);
    const zB = zSum(sideBPlayers);
    const zDiff = zA != null && zB != null ? zB - zA : null;

    let bWinCats = 0, bLoseCats = 0, evenCats = 0;
    const gainChips = [];
    const lossChips = [];
    const rowsHtml = hasSelection ? CATS.map((cat) => {
      const punted = state.tradePuntCats.has(cat.key);
      const va = pkgA[cat.key];
      const vb = pkgB[cat.key];
      const isPct = cat.key === "fgPct" || cat.key === "ftPct" || cat.key === "tpPct";
      const fmtVal = (v) => (v == null ? "—" : isPct ? Number(v).toFixed(3).replace(/^0/, "") : Number(v).toFixed(1));
      const diffRaw = va != null && vb != null ? vb - va : null;
      const cmp = compareCatValues(cat, vb, va);
      if (!punted) {
        if (cmp > 0) { bWinCats++; gainChips.push(cat.label); }
        else if (cmp < 0) { bLoseCats++; lossChips.push(cat.label); }
        else evenCats++;
      }
      const diffColor = punted ? "var(--text-muted)" : (cmp > 0 ? "#34d399" : cmp < 0 ? "#fb7185" : "var(--text-muted)");
      const diffTxt = diffRaw == null
        ? "—"
        : isPct
          ? `${diffRaw >= 0 ? "+" : ""}${(diffRaw * 100).toFixed(1)}%`
          : `${diffRaw >= 0 ? "+" : ""}${diffRaw.toFixed(1)}`;
      return `
        <tr style="${punted ? "opacity:0.5;" : ""}">
          <td class="align-left"><strong>${esc(cat.label)}</strong>${punted ? ` <span class="pill pill-slate">Punt</span>` : ""}</td>
          <td class="num">${fmtVal(va)}</td>
          <td class="num">${fmtVal(vb)}</td>
          <td class="num" style="font-weight:700;color:${diffColor};">${diffTxt}</td>
        </tr>`;
    }).join("") : "";

    const totalDec = Math.max(1, bWinCats + bLoseCats);
    const winPct = ((bWinCats / totalDec) * 100).toFixed(0);
    const lossPct = ((bLoseCats / totalDec) * 100).toFixed(0);
    const verdictCls = bWinCats > bLoseCats ? "" : bWinCats < bLoseCats ? "verdict-neg" : "verdict-even";
    const verdictLabel = bWinCats > bLoseCats ? "偏向方案 B" : bWinCats < bLoseCats ? "偏向方案 A" : "五五波";

    const puntChipsHtml = CATS.map((cat) => {
      const active = state.tradePuntCats.has(cat.key);
      return `<button type="button" class="punt-chip ${active ? "active" : ""}" data-tpunt-cat="${esc(cat.key)}">${active ? "✕ " : ""}${esc(cat.label)}</button>`;
    }).join("");

    const renderSideChips = (side, arr) => arr.length
      ? arr.map((p) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;border-radius:10px;background:rgba(15,23,42,0.78);border:1px solid var(--border);margin-top:6px;">
            <div style="min-width:0;">
              <strong>${esc(p.player)}</strong>
              <span class="muted-xs" style="margin-left:6px;">${esc(p.nbaTeam || "")} · ${esc(p.positions || "")}${p.rank != null ? ` · #${p.rank}` : ""}${p.zTotal != null ? ` · Z ${Number(p.zTotal) >= 0 ? "+" : ""}${Number(p.zTotal).toFixed(2)}` : ""}</span>
            </div>
            <button type="button" class="btn btn-xs" data-fcmp-remove="${side}|${esc(p.player)}" aria-label="移除 ${esc(p.player)}">✕</button>
          </div>`).join("")
      : `<div class="muted-xs" style="padding:10px 0;">尚未選擇球員（最多 6 人），請使用上方搜尋框加入。</div>`;

    return `
      <div class="section-head">
        <div>
          <h2 class="section-title">⚖️ 全 NBA 自由交易／球員比較器${helpTip("免綁定公開聯盟即可從全 NBA 744 位球員任選 1～6 人對比；命中率以真實出手量（FGM/FGA、FTM/FTA）加權重算，支援 URL Hash 一鍵分享還原。")}</h2>
          <p class="section-sub">支援私人聯盟跨隊評估交易籌碼、比較 FA 撿人目標，點「複製分析連結」即可把這組對比直接傳給盟友！</p>
        </div>
        <div class="flex-wrap-gap">
          <button type="button" class="btn btn-primary" id="copyCompareShareBtn" ${hasSelection ? "" : "disabled"}>🔗 複製分析連結</button>
          <button type="button" class="btn" id="clearFreeCmpBtn">清除雙邊</button>
        </div>
      </div>

      <div class="trade-grid">
        <section class="panel mb-0">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
            <strong>方案 A（送出／陣容 A）</strong>
            <span class="pill pill-blue">${sideAPlayers.length} 人${pkgA.avgRank ? `｜均排 #${pkgA.avgRank.toFixed(0)}` : ""}</span>
          </div>
          <div class="global-search-wrap" style="width:100%;">
            <input id="freeCmpSearchA" class="input-control" style="width:100%;" type="search" placeholder="🔍 搜尋並加入球員至方案 A…" autocomplete="off" aria-label="搜尋加入方案 A 球員" />
            <div class="global-search-dropdown" id="freeCmpDropA" hidden></div>
          </div>
          <div style="margin-top:8px;">${renderSideChips("A", sideAPlayers)}</div>
        </section>

        <section class="panel mb-0">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
            <strong>方案 B（換回／陣容 B）</strong>
            <span class="pill pill-amber">${sideBPlayers.length} 人${pkgB.avgRank ? `｜均排 #${pkgB.avgRank.toFixed(0)}` : ""}</span>
          </div>
          <div class="global-search-wrap" style="width:100%;">
            <input id="freeCmpSearchB" class="input-control" style="width:100%;" type="search" placeholder="🔍 搜尋並加入球員至方案 B…" autocomplete="off" aria-label="搜尋加入方案 B 球員" />
            <div class="global-search-dropdown" id="freeCmpDropB" hidden></div>
          </div>
          <div style="margin-top:8px;">${renderSideChips("B", sideBPlayers)}</div>
        </section>
      </div>

      <section class="panel" style="margin-top:16px;">
        <div class="section-head" style="margin-bottom:10px;">
          <div>
            <h3 class="section-title">🎯 Punt 策略篩選（排除比項）</h3>
            <p class="section-sub">點選你放棄的比項，一句話判讀與勝負項數會即時重算。</p>
          </div>
          ${state.tradePuntCats.size ? `<button type="button" class="btn btn-xs" id="clearTradePuntBtn">重設全項</button>` : ""}
        </div>
        <div class="punt-row" style="display:flex;flex-wrap:wrap;gap:6px;">${puntChipsHtml}</div>
      </section>

      ${hasSelection ? `
        <section class="panel" style="margin-top:16px;">
          <div class="verdict-banner ${verdictCls}">
            <div style="flex:1;min-width:220px;">
              <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;">
                <span style="font-size:0.84rem;font-weight:700;">📋 一句話判讀（以方案 B 相對方案 A${state.tradePuntCats.size ? ` · Punt ${state.tradePuntCats.size}` : ""}）</span>
                <span class="verdict-score-num" style="color:${bWinCats > bLoseCats ? "#34d399" : bWinCats < bLoseCats ? "#fb7185" : "#fbbf24"};">B 勝 ${bWinCats} / 負 ${bLoseCats}${evenCats ? ` / 平 ${evenCats}` : ""}</span>
                ${zDiff != null ? `<span class="pill ${zDiff >= 0 ? "pill-green" : "pill-red"}">Z 淨差 ${zDiff >= 0 ? "+" : ""}${zDiff.toFixed(2)}</span>` : ""}
              </div>
              <div class="verdict-meter" aria-hidden="true">
                <div class="verdict-meter-win" style="width:${bWinCats + bLoseCats ? winPct : 50}%;"></div>
                <div class="verdict-meter-loss" style="width:${bWinCats + bLoseCats ? lossPct : 50}%;"></div>
              </div>
              <div class="verdict-chips">
                ${gainChips.slice(0, 4).map((x) => `<span class="pill pill-green">B+ ${esc(x)}</span>`).join("")}
                ${lossChips.slice(0, 4).map((x) => `<span class="pill pill-red">A+ ${esc(x)}</span>`).join("")}
              </div>
            </div>
            <span class="pill ${bWinCats > bLoseCats ? "pill-green" : bWinCats < bLoseCats ? "pill-red" : "pill-amber"}">${verdictLabel}</span>
          </div>
          ${sideAPlayers.length !== sideBPlayers.length && sideAPlayers.length > 0 && sideBPlayers.length > 0
            ? `<div style="margin-top:10px;padding:9px 12px;border-radius:10px;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.35);font-size:0.8rem;color:#fde68a;">⚠️ <strong>${sideAPlayers.length} 換 ${sideBPlayers.length}</strong> 不等量比較：人數較多的一方將需釋出多餘名額，建議將補進的 FA 一起加入人數較少方評估。</div>`
            : ""}
          <div class="table-wrap" style="margin-top:12px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="align-left">比項</th>
                  <th>方案 A（${sideAPlayers.length} 人）</th>
                  <th>方案 B（${sideBPlayers.length} 人）</th>
                  <th>B vs A 淨差</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </section>` : `<section class="panel" style="margin-top:16px;text-align:center;color:var(--text-muted);padding:24px;">請於上方搜尋框加入球員（例如 <strong>Nikola Jokic</strong> vs <strong>Stephen Curry</strong>）即可開始加權比對並產生可分享連結。</section>`}
    `;
  }

  function renderTradeCalculator(analytics) {
    const { teams } = state.data;
    const rules = getLeagueRules();
    const teamA = getTeamById(state.tradeTeamAId);
    const teamB = getTeamById(state.tradeTeamBId);

    const optA = teams.map((t) => `<option value="${t.id}" ${t.id === teamA.id ? "selected" : ""}>#${t.rank} ${esc(t.name)}</option>`).join("");
    const optB = teams.map((t) => `<option value="${t.id}" ${t.id === teamB.id ? "selected" : ""}>#${t.rank} ${esc(t.name)}</option>`).join("");

    const caps = getLeagueCapabilities(rules);
    const tradePartners = (caps.showTradeFinder && analytics) ? findBestTradePartners(teamA, analytics) : [];
    const tradeFinderHtml = tradePartners.length
      ? `<section class="panel" style="margin-bottom:16px;background:linear-gradient(135deg,rgba(56,189,248,0.07),rgba(139,92,246,0.06));border-color:rgba(56,189,248,0.28);">
          <div class="section-head" style="margin-bottom:10px;">
            <div>
              <h3 class="section-title">🤝 自動交易速配雷達（Trade Finder｜以 ${esc(teamA.name)} 為出發點）${helpTip(`自動掃描其餘 ${Math.max(1, rules.numTeams - 1)} 隊的 ${rules.catLabel} 強弱排名，優先找出「對方溢出的強項剛好補你弱項，且你溢出的強項剛好補對方破口」的雙贏交易對象！`)}</h3>
              <p class="section-sub">找出最互補的 Top 3 盟友與建議參考籌碼，點一下立即帶入下方試算機微調！</p>
            </div>
          </div>
          <div class="scouting-grid">
            ${tradePartners.map((m) => `
              <div class="scout-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="font-size:0.86rem;">#${m.opp.rank} ${esc(m.opp.name)}</strong>
                  <span class="pill pill-green">雙向互補 ${m.mutual} 組</span>
                </div>
                <div style="font-size:0.75rem;color:#7dd3fc;">📤 你可輸出：${m.aOffers.length ? m.aOffers.map((c) => c.label).join("、") : "彈性籌碼"}</div>
                <div style="font-size:0.75rem;color:#fde68a;">📥 對方可補你：${m.bOffers.length ? m.bOffers.map((c) => c.label).join("、") : "均衡補強"}</div>
                ${m.suggestA && m.suggestB ? `<div class="muted-xs">參考切入點：${esc(m.suggestA.player)} ⇄ ${esc(m.suggestB.player)}</div>` : ""}
                <button class="btn" style="margin-top:auto;padding:4px 9px;font-size:0.75rem;" data-apply-trade-match="${m.opp.id}" data-apply-senda="${esc(m.suggestA?.player || "")}" data-apply-sendb="${esc(m.suggestB?.player || "")}">⚡ 一鍵帶入試算機</button>
              </div>`).join("")}
          </div>
        </section>` : "";

    const sendAPlayers = teamA.roster.filter((p) => state.tradeSendA.has(p.player));
    const sendBPlayers = teamB.roster.filter((p) => state.tradeSendB.has(p.player));

    const pkgA = sumPlayersWeighted(sendAPlayers); // A sends -> B gets
    const pkgB = sumPlayersWeighted(sendBPlayers); // B sends -> A gets

    // Full roster before & after (active non-null stats players)
    const rosterABefore = sumPlayersWeighted(teamA.roster);
    const rosterAAfter = sumPlayersWeighted([...teamA.roster.filter((p) => !state.tradeSendA.has(p.player)), ...sendBPlayers]);
    const rosterBBefore = sumPlayersWeighted(teamB.roster);
    const rosterBAfter = sumPlayersWeighted([...teamB.roster.filter((p) => !state.tradeSendB.has(p.player)), ...sendAPlayers]);

    const renderList = (team, side, selectedSet) => {
      const sorted = [...team.roster].sort((x, y) => (x.rank ?? 999) - (y.rank ?? 999));
      return sorted.map((p) => {
        const checked = selectedSet.has(p.player);
        const a = p.avg || {};
        return `
          <label class="trade-player-row ${checked ? (side === "A" ? "selected-a" : "selected-b") : ""}">
            <div style="display:flex;align-items:center;gap:9px;min-width:0;">
              <input type="checkbox" data-trade-side="${side}" data-trade-player="${esc(p.player)}" ${checked ? "checked" : ""} />
              ${playerAvatar(p.player, p.nbaTeam, "sm")}
              <div style="min-width:0;">
                <div style="font-size:0.85rem;font-weight:700;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                  ${playerNameLink(p.player, p.yahooId)}
                  ${p.rank ? `<span class="pill pill-slate">#${p.rank}</span>` : ""}
                  ${renderRosBadgeForPlayer(p)}
                  ${p.isKeeper ? `<span class="pill pill-purple">K</span>` : ""}
                  ${isOutStatus(p.status) ? `<span class="pill pill-red">${esc(p.status)}</span>` : isQStatus(p.status) ? `<span class="pill pill-amber">${esc(p.status)}</span>` : p.status ? `<span class="pill pill-slate">${esc(p.status)}</span>` : ""}
                </div>
                <div class="trade-stat-mini">${esc(p.nbaTeam)} · ${esc(p.positions)}｜${fmtAvg(a.pts)}分 ${fmtAvg(a.reb)}板 ${fmtAvg(a.ast)}助 ${fmtAvg(a.tpm)}三分${playerExtLinks(p.player, p.yahooId)}</div>
              </div>
            </div>
            <div class="trade-stat-mini" style="text-align:right;flex-shrink:0;">
              ${rules.isHighScore
                ? (() => { const hs = calcHighScoreProfile(p, 3.5, rules, p.player); return `<div><strong style="color:#fbbf24;">Peak ${hs.peak.toFixed(1)}</strong></div><div>μ ${hs.muEff != null ? hs.muEff.toFixed(1) : "—"}</div>`; })()
                : rules.isPoints
                  ? (() => { const fp = calcPlayerFpts(a, rules.pointWeights); return `<div><strong style="color:#fbbf24;">${fp != null ? fp.toFixed(1) : "—"}</strong></div><div>FPTS/G</div>`; })()
                  : `<div>FG ${fmtPct(a.fgPct)}</div><div>FT ${fmtPct(a.ftPct)}</div>`}
            </div>
          </label>`;
      }).join("");
    };

    const hasSelection = sendAPlayers.length > 0 || sendBPlayers.length > 0;
    const fmtDelta = (cat, diff) => {
      if (diff == null || Number.isNaN(diff) || Math.abs(diff) < 0.0005) return `<span class="delta-zero">0</span>`;
      const isGood = cat.lowerBetter ? diff < 0 : diff > 0;
      const cls = isGood ? "delta-pos" : "delta-neg";
      const sign = diff > 0 ? "+" : "";
      const txt = (cat.key === "fgPct" || cat.key === "ftPct" || cat.key === "tpPct")
        ? `${sign}${(diff * 100).toFixed(2)}%`
        : cat.key === "ato" ? `${sign}${diff.toFixed(2)}` : `${sign}${diff.toFixed(1)}`;
      return `<span class="${cls}">${txt}</span>`;
    };

    let aWinCats = 0, aLoseCats = 0, aEvenCats = 0;
    const aGainHighlights = [], aLossHighlights = [];

    const resultRows = CATS.map((cat) => {
      const punted = state.tradePuntCats.has(cat.key);
      const aNet = (rosterAAfter[cat.key] != null && rosterABefore[cat.key] != null) ? rosterAAfter[cat.key] - rosterABefore[cat.key] : null;
      const bNet = (rosterBAfter[cat.key] != null && rosterBBefore[cat.key] != null) ? rosterBAfter[cat.key] - rosterBBefore[cat.key] : null;
      if (!punted && aNet != null && Math.abs(aNet) >= 0.0005) {
        const goodA = cat.lowerBetter ? aNet < 0 : aNet > 0;
        const txt = (cat.key === "fgPct" || cat.key === "ftPct") ? `${aNet > 0 ? "+" : ""}${(aNet * 100).toFixed(2)}%` : `${aNet > 0 ? "+" : ""}${aNet.toFixed(1)}`;
        if (goodA) { aWinCats++; aGainHighlights.push(`${cat.label} ${txt}`); }
        else { aLoseCats++; aLossHighlights.push(`${cat.label} ${txt}`); }
      } else if (!punted) {
        aEvenCats++;
      }
      const pkgAVal = cat.key === "fgPct" || cat.key === "ftPct" ? fmtPct(pkgA[cat.key]) : fmtAvg(pkgA[cat.key]);
      const pkgBVal = cat.key === "fgPct" || cat.key === "ftPct" ? fmtPct(pkgB[cat.key]) : fmtAvg(pkgB[cat.key]);
      return `
        <tr style="${punted ? "opacity:0.35;text-decoration:line-through;" : ""}">
          <td class="align-left"><strong>${cat.label}${cat.lowerBetter ? " ↓" : ""}</strong></td>
          <td class="num">${pkgAVal}</td>
          <td class="num">${pkgBVal}</td>
          <td class="num">${fmtDelta(cat, aNet)}</td>
          <td class="num">${fmtDelta(cat, bNet)}</td>
        </tr>`;
    }).join("");

    const tradePuntBar = rules.isPoints ? "" : `
      <div class="punt-bar" style="margin-bottom:12px;">
        <span style="font-size:0.76rem;color:var(--text-muted);font-weight:700;">套用 Punt 策略（忽略放棄比項）：</span>
        ${CATS.map((c) => `<button class="punt-chip ${state.tradePuntCats.has(c.key) ? "punted" : ""}" data-tpunt-cat="${c.key}">${c.label}</button>`).join("")}
        ${state.tradePuntCats.size ? `<button class="btn btn-xs" id="clearTradePuntBtn">重設</button>` : ""}
      </div>`;

    let hsTradeInfo = null;
    if (rules.isHighScore && hasSelection) {
      const sendANames = new Set(sendAPlayers.map((p) => p.player));
      const sendBNames = new Set(sendBPlayers.map((p) => p.player));
      const topFaList = [...(state.data.faPool?.players || [])]
        .filter((p) => !isOutStatus(p.status) && p.status !== "NA" && !sendANames.has(p.player) && !sendBNames.has(p.player))
        .map((p) => ({ p, peak: calcHighScoreProfile(p, 3.5, rules, p.player).peak }))
        .sort((x, y) => y.peak - x.peak)
        .map((x) => ({ ...x.p, slot: "BN" }));
      const diffCount = sendAPlayers.length - sendBPlayers.length; // >0 means Team A freed slots
      const afterA = [
        ...(teamA.roster || []).filter((p) => !sendANames.has(p.player)),
        ...sendBPlayers.map((p) => ({ ...p, slot: "BN" })),
        ...(diffCount > 0 ? topFaList.slice(0, diffCount) : []),
      ];
      const afterB = [
        ...(teamB.roster || []).filter((p) => !sendBNames.has(p.player)),
        ...sendAPlayers.map((p) => ({ ...p, slot: "BN" })),
        ...(diffCount < 0 ? topFaList.slice(0, Math.abs(diffCount)) : []),
      ];
      const befA = solveHighScoreLineup(teamA.roster || [], rules.starterPositionList, "standard", rules);
      const aftA = solveHighScoreLineup(afterA, rules.starterPositionList, "standard", rules);
      const befB = solveHighScoreLineup(teamB.roster || [], rules.starterPositionList, "standard", rules);
      const aftB = solveHighScoreLineup(afterB, rules.starterPositionList, "standard", rules);
      hsTradeInfo = {
        deltaA: Number((aftA.totalPeak - befA.totalPeak).toFixed(1)),
        deltaB: Number((aftB.totalPeak - befB.totalPeak).toFixed(1)),
        boomDeltaA: aftA.boomCount - befA.boomCount,
        filledFa: diffCount > 0 ? topFaList.slice(0, diffCount).map((p) => p.player) : [],
      };
    }

    const netTradeFpts = rules.isHighScore && hsTradeInfo
      ? hsTradeInfo.deltaA
      : rules.isPoints
        ? ((calcPlayerFpts(pkgB, rules.pointWeights) ?? 0) - (calcPlayerFpts(pkgA, rules.pointWeights) ?? 0))
        : null;
    const verdictCls = rules.isPoints
      ? (netTradeFpts > 0.1 ? "" : netTradeFpts < -0.1 ? "verdict-neg" : "verdict-even")
      : (aWinCats > aLoseCats ? "" : aWinCats < aLoseCats ? "verdict-neg" : "verdict-even");
    const tTotal = Math.max(1, aWinCats + aLoseCats);
    const tWinPct = rules.isPoints ? (netTradeFpts >= 0 ? "100" : "0") : ((aWinCats / tTotal) * 100).toFixed(0);
    const tLossPct = rules.isPoints ? (netTradeFpts < 0 ? "100" : "0") : ((aLoseCats / tTotal) * 100).toFixed(0);
    const tradeVerdictHtml = hasSelection ? `
      <div class="verdict-banner ${verdictCls}">
        <div style="flex:1;min-width:220px;">
          <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;">
            <span style="font-size:0.84rem;font-weight:700;">📋 一句話判讀（${esc(teamA.name)}${!rules.isPoints && state.tradePuntCats.size ? ` · Punt ${state.tradePuntCats.size}` : ""}）</span>
            ${rules.isHighScore && hsTradeInfo
              ? `<span class="verdict-score-num" style="color:${hsTradeInfo.deltaA >= 0 ? "#34d399" : "#fb7185"};">先發 ${rules.starterSlots} 人淨週高分 ${hsTradeInfo.deltaA >= 0 ? "+" : ""}${hsTradeInfo.deltaA.toFixed(1)} Peak</span>`
              : rules.isPoints
                ? `<span class="verdict-score-num" style="color:${netTradeFpts >= 0 ? "#34d399" : "#fb7185"};">${netTradeFpts >= 0 ? "+" : ""}${netTradeFpts.toFixed(1)} FPTS/G</span>`
                : `<span class="verdict-score-num" style="color:${aWinCats > aLoseCats ? "#34d399" : aWinCats < aLoseCats ? "#fb7185" : "#fbbf24"};">勝 ${aWinCats} / 虧 ${aLoseCats}${aEvenCats ? ` / 平 ${aEvenCats}` : ""}</span>`}
          </div>
          ${rules.isHighScore && hsTradeInfo ? `<div class="muted-xs" style="margin-top:4px;">對手 ${esc(teamB.name)} 淨變化：${hsTradeInfo.deltaB >= 0 ? "+" : ""}${hsTradeInfo.deltaB.toFixed(1)} Peak｜破門檻人數變化 ${hsTradeInfo.boomDeltaA >= 0 ? "+" : ""}${hsTradeInfo.boomDeltaA}${hsTradeInfo.filledFa.length ? `｜已自動補入 FA 基準：${hsTradeInfo.filledFa.map(esc).join("、")}` : ""}（標準整週 3.5 場統計模型估算）</div>` : ""}
          <div class="verdict-meter" aria-hidden="true">
            <div class="verdict-meter-win" style="width:${rules.isPoints ? tWinPct : (aWinCats + aLoseCats ? tWinPct : 50)}%;"></div>
            <div class="verdict-meter-loss" style="width:${rules.isPoints ? tLossPct : (aWinCats + aLoseCats ? tLossPct : 50)}%;"></div>
          </div>
          ${rules.isPoints ? "" : `<div class="verdict-chips">
            ${aGainHighlights.slice(0, 4).map((x) => `<span class="pill pill-green">+ ${esc(x)}</span>`).join("")}
            ${aLossHighlights.slice(0, 4).map((x) => `<span class="pill pill-red">- ${esc(x)}</span>`).join("")}
          </div>`}
        </div>
        ${rules.isPoints
          ? `<span class="pill ${netTradeFpts > 0.1 ? "pill-green" : netTradeFpts < -0.1 ? "pill-red" : "pill-amber"}">${netTradeFpts > 0.1 ? "偏向 " + esc(teamA.name) : netTradeFpts < -0.1 ? "偏向 " + esc(teamB.name) : "五五波"}</span>`
          : `<span class="pill ${aWinCats > aLoseCats ? "pill-green" : aWinCats < aLoseCats ? "pill-red" : "pill-amber"}">${aWinCats > aLoseCats ? "偏向 " + esc(teamA.name) : aWinCats < aLoseCats ? "偏向 " + esc(teamB.name) : "五五波"}</span>`}
      </div>` : "";

    const unevenWarning = sendAPlayers.length !== sendBPlayers.length && sendAPlayers.length > 0 && sendBPlayers.length > 0
      ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.35);font-size:0.8rem;color:#fde68a;">
          ⚠️ <strong>${sendAPlayers.length} 換 ${sendBPlayers.length}</strong> 不等量：減少方多 ${Math.abs(sendAPlayers.length - sendBPlayers.length)} 格空間，增加方須裁 ${Math.abs(sendAPlayers.length - sendBPlayers.length)} 人。
        </div>` : "";

    const missingStatPlayers = [...sendAPlayers, ...sendBPlayers].filter((p) => p.avg?.pts == null);
    const missingStatsWarning = missingStatPlayers.length
      ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:rgba(244,63,94,0.1);border:1px solid rgba(244,63,94,0.35);font-size:0.8rem;color:#fecdd3;">
          ⚠️ <strong>${missingStatPlayers.map((p) => esc(p.player)).join("、")}</strong> 尚無本季場均，試算未計入其產出。
        </div>` : "";

    return `
      <div class="section-head">
        <div>
          <h2 class="section-title">⚖️ ${rules.isHighScore ? "High Score 巨星集中交易試算機" : rules.isPoints ? "積分制交易試算機（FPTS）" : `加權 ${rules.catLabel} 交易試算機`}${helpTip(rules.isHighScore ? "比較交易前後最適先發陣容總週高分 Peak 的淨變化（自動以 FA 基準填補空位）。" : rules.isPoints ? "依貴盟積分權重逐項比較兩邊交易包裹的 FPTS/G 貢獻與淨差。" : "支援 1v1、2v1、3v2；命中率以真實出手量（FGM/FGA、FTM/FTA）加權重算，並可套用 Punt 策略。")}</h2>
        </div>
        <div class="flex-wrap-gap">
          <button type="button" class="btn btn-primary" id="copyTradeShareBtn" ${hasSelection ? "" : "disabled"}>🔗 複製分析連結</button>
          <button class="btn" id="clearTradeBtn">清除所有勾選</button>
        </div>
      </div>

      ${(!rules.isUniversal && window.__BASKETHUB__?.renderTradingBlockCard) ? window.__BASKETHUB__.renderTradingBlockCard({ tradingBlock: state.data?.tradingBlock, teams, esc }) : ""}
      ${tradeFinderHtml}

      <div class="trade-grid">
        <section class="panel mb-0">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
            <select id="tradeSelectA" class="select-control">${optA}</select>
            <span class="pill pill-blue">送出 ${sendAPlayers.length} 人${pkgA.avgRank ? `｜均排 #${pkgA.avgRank.toFixed(0)}` : ""}</span>
          </div>
          <div class="trade-roster-list">${renderList(teamA, "A", state.tradeSendA)}</div>
        </section>

        <section class="panel mb-0">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
            <select id="tradeSelectB" class="select-control">${optB}</select>
            <span class="pill pill-amber">送出 ${sendBPlayers.length} 人${pkgB.avgRank ? `｜均排 #${pkgB.avgRank.toFixed(0)}` : ""}</span>
          </div>
          <div class="trade-roster-list">${renderList(teamB, "B", state.tradeSendB)}</div>
        </section>
      </div>

      <section class="panel">
        <div class="section-head">
          <div>
            <h3 class="section-title">交易試算結果（場均 ${rules.catLabel} 淨影響）</h3>
            <p class="section-sub">${hasSelection
              ? `${esc(teamA.name)} 送出【${sendAPlayers.map((p) => p.player).join("、") || "無"}】 ⇄ ${esc(teamB.name)} 送出【${sendBPlayers.map((p) => p.player).join("、") || "無"}】`
              : "請先在上方兩側名單勾選欲交易的球員。"}</p>
          </div>
        </div>
        ${tradePuntBar}
        ${tradeVerdictHtml}
        ${hasSelection ? (() => {
          if (rules.isHighScore) {
            const hsCols = [["pts", "PTS"], ["reb", "REB"], ["ast", "AST"], ["st", "ST"], ["blk", "BLK"]];
            const hsRows = hsCols.map(([k, lbl]) => {
              const va = pkgA[k] || 0;
              const vb = pkgB[k] || 0;
              const dA = vb - va;
              const dB = va - vb;
              const fD = (v) => Math.abs(v) < 0.05 ? `<span class="delta-zero">0</span>` : `<span class="${v > 0 ? "delta-pos" : "delta-neg"}">${v > 0 ? "+" : ""}${v.toFixed(1)}</span>`;
              return `<tr><td class="align-left"><strong>${lbl}</strong>（×${rules.pointWeights[k] ?? 0}）</td><td class="num">${va.toFixed(1)}</td><td class="num">${vb.toFixed(1)}</td><td class="num">${fD(dA)}</td><td class="num">${fD(dB)}</td></tr>`;
            }).join("");
            const pkRow = hsTradeInfo ? `<tr style="background:rgba(245,158,11,0.09);font-weight:800;"><td class="align-left">最適 ${rules.starterSlots} 先發 Peak Δ</td><td class="num">—</td><td class="num">—</td><td class="num"><span class="${hsTradeInfo.deltaA >= 0 ? "delta-pos" : "delta-neg"}">${hsTradeInfo.deltaA >= 0 ? "+" : ""}${hsTradeInfo.deltaA.toFixed(1)}</span></td><td class="num"><span class="${hsTradeInfo.deltaB >= 0 ? "delta-pos" : "delta-neg"}">${hsTradeInfo.deltaB >= 0 ? "+" : ""}${hsTradeInfo.deltaB.toFixed(1)}</span></td></tr>` : "";
            return `<div class="table-wrap"><table class="data-table"><thead><tr><th class="align-left">High Score 計分項</th><th>${esc(teamA.name)} 送出</th><th>${esc(teamB.name)} 送出</th><th style="color:#7dd3fc;">${esc(teamA.name)} 淨變化</th><th style="color:#fcd34d;">${esc(teamB.name)} 淨變化</th></tr></thead><tbody>${hsRows}${pkRow}</tbody></table></div>${unevenWarning}${missingStatsWarning}`;
          }
          if (rules.isPoints) {
            const pRows = Object.entries(rules.pointWeights).map(([k, w]) => {
              const va = Number(pkgA[k] ?? 0) * Number(w);
              const vb = Number(pkgB[k] ?? 0) * Number(w);
              const dA = vb - va;
              const dB = va - vb;
              const fD = (v) => Math.abs(v) < 0.05 ? `<span class="delta-zero">0</span>` : `<span class="${v > 0 ? "delta-pos" : "delta-neg"}">${v > 0 ? "+" : ""}${v.toFixed(1)}</span>`;
              return `<tr><td class="align-left"><strong>${esc(k.toUpperCase())}</strong>（×${w}）</td><td class="num">${va.toFixed(1)}</td><td class="num">${vb.toFixed(1)}</td><td class="num">${fD(dA)}</td><td class="num">${fD(dB)}</td></tr>`;
            }).join("");
            const totA = calcPlayerFpts(pkgA, rules.pointWeights) ?? 0;
            const totB = calcPlayerFpts(pkgB, rules.pointWeights) ?? 0;
            const netA = totB - totA;
            const netB = totA - totB;
            const totRow = `<tr style="background:rgba(245,158,11,0.09);font-weight:800;"><td class="align-left">總計 FPTS/G</td><td class="num">${totA.toFixed(1)}</td><td class="num">${totB.toFixed(1)}</td><td class="num"><span class="${netA >= 0 ? "delta-pos" : "delta-neg"}">${netA >= 0 ? "+" : ""}${netA.toFixed(1)}</span></td><td class="num"><span class="${netB >= 0 ? "delta-pos" : "delta-neg"}">${netB >= 0 ? "+" : ""}${netB.toFixed(1)}</span></td></tr>`;
            return `<div class="table-wrap"><table class="data-table"><thead><tr><th class="align-left">積分權重項（FPTS 換算）</th><th>${esc(teamA.name)} 送出</th><th>${esc(teamB.name)} 送出</th><th style="color:#7dd3fc;">${esc(teamA.name)} 淨變化</th><th style="color:#fcd34d;">${esc(teamB.name)} 淨變化</th></tr></thead><tbody>${pRows}${totRow}</tbody></table></div>${unevenWarning}${missingStatsWarning}`;
          }
          return `<div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="align-left">比項</th>
                  <th>${esc(teamA.name)} 送出包裹</th>
                  <th>${esc(teamB.name)} 送出包裹</th>
                  <th style="color:#7dd3fc;">${esc(teamA.name)} 整隊淨變化</th>
                  <th style="color:#fcd34d;">${esc(teamB.name)} 整隊淨變化</th>
                </tr>
              </thead>
              <tbody>${resultRows}</tbody>
            </table>
          </div>
          ${unevenWarning}
          ${missingStatsWarning}`;
        })()
        : `<p style="color:var(--text-muted);font-size:0.86rem;">${rules.isHighScore ? `從上方勾選球員後，即時重算兩隊最適 ${rules.starterSlots} 先發週高分 Peak 與 5 項計分數據變化。` : rules.isPoints ? "從上方勾選球員後，即時依貴盟積分權重算出兩隊包裹 FPTS/G 淨變化。" : `從上方勾選球員後，這裡會即時算出兩隊加權 FG%、FT% 與其餘 ${Math.max(0, CATS.length - 2)} 項的場均變化。`}</p>`}
      </section>
      ${window.__BASKETHUB__?.renderTradeMarketPanel ? window.__BASKETHUB__.renderTradeMarketPanel({ research: state.yahooResearch, query: state.tradeMarketSearch, esc }) : ""}
    `;
  }

  // ---------- TAB 4B: WAIVER RADAR, YAHOO TRENDS & LEAGUE TRANSACTIONS ----------
  function renderWaivers() {
    const { teams, faPool, settings } = state.data;
    const rules = getLeagueRules();
    const caps = getLeagueCapabilities(rules);
    const trends = state.trends || {
      updatedAt: "尚未更新",
      summary: { mostAddedCount: 0, mostDroppedCount: 0, mostTradedCount: 0, hotFaCount: 0, dropAlertCount: 0, transactionsCount: 0 },
      mostAdded: [],
      mostDropped: [],
      mostTraded: [],
      transactions: [],
    };
    const tSum = trends.summary || {};

    const existingHasTrade = (trends.transactions || []).some((tx) => tx.type === "trade");
    const extraTradeCount = existingHasTrade ? 0 : (state.data.trades || []).length;
    const totalTxBadgeCount = (tSum.transactionsCount || (trends.transactions || []).length) + extraTradeCount;

    const topToolbar = "";

    // ---- SUB-TAB: L7 / L14 RECENT FORM (HOT & COLD BREAKOUTS) ----
    if (state.waiverSubTab === "form") {
      const rf = state.recentForm;
      if (!rf) {
        return `${topToolbar}<section class="panel"><p class="text-muted">近 7/14 天熱度資料尚未同步。</p></section>`;
      }
      const winKey = state.formWindow === "l14" ? "l14" : "l7";
      const isL14 = winKey === "l14";
      const winLabel = isL14 ? "近 14 天 (L14)" : "近 7 天 (L7)";
      const hotFaList = (isL14 ? (rf.hotFa14 || []) : (rf.hotFa || [])).filter((r) => r[winKey]);
      const hotRisersList = (isL14 ? (rf.hotRisers14 || []) : (rf.hotRisers || [])).filter((r) => r[winKey]);
      const coldOwnedList = (isL14 ? (rf.coldOwned14 || []) : (rf.coldOwned || [])).filter((r) => r[winKey]);
      const mpgRisersList = (isL14 ? (rf.mpgRisers14 || []) : (rf.mpgRisers7 || [])).filter((r) => r[winKey]);
      const nmuList = computeNextManUp(14, state.nmuFaOnly);
      const boardMeta = {
        hotFa: { list: hotFaList, title: `💎 ${winLabel} 最燙 FA 撿漏雷達（Top ${hotFaList.length}）`, desc: `${rules.isUniversal ? "全 NBA" : "本盟目前為自由球員、"} ${winLabel}穩定出賽且無長傷／非現役的健康即戰力（已排除低迷冷卻球員），依 ${winLabel} ${esc(rules.catLabel)} 表現排序！` },
        hotRisers: { list: hotRisersList, title: `🔥 ${winLabel} 全聯盟飆升榜（Hot Risers）`, desc: `${winLabel}排名明顯躍升或上場時間大幅增加的發燙球員，搶在盟友之前鎖定先發上位者。` },
        mpgRisers: { list: mpgRisersList, title: `⏱️ ${winLabel} 上場時間暴漲專榜（Playing Time Trends）`, desc: `依「${winLabel} MPG 減去本季平均 MPG」排序，比得分更早捕捉先發上位與輪換擴張訊號！` },
        coldOwned: { list: coldOwnedList, title: `❄️ ${winLabel} 近期低迷警示（Cold Owned）`, desc: `已被持有但${winLabel}排名大幅滑落或上場時間縮水的球員，可作為買低談判清單或陣容止損檢查。` },
        nmu: { list: [], title: `🏥 Next Man Up｜傷兵替補受益完整雷達（${nmuList.length} 組）`, desc: `自動交叉比對今日 Out / Doubtful 主力傷兵與同隊同位置健康替補（預設只看可撿 FA，可切換含已持有隊友）。` },
      };
      const cur = boardMeta[state.formBoard] || boardMeta.hotFa;

      if (state.formBoard === "nmu") {
        const nmuCardsHtml = nmuList.map((item) => `
          <div class="nmu-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div class="player-cell">
                ${playerAvatar(item.injured.player, item.injured.nbaTeam, "sm")}
                <div>
                  <div style="font-size:0.84rem;font-weight:800;">🏥 ${playerNameLink(item.injured.player, item.injured.yahooId)} <span class="pill pill-red">${esc(item.injured.status)}</span>${item.injured.playingToday ? ` <span class="pill pill-green">今日賽</span>` : ""}</div>
                  <div class="muted-xs">${esc(item.injured.nbaTeam)} · ${esc(item.injured.positions)} · 原排 #${item.injured.rank ?? "—"} · ${item.injured.mpg ? `${item.injured.mpg.toFixed(1)}m` : ""}</div>
                </div>
              </div>
              <span class="dim-xs">${esc(item.injured.owner || "FA")}</span>
            </div>
            ${item.injured.comment ? `<div class="muted-xs">${esc(item.injured.comment)}</div>` : ""}
            <div style="display:flex;flex-direction:column;gap:5px;">
              ${item.beneficiaries.map((b) => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 9px;border-radius:8px;background:rgba(2,6,23,0.55);font-size:0.76rem;flex-wrap:wrap;">
                  <div>
                    <strong class="text-green">↳ ${playerNameLink(b.player, b.yahooId)}</strong>
                    ${b.depthBackupRank ? `<span class="pill pill-blue depth-badge">📊 深度表 ${esc(b.depthPos)} #${b.depthBackupRank}</span>` : ""}
                    ${renderDvpBadgeForPlayer(b.nbaTeam, b.positions)}${renderMomentumPill(b)}
                    <span class="text-muted">(${esc(b.positions)} · #${b.rank ?? "—"}${b.mpgDelta7 != null ? ` · L7 ${b.mpgDelta7 >= 0 ? "+" : ""}${b.mpgDelta7.toFixed(1)}m` : ""}${b.l7Pts != null ? ` · ${fmtAvg(b.l7Pts)}分` : ""})</span>
                  </div>
                  ${b.isAvailable
                    ? (caps.showWaiverSimulator
                      ? `<button class="btn" style="padding:2px 8px;font-size:0.75rem;color:#6ee7b7;border-color:rgba(16,185,129,0.4);" data-jump-fa="${esc(b.player)}">FA · ⚡試算</button>`
                      : `<span class="pill pill-green">FA</span>`)
                    : `<button class="team-name-btn" data-roster-team="${b.teamId}" style="font-size:0.75rem;color:#7dd3fc;">🏀 ${esc(b.owner)}</button>`}
                </div>`).join("")}
            </div>
          </div>`).join("");

        return `
          ${topToolbar}
          <section class="panel">
            <div class="section-head">
              <div>
                <h3 class="section-title">${cur.title}</h3>
                <p class="section-sub">${cur.desc}</p>
              </div>
              <div class="segmented" id="formBoardSwitch">
                <button class="" data-fboard="hotFa">💎 爆發 FA (${hotFaList.length})</button>
                <button class="" data-fboard="hotRisers">🔥 全盟飆升 (${hotRisersList.length})</button>
                <button class="" data-fboard="mpgRisers">⏱️ 時間暴漲 (${mpgRisersList.length})</button>
                <button class="" data-fboard="coldOwned">❄️ 近期低迷 (${coldOwnedList.length})</button>
                <button class="active" data-fboard="nmu">🏥 Next Man Up (${nmuList.length})</button>
              </div>
            </div>
            <div class="segmented" id="nmuScopeSwitch" style="margin-bottom:12px;">
              <button type="button" class="${state.nmuFaOnly ? "active" : ""}" data-nmufa="1">🟢 只看可撿 FA</button>
              <button type="button" class="${!state.nmuFaOnly ? "active" : ""}" data-nmufa="0">🏀 含已持有隊友</button>
            </div>
            ${nmuCardsHtml ? `<div class="nmu-grid">${nmuCardsHtml}</div>` : `<p class="text-muted">目前無符合條件的傷兵替補組別（可切換為「含已持有隊友」查看全隊情報）。</p>`}
          </section>`;
      }
      const formRows = cur.list.map((r, idx) => {
        const w = r[winKey];
        if (!w) return "";
        const rDelta = winKey === "l14" ? r.rankDelta14 : r.rankDelta7;
        const mDelta = winKey === "l14" ? r.mpgDelta14 : r.mpgDelta7;
        const rDeltaHtml = rDelta == null ? "—" : rDelta > 0 ? `<span class="delta-pos">+${rDelta} ↑</span>` : rDelta < 0 ? `<span class="delta-neg">${rDelta} ↓</span>` : `<span class="delta-zero">0</span>`;
        const mDeltaHtml = mDelta == null ? "—" : mDelta > 0 ? `<span class="delta-pos">+${mDelta.toFixed(1)}m</span>` : mDelta < 0 ? `<span class="delta-neg">${mDelta.toFixed(1)}m</span>` : `<span class="delta-zero">0</span>`;
        const ownerCell = r.isAvailable
          ? (caps.showWaiverSimulator
            ? `<button class="btn" style="padding:3px 9px;font-size:0.75rem;border-color:rgba(16,185,129,0.45);color:#6ee7b7;" data-jump-fa="${esc(r.player)}">FA · ⚡試算</button>`
            : `<span class="pill pill-green">FA</span>`)
          : `<button class="team-name-btn" data-roster-team="${r.teamId}" style="font-size:0.78rem;color:#7dd3fc;">🏀 ${esc(r.owner)}</button>`;
        const tempBadge = r.temp === "hot" ? `<span class="pill pill-green">🔥</span>` : r.temp === "cold" ? `<span class="pill pill-red">❄️</span>` : "";
        return `
          <tr>
            <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
            <td class="align-left">
              <div class="player-cell">
                ${playerAvatar(r.player, r.nbaTeam, "sm")}
                <div>
                  <div style="font-weight:700;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                    ${playerNameLink(r.player, r.yahooId)}${tempBadge}${r.status ? `<span class="pill ${isOutStatus(r.status) ? "pill-red" : "pill-amber"}">${esc(r.status)}</span>` : ""}
                  </div>
                  <div class="muted-xs">${esc(r.nbaTeam)} · ${esc(r.positions)} · 季排 #${r.seasonRank ?? "—"}${playerExtLinks(r.player, r.yahooId)}</div>
                </div>
              </div>
            </td>
            <td class="align-left">${ownerCell}</td>
            <td class="num"><strong>#${w.rank ?? "—"}</strong></td>
            <td class="num">${rDeltaHtml}</td>
            <td class="num">${w.gp}</td>
            <td class="num">${w.mpg != null ? w.mpg.toFixed(1) : "—"}</td>
            <td class="num">${mDeltaHtml}</td>
            <td class="num">${fmtPct(w.fgPct)}</td>
            <td class="num">${fmtPct(w.ftPct)}</td>
            <td class="num">${fmtAvg(w.tpm)}</td>
            <td class="num"><strong>${fmtAvg(w.pts)}</strong></td>
            <td class="num">${fmtAvg(w.reb)}</td>
            <td class="num">${fmtAvg(w.ast)}</td>
            <td class="num">${fmtAvg(w.st)}</td>
            <td class="num">${fmtAvg(w.blk)}</td>
            <td class="num">${fmtAvg(w.to)}</td>
          </tr>`;
      }).join("");

      return `
        ${topToolbar}
        <section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">${cur.title}${helpTip("抓取 Yahoo 公開近 7 天 (S_AL7) 與近 14 天 (S_AL14) 場均實戰數據，與整季基準對比排名躍升幅度與上場時間暴漲幅度，幫你比盟友提早發現先發上位撿漏王。")}</h3>
              <p class="section-sub">${cur.desc}｜更新：${esc(rf.updatedAt)}</p>
            </div>
            <div class="flex-wrap-gap">
              <div class="segmented" id="formBoardSwitch">
                <button class="${state.formBoard === "hotFa" ? "active" : ""}" data-fboard="hotFa">💎 爆發 FA (${hotFaList.length})</button>
                <button class="${state.formBoard === "hotRisers" ? "active" : ""}" data-fboard="hotRisers">🔥 全盟飆升 (${hotRisersList.length})</button>
                <button class="${state.formBoard === "mpgRisers" ? "active" : ""}" data-fboard="mpgRisers">⏱️ 時間暴漲 (${mpgRisersList.length})</button>
                <button class="${state.formBoard === "coldOwned" ? "active" : ""}" data-fboard="coldOwned">❄️ 近期低迷 (${coldOwnedList.length})</button>
                <button class="${state.formBoard === "nmu" ? "active" : ""}" data-fboard="nmu">🏥 Next Man Up (${nmuList.length})</button>
              </div>
              <div class="segmented" id="formWindowSwitch">
                <button class="${winKey === "l7" ? "active" : ""}" data-fwin="l7">近 7 天</button>
                <button class="${winKey === "l14" ? "active" : ""}" data-fwin="l14">近 14 天</button>
              </div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="align-left">#</th>
                  <th class="align-left">球員</th>
                  <th class="align-left">${rules.isUniversal ? "我的名單狀態" : "本盟歸屬"}</th>
                  <th>${winLabel} 排</th>
                  <th>vs 整季</th>
                  <th>GP</th>
                  <th>MPG</th>
                  <th>時間 Δ</th>
                  <th>FG%</th>
                  <th>FT%</th>
                  <th>3PTM</th>
                  <th>PTS</th>
                  <th>REB</th>
                  <th>AST</th>
                  <th>ST</th>
                  <th>BLK</th>
                  <th>TO</th>
                </tr>
              </thead>
              <tbody>${formRows || `<tr><td colspan="17" style="text-align:center;color:var(--text-muted);padding:18px;">目前無符合條件球員。</td></tr>`}</tbody>
            </table>
          </div>
        </section>`;
    }

    // ---- SUB-TAB 4: NBA SCHEDULE GRID, LIGHT-NIGHT STREAMING & PLAYOFF W21-23 ----
    if (state.waiverSubTab === "schedule") {
      const sched = state.schedule;
      if (!sched) {
        return `${topToolbar}<section class="panel"><p class="text-muted">賽程資料載入中或尚未同步。</p></section>`;
      }
      const grid = state.schedWeekMode === "next" ? sched.nextWeekGrid : sched.currentWeekGrid;
      const po = sched.playoffs || { weeks: [], nbaTeams: [], dleagueTeams: [] };
      const streamers = (sched.streamingTargets || []).slice(0, 25);

      const streamRows = streamers.map((p, idx) => {
        const availCls = p.availability === "FA" ? "pill-green" : "pill-amber";
        return `
        <tr>
          <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
          <td class="align-left">
            <div class="player-cell">
              ${playerAvatar(p.player, p.nbaTeam, "sm")}
              <div>
                <div style="font-weight:700;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                  ${playerNameLink(p.player, p.yahooId)}${p.status ? `<span class="pill pill-amber">${esc(p.status)}</span>` : ""}${renderGameEnvBadges(p.nbaTeam)}${renderDvpBadgeForPlayer(p.nbaTeam, p.positions)}
                </div>
                <div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)} · #${p.rank}${playerExtLinks(p.player, p.yahooId)}</div>
              </div>
            </div>
          </td>
          <td class="align-left"><span class="pill ${availCls}">${esc(p.availability || "FA")}</span></td>
          <td class="num"><span class="pill pill-green">${p.remGames} 場</span></td>
          <td class="num">${p.remLightGames > 0 ? `<span class="pill pill-amber">${p.remLightGames} 場</span>` : "0"}</td>
          <td class="num">${p.remB2b > 0 ? `<span class="pill pill-blue">${p.remB2b} 組</span>` : "—"}</td>
          <td class="num">${p.nextWeekGames} 場</td>
          <td class="num"><strong>${fmtAvg(p.pts)}</strong></td>
          <td class="num">${fmtAvg(p.tpm)}</td>
          <td class="num">${fmtAvg(p.reb)}</td>
          <td class="num">${fmtAvg(p.ast)}</td>
          <td class="num">${fmtAvg(p.st)}</td>
          <td class="num">${fmtAvg(p.blk)}</td>
          <td class="num"><button class="btn" style="padding:3px 8px;font-size:0.75rem;" data-jump-fa="${esc(p.player)}">⚡ 試算</button></td>
        </tr>`;
      }).join("");

      const dayHeaders = grid.days.map((d) => `
        <th class="${d.isLightNight ? "sched-day-light" : ""} ${d.isToday ? "sched-day-today" : ""}" style="text-align:center;">
          <div>${esc(d.label)} ${esc(d.weekday)}</div>
          <div style="font-size:0.75rem;font-weight:600;opacity:0.9;">${d.gamesCount} 場${d.isLightNight ? " ⭐輕賽日" : ""}</div>
        </th>`).join("");

      const gridRows = grid.teams.map((r) => `
        <tr>
          <td class="align-left"><div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">${playerAvatar(r.team, r.team, "sm")}<strong>${esc(r.team)}</strong>${state.schedWeekMode === "current" ? renderGameEnvBadges(r.team) : ""}</div></td>
          <td class="num"><strong style="color:${r.games >= 4 ? "#34d399" : r.games <= 2 ? "#fb7185" : "inherit"};">${r.games}</strong></td>
          <td class="num"><span class="pill ${r.remGames >= 3 ? "pill-green" : r.remGames <= 1 ? "pill-slate" : "pill-blue"}">${r.remGames}</span></td>
          <td class="num">${r.lightGames > 0 ? `<span class="pill pill-amber">${r.lightGames}</span>` : "0"}</td>
          <td class="num">${r.b2b > 0 ? `${r.b2b}` : "—"}</td>
          ${r.days.map((opp, i) => {
            const d = grid.days[i];
            if (!opp) return `<td style="text-align:center;color:var(--text-dim);opacity:0.35;">—</td>`;
            return `<td style="text-align:center;${d.isPast ? "opacity:0.45;" : ""}" class="sched-cell-play ${d.isLightNight ? "sched-cell-light" : ""}">${esc(opp)}</td>`;
          }).join("")}
        </tr>`).join("");

      const poWeeks = rules.playoffWeeks;
      const getTeamWkVal = (obj, w) => (obj?.byWeek?.[String(w)] ?? obj?.[`w${w}`] ?? 0);
      const poWeekRangeMeta = Array.isArray(po.allWeeks) ? po.allWeeks : [];
      const firstPoMeta = poWeekRangeMeta.find((x) => Number(x.week) === Number(poWeeks[0]));
      const lastPoMeta = poWeekRangeMeta.find((x) => Number(x.week) === Number(poWeeks[poWeeks.length - 1]));
      const poDateSpan = firstPoMeta && lastPoMeta ? `（${firstPoMeta.start.slice(5).replace("-", "/")} – ${lastPoMeta.end.slice(5).replace("-", "/")}）` : "";
      const poWeekHeaders = poWeeks.map((w) => `<th>W${w}</th>`).join("");
      const poHighThreshold = poWeeks.length * 4;
      const poLowThreshold = Math.max(1, poWeeks.length * 3 + 1);

      const dleaguePoList = (po.dleagueTeams || []).map((t) => {
        const weekVals = poWeeks.map((w) => getTeamWkVal(t, w));
        const total = weekVals.reduce((a, b) => a + b, 0);
        return { ...t, weekVals, total };
      }).sort((a, b) => b.total - a.total || a.rank - b.rank);

      const dleaguePoRows = dleaguePoList.map((t, idx) => `
        <tr>
          <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
          <td class="align-left"><button class="team-name-btn" data-roster-team="${t.teamId}" style="font-size:0.82rem;">#${t.rank} ${esc(t.teamName)}</button></td>
          ${t.weekVals.map((v) => `<td class="num">${v}</td>`).join("")}
          <td class="num"><strong style="color:${idx < 3 ? "#34d399" : "#fbbf24"};">${t.total} 場</strong></td>
        </tr>`).join("");

      const nbaPoList = (po.nbaTeams || []).map((r) => {
        const weekVals = poWeeks.map((w) => getTeamWkVal(r, w));
        const total = weekVals.reduce((a, b) => a + b, 0);
        return { ...r, weekVals, total };
      }).sort((a, b) => b.total - a.total || a.team.localeCompare(b.team));

      const nbaPoRows = nbaPoList.map((r) => `
        <tr>
          <td class="align-left"><div style="display:flex;align-items:center;gap:6px;">${playerAvatar(r.team, r.team, "sm")}<strong>${esc(r.team)}</strong></div></td>
          ${r.weekVals.map((v) => `<td class="num">${v}</td>`).join("")}
          <td class="num"><span class="pill ${r.total >= poHighThreshold ? "pill-green" : r.total <= poLowThreshold ? "pill-red" : "pill-blue"}">${r.total} 場</span></td>
        </tr>`).join("");

      return `
        ${topToolbar}
        ${rules.maxMoves === 0 ? "" : `<section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">🔥 本週剩餘最佳 Streaming FA 推薦榜（Top ${streamers.length}）</h3>
              <p class="section-sub">綜合「本週剩餘場數 + 輕賽日（≤6 場，先發不卡位）+ B2B 連戰 + Yahoo 排名」排序，並標註今日 ESPN 盤口高分（🔥 O/U）與大讓分風險（⚠️ 分差），${rules.isUniversal ? "供全 NBA 賽程補場參考。" : `幫你把${rules.maxMoves === null ? "每週撿人" : `每週 ${esc(rules.maxMovesLabel)} 撿人`}配額用到極致！`}${rules.isWeeklyLock ? " 🔒 週鎖聯盟提醒：本週撿人下週一生效。" : ""}</p>
            </div>
            <span class="pill pill-blue">賽程基準（EST）：${esc(sched.todayEst)}</span>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="align-left">#</th><th class="align-left">可用 FA / W</th><th class="align-left">狀態</th>
                  <th>剩餘場</th><th>輕賽日</th><th>B2B</th><th>下週場</th>
                  <th>PTS</th><th>3PTM</th><th>REB</th><th>AST</th><th>ST</th><th>BLK</th><th>動作</th>
                </tr>
              </thead>
              <tbody>${streamRows}</tbody>
            </table>
          </div>
        </section>`}

        <section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">📅 NBA 30 隊每週賽程網格（${esc(grid.startDate)} ～ ${esc(grid.endDate)}）</h3>
              <p class="section-sub">金色標記為「⭐ 輕賽日（全聯盟 ≤6 場比賽）」，通常陣容會有空位，是最佳撿人補場日。</p>
            </div>
            <div class="segmented" id="schedWeekSwitch">
              <button class="${state.schedWeekMode === "current" ? "active" : ""}" data-sweek="current">本週賽程（W${sched.currentWeek}）</button>
              <button class="${state.schedWeekMode === "next" ? "active" : ""}" data-sweek="next">下週預覽（W${sched.currentWeek + 1}）</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="align-left">球隊</th><th>總場</th><th>剩餘</th><th>輕賽日</th><th>B2B</th>
                  ${dayHeaders}
                </tr>
              </thead>
              <tbody>${gridRows}</tbody>
            </table>
          </div>
        </section>

        ${(() => {
          const dvp = state.dvp;
          const bh = window.__BASKETHUB__;
          if (!dvp || !dvp.teams || !bh?.sortDvpTeams) return "";
          const activePos = state.dvpSort?.pos || "PG";
          const dir = state.dvpSort?.dir || "desc";
          const sortedTeams = bh.sortDvpTeams(dvp, activePos, dir);
          const posKeys = ["PG", "SG", "SF", "PF", "C"];
          const dvpRows = sortedTeams.map((row) => {
            const ovCls = row.overallRank <= 6 ? "pill-red" : row.overallRank >= 25 ? "pill-green" : "pill-slate";
            const cells = posKeys.map((pk) => {
              const info = row.positions?.[pk];
              if (!info) return `<td class="num">—</td>`;
              const cls = info.rank <= 6 ? "pill-red" : info.rank >= 25 ? "pill-green" : "pill-slate";
              const tip = `${row.team} 對 ${pk} 場均失 ${info.pts}P / ${info.reb}R / ${info.ast}A / ${info.tpm} 3PM (FG% ${fmtPct(info.fgPct)})`;
              return `<td class="num" title="${esc(tip)}"><span class="pill ${cls}">#${info.rank}</span><div class="cell-vol">${info.pts}P · ${info.reb}R</div></td>`;
            }).join("");
            return `
              <tr>
                <td class="align-left"><div style="display:flex;align-items:center;gap:6px;">${playerAvatar(row.team, row.team, "sm")}<strong>${esc(row.team)}</strong></div></td>
                <td class="num"><span class="pill ${ovCls}">#${row.overallRank}</span></td>
                ${cells}
              </tr>`;
          }).join("");
          const sortBtns = [...posKeys, "OVERALL"].map((pk) => {
            const lbl = pk === "OVERALL" ? "綜合" : pk;
            const isAct = activePos === pk;
            return `<button class="${isAct ? "active" : ""}" data-dvp-pos="${pk}">${lbl}${isAct ? (dir === "desc" ? " 🟢軟防先" : " 🔴硬仗先") : ""}</button>`;
          }).join("");
          return `
            <section class="panel" id="dvpMatrixPanel">
              <div class="section-head">
                <div>
                  <h3 class="section-title">🛡️ NBA 30 隊 × 5 位置 DvP 防位強弱表（近 ${dvp.windowDays || 21} 天）</h3>
                  <p class="section-sub">🟢 #25–#30 代表對該位置防守最鬆散（對位利多，Streaming 加分）；🔴 #1–#6 代表最硬仗防線。點選位置可切換排序方向。</p>
                </div>
                <div class="segmented" id="dvpPosSwitch">${sortBtns}</div>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th class="align-left">NBA 隊</th><th>綜合</th><th>PG</th><th>SG</th><th>SF</th><th>PF</th><th>C</th></tr></thead>
                  <tbody>${dvpRows}</tbody>
                </table>
              </div>
            </section>`;
        })()}

        ${caps.showPlayoffs ? `<section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">🏆 ${esc(rules.leagueName)} 季後賽 Week ${poWeeks.join("–")}${esc(poDateSpan)} 賽程強度對照</h3>
              <p class="section-sub">季後賽 Week ${poWeeks.join("–")} · 排除 ${rules.hasIlPlus ? "IL/IL+" : "IL"}</p>
            </div>
          </div>
          <div class="two-col-grid">
            <div>
              <h4 style="font-size:0.88rem;font-weight:800;margin-bottom:8px;">🏀 ${esc(rules.leagueName)} ${rules.numTeams} 隊現役陣容季後賽總場次</h4>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th class="align-left">#</th><th class="align-left">球隊</th>${poWeekHeaders}<th>${poWeeks.length} 週合計</th></tr></thead>
                  <tbody>${dleaguePoRows}</tbody>
                </table>
              </div>
            </div>
            <div>
              <h4 style="font-size:0.88rem;font-weight:800;margin-bottom:8px;">📊 NBA 30 隊季後賽 W${poWeeks[0]}–${poWeeks[poWeeks.length - 1]} 場次排行</h4>
              <div class="table-wrap" style="max-height:460px;overflow-y:auto;">
                <table class="data-table">
                  <thead><tr><th class="align-left">NBA 隊</th>${poWeekHeaders}<th>${poWeeks.length} 週合計</th></tr></thead>
                  <tbody>${nbaPoRows}</tbody>
                </table>
              </div>
            </div>
          </div>
        </section>` : ""}`;
    }

    // ---- SUB-TAB 2: YAHOO GLOBAL TRENDS (MOST ADDED / DROPPED / TRADED) ----
    if (state.waiverSubTab === "trends") {
      const boardMap = {
        added: { list: trends.mostAdded || [], title: "📈 Yahoo 全球狂撿飆升 Top 50（Most Added）", desc: "全球 Yahoo 玩家近期最多人 Add 的球員，綠色按鈕代表本盟目前還是 FA，點一下立刻進試算機！" },
        dropped: { list: trends.mostDropped || [], title: "📉 Yahoo 全球狂丟跳水 Top 50（Most Dropped）", desc: "全球玩家近期大量釋出的球員；若標示本盟球隊名稱，建議檢查是否因傷報銷或輪換縮水需要止損。" },
        traded: { list: trends.mostTraded || [], title: "🔁 Yahoo 全球交易熱度 Top 50（Most Traded）", desc: "全球玩家近期最頻繁出現在交易包裹中的球員，可作為交易市場熱度參考。" },
      };
      const curBoard = boardMap[state.trendBoard] || boardMap.added;
      const filteredTrends = curBoard.list.filter((p) => {
        if (state.trendAvailFilter === "available") return p.isAvailable;
        if (state.trendAvailFilter === "owned") return !p.isAvailable;
        return true;
      });

      const trendRows = filteredTrends.map((p, idx) => {
        const stBadge = ["O", "INJ", "OFS"].includes(p.status)
          ? `<span class="pill pill-red">${esc(p.status)}</span>`
          : ["Q", "D", "GTD"].includes(p.status)
            ? `<span class="pill pill-amber">${esc(p.status)}</span>`
            : p.status === "NA"
              ? `<span class="pill pill-slate">NA</span>`
              : "";
        const ownerCell = p.isAvailable
          ? (caps.showWaiverSimulator
            ? `<button class="btn" style="padding:3px 9px;font-size:0.75rem;border-color:rgba(16,185,129,0.45);color:#6ee7b7;" data-jump-fa="${esc(p.player)}">${esc(p.owner || "FA")} · ⚡試算</button>`
            : `<span class="pill pill-green">${esc(p.owner || "FA")}</span>`)
          : `<button class="team-name-btn" data-roster-team="${p.teamId}" style="font-size:0.8rem;color:#7dd3fc;">🏀 ${esc(p.owner)}</button>`;
        const netCls = p.netAdds > 0 ? "delta-pos" : p.netAdds < 0 ? "delta-neg" : "delta-zero";
        const netTxt = p.netAdds > 0 ? `+${p.netAdds.toLocaleString()}` : p.netAdds.toLocaleString();
        return `
          <tr>
            <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
            <td class="align-left">
              <div class="player-cell">
                ${playerAvatar(p.player, p.nbaTeam, "md")}
                <div>
                  <div style="font-weight:700;display:flex;align-items:center;gap:5px;">
                    ${playerNameLink(p.player, p.yahooId)}${stBadge}
                  </div>
                  <div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)}${p.rank ? ` · Rank #${p.rank}` : ""}${playerExtLinks(p.player, p.yahooId)}</div>
                </div>
              </div>
            </td>
            <td class="align-left">${ownerCell}</td>
            <td class="num" style="color:#6ee7b7;font-weight:700;">+${Number(p.adds || 0).toLocaleString()}</td>
            <td class="num" style="color:#fda4af;font-weight:700;">-${Number(p.drops || 0).toLocaleString()}</td>
            <td class="num">${Number(p.trades || 0).toLocaleString()}</td>
            <td class="num"><span class="${netCls}">${netTxt}</span></td>
            <td class="num">${p.pctRos != null ? `${p.pctRos}%` : "—"} <span style="color:var(--text-dim);font-size:0.75rem;">/ ${p.pctStart != null ? `${p.pctStart}%` : "—"}</span></td>
            <td class="num">${fmtPct(p.fgPct)}</td>
            <td class="num">${fmtAvg(p.tpm)}</td>
            <td class="num"><strong>${fmtAvg(p.pts)}</strong></td>
            <td class="num">${fmtAvg(p.reb)}</td>
            <td class="num">${fmtAvg(p.ast)}</td>
            <td class="num">${fmtAvg(p.st)}</td>
            <td class="num">${fmtAvg(p.blk)}</td>
          </tr>`;
      }).join("");

      return `
        ${topToolbar}
        <section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">${curBoard.title}</h3>
              <p class="section-sub">${curBoard.desc}</p>
            </div>
            <span class="pill pill-blue">趨勢同步：${esc(trends.updatedAt || "—")}</span>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
            <div class="segmented" id="trendBoardSwitch">
              <button class="${state.trendBoard === "added" ? "active" : ""}" data-tboard="added">📈 狂撿飆升 (${(trends.mostAdded || []).length})</button>
              <button class="${state.trendBoard === "dropped" ? "active" : ""}" data-tboard="dropped">📉 狂丟跳水 (${(trends.mostDropped || []).length})</button>
              <button class="${state.trendBoard === "traded" ? "active" : ""}" data-tboard="traded">🔁 交易熱度 (${(trends.mostTraded || []).length})</button>
            </div>
            <div class="segmented" id="trendAvailSwitch">
              <button class="${state.trendAvailFilter === "all" ? "active" : ""}" data-tavail="all">全部 (${curBoard.list.length})</button>
              <button class="${state.trendAvailFilter === "available" ? "active" : ""}" data-tavail="available">🟢 只看本盟 FA (${curBoard.list.filter((p) => p.isAvailable).length})</button>
              <button class="${state.trendAvailFilter === "owned" ? "active" : ""}" data-tavail="owned">🏀 本盟有人持有 (${curBoard.list.filter((p) => !p.isAvailable).length})</button>
            </div>
          </div>

          ${filteredTrends.length ? `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="align-left">#</th>
                    <th class="align-left">球員</th>
                    <th class="align-left">${rules.isUniversal ? "我的名單狀態" : `${esc(rules.leagueName)} 歸屬`}</th>
                    <th>Adds</th>
                    <th>Drops</th>
                    <th>Trades</th>
                    <th>淨增減</th>
                    <th>Ros% / Start%</th>
                    <th>FG%</th>
                    <th>3PTM</th>
                    <th>PTS</th>
                    <th>REB</th>
                    <th>AST</th>
                    <th>ST</th>
                    <th>BLK</th>
                  </tr>
                </thead>
                <tbody>${trendRows}</tbody>
              </table>
            </div>` : `<p style="color:var(--text-muted);text-align:center;padding:18px 0;">目前篩選條件下沒有符合的趨勢球員。</p>`}
        </section>
        ${window.__BASKETHUB__?.renderResearchTrendsSection ? window.__BASKETHUB__.renderResearchTrendsSection({ research: state.yahooResearch, esc, playerNameLink }) : ""}
      `;
    }

    // ---- SUB-TAB 3: D-LEAGUE RECENT TRANSACTIONS (ADD / DROP / WAIVER / TRADE) ----
    if (state.waiverSubTab === "tx") {
      const parseTradePlayerLabel = (raw) => {
        const m = String(raw || "").match(/^(.+?)\s*\(([A-Z]{2,3})\s*-\s*([A-Z,]+)\)\s*$/);
        if (m) return { player: m[1].trim(), nbaTeam: m[2], positions: m[3] };
        const clean = String(raw || "").trim();
        return { player: clean, nbaTeam: state.playerTeamMap.get(clean.toLowerCase()) || "", positions: "" };
      };
      const leagueTradesAsTx = (state.data.trades || []).map((tr) => {
        const ta = getTeamById(tr.teamAId);
        const tb = getTeamById(tr.teamBId);
        return {
          type: "trade",
          timestamp: tr.date,
          teamId: ta.id,
          teamName: `${ta.name} ⇄ ${tb.name}`,
          teams: [
            { teamId: ta.id, teamName: ta.name },
            { teamId: tb.id, teamName: tb.name },
          ],
          moves: [
            ...(tr.teamAReceived || []).map((pn) => {
              const info = parseTradePlayerLabel(pn);
              return { action: "trade", ...info, status: "", source: `${ta.name} 獲得` };
            }),
            ...(tr.teamBReceived || []).map((pn) => {
              const info = parseTradePlayerLabel(pn);
              return { action: "trade", ...info, status: "", source: `${tb.name} 獲得` };
            }),
          ],
        };
      });
      const allTxSource = existingHasTrade ? (trends.transactions || []) : [...(trends.transactions || []), ...leagueTradesAsTx];

      const txItems = allTxSource.filter((tx) => {
        if (state.txTeamId !== "ALL") {
          const tid = Number(state.txTeamId);
          if (tx.teamId !== tid && !(tx.teams || []).some((t) => t.teamId === tid)) return false;
        }
        if (state.txTypeFilter === "add") return tx.moves.some((m) => m.action === "add");
        if (state.txTypeFilter === "drop") return tx.moves.some((m) => m.action === "drop");
        if (state.txTypeFilter === "trade") return tx.type === "trade";
        return true;
      });

      const availSet = new Set(
        ((state.allPlayers && state.allPlayers.players) || [])
          .filter((p) => p.isAvailable)
          .map((p) => p.player)
      );

      const txCardsHtml = txItems.length
        ? txItems.map((tx) => {
            const tm = tx.teamId ? getTeamById(tx.teamId) : null;
            const movesHtml = (tx.moves || []).map((mv) => {
              const badge = mv.action === "add"
                ? `<span class="pill pill-green">＋ 撿入</span>`
                : mv.action === "drop"
                  ? `<span class="pill pill-red">－ 釋出</span>`
                  : `<span class="pill pill-purple">⇄ 交易</span>`;
              const inj = isOutStatus(mv.status)
                ? `<span class="pill pill-red">${esc(mv.status)}</span>`
                : isQStatus(mv.status)
                  ? `<span class="pill pill-amber">${esc(mv.status)}</span>`
                  : mv.status
                    ? `<span class="pill pill-slate">${esc(mv.status)}</span>`
                    : "";
              const srcTag = mv.source ? `<span class="dim-xs">(${esc(mv.source)})</span>` : "";
              const simBtn = mv.action === "drop" && availSet.has(mv.player)
                ? `<button class="btn" style="padding:2px 7px;font-size:0.75rem;border-color:rgba(16,185,129,0.4);color:#6ee7b7;" data-jump-fa="${esc(mv.player)}">⚡ 撿漏試算</button>`
                : "";
              return `
                <div class="tx-move-row">
                  ${badge}
                  ${playerAvatar(mv.player, mv.nbaTeam, "sm")}
                  ${playerNameLink(mv.player, mv.yahooId)}
                  <span class="muted-xs">${esc(mv.nbaTeam)}${mv.positions ? ` · ${esc(mv.positions)}` : ""}${playerExtLinks(mv.player, mv.yahooId)}</span>
                  ${inj}
                  ${srcTag}
                  ${simBtn}
                </div>`;
            }).join("");

            return `
              <div class="tx-card">
                <div class="tx-moves">${movesHtml}</div>
                <div class="tx-meta">
                  <div style="display:flex;align-items:center;gap:7px;">
                    ${tm ? avatarImg(tm) : ""}
                    ${tx.teamId
                      ? `<button class="team-name-btn" data-roster-team="${tx.teamId}" style="font-size:0.84rem;">${esc(tx.teamName)}</button>`
                      : `<strong style="font-size:0.84rem;">${esc(tx.teamName)}</strong>`}
                  </div>
                  <span style="font-size:0.75rem;color:var(--text-dim);font-family:var(--font-num);">${esc(tx.timestamp)}</span>
                </div>
              </div>`;
          }).join("")
        : `<p style="color:var(--text-muted);text-align:center;padding:18px 0;">${!rules.isDLeague && !allTxSource.length ? "目前無近期異動紀錄，或此公開聯盟未開放 Transactions 頁面。" : "目前篩選條件下沒有聯盟異動紀錄。"}</p>`;

      const statCorrList = Array.isArray(state.data?.statCorrections) ? state.data.statCorrections : [];
      const statCorrHtml = statCorrList.length
        ? `<section class="panel" id="statCorrectionsPanel" style="margin-bottom:14px;border-color:rgba(245,158,11,0.35);">
            <div class="section-head" style="margin-bottom:8px;">
              <div>
                <h3 class="section-title">⚖️ Yahoo 官方數據修正（Stat Corrections · ${statCorrList.length} 筆）</h3>
                <p class="section-sub">官方賽後補算／更正紀錄；接近的比項（如 FG%、TO、ST、BLK）可能因此翻盤。</p>
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th class="align-left">日期</th><th class="align-left">球員</th><th class="align-left">歸屬</th><th>項目</th><th>異動</th></tr></thead>
                <tbody>${statCorrList.map((sc) => `<tr><td class="align-left">${esc(sc.date)}</td><td class="align-left"><strong>${playerNameLink(sc.player, sc.yahooId)}</strong> <span class="muted-xs">${esc(sc.nbaTeam || "")}</span></td><td class="align-left">${esc(sc.owner || "—")}</td><td class="num">${esc(sc.stat)}</td><td class="num"><strong>${esc(sc.change)}</strong></td></tr>`).join("")}</tbody>
              </table>
            </div>
          </section>`
        : "";
      return `
        ${topToolbar}
        ${statCorrHtml}
        <section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">📋 ${esc(rules.leagueName)} 近期 Add / Drop / Waiver 異動紀錄（顯示 ${txItems.length} 筆）</h3>
              <p class="section-sub">同步自 Yahoo 聯盟 Transactions 頁面；若盟友剛釋出的球員目前在 FA／Waiver 市場，可直接點「⚡ 撿漏試算」！</p>
            </div>
            <span class="pill pill-blue">異動同步：${esc(trends.updatedAt || "—")}</span>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
            <div class="segmented" id="txTypeSwitch">
              <button class="${state.txTypeFilter === "all" ? "active" : ""}" data-txtype="all">全部異動</button>
              <button class="${state.txTypeFilter === "add" ? "active" : ""}" data-txtype="add">＋ 撿人</button>
              <button class="${state.txTypeFilter === "drop" ? "active" : ""}" data-txtype="drop">－ 釋出</button>
              <button class="${state.txTypeFilter === "trade" ? "active" : ""}" data-txtype="trade">⇄ 交易</button>
            </div>
            <select id="txTeamSelect" class="select-control">
              <option value="ALL" ${state.txTeamId === "ALL" ? "selected" : ""}>全部球隊（${rules.numTeams} 隊）</option>
              ${teams.map((t) => `<option value="${t.id}" ${String(state.txTeamId) === String(t.id) ? "selected" : ""}>#${t.rank} ${esc(t.name)}（本季 ${t.moves} 次異動）</option>`).join("")}
            </select>
          </div>

          <div class="tx-list">${txCardsHtml}</div>
        </section>
      `;
    }

    // ---- SUB-TAB 1: DROP/ADD SIMULATOR & FA RADAR ----
    const hsRadarTarget = rules.isHighScore ? getHighScoreEvalTarget() : "standard";
    const enrichRadarPlayer = (p) => {
      if (!rules.isPoints) return p;
      const fp = calcPlayerFpts(p.avg || p, rules.pointWeights);
      if (!rules.isHighScore) return { ...p, fpts: fp };
      const g = getPlayerWeekGames(p, hsRadarTarget);
      const prof = calcHighScoreProfile(p.avg || p, g > 0 ? g : 3.5, rules, p.player);
      return { ...p, fpts: fp, hsPeak: prof.peak, hsMu: prof.muEff, hsSigma: prof.sigma };
    };
    const top75Pool = ((faPool && faPool.players) || []).map(enrichRadarPlayer);
    const allAvailPool = ((state.allPlayers && state.allPlayers.players)
      ? state.allPlayers.players.filter((p) => p.isAvailable)
      : top75Pool).map(enrichRadarPlayer);
    const q = state.waiverSearch.trim().toLowerCase();
    const useFullPool = state.waiverScope === "all" || Boolean(q);
    const pool = useFullPool ? allAvailPool : top75Pool;
    const team = getTeamById(state.waiverTeamId);

    // Droppable order: worst Yahoo rank first
    const droppableRoster = [...team.roster].sort((a, b) => (b.rank ?? 999) - (a.rank ?? 999));
    const isFreeIlAdd = caps.showIlControls && state.waiverDropPlayer === "__IL_FREE__";
    if (!isFreeIlAdd && (!state.waiverDropPlayer || !team.roster.some((p) => p.player === state.waiverDropPlayer))) {
      state.waiverDropPlayer = droppableRoster[0]?.player || null;
    }
    if (!state.waiverAddPlayer || (state.secondaryLoaded && !allAvailPool.some((p) => p.player === state.waiverAddPlayer))) {
      const firstHealthy = top75Pool.find((p) => !p.status) || top75Pool[0] || allAvailPool[0];
      state.waiverAddPlayer = firstHealthy?.player || null;
    }

    const dropObj = isFreeIlAdd ? null : team.roster.find((p) => p.player === state.waiverDropPlayer);
    const addRaw = allAvailPool.find((p) => p.player === state.waiverAddPlayer)
      || top75Pool.find((p) => p.player === state.waiverAddPlayer);
    const addObj = addRaw ? { ...addRaw, avg: addRaw } : null;

    // Select dropdown list: active scope + currently selected player if outside top 75
    const dropdownPool = state.waiverScope === "all"
      ? allAvailPool
      : (addRaw && !top75Pool.some((p) => p.player === addRaw.player) ? [addRaw, ...top75Pool] : top75Pool);

    // Weighted team before & after Drop/Add (or 0-drop IL free-add)
    const beforeW = sumPlayersWeighted(team.roster);
    const afterRoster = [
      ...(isFreeIlAdd ? team.roster : team.roster.filter((p) => p.player !== state.waiverDropPlayer)),
      ...(addObj ? [addObj] : []),
    ];
    const afterW = sumPlayersWeighted(afterRoster);

    const fmtDelta = (cat, diff) => {
      if (diff == null || Number.isNaN(diff) || Math.abs(diff) < 0.0005) return `<span class="delta-zero">0</span>`;
      const isGood = cat.lowerBetter ? diff < 0 : diff > 0;
      const cls = isGood ? "delta-pos" : "delta-neg";
      const sign = diff > 0 ? "+" : "";
      const txt = (cat.key === "fgPct" || cat.key === "ftPct" || cat.key === "tpPct") ? `${sign}${(diff * 100).toFixed(2)}%` : cat.key === "ato" ? `${sign}${diff.toFixed(2)}` : `${sign}${diff.toFixed(1)}`;
      return `<span class="${cls}">${txt}</span>`;
    };

    let wWinCats = 0, wLoseCats = 0;
    const wGains = [], wLosses = [];
    const simRows = (isFreeIlAdd || dropObj) && addObj
      ? CATS.map((cat) => {
          const dv = isFreeIlAdd ? null : dropObj.avg?.[cat.key];
          const av = addObj.avg?.[cat.key];
          const net = afterW[cat.key] != null && beforeW[cat.key] != null ? afterW[cat.key] - beforeW[cat.key] : null;
          if (net != null && Math.abs(net) >= 0.0005) {
            const good = cat.lowerBetter ? net < 0 : net > 0;
            const txt = (cat.key === "fgPct" || cat.key === "ftPct" || cat.key === "tpPct") ? `${net > 0 ? "+" : ""}${(net * 100).toFixed(2)}%` : cat.key === "ato" ? `${net > 0 ? "+" : ""}${net.toFixed(2)}` : `${net > 0 ? "+" : ""}${net.toFixed(1)}`;
            if (good) { wWinCats++; wGains.push(`${cat.label} ${txt}`); }
            else { wLoseCats++; wLosses.push(`${cat.label} ${txt}`); }
          }
          const dTxt = isFreeIlAdd ? "—" : (cat.key === "fgPct" || cat.key === "ftPct" ? fmtPct(dv) : fmtAvg(dv));
          const aTxt = cat.key === "fgPct" || cat.key === "ftPct" ? fmtPct(av) : fmtAvg(av);
          return `
            <tr>
              <td class="align-left"><strong>${cat.label}${cat.lowerBetter ? " ↓" : ""}</strong></td>
              <td class="num" style="color:#fda4af;">${dTxt}</td>
              <td class="num text-green">${aTxt}</td>
              <td class="num">${fmtDelta(cat, net)}</td>
            </tr>`;
        }).join("")
      : "";
    const wTotal = Math.max(1, wWinCats + wLoseCats);
    const wWinPct = ((wWinCats / wTotal) * 100).toFixed(0);
    const wLossPct = ((wLoseCats / wTotal) * 100).toFixed(0);
    let hsWaiverInfo = null;
    if (rules.isHighScore && (isFreeIlAdd || dropObj) && addObj) {
      const target = getHighScoreEvalTarget();
      const bef = solveHighScoreLineup(team.roster || [], rules.starterPositionList, target, rules);
      const afterRoster = [
        ...(team.roster || []).filter((p) => isFreeIlAdd || p.player !== dropObj.player),
        { ...addObj, slot: "BN" },
      ];
      const aft = solveHighScoreLineup(afterRoster, rules.starterPositionList, target, rules);
      hsWaiverInfo = {
        deltaPeak: Number((aft.totalPeak - bef.totalPeak).toFixed(1)),
        boomDelta: aft.boomCount - bef.boomCount,
        target,
      };
    }
    const netWaiverFpts = (rules.isPoints && addObj)
      ? (rules.isHighScore && hsWaiverInfo ? hsWaiverInfo.deltaPeak : ((calcPlayerFpts(addObj.avg, rules.pointWeights) ?? 0) - (dropObj ? (calcPlayerFpts(dropObj.avg, rules.pointWeights) ?? 0) : 0)))
      : null;
    const wBannerCls = rules.isPoints && netWaiverFpts != null
      ? (netWaiverFpts > 0.1 ? "" : netWaiverFpts < -0.1 ? "verdict-neg" : "verdict-even")
      : (wWinCats > wLoseCats ? "" : wWinCats < wLoseCats ? "verdict-neg" : "verdict-even");
    const hsWaiverFptsColor = (v) => (v < -0.1 ? "#fb7185" : "#fbbf24");
    const hsWaiverFptsLabel = (v) => (v > 0.1 ? "✅ 升級先發" : v < -0.1 ? "⚠️ 戰力下滑" : "🪑 僅囤板凳");
    const waiverVerdictHtml = (isFreeIlAdd || dropObj) && addObj ? `
      <div class="verdict-banner ${wBannerCls}">
        <div style="flex:1;min-width:220px;">
          <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;">
            <span style="font-size:0.84rem;font-weight:700;">📋 一句話判讀：${isFreeIlAdd ? `直撿 <strong>${esc(addObj.player)}</strong>` : `丟 <strong>${esc(dropObj.player)}</strong> → <strong>${esc(addObj.player)}</strong>`}</span>
            ${rules.isHighScore && hsWaiverInfo
              ? `<span class="verdict-score-num" style="color:${hsWaiverInfo.deltaPeak > 0 ? "#34d399" : hsWaiverFptsColor(hsWaiverInfo.deltaPeak)};">Optimal Starter Peak Δ ${hsWaiverInfo.deltaPeak >= 0 ? "+" : ""}${hsWaiverInfo.deltaPeak.toFixed(1)}</span>`
              : rules.isPoints && netWaiverFpts != null
                ? `<span class="verdict-score-num" style="color:${netWaiverFpts >= 0 ? "#34d399" : "#fb7185"};">${netWaiverFpts >= 0 ? "+" : ""}${netWaiverFpts.toFixed(1)} FPTS/G</span>`
                : `<span class="verdict-score-num" style="color:${wWinCats > wLoseCats ? "#34d399" : wWinCats < wLoseCats ? "#fb7185" : "#fbbf24"};">升 ${wWinCats} / 降 ${wLoseCats}</span>`}
          </div>
          ${rules.isHighScore && hsWaiverInfo ? `<div class="muted-xs" style="margin-top:4px;">${hsWaiverInfo.deltaPeak === 0 ? "ℹ️ 目前僅坐板凳囤貨（Δ=0，未拉高最適先發短板）" : `破門檻炸分人數變化 ${hsWaiverInfo.boomDelta >= 0 ? "+" : ""}${hsWaiverInfo.boomDelta}`}｜⚠️ 請勿撤下本週已得分先發（否則歸零）</div>` : ""}
          <div class="verdict-meter" aria-hidden="true">
            <div class="verdict-meter-win" style="width:${rules.isPoints && netWaiverFpts != null ? (netWaiverFpts >= 0 ? 100 : 0) : (wWinCats + wLoseCats ? wWinPct : 50)}%;"></div>
            <div class="verdict-meter-loss" style="width:${rules.isPoints && netWaiverFpts != null ? (netWaiverFpts < 0 ? 100 : 0) : (wWinCats + wLoseCats ? wLossPct : 50)}%;"></div>
          </div>
          ${rules.isPoints ? "" : `<div class="verdict-chips">
            ${wGains.slice(0, 4).map((x) => `<span class="pill pill-green">+ ${esc(x)}</span>`).join("")}
            ${wLosses.slice(0, 4).map((x) => `<span class="pill pill-red">- ${esc(x)}</span>`).join("")}
          </div>`}
        </div>
        ${rules.isHighScore && hsWaiverInfo
          ? `<span class="pill ${hsWaiverInfo.deltaPeak > 0.1 ? "pill-green" : hsWaiverInfo.deltaPeak < -0.1 ? "pill-red" : "pill-amber"}">${hsWaiverFptsLabel(hsWaiverInfo.deltaPeak)}</span>`
          : rules.isPoints && netWaiverFpts != null
            ? `<span class="pill ${netWaiverFpts > 0.1 ? "pill-green" : netWaiverFpts < -0.1 ? "pill-red" : "pill-amber"}">${netWaiverFpts > 0.1 ? "✅ 淨賺" : netWaiverFpts < -0.1 ? "⚠️ 略虧" : "⚖️ 相當"}</span>`
            : `<span class="pill ${wWinCats > wLoseCats ? "pill-green" : wWinCats < wLoseCats ? "pill-red" : "pill-amber"}">${wWinCats > wLoseCats && wWinCats >= Math.ceil(CATS.length / 2) ? "✅ 淨賺" : wWinCats < wLoseCats ? "⚠️ 補項用" : "⚖️ 取捨"}</span>`}
      </div>` : "";

    // Filter FA pool
    let filtered = pool.filter((p) => {
      if (state.waiverHealthyOnly && (isInjuredStatus(p.status) || p.status === "NA")) return false;
      if (state.waiverPos !== "ALL" && !String(p.positions || "").split(",").includes(state.waiverPos)) return false;
      if (q && !(p.player.toLowerCase().includes(q) || p.nbaTeam.toLowerCase().includes(q) || p.positions.toLowerCase().includes(q))) return false;
      const pr = state.waiverPreset;
      if (pr === "tpm") return (p.tpm || 0) >= 1.6;
      if (pr === "big") return (p.reb || 0) >= 5.0 || (p.blk || 0) >= 0.9;
      if (pr === "ast") return (p.ast || 0) >= 2.8;
      if (pr === "stl") return (p.st || 0) >= 1.1;
      if (pr === "eff") return ((p.fgPct || 0) >= 0.48 || (p.ftPct || 0) >= 0.85) && (p.to ?? 9) <= 1.2;
      if (pr === "hs_boom") return (p.hsPeak || 0) >= 42;
      if (pr === "hs_pts") return (p.pts || 0) >= 15;
      if (pr === "pts_hi") return (p.fpts || 0) >= 25;
      if (pr === "il") return isOutStatus(p.status) || (rules.hasIlPlus && isQStatus(p.status));
      return true;
    });

    const mult = state.waiverSort.dir === "asc" ? 1 : -1;
    filtered.sort((a, b) => {
      const col = state.waiverSort.col;
      if (col === "rank") return cmpNullable(a.rank, b.rank, mult);
      if (col === "pctRos") return cmpNullable(a.pctRos, b.pctRos, mult);
      return cmpNullable(a[col], b[col], mult);
    });

    const visibleFiltered = filtered.slice(0, state.waiverLimit);
    const hasMoreWaivers = filtered.length > visibleFiltered.length;

    const wArrow = (col) => (state.waiverSort.col === col ? (state.waiverSort.dir === "asc" ? " ▲" : " ▼") : "");
    const ilPreset = caps.showIlControls ? [["il", "🏥 傷兵可直塞 IL"]] : [];
    const presets = rules.isHighScore
      ? [
          ["all", "全部可用"],
          ["hs_boom", "💥 炸分天花板 (Peak≥42)"],
          ["hs_pts", "🔥 得分核心 (PTS≥15)"],
          ["big", "🛡️ 籃板/火鍋"],
          ["ast", "🎯 助攻引擎 (AST≥2.8)"],
          ...ilPreset,
        ]
      : rules.isPoints
        ? [
            ["all", "全部可用"],
            ["pts_hi", "⚡ 高分引擎 (FPTS≥25)"],
            ["big", "🛡️ 籃板/火鍋"],
            ["ast", "🎯 助攻引擎 (AST≥2.8)"],
            ["stl", "🕵️ 抄截專家 (ST≥1.1)"],
            ...ilPreset,
          ]
        : [
            ["all", "全部可用"],
            ["tpm", "🔥 三分專武 (3P≥1.6)"],
            ["big", "🛡️ 籃板/火鍋"],
            ["ast", "🎯 助攻引擎 (AST≥2.8)"],
            ["stl", "🕵️ 抄截專家 (ST≥1.1)"],
            ["eff", "💎 高效低失誤"],
            ...ilPreset,
          ];

    const isWaiverSimOpen = state.waiverSimOpen === null
      ? (typeof window === "undefined" || window.innerWidth > 760)
      : Boolean(state.waiverSimOpen);

    const waiverSimTableHtml = (() => {
      if (!(isFreeIlAdd || dropObj) || !addObj) return "";
      if (rules.isHighScore) {
        const dropSrc = isFreeIlAdd ? null : (dropObj.avg || dropObj);
        const addSrc = addObj.avg || addObj;
        const gDrop = isFreeIlAdd ? 0 : getPlayerWeekGames(dropObj, hsRadarTarget);
        const gAdd = getPlayerWeekGames(addObj, hsRadarTarget);
        const pDrop = isFreeIlAdd ? null : calcHighScoreProfile(dropSrc, gDrop > 0 ? gDrop : 3.5, rules, dropObj.player);
        const pAdd = calcHighScoreProfile(addSrc, gAdd > 0 ? gAdd : 3.5, rules, addObj.player);
        const fD = (v) => v == null || Math.abs(v) < 0.05 ? `<span class="delta-zero">0</span>` : `<span class="${v > 0 ? "delta-pos" : "delta-neg"}">${v > 0 ? "+" : ""}${v.toFixed(1)}</span>`;
        const hsRows = [
          ["PTS", dropSrc?.pts, addSrc?.pts],
          ["REB", dropSrc?.reb, addSrc?.reb],
          ["AST", dropSrc?.ast, addSrc?.ast],
          ["ST", dropSrc?.st, addSrc?.st],
          ["BLK", dropSrc?.blk, addSrc?.blk],
          ["HS 場均 μ", pDrop?.muEff, pAdd?.muEff],
          ["波動 σ", pDrop?.sigma, pAdd?.sigma],
          ["單週 Peak(k)", pDrop?.peak, pAdd?.peak],
        ].map(([lbl, dv, av]) => {
          const diff = av != null ? (Number(av) - (isFreeIlAdd ? 0 : Number(dv || 0))) : null;
          return `<tr><td class="align-left"><strong>${lbl}</strong></td><td class="num" style="color:#fda4af;">${isFreeIlAdd || dv == null ? "—" : Number(dv).toFixed(1)}</td><td class="num text-green">${av != null ? Number(av).toFixed(1) : "—"}</td><td class="num">${fD(diff)}</td></tr>`;
        }).join("");
        return `<div class="table-wrap"><table class="data-table"><thead><tr><th class="align-left">High Score 指標</th><th style="color:#fda4af;">${isFreeIlAdd ? "丟掉：無（IL 空位直撿）" : `丟掉：${esc(dropObj.player)}`}</th><th class="text-green">撿入：${esc(addObj.player)}</th><th>單格淨變化</th></tr></thead><tbody>${hsRows}</tbody></table></div>`;
      }
      if (rules.isPoints) {
        const dropSrc = isFreeIlAdd ? null : (dropObj.avg || dropObj);
        const addSrc = addObj.avg || addObj;
        const fD = (v) => Math.abs(v) < 0.05 ? `<span class="delta-zero">0</span>` : `<span class="${v > 0 ? "delta-pos" : "delta-neg"}">${v > 0 ? "+" : ""}${v.toFixed(1)}</span>`;
        const wRows = Object.entries(rules.pointWeights).map(([k, w]) => {
          const dv = isFreeIlAdd ? 0 : Number(dropSrc?.[k] ?? 0) * Number(w);
          const av = Number(addSrc?.[k] ?? 0) * Number(w);
          return `<tr><td class="align-left"><strong>${esc(k.toUpperCase())}</strong>（×${w}）</td><td class="num" style="color:#fda4af;">${isFreeIlAdd ? "—" : dv.toFixed(1)}</td><td class="num text-green">${av.toFixed(1)}</td><td class="num">${fD(av - dv)}</td></tr>`;
        }).join("");
        const totD = isFreeIlAdd ? 0 : (calcPlayerFpts(dropSrc, rules.pointWeights) ?? 0);
        const totA = calcPlayerFpts(addSrc, rules.pointWeights) ?? 0;
        const totRow = `<tr style="background:rgba(245,158,11,0.09);font-weight:800;"><td class="align-left">總計 FPTS/G</td><td class="num" style="color:#fda4af;">${isFreeIlAdd ? "—" : totD.toFixed(1)}</td><td class="num text-green">${totA.toFixed(1)}</td><td class="num">${fD(totA - totD)}</td></tr>`;
        return `<div class="table-wrap"><table class="data-table"><thead><tr><th class="align-left">積分權重項（FPTS）</th><th style="color:#fda4af;">${isFreeIlAdd ? "丟掉：無（IL 空位直撿）" : `丟掉：${esc(dropObj.player)}`}</th><th class="text-green">撿入：${esc(addObj.player)}</th><th>淨 FPTS 變化</th></tr></thead><tbody>${wRows}${totRow}</tbody></table></div>`;
      }
      if (!simRows) return "";
      return `<div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="align-left">比項</th>
                    <th style="color:#fda4af;">${isFreeIlAdd ? "丟掉：無（IL 空位直撿）" : `丟掉：${esc(dropObj.player)} (#${dropObj.rank || "—"})`}</th>
                    <th class="text-green">撿入：${esc(addObj.player)} (#${addObj.rank || "—"})</th>
                    <th>${esc(team.name)} 整隊加權淨變化</th>
                  </tr>
                </thead>
                <tbody>${simRows}</tbody>
              </table>
            </div>`;
    })();

    const simPanelHtml = !caps.showWaiverSimulator
      ? ""
      : (rules.isUniversal && !caps.hasCustomRoster)
        ? `<section class="panel" style="margin-bottom:16px;">
            <div class="section-head" style="margin-bottom:0;">
              <div>
                <h3 class="section-title">🎯 抓放試算機（Drop vs Add）</h3>
                <p class="section-sub">貼上你的私人名單（純本機儲存），即可模擬丟掉舊將、補進任意 NBA 球員的淨變化。</p>
              </div>
              <button type="button" class="btn btn-primary" data-open-custom-roster="1">✏️ 建立我的陣容</button>
            </div>
          </section>`
        : `<details class="panel sim-collapse" id="waiverSimDetails" style="margin-bottom:16px;" ${isWaiverSimOpen ? "open" : ""}>
            <summary>
              <span>🎯 抓放試算機（${rules.isHighScore ? "Optimal Starter Peak Δ" : rules.isPoints ? "Drop vs Add FPTS/G" : `Drop vs Add 加權 ${esc(rules.catLabel)}`}）</span>
              <span class="sim-collapse-hint"></span>
            </summary>
            <div class="sim-collapse-body">
              <div class="section-head" style="margin-bottom:10px;">
                <p class="section-sub">${rules.isUniversal ? `依你的自訂陣容模擬從全 NBA ${allAvailPool.length} 位球員任選「丟掉 vs 撿入」。` : `每週上限 ${rules.maxMoves == null ? "無上限" : `${rules.maxMoves} 次`}（${esc(rules.weeklyDeadline)}）${rules.maxMovesSeason != null ? ` · 整季上限 ${rules.maxMovesSeason} 次` : ""}；支援從全 NBA ${allAvailPool.length} 位可用 FA/Waiver 任選「丟掉 vs 撿入」。`}${helpTip(rules.isHighScore ? "模擬丟掉舊將、補進目標 FA 後，重算最適先發陣容總週高分 Peak 的淨變化（Δ=0 代表僅坐板凳）。" : rules.isPoints ? "依貴盟積分權重逐項比較丟掉與補進球員的 FPTS/G 淨差。" : "將陣中預計丟掉的球員移除、換入目標 FA 後，以整隊真實出手量加權重算 FG%/FT% 與其餘比項場均淨變化。")}</p>
                <span class="pill pill-blue">FA 池更新：${esc(state.allPlayers?.updatedAt || faPool?.updatedAt || "—")}</span>
              </div>

              <div class="dropadd-bar">
                ${rules.isUniversal ? "" : `<div>
                  <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:4px;font-weight:700;">1. 選擇球隊</div>
                  <select id="waiverTeamSelect" class="select-control" style="width:100%;">
                    ${teams.map((t) => `<option value="${t.id}" ${t.id === team.id ? "selected" : ""}>#${t.rank} ${esc(t.name)}</option>`).join("")}
                  </select>
                </div>`}
                <div>
                  <div style="font-size:0.75rem;color:#fda4af;margin-bottom:4px;font-weight:700;">${rules.isUniversal ? "1." : "2."} 預計丟掉（依隊內末端排序）</div>
                  <select id="waiverDropSelect" class="select-control" style="width:100%;">
                    ${caps.showIlControls ? `<option value="__IL_FREE__" ${isFreeIlAdd ? "selected" : ""}>🆓 免丟人（移傷兵入 IL 空位直撿）</option>` : ""}
                    ${droppableRoster.map((p) => `<option value="${esc(p.player)}" ${!isFreeIlAdd && p.player === state.waiverDropPlayer ? "selected" : ""}>${isCantCutPlayer(p) ? "🔒 " : ""}#${p.rank || "—"} ${esc(p.player)} (${esc(p.slot)}${p.status ? `/${p.status}` : ""})</option>`).join("")}
                  </select>
                </div>
                <div>
                  <div style="font-size:0.75rem;color:#6ee7b7;margin-bottom:4px;font-weight:700;">${rules.isUniversal ? "2." : "3."} 預計撿入（${state.waiverScope === "all" ? `全 NBA ${allAvailPool.length} 人` : `熱門 Top ${top75Pool.length}`}）</div>
                  <select id="waiverAddSelect" class="select-control" style="width:100%;">
                    ${dropdownPool.map((p) => `<option value="${esc(p.player)}" ${p.player === state.waiverAddPlayer ? "selected" : ""}>#${p.rank || "—"} ${esc(p.player)} (${esc(p.nbaTeam)} · ${esc(p.availability)}${p.status ? `/${p.status}` : ""})</option>`).join("")}
                  </select>
                </div>
              </div>

              ${waiverVerdictHtml}
              ${waiverSimTableHtml}
              ${((!isFreeIlAdd && dropObj && dropObj.avg?.pts == null) || (addObj && addObj.avg?.pts == null)) ? `<div style="margin-top:9px;padding:9px 12px;border-radius:10px;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.35);font-size:0.78rem;color:#fde68a;">⚠️ 提醒：${(!isFreeIlAdd && dropObj && dropObj.avg?.pts == null) ? `丟掉的 <strong>${esc(dropObj.player)}</strong>` : ""}${(!isFreeIlAdd && dropObj && dropObj.avg?.pts == null && addObj && addObj.avg?.pts == null) ? " 與 " : ""}${(addObj && addObj.avg?.pts == null) ? `撿入的 <strong>${esc(addObj.player)}</strong>` : ""} 本季尚無出賽數據，下方淨變化僅供參考。</div>` : ""}
            </div>
          </details>`;

    return `
      ${topToolbar}
      <section class="panel" style="padding:12px 16px;margin-bottom:16px;background:linear-gradient(135deg,rgba(16,185,129,0.08),rgba(245,158,11,0.07));border-color:rgba(16,185,129,0.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div style="font-size:0.83rem;">
            <strong class="text-green">🔥 Yahoo 市場即時快報：</strong>
            ${rules.isUniversal
              ? `全球狂撿榜 Top <strong class="text-accent">${(trends.mostAdded || []).length}</strong> 與狂丟榜 Top <strong style="color:#fda4af;">${(trends.mostDropped || []).length}</strong> 即時更新，點右側搶先掌握市場風向！`
              : `全球狂撿榜中有 <strong class="text-accent">${tSum.hotFaCount || 0} 位</strong> 在本盟仍是 FA、狂丟榜中有 <strong style="color:#fda4af;">${tSum.dropAlertCount || 0} 位</strong> 為本盟現役球員，另有近期 <strong style="color:#7dd3fc;">${tSum.transactionsCount || 0} 筆</strong> ${esc(rules.leagueName)} 抓放紀錄。`}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" style="padding:5px 10px;font-size:0.75rem;" data-wtab-jump="trends">看全球狂撿 FA ↗</button>
            ${caps.showLeagueTx ? `<button class="btn" style="padding:5px 10px;font-size:0.75rem;" data-wtab-jump="tx">看盟友近期異動 ↗</button>` : ""}
          </div>
        </div>
      </section>
      ${rules.isContinuousWaivers ? `
        <section class="panel" style="padding:10px 16px;margin-bottom:16px;background:rgba(139,92,246,0.1);border-color:rgba(139,92,246,0.38);">
          <div style="font-size:0.8rem;color:#ddd6fe;line-height:1.55;">
            ⏳ <strong>Continuous Waivers（連續讓渡制）</strong>：本盟無即時秒撿的自由球員（FA），所有市場補人皆須提交 Waiver 申領並於指定結算日統一執行。
          </div>
        </section>` : ""}
      ${rules.isFab ? `
        <section class="panel" style="padding:10px 16px;margin-bottom:16px;background:rgba(245,158,11,0.09);border-color:rgba(245,158,11,0.35);">
          <div style="font-size:0.8rem;color:#fde68a;line-height:1.55;">
            💰 <strong>FAB / FAAB 預算競標聯盟</strong>：剛被釋出進入 Waiver（${esc(settings?.waiverTimeDays ?? 1)} 天）的球員須採盲標出價；建議保留預算給高 ROS%／傷兵回歸的關鍵戰力，日常補場 Streaming 盡量以 <strong>$0</strong> 或自由球員（FA）時段撿取。
          </div>
        </section>` : ""}
      ${(!rules.isUniversal && window.__BASKETHUB__?.renderWaiverWireBanner) ? window.__BASKETHUB__.renderWaiverWireBanner({ waiverWire: state.data?.waiverWire, esc, playerNameLink }) : ""}
      ${simPanelHtml}

      <section class="panel">
        <div class="section-head">
          <div>
            <h2 class="section-title">📡 ${esc(rules.leagueName)} FA / Waiver 雷達（符合 ${filtered.length} / ${pool.length} 人）</h2>
            <p class="section-sub">${q && state.waiverScope !== "all" ? `跨全 NBA ${allAvailPool.length} 人 · ` : ""}${caps.showIlControls ? `${esc(rules.ilSlotSummary)}` : "無 IL 格"}${!rules.isDLeague && !rules.isUniversal ? " · 76 名後請以 Yahoo 為準" : ""}</p>
          </div>
          <div class="flex-wrap-gap">
            <div class="segmented" id="waiverScopeSwitch">
              <button class="${state.waiverScope === "top75" ? "active" : ""}" data-wscope="top75">熱門 Top ${top75Pool.length}</button>
              <button class="${state.waiverScope === "all" ? "active" : ""}" data-wscope="all">全可用 FA (${allAvailPool.length})</button>
            </div>
            <input id="waiverSearchInput" class="input-control" type="search" placeholder="搜尋全 NBA 可用球員 / 隊伍" value="${esc(state.waiverSearch)}" style="min-width:200px;" />
            <select id="waiverPosSelect" class="select-control">
              ${["ALL", "PG", "SG", "SF", "PF", "C"].map((pos) => `<option value="${pos}" ${state.waiverPos === pos ? "selected" : ""}>位置：${pos === "ALL" ? "全部" : pos}</option>`).join("")}
            </select>
            <label class="remember-label">
              <input type="checkbox" id="waiverHealthyChk" ${state.waiverHealthyOnly ? "checked" : ""} />
              只看健康球員
            </label>
            <div class="segmented" id="waiverPer36Switch">
              <button class="${!state.waiverPer36 ? "active" : ""}" data-wper36="0">場均</button>
              <button class="${state.waiverPer36 ? "active" : ""}" data-wper36="1" title="換算每 36 分鐘產能（過濾 MPG < 10）">Per-36</button>
            </div>
          </div>
        </div>

        <div class="filter-chips" id="waiverPresetChips">
          ${presets.map(([k, lbl]) => `<button class="filter-chip ${state.waiverPreset === k ? "active" : ""}" data-wpreset="${k}">${lbl}</button>`).join("")}
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              ${rules.isHighScore
                ? `<tr>
                    <th class="align-left">球員</th>
                    <th class="align-left">狀態</th>
                    <th class="sortable ${state.waiverSort.col === "hsPeak" ? "sorted" : ""}" data-wsort="hsPeak">Peak(k)${wArrow("hsPeak")}</th>
                    <th class="sortable ${state.waiverSort.col === "hsMu" ? "sorted" : ""}" data-wsort="hsMu">HS μ${wArrow("hsMu")}</th>
                    <th class="sortable ${state.waiverSort.col === "rank" ? "sorted" : ""}" data-wsort="rank">Rank${wArrow("rank")}</th>
                    <th class="sortable ${state.waiverSort.col === "pctRos" ? "sorted" : ""}" data-wsort="pctRos">Ros%${wArrow("pctRos")}</th>
                    <th class="sortable ${state.waiverSort.col === "pts" ? "sorted" : ""}" data-wsort="pts">PTS${wArrow("pts")}</th>
                    <th class="sortable ${state.waiverSort.col === "reb" ? "sorted" : ""}" data-wsort="reb">REB${wArrow("reb")}</th>
                    <th class="sortable ${state.waiverSort.col === "ast" ? "sorted" : ""}" data-wsort="ast">AST${wArrow("ast")}</th>
                    <th class="sortable ${state.waiverSort.col === "st" ? "sorted" : ""}" data-wsort="st">ST${wArrow("st")}</th>
                    <th class="sortable ${state.waiverSort.col === "blk" ? "sorted" : ""}" data-wsort="blk">BLK${wArrow("blk")}</th>
                    ${caps.showWaiverSimulator ? `<th>動作</th>` : ""}
                  </tr>`
                : rules.isPoints
                  ? `<tr>
                      <th class="align-left">球員</th>
                      <th class="align-left">狀態</th>
                      <th class="sortable ${state.waiverSort.col === "fpts" ? "sorted" : ""}" data-wsort="fpts">FPTS/G${wArrow("fpts")}</th>
                      <th class="sortable ${state.waiverSort.col === "rank" ? "sorted" : ""}" data-wsort="rank">Rank${wArrow("rank")}</th>
                      <th class="sortable ${state.waiverSort.col === "pctRos" ? "sorted" : ""}" data-wsort="pctRos">Ros%${wArrow("pctRos")}</th>
                      <th class="sortable ${state.waiverSort.col === "pts" ? "sorted" : ""}" data-wsort="pts">PTS${wArrow("pts")}</th>
                      <th class="sortable ${state.waiverSort.col === "reb" ? "sorted" : ""}" data-wsort="reb">REB${wArrow("reb")}</th>
                      <th class="sortable ${state.waiverSort.col === "ast" ? "sorted" : ""}" data-wsort="ast">AST${wArrow("ast")}</th>
                      <th class="sortable ${state.waiverSort.col === "st" ? "sorted" : ""}" data-wsort="st">ST${wArrow("st")}</th>
                      <th class="sortable ${state.waiverSort.col === "blk" ? "sorted" : ""}" data-wsort="blk">BLK${wArrow("blk")}</th>
                      <th class="sortable ${state.waiverSort.col === "to" ? "sorted" : ""}" data-wsort="to">TO${wArrow("to")}</th>
                      ${caps.showWaiverSimulator ? `<th>動作</th>` : ""}
                    </tr>`
                  : `<tr>
                      <th class="align-left">球員</th>
                      <th class="align-left">狀態</th>
                      <th class="sortable ${state.waiverSort.col === "rank" ? "sorted" : ""}" data-wsort="rank">Rank${wArrow("rank")}</th>
                      <th class="sortable ${state.waiverSort.col === "pctRos" ? "sorted" : ""}" data-wsort="pctRos">Ros%${wArrow("pctRos")}</th>
                      <th class="sortable ${state.waiverSort.col === "fgPct" ? "sorted" : ""}" data-wsort="fgPct">FG%${wArrow("fgPct")}</th>
                      <th class="sortable ${state.waiverSort.col === "ftPct" ? "sorted" : ""}" data-wsort="ftPct">FT%${wArrow("ftPct")}</th>
                      <th class="sortable ${state.waiverSort.col === "tpm" ? "sorted" : ""}" data-wsort="tpm">3PTM${wArrow("tpm")}</th>
                      <th class="sortable ${state.waiverSort.col === "pts" ? "sorted" : ""}" data-wsort="pts">PTS${wArrow("pts")}</th>
                      <th class="sortable ${state.waiverSort.col === "reb" ? "sorted" : ""}" data-wsort="reb">REB${wArrow("reb")}</th>
                      <th class="sortable ${state.waiverSort.col === "ast" ? "sorted" : ""}" data-wsort="ast">AST${wArrow("ast")}</th>
                      <th class="sortable ${state.waiverSort.col === "st" ? "sorted" : ""}" data-wsort="st">ST${wArrow("st")}</th>
                      <th class="sortable ${state.waiverSort.col === "blk" ? "sorted" : ""}" data-wsort="blk">BLK${wArrow("blk")}</th>
                      <th class="sortable ${state.waiverSort.col === "to" ? "sorted" : ""}" data-wsort="to">TO${wArrow("to")}</th>
                      ${caps.showWaiverSimulator ? `<th>動作</th>` : ""}
                    </tr>`}
            </thead>
            <tbody>
              ${visibleFiltered.map((p) => {
                const availCls = p.availability === "FA" ? "pill-green" : "pill-amber";
                const stBadge = ["O", "INJ", "OFS"].includes(p.status)
                  ? `<span class="pill pill-red">${esc(p.status)}</span>`
                  : ["Q", "D", "GTD"].includes(p.status)
                    ? `<span class="pill pill-amber">${esc(p.status)}</span>`
                    : p.status === "NA"
                      ? `<span class="pill pill-slate">NA</span>`
                      : "";
                const extraMeta = `${p.gp != null ? ` · ${p.gp}G` : ""}${p.mpg ? ` · ${p.mpg}m` : ""}`;
                const p36 = state.waiverPer36 ? window.__BASKETHUB__?.calcPer36Stats?.(p) : null;
                const dTpm = state.waiverPer36 ? (p36 ? p36.tpm : null) : p.tpm;
                const dPts = state.waiverPer36 ? (p36 ? p36.pts : null) : p.pts;
                const dReb = state.waiverPer36 ? (p36 ? p36.reb : null) : p.reb;
                const dAst = state.waiverPer36 ? (p36 ? p36.ast : null) : p.ast;
                const dSt = state.waiverPer36 ? (p36 ? p36.st : null) : p.st;
                const dBlk = state.waiverPer36 ? (p36 ? p36.blk : null) : p.blk;
                const dTo = state.waiverPer36 ? (p36 ? p36.to : null) : p.to;
                const actTd = caps.showWaiverSimulator ? `<td class="num"><button class="btn" style="padding:4px 9px;font-size:0.75rem;" data-sim-add="${esc(p.player)}">⚡ 試算</button></td>` : "";
                const nameTd = `<td class="align-left">
                      <div class="player-cell">
                        ${playerAvatar(p.player, p.nbaTeam, "md")}
                        <div>
                          <div style="font-weight:700;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                            ${playerNameLink(p.player, p.yahooId)}${stBadge}${renderMomentumPill(p)}
                          </div>
                          <div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)}${esc(extraMeta)}${playerExtLinks(p.player, p.yahooId)}</div>
                        </div>
                      </div>
                    </td>
                    <td class="align-left"><span class="pill ${availCls}">${esc(p.availability)}</span></td>`;
                if (rules.isHighScore) {
                  return `<tr>${nameTd}
                    <td class="num"><strong style="color:#fbbf24;">${p.hsPeak != null ? p.hsPeak.toFixed(1) : "—"}</strong></td>
                    <td class="num">${p.hsMu != null ? p.hsMu.toFixed(1) : "—"}</td>
                    <td class="num">#${p.rank || "—"}</td>
                    <td class="num">${p.pctRos != null ? `${p.pctRos}%` : "—"}</td>
                    <td class="num"><strong>${fmtAvg(dPts)}</strong></td>
                    <td class="num">${fmtAvg(dReb)}</td>
                    <td class="num">${fmtAvg(dAst)}</td>
                    <td class="num">${fmtAvg(dSt)}</td>
                    <td class="num">${fmtAvg(dBlk)}</td>
                    ${actTd}
                  </tr>`;
                }
                if (rules.isPoints) {
                  return `<tr>${nameTd}
                    <td class="num"><strong style="color:#fbbf24;">${p.fpts != null ? p.fpts.toFixed(1) : "—"}</strong></td>
                    <td class="num">#${p.rank || "—"}</td>
                    <td class="num">${p.pctRos != null ? `${p.pctRos}%` : "—"}</td>
                    <td class="num"><strong>${fmtAvg(dPts)}</strong></td>
                    <td class="num">${fmtAvg(dReb)}</td>
                    <td class="num">${fmtAvg(dAst)}</td>
                    <td class="num">${fmtAvg(dSt)}</td>
                    <td class="num">${fmtAvg(dBlk)}</td>
                    <td class="num">${fmtAvg(dTo)}</td>
                    ${actTd}
                  </tr>`;
                }
                return `<tr>${nameTd}
                    <td class="num"><strong>#${p.rank || "—"}</strong></td>
                    <td class="num">${p.pctRos != null ? `${p.pctRos}%` : "—"}</td>
                    <td class="num">${fmtPct(p.fgPct)}</td>
                    <td class="num">${fmtPct(p.ftPct)}</td>
                    <td class="num">${fmtAvg(dTpm)}</td>
                    <td class="num"><strong>${fmtAvg(dPts)}</strong></td>
                    <td class="num">${fmtAvg(dReb)}</td>
                    <td class="num">${fmtAvg(dAst)}</td>
                    <td class="num">${fmtAvg(dSt)}</td>
                    <td class="num">${fmtAvg(dBlk)}</td>
                    <td class="num">${fmtAvg(dTo)}</td>
                    ${actTd}
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
        ${hasMoreWaivers ? `
          <div style="display:flex;justify-content:center;gap:10px;margin-top:14px;flex-wrap:wrap;">
            <button class="btn" id="waiverShowMoreBtn">顯示更多（目前 ${visibleFiltered.length} / ${filtered.length}）</button>
            <button class="btn" id="waiverShowAllBtn">顯示全部 ${filtered.length} 人</button>
          </div>` : ""}
      </section>
    `;
  }

  // ---------- TAB 4C: REAL-TIME NBA PLAYER NEWS ----------
  function renderNews() {
    const { teams } = state.data;
    const rules = getLeagueRules();
    const caps = getLeagueCapabilities(rules);
    const news = state.news || { updatedAt: "尚未抓取", sources: [], items: [], totalItems: 0, rosteredHits: 0, faHits: 0 };
    const items = news.items || [];

    const filtered = items.filter((it) => {
      if (state.newsTeamId !== "ALL") {
        const tid = Number(state.newsTeamId);
        if (!(it.matchedPlayers || []).some((m) => m.status === "rostered" && m.teamId === tid)) return false;
      }
      if (state.newsFilter === "rostered") return it.scope === "rostered";
      if (state.newsFilter === "fa") return it.scope === "fa";
      if (state.newsFilter === "injury") return it.category === "injury";
      if (state.newsFilter === "lineup") return it.category === "lineup";
      return true;
    });

    const catBadge = (c) => {
      if (c === "injury") return `<span class="pill pill-red">🏥 傷兵</span>`;
      if (c === "lineup") return `<span class="pill pill-blue">📋 出賽/先發</span>`;
      if (c === "transaction") return `<span class="pill pill-purple">🔁 異動</span>`;
      return `<span class="pill pill-slate">📰 快訊</span>`;
    };

    const shownNews = state.newsExpanded ? filtered : filtered.slice(0, 6);
    const hasMoreNews = filtered.length > 6;

    const cardsHtml = shownNews.length
      ? shownNews.map((it) => {
          const scopeCls = it.scope === "rostered" ? "scope-rostered" : it.scope === "fa" ? "scope-fa" : "";
          const tags = (it.matchedPlayers || []).map((m) => {
            if (m.status === "rostered") {
              return `<button class="btn" style="padding:3px 9px;font-size:0.75rem;border-color:rgba(56,189,248,0.4);color:#7dd3fc;" data-roster-team="${m.teamId}">🏀 ${esc(m.player)} · ${esc(m.teamName)}</button>`;
            }
            return caps.showWaiverSimulator
              ? `<button class="btn" style="padding:3px 9px;font-size:0.75rem;border-color:rgba(16,185,129,0.45);color:#6ee7b7;" data-jump-fa="${esc(m.player)}">🟢 熱門 FA：${esc(m.player)}${m.rank ? ` (#${m.rank})` : ""}</button>`
              : `<span class="pill pill-green">🟢 ${esc(m.player)}${m.rank ? ` (#${m.rank})` : ""}</span>`;
          }).join("");

          return `
            <article class="news-card ${scopeCls}">
              <div class="news-top">
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                  ${catBadge(it.category)}
                  <span class="pill pill-slate">${esc(it.source)}</span>
                </div>
                <span style="font-size:0.75rem;color:var(--text-dim);font-family:var(--font-num);">${esc(it.publishedAt || "")}</span>
              </div>
              <h3 class="news-title">
                ${safeHttpUrl(it.url) ? `<a href="${esc(safeHttpUrl(it.url))}" target="_blank" rel="noopener noreferrer">${esc(it.title)} ↗</a>` : esc(it.title)}
              </h3>
              ${it.summary ? `<p class="news-summary">${esc(it.summary)}</p>` : ""}
              ${tags ? `<div class="news-tags">${tags}</div>` : ""}
            </article>`;
        }).join("")
      : `<div class="panel" style="text-align:center;color:var(--text-muted);">目前篩選條件下沒有對應的 NBA 球員動態。</div>`;

    const chips = [
      ["all", `全部動態 (${items.length})`],
      ["rostered", rules.isUniversal ? `🏀 我的陣容相關 (${news.rosteredHits || 0})` : `🏀 聯盟球員相關 (${news.rosteredHits || 0})`],
      ["fa", `🟢 熱門 FA 機會 (${news.faHits || 0})`],
      ["injury", "🏥 傷兵快訊"],
      ["lineup", "📋 先發與上場動態"],
    ];

    return `
      <section class="panel">
        <div class="section-head">
          <div>
            <h2 class="section-title">📰 NBA 即時傷兵與球員動態（自動比對聯盟歸屬）</h2>
            <p class="section-sub">${esc((news.sources || []).join(" / ") || "Rotowire / CBS / RealGM")} · 每小時更新</p>
          </div>
          <span class="pill pill-green">動態更新：${esc(news.updatedAt || "—")}</span>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
          <div class="filter-chips mb-0" id="newsFilterChips">
            ${chips.map(([k, lbl]) => `<button class="filter-chip ${state.newsFilter === k ? "active" : ""}" data-nfilter="${k}">${lbl}</button>`).join("")}
          </div>
          ${rules.isUniversal ? "" : `<select id="newsTeamSelect" class="select-control">
            <option value="ALL" ${state.newsTeamId === "ALL" ? "selected" : ""}>全部球隊（全聯盟視角）</option>
            ${teams.map((t) => `<option value="${t.id}" ${String(state.newsTeamId) === String(t.id) ? "selected" : ""}>只看：#${t.rank} ${esc(t.name)}</option>`).join("")}
          </select>`}
        </div>

        <div class="news-grid">${cardsHtml}</div>
        ${hasMoreNews ? `<div class="glossary-more-wrap"><button type="button" class="btn" id="toggleNewsBtn">${state.newsExpanded ? "收合動態列表 ▲" : `展開全部 ${filtered.length} 則動態 ▾`}</button></div>` : ""}
      </section>
    `;
  }

  // ---------- TAB 5: ROSTERS & ALL-LEAGUE / FULL NBA PLAYER RANKINGS ----------
  function renderRosters() {
    const { teams } = state.data;
    const rules = getLeagueRules();
    const caps = getLeagueCapabilities(rules);
    if (rules.isUniversal && state.rosterViewMode === "team") state.rosterViewMode = "allnba";
    if (!caps.showKeeperControls && state.rosterFilter === "keeper") state.rosterFilter = "all";
    const query = state.playerSearch.trim().toLowerCase();

    const leaguePlayers = [];
    for (const t of teams) {
      for (const p of t.roster) {
        leaguePlayers.push({ team: t, isAvailable: false, owner: t.name, ...p });
      }
    }

    const fullNbaPlayers = (state.allPlayers && state.allPlayers.players)
      ? state.allPlayers.players.map((p) => ({
          ...p,
          team: p.teamId ? getTeamById(p.teamId) : null,
          avg: {
            fgm: p.fgm, fga: p.fga, fgPct: p.fgPct,
            ftm: p.ftm, fta: p.fta, ftPct: p.ftPct,
            tpm: p.tpm, pts: p.pts, reb: p.reb, ast: p.ast, st: p.st, blk: p.blk, to: p.to,
          },
        }))
      : leaguePlayers;

    const rArrow = (sortObj, col) => (sortObj.col === col ? (sortObj.dir === "asc" ? " ▲" : " ▼") : "");

    function renderPlayerTable(list, showOwner, sortKeyAttr, sortObj) {
      return `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                ${showOwner ? `<th class="align-left">歸屬 / 狀態</th>` : `<th class="align-left sortable" data-${sortKeyAttr}="slot">位置${rArrow(sortObj, "slot")}</th>`}
                <th class="align-left">球員</th>
                <th class="sortable ${sortObj.col === "rank" ? "sorted" : ""}" data-${sortKeyAttr}="rank">Rank${rArrow(sortObj, "rank")}</th>
                <th class="sortable ${sortObj.col === "rise" ? "sorted" : ""}" data-${sortKeyAttr}="rise">漲幅${rArrow(sortObj, "rise")}</th>
                <th class="sortable ${sortObj.col === "fgPct" ? "sorted" : ""}" data-${sortKeyAttr}="fgPct">FG%${rArrow(sortObj, "fgPct")}</th>
                <th class="sortable ${sortObj.col === "ftPct" ? "sorted" : ""}" data-${sortKeyAttr}="ftPct">FT%${rArrow(sortObj, "ftPct")}</th>
                <th class="sortable ${sortObj.col === "tpm" ? "sorted" : ""}" data-${sortKeyAttr}="tpm">3PTM${rArrow(sortObj, "tpm")}</th>
                <th class="sortable ${sortObj.col === "pts" ? "sorted" : ""}" data-${sortKeyAttr}="pts">PTS${rArrow(sortObj, "pts")}</th>
                <th class="sortable ${sortObj.col === "reb" ? "sorted" : ""}" data-${sortKeyAttr}="reb">REB${rArrow(sortObj, "reb")}</th>
                <th class="sortable ${sortObj.col === "ast" ? "sorted" : ""}" data-${sortKeyAttr}="ast">AST${rArrow(sortObj, "ast")}</th>
                <th class="sortable ${sortObj.col === "st" ? "sorted" : ""}" data-${sortKeyAttr}="st">ST${rArrow(sortObj, "st")}</th>
                <th class="sortable ${sortObj.col === "blk" ? "sorted" : ""}" data-${sortKeyAttr}="blk">BLK${rArrow(sortObj, "blk")}</th>
                <th class="sortable ${sortObj.col === "to" ? "sorted" : ""}" data-${sortKeyAttr}="to">TO${rArrow(sortObj, "to")}</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((p) => {
                const a = p.avg || {};
                const slotCls = isIlSlot(p.slot) ? "slot-il" : (p.slot === "BN" || isNaSlot(p.slot)) ? "slot-bn" : "";
                const rise = p.preRank != null && p.rank != null ? p.preRank - p.rank : null;
                const riseBadge = rise == null ? "—" : rise >= 30 ? `<span class="pill pill-green">+${rise}</span>` : rise <= -30 ? `<span class="pill pill-red">${rise}</span>` : `<span class="text-muted">${rise > 0 ? `+${rise}` : rise}</span>`;
                const statusBadge = ["O", "INJ", "OFS"].includes(p.status)
                  ? `<span class="pill pill-red">${esc(p.status)}</span>`
                  : ["Q", "D", "GTD"].includes(p.status)
                    ? `<span class="pill pill-amber">${esc(p.status)}</span>`
                    : p.status === "NA"
                      ? `<span class="pill pill-slate">NA</span>`
                      : "";
                const ownerCell = p.team
                  ? `<button class="team-name-btn" data-roster-team="${p.team.id}" style="font-size:0.8rem;">${esc(p.team.name)}</button>`
                  : (caps.showWaiverSimulator
                    ? `<button class="btn" style="padding:3px 8px;font-size:0.75rem;border-color:rgba(16,185,129,0.45);color:#6ee7b7;" data-jump-fa="${esc(p.player)}">${esc(p.owner || "FA")} · ⚡試算</button>`
                    : `<span class="pill pill-green">${esc(p.owner || "FA")}</span>`);
                const gpMeta = `${p.gp != null ? ` · ${p.gp}G` : ""}${p.mpg ? ` · ${p.mpg}m` : ""}`;
                return `
                  <tr>
                    ${showOwner
                      ? `<td class="align-left">${ownerCell}</td>`
                      : `<td class="align-left"><span class="slot-tag ${slotCls}">${esc(p.slot)}</span></td>`}
                    <td class="align-left">
                      <div class="player-cell">
                        ${playerAvatar(p.player, p.nbaTeam, "md")}
                        <div>
                          <div style="font-weight:700;display:flex;align-items:center;gap:5px;">
                            ${playerNameLink(p.player, p.yahooId)}
                            ${p.isKeeper ? `<span class="pill pill-purple">K</span>` : ""}
                            ${isCantCutPlayer(p) ? `<span class="pill pill-amber" title="Yahoo 官方 Can't Cut 不可釋放名單">🔒</span>` : ""}
                            ${renderRosBadgeForPlayer(p)}
                            ${statusBadge}
                          </div>
                          <div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)}${esc(gpMeta)}${playerExtLinks(p.player, p.yahooId)}</div>
                        </div>
                      </div>
                    </td>
                    <td class="num"><strong style="color:${p.rank && p.rank <= 24 ? "#fbbf24" : p.rank && p.rank <= 60 ? "#34d399" : "inherit"};">${p.rank ? `#${p.rank}` : "—"}</strong></td>
                    <td class="num">${riseBadge}</td>
                    <td class="num">${fmtPct(a.fgPct)}</td>
                    <td class="num">${fmtPct(a.ftPct)}</td>
                    <td class="num">${fmtAvg(a.tpm)}</td>
                    <td class="num"><strong>${fmtAvg(a.pts)}</strong></td>
                    <td class="num">${fmtAvg(a.reb)}</td>
                    <td class="num">${fmtAvg(a.ast)}</td>
                    <td class="num">${fmtAvg(a.st)}</td>
                    <td class="num">${fmtAvg(a.blk)}</td>
                    <td class="num">${fmtAvg(a.to)}</td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>`;
    }

    function sortPlayers(list, sortObj) {
      const mult = sortObj.dir === "asc" ? 1 : -1;
      const slotOrder = { PG: 1, SG: 2, G: 3, SF: 4, PF: 5, F: 6, C: 7, FC: 8, Util: 9, BN: 10, IL: 11, "IL+": 12 };
      return [...list].sort((x, y) => {
        const c = sortObj.col;
        if (c === "slot") return ((slotOrder[x.slot] || 99) - (slotOrder[y.slot] || 99)) * mult;
        if (c === "rank") return cmpNullable(x.rank, y.rank, mult);
        if (c === "rise") {
          const rx = x.preRank != null && x.rank != null ? x.preRank - x.rank : null;
          const ry = y.preRank != null && y.rank != null ? y.preRank - y.rank : null;
          return cmpNullable(rx, ry, mult);
        }
        return cmpNullable(x.avg?.[c], y.avg?.[c], mult);
      });
    }

    let mainBody = "";
    if (state.rosterViewMode === "buylow") {
      const pa = state.playerAnalytics || { buyLow: [], sellHigh: [], updatedAt: "—" };
      const isBuy = state.regMode === "buy_low";
      const rawList = isBuy ? (pa.buyLow || []) : (pa.sellHigh || []);
      const list = rawList.filter((p) => {
        if (!query) return true;
        return p.player.toLowerCase().includes(query)
          || p.nbaTeam.toLowerCase().includes(query)
          || p.positions.toLowerCase().includes(query)
          || (p.owner || "FA").toLowerCase().includes(query);
      });
      const fmtDeltaPct = (d) => `<span class="${d >= 0 ? "delta-pos" : "delta-neg"}">${d > 0 ? "+" : ""}${d.toFixed(1)}%</span>`;
      const fmtDeltaNum = (d) => `<span class="${d >= 0 ? "delta-pos" : "delta-neg"}">${d > 0 ? "+" : ""}${d.toFixed(1)}</span>`;

      const regRows = list.map((p, idx) => {
        const ownerCell = p.isAvailable
          ? (caps.showWaiverSimulator
            ? `<button class="btn" style="padding:3px 8px;font-size:0.75rem;border-color:rgba(16,185,129,0.45);color:#6ee7b7;" data-jump-fa="${esc(p.player)}">${esc(p.owner || "FA")} · ⚡試算</button>`
            : `<span class="pill pill-green">${esc(p.owner || "FA")}</span>`)
          : `<button class="team-name-btn" data-roster-team="${p.teamId}" style="font-size:0.79rem;color:#7dd3fc;">${esc(p.owner)}</button>`;
        return `
          <tr>
            <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
            <td class="align-left">
              <div class="player-cell">
                ${playerAvatar(p.player, p.nbaTeam, "sm")}
                <div>
                  <div style="font-weight:700;display:flex;align-items:center;gap:5px;">
                    ${playerNameLink(p.player, p.yahooId)}${p.status ? `<span class="pill ${isOutStatus(p.status) ? "pill-red" : "pill-amber"}">${esc(p.status)}</span>` : ""}${renderRosBadgeForPlayer(p)}
                  </div>
                  <div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)} · #${p.rank || "—"} · ${fmtAvg(p.mpg)}m (${p.priorSeasons} 季資歷)${playerExtLinks(p.player, p.yahooId)}</div>
                </div>
              </div>
            </td>
            <td class="align-left">${ownerCell}</td>
            <td class="num">${fmtPct(p.curFg)} <span style="color:var(--text-dim);font-size:0.75rem;">vs ${fmtPct(p.carFg)}</span></td>
            <td class="num">${fmtDeltaPct(p.fgDelta)}</td>
            <td class="num">${fmtPct(p.curFt)} <span style="color:var(--text-dim);font-size:0.75rem;">vs ${fmtPct(p.carFt)}</span></td>
            <td class="num">${fmtDeltaPct(p.ftDelta)}</td>
            <td class="num"><strong>${fmtAvg(p.curPts)}</strong> <span style="color:var(--text-dim);font-size:0.75rem;">vs ${fmtAvg(p.carPts)}</span></td>
            <td class="num">${fmtDeltaNum(p.ptsDelta)}</td>
            <td class="num"><button type="button" class="btn" style="padding:3px 8px;font-size:0.75rem;" data-career-id="${esc(p.yahooId)}" data-career-name="${esc(p.player)}">📈 生涯曲線</button></td>
          </tr>`;
      }).join("");

      mainBody = `
        <section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">${isBuy ? `🟢 Buy Low 低買抄底雷達（${list.length} 人）` : `🔴 Sell High 高賣止盈雷達（${list.length} 人）`}</h3>
              <p class="section-sub">以「近 3 季均值＋穩定上場時間（≥20 分鐘且未掉出輪換）＋出手量門檻」為基準，鎖定真正投籃偏冷／過熱的均值回歸標的！</p>
            </div>
            <div class="segmented" id="regModeSwitch">
              <button class="${isBuy ? "active" : ""}" data-regmode="buy_low">🟢 Buy Low 低買 (${(pa.buyLow || []).length})</button>
              <button class="${!isBuy ? "active" : ""}" data-regmode="sell_high">🔴 Sell High 高賣 (${(pa.sellHigh || []).length})</button>
            </div>
          </div>
          ${list.length ? `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="align-left">#</th><th class="align-left">球員</th><th class="align-left">${esc(rules.leagueName)} 歸屬</th>
                    <th>本季 vs 近3季 FG%</th><th>FG% Δ</th>
                    <th>本季 vs 近3季 FT%</th><th>FT% Δ</th>
                    <th>本季 vs 近3季 PTS</th><th>PTS Δ</th>
                    <th>歷季</th>
                  </tr>
                </thead>
                <tbody>${regRows}</tbody>
              </table>
            </div>` : `<p class="text-muted">目前無符合條件的均值回歸候選球員。</p>`}
        </section>`;
    } else if (query || state.rosterViewMode === "league" || state.rosterViewMode === "allnba") {
      const isFullPool = state.rosterViewMode === "allnba" || Boolean(query);
      const sourcePool = isFullPool ? fullNbaPlayers : leaguePlayers;
      let filtered = sourcePool.filter((p) => {
        if (state.rosterFilter === "injured" && !isInjuredStatus(p.status)) return false;
        if (state.rosterFilter === "keeper" && !p.isKeeper) return false;
        if (state.rosterViewMode === "allnba") {
          if (state.allNbaStatusFilter === "owned" && p.isAvailable) return false;
          if (state.allNbaStatusFilter === "available" && !p.isAvailable) return false;
        }
        if (!query) return true;
        const ownerTxt = p.team ? p.team.name : (p.owner || "FA");
        return p.player.toLowerCase().includes(query)
          || p.nbaTeam.toLowerCase().includes(query)
          || p.positions.toLowerCase().includes(query)
          || ownerTxt.toLowerCase().includes(query);
      });
      filtered = sortPlayers(filtered, state.leaguePlayerSort);
      const limit = isFullPool ? state.allPlayersLimit : filtered.length;
      const visible = filtered.slice(0, limit);
      const hasMore = filtered.length > visible.length;

      const titleTxt = query
        ? `全 NBA 球員搜尋：「${esc(state.playerSearch)}」（命中 ${filtered.length} / ${fullNbaPlayers.length} 人）`
        : state.rosterViewMode === "allnba"
          ? `Yahoo 全 NBA 完整球員庫（共 ${fullNbaPlayers.length} 人｜符合 ${filtered.length} 人）`
          : `全聯盟 ${leaguePlayers.length} 位現役球員 ${rules.isPoints ? "積分" : rules.catLabel} 排行榜（目前顯示 ${filtered.length} 人）`;

      const statusChipsHtml = state.rosterViewMode === "allnba"
        ? `
          <div class="segmented" id="allNbaStatusSwitch">
            <button class="${state.allNbaStatusFilter === "all" ? "active" : ""}" data-anstatus="all">全部 (${fullNbaPlayers.length})</button>
            <button class="${state.allNbaStatusFilter === "owned" ? "active" : ""}" data-anstatus="owned">已屬球隊 (${state.allPlayers?.ownedCount ?? leaguePlayers.length})</button>
            <button class="${state.allNbaStatusFilter === "available" ? "active" : ""}" data-anstatus="available">可用 FA/W (${state.allPlayers?.availableCount ?? 0})</button>
          </div>`
        : "";

      mainBody = `
        <section class="panel">
          <div class="section-head">
            <div>
              <h3 class="section-title">${titleTxt}</h3>
              <p class="section-sub">點「漲幅」找本季最大黑馬；點球隊名稱看該隊陣容，點「FA · ⚡試算」直接跳往抓放試算機！</p>
            </div>
            ${statusChipsHtml}
          </div>
          ${visible.length ? renderPlayerTable(visible, true, "lsort", state.leaguePlayerSort) : `<p class="text-muted">找不到符合條件的 NBA 球員。</p>`}
          ${hasMore ? `
            <div style="display:flex;justify-content:center;gap:10px;margin-top:14px;flex-wrap:wrap;">
              <button class="btn" id="allNbaShowMoreBtn">顯示更多（目前 ${visible.length} / ${filtered.length}）</button>
              <button class="btn" id="allNbaShowAllBtn">顯示全部 ${filtered.length} 人</button>
            </div>` : ""}
        </section>`;
    } else {
      const team = getTeamById(state.rosterTeamId);
      const inj = injurySummary(team);
      let filtered = team.roster.filter((p) => {
        if (state.rosterFilter === "injured") return isInjuredStatus(p.status);
        if (state.rosterFilter === "keeper") return p.isKeeper;
        return true;
      });
      filtered = sortPlayers(filtered, state.rosterSort);
      const pillsHtml = teams.map((t) => {
        const ti = injurySummary(t);
        return `<button class="team-pill-btn ${t.id === team.id ? "active" : ""}" data-roster-team="${t.id}">#${t.rank} ${esc(t.name)}${ti.out ? ` <span style="color:#fb7185">(${ti.out}O)</span>` : ""}</button>`;
      }).join("");
      const topStar = [...team.roster].filter((p) => p.rank).sort((a, b) => a.rank - b.rank)[0];

      mainBody = `
        <div class="team-pills-bar">${pillsHtml}</div>
        <section class="panel">
          <div class="section-head">
            <div class="team-cell">
              ${avatarImg(team, "team-avatar-lg")}
              <div>
                <h3 class="section-title">${esc(team.name)} 現役名單與場均數據</h3>
                <p class="section-sub">#${team.rank}（${rules.isPointsOnly ? `${(team.pointsFor ?? team.totalPoints ?? 0).toLocaleString()} 分` : rules.isRoto ? `${(team.rotoPoints ?? 0).toFixed(1).replace(/\.0$/, "")} 分` : `${team.wins}-${team.losses}-${team.ties}`}）｜陣中王牌：${topStar ? `${esc(topStar.player)} (#${topStar.rank})` : "—"}｜傷兵 ${inj.out} O / ${inj.q} Q${inj.healthyInIl ? ` <span class="pill pill-amber" style="margin-left:6px;">⚠️ IL 格有 ${inj.healthyInIl} 位健康球員（將鎖住撿人）</span>` : ""}</p>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <div class="segmented" id="teamLogViewSwitch">
                <button type="button" class="${state.teamPanelMode === "current" ? "active" : ""}" data-tpanel="current">📋 目前名單</button>
                <button type="button" class="${state.teamPanelMode === "teamlog" ? "active" : ""}" data-tpanel="teamlog">📜 賽季貢獻履歷</button>
              </div>
              <button class="btn" data-inspect-team="${team.id}">📊 ${rules.isPoints ? "積分" : rules.catLabel} 分析</button>
              <a class="btn" href="${esc(safeHttpUrl(team.yahooTeamUrl, ALLOWED_YAHOO_HOSTS) || "https://basketball.fantasysports.yahoo.com/nba")}" target="_blank" rel="noopener noreferrer">Yahoo 隊伍頁 ↗</a>
            </div>
          </div>
          ${state.teamPanelMode === "teamlog"
            ? (window.__BASKETHUB__?.renderTeamLogTable?.({
                teamLog: state.teamLogsCache[`${state.activeLeagueId}:${team.id}`],
                currentRoster: team.roster || [],
                loading: state.teamLogLoadingKey === `${state.activeLeagueId}:${team.id}`,
                error: state.teamLogLoadingKey === null ? state.teamLogError : "",
                esc,
                playerNameLink,
              }) || `<p class="muted-xs">Team Log 模組載入中…</p>`)
            : (filtered.length ? renderPlayerTable(filtered, false, "rsort", state.rosterSort) : `<p class="text-muted">目前篩選條件下無符合球員。</p>`)}
        </section>`;
    }

    const injRanking = [...teams].map((t) => ({ team: t, ...injurySummary(t) })).sort((a, b) => b.out - a.out || b.q - a.q);

    return `
      <div class="analytics-toolbar">
        <div>
          <h2 class="section-title">各隊陣容與全 NBA 球員總庫</h2>
          <p class="section-sub">內建 Yahoo 完整 ${fullNbaPlayers.length} 位 NBA 球員各場均數據、聯盟歸屬與黑馬漲幅，支援全域即時搜尋。</p>
        </div>
        <div class="flex-wrap-gap">
          <div class="segmented" id="rosterViewSwitch">
            ${rules.isUniversal
              ? `${leaguePlayers.length ? `<button class="${state.rosterViewMode === "league" ? "active" : ""}" data-rview="league">我的自訂陣容 (${leaguePlayers.length})</button>` : ""}`
              : `<button class="${state.rosterViewMode === "team" ? "active" : ""}" data-rview="team">分隊名單</button>
                 <button class="${state.rosterViewMode === "league" ? "active" : ""}" data-rview="league">聯盟現役 ${leaguePlayers.length} 人</button>`}
            <button class="${state.rosterViewMode === "allnba" ? "active" : ""}" data-rview="allnba">全 NBA 總庫 (${fullNbaPlayers.length})</button>
            <button class="${state.rosterViewMode === "buylow" ? "active" : ""}" data-rview="buylow">📉 低買 / 高賣</button>
          </div>
          <input id="playerSearchInput" class="input-control" type="search" placeholder="搜尋全 NBA 球員 / 球隊 / 位置" value="${esc(state.playerSearch)}" style="min-width:220px;" />
          <div class="segmented" id="rosterFilterSwitch">
            <button class="${state.rosterFilter === "all" ? "active" : ""}" data-rfilter="all">全部</button>
            <button class="${state.rosterFilter === "injured" ? "active" : ""}" data-rfilter="injured">傷兵</button>
            ${caps.showKeeperControls ? `<button class="${state.rosterFilter === "keeper" ? "active" : ""}" data-rfilter="keeper">Keeper</button>` : ""}
          </div>
        </div>
      </div>
      ${mainBody}
      ${caps.showMultiTeamAnalytics ? `<section class="panel">
        <div class="section-head"><h3 class="section-title">🏥 全聯盟傷兵監控</h3></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${injRanking.map(({ team, out, q }) => `<button class="btn" data-roster-team="${team.id}" style="padding:6px 11px;"><span>${esc(team.name)}</span><span class="pill ${out >= 4 ? "pill-red" : out >= 2 ? "pill-amber" : "pill-green"}">${out} O${q ? ` · ${q} Q` : ""}</span></button>`).join("")}
        </div>
      </section>` : ""}
    `;
  }

  // ---------- TAB 6: KEEPERS VALUE, BYLAWS (26-27), TRADES & HALL OF FAME ----------
  function renderKeepersAndRules() {
    const { teams, trades, tradedPicks, settings, leagueLore, meta } = state.data;
    const rules = getLeagueRules();
    if (state.keepersSubTab === "draft" && !rules.isUniversal) {
      return window.__BASKETHUB__?.renderDraftResultsView?.({
        draftResults: state.data?.draftResults,
        teams,
        allPlayers: state.allPlayers,
        rules,
        draftViewMode: state.draftViewMode,
        draftRound: state.draftRound,
        draftTeamId: state.draftTeamId,
        draftSearch: state.draftSearch,
        esc,
        playerAvatar,
        playerNameLink,
      }) || `<section class="panel"><p class="muted-xs">選秀模組載入中…</p></section>`;
    }
    if (rules.isUniversal) {
      if (state.keepersSubTab === "glossary") {
        return `
          <section class="panel" id="glossarySection">
            <div class="section-head">
              <div>
                <h3 class="section-title">📖 Fantasy Basketball 術語辭典（新手＆盟友速查）</h3>
                <p class="section-sub">白話解釋 Z-Score、Punt、輕賽日、B2B、DvP、Waiver 與常見 Yahoo 賽制規則（共 ${buildGlossaryEntries(rules, state.glossaryShowAll).length} 條）</p>
              </div>
            </div>
            <div id="pageGlossaryHost">${renderGlossaryBlockHtml("page")}</div>
          </section>`;
      }
      const myCount = (teams[0]?.roster || []).length;
      return `
        <section class="panel" id="keepersRulesSec">
          <div class="section-head">
            <div>
              <h2 class="section-title">📘 BasketHub 全 NBA 通用模式使用指南</h2>
              <p class="section-sub">免費、免登入、公開中立的 Yahoo Fantasy Basketball 決策戰情室</p>
            </div>
          </div>
          <div class="two-col-grid">
            <div class="rule-box" style="padding:14px;">
              <h3 style="font-size:0.95rem;margin-bottom:6px;">1️⃣ 全 NBA 即時數據底庫</h3>
              <p class="muted-xs" style="line-height:1.65;">內建 744 位 NBA 球員本季與 L7/L14 近況、30 隊 × 5 位置 DvP 防位強弱表、每日賽前傷兵速報、ESPN 盤口 O/U 與 9-Cat Z-Score 權重排行，無須綁定聯盟即可直接使用。</p>
            </div>
            <div class="rule-box" style="padding:14px;">
              <h3 style="font-size:0.95rem;margin-bottom:6px;">2️⃣ 私人聯盟自訂名單（純本機）</h3>
              <p class="muted-xs" style="line-height:1.65;">目前儲存 <strong>${myCount} 位</strong>球員於瀏覽器 <code>localStorage</code>（絕不上傳伺服器）。建立名單後會自動解鎖每日 Start / Sit、抓放試算與補場最佳化。</p>
              <button type="button" class="btn btn-primary btn-xs" style="margin-top:8px;" data-open-custom-roster="1">✏️ ${myCount ? "管理我的陣容" : "貼上我的陣容"}</button>
            </div>
            <div class="rule-box" style="padding:14px;">
              <h3 style="font-size:0.95rem;margin-bottom:6px;">3️⃣ 一鍵匯入公開 Yahoo 聯盟</h3>
              <p class="muted-xs" style="line-height:1.65;">支援 <strong>H2H Categories（8～12 項 / One Win）</strong>、<strong>H2H Points</strong>、<strong>High Score</strong>、<strong>Points Only</strong> 與 <strong>Rotisserie</strong>；亦自動適配 <code>IL/IL+</code>、<code>NA</code>、<code>Daily - Tomorrow</code>、<code>Weekly Lock</code> 與 <code>maxMoves=0</code>。</p>
              <button type="button" class="btn btn-xs" style="margin-top:8px;" data-open-league-modal="1">🌐 輸入 Yahoo League ID</button>
            </div>
            <div class="rule-box" style="padding:14px;">
              <h3 style="font-size:0.95rem;margin-bottom:6px;">4️⃣ 隱私與分享原則</h3>
              <p class="muted-xs" style="line-height:1.65;">全站採匿名中立設計，無須帳號登入。個人聚焦隊伍、自訂名單與交易比較連結皆保存在你的本機瀏覽器或 URL Hash 中，可安心分享給盟友。</p>
            </div>
          </div>
        </section>`;
    }
    if (!rules.isDLeague) {
      const posSummary = `${rules.starterSlots} 先發 · ${rules.benchSlots} 板凳${rules.ilSlots > 0 ? ` · ${rules.ilSlotSummary}` : ""}（共 ${rules.totalSlots} 格）`;
      const scoringDetailRow = rules.isPoints
        ? `<div class="rule-box"><div class="rule-key">${rules.isHighScore ? "High Score 積分權重" : "積分權重表"}</div><div class="rule-val" style="font-family:var(--font-num);font-size:0.78rem;">${Object.entries(rules.pointWeights).map(([k, w]) => `${esc(k.toUpperCase())} ${Number(w) > 0 ? `+${w}` : w}`).join(" / ")}${rules.isHighScore ? "（無 TO 扣分）" : ""}</div></div>`
        : `<div class="rule-box"><div class="rule-key">計分比項（${rules.catCount} 項）</div><div class="rule-val" style="font-family:var(--font-num);font-size:0.78rem;">${(settings.categories || CATS.map((c) => c.label)).map(esc).join(" / ")}</div></div>`;
      if (state.keepersSubTab === "glossary") {
        return `
          <section class="panel" id="glossarySection">
            <div class="section-head">
              <div>
                <h3 class="section-title">📖 Fantasy Basketball 術語辭典（新手＆盟友速查）</h3>
                <p class="section-sub">已自動對齊「${esc(rules.leagueName)}」的 ${esc(rules.catLabel)} 規則（共 ${buildGlossaryEntries(rules, state.glossaryShowAll).length} 條）</p>
              </div>
            </div>
            <div id="pageGlossaryHost">${renderGlossaryBlockHtml("page")}</div>
          </section>`;
      }
      return `
        <section class="panel" id="keepersRulesSec">
          <div class="section-head">
            <div>
              <h2 class="section-title">⚙️ ${esc(rules.leagueName)} — Yahoo 系統核心設定速查</h2>
              <p class="section-sub">同步來源：<a href="${esc(safeHttpUrl(`${meta.yahooUrl}/settings`, ALLOWED_YAHOO_HOSTS) || "https://basketball.fantasysports.yahoo.com/nba")}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;">/nba/${esc(rules.leagueId)}/settings ↗</a></p>
            </div>
            <button type="button" class="btn" data-open-league-modal="1">🌐 切換其他聯盟</button>
          </div>
          <div class="rules-list">
            <div class="rule-box"><div class="rule-key">賽制與隊數</div><div class="rule-val">${rules.numTeams} 隊 · ${esc(settings.scoringType || rules.formatLabel)}</div></div>
            ${scoringDetailRow}
            <div class="rule-box"><div class="rule-key">陣容配置</div><div class="rule-val">${posSummary}</div></div>
            <div class="rule-box"><div class="rule-key">異動上限與鎖定</div><div class="rule-val">每週 ${rules.maxMoves == null ? "無上限" : `${rules.maxMoves} 次`}${rules.maxMovesSeason != null ? ` / 整季 ${rules.maxMovesSeason} 次` : ""}（${esc(rules.weeklyDeadline)}${rules.isWeeklyLock ? " · 週鎖" : ""}）</div></div>
            <div class="rule-box"><div class="rule-key">Waiver 機制</div><div class="rule-val">${settings.waiverTimeDays ?? 1} 天 · ${esc(settings.waiverType || "—")}${rules.isFab ? ` <span class="pill pill-amber">💰 FAB 預算競標</span>` : ""}${rules.isContinuousWaivers ? ` <span class="pill pill-purple">⏳ 連續讓渡</span>` : ""}</div></div>
            <div class="rule-box"><div class="rule-key">交易規則</div><div class="rule-val">截止 ${esc(settings.tradeDeadline || "—")} · ${esc(settings.tradeReview || "—")}</div></div>
            <div class="rule-box"><div class="rule-key">${rules.isSeasonLong ? "季賽場次上限" : "季後賽資格"}</div><div class="rule-val">${rules.isSeasonLong ? (rules.maxGamesPlayed ? `每先發格上限 ${rules.maxGamesPlayed} 場` : "無季賽場次上限") : `前 ${rules.playoffTeams} 名（Week ${rules.playoffWeeks.join("–")}｜結束 ${esc(settings.playoffEndDate || "—")}）`}</div></div>
            <div class="rule-box"><div class="rule-key">Keeper / 選秀權交易</div><div class="rule-val">${settings.keeperEnabled ? "啟用 Keeper" : "非 Keeper / 未啟用"} · ${settings.allowDraftPickTrades ? "允許交易選秀權" : "不允許交易選秀權"}</div></div>
            ${settings.draftType || settings.draftTime ? `<div class="rule-box"><div class="rule-key">選秀資訊</div><div class="rule-val">${esc(settings.draftType || "—")}${settings.draftTime ? ` · ${esc(settings.draftTime)}` : ""}</div></div>` : ""}
            ${settings.lockBenchedPlayers ? `<div class="rule-box"><div class="rule-key">鎖定板凳球員</div><div class="rule-val">${esc(settings.lockBenchedPlayers)}</div></div>` : ""}
          </div>
          <div style="margin-top:12px;padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.72);border:1px dashed var(--border);font-size:0.8rem;color:var(--text-muted);line-height:1.6;">
            ℹ️ <strong>公開聯盟模式說明</strong>：上方系統參數同步自 Yahoo 公開設定頁；球員進階近況、傷兵速報、盤口與賽程皆疊加全 NBA 共用底庫，並依貴盟真實名單自動標記 FA／已持有狀態。
          </div>
        </section>`;
    }
    const allKeepers = [];
    for (const t of teams) {
      for (const k of t.keepers) allKeepers.push({ team: t, ...k });
    }
    allKeepers.sort((a, b) => (b.roundSurplus ?? -99) - (a.roundSurplus ?? -99));

    const nextCostBadge = (cost) => {
      if (!cost) return "—";
      if (cost === "不可保留") return `<span class="pill pill-red">不可保留</span>`;
      if (cost === "第 1 輪") return `<span class="pill pill-amber">${esc(cost)}</span>`;
      if (cost === "第 3 輪") return `<span class="pill pill-blue">${esc(cost)}</span>`;
      return `<span class="pill pill-green">${esc(cost)}</span>`;
    };

    const keeperValueRows = allKeepers.map((k, idx) => {
      const sur = k.roundSurplus;
      const surBadge = sur == null ? "—" : sur >= 2 ? `<span class="pill pill-green">+${sur.toFixed(1)} 輪</span>` : sur >= 0 ? `<span class="pill pill-blue">+${sur.toFixed(1)} 輪</span>` : `<span class="pill pill-red">${sur.toFixed(1)} 輪</span>`;
      return `
        <tr>
          <td class="align-left"><span class="rank-badge ${idx < 3 ? "top3" : ""}">${idx + 1}</span></td>
          <td class="align-left">
            <div class="player-cell">
              ${playerAvatar(k.player, k.nbaTeam, "sm")}
              <div>
                ${playerNameLink(k.player, k.yahooId)}
                <div class="muted-xs">${esc(k.nbaTeam)} · ${esc(k.positions)}${playerExtLinks(k.player, k.yahooId)}</div>
              </div>
            </div>
          </td>
          <td class="align-left">${esc(k.team.name)}</td>
          <td class="num"><span class="pill pill-amber">R${k.round} #${k.pick}</span></td>
          <td class="num"><strong>${k.currentRank ? `#${k.currentRank}` : "—"}</strong></td>
          <td class="num">${k.actualRoundValue ? `約 R${k.actualRoundValue.toFixed(1)}` : "—"}</td>
          <td class="num">${surBadge}</td>
          <td class="num">${nextCostBadge(k.nextSeasonCost)}</td>
        </tr>`;
    }).join("");

    const keeperCards = teams.map((t) => `
      <div class="keeper-team-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <div class="team-cell" style="min-width:0;">${avatarImg(t)}<span style="font-weight:800;font-size:0.88rem;">${esc(t.name)}</span></div>
          <span class="pill ${t.keepers.length ? "pill-purple" : "pill-slate"}">${t.keepers.length} 位</span>
        </div>
        ${t.keepers.length
          ? `<ul class="keeper-list">${t.keepers.map((k) => `<li class="keeper-item"><div class="player-cell" style="gap:7px;">${playerAvatar(k.player, k.nbaTeam, "sm")}<div>${playerNameLink(k.player, k.yahooId)} <span style="color:var(--text-muted);font-size:0.75rem;">(#${k.currentRank || "—"}｜明:${esc(k.nextSeasonCost || "—")})</span></div></div><span class="pill pill-amber">R${k.round} #${k.pick}</span></li>`).join("")}</ul>`
          : `<p style="font-size:0.76rem;color:var(--text-dim);margin-top:7px;">本季無標記 Keeper</p>`}
      </div>`).join("");

    const costRows = (leagueLore?.keeperCostTable || []).map((row) => {
      const pillCls = row.tier === "banned" ? "pill-red" : row.tier === "high" ? "pill-amber" : row.tier === "fa" ? "pill-green" : "pill-blue";
      return `
        <tr>
          <td class="align-left"><strong>${esc(row.source)}</strong></td>
          <td class="align-left"><span class="pill ${pillCls}">${esc(row.cost)}</span></td>
        </tr>`;
    }).join("");

    const progSteps = (leagueLore?.keeperProgression || []).map((step, i, arr) =>
      `<span class="prog-step ${i === arr.length - 1 ? "final" : ""}">${esc(step)}</span>${i < arr.length - 1 ? `<span class="prog-arrow">→</span>` : ""}`
    ).join("");

    const clauseCards = (leagueLore?.keeperSpecialClauses || []).map((c) => `
      <div class="clause-card">
        <h4>${esc(c.title)}</h4>
        <p>${esc(c.desc)}</p>
      </div>`).join("");

    const ntr = leagueLore?.ntrRules;
    const disc = leagueLore?.disciplineRules;
    const faqHtml = (leagueLore?.rulesFaq || []).map((item) => `
      <details class="faq-item">
        <summary>Q：${esc(item.q)}</summary>
        <div class="faq-ans"><strong>A：</strong>${esc(item.a)}</div>
      </details>`).join("");

    const tradesHtml = trades.length
      ? trades.map((tr) => {
          const a = getTeamById(tr.teamAId);
          const b = getTeamById(tr.teamBId);
          return `<div class="trade-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:7px;flex-wrap:wrap;gap:6px;">
              <span class="pill pill-blue">${esc(tr.date)}</span>
              <span class="pill ${tr.picksIncluded ? "pill-amber" : "pill-slate"}">${tr.picksIncluded ? "含選秀權異動" : "純球員交易"}</span>
            </div>
            <div style="font-size:0.85rem;line-height:1.7;">
              <div><strong>${esc(a.name)}</strong> 獲得：${tr.teamAReceived.map(esc).join("、")}</div>
              <div><strong>${esc(b.name)}</strong> 獲得：${tr.teamBReceived.map(esc).join("、")}</div>
            </div>
            ${tr.note ? `<div style="font-size:0.75rem;color:var(--text-muted);margin-top:5px;">備註：${esc(tr.note)}</div>` : ""}
          </div>`;
        }).join("")
      : `<p style="color:var(--text-muted);font-size:0.84rem;">本季尚無交易紀錄。</p>`;

    const hofRows = (leagueLore?.hallOfFame || []).map((h) => `
      <tr>
        <td class="align-left"><strong>${esc(h.season)}</strong></td>
        <td class="align-left"><strong class="text-accent">🥇 ${esc(h.champion)}</strong></td>
        <td class="align-left">🥈 ${esc(h.runnerUp)}</td>
        <td class="align-left">🥉 ${esc(h.thirdPlace || "—")}</td>
        <td class="align-left" style="font-size:0.78rem;color:#7dd3fc;">${esc(h.regSeasonNo1 || "—")}</td>
        <td class="align-left" style="color:var(--text-muted);white-space:normal;min-width:190px;">${esc(h.note)}</td>
        <td class="num">${safeHttpUrl(h.url, ALLOWED_YAHOO_HOSTS) ? `<a class="btn" style="padding:3px 8px;font-size:0.75rem;" href="${esc(safeHttpUrl(h.url, ALLOWED_YAHOO_HOSTS))}" target="_blank" rel="noopener noreferrer">Yahoo ↗</a>` : "—"}</td>
      </tr>`).join("");

    const archivedSeasons = state.data.archivedSeasons || [];
    const activeArch = archivedSeasons.find((s) => s.season === state.archiveSeason) || archivedSeasons[0];
    const archTabs = archivedSeasons.map((s) =>
      `<button class="${activeArch && s.season === activeArch.season ? "active" : ""}" data-arch-season="${esc(s.season)}">${esc(s.season)}（${s.keepers.length} 位 Keeper）</button>`
    ).join("");

    const multiYearHtml = (state.data.multiYearKeepers || []).map((mk) => `
      <div class="rule-box" style="padding:10px 12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:5px;">
          <div class="player-cell" style="gap:7px;">
            ${playerAvatar(mk.player, "", "sm")}
            <strong style="font-size:0.86rem;">${playerNameLink(mk.player)}</strong>
          </div>
          <span class="pill ${mk.count >= 3 ? "pill-amber" : "pill-purple"}">累計 ${mk.count} 季</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:0.75rem;color:#cbd5e1;">
          ${mk.history.map((e, i) => `<span class="pill pill-slate">${esc(e.season.slice(2))} ${esc(e.teamName)} R${e.round}#${e.pick}</span>${i < mk.history.length - 1 ? `<span class="text-dim">→</span>` : ""}`).join("")}
        </div>
      </div>`).join("");

    const archKeepersRows = activeArch && activeArch.keepers.length
      ? activeArch.keepers.map((k, idx) => `
          <tr>
            <td class="align-left"><span class="rank-badge">${idx + 1}</span></td>
            <td class="align-left"><div class="player-cell" style="gap:7px;">${playerAvatar(k.player, "", "sm")}${playerNameLink(k.player)}</div></td>
            <td class="align-left">${esc(k.teamName)}</td>
            <td class="num"><span class="pill pill-amber">R${k.round} #${k.pick}</span></td>
          </tr>`).join("")
      : "";

    const archStandingsRows = activeArch
      ? activeArch.finalStandings.map((st) => `
          <tr>
            <td class="align-left"><span class="rank-badge ${st.rank <= 3 ? "top3" : st.rank <= 6 ? "playoff" : ""}">${st.rank}</span></td>
            <td class="align-left"><strong>${esc(st.teamName)}</strong></td>
            <td class="num">${esc(st.record)}</td>
            <td class="num">${esc(st.winPct)}</td>
            <td class="num">${st.playoffSeed ? `<span class="pill pill-blue">#${st.playoffSeed} 種子</span>` : `<span class="text-dim">樂透</span>`}</td>
          </tr>`).join("")
      : "";

    const keepersValueHtml = `
      <section class="panel">
        <div class="section-head">
          <div>
            <h2 class="section-title">🌟 本季最超值 Keeper 排行榜（共 ${allKeepers.length} 人）</h2>
            <p class="section-sub">依 26–27 現行「身分延續條款」同步推算每位球員的<strong> 27–28 明年續留代價</strong>，方便評估季中交易價值！</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="align-left">#</th>
                <th class="align-left">Keeper 球員</th>
                <th class="align-left">所屬球隊</th>
                <th>本季保留輪次</th>
                <th>目前 Yahoo Rank</th>
                <th>實際表現輪次</th>
                <th>超值溢價</th>
                <th>27–28 續留代價</th>
              </tr>
            </thead>
            <tbody>${keeperValueRows}</tbody>
          </table>
        </div>
      </section>`;

    const bylawsHtml = `
      <section class="panel">
        <div class="section-head">
          <div>
            <h2 class="section-title">📘 D-League 2026–27 最新現行規章</h2>
            <p class="section-sub">規章同步版本：${esc(leagueLore?.rulesUpdatedAt || "2026–27 最新版")}（僅顯示現行有效規則）</p>
          </div>
        </div>

        <div class="two-col-grid" style="margin-bottom:14px;">
          <div>
            <h3 style="font-size:0.95rem;font-weight:800;margin-bottom:8px;">📊 Keeper 保留代價表（每隊上限 2 名，含 NTR）</h3>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th class="align-left">上季球員來源</th><th class="align-left">下季保留代價</th></tr></thead>
                <tbody>${costRows}</tbody>
              </table>
            </div>
            <div class="progression-track">
              <span style="font-size:0.75rem;color:var(--text-muted);font-weight:700;margin-right:4px;">身分延續漲價範例：</span>
              ${progSteps}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:12px;">
            ${ntr ? `
              <div class="ntr-box">
                <h3 style="font-size:0.95rem;font-weight:800;color:#ddd6fe;margin-bottom:4px;">💘 NTR 保留權（橫刀奪愛機制）</h3>
                <p style="font-size:0.8rem;color:#e2e8f0;">${esc(ntr.summary)}</p>
                <ul class="bylaw-ul">${ntr.points.map((pt) => `<li>${esc(pt)}</li>`).join("")}</ul>
              </div>` : ""}

            ${leagueLore?.draftOrderRules ? `
              <div class="rule-box" style="padding:13px 15px;">
                <h4 style="font-size:0.88rem;color:#fbbf24;margin-bottom:6px;">🎯 選秀順位機制（次年選秀排序）</h4>
                <ul class="bylaw-ul" style="margin-top:4px;">
                  <li>${esc(leagueLore.draftOrderRules.lottery)}</li>
                  <li>${esc(leagueLore.draftOrderRules.playoff)}</li>
                </ul>
              </div>` : ""}
          </div>
        </div>

        <div class="clause-grid">${clauseCards}</div>

        ${disc ? `
          <div class="discipline-box" style="margin-top:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
              <h3 style="font-size:0.94rem;font-weight:800;color:#fda4af;">🚨 聯盟紀律條款：${esc(disc.title)}</h3>
              <span class="pill pill-red">${esc(disc.effectiveDate)}</span>
            </div>
            <div class="two-col-grid" style="gap:14px;">
              <div>
                <div style="font-size:0.78rem;font-weight:700;color:#fecdd3;">違規判定基準（符合任一項即可能判定）：</div>
                <ul class="bylaw-ul">${disc.criteria.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
              </div>
              <div>
                <div style="font-size:0.78rem;font-weight:700;color:#fecdd3;">聯盟處置與再犯懲戒：</div>
                <ul class="bylaw-ul">${disc.penalties.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
              </div>
            </div>
          </div>` : ""}
      </section>`;

    const hofHtml = `
      <section class="panel" id="keepersHofSec">
        <div class="section-head">
          <div>
            <h2 class="section-title">🏛️ D-League 五年歷屆冠軍名人堂（2022–23 ～ 2026–27）</h2>
            <p class="section-sub">同步自 Yahoo 公開歷史歸檔頁與 All-Time 名人堂（2022–23 詳細頁需登入，三甲紀錄來自 Yahoo 公開頒獎台）。</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="align-left">賽季</th>
                <th class="align-left">總冠軍</th>
                <th class="align-left">亞軍</th>
                <th class="align-left">季軍</th>
                <th class="align-left">例行賽第一</th>
                <th class="align-left">賽季備註</th>
                <th>連結</th>
              </tr>
            </thead>
            <tbody>${hofRows}</tbody>
          </table>
        </div>
      </section>

      ${activeArch ? `
        <section class="panel">
          <details class="mobile-collapse" open>
            <summary>
              <span>🗂️ 歷屆 Keeper 名單與季末戰績檔案庫（${esc(activeArch.season)}）</span>
              <span class="mobile-collapse-hint"></span>
            </summary>
            <div class="section-head" style="margin-top:10px;">
              <div>
                <p class="section-sub">可自由切換查詢 2025–26、2024–25（Keeper 元年）與 2023–24 的歷史保留名單及季末 12 隊最終排名。</p>
              </div>
              <div class="segmented" id="archiveSeasonSwitch">${archTabs}</div>
            </div>

            <div class="two-col-grid mb-4">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
                  <h3 style="font-size:0.94rem;font-weight:800;">${esc(activeArch.season)} 賽季 Keeper 名單（${activeArch.keepers.length} 位）</h3>
                  <a class="btn" style="padding:4px 9px;font-size:0.75rem;" href="${esc(safeHttpUrl(activeArch.draftUrl, ALLOWED_YAHOO_HOSTS) || "https://basketball.fantasysports.yahoo.com/nba")}" target="_blank" rel="noopener noreferrer">Yahoo 選秀結果頁 ↗</a>
                </div>
                ${activeArch.keepers.length
                  ? `<div class="table-wrap"><table class="data-table"><thead><tr><th class="align-left">#</th><th class="align-left">球員</th><th class="align-left">保留球隊</th><th>保留輪次</th></tr></thead><tbody>${archKeepersRows}</tbody></table></div>`
                  : `<div class="rule-box" style="padding:14px;color:var(--text-muted);">${esc(activeArch.keepersNote || "本季無標記 Keeper。")}</div>`}
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
                  <h3 style="font-size:0.94rem;font-weight:800;">${esc(activeArch.season)} 最終 12 隊排名</h3>
                  <span class="pill pill-amber">🥇 ${esc(activeArch.champion)}</span>
                </div>
                <div class="table-wrap">
                  <table class="data-table">
                    <thead><tr><th class="align-left">最終</th><th class="align-left">球隊</th><th>例行賽戰績</th><th>勝率</th><th>季後賽種子</th></tr></thead>
                    <tbody>${archStandingsRows}</tbody>
                  </table>
                </div>
              </div>
            </div>

            ${multiYearHtml ? `
              <div>
                <h3 style="font-size:0.92rem;font-weight:800;margin-bottom:8px;">🔥 跨季經典 Keeper 傳承榜（2024–25 至 2026–27 累計保留 ≥ 2 季）</h3>
                <div class="rules-list">${multiYearHtml}</div>
              </div>` : ""}
          </details>
        </section>` : ""}`;

    const qaAndSettingsHtml = `
      <div class="two-col-grid">
        <section class="panel mb-0" id="keepersQaSec">
          <div class="section-head">
            <div>
              <h3 class="section-title">❓ GM 常見問題集（Q&amp;A）</h3>
              <p class="section-sub">點選問題展開白話說明（NTR、身分延續、回鍋球員、選秀籤交易）</p>
            </div>
          </div>
          <div class="faq-list">${faqHtml}</div>
        </section>

        <section class="panel mb-0" id="keepersRulesSec">
          <details class="mobile-collapse" open>
            <summary>
              <span>⚙️ Yahoo 系統核心設定速查</span>
              <span class="mobile-collapse-hint"></span>
            </summary>
            <div class="rules-list" style="margin-top:12px;">
              <div class="rule-box"><div class="rule-key">賽制與隊數</div><div class="rule-val">${settings.numTeams} 隊 · ${esc(settings.scoringType)}</div></div>
              <div class="rule-box"><div class="rule-key">九大比項</div><div class="rule-val" style="font-family:var(--font-num);font-size:0.78rem;">${settings.categories.join(" / ")}</div></div>
              <div class="rule-box"><div class="rule-key">陣容配置（15 格）</div><div class="rule-val">11 先發 · 2 板凳 · 2 IL（可直接撿傷兵進 IL）</div></div>
              <div class="rule-box"><div class="rule-key">每週撿人上限</div><div class="rule-val">最多 ${settings.maxAcquisitionsPerWeek} 次（${esc(settings.weeklyDeadline)}）</div></div>
              <div class="rule-box"><div class="rule-key">Waiver 機制</div><div class="rule-val">${settings.waiverTimeDays} 天 · ${esc(settings.waiverType)}</div></div>
              <div class="rule-box"><div class="rule-key">交易規則</div><div class="rule-val">截止 ${esc(settings.tradeDeadline)} · ${esc(settings.tradeReview)}</div></div>
              <div class="rule-box"><div class="rule-key">季後賽資格</div><div class="rule-val">前 ${settings.playoffTeams} 名（第 ${settings.playoffWeeks.join("–")} 週至 ${esc(settings.playoffEndDate)}）</div></div>
              <div class="rule-box"><div class="rule-key">平手與種子</div><div class="rule-val">啟用 Reseed · ${esc(settings.playoffTiebreaker)}</div></div>
            </div>
          </details>
        </section>
      </div>`;

    const keepersGridAndTradesHtml = `
      <div class="two-col-grid">
        <section class="panel mb-0" id="keepersGridSec">
          <details class="mobile-collapse" open>
            <summary>
              <span>📋 本季各隊 Keeper 總覽（12 隊）</span>
              <span class="mobile-collapse-hint"></span>
            </summary>
            <p class="section-sub" style="margin:6px 0 10px;">${esc(leagueLore?.keeperRulesNote || "")}</p>
            <div class="keeper-grid">${keeperCards}</div>
          </details>
        </section>

        <section class="panel mb-0" id="keepersTradesSec">
          <div class="section-head">
            <div>
              <h3 class="section-title">🔁 本季交易與選秀權台帳</h3>
              <p class="section-sub">交易截止日：${esc(settings.tradeDeadline)}｜允許交易選秀權（採嚴格對應制）</p>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:12px;">${tradesHtml}</div>
          <div style="padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.75);border:1px dashed var(--border);font-size:0.79rem;color:var(--text-muted);">
            <strong class="text-accent">跨季選秀權異動：</strong>${tradedPicks.length ? `${tradedPicks.length} 筆` : "目前尚無選秀權交易，各隊保有原始輪次。"}
          </div>
        </section>
      </div>`;

    const glossaryHtml = `
      <section class="panel" id="glossarySection">
        <div class="section-head">
          <div>
            <h3 class="section-title">📖 Fantasy Basketball 術語辭典（新手＆盟友速查）</h3>
            <p class="section-sub">看不懂 ${esc(rules.catLabel)}、Z-Score、Punt、All-Play、IL 或 Waiver？點分類或直接搜尋就有台灣白話解釋（共 ${buildGlossaryEntries(rules).length} 條）</p>
          </div>
        </div>
        <div id="pageGlossaryHost">${renderGlossaryBlockHtml("page")}</div>
      </section>`;

    if (state.keepersSubTab === "keepers") return keepersValueHtml + keepersGridAndTradesHtml;
    if (state.keepersSubTab === "hof") return hofHtml;
    if (state.keepersSubTab === "glossary") return glossaryHtml;
    return bylawsHtml + qaAndSettingsHtml;
  }

  // ---------- RENDER & EVENTS ----------
  function syncHeaderHeightVar() {
    const hdr = document.querySelector(".site-header");
    if (!hdr) return;
    const h = Math.round(hdr.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty("--header-h", `${h}px`);
  }

  function switchSubTab(updater, switchSelector) {
    updater();
    render();
    if (switchSelector) {
      const activeBtn = document.querySelector(`${switchSelector} button.active`);
      if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
        activeBtn.scrollIntoView({ behavior: "instant", inline: "center", block: "nearest" });
      }
    }
    const appRoot = document.getElementById("appRoot");
    if (appRoot && window.scrollY > 140) {
      const top = Math.max(0, appRoot.getBoundingClientRect().top + window.scrollY - (window.innerWidth > 760 ? 116 : 12));
      window.scrollTo({ top, behavior: "smooth" });
    }
  }

  function renderUniversalLeagueGuide() {
    const myCount = (state.data?.teams?.[0]?.roster || []).length;
    return `
      <section class="panel" style="padding:22px;">
        <h2 class="section-title">🌐 匯入聯盟，或管理你的私人自訂陣容</h2>
        <p class="section-sub" style="margin:8px 0 16px;">目前為 <strong>BasketHub 全 NBA 通用模式</strong>，未綁定特定公開聯盟，因此暫無戰績榜與對戰配對。你可以選擇以下任一方式開始使用：</p>
        <div class="two-col-grid">
          <div class="panel mb-0" style="background:rgba(15,23,42,0.72);">
            <h3 class="section-title">1️⃣ 公開 Yahoo 聯盟一鍵匯入</h3>
            <p class="section-sub" style="margin:6px 0 12px;">支援 H2H Categories（8～12 項 / One Win）、H2H Points、High Score、Points Only 與 Rotisserie，自動同步即時戰績、對戰預測與聯盟 FA 狀態。</p>
            <button type="button" class="btn btn-primary" data-open-league-modal="1">🌐 輸入 Yahoo League ID</button>
          </div>
          <div class="panel mb-0" style="background:rgba(15,23,42,0.72);">
            <h3 class="section-title">2️⃣ 私人聯盟自訂陣容（Yahoo / ESPN / Sleeper）</h3>
            <p class="section-sub" style="margin:6px 0 12px;">不用要求盟主公開聯盟！直接貼上你的球員名單（目前 <strong>${myCount} 人</strong>，純存本機 <code>localStorage</code>），即可在今日戰情與市場中優先追蹤你的傷兵與補場目標。</p>
            <button type="button" class="btn" data-open-custom-roster="1">✏️ ${myCount ? "編輯我的陣容" : "貼上我的陣容"}</button>
          </div>
        </div>
      </section>`;
  }

  function render() {
    const root = document.getElementById("appRoot");
    if (!state.data || !root) return;
    const analytics = computeAnalytics(state.data.teams);

    const rules = getLeagueRules();
    const caps = getLeagueCapabilities(rules);
    const titleEl = document.getElementById("brandLeagueTitle");
    if (titleEl) titleEl.textContent = rules.isUniversal ? "BASKETHUB" : (rules.isDLeague ? "D-LEAGUE" : rules.leagueName);
    const subEl = document.getElementById("brandLeagueSub");
    if (subEl) subEl.textContent = rules.isUniversal
      ? "NBA Fantasy 全方位戰情室 · 全 NBA 744 球員通用模式"
      : `Yahoo Fantasy Basketball · ${rules.numTeams} 隊 ${rules.formatLabel} 聯盟中心`;
    const footEl = document.getElementById("footerLeagueLine");
    if (footEl) footEl.textContent = rules.isUniversal
      ? "BasketHub — NBA Fantasy 全方位戰情室｜免費公開中立工具，個人自訂名單與設定僅存於本機瀏覽器。"
      : `${rules.leagueName} Fantasy Basketball（League ID: ${rules.leagueId}）｜全站採公開中立視角，檢視隊伍設定僅存於個人本機瀏覽器。`;
    const focusSel = document.getElementById("globalTeamFocus");
    if (focusSel) focusSel.style.display = rules.isUniversal ? "none" : "";
    document.title = rules.isUniversal
      ? "BasketHub — NBA Fantasy 全方位戰情室｜2026–27 傷兵・賽程・Z-Score・抓放分析"
      : `${rules.isDLeague ? "D-League" : rules.leagueName} Fantasy Basketball｜${state.data.meta.season || "2026–27"} 聯盟官網與 GM 戰情室`;
    document.getElementById("seasonPill").textContent = state.data.meta.season;
    document.getElementById("weekPill").textContent = `Week ${state.data.meta.currentWeek}`;
    const updShort = String(state.data.meta.lastUpdated || "").replace(/^\d{4}-/, "").replace(" (TST)", "");
    document.getElementById("updateBadge").textContent = `🕒 ${updShort}`;
    document.getElementById("yahooLeagueLink").href = safeHttpUrl(state.data.meta.yahooUrl, ALLOWED_YAHOO_HOSTS) || "https://basketball.fantasysports.yahoo.com/nba";
    document.getElementById("footerMeta").textContent = rules.isUniversal
      ? `全 NBA 底庫更新：${state.data.meta.lastUpdated || "同步中"}`
      : `聯盟同步：${state.data.meta.lastUpdated}｜比分：${state.data.meta.matchupsUpdatedAt || state.data.meta.lastUpdated}`;

    const tabLabelMap = {
      league: rules.isUniversal ? "匯入聯盟" : rules.isSeasonLong ? "戰績榜" : "戰績與對戰",
      keepers: rules.isUniversal ? "使用指南" : rules.isDLeague ? "聯盟檔案" : "聯盟設定",
    };
    document.querySelectorAll("#mainTabs .nav-tab").forEach((btn) => {
      const isAct = btn.dataset.tab === state.activeTab;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", String(isAct));
      const lblEl = btn.querySelector(".tab-label");
      if (lblEl && tabLabelMap[btn.dataset.tab]) lblEl.textContent = tabLabelMap[btn.dataset.tab];
    });

    const extBanner = buildExternalLeagueBanner();
    if (state.activeTab === "today") {
      if (!["brief", "action", "recap"].includes(state.todaySubTab)) state.todaySubTab = "brief";
      const subBar = `
        <div class="subtab-bar">
          <div class="segmented" id="todaySubSwitch">
            <button class="${state.todaySubTab === "brief" ? "active" : ""}" data-tsub="brief">⚡ 今日焦點</button>
            <button class="${state.todaySubTab === "action" ? "active" : ""}" data-tsub="action">🎯 補場與替補</button>
            <button class="${state.todaySubTab === "recap" ? "active" : ""}" data-tsub="recap">🌙 比分與動態</button>
          </div>
        </div>`;
      root.innerHTML = extBanner + subBar + renderTodayHub(analytics);
    } else if (state.activeTab === "league") {
      if (rules.isUniversal) {
        root.innerHTML = extBanner + renderUniversalLeagueGuide();
      } else if (rules.isSeasonLong) {
        state.leagueSubTab = "standings";
        root.innerHTML = extBanner + renderStandings(analytics);
      } else {
        if (!["standings", "trends", "matchups"].includes(state.leagueSubTab)) state.leagueSubTab = "standings";
        const subBar = `
          <div class="subtab-bar">
            <div class="segmented" id="leagueSubSwitch">
              <button class="${state.leagueSubTab === "standings" ? "active" : ""}" data-lsub="standings">🏆 戰績榜</button>
              <button class="${state.leagueSubTab === "trends" ? "active" : ""}" data-lsub="trends">📈 走勢與運氣</button>
              <button class="${state.leagueSubTab === "matchups" ? "active" : ""}" data-lsub="matchups">⚔️ 對戰看板</button>
            </div>
          </div>`;
        root.innerHTML = extBanner + subBar + (state.leagueSubTab === "matchups" ? renderMatchups() : renderStandings(analytics));
      }
    } else if (state.activeTab === "market") {
      if (state.marketSubTab === "waivers") state.marketSubTab = state.waiverSubTab || "radar";
      const validMarketSubs = ["radar", "form", "trends", ...(caps.showLeagueTx ? ["tx"] : []), "schedule", "rosters"];
      if (!validMarketSubs.includes(state.marketSubTab)) state.marketSubTab = "radar";
      const tSum = state.trends?.summary || {};
      const existingHasTrade = (state.trends?.transactions || []).some((tx) => tx.type === "trade");
      const extraTradeCount = existingHasTrade ? 0 : (state.data.trades || []).length;
      const totalTxBadge = (tSum.transactionsCount || (state.trends?.transactions || []).length) + extraTradeCount;
      const hotFaBadge = tSum.hotFaCount || 0;
      const subBar = `
        <div class="subtab-bar">
          <div class="segmented" id="marketSubSwitch">
            <button class="${state.marketSubTab === "radar" ? "active" : ""}" data-msub="radar">${caps.showWaiverSimulator ? "🎯 抓放與 FA" : "📡 FA 觀察池"}</button>
            <button class="${state.marketSubTab === "form" ? "active" : ""}" data-msub="form">🔥 L7/L14 近況</button>
            <button class="${state.marketSubTab === "trends" ? "active" : ""}" data-msub="trends">📈 全球 Trends${hotFaBadge ? `<span class="subtab-meta-badge">${hotFaBadge}</span>` : ""}</button>
            ${caps.showLeagueTx ? `<button class="${state.marketSubTab === "tx" ? "active" : ""}" data-msub="tx">📋 本盟異動${totalTxBadge ? `<span class="subtab-meta-badge">${totalTxBadge}</span>` : ""}</button>` : ""}
            <button class="${state.marketSubTab === "schedule" ? "active" : ""}" data-msub="schedule">${caps.showPlayoffs ? "📅 賽程季後賽" : "📅 賽程與 DvP"}</button>
            <button class="${state.marketSubTab === "rosters" ? "active" : ""}" data-msub="rosters">${rules.isUniversal ? "🏀 總庫與買賣" : "🏀 陣容與買賣"}</button>
          </div>
        </div>`;
      if (state.marketSubTab === "rosters") {
        root.innerHTML = extBanner + subBar + renderRosters();
      } else {
        state.waiverSubTab = state.marketSubTab;
        root.innerHTML = extBanner + subBar + renderWaivers();
      }
    } else if (state.activeTab === "analytics") {
      const aItems = [
        ...(caps.showMultiTeamAnalytics ? [["profile", rules.isHighScore ? `🔥 ${rules.starterSlots}先發爆發` : rules.isPoints ? "📊 單隊積分診斷" : rules.isRoto ? "📊 單隊 Roto 診斷" : `📊 單隊診斷 & 1v${Math.max(1, rules.numTeams - 1)}`]] : []),
        ...(caps.showH2hCompare ? [["h2h", rules.isHighScore ? "⚔️ 席位高分對決" : "⚔️ 1v1 捉對"]] : []),
        ...(caps.showMultiTeamAnalytics ? [["heatmap", rules.isHighScore ? "🏆 聯盟爆發排行" : rules.isPoints ? "🏆 聯盟積分戰力" : rules.isRoto ? "🔥 Roto 熱力圖" : "🔥 熱力圖 & 偵察"]] : []),
        ["zscore", rules.isHighScore ? "🔥 爆發天花板排行" : rules.isPoints ? "🧮 FPTS/G 排行" : `🧮 ${rules.catLabel} 權重排行`],
        ["trade", rules.isUniversal ? "⚖️ 自由球員／交易比較" : (caps.showTradeFinder ? "⚖️ 交易試算 & 速配" : "⚖️ 交易試算機")],
        ...(caps.showStreamingTools ? [["stream", rules.isUniversal ? "⚡ 自訂名單補場" : rules.isHighScore ? "🎯 短板升級模擬" : `⚡ ${rules.maxMoves === null ? "不限次" : `${rules.maxMoves} 次`}撿人策略`]] : []),
      ];
      if (!aItems.some(([k]) => k === state.analyticsMode)) state.analyticsMode = aItems[0][0];
      const subBar = `
        <div class="subtab-bar">
          <div class="segmented" id="analyticsModeSwitch">
            ${aItems.map(([k, lbl]) => `<button class="${state.analyticsMode === k ? "active" : ""}" data-amode="${k}">${lbl}</button>`).join("")}
          </div>
        </div>`;
      root.innerHTML = extBanner + subBar + renderAnalytics(analytics);
    } else if (state.activeTab === "keepers") {
      const hasDraft = !rules.isUniversal && !rules.isPreDraft && Boolean(state.data?.draftResults?.picks?.length);
      const validKeepSubs = rules.isDLeague
        ? ["rules", ...(hasDraft ? ["draft"] : []), "keepers", "hof", "glossary"]
        : ["rules", ...(hasDraft ? ["draft"] : []), "glossary"];
      if (!validKeepSubs.includes(state.keepersSubTab)) state.keepersSubTab = "rules";
      const subBar = rules.isDLeague
        ? `
          <div class="subtab-bar">
            <div class="segmented" id="keepersSubSwitch">
              <button class="${state.keepersSubTab === "rules" ? "active" : ""}" data-ksub="rules">📘 規章與 Q&amp;A</button>
              ${hasDraft ? `<button class="${state.keepersSubTab === "draft" ? "active" : ""}" data-ksub="draft">🎯 選秀結果與評比</button>` : ""}
              <button class="${state.keepersSubTab === "keepers" ? "active" : ""}" data-ksub="keepers">🌟 Keeper 與台帳</button>
              <button class="${state.keepersSubTab === "hof" ? "active" : ""}" data-ksub="hof">🏛️ 歷屆名人堂</button>
              <button class="${state.keepersSubTab === "glossary" ? "active" : ""}" data-ksub="glossary">📖 術語辭典</button>
            </div>
          </div>`
        : `
          <div class="subtab-bar">
            <div class="segmented" id="keepersSubSwitch">
              <button class="${state.keepersSubTab === "rules" ? "active" : ""}" data-ksub="rules">${rules.isUniversal ? "📘 使用指南" : "⚙️ 系統設定"}</button>
              ${hasDraft ? `<button class="${state.keepersSubTab === "draft" ? "active" : ""}" data-ksub="draft">🎯 選秀結果與評比</button>` : ""}
              <button class="${state.keepersSubTab === "glossary" ? "active" : ""}" data-ksub="glossary">📖 術語辭典</button>
            </div>
          </div>`;
      root.innerHTML = extBanner + subBar + renderKeepersAndRules();
    }

    hidePlayerPopover();
    initResponsiveTables(root);
    bindDynamicEvents();
    if (state.activeTab === "keepers" && state.keepersSubTab === "glossary") wireGlossaryEvents(root, "page");
    syncHeaderHeightVar();
  }

  let _tableResizeBound = false;
  function syncTableShellScroll(shell, wrap) {
    const maxScroll = wrap.scrollWidth - wrap.clientWidth;
    const isScrollable = maxScroll > 4;
    shell.classList.toggle("is-scrollable", isScrollable);
    if (!isScrollable) {
      shell.classList.remove("has-scrolled", "is-scrolled-end");
      return;
    }
    if (wrap.scrollLeft > 12) shell.classList.add("has-scrolled");
    shell.classList.toggle("is-scrolled-end", wrap.scrollLeft >= maxScroll - 6);
  }

  function initResponsiveTables(root) {
    if (!root) return;
    const wraps = root.querySelectorAll(".table-wrap");
    wraps.forEach((wrap) => {
      const table = wrap.querySelector("table.data-table");
      if (table && !table.classList.contains("box-table")) {
        const headerRow = table.querySelector("thead tr");
        const ths = headerRow ? Array.from(headerRow.children) : [];
        if (ths.length >= 2) {
          const firstLabel = (ths[0].textContent || "").trim();
          const stickyIdx = (ths.length >= 3 && (/^(?:#|名次|排名|順位|No\.?)$/i.test(firstLabel) || (firstLabel.includes("#") && firstLabel.length <= 5))) ? 1 : 0;
          ths[stickyIdx]?.classList.add("sticky-col");
          table.querySelectorAll("tbody tr").forEach((tr) => {
            if (tr.children.length === 1 && tr.children[0].colSpan > 1) return;
            const cell = tr.children[stickyIdx];
            if (cell && cell.colSpan === 1) cell.classList.add("sticky-col");
          });
        }
      }

      let shell = wrap.parentElement;
      if (!shell || !shell.classList.contains("table-shell")) {
        shell = document.createElement("div");
        shell.className = "table-shell";
        wrap.parentNode?.insertBefore(shell, wrap);
        shell.appendChild(wrap);
        const hint = document.createElement("span");
        hint.className = "table-scroll-hint";
        hint.setAttribute("aria-hidden", "true");
        hint.textContent = "← 左右滑動 →";
        shell.appendChild(hint);
      }

      if (!wrap.dataset.scrollSyncBound) {
        wrap.dataset.scrollSyncBound = "1";
        wrap.addEventListener("scroll", () => syncTableShellScroll(shell, wrap), { passive: true });
      }
      syncTableShellScroll(shell, wrap);
    });

    if (!_tableResizeBound) {
      _tableResizeBound = true;
      window.addEventListener("resize", () => {
        document.querySelectorAll("#appRoot .table-shell").forEach((shell) => {
          const wrap = shell.querySelector(".table-wrap");
          if (wrap) syncTableShellScroll(shell, wrap);
        });
      }, { passive: true });
    }
  }

  function renderSkeletonShell(label = "⏳ 正在載入資料…") {
    return `
      <div class="skeleton-shell" aria-busy="true" aria-label="${esc(label)}">
        <div class="skeleton-status-row"><span>${esc(label)}</span></div>
        <div class="skeleton-kpi-grid">
          <div class="skeleton-card"><div class="skeleton-block skeleton-line w-40"></div><div class="skeleton-block skeleton-line lg"></div><div class="skeleton-block skeleton-line w-80"></div></div>
          <div class="skeleton-card"><div class="skeleton-block skeleton-line w-40"></div><div class="skeleton-block skeleton-line lg"></div><div class="skeleton-block skeleton-line w-80"></div></div>
          <div class="skeleton-card"><div class="skeleton-block skeleton-line w-40"></div><div class="skeleton-block skeleton-line lg"></div><div class="skeleton-block skeleton-line w-80"></div></div>
          <div class="skeleton-card"><div class="skeleton-block skeleton-line w-40"></div><div class="skeleton-block skeleton-line lg"></div><div class="skeleton-block skeleton-line w-80"></div></div>
        </div>
        <div class="skeleton-panel-grid">
          <div class="skeleton-card"><div class="skeleton-block skeleton-line w-60"></div><div class="skeleton-block skeleton-row"></div><div class="skeleton-block skeleton-row"></div><div class="skeleton-block skeleton-row"></div></div>
          <div class="skeleton-card"><div class="skeleton-block skeleton-line w-60"></div><div class="skeleton-block skeleton-row"></div><div class="skeleton-block skeleton-row"></div><div class="skeleton-block skeleton-row"></div></div>
        </div>
      </div>`;
  }

  function bindDynamicEvents() {
    const root = document.getElementById("appRoot");

    document.getElementById("copyLeagueShareBtn")?.addEventListener("click", async () => {
      const isRootShortHost = (window.location.pathname === "/" || window.location.pathname === "/index.html")
        && !window.location.hostname.endsWith("github.io");
      const shareUrl = isRootShortHost
        ? (state.activeLeagueId === UNIVERSAL_LEAGUE_ID
          ? `${window.location.origin}/`
          : `${window.location.origin}/l/${encodeURIComponent(state.activeLeagueId)}`)
        : (state.activeLeagueId === UNIVERSAL_LEAGUE_ID
          ? `${window.location.origin}${window.location.pathname}`
          : `${window.location.origin}${window.location.pathname}?league=${encodeURIComponent(state.activeLeagueId)}`);
      try { await navigator.clipboard.writeText(shareUrl); showToast("已複製分享連結！"); }
      catch { showToast(`分享連結：${shareUrl}`); }
    });
    document.getElementById("refreshExternalLeagueBtn")?.addEventListener("click", () => {
      const remCd = getRemainingRefreshCooldownSec();
      if (remCd > 0) {
        showToast(`冷卻中，請於 ${remCd} 秒後再手動刷新`);
        return;
      }
      switchLeague(state.activeLeagueId, { forceRefresh: true, updateUrl: false });
    });
    document.getElementById("bannerSwitchLeagueBtn")?.addEventListener("click", openLeagueModal);
    document.getElementById("openCustomRosterBtn")?.addEventListener("click", openCustomRosterModal);
    root.querySelectorAll("[data-open-custom-roster]").forEach((btn) => {
      btn.addEventListener("click", openCustomRosterModal);
    });
    root.querySelectorAll("[data-open-league-modal]").forEach((btn) => {
      btn.addEventListener("click", openLeagueModal);
    });
    root.querySelectorAll("[data-open-zscore]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateWithSecondary(() => {
          state.activeTab = "analytics";
          state.analyticsMode = "zscore";
        }, true);
      });
    });
    root.querySelectorAll("#returnUniversalBtn, [data-return-universal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchLeague(UNIVERSAL_LEAGUE_ID, { updateUrl: true });
      });
    });
    root.querySelectorAll("[data-open-standings]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = "league";
        state.leagueSubTab = "standings";
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
    root.querySelectorAll(".quick-jump-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.jumpTarget || "");
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    document.getElementById("toggleTodayInjBtn")?.addEventListener("click", () => {
      state.todayInjExpanded = !state.todayInjExpanded;
      render();
    });
    document.getElementById("startSitTeamSelect")?.addEventListener("change", (e) => {
      state.startSitTeamId = Number(e.target.value) || null;
      render();
    });
    document.getElementById("toggleNewsBtn")?.addEventListener("click", () => {
      state.newsExpanded = !state.newsExpanded;
      render();
    });

    root.querySelectorAll("[data-focus-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.focusPick;
        applyFocusTeam(val === "ALL" ? null : Number(val), true);
        render();
        showToast(val === "ALL" ? "已切回全聯盟公開中立視角" : "已記住你的球隊視角（僅存於本機）");
      });
    });
    root.querySelectorAll("#nmuScopeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.nmuFaOnly = btn.dataset.nmufa === "1";
        render();
      });
    });
    root.querySelectorAll("[data-open-stream]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateWithSecondary(() => {
          state.activeTab = "analytics";
          state.analyticsMode = "stream";
          if (state.focusTeamId) state.streamTeamId = state.focusTeamId;
        });
      });
    });

    // Unified sticky sub-tab switches & Daily Hub quick links
    root.querySelectorAll("#todaySubSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchSubTab(() => { state.todaySubTab = btn.dataset.tsub || "brief"; }, "#todaySubSwitch");
      });
    });
    root.querySelectorAll("#leagueSubSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchSubTab(() => { state.leagueSubTab = btn.dataset.lsub || "standings"; }, "#leagueSubSwitch");
      });
    });
    root.querySelectorAll("#marketSubSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.msub || "radar";
        switchSubTab(() => {
          state.marketSubTab = target;
          if (target !== "rosters") state.waiverSubTab = target;
        }, "#marketSubSwitch");
      });
    });
    root.querySelectorAll("#keepersSubSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchSubTab(() => { state.keepersSubTab = btn.dataset.ksub || "rules"; }, "#keepersSubSwitch");
      });
    });
    root.querySelectorAll("#draftViewSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.draftViewMode = btn.dataset.dview || "round";
        render();
      });
    });
    root.querySelectorAll("#draftRoundChips button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.draftRound = Number(btn.dataset.dround) || 1;
        render();
      });
    });
    document.getElementById("draftTeamSelect")?.addEventListener("change", (e) => {
      state.draftTeamId = e.target.value || "ALL";
      render();
    });
    const dInp = document.getElementById("draftSearchInput");
    if (dInp) {
      let dComp = false;
      dInp.addEventListener("compositionstart", () => { dComp = true; });
      dInp.addEventListener("compositionend", (e) => {
        dComp = false;
        state.draftSearch = e.target.value;
        render();
      });
      dInp.addEventListener("input", (e) => {
        if (dComp || e.isComposing) return;
        state.draftSearch = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById("draftSearchInput");
        if (next) {
          next.focus();
          try { if (pos != null) next.setSelectionRange(pos, pos); } catch {}
        }
      });
    }
    root.querySelectorAll("[data-open-matchups]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.matchupWeek = state.data?.meta?.currentWeek || 9;
        state.activeTab = "league";
        state.leagueSubTab = "matchups";
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
    root.querySelectorAll("[data-open-schedule]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateWithSecondary(() => {
          state.activeTab = "market";
          state.marketSubTab = "schedule";
          state.waiverSubTab = "schedule";
        }, true);
      });
    });
    root.querySelectorAll("[data-open-nmu]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateWithSecondary(() => {
          state.activeTab = "market";
          state.marketSubTab = "form";
          state.waiverSubTab = "form";
          state.formBoard = "nmu";
        }, true);
      });
    });
    root.querySelectorAll("[data-apply-trade-match]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const oppId = Number(btn.dataset.applyTradeMatch);
        if (!oppId || oppId === state.tradeTeamAId) return;
        const sA = btn.dataset.applySenda;
        const sB = btn.dataset.applySendb;
        state.tradeTeamBId = oppId;
        state.tradeSendA.clear();
        state.tradeSendB.clear();
        if (sA) state.tradeSendA.add(sA);
        if (sB) state.tradeSendB.add(sB);
        render();
        showToast("已將速配對象與參考籌碼帶入交易試算機！");
      });
    });

    // Trade Calculator Punt chips
    root.querySelectorAll("[data-tpunt-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.tpuntCat;
        if (state.tradePuntCats.has(k)) {
          state.tradePuntCats.delete(k);
        } else {
          if (state.tradePuntCats.size >= CATS.length - 1) {
            showToast("至少需保留 1 項比項進行判讀");
            return;
          }
          state.tradePuntCats.add(k);
        }
        render();
      });
    });
    document.getElementById("clearTradePuntBtn")?.addEventListener("click", () => {
      state.tradePuntCats.clear();
      render();
    });

    // Player News Hover & Click Popover (desktop hover + mobile tap)
    root.querySelectorAll("[data-hover-player]").forEach((btn) => {
      btn.addEventListener("mouseenter", () => showPlayerPopover(btn, btn.dataset.hoverPlayer));
      btn.addEventListener("mouseleave", () => { _popoverHideTimer = setTimeout(hidePlayerPopover, 260); });
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        showPlayerPopover(btn, btn.dataset.hoverPlayer);
      });
    });

    // Player Profile Modal & Career History Modal buttons (available across all tabs)
    root.querySelectorAll("[data-player-modal]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openCareerModal(btn.dataset.playerYid, btn.dataset.playerModal, "summary");
      });
    });
    root.querySelectorAll("[data-career-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openCareerModal(btn.dataset.careerId, btn.dataset.careerName, "career");
      });
    });
    root.querySelectorAll(".player-ext-links a").forEach((a) => {
      a.addEventListener("click", (e) => e.stopPropagation());
    });

    // Z-Score Weight Matrix, Scoring Model, Time Window & Filter events
    root.querySelectorAll("[data-zcheck-cat]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const k = chk.dataset.zcheckCat;
        if (chk.checked) {
          state.zPuntCats.delete(k);
        } else {
          if (state.zPuntCats.size >= CATS.length - 1) {
            chk.checked = true;
            showToast("至少需保留 1 項比項進行排序");
            return;
          }
          state.zPuntCats.add(k);
        }
        render();
      });
    });
    root.querySelectorAll("[data-zweight-cat]").forEach((sel) => {
      sel.addEventListener("change", () => {
        state.zWeights[sel.dataset.zweightCat] = Number(sel.value) || 1;
        render();
      });
    });
    document.getElementById("zPresetHtbBtn")?.addEventListener("click", () => {
      state.zPuntCats.clear();
      state.zWeights = Object.fromEntries(CATS.map((c) => [c.key, c.key === "to" ? 0.25 : 1]));
      state.zModel = "h2h";
      render();
      showToast("已套用預設（H2H 負分封頂 + TO ×0.25）");
    });
    document.getElementById("zPresetStdBtn")?.addEventListener("click", () => {
      state.zPuntCats.clear();
      state.zWeights = Object.fromEntries(CATS.map((c) => [c.key, 1]));
      state.zModel = "standard";
      render();
      showToast("已套用標準 9-Cat（全權重 ×1.0）");
    });
    root.querySelectorAll("#zWindowSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => { state.zWindow = btn.dataset.zwin; state.zLimit = 30; render(); });
    });
    root.querySelectorAll("#zModelSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => { state.zModel = btn.dataset.zmodel; render(); });
    });
    root.querySelectorAll("#zShowModeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => { state.zShowMode = btn.dataset.zshow; render(); });
    });
    document.getElementById("zPosSelect")?.addEventListener("change", (e) => { state.zPosFilter = e.target.value; state.zLimit = 30; render(); });
    document.getElementById("zNbaTeamSelect")?.addEventListener("change", (e) => { state.zNbaTeamFilter = e.target.value; state.zLimit = 30; render(); });
    document.getElementById("zMinGpChk")?.addEventListener("change", (e) => {
      state.zMinGpFilter = e.target.checked;
      state.zLimit = 30;
      render();
    });
    document.getElementById("clearZPuntBtn")?.addEventListener("click", () => {
      state.zPuntCats.clear();
      render();
    });
    root.querySelectorAll("#zScopeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.zScope = btn.dataset.zscope;
        state.zLimit = 30;
        render();
      });
    });
    document.getElementById("zShowMoreBtn")?.addEventListener("click", () => { state.zLimit += 50; render(); });
    document.getElementById("zShowAllBtn")?.addEventListener("click", () => { state.zLimit = 10000; render(); });
    const zSearch = document.getElementById("zSearchInput");
    if (zSearch) {
      let zComp = false;
      zSearch.addEventListener("compositionstart", () => { zComp = true; });
      zSearch.addEventListener("compositionend", (e) => {
        zComp = false;
        state.zSearch = e.target.value;
        state.zLimit = 30;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById("zSearchInput");
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
      zSearch.addEventListener("input", (e) => {
        if (zComp || e.isComposing) return;
        state.zSearch = e.target.value;
        state.zLimit = 30;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById("zSearchInput");
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
    }

    // Schedule Week switcher & Buy Low / Sell High switcher
    root.querySelectorAll("#schedWeekSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => { state.schedWeekMode = btn.dataset.sweek; render(); });
    });
    root.querySelectorAll("#dvpPosSwitch button[data-dvp-pos]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pk = btn.dataset.dvpPos;
        if (state.dvpSort.pos === pk) {
          state.dvpSort.dir = state.dvpSort.dir === "desc" ? "asc" : "desc";
        } else {
          state.dvpSort.pos = pk;
          state.dvpSort.dir = "desc";
        }
        render();
      });
    });
    root.querySelectorAll("#waiverPer36Switch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.waiverPer36 = btn.dataset.wper36 === "1";
        render();
      });
    });
    root.querySelectorAll("#regModeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => { state.regMode = btn.dataset.regmode; render(); });
    });

    // Standings sort
    root.querySelectorAll("th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.sort;
        if (state.standingsSort.col === col) state.standingsSort.dir = state.standingsSort.dir === "asc" ? "desc" : "asc";
        else {
          state.standingsSort.col = col;
          state.standingsSort.dir = ["wins", "pct", "moves", "inj", "luck", "recent3"].includes(col) ? "desc" : "asc";
        }
        render();
      });
    });

    root.querySelectorAll("#standingsModeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.standingsMode = btn.dataset.stmode || "live";
        render();
      });
    });

    document.getElementById("resetStandingsSort")?.addEventListener("click", () => {
      state.standingsSort = { col: "rank", dir: "asc" };
      render();
    });

    root.querySelectorAll("[data-tb-team]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tid = Number(btn.dataset.tbTeam);
        if (Number.isFinite(tid)) {
          state.tradeTeamBId = tid;
          state.tradeSendB.clear();
          render();
          showToast("已帶入該掛牌球隊為交易對手");
        }
      });
    });

    const tmInp = document.getElementById("tradeMarketSearchInput");
    if (tmInp) {
      let tmComp = false;
      tmInp.addEventListener("compositionstart", () => { tmComp = true; });
      tmInp.addEventListener("compositionend", (e) => {
        tmComp = false;
        state.tradeMarketSearch = e.target.value;
        render();
      });
      tmInp.addEventListener("input", (e) => {
        if (tmComp || e.isComposing) return;
        state.tradeMarketSearch = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById("tradeMarketSearchInput");
        if (next) {
          next.focus();
          try { if (pos != null) next.setSelectionRange(pos, pos); } catch {}
        }
      });
    }

    root.querySelectorAll("#teamLogViewSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.tpanel || "current";
        state.teamPanelMode = mode;
        state.teamLogError = "";
        if (mode === "teamlog" && state.rosterTeamId != null) {
          ensureTeamLogLoaded(state.activeLeagueId, state.rosterTeamId);
        }
        render();
      });
    });

    // Trend chart filter & focus
    root.querySelectorAll("#trendFilterSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.trendFilter = btn.dataset.tfilter;
        state.trendFocusId = null;
        render();
      });
    });

    root.querySelectorAll("[data-trend-focus]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = btn.dataset.trendFocus;
        if (v === "clear") state.trendFocusId = null;
        else {
          const id = Number(v);
          state.trendFocusId = state.trendFocusId === id ? null : id;
          if (state.trendFocusId) state.trendFilter = "all";
        }
        render();
      });
    });

    // Matchup week & projection mode switchers
    root.querySelectorAll("[data-mweek]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = Number(btn.dataset.mweek);
        state.matchupWeek = w;
        state.externalWeekError = null;
        const rules = getLeagueRules();
        const curWk = state.data?.meta?.currentWeek || 1;
        const hasWeek = (state.data?.weeklyMatchups || []).some((m) => m.week === w);
        if (!rules.isDLeague && w < curWk && !hasWeek && !state.loadedExternalWeeks.has(w)) {
          fetchExternalWeekMatchups(state.activeLeagueId, w);
        } else {
          render();
        }
      });
    });
    root.querySelectorAll("#matchupViewSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.matchupViewMode = btn.dataset.mview;
        render();
      });
    });

    // Jump to team analytics
    root.querySelectorAll("[data-inspect-team]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateWithSecondary(() => {
          state.selectedTeamId = Number(btn.dataset.inspectTeam);
          state.activeTab = "analytics";
          state.analyticsMode = "profile";
        }, true);
      });
    });

    // Jump to 1v1 pair
    root.querySelectorAll("[data-compare-pair]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [a, b] = btn.dataset.comparePair.split(",").map(Number);
        navigateWithSecondary(() => {
          state.h2hTeamAId = a;
          state.h2hTeamBId = b;
          state.activeTab = "analytics";
          state.analyticsMode = "h2h";
        }, true);
      });
    });

    // Copy LINE report & PNG Report Card
    document.getElementById("openReportCardBtn")?.addEventListener("click", () => openReportCardModal());
    document.getElementById("copyLineReportBtn")?.addEventListener("click", () => copyTextToClipboard(buildLineReportText(), "已複製 LINE 群組即時戰報！"));

    // Analytics sub-modes
    root.querySelectorAll("#analyticsModeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchSubTab(() => { state.analyticsMode = btn.dataset.amode; }, "#analyticsModeSwitch");
      });
    });

    // Streaming Optimizer events
    document.getElementById("streamTeamSelect")?.addEventListener("change", (e) => {
      state.streamTeamId = Number(e.target.value);
      render();
    });
    root.querySelectorAll("#streamWeekSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.streamWeekTarget = btn.dataset.sweek;
        render();
      });
    });
    root.querySelectorAll("#hsStrategySwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.hsStreamStrategy = btn.dataset.hsStrat || "balanced";
        render();
      });
    });
    root.querySelectorAll("#streamMovesSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.streamMovesLeft = Number(btn.dataset.smoves);
        render();
      });
    });
    root.querySelectorAll("#streamModeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.streamMode = btn.dataset.smode;
        render();
      });
    });
    document.getElementById("streamWaiverChk")?.addEventListener("change", (e) => {
      state.streamIncludeWaivers = e.target.checked;
      render();
    });
    root.querySelectorAll("[data-stream-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.streamCat;
        if (state.streamMode !== "custom") {
          state.streamMode = "custom";
          state.streamTargetCats.clear();
          state.streamTargetCats.add(k);
        } else if (state.streamTargetCats.has(k)) {
          state.streamTargetCats.delete(k);
          if (state.streamTargetCats.size === 0) state.streamMode = "auto";
        } else {
          state.streamTargetCats.add(k);
        }
        render();
      });
    });

    document.getElementById("profileTeamSelect")?.addEventListener("change", (e) => {
      state.selectedTeamId = Number(e.target.value);
      if (state.rememberTeam) applyFocusTeam(state.selectedTeamId, true);
      render();
    });

    document.getElementById("rememberTeamChk")?.addEventListener("change", (e) => {
      if (e.target.checked) {
        applyFocusTeam(state.selectedTeamId, true);
        showToast("已僅於你的瀏覽器記住常用視角");
      } else {
        applyFocusTeam(null, true);
        showToast("已清除本機隊伍記憶");
      }
      render();
    });

    document.getElementById("h2hSelectA")?.addEventListener("change", (e) => { state.h2hTeamAId = Number(e.target.value); render(); });
    document.getElementById("h2hSelectB")?.addEventListener("change", (e) => { state.h2hTeamBId = Number(e.target.value); render(); });
    document.getElementById("h2hSwapBtn")?.addEventListener("click", () => {
      [state.h2hTeamAId, state.h2hTeamBId] = [state.h2hTeamBId, state.h2hTeamAId];
      render();
    });

    root.querySelectorAll("[data-punt-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.puntCat;
        if (state.puntedCats.has(k)) state.puntedCats.delete(k);
        else state.puntedCats.add(k);
        render();
      });
    });
    document.getElementById("clearPuntBtn")?.addEventListener("click", () => { state.puntedCats.clear(); render(); });

    root.querySelectorAll("#heatmapModeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => { state.heatmapMode = btn.dataset.hmode; render(); });
    });
    root.querySelectorAll("th[data-hsort]").forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.hsort;
        if (state.heatmapSort.col === col) state.heatmapSort.dir = state.heatmapSort.dir === "asc" ? "desc" : "asc";
        else { state.heatmapSort.col = col; state.heatmapSort.dir = col === "rank" ? "asc" : (state.heatmapMode === "records" ? "desc" : "asc"); }
        render();
      });
    });

    // Trade Calculator events (guard against selecting same team on both sides)
    document.getElementById("tradeSelectA")?.addEventListener("change", (e) => {
      const prevA = state.tradeTeamAId;
      const nextA = Number(e.target.value);
      state.tradeTeamAId = nextA;
      state.tradeSendA.clear();
      if (state.tradeTeamBId === nextA) {
        const fallbackB = (prevA && prevA !== nextA) ? prevA : (state.data?.teams || []).find((t) => t.id !== nextA)?.id;
        if (fallbackB) state.tradeTeamBId = fallbackB;
        state.tradeSendB.clear();
      }
      render();
    });
    document.getElementById("tradeSelectB")?.addEventListener("change", (e) => {
      const prevB = state.tradeTeamBId;
      const nextB = Number(e.target.value);
      state.tradeTeamBId = nextB;
      state.tradeSendB.clear();
      if (state.tradeTeamAId === nextB) {
        const fallbackA = (prevB && prevB !== nextB) ? prevB : (state.data?.teams || []).find((t) => t.id !== nextB)?.id;
        if (fallbackA) state.tradeTeamAId = fallbackA;
        state.tradeSendA.clear();
      }
      render();
    });
    root.querySelectorAll("input[data-trade-side]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const set = chk.dataset.tradeSide === "A" ? state.tradeSendA : state.tradeSendB;
        const name = chk.dataset.tradePlayer;
        if (chk.checked) set.add(name);
        else set.delete(name);
        render();
      });
    });
    document.getElementById("clearTradeBtn")?.addEventListener("click", () => {
      state.tradeSendA.clear();
      state.tradeSendB.clear();
      if (window.location.hash.startsWith("#cmp=")) {
        window.history?.replaceState?.({}, "", `${window.location.pathname}${window.location.search}`);
      }
      render();
    });
    const shareCompareIds = (sideAIds, sideBIds, toastMsg) => {
      const hash = encodeCompareHash({ sideAIds, sideBIds, puntCats: [...state.tradePuntCats] });
      if (!hash) {
        showToast("請至少加入一位擁有 Yahoo ID 的球員再分享");
        return;
      }
      const nextUrl = `${window.location.pathname}${window.location.search}${hash}`;
      try { window.history?.replaceState?.({}, "", nextUrl); } catch {}
      copyTextToClipboard(`${window.location.origin}${nextUrl}`, toastMsg);
    };
    document.getElementById("copyTradeShareBtn")?.addEventListener("click", () => {
      const tA = getTeamById(state.tradeTeamAId);
      const tB = getTeamById(state.tradeTeamBId);
      const idsA = (tA?.roster || []).filter((p) => state.tradeSendA.has(p.player) && p.yahooId).map((p) => String(p.yahooId));
      const idsB = (tB?.roster || []).filter((p) => state.tradeSendB.has(p.player) && p.yahooId).map((p) => String(p.yahooId));
      shareCompareIds(idsA, idsB, "已複製交易試算分享連結！");
    });
    document.getElementById("copyCompareShareBtn")?.addEventListener("click", () => {
      const pool = getFreeComparePool();
      const byName = new Map(pool.map((p) => [String(p.player || ""), p]));
      const idsA = [...state.freeCompareA].map((nm) => byName.get(nm)?.yahooId).filter(Boolean).map(String);
      const idsB = [...state.freeCompareB].map((nm) => byName.get(nm)?.yahooId).filter(Boolean).map(String);
      shareCompareIds(idsA, idsB, "已複製球員／交易比較分享連結！");
    });
    document.getElementById("clearFreeCmpBtn")?.addEventListener("click", () => {
      state.freeCompareA.clear();
      state.freeCompareB.clear();
      if (window.location.hash.startsWith("#cmp=")) {
        window.history?.replaceState?.({}, "", `${window.location.pathname}${window.location.search}`);
      }
      render();
    });
    root.querySelectorAll("[data-fcmp-remove]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const raw = String(btn.dataset.fcmpRemove || "");
        const sep = raw.indexOf("|");
        if (sep < 0) return;
        const side = raw.slice(0, sep);
        const nm = raw.slice(sep + 1);
        (side === "A" ? state.freeCompareA : state.freeCompareB).delete(nm);
        render();
      });
    });
    [["A", "freeCmpSearchA", "freeCmpDropA"], ["B", "freeCmpSearchB", "freeCmpDropB"]].forEach(([side, inputId, dropId]) => {
      const inp = document.getElementById(inputId);
      const drop = document.getElementById(dropId);
      if (!inp || !drop) return;
      const pool = getFreeComparePool();
      const targetSet = side === "A" ? state.freeCompareA : state.freeCompareB;
      const renderCmpDrop = (qRaw) => {
        const q = String(qRaw || "").trim().toLowerCase();
        if (!q) { drop.hidden = true; return; }
        const matches = pool
          .filter((p) => {
            const nm = String(p.player || "");
            if (!nm || targetSet.has(nm)) return false;
            return nm.toLowerCase().includes(q)
              || String(p.nbaTeam || "").toLowerCase().includes(q)
              || String(p.player || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q);
          })
          .slice(0, 8);
        if (!matches.length) {
          drop.innerHTML = `<div class="gs-empty">找不到符合「${esc(qRaw)}」的球員</div>`;
          drop.hidden = false;
          return;
        }
        drop.innerHTML = matches.map((p) => `
          <button type="button" class="gs-item" data-fcmp-add="${side}|${esc(p.player)}">
            <div><strong>${esc(p.player)}</strong> <span class="muted-xs">${esc(p.nbaTeam || "")} · ${esc(p.positions || "")}</span></div>
            <span class="pill pill-slate">#${p.rank ?? "—"}</span>
          </button>`).join("");
        drop.hidden = false;
        drop.querySelectorAll("[data-fcmp-add]").forEach((optBtn) => {
          optBtn.addEventListener("click", () => {
            const raw = String(optBtn.dataset.fcmpAdd || "");
            const sep = raw.indexOf("|");
            if (sep < 0) return;
            const s = raw.slice(0, sep);
            const nm = raw.slice(sep + 1);
            const dst = s === "A" ? state.freeCompareA : state.freeCompareB;
            if (dst.size >= 6) {
              showToast("單邊最多比較 6 位球員");
              return;
            }
            dst.add(nm);
            drop.hidden = true;
            render();
          });
        });
      };
      let composing = false;
      inp.addEventListener("compositionstart", () => { composing = true; });
      inp.addEventListener("compositionend", (e) => { composing = false; renderCmpDrop(e.target.value); });
      inp.addEventListener("input", (e) => { if (!composing && !e.isComposing) renderCmpDrop(e.target.value); });
      inp.addEventListener("focus", (e) => { if (e.target.value.trim()) renderCmpDrop(e.target.value); });
    });

    // Rosters & Player Rankings
    root.querySelectorAll("#rosterViewSwitch button").forEach((btn) => {
      btn.addEventListener("click", async () => {
        state.rosterViewMode = btn.dataset.rview;
        state.allPlayersLimit = 30;
        if (state.rosterViewMode === "buylow" && !state.analyticsLoaded) {
          const r = document.getElementById("appRoot");
          if (r) r.innerHTML = renderSkeletonShell("⏳ 正在載入進階 Z-Score 與低買高賣資料庫…");
          await ensurePlayerAnalytics();
        }
        render();
      });
    });
    root.querySelectorAll("#allNbaStatusSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.allNbaStatusFilter = btn.dataset.anstatus;
        state.allPlayersLimit = 30;
        render();
      });
    });
    document.getElementById("allNbaShowMoreBtn")?.addEventListener("click", () => {
      state.allPlayersLimit += 50;
      render();
    });
    document.getElementById("allNbaShowAllBtn")?.addEventListener("click", () => {
      state.allPlayersLimit = 10000;
      render();
    });
    // Unified single listener for jumping to any team's Roster tab from anywhere on the site
    root.querySelectorAll("[data-roster-team]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const switchingTab = state.activeTab !== "market" || state.marketSubTab !== "rosters";
        navigateWithSecondary(() => {
          state.rosterTeamId = Number(btn.dataset.rosterTeam);
          if (state.teamPanelMode === "teamlog") ensureTeamLogLoaded(state.activeLeagueId, state.rosterTeamId);
          state.rosterViewMode = "team";
          state.playerSearch = "";
          state.activeTab = "market";
          state.marketSubTab = "rosters";
        }, switchingTab);
      });
    });
    root.querySelectorAll("#rosterFilterSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.rosterFilter = btn.dataset.rfilter;
        state.allPlayersLimit = 30;
        render();
      });
    });
    root.querySelectorAll("th[data-rsort]").forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.rsort;
        if (state.rosterSort.col === col) state.rosterSort.dir = state.rosterSort.dir === "asc" ? "desc" : "asc";
        else { state.rosterSort.col = col; state.rosterSort.dir = ["slot", "rank", "to"].includes(col) ? "asc" : "desc"; }
        render();
      });
    });
    root.querySelectorAll("th[data-lsort]").forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.lsort;
        if (state.leaguePlayerSort.col === col) state.leaguePlayerSort.dir = state.leaguePlayerSort.dir === "asc" ? "desc" : "asc";
        else { state.leaguePlayerSort.col = col; state.leaguePlayerSort.dir = ["rank", "to"].includes(col) ? "asc" : "desc"; }
        render();
      });
    });

    // Archive season switcher
    root.querySelectorAll("#archiveSeasonSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.archiveSeason = btn.dataset.archSeason;
        render();
      });
    });

    // Waiver Radar, Yahoo Trends & League Transactions events
    root.querySelectorAll("#waiverSubTabSwitch button, [data-wtab-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.wtab || btn.dataset.wtabJump || "radar";
        switchSubTab(() => {
          state.waiverSubTab = target;
          state.marketSubTab = target;
        }, "#marketSubSwitch");
      });
    });
    root.querySelectorAll("#formBoardSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => { state.formBoard = btn.dataset.fboard; render(); });
    });
    root.querySelectorAll("#formWindowSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => { state.formWindow = btn.dataset.fwin; render(); });
    });
    root.querySelectorAll("#trendBoardSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.trendBoard = btn.dataset.tboard;
        render();
      });
    });
    root.querySelectorAll("#trendAvailSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.trendAvailFilter = btn.dataset.tavail;
        render();
      });
    });
    root.querySelectorAll("#txTypeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.txTypeFilter = btn.dataset.txtype;
        render();
      });
    });
    document.getElementById("txTeamSelect")?.addEventListener("change", (e) => {
      state.txTeamId = e.target.value;
      render();
    });
    root.querySelectorAll("#waiverScopeSwitch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.waiverScope = btn.dataset.wscope;
        state.waiverLimit = 25;
        render();
      });
    });
    document.getElementById("waiverShowMoreBtn")?.addEventListener("click", () => {
      state.waiverLimit += 50;
      render();
    });
    document.getElementById("waiverShowAllBtn")?.addEventListener("click", () => {
      state.waiverLimit = 10000;
      render();
    });
    const waiverSimEl = document.getElementById("waiverSimDetails");
    if (waiverSimEl) {
      const initSimOpen = Boolean(waiverSimEl.open);
      waiverSimEl.addEventListener("toggle", (e) => {
        const nextOpen = Boolean(e.target.open);
        // Ignore the synthetic initial `toggle` task queued by HTML parser for `<details open>`
        if (state.waiverSimOpen === null && nextOpen === initSimOpen) return;
        state.waiverSimOpen = nextOpen;
      });
    }
    document.getElementById("waiverTeamSelect")?.addEventListener("change", (e) => {
      state.waiverTeamId = Number(e.target.value);
      state.waiverDropPlayer = null;
      state.waiverSimOpen = true;
      render();
    });
    document.getElementById("waiverDropSelect")?.addEventListener("change", (e) => {
      state.waiverDropPlayer = e.target.value;
      state.waiverSimOpen = true;
      render();
    });
    document.getElementById("waiverAddSelect")?.addEventListener("change", (e) => {
      state.waiverAddPlayer = e.target.value;
      state.waiverSimOpen = true;
      render();
    });
    document.getElementById("waiverPosSelect")?.addEventListener("change", (e) => {
      state.waiverPos = e.target.value;
      state.waiverLimit = 25;
      render();
    });
    document.getElementById("waiverHealthyChk")?.addEventListener("change", (e) => {
      state.waiverHealthyOnly = e.target.checked;
      state.waiverLimit = 25;
      render();
    });
    root.querySelectorAll("#waiverPresetChips button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.waiverPreset = btn.dataset.wpreset;
        state.waiverLimit = 25;
        if (state.waiverPreset === "il") state.waiverHealthyOnly = false;
        render();
      });
    });
    root.querySelectorAll("th[data-wsort]").forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.wsort;
        if (state.waiverSort.col === col) state.waiverSort.dir = state.waiverSort.dir === "asc" ? "desc" : "asc";
        else { state.waiverSort.col = col; state.waiverSort.dir = ["rank", "to"].includes(col) ? "asc" : "desc"; }
        render();
      });
    });
    root.querySelectorAll("[data-sim-add]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.waiverAddPlayer = btn.dataset.simAdd;
        state.waiverSimOpen = true;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
        showToast(`已帶入 ${btn.dataset.simAdd} 進行抓放試算`);
      });
    });
    const wSearch = document.getElementById("waiverSearchInput");
    if (wSearch) {
      let composing = false;
      wSearch.addEventListener("compositionstart", () => { composing = true; });
      wSearch.addEventListener("compositionend", (e) => {
        composing = false;
        state.waiverSearch = e.target.value;
        state.waiverLimit = 25;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById("waiverSearchInput");
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
      wSearch.addEventListener("input", (e) => {
        if (composing || e.isComposing) return;
        state.waiverSearch = e.target.value;
        state.waiverLimit = 25;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById("waiverSearchInput");
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
    }

    // News Feed events
    root.querySelectorAll("#newsFilterChips button").forEach((btn) => {
      btn.addEventListener("click", () => { state.newsFilter = btn.dataset.nfilter; render(); });
    });
    document.getElementById("newsTeamSelect")?.addEventListener("change", (e) => {
      state.newsTeamId = e.target.value;
      render();
    });
    root.querySelectorAll("[data-jump-fa]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetPlayer = btn.dataset.jumpFa;
        const targetTeam = btn.dataset.jumpTeam ? Number(btn.dataset.jumpTeam) : null;
        const hasDropAttr = btn.hasAttribute("data-jump-drop");
        const targetDrop = btn.dataset.jumpDrop || "";
        navigateWithSecondary(() => {
          if (targetTeam) state.waiverTeamId = targetTeam;
          if (hasDropAttr) state.waiverDropPlayer = targetDrop || null;
          state.waiverAddPlayer = targetPlayer;
          state.waiverScope = "all";
          state.waiverSimOpen = true;
          state.waiverSubTab = "radar";
          state.activeTab = "market";
          state.marketSubTab = "radar";
        }, true);
        showToast(
          targetDrop === "__IL_FREE__"
            ? `已帶入「IL 空位免丟人 → 撿 ${targetPlayer}」至抓放試算機`
            : targetDrop
              ? `已帶入「丟 ${targetDrop} → 撿 ${targetPlayer}」至抓放試算機`
              : `已帶入 ${targetPlayer} 至抓放試算機`
        );
      });
    });

    const searchInput = document.getElementById("playerSearchInput");
    if (searchInput) {
      let composing = false;
      searchInput.addEventListener("compositionstart", () => { composing = true; });
      searchInput.addEventListener("compositionend", (e) => {
        composing = false;
        state.playerSearch = e.target.value;
        state.allPlayersLimit = 30;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById("playerSearchInput");
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
      searchInput.addEventListener("input", (e) => {
        if (composing || e.isComposing) return;
        state.playerSearch = e.target.value;
        state.allPlayersLimit = 30;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById("playerSearchInput");
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
    }
  }

  // ---------- WEEKLY REPORT PNG CARD GENERATOR (PURE HTML5 CANVAS, ZERO CORS) ----------
  function closeReportCardModal() {
    const modal = document.getElementById("reportCardModal");
    if (modal) { modal.hidden = true; modal.innerHTML = ""; }
  }

  function renderWeeklyReportCanvas() {
    const { teams, week9Matchups, meta } = state.data;
    const rules = getLeagueRules();
    const shownMatchups = (week9Matchups || []).slice(0, Math.min(8, (week9Matchups || []).length));
    const W = 1080, H = Math.max(1350, 254 + shownMatchups.length * 98 + 460);
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const rrect = (x, y, w, h, r, fill, stroke) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
    };
    const clipTxt = (str, maxW) => {
      let s = String(str || "");
      while (s.length > 1 && ctx.measureText(s).width > maxW) s = s.slice(0, -1);
      return s !== String(str || "") ? `${s}…` : s;
    };

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#0b1120");
    bg.addColorStop(0.5, "#0f172a");
    bg.addColorStop(1, "#020617");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle top amber glow bar
    const topBar = ctx.createLinearGradient(0, 0, W, 0);
    topBar.addColorStop(0, "#f59e0b");
    topBar.addColorStop(0.5, "#38bdf8");
    topBar.addColorStop(1, "#a855f7");
    ctx.fillStyle = topBar;
    ctx.fillRect(0, 0, W, 10);

    // Header
    ctx.fillStyle = "#fbbf24";
    ctx.font = "900 24px 'Space Grotesk', 'Noto Sans TC', sans-serif";
    ctx.fillText(`${String(rules.leagueName).toUpperCase()} FANTASY BASKETBALL · ${meta.season || "2026-27"}`, 56, 74);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "900 48px 'Noto Sans TC', 'Space Grotesk', sans-serif";
    ctx.fillText(`WEEK ${meta.currentWeek} 即時戰報 & 週日結算預測`, 56, 134);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 22px 'Space Grotesk', 'Noto Sans TC', sans-serif";
    ctx.fillText(`更新時間：${meta.matchupsUpdatedAt || meta.lastUpdated || ""}｜${rules.numTeams} 隊 H2H ${rules.catLabel}`, 56, 174);

    // Section 1: Matchups
    ctx.fillStyle = "#38bdf8";
    ctx.font = "800 24px 'Noto Sans TC', sans-serif";
    ctx.fillText(`⚔️ 本週 ${shownMatchups.length} 組對戰即時比分 vs 週日結算預測`, 56, 232);

    let y = 254;
    shownMatchups.forEach((m) => {
      const a = getTeamById(m.teamAId);
      const b = getTeamById(m.teamBId);
      const proj = projectWeekMatchup(m);
      rrect(56, y, W - 112, 86, 16, "rgba(30, 41, 59, 0.72)", "rgba(148, 163, 184, 0.22)");

      // Team A
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 25px 'Noto Sans TC', sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(clipTxt(`#${a.rank} ${a.name}`, 300), 82, y + 39);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 18px 'Space Grotesk', sans-serif";
      ctx.fillText(`${a.wins}-${a.losses}-${a.ties}`, 82, y + 68);

      // Live score pill center
      rrect(W / 2 - 110, y + 12, 220, 36, 10, "rgba(56, 189, 248, 0.16)", "rgba(56, 189, 248, 0.45)");
      ctx.fillStyle = "#7dd3fc";
      ctx.font = "900 24px 'Space Grotesk', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`LIVE ${m.scoreA} - ${m.scoreB}${m.ties ? `-${m.ties}` : ""}`, W / 2, y + 38);

      if (proj) {
        ctx.fillStyle = "#ddd6fe";
        ctx.font = "700 18px 'Noto Sans TC', sans-serif";
        ctx.fillText(`🔮 預估 ${proj.scoreA}-${proj.scoreB}${proj.ties ? `-${proj.ties}` : ""}${proj.flippable?.[0]?.cat ? `｜${proj.flippable[0].cat}膠著` : ""}`, W / 2, y + 72);
      }

      // Team B
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 25px 'Noto Sans TC', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(clipTxt(`${b.name} #${b.rank}`, 300), W - 82, y + 39);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 18px 'Space Grotesk', sans-serif";
      ctx.fillText(`${b.wins}-${b.losses}-${b.ties}`, W - 82, y + 68);

      ctx.textAlign = "left";
      y += 98;
    });

    // Section 2: Top 6 Standings (left) + Weekly Highlights (right)
    const sec2Y = y + 26;
    rrect(56, sec2Y, 470, 380, 18, "rgba(15, 23, 42, 0.9)", "rgba(245, 158, 11, 0.32)");
    ctx.fillStyle = "#fbbf24";
    ctx.font = "800 24px 'Noto Sans TC', sans-serif";
    ctx.fillText(`🏆 季後賽前 ${rules.playoffTeams} 強即時卡位`, 80, sec2Y + 42);

    let sy = sec2Y + 86;
    teams.slice(0, Math.min(6, rules.playoffTeams)).forEach((t) => {
      ctx.fillStyle = t.rank <= 3 ? "#fbbf24" : "#94a3b8";
      ctx.font = "900 22px 'Space Grotesk', sans-serif";
      ctx.fillText(`#${t.rank}`, 82, sy);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 22px 'Noto Sans TC', sans-serif";
      ctx.fillText(clipTxt(t.name, 225), 130, sy);
      ctx.fillStyle = "#34d399";
      ctx.font = "700 21px 'Space Grotesk', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(`${t.wins}-${t.losses}-${t.ties} (${(t.pct * 100).toFixed(1)}%)`, 502, sy);
      ctx.textAlign = "left";
      sy += 48;
    });

    // Right box: Luck & Hot FA Breakouts
    rrect(554, sec2Y, 470, 380, 18, "rgba(15, 23, 42, 0.9)", "rgba(56, 189, 248, 0.32)");
    ctx.fillStyle = "#7dd3fc";
    ctx.font = "800 24px 'Noto Sans TC', sans-serif";
    ctx.fillText("🔥 本週焦點：賽程運氣 & 近期爆發 FA", 578, sec2Y + 42);

    const luckTop = [...teams].sort((a, b) => safeLuck(b).luckDelta - safeLuck(a).luckDelta)[0];
    const luckBot = [...teams].sort((a, b) => safeLuck(a).luckDelta - safeLuck(b).luckDelta)[0];

    const allZeroLuck = rules.isPoints && teams.every((t) => Math.abs(safeLuck(t).luckDelta) < 0.05);
    if (allZeroLuck) {
      const pfTop = [...teams].sort((a, b) => Number(b.pointsFor ?? b.totalPoints ?? 0) - Number(a.pointsFor ?? a.totalPoints ?? 0));
      ctx.fillStyle = "#34d399";
      ctx.font = "700 20px 'Noto Sans TC', sans-serif";
      ctx.fillText(clipTxt(`🏆 積分領先 #1：${pfTop[0]?.name || "—"} (${Number(pfTop[0]?.pointsFor ?? 0).toLocaleString()})`, 424), 578, sec2Y + 90);
      ctx.fillStyle = "#fbbf24";
      ctx.fillText(clipTxt(`🥈 積分緊追 #2：${pfTop[1]?.name || "—"} (${Number(pfTop[1]?.pointsFor ?? 0).toLocaleString()})`, 424), 578, sec2Y + 132);
    } else {
      ctx.fillStyle = "#34d399";
      ctx.font = "700 20px 'Noto Sans TC', sans-serif";
      ctx.fillText(clipTxt(`🍀 最受眷顧：${luckTop.name} (${safeLuck(luckTop).luckDelta >= 0 ? "+" : ""}${safeLuck(luckTop).luckDelta.toFixed(1)} 勝)`, 424), 578, sec2Y + 90);

      ctx.fillStyle = "#fb7185";
      ctx.fillText(clipTxt(`💀 最背強運：${luckBot.name} (${safeLuck(luckBot).luckDelta.toFixed(1)} 勝)`, 424), 578, sec2Y + 132);
    }

    ctx.fillStyle = "#fbbf24";
    ctx.font = "800 21px 'Noto Sans TC', sans-serif";
    ctx.fillText("💎 近 7 天最燙 FA Top 4", 578, sec2Y + 190);

    const hotList = (state.recentForm?.hotFa || []).slice(0, 4);
    let fy = sec2Y + 230;
    if (hotList.length) {
      hotList.forEach((p, idx) => {
        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 20px 'Noto Sans TC', sans-serif";
        ctx.fillText(clipTxt(`${idx + 1}. ${p.player} (${p.nbaTeam})`, 255), 578, fy);
        ctx.fillStyle = "#6ee7b7";
        ctx.font = "700 18px 'Space Grotesk', sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(`L7 #${p.l7?.rank ?? "—"} · ${fmtAvg(p.l7?.pts)}pt`, 1002, fy);
        ctx.textAlign = "left";
        fy += 36;
      });
    } else {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 19px 'Noto Sans TC', sans-serif";
      ctx.fillText("前往「市場與陣容 → L7/L14 近況」看完整名單", 578, fy);
    }

    // Footer
    ctx.fillStyle = "#64748b";
    ctx.font = "600 19px 'Space Grotesk', 'Noto Sans TC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(rules.isDLeague ? "D-League Fantasy Official Hub · fb-yahoo-baskethub.cloud.run" : `${rules.leagueName} (#${rules.leagueId}) · fb-yahoo-baskethub.cloud.run`, W / 2, H - 36);
    ctx.textAlign = "left";

    return canvas.toDataURL("image/png");
  }

  async function openReportCardModal() {
    if (!state.secondaryLoaded && state.secondaryPromise) {
      await state.secondaryPromise;
    }
    const modal = document.getElementById("reportCardModal");
    if (!modal) return;
    const rules = getLeagueRules();
    const dataUrl = renderWeeklyReportCanvas();
    const wk = state.data?.meta?.currentWeek || 9;
    const filename = rules.isDLeague ? `d-league-week${wk}-report.png` : `league-${rules.leagueId}-week${wk}-report.png`;

    modal.innerHTML = `
      <div class="modal-card" style="max-width:620px;text-align:center;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <h3 style="font-size:1.05rem;font-weight:900;">🖼️ Week ${wk} 聯盟戰報圖卡（可直接分享到 LINE 群組）</h3>
          <button type="button" class="btn" id="closeReportCardBtn">✕ 關閉</button>
        </div>
        <img src="${dataUrl}" alt="${esc(rules.leagueName)} Week ${wk} 戰報圖卡" class="report-card-preview" />
        <p style="font-size:0.75rem;color:var(--text-muted);margin:10px 0 14px;">電腦點擊下方按鈕立即下載 PNG；手機可點擊下載或直接長按圖片儲存相簿傳至群組。</p>
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
          <a class="btn btn-primary" href="${dataUrl}" download="${filename}">💾 下載 PNG 圖卡</a>
          <button type="button" class="btn" id="modalCopyLineBtn">📋 複製文字戰報</button>
        </div>
      </div>`;
    modal.hidden = false;

    document.getElementById("closeReportCardBtn")?.addEventListener("click", closeReportCardModal);
    document.getElementById("modalCopyLineBtn")?.addEventListener("click", () => copyTextToClipboard(buildLineReportText(), "已複製 LINE 群組文字戰報！"));
  }

  async function copyTextToClipboard(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(successMsg);
    }
  }

  function syncNavActiveVisual() {
    document.querySelectorAll("#mainTabs .nav-tab").forEach((b) => {
      const active = b.dataset.tab === state.activeTab;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  async function navigateWithSecondary(applyStateFn, scrollTop = false) {
    applyStateFn();
    syncNavActiveVisual();
    const needsAnalytics = state.activeTab === "analytics"
      || (state.activeTab === "market" && state.marketSubTab === "rosters" && state.rosterViewMode === "buylow");
    const waitSec = (!state.secondaryLoaded && state.secondaryPromise) ? state.secondaryPromise : null;
    const waitAna = (needsAnalytics && !state.analyticsLoaded) ? ensurePlayerAnalytics() : null;
    if (waitSec || waitAna) {
      const root = document.getElementById("appRoot");
      if (root && state.activeTab !== "today") {
        root.innerHTML = renderSkeletonShell("⏳ 正在載入進階聯盟與球員深度資料…");
      }
      await Promise.all([waitSec, waitAna].filter(Boolean));
      render();
      if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    render();
    if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ---------- PROGRESSIVE DATA LOADING (FAST FIRST PAINT + FILE:// FALLBACK) ----------
  const _loadedScripts = new Set();
  function loadScriptOnce(src) {
    if (_loadedScripts.has(src)) return Promise.resolve();
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => { _loadedScripts.add(src); resolve(); };
      s.onerror = () => resolve();
      document.head.appendChild(s);
    });
  }

  async function loadJsonWithFallback(jsonPath, fallbackScript, globalKey) {
    try {
      const resp = await fetch(`${jsonPath}?t=${Date.now()}`, { cache: "no-store" });
      if (resp.ok) return await resp.json();
    } catch {}
    if (!window[globalKey] && fallbackScript) {
      await loadScriptOnce(fallbackScript);
    }
    return window[globalKey] || null;
  }

  async function loadData() {
    const res = await loadJsonWithFallback("./data/league-data.json", "./data/league-data.js", "__DLEAGUE_DATA__");
    if (res) return res;
    throw new Error("無法讀取 league-data.json");
  }

  async function loadNews() {
    const res = await loadJsonWithFallback("./data/nba-news.json", "./data/nba-news.js", "__DLEAGUE_NEWS__");
    return res || { updatedAt: "尚未更新", sources: [], items: [], totalItems: 0, rosteredHits: 0, faHits: 0 };
  }

  async function loadAllPlayers() {
    return loadJsonWithFallback("./data/all-players.json", "./data/all-players.js", "__DLEAGUE_ALL_PLAYERS__");
  }

  async function loadTrends() {
    return loadJsonWithFallback("./data/trends.json", "./data/trends.js", "__DLEAGUE_TRENDS__");
  }

  async function loadSchedule() {
    return loadJsonWithFallback("./data/nba-schedule.json", "./data/nba-schedule.js", "__DLEAGUE_SCHEDULE__");
  }

  async function loadPlayerAnalytics() {
    return loadJsonWithFallback("./data/player-analytics.json", "./data/player-analytics.js", "__DLEAGUE_ANALYTICS__");
  }

  async function loadPregame() {
    return loadJsonWithFallback("./data/pregame-status.json", "./data/pregame-status.js", "__DLEAGUE_PREGAME__");
  }

  async function loadDvp() {
    try {
      return await loadJsonWithFallback("./data/nba-dvp.json", "./data/nba-dvp.js", "__NBA_DVP__");
    } catch {
      return null;
    }
  }

  async function loadRecentForm() {
    return loadJsonWithFallback("./data/recent-form.json", "./data/recent-form.js", "__DLEAGUE_RECENT_FORM__");
  }

  async function loadYahooResearch() {
    try {
      return await loadJsonWithFallback("./data/yahoo-research.json", "./data/yahoo-research.js", "__DLEAGUE_YAHOO_RESEARCH__");
    } catch {
      return null;
    }
  }

  async function ensureTeamLogLoaded(leagueId, teamId) {
    const lid = String(leagueId || "").trim();
    const tid = Number(teamId);
    if (!lid || lid === UNIVERSAL_LEAGUE_ID || !Number.isFinite(tid) || tid < 1) return;
    const key = `${lid}:${tid}`;
    if (Array.isArray(state.teamLogsCache[key])) return;
    if (state.teamLogLoadingKey === key) return;
    state.teamLogLoadingKey = key;
    state.teamLogError = "";
    try {
      if (lid === DEFAULT_LEAGUE_ID) {
        const tl = await loadJsonWithFallback("./data/team-logs.json", "./data/team-logs.js", "__DLEAGUE_TEAM_LOGS__");
        const teamsMap = tl?.teams || {};
        for (const [k, rows] of Object.entries(teamsMap)) {
          state.teamLogsCache[`${DEFAULT_LEAGUE_ID}:${k}`] = Array.isArray(rows) ? rows : [];
        }
        if (!Array.isArray(state.teamLogsCache[key])) state.teamLogsCache[key] = [];
      } else {
        const qs = new URLSearchParams({ id: lid, teamId: String(tid) }).toString();
        const resp = await fetch(`${PUBLIC_LEAGUE_API_BASE}/api/teamlog?${qs}`, { cache: "no-store" });
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(json.message || `HTTP ${resp.status}`);
        state.teamLogsCache[key] = Array.isArray(json.players) ? json.players : [];
      }
    } catch (err) {
      state.teamLogError = err.message || "無法讀取賽季貢獻履歷。";
    } finally {
      if (state.teamLogLoadingKey === key) state.teamLogLoadingKey = null;
      if (state.activeTab === "market" && state.marketSubTab === "rosters" && state.teamPanelMode === "teamlog") {
        render();
      }
    }
  }

  function cloneJson(obj) {
    if (obj == null) return obj;
    try { return structuredClone(obj); } catch { return JSON.parse(JSON.stringify(obj)); }
  }

  function applyLeagueOwnershipOverlay() {
    const rules = getLeagueRules();
    const base = state.baseDatasets;
    if (rules.isDLeague) {
      if (base.schedule) state.schedule = base.schedule;
      if (base.pregame) state.pregame = base.pregame;
      if (base.news) state.news = base.news;
      if (base.allPlayers) state.allPlayers = base.allPlayers;
      if (base.trends) state.trends = base.trends;
      if (base.playerAnalytics) state.playerAnalytics = base.playerAnalytics;
      if (base.recentForm) state.recentForm = base.recentForm;
      return;
    }

    const ownerByName = new Map();
    const ownerById = new Map();
    for (const t of state.data?.teams || []) {
      for (const p of t.roster || []) {
        const entry = { teamId: t.id, owner: t.name, isAvailable: false, availability: "ROSTERED" };
        if (p.player) ownerByName.set(String(p.player).toLowerCase(), entry);
        if (p.yahooId) ownerById.set(String(p.yahooId), entry);
      }
    }
    const faAvailByName = new Map();
    for (const fp of state.data?.faPool?.players || []) {
      if (fp.player) faAvailByName.set(String(fp.player).toLowerCase(), fp.availability || "FA");
    }
    const resolveOwner = (p) => {
      const hit = (p.yahooId && ownerById.get(String(p.yahooId))) || ownerByName.get(String(p.player || "").toLowerCase());
      if (hit) return hit;
      const avail = faAvailByName.get(String(p.player || "").toLowerCase()) || "FA";
      return { teamId: null, owner: avail, isAvailable: true, availability: avail };
    };
    const retagList = (arr) => Array.isArray(arr) ? arr.map((p) => {
      const own = resolveOwner(p);
      return { ...p, teamId: own.teamId, owner: own.owner, isAvailable: own.isAvailable, availability: own.availability };
    }) : [];

    if (base.pregame) {
      const pg = cloneJson(base.pregame);
      if (Array.isArray(pg.injuries)) pg.injuries = retagList(pg.injuries);
      if (pg.lastNight && Array.isArray(pg.lastNight.topPerformers)) {
        pg.lastNight.topPerformers = retagList(pg.lastNight.topPerformers);
      }
      if (pg.hoverByPlayer && typeof pg.hoverByPlayer === "object") {
        Object.keys(pg.hoverByPlayer).forEach((k) => {
          const item = pg.hoverByPlayer[k];
          if (item && typeof item === "object") {
            const own = resolveOwner({ player: item.player || k, yahooId: item.yahooId });
            pg.hoverByPlayer[k] = { ...item, teamId: own.teamId, owner: own.owner, isAvailable: own.isAvailable, availability: own.availability };
          }
        });
      }
      state.pregame = pg;
    }
    if (base.allPlayers) {
      const ap = cloneJson(base.allPlayers);
      const rosterMetaByName = new Map();
      const rosterMetaById = new Map();
      for (const t of state.data?.teams || []) {
        for (const rp of t.roster || []) {
          const meta = { slot: rp.slot || "BN", isKeeper: Boolean(rp.isKeeper) };
          if (rp.player) rosterMetaByName.set(String(rp.player).toLowerCase(), meta);
          if (rp.yahooId) rosterMetaById.set(String(rp.yahooId), meta);
        }
      }
      if (Array.isArray(ap.players)) {
        ap.players = ap.players.map((p) => {
          const own = resolveOwner(p);
          const rm = (p.yahooId && rosterMetaById.get(String(p.yahooId))) || rosterMetaByName.get(String(p.player || "").toLowerCase());
          return {
            ...p,
            teamId: own.teamId,
            owner: own.owner,
            isAvailable: own.isAvailable,
            availability: own.availability,
            slot: own.isAvailable ? null : (rm?.slot || "BN"),
            isKeeper: own.isAvailable ? false : Boolean(rm?.isKeeper),
          };
        });
        ap.totalCount = ap.players.length;
        ap.ownedCount = ap.players.filter((p) => !p.isAvailable).length;
        ap.availableCount = ap.players.filter((p) => p.isAvailable).length;
      }
      state.allPlayers = ap;
    }
    if (base.news) {
      const nw = cloneJson(base.news);
      if (Array.isArray(nw.items)) {
        nw.items = nw.items.map((it) => {
          const matched = Array.isArray(it.matchedPlayers)
            ? it.matchedPlayers.map((mp) => {
                const own = resolveOwner({ player: mp.player, yahooId: mp.yahooId });
                return own.isAvailable
                  ? { ...mp, status: "fa", teamId: null, teamName: null }
                  : { ...mp, status: "rostered", teamId: own.teamId, teamName: own.owner };
              })
            : [];
          const hasRostered = matched.some((m) => m.status === "rostered");
          const hasFa = matched.some((m) => m.status === "fa");
          const scope = hasRostered ? "rostered" : (hasFa ? "fa" : "general");
          return { ...it, matchedPlayers: matched, scope };
        });
        nw.rosteredHits = nw.items.filter((x) => x.scope === "rostered").length;
        nw.faHits = nw.items.filter((x) => x.scope === "fa").length;
      }
      state.news = nw;
    }
    if (base.playerAnalytics) {
      const pa = cloneJson(base.playerAnalytics);
      if (Array.isArray(pa.zPlayers)) pa.zPlayers = retagList(pa.zPlayers);
      if (Array.isArray(pa.buyLow)) pa.buyLow = retagList(pa.buyLow);
      if (Array.isArray(pa.sellHigh)) pa.sellHigh = retagList(pa.sellHigh);
      state.playerAnalytics = pa;
    }
    if (base.recentForm) {
      const rf = cloneJson(base.recentForm);
      if (Array.isArray(rf.l7ZPlayers)) rf.l7ZPlayers = retagList(rf.l7ZPlayers);
      if (Array.isArray(rf.l14ZPlayers)) rf.l14ZPlayers = retagList(rf.l14ZPlayers);
      if (Array.isArray(rf.hotFa)) rf.hotFa = retagList(rf.hotFa).filter((p) => p.isAvailable);
      if (Array.isArray(rf.hotFa14)) rf.hotFa14 = retagList(rf.hotFa14).filter((p) => p.isAvailable);
      if (Array.isArray(rf.hotRisers)) rf.hotRisers = retagList(rf.hotRisers);
      if (Array.isArray(rf.hotRisers14)) rf.hotRisers14 = retagList(rf.hotRisers14);
      if (Array.isArray(rf.coldOwned)) rf.coldOwned = retagList(rf.coldOwned).filter((p) => !p.isAvailable);
      if (Array.isArray(rf.coldOwned14)) rf.coldOwned14 = retagList(rf.coldOwned14).filter((p) => !p.isAvailable);
      if (Array.isArray(rf.mpgRisers7)) rf.mpgRisers7 = retagList(rf.mpgRisers7);
      if (Array.isArray(rf.mpgRisers14)) rf.mpgRisers14 = retagList(rf.mpgRisers14);
      if (rf.byPlayer && typeof rf.byPlayer === "object") {
        Object.keys(rf.byPlayer).forEach((k) => {
          const item = rf.byPlayer[k];
          if (item && typeof item === "object") {
            const own = resolveOwner({ player: item.player || k, yahooId: item.yahooId });
            rf.byPlayer[k] = { ...item, teamId: own.teamId, owner: own.owner, isAvailable: own.isAvailable };
          }
        });
      }
      state.recentForm = rf;
    }
    if (base.trends) {
      const tr = cloneJson(base.trends);
      if (Array.isArray(tr.mostAdded)) tr.mostAdded = retagList(tr.mostAdded);
      if (Array.isArray(tr.mostDropped)) tr.mostDropped = retagList(tr.mostDropped);
      if (Array.isArray(tr.mostTraded)) tr.mostTraded = retagList(tr.mostTraded);
      const extTx = Array.isArray(state.data?.transactions) ? state.data.transactions : [];
      tr.transactions = extTx;
      tr.summary = {
        ...(tr.summary || {}),
        hotFaCount: (tr.mostAdded || []).filter((p) => p.isAvailable).length,
        dropAlertCount: (tr.mostDropped || []).filter((p) => !p.isAvailable).length,
        transactionsCount: extTx.length,
      };
      state.trends = tr;
    }
    if (base.schedule) {
      const sc = cloneJson(base.schedule);
      const grid = sc.currentWeekGrid;
      const nextGrid = sc.nextWeekGrid;
      if (grid && Array.isArray(grid.teams)) {
        const daysMeta = Array.isArray(grid.days) ? grid.days : [];
        const nextByTeam = new Map(((nextGrid && nextGrid.teams) || []).map((x) => [x.team, x.games || 0]));
        const schedInfoByTeam = new Map(grid.teams.map((x) => {
          const daysArr = Array.isArray(x.days) ? x.days : [];
          let remGames = 0;
          let remLightGames = 0;
          let remB2b = 0;
          const pgToday = state.baseDatasets.pregame?.slateDateEst || "";
          const dayBlocked = (idx) => {
            if (Boolean(daysMeta[idx]?.isPast)) return true;
            if (rules.isNextDayDeadline && ((pgToday && daysMeta[idx]?.date === pgToday) || Boolean(daysMeta[idx]?.isToday))) return true;
            return false;
          };
          for (let i = 0; i < daysArr.length; i++) {
            const blocked = dayBlocked(i);
            if (!blocked && daysArr[i]) {
              remGames++;
              if (daysMeta[i]?.isLightNight) remLightGames++;
            }
            if (i < daysArr.length - 1 && !blocked && !dayBlocked(i + 1) && daysArr[i] && daysArr[i + 1]) {
              remB2b++;
            }
          }
          return [x.team, { remGames, remLightGames, remB2b, nextWeekGames: nextByTeam.get(x.team) || 0 }];
        }));
        const pool = (state.data?.faPool?.players || []).filter((p) => !isOutStatus(p.status) && p.status !== "NA");
        sc.streamingTargets = pool
          .map((p) => {
            const info = schedInfoByTeam.get(p.nbaTeam) || { remGames: 0, remLightGames: 0, remB2b: 0, nextWeekGames: 0 };
            const streamScore = Number((info.remGames * 2.5 + info.remLightGames * 1.4 + info.remB2b * 0.8 + Math.max(0, (250 - (p.rank ?? 250)) / 40)).toFixed(2));
            return { ...p, ...info, streamScore };
          })
          .sort((a, b) => b.streamScore - a.streamScore)
          .slice(0, 20);
      }
      if (sc.playoffs && Array.isArray(sc.playoffs.nbaTeams)) {
        const nbaPoMap = new Map(sc.playoffs.nbaTeams.map((x) => [x.team, x]));
        const poWks = rules.playoffWeeks;
        sc.playoffs.dleagueTeams = (state.data?.teams || []).map((t) => {
          const active = (t.roster || []).filter((p) => !isIlSlot(p.slot));
          const byWeek = {};
          let total = 0;
          for (const w of poWks) {
            let sumW = 0;
            for (const p of active) {
              const np = nbaPoMap.get(p.nbaTeam);
              if (np) sumW += (np.byWeek?.[String(w)] ?? np[`w${w}`] ?? 0);
            }
            byWeek[String(w)] = sumW;
            total += sumW;
          }
          return {
            teamId: t.id,
            teamName: t.name,
            rank: t.rank,
            activeCount: active.length,
            w21: byWeek["21"] ?? 0,
            w22: byWeek["22"] ?? 0,
            w23: byWeek["23"] ?? 0,
            byWeek,
            total,
          };
        }).sort((a, b) => b.total - a.total);
      }
      state.schedule = sc;
    }
  }

  async function ensurePlayerAnalytics() {
    if (state.analyticsLoaded && state.playerAnalytics) return state.playerAnalytics;
    if (state.analyticsPromise) return state.analyticsPromise;
    state.analyticsPromise = (async () => {
      const pa = await loadPlayerAnalytics();
      state.baseDatasets.playerAnalytics = pa;
      state.playerAnalytics = pa;
      state.analyticsLoaded = true;
      if (state.data && !getLeagueRules().isDLeague) {
        applyLeagueOwnershipOverlay();
      }
      rebuildPlayerLookups();
      return state.playerAnalytics;
    })();
    try {
      return await state.analyticsPromise;
    } finally {
      state.analyticsPromise = null;
    }
  }

  async function hydrateSecondaryData() {
    const [news, allPlayers, trends, recentForm, yahooResearch] = await Promise.all([
      loadNews(), loadAllPlayers(), loadTrends(), loadRecentForm(), loadYahooResearch(),
    ]);
    state.baseDatasets.news = news;
    state.baseDatasets.allPlayers = allPlayers;
    state.baseDatasets.trends = trends;
    state.baseDatasets.recentForm = recentForm;
    state.news = news;
    state.allPlayers = allPlayers;
    state.trends = trends;
    state.recentForm = recentForm;
    state.yahooResearch = yahooResearch;
    state.secondaryLoaded = true;
    if (state.activeLeagueId === UNIVERSAL_LEAGUE_ID) {
      refreshUniversalDataFromBase();
    } else if (state.data && !getLeagueRules().isDLeague) {
      applyLeagueOwnershipOverlay();
    }
    rebuildPlayerLookups();
    if (state.pendingCompareHash) {
      applyPendingCompareHash();
      return;
    }
    // Refresh #appRoot only if not currently blocked waiting on analytics
    if (state.activeTab !== "analytics") render();
    const searchInput = document.getElementById("globalPlayerSearch");
    if (searchInput && searchInput.value.trim()) searchInput.dispatchEvent(new Event("input"));
  }

  function applyPendingCompareHash() {
    const parsed = state.pendingCompareHash;
    if (!parsed) return;
    const pool = state.baseDatasets.allPlayers?.players || state.allPlayers?.players || [];
    if (!pool.length) return;
    state.pendingCompareHash = null;
    const byId = new Map(pool.filter((p) => p.yahooId).map((p) => [String(p.yahooId), p]));
    const playersA = (parsed.sideAIds || []).map((id) => byId.get(String(id))).filter(Boolean);
    const playersB = (parsed.sideBIds || []).map((id) => byId.get(String(id))).filter(Boolean);
    if (!playersA.length && !playersB.length) return;

    state.freeCompareA = new Set(playersA.map((p) => p.player));
    state.freeCompareB = new Set(playersB.map((p) => p.player));
    state.tradePuntCats = new Set(parsed.puntCats || []);

    const rules = getLeagueRules();
    let matchedLeagueTeams = false;
    if (!rules.isUniversal && (state.data?.teams || []).length >= 2) {
      const findTeamId = (p) => {
        for (const t of state.data.teams) {
          if ((t.roster || []).some((rp) => (p.yahooId && rp.yahooId && String(rp.yahooId) === String(p.yahooId)) || rp.player === p.player)) {
            return t.id;
          }
        }
        return null;
      };
      const tIdsA = [...new Set(playersA.map(findTeamId))];
      const tIdsB = [...new Set(playersB.map(findTeamId))];
      const validA = !playersA.length || (tIdsA.length === 1 && tIdsA[0] != null);
      const validB = !playersB.length || (tIdsB.length === 1 && tIdsB[0] != null);
      const distinct = !playersA.length || !playersB.length || tIdsA[0] !== tIdsB[0];
      if (validA && validB && distinct && (tIdsA[0] != null || tIdsB[0] != null)) {
        if (tIdsA[0] != null) state.tradeTeamAId = tIdsA[0];
        if (tIdsB[0] != null) state.tradeTeamBId = tIdsB[0];
        state.tradeSendA = new Set(playersA.map((p) => p.player));
        state.tradeSendB = new Set(playersB.map((p) => p.player));
        matchedLeagueTeams = true;
      }
    }
    if (!rules.isUniversal && !matchedLeagueTeams) {
      const uData = buildUniversalNbaLeagueData();
      applyLoadedLeagueData(UNIVERSAL_LEAGUE_ID, uData, null, false);
    }
    state.activeTab = "analytics";
    state.analyticsMode = "trade";
    ensurePlayerAnalytics().then(() => render());
    render();
  }

  function buildUniversalNbaLeagueData() {
    const pool = state.baseDatasets.allPlayers?.players || state.baseDatasets.playerAnalytics?.zPlayers || [];
    const savedNames = loadCustomRosterNames();
    const { matched } = matchPlayersFromPool(savedNames, pool);
    const matchedKeys = new Set(matched.map((p) => String(p.player || "").toLowerCase()));
    const rosterEntries = matched.map((p) => ({
      slot: "Util",
      player: p.player,
      yahooId: p.yahooId || null,
      nbaTeam: p.nbaTeam || "",
      positions: p.positions || "",
      status: p.status || null,
      isKeeper: false,
      rank: p.rank ?? null,
      preRank: p.preRank ?? null,
      pctRos: p.pctRos ?? null,
      avg: p.avg || {
        fgm: p.fgm ?? null, fga: p.fga ?? null, fgPct: p.fgPct ?? null,
        ftm: p.ftm ?? null, fta: p.fta ?? null, ftPct: p.ftPct ?? null,
        tpm: p.tpm ?? null, pts: p.pts ?? null, reb: p.reb ?? null,
        ast: p.ast ?? null, st: p.st ?? null, blk: p.blk ?? null, to: p.to ?? null,
      },
    }));
    const faPlayers = pool
      .filter((p) => p.player && !matchedKeys.has(String(p.player).toLowerCase()))
      .slice(0, 75)
      .map((p) => ({
        ...p,
        owner: "FA",
        teamId: null,
        isAvailable: true,
        availability: "FA",
        avg: p.avg || {
          fgm: p.fgm ?? null, fga: p.fga ?? null, fgPct: p.fgPct ?? null,
          ftm: p.ftm ?? null, fta: p.fta ?? null, ftPct: p.ftPct ?? null,
          tpm: p.tpm ?? null, pts: p.pts ?? null, reb: p.reb ?? null,
          ast: p.ast ?? null, st: p.st ?? null, blk: p.blk ?? null, to: p.to ?? null,
        },
      }));
    const curWk = state.baseDatasets.schedule?.currentWeek || 10;
    const updAt = state.baseDatasets.allPlayers?.updatedAt || state.baseDatasets.pregame?.updatedAt || "";
    return {
      meta: {
        leagueName: "BasketHub 全 NBA 戰情室",
        platform: "Universal NBA Fantasy",
        season: "2026-27",
        leagueId: UNIVERSAL_LEAGUE_ID,
        yahooUrl: "https://basketball.fantasysports.yahoo.com/nba",
        currentWeek: curWk,
        completedWeeks: Math.max(0, curWk - 1),
        lastUpdated: updAt,
        matchupsUpdatedAt: updAt,
        statusNote: "全 NBA 744 球員即時情報｜支援私人聯盟自訂名單（純本機儲存）與公開 Yahoo 聯盟一鍵匯入",
        isExternal: true,
        isUniversal: true,
      },
      settings: {
        scoringType: "Head-to-Head - Categories (9-Cat)",
        numTeams: 12,
        categories: ["FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK", "TO"],
        rosterPositions: ["PG", "SG", "G", "SF", "PF", "F", "C", "C", "FC", "Util", "Util", "BN", "BN", "IL", "IL"],
        maxAcquisitionsPerWeek: 4,
        weeklyDeadline: "Daily - Today",
        waiverType: "Standard",
        waiverTimeDays: 2,
        allowInjuredDirectToIl: true,
        tradeDeadline: "—",
        tradeReview: "League",
        allowDraftPickTrades: false,
        keeperEnabled: false,
        playoffTeams: 6,
        playoffWeeks: [21, 22, 23],
        playoffEndDate: "—",
        playoffReseeding: true,
        playoffTiebreaker: "Higher seed wins",
      },
      teams: [
        {
          id: 1,
          rank: 1,
          name: "我的自訂陣容",
          wins: 0,
          losses: 0,
          ties: 0,
          pct: 0,
          gb: 0,
          moves: 0,
          stats: aggregateRosterAvgStats(rosterEntries),
          catRecords: {},
          keepers: [],
          weeklyHistory: [],
          roster: rosterEntries,
        },
      ],
      faPool: { updatedAt: updAt, count: faPlayers.length, players: faPlayers },
      week9Matchups: [],
      weeklyMatchups: [],
      transactions: [],
      trades: [],
      tradedPicks: [],
      leagueLore: null,
      archivedSeasons: [],
      multiYearKeepers: [],
    };
  }

  function refreshUniversalDataFromBase() {
    if (state.activeLeagueId !== UNIVERSAL_LEAGUE_ID) return;
    state.data = buildUniversalNbaLeagueData();
    applyLeagueOwnershipOverlay();
    rebuildPlayerLookups();
  }

  function closeCustomRosterModal() {
    const modal = document.getElementById("customRosterModal");
    if (modal) modal.hidden = true;
  }

  function openCustomRosterModal() {
    const modal = document.getElementById("customRosterModal");
    if (!modal) return;
    const pool = state.baseDatasets.allPlayers?.players || state.baseDatasets.playerAnalytics?.zPlayers || [];
    const currentNames = loadCustomRosterNames();
    modal.innerHTML = `
      <div class="modal-card league-modal-card" role="dialog" aria-modal="true" aria-labelledby="customRosterTitle">
        <div class="modal-head">
          <div>
            <h2 id="customRosterTitle" style="font-size:1.08rem;font-weight:800;">✏️ 管理我的自訂陣容（純本機儲存）</h2>
            <p class="muted-xs">適用於私人 Yahoo / ESPN / Sleeper 聯盟；資料僅儲存在你的瀏覽器 <code>localStorage</code>，絕不會上傳伺服器。</p>
          </div>
          <button type="button" class="btn" id="closeCustomRosterModalBtn" aria-label="關閉自訂陣容視窗">✕ 關閉</button>
        </div>
        <div class="modal-body">
          <label for="customRosterTextarea" style="font-size:0.84rem;font-weight:700;display:block;margin-bottom:6px;">貼上英文球員姓名（每行一位或逗號分隔，最多 30 人）</label>
          <textarea id="customRosterTextarea" class="input-control" rows="7" style="width:100%;font-family:inherit;line-height:1.5;resize:vertical;" placeholder="Nikola Jokic&#10;Stephen Curry&#10;Chet Holmgren"></textarea>
          <div id="customRosterPreview" style="margin-top:10px;font-size:0.8rem;line-height:1.6;"></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap;">
            <button type="button" class="btn" id="clearCustomRosterBtn">🗑️ 清空名單</button>
            <button type="button" class="btn btn-primary" id="saveCustomRosterBtn">💾 儲存我的陣容</button>
          </div>
        </div>
      </div>`;
    modal.hidden = false;
    const ta = document.getElementById("customRosterTextarea");
    const preview = document.getElementById("customRosterPreview");
    if (ta) ta.value = currentNames.join("\n");

    const renderPreview = () => {
      if (!preview || !ta) return;
      const lines = ta.value.split(/[\n,;，；]+/).map((s) => s.trim()).filter(Boolean);
      if (!lines.length) {
        preview.innerHTML = `<span class="text-muted">尚未輸入球員名單。</span>`;
        return;
      }
      if (!pool.length) {
        preview.innerHTML = `<span class="text-muted">⏳ 球員底庫載入中，儲存後將於載入完成時自動比對。</span>`;
        return;
      }
      const { matched, unmatched } = matchPlayersFromPool(lines, pool);
      const matchedHtml = matched.map((p) => `<span class="pill pill-green" style="margin:2px;">✓ ${esc(p.player)} (${esc(p.nbaTeam)} · ${esc(p.positions)})</span>`).join("");
      const missHtml = unmatched.length
        ? `<div style="margin-top:6px;color:#fda4af;">⚠️ 找不到：${unmatched.map(esc).join("、")}</div>`
        : "";
      preview.innerHTML = `<div style="margin-bottom:4px;"><strong>已配對 ${matched.length} 人</strong>（支援去重音與省略 Jr./III）：</div><div>${matchedHtml || `<span class="text-muted">—</span>`}</div>${missHtml}`;
    };
    renderPreview();
    ta?.addEventListener("input", renderPreview);
    document.getElementById("closeCustomRosterModalBtn")?.addEventListener("click", closeCustomRosterModal);
    document.getElementById("clearCustomRosterBtn")?.addEventListener("click", () => {
      if (ta) ta.value = "";
      renderPreview();
    });
    document.getElementById("saveCustomRosterBtn")?.addEventListener("click", () => {
      const lines = (ta?.value || "").split(/[\n,;，；]+/).map((s) => s.trim()).filter(Boolean);
      const { matched } = pool.length ? matchPlayersFromPool(lines, pool) : { matched: [] };
      const toSave = matched.length ? matched.map((p) => p.player) : lines;
      const saved = saveCustomRosterNames(toSave);
      if (state.activeLeagueId !== UNIVERSAL_LEAGUE_ID) {
        switchLeague(UNIVERSAL_LEAGUE_ID, { updateUrl: true });
      } else {
        refreshUniversalDataFromBase();
        render();
      }
      closeCustomRosterModal();
      showToast(saved.length ? `已儲存我的自訂陣容（${saved.length} 人，僅存本機）` : "已清空自訂陣容");
    });
    setTimeout(() => ta?.focus(), 40);
  }

  async function fetchExternalLeague(leagueId, forceRefresh = false) {
    const qs = `id=${encodeURIComponent(leagueId)}${forceRefresh ? "&refresh=1" : ""}`;
    const resp = await fetch(`${PUBLIC_LEAGUE_API_BASE}/api/league?${qs}`, { cache: "no-store" });
    let json = null;
    try { json = await resp.json(); } catch {}
    if (!resp.ok || !json?.data) {
      const msg = json?.message || `讀取公開聯盟 #${leagueId} 失敗（HTTP ${resp.status}）。`;
      throw new Error(msg);
    }
    return json;
  }

  function repopulateFocusSelector(data) {
    const focusSel = document.getElementById("globalTeamFocus");
    if (!focusSel) return;
    focusSel.innerHTML = `<option value="ALL">🎯 全聯盟中立</option>`
      + data.teams.map((t) => `<option value="${t.id}">🎯 聚焦：#${t.rank} ${esc(t.name)}</option>`).join("");
  }

  async function fetchExternalWeekMatchups(leagueId, week) {
    state.matchupWeekLoading = week;
    state.externalWeekError = null;
    render();
    try {
      const qs = `id=${encodeURIComponent(leagueId)}&week=${encodeURIComponent(week)}`;
      const resp = await fetch(`${PUBLIC_LEAGUE_API_BASE}/api/matchups?${qs}`, { cache: "no-store" });
      let json = null;
      try { json = await resp.json(); } catch {}
      if (!resp.ok) {
        throw new Error(json?.message || `讀取 Week ${week} 歷史對戰失敗（HTTP ${resp.status}）。`);
      }
      const list = Array.isArray(json?.matchups) ? json.matchups : [];
      if (state.activeLeagueId === String(leagueId) && state.data) {
        const existing = (state.data.weeklyMatchups || []).filter((m) => m.week !== Number(week));
        state.data.weeklyMatchups = [...existing, ...list];
        state.loadedExternalWeeks.add(Number(week));
      }
    } catch (err) {
      if (state.activeLeagueId === String(leagueId)) {
        state.externalWeekError = err.message || `無法載入 Week ${week} 歷史對戰。`;
      }
    } finally {
      if (state.activeLeagueId === String(leagueId) && state.matchupWeekLoading === week) {
        state.matchupWeekLoading = null;
      }
      render();
    }
  }

  function applyLoadedLeagueData(leagueId, data, cacheInfo = null, updateUrl = true) {
    data.teams.sort((a, b) => a.rank - b.rank);
    state.activeLeagueId = String(leagueId);
    state.data = data;
    state.externalCacheInfo = cacheInfo;
    syncCatsFromSettings(data.settings);

    const rules = getLeagueRules();
    const caps = getLeagueCapabilities(rules);
    state.todaySubTab = "brief";
    state.keepersSubTab = "rules";
    state.standingsMode = rules.isSeasonLong ? "official" : "live";
    state.teamPanelMode = "current";
    state.teamLogError = "";
    state.tradeMarketSearch = "";
    state.draftViewMode = "round";
    state.draftRound = 1;
    state.draftTeamId = "ALL";
    state.draftSearch = "";
    if (rules.isSeasonLong) state.leagueSubTab = "standings";
    if (!caps.showLeagueTx && state.marketSubTab === "tx") state.marketSubTab = "radar";
    state.zModel = rules.isRoto ? "standard" : "h2h";
    state.heatmapMode = "totals";
    state.waiverSort = rules.isHighScore ? { col: "hsPeak", dir: "desc" } : rules.isPoints ? { col: "fpts", dir: "desc" } : { col: "rank", dir: "asc" };
    state.waiverPreset = "all";
    state.rosterFilter = "all";
    state.waiverSimOpen = null;
    state.streamMovesLeft = rules.plannerMaxMoves;
    state.streamWeekTarget = rules.isWeeklyLock ? "next" : "current";
    state.hsStreamStrategy = "balanced";
    state.zPosFilter = "ALL";
    state.zLimit = 30;
    state.waiverLimit = 25;
    state.allPlayersLimit = 30;
    state.matchupWeek = data.meta.currentWeek || 1;
    state.matchupViewMode = "live";
    state.matchupWeekLoading = null;
    state.loadedExternalWeeks.clear();
    state.externalWeekError = null;
    state.waiverDropPlayer = null;
    state.waiverAddPlayer = null;
    state.tradeSendA.clear();
    state.tradeSendB.clear();
    state.txTeamId = "ALL";
    state.txTypeFilter = "all";
    state.trendFocusId = null;
    state.todayInjExpanded = false;
    state.newsExpanded = false;
    state.waiverSearch = "";
    state.playerSearch = "";
    state.zSearch = "";

    repopulateFocusSelector(data);
    let savedId = null;
    try { savedId = localStorage.getItem(leagueFocusKey(leagueId)); } catch {}
    if (savedId && data.teams.some((t) => t.id === Number(savedId))) {
      applyFocusTeam(Number(savedId), false);
    } else {
      state.focusTeamId = null;
      const sel = document.getElementById("globalTeamFocus");
      if (sel) sel.value = "ALL";
      state.selectedTeamId = data.teams[0].id;
      state.streamTeamId = data.teams[0].id;
      state.rosterTeamId = data.teams[0].id;
      state.waiverTeamId = data.teams[0].id;
      state.tradeTeamAId = data.teams[0].id;
      state.newsTeamId = "ALL";
      state.rememberTeam = false;
    }

    const firstM = (data.week9Matchups || [])[0];
    state.h2hTeamAId = firstM?.teamAId ?? data.teams[0].id;
    state.h2hTeamBId = firstM?.teamBId ?? (data.teams[1]?.id ?? data.teams[0].id);
    state.tradeTeamBId = data.teams.find((t) => t.id !== state.tradeTeamAId)?.id ?? (data.teams[1]?.id ?? data.teams[0].id);

    applyLeagueOwnershipOverlay();
    rebuildPlayerLookups();

    if (rules.isUniversal) {
      state.analyticsMode = "zscore";
      state.rosterViewMode = "allnba";
    } else {
      if (state.analyticsMode === "h2h" && !caps.showH2hCompare) state.analyticsMode = "profile";
      if (state.analyticsMode === "stream" && !caps.showStreamingTools) state.analyticsMode = "profile";
    }
    if (!rules.isDLeague && !rules.isUniversal) saveRecentLeague(leagueId, rules.leagueName, rules.catLabel);
    if (updateUrl && typeof window !== "undefined" && window.history?.replaceState) {
      const nextUrl = rules.isUniversal
        ? window.location.pathname
        : `${window.location.pathname}?league=${encodeURIComponent(leagueId)}`;
      window.history.replaceState({}, "", nextUrl);
    }
  }

  async function switchLeague(leagueId, { forceRefresh = false, updateUrl = true } = {}) {
    const lid = String(leagueId || DEFAULT_LEAGUE_ID).trim();
    const statusBox = document.getElementById("leagueModalStatus");
    const progressTimers = [];
    if (statusBox) {
      if (lid === UNIVERSAL_LEAGUE_ID) {
        statusBox.innerHTML = `<div class="league-loading-box">⏳ 正在切換至 BasketHub 全 NBA 通用模式…</div>`;
      } else if (lid === DEFAULT_LEAGUE_ID) {
        statusBox.innerHTML = `<div class="league-loading-box">⏳ 正在載入公開聯盟 #${esc(lid)} 戰情室…</div>`;
      } else {
        statusBox.innerHTML = `
          <div class="league-loading-box">
            <div>⏳ 正在讀取公開聯盟 #${esc(lid)}（首次抓取約需 15～25 秒，快取命中則 1 秒內完成）</div>
            <div class="league-progress-steps" id="leagueProgressSteps">
              <div class="league-progress-step is-active" data-step="0"><span>●</span><span>1. 連線分析服務與驗證聯盟權限</span></div>
              <div class="league-progress-step" data-step="1"><span>○</span><span>2. 解析 Yahoo 賽制、比項與各隊陣容</span></div>
              <div class="league-progress-step" data-step="2"><span>○</span><span>3. 彙整本週對戰與 Z-Score 戰力排行</span></div>
            </div>
            <div class="skeleton-block skeleton-line w-80" style="margin-top:10px;"></div>
          </div>`;
        const advanceStep = (activeIdx) => {
          const steps = document.querySelectorAll("#leagueProgressSteps .league-progress-step");
          steps.forEach((el, idx) => {
            el.classList.toggle("is-done", idx < activeIdx);
            el.classList.toggle("is-active", idx === activeIdx);
            const icon = el.querySelector("span");
            if (icon) icon.textContent = idx < activeIdx ? "✓" : (idx === activeIdx ? "●" : "○");
          });
        };
        progressTimers.push(setTimeout(() => advanceStep(1), 2800));
        progressTimers.push(setTimeout(() => advanceStep(2), 8500));
      }
    }
    try {
      let data = null;
      let cacheInfo = null;
      if (lid === UNIVERSAL_LEAGUE_ID) {
        data = buildUniversalNbaLeagueData();
      } else if (lid === DEFAULT_LEAGUE_ID) {
        data = await loadData();
      } else {
        const res = await fetchExternalLeague(lid, forceRefresh);
        data = res.data;
        cacheInfo = {
          cached: Boolean(res.cached),
          cacheAgeSec: res.cacheAgeSec || 0,
          ttlSec: res.ttlSec || 900,
          isGameHours: Boolean(res.isGameHours),
          refreshCooldownSec: res.refreshCooldownSec || 0,
          fetchedAtMs: Date.now(),
        };
      }
      applyLoadedLeagueData(lid, data, cacheInfo, updateUrl);
      closeLeagueModal();
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
      showToast(
        lid === UNIVERSAL_LEAGUE_ID
          ? "已切換至 BasketHub 全 NBA 通用模式"
          : (forceRefresh && cacheInfo?.cached && cacheInfo.refreshCooldownSec > 0)
            ? `資料剛更新，請於 ${cacheInfo.refreshCooldownSec} 秒後再強制刷新`
            : `已載入「${getLeagueRules().leagueName}」(${getLeagueRules().formatLabel})`
      );
      return true;
    } catch (err) {
      if (statusBox) {
        statusBox.innerHTML = `<div class="league-error-box">⚠️ ${esc(err.message)}</div>`;
      } else {
        showToast(`切換失敗：${err.message}`);
      }
      return false;
    } finally {
      progressTimers.forEach((t) => clearTimeout(t));
    }
  }

  function closeLeagueModal() {
    const modal = document.getElementById("leagueModal");
    if (modal) modal.hidden = true;
  }

  function openLeagueModal() {
    const modal = document.getElementById("leagueModal");
    if (!modal) return;
    const recent = loadRecentLeagues();
    const rules = getLeagueRules();
    const recentHtml = recent.length
      ? recent.map((item) => `<button type="button" class="league-recent-chip ${String(item.id) === state.activeLeagueId ? "is-active" : ""}" data-quick-league="${esc(item.id)}">#${esc(item.id)} ${esc(item.name)}${item.catLabel ? ` · ${esc(item.catLabel)}` : ""}</button>`).join("")
      : `<span class="muted-xs">尚無其他瀏覽紀錄，輸入聯盟 ID 後會自動記住最近 5 個。</span>`;

    modal.innerHTML = `
      <div class="modal-card league-modal-card" role="dialog" aria-modal="true" aria-labelledby="leagueModalTitle">
        <div class="modal-head">
          <div>
            <h2 id="leagueModalTitle" style="font-size:1.08rem;font-weight:800;">🌐 切換公開 Yahoo 聯盟戰情室</h2>
            <p class="muted-xs">支援任何已設為公開的 Yahoo Fantasy Basketball（H2H Categories / H2H Points / High Score / Points Only / Rotisserie）聯盟</p>
          </div>
          <button type="button" class="btn" id="closeLeagueModalBtn" aria-label="關閉切換聯盟視窗">✕ 關閉</button>
        </div>
        <div class="modal-body">
          <form id="leagueSwitchForm">
            <label for="leagueIdInput" style="font-size:0.84rem;font-weight:700;display:block;">貼上 Yahoo 聯盟網址或純數字 League ID</label>
            <div class="league-input-row">
              <input id="leagueIdInput" class="input-control" type="text" inputmode="url" placeholder="例如：123456 或 https://basketball.fantasysports.yahoo.com/nba/123456" value="" autocomplete="off" />
              <button type="submit" class="btn btn-primary" id="submitLeagueBtn">載入戰情室</button>
            </div>
          </form>
          <div id="leagueModalStatus"></div>

          <div style="margin-top:12px;">
            <div style="font-size:0.78rem;color:var(--text-muted);font-weight:700;">快速切換：</div>
            <div class="league-recent-list">
              <button type="button" class="league-recent-chip ${rules.isUniversal ? "is-active" : ""}" data-quick-league="nba">🏀 BasketHub 全 NBA 通用模式（免聯盟 ID）</button>
              ${recentHtml}
            </div>
          </div>

          <details class="league-help-details" open>
            <summary>❓ 怎麼找到 League ID 或把聯盟設為公開？</summary>
            <ul style="margin:8px 0 0 18px;">
              <li><strong>找 League ID</strong>：打開 Yahoo 聯盟首頁，網址 <code>/nba/<strong>123456</strong></code> 最後那串純數字就是 ID。</li>
              <li><strong>公開設定</strong>：私人聯盟目前無法讀取，需由盟主至 <code>League → Settings → Edit League Settings</code> 開啟 <strong>Make League Publicly Viewable</strong>。 <button type="button" class="btn btn-xs" id="copyCommishGuideBtn" style="margin-left:4px;">📋 複製給盟主的設定步驟</button></li>
              <li><strong>支援賽制</strong>：支援 <strong>H2H Categories</strong>（自動適應 8～12 項與 <code>One Win</code>）、<strong>H2H Points</strong>、<strong>High Score</strong>、<strong>Points Only</strong> 與 <strong>Rotisserie</strong>（Roto 積分矩陣），亦適配 <code>IL/IL+</code>、<code>NA</code>、<code>Daily - Today / Tomorrow</code>、<code>Weekly Lock</code> 與 <code>maxMoves=0</code>。</li>
              <li><strong>快取與隱私</strong>：後端採動態快取（台灣比賽時段 07:00–15:30 5 分鐘、其餘時段 15 分鐘，手動強制刷新冷卻 3 分鐘）避免對 Yahoo 過度請求，個人「聚焦隊伍」設定只存在你的瀏覽器（<code>localStorage</code>），依聯盟分開記錄。</li>
            </ul>
          </details>
        </div>
      </div>
    `;
    modal.hidden = false;
    document.getElementById("closeLeagueModalBtn")?.addEventListener("click", closeLeagueModal);
    document.getElementById("copyCommishGuideBtn")?.addEventListener("click", () => {
      copyTextToClipboard(
        "請盟主協助開啟聯盟公開檢視（僅供戰情室讀取公開戰績，不會露出私人資料）：\n1. 進入 Yahoo Fantasy League → Commissioner Tools（或 League）→ Settings\n2. 點選 Edit League Settings → 將 Make League Publicly Viewable 設為 Yes\n3. 儲存後把聯盟網址中的 /nba/數字 ID 傳給盟友即可！",
        "已複製給盟主的 Yahoo 公開設定步驟！"
      );
    });
    modal.querySelectorAll("[data-quick-league]").forEach((btn) => {
      btn.addEventListener("click", () => switchLeague(btn.dataset.quickLeague, { updateUrl: true }));
    });
    document.getElementById("leagueSwitchForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = document.getElementById("leagueIdInput");
      const parsed = parseLeagueInput(input?.value || "");
      const statusBox = document.getElementById("leagueModalStatus");
      if (!parsed) {
        if (statusBox) statusBox.innerHTML = `<div class="league-error-box">請輸入有效的純數字 Yahoo League ID 或包含 <code>/nba/數字</code> 的聯盟網址。</div>`;
        return;
      }
      const btn = document.getElementById("submitLeagueBtn");
      if (btn) btn.disabled = true;
      await switchLeague(parsed, { updateUrl: true });
      if (btn) btn.disabled = false;
    });
    setTimeout(() => document.getElementById("leagueIdInput")?.focus(), 40);
  }

  function applyFocusTeam(teamIdOrNull, persist = false) {
    state.focusTeamId = teamIdOrNull;
    const sel = document.getElementById("globalTeamFocus");
    if (sel) sel.value = teamIdOrNull ? String(teamIdOrNull) : "ALL";
    if (teamIdOrNull) {
      const changedTradeA = state.tradeTeamAId !== teamIdOrNull;
      state.selectedTeamId = teamIdOrNull;
      state.streamTeamId = teamIdOrNull;
      state.waiverTeamId = teamIdOrNull;
      state.waiverDropPlayer = null;
      state.rosterTeamId = teamIdOrNull;
      state.newsTeamId = String(teamIdOrNull);
      state.tradeTeamAId = teamIdOrNull;
      if (changedTradeA) state.tradeSendA.clear();
      if (state.tradeTeamBId === teamIdOrNull) {
        const alt = (state.data?.teams || []).find((t) => t.id !== teamIdOrNull);
        if (alt) {
          state.tradeTeamBId = alt.id;
          state.tradeSendB.clear();
        }
      }
      state.rememberTeam = true;
      if (persist) { try { localStorage.setItem(leagueFocusKey(), String(teamIdOrNull)); } catch {} }
    } else {
      state.newsTeamId = "ALL";
      state.rememberTeam = false;
      if (persist) { try { localStorage.removeItem(leagueFocusKey()); } catch {} }
    }
  }

  function setupGlobalSearch() {
    const input = document.getElementById("globalPlayerSearch");
    const drop = document.getElementById("globalSearchDropdown");
    if (!input || !drop) return;

    const renderDrop = async (rawQ) => {
      const q = String(rawQ || "").trim().toLowerCase();
      if (!q) { drop.hidden = true; drop.innerHTML = ""; return; }
      if (!state.secondaryLoaded && state.secondaryPromise) {
        drop.innerHTML = `<div style="padding:10px;text-align:center;color:var(--text-muted);font-size:0.8rem;">載入全聯盟 744 位球員索引中…</div>`;
        drop.hidden = false;
        await state.secondaryPromise;
        if (input.value.trim().toLowerCase() !== q) return;
      }
      const list = (state.allPlayers && state.allPlayers.players) || [];
      const playingSet = new Set(state.pregame?.playingTeams || []);
      const zById = new Map(((state.playerAnalytics && state.playerAnalytics.zPlayers) || []).map((x) => [String(x.yahooId || x.player), x]));
      const hits = list.filter((p) =>
        p.player.toLowerCase().includes(q)
        || (p.nbaTeam || "").toLowerCase().includes(q)
        || (p.owner || "").toLowerCase().includes(q)
      ).slice(0, 8);

      if (!hits.length) {
        drop.innerHTML = `<div style="padding:10px;text-align:center;color:var(--text-muted);font-size:0.8rem;">找不到「${esc(rawQ)}」</div>`;
        drop.hidden = false;
        return;
      }

      drop.innerHTML = hits.map((p) => {
        const zp = zById.get(String(p.yahooId || p.player));
        const hasCar = p.yahooId && state.playerAnalytics?.careerByYahooId?.[String(p.yahooId)]?.seasons?.length;
        return `
          <div class="gs-item">
            <div class="player-cell">
              ${playerAvatar(p.player, p.nbaTeam, "sm")}
              <div>
                <div style="font-size:0.82rem;font-weight:700;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                  ${playerNameLink(p.player, p.yahooId)}
                  ${playingSet.has(p.nbaTeam) ? `<span class="pill pill-green text-xs">今日賽</span>` : ""}
                  ${p.status ? `<span class="pill text-xs ${isOutStatus(p.status) ?"pill-red" : isQStatus(p.status) ? "pill-amber" : "pill-slate"}">${esc(p.status)}</span>` : ""}
                </div>
                <div class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)} · #${p.rank || "—"}${zp?.zTotal != null ? ` · Z ${zp.zTotal > 0 ? "+" : ""}${zp.zTotal.toFixed(1)}` : ""}｜${fmtAvg(p.pts)}分 ${fmtAvg(p.reb)}板 ${fmtAvg(p.ast)}助</div>
              </div>
            </div>
            <div style="display:flex;gap:5px;flex-shrink:0;">
              ${hasCar ? `<button type="button" class="btn" style="padding:3px 7px;font-size:0.75rem;" data-gs-career="${esc(p.yahooId)}" data-gs-name="${esc(p.player)}">📈</button>` : ""}
              ${p.isAvailable
                ? (getLeagueCapabilities().showWaiverSimulator
                  ? `<button type="button" class="btn" style="padding:3px 8px;font-size:0.75rem;color:#6ee7b7;border-color:rgba(16,185,129,0.4);" data-gs-fa="${esc(p.player)}">FA·試算</button>`
                  : `<span class="pill pill-green">FA</span>`)
                : `<button type="button" class="btn" style="padding:3px 8px;font-size:0.75rem;color:#7dd3fc;" data-gs-team="${p.teamId}">${esc(p.owner)}</button>`}
            </div>
          </div>`;
      }).join("");
      drop.hidden = false;

      drop.querySelectorAll("[data-hover-player]").forEach((btn) => {
        btn.addEventListener("mouseenter", () => showPlayerPopover(btn, btn.dataset.hoverPlayer));
        btn.addEventListener("mouseleave", () => { _popoverHideTimer = setTimeout(hidePlayerPopover, 260); });
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          showPlayerPopover(btn, btn.dataset.hoverPlayer);
        });
      });
      drop.querySelectorAll("[data-player-modal]").forEach((b) => {
        b.addEventListener("click", (e) => { e.stopPropagation(); drop.hidden = true; openCareerModal(b.dataset.playerYid, b.dataset.playerModal, "summary"); });
      });
      drop.querySelectorAll("[data-gs-career]").forEach((b) => {
        b.addEventListener("click", () => { drop.hidden = true; openCareerModal(b.dataset.gsCareer, b.dataset.gsName, "career"); });
      });
      drop.querySelectorAll("[data-gs-fa]").forEach((b) => {
        b.addEventListener("click", () => {
          drop.hidden = true; input.value = "";
          state.waiverAddPlayer = b.dataset.gsFa;
          state.waiverScope = "all"; state.waiverSubTab = "radar";
          state.waiverSimOpen = true;
          state.activeTab = "market"; state.marketSubTab = "radar";
          render(); window.scrollTo({ top: 0, behavior: "smooth" });
        });
      });
      drop.querySelectorAll("[data-gs-team]").forEach((b) => {
        b.addEventListener("click", () => {
          drop.hidden = true; input.value = "";
          state.rosterTeamId = Number(b.dataset.gsTeam);
          state.rosterViewMode = "team"; state.playerSearch = "";
          state.activeTab = "market"; state.marketSubTab = "rosters";
          render(); window.scrollTo({ top: 0, behavior: "smooth" });
        });
      });
    };

    let gsComp = false;
    input.addEventListener("compositionstart", () => { gsComp = true; });
    input.addEventListener("compositionend", (e) => { gsComp = false; renderDrop(e.target.value); });
    input.addEventListener("input", (e) => { if (!gsComp && !e.isComposing) renderDrop(e.target.value); });
    input.addEventListener("focus", (e) => {
      if (!state.analyticsLoaded) ensurePlayerAnalytics();
      if (e.target.value.trim()) renderDrop(e.target.value);
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".global-search-wrap")) drop.hidden = true;
      if (!e.target.closest("#playerPopover") && !e.target.closest("[data-hover-player]")) hidePlayerPopover();
    });
  }

  async function init() {
    // CSP-safe image fallback (replaces inline onerror=)
    document.addEventListener("error", (e) => {
      const img = e.target;
      if (img && img.tagName === "IMG" && img.dataset && img.dataset.fallbackSrc) {
        const fb = img.dataset.fallbackSrc;
        delete img.dataset.fallbackSrc;
        img.src = fb;
      }
    }, true);
    // Single-line injury comment expand toggle (click + keyboard a11y)
    const toggleInjComment = (inj) => {
      const expanded = inj.classList.toggle("is-expanded");
      inj.setAttribute("aria-expanded", String(expanded));
    };
    document.addEventListener("click", (e) => {
      const inj = e.target.closest?.(".inj-comment");
      if (inj) toggleInjComment(inj);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const inj = e.target.closest?.(".inj-comment");
      if (inj) {
        e.preventDefault();
        toggleInjComment(inj);
      }
    });
    const btt = document.getElementById("backToTopBtn");
    if (btt) {
      btt.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
      window.addEventListener("scroll", () => { btt.hidden = window.scrollY < 380; }, { passive: true });
    }
    document.querySelectorAll("#mainTabs .nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateWithSecondary(() => { state.activeTab = btn.dataset.tab; });
      });
    });
    document.getElementById("careerModal")?.addEventListener("click", (e) => {
      if (e.target.id === "careerModal") closeCareerModal();
    });
    document.getElementById("reportCardModal")?.addEventListener("click", (e) => {
      if (e.target.id === "reportCardModal") closeReportCardModal();
    });
    document.getElementById("openGlossaryBtn")?.addEventListener("click", openGlossaryModal);
    document.getElementById("glossaryModal")?.addEventListener("click", (e) => {
      if (e.target.id === "glossaryModal") closeGlossaryModal();
    });
    document.getElementById("openLeagueModalBtn")?.addEventListener("click", openLeagueModal);
    document.getElementById("leagueModal")?.addEventListener("click", (e) => {
      if (e.target.id === "leagueModal") closeLeagueModal();
    });
    document.getElementById("customRosterModal")?.addEventListener("click", (e) => {
      if (e.target.id === "customRosterModal") closeCustomRosterModal();
    });
    const popEl = document.getElementById("playerPopover");
    if (popEl) {
      popEl.addEventListener("mouseenter", () => clearTimeout(_popoverHideTimer));
      popEl.addEventListener("mouseleave", () => { _popoverHideTimer = setTimeout(hidePlayerPopover, 180); });
    }
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { closeCareerModal(); closeReportCardModal(); closeGlossaryModal(); closeLeagueModal(); closeCustomRosterModal(); hidePlayerPopover(); }
    });

    const focusSel = document.getElementById("globalTeamFocus");
    if (focusSel) {
      focusSel.addEventListener("change", (e) => {
        const val = e.target.value;
        applyFocusTeam(val === "ALL" ? null : Number(val), true);
        render();
        showToast(val === "ALL" ? "已切換為全聯盟公開中立視角" : "已於本機切換焦點球隊視角（不影響他人）");
      });
    }
    setupGlobalSearch();

    try {
      state.pendingCompareHash = decodeCompareHash(window.location.hash);
      const urlLeagueRaw = (new URLSearchParams(window.location.search).get("league") || "").trim().toLowerCase();
      const urlLeagueId = /^\d{1,10}$/.test(urlLeagueRaw) ? urlLeagueRaw : UNIVERSAL_LEAGUE_ID;

      // Phase 1: Critical core datasets ONLY for blazing-fast mobile first paint
      const [schedule, pregame, dvp] = await Promise.all([loadSchedule(), loadPregame(), loadDvp()]);
      state.baseDatasets.schedule = schedule;
      state.baseDatasets.pregame = pregame;
      state.schedule = schedule;
      state.pregame = pregame;
      state.dvp = dvp;

      let loadedLeagueId = urlLeagueId;
      let data = null;
      let cacheInfo = null;
      if (urlLeagueId === UNIVERSAL_LEAGUE_ID) {
        data = buildUniversalNbaLeagueData();
      } else if (urlLeagueId !== DEFAULT_LEAGUE_ID) {
        try {
          const ext = await fetchExternalLeague(urlLeagueId, false);
          data = ext.data;
          cacheInfo = {
            cached: Boolean(ext.cached),
            cacheAgeSec: ext.cacheAgeSec || 0,
            ttlSec: ext.ttlSec || 900,
            isGameHours: Boolean(ext.isGameHours),
            refreshCooldownSec: ext.refreshCooldownSec || 0,
            fetchedAtMs: Date.now(),
          };
        } catch (extErr) {
          loadedLeagueId = UNIVERSAL_LEAGUE_ID;
          data = buildUniversalNbaLeagueData();
          setTimeout(() => showToast(`公開聯盟 #${urlLeagueId} 載入失敗，已退回預設首頁：${extErr.message}`), 200);
        }
      } else {
        data = await loadData();
      }

      applyLoadedLeagueData(loadedLeagueId, data, cacheInfo, false);
      syncHeaderHeightVar();
      window.addEventListener("resize", syncHeaderHeightVar, { passive: true });
      render();
      // Phase 2: Hydrate secondary heavy datasets in the background without blocking first paint
      state.secondaryPromise = hydrateSecondaryData();
    } catch (err) {
      const root = document.getElementById("appRoot");
      if (root) root.innerHTML = `<div class="panel" style="text-align:center;color:#fb7185;">載入資料失敗：${esc(err.message)}</div>`;
    }
  }

  init();
})();
