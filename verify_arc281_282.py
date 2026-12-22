#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.
"""Playwright verification suite for ARC-281 & ARC-282 (Part A + Part B).

Starts the Node server via PORT env by default (matching verify_v9_pwa.py /
verify_arc277_bundle.py). Supports --base URL or --static (Python static HTTP
fallback when Node is unavailable locally).

Usage:
  python3 verify_arc281_282.py
  python3 verify_arc281_282.py --base http://127.0.0.1:8799
  python3 verify_arc281_282.py --static
"""

import argparse
import http.server
import json
import os
import re
import shutil
import socket
import socketserver
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
SITE_DIR = ROOT / "site"
RESULTS = []

FULL_ZULU_RE = re.compile(r"\b\d{2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}\s+\d{4}Z\b")
COPYRIGHT_TEXT = "Copyright (c) 2026 Christopher Brown. All rights reserved."


def check(cid, passed, detail=""):
    status = "PASS" if passed else "FAIL"
    RESULTS.append({"id": cid, "status": status, "detail": str(detail)[:400]})
    print(f"[{status}] {cid}: {str(detail)[:240]}", flush=True)
    return bool(passed)


def find_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_for_server(base_url, timeout=12.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(base_url + "/", timeout=1.5) as resp:
                if resp.status < 500:
                    return True
        except Exception:
            time.sleep(0.2)
    return False


def start_node_server(port):
    env = os.environ.copy()
    env["PORT"] = str(port)
    env["HOST"] = "127.0.0.1"
    proc = subprocess.Popen(
        ["node", str(ROOT / "server" / "index.js")],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    base = f"http://127.0.0.1:{port}"
    if not wait_for_server(base):
        proc.terminate()
        out, err = proc.communicate(timeout=3)
        raise RuntimeError(f"Node server failed to start on {base}: {out} {err}")
    return proc, base


def start_static_server():
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(SITE_DIR), **kwargs)

        def log_message(self, *args):
            pass

    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}"


def is_expected_static_501(msg, is_static):
    if not is_static:
        return False
    if "501 (Unsupported method ('POST'))" not in (msg.text or ""):
        return False
    return "/api/" in ((msg.location or {}).get("url", ""))


def open_console(browser, base_url, is_static=False, w=1366, h=768):
    ctx = browser.new_context(viewport={"width": w, "height": h}, accept_downloads=True)
    ctx.add_init_script("""
      try {
        localStorage.setItem('pingalert_theme', 'light');
        localStorage.setItem('pingalert_tour_seen_v9', '1');
        localStorage.setItem('pingalert_buyer_tour_seen', '1');
      } catch (e) {}
    """)
    pg = ctx.new_page()
    pg.set_default_timeout(6000)
    errs = []
    pg.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    pg.on(
        "console",
        lambda m: errs.append(f"console.error: {m.text}")
        if m.type == "error" and "favicon" not in m.text and "/api/translate" not in m.text and not is_expected_static_501(m, is_static)
        else None,
    )
    pg.goto(base_url + "/", wait_until="domcontentloaded")
    pg.wait_for_selector("#view-home.active", timeout=10000)
    pg.wait_for_timeout(400)
    return ctx, pg, errs


def is_toast_visibly_shown(pg):
    return pg.evaluate("""() => {
      const el = document.getElementById('toast');
      const msg = document.getElementById('toast-msg');
      if (!el) return { visible: false, text: '' };
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const visible = !el.classList.contains('hidden') && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 10 && r.height > 10;
      return { visible, text: msg ? msg.textContent.trim() : el.innerText.trim() };
    }""")


def run_guardrail_checks():
    check("GR-01-LICENSE", (ROOT / "LICENSE").is_file(), "Root LICENSE file exists")

    files_to_check = [
        "site/alert-detail.js",
        "site/app.js",
        "site/arc277-bundle.js",
        "site/index.html",
        "site/styles.css",
        "site/shift-logs.js",
        "site/window-popups.js",
        "verify_v9_pwa.py",
        "verify_arc275_waves.py",
        "verify_arc281_282.py",
    ]
    missing_hdr = []
    for rel in files_to_check:
        p = ROOT / rel
        head = p.read_text(encoding="utf-8", errors="replace")[:600]
        if COPYRIGHT_TEXT not in head:
            missing_hdr.append(rel)
    check("GR-02-COPYRIGHT", len(missing_hdr) == 0, f"missing={missing_hdr}")

    # Untouched files check via git diff
    protected = ["site/qrcode.js", "server/analytics.js", "site/telemetry.js", "vendor"]
    diff_out = subprocess.check_output(
        ["git", "status", "--porcelain", "--"] + protected,
        cwd=str(ROOT),
        text=True,
    ).strip()
    check("GR-03-UNTOUCHED", diff_out == "", f"git status protected={diff_out!r}")

    # No "Desktop Alert" in user-facing UI HTML
    html_txt = (SITE_DIR / "index.html").read_text(encoding="utf-8")
    da_hits = re.findall(r"Desktop\s+Alert", html_txt, re.IGNORECASE)
    check("GR-04-NO-DESKTOP-ALERT", len(da_hits) == 0, f"hits={da_hits}")


