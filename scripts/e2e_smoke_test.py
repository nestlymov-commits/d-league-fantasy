"""TONY Automated Playwright E2E Smoke Test for BasketHub / D-League Static Website.

Serves docs/ on an ephemeral local HTTP port, launches headless Chromium via Playwright,
and verifies three phases:
  1. Default root `/` (BasketHub Universal NBA Mode): zero `#1116` / `D-League` leaks,
     zero `league-data.js`/`league-data.json` preload, 0-player gating, custom roster unlock,
     Free Compare `#cmp=` share/restore, Per-36 / DvP, and 390px mobile layout.
  2. Explicit `?league=1116` (D-League full regression): all 5 main tabs, all sub-tabs,
     global search, hover popover, career modal, report card, focus team, Keepers/HoF,
     Sprint 2A/2B, 390px overflow, and `recentLeagues` exclusion of `"1116"`.
  3. External mocked multi-league matrix (`999999` 8-Cat, `888888` H2H Points,
     `555555` High Score, `444444` Points Only, `777777` Roto, `333333` 11-Cat + maxMoves=0 + NA,
     `303030` ilSlots=0, `222222` One Win + Weekly Lock + Continuous, `111111` Pre-Draft,
     `666666` 404 private error): capability gating negative assertions & zero D-League leaks.
"""
from __future__ import annotations

import functools
import http.server
import json as _json
import re
import socketserver
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"

