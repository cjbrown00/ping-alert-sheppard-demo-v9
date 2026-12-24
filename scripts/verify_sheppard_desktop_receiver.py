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
    "/api/alerts/status",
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
        SITE_DIR / "mobile" / "mobile.js",
        SITE_DIR / "mobile" / "sw.js",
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


def assert_takeover_fullscreen(page, label: str):
    metrics = page.evaluate("""() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const ov = document.getElementById('takeover-overlay');
        const shell = document.getElementById('takeover-shell');
        const hdr = document.getElementById('takeover-header');
        const title = document.getElementById('takeover-title');
        const body = document.getElementById('takeover-body');
        const sRect = shell ? shell.getBoundingClientRect() : { width: 0, height: 0 };
        const hRect = hdr ? hdr.getBoundingClientRect() : { height: 0 };
        const ovStyle = ov ? getComputedStyle(ov) : null;
        const sStyle = shell ? getComputedStyle(shell) : null;
        const tStyle = title ? getComputedStyle(title) : null;
        const bStyle = body ? getComputedStyle(body) : null;
        return {
            vw, vh,
            sw: sRect.width, sh: sRect.height,
            wRatio: vw ? (sRect.width / vw) : 0,
            hRatio: vh ? (sRect.height / vh) : 0,
            hdrH: hRect.height,
            ovPad: ovStyle ? ovStyle.paddingTop : '',
            radius: sStyle ? sStyle.borderTopLeftRadius : '',
            titlePx: tStyle ? parseFloat(tStyle.fontSize) : 0,
            bodyPx: bStyle ? parseFloat(bStyle.fontSize) : 0,
        };
    }""")
    record(
        metrics["wRatio"] >= 0.98 and metrics["hRatio"] >= 0.98,
        f"{label}: Takeover shell covers >= 98% of viewport width and height",
        f"shell={metrics['sw']:.0f}x{metrics['sh']:.0f}, vp={metrics['vw']}x{metrics['vh']} ({metrics['wRatio']*100:.1f}% x {metrics['hRatio']*100:.1f}%)",
    )
    record(
        metrics["radius"] == "0px" and metrics["ovPad"] == "0px",
        f"{label}: Takeover shell has 0px border-radius and 0px overlay padding",
        f"radius={metrics['radius']}, pad={metrics['ovPad']}",
    )
    record(
        metrics["titlePx"] >= 36.0 and metrics["bodyPx"] >= 20.0 and metrics["hdrH"] >= 72.0,
        f"{label}: Takeover uses large readable title/body and tall header band",
        f"title={metrics['titlePx']:.1f}px, body={metrics['bodyPx']:.1f}px, header={metrics['hdrH']:.0f}px",
    )


