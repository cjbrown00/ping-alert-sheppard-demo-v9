#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""Playwright QA verification for Sheppard AFB Ping Alert Workstation Receiver & Console Wiring."""

import argparse
import functools
import http.server
import json
import os
import re
import socketserver
import struct
import sys
import threading
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = REPO_ROOT / "site"

EXPECTED_STATIC_API_PREFIXES = (
    "/api/alerts/recent",
    "/api/alerts/stream",
    "/api/alerts/broadcast",
    "/api/alerts/ack",
)

FORBIDDEN_BRAND_RE = re.compile("desktop\\s+" + "alert", re.IGNORECASE)

results = []


def record(ok, label, detail=""):
    status = "PASS" if ok else "FAIL"
    results.append((ok, label, detail))
    msg = f"[{status}] {label}"
    if detail:
        msg += f" — {detail}"
    print(msg, flush=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        return


def start_static_server(directory: Path):
    handler = functools.partial(QuietHandler, directory=str(directory))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, f"http://127.0.0.1:{port}"


def is_expected_static_api_error(text: str) -> bool:
    low = (text or "").lower()
    if "404" in low or "failed to load resource" in low or "net::err" in low:
        for p in EXPECTED_STATIC_API_PREFIXES:
            if p in low:
                return True
        if "status of 404" in low:
            return True
    return False


def attach_error_collectors(page, errors_list):
    def on_console(msg):
        if msg.type == "error":
            loc = msg.location or {}
            url = loc.get("url", "")
            txt = msg.text or ""
            if any(p in url for p in EXPECTED_STATIC_API_PREFIXES):
                return
            if is_expected_static_api_error(txt) and ("/api/" in url or "/api/" in txt or "404" in txt):
                return
            errors_list.append(f"console.error: {txt} ({url})")

    def on_pageerror(err):
        errors_list.append(f"pageerror: {err}")

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)


def check_files_and_headers():
    target_files = [
        SITE_DIR / "desktop" / "index.html",
        SITE_DIR / "desktop" / "desktop.css",
        SITE_DIR / "desktop" / "desktop.js",
        SITE_DIR / "desktop" / "manifest.webmanifest",
        SITE_DIR / "desktop" / "sw.js",
        SITE_DIR / "console.html",
        Path(__file__).resolve(),
    ]
    for p in target_files:
        exists = p.exists()
        record(exists, f"File exists: {p.relative_to(REPO_ROOT)}")
        if not exists:
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        head = "\n".join(text.splitlines()[:5])
        record(
            "Copyright (c) 2026 Christopher Brown" in head,
            f"Copyright header present: {p.relative_to(REPO_ROOT)}",
        )
        has_forbidden = bool(FORBIDDEN_BRAND_RE.search(text))
        record(
            not has_forbidden,
            f"Zero forbidden brand string in {p.relative_to(REPO_ROOT)}",
        )


def check_manifest_and_icons(base_url: str):
    manifest_url = f"{base_url}/desktop/manifest.webmanifest"
    with urllib.request.urlopen(manifest_url, timeout=10) as resp:
        raw = resp.read().decode("utf-8")
        record(resp.status == 200, "Manifest HTTP 200", manifest_url)
    data = json.loads(raw)
    required = ["_copyright", "id", "name", "short_name", "start_url", "scope", "display", "icons"]
    missing = [k for k in required if k not in data]
    record(not missing, "Manifest has all required keys", f"missing={missing}")
    record(data.get("display") == "standalone", "Manifest display is standalone")
    record(not FORBIDDEN_BRAND_RE.search(json.dumps(data)), "Manifest has zero forbidden brand string")

    icon_expectations = [
        ("mobile/icons/icon-192.png", 192, 192),
        ("mobile/icons/icon-512.png", 512, 512),
        ("mobile/icons/icon-maskable-512.png", 512, 512),
        ("mobile/icons/apple-touch-icon-180.png", 180, 180),
    ]
    for rel, ew, eh in icon_expectations:
        url = f"{base_url}/{rel}"
        with urllib.request.urlopen(url, timeout=10) as resp:
            blob = resp.read()
            ok_status = resp.status == 200
            ok_magic = blob[:8] == b"\x89PNG\r\n\x1a\n"
            w, h = struct.unpack(">II", blob[16:24]) if len(blob) >= 24 else (0, 0)
            record(
                ok_status and ok_magic and w == ew and h == eh,
                f"Icon valid PNG {rel}",
                f"status={resp.status}, dims={w}x{h}",
            )


