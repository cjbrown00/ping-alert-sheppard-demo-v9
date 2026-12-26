#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""
Real, un-mocked Playwright E2E regression for the Sheppard AFB User's Manual
"Return to Console" session bug.

NO add_init_script and NO injected sessionStorage: the test signs in through the
Access Gate exactly like an evaluator.

  a) Open / (Access Gate), enter LeMay, submit, land on /console.html
  b) Header User's Manual icon (#btn-header-manual) opens manual/index.html in a new tab;
     click #manual-return ("<- Return to Console") -> that tab lands on /console.html (NOT /)
  c) Single-location layout: exactly 1 User's Manual trigger (#btn-header-manual) in the top header and 0 #btn-sidebar-manual;
     exactly 1 System Feedback trigger (#btn-sidebar-feedback) in the sidebar footer and 0 console #btn-header-feedback;
     the sidebar System Feedback control opens the feedback modal
  d) Sign Out (#btn-sidebar-signout -> "Sign Out to Access Gate") -> /, then /console.html
     redirects back to / (sessionStorage AND session cookies cleared)
  e) Negative: a fresh browser context with no sign-in cannot open /console.html
"""

import argparse
import functools
import http.server
import socketserver
import sys
import threading
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = REPO_ROOT / "site"
ACCESS_CODE = "LeMay"
results = []


def record(ok, label, detail=""):
    results.append((bool(ok), label, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {label}" + (f" ({detail})" if detail else ""), flush=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local_server():
    handler = functools.partial(QuietHandler, directory=str(SITE_DIR))
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def path_of(url):
    return urlparse(url).path


def is_console(url):
    return path_of(url).endswith("/console.html")


def is_gate(url):
    p = path_of(url)
    return p in ("/", "/index.html") or p.endswith("/index.html") and not p.endswith("console.html")


def console_loaded(page):
    try:
        page.wait_for_selector("#sidebar-nav", state="visible", timeout=15000)
        return True
    except Exception:
        return False


def real_sign_in(page, base):
    page.goto(f"{base}/", wait_until="domcontentloaded")
    default_tour = page.locator("#launch-tour").is_checked()
    record(default_tour, "a) Fresh / has 'Launch directly into 12-Stop Guided Product Tour' (#launch-tour) checked by default",
           f"is_checked={default_tour}")
    page.fill("#access-code", ACCESS_CODE)
    page.click("#signin-submit")
    page.wait_for_url("**/console.html*", timeout=20000)


def manual_round_trip(ctx, console, sel, name):
    console.bring_to_front()
    link = console.locator(sel)
    if not link.is_visible():
        # Sidebar may be collapsed at some widths; fall back is not allowed, report it.
        record(False, f"{name} manual link visible", "not visible")
        return
    with ctx.expect_page(timeout=15000) as new_page_info:
        link.click()
    manual = new_page_info.value
    manual.wait_for_load_state("load")
    record("manual/" in path_of(manual.url), f"{name}: User's Manual opens in a new tab", manual.url)
    opener_is_null = manual.evaluate("() => window.opener === null")
    ss_empty = manual.evaluate("() => { try { return sessionStorage.getItem('sheppard_eval_auth'); } catch (e) { return 'ERR'; } }")
    record(opener_is_null, f"{name}: manual tab has no window.opener (rel=noopener)", f"opener===null: {opener_is_null}")
    print(f"    info: manual tab sessionStorage sheppard_eval_auth = {ss_empty!r}", flush=True)
    manual.click("#manual-return")
    try:
        manual.wait_for_load_state("load")
        manual.wait_for_timeout(1200)
    except Exception:
        pass
    landed = manual.url
    on_console = is_console(landed)
    loaded = console_loaded(manual) if on_console else False
    gate_visible = manual.locator("#access-code").count() > 0 and manual.locator("#access-code").is_visible()
    hydrated = manual.evaluate("() => { try { return sessionStorage.getItem('sheppard_eval_auth'); } catch (e) { return 'ERR'; } }") if on_console else None
    record(on_console and loaded and not gate_visible,
           f"{name}: 'Return to Console' lands on /console.html with the console loaded (not the logon screen)",
           f"url={landed}, console_loaded={loaded}, logon_form_visible={gate_visible}, sessionStorage_auth={hydrated!r}")
    manual.close()


def run(base):
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        errors = []
        failed = []
        static_local = "127.0.0.1" in base or "localhost" in base
        page.on("pageerror", lambda e: errors.append(str(e)))
        def on_console(m):
            if m.type != "error":
                return
            # Resource 404s are judged from the response URL below, so a static
            # local server's missing /api/ backend is not treated as an app error.
            if m.text.startswith("Failed to load resource"):
                return
            errors.append(m.text)
        page.on("console", on_console)
        page.on("response", lambda resp: failed.append((resp.status, resp.url)) if resp.status >= 400 else None)

        # a) real sign-in
        real_sign_in(page, base)
        record(is_console(page.url) and console_loaded(page), "a) Access Gate sign-in with LeMay lands on /console.html", page.url)
        cookies = {c["name"]: c for c in ctx.cookies()}
        auth_cookie = cookies.get("sheppard_eval_auth")
        record(bool(auth_cookie) and auth_cookie["value"] == "1" and auth_cookie.get("expires", -1) in (-1, 0) or (bool(auth_cookie) and auth_cookie.get("expires", -1) < 0),
               "a) Sign-in sets a sheppard_eval_auth session cookie (no expiry)",
               f"cookie={'present' if auth_cookie else 'missing'}, expires={auth_cookie.get('expires') if auth_cookie else None}, role_cookie={'sheppard_eval_role' in cookies}")

        # b) header manual icon
        manual_round_trip(ctx, page, "#btn-header-manual", "b) Header icon")
        # c) single-location layout
        page.bring_to_front()
        placement = page.evaluate("""() => ({
          headerManual: document.querySelectorAll('.topbar-right #btn-header-manual').length,
          sidebarManual: document.querySelectorAll('#btn-sidebar-manual').length,
          sidebarFeedback: document.querySelectorAll('.sidebar-footer-actions #btn-sidebar-feedback').length,
          headerFeedback: document.querySelectorAll('#btn-header-feedback').length,
          adminInbox: document.querySelectorAll('#nav-admin-feedback').length
        })""")
        record(placement["headerManual"] == 1 and placement["sidebarManual"] == 0,
               "c) Exactly 1 User's Manual trigger (#btn-header-manual) in the top header and 0 #btn-sidebar-manual",
               str(placement))
        record(placement["sidebarFeedback"] == 1 and placement["headerFeedback"] == 0,
               "c) Exactly 1 System Feedback trigger (#btn-sidebar-feedback) in the sidebar footer and 0 #btn-header-feedback",
               str(placement))
        record(placement["adminInbox"] == 1, "c) Administration Feedback Inbox (#nav-admin-feedback) remains", str(placement))
        fb = page.locator("#btn-sidebar-feedback")
        record(fb.count() == 1 and fb.is_visible(), "c) Sidebar System Feedback trigger is visible")
        fb.click()
        try:
            page.wait_for_selector("#pa-feedback-modal.is-open", timeout=5000)
            opened = True
        except Exception:
            opened = False
        record(opened, "c) Sidebar System Feedback opens the feedback modal")
        if opened:
            page.click("#fb-cancel")
            page.wait_for_timeout(200)

        # d) sign out
        page.bring_to_front()
        page.click("#btn-sidebar-signout")
        page.wait_for_selector("#btn-cac-full-signout", state="visible", timeout=10000)
        page.click("#btn-cac-full-signout")
        page.wait_for_url(lambda u: is_gate(u), timeout=15000)
        record(is_gate(page.url), "d) Sign Out returns to the Access Gate (/)", page.url)
        left = [c["name"] for c in ctx.cookies() if c["name"] in ("sheppard_eval_auth", "sheppard_eval_role")]
        ss = page.evaluate("() => { try { return sessionStorage.getItem('sheppard_eval_auth'); } catch (e) { return 'ERR'; } }")
        record(not left and ss != "1", "d) Sign Out clears session cookies and sessionStorage", f"remaining_cookies={left}, sessionStorage_auth={ss!r}")
        page.goto(f"{base}/console.html", wait_until="load")
        page.wait_for_timeout(1200)
        record(is_gate(page.url) and not is_console(page.url), "d) After Sign Out, direct /console.html redirects back to /", page.url)
        page.goto(f"{base}/manual/index.html", wait_until="load")
        page.click("#manual-return")
        page.wait_for_load_state("load")
        page.wait_for_timeout(1200)
        record(not is_console(page.url), "d) After Sign Out, manual 'Return to Console' does not reopen the console", page.url)
        ctx.close()

        # e) negative: never signed in
        ctx2 = browser.new_context(viewport={"width": 1440, "height": 900})
        p2 = ctx2.new_page()
        p2.goto(f"{base}/console.html", wait_until="load")
        p2.wait_for_timeout(1200)
        record(not is_console(p2.url), "e) Unauthenticated direct /console.html redirects to the Access Gate", p2.url)
        ctx2.close()
        browser.close()
    bad_resources = []
    for status, url in failed:
        if static_local and "/api/" in url:
            continue
        bad_resources.append(f"{status} {url}")
    record(len(errors) == 0 and len(bad_resources) == 0,
           "Zero console errors and zero page errors during run",
           "; ".join((errors + bad_resources)[:4]) if (errors or bad_resources) else "clean")


def main():
    ap = argparse.ArgumentParser(description="Un-mocked E2E: manual Return to Console keeps the session; Sign Out clears it")
    ap.add_argument("base_url", nargs="?", default="")
    ap.add_argument("--base-url", dest="base_url_opt", default="")
    args = ap.parse_args()
    base = (args.base_url_opt or args.base_url).rstrip("/")
    srv = None
    if not base:
        srv, base = start_local_server()
    print(f"Target: {base}", flush=True)
    try:
        run(base)
    finally:
        if srv:
            srv.shutdown()
    passed = sum(1 for ok, _, _ in results if ok)
    print(f"\nRESULT: {passed}/{len(results)} passed", flush=True)
    for ok, lbl, det in results:
        if not ok:
            print(f"  FAIL: {lbl} - {det}", flush=True)
    sys.exit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    main()
