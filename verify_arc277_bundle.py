#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.
"""Comprehensive Playwright verification suite for ARC-277 + ARC-278 + ARC-279 + ARC-280.

Covers:
  - PW-CH-01..PW-CH-40 (Fresh 5-tier Command Home + Declutter + Scheduled Alerts)
  - PW-CG-24..PW-CG-44 (GIS Upper-Right Map + Left/Bottom Controls + Full-Screen Projection)
  - T2-01..T2-05 (ARC-278 Simplified New Alert, QRC Builder, Editable Launch Modal, Include Dependents)
  - T3-01..T3-05 (ARC-279 Desktop Notification Preview, 1-4 Responses, No Auto-Dismiss, Severity Stacking, <=3s Sound)
  - T4-01..T4-02 (ARC-280 Zero MAJCOM Lock, Auto-Match Desktop Pop-Up & Blank Fallback)

Usage:
  python3 verify_arc277_bundle.py BASE_URL [OUTDIR]
"""

import json
import os
import re
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE_URL = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8799"
OUTDIR = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("arc277_evidence")
OUTDIR.mkdir(parents=True, exist_ok=True)

RESULTS = []
BANNED_COPY_RE = re.compile(r"\b(Desktop\s+Alert|AtHoc|Everbridge|BlackBerry|Rave\s+Alert|Alertus|Genasys)\b", re.IGNORECASE)


def check(cid, passed, detail=""):
    status = "PASS" if passed else "FAIL"
    RESULTS.append({"id": cid, "status": status, "detail": str(detail)[:400]})
    print(f"[{status}] {cid}: {str(detail)[:220]}", flush=True)
    return bool(passed)


def open_console(browser, w=1366, h=768, theme="light"):
    ctx = browser.new_context(viewport={"width": w, "height": h}, accept_downloads=True)
    ctx.add_init_script(f"""
      try {{
        localStorage.setItem('pingalert_theme', '{theme}');
        localStorage.setItem('pingalert_tour_seen_v9', '1');
        localStorage.setItem('pingalert_buyer_tour_seen', '1');
      }} catch (e) {{}}
    """)
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errs.append(f"console.error: {m.text}") if m.type == "error" and "/api/translate" not in m.text else None)
    pg.goto(BASE_URL, wait_until="domcontentloaded")
    pg.wait_for_selector("#view-home.active", timeout=10000)
    pg.wait_for_timeout(350)
    return ctx, pg, errs