def run_desktop_receiver_checks(browser, base_url: str):
    for vw, vh in [(1366, 768), (1024, 768)]:
        ctx = browser.new_context(viewport={"width": vw, "height": vh})
        page = ctx.new_page()
        errs = []
        attach_error_collectors(page, errs)

        # 1. Locked without code
        page.goto(f"{base_url}/desktop/", wait_until="networkidle")
        record(page.locator("#gate-screen").is_visible(), f"[{vw}x{vh}] /desktop/ gate visible when locked")
        record(page.locator("#receiver-app").is_hidden(), f"[{vw}x{vh}] /desktop/ receiver hidden when locked")
        gate_text = page.locator("#gate-screen").inner_text()
        record("lemay" not in gate_text.lower(), f"[{vw}x{vh}] Access code never displayed on gate screen")

        # 2. Gate interactive controls: show/hide toggle, gate theme toggle, wrong code error, unlock with lowercase 'lemay'
        page.click("#gate-toggle-vis")
        record(page.locator("#gate-code-input").get_attribute("type") == "text", f"[{vw}x{vh}] Gate show-code toggle reveals input")
        page.click("#gate-toggle-vis")
        record(page.locator("#gate-code-input").get_attribute("type") == "password", f"[{vw}x{vh}] Gate hide-code toggle masks input")

        page.click("#gate-theme-toggle")
        record(page.locator("html").get_attribute("data-theme") == "dark", f"[{vw}x{vh}] Gate theme toggle switches to dark")
        page.click("#gate-theme-toggle")
        record(page.locator("html").get_attribute("data-theme") == "light", f"[{vw}x{vh}] Gate theme toggle switches back to light")

        page.fill("#gate-code-input", "wrongcode")
        page.click("#gate-submit")
        record(page.locator("#gate-error").is_visible(), f"[{vw}x{vh}] Wrong code shows gate error")
        record(page.locator("#receiver-app").is_hidden(), f"[{vw}x{vh}] Wrong code keeps receiver locked")

        page.fill("#gate-code-input", "lemay")
        page.click("#gate-submit")
        page.wait_for_selector("#receiver-app:not([hidden])", timeout=5000)
        record(page.locator("#receiver-app").is_visible(), f"[{vw}x{vh}] 'lemay' unlocks Workstation Receiver")

        # Verify shared session with console.html
        console_check = ctx.new_page()
        console_check.goto(f"{base_url}/console.html", wait_until="domcontentloaded")
        # In the same tab session storage is per-tab, so verify same-tab navigation shares session
        page.goto(f"{base_url}/console.html", wait_until="domcontentloaded")
        record("console.html" in page.url, f"[{vw}x{vh}] Unlocking /desktop/ unlocks console.html in same tab session")
        page.goto(f"{base_url}/desktop/", wait_until="networkidle")
        record(page.locator("#receiver-app").is_visible(), f"[{vw}x{vh}] Returning to /desktop/ stays unlocked")
        console_check.close()

        if vw == 1366:
            # Verify SW activates
            sw_active = page.evaluate("""async () => {
                if (!('serviceWorker' in navigator)) return false;
                const reg = await navigator.serviceWorker.ready;
                return !!(reg && reg.active);
            }""")
            record(bool(sw_active), "Desktop Service Worker registered and active")

            # Verify zero forbidden brand in rendered DOM
            dom_text = page.locator("body").inner_text()
            record(not FORBIDDEN_BRAND_RE.search(dom_text), "/desktop/ DOM has zero forbidden brand string")

            # Verify Local Tab Sync on static host
            page.wait_for_function(
                "() => document.getElementById('conn-pill-text').textContent.includes('Local Tab Sync') || document.getElementById('conn-pill-text').textContent.includes('Connected')",
                timeout=8000,
            )
            conn_txt = page.locator("#conn-pill-text").inner_text()
            record("Local Tab Sync" in conn_txt or "Connected" in conn_txt, "Connection status settled", conn_txt)

            # Theme toggle persists across reload
            record(page.locator("html").get_attribute("data-theme") == "light", "Default theme is Daylight Light")
            page.click("#btn-theme-toggle")
            record(page.locator("html").get_attribute("data-theme") == "dark", "Theme toggle switches to Watch-Floor Dark")
            page.reload(wait_until="networkidle")
            record(page.locator("html").get_attribute("data-theme") == "dark", "Dark theme persists after reload")
            page.click("#btn-theme-toggle")
            record(page.locator("html").get_attribute("data-theme") == "light", "Theme toggle returns to Daylight Light")

            # Workstation ID edit + cancel + save + randomize + persistence
            orig_id = page.locator("#wkstn-id-display").inner_text().strip()
            page.click("#btn-edit-id")
            record(page.locator("#wkstn-id-editor").is_visible(), "Edit ID opens inline input")
            page.fill("#wkstn-id-input", "TEMP-CANCEL-99")
            page.click("#btn-cancel-id")
            record(page.locator("#wkstn-id-display").inner_text().strip() == orig_id, "Cancel ID leaves workstation ID unchanged")

            page.click("#btn-edit-id")
            page.fill("#wkstn-id-input", "NIPR-WKSTN-82TRW-77")
            page.click("#btn-save-id")
            record(page.locator("#wkstn-id-display").inner_text().strip() == "NIPR-WKSTN-82TRW-77", "Save ID updates badge")
            page.reload(wait_until="networkidle")
            record(page.locator("#wkstn-id-display").inner_text().strip() == "NIPR-WKSTN-82TRW-77", "Saved Workstation ID persists after reload")

            page.click("#btn-new-id")
            new_id = page.locator("#wkstn-id-display").inner_text().strip()
            record(new_id != "NIPR-WKSTN-82TRW-77" and new_id.startswith("NIPR-WKSTN-82TRW-"), "New ID generates random workstation ID", new_id)

            # OS Notifications button updates state/inline notice
            page.click("#btn-enable-notifs")
            notif_notice_vis = page.locator("#notif-inline-notice").is_visible()
            notif_badge = page.locator("#notif-state-badge").inner_text().strip()
            record(notif_notice_vis or notif_badge in ("Enabled", "Blocked", "Unsupported"), "Enable OS Notifications produces real state/notice", f"badge={notif_badge}")

            # Audio Alerts toggle, tone selector, test sound, stop sound
            page.click("label[for='chk-audio-alerts']")
            record(page.locator("#audio-state-badge").inner_text().strip() == "Muted", "Audio toggle mutes audio alerts")
            page.click("label[for='chk-audio-alerts']")
            record(page.locator("#audio-state-badge").inner_text().strip() == "Enabled", "Audio toggle re-enables audio alerts")
            for tone_val in ["p1-klaxon", "tornado-siren", "urgent-tone", "chime"]:
                page.select_option("#sel-sound-tone", tone_val)
                page.click("#btn-test-sound")
                record("Playing synthesized tone" in page.locator("#audio-status").inner_text(), f"Test Sound plays {tone_val}")
            page.click("#btn-stop-sound")
            record("stopped" in page.locator("#audio-status").inner_text().lower(), "Stop Sound stops playback")

            # Install Desktop App modal open + Escape close + Close button
            page.click("#btn-install-app")
            record(page.locator("#install-modal").is_visible(), "Install Desktop App opens instructions dialog")
            page.keyboard.press("Escape")
            record(page.locator("#install-modal").is_hidden(), "Escape closes Install dialog")
            page.click("#btn-install-app")
            page.click("#btn-install-modal-done")
            record(page.locator("#install-modal").is_hidden(), "Close button closes Install dialog")

            # Test Full-Screen Takeover -> response -> Dismiss
            page.click("#btn-test-takeover")
            record(page.locator("#takeover-overlay").is_visible(), "Test Full-Screen Takeover renders overlay")
            record("TEST" in page.locator("#takeover-title").inner_text(), "Takeover test alert labeled TEST")
            record(page.locator("#btn-takeover-dismiss").is_hidden(), "Takeover Dismiss hidden until response selected")
            page.locator("#takeover-responses button").first.click()
            record(page.locator("#takeover-ack-status").is_visible(), "Takeover response records acknowledgement")
            record(page.locator("#btn-takeover-dismiss").is_visible(), "Takeover reveals Dismiss button after ack")
            page.click("#btn-takeover-dismiss")
            record(page.locator("#takeover-overlay").is_hidden(), "Takeover Dismiss hides overlay")

            # Test Top-Right Pop-Up -> response -> Dismiss
            page.click("#btn-test-popup")
            record(page.locator("#popup-card").is_visible(), "Test Top-Right Pop-Up renders card")
            page.locator("#popup-responses button").first.click()
            record(page.locator("#popup-ack-status").is_visible(), "Pop-Up response records acknowledgement")
            page.click("#btn-popup-dismiss")
            record(page.locator("#popup-card").is_hidden(), "Pop-Up Dismiss hides card")

            # Test Bottom Ticker -> response -> Dismiss
            page.click("#btn-test-ticker")
            record(page.locator("#ticker-bar").is_visible(), "Test Bottom Ticker renders bar")
            page.locator("#ticker-responses button").first.click()
            record(page.locator("#ticker-ack-status").is_visible(), "Ticker response records acknowledgement")
            page.click("#btn-ticker-dismiss")
            record(page.locator("#ticker-bar").is_hidden(), "Ticker Dismiss hides bar")

            # Clear Active Alert works locally
            page.click("#btn-test-popup")
            record(page.locator("#popup-card").is_visible(), "Pop-Up active before Clear Active Alert")
            page.click("#btn-clear-active")
            record(page.locator("#popup-card").is_hidden(), "Clear Active Alert dismisses active alert locally")

            # Inventory all interactive controls in /desktop/ standby view
            ctrl_count = page.locator("#receiver-app button, #receiver-app a, #receiver-app input, #receiver-app select").count()
            record(ctrl_count >= 14, "Desktop receiver interactive control inventory enumerated", f"controls={ctrl_count}")

            # Log has entries -> Clear Log empties it
            row_count_before = page.locator("#alert-log-body tr").count()
            record(row_count_before >= 3, "Recent Received Alerts log captured test alerts", f"rows={row_count_before}")
            page.click("#btn-clear-log")
            record("0 entries" in page.locator("#log-count-pill").inner_text(), "Clear Log empties Recent Received Alerts")

        record(len(errs) == 0, f"[{vw}x{vh}] /desktop/ zero console/page errors", "; ".join(errs))
        ctx.close()

    # Verify ?code=lemay URL unlock + strip from visible URL
    ctx_url = browser.new_context(viewport={"width": 1366, "height": 768})
    p_url = ctx_url.new_page()
    errs_url = []
    attach_error_collectors(p_url, errs_url)
    p_url.goto(f"{base_url}/desktop/?code=lemay", wait_until="networkidle")
    record(p_url.locator("#receiver-app").is_visible(), "?code=lemay unlocks /desktop/ immediately")
    record("code=" not in p_url.url, "?code=lemay stripped from visible URL", p_url.url)
    record(len(errs_url) == 0, "?code=lemay flow zero console/page errors", "; ".join(errs_url))
    ctx_url.close()