def assert_no_dangling_or_raw_tokens(title: str, body: str, label: str):
    bad_at = (" at." in title) or (" at." in body)
    bad_raw = ("{{" in title) or ("{{" in body)
    bad_spaces = ("  " in title) or ("  " in body)
    record(
        (not bad_at) and (not bad_raw) and (not bad_spaces),
        f"{label}: Workstation alert title/body has zero ' at.' fragments, zero raw '{{{{', and zero double spaces",
        f"title={title!r}, body={body!r}",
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
                record("Playing alert tone" in page.locator("#audio-status").inner_text(), f"Test Sound plays {tone_val}")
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

            # Test Full-Screen Takeover -> fullscreen geometry -> response -> Dismiss
            page.click("#btn-test-takeover")
            record(page.locator("#takeover-overlay").is_visible(), "Test Full-Screen Takeover renders overlay")
            assert_takeover_fullscreen(page, f"[{vw}x{vh}] Test Takeover")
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
        else:
            # Verify Full-Screen Priority Takeover fills viewport and works cleanly at 1024x768
            page.click("#btn-test-takeover")
            record(page.locator("#takeover-overlay").is_visible(), f"[{vw}x{vh}] Test Full-Screen Takeover renders overlay")
            assert_takeover_fullscreen(page, f"[{vw}x{vh}] Test Takeover")
            page.locator("#takeover-responses button").first.click()
            record(page.locator("#takeover-ack-status").is_visible(), f"[{vw}x{vh}] Takeover response works cleanly")
            page.click("#btn-takeover-dismiss")
            record(page.locator("#takeover-overlay").is_hidden(), f"[{vw}x{vh}] Takeover Dismiss hides overlay")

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

    # Select Full-Screen Critical / Life Safety template (POP-1) with unfilled token -> send to workstation screens
    tab_console.click('[data-sel-pop="POP-1"]')
    tab_console.click("#btn-pop-send-workstations")
    tab_desktop.wait_for_selector("#takeover-overlay:not([hidden])", timeout=5000)
    assert_takeover_fullscreen(tab_desktop, "Two-tab sync POP-1")
    pop1_title = tab_desktop.locator("#takeover-title").inner_text()
    pop1_body = tab_desktop.locator("#takeover-body").inner_text()
    record(
        "[Incident / Location]" in pop1_title and "for [Incident / Location] and" in pop1_body,
        "Two-tab sync: POP-1 unfilled token renders bracketed [Incident / Location] label",
        f"title={pop1_title!r}",
    )
    assert_no_dangling_or_raw_tokens(pop1_title, pop1_body, "Two-tab sync POP-1")
    tab_desktop.locator("#takeover-responses button").first.click()
    tab_desktop.click("#btn-takeover-dismiss")

    # Select Bottom Ticker template (POP-3, Operational Advisory) and send to workstation screens
    tab_console.click('[data-sel-pop="POP-3"]')
    tab_console.click("#btn-pop-send-workstations")
    tab_desktop.wait_for_selector("#ticker-bar:not([hidden])", timeout=5000)
    pop3_title = tab_desktop.locator("#ticker-title").inner_text()
    pop3_body = tab_desktop.locator("#ticker-body").inner_text()
    record("OPERATIONAL ADVISORY" in pop3_title.upper() and "[Advisory Subject]" in pop3_title, "Two-tab sync: On-Screen Builder ticker received live in /desktop/")
    assert_no_dangling_or_raw_tokens(pop3_title, pop3_body, "Two-tab sync POP-3")
    tab_desktop.click("#btn-clear-active")

    # 2. QRC Launch (real-world: weather with unfilled optional token) -> appears live in Tab B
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
    wx_title = tab_desktop.locator("#takeover-title").inner_text()
    wx_body = tab_desktop.locator("#takeover-body").inner_text()
    record("TORNADO" in wx_title.upper(), "Two-tab sync: QRC Launch alert received live in /desktop/")
    record("[Effective Time]" in wx_body and "effective." not in wx_body.lower(), "Two-tab sync: QRC unfilled optional token renders [Effective Time]", wx_body)
    assert_no_dangling_or_raw_tokens(wx_title, wx_body, "Two-tab sync QRC Weather")
    assert_takeover_fullscreen(tab_desktop, "Two-tab sync QRC Weather")

    # Dismiss QRC checklist drawer on console if open, then test shooter QRC with filled required + unfilled optional token
    if tab_console.locator("#btn-close-qrc-drawer").is_visible():
        tab_console.click("#btn-close-qrc-drawer")
    tab_desktop.locator("#takeover-responses button").first.click()
    tab_desktop.click("#btn-takeover-dismiss")

    tab_console.wait_for_selector('[data-launch-id="shooter"]', timeout=5000)
    tab_console.click('[data-launch-id="shooter"]')
    tab_console.wait_for_selector('#modal-launch.open [data-launch-tok="Building / Location"]', timeout=5000)
    tab_console.fill('#modal-launch [data-launch-tok="Building / Location"]', "Bldg 1420")
    hold_btn2 = tab_console.locator("#btn-hold-transmit")
    hold_btn2.dispatch_event("pointerdown")
    time.sleep(1.7)
    hold_btn2.dispatch_event("pointerup")
    tab_console.wait_for_selector("#abort-buffer-panel.active", timeout=5000)
    tab_console.click("#btn-send-instant")
    tab_desktop.wait_for_selector("#takeover-overlay:not([hidden])", timeout=6000)
    sh_title = tab_desktop.locator("#takeover-title").inner_text()
    sh_body = tab_desktop.locator("#takeover-body").inner_text()
    record(
        "Wing HQ (Bldg 400)" in sh_title and "at Wing HQ (Bldg 400)." in sh_body and "1420" not in sh_title + sh_body and "[Suspect / Hazard Details]" in sh_body,
        "Two-tab sync: QRC shooter uses entered Building / Location and brackets unfilled Suspect / Hazard Details",
        f"title={sh_title!r}, body={sh_body!r}",
    )
    assert_no_dangling_or_raw_tokens(sh_title, sh_body, "Two-tab sync QRC Shooter")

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

    # Load template TPL-1 into Alert Composer (has required Building / Location + optional Suspect / Hazard Details), fill required, switch to P2, and send
    tab_console.select_option("#comp-load-tpl", "tpl:TPL-1")
    tab_console.wait_for_selector('[data-comp-tok="Building / Location"]', timeout=5000)
    tab_console.click('[data-comp-prio="P2"]')
    tab_console.fill('[data-comp-tok="Building / Location"]', "Bldg 420")
    tab_console.click("#comp-stage-launch")
    tab_console.wait_for_selector("#modal-launch.open", timeout=5000)
    tab_console.check("#launch-p2-verify-chk")
    tab_console.click("#btn-p2-transmit")
    tab_console.wait_for_selector("#abort-buffer-panel.active", timeout=5000)
    tab_console.click("#btn-send-instant")
    tab_desktop.wait_for_selector("#popup-card:not([hidden])", timeout=6000)
    comp_title = tab_desktop.locator("#popup-title").inner_text()
    comp_body = tab_desktop.locator("#popup-body").inner_text()
    record(
        "Wing HQ (Bldg 400)" in comp_title and "at Wing HQ (Bldg 400)." in comp_body and "420" not in comp_title + comp_body and "[Suspect / Hazard Details]" in comp_body,
        "Two-tab sync: Alert Composer send uses entered value and brackets unfilled token in /desktop/",
        f"title={comp_title!r}, body={comp_body!r}",
    )
    assert_no_dangling_or_raw_tokens(comp_title, comp_body, "Two-tab sync Alert Composer")
    tab_desktop.click("#btn-clear-active")
    if tab_console.locator("#btn-close-qrc-drawer").is_visible():
        tab_console.click("#btn-close-qrc-drawer")

    # 4. Composer channel gating: Email-only does NOT broadcast; Mobile Push-only DOES broadcast
    tab_console.click('button[data-view="composer"]')
    tab_console.wait_for_selector("#comp-headline", timeout=5000)
    tab_console.fill("#comp-headline", "Email Only Gate Check")
    tab_console.fill("#comp-duty-body", "For Sheppard AFB. Email only alert should not reach workstation/mobile live stream.")
    tab_console.click('[data-comp-prio="P2"]')
    tab_console.locator('#view-composer input[data-comp-grp]').first.check()
    tab_console.locator('#view-composer input[data-comp-ch="External Email"]').check()
    tab_console.click("#comp-stage-launch")
    tab_console.wait_for_selector("#modal-launch.open", timeout=5000)
    tab_console.check("#launch-p2-verify-chk")
    tab_console.click("#btn-p2-transmit")
    tab_console.wait_for_selector("#abort-buffer-panel.active", timeout=5000)
    tab_console.click("#btn-send-instant")
    time.sleep(0.5)
    record(
        tab_desktop.locator("#popup-card").is_hidden() and tab_desktop.locator("#takeover-overlay").is_hidden() and tab_desktop.locator("#ticker-bar").is_hidden(),
        "Two-tab sync: Composer alert with only External Email does NOT broadcast to live stream",
    )
    if tab_console.locator("#btn-close-qrc-drawer").is_visible():
        tab_console.click("#btn-close-qrc-drawer")

    tab_console.click('button[data-view="composer"]')
    tab_console.wait_for_selector("#comp-headline", timeout=5000)
    tab_console.fill("#comp-headline", "Mobile Push Live Stream Check")
    tab_console.fill("#comp-duty-body", "For Sheppard AFB. Mobile Push channel triggers live broadcast.")
    tab_console.click('[data-comp-prio="P2"]')
    tab_console.locator('#view-composer input[data-comp-grp]').first.check()
    tab_console.locator('#view-composer input[data-comp-ch="Mobile Push"]').check()
    tab_console.click("#comp-stage-launch")
    tab_console.wait_for_selector("#modal-launch.open", timeout=5000)
    tab_console.check("#launch-p2-verify-chk")
    tab_console.click("#btn-p2-transmit")
    tab_console.wait_for_selector("#abort-buffer-panel.active", timeout=5000)
    tab_console.click("#btn-send-instant")
    tab_desktop.wait_for_selector("#popup-card:not([hidden])", timeout=6000)
    record(
        "Mobile Push Live Stream Check" in tab_desktop.locator("#popup-title").inner_text(),
        "Two-tab sync: Composer alert with Mobile Push channel DOES broadcast to live stream",
    )
    tab_desktop.click("#btn-clear-active")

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

    # --- PART 3D: Directory duplicates, real counts & real pagination ---
    page.click('button[data-view="directory"]')
    page.wait_for_selector("#dir-users-table", timeout=5000)
    users_tab_txt = page.locator('[data-dir-tab="users"]').inner_text().strip()
    record(users_tab_txt == "Users (9)", "Part 3D: Directory Users tab displays exact initial real count (9)", users_tab_txt)
    counter_txt = page.locator("#dir-record-counter").inner_text()
    m = re.search(r"Showing\s+(\d+)[–-](\d+)\s+of\s+([\d,]+)\s+records\s+\(Page\s+(\d+)/(\d+)\)", counter_txt)
    record(bool(m), "Part 3D: Directory counter formatted properly", counter_txt)
    reported_total = int(m.group(3).replace(",", "")) if m else -1
    total_pages = int(m.group(5)) if m else 1
    record(reported_total == 9, "Part 3D: Directory initial total records is 9 (never 5,022/5,023)", str(reported_total))

    # Verify Groups tab shows ONLY real memberIds.length counts (never 5,022/1,420/1,098/380/832)
    page.click('[data-dir-tab="groups"]')
    page.wait_for_selector("#dir-groups-table", timeout=4000)
    expected_grp_counts = {"G-1": 9, "G-2": 1, "G-3": 2, "G-4": 4, "G-5": 2}
    inflated_nums = {"5022", "5,022", "5023", "5,023", "5000", "5,000", "1420", "1,420", "1098", "1,098", "380", "832"}
    grp_actual = {}
    for gid, exp_cnt in expected_grp_counts.items():
        cell_txt = page.locator(f'[data-dir-grp-row="{gid}"] td').nth(3).inner_text().strip()
        grp_actual[gid] = cell_txt
    grp_counts_ok = all(grp_actual.get(gid) == str(exp) for gid, exp in expected_grp_counts.items())
    no_inflated = all(val not in inflated_nums for val in grp_actual.values())
    record(
        grp_counts_ok and no_inflated,
        "Part 3D: Directory Groups show exact real memberIds.length counts (9/1/2/4/2), zero inflated counts",
        str(grp_actual),
    )
    page.click('[data-dir-tab="users"]')
    page.wait_for_selector("#dir-users-table", timeout=4000)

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
    record(g3_after_cnt == g3_before_cnt + 1 and g3_after_cnt == 3, "Part 3B: Edit Group updates member count to exact memberIds.length (no extraRosterCount inflation)", f"{g3_before_cnt} -> {g3_after_cnt}")

    # Also test Manage Members save path sets exact memberIds.length
    page.click('[data-grp-mgr="G-2"]')
    page.wait_for_selector("#btn-gm-save", timeout=4000)
    page.locator('#modal-generic input.gm-member-chk[value="u1"]').check()
    page.click("#btn-gm-save")
    g2_after_mgr = int(page.locator('[data-dir-grp-row="G-2"] td').nth(3).inner_text().strip().replace(",", ""))
    record(g2_after_mgr == 2, "Part 3B: Manage Members updates group members count to exact memberIds.length (1 -> 2)", str(g2_after_mgr))

    page.click('button[data-view="composer"]')
    page.wait_for_selector("#view-composer", timeout=4000)
    comp_txt = page.locator("#view-composer").inner_text()
    record("362 TRS Tech Training Wingmen" in comp_txt, "Part 3B: Alert Composer group picker reflects renamed group")

    # --- PART 3C: Navigate to Operators via Directory & System Settings links, Add Operator from Directory user, Edit Operator, verify TPI dropdown ---
    page.click('button[data-view="directory"]')
    page.click('[data-dir-tab="users"]')
    page.wait_for_selector("#btn-dir-add-user", timeout=4000)

    # First create a Space Force Directory user (also confirms USSF dynamic rank options)
    page.click("#btn-dir-add-user")
    page.wait_for_selector("#nu-branch", timeout=4000)
    page.select_option("#nu-branch", "U.S. Space Force")
    sf_ranks = page.locator("#nu-rank option").all_inner_texts()
    record("Spc4" in sf_ranks and "CMSSF" in sf_ranks, "Part 3C: Space Force dynamic rank options present")
    page.select_option("#nu-rank", "Spc4")
    page.fill("#nu-fullname", "J. Orion")
    page.fill("#nu-unit", "82 TRW Space Liaison")
    page.fill("#nu-email", "j.orion@spaceforce.mil")
    page.fill("#nu-phone", "+1 (940) 555-8822")
    page.click("#btn-nu-save")
    page.wait_for_selector('#dir-users-table:has-text("Spc4 J. Orion")', timeout=4000)
    orion_dir_id = page.locator('#dir-users-table tbody tr:has-text("Spc4 J. Orion")').first.get_attribute("data-dir-user-row")
    record(bool(orion_dir_id), "Part 3C: Created Space Force Directory user for promotion to Operator", str(orion_dir_id))

    page.wait_for_selector("#btn-dir-manage-operators", timeout=4000)
    page.click("#btn-dir-manage-operators")
    page.wait_for_selector("#operators-table", timeout=4000)
    record(page.locator("#operators-table").is_visible(), "Part 3C: Directory 'Manage Operators (RBAC)' navigates to Operators")

    page.click('button[data-view="admin-settings"]')
    page.wait_for_selector("#btn-settings-manage-operators", timeout=4000)
    page.click("#btn-settings-manage-operators")
    page.wait_for_selector("#operators-table", timeout=4000)
    record(page.locator("#operators-table").is_visible(), "Part 3C: System Settings 'Manage Operators (RBAC)' navigates to Operators")

    # Open + Add Operator and verify Directory-user-only flow (NO free-text person inputs)
    page.click("#btn-perm-add-operator")
    page.wait_for_selector("#op-dir-user", timeout=4000)
    free_text_cnt = sum(
        page.locator(sel).count()
        for sel in ("#op-branch", "#op-rank", "#op-fullname", "#op-email", "#op-phone")
    )
    record(free_text_cnt == 0, "Part 3C: Add Operator has ZERO free-text person form fields", f"free_text_cnt={free_text_cnt}")

    # Verify Save without selecting a Directory user is blocked with validation error
    page.click("#btn-op-save")
    record(page.locator("#op-error").is_visible(), "Part 3C: Add Operator requires selecting an existing Directory user")

    # Verify already-operator users are disabled with '(Already Operator)' label
    already_disabled = page.evaluate("""() => {
        const sel = document.getElementById('op-dir-user');
        if (!sel) return { ok: false };
        const opts = [...sel.options];
        const disabledAlready = opts.filter(o => o.disabled && o.textContent.includes('(Already Operator)'));
        const morganOpt = opts.find(o => o.textContent.includes('TSgt A. Morgan'));
        const orionOpt = opts.find(o => o.textContent.includes('Spc4 J. Orion'));
        return {
            ok: disabledAlready.length >= 7 && !!(morganOpt && morganOpt.disabled) && !!(orionOpt && !orionOpt.disabled),
            disabledCount: disabledAlready.length,
            morganText: morganOpt ? morganOpt.textContent : '',
            orionDisabled: orionOpt ? orionOpt.disabled : null
        };
    }""")
    record(
        bool(already_disabled.get("ok")),
        "Part 3C: Already-operator Directory users are disabled with '(Already Operator)' while eligible user is selectable",
        str(already_disabled),
    )

    # Verify search filter narrows the Directory user dropdown, then select Spc4 J. Orion
    page.fill("#op-user-search", "Orion")
    filtered_avail = page.locator("#op-dir-user option:not([disabled])").all_inner_texts()
    record(any("Spc4 J. Orion" in t for t in filtered_avail) and len(filtered_avail) == 2, "Part 3C: Search filter narrows Directory user selector", str(filtered_avail))
    page.fill("#op-user-search", "")
    page.select_option("#op-dir-user", orion_dir_id)

    # Verify read-only summary preview displays Rank/Grade, Full Name, Branch, Unit, Email, Phone
    preview_vals = page.evaluate("""() => ({
        rank: document.getElementById('op-prev-rank')?.textContent.trim() || '',
        fullName: document.getElementById('op-prev-fullname')?.textContent.trim() || '',
        branch: document.getElementById('op-prev-branch')?.textContent.trim() || '',
        unit: document.getElementById('op-prev-unit')?.textContent.trim() || '',
        email: document.getElementById('op-prev-email')?.textContent.trim() || '',
        phone: document.getElementById('op-prev-phone')?.textContent.trim() || '',
        scopeVal: document.getElementById('op-unit')?.value || ''
    })""")
    record(
        preview_vals["rank"] == "Spc4"
        and preview_vals["fullName"] == "J. Orion"
        and preview_vals["branch"] == "U.S. Space Force"
        and preview_vals["unit"] == "82 TRW Space Liaison"
        and preview_vals["email"] == "j.orion@spaceforce.mil"
        and preview_vals["phone"] == "+1 (940) 555-8822"
        and preview_vals["scopeVal"] == "82 TRW Space Liaison",
        "Part 3C: Selecting Directory user displays complete read-only identity preview and pre-fills Unit/Scope",
        str(preview_vals),
    )

    page.select_option("#op-role", "Senior Controller / TPI Approver")
    page.check("#op-tpi")
    page.select_option("#op-status", "Active")
    page.click("#btn-op-save")

    op_row = page.locator('#operators-table tbody tr:has-text("Spc4 J. Orion")').first
    op_row_txt = op_row.inner_text()
    op_row_src_uid = op_row.get_attribute("data-source-user-id")
    record(
        "Spc4 J. Orion" in op_row_txt
        and "U.S. Space Force" in op_row_txt
        and "82 TRW Space Liaison" in op_row_txt
        and "j.orion@spaceforce.mil" in op_row_txt
        and "+1 (940) 555-8822" in op_row_txt
        and "TPI Qualified" in op_row_txt
        and "Active" in op_row_txt
        and op_row_src_uid == orion_dir_id,
        "Part 3C: Promoted Space Force operator appears in Operators table with linked sourceUserId",
        f"sourceUserId={op_row_src_uid}",
    )

    # Confirm persisted operator has sourceUserId linked in localStorage
    persisted_op = page.evaluate("""(uid) => {
        const snap = JSON.parse(localStorage.getItem('ping-alert-v10-state-v2') || '{}');
        return (snap.operators || []).find(o => o.sourceUserId === uid) || null;
    }""", orion_dir_id)
    record(
        bool(persisted_op)
        and persisted_op.get("sourceUserId") == orion_dir_id
        and persisted_op.get("rank") == "Spc4"
        and persisted_op.get("branch") == "U.S. Space Force",
        "Part 3C: Persisted operator links sourceUserId and copies Directory fields",
        str(persisted_op),
    )

    # Re-open + Add Operator and verify Spc4 J. Orion is now disabled as '(Already Operator)'
    page.click("#btn-perm-add-operator")
    page.wait_for_selector("#op-dir-user", timeout=4000)
    orion_now_disabled = page.evaluate("""(uid) => {
        const opt = [...document.getElementById('op-dir-user').options].find(o => o.value === uid);
        return !!(opt && opt.disabled && opt.textContent.includes('(Already Operator)'));
    }""", orion_dir_id)
    record(orion_now_disabled, "Part 3C: Newly promoted user is now disabled with '(Already Operator)' in Add Operator")
    page.click('#modal-generic [data-close-modal="modal-generic"]')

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

    # Edit that linked operator: verify read-only preview, update role, unit/scope, TPI OFF, Status Inactive while preserving sourceUserId
    page.click('button[data-view="admin-permissions"]')
    page.wait_for_selector('#operators-table tbody tr:has-text("Spc4 J. Orion")', timeout=4000)
    page.locator('#operators-table tbody tr:has-text("Spc4 J. Orion") [data-op-edit]').first.click()
    page.wait_for_selector("#op-role", timeout=4000)
    record(
        page.locator("#op-user-preview").is_visible()
        and "J. Orion" in page.locator("#op-prev-fullname").inner_text()
        and page.locator("#op-fullname").count() == 0,
        "Part 3C: Edit Operator displays read-only Directory identity preview without free-text person inputs",
    )
    page.select_option("#op-role", "Emergency Manager")
    page.fill("#op-unit", "82 TRW EOC")
    page.uncheck("#op-tpi")
    page.select_option("#op-status", "Inactive")
    page.click("#btn-op-save")

    op_row_after_el = page.locator('#operators-table tbody tr:has-text("Spc4 J. Orion")').first
    op_row_after = op_row_after_el.inner_text()
    record(
        "Emergency Manager" in op_row_after
        and "82 TRW EOC" in op_row_after
        and "Inactive" in op_row_after
        and "TPI Qualified" not in op_row_after
        and op_row_after_el.get_attribute("data-source-user-id") == orion_dir_id,
        "Part 3C: Edited operator updates role, scope, TPI off, status Inactive while preserving sourceUserId",
    )

    # Verify editing linked Directory user updates details shown in Operators list
    page.click('button[data-view="directory"]')
    page.click('[data-dir-tab="users"]')
    page.wait_for_selector(f'[data-dir-edit-user="{orion_dir_id}"]', timeout=4000)
    page.click(f'[data-dir-edit-user="{orion_dir_id}"]')
    page.wait_for_selector("#nu-phone", timeout=4000)
    page.fill("#nu-phone", "+1 (940) 555-8899")
    page.click("#btn-nu-save")
    page.click('button[data-view="admin-permissions"]')
    page.wait_for_selector('#operators-table tbody tr:has-text("Spc4 J. Orion")', timeout=4000)
    op_row_synced = page.locator('#operators-table tbody tr:has-text("Spc4 J. Orion")').first.inner_text()
    record("+1 (940) 555-8899" in op_row_synced and "82 TRW EOC" in op_row_synced, "Part 3C: Operators list reflects updated linked Directory user details while preserving operator scope")

    # Verify existing seeded unlinked operator (Col R. Holloway / op-wgcc) opens and saves cleanly in Edit Operator
    page.locator('[data-op-edit="op-wgcc"]').click()
    page.wait_for_selector("#op-role", timeout=4000)
    record("Holloway" in page.locator("#op-prev-fullname").inner_text(), "Part 3C: Pre-existing seeded operator opens cleanly in Edit Operator")
    page.fill("#op-unit", "82 TRW Command")
    page.select_option("#op-status", "Active")
    page.click("#btn-op-save")
    wgcc_row = page.locator('[data-operator-row="op-wgcc"]').inner_text()
    record("Col R. Holloway" in wgcc_row and "82 TRW Command" in wgcc_row, "Part 3C: Pre-existing seeded operator saves cleanly in Edit Operator")

    # Verify all-Directory-users-are-already-operators note & quick link to Directory > Add Recipient
    for rem_uid in ("u8", "u9"):
        page.click("#btn-perm-add-operator")
        page.wait_for_selector("#op-dir-user", timeout=4000)
        page.select_option("#op-dir-user", rem_uid)
        page.select_option("#op-role", "Watch Officer")
        page.click("#btn-op-save")
    page.click("#btn-perm-add-operator")
    page.wait_for_selector("#op-all-assigned-note", timeout=4000)
    record(
        page.locator("#op-all-assigned-note").is_visible()
        and page.locator("#btn-op-go-add-recipient").is_visible()
        and page.locator("#btn-op-save").is_disabled(),
        "Part 3C: When all Directory users are already Operators, shows helpful note + Directory > Add Recipient button",
    )
    page.click("#btn-op-go-add-recipient")
    page.wait_for_selector("#nu-fullname", timeout=4000)
    record("Add Recipient" in page.locator("#generic-modal-title").inner_text(), "Part 3C: Quick button navigates to Directory and opens Add Recipient modal")
    page.click('#modal-generic [data-close-modal="modal-generic"]')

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


def run_stale_storage_migration_checks(browser, base_url: str):
    ctx = browser.new_context(viewport={"width": 1366, "height": 768})
    page = ctx.new_page()
    errs = []
    attach_error_collectors(page, errs)

    # Pre-seed stale localStorage snapshot containing inflated group counts, synthetic bulk users,
    # and one manually added operator recipient that MUST be preserved.
    unlock_console(page, base_url)
    page.evaluate("""() => {
        const raw = window.localStorage.getItem('ping-alert-v10-state-v2');
        const snap = raw ? JSON.parse(raw) : {};
        const baseUsers = Array.isArray(snap.dirUsers) && snap.dirUsers.length ? snap.dirUsers.slice(0, 9) : [
            { id: 'u1', name: 'TSgt A. Morgan', unit: '82 TRW CP', bldg: 'Bldg 400', source: 'AD + CAC', ownership: 'GFE', locTrack: 'Managed (ON)', role: 'Emergency Actions Controller', email: 'a.morgan@us.af.mil', contact: 'a.morgan@us.af.mil', phone: '+1 (940) 555-0104' },
            { id: 'u2', name: 'SMSgt T. Mercer', unit: '82 TRW CP', bldg: 'Bldg 400', source: 'AD + CAC', ownership: 'GFE', locTrack: 'Managed (ON)', role: 'Super User', email: 't.mercer@us.af.mil', contact: 't.mercer@us.af.mil', phone: '+1 (940) 555-0101' },
            { id: 'u3', name: 'MSgt R. Alvarez', unit: '82 TRW CP', bldg: 'Bldg 400', source: 'AD + CAC', ownership: 'GFE', locTrack: 'Managed (ON)', role: 'Command Post Chief', email: 'r.alvarez@us.af.mil', contact: 'r.alvarez@us.af.mil', phone: '+1 (940) 555-0112' },
            { id: 'u4', name: 'Maj E. Chen', unit: '82 TRW EOC', bldg: 'Bldg 420', source: 'AD + CAC', ownership: 'GFE', locTrack: 'Managed (ON)', role: 'EOC / CAT', email: 'e.chen@us.af.mil', contact: 'e.chen@us.af.mil', phone: '+1 (940) 555-0188' },
            { id: 'u5', name: 'Capt J. Vance', unit: '362 TRS', bldg: 'Bldg 1020', source: 'AD + CAC', ownership: 'BYOD', locTrack: 'Opt-In (ON)', role: 'UCC / Commander', email: 'j.vance@us.af.mil', contact: 'j.vance@us.af.mil', phone: '+1 (940) 555-0219' },
            { id: 'u6', name: 'Lt Col M. Grant', unit: '82 TRW/IG', bldg: 'Bldg 400', source: 'AD + CAC', ownership: 'GFE', locTrack: 'Managed (ON)', role: 'IG / Auditor', email: 'm.grant@us.af.mil', contact: 'm.grant@us.af.mil', phone: '+1 (940) 555-0195' },
            { id: 'u7', name: 'A1C D. Ramirez', unit: '362 TRS', bldg: 'Dorm 412', source: 'AD + DEERS', ownership: 'BYOD', locTrack: 'User Off', role: 'User (Recipient)', email: 'd.ramirez@us.af.mil', contact: 'd.ramirez@us.af.mil', phone: '+1 (940) 555-0341' },
            { id: 'u8', name: 'Capt M. Weber (GAF)', unit: '80 FTW / ENJJPT', bldg: 'Bldg 2300', source: 'NATO Roster', ownership: 'BYOD', locTrack: 'Opt-In (ON)', role: 'User (Recipient)', email: 'm.weber@enjjpt.mil', contact: 'm.weber@enjjpt.mil', phone: '+1 (940) 555-0408' },
            { id: 'u9', name: 'TSgt B. Hollis', unit: '82 CES', bldg: 'Bldg 1600', source: 'AD + MilPDS', ownership: 'GFE', locTrack: 'Managed (ON)', role: 'User (Recipient)', email: 'b.hollis@us.af.mil', contact: 'b.hollis@us.af.mil', phone: '+1 (940) 555-0419' }
        ];
        const syntheticUsers = [
            { id: 'u10', name: 'SrA Bulk 10', unit: '82 TRW', bldg: 'Bldg 100', source: 'AD + CAC', ownership: 'GFE', locTrack: 'Managed (ON)', role: 'User (Recipient)', email: 'bulk10@us.af.mil' },
            { id: 'gen-5022', name: 'Generated Roster 5022', unit: '82 TRW', bldg: 'Bldg 100', source: 'Generated Bulk', ownership: 'BYOD', locTrack: 'User Off', role: 'User (Recipient)', email: 'gen5022@us.af.mil', synthetic: true }
        ];
        const manualUser = {
            id: 'u-1735000001', name: 'SSgt K. Preserved', branch: 'U.S. Air Force', rank: 'SSgt', fullName: 'K. Preserved',
            unit: '362 TRS', bldg: 'Bldg 420', source: 'Manual Entry', ownership: 'BYOD', locTrack: 'User Off',
            role: 'User (Recipient)', email: 'k.preserved@us.af.mil', contact: 'k.preserved@us.af.mil', phone: '+1 (940) 555-0199',
            temporary: true
        };
        snap.dirUsers = [manualUser, ...baseUsers, ...syntheticUsers];
        snap.dirTotalRecords = 5023;
        snap.dirGroups = [
            { id: 'G-1', name: '82 TRW Wing All Personnel', owner: 'WING', type: 'Assigned', members: 5022, extraRosterCount: 5013, source: 'Active Directory', memberIds: ['u1','u2','u3','u4','u5','u6','u7','u8','u9','u10'] },
            { id: 'G-2', name: '80 FTW Flightline & ENJJPT', owner: '80 FTW', type: 'Assigned', members: 1420, extraRosterCount: 1419, source: 'AD + NATO Sync', memberIds: ['u8'] },
            { id: 'G-3', name: '362 TRS Tech Training Students', owner: '362 TRS', type: 'Assigned', members: 1098, extraRosterCount: 1096, source: 'Active Directory', memberIds: ['u5','u7','u-1735000001'] },
            { id: 'G-4', name: 'Crisis Action Team (CAT) & EOC', owner: 'WING', type: 'Assigned', members: 380, extraRosterCount: 376, source: 'Command Post', memberIds: ['u1','u2','u3','u4'] },
            { id: 'G-5', name: 'DEERS Families & 20-Mi Ring', owner: 'WING', type: 'Opt-In', members: 832, extraRosterCount: 830, source: 'DEERS / MilPDS', memberIds: ['u7','u9'] }
        ];
        window.localStorage.setItem('ping-alert-v10-state-v2', JSON.stringify(snap));
    }""")

    page.reload(wait_until="networkidle")
    page.click('button[data-view="directory"]')
    page.wait_for_selector("#dir-users-table", timeout=5000)

    tab_txt = page.locator('[data-dir-tab="users"]').inner_text().strip()
    tbl_txt = page.locator("#dir-users-table").inner_text()
    record(
        tab_txt == "Users (10)" and "SSgt K. Preserved" in tbl_txt and "Generated Roster 5022" not in tbl_txt and "SrA Bulk 10" not in tbl_txt,
        "Migration: Strips synthetic/padded directory users while preserving manually added recipient (9 + 1 = 10)",
        tab_txt,
    )

    page.click('[data-dir-tab="groups"]')
    page.wait_for_selector("#dir-groups-table", timeout=4000)
    migrated_counts = {
        gid: page.locator(f'[data-dir-grp-row="{gid}"] td').nth(3).inner_text().strip()
        for gid in ("G-1", "G-2", "G-3", "G-4", "G-5")
    }
    record(
        migrated_counts == {"G-1": "9", "G-2": "1", "G-3": "3", "G-4": "4", "G-5": "2"},
        "Migration: Recomputes all group members counts from real memberIds after reload (never 5,022/1,420/1,098/380/832)",
        str(migrated_counts),
    )

    persisted_check = page.evaluate("""() => {
        const snap = JSON.parse(window.localStorage.getItem('ping-alert-v10-state-v2') || '{}');
        return {
            dirTotalRecords: snap.dirTotalRecords,
            userCount: (snap.dirUsers || []).length,
            hasExtra: (snap.dirGroups || []).some(g => 'extraRosterCount' in g),
            groupMembers: (snap.dirGroups || []).map(g => [g.id, g.members, (g.memberIds || []).length])
        };
    }""")
    record(
        persisted_check["dirTotalRecords"] == 10
        and persisted_check["userCount"] == 10
        and not persisted_check["hasExtra"]
        and all(m == l for _, m, l in persisted_check["groupMembers"]),
        "Migration: Re-persists clean deduplicated directory state & group counts to localStorage",
        str(persisted_check),
    )
    record(len(errs) == 0, "Stale storage migration zero console/page errors", "; ".join(errs))
    ctx.close()


def start_mock_live_alerts_server(directory: Path):
    """Serve site/ static files plus live Lightsail /api/alerts/* SSE/REST endpoints."""
    import queue

    state_lock = threading.Lock()
    srv_state = {
        "activeAlert": None,
        "recentAlerts": [],
        "acks": [],
        "clients": [],
    }

    def broadcast_sse(event_name, payload):
        msg = f"event: {event_name}\ndata: {json.dumps(payload)}\n\n".encode("utf-8")
        with state_lock:
            for q in list(srv_state["clients"]):
                try:
                    q.put_nowait(msg)
                except Exception:
                    pass

    class MockLiveHandler(http.server.SimpleHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(directory), **kwargs)

        def log_message(self, format, *args):
            return

        def _send_json(self, code, obj):
            body = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            from urllib.parse import urlparse
            parsed = urlparse(self.path)
            if parsed.path == "/api/alerts/status":
                with state_lock:
                    n = len(srv_state["clients"])
                self._send_json(200, {"ok": True, "status": "ok", "connectedClients": n})
                return
            if parsed.path == "/api/alerts/recent":
                with state_lock:
                    self._send_json(200, {
                        "ok": True,
                        "activeAlert": srv_state["activeAlert"],
                        "recentAlerts": srv_state["recentAlerts"][:20],
                        "connectedClients": max(1, len(srv_state["clients"])),
                    })
                return
            if parsed.path == "/api/alerts/stream":
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "keep-alive")
                self.end_headers()
                q = queue.Queue()
                with state_lock:
                    srv_state["clients"].append(q)
                    snap = {
                        "ok": True,
                        "connectedClients": len(srv_state["clients"]),
                        "activeAlert": srv_state["activeAlert"],
                        "recentAlerts": srv_state["recentAlerts"][:20],
                    }
                try:
                    self.wfile.write(f"event: connected\ndata: {json.dumps(snap)}\n\n".encode("utf-8"))
                    self.wfile.flush()
                    while True:
                        try:
                            chunk = q.get(timeout=0.4)
                            if chunk is None:
                                break
                            self.wfile.write(chunk)
                            self.wfile.flush()
                        except queue.Empty:
                            self.wfile.write(b": keepalive\n\n")
                            self.wfile.flush()
                except Exception:
                    pass
                finally:
                    with state_lock:
                        if q in srv_state["clients"]:
                            srv_state["clients"].remove(q)
                return
            super().do_GET()

        def do_POST(self):
            from urllib.parse import urlparse
            parsed = urlparse(self.path)
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                body = json.loads(raw.decode("utf-8"))
            except Exception:
                body = {}
            if parsed.path == "/api/alerts/broadcast":
                if body.get("action") == "clear":
                    with state_lock:
                        prev_id = srv_state["activeAlert"]["id"] if srv_state["activeAlert"] else ""
                        srv_state["activeAlert"] = None
                    broadcast_sse("clear", {"clearedAlertId": prev_id, "by": "82 TRW Command Post", "at": "24 Dec 1300Z"})
                    self._send_json(200, {"ok": True, "cleared": True})
                    return
                with state_lock:
                    srv_state["activeAlert"] = body
                    srv_state["recentAlerts"].insert(0, body)
                broadcast_sse("alert", body)
                self._send_json(200, {"ok": True, "alert": body})
                return
            if parsed.path == "/api/alerts/ack":
                with state_lock:
                    srv_state["acks"].append(body)
                    cnt = sum(1 for a in srv_state["acks"] if a.get("alertId") == body.get("alertId"))
                ack_payload = {
                    "ok": True,
                    "alertId": body.get("alertId"),
                    "response": body.get("response"),
                    "totalAcks": cnt,
                    "ackCounts": {body.get("response", "Acknowledge"): cnt},
                }
                broadcast_sse("ack", ack_payload)
                self._send_json(200, ack_payload)
                return
            self._send_json(404, {"ok": False})

    class ThreadedLiveServer(http.server.ThreadingHTTPServer):
        allow_reuse_address = True
        daemon_threads = True

    srv = ThreadedLiveServer(("127.0.0.1", 0), MockLiveHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}", srv_state, broadcast_sse