TABS = [
    ("today", "今日戰情"),
    ("league", "戰績與對戰"),
    ("market", "市場與陣容"),
    ("analytics", "策略分析室"),
    ("keepers", "聯盟檔案"),
]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def main() -> None:
    handler = functools.partial(QuietHandler, directory=str(DOCS_DIR))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()

    page_errors: list[str] = []
    console_errors: list[str] = []
    content_errors: list[str] = []
    expect_422 = {"on": False}
    track_default_reqs = {"on": True, "leaked": []}

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1440, "height": 900})
            page = context.new_page()
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                and "fonts.googleapis.com" not in msg.text
                and "fonts.googleapis.com" not in str(msg.location)
                and not (expect_422["on"] and ("422" in msg.text or "404" in msg.text))
                else None,
            )

            def on_request(req) -> None:
                if track_default_reqs["on"]:
                    url_low = req.url.lower()
                    if "league-data.json" in url_low or "league-data.js" in url_low:
                        track_default_reqs["leaked"].append(req.url)

            page.on("request", on_request)

            def check_view(label: str) -> None:
                body_txt = page.inner_text("#appRoot")
                if len(body_txt.strip()) < 60:
                    content_errors.append(f"[{label}] rendered text too short ({len(body_txt)})")
                for bad_tok in ("載入資料失敗", "ReferenceError", "TypeError", "undefined"):
                    if bad_tok in body_txt:
                        content_errors.append(f"[{label}] contains broken token '{bad_tok}'")
                if re.search(r"\bNaN\b", body_txt):
                    content_errors.append(f"[{label}] contains standalone NaN")
                print(f"  [OK] {label} (chars={len(body_txt)})")

            def assert_no_dleague_leak(label: str, text: str) -> None:
                for tok in ("1116", "D-League", "D-LEAGUE", "回到 D-League", "/nba/nba/settings", "/nba/nba/"):
                    if tok in text:
                        content_errors.append(f"[{label}] leaked forbidden token '{tok}'")

            # =========================================================
            # PHASE 1: Default `/` (BasketHub Universal NBA Mode)
            # =========================================================
            default_url = f"http://127.0.0.1:{port}/index.html"
            page.goto(default_url, wait_until="domcontentloaded", timeout=25000)
            page.wait_for_selector("#appRoot section, #appRoot table", timeout=15000)
            page.wait_for_timeout(900)
            track_default_reqs["on"] = False

            if track_default_reqs["leaked"]:
                content_errors.append(
                    f"[default:network] unexpectedly loaded D-League data: {track_default_reqs['leaked']}"
                )
            else:
                print("  [OK] default:zero_league_data_preload")

            if page.inner_text("#brandLeagueTitle").strip() != "BASKETHUB":
                content_errors.append(
                    f"[default:brand] expected BASKETHUB, got '{page.inner_text('#brandLeagueTitle').strip()}'"
                )
            if "匯入聯盟" not in page.inner_text('#mainTabs button[data-tab="league"]'):
                content_errors.append("[default:nav] league tab should contain '匯入聯盟'")
            if "使用指南" not in page.inner_text('#mainTabs button[data-tab="keepers"]'):
                content_errors.append("[default:nav] keepers tab should contain '使用指南'")

            # Zero #1116 / D-League leaks on default root, footer, modals, and keepers guide
            assert_no_dleague_leak("default:appRoot", page.inner_text("#appRoot"))
            assert_no_dleague_leak("default:footer", page.inner_text("#footerLeagueLine"))
            page.click("#openLeagueModalBtn")
            page.wait_for_timeout(160)
            assert_no_dleague_leak("default:leagueModal", page.inner_text("#leagueModal"))
            page.click("#closeLeagueModalBtn")
            page.wait_for_timeout(100)
            page.click("#openGlossaryBtn")
            page.wait_for_timeout(160)
            assert_no_dleague_leak("default:glossaryModal", page.inner_text("#glossaryModal"))
            page.click("#closeGlossaryModalBtn")
            page.wait_for_timeout(100)

            page.click('#mainTabs button[data-tab="keepers"]')
            page.wait_for_timeout(180)
            assert_no_dleague_leak("default:keepers_guide", page.inner_text("#appRoot"))
            check_view("default:keepers_guide")

            # Market has NO tx subtab in Universal mode
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(180)
            if page.locator('#marketSubSwitch button[data-msub="tx"]').count() != 0:
                content_errors.append("[default:market] tx subtab should be hidden in Universal mode")

            # 0-player Analytics: only zscore & trade
            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(180)
            amodes_0 = page.eval_on_selector_all(
                "#analyticsModeSwitch button[data-amode]",
                "els => els.map(e => e.dataset.amode)",
            )
            if set(amodes_0) != {"zscore", "trade"}:
                content_errors.append(f"[default:analytics:0players] expected ['zscore','trade'], got {amodes_0}")
            else:
                print("  [OK] default:analytics_0players_gated")

            # 0-player Today Action: custom-roster onboarding card
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(160)
            act_btn0 = page.locator('#todaySubSwitch button[data-tsub="action"]')
            if act_btn0.count() > 0:
                act_btn0.click()
                page.wait_for_timeout(180)
                if page.locator("#todayStartSitSec [data-open-custom-roster]").count() == 0:
                    content_errors.append("[default:today:action:0players] missing custom-roster onboarding card")
                else:
                    print("  [OK] default:today_action_0players_onboarding")

            # Save 3 custom players -> unlock stream, Start/Sit, and waiver simulator
            page.click("#openCustomRosterBtn")
            page.wait_for_timeout(160)
            page.fill("#customRosterTextarea", "Nikola Jokic\nStephen Curry\nChet Holmgren")
            page.wait_for_timeout(120)
            page.click("#saveCustomRosterBtn")
            page.wait_for_timeout(250)
            saved_raw = page.evaluate("localStorage.getItem('baskethub_custom_roster_v1') || '[]'")
            banner_txt = page.inner_text("#externalLeagueBanner")
            if "3 人" not in banner_txt or ("Nikola Jokić" not in saved_raw and "Nikola Jokic" not in saved_raw) or "Stephen Curry" not in saved_raw or "Chet Holmgren" not in saved_raw:
                content_errors.append(f"[universalNba:custom_roster] failed save banner='{banner_txt[:80]}' storage='{saved_raw}'")

            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(160)
            if page.locator('#todaySubSwitch button[data-tsub="action"]').count() > 0:
                page.click('#todaySubSwitch button[data-tsub="action"]')
                page.wait_for_timeout(180)
                if page.locator("#todayStartSitSec").count() == 0 or page.locator("#todayStartSitSec [data-open-custom-roster]").count() != 0:
                    content_errors.append("[universalNba:custom_roster:today] Start/Sit did not unlock after saving 3 players")
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(180)
            if page.locator('#marketSubSwitch button[data-msub="radar"]').count() > 0:
                page.click('#marketSubSwitch button[data-msub="radar"]')
                page.wait_for_timeout(180)
                if page.locator("#waiverSimDetails").count() == 0:
                    content_errors.append("[universalNba:custom_roster:radar] #waiverSimDetails did not unlock")
            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(180)
            if page.locator('#analyticsModeSwitch button[data-amode="stream"]').count() == 0:
                content_errors.append("[universalNba:custom_roster:analytics] stream subtab did not unlock")
            for utab in ("today", "league", "market", "analytics", "keepers"):
                page.click(f'#mainTabs button[data-tab="{utab}"]')
                page.wait_for_timeout(160)
                assert_no_dleague_leak(f"universalNba:{utab}", page.inner_text("#appRoot"))
                check_view(f"universalNba:{utab}")

            page.set_viewport_size({"width": 390, "height": 844})
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(180)
            u_sw = page.evaluate("document.documentElement.scrollWidth")
            if u_sw > 391:
                content_errors.append(f"[universalNba:mobile:390x844] horizontal overflow scrollWidth={u_sw}")
            page.set_viewport_size({"width": 1440, "height": 900})
            print("  [OK] universalNba:baskethub_custom_roster_unlocked")

            # Free player/trade comparator + URL hash (#cmp=) share/restore
            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(160)
            page.click('#analyticsModeSwitch button[data-amode="trade"]')
            page.wait_for_timeout(200)
            if page.locator("#freeCmpSearchA").count() == 0 or page.locator("#freeCmpSearchB").count() == 0:
                content_errors.append("[universalNba:free_compare] missing #freeCmpSearchA or #freeCmpSearchB")
            else:
                page.fill("#freeCmpSearchA", "Nikola Jokic")
                page.wait_for_timeout(150)
                page.locator("#freeCmpDropA [data-fcmp-add]").first.click()
                page.wait_for_timeout(180)
                page.fill("#freeCmpSearchB", "Stephen Curry")
                page.wait_for_timeout(150)
                page.locator("#freeCmpDropB [data-fcmp-add]").first.click()
                page.wait_for_timeout(220)
                verdict_txt = page.inner_text("#appRoot")
                if "一句話判讀" not in verdict_txt or "NaN" in verdict_txt:
                    content_errors.append("[universalNba:free_compare] verdict banner missing or contains NaN")
                page.click("#copyCompareShareBtn")
                page.wait_for_timeout(160)
                saved_hash = page.evaluate("window.location.hash || ''")
                if not saved_hash.startswith("#cmp=a:") or "|b:" not in saved_hash:
                    content_errors.append(f"[universalNba:free_compare] unexpected share hash='{saved_hash}'")
                else:
                    page.goto(f"http://127.0.0.1:{port}/index.html?league=nba{saved_hash}", wait_until="domcontentloaded")
                    page.wait_for_timeout(600)
                    restored_txt = page.inner_text("#appRoot")
                    if (
                        ("Jokić" not in restored_txt and "Jokic" not in restored_txt)
                        or "Stephen Curry" not in restored_txt
                        or "一句話判讀" not in restored_txt
                    ):
                        content_errors.append("[universalNba:free_compare] hash restore did not show both players and verdict")
                page.set_viewport_size({"width": 390, "height": 844})
                page.wait_for_timeout(180)
                fc_sw = page.evaluate("document.documentElement.scrollWidth")
                if fc_sw > 391:
                    content_errors.append(f"[universalNba:free_compare:mobile:390x844] horizontal overflow scrollWidth={fc_sw}")
                page.set_viewport_size({"width": 1440, "height": 900})
                print("  [OK] universalNba:free_compare_url_share")

            # =========================================================
            # PHASE 2: Explicit `?league=1116` (Full D-League Regression)
            # =========================================================
            dleague_url = f"http://127.0.0.1:{port}/index.html?league=1116"
            page.goto(dleague_url, wait_until="domcontentloaded", timeout=25000)
            page.wait_for_selector("#appRoot section, #appRoot table", timeout=15000)
            page.wait_for_timeout(900)

            if page.inner_text("#brandLeagueTitle").strip() != "D-LEAGUE":
                content_errors.append(
                    f"[dleague:1116] expected brand title D-LEAGUE, got '{page.inner_text('#brandLeagueTitle').strip()}'"
                )
            recent_raw = page.evaluate("localStorage.getItem('dleague_recent_leagues_v1') || '[]'")
            if '"1116"' in recent_raw or "'1116'" in recent_raw:
                content_errors.append(f"[dleague:recentLeagues] 1116 must NOT be saved to recentLeagues: {recent_raw}")
            else:
                print("  [OK] dleague:recent_leagues_excludes_1116")

            init_txt = page.inner_text("#appRoot")
            if "全部動態 (0)" in init_txt or "目前篩選條件下沒有對應的 NBA 球員動態" in init_txt:
                content_errors.append("[today:hydration] homepage news stayed empty after progressive load")
            else:
                print(f"  [OK] today:auto_hydration (chars={len(init_txt)})")

            # Global 744-player search dropdown
            page.fill("#globalPlayerSearch", "Curry")
            page.wait_for_timeout(450)
            gs_txt = page.inner_text("#globalSearchDropdown")
            if "Stephen Curry" not in gs_txt:
                content_errors.append("[globalSearch] failed to match Stephen Curry")
            else:
                print(f"  [OK] globalSearch (chars={len(gs_txt)})")
            page.fill("#globalPlayerSearch", "")
            page.wait_for_timeout(120)

            # Weekly PNG Report Card generator modal
            rc_btn = page.locator("#openReportCardBtn")
            if rc_btn.count() > 0:
                rc_btn.click()
                page.wait_for_timeout(300)
                rc_img = page.locator('#reportCardModal img[src^="data:image/png"]')
                if rc_img.count() == 0:
                    content_errors.append("[reportCardModal] failed to render PNG data URL")
                else:
                    print("  [OK] reportCardModal (PNG generated)")
                page.click("#closeReportCardBtn")
                page.wait_for_timeout(120)

            # Local-only focus team selector switching & reset to neutral
            page.select_option("#globalTeamFocus", index=1)
            page.wait_for_timeout(200)
            check_view("focusTeam:selected")
            page.select_option("#globalTeamFocus", "ALL")
            page.wait_for_timeout(180)
            check_view("focusTeam:reset_ALL")

            for tab_id, tab_name in TABS:
                page.click(f'#mainTabs button[data-tab="{tab_id}"]')
                page.wait_for_timeout(250)
                check_view(f"tab:{tab_id} ({tab_name})")

                if tab_id == "today":
                    dot = page.locator("[data-hover-player]").first
                    if dot.count() > 0:
                        dot.click()
                        page.wait_for_timeout(150)
                        pop_txt = page.inner_text("#playerPopover")
                        if len(pop_txt.strip()) < 10:
                            content_errors.append("[playerPopover] failed to render")
                        else:
                            print(f"  [OK] playerPopover (chars={len(pop_txt)})")
                        page.keyboard.press("Escape")
                    for tsub in ("action", "recap", "brief"):
                        tb = page.locator(f'#todaySubSwitch button[data-tsub="{tsub}"]')
                        if tb.count() == 0:
                            content_errors.append(f"[today:{tsub}] missing subtab button")
                        else:
                            tb.click()
                            page.wait_for_timeout(160)
                            check_view(f"today:{tsub}")
                            if tsub == "action":
                                nmu_jump = page.locator("[data-open-nmu]").first
                                if nmu_jump.count() > 0:
                                    nmu_jump.click()
                                    page.wait_for_timeout(200)
                                    check_view("today:jump_nmu")
                                    page.click('#mainTabs button[data-tab="today"]')
                                    page.wait_for_timeout(150)
                elif tab_id == "league":
                    for sub in ("trends", "matchups", "standings"):
                        btn = page.locator(f'#leagueSubSwitch button[data-lsub="{sub}"]')
                        if btn.count() > 0:
                            btn.click()
                            page.wait_for_timeout(200)
                            check_view(f"league:{sub}")
                            if sub == "matchups":
                                proj_btn = page.locator('#matchupViewSwitch button[data-mview="projected"]')
                                if proj_btn.count() > 0:
                                    proj_btn.click()
                                    page.wait_for_timeout(200)
                                    check_view("league:matchups:projected")
                                    if "預估週日 9-Cat" not in page.inner_text("#appRoot"):
                                        content_errors.append("[league:matchups:projected] missing projected label")
                elif tab_id == "market":
                    if page.locator("#waiverSubTabSwitch").count() != 0:
                        content_errors.append("[market] legacy double-layer waiverSubTabSwitch should be removed")
                    for sub in ("form", "trends", "tx", "schedule", "radar"):
                        btn = page.locator(f'#marketSubSwitch button[data-msub="{sub}"]')
                        if btn.count() > 0:
                            btn.click()
                            page.wait_for_timeout(200)
                            check_view(f"market:waivers:{sub}")
                            if sub == "radar":
                                sim_loc = page.locator("#waiverSimDetails")
                                if sim_loc.count() == 0:
                                    content_errors.append("[market:waivers:radar] missing #waiverSimDetails")
                                else:
                                    init_open = page.eval_on_selector("#waiverSimDetails", "el => Boolean(el && el.open)")
                                    page.click("#waiverSimDetails > summary")
                                    page.wait_for_timeout(120)
                                    after_collapse = page.eval_on_selector("#waiverSimDetails", "el => Boolean(el && el.open)")
                                    tpm_chip = page.locator('#waiverPresetChips button[data-wpreset="tpm"]')
                                    if tpm_chip.count() > 0:
                                        tpm_chip.click()
                                        page.wait_for_timeout(150)
                                    after_rerender = page.eval_on_selector("#waiverSimDetails", "el => Boolean(el && el.open)")
                                    all_chip = page.locator('#waiverPresetChips button[data-wpreset="all"]')
                                    if all_chip.count() > 0:
                                        all_chip.click()
                                        page.wait_for_timeout(120)
                                    sim_add_btn = page.locator("[data-sim-add]").first
                                    after_sim_add = True
                                    if sim_add_btn.count() > 0:
                                        sim_add_btn.click()
                                        page.wait_for_timeout(150)
                                        after_sim_add = page.eval_on_selector("#waiverSimDetails", "el => Boolean(el && el.open)")
                                    if not init_open or after_collapse or after_rerender or not after_sim_add:
                                        content_errors.append(
                                            f"[market:waivers:radar:sim_collapse_persist] init={init_open} collapse={after_collapse} rerender={after_rerender} sim_add={after_sim_add}"
                                        )
                                    else:
                                        print("  [OK] market:waivers:radar:sim_collapse_persist")
                            if sub == "form":
                                fwin = page.locator('#formWindowSwitch button[data-fwin="l14"]')
                                if fwin.count() > 0:
                                    fwin.click()
                                    page.wait_for_timeout(150)
                                    check_view("market:waivers:form:l14")
                                for fb in ("hotRisers", "mpgRisers", "nmu"):
                                    fbrd = page.locator(f'#formBoardSwitch button[data-fboard="{fb}"]')
                                    if fbrd.count() > 0:
                                        fbrd.click()
                                        page.wait_for_timeout(150)
                                        check_view(f"market:waivers:form:{fb}")
                    r_btn = page.locator('#marketSubSwitch button[data-msub="rosters"]')
                    if r_btn.count() > 0:
                        r_btn.click()
                        page.wait_for_timeout(200)
                        for rsub in ("league", "allnba", "buylow", "team"):
                            rb = page.locator(f'#rosterViewSwitch button[data-rview="{rsub}"]')
                            if rb.count() > 0:
                                rb.click()
                                page.wait_for_timeout(200)
                                check_view(f"market:rosters:{rsub}")
                                if rsub == "buylow":
                                    cbtn = page.locator("[data-career-id]").first
                                    if cbtn.count() > 0:
                                        cbtn.click()
                                        page.wait_for_timeout(200)
                                        modal_txt = page.inner_text("#careerModal")
                                        if "NBA 生涯歷季" not in modal_txt or re.search(r"\bNaN\b", modal_txt):
                                            content_errors.append("[careerModal] failed to render cleanly")
                                        else:
                                            print(f"  [OK] careerModal (chars={len(modal_txt)})")
                                        page.click("#closeCareerModalBtn")
                                        page.wait_for_timeout(100)
                elif tab_id == "analytics":
                    for sub in ("h2h", "heatmap", "zscore", "trade", "stream", "profile"):
                        btn = page.locator(f'#analyticsModeSwitch button[data-amode="{sub}"]')
                        if btn.count() > 0:
                            btn.click()
                            page.wait_for_timeout(200)
                            check_view(f"analytics:{sub}")
                            if sub == "stream":
                                mv_btn = page.locator('#streamMovesSwitch button[data-smoves="2"]')
                                if mv_btn.count() > 0:
                                    mv_btn.click()
                                    page.wait_for_timeout(150)
                                    check_view("analytics:stream:moves_2")
                                wk_btn = page.locator('#streamWeekSwitch button[data-sweek="next"]')
                                if wk_btn.count() > 0:
                                    wk_btn.click()
                                    page.wait_for_timeout(150)
                                    check_view("analytics:stream:next_week")
                                    cur_btn = page.locator('#streamWeekSwitch button[data-sweek="current"]')
                                    if cur_btn.count() > 0:
                                        cur_btn.click()
                                        page.wait_for_timeout(100)
                                cat_btn = page.locator('[data-stream-cat="tpm"]')
                                if cat_btn.count() > 0:
                                    cat_btn.click()
                                    page.wait_for_timeout(150)
                                    if "目標比項：3PTM" not in page.inner_text("#appRoot"):
                                        content_errors.append("[analytics:stream:custom_cat] failed to apply 3PTM filter")
                                    else:
                                        print("  [OK] analytics:stream:custom_cat_tpm")
                                j_btn = page.locator("[data-jump-fa]").first
                                if j_btn.count() > 0:
                                    j_btn.click()
                                    page.wait_for_timeout(180)
                                    if page.locator("#waiverAddSelect").count() == 0:
                                        content_errors.append("[analytics:stream:jump_fa] failed to open waiver simulator")
                                    else:
                                        print("  [OK] analytics:stream:jump_fa_waiver")
                                    page.click('#mainTabs button[data-tab="analytics"]')
                                    page.wait_for_timeout(150)
                                    page.click('#analyticsModeSwitch button[data-amode="stream"]')
                                    page.wait_for_timeout(150)
                            if sub == "zscore":
                                punt_chk = page.locator('[data-zcheck-cat="ftPct"]')
                                if punt_chk.count() > 0:
                                    punt_chk.uncheck()
                                    page.wait_for_timeout(150)
                                    check_view("analytics:zscore:punt_ftPct")
                                w_to = page.locator('[data-zweight-cat="to"]')
                                if w_to.count() > 0:
                                    w_to.select_option("0.5")
                                    page.wait_for_timeout(150)
                                    check_view("analytics:zscore:weight_to")
                                z_show = page.locator('#zShowModeSwitch button[data-zshow="z"]')
                                if z_show.count() > 0:
                                    z_show.click()
                                    page.wait_for_timeout(150)
                                    check_view("analytics:zscore:show_z")
                                pos_sel = page.locator("#zPosSelect")
                                if pos_sel.count() > 0:
                                    pos_sel.select_option("PG")
                                    page.wait_for_timeout(150)
                                    check_view("analytics:zscore:pos_PG")
                                    pos_sel.select_option("ALL")
                                m1_btn = page.locator('#zModelSwitch button[data-zmodel="minus1"]')
                                if m1_btn.count() > 0:
                                    m1_btn.click()
                                    page.wait_for_timeout(150)
                                    check_view("analytics:zscore:minus1")
                                l7_btn = page.locator('#zWindowSwitch button[data-zwin="l7"]')
                                if l7_btn.count() > 0:
                                    l7_btn.click()
                                    page.wait_for_timeout(150)
                                    check_view("analytics:zscore:l7")
                            elif sub == "trade":
                                tf_btn = page.locator("[data-apply-trade-match]").first
                                if tf_btn.count() > 0:
                                    tf_btn.click()
                                    page.wait_for_timeout(180)
                                    check_view("analytics:trade:trade_finder_apply")
                                chk_a = page.locator('input[data-trade-side="A"]').first
                                chk_b = page.locator('input[data-trade-side="B"]').first
                                if chk_a.count() > 0 and chk_b.count() > 0:
                                    chk_a.check()
                                    page.wait_for_timeout(120)
                                    chk_b.check()
                                    page.wait_for_timeout(180)
                                    verdict_el = page.locator(".verdict-banner").first
                                    if verdict_el.count() == 0 or "一句話判讀" not in verdict_el.inner_text():
                                        content_errors.append("[analytics:trade] verdict banner failed to render")
                                    else:
                                        check_view("analytics:trade:verdict")
                                    tpunt = page.locator('[data-tpunt-cat="to"]')
                                    if tpunt.count() > 0:
                                        tpunt.click()
                                        page.wait_for_timeout(150)
                                        check_view("analytics:trade:punt_to")

                elif tab_id == "keepers":
                    for ksub in ("draft", "keepers", "hof", "glossary", "rules"):
                        kb = page.locator(f'#keepersSubSwitch button[data-ksub="{ksub}"]')
                        if kb.count() == 0:
                            content_errors.append(f"[keepers:{ksub}] missing subtab button")
                        else:
                            kb.click()
                            page.wait_for_timeout(160)
                            check_view(f"keepers:{ksub}")
                            if ksub == "draft":
                                if "選秀結果與評比" not in page.inner_text("#appRoot"):
                                    content_errors.append("[keepers:draft] missing 選秀結果與評比 heading")
                                page.click('#draftViewSwitch button[data-dview="team"]')
                                page.wait_for_timeout(140)
                                page.click('#draftViewSwitch button[data-dview="steals"]')
                                page.wait_for_timeout(140)
                                page.set_viewport_size({"width": 390, "height": 844})
                                page.wait_for_timeout(160)
                                d_sw = page.evaluate("document.documentElement.scrollWidth")
                                if d_sw > 391:
                                    content_errors.append(f"[keepers:draft:mobile:390x844] overflow scrollWidth={d_sw}")
                                page.set_viewport_size({"width": 1440, "height": 900})
                                print("  [OK] keepers:draft_views_and_mobile")

            # Phase B live D-League data assertions
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(160)
            if page.locator('#todaySubSwitch button[data-tsub="action"]').count() > 0:
                page.click('#todaySubSwitch button[data-tsub="action"]')
                page.wait_for_timeout(180)
                if page.locator("#todayLineupAlertsSec").count() == 0:
                    content_errors.append("[phaseB:today] missing #todayLineupAlertsSec")
                else:
                    print("  [OK] phaseB:today_lineup_alerts")
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(160)
            page.click('#marketSubSwitch button[data-msub="tx"]')
            page.wait_for_timeout(180)
            if page.locator("#statCorrectionsPanel").count() == 0:
                content_errors.append("[phaseB:market:tx] missing #statCorrectionsPanel")
            else:
                print("  [OK] phaseB:stat_corrections_panel")
            page.click('#marketSubSwitch button[data-msub="rosters"]')
            page.wait_for_timeout(180)
            if "🔒" not in page.inner_text("#appRoot"):
                content_errors.append("[phaseB:market:rosters] missing 🔒 Can't Cut badge")
            else:
                print("  [OK] phaseB:cant_cut_badge")

            # Phase 1 Live/Projected/Official Standings & Phase 2 Yahoo hidden endpoints
            page.click('#mainTabs button[data-tab="league"]')
            page.wait_for_timeout(200)
            if page.locator('#standingsModeSwitch button[data-stmode="live"].active').count() == 0:
                content_errors.append("[liveStandings] default mode is not live")
            else:
                st_live_txt = page.inner_text("#appRoot")
                if "即時動態戰績榜" not in st_live_txt or "+-" in st_live_txt or "NaN" in st_live_txt:
                    content_errors.append("[liveStandings] live heading or formatting error")
                page.set_viewport_size({"width": 390, "height": 844})
                page.wait_for_timeout(120)
                sw_st = page.evaluate("document.documentElement.scrollWidth")
                if sw_st > 391:
                    content_errors.append(f"[mobile:league:live:390x844] overflow scrollWidth={sw_st}")
                page.set_viewport_size({"width": 1440, "height": 900})
                page.click('#standingsModeSwitch button[data-stmode="projected"]')
                page.wait_for_timeout(180)
                if "週日預估戰績榜" not in page.inner_text("#appRoot"):
                    content_errors.append("[liveStandings] projected switch failed")
                page.click('#standingsModeSwitch button[data-stmode="official"]')
                page.wait_for_timeout(160)
                if "官方戰績龍頭" not in page.inner_text("#appRoot"):
                    content_errors.append("[liveStandings] official switch failed")
                page.click('#standingsModeSwitch button[data-stmode="live"]')
                page.wait_for_timeout(120)
                print("  [OK] liveStandings:default_live_and_switches")

            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(160)
            page.click('#todaySubSwitch button[data-tsub="brief"]')
            page.wait_for_timeout(160)
            if page.locator("[data-focus-pick]").count() > 0:
                page.locator("[data-focus-pick]").first.click()
                page.wait_for_timeout(180)
            if page.locator("#heroLiveRankPill").count() == 0:
                content_errors.append("[liveStandings:hero_pill] missing #heroLiveRankPill")
            else:
                pill_txt = page.inner_text("#heroLiveRankPill")
                if "即時 #" not in pill_txt or "+-" in pill_txt:
                    content_errors.append(f"[liveStandings:hero_pill] bad text: {pill_txt}")
                else:
                    print("  [OK] liveStandings:hero_pill")
            if page.locator('#todayHeroSec button[data-focus-pick="ALL"]').count() > 0:
                page.click('#todayHeroSec button[data-focus-pick="ALL"]')
                page.wait_for_timeout(120)

            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(180)
            page.click('#marketSubSwitch button[data-msub="radar"]')
            page.wait_for_timeout(180)
            if page.locator("#waiverWireBanner").count() == 0:
                content_errors.append("[phase2:radar] missing #waiverWireBanner")
            page.click('#marketSubSwitch button[data-msub="trends"]')
            page.wait_for_timeout(180)
            if page.locator("#yahooResearchTrendsSec").count() == 0:
                content_errors.append("[phase2:trends] missing #yahooResearchTrendsSec")
            else:
                print("  [OK] phase2:waiver_wire_and_research")

            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(180)
            page.click('#analyticsModeSwitch button[data-amode="trade"]')
            page.wait_for_timeout(200)
            if page.locator("#tradingBlockBanner").count() == 0 or page.locator("#tradeMarketCompsPanel").count() == 0:
                content_errors.append("[phase2:trade] missing #tradingBlockBanner or #tradeMarketCompsPanel")
            else:
                print("  [OK] phase2:trade_block_and_market_comps")

            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(160)
            page.click('#marketSubSwitch button[data-msub="rosters"]')
            page.wait_for_timeout(200)
            if "ROS #" not in page.inner_text("#appRoot"):
                content_errors.append("[phase2:rosters] missing ROS # badge")
            else:
                print("  [OK] phase2:ros_badge")
            page.click('#teamLogViewSwitch button[data-tpanel="teamlog"]')
            page.wait_for_timeout(450)
            tl_rows = page.locator("#teamLogPanel tbody tr").count()
            if tl_rows < 10:
                content_errors.append(f"[phase2:teamlog] expected >=10 rows, got {tl_rows}")
            else:
                print(f"  [OK] phase2:teamlog_lazy_load (rows={tl_rows})")
            page.click('#teamLogViewSwitch button[data-tpanel="current"]')
            page.wait_for_timeout(120)

            # D-League Mobile viewport smoke check (390x844 iPhone)
            page.set_viewport_size({"width": 390, "height": 844})
            for mtab in ("today", "market", "keepers"):
                page.click(f'#mainTabs button[data-tab="{mtab}"]')
                page.wait_for_timeout(200)
                sw = page.evaluate("document.documentElement.scrollWidth")
                if sw > 391:
                    content_errors.append(f"[mobile:{mtab}:390x844] horizontal overflow scrollWidth={sw}")
                check_view(f"mobile:{mtab}:390x844")
            page.set_viewport_size({"width": 1440, "height": 900})

            # Phase II Sprint 2A: Per-36 toggle & 30-team DvP Matrix (on D-League 1116)
            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(200)
            page.click('#analyticsModeSwitch button[data-amode="zscore"]')
            page.wait_for_timeout(200)
            if page.locator('#zShowModeSwitch button[data-zshow="per36"]').count() == 0:
                content_errors.append("[sprint2a:zscore] missing Per-36 toggle button")
            else:
                page.click('#zShowModeSwitch button[data-zshow="per36"]')
                page.wait_for_timeout(180)
                if "NaN" in page.inner_text("#appRoot"):
                    content_errors.append("[sprint2a:zscore:per36] NaN rendered in Per-36 table")
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(200)
            page.click('#marketSubSwitch button[data-msub="schedule"]')
            page.wait_for_timeout(220)
            if page.locator("#dvpMatrixPanel").count() == 0 or page.locator("#dvpMatrixPanel tbody tr").count() != 30:
                content_errors.append("[sprint2a:dvp] missing #dvpMatrixPanel or != 30 rows")
            else:
                page.click('#dvpPosSwitch button[data-dvp-pos="C"]')
                page.wait_for_timeout(140)
                page.set_viewport_size({"width": 390, "height": 844})
                page.wait_for_timeout(160)
                dvp_sw = page.evaluate("document.documentElement.scrollWidth")
                if dvp_sw > 391:
                    content_errors.append(f"[sprint2a:dvp:mobile:390x844] horizontal overflow scrollWidth={dvp_sw}")
                page.set_viewport_size({"width": 1440, "height": 900})
                print("  [OK] sprint2a:per36_and_dvp_matrix")

            # Phase II Sprint 2B: Today Hub Start/Sit & Projected Starting Lineups
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(200)
            action_btn = page.locator('#todaySubSwitch button[data-tsub="action"]')
            if action_btn.count() > 0:
                action_btn.click()
                page.wait_for_timeout(220)
                if page.locator("#todayStartSitSec").count() == 0:
                    content_errors.append("[sprint2b:today] missing #todayStartSitSec")
                if "NaN" in page.inner_text("#todayStartSitSec"):
                    content_errors.append("[sprint2b:today] NaN inside #todayStartSitSec")
                if page.locator("#projLineupsDetails").count() > 0:
                    page.click("#projLineupsDetails > summary")
                    page.wait_for_timeout(150)
                    if "NaN" in page.inner_text("#projLineupsDetails"):
                        content_errors.append("[sprint2b:lineups] NaN inside #projLineupsDetails")
                page.set_viewport_size({"width": 390, "height": 844})
                page.wait_for_timeout(160)
                ss_sw = page.evaluate("document.documentElement.scrollWidth")
                if ss_sw > 391:
                    content_errors.append(f"[sprint2b:mobile:390x844] horizontal overflow scrollWidth={ss_sw}")
                page.set_viewport_size({"width": 1440, "height": 900})
                print("  [OK] sprint2b:start_sit_and_projected_lineups")

            # =========================================================
            # PHASE 3: External Mocked Matrix (All Modes + Edge Cases)
            # =========================================================
            mock_teams = []
            sample_names = [
                ("Nikola Jokic", "DEN", "C", "6001"),
                ("Stephen Curry", "GSW", "PG", "6002"),
                ("Chet Holmgren", "OKC", "PF,C", "6003"),
                ("Shai Gilgeous-Alexander", "OKC", "PG", "6004"),
                ("Giannis Antetokounmpo", "MIL", "PF,C", "6005"),
                ("Luka Doncic", "LAL", "PG,SG", "6006"),
                ("Jayson Tatum", "BOS", "SF,PF", "6007"),
                ("Victor Wembanyama", "SAS", "C", "6008"),
                ("Anthony Davis", "DAL", "PF,C", "6009"),
                ("Devin Booker", "PHX", "PG,SG", "6010"),
            ]
            for idx in range(10):
                tid = idx + 1
                p_name, p_team, p_pos, p_yid = sample_names[idx]
                mock_teams.append({
                    "id": tid,
                    "rank": tid,
                    "name": f"Test Squad {tid}",
                    "wins": 50 - idx * 3,
                    "losses": 20 + idx * 3,
                    "ties": 2,
                    "pct": round((50 - idx * 3 + 1) / 72, 3),
                    "gb": float(idx * 3),
                    "lastWeek": "5-3-0",
                    "waiver": 10 - idx,
                    "moves": 8 + idx,
                    "logo": "",
                    "yahooTeamUrl": f"https://basketball.fantasysports.yahoo.com/nba/999999/{tid}",
                    "stats": {
                        "fgPct": round(0.50 - idx * 0.004, 3),
                        "ftPct": round(0.82 - idx * 0.005, 3),
                        "tpm": 150 - idx * 5,
                        "pts": 1800 - idx * 60,
                        "reb": 620 - idx * 20,
                        "ast": 410 - idx * 15,
                        "st": 110 - idx * 4,
                        "blk": 75 - idx * 3,
                        "fgm": 650 - idx * 20,
                        "fga": 1300 - idx * 30,
                        "ftm": 320 - idx * 10,
                        "fta": 400 - idx * 12,
                    },
                    "catRecords": {
                        "fgPct": "6-2-0", "ftPct": "5-3-0", "tpm": "5-3-0", "pts": "6-2-0",
                        "reb": "4-4-0", "ast": "5-3-0", "st": "4-4-0", "blk": "5-3-0",
                    },
                    "keepers": [],
                    "weeklyHistory": [],
                    "recent3": {"record": "5-3-0", "pct": 0.625},
                    "scheduleLuck": {
                        "allPlayPct": round(0.85 - idx * 0.07, 3),
                        "truePowerRank": tid,
                        "actualWins": float(51 - idx * 3),
                        "expectedWins": round((0.85 - idx * 0.07) * 72, 1),
                        "luckDelta": 0.5,
                        "isSeasonApprox": True,
                    },
                    "roster": [
                        {
                            "slot": "IL+" if idx == 0 else "PG",
                            "player": p_name,
                            "yahooId": p_yid,
                            "nbaTeam": p_team,
                            "positions": p_pos,
                            "status": "Q" if idx == 0 else None,
                            "isKeeper": False,
                            "rank": idx + 1,
                            "preRank": idx + 2,
                            "pctRos": 98,
                            "avg": {
                                "fgm": 7.0, "fga": 14.0, "fgPct": 0.500,
                                "ftm": 4.0, "fta": 5.0, "ftPct": 0.800,
                                "tpm": 2.1, "pts": 20.1, "reb": 7.2, "ast": 5.4, "st": 1.2, "blk": 0.9, "to": 2.5,
                            },
                        }
                    ],
                })
            mock_payload = {
                "cached": False,
                "cacheAgeSec": 0,
                "ttlSec": 900,
                "data": {
                    "meta": {
                        "leagueName": "Hoops Mock 8-Cat",
                        "platform": "Yahoo Fantasy Basketball",
                        "season": "2026-27",
                        "leagueId": "999999",
                        "yahooUrl": "https://basketball.fantasysports.yahoo.com/nba/999999",
                        "currentWeek": 10,
                        "completedWeeks": 9,
                        "lastUpdated": "2026-12-25 22:00 (TST)",
                        "matchupsUpdatedAt": "2026-12-25 22:00 (TST)",
                        "statusNote": "Week 10 測試公開聯盟",
                        "isExternal": True,
                    },
                    "settings": {
                        "scoringType": "Head-to-Head - Categories (8-Cat)",
                        "numTeams": 10,
                        "categories": ["FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK"],
                        "rosterPositions": ["PG", "SG", "G", "SF", "PF", "F", "C", "Util", "Util", "BN", "BN", "IL", "IL+"],
                        "maxAcquisitionsPerWeek": 3,
                        "weeklyDeadline": "Daily - Tomorrow",
                        "waiverType": "FAAB",
                        "waiverTimeDays": 2,
                        "allowInjuredDirectToIl": True,
                        "tradeDeadline": "March 18, 2027",
                        "tradeReview": "Commissioner",
                        "allowDraftPickTrades": False,
                        "keeperEnabled": False,
                        "playoffTeams": 6,
                        "playoffWeeks": [20, 21, 22],
                        "playoffEndDate": "2027-04-04",
                        "playoffReseeding": True,
                        "playoffTiebreaker": "Higher seed wins",
                    },
                    "teams": mock_teams,
                    "week9Matchups": [
                        {
                            "week": 10, "teamAId": 1, "teamBId": 2, "scoreA": 5, "scoreB": 3, "ties": 0,
                            "gamesRemA": 0, "gamesRemB": 0,
                            "liveStatsA": mock_teams[0]["stats"], "liveStatsB": mock_teams[1]["stats"],
                            "matchupUrl": "https://basketball.fantasysports.yahoo.com/nba/999999/matchup?week=10&mid1=1&mid2=2",
                        }
                    ],
                    "transactions": [
                        {
                            "type": "add_drop",
                            "timestamp": "Dec 26, 2:15 pm",
                            "teamId": 1,
                            "teamName": "Mock Team 1",
                            "teams": [{"teamId": 1, "teamName": "Mock Team 1"}],
                            "moves": [
                                {"action": "add", "player": "Malik Monk", "yahooId": "7001", "nbaTeam": "SAC", "positions": "PG,SG", "status": "", "source": "From FA"},
                            ],
                        }
                    ],
                    "trades": [], "tradedPicks": [], "weeklyMatchups": [],
                    "leagueLore": None, "archivedSeasons": [], "multiYearKeepers": [],
                    "draftResults": {
                        "season": "2026-27",
                        "draftType": "Live Standard Draft",
                        "totalPicks": 2,
                        "picks": [
                            {"round": 1, "pickInRound": 1, "overallPick": 1, "player": "Nikola Jokic", "yahooId": "6001", "nbaTeam": "DEN", "positions": "C", "teamName": "Test Squad 1", "teamId": 1, "isKeeper": True},
                            {"round": 1, "pickInRound": 2, "overallPick": 2, "player": "Stephen Curry", "yahooId": "6002", "nbaTeam": "GSW", "positions": "PG", "teamName": "Test Squad 2", "teamId": 2, "isKeeper": False},
                        ],
                    },
                    "statCorrections": [
                        {"date": "Dec 23", "player": "Malik Monk", "yahooId": "7001", "nbaTeam": "SAC", "owner": "FA", "stat": "FGA", "change": "-1"},
                    ],
                    "startingLineupAlerts": [
                        {"teamId": 1, "teamName": "Test Squad 1", "outInStarter": [], "benchedActive": [{"player": "Nikola Jokic", "yahooId": "6001", "nbaTeam": "DEN", "status": None}]},
                    ],
                    "faPool": {
                        "updatedAt": "2026-12-25 22:00 (TST)", "source": "Mock", "count": 1,
                        "players": [{
                            "player": "Malik Monk", "yahooId": "7001", "nbaTeam": "SAC", "positions": "PG,SG",
                            "status": None, "availability": "FA", "rank": 98, "pctRos": 45,
                            "fgm": 5.2, "fga": 11.5, "fgPct": 0.452, "ftm": 2.1, "fta": 2.5, "ftPct": 0.840,
                            "tpm": 2.2, "pts": 14.7, "reb": 3.4, "ast": 5.1, "st": 0.9, "blk": 0.4, "to": 2.1,
                            "avg": {
                                "fgm": 5.2, "fga": 11.5, "fgPct": 0.452, "ftm": 2.1, "fta": 2.5, "ftPct": 0.840,
                                "tpm": 2.2, "pts": 14.7, "reb": 3.4, "ast": 5.1, "st": 0.9, "blk": 0.4, "to": 2.1,
                            },
                        }],
                    },
                },
            }
            mock_payload["ttlSec"] = 300
            mock_payload["isGameHours"] = True
            mock_payload["refreshCooldownSec"] = 0
            refresh_hits = []

            def handle_mock_999999(route):
                if "refresh=1" in route.request.url:
                    refresh_hits.append(route.request.url)
                route.fulfill(status=200, content_type="application/json", body=_json.dumps(mock_payload))

            page.route("**/api/league?id=999999*", handle_mock_999999)
            page.click("#openLeagueModalBtn")
            page.wait_for_timeout(180)
            lm_txt = page.inner_text("#leagueModal")
            assert_no_dleague_leak("multiLeague:leagueModal", lm_txt)
            if "Make League Publicly Viewable" not in lm_txt or page.locator("#copyCommishGuideBtn").count() == 0:
                content_errors.append("[leagueModal] missing public-league guidance text or copyCommishGuideBtn")
            else:
                page.click("#copyCommishGuideBtn")
                page.wait_for_timeout(80)
                print("  [OK] leagueModal:opened")
            page.fill("#leagueIdInput", "https://basketball.fantasysports.yahoo.com/nba/999999")
            page.click("#submitLeagueBtn")
            page.wait_for_selector("#externalLeagueBanner", timeout=8000)
            page.wait_for_timeout(200)
            assert_no_dleague_leak("multiLeague:999999:banner", page.inner_text("#externalLeagueBanner"))
            if page.inner_text("#brandLeagueTitle").strip() != "Hoops Mock 8-Cat":
                content_errors.append("[multiLeague] brand title did not update")
            if "10 隊 H2H 8-Cat" not in page.inner_text("#brandLeagueSub"):
                content_errors.append("[multiLeague] brand sub did not show 10 隊 H2H 8-Cat")
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(160)
            page.select_option("#globalTeamFocus", "1")
            page.wait_for_timeout(180)
            hero_txt = page.inner_text("#appRoot")
            assert_no_dleague_leak("multiLeague:999999:today", hero_txt)
            if "IL/IL+ 1/2" not in hero_txt:
                content_errors.append("[multiLeague:today] missing IL/IL+ 1/2 badge")
            if "MARS" in hero_txt or "新波瀬輔" in hero_txt:
                content_errors.append("[multiLeague:today] leaked D-League team name in news/injuries")
            check_view("multiLeague:today:8cat_ilplus")

            page.click('#mainTabs button[data-tab="league"]')
            page.wait_for_timeout(200)
            st_txt = page.inner_text("#appRoot")
            assert_no_dleague_leak("multiLeague:999999:standings", st_txt)
            if "剩餘" not in st_txt:
                content_errors.append("[multiLeague:standings] missing English deadline countdown")
            page.click('#leagueSubSwitch button[data-lsub="trends"]')
            page.wait_for_timeout(180)
            if "暫無逐週歷史排名軌跡圖" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:trends] missing bump chart fallback")
            check_view("multiLeague:standings:8cat")

            # Verify on-demand historical week fetch (/api/matchups) on external league
            hist_mock = {
                "cached": False,
                "week": 9,
                "matchups": [
                    {
                        "week": 9,
                        "teamAId": 1,
                        "teamBId": 2,
                        "scoreA": 6,
                        "scoreB": 2,
                        "ties": 0,
                        "statsA": mock_teams[0]["stats"],
                        "statsB": mock_teams[1]["stats"],
                        "matchupUrl": "https://basketball.fantasysports.yahoo.com/nba/999999/matchup?week=9&mid1=1&mid2=2",
                    }
                ],
            }
            page.route(
                "**/api/matchups?id=999999&week=9*",
                lambda route: route.fulfill(status=200, content_type="application/json", body=_json.dumps(hist_mock)),
            )
            page.click('#mainTabs button[data-tab="league"]')
            page.wait_for_timeout(180)
            page.click('#leagueSubSwitch button[data-lsub="matchups"]')
            page.wait_for_timeout(180)
            w9_btn = page.locator('.week-selector-bar button[data-mweek="9"]')
            if w9_btn.count() == 0:
                content_errors.append("[multiLeague:matchups] missing Week 9 historical chip")
            else:
                w9_btn.click()
                page.wait_for_timeout(250)
                w9_txt = page.inner_text("#appRoot")
                if "Week 9 完賽紀錄" not in w9_txt or "6 - 2" not in w9_txt:
                    content_errors.append("[multiLeague:matchups:week9] failed to render on-demand historical matchup")
                else:
                    print("  [OK] multiLeague:matchups:on_demand_week9")

            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(200)
            if page.locator("#waiverSubTabSwitch").count() != 0:
                content_errors.append("[multiLeague:market] legacy double-layer waiverSubTabSwitch should be removed")
            radar_btn = page.locator('#marketSubSwitch button[data-msub="radar"]')
            if radar_btn.count() > 0:
                radar_btn.click()
                page.wait_for_timeout(180)
                radar_txt = page.inner_text("#appRoot")
                assert_no_dleague_leak("multiLeague:999999:radar", radar_txt)
                if "FAB / FAAB" not in radar_txt or "2 天" not in radar_txt:
                    content_errors.append("[multiLeague:radar] missing FAB bidding guidance banner or waiverTimeDays")
                else:
                    print("  [OK] multiLeague:radar:fab_hint")
                ext_desk_sim_open = page.eval_on_selector("#waiverSimDetails", "el => Boolean(el && el.open)")
                page.set_viewport_size({"width": 390, "height": 844})
                radar_btn.click()
                page.wait_for_timeout(150)
                mob_sim_open = page.eval_on_selector("#waiverSimDetails", "el => Boolean(el && el.open)")
                page.set_viewport_size({"width": 1440, "height": 900})
                if not ext_desk_sim_open or mob_sim_open:
                    content_errors.append(
                        f"[multiLeague:radar:mobile_default_collapsed] desk_open={ext_desk_sim_open} mob_open={mob_sim_open}"
                    )
                else:
                    print("  [OK] multiLeague:radar:mobile_default_collapsed")
            else:
                content_errors.append("[multiLeague:radar] radar tab button missing")
            for wsub in ("trends", "tx", "schedule"):
                sub_btn = page.locator(f'#marketSubSwitch button[data-msub="{wsub}"]')
                if sub_btn.count() > 0:
                    sub_btn.click()
                    page.wait_for_timeout(200)
                    sc_txt = page.inner_text("#appRoot")
                    assert_no_dleague_leak(f"multiLeague:999999:{wsub}", sc_txt)
                    for leaked in ("MARS", "新波瀬輔", "我只有七塊錢", "JANE DOE", "會長Jason", "D-League 歸屬", "D-League 抓放紀錄"):
                        if leaked in sc_txt:
                            content_errors.append(f"[multiLeague:{wsub}] leaked D-League token '{leaked}'")
                    if wsub == "tx" and "Malik Monk" not in sc_txt:
                        content_errors.append("[multiLeague:tx] missing mocked external transaction")
                    if wsub == "schedule" and "W20" not in sc_txt:
                        content_errors.append("[multiLeague:schedule] missing dynamic W20 playoff column")
                    check_view(f"multiLeague:{wsub}:isolated")
            r_btn2 = page.locator('#marketSubSwitch button[data-msub="rosters"]')
            if r_btn2.count() > 0:
                r_btn2.click()
                page.wait_for_timeout(180)
                buylow_btn = page.locator('#rosterViewSwitch button[data-rview="buylow"]')
                if buylow_btn.count() > 0:
                    buylow_btn.click()
                    page.wait_for_timeout(200)
                    bl_txt = page.inner_text("#appRoot")
                    assert_no_dleague_leak("multiLeague:999999:buylow", bl_txt)
                    for leaked in ("新波瀬輔", "我只有七塊錢", "JANE DOE", "D-League 歸屬"):
                        if leaked in bl_txt:
                            content_errors.append(f"[multiLeague:buylow] leaked D-League token '{leaked}'")
                    check_view("multiLeague:buylow:isolated")
                all_btn = page.locator('#rosterViewSwitch button[data-rview="allnba"]')
                if all_btn.count() > 0:
                    all_btn.click()
                    page.wait_for_timeout(200)
                    an_txt = page.inner_text("#appRoot")
                    if "已屬球隊 (179)" in an_txt:
                        content_errors.append("[multiLeague:allnba] leaked D-League ownedCount (179)")
                    check_view("multiLeague:allnba:counts_reset")

            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(200)
            page.click('#analyticsModeSwitch button[data-amode="stream"]')
            page.wait_for_timeout(200)
            stream_txt = page.inner_text("#appRoot")
            assert_no_dleague_leak("multiLeague:999999:stream", stream_txt)
            if "Daily - Tomorrow" not in stream_txt or "明日生效" not in stream_txt:
                content_errors.append("[multiLeague:stream] missing Daily - Tomorrow alert or day card badge")
            check_view("multiLeague:stream:tomorrow")

            page.click('#analyticsModeSwitch button[data-amode="heatmap"]')
            page.wait_for_timeout(180)
            check_view("multiLeague:heatmap:8cat")

            page.click('#analyticsModeSwitch button[data-amode="trade"]')
            page.wait_for_timeout(180)
            check_view("multiLeague:trade:8cat")

            page.click('#analyticsModeSwitch button[data-amode="zscore"]')
            page.wait_for_timeout(200)
            if "8-Cat 權重價值排行" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:zscore] missing 8-Cat title")
            check_view("multiLeague:zscore:8cat")

            # Verify dynamic Report Card modal filename on external league
            page.click('#mainTabs button[data-tab="league"]')
            page.wait_for_timeout(180)
            page.click('#leagueSubSwitch button[data-lsub="matchups"]')
            page.wait_for_timeout(180)
            if page.locator("#openReportCardBtn").count() > 0:
                page.click("#openReportCardBtn")
                page.wait_for_timeout(250)
                dl_attr = page.locator('#reportCardModal a[download]').get_attribute("download") or ""
                if dl_attr != "league-999999-week10-report.png":
                    content_errors.append(f"[multiLeague:reportCard] unexpected download filename: {dl_attr}")
                else:
                    print(f"  [OK] multiLeague:reportCard_filename ({dl_attr})")
                page.click("#closeReportCardBtn")
                page.wait_for_timeout(100)

            page.click('#mainTabs button[data-tab="keepers"]')
            page.wait_for_timeout(200)
            kp_txt = page.inner_text("#appRoot")
            assert_no_dleague_leak("multiLeague:999999:keepers", kp_txt)
            if "五年歷屆冠軍名人堂" in kp_txt or "Yahoo 系統核心設定速查" not in kp_txt:
                content_errors.append("[multiLeague:keepers] failed to hide D-League HoF on external league")
            if page.locator('#keepersSubSwitch button').count() != 3:
                content_errors.append("[multiLeague:keepers] external league with draft data expected 3 subtabs (rules/draft/glossary)")
            page.click('#keepersSubSwitch button[data-ksub="draft"]')
            page.wait_for_timeout(160)
            ext_dr_txt = page.inner_text("#appRoot")
            if "選秀結果與評比" not in ext_dr_txt or "Nikola Jokic" not in ext_dr_txt:
                content_errors.append("[multiLeague:keepers:draft] missing draft view or player")
            page.click("#refreshExternalLeagueBtn")
            page.wait_for_timeout(280)
            if not any("refresh=1" in u for u in refresh_hits):
                content_errors.append("[multiLeague:refresh] clicking #refreshExternalLeagueBtn did not trigger ?refresh=1")
            else:
                print("  [OK] multiLeague:refresh_button_and_draft_subtab")
            page.click('#mainTabs button[data-tab="keepers"]')
            page.wait_for_timeout(150)
            page.click('#keepersSubSwitch button[data-ksub="glossary"]')
            page.wait_for_timeout(150)
            if "術語辭典" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:keepers:glossary] failed to render glossary subtab")
            check_view("multiLeague:keepers:external")

            # Verify dynamic Glossary modal does NOT leak D-League copy on external league
            page.click("#openGlossaryBtn")
            page.wait_for_timeout(180)
            gl_txt = page.inner_text("#glossaryModal")
            assert_no_dleague_leak("multiLeague:999999:glossary", gl_txt)
            if "專為台灣 D-League" in gl_txt or "Hoops Mock 8-Cat" not in gl_txt:
                content_errors.append("[multiLeague:glossary] leaked D-League copy or missing dynamic league name")
            else:
                print("  [OK] multiLeague:glossary_dynamic")
            page.click("#closeGlossaryModalBtn")
            page.wait_for_timeout(100)

            # Verify localStorage isolation: external focus team 1 must NOT overwrite dleague_preferred_team_id
            ls_state = page.evaluate(
                "() => ({ dleague: localStorage.getItem('dleague_preferred_team_id'), ext: localStorage.getItem('dleague_preferred_team_id_999999') })"
            )
            if ls_state["dleague"] is not None or ls_state["ext"] != "1":
                content_errors.append(f"[multiLeague:localStorage] isolation failed: {ls_state}")
            else:
                print("  [OK] multiLeague:localStorage_isolated")

            # Helper to switch mocked external league quickly
            def switch_mock_league(lid, payload):
                payload_json = _json.dumps(payload)
                page.route(
                    f"**/api/league?id={lid}*",
                    lambda route: route.fulfill(status=200, content_type="application/json", body=payload_json),
                )
                page.click("#openLeagueModalBtn")
                page.wait_for_timeout(140)
                page.fill("#leagueIdInput", lid)
                page.click("#submitLeagueBtn")
                page.wait_for_timeout(280)
                assert_no_dleague_leak(f"multiLeague:{lid}:banner", page.inner_text("#externalLeagueBanner"))

            # H2H Points league (#888888)
            pts_payload = _json.loads(_json.dumps(mock_payload))
            pts_payload["data"]["meta"]["leagueId"] = "888888"
            pts_payload["data"]["meta"]["leagueName"] = "Mock Points League"
            pts_payload["data"]["settings"].update({
                "scoringType": "Head-to-Head - Points",
                "scoringFormat": "h2h_points",
                "isPoints": True,
                "isRoto": False,
                "pointWeights": {"pts": 1, "reb": 1.2, "ast": 1.5, "st": 3, "blk": 3, "to": -1},
            })
            pts_payload["data"]["week9Matchups"][0].update({"scoreA": 812.5, "scoreB": 765.0, "ties": 0, "isPointsMatchup": True})
            switch_mock_league("888888", pts_payload)
            if "H2H Points" not in page.inner_text("#brandLeagueSub"):
                content_errors.append("[multiLeague:points] brand sub missing H2H Points")
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(180)
            assert_no_dleague_leak("multiLeague:888888:today", page.inner_text("#appRoot"))
            check_view("multiLeague:points:today")
            page.click('#mainTabs button[data-tab="league"]')
            page.wait_for_timeout(180)
            page.click('#leagueSubSwitch button[data-lsub="standings"]')
            page.wait_for_timeout(180)
            if "聯盟積分權重規則卡" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:points:standings] missing Points Scoring card")
            check_view("multiLeague:points:standings")
            page.click('#leagueSubSwitch button[data-lsub="matchups"]')
            page.wait_for_timeout(180)
            if "FPTS" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:points:matchups] missing FPTS label")
            check_view("multiLeague:points:matchups")
            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(180)
            page.click('#analyticsModeSwitch button[data-amode="zscore"]')
            page.wait_for_timeout(200)
            if "FPTS/G 積分價值排行" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:points:zscore] missing FPTS/G leaderboard")
            check_view("multiLeague:points:zscore")
            for pmode, expect_txt in (("profile", "賽季累積總積分 PF"), ("h2h", "FPTS/G"), ("heatmap", "全聯盟積分戰力總表")):
                page.click(f'#analyticsModeSwitch button[data-amode="{pmode}"]')
                page.wait_for_timeout(180)
                ptxt = page.inner_text("#appRoot")
                if expect_txt not in ptxt or "9-Cat 單項" in ptxt or "FG%" in ptxt:
                    content_errors.append(f"[multiLeague:points:{pmode}] expected '{expect_txt}' with no 9-Cat fallback")
                check_view(f"multiLeague:points:{pmode}")
            # Negative checks on Points analytics:trade & analytics:stream
            page.click('#analyticsModeSwitch button[data-amode="trade"]')
            page.wait_for_timeout(180)
            pts_trade_txt = page.inner_text("#appRoot")
            if "自動交易速配雷達" in pts_trade_txt or "FG%" in pts_trade_txt:
                content_errors.append("[multiLeague:points:trade] leaked Trade Finder or FG%")
            page.click('#analyticsModeSwitch button[data-amode="stream"]')
            page.wait_for_timeout(180)
            if "自動偵測翻盤項" in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:points:stream] leaked cat auto-detect toggle")
            # Negative checks on Points market:radar
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(180)
            page.click('#marketSubSwitch button[data-msub="radar"]')
            page.wait_for_timeout(180)
            pts_rad_txt = page.inner_text("#appRoot")
            if "FPTS/G" not in pts_rad_txt or "高效低失誤" in pts_rad_txt:
                content_errors.append("[multiLeague:points:radar] expected FPTS/G and no 高效低失誤")
            # Points careerModal: shows FPTS/G instead of 9-Cat Z-Score
            page.click('#marketSubSwitch button[data-msub="rosters"]')
            page.wait_for_timeout(160)
            pts_cbtn = page.locator("[data-career-id]").first
            if pts_cbtn.count() == 0:
                content_errors.append("[multiLeague:points:careerModal] missing [data-career-id] button")
            else:
                pts_cbtn.click()
                page.wait_for_timeout(200)
                page.click('#careerModal button[data-ptab="summary"]')
                page.wait_for_timeout(140)
                pcm_txt = page.inner_text("#careerModal")
                if "FPTS/G" not in pcm_txt or "Z-Score 強弱指標" in pcm_txt:
                    content_errors.append("[multiLeague:points:careerModal] expected FPTS/G without Z-Score block")
                else:
                    print("  [OK] multiLeague:points:careerModal_fpts")
                page.click("#closeCareerModalBtn")
                page.wait_for_timeout(100)
            # Points Glossary: hides Punt by default, reveals when #modalGlossaryShowAllChk checked
            page.click("#openGlossaryBtn")
            page.wait_for_timeout(180)
            gl_pts_default = page.inner_text("#glossaryModal")
            if "Punt" in gl_pts_default:
                content_errors.append("[multiLeague:points:glossary] Punt should be hidden by default in Points mode")
            if page.locator("#modalGlossaryShowAllChk").count() == 0:
                content_errors.append("[multiLeague:points:glossary] missing #modalGlossaryShowAllChk")
            else:
                page.check("#modalGlossaryShowAllChk")
                page.wait_for_timeout(150)
                if "Punt" not in page.inner_text("#glossaryModal"):
                    content_errors.append("[multiLeague:points:glossary] checking #modalGlossaryShowAllChk should reveal Punt")
                else:
                    print("  [OK] multiLeague:points:glossary_show_all_toggle")
                page.uncheck("#modalGlossaryShowAllChk")
                page.wait_for_timeout(100)
            page.click("#closeGlossaryModalBtn")
            page.wait_for_timeout(100)

            # High Score full custom league (#555555)
            hs_payload = _json.loads(_json.dumps(mock_payload))
            hs_payload["data"]["meta"]["leagueId"] = "555555"
            hs_payload["data"]["meta"]["leagueName"] = "Yahoo High Score Lab"
            hs_payload["data"]["settings"].update({
                "scoringType": "Head-to-Head - High Score",
                "rawScoringType": "Head-to-Head - High Score",
                "scoringFormat": "high_score",
                "isPoints": True,
                "isHighScore": True,
                "isPointsOnly": False,
                "isRoto": False,
                "isSeasonLong": False,
                "pointWeights": {"pts": 1, "reb": 1, "ast": 2, "st": 3, "blk": 3},
                "rosterPositions": ["G", "G", "FC", "FC", "FC", "Util", "BN", "BN", "BN", "BN", "IL+"],
                "maxAcquisitionsPerWeek": 4,
            })
            hs_payload["data"]["teams"][0]["pointsFor"] = 2480
            hs_payload["data"]["teams"][1]["pointsFor"] = 2310
            hs_payload["data"]["teams"][0]["roster"] = [
                {"slot": "G", "player": "Shai Gilgeous-Alexander", "yahooId": "6001", "nbaTeam": "OKC", "positions": "PG", "status": None, "rank": 3, "pctRos": 100, "avg": {"pts": 31.2, "reb": 5.5, "ast": 6.4, "st": 1.9, "blk": 0.9, "tpm": 2.0, "to": 2.4}},
                {"slot": "G", "player": "Jalen Brunson", "yahooId": "6002", "nbaTeam": "NYK", "positions": "PG,SG", "status": None, "rank": 15, "pctRos": 99, "avg": {"pts": 26.8, "reb": 3.2, "ast": 7.4, "st": 0.9, "blk": 0.1, "tpm": 2.3, "to": 2.1}},
                {"slot": "FC", "player": "Nikola Jokic", "yahooId": "6003", "nbaTeam": "DEN", "positions": "C", "status": None, "rank": 1, "pctRos": 100, "avg": {"pts": 29.5, "reb": 12.8, "ast": 10.2, "st": 1.5, "blk": 0.8, "tpm": 1.8, "to": 3.1}},
                {"slot": "FC", "player": "Jalen Johnson", "yahooId": "6004", "nbaTeam": "ATL", "positions": "SF,PF", "status": None, "rank": 18, "pctRos": 98, "avg": {"pts": 20.1, "reb": 9.8, "ast": 5.1, "st": 1.4, "blk": 1.0, "tpm": 1.3, "to": 2.5}},
                {"slot": "FC", "player": "Chet Holmgren", "yahooId": "6005", "nbaTeam": "OKC", "positions": "PF,C", "status": None, "rank": 22, "pctRos": 97, "avg": {"pts": 16.5, "reb": 8.4, "ast": 2.5, "st": 0.8, "blk": 2.6, "tpm": 1.5, "to": 1.6}},
                {"slot": "Util", "player": "Tyrese Haliburton", "yahooId": "6006", "nbaTeam": "IND", "positions": "PG,SG", "status": None, "rank": 12, "pctRos": 99, "avg": {"pts": 18.8, "reb": 3.7, "ast": 8.9, "st": 1.3, "blk": 0.7, "tpm": 2.7, "to": 1.8}},
                {"slot": "BN", "player": "Role Bench Wing", "yahooId": "6099", "nbaTeam": "BKN", "positions": "SG,SF", "status": None, "rank": 190, "pctRos": 18, "avg": {"pts": 9.2, "reb": 3.1, "ast": 1.5, "st": 0.5, "blk": 0.3, "tpm": 1.2, "to": 1.1}},
            ]
            hs_payload["data"]["week9Matchups"] = [{
                "week": 10, "teamAId": 1, "teamBId": 2, "scoreA": 265.0, "scoreB": 248.0, "ties": 0,
                "gamesRemA": 4, "gamesRemB": 3, "liveStatsA": None, "liveStatsB": None,
                "isPointsMatchup": True, "isHighScoreMatchup": True,
                "matchupUrl": "https://basketball.fantasysports.yahoo.com/nba/555555/matchup?week=10&mid1=1&mid2=2",
            }]
            switch_mock_league("555555", hs_payload)
            if "High Score" not in page.inner_text("#brandLeagueSub"):
                content_errors.append("[multiLeague:hs] brand sub missing High Score")
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(180)
            if page.locator('#todaySubSwitch button[data-tsub="action"]').count() > 0:
                page.click('#todaySubSwitch button[data-tsub="action"]')
                page.wait_for_timeout(180)
            hs_today = page.inner_text("#appRoot")
            assert_no_dleague_leak("multiLeague:555555:today", hs_today)
            if "不可逆歸零" not in hs_today:
                content_errors.append("[multiLeague:hs:today] missing benching-reset warning")
            check_view("multiLeague:hs:today")
            page.click('#mainTabs button[data-tab="league"]')
            page.wait_for_timeout(180)
            page.click('#leagueSubSwitch button[data-lsub="matchups"]')
            page.wait_for_timeout(180)
            hs_m = page.inner_text("#appRoot")
            if "High Score 週高分預估" not in hs_m:
                content_errors.append("[multiLeague:hs:matchups] missing High Score peak projection label")
            check_view("multiLeague:hs:matchups")
            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(180)
            for hsmode, hsexpect in (
                ("profile", "最適 6 先發總 Peak"),
                ("h2h", "預估週高分差"),
                ("heatmap", "全聯盟 High Score 爆發力總表"),
                ("zscore", "High Score 爆發天花板排行"),
                ("stream", "High Score 短板升級模擬器"),
            ):
                page.click(f'#analyticsModeSwitch button[data-amode="{hsmode}"]')
                page.wait_for_timeout(200)
                if hsexpect not in page.inner_text("#appRoot"):
                    content_errors.append(f"[multiLeague:hs:{hsmode}] missing '{hsexpect}'")
                check_view(f"multiLeague:hs:{hsmode}")
            page.click('#analyticsModeSwitch button[data-amode="trade"]')
            page.wait_for_timeout(180)
            if "FG%" in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:hs:trade] leaked FG%")
            page.click('#analyticsModeSwitch button[data-amode="stream"]')
            page.wait_for_timeout(180)
            page.click('#hsStrategySwitch button[data-hs-strat="boom"]')
            page.wait_for_timeout(180)
            if "單場天花板（90%）最高候選 FA" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:hs:stream] boom strategy toggle failed")
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(160)
            ov = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
            if ov > 2:
                content_errors.append(f"[multiLeague:hs:mobile390] horizontal overflow={ov}px")
            page.click('#analyticsModeSwitch button[data-amode="profile"]')
            page.wait_for_timeout(160)
            ov2 = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
            if ov2 > 2:
                content_errors.append(f"[multiLeague:hs:mobile390:profile] horizontal overflow={ov2}px")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.wait_for_timeout(140)
            page.click("#openGlossaryBtn")
            page.wait_for_timeout(160)
            assert_no_dleague_leak("multiLeague:555555:glossary", page.inner_text("#glossaryModal"))
            if "High Score" not in page.inner_text("#glossaryModal"):
                content_errors.append("[multiLeague:hs:glossary] missing High Score entry")
            page.click("#closeGlossaryModalBtn")
            page.wait_for_timeout(100)
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(180)
            r_tab = page.locator('#marketSubSwitch button[data-msub="radar"]')
            if r_tab.count() > 0:
                r_tab.click()
                page.wait_for_timeout(180)
            hs_rad_txt = page.inner_text("#appRoot")
            if "Optimal Starter Peak" not in hs_rad_txt or "Peak(k)" not in hs_rad_txt or "高效低失誤" in hs_rad_txt:
                content_errors.append("[multiLeague:hs:waivers] expected Optimal Starter Peak & Peak(k) without 高效低失誤")
            check_view("multiLeague:hs:waivers")

            # Points Only season-long (#444444)
            po_payload = _json.loads(_json.dumps(mock_payload))
            po_payload["data"]["meta"]["leagueId"] = "444444"
            po_payload["data"]["meta"]["leagueName"] = "Season Points Only Club"
            po_payload["data"]["settings"].update({
                "scoringType": "Points Only",
                "rawScoringType": "Points Only",
                "scoringFormat": "points_only",
                "isPoints": True,
                "isPointsOnly": True,
                "isHighScore": False,
                "isRoto": False,
                "isSeasonLong": True,
                "maxGamesPlayed": 82,
            })
            po_payload["data"]["week9Matchups"] = []
            for idx, tm in enumerate(po_payload["data"]["teams"]):
                tm["pointsFor"] = 8120.5 - idx * 250
                tm["totalPoints"] = 8120.5 - idx * 250
            switch_mock_league("444444", po_payload)
            if "戰績榜" not in page.inner_text('#mainTabs button[data-tab="league"]'):
                content_errors.append("[multiLeague:pointsOnly:nav] league tab should show 戰績榜")
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(160)
            for pts_tsub in ("brief", "recap"):
                ptb = page.locator(f'#todaySubSwitch button[data-tsub="{pts_tsub}"]')
                if ptb.count() > 0:
                    ptb.click()
                    page.wait_for_timeout(160)
                    pt_txt = page.inner_text("#appRoot")
                    assert_no_dleague_leak(f"multiLeague:444444:today:{pts_tsub}", pt_txt)
                    if page.locator("#openReportCardBtn").count() != 0:
                        content_errors.append(f"[multiLeague:pointsOnly:today:{pts_tsub}] #openReportCardBtn should be hidden")
                    if "對戰看板" in pt_txt:
                        content_errors.append(f"[multiLeague:pointsOnly:today:{pts_tsub}] leaked 對戰看板")
                    if pts_tsub == "recap" and "Points Only 總積分領先榜" not in pt_txt:
                        content_errors.append("[multiLeague:pointsOnly:today:recap] missing Points Only 總積分領先榜")
            page.click('#mainTabs button[data-tab="league"]')
            page.wait_for_timeout(180)
            if page.locator("#leagueSubSwitch").count() != 0:
                content_errors.append("[multiLeague:pointsOnly] matchup sub-switch should be hidden")
            if "Points Only 季賽總積分榜" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:pointsOnly:standings] missing Points Only title")
            check_view("multiLeague:pointsOnly:standings")
            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(180)
            if page.locator('#analyticsModeSwitch button[data-amode="h2h"]').count() != 0:
                content_errors.append("[multiLeague:pointsOnly:analytics] h2h subtab should be hidden")
            page.click('#analyticsModeSwitch button[data-amode="heatmap"]')
            page.wait_for_timeout(180)
            if "全聯盟積分戰力總表" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:pointsOnly:heatmap] missing points power table")
            check_view("multiLeague:pointsOnly:heatmap")
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(160)
            page.click('#marketSubSwitch button[data-msub="schedule"]')
            page.wait_for_timeout(180)
            if "季後賽" in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:pointsOnly:schedule] leaked 季後賽 copy in season-long mode")

            # 11-Cat + NA slot + Max Moves = 0 + non-Keeper (#333333)
            c11_payload = _json.loads(_json.dumps(mock_payload))
            c11_payload["data"]["meta"]["leagueId"] = "333333"
            c11_payload["data"]["meta"]["leagueName"] = "Deep 11-Cat NA League"
            c11_payload["data"]["settings"].update({
                "scoringType": "Head-to-Head (11-Cat)",
                "scoringFormat": "h2h_cat",
                "isPoints": False,
                "isRoto": False,
                "keeperEnabled": False,
                "categories": ["FG%", "FT%", "3PTM", "3PT%", "PTS", "OREB", "REB", "AST", "A/TO", "DD", "TD"],
                "rosterPositions": ["PG", "SG", "G", "SF", "PF", "F", "C", "Util", "BN", "BN", "IL", "NA"],
                "maxAcquisitionsPerWeek": 0,
            })
            c11_payload["data"]["teams"][0]["roster"] = [
                {"slot": "PG", "player": "Guard Alpha", "yahooId": "8001", "nbaTeam": "BOS", "positions": "PG", "status": None, "rank": 20, "pctRos": 95, "avg": {"pts": 18.0, "reb": 4.0, "ast": 7.0, "st": 1.1, "blk": 0.3, "to": 2.1}},
                {"slot": "NA", "player": "Stash Rookie", "yahooId": "8002", "nbaTeam": "SAS", "positions": "SF,PF", "status": "NA", "rank": 260, "pctRos": 12, "avg": {"pts": 6.5, "reb": 3.2, "ast": 1.0, "st": 0.4, "blk": 0.3, "to": 0.9}},
            ]
            switch_mock_league("333333", c11_payload)
            if "11-Cat" not in page.inner_text("#brandLeagueSub"):
                content_errors.append("[multiLeague:11cat] brand sub missing 11-Cat")
            if "NA 1/1" not in page.inner_text("#appRoot") and "1 NA" not in page.inner_text("#externalLeagueBanner"):
                content_errors.append("[multiLeague:11cat] missing NA slot count")
            if "鎖死撿人" in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:11cat] NA slot falsely triggered IL lock warning")
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(160)
            if page.locator('#todaySubSwitch button[data-tsub="action"]').count() > 0:
                page.click('#todaySubSwitch button[data-tsub="action"]')
                page.wait_for_timeout(160)
                if "今日補場 FA Top 6" in page.inner_text("#appRoot"):
                    content_errors.append("[multiLeague:333333:today] maxMoves=0 should hide 今日補場 FA Top 6")
            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(180)
            if page.locator('#analyticsModeSwitch button[data-amode="stream"]').count() != 0:
                content_errors.append("[multiLeague:333333:analytics] maxMoves=0 should hide stream tab")
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(180)
            page.click('#marketSubSwitch button[data-msub="radar"]')
            page.wait_for_timeout(180)
            if page.locator("#waiverSimDetails").count() != 0:
                content_errors.append("[multiLeague:333333:radar] maxMoves=0 should hide #waiverSimDetails")
            page.click('#marketSubSwitch button[data-msub="rosters"]')
            page.wait_for_timeout(180)
            if page.locator('[data-rfilter="keeper"]').count() != 0:
                content_errors.append("[multiLeague:333333:rosters] non-Keeper league should hide Keeper filter")
            check_view("multiLeague:11cat:0moves_non_keeper")

            # ilSlots=0 edge case (#303030)
            no_il_payload = _json.loads(_json.dumps(mock_payload))
            no_il_payload["data"]["meta"]["leagueId"] = "303030"
            no_il_payload["data"]["meta"]["leagueName"] = "No IL Slots League"
            no_il_payload["data"]["settings"].update({
                "rosterPositions": ["PG", "SG", "G", "SF", "PF", "F", "C", "Util", "Util", "BN", "BN"],
                "allowInjuredDirectToIl": False,
            })
            switch_mock_league("303030", no_il_payload)
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(160)
            page.click('#marketSubSwitch button[data-msub="radar"]')
            page.wait_for_timeout(180)
            no_il_rad_txt = page.inner_text("#appRoot")
            if "傷兵可直塞 IL" in no_il_rad_txt or page.locator('option[value="__IL_FREE__"]').count() != 0:
                content_errors.append("[multiLeague:303030:radar] ilSlots=0 leaked IL preset or __IL_FREE__")
            else:
                print("  [OK] multiLeague:303030:il_slots_0_gated")

            # H2H One Win + Weekly - Monday + Continuous Waivers (#222222)
            ow_payload = _json.loads(_json.dumps(mock_payload))
            ow_payload["data"]["meta"]["leagueId"] = "222222"
            ow_payload["data"]["meta"]["leagueName"] = "Weekly One Win League"
            ow_payload["data"]["settings"].update({
                "scoringType": "Head-to-Head - One Win",
                "rawScoringType": "Head-to-Head - One Win",
                "scoringFormat": "h2h_one_win",
                "isOneWin": True,
                "isPoints": False,
                "weeklyDeadline": "Weekly - Monday",
                "isWeeklyLock": True,
                "waiverType": "Continuous",
                "isContinuousWaivers": True,
            })
            switch_mock_league("222222", ow_payload)
            if "One Win" not in page.inner_text("#brandLeagueSub"):
                content_errors.append("[multiLeague:oneWin] brand sub missing One Win")
            if "Weekly 週鎖" not in page.inner_text("#externalLeagueBanner"):
                content_errors.append("[multiLeague:oneWin] banner missing Weekly Lock pill")
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(180)
            w_tab2 = page.locator('#marketSubSwitch button[data-msub="radar"]')
            if w_tab2.count() > 0:
                w_tab2.click()
                page.wait_for_timeout(180)
            if "Continuous Waivers" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:oneWin:market] missing Continuous Waivers banner")
            check_view("multiLeague:oneWin:market")

            # Pre-Draft empty rosters (#111111)
            pd_payload = _json.loads(_json.dumps(mock_payload))
            pd_payload["data"]["meta"]["leagueId"] = "111111"
            pd_payload["data"]["meta"]["leagueName"] = "Pre-Draft Waiting Room"
            pd_payload["data"]["meta"]["isPreDraft"] = True
            pd_payload["data"]["week9Matchups"] = []
            for tm in pd_payload["data"]["teams"]:
                tm["wins"] = 0
                tm["losses"] = 0
                tm["ties"] = 0
                tm["pct"] = 0
                tm["roster"] = []
            switch_mock_league("111111", pd_payload)
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(180)
            if "選秀前／待開季" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:preDraft] missing Pre-Draft onboarding banner")
            for tab in ("today", "league", "market", "analytics", "keepers"):
                page.click(f'#mainTabs button[data-tab="{tab}"]')
                page.wait_for_timeout(150)
                assert_no_dleague_leak(f"multiLeague:preDraft:{tab}", page.inner_text("#appRoot"))
                check_view(f"multiLeague:preDraft:{tab}")

            # Rotisserie (Roto) league (#777777)
            roto_payload = _json.loads(_json.dumps(mock_payload))
            roto_payload["data"]["meta"]["leagueId"] = "777777"
            roto_payload["data"]["meta"]["leagueName"] = "Mock Roto League"
            roto_payload["data"]["settings"].update({
                "scoringType": "Rotisserie (8-Cat)",
                "scoringFormat": "roto",
                "isPoints": False,
                "isRoto": True,
                "isSeasonLong": True,
            })
            roto_payload["data"]["week9Matchups"] = []
            for idx, tm in enumerate(roto_payload["data"]["teams"]):
                tm["rotoPoints"] = 72 - idx * 4
            switch_mock_league("777777", roto_payload)
            if "Rotisserie" not in page.inner_text("#brandLeagueSub"):
                content_errors.append("[multiLeague:roto] brand sub missing Rotisserie")
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(180)
            page.click('#todaySubSwitch button[data-tsub="recap"]')
            page.wait_for_timeout(160)
            if "Roto 總積分領先榜" not in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:roto:today] missing Roto top 4 leaderboard")
            check_view("multiLeague:roto:today")
            page.click('#mainTabs button[data-tab="league"]')
            page.wait_for_timeout(200)
            roto_txt = page.inner_text("#appRoot")
            if "Rotisserie 總積分矩陣" not in roto_txt or "單項追分距離雷達" not in roto_txt:
                content_errors.append("[multiLeague:roto:standings] missing Roto matrix or climb radar")
            if page.locator("#leagueSubSwitch").count() != 0:
                content_errors.append("[multiLeague:roto] matchup sub-switch should be hidden in Roto")
            if page.locator("#standingsModeSwitch").count() != 0:
                content_errors.append("[multiLeague:roto] live standings mode switch should be hidden in Roto")
            check_view("multiLeague:roto:standings")
            page.click('#mainTabs button[data-tab="analytics"]')
            page.wait_for_timeout(180)
            if page.locator('#analyticsModeSwitch button[data-amode="h2h"]').count() != 0:
                content_errors.append("[multiLeague:roto:analytics] h2h subtab should be hidden in Roto")
            page.click('#analyticsModeSwitch button[data-amode="profile"]')
            page.wait_for_timeout(180)
            roto_prof_txt = page.inner_text("#appRoot")
            if "H2H undefined" in roto_prof_txt or "All-Play" in roto_prof_txt or "Roto" not in roto_prof_txt:
                content_errors.append("[multiLeague:roto:profile] expected Roto copy without H2H undefined/All-Play")
            page.click('#analyticsModeSwitch button[data-amode="heatmap"]')
            page.wait_for_timeout(180)
            if page.locator("#heatmapModeSwitch").count() != 0:
                content_errors.append("[multiLeague:roto:heatmap] #heatmapModeSwitch should be hidden in Roto")
            page.click('#mainTabs button[data-tab="market"]')
            page.wait_for_timeout(160)
            page.click('#marketSubSwitch button[data-msub="schedule"]')
            page.wait_for_timeout(180)
            if "季後賽" in page.inner_text("#appRoot"):
                content_errors.append("[multiLeague:roto:schedule] leaked 季後賽 copy in Roto mode")

            # Verify 404 private/not-found error UX inside modal (#666666)
            page.route(
                "**/api/league?id=666666*",
                lambda route: route.fulfill(
                    status=404,
                    content_type="application/json",
                    body=_json.dumps({"error": "PRIVATE_OR_NOT_FOUND", "message": "此 Yahoo 聯盟尚未公開或找不到該 ID。"}),
                ),
            )
            expect_422["on"] = True
            page.click("#openLeagueModalBtn")
            page.wait_for_timeout(150)
            page.fill("#leagueIdInput", "666666")
            page.click("#submitLeagueBtn")
            page.wait_for_timeout(250)
            expect_422["on"] = False
            if "尚未公開" not in page.inner_text("#leagueModalStatus"):
                content_errors.append("[multiLeague:private_error] missing error message in modal")
            else:
                print("  [OK] multiLeague:private_404_error_ui")
            page.click("#closeLeagueModalBtn")
            page.wait_for_timeout(120)

            # Return to Universal NBA mode via #returnUniversalBtn
            page.click("#returnUniversalBtn")
            page.wait_for_timeout(300)
            if page.inner_text("#brandLeagueTitle").strip() != "BASKETHUB":
                content_errors.append("[multiLeague:return] failed to restore BASKETHUB Universal mode")
            else:
                print("  [OK] multiLeague:return_to_universal")

            browser.close()
    finally:
        httpd.shutdown()
        httpd.server_close()

    if page_errors or console_errors or content_errors:
        print("E2E_SMOKE_FAILED")
        if page_errors:
            print("  page_errors:", page_errors)
        if console_errors:
            print("  console_errors:", console_errors)
        if content_errors:
            print("  content_errors:", content_errors)
        sys.exit(1)

    print("E2E_SMOKE_PASSED (0 page errors, 0 console errors, 0 broken tokens)")


if __name__ == "__main__":
    main()