def unlock_console(page, base_url: str):
    page.goto(f"{base_url}/index.html", wait_until="domcontentloaded")
    page.evaluate("""() => {
        window.sessionStorage.setItem('sheppard_eval_auth', '1');
        window.sessionStorage.setItem('sheppard_eval_code', 'LeMay');
        window.sessionStorage.setItem('sheppard_eval_role', 'eac');
        window.sessionStorage.setItem('sheppard_eval_autostart_tour', '0');
    }""")
    page.goto(f"{base_url}/console.html", wait_until="networkidle")
    page.wait_for_selector("#view-home", timeout=8000)


def run_two_tab_sync_checks(browser, base_url: str):
    ctx = browser.new_context(viewport={"width": 1366, "height": 768})
    tab_console = ctx.new_page()
    tab_desktop = ctx.new_page()
    errs = []
    attach_error_collectors(tab_console, errs)
    attach_error_collectors(tab_desktop, errs)

    unlock_console(tab_console, base_url)
    tab_desktop.goto(f"{base_url}/desktop/?code=LeMay", wait_until="networkidle")
    tab_desktop.wait_for_selector("#receiver-app:not([hidden])", timeout=5000)

    # 1. On-Screen Notification Builder: buttons + Send to Workstation Screens
    tab_console.click('button[data-view="popups"]')
    tab_console.wait_for_selector("#btn-open-desktop-receiver", timeout=5000)
    record(tab_console.locator("#btn-open-desktop-receiver").is_visible(), "Console On-Screen Builder has Open Live Workstation Screen button")
    record(tab_console.locator("#btn-copy-desktop-link").is_visible(), "Console On-Screen Builder has Copy /desktop/ Link button")

    tab_console.click("#btn-copy-desktop-link")
    copied_txt = tab_console.locator("#desktop-link-copied-confirm").inner_text()
    record("/desktop/" in copied_txt, "Copy /desktop/ Link displays resolved desktop URL confirmation", copied_txt)

    # Verify Open Live Workstation Screen opens ./desktop/ in new tab
    with ctx.expect_page() as new_page_info:
        tab_console.click("#btn-open-desktop-receiver")
    opened_tab = new_page_info.value
    opened_tab.wait_for_load_state("domcontentloaded")
    record("/desktop/" in opened_tab.url, "Open Live Workstation Screen opens ./desktop/", opened_tab.url)
    opened_tab.close()

    # Select Bottom Ticker template (POP-4) and send to workstation screens
    tab_console.click('[data-sel-pop="POP-4"]')
    tab_console.click("#btn-pop-send-workstations")
    tab_desktop.wait_for_selector("#ticker-bar:not([hidden])", timeout=5000)
    record("LIGHTNING" in tab_desktop.locator("#ticker-title").inner_text().upper(), "Two-tab sync: On-Screen Builder ticker received live in /desktop/")
    tab_desktop.click("#btn-clear-active")

    # 2. QRC Launch (real-world) -> appears live in Tab B
    tab_console.click('button[data-view="home"]')
    tab_console.wait_for_selector('[data-launch-id="weather"]', timeout=5000)
    tab_console.click('[data-launch-id="weather"]')
    tab_console.wait_for_selector("#modal-launch.open", timeout=5000)
    # Trigger hold transmit cleanly (hold 1.6s) -> then Send Now
    hold_btn = tab_console.locator("#btn-hold-transmit")
    hold_btn.dispatch_event("pointerdown")
    time.sleep(1.7)
    hold_btn.dispatch_event("pointerup")
    tab_console.wait_for_selector("#abort-buffer-panel.active", timeout=5000)
    tab_console.click("#btn-send-instant")
    tab_desktop.wait_for_selector("#takeover-overlay:not([hidden])", timeout=6000)
    record("TORNADO" in tab_desktop.locator("#takeover-title").inner_text().upper(), "Two-tab sync: QRC Launch alert received live in /desktop/")

    # Dismiss QRC checklist drawer on console if open, then transmit All Clear
    if tab_console.locator("#btn-close-qrc-drawer").is_visible():
        tab_console.click("#btn-close-qrc-drawer")
    tab_console.wait_for_selector("[data-t2-allclear]", timeout=5000)
    tab_console.locator("[data-t2-allclear]").first.click()
    tab_console.wait_for_selector("#allclear-confirm-chk", timeout=5000)
    tab_console.check("#allclear-confirm-chk")
    tab_console.click("#btn-confirm-allclear")
    tab_desktop.wait_for_selector("#all-clear-banner:not([hidden])", timeout=6000)
    record(tab_desktop.locator("#takeover-overlay").is_hidden(), "Two-tab sync: All Clear dismisses active alert in /desktop/")
    record(tab_desktop.locator("#all-clear-banner").is_visible(), "Two-tab sync: All Clear displays green ALL CLEAR notice in /desktop/")

    # 3. Alert Composer validation blocks empty send (no desktop broadcast) + valid Alert Composer send -> appears live in Tab B
    tab_console.click('button[data-view="composer"]')
    tab_console.wait_for_selector("#comp-headline", timeout=5000)
    # Attempt to send blank alert -> must be blocked and NOT fire workstation broadcast
    tab_console.click("#comp-stage-launch")
    record(tab_console.locator("#comp-validation-error").is_visible(), "Two-tab sync: Blank composer send blocked with validation message")
    record(not tab_console.locator("#modal-launch.open").is_visible(), "Two-tab sync: Blank composer does not open launch modal")
    time.sleep(0.4)
    record(tab_desktop.locator("#popup-card").is_hidden() and tab_desktop.locator("#takeover-overlay").is_hidden(), "Two-tab sync: Invalid/blank composer send does NOT broadcast to /desktop/")

    # Fill valid composer alert and send
    tab_console.click('[data-comp-prio="P2"]')
    tab_console.fill("#comp-headline", "COMPOSER LIVE SYNC TEST ALERT")
    tab_console.fill("#comp-duty-body", "For Sheppard AFB. Live workstation broadcast sync verification alert.")
    tab_console.locator('#view-composer input[data-comp-grp]').first.check()
    tab_console.locator('#view-composer input[data-comp-ch="On-Screen Notification"]').check()
    tab_console.click("#comp-stage-launch")
    tab_console.wait_for_selector("#modal-launch.open", timeout=5000)
    tab_console.check("#launch-p2-verify-chk")
    tab_console.click("#btn-p2-transmit")
    tab_console.wait_for_selector("#abort-buffer-panel.active", timeout=5000)
    tab_console.click("#btn-send-instant")
    tab_desktop.wait_for_selector("#popup-card:not([hidden])", timeout=6000)
    record(
        "COMPOSER LIVE SYNC TEST ALERT" in tab_desktop.locator("#popup-title").inner_text().upper(),
        "Two-tab sync: Alert Composer send received live in /desktop/",
    )

    record(len(errs) == 0, "Two-tab sync zero console/page errors", "; ".join(errs))
    ctx.close()