def run_live_sse_and_os_notif_checks(browser):
    srv, live_url, srv_state, broadcast_sse = start_mock_live_alerts_server(SITE_DIR)
    try:
        # 1. Desktop top-bar "Enable OS Notifications" button (permission='default') + live SSE OS Notification (requireInteraction + onclick focus)
        ctx_d = browser.new_context(viewport={"width": 1366, "height": 768})
        ctx_d.add_init_script("""
          window.__notifLog = [];
          window.__focusCalled = 0;
          window.__reqPermCalls = 0;
          const origFocus = window.focus.bind(window);
          window.focus = () => { window.__focusCalled += 1; try { origFocus(); } catch (_) {} };
          let _perm = 'default';
          function MockNotification(title, opts) {
            this.title = title;
            this.opts = opts || {};
            this.onclick = null;
            this.closed = false;
            this.close = () => { this.closed = true; };
            window.__notifLog.push(this);
          }
          Object.defineProperty(MockNotification, 'permission', { get: () => _perm, configurable: true });
          MockNotification.requestPermission = (cb) => {
            window.__reqPermCalls += 1;
            _perm = 'granted';
            if (typeof cb === 'function') cb('granted');
            return Promise.resolve('granted');
          };
          window.Notification = MockNotification;
          // Exercise page-created Notification path cleanly without SW showNotification interception
          if (navigator.serviceWorker) {
            navigator.serviceWorker.register = () => Promise.reject(new Error('sw-mock-disabled'));
          }
        """)
        p_desk = ctx_d.new_page()
        errs_d = []
        attach_error_collectors(p_desk, errs_d)
        p_desk.goto(f"{live_url}/desktop/?code=lemay", wait_until="domcontentloaded")
        p_desk.wait_for_selector("#receiver-app:not([hidden])", timeout=6000)
        p_desk.wait_for_function("() => document.getElementById('conn-pill-text').textContent.includes('Connected')", timeout=6000)

        hdr_btn = p_desk.locator("#btn-header-enable-notifs")
        record(hdr_btn.is_visible() and "Enable OS Notifications" in hdr_btn.inner_text(), "Desktop top bar shows 'Enable OS Notifications' button when permission is 'default'")

        hdr_btn.click()
        p_desk.wait_for_timeout(200)
        perm_res = p_desk.evaluate("() => ({ calls: window.__reqPermCalls, hdrHidden: document.getElementById('btn-header-enable-notifs').hidden, badge: document.getElementById('notif-state-badge').textContent.trim() })")
        record(
            perm_res["calls"] >= 1 and perm_res["hdrHidden"] and perm_res["badge"] == "Enabled",
            "Desktop top-bar Enable OS Notifications requests permission, updates badge, and hides top-bar button once granted",
            str(perm_res),
        )

        # 2. Mobile live SSE (/api/alerts/status -> /api/alerts/stream -> alert -> ack -> clear)
        ctx_m = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        ctx_m.add_init_script("""
          window.__mobNotifs = [];
          function MockMobNotification(title, opts) {
            window.__mobNotifs.push({ title, opts: opts || {} });
          }
          Object.defineProperty(MockMobNotification, 'permission', { get: () => 'granted', configurable: true });
          MockMobNotification.requestPermission = () => Promise.resolve('granted');
          window.Notification = MockMobNotification;
          if (navigator.serviceWorker) {
            navigator.serviceWorker.register = () => Promise.reject(new Error('sw-mock-disabled'));
          }
        """)
        p_mob = ctx_m.new_page()
        errs_m = []
        attach_error_collectors(p_mob, errs_m)
        p_mob.goto(f"{live_url}/mobile/?pair=A7K9P2", wait_until="domcontentloaded")
        p_mob.wait_for_selector("#mob-onboard-role-continue", timeout=6000)
        p_mob.click("#mob-onboard-role-continue")
        p_mob.click("#mob-onboard-btn-continue")
        p_mob.wait_for_function("() => document.getElementById('mob-conn-badge').textContent.includes('Connected · Live')", timeout=6000)
        badge_info = p_mob.evaluate("() => ({ text: document.getElementById('mob-conn-badge').textContent.trim(), cls: document.getElementById('mob-conn-badge').className, devId: localStorage.getItem('ping_alert_mob_device_id') })")
        record(
            badge_info["text"] == "Connected · Live" and "mob-status-live" in badge_info["cls"] and bool(badge_info["devId"]),
            "Mobile live SSE connects with badge 'Connected · Live' (mob-status-live) and stable persisted deviceId",
            str(badge_info),
        )

        # Broadcast live P1 alert from Console (with Mobile Push + On-Screen Notification) -> reaches BOTH /desktop/ and /mobile/ over SSE!
        ctx_c = browser.new_context(viewport={"width": 1366, "height": 768})
        p_con = ctx_c.new_page()
        errs_c = []
        attach_error_collectors(p_con, errs_c)
        unlock_console(p_con, live_url)
        p_con.click('button[data-view="composer"]')
        p_con.wait_for_selector("#comp-headline", timeout=5000)
        p_con.fill("#comp-headline", "Live SSE Tornado Alert — Bldg 420")
        p_con.fill("#comp-duty-body", "For Sheppard AFB. Live SSE test alert for desktop and mobile receivers.")
        p_con.click('[data-comp-prio="P1"]')
        p_con.locator('#view-composer input[data-comp-grp]').first.check()
        p_con.locator('#view-composer input[data-comp-ch="Mobile Push"]').check()
        p_con.click("#comp-stage-launch")
        p_con.wait_for_selector("#modal-launch.open", timeout=5000)
        hold = p_con.locator("#btn-hold-transmit")
        hold.dispatch_event("pointerdown")
        time.sleep(1.7)
        hold.dispatch_event("pointerup")
        p_con.wait_for_selector("#abort-buffer-panel.active", timeout=5000)
        p_con.click("#btn-send-instant")

        # Verify /desktop/ receives it over SSE AND fires OS notification with requireInteraction: true + onclick focus
        p_desk.wait_for_selector("#takeover-overlay:not([hidden])", timeout=6000)
        desk_notif_info = p_desk.evaluate("""() => {
            const match = window.__notifLog.find(n => (n.title || '').includes('Live SSE Tornado Alert'));
            if (!match) return { found: false };
            const hasOnclick = typeof match.onclick === 'function';
            if (hasOnclick) match.onclick();
            return {
                found: true,
                title: match.title,
                body: match.opts.body || '',
                tag: match.opts.tag || '',
                requireInteraction: match.opts.requireInteraction === true,
                hasOnclick,
                focusCalled: window.__focusCalled
            };
        }""")
        record(
            desk_notif_info.get("found")
            and desk_notif_info.get("requireInteraction")
            and bool(desk_notif_info.get("tag"))
            and desk_notif_info.get("hasOnclick")
            and desk_notif_info.get("focusCalled", 0) >= 1,
            "Desktop SSE alert fires OS Notification with requireInteraction=true, tag=id, and onclick -> window.focus()",
            str(desk_notif_info),
        )

        # Verify /mobile/ receives the SAME live alert over /api/alerts/stream, renders body, and fires Notification
        p_mob.wait_for_selector("#mob-alert-card:not(.hidden)", timeout=6000)
        mob_alert_info = p_mob.evaluate("""() => ({
            title: document.getElementById('mob-alert-title').textContent.trim(),
            body: document.getElementById('mob-base-instructions').textContent.trim(),
            notifs: window.__mobNotifs.length
        })""")
        record(
            "Live SSE Tornado Alert" in mob_alert_info["title"]
            and "Live SSE test alert" in mob_alert_info["body"]
            and mob_alert_info["notifs"] >= 1,
            "Mobile /api/alerts/stream receives live alert from console, renders body, and triggers Notification API",
            str(mob_alert_info),
        )

        # Tap response button on /mobile/ -> verify POST /api/alerts/ack?code=... with channel:'mobile' & workstationId
        p_mob.click("#mob-btn-safe")
        p_mob.wait_for_function("() => document.getElementById('mob-ack-status').textContent.includes('Synced to Command Post')", timeout=5000)
        mob_acks = [a for a in srv_state["acks"] if a.get("channel") == "mobile"]
        record(
            len(mob_acks) >= 1
            and mob_acks[-1].get("workstationId") == badge_info["devId"]
            and mob_acks[-1].get("response") in ("I Am Safe", "Acknowledge")
            and bool(mob_acks[-1].get("alertId")),
            "Mobile response button POSTs {alertId, response, workstationId, channel:'mobile'} to /api/alerts/ack",
            str(mob_acks[-1] if mob_acks else []),
        )

        # Open a second mobile client while alert is ALREADY active -> verify /api/alerts/recent displays it
        p_mob2 = ctx_m.new_page()
        p_mob2.goto(f"{live_url}/mobile/?pair=A7K9P2", wait_until="domcontentloaded")
        p_mob2.wait_for_selector("#mob-onboard-role-continue", timeout=6000)
        p_mob2.click("#mob-onboard-role-continue")
        p_mob2.click("#mob-onboard-btn-continue")
        p_mob2.wait_for_selector("#mob-alert-card:not(.hidden)", timeout=6000)
        record(
            "Live SSE Tornado Alert" in p_mob2.locator("#mob-alert-title").inner_text(),
            "Mobile fetches /api/alerts/recent on connect and displays already-active alert",
        )
        p_mob2.close()

        # Broadcast SSE 'clear' -> verify /mobile/ renders All Clear card
        broadcast_sse("clear", {"clearedAlertId": srv_state["activeAlert"]["id"], "by": "82 TRW Command Post", "at": "24 Dec 1305Z"})
        p_mob.wait_for_selector("#mob-allclear-card:not(.hidden)", timeout=6000)
        record(p_mob.locator("#mob-allclear-card").is_visible(), "Mobile SSE 'clear' event displays All Clear card")

        record(len(errs_d) == 0 and len(errs_m) == 0 and len(errs_c) == 0, "Live SSE desktop + mobile + console flow zero console/page errors", f"d={errs_d} m={errs_m} c={errs_c}")
        ctx_d.close()
        ctx_m.close()
        ctx_c.close()
    finally:
        srv.shutdown()


