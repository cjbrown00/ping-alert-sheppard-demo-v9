#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""
Verification suite for Ping Alert Sheppard AFB Demo v9 — Batch A:
  - ARC-265: Template Audience (Groups + Individuals) & Delivery Channels + Import Guardrail
  - ARC-266: QRC Checklist Full CRUD + Step Reorder + Delete Confirm
  - ARC-268: CAP Feeds as Life Safety Alerts + Tightened Action Needed Banner
  - ARC-272: Desktop Window Pop-Up Builder (MAJCOM Baselines + Local Templates + Composer)

Usage:
  python3 verify_batch_a.py BASE_URL [OUTDIR]
"""

import json
import os
import sys
import tempfile
from playwright.sync_api import sync_playwright

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8799"
OUT_DIR = sys.argv[2] if len(sys.argv) > 2 else "verify-shots-batch-a"
os.makedirs(OUT_DIR, exist_ok=True)

results = []


def check(name, passed, detail=""):
    status = "PASS" if passed else "FAIL"
    results.append((name, passed, detail))
    suffix = f" — {detail}" if detail else ""
    print(f"[{status}] {name}{suffix}")


def overflow_px(pg):
    return pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")


def new_page(browser, w, h, mobile=False):
    ctx = browser.new_context(
        viewport={"width": w, "height": h},
        is_mobile=mobile,
        has_touch=mobile,
        accept_downloads=True,
    )
    ctx.add_init_script(
        "try{localStorage.setItem('pingalert_theme','light');localStorage.setItem('pingalert_tour_seen_v9','1');}catch(e){}"
    )
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    pg.goto(BASE_URL, wait_until="networkidle")
    pg.wait_for_timeout(450)
    return ctx, pg, errs


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        try:
            ctx, pg, errs = new_page(browser, 1366, 768)

            # ------------------------------------------------------------------
            # 0. Global baseline checks
            # ------------------------------------------------------------------
            has_lang_sel = pg.locator("#sidebar-lang-select").count() > 0
            check("Global: #sidebar-lang-select absent", not has_lang_sel, f"count={pg.locator('#sidebar-lang-select').count()}")

            # ------------------------------------------------------------------
            # 1. ARC-268 (updated for ARC-277 Fresh Command Home Tier 1):
            #    Full-width #home-tier-issues with CAP cards, quiet hours note,
            #    and NO LIFE SAFETY pill/tag on Command Home (Chris 4:25 PM override).
            # ------------------------------------------------------------------
            an_1366 = pg.evaluate("""() => {
              const home = document.getElementById('view-home');
              const t1 = document.getElementById('home-tier-issues');
              const capCards = [...document.querySelectorAll('#home-tier-issues .issue-card[data-issue-kind="cap"]')];
              const firstTxt = capCards[0] ? capCards[0].innerText.replace(/\\s+/g, ' ').trim() : '';
              return {
                containerW: home ? Math.round(home.getBoundingClientRect().width) : 0,
                cardW: t1 ? Math.round(t1.getBoundingClientRect().width) : 0,
                capCount: capCards.length,
                hasNoLsTag: !capCards.some(c => c.querySelector('[data-life-safety-badge]') || /LIFE SAFETY/i.test(c.innerText)),
                capText: firstTxt,
                tabsRemoved: !document.getElementById('home-dash-tabs')
              };
            }""")
            check(
                "ARC-268/ARC-277: Command Home Tier 1 (#home-tier-issues) spans full width at 1366x768",
                an_1366["containerW"] > 0 and abs(an_1366["cardW"] - an_1366["containerW"]) <= 4,
                f"cardW={an_1366['cardW']}px containerW={an_1366['containerW']}px",
            )
            check(
                "ARC-268/ARC-277: Command Home CAP cards show quiet hours note with NO LIFE SAFETY tag and #home-dash-tabs removed",
                an_1366["capCount"] >= 2 and an_1366["hasNoLsTag"] and "Overrides quiet hours" in an_1366["capText"] and an_1366["tabsRemoved"],
                an_1366["capText"][:140],
            )
            pg.screenshot(path=os.path.join(OUT_DIR, "home-action-needed-1366.png"), full_page=False)

            # Scenarios & QRCs -> Inbound CAP Feeds tab
            pg.click('.nav-item[data-view="scenarios"]')
            pg.wait_for_timeout(250)
            pg.click('#sc-tabs [data-sc-tab="cap"]')
            pg.wait_for_timeout(250)
            sc_cap = pg.evaluate("""() => {
              const rows = [...document.querySelectorAll('#sc-cap-tbody tr.cap-life-safety-row')];
              return {
                rowCount: rows.length,
                badges: rows.filter(r => r.querySelector('[data-life-safety-badge] svg') && r.innerText.includes('LIFE SAFETY')).length,
                notes: rows.filter(r => r.innerText.includes('overrides quiet hours')).length
              };
            }""")
            check(
                "ARC-268: Scenarios CAP tab (#sc-cap-tbody) shows LIFE SAFETY badge & note",
                sc_cap["rowCount"] >= 2 and sc_cap["badges"] == sc_cap["rowCount"] and sc_cap["notes"] == sc_cap["rowCount"],
                json.dumps(sc_cap),
            )
            pg.screenshot(path=os.path.join(OUT_DIR, "cap-life-safety-arc268.png"), full_page=False)

            # Drafts view CAP Feed badge
            pg.click('.nav-item[data-view="drafts"]')
            pg.wait_for_timeout(200)
            draft_cap = pg.evaluate("""() => {
              const rows = [...document.querySelectorAll('#drafts-tbody tr.cap-life-safety-row')];
              return { count: rows.length, hasBadge: rows.some(r => r.querySelector('[data-life-safety-badge]') && r.innerText.includes('LIFE SAFETY')) };
            }""")
            check(
                "ARC-268: Drafts CAP Feed row badged as LIFE SAFETY",
                draft_cap["count"] >= 1 and draft_cap["hasBadge"],
                json.dumps(draft_cap),
            )

            # loadCapDraft -> sets Life Safety priority & source indicator badge
            pg.evaluate("loadCapDraft('CAP-1')")
            pg.wait_for_timeout(300)
            cap_comp = pg.evaluate("""() => ({
              prio: state.composerPriority,
              activeBtn: (document.querySelector('#comp-prio-group .seg-btn.active') || {}).dataset?.prio || '',
              srcText: (document.getElementById('comp-source-indicator') || {}).innerText || '',
              srcLs: !!(document.querySelector('#comp-source-indicator [data-life-safety-badge]'))
            })""")
            check(
                "ARC-268: loadCapDraft sets Life Safety priority and source LIFE SAFETY badge",
                cap_comp["prio"] == "Life Safety" and cap_comp["activeBtn"] == "Life Safety" and cap_comp["srcLs"] and "LIFE SAFETY" in cap_comp["srcText"],
                json.dumps(cap_comp),
            )

            # ------------------------------------------------------------------
            # 2. ARC-265: Template Audience (Groups + Individuals) & Channels + Edit + Import Guardrail
            # ------------------------------------------------------------------
            # Switch to Super User u2 for template creation/editing per SM-58 / DPU-10 RBAC
            pg.evaluate("() => { if (window.BatchBPermissions && window.BatchBPermissions.setInspectedIdentity) window.BatchBPermissions.setInspectedIdentity('u2'); }")
            pg.click('.nav-item[data-view="templates"]')
            pg.wait_for_timeout(250)

            # Create template with groups + individuals + channels + second language
            pg.click('#view-templates button:has-text("+ New Template")')
            pg.wait_for_timeout(250)
            pg.fill("#mtpl-name", "Flightline Ramp Recall")
            pg.select_option("#mtpl-prio", "Life Safety")
            pg.fill("#mtpl-duty", "For Sheppard AFB. Flightline ramp recall initiated. Report to unit muster point immediately.")
            pg.fill("#mtpl-pers", "For Sheppard AFB. Flightline recall. Report immediately.")
            pg.click('#mtpl-group-chips button[data-mtpl-group="North Gate"]')
            pg.click('#mtpl-group-chips button[data-mtpl-group="CAT / EOC"]')
            pg.fill("#mtpl-ind-search", "Jones")
            pg.wait_for_timeout(150)
            pg.click('#mtpl-ind-list button[data-mtpl-ind="u3"]')
            pg.fill("#mtpl-ind-search", "Patel")
            pg.wait_for_timeout(150)
            pg.click('#mtpl-ind-list button[data-mtpl-ind="u7"]')
            pg.click('#mtpl-channel-chips button[data-mtpl-channel="Desktop Pop-Up"]')
            pg.click('#mtpl-channel-chips button[data-mtpl-channel="Mobile Push"]')
            pg.click('#mtpl-channel-chips button[data-mtpl-channel="Giant / Small Voice"]')
            pg.click('#mtpl-lang-chips button[data-mtpl-lang="es"]')
            pg.click("#btn-mtpl-save")
            pg.wait_for_timeout(300)

            created_tpl = pg.evaluate("""() => {
              const t = templates.find(x => x.name === 'Flightline Ramp Recall');
              const row = t ? document.querySelector(`#templates-tbody tr[data-tpl-row="${t.id}"]`) : null;
              return { tpl: t, rowText: row ? row.innerText.replace(/\\s+/g, ' ').trim() : '' };
            }""")
            check(
                "ARC-265: Create template stores groups, individuals, channels, langs and renders Audience & Channels summary",
                bool(created_tpl["tpl"])
                and set(created_tpl["tpl"].get("groups", [])) == {"North Gate", "CAT / EOC"}
                and set(created_tpl["tpl"].get("individuals", [])) == {"u3", "u7"}
                and set(created_tpl["tpl"].get("channels", [])) == {"Desktop Pop-Up", "Mobile Push", "Giant / Small Voice"}
                and "ES" in created_tpl["tpl"].get("langs", "")
                and "2 people" in created_tpl["rowText"]
                and "3 ch" in created_tpl["rowText"],
                json.dumps({"id": created_tpl["tpl"]["id"] if created_tpl["tpl"] else None, "row": created_tpl["rowText"][:120]}),
            )
            tpl_id = created_tpl["tpl"]["id"]

            # Edit template in place
            pg.click(f'#templates-tbody button[data-tpl-id="{tpl_id}"][data-tpl-action="edit"]')
            pg.wait_for_timeout(250)
            edit_modal_state = pg.evaluate("""() => ({
              title: document.getElementById('tpl-modal-title').textContent.trim(),
              name: document.getElementById('mtpl-name').value,
              indChips: document.querySelectorAll('#mtpl-ind-selected .ind-chip').length
            })""")
            pg.fill("#mtpl-name", "Flightline Ramp Recall (Edited)")
            pg.click('#mtpl-channel-chips button[data-mtpl-channel="Two-Way SMS"]')
            pg.click("#btn-mtpl-save")
            pg.wait_for_timeout(300)
            edited_tpl = pg.evaluate(f"templates.find(x => x.id === '{tpl_id}')")
            check(
                "ARC-265: Edit button opens pre-filled 'Edit Template' modal and updates in place",
                edit_modal_state["title"] == "Edit Template"
                and edit_modal_state["name"] == "Flightline Ramp Recall"
                and edit_modal_state["indChips"] == 2
                and edited_tpl is not None
                and edited_tpl["name"] == "Flightline Ramp Recall (Edited)"
                and "Two-Way SMS" in edited_tpl.get("channels", []),
                f"title={edit_modal_state['title']} ch={edited_tpl.get('channels') if edited_tpl else None}",
            )

            # Reload persistence for ARC-265
            pg.reload(wait_until="networkidle")
            pg.wait_for_timeout(450)
            persisted_tpl = pg.evaluate(f"templates.find(x => x.id === '{tpl_id}')")
            check(
                "ARC-265: Edited template with groups, individuals, channels persists across reload",
                persisted_tpl is not None
                and persisted_tpl["name"] == "Flightline Ramp Recall (Edited)"
                and set(persisted_tpl.get("groups", [])) == {"North Gate", "CAT / EOC"}
                and set(persisted_tpl.get("individuals", [])) == {"u3", "u7"}
                and len(persisted_tpl.get("channels", [])) == 4,
                json.dumps(persisted_tpl) if persisted_tpl else "missing",
            )

            # Load into composer and verify auto-fill
            # Switch to Super User u2 for template creation/editing per SM-58 / DPU-10 RBAC
            pg.evaluate("() => { if (window.BatchBPermissions && window.BatchBPermissions.setInspectedIdentity) window.BatchBPermissions.setInspectedIdentity('u2'); }")
            pg.click('.nav-item[data-view="templates"]')
            pg.wait_for_timeout(250)
            pg.click(f'#templates-tbody tr[data-tpl-row="{tpl_id}"] button:has-text("Use Template")')
            pg.wait_for_timeout(350)
            comp_filled = pg.evaluate("""() => ({
              groups: Array.from(state.composerGroups),
              individuals: Array.from(state.composerIndividuals),
              indChips: [...document.querySelectorAll('#comp-ind-chips .ind-chip')].map(e => e.innerText.trim()),
              channels: Array.from(state.composerChannels),
              secondLang: document.getElementById('comp-trans-sel').value,
              railIndVis: !document.getElementById('rail-ind-row').classList.contains('hidden'),
              railZone: document.getElementById('rail-zone').textContent.trim()
            })""")
            check(
                "ARC-265: Loading template auto-fills composer groups, individuals, channels, and second language",
                set(comp_filled["groups"]) == {"North Gate", "CAT / EOC"}
                and set(comp_filled["individuals"]) == {"u3", "u7"}
                and len(comp_filled["indChips"]) == 2
                and set(comp_filled["channels"]) == {"Desktop Pop-Up", "Mobile Push", "Giant / Small Voice", "Two-Way SMS"}
                and comp_filled["secondLang"] == "es"
                and comp_filled["railIndVis"]
                and "2 individuals" in comp_filled["railZone"],
                json.dumps(comp_filled),
            )

            # Export single template JSON & assert fields present
            # Switch to Super User u2 for template creation/editing per SM-58 / DPU-10 RBAC
            pg.evaluate("() => { if (window.BatchBPermissions && window.BatchBPermissions.setInspectedIdentity) window.BatchBPermissions.setInspectedIdentity('u2'); }")
            pg.click('.nav-item[data-view="templates"]')
            pg.wait_for_timeout(250)
            with pg.expect_download() as dl_info:
                pg.click(f'#templates-tbody tr[data-tpl-row="{tpl_id}"] button:has-text("Export")')
            dl = dl_info.value
            exp_json = json.loads(open(dl.path(), "r", encoding="utf-8").read())
            exp_t = exp_json["templates"][0]
            check(
                "ARC-265: Exported template JSON carries groups, individuals, channels, and langs",
                set(exp_t.get("groups", [])) == {"North Gate", "CAT / EOC"}
                and set(exp_t.get("individuals", [])) == {"u3", "u7"}
                and len(exp_t.get("channels", [])) == 4
                and "ES" in exp_t.get("langs", ""),
                json.dumps({k: exp_t.get(k) for k in ("groups", "individuals", "channels", "langs")}),
            )

            # Import clean template JSON with groups/individuals/channels & verify restore + load
            with tempfile.TemporaryDirectory() as tmpdir:
                clean_path = os.path.join(tmpdir, "clean_tpl.json")
                clean_payload = {
                    "format": "ping-alert-template",
                    "version": 1,
                    "templates": [{
                        "name": "Imported Channel Test",
                        "priority": "Urgent",
                        "langs": "EN, DE",
                        "duty": "For Sheppard AFB. Shelter indoors immediately for ramp hazard until further notice.",
                        "personal": "For Sheppard AFB. Ramp hazard. Shelter indoors.",
                        "groups": ["Wing Ops"],
                        "individuals": ["u1"],
                        "channels": ["Desktop Pop-Up", "External Email"],
                    }],
                }
                with open(clean_path, "w", encoding="utf-8") as f:
                    json.dump(clean_payload, f)
                pg.set_input_files("#tpl-import-file", clean_path)
                pg.wait_for_timeout(300)
                imp_clean = pg.evaluate("""() => {
                  const t = templates.find(x => x.name === 'Imported Channel Test');
                  return { tpl: t, status: document.getElementById('tpl-io-status').textContent.trim() };
                }""")
                check(
                    "ARC-265: Importing clean Sheppard template restores groups, individuals, channels, langs with zero false-positive review flags",
                    imp_clean["tpl"] is not None
                    and imp_clean["tpl"].get("groups") == ["Wing Ops"]
                    and imp_clean["tpl"].get("individuals") == ["u1"]
                    and imp_clean["tpl"].get("channels") == ["Desktop Pop-Up", "External Email"]
                    and "DE" in imp_clean["tpl"].get("langs", "")
                    and not imp_clean["tpl"].get("needsReview"),
                    json.dumps(imp_clean),
                )

                # Import foreign-base + unknown-group + XSS template (CF-39/40/44)
                guard_path = os.path.join(tmpdir, "guardrail_tpl.json")
                guard_payload = {
                    "format": "ping-alert-template",
                    "version": 1,
                    "templates": [{
                        "name": 'Cross-Base Storm <img src=x onerror="window.__xssBatchA=1">',
                        "priority": "Urgent",
                        "langs": "EN",
                        "duty": "For Lackland AFB. Move immediately to shelter at Joint Base San Antonio.",
                        "personal": "For Lackland AFB. Take shelter now.",
                        "groups": ["North Gate", "XYZ"],
                        "channels": ["Desktop Pop-Up"],
                    }],
                }
                with open(guard_path, "w", encoding="utf-8") as f:
                    json.dump(guard_payload, f)
                pg.set_input_files("#tpl-import-file", guard_path)
                pg.wait_for_timeout(350)
                guard_res = pg.evaluate("""() => {
                  const t = templates.find(x => x.name.includes('Cross-Base Storm'));
                  const row = t ? document.querySelector(`#templates-tbody tr[data-tpl-row="${t.id}"]`) : null;
                  const banner = document.getElementById('tpl-io-status');
                  return {
                    tpl: t,
                    bannerText: banner ? banner.textContent.trim() : '',
                    bannerWarn: banner ? banner.classList.contains('is-warning') : false,
                    hasReviewBadge: !!(row && row.querySelector('.tpl-review-badge') && row.innerText.includes('Imported · Needs review')),
                    xssRan: !!window.__xssBatchA,
                    injectedImgs: document.querySelectorAll('#templates-tbody img').length
                  };
                }""")
                check(
                    "ARC-265: Import guardrail flags 'Lackland AFB', removes unknown group 'XYZ', adds amber badge, escapes HTML",
                    guard_res["tpl"] is not None
                    and guard_res["tpl"].get("groups") == ["North Gate"]
                    and "XYZ" not in (guard_res["tpl"].get("groups") or [])
                    and guard_res["bannerWarn"]
                    and "Lackland AFB" in guard_res["bannerText"]
                    and 'Unknown group "XYZ" — removed' in guard_res["bannerText"]
                    and guard_res["hasReviewBadge"]
                    and not guard_res["xssRan"]
                    and guard_res["injectedImgs"] == 0,
                    guard_res["bannerText"][:180],
                )
            pg.screenshot(path=os.path.join(OUT_DIR, "templates-arc265.png"), full_page=False)

            # ------------------------------------------------------------------
            # 3. ARC-266: QRC Checklist Full CRUD (ARC-275 DEF-008: SU / CP Chief only)
            # ------------------------------------------------------------------
            pg.evaluate("() => window.BatchBPermissions && window.BatchBPermissions.setInspectedIdentity('u2')")
            pg.click('.nav-item[data-view="scenarios"]')
            pg.wait_for_timeout(250)
            pg.click('#sc-tabs [data-sc-tab="qrcs"]')
            pg.wait_for_timeout(250)

            # Add QRC
            pg.click("#btn-add-qrc")
            pg.wait_for_timeout(250)
            pg.fill("#mqrc-name", "QRC 400-99 · Perimeter Drone Incursion")
            pg.select_option("#mqrc-series", "400")
            pg.fill("#mqrc-id", "400-99")
            pg.fill("#mqrc-ref", "AFMAN 10-207 / Local Counter-UAS Plan")
            pg.fill('#mqrc-steps-list input[data-step-input="0"]', "Confirm UAS sighting with Security Forces BDOC.")
            pg.fill('#mqrc-steps-list input[data-step-input="1"]', "Notify Wing Commander and Airfield Operations.")
            pg.click("#btn-mqrc-add-step")
            pg.wait_for_timeout(150)
            pg.fill('#mqrc-steps-list input[data-step-input="2"]', "Log Counter-UAS timeline in Events Log (Mandatory).")
            pg.click("#btn-mqrc-save")
            pg.wait_for_timeout(300)

            # Check off Step 2 (index 1) and verify Events Log entry
            ev_before = pg.evaluate("liveEventsLog.length")
            pg.click('#qrc-detail-panel input[data-qrc-id="400-99"][data-step-idx="1"]')
            pg.wait_for_timeout(250)
            ev_after = pg.evaluate("liveEventsLog.length")
            check(
                "ARC-266: Add QRC + step check-off logs to Events Log",
                ev_after == ev_before + 1 and pg.evaluate("(state.qrcDoneSteps['400-99'] || []).includes(1)"),
                f"events {ev_before}->{ev_after}",
            )

            # Edit QRC: edit title, add step, edit step, keyboard Move Up (Enter) on Step 2, delete step
            pg.click("#btn-edit-qrc")
            pg.wait_for_timeout(250)
            pg.fill("#mqrc-name", "QRC 400-99 · Counter-UAS Response (Updated)")
            # Verify Move Up disabled on first step and Move Down disabled on last step
            ends_disabled = pg.evaluate("""() => ({
              firstUpDisabled: document.querySelector('button[aria-label="Move step 1 up"]').disabled,
              lastDownDisabled: document.querySelector('button[aria-label="Move step 3 down"]').disabled
            })""")
            # Focus "Move step 2 up" and press Enter via keyboard -> Step 2 (which is checked!) becomes Step 1 (index 0)
            move_up_btn = pg.locator('button[aria-label="Move step 2 up"]')
            move_up_btn.focus()
            pg.keyboard.press("Enter")
            pg.wait_for_timeout(200)
            # Add a 4th step, then delete step 3 (index 2)
            pg.click("#btn-mqrc-add-step")
            pg.wait_for_timeout(150)
            pg.fill('#mqrc-steps-list input[data-step-input="3"]', "Verify All Clear with BDOC.")
            pg.click('button[aria-label="Delete step 3"]')
            pg.wait_for_timeout(150)
            pg.click("#btn-mqrc-save")
            pg.wait_for_timeout(300)

            qrc_after_edit = pg.evaluate("""() => {
              const q = QRC_SERIES.find(x => x.qrcId === '400-99');
              return { qrc: q, done: state.qrcDoneSteps['400-99'] || [] };
            }""")
            check(
                "ARC-266: Edit QRC, keyboard reorder step up preserves checked state, add/delete step",
                ends_disabled["firstUpDisabled"]
                and ends_disabled["lastDownDisabled"]
                and qrc_after_edit["qrc"] is not None
                and qrc_after_edit["qrc"]["name"] == "QRC 400-99 · Counter-UAS Response (Updated)"
                and qrc_after_edit["qrc"]["steps"][0] == "Notify Wing Commander and Airfield Operations."
                and len(qrc_after_edit["qrc"]["steps"]) == 3
                and qrc_after_edit["done"] == [0],
                json.dumps({"steps": qrc_after_edit["qrc"]["steps"] if qrc_after_edit["qrc"] else [], "done": qrc_after_edit["done"]}),
            )
            pg.screenshot(path=os.path.join(OUT_DIR, "qrc-crud-arc266.png"), full_page=False)

            # Reload persistence for QRC CRUD
            pg.reload(wait_until="networkidle")
            pg.wait_for_timeout(450)
            qrc_persisted = pg.evaluate("""() => ({
              qrc: QRC_SERIES.find(x => x.qrcId === '400-99') || null,
              done: state.qrcDoneSteps['400-99'] || []
            })""")
            check(
                "ARC-266: Added/edited QRC and reordered checked state persist across reload",
                qrc_persisted["qrc"] is not None
                and qrc_persisted["qrc"]["name"] == "QRC 400-99 · Counter-UAS Response (Updated)"
                and qrc_persisted["done"] == [0],
                json.dumps(qrc_persisted["done"]),
            )

            # Delete QRC: Cancel keeps it, Delete removes it
            pg.click('.nav-item[data-view="scenarios"]')
            pg.wait_for_timeout(250)
            pg.click('#qrc-series-list button[data-qrc-select="400-99"]')
            pg.wait_for_timeout(200)
            pg.click("#btn-delete-qrc")
            pg.wait_for_timeout(200)
            del_msg = pg.locator("#qrc-del-msg").inner_text().strip()
            pg.click("#btn-qrc-del-cancel")
            pg.wait_for_timeout(200)
            kept_after_cancel = pg.evaluate("QRC_SERIES.some(x => x.qrcId === '400-99')")
            pg.click("#btn-delete-qrc")
            pg.wait_for_timeout(200)
            pg.click("#btn-qrc-del-confirm")
            pg.wait_for_timeout(250)
            gone_after_del = pg.evaluate("!QRC_SERIES.some(x => x.qrcId === '400-99')")
            check(
                "ARC-266: Delete QRC confirmation names QRC; Cancel keeps it, Delete removes it",
                "Counter-UAS Response" in del_msg and kept_after_cancel and gone_after_del,
                f"msg={del_msg} kept={kept_after_cancel} gone={gone_after_del}",
            )

            # ------------------------------------------------------------------
            # 4. ARC-272 (updated for ARC-279 & ARC-280):
            #    Desktop Window Pop-Up Builder — all standard templates editable
            #    (no MAJCOM Baseline lock) and zero auto-dismiss control.
            # ------------------------------------------------------------------
            pg.click('.nav-item[data-view="popups"]')
            pg.wait_for_timeout(300)

            std_info = pg.evaluate("""() => {
              const cards = [...document.querySelectorAll('#popup-majcom-grid .dpop-tpl-card')];
              return {
                count: cards.length,
                anyMajcomBadge: cards.some(c => /MAJCOM Baseline/i.test(c.innerText)),
                allEditable: cards.every(c => !!c.querySelector('button[data-action="edit-std"]')),
                titles: cards.map(c => c.querySelector('strong')?.textContent?.trim())
              };
            }""")
            check(
                "ARC-272/ARC-280: Desktop Window Pop-Ups nav opens view with 7 editable standard templates (no MAJCOM Baseline lock)",
                std_info["count"] == 7 and not std_info["anyMajcomBadge"] and std_info["allEditable"],
                json.dumps(std_info),
            )

            # Duplicate standard pop-up to Local -> standard preserved, local copy created
            local_before = pg.evaluate("window.DesktopPopups.getLocalPopups().length")
            pg.click('#popup-majcom-grid button[data-action="dup-std"][data-popup-id="MAJCOM-TORNADO"]')
            pg.wait_for_timeout(250)
            clone_res = pg.evaluate("""() => {
              const stds = window.DesktopPopups.getStandardPopups();
              return {
                stdCount: stds.length,
                stdTitle: stds[0]?.title || '',
                localCount: window.DesktopPopups.getLocalPopups().length,
                topLocalTitle: window.DesktopPopups.getLocalPopups()[0]?.title || ''
              };
            }""")
            check(
                "ARC-272/ARC-280: Duplicate standard template creates editable local copy while standard template stays intact",
                clone_res["stdCount"] == 7
                and clone_res["stdTitle"] == "Tornado Warning"
                and clone_res["localCount"] == local_before + 1
                and "Tornado Warning" in clone_res["topLocalTitle"],
                json.dumps(clone_res),
            )

            # Create new Local Pop-Up + verify zero auto-dismiss control + Live Preview updates on field & placement changes
            pg.click("#btn-popup-new")
            pg.wait_for_timeout(200)
            pg.fill("#pop-title", "Flightline Lightning Stand-Down")
            pg.select_option("#pop-severity", "Life Safety")
            pg.wait_for_timeout(150)
            no_auto_dismiss = pg.evaluate("!document.getElementById('pop-auto-dismiss')")
            pg.fill("#pop-headline", "Lightning Alert — Clear Flightline")
            pg.fill("#pop-body", "For Sheppard AFB. Move indoors immediately due to lightning within five nautical miles.")
            pg.select_option("#pop-placement", "center-modal")
            pg.wait_for_timeout(150)
            prev_center = pg.evaluate("""() => ({
              slotCls: document.getElementById('popup-desktop-slot').className,
              previewText: document.getElementById('popup-desktop-slot').innerText
            })""")
            pg.select_option("#pop-placement", "full-screen")
            pg.wait_for_timeout(150)
            prev_fs = pg.evaluate("document.getElementById('popup-desktop-slot').className")
            pg.click("#btn-popup-save")
            pg.wait_for_timeout(250)
            check(
                "ARC-272/ARC-279: Create Local Pop-Up, auto-dismiss control removed, Live Preview updates & reflects placement",
                no_auto_dismiss
                and "slot-center-modal" in prev_center["slotCls"]
                and "Lightning Alert — Clear Flightline" in prev_center["previewText"]
                and "life safety" in prev_center["previewText"].lower()
                and "For Sheppard AFB." in prev_center["previewText"]
                and "slot-full-screen" in prev_fs,
                f"noAutoDismiss={no_auto_dismiss} centerCls={prev_center['slotCls']} fsCls={prev_fs}",
            )
            pg.screenshot(path=os.path.join(OUT_DIR, "desktop-popups-arc272.png"), full_page=False)

            # Test Exercise mode purple header in live preview (CF-16)
            pg.evaluate("setExerciseMode(true, true); window.DesktopPopups.renderLivePreview();")
            pg.wait_for_timeout(150)
            ex_prev_ok = pg.evaluate("document.getElementById('popup-desktop-slot').innerText.includes('EXERCISE — NOT A REAL EMERGENCY')")
            pg.evaluate("setExerciseMode(false, true); window.DesktopPopups.renderLivePreview();")
            pg.wait_for_timeout(150)
            check("ARC-272: Exercise mode shows purple 'EXERCISE — NOT A REAL EMERGENCY' header in preview", ex_prev_ok)

            # Test Pop-Up on screen (non-blocking) + acknowledge & dismiss
            pg.click("#btn-popup-test-screen")
            pg.wait_for_timeout(250)
            onscreen_ok = pg.evaluate("""() => {
              const layer = document.getElementById('desktop-popup-overlay-layer');
              const card = layer ? layer.querySelector('.dpop-card') : null;
              return !!(layer && !layer.classList.contains('hidden') && card && card.getAttribute('aria-modal') === 'false');
            }""")
            pg.screenshot(path=os.path.join(OUT_DIR, "desktop-popups-onscreen-arc272.png"), full_page=False)
            pg.click('#desktop-popup-overlay-layer .pop-resp-btn')
            pg.wait_for_timeout(150)
            ack_receipt_ok = pg.evaluate("""() => {
              const t = document.getElementById('desktop-popup-overlay-layer').innerText || '';
              return t.includes('Acknowledged') || t.includes('\u2713');
            }""")
            pg.click('#desktop-popup-overlay-layer button[aria-label="Close simulated preview"]')
            pg.wait_for_timeout(150)
            check("ARC-272: Test Pop-Up shows non-modal overlay on screen and records acknowledgment", onscreen_ok and ack_receipt_ok)

            # Edit, Duplicate, and Delete Local Pop-Up (with confirmation Cancel/Delete)
            new_pop_id = pg.evaluate("window.DesktopPopups.getLocalPopups().find(p => p.title === 'Flightline Lightning Stand-Down')?.id")
            pg.click(f'#popup-local-tbody button[data-action="dup-local"][data-popup-id="{new_pop_id}"]')
            pg.wait_for_timeout(200)
            dup_pop_id = pg.evaluate("window.DesktopPopups.getLocalPopups().find(p => p.title === 'Flightline Lightning Stand-Down (Copy)')?.id")
            pg.click(f'#popup-local-tbody button[data-action="del-local"][data-popup-id="{dup_pop_id}"]')
            pg.wait_for_timeout(200)
            pg.click("#btn-popup-del-cancel")
            pg.wait_for_timeout(150)
            dup_kept = pg.evaluate(f"window.DesktopPopups.getLocalPopups().some(p => p.id === '{dup_pop_id}')")
            pg.click(f'#popup-local-tbody button[data-action="del-local"][data-popup-id="{dup_pop_id}"]')
            pg.wait_for_timeout(200)
            pg.click("#btn-popup-del-confirm")
            pg.wait_for_timeout(200)
            dup_deleted = pg.evaluate(f"!window.DesktopPopups.getLocalPopups().some(p => p.id === '{dup_pop_id}')")
            check(
                "ARC-272: Duplicate & Delete local pop-up with confirm (Cancel keeps, Delete removes)",
                bool(dup_pop_id) and dup_kept and dup_deleted,
                f"dupId={dup_pop_id} kept={dup_kept} deleted={dup_deleted}",
            )

            # Reload persistence for local pop-up templates
            pg.reload(wait_until="networkidle")
            pg.wait_for_timeout(450)
            pop_persisted = pg.evaluate("window.DesktopPopups.getLocalPopups().some(p => p.title === 'Flightline Lightning Stand-Down')")
            check("ARC-272: Local pop-up templates persist across page reload", pop_persisted)

            # Attach pop-up in composer, verify in send confirmation, send, pop-up appears on screen + stored on alert
            pg.click('.nav-item[data-view="composer"]')
            pg.wait_for_timeout(300)
            attach_id = pg.evaluate("window.DesktopPopups.getLocalPopups().find(p => p.title === 'Flightline Lightning Stand-Down')?.id")
            pg.select_option("#comp-popup-sel", attach_id)
            pg.wait_for_timeout(150)
            # Ensure SSgt Jones (u3) is selected in composer Individual Recipients
            pg.click("#btn-comp-ind-toggle")
            pg.wait_for_timeout(150)
            if not pg.evaluate("state.composerIndividuals.has('u3')"):
                pg.click('#comp-ind-list button[data-ind-opt="u3"]')
                pg.wait_for_timeout(150)
            pg.screenshot(path=os.path.join(OUT_DIR, "composer-arc265-arc272.png"), full_page=False)
            pg.check("#comp-verify-chk")
            if pg.locator("#comp-voice-verify-chk").is_visible():
                pg.check("#comp-voice-verify-chk")
            pg.click("#comp-send-btn")
            pg.wait_for_timeout(300)
            conf_check = pg.evaluate("""() => ({
              popupShown: !document.getElementById('send-conf-popup-row').classList.contains('hidden'),
              popupText: document.getElementById('send-conf-popup-preview').innerText,
              indShown: !document.getElementById('send-conf-individuals-row').classList.contains('hidden'),
              indText: document.getElementById('send-conf-individuals').textContent
            })""")
            pg.click("#send-conf-go-btn")
            pg.wait_for_timeout(400)
            after_send = pg.evaluate("""() => ({
              overlayVis: !document.getElementById('desktop-popup-overlay-layer').classList.contains('hidden'),
              overlayCards: document.querySelectorAll('#desktop-popup-overlay-layer .dpop-card').length,
              storedPopup: state.activeAlerts[0]?.desktopPopup || null,
              storedInds: state.activeAlerts[0]?.individuals || []
            })""")
            check(
                "ARC-272 + ARC-265: Composer attached pop-up & individuals shown in confirmation, pop-up displays on send & stored on alert",
                conf_check["popupShown"]
                and "Flightline Lightning Stand-Down" in conf_check["popupText"]
                and conf_check["indShown"]
                and "SSgt Jones" in conf_check["indText"]
                and after_send["overlayVis"]
                and after_send["overlayCards"] >= 1
                and after_send["storedPopup"] is not None
                and after_send["storedPopup"]["title"] == "Flightline Lightning Stand-Down"
                and len(after_send["storedInds"]) >= 1,
                json.dumps({"conf": conf_check["indText"], "storedPopup": after_send["storedPopup"]}),
            )

            # Check 0px overflow on all touched views at 1366x768
            ov_1366 = {}
            for vw in ["home", "composer", "templates", "scenarios", "popups", "drafts", "history"]:
                pg.evaluate(f"switchView('{vw}')")
                pg.wait_for_timeout(150)
                ov_1366[vw] = overflow_px(pg)
            check(
                "Layout: 0px horizontal overflow across all touched views at 1366x768",
                all(v <= 0 for v in ov_1366.values()),
                json.dumps(ov_1366),
            )
            check("Runtime: 0 console/page errors at 1366x768", len(errs) == 0, str(errs[:3]))
            ctx.close()

            # ------------------------------------------------------------------
            # 5. Responsive checks at 1024x768 and 390x844
            # ------------------------------------------------------------------
            ctx1024, pg1024, errs1024 = new_page(browser, 1024, 768)
            an_1024 = pg1024.evaluate("""() => {
              const home = document.getElementById('view-home');
              const t1 = document.getElementById('home-tier-issues');
              return {
                containerW: home ? Math.round(home.getBoundingClientRect().width) : 0,
                cardW: t1 ? Math.round(t1.getBoundingClientRect().width) : 0
              };
            }""")
            check(
                "ARC-268/ARC-277: Command Home Tier 1 spans full width at 1024x768",
                an_1024["containerW"] > 0 and abs(an_1024["cardW"] - an_1024["containerW"]) <= 4,
                f"cardW={an_1024['cardW']}px containerW={an_1024['containerW']}px",
            )
            pg1024.screenshot(path=os.path.join(OUT_DIR, "home-action-needed-1024.png"), full_page=False)
            ov_1024 = {}
            for vw in ["home", "composer", "templates", "scenarios", "popups", "drafts", "history"]:
                pg1024.evaluate(f"switchView('{vw}')")
                pg1024.wait_for_timeout(150)
                ov_1024[vw] = overflow_px(pg1024)
            check(
                "Layout: 0px horizontal overflow across all touched views at 1024x768",
                all(v <= 0 for v in ov_1024.values()) and len(errs1024) == 0,
                f"ov={ov_1024} errs={errs1024[:2]}",
            )
            ctx1024.close()

            ctx390, pg390, errs390 = new_page(browser, 390, 844, mobile=True)
            an_390 = pg390.evaluate("""() => {
              const t1 = document.getElementById('home-tier-issues');
              return { cardW: t1 ? Math.round(t1.getBoundingClientRect().width) : 0, vw: window.innerWidth };
            }""")
            check(
                "ARC-268/ARC-277: Command Home Tier 1 width <= viewport at 390x844",
                0 < an_390["cardW"] <= an_390["vw"],
                f"cardW={an_390['cardW']}px vw={an_390['vw']}px",
            )
            pg390.screenshot(path=os.path.join(OUT_DIR, "home-action-needed-390.png"), full_page=False)
            ov_390 = {}
            for vw in ["home", "composer", "templates", "scenarios", "popups", "drafts", "history"]:
                pg390.evaluate(f"switchView('{vw}')")
                pg390.wait_for_timeout(150)
                ov_390[vw] = overflow_px(pg390)
            check(
                "Layout: 0px horizontal overflow across all touched views at 390x844",
                all(v <= 0 for v in ov_390.values()) and len(errs390) == 0,
                f"ov={ov_390} errs={errs390[:2]}",
            )
            ctx390.close()
        finally:
            browser.close()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\nSUMMARY: {passed}/{total} passed")
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