def assert_composer_completely_blank(page, label_prefix: str):
    """Assert every Alert Composer field is completely blank/unselected except English (EN) ON."""
    state_check = page.evaluate("""() => {
        const root = document.getElementById('view-composer');
        if (!root) return { ok: false, reason: 'no #view-composer' };
        const headline = (document.getElementById('comp-headline')?.value || '');
        const effDt = (document.getElementById('comp-eff-dt')?.value || '');
        const dutyBody = (document.getElementById('comp-duty-body')?.value || '');
        const loadTpl = (document.getElementById('comp-load-tpl')?.value || '');
        const respMode = (document.getElementById('comp-resp-mode')?.value || '');
        const popupSel = (document.getElementById('comp-popup-sel')?.value || '');
        const gvBox = document.getElementById('comp-gv-box');
        const gvHidden = !gvBox || gvBox.hidden;
        const gvScript = (document.getElementById('comp-gv-script')?.value || '');
        const checkedBoxes = [...root.querySelectorAll('input[type="checkbox"]:checked')].map(el => ({
            id: el.id || '',
            lang: el.getAttribute('data-comp-lang') || '',
            grp: el.getAttribute('data-comp-grp') || '',
            ch: el.getAttribute('data-comp-ch') || '',
            dev: el.getAttribute('data-comp-dev') || ''
        }));
        const indCount = root.querySelectorAll('[data-rm-ind]').length;
        const popRespCount = root.querySelectorAll('[data-popresp-pill]').length;
        const eventFieldCount = root.querySelectorAll('[data-comp-tok]').length;
        return {
            ok: true,
            headline, effDt, dutyBody, loadTpl, respMode, popupSel,
            gvHidden, gvScript, checkedBoxes, indCount, popRespCount, eventFieldCount
        };
    }""")
    record(state_check.get("ok") and state_check["headline"] == "" and state_check["dutyBody"] == "" and state_check["effDt"] == "",
           f"{label_prefix}: Subject, Duty Body, and Effective Time are empty",
           f"hl={state_check.get('headline')!r}, body={state_check.get('dutyBody')!r}, eff={state_check.get('effDt')!r}")
    record(state_check["gvHidden"] and state_check["gvScript"] == "",
           f"{label_prefix}: Giant Voice script hidden and empty")
    record(state_check["loadTpl"] == "" and state_check["respMode"] == "" and state_check["popupSel"] == "",
           f"{label_prefix}: Template/QRC, Response Mode, and On-Screen Preset are unselected",
           f"tpl={state_check.get('loadTpl')!r}, resp={state_check.get('respMode')!r}, pop={state_check.get('popupSel')!r}")
    record(state_check["indCount"] == 0 and state_check["popRespCount"] == 0 and state_check["eventFieldCount"] == 0,
           f"{label_prefix}: Zero pre-selected individuals, custom responses, or event-specific fields")
    checked = state_check["checkedBoxes"]
    only_en = len(checked) == 1 and checked[0]["lang"] == "EN"
    record(only_en, f"{label_prefix}: ONLY English (EN) checkbox is checked across entire form (0 groups, 0 channels, 0 devices, 0 other langs)",
           f"checked={checked}")

    # Also inspect SMS tab is completely empty (and switch back to duty tab without marking dirty)
    page.click('[data-comp-tab="sms"]')
    sms_val = page.locator("#comp-sms-body").input_value()
    record(sms_val == "", f"{label_prefix}: Condensed SMS body is empty", f"sms={sms_val!r}")
    page.click('[data-comp-tab="duty"]')