def switch_persona(pg, uid):
    pg.evaluate("(uid) => window.BatchBPermissions && window.BatchBPermissions.setInspectedIdentity(uid)", uid)
    pg.wait_for_timeout(150)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])

        # =====================================================================
        # PART A: COMMAND HOME & SCHEDULED ALERTS (PW-CH-01 .. PW-CH-40)
        # =====================================================================
        ctx, pg, errs = open_console(browser, 1366, 768, "light")
        pg.screenshot(path=str(OUTDIR / "home-1366-light-cap.png"), full_page=False)

        # PW-CH-01 & PW-CH-02: Tier visual order and DOM order
        order_info = pg.evaluate("""() => {
          const ids = ['home-incident-state', 'home-tier-issues', 'home-tier-active', 'home-tier-qrc', 'home-tier-scheduled', 'home-tier-health'];
          const tops = ids.map(id => {
            const el = document.getElementById(id);
            return el ? Math.round(el.getBoundingClientRect().top) : -1;
          });
          const children = [...document.getElementById('view-home').children].map(c => c.id);
          const domIdx = ids.map(id => children.indexOf(id));
          return { tops, domIdx };
        }""")
        tops_inc = all(order_info["tops"][i] < order_info["tops"][i + 1] for i in range(len(order_info["tops"]) - 1)) and order_info["tops"][0] > 0
        dom_inc = all(order_info["domIdx"][i] >= 0 and order_info["domIdx"][i] < order_info["domIdx"][i + 1] for i in range(len(order_info["domIdx"]) - 1))
        check("PW-CH-01", tops_inc, f"tops={order_info['tops']}")
        check("PW-CH-02", dom_inc, f"domIdx={order_info['domIdx']}")

        # PW-CH-03: Zero LIFE SAFETY on Command Home CAP cards
        ch03 = pg.evaluate("""() => {
          const t1 = document.getElementById('home-tier-issues');
          const txt = t1 ? t1.innerText : '';
          const pills = t1 ? t1.querySelectorAll('.pill-life-safety, [data-life-safety-badge]').length : -1;
          return { hasLsText: /life\\s+safety/i.test(txt), pills };
        }""")
        check("PW-CH-03", not ch03["hasLsText"] and ch03["pills"] == 0, json.dumps(ch03))

        # PW-CH-04: CAP card salience (6px crimson left border, 16px bold headline, icon, meta, expiry not provided)
        ch04 = pg.evaluate("""() => {
          const card = document.querySelector('#home-tier-issues .issue-card--cap');
          if (!card) return null;
          const cs = getComputedStyle(card);
          const hl = card.querySelector('.issue-card__headline');
          const hlCs = hl ? getComputedStyle(hl) : null;
          const meta = card.querySelector('.issue-card__meta')?.innerText || '';
          return {
            borderLeftW: cs.borderLeftWidth,
            borderLeftCol: cs.borderLeftColor,
            fontSize: hlCs ? hlCs.fontSize : '',
            fontWeight: hlCs ? parseInt(hlCs.fontWeight, 10) : 0,
            hasIcon: !!card.querySelector('.issue-card__icon'),
            meta
          };
        }""")
        check(
            "PW-CH-04",
            ch04 is not None
            and ch04["borderLeftW"] == "6px"
            and ch04["fontSize"] == "16px"
            and ch04["fontWeight"] >= 700
            and ch04["hasIcon"]
            and "Received" in ch04["meta"]
            and "Expiry not provided" in ch04["meta"],
            json.dumps(ch04),
        )

        # PW-CH-05: CAP Review & Launch opens modal (unchecked, disabled, 0 sends, no LIFE SAFETY tag); Edit Message opens composer
        pg.click('#home-tier-issues .issue-card--cap button[data-cap-review]')
        pg.wait_for_timeout(200)
        ch05_launch = pg.evaluate("""() => {
          const m = document.getElementById('modal-launch');
          return {
            open: m.classList.contains('open'),
            chkChecked: document.getElementById('launch-verify-chk').checked,
            btnDisabled: document.getElementById('launch-confirm-btn').disabled,
            activeAlerts: state.activeAlerts.length,
            pillText: document.getElementById('launch-pill').textContent.trim(),
            modalHasLsTag: /life\\s+safety/i.test(document.getElementById('launch-pill').textContent || '')
          };
        }""")
        pg.click('#modal-launch button:has-text("Cancel")')
        pg.wait_for_timeout(150)
        pg.click('#home-tier-issues .issue-card--cap button[data-cap-edit]')
        pg.wait_for_timeout(150)
        in_comp = pg.evaluate("document.getElementById('view-composer').classList.contains('active')")
        pg.evaluate("switchView('home')")
        pg.wait_for_timeout(150)
        check(
            "PW-CH-05",
            ch05_launch["open"]
            and not ch05_launch["chkChecked"]
            and ch05_launch["btnDisabled"]
            and ch05_launch["activeAlerts"] == 0
            and not ch05_launch["modalHasLsTag"]
            and in_comp,
            json.dumps({"launch": ch05_launch, "in_comp": in_comp}),
        )

        # PW-CH-06: Dismiss / Acknowledge confirm -> removes card, writes Events Log row, Undo restores
        cap_before = pg.evaluate("capQueue.length")
        log_before = pg.evaluate("liveEventsLog.length")
        pg.click('#home-tier-issues .issue-card--cap button[data-cap-ack]')
        pg.wait_for_timeout(150)
        ack_modal_open = pg.evaluate("document.getElementById('modal-cap-ack').classList.contains('open')")
        pg.click("#btn-cap-ack-confirm")
        pg.wait_for_timeout(200)
        after_ack = pg.evaluate("""() => ({
          capLen: capQueue.length,
          logLen: liveEventsLog.length,
          lastLog: liveEventsLog[liveEventsLog.length - 1]?.text || '',
          undoVisible: !document.getElementById('toast').classList.contains('hidden') && document.getElementById('toast-action-btn').textContent.trim() === 'Undo'
        })""")
        pg.click("#toast-action-btn")
        pg.wait_for_timeout(200)
        cap_restored = pg.evaluate("capQueue.length")
        check(
            "PW-CH-06",
            ack_modal_open
            and after_ack["capLen"] == cap_before - 1
            and after_ack["logLen"] == log_before + 1
            and "CAP acknowledged" in after_ack["lastLog"]
            and after_ack["undoVisible"]
            and cap_restored == cap_before,
            json.dumps({"after_ack": after_ack, "cap_restored": cap_restored}),
        )

        # PW-CH-07: Tier 1 quiet state (empty capQueue -> 36px green strip or <=72px with follow-up)
        ch07 = pg.evaluate("""() => {
          const saved = capQueue.splice(0, capQueue.length);
          renderHome();
          const clearEl = document.getElementById('home-tier-issues-clear');
          const tierEl = document.getElementById('home-tier-issues');
          const clearRect = clearEl ? clearEl.getBoundingClientRect() : null;
          const tierRect = tierEl ? tierEl.getBoundingClientRect() : null;
          const txt = clearEl ? clearEl.innerText : '';
          const shiftBottom = document.getElementById('home-shift-tools').getBoundingClientRect().bottom;
          capQueue.push(...saved);
          renderHome();
          return {
            hasClear: !!clearEl,
            txt,
            clearH: clearRect ? Math.round(clearRect.height) : -1,
            tierH: tierRect ? Math.round(tierRect.height) : -1,
            shiftBottom: Math.round(shiftBottom)
          };
        }""")
        check(
            "PW-CH-07",
            ch07["hasClear"] and "All Clear — No Immediate Issues" in ch07["txt"] and ch07["clearH"] <= 38 and ch07["tierH"] <= 80,
            json.dumps(ch07),
        )

        # PW-CH-08: Fault promotion from Tier 5 -> Tier 1 fault card, clearing removes it
        ch08 = pg.evaluate("""() => {
          window.setSystemHealthState('Voice / Giant Voice', 'Fault', '3 of 12 zones not responding');
          const hasFaultCard = !!document.querySelector('#home-tier-issues .issue-card--fault');
          const chChipTxt = document.querySelector('[data-health-ch="Voice / Giant Voice"]')?.innerText || '';
          window.setSystemHealthState('Voice / Giant Voice', 'Healthy', '');
          const goneAfterClear = !document.querySelector('#home-tier-issues .issue-card--fault');
          return { hasFaultCard, chChipTxt, goneAfterClear };
        }""")
        check("PW-CH-08", ch08["hasFaultCard"] and "Fault" in ch08["chChipTxt"] and ch08["goneAfterClear"], json.dumps(ch08))

        # PW-CH-09: Follow-up chips match pending actions; UCC scoped to own unit
        ch09_eac = pg.evaluate("() => document.querySelectorAll('#home-tier-issues .tier1-followup-chip').length")
        switch_persona(pg, "u9")
        ch09_ucc = pg.evaluate("() => document.getElementById('home-tier-issues').innerText")
        switch_persona(pg, "u1")
        check("PW-CH-09", ch09_eac >= 2 and "Unit scope: 362 TRS" in ch09_ucc, f"eacChips={ch09_eac}")

        # PW-CH-10: Tier 2 quiet state (one 36px line)
        ch10 = pg.evaluate("""() => {
          const el = document.querySelector('#home-tier-active [data-tier2-quiet="1"]');
          return el ? { txt: el.innerText, h: Math.round(el.getBoundingClientRect().height) } : null;
        }""")
        check("PW-CH-10", ch10 is not None and "No Active Alerts" in ch10["txt"] and 32 <= ch10["h"] <= 40, json.dumps(ch10))

        # PW-CH-11 & PW-CH-12: Launch Live + Exercise alert -> active row + strict Live above Exercise separation
        pg.evaluate("""() => {
          triggerActiveAlert({ id: 'PA-TEST-LIVE-1', title: 'For Sheppard AFB. Live Test Alert', bodyDuty: 'For Sheppard AFB. Shelter.', bodyPersonal: 'Shelter.', targets: 2480, accountability: true, mode: 'LIVE', channels: ['Desktop Pop-Up'] });
          triggerActiveAlert({ id: 'PA-TEST-EX-1', title: 'EXERCISE — For Sheppard AFB. Drill Alert', bodyDuty: 'EXERCISE — Shelter.', bodyPersonal: 'EXERCISE — Shelter.', targets: 1240, accountability: true, mode: 'EXERCISE', channels: ['Desktop Pop-Up'] });
        }""")
        pg.wait_for_timeout(200)
        ch11_12 = pg.evaluate("""() => {
          const liveGrp = document.querySelector('#home-tier-active [data-alert-group="live"]');
          const exGrp = document.querySelector('#home-tier-active [data-alert-group="exercise"]');
          const liveRow = document.querySelector('#home-tier-active [data-alert-mode="LIVE"]');
          const exRow = document.querySelector('#home-tier-active [data-alert-mode="EXERCISE"]');
          return {
            liveTop: liveGrp ? Math.round(liveGrp.getBoundingClientRect().top) : -1,
            exTop: exGrp ? Math.round(exGrp.getBoundingClientRect().top) : -1,
            liveTxt: liveRow ? liveRow.innerText : '',
            exTxt: exRow ? exRow.innerText : '',
            exBorder: exRow ? getComputedStyle(exRow).borderLeftColor : ''
          };
        }""")
        check("PW-CH-11", "LIVE" in ch11_12["liveTxt"] and "Accounted" in ch11_12["liveTxt"] and "Elapsed" in ch11_12["liveTxt"], json.dumps(ch11_12))
        # ARC-282 strict Exercise Mode isolation supersedes "Live above Exercise" co-display:
        # in Live Ops the Exercise alert must NOT appear; in Exercise Mode the Live alert must NOT appear.
        ch12_live_iso = ch11_12["liveTop"] > 0 and ch11_12["exTop"] == -1 and not ch11_12["exTxt"]
        pg.evaluate("() => setExerciseMode(true, true)")
        pg.wait_for_timeout(250)
        ch12_ex = pg.evaluate("""() => {
          const exRow = document.querySelector('#home-tier-active [data-alert-mode="EXERCISE"]');
          const liveRow = document.querySelector('#home-tier-active [data-alert-mode="LIVE"]');
          return { exTxt: exRow ? exRow.innerText : '', liveTxt: liveRow ? liveRow.innerText : '' };
        }""")
        pg.evaluate("() => setExerciseMode(false, true)")
        pg.wait_for_timeout(250)
        check("PW-CH-12", ch12_live_iso and "EXERCISE" in ch12_ex["exTxt"] and not ch12_ex["liveTxt"], json.dumps({"live": ch11_12, "ex": ch12_ex}))

        # PW-CH-13 & PW-CH-14: Tier 2 actions by role + UCC scoping
        ch13_eac = pg.evaluate("""() => {
          const btns = [...document.querySelectorAll('#home-tier-active [data-alert-mode="LIVE"] .tier2-alert-actions button')];
          const labels = btns.map(b => b.textContent.trim());
          const gap = btns.length >= 2 ? Math.round(btns[btns.length - 1].getBoundingClientRect().left - btns[btns.length - 2].getBoundingClientRect().right) : 0;
          return { labels, gap };
        }""")
        switch_persona(pg, "u9")
        ch14_ucc = pg.evaluate("""() => {
          const row = document.querySelector('#home-tier-active [data-alert-mode="LIVE"]');
          const btns = row ? [...row.querySelectorAll('.tier2-alert-actions button')].map(b => b.textContent.trim()) : [];
          return { btns, txt: row ? row.innerText : '' };
        }""")
        switch_persona(pg, "u11")
        ch13_ig = pg.evaluate("""() => [...document.querySelectorAll('#home-tier-active [data-alert-mode="LIVE"] .tier2-alert-actions button')].map(b => b.textContent.trim())""")
        switch_persona(pg, "u1")
        # Clear test active alerts
        pg.evaluate("() => { state.activeAlerts = []; state.activeAlert = null; renderBanners(); renderHome(); }")
        pg.wait_for_timeout(150)
        check(
            "PW-CH-13",
            "View Accountability" in ch13_eac["labels"]
            and "Follow Up Non-Responders" in ch13_eac["labels"]
            and "Issue All Clear" in ch13_eac["labels"]
            and ch13_eac["gap"] >= 8
            and ch14_ucc["btns"] == ["View Accountability"]
            and ch13_ig == ["View Accountability"],
            json.dumps({"eac": ch13_eac, "ucc": ch14_ucc["btns"], "ig": ch13_ig}),
        )
        check("PW-CH-14", "Unit scope: 362 TRS" in ch14_ucc["txt"] and "/ 450" in ch14_ucc["txt"], ch14_ucc["txt"][:180])

        # PW-CH-15 & PW-CH-16: QRC card content + grid fill (6 at 1366, 11 expanded)
        ch15_16 = pg.evaluate("""() => {
          const cards = [...document.querySelectorAll('#home-qrc-grid .qrc-launch-card')];
          const allHaveFields = cards.every(c => {
            const t = c.innerText;
            return /QRC \\d{3}-\\d{2}/.test(t) && /personnel/.test(t) && /EN/.test(t);
          });
          const tops = cards.map(c => Math.round(c.getBoundingClientRect().top));
          const oneRow = new Set(tops).size === 1;
          return { count: cards.length, allHaveFields, oneRow, tops };
        }""")
        pg.click("#btn-toggle-all-sc")
        pg.wait_for_timeout(150)
        expanded_cnt = pg.evaluate("document.querySelectorAll('#home-qrc-grid .qrc-launch-card').length")
        pg.click("#btn-toggle-all-sc")
        pg.wait_for_timeout(150)
        check("PW-CH-15", ch15_16["count"] == 6 and ch15_16["allHaveFields"], json.dumps(ch15_16))
        check("PW-CH-16", ch15_16["count"] == 6 and ch15_16["oneRow"] and expanded_cnt == 11, f"oneRow={ch15_16['oneRow']} expanded={expanded_cnt}")

        # PW-CH-17 & PW-CH-18: Editable Launch modal + two-step confirm + saved QRC unchanged
        pg.click('#home-qrc-grid .qrc-launch-card[data-qrc-id="400-01"] button[data-launch-qrc="400-01"]')
        pg.wait_for_timeout(200)
        ch17_18 = pg.evaluate("""() => {
          const origSubj = document.getElementById('launch-subject-input').value;
          const activeLangsInit = [...document.querySelectorAll('#launch-lang-list button[aria-pressed="true"]')].map(b => b.dataset.launchLang);
          document.getElementById('launch-subject-input').value = 'Live Edited Launch Subject';
          onLaunchFieldEdited();
          const editedVisible = !document.getElementById('launch-edited-badge').classList.contains('hidden');
          const disabledBefore = document.getElementById('launch-confirm-btn').disabled;
          const sumTxt = document.getElementById('launch-summary-line').innerText;
          document.getElementById('launch-verify-chk').checked = true;
          syncLaunchGate();
          const enabledAfter = !document.getElementById('launch-confirm-btn').disabled;
          closeModal('modal-launch');
          const savedQrc = QRC_SERIES.find(q => q.qrcId === '400-01');
          return { origSubj, activeLangsInit, editedVisible, disabledBefore, enabledAfter, sumTxt, savedStillClean: savedQrc.subject !== 'Live Edited Launch Subject' };
        }""")
        check("PW-CH-17", ch17_18["editedVisible"] and ch17_18["savedStillClean"] and len(ch17_18["activeLangsInit"]) < 6, json.dumps(ch17_18))
        check("PW-CH-18", ch17_18["disabledBefore"] and ch17_18["enabledAfter"] and "LIVE" in ch17_18["sumTxt"], json.dumps(ch17_18))

        # PW-CH-19: Exercise styling on Tier 3 & modal
        pg.evaluate("setExerciseMode(true, true)")
        pg.wait_for_timeout(150)
        ch19 = pg.evaluate("""() => {
          const btn = document.querySelector('#home-qrc-grid .qrc-launch-card button[data-launch-qrc]');
          const txt = btn ? btn.textContent.trim() : '';
          btn && btn.click();
          const modalTitle = document.getElementById('launch-title').textContent.trim();
          const modalHasEx = document.getElementById('launch-box').classList.contains('modal-ex');
          closeModal('modal-launch');
          setExerciseMode(false, true);
          return { txt, modalTitle, modalHasEx };
        }""")
        check("PW-CH-19", ch19["txt"] == "Launch EXERCISE QRC" and "EXERCISE" in ch19["modalTitle"] and ch19["modalHasEx"], json.dumps(ch19))

        # PW-CH-20: Role collapse for UCC (u9) and IG/Auditor (u11)
        ch20 = {}
        for uid in ("u9", "u11"):
            switch_persona(pg, uid)
            ch20[uid] = pg.evaluate("""() => {
              const qrc = document.getElementById('home-tier-qrc');
              const t2 = document.getElementById('home-tier-active').getBoundingClientRect();
              const t4 = document.getElementById('home-tier-scheduled').getBoundingClientRect();
              return {
                hidden: qrc.classList.contains('hidden') || getComputedStyle(qrc).display === 'none',
                launchBtns: document.querySelectorAll('#home-qrc-grid button[data-launch-qrc]').length,
                gap: Math.round(t4.top - t2.bottom)
              };
            }""")
        pg.screenshot(path=str(OUTDIR / "home-1366-ucc-collapsed.png"), full_page=False)
        check("PW-CH-20", all(v["hidden"] and v["launchBtns"] == 0 and 8 <= v["gap"] <= 14 for v in ch20.values()), json.dumps(ch20))

        # PW-CH-21: Ungranted EOC/CAT (u10) shows Open as Draft
        switch_persona(pg, "u10")
        ch21 = pg.evaluate("""() => {
          const btns = [...document.querySelectorAll('#home-qrc-grid .qrc-launch-card button')].map(b => b.textContent.trim());
          return { count: btns.length, allDraft: btns.length === 6 && btns.every(t => t === 'Open as Draft') };
        }""")
        check("PW-CH-21", ch21["allDraft"], json.dumps(ch21))

        # PW-CH-22: Fail closed programmatic openLaunchModal for u9, u11
        ch22 = {}
        for uid in ("u9", "u11"):
            switch_persona(pg, uid)
            ch22[uid] = pg.evaluate("""() => {
              openLaunchModal('shooter');
              return !document.getElementById('modal-launch').classList.contains('open');
            }""")
        check("PW-CH-22", all(ch22.values()), json.dumps(ch22))

        # PW-CH-23: Recipient u3 lockout (including direct switchView('scheduled'))
        switch_persona(pg, "u3")
        ch23 = pg.evaluate("""() => {
          switchView('scheduled');
          return {
            denied: !!document.getElementById('console-access-denied'),
            noHome: !document.getElementById('view-home'),
            noSched: !document.getElementById('view-scheduled')
          };
        }""")
        switch_persona(pg, "u1")
        pg.evaluate("switchView('home')")
        pg.wait_for_timeout(150)
        check("PW-CH-23", ch23["denied"] and ch23["noHome"] and ch23["noSched"], json.dumps(ch23))

        # PW-CH-24 & PW-CH-25: Scheduled Alerts preview cap <= 3 + row content (LIVE/EXERCISE, Zulu + local CST, Recurring)
        ch24_25 = pg.evaluate("""() => {
          const rows = [...document.querySelectorAll('#home-tier-scheduled .tier4-row')];
          return {
            count: rows.length,
            texts: rows.map(r => r.innerText),
            allValid: rows.length > 0 && rows.length <= 3 && rows.every(r => {
              const t = r.innerText;
              return /(LIVE|EXERCISE)/.test(t) && /\\d{4}Z/.test(t) && /CST/.test(t);
            })
          };
        }""")
        check("PW-CH-24", 1 <= ch24_25["count"] <= 3, json.dumps(ch24_25))
        check("PW-CH-25", ch24_25["allValid"], json.dumps(ch24_25))

        # PW-CH-26 & PW-CH-27: View All Scheduled Alerts button + Sidebar Scheduled Alerts nav
        pg.click("#btn-home-view-all-sched")
        pg.wait_for_timeout(200)
        ch26 = pg.evaluate("""() => ({
          active: document.getElementById('view-scheduled').classList.contains('active'),
          title: document.getElementById('topbar-view-title').textContent.trim()
        })""")
        pg.screenshot(path=str(OUTDIR / "scheduled-alerts-1366.png"), full_page=False)
        pg.evaluate("switchView('home')")
        pg.click('.nav-item[data-view="scheduled"]')
        pg.wait_for_timeout(150)
        ch27 = pg.evaluate("""() => {
          const items = [...document.querySelectorAll('.nav-item')].map(n => n.dataset.view);
          return {
            active: document.getElementById('view-scheduled').classList.contains('active'),
            afterHistory: items.indexOf('scheduled') === items.indexOf('history') + 1
          };
        }""")
        check("PW-CH-26", ch26["active"] and ch26["title"] == "Scheduled Alerts", json.dumps(ch26))
        check("PW-CH-27", ch27["active"] and ch27["afterHistory"], json.dumps(ch27))

        # PW-CH-28: Scheduled Alerts page status & mode filters
        # ARC-282 strict isolation: Scheduled Alerts shows only the active mode (mode filter chips replaced by a mode pill).
        live_rows = pg.evaluate("() => [...document.querySelectorAll('#sched-tbody tr')].every(r => r.dataset.schedMode !== 'EXERCISE') && document.querySelectorAll('#sched-tbody tr').length >= 1")
        pg.evaluate("() => setExerciseMode(true, true)")
        pg.wait_for_timeout(200)
        pg.evaluate("() => switchView('scheduled')")
        pg.wait_for_timeout(200)
        ex_rows = live_rows and pg.evaluate("() => [...document.querySelectorAll('#sched-tbody tr')].every(r => r.dataset.schedMode === 'EXERCISE') && document.querySelectorAll('#sched-tbody tr').length >= 1")
        pg.evaluate("() => setExerciseMode(false, true)")
        pg.wait_for_timeout(200)
        pg.evaluate("() => switchView('scheduled')")
        pg.wait_for_timeout(200)
        pg.click('#sched-status-filters button[data-sched-status="recurring"]')
        pg.wait_for_timeout(100)
        rec_rows = pg.evaluate("document.querySelectorAll('#sched-tbody tr').length")
        pg.click('#sched-status-filters button[data-sched-status="all"]')
        pg.wait_for_timeout(100)
        check("PW-CH-28", ex_rows and rec_rows == 2, f"ex_rows={ex_rows} rec_rows={rec_rows}")

        # PW-CH-29: Scheduled page actions by role (EAC full, IG 0, UCC own-unit read-only)
        eac_acts = pg.evaluate("document.querySelectorAll('#sched-tbody [data-sched-action]').length")
        switch_persona(pg, "u11")
        ig_acts = pg.evaluate("document.querySelectorAll('#sched-tbody [data-sched-action]').length")
        switch_persona(pg, "u9")
        ucc_sched = pg.evaluate("""() => ({
          acts: document.querySelectorAll('#sched-tbody [data-sched-action]').length,
          rows: [...document.querySelectorAll('#sched-tbody tr')].map(r => r.innerText)
        })""")
        switch_persona(pg, "u1")
        check(
            "PW-CH-29",
            eac_acts >= 6 and ig_acts == 0 and ucc_sched["acts"] == 0 and len(ucc_sched["rows"]) >= 1 and all("362 TRS" in r for r in ucc_sched["rows"]),
            json.dumps({"eac_acts": eac_acts, "ig_acts": ig_acts, "ucc": ucc_sched}),
        )

        # PW-CH-30: Cancel confirmation modal (default focus on Keep Scheduled, Esc no-op, Confirm removes & logs)
        before_cnt = pg.evaluate("scheduledAlerts.length + recurringAlerts.length")
        pg.locator('#sched-tbody button[data-sched-action="cancel"]').first.click()
        pg.wait_for_timeout(150)
        focus_keep = pg.evaluate("document.activeElement && document.activeElement.id === 'btn-sched-keep'")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(150)
        after_esc = pg.evaluate("scheduledAlerts.length + recurringAlerts.length")
        pg.locator('#sched-tbody button[data-sched-action="cancel"]').first.click()
        pg.wait_for_timeout(150)
        pg.click("#btn-sched-cancel-confirm")
        pg.wait_for_timeout(150)
        after_confirm = pg.evaluate("scheduledAlerts.length + recurringAlerts.length")
        check("PW-CH-30", focus_keep and after_esc == before_cnt and after_confirm == before_cnt - 1, f"focus={focus_keep} esc={after_esc}/{before_cnt} conf={after_confirm}")

        # PW-CH-31 & PW-CH-32: Admin tabs removed from Command Home; all moved items present in new homes
        pg.evaluate("switchView('home')")
        pg.wait_for_timeout(150)
        ch31 = pg.evaluate("""() => {
          const home = document.getElementById('view-home');
          const noDashTabs = !document.getElementById('home-dash-tabs');
          const tabs = [...home.querySelectorAll('[role="tab"]')].map(t => t.textContent.trim());
          return { noDashTabs, tabs };
        }""")
        ch32 = pg.evaluate("""() => ({
          profDevices: !!document.getElementById('profile-my-devices'),
          profAccess: !!document.getElementById('profile-my-access'),
          profDownloads: !!document.getElementById('profile-downloads'),
          grpAssignedFilter: !!document.querySelector('#grp-type-filters [data-grp-type="Assigned"]'),
          grpOptInFilter: !!document.querySelector('#grp-type-filters [data-grp-type="Opt-In"]'),
          histAfterAction: !!document.getElementById('hist-after-action'),
          histLiveDemoBtn: !!document.querySelector('#hist-after-action #btn-live-demo'),
          popupsPreviewBtn: !!document.querySelector('#view-popups #btn-home-recipient-preview'),
          shiftPrintBtn: !!document.querySelector('#home-shift-tools #btn-home-print-shift-log'),
          shiftWeeklyBtn: !!document.querySelector('#home-shift-tools #btn-weekly-test')
        })""")
        check("PW-CH-31", ch31["noDashTabs"] and len(ch31["tabs"]) == 0, json.dumps(ch31))
        check("PW-CH-32", all(ch32.values()), json.dumps(ch32))

        # PW-CH-33: Tier 5 System Health content (7 channels with status text, relays, CAP, sync, endpoints, mobile, Updated HHMMZ)
        ch33 = pg.evaluate("""() => {
          const t5 = document.getElementById('home-tier-health');
          const txt = t5 ? t5.innerText : '';
          const chChips = t5 ? t5.querySelectorAll('.tier5-ch-chip').length : 0;
          return {
            chChips,
            hasSync: /Survivability Sync/.test(txt),
            hasEp: /Desktop Endpoints/.test(txt),
            hasMob: /Mobile Devices/.test(txt),
            hasRelays: /Relays/.test(txt),
            hasCap: /CAP Feeds/.test(txt),
            hasUpdated: /Updated \\d{4}Z/.test(txt)
          };
        }""")
        check("PW-CH-33", ch33["chChips"] == 7 and all(v for k, v in ch33.items() if k != "chChips"), json.dumps(ch33))

        # PW-CH-34: 0px horizontal overflow across 1366, 1024, 1440, 1920 on Home & Scheduled Alerts
        ov_map = {}
        for vw, vh in [(1366, 768), (1024, 768), (1440, 900), (1920, 1080)]:
            pg.set_viewport_size({"width": vw, "height": vh})
            pg.wait_for_timeout(120)
            pg.evaluate("switchView('home')")
            ov_home = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            pg.evaluate("switchView('scheduled')")
            ov_sched = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            ov_map[f"{vw}x{vh}"] = {"home": ov_home, "sched": ov_sched}
        pg.set_viewport_size({"width": 1366, "height": 768})
        pg.evaluate("switchView('home')")
        pg.wait_for_timeout(150)
        check("PW-CH-34", all(v["home"] <= 0 and v["sched"] <= 0 for v in ov_map.values()), json.dumps(ov_map))

        # PW-CH-35: No dead zones (> 120x120 empty horizontal gap next to bands on Command Home)
        ch35 = pg.evaluate("""() => {
          const home = document.getElementById('view-home');
          const hr = home.getBoundingClientRect();
          const bands = [...home.children].filter(el => {
            const cs = getComputedStyle(el);
            return cs.display !== 'none' && el.getBoundingClientRect().height > 0;
          });
          const narrowBands = bands.filter(b => (hr.width - b.getBoundingClientRect().width) > 120 && b.getBoundingClientRect().height > 120);
          return { bandCount: bands.length, narrowCount: narrowBands.length };
        }""")
        check("PW-CH-35", ch35["narrowCount"] == 0 and ch35["bandCount"] >= 6, json.dumps(ch35))

        # PW-CH-36: Standby fits on one 1366x768 screen (bottom <= 768)
        ch36 = pg.evaluate("""() => {
          const saved = capQueue.splice(0, capQueue.length);
          renderHome();
          const sb = Math.round(document.getElementById('home-shift-tools').getBoundingClientRect().bottom);
          capQueue.push(...saved);
          renderHome();
          const t3b = Math.round(document.getElementById('home-tier-qrc').getBoundingClientRect().bottom);
          return { standbyBottom: sb, capTier3Bottom: t3b };
        }""")
        check("PW-CH-36", ch36["standbyBottom"] <= 768 and ch36["capTier3Bottom"] <= 768, json.dumps(ch36))

        # PW-CH-37: Copy guardrails across Command Home, Scheduled Alerts, Profile, Users & Groups
        copy_bad = {}
        for v in ("home", "scheduled", "profile", "directory"):
            pg.evaluate(f"switchView('{v}')")
            pg.wait_for_timeout(80)
            txt = pg.evaluate("document.body.innerText || ''")
            copy_bad[v] = BANNED_COPY_RE.findall(txt)
        pg.evaluate("switchView('home')")
        check("PW-CH-37", all(len(m) == 0 for m in copy_bad.values()), json.dumps(copy_bad))

        # PW-CH-38: Contrast scan on Command Home in Light & Dark themes
        contrast_res = {}
        for th in ("light", "dark"):
            pg.evaluate(f"applyTheme('{th}', false)")
            pg.wait_for_timeout(100)
            if th == "dark":
                pg.screenshot(path=str(OUTDIR / "home-1366-dark.png"), full_page=False)
            contrast_res[th] = pg.evaluate("""() => {
              const parse = c => { const m = (c || '').match(/[\\d.]+/g); return m ? {r:+m[0],g:+m[1],b:+m[2],a:m[3]!=null?+m[3]:1} : {r:0,g:0,b:0,a:0}; };
              const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }; return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b); };
              const effBg = el => { let n = el; while (n && n !== document) { const c = parse(getComputedStyle(n).backgroundColor); if (c.a >= 0.85) return c; n = n.parentElement; } return {r:255,g:255,b:255,a:1}; };
              const els = document.querySelectorAll('#view-home h2, #view-home .issue-card__headline, #view-home .issue-card__meta, #view-home .qrc-card-title, #view-home .tier5-status-txt');
              let checked = 0, fails = [];
              for (const el of els) {
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || el.getBoundingClientRect().height === 0) continue;
                const fg = parse(cs.color), bg = effBg(el);
                const r = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
                checked++;
                if (r < 4.4) fails.push({ txt: el.innerText.slice(0, 30), r: Math.round(r*100)/100, fg: cs.color });
              }
              return { checked, fails };
            }""")
        pg.evaluate("applyTheme('light', false)")
        check("PW-CH-38", contrast_res["light"]["checked"] > 0 and len(contrast_res["light"]["fails"]) == 0 and len(contrast_res["dark"]["fails"]) == 0, json.dumps(contrast_res))

        # PW-CH-39: Keyboard Esc closes Launch modal and returns focus to Launch QRC button
        btn_sel = '#home-qrc-grid .qrc-launch-card[data-qrc-id="400-01"] button[data-launch-qrc="400-01"]'
        pg.locator(btn_sel).focus()
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(150)
        opened = pg.evaluate("document.getElementById('modal-launch').classList.contains('open')")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(150)
        returned = pg.evaluate("""() => ({
          closed: !document.getElementById('modal-launch').classList.contains('open'),
          activeQrc: document.activeElement?.dataset?.launchQrc || ''
        })""")
        check("PW-CH-39", opened and returned["closed"] and returned["activeQrc"] == "400-01", json.dumps(returned))

        # PW-CH-40: 200% zoom reflow (683x384 effective viewport) -> single column, 0 horizontal overflow
        pg.set_viewport_size({"width": 683, "height": 768})
        pg.wait_for_timeout(150)
        ch40 = pg.evaluate("() => ({ ov: document.documentElement.scrollWidth - document.documentElement.clientWidth, cols: getComputedStyle(document.getElementById('home-qrc-grid')).gridTemplateColumns.split(' ').length })")
        pg.set_viewport_size({"width": 1366, "height": 768})
        pg.wait_for_timeout(150)
        check("PW-CH-40", ch40["ov"] <= 0 and ch40["cols"] == 1, json.dumps(ch40))

        # =====================================================================
        # PART B: GIS & GEOFENCE REDESIGN + FULL-SCREEN PROJECTION (PW-CG-24..44)
        # =====================================================================
        pg.click('.nav-item[data-view="gis"]')
        pg.wait_for_timeout(350)
        pg.screenshot(path=str(OUTDIR / "gis-1366-normal.png"), full_page=False)

        # PW-CG-24 & PW-CG-25: Upper-right map geometry & map share >= 68% width, >= 72% height, no right rail
        cg24_25 = pg.evaluate("""() => {
          const m = document.querySelector('.gis-map-cell').getBoundingClientRect();
          const rail = document.querySelector('.gis-rail-left').getBoundingClientRect();
          const dock = document.getElementById('gis-bottom-dock').getBoundingClientRect();
          const w = document.querySelector('.gis-workspace').getBoundingClientRect();
          return {
            mLeftGeRailRight: m.left >= rail.right - 1,
            mBottomLeDockTop: m.bottom <= dock.top + 1,
            mTopEqWTop: Math.abs(m.top - w.top) <= 2,
            mRightEqWRight: Math.abs(m.right - w.right) <= 2,
            railLeftEqWLeft: Math.abs(rail.left - w.left) <= 2,
            widthShare: Math.round((m.width / w.width) * 1000) / 1000,
            heightShare: Math.round(((m.bottom - m.top) / w.height) * 1000) / 1000,
            noRightRail: !document.querySelector('.gis-right-rail')
          };
        }""")
        check("PW-CG-24", cg24_25["mLeftGeRailRight"] and cg24_25["mBottomLeDockTop"] and cg24_25["mTopEqWTop"] and cg24_25["mRightEqWRight"] and cg24_25["railLeftEqWLeft"], json.dumps(cg24_25))
        check("PW-CG-25", cg24_25["widthShare"] >= 0.68 and cg24_25["heightShare"] >= 0.72 and cg24_25["noRightRail"], json.dumps(cg24_25))

        # PW-CG-26: Left rail headings order
        cg26 = pg.evaluate("""() => [...document.querySelectorAll('.gis-rail-left .gis-rail-heading')].map(e => e.textContent.trim().replace(/\\s+/g, ' '))""")
        expected_prefixes = ["Zone Summary", "Basemap", "Targeting Tool", "Ring / Radius", "Map Layers", "Saved Geofences", "Facility Inspector", "Google Earth"]
        cg26_ok = len(cg26) == len(expected_prefixes) and all(cg26[i].startswith(expected_prefixes[i]) for i in range(len(expected_prefixes)))
        check("PW-CG-26", cg26_ok, json.dumps(cg26))

        # PW-CG-27: Every GIS control ID present exactly once
        cg27 = pg.evaluate("""() => {
          const ids = [
            'gis-basemap-group', 'gis-tool-group', 'gis-btn-finish', 'gis-btn-undo', 'gis-btn-cancel',
            'gis-poly-status', 'gis-btn-clear', 'gis-rad-val', 'gis-rad-unit', 'gis-btn-rad-set',
            'gis-btn-toggle-layers', 'chk-gis-facilities', 'chk-gis-facility-labels', 'chk-gis-ring20',
            'chk-gis-ring100', 'chk-gis-opsec', 'chk-gis-gv-rings', 'chk-gis-heatmap', 'chk-gis-hardware',
            'chk-gis-communities', 'gis-btn-open-earth', 'gis-btn-export-kml', 'gis-lod-pill', 'gis-scale-group',
            'gis-btn-zoom-in', 'gis-btn-zoom-out', 'gis-btn-fit', 'gis-coords-txt', 'gis-zone-name',
            'gis-cnt-total', 'chk-gis-opsec-rail', 'gis-cnt-duty', 'gis-cnt-byod', 'gis-cnt-tdy',
            'gis-cnt-fam', 'gis-hw-count', 'gis-btn-launch-zone', 'gis-facility-card', 'gis-saved-list',
            'gis-fac-name', 'gis-fac-occ', 'gis-fac-acc', 'gis-fac-acc-pill', 'gis-fac-gv'
          ];
          const missing = ids.filter(id => document.querySelectorAll('#' + id).length !== 1);
          const presets = document.querySelectorAll('[data-gis-preset]').length;
          return { missing, presets };
        }""")
        check("PW-CG-27", len(cg27["missing"]) == 0 and cg27["presets"] == 6, json.dumps(cg27))

        # PW-CG-28 & PW-CG-29: Bottom dock height/controls/single line; zoom buttons in bottom dock not floating
        cg28_29 = pg.evaluate("""() => {
          const dock = document.getElementById('gis-bottom-dock');
          const dr = dock.getBoundingClientRect();
          const zoomIn = document.getElementById('gis-btn-zoom-in');
          const clearBtn = document.getElementById('gis-dock-clear');
          const launchBtn = document.getElementById('gis-btn-launch-zone');
          const resetBtn = document.getElementById('gis-btn-reset-base');
          const sumEl = document.getElementById('gis-dock-zone-summary');
          return {
            dockH: Math.round(dr.height),
            noDockOv: dock.scrollWidth <= dock.clientWidth + 1,
            zoomInInDock: dock.contains(zoomIn),
            noFloatStack: !document.querySelector('.gis-zoom-stack'),
            hasReset: !!resetBtn && dock.contains(resetBtn),
            hasSummary: !!sumEl && dock.contains(sumEl),
            clearLaunchGap: Math.round(launchBtn.getBoundingClientRect().left - clearBtn.getBoundingClientRect().right)
          };
        }""")
        check("PW-CG-28", 56 <= cg28_29["dockH"] <= 72 and cg28_29["noDockOv"] and cg28_29["hasReset"] and cg28_29["hasSummary"] and cg28_29["clearLaunchGap"] >= 8, json.dumps(cg28_29))
        check("PW-CG-29", cg28_29["zoomInInDock"] and cg28_29["noFloatStack"], json.dumps(cg28_29))

        # PW-CG-30, PW-CG-31, PW-CG-32: No page scroll, 0 overflow, resize keeps SVG viewBox aligned
        cg_viewports = {}
        for vw, vh in [(1366, 768), (1920, 1080), (1024, 768), (1440, 900)]:
            pg.set_viewport_size({"width": vw, "height": vh})
            pg.wait_for_timeout(180)
            cg_viewports[f"{vw}x{vh}"] = pg.evaluate("""() => {
              const svg = document.getElementById('gis-svg');
              const wrap = document.getElementById('gis-canvas-wrap');
              const vb = (svg.getAttribute('viewBox') || '').split(' ').map(Number);
              return {
                scrollY: document.documentElement.scrollHeight - window.innerHeight,
                scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                vbW: vb[2], vbH: vb[3],
                cw: wrap.clientWidth, ch: wrap.clientHeight,
                aligned: Math.abs(vb[2] - wrap.clientWidth) <= 2 && Math.abs(vb[3] - wrap.clientHeight) <= 2
              };
            }""")
        pg.set_viewport_size({"width": 1366, "height": 768})
        pg.wait_for_timeout(150)
        check("PW-CG-30", all(v["scrollY"] <= 2 for v in cg_viewports.values()), json.dumps(cg_viewports))
        check("PW-CG-31", all(v["scrollX"] <= 0 for v in cg_viewports.values()), json.dumps(cg_viewports))
        check("PW-CG-32", all(v["aligned"] for v in cg_viewports.values()), json.dumps(cg_viewports))

        # PW-CG-33: Role gate on GIS launch (UCC u9 & IG u11 have 0 #gis-btn-launch-zone; launchGisZone fails closed)
        cg33 = {}
        for uid in ("u9", "u11"):
            switch_persona(pg, uid)
            cg33[uid] = pg.evaluate("""() => {
              launchGisZone();
              return {
                btnCnt: document.querySelectorAll('#gis-btn-launch-zone').length,
                modalClosed: !document.getElementById('modal-launch').classList.contains('open')
              };
            }""")
        switch_persona(pg, "u1")
        check("PW-CG-33", all(v["btnCnt"] == 0 and v["modalClosed"] for v in cg33.values()), json.dumps(cg33))

        # PW-CG-34: GIS mode styling
        pg.evaluate("setExerciseMode(true, true)")
        pg.wait_for_timeout(100)
        cg34_ex = pg.evaluate("document.getElementById('banner-exercise').classList.contains('hidden') === false")
        pg.evaluate("setExerciseMode(false, true)")
        check("PW-CG-34", cg34_ex, f"ex_banner={cg34_ex}")

        # PW-CG-35: Full-screen entry button visible, >= 36px, right-aligned inside map cell
        cg35 = pg.evaluate("""() => {
          const btn = document.getElementById('gis-btn-map-fullscreen');
          const br = btn.getBoundingClientRect();
          const mc = document.querySelector('.gis-map-cell').getBoundingClientRect();
          return {
            txt: btn.innerText.trim(),
            h: Math.round(br.height),
            rightGap: Math.round(mc.right - br.right),
            inside: br.left >= mc.left && br.right <= mc.right + 1
          };
        }""")
        check("PW-CG-35", "Expand Map to Full Screen" in cg35["txt"] and cg35["h"] >= 36 and cg35["rightGap"] <= 14 and cg35["inside"], json.dumps(cg35))

        # Record normal boxes before projection
        normal_boxes = pg.evaluate("""() => ({
          map: document.querySelector('.gis-map-cell').getBoundingClientRect().toJSON(),
          rail: document.querySelector('.gis-rail-left').getBoundingClientRect().toJSON(),
          dock: document.getElementById('gis-bottom-dock').getBoundingClientRect().toJSON()
        })""")

        # PW-CG-36 & PW-CG-39 & PW-CG-40 & PW-CG-41: Enter projection, verify fills viewport + chrome + no life-safety controls + exit button restores
        pg.click("#gis-btn-map-fullscreen")
        pg.wait_for_timeout(250)
        pg.screenshot(path=str(OUTDIR / "gis-1366-projection.png"), full_page=False)
        fs_check = pg.evaluate("""() => {
          const root = document.getElementById('gis-stage-fs-root').getBoundingClientRect();
          const hdr = document.getElementById('gis-fs-header');
          const exitBtn = document.getElementById('gis-btn-map-exit-fs');
          const hc = document.getElementById('gis-fs-headcount');
          const isVis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
          return {
            wRatio: root.width / window.innerWidth,
            hRatio: root.height / window.innerHeight,
            hdrTxt: hdr.innerText,
            exitTxt: exitBtn.innerText.trim(),
            exitW: Math.round(exitBtn.getBoundingClientRect().width),
            exitH: Math.round(exitBtn.getBoundingClientRect().height),
            hcFs: parseFloat(getComputedStyle(hc).fontSize),
            focusOnExit: document.activeElement === exitBtn,
            launchVis: isVis(document.getElementById('gis-btn-launch-zone')),
            clearVis: isVis(document.getElementById('gis-dock-clear')),
            saveVis: isVis(document.getElementById('gis-dock-save-zone'))
          };
        }""")
        check("PW-CG-36", fs_check["wRatio"] >= 0.98 and fs_check["hRatio"] >= 0.98, json.dumps(fs_check))
        check(
            "PW-CG-39",
            "Sheppard AFB" in fs_check["hdrTxt"]
            and "LIVE OPS" in fs_check["hdrTxt"]
            and bool(re.search(r"\d{4}Z", fs_check["hdrTxt"]))
            and fs_check["exitTxt"] == "Exit Full Screen (Esc)"
            and fs_check["exitW"] >= 44
            and fs_check["exitH"] >= 44
            and fs_check["hcFs"] >= 20,
            json.dumps(fs_check),
        )
        check("PW-CG-40", not fs_check["launchVis"] and not fs_check["clearVis"] and not fs_check["saveVis"], json.dumps(fs_check))

        # Exit via button (PW-CG-41)
        pg.click("#gis-btn-map-exit-fs")
        pg.wait_for_timeout(200)
        restored_boxes = pg.evaluate("""() => ({
          projClass: document.body.classList.contains('gis-projection'),
          focusOnEnter: document.activeElement?.id === 'gis-btn-map-fullscreen',
          map: document.querySelector('.gis-map-cell').getBoundingClientRect().toJSON(),
          rail: document.querySelector('.gis-rail-left').getBoundingClientRect().toJSON(),
          dock: document.getElementById('gis-bottom-dock').getBoundingClientRect().toJSON()
        })""")
        boxes_match = (
            not restored_boxes["projClass"]
            and abs(restored_boxes["map"]["width"] - normal_boxes["map"]["width"]) <= 2
            and abs(restored_boxes["rail"]["width"] - normal_boxes["rail"]["width"]) <= 2
            and abs(restored_boxes["dock"]["height"] - normal_boxes["dock"]["height"]) <= 2
        )
        check("PW-CG-41", boxes_match, json.dumps({"match": boxes_match, "projClass": restored_boxes["projClass"]}))

        # PW-CG-37: Fallback mode when requestFullscreen rejects
        cg37 = pg.evaluate("""() => new Promise(resolve => {
          const orig = Element.prototype.requestFullscreen;
          Element.prototype.requestFullscreen = () => Promise.reject(new Error('denied'));
          document.getElementById('gis-btn-map-fullscreen').click();
          setTimeout(() => {
            const root = document.getElementById('gis-stage-fs-root');
            const r = root.getBoundingClientRect();
            const res = {
              hasProj: document.body.classList.contains('gis-projection'),
              pos: getComputedStyle(root).position,
              wRatio: r.width / window.innerWidth,
              hRatio: r.height / window.innerHeight
            };
            Element.prototype.requestFullscreen = orig;
            resolve(res);
          }, 120);
        })""")
        # Exit via Esc (PW-CG-42)
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(200)
        esc_exited = pg.evaluate("!document.body.classList.contains('gis-projection')")
        check("PW-CG-37", cg37["hasProj"] and cg37["pos"] == "fixed" and cg37["wRatio"] >= 0.98 and cg37["hRatio"] >= 0.98, json.dumps(cg37))
        check("PW-CG-42", esc_exited, f"esc_exited={esc_exited}")

        # PW-CG-38: Keyboard 'F' enters projection when body focused, NOT when input focused
        pg.evaluate("document.body.focus()")
        pg.keyboard.press("f")
        pg.wait_for_timeout(150)
        f_entered = pg.evaluate("document.body.classList.contains('gis-projection')")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(150)
        pg.click('#gis-tool-group [data-tool="radius"]')
        pg.locator("#gis-rad-val").focus()
        pg.keyboard.press("f")
        pg.wait_for_timeout(120)
        f_ignored_in_input = pg.evaluate("!document.body.classList.contains('gis-projection')")
        pg.click('#gis-tool-group [data-tool="select"]')
        check("PW-CG-38", f_entered and f_ignored_in_input, f"f_entered={f_entered} f_ignored={f_ignored_in_input}")

        # PW-CG-43: State preserved across enter/exit (drawn polygon + layer unchecked + rail scrollTop)
        pre_state = pg.evaluate("""() => {
          gis.polyPts = [{x:-120,y:-80},{x:180,y:-80},{x:120,y:150}];
          gis.polyClosed = true;
          gis.circle = null;
          gis.zoneName = 'Custom Preserved Polygon';
          recomputeGis();
          toggleGisLayer('facilityLabels', false);
          const rail = document.querySelector('.gis-rail-left');
          rail.scrollTop = 180;
          return {
            zone: document.getElementById('gis-zone-name').textContent,
            total: document.getElementById('gis-cnt-total').textContent,
            geomCnt: document.getElementById('gis-geometry-layer').children.length,
            lblChk: document.getElementById('chk-gis-facility-labels').checked,
            scrollTop: rail.scrollTop
          };
        }""")
        pg.click("#gis-btn-map-fullscreen")
        pg.wait_for_timeout(200)
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
        post_state = pg.evaluate("""() => {
          const rail = document.querySelector('.gis-rail-left');
          const svg = document.getElementById('gis-svg');
          const wrap = document.getElementById('gis-canvas-wrap');
          const vb = (svg.getAttribute('viewBox') || '').split(' ').map(Number);
          return {
            zone: document.getElementById('gis-zone-name').textContent,
            total: document.getElementById('gis-cnt-total').textContent,
            geomCnt: document.getElementById('gis-geometry-layer').children.length,
            lblChk: document.getElementById('chk-gis-facility-labels').checked,
            scrollTop: rail.scrollTop,
            aligned: Math.abs(vb[2] - wrap.clientWidth) <= 2 && Math.abs(vb[3] - wrap.clientHeight) <= 2
          };
        }""")
        check(
            "PW-CG-43",
            post_state["zone"] == pre_state["zone"]
            and post_state["total"] == pre_state["total"]
            and post_state["geomCnt"] == pre_state["geomCnt"]
            and post_state["lblChk"] == pre_state["lblChk"]
            and abs(post_state["scrollTop"] - pre_state["scrollTop"]) <= 5
            and post_state["aligned"],
            json.dumps({"pre": pre_state, "post": post_state}),
        )

        # PW-CG-44: Focus management & Exercise purple badge in projection
        pg.evaluate("setExerciseMode(true, true)")
        pg.click("#gis-btn-map-fullscreen")
        pg.wait_for_timeout(180)
        cg44_ex = pg.evaluate("""() => {
          const b = document.getElementById('gis-fs-mode-badge');
          return {
            txt: b.textContent.trim(),
            bg: getComputedStyle(b).backgroundColor,
            focusExit: document.activeElement?.id === 'gis-btn-map-exit-fs'
          };
        }""")
        pg.click("#gis-btn-map-exit-fs")
        pg.wait_for_timeout(150)
        cg44_after = pg.evaluate("document.activeElement?.id === 'gis-btn-map-fullscreen'")
        pg.evaluate("setExerciseMode(false, true)")
        check("PW-CG-44", cg44_ex["txt"] == "EXERCISE" and "124, 58, 237" in cg44_ex["bg"] and cg44_ex["focusExit"] and cg44_after, json.dumps({"ex": cg44_ex, "focusBack": cg44_after}))

        # =====================================================================
        # PART C: TASK 2 (ARC-278) — NEW ALERT, INCLUDE DEPENDENTS, QRC BUILDER, LAUNCH MODAL
        # =====================================================================
        pg.click('.nav-item[data-view="composer"]')
        pg.wait_for_timeout(200)
        pg.screenshot(path=str(OUTDIR / "composer-1366.png"), full_page=False)

        # T2-01: Clean New Alert composer (no workbench split, optional template dropdown defaults to Blank / Custom Alert, default English only)
        t2_01 = pg.evaluate("""() => {
          const noWorkbench = !document.getElementById('composer-workbench-panel');
          const sel = document.getElementById('comp-template-sel');
          const firstOpt = sel ? sel.options[0].textContent.trim() : '';
          const activeLangs = [...document.querySelectorAll('#comp-lang-chips button[aria-pressed="true"]')].map(b => b.dataset.compLang);
          const hasDep = !!document.getElementById('comp-include-dependents');
          const hasDevices = document.querySelectorAll('#comp-device-chips button').length >= 3;
          const hasResp = document.querySelectorAll('#comp-response-options .resp-opt-row').length >= 1;
          const hasSound = !!document.getElementById('comp-sound-toggle');
          return { noWorkbench, firstOpt, activeLangs, hasDep, hasDevices, hasResp, hasSound };
        }""")
        check("T2-01", t2_01["noWorkbench"] and t2_01["firstOpt"] == "Blank / Custom Alert" and t2_01["activeLangs"] == ["en"] and t2_01["hasDep"] and t2_01["hasDevices"] and t2_01["hasResp"] and t2_01["hasSound"], json.dumps(t2_01))

        # T2-02: Optional Template dropdown pre-fills all fields and all remain editable
        pg.select_option("#comp-template-sel", "TPL-2")
        pg.wait_for_timeout(200)
        t2_02 = pg.evaluate("""() => {
          const h = document.getElementById('comp-headline');
          const d = document.getElementById('comp-msg-duty');
          const before = h.value;
          h.value = 'Edited Tornado Subject';
          return { before, after: h.value, editable: !h.disabled && !d.disabled, popupVal: document.getElementById('comp-popup-sel').value };
        }""")
        check("T2-02", "Tornado" in t2_02["before"] and t2_02["after"] == "Edited Tornado Subject" and t2_02["editable"], json.dumps(t2_02))

        # T2-03: Include Dependents dynamically updates live recipient count
        t2_03 = pg.evaluate("""() => {
          const chk = document.getElementById('comp-include-dependents');
          chk.checked = true; onComposerDependentsToggle();
          const withDep = parseInt(document.getElementById('rail-total').textContent.replace(/,/g, ''), 10);
          chk.checked = false; onComposerDependentsToggle();
          const withoutDep = parseInt(document.getElementById('rail-total').textContent.replace(/,/g, ''), 10);
          chk.checked = true; onComposerDependentsToggle();
          return { withDep, withoutDep, diff: withDep - withoutDep };
        }""")
        check("T2-03", t2_03["withDep"] > t2_03["withoutDep"] and t2_03["diff"] > 0, json.dumps(t2_03))

        # T2-04: Full QRC builder edits & saves -> persists across reload -> updates Command Home QRC card
        switch_persona(pg, "u2")  # Super User can edit QRCs
        pg.click('.nav-item[data-view="scenarios"]')
        pg.wait_for_timeout(200)
        pg.evaluate("openQrcEditor('400-01')")
        pg.wait_for_timeout(200)
        pg.fill("#mqrc-subject", "QRC 400-01 Custom Saved Subject")
        pg.evaluate("""() => {
          document.getElementById('mqrc-include-dependents').checked = false;
          // Leave only EN + ES active
          ['de', 'ja', 'ko', 'it'].forEach(c => {
            const btn = document.querySelector(`#mqrc-lang-chips [data-mqrc-lang="${c}"]`);
            if (btn && btn.getAttribute('aria-pressed') === 'true') btn.click();
          });
          const esBtn = document.querySelector('#mqrc-lang-chips [data-mqrc-lang="es"]');
          if (esBtn && esBtn.getAttribute('aria-pressed') === 'false') esBtn.click();
        }""")
        pg.click("#btn-mqrc-save")
        pg.wait_for_timeout(300)
        pg.reload(wait_until="domcontentloaded")
        pg.wait_for_selector("#view-home.active", timeout=10000)
        pg.wait_for_timeout(400)
        t2_04 = pg.evaluate("""() => {
          const card = document.querySelector('#home-qrc-grid .qrc-launch-card[data-qrc-id="400-01"]');
          const q = QRC_SERIES.find(x => x.qrcId === '400-01');
          return {
            cardLangs: card ? card.querySelector('.qrc-card-langs')?.textContent?.trim() : '',
            savedSubj: q ? q.subject : '',
            savedDep: q ? q.includeDependents : null
          };
        }""")
        check("T2-04", t2_04["cardLangs"] == "EN · ES" and t2_04["savedSubj"] == "QRC 400-01 Custom Saved Subject" and t2_04["savedDep"] is False, json.dumps(t2_04))

        # T2-05: Editable Launch modal defaults to saved selections (not all 6), Include Dependents changes count, edits do not overwrite saved QRC
        pg.click('#home-qrc-grid .qrc-launch-card[data-qrc-id="400-01"] button[data-launch-qrc="400-01"]')
        pg.wait_for_timeout(200)
        pg.screenshot(path=str(OUTDIR / "launch-modal-editable.png"), full_page=False)
        t2_05 = pg.evaluate("""() => {
          const activeLangs = [...document.querySelectorAll('#launch-lang-list button[aria-pressed="true"]')].map(b => b.dataset.launchLang);
          const depChk = document.getElementById('launch-include-dependents');
          const cntOff = parseInt(document.getElementById('launch-sc-count').textContent.replace(/[^0-9]/g, ''), 10);
          depChk.checked = true; onLaunchDependentsToggle();
          const cntOn = parseInt(document.getElementById('launch-sc-count').textContent.replace(/[^0-9]/g, ''), 10);
          document.getElementById('launch-subject-input').value = 'One-Off Launch Override';
          document.getElementById('launch-body-input').value = 'For Sheppard AFB. One-off body edit.';
          onLaunchFieldEdited();
          closeModal('modal-launch');
          const saved = QRC_SERIES.find(q => q.qrcId === '400-01');
          return { activeLangs, cntOff, cntOn, baselineUnchanged: saved.subject === 'QRC 400-01 Custom Saved Subject' && saved.includeDependents === false };
        }""")
        check("T2-05", sorted(t2_05["activeLangs"]) == ["en", "es"] and t2_05["cntOn"] > t2_05["cntOff"] and t2_05["baselineUnchanged"], json.dumps(t2_05))

        # =====================================================================
        # PART D: TASK 3 (ARC-279) — PREVIEW, 1-4 RESPONSES, NO AUTO-DISMISS, STACKING, <=3s SOUND
        # =====================================================================
        # T3-01: Preview Desktop Notification works in all 3 places (New Alert, Launch Modal, Desktop Pop-Up Editor)
        pg.click('.nav-item[data-view="composer"]')
        pg.wait_for_timeout(150)
        pg.click("#btn-comp-popup-preview")
        pg.wait_for_timeout(150)
        prev_comp = pg.evaluate("document.querySelectorAll('#desktop-popup-overlay-layer .dpop-card').length >= 1")
        pg.evaluate("window.DesktopPopups.clearAllOverlays()")

        pg.click('.nav-item[data-view="home"]')
        pg.wait_for_timeout(150)
        pg.click('#home-qrc-grid .qrc-launch-card[data-qrc-id="400-01"] button[data-launch-qrc="400-01"]')
        pg.wait_for_timeout(150)
        pg.click("#btn-launch-popup-preview")
        pg.wait_for_timeout(150)
        prev_launch = pg.evaluate("document.querySelectorAll('#desktop-popup-overlay-layer .dpop-card').length >= 1")
        pg.click('#modal-launch button:has-text("Cancel")')
        pg.evaluate("window.DesktopPopups.clearAllOverlays()")

        pg.click('.nav-item[data-view="popups"]')
        pg.wait_for_timeout(150)
        pg.click("#btn-popup-test-screen")
        pg.wait_for_timeout(150)
        prev_editor = pg.evaluate("document.querySelectorAll('#desktop-popup-overlay-layer .dpop-card').length >= 1")
        pg.evaluate("window.DesktopPopups.clearAllOverlays()")
        check("T3-01", prev_comp and prev_launch and prev_editor, f"comp={prev_comp} launch={prev_launch} editor={prev_editor}")

        # T3-02: 1-4 configurable response options render as buttons on pop-up and record response to accountability
        pg.click("#btn-popup-new")
        pg.wait_for_timeout(100)
        pg.fill("#pop-title", "4-Button Accountability Test")
        pg.fill("#pop-headline", "Accountability Check — 4 Options")
        pg.click("#btn-pop-add-resp")
        pg.click("#btn-pop-add-resp")
        pg.click("#btn-pop-add-resp")
        pg.wait_for_timeout(100)
        t3_02_cfg = pg.evaluate("""() => ({
          rows: document.querySelectorAll('#pop-response-options .resp-opt-row').length,
          addDisabledAt4: document.getElementById('btn-pop-add-resp').disabled
        })""")
        pg.locator('#pop-response-options input').nth(0).fill("Safe On Base")
        pg.locator('#pop-response-options input').nth(1).fill("Safe Off Base")
        pg.locator('#pop-response-options input').nth(2).fill("Need Assistance")
        pg.locator('#pop-response-options input').nth(3).fill("TDY / Out of Area")
        pg.click("#btn-popup-test-screen")
        pg.wait_for_timeout(150)
        resp_before = pg.evaluate("state.popupResponses.length")
        safe_before = pg.evaluate("state.accLive.safeOn")
        btns_on_popup = pg.evaluate("document.querySelectorAll('#desktop-popup-overlay-layer .pop-resp-btn').length")
        pg.locator('#desktop-popup-overlay-layer .pop-resp-btn').nth(0).click()
        pg.wait_for_timeout(150)
        t3_02_after = pg.evaluate("""() => ({
          respLen: state.popupResponses.length,
          lastResp: state.popupResponses[0]?.response || '',
          safeOn: state.accLive.safeOn,
          receiptVisible: document.querySelector('#desktop-popup-overlay-layer .dpop-receipt')?.innerText || ''
        })""")
        pg.evaluate("window.DesktopPopups.clearAllOverlays()")
        check(
            "T3-02",
            t3_02_cfg["rows"] == 4
            and t3_02_cfg["addDisabledAt4"]
            and btns_on_popup == 4
            and t3_02_after["respLen"] == resp_before + 1
            and t3_02_after["lastResp"] == "Safe On Base"
            and t3_02_after["safeOn"] == safe_before + 1
            and "Safe On Base" in t3_02_after["receiptVisible"],
            json.dumps({"cfg": t3_02_cfg, "btns": btns_on_popup, "after": t3_02_after}),
        )

        # T3-03: Zero auto-dismiss option in DOM; pop-up remains visible after waiting
        no_auto_dom = pg.evaluate("!document.getElementById('pop-auto-dismiss') && !/auto-dismiss:\\s*\\d/i.test(document.body.innerText)")
        pg.evaluate("window.DesktopPopups.showOnScreen('MAJCOM-GATE', { headline: 'Persistent Routine Notice' })")
        pg.wait_for_timeout(2500)
        still_visible = pg.evaluate("document.querySelectorAll('#desktop-popup-overlay-layer .dpop-card').length === 1")
        pg.evaluate("window.DesktopPopups.clearAllOverlays()")
        check("T3-03", no_auto_dom and still_visible, f"no_auto_dom={no_auto_dom} still_visible_after_2.5s={still_visible}")

        # T3-04: Strict severity-ordered stacking (Life Safety > Urgent > Advisory > Routine)
        t3_04 = pg.evaluate("""() => {
          window.DesktopPopups.clearAllOverlays();
          window.DesktopPopups.showOnScreen('MAJCOM-GATE', { headline: 'Routine Notice', severity: 'Routine' });
          window.DesktopPopups.showOnScreen('POP-CLOSURE', { headline: 'Advisory Notice', severity: 'Advisory' });
          window.DesktopPopups.showOnScreen('MAJCOM-FPCON', { headline: 'Urgent Notice', severity: 'Urgent' });
          window.DesktopPopups.showOnScreen('MAJCOM-TORNADO', { headline: 'Life Safety Notice', severity: 'Life Safety' });
          const items = [...document.querySelectorAll('#desktop-popup-overlay-layer .dpop-overlay-item')];
          const sevs = items.map(el => el.dataset.popupSeverity);
          const tops = items.map(el => Math.round(el.getBoundingClientRect().top));
          return { sevs, tops, monotonicTops: tops.every((t, i) => i === 0 || t >= tops[i - 1]) };
        }""")
        pg.screenshot(path=str(OUTDIR / "popups-severity-stack.png"), full_page=False)
        pg.evaluate("window.DesktopPopups.clearAllOverlays()")
        check("T3-04", t3_04["sevs"] == ["Life Safety", "Urgent", "Advisory", "Routine"] and t3_04["monotonicTops"], json.dumps(t3_04))

        # T3-05: Optional Play Alert Sound (<= 3.0s) synthesized Web Audio, no external audio files
        t3_05 = pg.evaluate("""() => {
          const rec = window.DesktopPopups.playAlertSound('klaxon-3', 9.5);
          const audioEls = document.querySelectorAll('audio[src]').length;
          return { rec, audioEls };
        }""")
        check("T3-05", t3_05["rec"] is not None and 0 < t3_05["rec"]["durationSec"] <= 3.0 and t3_05["audioEls"] == 0, json.dumps(t3_05))

        # =====================================================================
        # PART E: TASK 4 (ARC-280) — ZERO MAJCOM LOCK + AUTO-MATCH POP-UPS
        # =====================================================================
        # T4-01: Zero MAJCOM baseline label or read-only lock; every pop-up & template editable and savable
        pg.click('.nav-item[data-view="popups"]')
        pg.wait_for_timeout(150)
        pg.screenshot(path=str(OUTDIR / "popups-builder-editable.png"), full_page=False)
        popups_txt = pg.evaluate("document.getElementById('view-popups').innerText")
        no_majcom_lbl = "MAJCOM Baseline" not in popups_txt and "Read-Only Baseline" not in popups_txt
        pg.click('#popup-majcom-grid [data-std-popup-id="MAJCOM-TORNADO"] button[data-action="edit-std"]')
        pg.wait_for_timeout(120)
        pg.fill("#pop-headline", "Editable Tornado Headline Saved")
        pg.click("#btn-popup-save")
        pg.wait_for_timeout(150)
        std_saved = pg.evaluate("window.DesktopPopups.getPopupById('MAJCOM-TORNADO').headline")

        # Also verify every Alert Template is editable & savable (as Super User u2 per SM-58 / DPU-10 RBAC)
        pg.evaluate("() => { if (window.BatchBPermissions && window.BatchBPermissions.setInspectedIdentity) window.BatchBPermissions.setInspectedIdentity('u2'); }")
        pg.click('.nav-item[data-view="templates"]')
        pg.wait_for_timeout(150)
        pg.locator('#templates-tbody button[data-tpl-action="edit"]').first.click()
        pg.wait_for_timeout(150)
        pg.fill("#mtpl-name", "Active Shooter / Lockdown (Edited)")
        pg.click("#btn-mtpl-save")
        pg.wait_for_timeout(150)
        tpl_saved = pg.evaluate("templates.some(t => t.name === 'Active Shooter / Lockdown (Edited)')")
        pg.evaluate("() => { if (window.BatchBPermissions && window.BatchBPermissions.setInspectedIdentity) window.BatchBPermissions.setInspectedIdentity('u1'); }")
        check("T4-01", no_majcom_lbl and std_saved == "Editable Tornado Headline Saved" and tpl_saved, f"noMajcom={no_majcom_lbl} stdSaved={std_saved} tplSaved={tpl_saved}")

        # T4-02: Auto-match Desktop Pop-Up ("Base Closure / Delayed Reporting" -> POP-CLOSURE; "Blank / Custom Alert" -> '' live fallback, never Tornado stuck!)
        pg.click('.nav-item[data-view="composer"]')
        pg.wait_for_timeout(150)
        pg.select_option("#comp-template-sel", "TPL-2")  # Tornado
        pg.wait_for_timeout(120)
        pop_tornado = pg.evaluate("document.getElementById('comp-popup-sel').value")
        pg.select_option("#comp-template-sel", "TPL-4")  # Base Closure / Delayed Reporting
        pg.wait_for_timeout(120)
        pop_closure = pg.evaluate("document.getElementById('comp-popup-sel').value")
        pg.select_option("#comp-template-sel", "")  # Blank / Custom Alert
        pg.wait_for_timeout(120)
        pop_blank = pg.evaluate("document.getElementById('comp-popup-sel').value")
        pg.fill("#comp-headline", "Custom Flightline Notice")
        pg.click("#btn-comp-popup-preview")
        pg.wait_for_timeout(150)
        blank_prev_txt = pg.evaluate("document.getElementById('desktop-popup-overlay-layer').innerText")
        pg.evaluate("window.DesktopPopups.clearAllOverlays()")
        check(
            "T4-02",
            pop_tornado == "MAJCOM-TORNADO"
            and pop_closure == "POP-CLOSURE"
            and pop_blank == ""
            and "Custom Flightline Notice" in blank_prev_txt
            and "Tornado Warning" not in blank_prev_txt,
            f"tornado={pop_tornado} closure={pop_closure} blank={pop_blank}",
        )

        # Page error guardrail
        check("CONSOLE-CLEAN", len(errs) == 0, f"errors={errs}")

        ctx.close()
        browser.close()

    passed = sum(1 for r in RESULTS if r["status"] == "PASS")
    failed = sum(1 for r in RESULTS if r["status"] == "FAIL")
    summary = {"total": len(RESULTS), "passed": passed, "failed": failed, "results": RESULTS}
    (OUTDIR / "arc277_bundle_results.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"\nSUMMARY: {passed}/{len(RESULTS)} PASS, {failed} FAIL", flush=True)
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()
