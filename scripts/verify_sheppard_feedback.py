#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved. Proprietary and confidential.

"""
Playwright verification suite for Ping Alert System Feedback & PMO Feedback Inbox:
  1. Console single System Feedback entry (#btn-sidebar-feedback in the sidebar footer; no topbar #btn-header-feedback) + zero horizontal overflow at 1440x900, 1366x768, 1024x768
  2. Shared modal: anonymous notice, PMO governance note, empty-submission validation
  3. Submissions (anonymous good, anonymous ugly, named bad with XSS payload) + confirmation IDs
  4. Administration -> Feedback Inbox: display, XSS inert rendering, KPIs, filters & search
  5. Status triage persistence (Mark Reviewed -> reload -> persisted)
  6. PMO Org Box routing config persistence + restore default
  7. Real CSV downloads (sanitized vendor handoff vs full PMO internal)
  8. Desktop Receiver (/desktop/) feedback submission -> visible in Inbox under Desktop Receiver
  9. Mobile PWA (/mobile/ at 390x844) zero overflow, pre-pairing Feedback button, submission -> Mobile PWA
 10. Cleanup of test entries (backend DELETE + localStorage clear) & zero console/page errors
"""

import argparse
import csv
import functools
import http.server
import io
import json
import re
import secrets
import socketserver
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = REPO_ROOT / "site"
results = []

IGNORED = (
    "Failed to load resource",
    "net::ERR_",
    "/api/",
    "tile.openstreetmap",
    "arcgisonline",
    "maps.googleapis",
    "maps.gstatic",
    "mesonet.agron.iastate.edu",
    "api.weather.gov",
)

ANON_NOTICE_EXACT = (
    "Anonymous by default — your login and device identity are not attached "
    "unless you choose to include your name below."
)
DEFAULT_PMO_BOX = "aflcmc.hnit.emns.feedback@us.af.mil"
XSS_PAYLOAD = "<img src=x onerror=window.__xss=1>"


