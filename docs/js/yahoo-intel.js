/* BasketHub — Modular Yahoo Public Hidden-Endpoint Intel Views (Zero-Build, CSP-safe) */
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

  function safeNum(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function fmtSignedInt(v) {
    const n = Math.trunc(Number(v));
    if (!Number.isFinite(n)) return "";
    return n > 0 ? `+${n}` : `${n}`;
  }

  function formatRosBadge(rosRank, curRank, rosGp, esc = escHtml) {
    const rr = safeNum(rosRank);
    if (rr == null || rr <= 0) return "";
    const cr = safeNum(curRank);
    const gp = safeNum(rosGp);
    const gpTxt = gp != null && gp > 0 ? ` · 剩${Math.round(gp)}場` : "";
    let deltaHtml = "";
    if (cr != null && cr > 0) {
      const delta = Math.round(cr - rr);
      if (delta >= 15) deltaHtml = ` <span class="pill pill-green" style="font-size:0.65rem;padding:1px 4px;" title="Yahoo 預測後半季可反彈 ${delta} 名">ROS ${esc(fmtSignedInt(delta))}</span>`;
      else if (delta <= -15) deltaHtml = ` <span class="pill pill-amber" style="font-size:0.65rem;padding:1px 4px;" title="Yahoo 預測後半季可能回落 ${Math.abs(delta)} 名">ROS ${esc(fmtSignedInt(delta))}</span>`;
    }
    return `<span class="pill pill-purple" style="font-size:0.68rem;padding:1px 5px;" title="Yahoo 官方剩餘賽季預測排名 (S_PSR)${esc(gpTxt)}">ROS #${esc(Math.round(rr))}</span>${deltaHtml}`;
  }

  function renderWaiverWireBanner(ctx) {
    const { waiverWire, esc = escHtml, playerNameLink = (n) => esc(n) } = ctx || {};
    const list = Array.isArray(waiverWire) ? waiverWire : [];
    if (!list.length) return "";
    const bigFish = list.filter((p) => (safeNum(p.pctRos) ?? 0) >= 40 || ((safeNum(p.rank) ?? 0) > 0 && (safeNum(p.rank) ?? 999) <= 120));
    const shown = list.slice(0, 8);
    const chips = shown.map((p) => {
      const rk = safeNum(p.rank);
      const isFish = (safeNum(p.pctRos) ?? 0) >= 40 || (rk != null && rk > 0 && rk <= 120);
      const cls = isFish ? "pill-red" : "pill-amber";
      const pctTxt = p.pctRos != null ? ` · ${p.pctRos}%` : "";
      const stTxt = p.status ? ` [${p.status}]` : "";
      return `<div style="display:inline-flex;align-items:center;gap:6px;padding:6px 9px;border-radius:10px;background:rgba(15,23,42,0.68);border:1px solid ${isFish ? "rgba(244,63,94,0.45)" : "rgba(245,158,11,0.35)"};font-size:0.78rem;">
        <span class="pill ${cls}" style="font-size:0.68rem;">${isFish ? "🐟 大魚" : "⏳ 讓渡"}</span>
        <strong>${playerNameLink(p.player, p.yahooId)}</strong>
        <span class="muted-xs">${esc(p.nbaTeam || "")}${esc(stTxt)}${esc(pctTxt)}</span>
        <span class="pill pill-slate" style="font-size:0.68rem;">${esc(p.clearDate || "W")}</span>
      </div>`;
    }).join("");
    const truncNote = list.length > shown.length ? `（僅顯示前 ${shown.length} 位）` : "";
    return `
      <section class="panel" id="waiverWireBanner" style="margin-bottom:14px;border-color:${bigFish.length ? "rgba(244,63,94,0.4)" : "rgba(245,158,11,0.35)"};">
        <div class="section-head" style="margin-bottom:8px;">
          <div>
            <h3 class="section-title">🎣 Waiver 讓渡監控（${esc(list.length)} 人鎖定中${bigFish.length ? ` · ${esc(bigFish.length)} 位大魚` : ""}）${esc(truncNote)}</h3>
            <p class="section-sub">同步自 Yahoo <code>/players?status=W</code>；標示解鎖日期，搶先設定 Waiver Claim。</p>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">${chips}</div>
      </section>`;
  }

  function renderResearchTrendsSection(ctx) {
    const { research, esc = escHtml, playerNameLink = (n) => esc(n) } = ctx || {};
    if (!research) return "";
    const hotAdds = Array.isArray(research.hotAdds) ? research.hotAdds : [];
    const champOwned = Array.isArray(research.champOwned) ? research.champOwned : [];
    if (!hotAdds.length && !champOwned.length) return "";

    const hotRows = hotAdds.map((p, idx) => `
      <tr>
        <td class="num">${idx + 1}</td>
        <td class="align-left"><strong>${playerNameLink(p.player, p.yahooId)}</strong> <span class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)}</span></td>
        <td class="num">${p.pctRos != null ? `${esc(p.pctRos)}%` : "—"}</td>
        <td class="num">${p.pctStart != null ? `${esc(p.pctStart)}%` : "—"}</td>
        <td class="num"><span class="pill pill-green">+${esc((safeNum(p.adds) ?? 0).toLocaleString())}</span></td>
      </tr>`).join("");

    const champRows = champOwned.map((p, idx) => {
      const pctNum = safeNum(p.pct);
      return `
      <tr>
        <td class="num">${idx + 1}</td>
        <td class="align-left"><strong>${playerNameLink(p.player, p.yahooId)}</strong> <span class="muted-xs">${esc(p.nbaTeam)} · ${esc(p.positions)}</span></td>
        <td class="num"><span class="pill pill-purple">${pctNum != null ? `${esc(pctNum.toFixed(1))}%` : "—"}</span></td>
      </tr>`;
    }).join("");

    return `
      <section class="panel" id="yahooResearchTrendsSec" style="margin-top:16px;">
        <div class="section-head" style="margin-bottom:10px;">
          <div>
            <h3 class="section-title">🌐 Yahoo 全站市場風向（/research）</h3>
            <p class="section-sub">同步時間：${esc(research.updatedAt || "—")} · 彙整全平台即時熱撿與高勝率球隊核心持有率。</p>
          </div>
        </div>
        <div class="trend-grid">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>#</th><th class="align-left">全站熱撿榜</th><th>% Ros</th><th>% Start</th><th>單日新增</th></tr></thead>
              <tbody>${hotRows || `<tr><td colspan="5" class="muted-xs">暫無資料</td></tr>`}</tbody>
            </table>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>#</th><th class="align-left">冠軍隊最高持有球星</th><th>持有比例</th></tr></thead>
              <tbody>${champRows || `<tr><td colspan="3" class="muted-xs">暫無資料</td></tr>`}</tbody>
            </table>
          </div>
        </div>
      </section>`;
  }

  function normTeamNameKey(s) {
    return String(s || "").trim().toLowerCase().replace(/[\u2018\u2019]/g, "'");
  }

  function renderTradingBlockCard(ctx) {
    const { tradingBlock, teams, esc = escHtml } = ctx || {};
    const list = Array.isArray(tradingBlock) ? tradingBlock : [];
    if (!list.length) {
      return `<div class="muted-xs" id="tradingBlockBanner" style="margin-bottom:10px;padding:7px 11px;border-radius:10px;background:rgba(15,23,42,0.55);border:1px dashed var(--border);">🏷️ 本盟目前尚無球隊於 Yahoo 官方 <code>/tradingblock</code> 掛牌。</div>`;
    }
    const nameToId = new Map((teams || []).map((t) => [normTeamNameKey(t.name), t.id]));
    const cards = list.map((b) => {
      const tid = nameToId.get(normTeamNameKey(b.teamName));
      const btn = tid != null ? `<button type="button" class="btn btn-xs btn-primary" data-tb-team="${esc(tid)}">設為交易對手</button>` : "";
      return `
        <div style="padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.68);border:1px solid rgba(56,189,248,0.28);display:flex;flex-direction:column;gap:5px;font-size:0.8rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong>${esc(b.teamName)}</strong>
            <div style="display:flex;gap:6px;align-items:center;">${b.updatedAt ? `<span class="muted-xs">${esc(b.updatedAt)}</span>` : ""}${btn}</div>
          </div>
          ${b.playersAvail || b.posAvail || b.statsAvail ? `<div><span class="pill pill-green" style="font-size:0.68rem;">可談</span> ${esc([b.playersAvail, b.posAvail, b.statsAvail].filter(Boolean).join(" · "))}</div>` : ""}
          ${b.posWanted || b.statsWanted ? `<div><span class="pill pill-amber" style="font-size:0.68rem;">徵求</span> ${esc([b.posWanted, b.statsWanted].filter(Boolean).join(" · "))}</div>` : ""}
          ${b.note ? `<div class="muted-xs">💬 ${esc(b.note)}</div>` : ""}
        </div>`;
    }).join("");
    return `
      <section class="panel" id="tradingBlockBanner" style="margin-bottom:14px;border-color:rgba(56,189,248,0.35);">
        <div class="section-head" style="margin-bottom:8px;">
          <div>
            <h3 class="section-title">🏷️ 聯盟官方交易掛牌（Trading Block · ${esc(list.length)} 隊）</h3>
            <p class="section-sub">同步自 Yahoo <code>/tradingblock</code>，點選可直接帶入下方交易試算器。</p>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;">${cards}</div>
      </section>`;
  }

  function renderTradeMarketPanel(ctx) {
    const { research, query = "", esc = escHtml } = ctx || {};
    const raw = research && Array.isArray(research.tradeMarket) ? research.tradeMarket : [];
    if (!raw.length) return "";
    const q = String(query || "").trim().toLowerCase();
    const filtered = q
      ? raw.filter((t) => String(t.sideA || "").toLowerCase().includes(q) || String(t.sideB || "").toLowerCase().includes(q))
      : raw;
    const rows = filtered.length
      ? filtered.map((t) => `
          <tr>
            <td class="align-left" style="min-width:140px;">${esc(t.sideA)}</td>
            <td class="num" style="color:var(--text-dim);">↔</td>
            <td class="align-left" style="min-width:140px;">${esc(t.sideB)}</td>
            <td class="num muted-xs">${esc(t.date || "")}</td>
          </tr>`).join("")
      : `<tr><td colspan="4" class="muted-xs" style="text-align:center;padding:12px;">找不到符合「${esc(query)}」的全站成交案例。</td></tr>`;
    return `
      <details class="panel" id="tradeMarketCompsPanel" style="margin-top:14px;" ${q ? "open" : ""}>
        <summary style="cursor:pointer;font-weight:700;font-size:0.95rem;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span>⚖️ Yahoo 全站真實成交市價（Market Comps · ${esc(raw.length)} 筆）</span>
          <span class="muted-xs">點此展開／收合 ▾</span>
        </summary>
        <div style="margin-top:10px;">
          <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:8px;">
            <span class="muted-xs">來源：Yahoo <code>/research</code> 全平台最新成交案例（更新：${esc(research.updatedAt || "—")}）</span>
            <input type="search" id="tradeMarketSearchInput" class="search-input" value="${esc(query)}" placeholder="搜尋球員姓名（例：Jokic / Haliburton）…" style="max-width:250px;" aria-label="搜尋全站成交市價" />
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th class="align-left">籌碼 A</th><th></th><th class="align-left">籌碼 B</th><th>日期</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      </details>`;
  }

  function renderTeamLogTable(ctx) {
    const { teamLog, currentRoster = [], loading = false, error = "", esc = escHtml, playerNameLink = (n) => esc(n) } = ctx || {};
    if (loading) {
      return `<div class="panel" id="teamLogPanel" style="text-align:center;color:var(--text-muted);padding:26px;">⏳ 正在按需載入賽季貢獻履歷（Team Log）…</div>`;
    }
    if (error) {
      return `<div class="panel" id="teamLogPanel" style="text-align:center;color:#fda4af;padding:22px;">⚠️ ${esc(error)}</div>`;
    }
    const list = Array.isArray(teamLog) ? teamLog : [];
    if (!list.length) {
      return `<div class="panel" id="teamLogPanel" style="text-align:center;color:var(--text-muted);padding:22px;">此球隊目前尚無可顯示的 Team Log 賽季累計貢獻資料。</div>`;
    }
    const activeYids = new Set(currentRoster.filter((p) => p && p.yahooId).map((p) => String(p.yahooId)));
    const activeNames = new Set(currentRoster.filter((p) => p && p.player).map((p) => String(p.player).toLowerCase()));
    const hasFpts = list.some((p) => safeNum(p.fpts) != null);
    const has9Cat = list.some((p) => safeNum(p.fgPct) != null || safeNum(p.reb) != null || safeNum(p.ast) != null);
    const sorted = [...list].sort((a, b) => {
      if (hasFpts && !has9Cat) return (safeNum(b.fpts) ?? -1) - (safeNum(a.fpts) ?? -1);
      return (safeNum(b.pts) ?? -1) - (safeNum(a.pts) ?? -1);
    });
    const totalGp = sorted.reduce((acc, p) => acc + (safeNum(p.gp) ?? 0), 0);
    const totalPts = sorted.reduce((acc, p) => acc + (safeNum(hasFpts && !has9Cat ? p.fpts : p.pts) ?? 0), 0);
    const departedCount = sorted.filter((p) => {
      const yid = p.yahooId ? String(p.yahooId) : "";
      const nm = String(p.player || "").toLowerCase();
      return !(yid && activeYids.has(yid)) && !activeNames.has(nm);
    }).length;

    const colDefs = [
      { key: "gp", label: "GP", type: "int" },
      ...(hasFpts ? [{ key: "fpts", label: "FPTS", type: "dec" }] : []),
      { key: "fgPct", label: "FG%", type: "pct", m: "fgm", a: "fga" },
      { key: "ftPct", label: "FT%", type: "pct", m: "ftm", a: "fta" },
      { key: "tpm", label: "3PTM", type: "int" },
      { key: "pts", label: "PTS", type: "int", bold: true },
      { key: "reb", label: "REB", type: "int" },
      { key: "ast", label: "AST", type: "int" },
      { key: "st", label: "ST", type: "int" },
      { key: "blk", label: "BLK", type: "int" },
      { key: "to", label: "TO", type: "int" },
    ].filter((c) => c.key === "gp" || list.some((p) => safeNum(p[c.key]) != null));

    const fmtNum = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : String(Math.round(Number(v))));
    const fmtDec = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toFixed(1));
    const fmtPctLocal = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toFixed(3).replace(/^0/, ""));

    const rows = sorted.map((p) => {
      const yid = p.yahooId ? String(p.yahooId) : "";
      const nm = String(p.player || "").toLowerCase();
      const onRoster = (yid && activeYids.has(yid)) || activeNames.has(nm);
      const badge = onRoster
        ? `<span class="pill pill-green" style="font-size:0.66rem;">現留隊</span>`
        : `<span class="pill pill-slate" style="font-size:0.66rem;">已離隊</span>`;
      const statTds = colDefs.map((c) => {
        if (c.type === "pct") {
          const tip = (p[c.m] != null && p[c.a] != null) ? ` title="${esc(Math.round(p[c.m]))}/${esc(Math.round(p[c.a]))}"` : "";
          return `<td class="num"${tip}>${fmtPctLocal(p[c.key])}</td>`;
        }
        if (c.type === "dec") return `<td class="num"><strong>${fmtDec(p[c.key])}</strong></td>`;
        const valStr = fmtNum(p[c.key]);
        return `<td class="num">${c.bold ? `<strong>${valStr}</strong>` : valStr}</td>`;
      }).join("");
      return `
        <tr>
          <td class="align-left" style="min-width:165px;">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;"><strong>${playerNameLink(p.player, p.yahooId)}</strong>${badge}</div>
            <div class="muted-xs">${esc(p.nbaTeam || "")} · ${esc(p.positions || "")}</div>
          </td>
          ${statTds}
        </tr>`;
    }).join("");

    const summaryMetric = hasFpts && !has9Cat ? "總積分" : "總得分";
    return `
      <div id="teamLogPanel">
        <div class="muted-xs" style="margin-bottom:8px;">
          共經手 <strong>${esc(sorted.length)}</strong> 位球員（含 <strong style="color:#cbd5e1;">${esc(departedCount)}</strong> 位已離隊）· 累計 <strong>${esc(Math.round(totalGp))}</strong> 出賽人次 / <strong>${esc(Math.round(totalPts).toLocaleString())}</strong> ${summaryMetric}
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="align-left">球員 / 狀態</th>
                ${colDefs.map((c) => `<th>${esc(c.label)}</th>`).join("")}
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }

  const api = {
    formatRosBadge,
    renderWaiverWireBanner,
    renderResearchTrendsSection,
    renderTradingBlockCard,
    renderTradeMarketPanel,
    renderTeamLogTable,
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.__BASKETHUB__ = Object.assign(root.__BASKETHUB__ || {}, api);
  }
})(typeof window !== "undefined" ? window : globalThis);