def run_playwright_checks(base_url, is_static):
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
        try:
            # ===============================================================
            # PART A: ACCOUNTABILITY DEPENDENTS & TDY/DEPLOYED LOCAL FAMILY
            # ===============================================================
            ctx, pg, errs = open_console(browser, base_url, is_static)

            # A1: Named dependents with individual status badges
            pg.click('.nav-item[data-view="accountability"]')
            pg.wait_for_timeout(300)
            pg.click('button[aria-label="Toggle household for SrA J. Carter"]')
            pg.wait_for_timeout(200)
            a1 = pg.evaluate("""() => {
              const depRows = [...document.querySelectorAll('#roster-tbody tr.dependent-row[data-sponsor="SrA J. Carter"]')];
              const items = depRows.map(tr => ({
                txt: tr.innerText.replace(/\\s+/g, ' ').trim(),
                badge: tr.querySelector('[data-dep-status]') ? tr.querySelector('[data-dep-status]').getAttribute('data-dep-status') : '',
                hasDepLabel: /Dependent/i.test(tr.innerText)
              }));
              return { count: depRows.length, items };
            }""")
            a1_names = " ".join(x["txt"] for x in a1["items"])
            a1_badges = [x["badge"] for x in a1["items"]]
            check(
                "A1-NAMED-DEPENDENTS",
                a1["count"] >= 2
                and "Elena Carter" in a1_names
                and "Lucas Carter" in a1_names
                and all(x["hasDepLabel"] for x in a1["items"])
                and "Unacknowledged" in a1_badges
                and "Safe On Base" in a1_badges,
                json.dumps(a1),
            )

            # A2: One-click "Mark Whole Family Safe" updates counts/badges, logs entry, persists across reload
            before_safe = int(pg.locator("#cnt-safe-on").inner_text().replace(",", "").strip())
            btn_fam = pg.locator('button[data-mark-family-safe="SrA J. Carter"]').first
            btn_fam_visible = btn_fam.is_visible()
            btn_fam.click()
            pg.wait_for_timeout(300)
            after_safe = int(pg.locator("#cnt-safe-on").inner_text().replace(",", "").strip())
            a2_after = pg.evaluate("""() => {
              const spRow = document.querySelector('#roster-tbody tr[data-sponsor-row="SrA J. Carter"][data-sponsor-unit="82nd Civil Engineer Sq"]');
              const depStatuses = [...document.querySelectorAll('#roster-tbody tr.dependent-row[data-sponsor="SrA J. Carter"] [data-dep-status]')].map(e => e.getAttribute('data-dep-status'));
              const allSafePill = !!document.querySelector('[data-family-all-safe="SrA J. Carter"]');
              const logHit = (liveEventsLog || []).some(e => /Marked whole family safe for SrA J\\. Carter/i.test(e.text) && /Elena Carter/.test(e.text));
              return {
                sponsorSafe: spRow ? /Reported Safe/i.test(spRow.innerText) : false,
                depStatuses,
                allSafePill,
                logHit
              };
            }""")
            # Reload and verify persistence
            pg.reload(wait_until="domcontentloaded")
            pg.wait_for_selector("#view-home.active", timeout=10000)
            pg.wait_for_timeout(350)
            pg.click('.nav-item[data-view="accountability"]')
            pg.wait_for_timeout(250)
            pg.click('button[aria-label="Toggle household for SrA J. Carter"]')
            pg.wait_for_timeout(200)
            a2_reload = pg.evaluate("""() => {
              const spRow = document.querySelector('#roster-tbody tr[data-sponsor-row="SrA J. Carter"][data-sponsor-unit="82nd Civil Engineer Sq"]');
              const depStatuses = [...document.querySelectorAll('#roster-tbody tr.dependent-row[data-sponsor="SrA J. Carter"] [data-dep-status]')].map(e => e.getAttribute('data-dep-status'));
              return {
                sponsorSafe: spRow ? /Reported Safe/i.test(spRow.innerText) : false,
                allDepsSafe: depStatuses.length >= 2 && depStatuses.every(s => /^Safe/i.test(s)),
                safeOnCount: parseInt(document.getElementById('cnt-safe-on').textContent.replace(/,/g, ''), 10)
              };
            }""")
            check(
                "A2-MARK-WHOLE-FAMILY-SAFE",
                btn_fam_visible
                and after_safe > before_safe
                and a2_after["sponsorSafe"]
                and all(s.startswith("Safe") for s in a2_after["depStatuses"])
                and a2_after["allSafePill"]
                and a2_after["logHit"]
                and a2_reload["sponsorSafe"]
                and a2_reload["allDepsSafe"]
                and a2_reload["safeOnCount"] >= after_safe,
                json.dumps({"before": before_safe, "after": after_safe, "a2_after": a2_after, "a2_reload": a2_reload}),
            )

            # A3: "Hide dependents" checkbox next to "Hide TDY / deployed"
            pg.check("#chk-hide-dependents")
            pg.wait_for_timeout(200)
            a3 = pg.evaluate("""() => {
              const depRows = document.querySelectorAll('#roster-tbody tr.dependent-row, #roster-tbody tr.household-expand-row').length;
              const depPills = document.querySelectorAll('#roster-tbody .dep-count-pill').length;
              const depCntEl = document.getElementById('acc-dep-count-txt');
              const depCntHidden = !depCntEl || depCntEl.classList.contains('hidden') || depCntEl.textContent.trim() === '';
              const standaloneFam = /J\\. Rivera \\(Spouse\\)/.test(document.getElementById('roster-tbody').innerText);
              return { depRows, depPills, depCntHidden, standaloneFam };
            }""")
            check(
                "A3-HIDE-DEPENDENTS",
                a3["depRows"] == 0 and a3["depPills"] == 0 and a3["depCntHidden"] and (not a3["standaloneFam"]),
                json.dumps(a3),
            )
            pg.uncheck("#chk-hide-dependents")
            pg.wait_for_timeout(200)

            # A4: TDY/Deployed sponsor hidden while local on-base family visible; hidden when Hide dependents also checked; Include Dependents targeting
            a4_init = pg.evaluate("""() => {
              const spRow = document.querySelector('#roster-tbody tr[data-sponsor-row="TSgt M. Ramirez"]');
              return {
                hasSponsor: !!spRow,
                hasDeployedChip: spRow ? /Deployed/.test(spRow.innerText) : false
              };
            }""")
            pg.check("#chk-hide-tdy")
            pg.wait_for_timeout(200)
            a4_tdy_hidden = pg.evaluate("""() => {
              const spRow = document.querySelector('#roster-tbody tr[data-sponsor-row="TSgt M. Ramirez"]');
              const lfRow = document.querySelector('#roster-tbody tr.local-family-group-row[data-local-family-of="TSgt M. Ramirez"]');
              const lfDeps = [...document.querySelectorAll('#roster-tbody tr.dependent-row[data-sponsor="TSgt M. Ramirez"]')].map(tr => ({
                txt: tr.innerText.replace(/\\s+/g, ' ').trim(),
                badge: tr.querySelector('[data-dep-status]') ? tr.querySelector('[data-dep-status]').getAttribute('data-dep-status') : ''
              }));
              return {
                sponsorHidden: !spRow,
                localFamilyVisible: !!lfRow && /Local family of TSgt M\\. Ramirez/i.test(lfRow.innerText),
                depCount: lfDeps.length,
                deps: lfDeps
              };
            }""")
            pg.check("#chk-hide-dependents")
            pg.wait_for_timeout(200)
            a4_both_hidden = pg.evaluate("""() => {
              const lfRow = document.querySelector('#roster-tbody tr.local-family-group-row[data-local-family-of="TSgt M. Ramirez"]');
              const lfDeps = document.querySelectorAll('#roster-tbody tr.dependent-row[data-sponsor="TSgt M. Ramirez"]').length;
              return { localFamilyHidden: !lfRow && lfDeps === 0 };
            }""")
            pg.uncheck("#chk-hide-dependents")
            pg.uncheck("#chk-hide-tdy")

            # A4 Include Dependents targeting check in Composer
            pg.click('.nav-item[data-view="composer"]')
            pg.wait_for_timeout(250)
            a4_comp = pg.evaluate("""() => {
              const depChk = document.getElementById('comp-include-dependents');
              const exclChk = document.getElementById('chk-exclude-deployed');
              if (exclChk) { exclChk.checked = true; }
              if (depChk) { depChk.checked = true; onComposerDependentsToggle(); }
              const withDep = parseInt(document.getElementById('rail-total').textContent.replace(/,/g, ''), 10);
              const famWithDep = parseInt(document.getElementById('rail-fam').textContent.replace(/,/g, ''), 10);
              const hintWithDep = (document.getElementById('comp-dep-hint') || {}).textContent || '';
              if (depChk) { depChk.checked = false; onComposerDependentsToggle(); }
              const withoutDep = parseInt(document.getElementById('rail-total').textContent.replace(/,/g, ''), 10);
              const famWithoutDep = parseInt(document.getElementById('rail-fam').textContent.replace(/,/g, ''), 10);
              if (depChk) { depChk.checked = true; onComposerDependentsToggle(); }
              if (exclChk) { exclChk.checked = false; syncComposerRail(); }
              return { withDep, withoutDep, famWithDep, famWithoutDep, hintWithDep };
            }""")
            a4_dep_names = " ".join(d["txt"] for d in a4_tdy_hidden["deps"])
            check(
                "A4-TDY-LOCAL-FAMILY",
                a4_init["hasSponsor"]
                and a4_init["hasDeployedChip"]
                and a4_tdy_hidden["sponsorHidden"]
                and a4_tdy_hidden["localFamilyVisible"]
                and a4_tdy_hidden["depCount"] >= 2
                and "Camila Ramirez" in a4_dep_names
                and "Mateo Ramirez" in a4_dep_names
                and a4_both_hidden["localFamilyHidden"]
                and a4_comp["withDep"] > a4_comp["withoutDep"]
                and a4_comp["famWithDep"] > 0
                and a4_comp["famWithoutDep"] == 0
                and "local on-base family of TDY/Deployed" in a4_comp["hintWithDep"],
                json.dumps({"init": a4_init, "tdyHidden": a4_tdy_hidden, "both": a4_both_hidden, "comp": a4_comp}),
            )

            ctx.close()

            # ===============================================================
            # PART B1 & B2: STRICT EXERCISE MODE ISOLATION & SWITCH TO LIVE OPS
            # ===============================================================
            # Use 1100x720 viewport so Desktop Pop-Up overlays overlap the modal area (previously caused B2 click interception!)
            ctx2, pg2, errs2 = open_console(browser, base_url, is_static, w=1100, h=720)

            # Launch 2 Live alerts so active Live alerts + stacked Desktop Pop-Up overlays exist
            pg2.evaluate("""() => {
              openLaunchModal('weather');
              document.getElementById('launch-verify-chk').checked = true;
              executeScenarioLaunch();
            }""")
            pg2.wait_for_timeout(1600)
            pg2.evaluate("""() => {
              openLaunchModal('shooter');
              document.getElementById('launch-verify-chk').checked = true;
              executeScenarioLaunch();
            }""")
            pg2.wait_for_timeout(350)

            # B2 (Live -> Exercise with active alerts)
            pg2.click("#btn-mode-ex")
            pg2.wait_for_timeout(200)
            modal_ex_open = pg2.evaluate("() => document.getElementById('modal-mode-switch').classList.contains('open')")
            pg2.click("#mode-switch-confirm-btn")
            pg2.wait_for_timeout(300)
            in_ex_after_switch = pg2.evaluate("() => state.exerciseMode === true && !document.getElementById('modal-mode-switch').classList.contains('open')")
            check("B2-LIVE-TO-EXERCISE-WITH-ACTIVE", modal_ex_open and in_ex_after_switch, f"modal={modal_ex_open} inEx={in_ex_after_switch}")

            # B1: Verify STRICT Exercise Mode isolation across Command Home Tiers 1-5 & all views!
            b1_home = pg2.evaluate("""() => {
              const bannerAlertHidden = document.getElementById('banner-active-alert').classList.contains('hidden');
              const bannerExVis = !document.getElementById('banner-exercise').classList.contains('hidden');
              const incTxt = document.getElementById('home-incident-state').innerText;
              const t1Txt = document.getElementById('home-tier-issues').innerText;
              const t2Txt = document.getElementById('home-tier-active-body').innerText;
              const t4Txt = document.getElementById('home-tier-scheduled').innerText;
              const t5Txt = document.getElementById('home-tier-health').innerText;
              const dpopLiveCount = document.querySelectorAll('#desktop-popup-overlay-layer .dpop-overlay-item').length;
              return {
                bannerAlertHidden,
                bannerExVis,
                incHasLiveId: /PA-SPS-2026-1219-042|Active Shooter|Tornado/i.test(incTxt),
                t1HasLiveCap: /NWS Tornado|Lightning Within|CAP-1|CAP-2|Events Log sign-off|Saved draft/i.test(t1Txt),
                t2HasLiveAlert: /LIVE|Tornado|Active Shooter|PA-SPS-2026-1219-042/i.test(t2Txt),
                t2HasStandby: /EXERCISE STANDBY/i.test(t2Txt),
                t4HasLiveSched: /Weekly EMNS Giant Voice|362 TRS Squadron Recall|Daily NWS CAP/i.test(t4Txt),
                t5HasLiveCapCount: /4 Active|99,097/.test(t5Txt),
                dpopLiveCount
              };
            }""")
            # Check Drafts, History, Scheduled, CAP Feeds, Accountability, Events Log in Exercise Mode
            pg2.click('.nav-item[data-view="drafts"]')
            pg2.wait_for_timeout(150)
            ex_drafts_txt = pg2.locator("#drafts-tbody").inner_text()
            pg2.click('.nav-item[data-view="history"]')
            pg2.wait_for_timeout(150)
            ex_hist_txt = pg2.locator("#hist-sent-tbody").inner_text()
            pg2.click('.nav-item[data-view="scheduled"]')
            pg2.wait_for_timeout(150)
            ex_sched_txt = pg2.locator("#sched-tbody").inner_text()
            pg2.click('.nav-item[data-view="scenarios"]')
            pg2.wait_for_timeout(150)
            pg2.click('#view-scenarios .tab-btn[data-sc-tab="cap"]')
            pg2.wait_for_timeout(150)
            ex_cap_txt = pg2.locator("#sc-cap-tbody").inner_text()
            pg2.click('.nav-item[data-view="accountability"]')
            pg2.wait_for_timeout(150)
            ex_acc_txt = pg2.locator("#roster-tbody").inner_text() + " " + pg2.locator("#assist-queue-tbody").inner_text()
            pg2.click('.nav-item[data-view="events"]')
            pg2.wait_for_timeout(150)
            ex_log_txt = pg2.locator("#events-log-container").inner_text()
            # Even clicking Live tab while in Exercise Mode must NOT expose Live Ops log rows
            pg2.click('#events-log-tabs button[data-evtab="live"]')
            pg2.wait_for_timeout(150)
            ex_live_tab_rows = pg2.locator("#events-log-container tbody tr").count()
            pg2.click('#events-log-tabs button[data-evtab="exercise"]')
            pg2.wait_for_timeout(150)

            b1_views_ok = (
                "NWS Tornado" not in ex_drafts_txt
                and "Delayed Reporting" not in ex_drafts_txt
                and "PA-SPS-2026-1218-031" not in ex_hist_txt
                and "Weekly EMNS Giant Voice" not in ex_sched_txt
                and "NWS Tornado" not in ex_cap_txt
                and "SrA J. Carter" not in ex_acc_txt
                and "Weekly EMNS supervisory test completed" not in ex_log_txt
                and ex_live_tab_rows == 0
            )
            check(
                "B1-EXERCISE-MODE-STRICT-ISOLATION",
                b1_home["bannerAlertHidden"]
                and b1_home["bannerExVis"]
                and (not b1_home["incHasLiveId"])
                and (not b1_home["t1HasLiveCap"])
                and (not b1_home["t2HasLiveAlert"])
                and b1_home["t2HasStandby"]
                and (not b1_home["t4HasLiveSched"])
                and (not b1_home["t5HasLiveCapCount"])
                and b1_home["dpopLiveCount"] == 0
                and b1_views_ok,
                json.dumps({"home": b1_home, "views_ok": b1_views_ok, "ex_live_tab_rows": ex_live_tab_rows}),
            )

            # Launch 2 Exercise alerts so Exercise overlays exist too, then test B2: Stay in Current Mode + Switch to Live Ops
            pg2.click('.nav-item[data-view="home"]')
            pg2.wait_for_timeout(200)
            pg2.evaluate("""() => {
              openLaunchModal('weather');
              document.getElementById('launch-verify-chk').checked = true;
              executeScenarioLaunch();
            }""")
            pg2.wait_for_timeout(1600)
            pg2.evaluate("""() => {
              openLaunchModal('shooter');
              document.getElementById('launch-verify-chk').checked = true;
              executeScenarioLaunch();
            }""")
            pg2.wait_for_timeout(300)

            # Click Live Ops -> Stay in Current Mode cancels cleanly
            pg2.click("#btn-mode-live")
            pg2.wait_for_timeout(200)
            pg2.click('#modal-mode-switch button:has-text("Stay in Current Mode")')
            pg2.wait_for_timeout(200)
            stay_ok = pg2.evaluate("() => state.exerciseMode === true && !document.getElementById('modal-mode-switch').classList.contains('open') && state.pendingModeSwitch === null")
            check("B2-STAY-IN-CURRENT-MODE", stay_ok, f"stay_ok={stay_ok}")

            # Click Live Ops -> Click "Switch to Live Ops" (must NOT be intercepted by dpop-overlay-layer!)
            pg2.click("#btn-mode-live")
            pg2.wait_for_timeout(200)
            pg2.click("#mode-switch-confirm-btn")
            pg2.wait_for_timeout(350)
            live_after = pg2.evaluate("""() => {
              const t2 = document.getElementById('home-tier-active-body').innerText;
              const liveBtnActive = document.getElementById('btn-mode-live').classList.contains('active');
              const modalClosed = !document.getElementById('modal-mode-switch').classList.contains('open');
              const noExInTier2 = !/EXERCISE/i.test(t2);
              const hasLiveInTier2 = /LIVE/.test(t2);
              return { exerciseMode: state.exerciseMode, liveBtnActive, modalClosed, noExInTier2, hasLiveInTier2 };
            }""")
            # Reload to verify Live Ops persistence
            pg2.reload(wait_until="domcontentloaded")
            pg2.wait_for_selector("#view-home.active", timeout=10000)
            pg2.wait_for_timeout(350)
            persisted_live = pg2.evaluate("() => state.exerciseMode === false && document.getElementById('btn-mode-live').classList.contains('active')")
            check(
                "B2-SWITCH-TO-LIVE-OPS-WITH-ACTIVE-ALERTS",
                (not live_after["exerciseMode"])
                and live_after["liveBtnActive"]
                and live_after["modalClosed"]
                and live_after["noExInTier2"]
                and live_after["hasLiveInTier2"]
                and persisted_live,
                json.dumps({"live_after": live_after, "persisted_live": persisted_live}),
            )

            # B1 Reverse check: verify Exercise records never appear in Live Ops History, Scheduled, Drafts, or Events Log
            pg2.click('.nav-item[data-view="history"]')
            pg2.wait_for_timeout(150)
            live_hist_txt = pg2.locator("#hist-sent-tbody").inner_text()
            pg2.click('.nav-item[data-view="scheduled"]')
            pg2.wait_for_timeout(150)
            live_sched_txt = pg2.locator("#sched-tbody").inner_text()
            pg2.click('.nav-item[data-view="events"]')
            pg2.wait_for_timeout(150)
            pg2.click('#events-log-tabs button[data-evtab="exercise"]')
            pg2.wait_for_timeout(150)
            live_ex_tab_rows = pg2.locator("#events-log-container tbody tr").count()
            check(
                "B1-NO-EXERCISE-RECORDS-IN-LIVE-OPS",
                "EXERCISE" not in live_hist_txt and "EXERCISE" not in live_sched_txt and live_ex_tab_rows == 0,
                f"exInHist={'EXERCISE' in live_hist_txt} exInSched={'EXERCISE' in live_sched_txt} liveExTabRows={live_ex_tab_rows}",
            )

            ctx2.close()

            # ===============================================================
            # PART B3, B4, B5, B6: SILENT BUTTONS, LOCAL->ZULU, AMENDMENTS, VOICE
            # ===============================================================
            ctx3, pg3, errs3 = open_console(browser, base_url, is_static)

            # B3a: Set & Log Start — empty inline error, then valid name + STARTEX log + reload persistence
            pg3.click("#btn-mode-ex")
            pg3.wait_for_timeout(200)
            pg3.click("#btn-ex-kind-named")
            pg3.wait_for_timeout(150)
            pg3.fill("#ex-name-input", "")
            pg3.click("#btn-ex-apply-name")
            pg3.wait_for_timeout(200)
            ex_err = pg3.evaluate("""() => {
              const el = document.getElementById('ex-name-error');
              if (!el) return { vis: false, txt: '' };
              const r = el.getBoundingClientRect();
              return { vis: !el.classList.contains('hidden') && r.width > 0 && r.height > 0, txt: el.textContent.trim() };
            }""")
            pg3.fill("#ex-name-input", "Exercise Iron Shield")
            pg3.click("#btn-ex-apply-name")
            pg3.wait_for_timeout(250)
            ex_ok_toast = is_toast_visibly_shown(pg3)
            ex_ok_state = pg3.evaluate("""() => {
              const stEl = document.getElementById('ex-name-status');
              const stVis = !!(stEl && !stEl.classList.contains('hidden') && stEl.textContent.includes('Exercise Iron Shield'));
              const logHit = (exerciseEventsLog || []).find(e => /STARTEX/.test(e.text) && /Iron Shield/i.test(e.text));
              return { name: state.exerciseName, stVis, logText: logHit ? logHit.text : '' };
            }""")
            pg3.reload(wait_until="domcontentloaded")
            pg3.wait_for_selector("#view-home.active", timeout=10000)
            pg3.wait_for_timeout(350)
            ex_reload_name = pg3.evaluate("() => state.exerciseName")
            check(
                "B3-SET-AND-LOG-START",
                ex_err["vis"]
                and len(ex_err["txt"]) > 5
                and ex_ok_toast["visible"]
                and ex_ok_state["name"] == "Exercise Iron Shield"
                and ex_ok_state["stVis"]
                and bool(FULL_ZULU_RE.search(ex_ok_state["logText"]))
                and ex_reload_name == "Exercise Iron Shield",
                json.dumps({"err": ex_err, "toast": ex_ok_toast, "ok": ex_ok_state, "reload": ex_reload_name}),
            )

            # B3b: All 8/9 previously silent controls show visible toast confirmation
            silent_results = {}
            pg3.click('button.signout-btn')
            pg3.wait_for_timeout(150)
            silent_results["Sign Out"] = is_toast_visibly_shown(pg3)

            pg3.evaluate("() => switchView('admin-monitoring')")
            pg3.wait_for_timeout(200)
            pg3.click('#mon-pane-incident button:has-text("Run Self-Test")')
            pg3.wait_for_timeout(150)
            silent_results["Monitoring: Run Self-Test"] = is_toast_visibly_shown(pg3)

            pg3.click('#view-admin-monitoring .tab-btn[data-mtab="snmp"]')
            pg3.wait_for_timeout(150)
            pg3.click('#mon-pane-snmp button:has-text("Send Test Trap")')
            pg3.wait_for_timeout(150)
            silent_results["Monitoring: Send Test Trap"] = is_toast_visibly_shown(pg3)

            pg3.click('#view-admin-monitoring .tab-btn[data-mtab="otel"]')
            pg3.wait_for_timeout(150)
            pg3.click('#mon-pane-otel button:has-text("Test OTLP")')
            pg3.wait_for_timeout(150)
            silent_results["Monitoring: Test OTLP"] = is_toast_visibly_shown(pg3)

            pg3.click('#view-admin-monitoring .tab-btn[data-mtab="eventlogs"]')
            pg3.wait_for_timeout(150)
            pg3.click('#mon-pane-eventlogs button:has-text("Columns")')
            pg3.wait_for_timeout(150)
            silent_results["Monitoring: Columns"] = is_toast_visibly_shown(pg3)

            pg3.evaluate("() => switchView('admin-apiserver')")
            pg3.wait_for_timeout(200)
            pg3.click('#view-admin-apiserver button:has-text("Reset")')
            pg3.wait_for_timeout(150)
            silent_results["API Server: Reset"] = is_toast_visibly_shown(pg3)
            pg3.click('#view-admin-apiserver button:has-text("Save")')
            pg3.wait_for_timeout(150)
            silent_results["API Server: Save"] = is_toast_visibly_shown(pg3)

            pg3.evaluate("() => switchView('admin-installation')")
            pg3.wait_for_timeout(200)
            pg3.click('#view-admin-installation button:has-text("Save Configuration")')
            pg3.wait_for_timeout(150)
            silent_results["Installation: Save Configuration"] = is_toast_visibly_shown(pg3)

            pg3.evaluate("() => switchView('admin-confirmations')")
            pg3.wait_for_timeout(200)
            pg3.click('#view-admin-confirmations button:has-text("Save Confirmation")')
            pg3.wait_for_timeout(150)
            silent_results["Confirmations: Save Confirmation"] = is_toast_visibly_shown(pg3)

            all_visible = all(v["visible"] and len(v["text"]) > 0 for v in silent_results.values())
            check("B3-ALL-8-CONTROLS-VISIBLE-FEEDBACK", all_visible, json.dumps({k: v["visible"] for k, v in silent_results.items()}))

            # B4: Local datetime-local inputs for STARTEX, ENDEX, Scheduled, Expiration -> full Zulu in Events Log
            pg3.click('.nav-item[data-view="events"]')
            pg3.wait_for_timeout(200)
            pg3.evaluate("() => selectLogTemplate('ex_start')")
            pg3.wait_for_timeout(150)
            startex_inp = pg3.evaluate("""() => {
              const el = document.getElementById('ltpl-ex_start-startZulu');
              const lbl = document.querySelector('label[for="ltpl-ex_start-startZulu"]');
              return { type: el && el.type, val: el && el.value, label: lbl && lbl.textContent };
            }""")
            pg3.fill("#ltpl-ex_start-scenario", "QRC 500-01 Weather Drill")
            pg3.click('#log-template-form button[type="submit"]')
            pg3.wait_for_timeout(250)

            pg3.evaluate("() => selectLogTemplate('ex_end')")
            pg3.wait_for_timeout(150)
            endex_inp = pg3.evaluate("""() => {
              const el = document.getElementById('ltpl-ex_end-endZulu');
              const lbl = document.querySelector('label[for="ltpl-ex_end-endZulu"]');
              return { type: el && el.type, val: el && el.value, label: lbl && lbl.textContent };
            }""")
            pg3.fill("#ltpl-ex_end-outcome", "98.2% drill accountability achieved")
            pg3.click('#log-template-form button[type="submit"]')
            pg3.wait_for_timeout(250)

            ex_ts_cells = pg3.evaluate("""() => [...document.querySelectorAll('#events-log-container .zulu-ts-cell')].map(e => e.textContent.trim())""")
            ex_start_end_texts = pg3.evaluate("""() => [...document.querySelectorAll('#events-log-container tbody tr')].map(tr => tr.innerText).filter(t => /STARTEX|ENDEX/.test(t))""")

            # Check Composer scheduled & expiration datetime-local inputs
            pg3.click('.nav-item[data-view="composer"]')
            pg3.wait_for_timeout(200)
            comp_dt = pg3.evaluate("""() => {
              const s = document.getElementById('comp-sched-dt');
              const e = document.getElementById('comp-expire-dt');
              const elbl = document.querySelector('label[for="comp-expire-dt"]');
              return {
                schedType: s && s.type, schedVal: s && s.value,
                expType: e && e.type, expVal: e && e.value,
                expLabel: elbl && elbl.textContent
              };
            }""")
            b4_ok = (
                startex_inp["type"] == "datetime-local"
                and bool(startex_inp["val"])
                and "Local" in (startex_inp["label"] or "")
                and endex_inp["type"] == "datetime-local"
                and bool(endex_inp["val"])
                and "Local" in (endex_inp["label"] or "")
                and comp_dt["schedType"] == "datetime-local"
                and bool(comp_dt["schedVal"])
                and comp_dt["expType"] == "datetime-local"
                and bool(comp_dt["expVal"])
                and "Local" in (comp_dt["expLabel"] or "")
                and len(ex_ts_cells) > 0
                and all(bool(FULL_ZULU_RE.search(ts)) for ts in ex_ts_cells)
                and any(bool(FULL_ZULU_RE.search(t)) for t in ex_start_end_texts)
            )
            check(
                "B4-LOCAL-DATETIME-TO-FULL-ZULU",
                b4_ok,
                json.dumps({"startex": startex_inp, "endex": endex_inp, "comp_dt": comp_dt, "ts_sample": ex_ts_cells[:3]}),
            )

            # B5: Inline Original + Amended in BOTH Exercise and Live Ops Events Log
            pg3.click('.nav-item[data-view="events"]')
            pg3.wait_for_timeout(200)
            ex_first_num = pg3.locator("#events-log-container tbody tr").first.get_attribute("data-log-entry-num")
            pg3.locator('#events-log-container tbody tr button:has-text("Amend")').first.click()
            pg3.wait_for_timeout(200)
            pg3.fill("#amend-text-input", "Corrected drill accountability figure to 98.4%")
            pg3.fill("#amend-reason-input", "Verified with 82 TRG COR")
            pg3.click('#modal-amend-log button:has-text("Append Linked Amendment")')
            pg3.wait_for_timeout(250)
            ex_amend_row = pg3.locator(f'#events-log-container tbody tr[data-log-entry-num="{ex_first_num}"]').first.inner_text()
            ex_amend_ok = (
                "Original:" in ex_amend_row
                and "Amended:" in ex_amend_row
                and "Corrected drill accountability figure to 98.4%" in ex_amend_row
                and "Verified with 82 TRG COR" in ex_amend_row
                and "Amendment #" in ex_amend_row
                and bool(FULL_ZULU_RE.search(ex_amend_row))
            )

            # Switch to Live Ops and test Live Ops amendment too
            pg3.click("#btn-mode-live")
            pg3.wait_for_timeout(200)
            if pg3.locator("#modal-mode-switch.open").count():
                pg3.click("#mode-switch-confirm-btn")
                pg3.wait_for_timeout(250)
            pg3.click('.nav-item[data-view="events"]')
            pg3.wait_for_timeout(200)
            live_first_num = pg3.locator("#events-log-container tbody tr").first.get_attribute("data-log-entry-num")
            pg3.locator('#events-log-container tbody tr button:has-text("Amend")').first.click()
            pg3.wait_for_timeout(200)
            pg3.fill("#amend-text-input", "Clarified 12 of 12 Giant Voice poles verified")
            pg3.fill("#amend-reason-input", "CES radio confirmation")
            pg3.click('#modal-amend-log button:has-text("Append Linked Amendment")')
            pg3.wait_for_timeout(250)
            live_amend_row = pg3.locator(f'#events-log-container tbody tr[data-log-entry-num="{live_first_num}"]').first.inner_text()
            live_amend_ok = (
                "Original:" in live_amend_row
                and "Amended:" in live_amend_row
                and "Clarified 12 of 12 Giant Voice poles verified" in live_amend_row
                and "CES radio confirmation" in live_amend_row
                and "Amendment #" in live_amend_row
                and bool(FULL_ZULU_RE.search(live_amend_row))
            )
            check("B5-INLINE-AMENDMENTS-LIVE-AND-EXERCISE", ex_amend_ok and live_amend_ok, f"ex={ex_amend_ok} live={live_amend_ok} live_row={live_amend_row[:160]}")

            # B6: Optional Voice Preview — no mandatory checkbox gate, send not blocked
            pg3.click('.nav-item[data-view="composer"]')
            pg3.wait_for_timeout(200)
            b6 = pg3.evaluate("""() => {
              if (!state.composerChannels.has('Giant / Small Voice')) state.composerChannels.add('Giant / Small Voice');
              document.getElementById('comp-headline').value = 'B6 Voice Optional Test';
              document.getElementById('comp-msg-duty').value = 'For Sheppard AFB. Tornado warning in effect. Move immediately to interior shelter until All Clear.';
              document.getElementById('comp-verify-chk').checked = true;
              updateComposerChecks();
              syncComposerRail();
              const panel = document.getElementById('comp-voice-preview-panel');
              const playBtn = panel ? panel.querySelector('button[onclick*="playVoicePreview"]') : null;
              const chkEl = document.getElementById('comp-voice-verify-chk');
              const wrapEl = document.getElementById('comp-voice-verify-wrap');
              const sendBtn = document.getElementById('comp-send-btn');
              return {
                panelVis: !!(panel && !panel.classList.contains('hidden')),
                playBtnVis: !!(playBtn && playBtn.offsetParent !== null),
                noCheckboxGate: !chkEl && !wrapEl,
                sendEnabled: !!(sendBtn && !sendBtn.disabled)
              };
            }""")
            # Actually click Send without ever clicking Play Voice Preview -> Confirm modal opens!
            pg3.click("#comp-send-btn")
            pg3.wait_for_timeout(200)
            send_modal_open = pg3.evaluate("() => document.getElementById('modal-send-confirm').classList.contains('open')")
            pg3.evaluate("() => closeModal('modal-send-confirm')")
            check(
                "B6-OPTIONAL-VOICE-PREVIEW",
                b6["panelVis"] and b6["playBtnVis"] and b6["noCheckboxGate"] and b6["sendEnabled"] and send_modal_open,
                json.dumps({"b6": b6, "send_modal_open": send_modal_open}),
            )

            all_errs = errs + errs2 + errs3
            check("ZERO-CONSOLE-ERRORS", len(all_errs) == 0, f"errs={all_errs}")

            ctx3.close()
        finally:
            browser.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=None, help="Existing server base URL")
    ap.add_argument("--static", action="store_true", help="Use local Python static HTTP server fallback")
    args = ap.parse_args()

    run_guardrail_checks()

    proc = None
    httpd = None
    is_static = False
    try:
        if args.base:
            base_url = args.base.rstrip("/")
        elif args.static or not shutil.which("node"):
            is_static = True
            httpd, base_url = start_static_server()
            print(f"[INFO] Running against Python static fallback at {base_url}", flush=True)
        else:
            port = find_free_port()
            proc, base_url = start_node_server(port)
            print(f"[INFO] Started Node server on {base_url}", flush=True)
        run_playwright_checks(base_url, is_static)
    finally:
        if proc:
            try:
                proc.terminate()
                proc.wait(timeout=4)
            except Exception:
                proc.kill()
        if httpd:
            httpd.shutdown()

    passed = sum(1 for r in RESULTS if r["status"] == "PASS")
    total = len(RESULTS)
    print(f"\nSUMMARY: {passed}/{total} checks passed", flush=True)
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
