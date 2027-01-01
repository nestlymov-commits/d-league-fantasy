/* BasketHub — Modular Draft Results & Draft Grade Analytics (Zero-Build, CSP-safe) */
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

  function safeInt(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }

  function fmtSigned(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return "—";
    return n > 0 ? `+${n}` : `${n}`;
  }

  function computeDraftAnalytics(draftResults, teams, allPlayers) {
    const rawPicks = (draftResults && Array.isArray(draftResults.picks)) ? draftResults.picks : [];
    const safeTeams = Array.isArray(teams) ? teams : [];
    const numTeams = safeTeams.length || 12;
    const hasValidCost = (v) => v != null && String(v).trim() !== "" && Number.isFinite(Number(v));
    const isAuction = rawPicks.some((p) => p && hasValidCost(p.cost));

    // Build Auction cost-based expected rank (highest price -> expected rank 1)
    const costRankByIdx = new Map();
    if (isAuction) {
      rawPicks
        .map((pk, idx) => ({ idx, cost: hasValidCost(pk?.cost) ? Number(pk.cost) : NaN }))
        .filter((x) => Number.isFinite(x.cost))
        .sort((a, b) => b.cost - a.cost)
        .forEach((x, rankIdx) => {
          costRankByIdx.set(x.idx, rankIdx + 1);
        });
    }

    // Build current owner lookup & rank lookup (prefer league roster ranks, fallback to allPlayers)
    const ownerByYid = new Map();
    const ownerByName = new Map();
    const rankByYid = new Map();
    const rankByName = new Map();

    for (const t of safeTeams) {
      for (const p of (t.roster || [])) {
        const key = String(p.player || "").toLowerCase();
        if (p.yahooId) ownerByYid.set(String(p.yahooId), { teamId: t.id, teamName: t.name });
        if (key) ownerByName.set(key, { teamId: t.id, teamName: t.name });
        const r = Number(p.rank);
        if (Number.isFinite(r) && r > 0) {
          if (p.yahooId) rankByYid.set(String(p.yahooId), r);
          if (key) rankByName.set(key, r);
        }
      }
    }

    for (const p of ((allPlayers && Array.isArray(allPlayers.players)) ? allPlayers.players : [])) {
      const key = String(p.player || "").toLowerCase();
      const r = Number(p.rank);
      if (Number.isFinite(r) && r > 0) {
        if (p.yahooId && !rankByYid.has(String(p.yahooId))) rankByYid.set(String(p.yahooId), r);
        if (key && !rankByName.has(key)) rankByName.set(key, r);
      }
    }

    const enrichedPicks = rawPicks.map((pk, rawIdx) => {
      const yid = pk?.yahooId ? String(pk.yahooId) : "";
      const nameStr = String(pk?.player || "");
      const key = nameStr.toLowerCase();
      const curOwner = (yid && ownerByYid.get(yid)) || ownerByName.get(key) || null;
      const curRank = (yid && rankByYid.get(yid)) || rankByName.get(key) || null;
      const overallNum = safeInt(pk?.overallPick);
      const expectedRank = isAuction ? (costRankByIdx.get(rawIdx) ?? null) : overallNum;
      const valueDelta = (curRank != null && expectedRank != null) ? (expectedRank - curRank) : null;

      let stillOnDraftTeam = false;
      if (curOwner) {
        if (pk?.teamId != null && curOwner.teamId != null) {
          stillOnDraftTeam = Number(curOwner.teamId) === Number(pk.teamId);
        } else if (curOwner.teamName && pk?.teamName) {
          stillOnDraftTeam = String(curOwner.teamName).toLowerCase() === String(pk.teamName).toLowerCase();
        }
      }

      const costNum = hasValidCost(pk?.cost) ? Number(pk.cost) : null;
      return {
        ...pk,
        player: nameStr,
        round: safeInt(pk?.round) ?? 0,
        pickInRound: safeInt(pk?.pickInRound) ?? 0,
        overallPick: overallNum ?? rawIdx + 1,
        expectedRank,
        cost: costNum,
        curRank,
        valueDelta,
        curOwnerName: curOwner ? String(curOwner.teamName || "") : "FA",
        curOwnerTeamId: curOwner ? curOwner.teamId : null,
        stillOnDraftTeam,
      };
    });

    const teamMapById = new Map();
    const teamMapByName = new Map();
    for (const t of safeTeams) {
      const rec = {
        teamId: Number(t.id),
        teamName: String(t.name || ""),
        totalPicks: 0,
        homegrownCount: 0,
        keeperCount: 0,
        rankedCount: 0,
        sumDelta: 0,
        totalCost: 0,
        bestSteal: null,
        worstBust: null,
      };
      teamMapById.set(Number(t.id), rec);
      teamMapByName.set(rec.teamName.trim().toLowerCase(), rec);
    }

    for (const pk of enrichedPicks) {
      let rec = (pk.teamId != null && teamMapById.has(Number(pk.teamId)))
        ? teamMapById.get(Number(pk.teamId))
        : teamMapByName.get(String(pk.teamName || "").trim().toLowerCase());
      if (!rec && pk.teamName) {
        // Preserve renamed team instead of silently dropping it
        const fallbackKey = String(pk.teamName).trim().toLowerCase();
        rec = {
          teamId: pk.teamId != null ? Number(pk.teamId) : `name:${fallbackKey}`,
          teamName: String(pk.teamName),
          totalPicks: 0,
          homegrownCount: 0,
          keeperCount: 0,
          rankedCount: 0,
          sumDelta: 0,
          totalCost: 0,
          bestSteal: null,
          worstBust: null,
        };
        teamMapByName.set(fallbackKey, rec);
      }
      if (!rec) continue;
      rec.totalPicks += 1;
      if (pk.stillOnDraftTeam) rec.homegrownCount += 1;
      if (pk.isKeeper) rec.keeperCount += 1;
      if (pk.cost != null) rec.totalCost += pk.cost;
      if (pk.valueDelta != null && Number.isFinite(pk.valueDelta)) {
        rec.rankedCount += 1;
        rec.sumDelta += pk.valueDelta;
        if (!rec.bestSteal || pk.valueDelta > rec.bestSteal.valueDelta) rec.bestSteal = pk;
        if (!rec.worstBust || pk.valueDelta < rec.worstBust.valueDelta) rec.worstBust = pk;
      }
    }

    const uniqueSummaries = [...new Set([...teamMapById.values(), ...teamMapByName.values()])];
    const teamSummaries = uniqueSummaries
      .filter((s) => s.totalPicks > 0)
      .map((s) => ({
        ...s,
        retentionPct: s.totalPicks > 0 ? Math.round((s.homegrownCount / s.totalPicks) * 100) : 0,
        avgValueDelta: s.rankedCount > 0 ? Number((s.sumDelta / s.rankedCount).toFixed(1)) : null,
      }))
      .sort((a, b) => (b.avgValueDelta ?? -9999) - (a.avgValueDelta ?? -9999));

    const rankedPicks = enrichedPicks.filter((p) => p.valueDelta != null && Number.isFinite(p.valueDelta));
    const stealsAll = [...rankedPicks].sort((a, b) => b.valueDelta - a.valueDelta);
    const bustsAll = [...rankedPicks].sort((a, b) => a.valueDelta - b.valueDelta);
    const topRetention = [...teamSummaries].sort(
      (a, b) => (b.retentionPct - a.retentionPct) || (b.homegrownCount - a.homegrownCount) || ((b.avgValueDelta ?? -9999) - (a.avgValueDelta ?? -9999))
    )[0] || null;
    const rounds = [...new Set(enrichedPicks.map((p) => p.round).filter((r) => r > 0))].sort((a, b) => a - b);

    return {
      draftType: (draftResults && draftResults.draftType) || (isAuction ? "Auction" : "Snake"),
      season: (draftResults && draftResults.season) || "",
      isAuction,
      numTeams,
      rounds,
      picks: enrichedPicks,
      teamSummaries,
      stealsAll,
      bustsAll,
      steals: stealsAll.slice(0, 10),
      busts: bustsAll.slice(0, 10),
      biggestSteal: stealsAll[0] || null,
      biggestBust: bustsAll[0] || null,
      topRetention,
    };
  }

  function deltaBadge(delta) {
    if (delta == null || !Number.isFinite(Number(delta))) return `<span class="text-muted">—</span>`;
    const n = Number(delta);
    const txt = escHtml(fmtSigned(n));
    if (n >= 25) return `<span class="pill pill-green">${txt} 🔥</span>`;
    if (n >= 10) return `<span class="pill pill-green">${txt}</span>`;
    if (n <= -25) return `<span class="pill pill-red">${txt} ❄️</span>`;
    if (n <= -10) return `<span class="pill pill-red">${txt}</span>`;
    return `<span class="pill pill-slate">${txt}</span>`;
  }

  function matchesQuery(pk, q) {
    if (!q) return true;
    return String(pk.player || "").toLowerCase().includes(q)
      || String(pk.nbaTeam || "").toLowerCase().includes(q)
      || String(pk.teamName || "").toLowerCase().includes(q)
      || String(pk.curOwnerName || "").toLowerCase().includes(q);
  }

  function renderDraftResultsView(ctx) {
    const {
      draftResults,
      teams,
      allPlayers,
      rules,
      draftViewMode = "round",
      draftRound = 1,
      draftTeamId = "ALL",
      draftSearch = "",
      esc = escHtml,
      playerAvatar = () => "",
      playerNameLink = (n) => esc(n),
    } = ctx || {};

    const da = computeDraftAnalytics(draftResults, teams, allPlayers);
    if (!da.picks.length) {
      return `
        <section class="panel" id="draftResultsSec">
          <h2 class="section-title">🎯 選秀結果與評比</h2>
          <p class="section-sub" style="margin-top:8px;">此聯盟目前尚無選秀結果資料（可能尚未完成選秀或為公開頁面限制）。</p>
        </section>`;
    }

    const q = String(draftSearch || "").trim().toLowerCase();
    const formulaLabel = da.isAuction ? "Auction 標價順位 − 目前賽季排名" : "選秀總順位 − 目前賽季排名";
    const kpiHtml = `
      <div class="kpi-grid" style="margin-bottom:14px;">
        <div class="kpi-card">
          <div class="kpi-label">總選秀人次 / 輪次</div>
          <div class="kpi-val">${esc(da.picks.length)} 人</div>
          <div class="kpi-sub">${esc(da.draftType)} · 共 ${esc(da.rounds.length)} 輪</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">🔥 最大偷人王（Steal）</div>
          <div class="kpi-val" style="font-size:1.05rem;">${da.biggestSteal ? esc(da.biggestSteal.player) : "—"}</div>
          <div class="kpi-sub">${da.biggestSteal ? `#${esc(da.biggestSteal.expectedRank)} → Rank #${esc(da.biggestSteal.curRank)}（${esc(fmtSigned(da.biggestSteal.valueDelta))}）` : "暫無排名資料"}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">❄️ 最大溢價落差（Bust）</div>
          <div class="kpi-val" style="font-size:1.05rem;">${da.biggestBust ? esc(da.biggestBust.player) : "—"}</div>
          <div class="kpi-sub">${da.biggestBust ? `#${esc(da.biggestBust.expectedRank)} → Rank #${esc(da.biggestBust.curRank)}（${esc(fmtSigned(da.biggestBust.valueDelta))}）` : "暫無排名資料"}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">🏠 最高原班留存率</div>
          <div class="kpi-val" style="font-size:1.05rem;">${da.topRetention ? esc(da.topRetention.teamName) : "—"}</div>
          <div class="kpi-sub">${da.topRetention ? `${esc(da.topRetention.homegrownCount)}/${esc(da.topRetention.totalPicks)} 人（${esc(da.topRetention.retentionPct)}%）` : "—"}</div>
        </div>
      </div>`;

    const summaryRows = da.teamSummaries.map((s) => `
      <tr>
        <td class="align-left"><strong>${esc(s.teamName)}</strong></td>
        <td class="num">${esc(s.homegrownCount)}/${esc(s.totalPicks)} (${esc(s.retentionPct)}%)</td>
        <td class="num">${esc(s.rankedCount)}/${esc(s.totalPicks)}</td>
        <td class="num">${esc(s.keeperCount)}</td>
        ${da.isAuction ? `<td class="num">$${esc(s.totalCost)}</td>` : ""}
        <td class="num">${deltaBadge(s.rankedCount ? s.avgValueDelta : null)}</td>
        <td class="align-left">${s.bestSteal ? `${esc(s.bestSteal.player)} <span class="${s.bestSteal.valueDelta >= 0 ? "text-green" : "text-muted"}">(${esc(fmtSigned(s.bestSteal.valueDelta))})</span>` : "—"}</td>
        <td class="align-left">${s.worstBust ? `${esc(s.worstBust.player)} <span style="color:${s.worstBust.valueDelta < 0 ? "#fda4af" : "inherit"};">(${esc(fmtSigned(s.worstBust.valueDelta))})</span>` : "—"}</td>
      </tr>`).join("");

    const summaryPanel = `
      <section class="panel" style="margin-bottom:14px;">
        <div class="section-head">
          <div>
            <h3 class="section-title">📊 各隊選秀成績單與原班留存率</h3>
            <p class="section-sub">以「${esc(formulaLabel)}（Value Δ）」計算單筆價值溢折；正值越高代表越偷到！</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="align-left">球隊</th>
                <th>原班留存</th>
                <th>已排名</th>
                <th>Keeper</th>
                ${da.isAuction ? "<th>總花費</th>" : ""}
                <th>均 Value Δ</th>
                <th class="align-left">最佳表現</th>
                <th class="align-left">最大落差</th>
              </tr>
            </thead>
            <tbody>${summaryRows}</tbody>
          </table>
        </div>
      </section>`;

    const activeRound = da.rounds.includes(Number(draftRound)) ? Number(draftRound) : (da.rounds[0] || 1);
    let tableRowsHtml = "";
    if (draftViewMode === "steals") {
      const fSteals = (q ? da.stealsAll.filter((pk) => matchesQuery(pk, q)) : da.steals).slice(0, 10);
      const fBusts = (q ? da.bustsAll.filter((pk) => matchesQuery(pk, q)) : da.busts).slice(0, 10);
      const mkRows = (list) => list.map((pk) => `
        <tr>
          <td class="num">#${esc(pk.expectedRank ?? pk.overallPick)}</td>
          <td class="num">R${esc(pk.round)}</td>
          <td class="align-left"><div class="player-cell">${playerAvatar(pk.player, pk.nbaTeam, "sm")}<div><strong>${playerNameLink(pk.player, pk.yahooId)}</strong>${pk.isKeeper ? ` <span class="pill pill-purple">K</span>` : ""}<div class="muted-xs">${esc(pk.nbaTeam)} · ${esc(pk.positions)}</div></div></div></td>
          <td class="align-left">${esc(pk.teamName)}</td>
          <td class="align-left">${pk.curOwnerTeamId != null ? esc(pk.curOwnerName) : `<span class="pill pill-green">FA</span>`}</td>
          <td class="num">#${esc(pk.curRank)}</td>
          <td class="num">${deltaBadge(pk.valueDelta)}</td>
        </tr>`).join("");
      tableRowsHtml = `
        <div class="two-col-grid">
          <div>
            <h4 style="margin-bottom:8px;color:#34d399;">🔥 十大選秀偷人王（Top 10 Steals）</h4>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>${da.isAuction ? "價位#" : "順位"}</th><th>輪</th><th class="align-left">球員</th><th class="align-left">選中球隊</th><th class="align-left">現任歸屬</th><th>現排名</th><th>Δ</th></tr></thead><tbody>${mkRows(fSteals) || `<tr><td colspan="7" class="text-muted">無符合條件資料。</td></tr>`}</tbody></table></div>
          </div>
          <div>
            <h4 style="margin-bottom:8px;color:#fda4af;">❄️ 十大溢價落差（Top 10 Busts）</h4>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>${da.isAuction ? "價位#" : "順位"}</th><th>輪</th><th class="align-left">球員</th><th class="align-left">選中球隊</th><th class="align-left">現任歸屬</th><th>現排名</th><th>Δ</th></tr></thead><tbody>${mkRows(fBusts) || `<tr><td colspan="7" class="text-muted">無符合條件資料。</td></tr>`}</tbody></table></div>
          </div>
        </div>`;
    } else {
      const filtered = da.picks.filter((pk) => {
        if (q) return matchesQuery(pk, q);
        if (draftViewMode === "round") return pk.round === activeRound;
        if (draftViewMode === "team" && draftTeamId !== "ALL") return String(pk.teamId) === String(draftTeamId);
        return true;
      });
      const rows = filtered.map((pk) => `
        <tr>
          <td class="num">#${esc(pk.overallPick)}</td>
          <td class="num">R${esc(pk.round)}-${esc(pk.pickInRound)}</td>
          <td class="align-left">
            <div class="player-cell">
              ${playerAvatar(pk.player, pk.nbaTeam, "sm")}
              <div>
                <div style="font-weight:700;">${playerNameLink(pk.player, pk.yahooId)}${pk.isKeeper ? ` <span class="pill pill-purple" title="Yahoo 官方 Keeper 保留球員">K</span>` : ""}</div>
                <div class="muted-xs">${esc(pk.nbaTeam)} · ${esc(pk.positions)}</div>
              </div>
            </div>
          </td>
          ${da.isAuction ? `<td class="num">${pk.cost != null ? `$${esc(pk.cost)}` : "—"}</td>` : ""}
          <td class="align-left">${esc(pk.teamName)}</td>
          <td class="align-left">${pk.stillOnDraftTeam ? `<span class="pill pill-blue">🏠 留存</span>` : pk.curOwnerTeamId != null ? esc(pk.curOwnerName) : `<span class="pill pill-green">FA</span>`}</td>
          <td class="num">${pk.curRank != null ? `#${esc(pk.curRank)}` : "—"}</td>
          <td class="num">${deltaBadge(pk.valueDelta)}</td>
        </tr>`).join("");
      tableRowsHtml = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>總順位</th>
                <th>輪-序</th>
                <th class="align-left">球員</th>
                ${da.isAuction ? "<th>價格</th>" : ""}
                <th class="align-left">選中球隊</th>
                <th class="align-left">現任歸屬</th>
                <th>現排名</th>
                <th>Value Δ</th>
              </tr>
            </thead>
            <tbody>${rows || `<tr><td colspan="${da.isAuction ? 8 : 7}" class="text-muted">無符合條件的選秀紀錄。</td></tr>`}</tbody>
          </table>
        </div>`;
    }

    const roundChips = draftViewMode === "round" && !q
      ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;" id="draftRoundChips">${da.rounds.map((r) => `<button type="button" class="btn btn-xs ${r === activeRound ? "btn-primary" : ""}" data-dround="${esc(r)}">R${esc(r)}</button>`).join("")}</div>`
      : "";
    const teamSelect = draftViewMode === "team" && !q
      ? `<select id="draftTeamSelect" class="select-control" style="max-width:220px;" aria-label="篩選選秀球隊">
          <option value="ALL" ${draftTeamId === "ALL" ? "selected" : ""}>全部球隊</option>
          ${(teams || []).map((t) => `<option value="${esc(t.id)}" ${String(draftTeamId) === String(t.id) ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
        </select>`
      : "";

    return `
      <section class="panel" id="draftResultsSec">
        <div class="section-head">
          <div>
            <h2 class="section-title">🎯 ${esc(rules?.leagueName || "")} ${esc(da.season)} 選秀結果與評比</h2>
            <p class="section-sub">同步自 Yahoo 官方 <code>/draftresults</code>（${esc(da.draftType)}；<span class="pill pill-purple">K</span> 代表官方 Keeper 保留名單）</p>
          </div>
          <div class="segmented" id="draftViewSwitch">
            <button type="button" class="${draftViewMode === "round" ? "active" : ""}" data-dview="round">按輪次</button>
            <button type="button" class="${draftViewMode === "team" ? "active" : ""}" data-dview="team">按球隊</button>
            <button type="button" class="${draftViewMode === "steals" ? "active" : ""}" data-dview="steals">偷人與水貨</button>
          </div>
        </div>
        ${kpiHtml}
        ${summaryPanel}
        <div class="panel" style="padding:14px;">
          <div style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:10px;">
            <input type="search" id="draftSearchInput" class="search-input" placeholder="搜尋球員、NBA 隊伍或經理名稱…" value="${esc(draftSearch)}" style="max-width:280px;" aria-label="搜尋選秀結果" />
            ${teamSelect}
          </div>
          ${roundChips}
          ${tableRowsHtml}
        </div>
      </section>`;
  }

  const api = { computeDraftAnalytics, renderDraftResultsView };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.__BASKETHUB__ = Object.assign(root.__BASKETHUB__ || {}, api);
  }
})(typeof window !== "undefined" ? window : globalThis);