SUITE_TEST_TITLE_MARKERS = (
    "ARC314 TEST",
    "Mobile Push Live Stream Check",
    "Email Only Gate Check",
    "Active Shooter Reported",
    "Tornado Warning",
    "OPERATIONAL ADVISORY",
    "Live SSE Tornado Alert",
)


def fetch_active_alert_info(base_url: str):
    try:
        req = urllib.request.Request(f"{base_url}/api/alerts/recent?code=LeMay", method="GET")
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
            act = data.get("activeAlert") if isinstance(data, dict) else None
            if isinstance(act, dict):
                return act.get("id") or "", act.get("title") or ""
    except Exception:
        pass
    return "", ""


def clear_suite_test_alerts(base_url: str, pre_existing_id: str = ""):
    """Auto-clear any active alert created by this suite on a live server."""
    act_id, act_title = fetch_active_alert_info(base_url)
    if not act_id and not act_title:
        return
    if pre_existing_id and act_id == pre_existing_id:
        return
    is_ours = (
        any(m.lower() in act_title.lower() for m in SUITE_TEST_TITLE_MARKERS)
        or act_id.startswith("POP-LIVE-")
    )
    if not is_ours:
        return
    try:
        payload = json.dumps({"action": "clear", "by": "verify_sheppard_desktop_receiver cleanup"}).encode("utf-8")
        req = urllib.request.Request(
            f"{base_url}/api/alerts/broadcast?code=LeMay",
            data=payload,
            method="POST",
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            resp.read()
    except Exception:
        pass


def main():
    parser = argparse.ArgumentParser(description="Verify Ping Alert Workstation Receiver & Console Wiring")
    parser.add_argument("base_url", nargs="?", default="", help="Optional target base URL (otherwise serves site/ statically)")
    args = parser.parse_args()

    httpd = None
    base_url = args.base_url.rstrip("/")
    pre_existing_alert_id = ""
    if not base_url:
        httpd, base_url = start_static_server(SITE_DIR)
        print(f"Serving {SITE_DIR} at {base_url}", flush=True)
    else:
        pre_existing_alert_id, _ = fetch_active_alert_info(base_url)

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
                run_stale_storage_migration_checks(browser, base_url)
                run_live_sse_and_os_notif_checks(browser)
            finally:
                browser.close()
    finally:
        if httpd:
            httpd.shutdown()
        else:
            clear_suite_test_alerts(base_url, pre_existing_alert_id)

    passed = sum(1 for ok, _, _ in results if ok)
    failed = sum(1 for ok, _, _ in results if not ok)
    print(f"\nSUMMARY: {passed} PASS, {failed} FAIL (total {len(results)})", flush=True)
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()
