"""TONY Automated Playwright E2E Smoke Test for D-League Static Website (Option A 5-Tab Hub).

Serves docs/ on an ephemeral local HTTP port, launches headless Chromium via Playwright,
navigates across all 5 main tabs, all sub-tabs, global search, hover popover, career modal,
and interactive Punt/Calculator flows, asserting:
  - 0 uncaught page errors (ReferenceError, TypeError, etc.)
  - 0 browser console errors
  - 0 broken rendered tokens ('NaN', 'undefined', '載入資料失敗')
  - All primary views render non-empty content
"""
from __future__ import annotations

import functools
import http.server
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

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1440, "height": 900})
            page = context.new_page()
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error" and "fonts.googleapis.com" not in msg.text
                else None,
            )

            url = f"http://127.0.0.1:{port}/index.html"
            page.goto(url, wait_until="domcontentloaded", timeout=25000)
            page.wait_for_selector("#appRoot section, #appRoot table", timeout=15000)
            # Wait for background progressive hydration WITHOUT clicking any tab, verifying Today Hub news auto-hydrates
            page.wait_for_timeout(900)
            init_txt = page.inner_text("#appRoot")
            if "全部動態 (0)" in init_txt or "目前篩選條件下沒有對應的 NBA 球員動態" in init_txt:
                content_errors.append("[today:hydration] homepage news stayed empty after progressive load")
            else:
                print(f"  [OK] today:auto_hydration (chars={len(init_txt)})")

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

            # Test global 744-player search dropdown (also exercises progressive background hydration)
            page.fill("#globalPlayerSearch", "Curry")
            page.wait_for_timeout(450)
            gs_txt = page.inner_text("#globalSearchDropdown")
            if "Stephen Curry" not in gs_txt:
                content_errors.append("[globalSearch] failed to match Stephen Curry")
            else:
                print(f"  [OK] globalSearch (chars={len(gs_txt)})")
            page.fill("#globalPlayerSearch", "")
            page.wait_for_timeout(120)

            # Test Weekly PNG Report Card generator modal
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

            # Test local-only focus team selector switching & reset to neutral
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
                    nmu_jump = page.locator("[data-open-nmu]").first
                    if nmu_jump.count() > 0:
                        nmu_jump.click()
                        page.wait_for_timeout(200)
                        check_view("today:jump_nmu")
                        page.click('#mainTabs button[data-tab="today"]')
                        page.wait_for_timeout(150)
                elif tab_id == "league":
                    for sub in ("matchups", "standings"):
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
                    for sub in ("form", "trends", "tx", "schedule", "radar"):
                        btn = page.locator(f'#waiverSubTabSwitch button[data-wtab="{sub}"]')
                        if btn.count() > 0:
                            btn.click()
                            page.wait_for_timeout(200)
                            check_view(f"market:waivers:{sub}")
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

            # Quick mobile viewport smoke check (390x844 iPhone)
            page.set_viewport_size({"width": 390, "height": 844})
            page.click('#mainTabs button[data-tab="today"]')
            page.wait_for_timeout(200)
            check_view("mobile:today:390x844")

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