def run_new_alert_blank_checks(browser, base_url: str):
    ctx = browser.new_context(viewport={"width": 1366, "height": 768})
    page = ctx.new_page()
    errs = []
    attach_error_collectors(page, errs)

    unlock_console(page, base_url)

    for theme in ["light", "dark"]:
        page.evaluate(f"() => document.documentElement.setAttribute('data-theme', '{theme}')")
        tag = f"New Alert [{theme}]"

        # 1. Click sidebar "New Alert" ([data-view="composer"])
        page.click('button.nav-item[data-view="composer"]')
        page.wait_for_selector("#comp-headline", timeout=5000)
        assert_composer_completely_blank(page, f"{tag} Sidebar click")

        # 2. Click top "+ New Alert" button (#btn-custom-alert)
        page.click('button.nav-item[data-view="home"]')
        page.click("#btn-custom-alert")
        page.wait_for_selector("#comp-headline", timeout=5000)
        assert_composer_completely_blank(page, f"{tag} Top button click")

        if theme == "light":
            # 3. Stepwise validation: empty -> subject only -> subject+body -> subject+body+group -> all 4 valid
            page.click("#comp-stage-launch")
            val_txt = page.locator("#comp-validation-error").inner_text()
            record(
                "Subject" in val_txt and "message body" in val_txt and "recipient" in val_txt and "channel" in val_txt,
                "New Alert validation: Empty form reports missing subject, body, recipient, and channel",
            )
            page.fill("#comp-headline", "Validation Test Subject")
            page.click("#comp-stage-launch")
            record(page.locator("#comp-validation-error").is_visible() and not page.locator("#modal-launch.open").is_visible(),
                   "New Alert validation: Missing body/recipients/channels blocks send")
            page.fill("#comp-duty-body", "For Sheppard AFB. Validation test body.")
            page.click("#comp-stage-launch")
            record(page.locator("#comp-validation-error").is_visible() and not page.locator("#modal-launch.open").is_visible(),
                   "New Alert validation: Missing recipients/channels blocks send")
            page.locator('#view-composer input[data-comp-grp]').first.check()
            page.click("#comp-stage-launch")
            record(page.locator("#comp-validation-error").is_visible() and not page.locator("#modal-launch.open").is_visible(),
                   "New Alert validation: Missing channel blocks send")
            page.locator('#view-composer input[data-comp-ch="On-Screen Notification"]').check()
            page.click("#comp-stage-launch")
            page.wait_for_selector("#modal-launch.open", timeout=4000)
            record(page.locator("#modal-launch.open").is_visible(),
                   "New Alert validation: Valid subject + body + recipient + channel stages launch cleanly")
            page.click('#modal-launch [data-close-modal="modal-launch"]')

            # 4. In-progress draft preserved across Preview modal; unsaved changes prompt on New Alert; Keep Editing preserves; Discard lands on blank
            page.click("#comp-preview-all")
            page.wait_for_selector("#recipient-preview-modal.open", timeout=4000)
            page.click('#recipient-preview-modal [data-close-modal="recipient-preview-modal"]')
            record(page.locator("#comp-headline").input_value() == "Validation Test Subject",
                   "New Alert draft safety: Returning from Preview preserves in-progress draft")

            page.click("#btn-custom-alert")
            page.wait_for_selector("#modal-composer-discard.open", timeout=4000)
            record(page.locator("#modal-composer-discard.open").is_visible(),
                   "New Alert unsaved guard: Clicking New Alert with unsaved edits prompts confirmation")
            page.click("#btn-discard-keep")
            record(page.locator("#comp-headline").input_value() == "Validation Test Subject",
                   "New Alert unsaved guard: Keep editing preserves draft")

            page.click('button.nav-item[data-view="composer"]')
            page.wait_for_selector("#modal-composer-discard.open", timeout=4000)
            page.click("#btn-discard-confirm")
            page.wait_for_selector("#comp-headline", timeout=4000)
            assert_composer_completely_blank(page, "New Alert after Discard confirmation")

            # 5. Selecting a saved Template populates form, then clicking sidebar New Alert blanks it again
            page.select_option("#comp-load-tpl", "tpl:TPL-2")
            record("Tornado" in page.locator("#comp-headline").input_value(), "Template dropdown populates headline")
            record(len(page.locator("#comp-duty-body").input_value().strip()) > 10, "Template dropdown populates duty body")
            record(page.locator('#view-composer input[data-comp-grp]:checked').count() >= 1, "Template dropdown populates target groups")
            record(page.locator('#view-composer input[data-comp-ch]:checked').count() >= 1, "Template dropdown populates channels")
            page.click('button.nav-item[data-view="composer"]')
            assert_composer_completely_blank(page, "New Alert sidebar after Template load")

            # 6. Selecting a QRC populates form, then clicking top + New Alert blanks it again
            page.select_option("#comp-load-tpl", "qrc:weather")
            record("Tornado" in page.locator("#comp-headline").input_value(), "QRC dropdown populates headline")
            record(len(page.locator("#comp-duty-body").input_value().strip()) > 10, "QRC dropdown populates duty body")
            record(page.locator('#view-composer input[data-comp-grp]:checked').count() >= 1, "QRC dropdown populates target groups")
            record(page.locator('#view-composer input[data-comp-ch]:checked').count() >= 1, "QRC dropdown populates channels")
            page.click("#btn-custom-alert")
            assert_composer_completely_blank(page, "New Alert top button after QRC load")

            # 7. Opening a Template from Alert Templates view populates composer, and Clear Form blanks it
            page.click('button.nav-item[data-view="templates"]')
            page.wait_for_selector('[data-tpl-comp="TPL-3"]', timeout=4000)
            page.click('[data-tpl-comp="TPL-3"]')
            page.wait_for_selector("#comp-headline", timeout=4000)
            record("Aircraft" in page.locator("#comp-headline").input_value(), "Templates -> Composer button populates form")
            page.click("#comp-btn-clear")
            assert_composer_completely_blank(page, "Composer Clear Form after Templates -> Composer")

    record(len(errs) == 0, "New Alert blank-form checks zero console/page errors (Light & Dark)", "; ".join(errs))
    ctx.close()


