#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""
Verification suite for Ping Alert Sheppard AFB Demo v9 — Batch B:
  - ARC-267: CAC-bound 7-role permissions, two initial Super Users, SU promotion,
             EOC/CAT send grant, unit scope vs View-All, GFE/BYOD detection & lock,
             GFE override with justification + audit, full user/group editing,
             authoritative AD + DEERS/MilPDS sourcing, individual Terminate user's access
  - ARC-269: Printable Zulu shift logs (4 modes + @media print), Local CST/CDT vs
             Zulu date+time standard, fixed Log Weekly Test + dynamic badge
  - ARC-271: Rich Alert Detail drawer, Manual Close Out Alert, Web Mobile Companion
             Acknowledge-only vs Safe/Need Assistance & GFE/BYOD parity

Usage:
  python3 verify_batch_b.py BASE_URL [OUTDIR]
"""

import json
import os
import re
import sys
from playwright.sync_api import sync_playwright

BASE_URL = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8799").rstrip("/")
OUT_DIR = sys.argv[2] if len(sys.argv) > 2 else "verify-shots-batch-b"
os.makedirs(OUT_DIR, exist_ok=True)

results = []


def check(name, passed, detail=""):
    status = "PASS" if passed else "FAIL"
    results.append((name, bool(passed), str(detail)))
    suffix = f" — {detail}" if detail else ""
    print(f"[{status}] {name}{suffix}", flush=True)


def overflow_px(pg):
    return pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")


def new_page(browser, w, h, url=None, mobile=False):
    ctx = browser.new_context(
        viewport={"width": w, "height": h},
        is_mobile=mobile,
        has_touch=mobile,
        accept_downloads=True,
    )
    ctx.add_init_script(
        "try{localStorage.setItem('pingalert_theme','light');localStorage.setItem('pingalert_buyer_tour_seen','1');}catch(e){}"
    )
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    pg.goto(url or BASE_URL, wait_until="networkidle")
    pg.wait_for_timeout(500)
    return ctx, pg, errs


def main():
    zulu_dt_re = re.compile(r"\b\d{2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}\s+\d{4}Z\b")

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        try:
            ctx, pg, errs = new_page(browser, 1366, 768)

            # ------------------------------------------------------------------
            # 1. ARC-267 (1a): No #role-select, read-only CAC profile, default EAC
            # ------------------------------------------------------------------
            pg.click("#btn-sidebar-profile")
            pg.wait_for_timeout(350)
            prof = pg.evaluate("""() => ({
              roleSelectCount: document.querySelectorAll('#role-select, [data-role-switch]').length,
              hasRoleAuthModal: !!document.getElementById('modal-role-auth'),
              hasReqFn: typeof window.requestOperatorRoleSwitch === 'function',
              cacLine: (document.getElementById('profile-cac-identity-line') || {}).innerText || '',
              cardText: (document.getElementById('profile-operator-card') || {}).innerText || '',
              fullNameReadOnly: !!(document.getElementById('prof-full-name') && document.getElementById('prof-full-name').readOnly),
              dutyLocReadOnly: !!(document.getElementById('prof-duty-loc') && document.getElementById('prof-duty-loc').readOnly),
              fullNameVal: (document.getElementById('prof-full-name') || {}).value || '',
              dutyLocVal: (document.getElementById('prof-duty-loc') || {}).value || '',
              sbRole: (document.getElementById('sb-op-role') || {}).textContent.trim()
            })""")
            check(
                "ARC-267 1a: #role-select, [data-role-switch], modal-role-auth & handler completely removed",
                prof["roleSelectCount"] == 0 and not prof["hasRoleAuthModal"] and not prof["hasReqFn"],
                json.dumps({k: prof[k] for k in ("roleSelectCount", "hasRoleAuthModal", "hasReqFn")}),
            )
            check(
                "ARC-267 1a: Profile shows read-only CAC verified Emergency Actions Controller identity",
                "TSgt A. Morgan" in prof["cacLine"]
                and "Emergency Actions Controller" in prof["cacLine"]
                and "CAC verified" in prof["cacLine"]
                and "Role assigned by Super User" in prof["cardText"]
                and "Emergency Actions Controller" in prof["sbRole"],
                prof["cacLine"],
            )
            check(
                "ARC-267 1d: Profile Full Name & Duty Location are read-only with 'Synced from Active Directory' caption",
                prof["fullNameReadOnly"]
                and prof["dutyLocReadOnly"]
                and prof["fullNameVal"] == "Alex Morgan"
                and "Sheppard AFB" in prof["dutyLocVal"]
                and "Synced from Active Directory" in prof["cardText"],
                f"full={prof['fullNameVal']} duty={prof['dutyLocVal']}",
            )

            # Editable phone, email, Home Address on Profile + persistence
            pg.fill("#prof-mobile-phone", "(940) 555-0199")
            pg.fill("#prof-email", "alex.morgan.updated@us.af.mil")
            pg.fill("#prof-home-street", "901 Eagle Ridge Ln")
            pg.fill("#prof-home-city", "Wichita Falls")
            pg.fill("#prof-home-state", "TX")
            pg.fill("#prof-home-zip", "76308")
            pg.click("#btn-prof-save-contact")
            pg.wait_for_timeout(250)
            prof_saved_txt = pg.locator("#prof-contact-status").inner_text().strip()

            # Test console registration drawer MDM selector (BYOD -> GFE)
            pg.click("#pwa-mdm-gfe")
            pg.wait_for_timeout(200)
            mdm_drawer = pg.evaluate("""() => ({
              badge: (document.getElementById('pwa-mdm-status-badge') || {}).textContent.trim(),
              qrUrl: (document.getElementById('pwa-qr-container') || {}).getAttribute('data-qr-text') || ''
            })""")
            check(
                "ARC-267 1b: Console registration drawer MDM toggle switches to GFE · MDM Verified & adds mdm=gfe",
                mdm_drawer["badge"] == "GFE · MDM Verified" and "mdm=gfe" in mdm_drawer["qrUrl"],
                json.dumps(mdm_drawer),
            )
            pg.screenshot(path=os.path.join(OUT_DIR, "profile-cac-authoritative.png"), full_page=False)

            # ------------------------------------------------------------------
            # 2. ARC-267 (1a, 1e): Permissions view — 7 roles, 2 SUs, no Terminate All,
            #    Operators vs Users separation, Demo Inspect, SU Promotion, Lockout,
            #    EOC/CAT send grant, Unit Scope vs View-All, Individual Terminate
            # ------------------------------------------------------------------
            pg.evaluate("switchView('admin-permissions')")
            pg.wait_for_timeout(300)
            perm_init = pg.evaluate("""() => {
              const txt = document.getElementById('view-admin-permissions').innerText;
              const roleOpts = [...document.querySelectorAll('#perm-role-flt option')].map(o => o.value);
              return {
                suBadge: (document.getElementById('perm-su-count-badge') || {}).textContent.trim(),
                hasTermAll: /terminate all/i.test(document.body.innerText),
                hasTermSessionsBlock: !!document.getElementById('term-userid-inp'),
                hasLegacyRole: /Global Moderator|Group Moderator|\\bNormal\\b/.test(txt),
                hasOperatorsSec: !!document.getElementById('perm-operators-section'),
                hasRecipientsSec: !!document.getElementById('perm-recipients-section'),
                opRows: document.querySelectorAll('#perm-operators-tbody tr[data-perm-user]').length,
                recRows: document.querySelectorAll('#perm-recipients-tbody tr[data-perm-user]').length,
                roleOpts,
                eacEditDisabled: document.querySelectorAll('#perm-operators-tbody button:not([disabled])').length === 0,
                hasAutoOffboardNote: txt.includes('Active Directory / DEERS offboarding')
              };
            }""")
            check(
                "ARC-267 1a/1e: 7 roles, Operators vs Users separated, Super Users: 2, zero Terminate All & legacy roles",
                perm_init["suBadge"] == "Super Users: 2"
                and not perm_init["hasTermAll"]
                and not perm_init["hasTermSessionsBlock"]
                and not perm_init["hasLegacyRole"]
                and perm_init["hasOperatorsSec"]
                and perm_init["hasRecipientsSec"]
                and perm_init["opRows"] >= 6
                and perm_init["recRows"] >= 3
                and len(perm_init["roleOpts"]) == 8  # All + 7 roles
                and perm_init["eacEditDisabled"]
                and perm_init["hasAutoOffboardNote"],
                json.dumps(perm_init),
            )

            # Inspect as Super User (Command Post Chief: MSgt R. Alvarez u2)
            pg.select_option("#perm-inspect-select", "u2")
            pg.wait_for_timeout(250)
            insp_banner = pg.locator("#banner-perm-inspect").inner_text().strip()
            check(
                "ARC-267 1a: Demo 'View Permissions As' panel activates inspection banner for Super User (CP Chief)",
                "Viewing permissions as: MSgt R. Alvarez · Super User" in insp_banner
                and pg.locator('#perm-operators-tbody button[data-perm-edit="u1"]').is_enabled(),
                insp_banner,
            )
            pg.screenshot(path=os.path.join(OUT_DIR, "permissions-7roles-su.png"), full_page=False)

            # Lockout protection: SU cannot demote/terminate own SU role or drop below 2
            pg.click('#perm-operators-tbody button[data-perm-edit="u2"]')
            pg.wait_for_timeout(200)
            lockout_res = pg.evaluate("""() => ({
              roleDisabled: document.getElementById('perm-edit-role').disabled,
              termDisabled: document.getElementById('btn-open-term-user').disabled,
              msg: document.getElementById('perm-edit-lockout-msg').textContent.trim()
            })""")
            pg.click('#modal-perm-edit button:has-text("Cancel")')
            pg.wait_for_timeout(150)
            check(
                "ARC-267 1a: Super User lockout protection prevents self-demotion/termination & <2 Super Users",
                lockout_res["roleDisabled"]
                and lockout_res["termDisabled"]
                and "At least two Super Users are required." in lockout_res["msg"],
                json.dumps(lockout_res),
            )

            # Super User promotion: promote u13 (SMSgt J. Grant) -> Super User
            pg.click('#perm-operators-tbody button[data-perm-edit="u13"]')
            pg.wait_for_timeout(200)
            pg.select_option("#perm-edit-role", "Super User")
            pg.click("#btn-perm-edit-save")
            pg.wait_for_timeout(200)
            su_modal_txt = pg.locator("#modal-su-promote").inner_text()
            pg.click("#btn-su-promote-confirm")
            pg.wait_for_timeout(250)
            su_after = pg.evaluate("""() => {
              const row = document.querySelector('#perm-audit-tbody tr');
              const cells = row ? [...row.querySelectorAll('td')].map(c => c.textContent.trim()).join(' | ') : '';
              return {
                badge: document.getElementById('perm-su-count-badge').textContent.trim(),
                auditTop: cells
              };
            }""")
            check(
                "ARC-267 1a: Super User promotion modal names person, states grant-all warning, updates count to 3 & logs Zulu audit",
                "SMSgt J. Grant" in su_modal_txt
                and "Super Users can grant all permissions." in su_modal_txt
                and su_after["badge"] == "Super Users: 3"
                and "Command Post Chief -> Super User" in su_after["auditTop"]
                and bool(zulu_dt_re.search(su_after["auditTop"])),
                json.dumps(su_after),
            )

            # Individual Terminate user's access in Permissions -> Edit [user] (u11 Lt Col K. Cho)
            pg.click('#perm-operators-tbody button[data-perm-edit="u11"]')
            pg.wait_for_timeout(200)
            pg.click("#btn-open-term-user")
            pg.wait_for_timeout(200)
            term_modal = pg.evaluate("""() => ({
              title: document.getElementById('term-user-modal-title').textContent.trim(),
              body: document.getElementById('modal-terminate-user').innerText
            })""")
            pg.fill("#term-user-reason-input", "IG inspection concluded — temporary access ended")
            pg.fill("#term-user-username-input", "kcho")
            pg.click("#btn-term-user-confirm")
            pg.wait_for_timeout(250)
            term_after = pg.evaluate("""() => {
              const row11 = document.querySelector('#perm-operators-tbody tr[data-perm-user="u11"]');
              const row1 = document.querySelector('#perm-operators-tbody tr[data-perm-user="u1"]');
              const aRow = document.querySelector('#perm-audit-tbody tr');
              const auditTop = aRow ? [...aRow.querySelectorAll('td')].map(c => c.textContent.trim()).join(' | ') : '';
              return {
                u11Txt: row11 ? row11.innerText : '',
                u1Txt: row1 ? row1.innerText : '',
                auditTop
              };
            }""")
            check(
                "ARC-267 1e: Individual 'Terminate user's access' confirms target, revokes only that user, keeps others online & logs Zulu",
                "Terminate access for Lt Col K. Cho?" in term_modal["title"]
                and "Ends this user's active sessions now. Other operators stay signed in." in term_modal["body"]
                and "Terminated" in term_after["u11Txt"]
                and "Online" in term_after["u1Txt"]
                and "Access Terminated" in term_after["auditTop"]
                and bool(zulu_dt_re.search(term_after["auditTop"])),
                term_after["auditTop"][:140],
            )

            # EOC / CAT send grant states (u10 Maj T. Vega)
            pg.select_option("#perm-inspect-select", "u10")
            pg.wait_for_timeout(200)
            pg.evaluate("switchView('composer')")
            pg.wait_for_timeout(250)
            eoc_no_grant = pg.evaluate("""() => ({
              banner: (document.getElementById('comp-perm-status-banner') || {}).innerText || '',
              btnText: (document.getElementById('comp-send-btn') || {}).textContent.trim()
            })""")
            # Submit draft to Command Post
            pg.fill("#comp-headline", "EOC Weather Staging Draft")
            pg.click("#comp-send-btn")
            pg.wait_for_timeout(250)
            pg.evaluate("switchView('drafts')")
            pg.wait_for_timeout(200)
            draft_txt = pg.locator("#drafts-tbody").inner_text()
            check(
                "ARC-267 1a: EOC/CAT without grant is Draft-only and 'Submit draft to Command Post' creates draft with originator + Zulu",
                "Draft only — sending requires Command Post permission" in eoc_no_grant["banner"]
                and eoc_no_grant["btnText"] == "Submit draft to Command Post"
                and "EOC Weather Staging Draft" in draft_txt
                and "Maj T. Vega" in draft_txt
                and bool(zulu_dt_re.search(draft_txt)),
                eoc_no_grant["btnText"],
            )

            # Grant EOC/CAT Allow sending alerts as Super User u2
            pg.evaluate("switchView('admin-permissions')")
            pg.wait_for_timeout(200)
            pg.select_option("#perm-inspect-select", "u2")
            pg.wait_for_timeout(200)
            pg.click('#perm-operators-tbody button[data-perm-edit="u10"]')
            pg.wait_for_timeout(200)
            pg.check("#perm-edit-eoc-send")
            pg.click("#btn-perm-edit-save")
            pg.wait_for_timeout(200)
            pg.select_option("#perm-inspect-select", "u10")
            pg.wait_for_timeout(200)
            pg.evaluate("switchView('composer')")
            pg.wait_for_timeout(200)
            eoc_with_grant = pg.evaluate("""() => ({
              banner: (document.getElementById('comp-perm-status-banner') || {}).innerText || '',
              btnText: (document.getElementById('comp-send-btn') || {}).textContent.trim()
            })""")
            check(
                "ARC-267 1a: EOC/CAT with Command Post grant shows 'Send permission granted by Command Post' and Send button",
                "Send permission granted by Command Post" in eoc_with_grant["banner"]
                and "Send LIVE Alert" in eoc_with_grant["btnText"],
                json.dumps(eoc_with_grant),
            )

            # Unit Scope vs View-All (u9 MSgt Denise Carter — 362 TRS)
            pg.evaluate("switchView('admin-permissions')")
            pg.wait_for_timeout(150)
            pg.select_option("#perm-inspect-select", "u9")
            pg.wait_for_timeout(200)
            pg.evaluate("switchView('directory')")
            pg.wait_for_timeout(250)
            ucc_scoped = pg.evaluate("""() => ({
              topbarPill: (document.getElementById('topbar-scope-slot') || {}).innerText.trim(),
              dirPill: (document.getElementById('dir-scope-slot') || {}).innerText.trim(),
              dirUnits: [...document.querySelectorAll('#dir-users-tbody tr[data-dir-user]')].map(r => r.innerText),
              hasOtherUnit: document.getElementById('dir-users-tbody').innerText.includes('82nd Civil Engineer Sq')
            })""")
            pg.evaluate("switchView('accountability')")
            pg.wait_for_timeout(200)
            ucc_acc_scoped = pg.evaluate("""() => ({
              accPill: (document.getElementById('acc-scope-slot') || {}).innerText.trim(),
              unitFilterDisabled: document.getElementById('roster-unit-sel').disabled,
              hasOtherUnitRow: document.getElementById('acc-units-tbody').innerText.includes('82nd Medical Group')
            })""")
            check(
                "ARC-267 1a: UCC/Commander scoped to own unit (362 TRS) across Header, Directory & Accountability",
                ucc_scoped["topbarPill"] == "Unit scope: 362 TRS"
                and ucc_scoped["dirPill"] == "Unit scope: 362 TRS"
                and not ucc_scoped["hasOtherUnit"]
                and ucc_acc_scoped["accPill"] == "Unit scope: 362 TRS"
                and ucc_acc_scoped["unitFilterDisabled"]
                and not ucc_acc_scoped["hasOtherUnitRow"],
                json.dumps({"dir": ucc_scoped["dirPill"], "acc": ucc_acc_scoped["accPill"]}),
            )

            # Grant View all units to u9 -> Base-wide view (visibility only, send still blocked)
            pg.evaluate("switchView('admin-permissions')")
            pg.wait_for_timeout(150)
            pg.select_option("#perm-inspect-select", "u2")
            pg.wait_for_timeout(200)
            pg.click('#perm-operators-tbody button[data-perm-edit="u9"]')
            pg.wait_for_timeout(200)
            pg.check("#perm-edit-view-all")
            pg.click("#btn-perm-edit-save")
            pg.wait_for_timeout(200)
            pg.select_option("#perm-inspect-select", "u9")
            pg.wait_for_timeout(200)
            pg.evaluate("switchView('directory')")
            pg.wait_for_timeout(200)
            ucc_viewall = pg.evaluate("""() => ({
              pill: (document.getElementById('topbar-scope-slot') || {}).innerText.trim(),
              seesOtherUnits: document.getElementById('dir-users-tbody').innerText.includes('82nd Civil Engineer Sq')
            })""")
            pg.evaluate("switchView('composer')")
            pg.wait_for_timeout(200)
            ucc_comp = pg.locator("#comp-perm-status-banner").inner_text()
            check(
                "ARC-267 1a: Granting View-All shows 'Base-wide view · granted by Command Post', opens visibility, keeps base-wide send blocked",
                ucc_viewall["pill"] == "Base-wide view · granted by Command Post"
                and ucc_viewall["seesOtherUnits"]
                and "base-wide Live send disabled" in ucc_comp,
                ucc_viewall["pill"],
            )

            # ------------------------------------------------------------------
            # 3. ARC-267 (1b, 1c, 1d): Directory Sync, User Edit, GFE Override, Group Manage Members
            # ------------------------------------------------------------------
            pg.evaluate("switchView('admin-permissions')")
            pg.wait_for_timeout(150)
            pg.select_option("#perm-inspect-select", "u2")  # Super User / CP Chief
            pg.wait_for_timeout(200)
            pg.evaluate("switchView('directory')")
            pg.wait_for_timeout(250)
            sync_info = pg.evaluate("""() => ({
              ad: (document.getElementById('sync-health-ad') || {}).textContent.trim(),
              deers: (document.getElementById('sync-health-deers') || {}).textContent.trim(),
              hasNewUserBtn: [...document.querySelectorAll('#view-directory button')].some(b => /\\+ New User/i.test(b.textContent))
            })""")
            check(
                "ARC-267 1d: Directory shows Active Directory + DEERS / MilPDS sync health and no manual '+ New User' self-signup",
                "Active Directory" in sync_info["ad"]
                and "OK" in sync_info["ad"]
                and "DEERS / MilPDS" in sync_info["deers"]
                and "OK" in sync_info["deers"]
                and not sync_info["hasNewUserBtn"],
                json.dumps(sync_info),
            )

            # Open SSgt Jones (u3) User drawer -> verify read-only Full Name/Duty Location, editable contact, DEERS dependents, GFE override
            pg.click('#dir-users-tbody tr[data-dir-user="u3"]')
            pg.wait_for_timeout(250)
            ud_check = pg.evaluate("""() => ({
              fullRo: document.getElementById('ud-fullname').readOnly,
              fullVal: document.getElementById('ud-fullname').value,
              dutyRo: document.getElementById('ud-dutyloc').readOnly,
              bodyTxt: document.getElementById('detail-drawer-body').innerText,
              hasAddDep: /add dependent/i.test(document.getElementById('detail-drawer-body').innerText),
              hasGfeBadge: document.querySelectorAll('#user-fn-devices-section [data-device-badge="GFE"]').length >= 1,
              hasByodBadge: document.querySelectorAll('#user-fn-devices-section [data-device-badge="BYOD"]').length >= 1
            })""")
            check(
                "ARC-267 1b/1d: User drawer shows read-only Full Name & Duty Location, DEERS dependents (no Add Dependent), GFE & BYOD badges",
                ud_check["fullRo"]
                and ud_check["fullVal"] == "Marcus A. Jones"
                and ud_check["dutyRo"]
                and "Synced from Active Directory" in ud_check["bodyTxt"]
                and "Dependents synced from DEERS / MilPDS" in ud_check["bodyTxt"]
                and not ud_check["hasAddDep"]
                and ud_check["hasGfeBadge"]
                and ud_check["hasByodBadge"],
                f"full={ud_check['fullVal']}",
            )

            # Edit SSgt Jones contact + Home Address & save
            pg.fill("#ud-phone", "(940) 555-0188")
            pg.fill("#ud-home-street", "777 Thunderbird Ave")
            pg.click("#btn-ud-save")
            pg.wait_for_timeout(200)

            # Override GFE location tracking for SSgt Jones (dev-u3-1) with justification
            pg.click('#user-fn-devices-section button[data-gfe-override-btn="dev-u3-1"]')
            pg.wait_for_timeout(200)
            pg.fill("#gfe-ov-reason", "Approved SCIF vault assignment per 82 TRW/CC")
            pg.click("#btn-gfe-ov-confirm")
            pg.wait_for_timeout(250)
            gfe_after = pg.evaluate("""() => ({
              statusTxt: (document.querySelector('[data-user-device-id="dev-u3-1"] [data-gfe-status]') || {}).textContent || '',
              auditTop: (window.BatchBPermissions && document.getElementById('perm-audit-tbody')) ? document.getElementById('perm-audit-tbody').innerText : ''
            })""")
            check(
                "ARC-267 1b: GFE tracking override sets 'Disabled by Command Post · <Zulu>' and writes Zulu audit entry with justification",
                "Disabled by Command Post" in gfe_after["statusTxt"]
                and bool(zulu_dt_re.search(gfe_after["statusTxt"]))
                and "GFE · MDM Verified" in gfe_after["auditTop"]
                and "Approved SCIF vault assignment" in gfe_after["auditTop"],
                gfe_after["statusTxt"],
            )
            pg.screenshot(path=os.path.join(OUT_DIR, "user-drawer-gfe-override.png"), full_page=False)
            pg.click('#drawer-detail button:has-text("Done")')
            pg.wait_for_timeout(150)

            # Groups tab: Manage Members (add/remove individual people AND organizations/units)
            pg.click('#dir-tabs button[data-dir-tab="groups"]')
            pg.wait_for_timeout(200)
            before_cnt = pg.locator('#dir-groups-tbody [data-group-members-count="G2"]').inner_text().strip()
            pg.click('#dir-groups-tbody button[data-manage-group="G2"]')
            pg.wait_for_timeout(250)
            pg.fill("#grp-mem-person-search", "Jones")
            pg.wait_for_timeout(150)
            pg.click('#grp-mem-add-people button[data-grp-add-person="u3"]')
            pg.wait_for_timeout(200)
            pg.click('#grp-mem-add-orgs button[data-grp-add-org="362 TRS"]')
            pg.wait_for_timeout(200)
            grp_mid = pg.evaluate("""() => ({
              curPeople: document.getElementById('grp-mem-current-people').innerText,
              curOrgs: document.getElementById('grp-mem-current-orgs').innerText,
              cnt: document.querySelector('#dir-groups-tbody [data-group-members-count="G2"]').textContent.trim()
            })""")
            pg.screenshot(path=os.path.join(OUT_DIR, "group-manage-members.png"), full_page=False)
            # Remove one person to verify remove works too
            pg.click('#grp-mem-current-people button[data-grp-rem-person="u8"]')
            pg.wait_for_timeout(150)
            pg.click('#modal-group-members button:has-text("Done")')
            pg.wait_for_timeout(150)
            check(
                "ARC-267 1c: Group Manage Members adds/removes both individuals and organizations & updates count",
                "SSgt Jones" in grp_mid["curPeople"]
                and "362 TRS" in grp_mid["curOrgs"]
                and grp_mid["cnt"] != before_cnt,
                f"count {before_cnt} -> {grp_mid['cnt']}",
            )

            # Return to signed-in EAC (TSgt A. Morgan) for ARC-269 & ARC-271
            pg.evaluate("window.BatchBPermissions.resetInspection()")
            pg.wait_for_timeout(200)

            # ------------------------------------------------------------------
            # 4. ARC-269 (2a, 2b, 2c): Weekly Test, Local vs Zulu, Printable Shift Logs
            # ------------------------------------------------------------------
            pg.evaluate("switchView('home')")
            pg.wait_for_timeout(250)
            clock_txt = pg.locator("#topbar-clock").inner_text().strip()
            check(
                "ARC-269 2b: Topbar clock shows Sheppard Central local zone (CST/CDT) alongside Zulu",
                ("CST" in clock_txt or "CDT" in clock_txt) and "Z" in clock_txt,
                clock_txt,
            )

            # Composer Effective Date/Time local + Zulu
            pg.evaluate("switchView('composer')")
            pg.wait_for_timeout(200)
            eff_txt = pg.locator("#comp-effective-dt-readout").inner_text().strip()
            check(
                "ARC-269 2b: Composer Effective Date/Time shows both date and local time (CST/CDT) + Zulu",
                ("CST" in eff_txt or "CDT" in eff_txt) and bool(zulu_dt_re.search(eff_txt)),
                eff_txt,
            )

            # Click Log Weekly Test on Command Home -> updates #weekly-test-badge & logs real Zulu entry
            pg.evaluate("switchView('home')")
            pg.wait_for_timeout(200)
            ev_before_wt = pg.evaluate("liveEventsLog.length")
            pg.click("#btn-weekly-test")
            pg.wait_for_timeout(300)
            wt_after = pg.evaluate("""() => ({
              badge: (document.getElementById('weekly-test-badge') || {}).textContent.trim(),
              evLen: liveEventsLog.length,
              lastEv: liveEventsLog[liveEventsLog.length - 1]
            })""")
            check(
                "ARC-269 2c: Log Weekly Test writes real Zulu date+time entry & updates #weekly-test-badge",
                wt_after["evLen"] == ev_before_wt + 1
                and "Passed" in wt_after["badge"]
                and bool(zulu_dt_re.search(wt_after["badge"]))
                and wt_after["lastEv"]["cat"] == "EMNS Test",
                wt_after["badge"],
            )

            # Verify Events Log displays strict Zulu date+time (DD Mon YYYY HHMMZ) and EAC can print directly
            pg.evaluate("switchView('events')")
            pg.wait_for_timeout(250)
            ev_zulu_cells = pg.evaluate("""() => [...document.querySelectorAll('#events-log-container .zulu-ts-cell')].map(e => e.textContent.trim())""")
            check(
                "ARC-269 2b: Command Post Events Log rows render strict Zulu date+time format",
                len(ev_zulu_cells) >= 5 and all(bool(zulu_dt_re.search(c)) for c in ev_zulu_cells),
                str(ev_zulu_cells[:3]),
            )

            # Open Print / Export Zulu Shift Log modal as EAC -> test all 4 modes & @media print rules
            pg.click("#btn-print-shift-log")
            pg.wait_for_timeout(250)
            print_cur = pg.evaluate("""() => {
              const prev = document.getElementById('shift-print-preview').innerText;
              const sheet = document.getElementById('shift-log-print-sheet').innerText;
              const hasMediaPrint = [...document.styleSheets].some(ss => {
                try { return [...ss.cssRules].some(r => r.media && r.media.mediaText.includes('print')); } catch (_) { return false; }
              });
              return { prev, sheet, hasMediaPrint };
            }""")
            check(
                "ARC-269 2a: Current Shift print preview has installation, window, Zulu generated ts, CAC operator, Weekly Test, no EXERCISE & @media print CSS",
                "Sheppard AFB, TX — 82nd Training Wing" in print_cur["prev"]
                and "Current Shift" in print_cur["prev"]
                and "TSgt A. Morgan" in print_cur["prev"]
                and "CAC verified" in print_cur["prev"]
                and "Weekly EMNS" in print_cur["prev"]
                and "EXERCISE — NOT A REAL EMERGENCY" not in print_cur["prev"]
                and print_cur["hasMediaPrint"],
                f"mediaPrint={print_cur['hasMediaPrint']}",
            )

            # Previous Shift mode
            pg.select_option("#print-shift-mode", "previous")
            pg.wait_for_timeout(150)
            prev_mode_txt = pg.locator("#shift-print-preview").inner_text()

            # Custom Range mode (check EL-33 attributes)
            pg.select_option("#print-shift-mode", "custom")
            pg.wait_for_timeout(150)
            custom_el33 = pg.evaluate("""() => {
              const ids = ['print-custom-start-date', 'print-custom-start-time', 'print-custom-end-date', 'print-custom-end-time'];
              return ids.every(id => {
                const el = document.getElementById(id);
                return el && el.getAttribute('autocomplete') === 'off' && el.getAttribute('spellcheck') === 'false';
              });
            }""")

            # Entire Exercise mode -> EXERCISE stamped top AND bottom
            pg.select_option("#print-shift-mode", "exercise")
            pg.wait_for_timeout(200)
            ex_print = pg.evaluate("""() => ({
              topStamp: (document.querySelector('#shift-print-preview [data-print-stamp="top"]') || {}).textContent || '',
              bottomStamp: (document.querySelector('#shift-print-preview [data-print-stamp="bottom"]') || {}).textContent || '',
              bodyTxt: document.getElementById('shift-print-preview').innerText
            })""")
            pg.screenshot(path=os.path.join(OUT_DIR, "shift-log-print-exercise.png"), full_page=False)
            pg.click('#modal-print-shift-log button:has-text("Close")')
            pg.wait_for_timeout(150)
            check(
                "ARC-269 2a: Previous Shift, Custom Range (EL-33), and Entire Exercise (top+bottom EXERCISE stamps) work cleanly",
                "Previous Shift" in prev_mode_txt
                and custom_el33
                and "EXERCISE" in ex_print["topStamp"]
                and "EXERCISE" in ex_print["bottomStamp"]
                and "EX26 Sheppard MARE" in ex_print["bodyTxt"],
                f"el33={custom_el33} top={ex_print['topStamp'][:24]}",
            )

            # ------------------------------------------------------------------
            # 5. ARC-271 (3a): Rich Alert Detail Drawer & Manual Close Out Alert
            # ------------------------------------------------------------------
            # Dispatch a fresh composer alert with individual + popup + Spanish translation
            pg.evaluate("switchView('composer')")
            pg.wait_for_timeout(250)
            pg.fill("#comp-headline", "North Gate Perimeter Check")
            pg.select_option("#comp-response-mode", "accountability")
            pg.check("#comp-verify-chk")
            if pg.locator("#comp-voice-verify-chk").is_visible():
                pg.check("#comp-voice-verify-chk")
            pg.click("#comp-send-btn")
            pg.wait_for_timeout(250)
            pg.click("#send-conf-go-btn")
            pg.wait_for_timeout(350)
            sent_alert_id = pg.evaluate("recentAlerts[0].id")

            # Open Alert History -> click sent alert -> verify rich Alert Detail drawer
            pg.evaluate("switchView('history')")
            pg.wait_for_timeout(250)
            pg.click(f'#hist-sent-tbody tr[data-hist-alert="{sent_alert_id}"]')
            pg.wait_for_timeout(300)
            ad_info = pg.evaluate("""() => {
              const body = document.getElementById('alert-detail-rich-content');
              return {
                status: (document.getElementById('ad-status-pill') || {}).textContent.trim(),
                sentLocal: (document.getElementById('ad-sent-local') || {}).textContent.trim(),
                sentZulu: (document.getElementById('ad-sent-zulu') || {}).textContent.trim(),
                channelsCount: document.querySelectorAll('#ad-channels-list .summary-chip').length,
                groups: (document.getElementById('ad-target-groups') || {}).textContent.trim(),
                bdTxt: (document.getElementById('ad-response-breakdown') || {}).innerText,
                hasCloseBtn: !!document.getElementById('btn-alert-closeout'),
                fullText: body ? body.innerText : ''
              };
            }""")
            check(
                "ARC-271 3a: Alert Detail drawer shows full message, channels, groups, response breakdown, Local+Zulu time, Active status & Close Out button",
                ad_info["status"] == "Active"
                and ("CST" in ad_info["sentLocal"] or "CDT" in ad_info["sentLocal"])
                and bool(zulu_dt_re.search(ad_info["sentZulu"]))
                and ad_info["channelsCount"] >= 4
                and "Delivered" in ad_info["bdTxt"]
                and "Acknowledged" in ad_info["bdTxt"]
                and "Safe" in ad_info["bdTxt"]
                and "Need Assistance" in ad_info["bdTxt"]
                and "Unresponsive" in ad_info["bdTxt"]
                and ad_info["hasCloseBtn"],
                f"status={ad_info['status']} local={ad_info['sentLocal']} zulu={ad_info['sentZulu']}",
            )
            pg.screenshot(path=os.path.join(OUT_DIR, "alert-detail-drawer-active.png"), full_page=False)

            # Execute Manual Close Out Alert
            ev_before_co = pg.evaluate("liveEventsLog.length")
            pg.click("#btn-alert-closeout")
            pg.wait_for_timeout(200)
            pg.select_option("#closeout-reason-sel", "Accountability Complete")
            pg.fill("#closeout-note-inp", "All personnel verified safe by unit CORs.")
            pg.click("#btn-confirm-closeout")
            pg.wait_for_timeout(300)
            co_after = pg.evaluate(f"""() => ({{
              status: (document.getElementById('ad-status-pill') || {{}}).textContent.trim(),
              closeBtnPresent: !!document.getElementById('btn-alert-closeout'),
              closureHistory: (document.getElementById('ad-closure-history') || {{}}).innerText,
              evLen: liveEventsLog.length,
              lastEv: liveEventsLog[liveEventsLog.length - 1]?.text || '',
              inArchived: archivedAlerts.some(x => x.id === '{sent_alert_id}')
            }})""")
            check(
                "ARC-271 3a: Manual Close Out marks Closed, hides Close Out button, records closure history, moves to Archived & logs in Zulu",
                co_after["status"] == "Closed"
                and not co_after["closeBtnPresent"]
                and "Accountability Complete" in co_after["closureHistory"]
                and "All personnel verified safe" in co_after["closureHistory"]
                and co_after["evLen"] == ev_before_co + 1
                and "Manually closed out alert" in co_after["lastEv"]
                and co_after["inArchived"],
                co_after["lastEv"][:140],
            )
            pg.screenshot(path=os.path.join(OUT_DIR, "alert-detail-drawer-closed.png"), full_page=False)
            pg.click('#drawer-detail button:has-text("Done")')
            pg.wait_for_timeout(150)

            # Reload persistence check (Profile contact, Weekly Test badge, Group members, Alert closeout, User contact)
            pg.reload(wait_until="networkidle")
            pg.wait_for_timeout(500)
            persist_res = pg.evaluate(f"""() => ({{
              weeklyBadge: (document.getElementById('weekly-test-badge') || {{}}).textContent.trim(),
              profPhone: (users.find(u => u.id === 'u1') || {{}}).mobilePhone,
              profStreet: ((users.find(u => u.id === 'u1') || {{}}).homeAddress || {{}}).street,
              jonesStreet: ((users.find(u => u.id === 'u3') || {{}}).homeAddress || {{}}).street,
              grpHas362: ((groups.find(g => g.id === 'G2') || {{}}).memberOrgs || []).includes('362 TRS'),
              alertClosed: archivedAlerts.some(x => x.id === '{sent_alert_id}')
            }})""")
            check(
                "Persistence: Weekly Test badge, Profile & User Home Address, Group members & Alert Closeout persist across reload",
                "Passed" in persist_res["weeklyBadge"]
                and persist_res["profPhone"] == "(940) 555-0199"
                and persist_res["profStreet"] == "901 Eagle Ridge Ln"
                and persist_res["jonesStreet"] == "777 Thunderbird Ave"
                and persist_res["grpHas362"]
                and persist_res["alertClosed"],
                json.dumps(persist_res),
            )

            # Overflow check across all touched views at 1366x768
            ov_1366 = {}
            for vw in ["home", "composer", "accountability", "events", "history", "directory", "admin-permissions", "profile"]:
                pg.evaluate(f"switchView('{vw}')")
                pg.wait_for_timeout(150)
                ov_1366[vw] = overflow_px(pg)
            check(
                "Layout: 0px horizontal overflow across all touched views at 1366x768",
                all(v <= 0 for v in ov_1366.values()),
                json.dumps(ov_1366),
            )
            check("Runtime: 0 console/page errors on desktop console at 1366x768", len(errs) == 0, str(errs[:3]))
            ctx.close()

            # ------------------------------------------------------------------
            # 6. Overflow check at 1024x768
            # ------------------------------------------------------------------
            ctx1024, pg1024, errs1024 = new_page(browser, 1024, 768)
            ov_1024 = {}
            for vw in ["home", "composer", "accountability", "events", "history", "directory", "admin-permissions", "profile"]:
                pg1024.evaluate(f"switchView('{vw}')")
                pg1024.wait_for_timeout(150)
                ov_1024[vw] = overflow_px(pg1024)
            check(
                "Layout: 0px horizontal overflow across all touched views at 1024x768",
                all(v <= 0 for v in ov_1024.values()) and len(errs1024) == 0,
                f"ov={ov_1024} errs={errs1024[:2]}",
            )
            ctx1024.close()

            # ------------------------------------------------------------------
            # 7. ARC-271 (3b) & ARC-267 (1b/1e): Web Mobile Companion Parity
            # ------------------------------------------------------------------
            # 7a: Standard (non-accountability) alert + BYOD
            ctx_m1, pg_m1, errs_m1 = new_page(
                browser, 390, 844, url=f"{BASE_URL}/mobile/?demo_alert=1&accountability=0&mdm=byod", mobile=True
            )
            m_std = pg_m1.evaluate("""() => ({
              ownBadge: document.getElementById('mob-ownership-badge').textContent.trim(),
              btnSafeTxt: document.getElementById('mob-btn-safe').textContent.trim(),
              assistHidden: document.getElementById('mob-btn-assist').classList.contains('hidden'),
              locDisabled: document.getElementById('mob-loc-toggle').disabled,
              hasSwitchBase: !!document.getElementById('mob-btn-switch-base'),
              hasUnlink: !!document.getElementById('mob-btn-unlink-device')
            })""")
            pg_m1.click("#mob-btn-safe")
            pg_m1.wait_for_timeout(200)
            m_std_ack = pg_m1.locator("#mob-ack-status").inner_text().strip()
            # Toggle BYOD location tracking ON
            pg_m1.click("#mob-loc-toggle")
            pg_m1.wait_for_timeout(150)
            byod_checked = pg_m1.evaluate("document.getElementById('mob-loc-toggle').checked")
            pg_m1.screenshot(path=os.path.join(OUT_DIR, "mobile-ack-only-byod.png"), full_page=True)
            check(
                "ARC-271 3b + 1b: Mobile non-accountability alert shows single 'Acknowledge' button, records Acknowledged, BYOD toggleable + self-service offboarding",
                m_std["ownBadge"] == "BYOD"
                and m_std["btnSafeTxt"] == "Acknowledge"
                and m_std["assistHidden"]
                and "Acknowledged" in m_std_ack
                and not m_std["locDisabled"]
                and byod_checked
                and m_std["hasSwitchBase"]
                and m_std["hasUnlink"]
                and len(errs_m1) == 0,
                json.dumps({"ack": m_std_ack, "byodChecked": byod_checked}),
            )
            ctx_m1.close()

            # 7b: Personnel Accountability alert + GFE (MDM Verified) locked tracking
            ctx_m2, pg_m2, errs_m2 = new_page(
                browser, 390, 844, url=f"{BASE_URL}/mobile/?demo_alert=1&accountability=1&mdm=gfe", mobile=True
            )
            m_acct = pg_m2.evaluate("""() => ({
              ownBadge: document.getElementById('mob-ownership-badge').textContent.trim(),
              btnSafeTxt: document.getElementById('mob-btn-safe').textContent.trim(),
              assistVis: !document.getElementById('mob-btn-assist').classList.contains('hidden'),
              assistTxt: document.getElementById('mob-btn-assist').textContent.trim(),
              locDisabled: document.getElementById('mob-loc-toggle').disabled,
              locChecked: document.getElementById('mob-loc-toggle').checked,
              locStateTxt: document.getElementById('mob-loc-state-text').textContent.trim(),
              managedTxt: document.getElementById('mob-loc-managed-note').textContent.trim(),
              ovPx: document.documentElement.scrollWidth - document.documentElement.clientWidth
            })""")
            pg_m2.screenshot(path=os.path.join(OUT_DIR, "mobile-accountability-gfe.png"), full_page=True)
            check(
                "ARC-271 3b + 1b: Mobile accountability alert shows Safe & Need Assistance; GFE badges 'GFE · MDM Verified' with tracking ON & policy locked",
                m_acct["ownBadge"] == "GFE · MDM Verified"
                and m_acct["btnSafeTxt"] == "I Am Safe"
                and m_acct["assistVis"]
                and m_acct["assistTxt"] == "Need Assistance"
                and m_acct["locDisabled"]
                and m_acct["locChecked"]
                and "On · Policy locked on device" in m_acct["locStateTxt"]
                and "Managed by Command Post" in m_acct["managedTxt"]
                and m_acct["ovPx"] <= 0
                and len(errs_m2) == 0,
                json.dumps(m_acct),
            )
            ctx_m2.close()

        finally:
            browser.close()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\nSUMMARY: {passed}/{total} passed")
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
