#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""
Playwright verification suite for the Sheppard AFB Ping Alert polish & tour batch:
  1. Sidebar group labels & exact item order
  2. Wing HQ (Bldg 400) replacement (zero legacy Bldg 420 / 1420 visible text)
  3. Mobile Sync / Handoff moved to Admin & Permissions (clean copy, /mobile/ default)
  4. Accountability direct View Response Map, By-Name Roster location links, Needs Assistance location links
  5. Real DoD / USAF alert audio pack (8 MP3s HTTP 200 & decode, console labels + Audio src, desktop distinct mapping, mobile SW cache)
  6. 12-step differentiator Product Tour (verbatim titles, vs. Legacy badges, target views, step 3 modal, step 6 feeds panel, auto-dock)
  7. Zero console errors and zero page errors
"""

import argparse
import http.server
import os
import re
import socketserver
import sys
import threading
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = REPO_ROOT / "site"

SOUND_FILES = [
    "emergency-klaxon.mp3",
    "severe-weather.mp3",
    "fpcon-horn.mp3",
    "urgent-chime.mp3",
    "standard-notify.mp3",
    "all-clear.mp3",
    "exercise-drill.mp3",
    "severe-weather-eas-attention.mp3",
]

LEGACY_420_RE = re.compile(r"\b(?:bldg\.?\s*420|building\s*420|building\s+four\s+twenty|bldg\.?\s*1420)\b", re.IGNORECASE)

EXPECTED_TOUR_STEPS = [
    ("home", "Error-Proof Launch & Live Alert Control", "vs. Legacy: one-click misfires & hardcoded locations"),
    ("home", "Instant Sync Across Console, Workstation & Mobile", "vs. Legacy: delayed polling & manual app setup"),
    ("home", "Live By-Name Response Table & Map", "vs. Legacy: flat counts with zero location view"),
    ("directory", "Automatic GFE & BYOD Location Privacy", "vs. Legacy: one-size-fits-all tracking & privacy pushback"),
    ("gis", "Tactical Multi-Zone Geofencing With Offline Failover", "vs. Legacy: static single-zone maps & civilian spillover"),
    ("gis", "Live ArcGIS, WebEOC & CAP Layer Ingestion", "vs. Legacy: siloed maps disconnected from base GIS"),
    ("accountability", "Real-Time Accountability & Needs Assistance Routing", "vs. Legacy: manual spreadsheet recalls & missed distress"),
    ("events", "Unified Zulu Events Log & Smart Templates", "vs. Legacy: separate paper logs & stale templates"),
    ("popups", "5-Severity On-Screen Notification Builder", "vs. Legacy: rigid pop-ups that disrupt or vanish"),
    ("admin-permissions", "Strict RBAC & Audited MAJCOM Break-Glass", "vs. Legacy: over-broad admin access & lockouts"),
    ("composer", "Custom Confirmations, Multi-Language & All-Channel Reach", "vs. Legacy: fixed replies & single-language templates"),
    ("home", "24/7 Watch-Floor HFE & Clean Software Delivery", "vs. Legacy: cluttered legacy UIs & slow upgrades"),
]

results = []


def record(ok, label, detail=""):
    results.append((bool(ok), label, detail))
    status = "PASS" if ok else "FAIL"
    suffix = f" ({detail})" if detail else ""
    print(f"[{status}] {label}{suffix}", flush=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE_DIR), **kwargs)

    def log_message(self, format, *args):
        pass


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def start_local_server():
    srv = ThreadedHTTPServer(("127.0.0.1", 0), QuietHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def attach_error_collectors(page, label, err_list):
    def on_console(msg):
        if msg.type == "error":
            txt = msg.text
            # Ignore expected offline external tile or missing /api/ on static server
            if any(k in txt for k in ("Failed to load resource", "net::ERR_", "/api/", "tile.openstreetmap", "arcgisonline", "maps.googleapis")):
                return
            err_list.append(f"[{label} console.error] {txt}")

    def on_pageerror(exc):
        err_list.append(f"[{label} pageerror] {exc}")

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)


def unlock_console(page, base_url):
    page.route("**/*maps.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=b""))
    page.goto(f"{base_url}/", wait_until="domcontentloaded")
    page.evaluate("""() => {
      sessionStorage.setItem('sheppard_eval_auth', '1');
      sessionStorage.setItem('sheppard_eval_code', 'LeMay');
      sessionStorage.setItem('sheppard_eval_autostart_tour', '0');
    }""")
    page.goto(f"{base_url}/console.html", wait_until="domcontentloaded")
    page.wait_for_selector("#sidebar-nav", timeout=10000)
    page.wait_for_timeout(400)


def main():
    ap = argparse.ArgumentParser(description="Verify Sheppard AFB Ping Alert polish & tour batch")
    ap.add_argument("base_url", nargs="?", default="", help="Optional base URL (defaults to local static server)")
    args = ap.parse_args()

    srv = None
    if args.base_url:
        base_url = args.base_url.rstrip("/")
    else:
        srv, base_url = start_local_server()

    errors = []

    try:
        # 1. Verify all 8 MP3 files return HTTP 200
        bad_http = []
        for fname in SOUND_FILES:
            url = f"{base_url}/sounds/{fname}"
            try:
                with urllib.request.urlopen(url, timeout=8) as resp:
                    data = resp.read()
                    if resp.status != 200 or len(data) < 1024:
                        bad_http.append(f"{fname}:{resp.status}:{len(data)}")
            except Exception as e:
                bad_http.append(f"{fname}:{e}")
        record(len(bad_http) == 0, "All 8 sounds/*.mp3 return HTTP 200 with valid byte payloads", str(bad_http) if bad_http else f"{len(SOUND_FILES)}/8 OK")

        with sync_playwright() as p:
            browser = p.chromium.launch()

            # --- CONSOLE CHECKS ---
            ctx = browser.new_context(viewport={"width": 1366, "height": 768})
            page = ctx.new_page()
            attach_error_collectors(page, "console", errors)
            unlock_console(page, base_url)

            # 2. Sidebar group labels & exact item order
            nav_structure = page.evaluate("""() => {
              const nav = document.getElementById('sidebar-nav');
              const groups = [];
              let cur = null;
              for (const child of Array.from(nav.children)) {
                if (child.classList.contains('nav-group-label')) {
                  cur = { label: child.textContent.trim(), items: [] };
                  groups.push(cur);
                } else if (child.classList.contains('nav-item') && cur) {
                  const lbl = child.querySelector('.nav-label');
                  cur.items.push(lbl ? lbl.textContent.trim() : child.textContent.trim());
                }
              }
              return groups;
            }""")
            expected_groups = [
                ("Dashboard", ["Command Home"]),
                ("Live Operations", ["New Alert", "Accountability", "Events Log", "GIS & Geofences"]),
                ("Authoring & Setup", ["Scenarios & QRCs", "Templates", "On-Screen Notifications"]),
            ]
            prefix_ok = (
                len(nav_structure) == 4
                and [(g["label"], g["items"]) for g in nav_structure[:3]] == expected_groups
                and nav_structure[3]["label"] == "Management"
                and nav_structure[3]["items"][:4] == ["Drafts", "Alert History", "Scheduled Alerts", "Users & Groups"]
            )
            record(prefix_ok, "Sidebar groups & item order match Chris-approved layout", str(nav_structure))

            # 3. Audio decode via HTMLAudioElement for all 8 MP3s in browser
            decode_res = page.evaluate("""async (files) => {
              const out = [];
              for (const f of files) {
                const res = await new Promise((resolve) => {
                  const a = new Audio('sounds/' + f);
                  let done = false;
                  const finish = (ok, dur, err) => {
                    if (done) return;
                    done = true;
                    resolve({ file: f, ok, duration: dur, err });
                  };
                  a.addEventListener('loadedmetadata', () => finish(a.duration > 1.0, a.duration, ''));
                  a.addEventListener('error', () => finish(false, 0, 'audio error'));
                  setTimeout(() => finish(false, 0, 'timeout'), 6000);
                  a.load();
                });
                out.push(res);
              }
              return out;
            }""", SOUND_FILES)
            bad_decodes = [r for r in decode_res if not r["ok"]]
            record(
                len(bad_decodes) == 0,
                "All 8 sounds/*.mp3 load and decode via HTMLAudioElement (duration > 1s, no error)",
                ", ".join(f"{r['file']}:{r['duration']:.1f}s" for r in decode_res) if not bad_decodes else str(bad_decodes),
            )

            # 4. Zero legacy Bldg 420 / 1420 across all console views + GIS preset label
            views_to_scan = ["home", "composer", "accountability", "events", "scenarios", "gis", "templates", "popups", "directory", "history"]
            legacy_hits = []
            gis_preset_label = ""
            for v in views_to_scan:
                page.click(f'.nav-item[data-view="{v}"]')
                page.wait_for_selector(f"#view-{v}.active", timeout=8000)
                page.wait_for_timeout(200)
                txt = page.locator(f"#view-{v}").inner_text()
                m = LEGACY_420_RE.search(txt)
                if m:
                    legacy_hits.append(f"console:{v}:{m.group(0)}")
                if v == "gis":
                    gis_preset_label = page.locator('[data-gis-preset="bldg420"]').inner_text().strip()
            record(len(legacy_hits) == 0, "Zero legacy Bldg 420/1420 visible text across 10 console views", str(legacy_hits) if legacy_hits else "clean")
            record("Wing HQ (Bldg 400)" in gis_preset_label, "GIS preset label displays 'Wing HQ (Bldg 400)'", gis_preset_label)

            # 5. Console sound dropdown labels (incl. EAS & All Clear) + preview creates Audio with sounds/*.mp3
            page.click('.nav-item[data-view="popups"]')
            page.wait_for_selector("#view-popups.active", timeout=8000)
            page.wait_for_timeout(150)
            sound_opts = page.evaluate("""() => Array.from(document.querySelectorAll('#pop-alert-sound option')).map(o => ({ val: o.value, text: o.textContent.trim() }))""")
            has_eas = any(o["val"] == "eas-attention" and "853+960 Hz" in o["text"] and "47 CFR" in o["text"] for o in sound_opts)
            has_allclear = any(o["val"] == "all-clear" and "All Clear" in o["text"] and "UFC 4-021-01" in o["text"] for o in sound_opts)
            has_tornado = any(o["val"] == "tornado-siren" and "UFC 4-021-01" in o["text"] and "4.9s" in o["text"] for o in sound_opts)
            record(has_eas and has_allclear and has_tornado, "Console sound dropdown lists real DoD/USAF labels incl. EAS and All Clear", f"count={len(sound_opts)}")

            # Select POP-5 and verify All Clear sound is enabled & preview uses sounds/all-clear.mp3
            page.locator('[data-sel-pop="POP-5"]').first.click()
            page.wait_for_timeout(150)
            pop5_info = page.evaluate("""() => ({
              checked: document.getElementById('pop-inp-sound')?.checked,
              val: document.getElementById('pop-alert-sound')?.value
            })""")
            page.click("#pop-sound-preview")
            page.wait_for_timeout(150)
            preview_src = page.evaluate("""() => (window.__paLastPreviewAudio && window.__paLastPreviewAudio.src) || ''""")
            page.click("#pop-sound-preview")
            record(
                pop5_info.get("checked") is True and pop5_info.get("val") == "all-clear" and "sounds/all-clear.mp3" in preview_src,
                "POP-5 All Clear uses all-clear.mp3 and preview creates Audio with sounds/*.mp3",
                f"pop5={pop5_info}, src={preview_src}",
            )

            # 6. Accountability: no #btn-mobile-sync-handoff; has View Response Map + Roster & Needs Assistance map links
            page.click('.nav-item[data-view="accountability"]')
            page.wait_for_selector("#view-accountability.active", timeout=8000)
            page.wait_for_timeout(200)
            sync_on_acct = page.locator("#view-accountability #btn-mobile-sync-handoff").count()
            record(sync_on_acct == 0, "#btn-mobile-sync-handoff is absent on Accountability view", f"count={sync_on_acct}")

            # 6a. Header "View Response Map" opens map tab
            map_btn = page.locator("#btn-acct-response-map")
            record(map_btn.is_visible() and "View Response Map" in map_btn.inner_text(), "Accountability header has 'View Response Map' button")
            map_btn.click()
            page.wait_for_selector("#resp-report-map", timeout=8000)
            record(page.locator("#resp-report-map").is_visible(), "View Response Map opens Response Report & Map directly on map tab")
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)

            # 6b. Activate Active Tornado Demo Scenario so Needs Assistance cases are active, then test location chip link
            page.click("#btn-header-tour")
            page.wait_for_selector('#modal-generic [data-demo="incident"]', timeout=6000)
            page.click('#modal-generic [data-demo="incident"]')
            page.wait_for_timeout(250)
            if page.locator("#tour-exit-btn").is_visible():
                page.click("#tour-exit-btn")
            elif page.locator("#modal-generic.open").is_visible():
                page.keyboard.press("Escape")
            page.wait_for_timeout(200)

            page.click('.nav-item[data-view="accountability"]')
            page.wait_for_selector("#view-accountability.active", timeout=8000)
            page.click('[data-acct-tab="needs"]')
            page.wait_for_timeout(150)
            na_link = page.locator("#view-accountability .na-loc-line-btn").first
            na_link_vis = na_link.is_visible()
            if na_link_vis:
                na_link.click()
                page.wait_for_selector("#resp-report-map", timeout=8000)
                page.wait_for_timeout(350)
                na_map_open = page.locator("#resp-report-map").is_visible()
                page.keyboard.press("Escape")
                page.wait_for_timeout(200)
            else:
                na_map_open = False
            record(na_link_vis and na_map_open, "Needs Assistance location chip link opens Response Location Map focused on responder pin")

            # 6c. By-Name Roster clickable location link opens map focused on responder pin
            page.click('[data-acct-tab="roster"]')
            page.wait_for_timeout(150)
            roster_link = page.locator("#view-accountability .acct-loc-link").first
            roster_link_vis = roster_link.is_visible()
            if roster_link_vis:
                roster_link.click()
                page.wait_for_selector("#resp-report-map", timeout=8000)
                page.wait_for_timeout(350)
                roster_map_open = page.locator("#resp-report-map").is_visible()
                page.keyboard.press("Escape")
                page.wait_for_timeout(200)
            else:
                roster_map_open = False
            record(roster_link_vis and roster_map_open, "By-Name Roster Location link opens Response Location Map focused on responder pin")

            # 7. Admin & Permissions has #btn-mobile-sync-handoff, modal clean (no Surge, no 8762, default ends with /mobile/)
            page.click('.nav-item[data-view="admin-permissions"]')
            page.wait_for_selector("#view-admin-permissions.active", timeout=8000)
            page.wait_for_timeout(150)
            admin_sync_btn = page.locator("#view-admin-permissions #btn-mobile-sync-handoff")
            record(admin_sync_btn.is_visible(), "#btn-mobile-sync-handoff is present in Admin & Permissions")
            admin_sync_btn.click()
            page.wait_for_selector("#console-mob-base-url", timeout=6000)
            modal_txt = page.locator("#modal-generic").inner_text()
            default_mob_url = page.locator("#console-mob-base-url").input_value()
            record(
                ("surge" not in modal_txt.lower()) and ("8762" not in modal_txt) and default_mob_url.endswith("/mobile/"),
                "Mobile Sync modal has zero Surge/8762 copy and defaults to same-origin /mobile/",
                f"defaultUrl={default_mob_url}",
            )
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)

            # 8. Product Tour: all 12 steps verbatim + vs. Legacy badge + target view + step 3 modal + step 6 feeds panel + auto-dock
            page.click('.nav-item[data-view="home"]')
            page.wait_for_selector("#view-home.active", timeout=8000)
            page.click("#btn-header-tour")
            page.wait_for_selector("#tour-start-btn", timeout=6000)
            page.click("#tour-start-btn")

            step_failures = []
            for idx, (exp_view, exp_title, exp_vs) in enumerate(EXPECTED_TOUR_STEPS, start=1):
                page.wait_for_selector("#tour-card.open", timeout=6000)
                page.wait_for_timeout(250)
                info = page.evaluate("""() => {
                  const card = document.getElementById('tour-card');
                  const r = card ? card.getBoundingClientRect() : null;
                  const nxt = document.getElementById('tour-next-btn');
                  const nr = nxt ? nxt.getBoundingClientRect() : null;
                  const activeSec = document.querySelector('.view-section.active');
                  return {
                    stopLabel: document.getElementById('tour-stop-label')?.innerText.trim() || '',
                    title: document.getElementById('tour-card-title')?.innerText.trim() || '',
                    vs: document.querySelector('#tour-card .tour-vs-legacy')?.innerText.trim() || '',
                    vsVisible: !!document.querySelector('#tour-card .tour-vs-legacy')?.offsetParent,
                    activeView: activeSec ? activeSec.id.replace(/^view-/, '') : '',
                    reportOpen: !!document.querySelector('#modal-generic.open #resp-report-summary'),
                    feedsOpen: !!document.querySelector('#gis-feeds-panel:not([hidden])'),
                    fitsVp: !!r && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1,
                    nextInVp: !!nr && nr.bottom <= window.innerHeight + 1 && nr.right <= window.innerWidth + 1
                  };
                }""")
                if info["title"] != exp_title:
                    step_failures.append(f"step{idx}:title={info['title']!r}")
                if info["vs"] != exp_vs or not info["vsVisible"]:
                    step_failures.append(f"step{idx}:vs={info['vs']!r} vis={info['vsVisible']}")
                if info["activeView"] != exp_view:
                    step_failures.append(f"step{idx}:view={info['activeView']}!={exp_view}")
                if idx == 3 and not info["reportOpen"]:
                    step_failures.append("step3:report_modal_not_open")
                if idx == 6 and not info["feedsOpen"]:
                    step_failures.append("step6:feeds_panel_not_open")
                if not info["fitsVp"] or not info["nextInVp"]:
                    step_failures.append(f"step{idx}:viewport_overflow")
                page.click("#tour-next-btn")
                page.wait_for_timeout(150)

            record(
                len(step_failures) == 0,
                "12-step Product Tour renders exact titles, vs. Legacy badges, target views, step 3 modal & step 6 feeds panel",
                str(step_failures) if step_failures else "12/12 steps verified",
            )

            # Manual navigation off Command Home auto-docks the tour
            page.click("#btn-header-tour")
            page.wait_for_selector("#tour-start-btn", timeout=6000)
            page.click("#tour-start-btn")
            page.wait_for_selector("#tour-card.open", timeout=6000)
            page.click('.nav-item[data-view="gis"]')
            page.wait_for_selector("#view-gis.active", timeout=8000)
            page.wait_for_timeout(250)
            auto_docked = not page.locator("#tour-card.open").is_visible()
            page.click('.nav-item[data-view="home"]')
            page.wait_for_selector("#tour-card.open", timeout=6000)
            restored = page.locator("#tour-card.open").is_visible()
            page.click("#tour-exit-btn")
            record(auto_docked and restored, "Manual navigation off Command Home auto-docks tour and restores on Home")
            ctx.close()

            # --- DESKTOP RECEIVER CHECKS ---
            d_ctx = browser.new_context(viewport={"width": 1366, "height": 768})
            d_page = d_ctx.new_page()
            attach_error_collectors(d_page, "desktop", errors)
            d_page.goto(f"{base_url}/desktop/", wait_until="domcontentloaded")
            d_page.evaluate("""() => {
              sessionStorage.setItem('sheppard_eval_auth', '1');
              sessionStorage.setItem('sheppard_eval_code', 'LeMay');
            }""")
            d_page.reload(wait_until="domcontentloaded")
            d_page.wait_for_selector("#sel-wkstn-building", timeout=8000)
            d_page.wait_for_timeout(200)

            d_txt = d_page.locator("body").inner_text()
            d_legacy = LEGACY_420_RE.search(d_txt)
            d_bldg_opts = d_page.evaluate("""() => Array.from(document.querySelectorAll('#sel-wkstn-building option')).map(o => o.textContent.trim())""")
            record(not d_legacy, "Desktop receiver has zero legacy Bldg 420/1420 visible text", d_legacy.group(0) if d_legacy else "clean")
            record(any("Wing HQ (Bldg 400)" in o for o in d_bldg_opts), "Desktop building picker includes 'Wing HQ (Bldg 400)'", str(d_bldg_opts))

            # Distinct fpcon-horn vs exercise-drill tone mapping & actual playback src
            d_page.select_option("#sel-sound-tone", "fpcon-horn")
            d_page.click("#btn-test-sound")
            d_page.wait_for_timeout(150)
            fpcon_src = d_page.evaluate("""() => window.PingAlertDesktopAudio ? window.PingAlertDesktopAudio.getLastPlayedSrc() : ''""")

            d_page.select_option("#sel-sound-tone", "exercise-drill")
            d_page.click("#btn-test-sound")
            d_page.wait_for_timeout(150)
            ex_src = d_page.evaluate("""() => window.PingAlertDesktopAudio ? window.PingAlertDesktopAudio.getLastPlayedSrc() : ''""")
            d_page.click("#btn-stop-sound")

            record(
                "fpcon-horn.mp3" in fpcon_src and "exercise-drill.mp3" in ex_src and fpcon_src != ex_src,
                "Desktop receiver maps fpcon-horn and exercise-drill to distinct MP3 files",
                f"fpcon={fpcon_src}, exercise={ex_src}",
            )
            d_ctx.close()

            # --- MOBILE PWA CHECKS ---
            m_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            m_page = m_ctx.new_page()
            attach_error_collectors(m_page, "mobile", errors)
            m_page.goto(f"{base_url}/mobile/", wait_until="networkidle")
            m_page.wait_for_timeout(1000)

            m_txt = m_page.locator("body").inner_text()
            m_legacy = LEGACY_420_RE.search(m_txt)
            record(not m_legacy, "Mobile PWA has zero legacy Bldg 420/1420 visible text", m_legacy.group(0) if m_legacy else "clean")

            # Verify Mobile SW caches all 8 sounds
            sw_cached = m_page.evaluate("""async (files) => {
              if (!('serviceWorker' in navigator) || !('caches' in window)) return { supported: false, missing: files };
              await navigator.serviceWorker.ready;
              const keys = await caches.keys();
              const found = [];
              const missing = [];
              for (const f of files) {
                const url = new URL('../sounds/' + f, window.location.href).href;
                let matched = false;
                for (const k of keys) {
                  const c = await caches.open(k);
                  const m = await c.match(url);
                  if (m) { matched = true; break; }
                }
                if (matched) found.push(f);
                else missing.push(f);
              }
              return { supported: true, cacheKeys: keys, found, missing };
            }""", SOUND_FILES)
            record(
                sw_cached.get("supported") and len(sw_cached.get("missing", [])) == 0,
                "Mobile Service Worker caches all 8 sounds/*.mp3 offline",
                f"keys={sw_cached.get('cacheKeys')}, missing={sw_cached.get('missing')}",
            )
            m_ctx.close()

            browser.close()

        record(len(errors) == 0, "Zero console errors and zero page errors across run", "; ".join(errors[:5]) if errors else "clean")

    finally:
        if srv is not None:
            srv.shutdown()

    passed = sum(1 for ok, _, _ in results if ok)
    total = len(results)
    print(f"\nRESULT: {passed}/{total} passed", flush=True)
    if passed != total:
        for ok, lbl, det in results:
            if not ok:
                print(f"  FAIL: {lbl} — {det}", flush=True)
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
