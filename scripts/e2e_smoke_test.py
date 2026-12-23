"""TONY Automated Playwright E2E Smoke Test for D-League Static Website (docs/).

Serves docs/ on an ephemeral local HTTP port, launches headless Chromium via Playwright,
navigates across all 8 main tabs and key sub-views, and asserts:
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
    ("standings", "戰績與走勢"),
    ("matchups", "對戰與即時比分"),
    ("analytics", "9-Cat 分析室"),
    ("trade", "交易試算機"),
    ("waivers", "抓放雷達"),
    ("news", "NBA 動態"),
    ("rosters", "陣容與球員榜"),
    ("keepers", "Keeper・規則・名人堂"),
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
            page.wait_for_timeout(600)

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

            for tab_id, tab_name in TABS:
                page.click(f'#mainTabs button[data-tab="{tab_id}"]')
                page.wait_for_timeout(250)
                check_view(f"tab:{tab_id} ({tab_name})")

                # Exercise sub-tabs & key interactive flows
                if tab_id == "analytics":
                    for sub in ("h2h", "heatmap", "zscore", "profile"):
                        btn = page.locator(f'#analyticsModeSwitch button[data-amode="{sub}"]')
                        if btn.count() > 0:
                            btn.click()
                            page.wait_for_timeout(200)
                            check_view(f"analytics:{sub}")
                            if sub == "zscore":
                                punt_btn = page.locator('[data-zpunt-cat="ftPct"]')
                                if punt_btn.count() > 0:
                                    punt_btn.click()
                                    page.wait_for_timeout(150)
                                    check_view("analytics:zscore:punt_ftPct")
                elif tab_id == "waivers":
                    for sub in ("trends", "tx", "schedule", "radar"):
                        btn = page.locator(f'#waiverSubTabSwitch button[data-wtab="{sub}"]')
                        if btn.count() > 0:
                            btn.click()
                            page.wait_for_timeout(200)
                            check_view(f"waivers:{sub}")
                            if sub == "schedule":
                                nxt = page.locator('#schedWeekSwitch button[data-sweek="next"]')
                                if nxt.count() > 0:
                                    nxt.click()
                                    page.wait_for_timeout(150)
                                    check_view("waivers:schedule:next")
                elif tab_id == "rosters":
                    for sub in ("league", "allnba", "buylow", "team"):
                        btn = page.locator(f'#rosterViewSwitch button[data-rview="{sub}"]')
                        if btn.count() > 0:
                            btn.click()
                            page.wait_for_timeout(200)
                            check_view(f"rosters:{sub}")
                            if sub == "buylow":
                                sh = page.locator('#regModeSwitch button[data-regmode="sell_high"]')
                                if sh.count() > 0:
                                    sh.click()
                                    page.wait_for_timeout(150)
                                    check_view("rosters:buylow:sell_high")
                                cbtn = page.locator('[data-career-id]').first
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