def record(ok, label, detail=""):
    results.append((bool(ok), label, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {label}" + (f" ({detail})" if detail else ""), flush=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def start_local_server():
    srv = ThreadedHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(SITE_DIR)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def attach_errors(page, label, errs):
    def on_console(msg):
        if msg.type == "error" and not any(k in msg.text for k in IGNORED):
            errs.append(f"[{label} console.error] {msg.text}")

    page.on("console", on_console)
    page.on("pageerror", lambda e: errs.append(f"[{label} pageerror] {e}"))


def setup_qa_context(browser, viewport):
    ctx = browser.new_context(viewport=viewport, accept_downloads=True)
    ctx.add_init_script("window.__QA_TEST_MODE__ = true;")

    def add_qa_header(route):
        hdrs = dict(route.request.headers)
        hdrs["x-qa-test"] = "1"
        route.continue_(headers=hdrs)

    ctx.route("**/api/alerts/feedback**", add_qa_header)
    ctx.route("**/*maps.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=b""))
    ctx.route("**/*maps.gstatic.com/**", lambda r: r.abort())
    return ctx


def unlock_console(page, base):
    page.goto(f"{base}/", wait_until="domcontentloaded")
    page.evaluate("""() => {
      sessionStorage.setItem('sheppard_eval_auth', '1');
      sessionStorage.setItem('sheppard_eval_code', 'LeMay');
      sessionStorage.setItem('sheppard_eval_autostart_tour', '0');
    }""")
    page.goto(f"{base}/console.html", wait_until="domcontentloaded")
    page.wait_for_selector("#sidebar-nav", timeout=15000)
    page.wait_for_timeout(400)


def nav_console(page, view):
    if page.locator("#admin-subnav.collapsed").count() > 0:
        page.click("#btn-admin-toggle")
        page.wait_for_timeout(150)
    page.click(f'#sidebar-nav .nav-item[data-view="{view}"], #admin-subnav .nav-item[data-view="{view}"]')
    page.wait_for_timeout(500)


def extract_fb_id(text):
    m = re.search(r"\bFB-\d{8}-[0-9A-F]{4,8}\b", text or "")
    return m.group(0) if m else ""


def submit_feedback_modal(page, trigger_sel, category, message, rating=None, contact=None):
    page.click(trigger_sel)
    page.wait_for_selector("#pa-feedback-modal.is-open", timeout=5000)
    page.click(f'#pa-feedback-modal [data-fb-category="{category}"]')
    if rating is not None:
        page.click(f'#pa-feedback-modal [data-fb-rating="{rating}"]')
    page.fill("#fb-message", message)
    if contact:
        page.click("#pa-fb-contact-details summary")
        page.wait_for_timeout(150)
        if contact.get("name"):
            page.fill("#fb-contact-name", contact["name"])
        if contact.get("unit"):
            page.fill("#fb-contact-unit", contact["unit"])
        if contact.get("info"):
            page.fill("#fb-contact-info", contact["info"])
    page.click("#fb-submit")
    page.wait_for_selector("#fb-confirmation:not([hidden])", timeout=10000)
    conf_text = page.locator("#fb-confirmation").inner_text()
    fb_id = extract_fb_id(conf_text)
    page.click("#fb-done")
    page.wait_for_timeout(250)
    return fb_id, conf_text


def backend_get_feedback(base):
    url = f"{base}/api/alerts/feedback"
    req = urllib.request.Request(url, headers={"Accept": "application/json", "X-QA-Test": "1"})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            ct = (r.headers.get("Content-Type") or "").lower()
            if r.status == 200 and "application/json" in ct:
                data = json.loads(r.read().decode("utf-8"))
                if isinstance(data, dict) and data.get("ok"):
                    return data
    except Exception:
        pass
    return None


def backend_delete_feedback(base, fb_id):
    url = f"{base}/api/alerts/feedback/{urllib.parse.quote(fb_id, safe='')}"
    req = urllib.request.Request(url, method="DELETE", headers={"Accept": "application/json", "X-QA-Test": "1"})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            return r.status == 200
    except urllib.error.HTTPError as e:
        return e.code == 404
    except Exception:
        return False


def main():
    ap = argparse.ArgumentParser(description="Verify Ping Alert System Feedback & PMO Feedback Inbox")
    ap.add_argument("base_url", nargs="?", default="", help="Optional target base URL (otherwise serves site/ statically)")
    ap.add_argument("--base-url", dest="base_url_opt", default="")
    args = ap.parse_args()
    base = (args.base_url_opt or args.base_url).rstrip("/")

    srv = None
    if not base:
        srv, base = start_local_server()

    marker = f"QA-FB-{secrets.token_hex(4).upper()}"
    created_ids = []
    errs = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()

            # 1. Viewport layout & overflow checks on Console (1440x900, 1366x768, 1024x768)
            for vw, vh in ((1440, 900), (1366, 768), (1024, 768)):
                vctx = setup_qa_context(browser, {"width": vw, "height": vh})
                vpage = vctx.new_page()
                attach_errors(vpage, f"console-{vw}x{vh}", errs)
                unlock_console(vpage, base)
                ov = vpage.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
                record(ov["sw"] <= ov["iw"], f"Console {vw}x{vh}: zero horizontal overflow", f"scrollWidth={ov['sw']} innerWidth={ov['iw']}")
                placement = vpage.evaluate("""() => ({
                  headerManual: document.querySelectorAll('.topbar-right #btn-header-manual').length,
                  sidebarManual: document.querySelectorAll('#btn-sidebar-manual').length,
                  sidebarFeedback: document.querySelectorAll('.sidebar-footer-actions #btn-sidebar-feedback').length,
                  headerFeedback: document.querySelectorAll('#btn-header-feedback').length
                })""")
                record(placement["headerManual"] == 1 and placement["sidebarManual"] == 0,
                       f"Console {vw}x{vh}: exactly 1 User's Manual trigger in the top header and 0 in the sidebar",
                       str(placement))
                record(placement["sidebarFeedback"] == 1 and placement["headerFeedback"] == 0,
                       f"Console {vw}x{vh}: exactly 1 System Feedback trigger in the sidebar footer and 0 in the top header",
                       str(placement))
                if vw >= 1121 and vpage.locator(".app-shell.sidebar-collapsed").count() > 0:
                    vpage.click("#btn-collapse-sidebar")
                    vpage.wait_for_timeout(200)
                sb = vpage.locator("#btn-sidebar-feedback")
                sb_box = sb.bounding_box() if sb.count() else None
                sb_ok = sb.count() == 1 and sb.is_visible() and sb_box is not None and (sb_box["x"] + sb_box["width"] <= vw + 1)
                record(sb_ok, f"Console {vw}x{vh}: sidebar #btn-sidebar-feedback visible within viewport", str(sb_box))
                if vw >= 1121:
                    layout = vpage.evaluate("""() => {
                      const fb = document.getElementById('btn-sidebar-feedback').getBoundingClientRect();
                      const mob = document.getElementById('btn-mobile-quick').getBoundingClientRect();
                      const out = document.getElementById('btn-sidebar-signout').getBoundingClientRect();
                      const row = document.querySelector('.sidebar-footer-actions').getBoundingClientRect();
                      return {
                        fbW: Math.round(fb.width), rowW: Math.round(row.width),
                        fbAbove: fb.bottom <= mob.top + 1 && fb.bottom <= out.top + 1,
                        sameRow: Math.abs(mob.top - out.top) < 2,
                        mobW: Math.round(mob.width), outW: Math.round(out.width),
                        gap: Math.round(out.left - mob.right)
                      };
                    }""")
                    balanced = (
                        layout["fbAbove"] and layout["sameRow"]
                        and layout["fbW"] >= layout["rowW"] - 2
                        and abs(layout["mobW"] - layout["outW"]) <= 2
                        and 0 <= layout["gap"] <= 8
                    )
                    record(balanced, f"Console {vw}x{vh}: sidebar footer is balanced (full-width System Feedback above equal Mobile and Sign Out)", str(layout))
                vctx.close()

            # 2. Main Console E2E context (shared origin keeps localStorage across /console.html, /desktop/, /mobile/)
            ctx = setup_qa_context(browser, {"width": 1440, "height": 900})
            page = ctx.new_page()
            attach_errors(page, "console-e2e", errs)
            unlock_console(page, base)

            # Open modal from topbar, check notices & empty validation
            page.click("#btn-sidebar-feedback")
            page.wait_for_selector("#pa-feedback-modal.is-open", timeout=5000)
            modal_txt = page.locator("#pa-feedback-modal").inner_text()
            record(ANON_NOTICE_EXACT in modal_txt, "Feedback modal displays exact anonymous-by-default notice")
            record("AFLCMC/HNIT EMNS Program Office" in modal_txt and "without PMO review and sanitization" in modal_txt,
                   "Feedback modal displays Air Force PMO boundary governance note")

            # Empty submission blocked (no category, empty message)
            page.click("#fb-submit")
            page.wait_for_timeout(250)
            err_vis_1 = page.locator("#fb-error").is_visible()
            still_open_1 = page.locator("#pa-feedback-modal.is-open").count() == 1
            # Select category but keep empty message
            page.click('#pa-feedback-modal [data-fb-category="good"]')
            page.click("#fb-submit")
            page.wait_for_timeout(250)
            err_vis_2 = page.locator("#fb-error").is_visible()
            still_open_2 = page.locator("#pa-feedback-modal.is-open").count() == 1
            record(err_vis_1 and still_open_1 and err_vis_2 and still_open_2,
                   "Empty message / missing category blocks submission with inline error and keeps modal open")
            page.click("#fb-cancel")
            page.wait_for_timeout(200)

            # Submit 3 entries from console
            id_good, conf_good = submit_feedback_modal(
                page, "#btn-sidebar-feedback", "good",
                f"{marker} Console QRC launch flow works smoothly.", rating=5
            )
            if id_good:
                created_ids.append(id_good)
            record(bool(id_good) and "Submitted anonymously" in conf_good,
                   "Anonymous 'good' console submission confirmed with ID", f"{id_good}")

            id_ugly, conf_ugly = submit_feedback_modal(
                page, "#btn-sidebar-feedback", "ugly",
                f"{marker} Filter controls could be spaced more evenly."
            )
            if id_ugly:
                created_ids.append(id_ugly)
            record(bool(id_ugly) and "Submitted anonymously" in conf_ugly,
                   "Anonymous 'ugly' console submission confirmed with ID", f"{id_ugly}")

            xss_name = f"{XSS_PAYLOAD} {marker}"
            id_bad, conf_bad = submit_feedback_modal(
                page, "#btn-sidebar-feedback", "bad",
                f"{marker} Named bug report with email leak test qa.leak@example.mil and phone 940-555-0199.",
                rating=2,
                contact={"name": xss_name, "unit": "82 TRW QA", "info": "qa.contact@us.af.mil"},
            )
            if id_bad:
                created_ids.append(id_bad)
            record(bool(id_bad) and "Submitted with your contact details" in conf_bad,
                   "Named 'bad' console submission confirmed with ID and contact details", f"{id_bad}")

            # Open Administration -> Feedback Inbox via sidebar
            nav_console(page, "admin-feedback")
            page.wait_for_selector("#fbi-list .fbi-card", timeout=8000)
            page.wait_for_timeout(300)

            list_txt = page.locator("#fbi-list").inner_text()
            all_three = all(fid and fid in list_txt for fid in (id_good, id_ugly, id_bad))
            record(all_three, "Feedback Inbox displays all three console submissions", f"{id_good}, {id_ugly}, {id_bad}")

            xss_state = page.evaluate("""() => ({
              xssVar: typeof window.__xss,
              imgCount: document.querySelectorAll('#fbi-list img').length,
              textHasPayload: (document.getElementById('fbi-list')?.innerText || '').includes('<img src=x onerror=window.__xss=1>')
            })""")
            record(xss_state["xssVar"] == "undefined" and xss_state["imgCount"] == 0 and xss_state["textHasPayload"],
                   "XSS payload renders as inert text (no script execution, no injected <img>)", str(xss_state))

            # Filters & search
            page.select_option("#fbi-filter-category", "ugly")
            page.wait_for_timeout(200)
            ugly_ids = page.evaluate("() => [...document.querySelectorAll('#fbi-list .fbi-card')].map(c => c.getAttribute('data-fb-id'))")
            record(id_ugly in ugly_ids and id_good not in ugly_ids and id_bad not in ugly_ids,
                   "Category filter narrows list to matching category", str(ugly_ids))

            page.select_option("#fbi-filter-category", "all")
            page.select_option("#fbi-filter-surface", "console")
            page.fill("#fbi-search", marker)
            page.wait_for_timeout(200)
            filt_ids = page.evaluate("() => [...document.querySelectorAll('#fbi-list .fbi-card')].map(c => c.getAttribute('data-fb-id'))")
            record(id_good in filt_ids and id_ugly in filt_ids and id_bad in filt_ids,
                   "Surface filter + search by marker displays matching console items", str(filt_ids))

            # Clear search/filters
            page.fill("#fbi-search", "")
            page.select_option("#fbi-filter-surface", "all")
            page.wait_for_timeout(200)

            # Mark Reviewed -> reload -> verify persisted
            page.click(f'#fbi-list .fbi-card[data-fb-id="{id_good}"] [data-fb-action="reviewed"]')
            page.wait_for_timeout(500)
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#sidebar-nav", timeout=15000)
            page.wait_for_timeout(400)
            nav_console(page, "admin-feedback")
            page.wait_for_selector(f'#fbi-list .fbi-card[data-fb-id="{id_good}"]', timeout=8000)
            rev_status = page.locator(f'#fbi-list .fbi-card[data-fb-id="{id_good}"] .fbi-status-badge').inner_text().strip().lower()
            record(rev_status == "reviewed", "Mark Reviewed status persists across page reload", rev_status)

            # Change PMO Org Box -> Save -> reload -> verify -> restore default -> reload -> verify
            test_pmo = "qa-pmo-routing-test@us.af.mil"
            page.fill("#fbi-pmo-box", test_pmo)
            page.click("#fbi-save-routing")
            page.wait_for_timeout(600)
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#sidebar-nav", timeout=15000)
            page.wait_for_timeout(400)
            nav_console(page, "admin-feedback")
            page.wait_for_selector("#fbi-pmo-box", timeout=8000)
            page.wait_for_timeout(400)
            got_pmo = page.locator("#fbi-pmo-box").input_value()
            record(got_pmo == test_pmo, "PMO Org Box routing change persists across reload", got_pmo)

            page.fill("#fbi-pmo-box", DEFAULT_PMO_BOX)
            page.click("#fbi-save-routing")
            page.wait_for_timeout(600)
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#sidebar-nav", timeout=15000)
            page.wait_for_timeout(400)
            nav_console(page, "admin-feedback")
            page.wait_for_selector("#fbi-pmo-box", timeout=8000)
            page.wait_for_timeout(400)
            restored_pmo = page.locator("#fbi-pmo-box").input_value()
            record(restored_pmo == DEFAULT_PMO_BOX, "PMO Org Box restored to default and persisted across reload", restored_pmo)

            # CSV Export downloads (Sanitized & Full)
            with page.expect_download(timeout=10000) as dl_san_info:
                page.click("#fbi-export-sanitized")
            dl_san = dl_san_info.value
            san_path = dl_san.path()
            san_content = Path(san_path).read_text(encoding="utf-8") if san_path else ""
            san_rows = list(csv.reader(io.StringIO(san_content)))
            san_header = san_rows[0] if san_rows else []
            san_ok = (
                dl_san.suggested_filename == "ping-alert-feedback-sanitized.csv"
                and "contactName" not in san_header
                and "contactUnit" not in san_header
                and "contactInfo" not in san_header
                and XSS_PAYLOAD not in san_content
                and "qa.contact@us.af.mil" not in san_content
                and "qa.leak@example.mil" not in san_content
                and "940-555-0199" not in san_content
                and "[redacted]" in san_content
            )
            record(san_ok, "Sanitized CSV download has correct filename, omits contact fields, and redacts PII",
                   f"file={dl_san.suggested_filename} cols={len(san_header)}")

            with page.expect_download(timeout=10000) as dl_full_info:
                page.click("#fbi-export-full")
            dl_full = dl_full_info.value
            full_path = dl_full.path()
            full_content = Path(full_path).read_text(encoding="utf-8") if full_path else ""
            full_rows = list(csv.reader(io.StringIO(full_content)))
            full_header = full_rows[0] if full_rows else []
            full_ok = (
                dl_full.suggested_filename == "ping-alert-feedback-pmo-full.csv"
                and "contactName" in full_header
                and "contactUnit" in full_header
                and "contactInfo" in full_header
                and XSS_PAYLOAD in full_content
                and "qa.contact@us.af.mil" in full_content
            )
            record(full_ok, "Full PMO CSV download has correct filename and includes contact details",
                   f"file={dl_full.suggested_filename} cols={len(full_header)}")

            # 3. Desktop Receiver (/desktop/) submission
            dpage = ctx.new_page()
            attach_errors(dpage, "desktop", errs)
            dpage.goto(f"{base}/desktop/", wait_until="domcontentloaded")
            dpage.evaluate("""() => {
              sessionStorage.setItem('sheppard_eval_auth', '1');
              sessionStorage.setItem('sheppard_eval_code', 'LeMay');
            }""")
            dpage.goto(f"{base}/desktop/", wait_until="domcontentloaded")
            dpage.wait_for_selector("#receiver-app:not([hidden])", timeout=10000)
            dpage.wait_for_timeout(400)
            dov = dpage.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            record(dpage.locator("#btn-header-feedback").is_visible() and dov["sw"] <= dov["iw"],
                   "Desktop Receiver: Feedback button visible with zero horizontal overflow", str(dov))
            id_desk, conf_desk = submit_feedback_modal(
                dpage, "#btn-header-feedback", "idea",
                f"{marker} Desktop workstation receiver suggestion."
            )
            if id_desk:
                created_ids.append(id_desk)
            record(bool(id_desk) and "Submitted anonymously" in conf_desk,
                   "Desktop Receiver anonymous feedback submitted", f"{id_desk}")
            dpage.close()

            # Verify desktop submission in Console Feedback Inbox
            page.bring_to_front()
            nav_console(page, "admin-feedback")
            page.wait_for_timeout(500)
            page.select_option("#fbi-filter-surface", "desktop")
            page.fill("#fbi-search", marker)
            page.wait_for_timeout(250)
            desk_txt = page.locator("#fbi-list").inner_text()
            record(bool(id_desk) and id_desk in desk_txt and "Desktop Receiver" in desk_txt,
                   "Desktop Receiver feedback appears in Console Inbox under Desktop Receiver", id_desk)

            # 4. Mobile PWA (/mobile/ at 390x844)
            mpage = ctx.new_page()
            mpage.set_viewport_size({"width": 390, "height": 844})
            attach_errors(mpage, "mobile", errs)
            mpage.goto(f"{base}/mobile/", wait_until="domcontentloaded")
            mpage.wait_for_selector("#mob-feedback-btn", timeout=10000)
            mpage.wait_for_timeout(400)
            mov = mpage.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            m_vis = mpage.locator("#mob-feedback-btn").is_visible()
            record(m_vis and mov["sw"] <= mov["iw"],
                   "Mobile PWA 390x844: Feedback button visible pre-pairing with zero horizontal overflow", str(mov))
            id_mob, conf_mob = submit_feedback_modal(
                mpage, "#mob-feedback-btn", "good",
                f"{marker} Mobile PWA pre-pairing feedback."
            )
            if id_mob:
                created_ids.append(id_mob)
            record(bool(id_mob) and "Submitted anonymously" in conf_mob,
                   "Mobile PWA anonymous feedback submitted", f"{id_mob}")
            mpage.close()

            # Verify mobile submission in Console Feedback Inbox
            page.bring_to_front()
            nav_console(page, "admin-feedback")
            page.wait_for_timeout(500)
            page.select_option("#fbi-filter-surface", "mobile")
            page.fill("#fbi-search", marker)
            page.wait_for_timeout(250)
            mob_txt = page.locator("#fbi-list").inner_text()
            record(bool(id_mob) and id_mob in mob_txt and "Mobile PWA" in mob_txt,
                   "Mobile PWA feedback appears in Console Inbox under Mobile PWA", id_mob)

            # 5. Cleanup (backend DELETE if live + localStorage clear)
            live_data = backend_get_feedback(base)
            if live_data is not None:
                ids_to_del = set(created_ids)
                for it in live_data.get("items", []):
                    if marker in str(it.get("message", "")) or marker in str((it.get("optionalContact") or {}).get("name", "")):
                        if it.get("id"):
                            ids_to_del.add(it["id"])
                for fid in ids_to_del:
                    backend_delete_feedback(base, fid)
                after = backend_get_feedback(base)
                leftover = [it for it in (after or {}).get("items", []) if marker in str(it.get("message", ""))]
                record(len(leftover) == 0, "Backend cleanup removed all QA feedback entries", f"deleted={len(ids_to_del)}")
            else:
                record(True, "Static server mode: no live backend entries to delete")

            page.evaluate("""() => {
              localStorage.removeItem('ping-alert-feedback-local-v1');
              localStorage.removeItem('ping-alert-feedback-config-local-v1');
            }""")
            ls_left = page.evaluate("() => localStorage.getItem('ping-alert-feedback-local-v1')")
            record(ls_left is None, "Local fallback storage cleaned up")

            ctx.close()
            browser.close()

        record(len(errs) == 0, "Zero console errors and zero page errors across run", "; ".join(errs[:5]) if errs else "clean")
    finally:
        if srv:
            srv.shutdown()

    passed = sum(1 for ok, _, _ in results if ok)
    print(f"\nRESULT: {passed}/{len(results)} passed", flush=True)
    for ok, lbl, det in results:
        if not ok:
            print(f"  FAIL: {lbl} — {det}", flush=True)
    sys.exit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    main()