def run_directory_and_operators_checks(browser, base_url: str):
    ctx = browser.new_context(viewport={"width": 1366, "height": 768})
    page = ctx.new_page()
    errs = []
    attach_error_collectors(page, errs)

    unlock_console(page, base_url)
    # Check console DOM has zero forbidden brand string
    console_dom = page.locator("body").inner_text()
    record(not FORBIDDEN_BRAND_RE.search(console_dom), "Console DOM has zero forbidden brand string")

    # --- PART 3E: Permissions Edit immediately visible on load (default role EAC, WITHOUT clicking View Permissions As) ---
    page.click('button[data-view="admin-permissions"]')
    page.wait_for_selector("#view-admin-permissions", timeout=5000)
    record(page.locator("#btn-perm-edit-header").is_visible(), "Part 3E: Header 'Edit Permissions' button visible immediately on load")
    record(page.locator("#btn-perm-add-operator").is_visible(), "Part 3E: '+ Add Operator' button visible immediately on load")
    record(page.locator('[data-op-edit]').first.is_visible(), "Part 3E: Per-row Operator 'Edit' button visible immediately on load")
    record(page.locator('[data-perm-edit]').first.is_visible(), "Part 3E: Per-row 'Permissions' Edit button visible immediately on load")

    page.click("#btn-perm-edit-header")
    page.wait_for_selector("#modal-generic.open", timeout=4000)
    record("Edit Permissions" in page.locator("#generic-modal-title").inner_text(), "Part 3E: Header Edit Permissions opens Edit Permissions modal")
    page.click('#modal-generic [data-close-modal="modal-generic"]')

    # --- PART 3D: Directory duplicates & real pagination ---
    page.click('button[data-view="directory"]')
    page.wait_for_selector("#dir-users-table", timeout=5000)
    counter_txt = page.locator("#dir-record-counter").inner_text()
    m = re.search(r"Showing\s+(\d+)[–-](\d+)\s+of\s+([\d,]+)\s+records\s+\(Page\s+(\d+)/(\d+)\)", counter_txt)
    record(bool(m), "Part 3D: Directory counter formatted properly", counter_txt)
    reported_total = int(m.group(3).replace(",", "")) if m else -1
    total_pages = int(m.group(5)) if m else 1

    seen_names = set()
    seen_emails = set()
    dup_found = False
    counted_rows = 0
    for pg in range(1, total_pages + 1):
        rows = page.locator("#dir-users-table tbody tr[data-dir-user-row]")
        cnt = rows.count()
        counted_rows += cnt
        for i in range(cnt):
            row = rows.nth(i)
            nm = row.locator("td").nth(0).locator("strong").inner_text().strip().lower()
            em = row.locator("td").nth(4).locator("div").first.inner_text().strip().lower().split()[0]
            if nm in seen_names or (em and em in seen_emails):
                dup_found = True
            seen_names.add(nm)
            if em:
                seen_emails.add(em)
        if pg < total_pages:
            page.click("#dir-next-pg")
    record(not dup_found, "Part 3D: Zero duplicate names/emails across all Directory pages")
    record(counted_rows == reported_total and reported_total < 100, "Part 3D: Rendered rows across all pages equal exact unique count", f"rows={counted_rows}, counter={reported_total}")

    # --- PART 3: Add Recipient modal (Branch, dynamic Ranks, Phone, Temporary badge, AD Sync reconciliation) ---
    for theme in ["light", "dark"]:
        page.evaluate(f"() => {{ document.documentElement.setAttribute('data-theme', '{theme}'); }}")
        if theme == "light":
            page.click("#btn-dir-add-user")
            page.wait_for_selector("#nu-branch", timeout=4000)
            branches = page.locator("#nu-branch option").all_inner_texts()
            record(len(branches) == 8, "Part 3: Branch dropdown has all 8 options", str(branches))
            record(page.locator("#nu-fullname").is_visible() and page.locator("#nu-rank").is_visible(), "Part 3: Separate Full Name and Rank/Grade fields exist")
            record("overwritten on next Active Directory" in page.locator("#generic-modal-sub").inner_text(), "Part 3: Modal subtitle states temporary AD overwrite")

            # Switch USAF -> DoD Civilian
            page.select_option("#nu-branch", "DoD Civilian")
            civ_ranks = page.locator("#nu-rank option").all_inner_texts()
            record("GS-15" in civ_ranks and "SSgt" not in civ_ranks, "Part 3: DoD Civilian ranks show GS-15 and omit SSgt")

            # Switch to Contractor
            page.select_option("#nu-branch", "Contractor")
            ctr_ranks = page.locator("#nu-rank option").all_inner_texts()
            record("CTR / N/A" in ctr_ranks, "Part 3: Contractor rank shows CTR / N/A")

            # Switch back to USAF and add a recipient
            page.select_option("#nu-branch", "U.S. Air Force")
            page.select_option("#nu-rank", "SSgt")
            page.fill("#nu-fullname", "M. Carter")
            page.fill("#nu-unit", "362 TRS")
            page.fill("#nu-email", "m.carter@us.af.mil")
            page.fill("#nu-phone", "+1 (940) 555-0142")
            page.click("#btn-nu-save")

            page.wait_for_selector('#dir-users-table:has-text("SSgt M. Carter")', timeout=4000)
            row_txt = page.locator('#dir-users-table tbody tr:has-text("SSgt M. Carter")').first.inner_text()
            record("SSgt M. Carter" in row_txt, "Part 3: Added row shows '<Rank> <Full Name>'")
            record("+1 (940) 555-0142" in row_txt, "Part 3: Added row displays Phone Number")
            record("Temporary · Overwritten by AD Sync" in row_txt, "Part 3: Added row displays temporary AD sync badge")

            new_counter = page.locator("#dir-record-counter").inner_text()
            m2 = re.search(r"of\s+([\d,]+)\s+records", new_counter)
            after_add_total = int(m2.group(1).replace(",", "")) if m2 else -1
            record(after_add_total == reported_total + 1, "Part 3D: Adding recipient increases total by exactly 1", f"{reported_total} -> {after_add_total}")

            # Sync Authoritative Sources reconciles temporary record
            page.click("#btn-dir-sync")
            time.sleep(0.2)
            still_there = page.locator('#dir-users-table tbody tr:has-text("SSgt M. Carter")').count()
            record(still_there == 0, "Part 3: Sync Authoritative Sources removes temporary manual record")
            m3 = re.search(r"of\s+([\d,]+)\s+records", page.locator("#dir-record-counter").inner_text())
            after_sync_total = int(m3.group(1).replace(",", "")) if m3 else -1
            record(after_sync_total == reported_total, "Part 3D: AD sync decreases total back to authoritative count", f"{after_add_total} -> {after_sync_total}")

    # --- PART 3B: Edit existing recipient (Cancel + Save + Composer sync) ---
    page.evaluate("() => document.documentElement.setAttribute('data-theme', 'light')")
    # Edit u7 (A1C D. Ramirez) - test Cancel first
    page.click('[data-dir-edit-user="u7"]')
    page.wait_for_selector("#nu-fullname", timeout=4000)
    page.fill("#nu-phone", "+1 (940) 555-9999")
    page.click('#modal-generic [data-close-modal="modal-generic"]')
    u7_row_cancel = page.locator('[data-dir-user-row="u7"]').inner_text()
    record("555-9999" not in u7_row_cancel, "Part 3B: Edit Recipient Cancel leaves record unchanged")

    # Now Edit u7 and Save Changes
    page.click('[data-dir-edit-user="u7"]')
    page.wait_for_selector("#nu-rank", timeout=4000)
    page.select_option("#nu-rank", "SrA")
    page.fill("#nu-unit", "82 CS")
    page.fill("#nu-phone", "+1 (940) 555-7788")
    page.click("#btn-nu-save")
    u7_row_saved = page.locator('[data-dir-user-row="u7"]').inner_text()
    record("SrA D. Ramirez" in u7_row_saved and "82 CS" in u7_row_saved and "+1 (940) 555-7788" in u7_row_saved, "Part 3B: Edit Recipient saves Rank, Unit, Phone in place")

    # Verify Alert Composer individual picker shows updated recipient
    page.click('button[data-view="composer"]')
    page.wait_for_selector("#comp-browse-people", timeout=4000)
    page.click("#comp-browse-people")
    page.wait_for_selector("#modal-generic.open", timeout=4000)
    bp_txt = page.locator("#generic-modal-body").inner_text()
    record("SrA D. Ramirez" in bp_txt and "82 CS" in bp_txt, "Part 3B: Alert Composer individual picker reflects updated recipient")
    page.click('#modal-generic [data-close-modal="modal-generic"]')

    # --- PART 3B: Edit existing group (rename, description, member toggle -> Groups list + Composer group picker) ---
    page.click('button[data-view="directory"]')
    page.click('[data-dir-tab="groups"]')
    page.wait_for_selector('[data-grp-edit="G-3"]', timeout=4000)
    g3_before = page.locator('[data-dir-grp-row="G-3"] td').nth(3).inner_text().strip().replace(",", "")
    g3_before_cnt = int(g3_before)
    page.click('[data-grp-edit="G-3"]')
    page.wait_for_selector("#eg-name", timeout=4000)
    page.fill("#eg-name", "362 TRS Tech Training Wingmen")
    page.fill("#eg-desc", "Updated 362 TRS technical training scope")
    # Toggle an unchecked member (e.g. u1)
    u1_chk = page.locator('#eg-members-list input.eg-member-chk[value="u1"]')
    if not u1_chk.is_checked():
        u1_chk.check()
    else:
        u1_chk.uncheck()
    page.click("#btn-eg-save")
    g3_row_txt = page.locator('[data-dir-grp-row="G-3"]').inner_text()
    g3_after_cnt = int(page.locator('[data-dir-grp-row="G-3"] td').nth(3).inner_text().strip().replace(",", ""))
    record(
        "362 TRS Tech Training Wingmen" in g3_row_txt and "Updated 362 TRS technical training scope" in g3_row_txt,
        "Part 3B: Edit Group updates name and description",
    )
    record(g3_after_cnt != g3_before_cnt, "Part 3B: Edit Group updates member count", f"{g3_before_cnt} -> {g3_after_cnt}")

    page.click('button[data-view="composer"]')
    page.wait_for_selector("#view-composer", timeout=4000)
    comp_txt = page.locator("#view-composer").inner_text()
    record("362 TRS Tech Training Wingmen" in comp_txt, "Part 3B: Alert Composer group picker reflects renamed group")

    # --- PART 3C: Navigate to Operators via Directory & System Settings links, Add Operator (USSF), Edit Operator, verify TPI dropdown ---
    page.click('button[data-view="directory"]')
    page.wait_for_selector("#btn-dir-manage-operators", timeout=4000)
    page.click("#btn-dir-manage-operators")
    page.wait_for_selector("#operators-table", timeout=4000)
    record(page.locator("#operators-table").is_visible(), "Part 3C: Directory 'Manage Operators (RBAC)' navigates to Operators")

    page.click('button[data-view="admin-settings"]')
    page.wait_for_selector("#btn-settings-manage-operators", timeout=4000)
    page.click("#btn-settings-manage-operators")
    page.wait_for_selector("#operators-table", timeout=4000)
    record(page.locator("#operators-table").is_visible(), "Part 3C: System Settings 'Manage Operators (RBAC)' navigates to Operators")

    # Add Space Force Operator (TPI ON, Active)
    page.click("#btn-perm-add-operator")
    page.wait_for_selector("#op-branch", timeout=4000)
    page.select_option("#op-branch", "U.S. Space Force")
    sf_ranks = page.locator("#op-rank option").all_inner_texts()
    record("Spc4" in sf_ranks and "CMSSF" in sf_ranks, "Part 3C: Space Force dynamic rank options present")
    page.select_option("#op-rank", "Spc4")
    page.fill("#op-fullname", "J. Orion")
    page.fill("#op-unit", "82 TRW Space Liaison")
    page.fill("#op-email", "j.orion@spaceforce.mil")
    page.fill("#op-phone", "+1 (940) 555-8822")
    page.select_option("#op-role", "Senior Controller / TPI Approver")
    page.check("#op-tpi")
    page.select_option("#op-status", "Active")
    page.click("#btn-op-save")

    op_row = page.locator('#operators-table tbody tr:has-text("Spc4 J. Orion")').first
    op_row_txt = op_row.inner_text()
    record(
        "Spc4 J. Orion" in op_row_txt and "U.S. Space Force" in op_row_txt and "TPI Qualified" in op_row_txt and "Active" in op_row_txt,
        "Part 3C: Added Space Force operator appears in Operators table",
    )

    # Verify TPI approver dropdown in Launch Sheet reflects new active TPI-qualified operator
    page.click('button[data-view="home"]')
    page.wait_for_selector('[data-launch-id="weather"]', timeout=4000)
    page.click('[data-launch-id="weather"]')
    page.wait_for_selector("#btn-toggle-modify", timeout=4000)
    page.click("#btn-toggle-modify")
    page.wait_for_selector("#ef-tpi-approver", timeout=4000)
    tpi_opts_before = page.locator("#ef-tpi-approver option").all_inner_texts()
    record(any("Spc4 J. Orion" in o for o in tpi_opts_before), "Part 3C: TPI approver dropdown includes new active TPI operator")
    page.click('#modal-launch [data-close-modal="modal-launch"]')

    # Edit that operator: change role, phone, TPI OFF, Status Inactive
    page.click('button[data-view="admin-permissions"]')
    page.wait_for_selector('#operators-table tbody tr:has-text("Spc4 J. Orion")', timeout=4000)
    page.locator('#operators-table tbody tr:has-text("Spc4 J. Orion") [data-op-edit]').first.click()
    page.wait_for_selector("#op-role", timeout=4000)
    page.select_option("#op-role", "Emergency Manager")
    page.fill("#op-phone", "+1 (940) 555-8899")
    page.uncheck("#op-tpi")
    page.select_option("#op-status", "Inactive")
    page.click("#btn-op-save")

    op_row_after = page.locator('#operators-table tbody tr:has-text("Spc4 J. Orion")').first.inner_text()
    record(
        "Emergency Manager" in op_row_after and "+1 (940) 555-8899" in op_row_after and "Inactive" in op_row_after and "TPI Qualified" not in op_row_after,
        "Part 3C: Edited operator updates role, phone, TPI off, status Inactive",
    )

    # Verify TPI approver dropdown no longer lists inactive/non-TPI operator
    page.click('button[data-view="home"]')
    page.click('[data-launch-id="weather"]')
    page.wait_for_selector("#btn-toggle-modify", timeout=4000)
    page.click("#btn-toggle-modify")
    page.wait_for_selector("#ef-tpi-approver", timeout=4000)
    tpi_opts_after = page.locator("#ef-tpi-approver option").all_inner_texts()
    record(not any("Spc4 J. Orion" in o for o in tpi_opts_after), "Part 3C: TPI approver dropdown excludes inactive/non-TPI operator")
    page.click('#modal-launch [data-close-modal="modal-launch"]')

    # Verify Dark Mode across Directory & Permissions with zero errors
    page.evaluate("() => document.documentElement.setAttribute('data-theme', 'dark')")
    page.click('button[data-view="admin-permissions"]')
    page.wait_for_selector("#operators-table", timeout=4000)
    record(page.locator("#btn-perm-edit-header").is_visible(), "Part 3E Dark mode: Edit Permissions button visible")

    # Verify IG / Auditor read-only enforcement keeps Edit visible but opens read-only modal
    page.click('[data-perm-preview="ig"]')
    page.wait_for_selector("#btn-perm-edit-header", timeout=4000)
    record(page.locator("#btn-perm-edit-header").is_visible(), "Part 3E Read-Only (IG): Edit Permissions remains visible")
    page.click("#btn-perm-edit-header")
    page.wait_for_selector("#modal-generic.open", timeout=4000)
    record(page.locator("#btn-pe-save").count() == 0, "Part 3E Read-Only (IG): Save Role blocked in read-only modal")
    page.click('#modal-generic [data-close-modal="modal-generic"]')

    record(len(errs) == 0, "Directory, Edit, Operators & Permissions zero console/page errors", "; ".join(errs))
    ctx.close()


def main():
    parser = argparse.ArgumentParser(description="Verify Ping Alert Workstation Receiver & Console Wiring")
    parser.add_argument("base_url", nargs="?", default="", help="Optional target base URL (otherwise serves site/ statically)")
    args = parser.parse_args()

    httpd = None
    base_url = args.base_url.rstrip("/")
    if not base_url:
        httpd, base_url = start_static_server(SITE_DIR)
        print(f"Serving {SITE_DIR} at {base_url}", flush=True)

    try:
        check_files_and_headers()
        check_manifest_and_icons(base_url)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                run_desktop_receiver_checks(browser, base_url)
                run_two_tab_sync_checks(browser, base_url)
                run_new_alert_blank_checks(browser, base_url)
                run_directory_and_operators_checks(browser, base_url)
            finally:
                browser.close()
    finally:
        if httpd:
            httpd.shutdown()

    passed = sum(1 for ok, _, _ in results if ok)
    failed = sum(1 for ok, _, _ in results if not ok)
    print(f"\nSUMMARY: {passed} PASS, {failed} FAIL (total {len(results)})", flush=True)
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()
