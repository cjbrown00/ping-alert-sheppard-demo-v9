<!-- Copyright (c) 2026 Christopher Brown. All rights reserved. Proprietary and confidential. -->

# Ping Alert v10 (Sheppard AFB · 82 TRW) — Full-Product Interactive Tour Script

**Prepared for:** Rennie (UD-174 Implementation) & Chris (Product Review)  
**Date:** 23 December 2026  
**Verified Against:** v10 Sheppard AFB (82 TRW / 80 FTW ENJJPT) live console (`index.html`, 21 views)  
**Style Standard:** Air Force *Tongue and Quill* (AFH 33-337) — bottom line up front, active voice, plain language, 2–3 sentences maximum per stop.

---

## Part A — INTERNAL RESEARCH SUMMARY

> **INTERNAL — do not paste into the tour.** Prepared for Rennie and Chris. Every pain point below is grounded in verified Air Force and DoD community evidence, official installation notices, and AFMAN 10-207 compliance analysis. Competitors are described generically as legacy mass-notification platforms or legacy alerting tools.

1. **Stale Alerts Years After PCS or Military Separation** (`RESEARCH_PACKET F1`; `legacy-emns-pain-points-to-ping-alert #1, #2`; `VERIFIED_INPUT_PACKET E1`; `FRICTION_POINT_MITIGATION_MATRIX Rows 1–4`)  
   Airmen and separated service members report receiving weather warnings, texts, and automated calls from prior installations for months—up to six years after departure. Manual self-service portals fail to purge distribution lists at losing bases, and siloed MAJCOM dropdowns force personnel to make repeated phone calls to old command posts before a gaining base can add them.

2. **Manual Contact Upkeep and Fragmented Records** (`legacy-emns-pain-points-to-ping-alert #3`; `VERIFIED_INPUT_PACKET E2`; `FRICTION_POINT_MITIGATION_MATRIX Row 6`)  
   Official base notices confirm that legacy alerting tools depend on Airmen manually opening a tray icon on a NIPR workstation to maintain phone numbers, preferences, and dependents. When contact records drift out of sync across disconnected lists, personnel miss critical alerts or call command posts directly to be removed.

3. **Blocking On-Screen Pop-Ups That Freeze Work and Stack** (`RESEARCH_PACKET F2`; `legacy-emns-pain-points-to-ping-alert #4`; `VERIFIED_INPUT_PACKET E3`; `FRICTION_POINT_MITIGATION_MATRIX Row 5`)  
   Airmen report that stacked modal alerts from legacy alerting tools lock email clients until three or four queued weather pop-ups are cleared individually. As a workaround, users terminate the alerting client in Task Manager as part of their daily login routine, creating a life-safety blind spot.

4. **Alert Fatigue and Carrier SMS `STOP` Blind Spots** (`RESEARCH_PACKET F3`; `legacy-emns-pain-points-to-ping-alert #5`; `VERIFIED_INPUT_PACKET E4`; `FRICTION_POINT_MITIGATION_MATRIX Rows 7–9`)  
   Flat severity handling sends routine heat advisories and high-wind notices over the same phone and SMS channels as life-safety warnings, prompting Airmen to withhold personal numbers or text `STOP`. Carrier-level `STOP` blocks future emergency texts globally without surfacing the gap to command post staff.

5. **Repeated Accountability Calls, Out-of-Area Recalls, and Manual Spreadsheets** (`RESEARCH_PACKET F4`; `legacy-emns-pain-points-to-ping-alert #6`; `VERIFIED_INPUT_PACKET E5`; `FRICTION_POINT_MITIGATION_MATRIX Rows 10–15`)  
   Personnel report getting 14+ automated calls during exercises even after updating accountability, being recalled off-shift to log onto NIPR computers from another continent, and watching units fall back to brittle spreadsheets and manual phone trees. Overly broad permissions also let units misuse emergency auto-dialers for routine administrative taskings.

6. **Disconnected Family and Spouse Enrollment** (`RESEARCH_PACKET F5`; `legacy-emns-pain-points-to-ping-alert #7`; `VERIFIED_INPUT_PACKET E6`; `FRICTION_POINT_MITIGATION_MATRIX Rows 16–17`)  
   Spouses living on or near installations lack straightforward, verified onboarding in legacy mass-notification platforms. Sponsors either hijack their own home-phone field—flooding spouses with flightline lightning notices—or enter unverified contacts manually that go stale on transfer.

7. **Multi-Organization Conflicts for Guard, Reserve, and Tenant Personnel** (`RESEARCH_PACKET F7`; `legacy-emns-pain-points-to-ping-alert #8`; `VERIFIED_INPUT_PACKET E7`; `FRICTION_POINT_MITIGATION_MATRIX Row 22`)  
   Guard, Reserve, and contractor personnel assigned to a secondary installation report being rejected by legacy alerting tools because their account already belongs to a home unit. Single-organization schemas block host bases from adding attached personnel cleanly.

8. **Robotic Voice Mispronunciation, Ungoverned Alert Audio, and Outdoor Warning Gaps** (`RESEARCH_PACKET F6`; `legacy-emns-pain-points-to-ping-alert #9, #10`; `VERIFIED_INPUT_PACKET E8, E9`; `FRICTION_POINT_MITIGATION_MATRIX Rows 18–21`)  
   Airmen ridicule automated calls that mispronounce plain words ("winds" like winding a rope, "resume" as "resumé") and cite an accidental prank audio edit that played music on repeat across base computers. Outdoor personnel also report receiving on-screen lightning notices without a synchronized Giant Voice broadcast, alongside garbled speaker announcements from aging poles.

9. **Mobile App Registration Loops, Stalled Interfaces, and Post-Acknowledgment Repeats** (`legacy-emns-pain-points-to-ping-alert #12`; `VERIFIED_INPUT_PACKET E11`)  
   Public app-store feedback on legacy mobile alerting tools (supporting context; reviewer military affiliation unconfirmed) documents repeated registration loops after email verification, updates that break delivery, unresponsive interfaces when trying to clear notifications, and alerts repeating after acknowledgment.

10. **Exercise Contamination, Command Post Audit Burden, and Broad Access Risks** (`RESEARCH_PACKET Part 1 & F8`; `FRICTION_POINT_MITIGATION_MATRIX Rows 23–35`; `RENNIE_FRICTION_POINT_UX_FIX_SPEC CF-46–CF-67`; `BUYERS_TOUR_AUDIT_DRAFT §3`)  
    Fear of triggering live base-wide alerts discourages recurring controller drills, while interleaved exercise/live records and manual shift handovers create AFMAN 10-207 inspection risk. Legacy three-role permission models and bulk session-termination buttons further risk knocking active watch controllers offline during live incidents.

---

## Part B — 12-STOP FULL-PRODUCT INTERACTIVE TOUR SCRIPT & STOP MAP

### Compact Tour Summary Table

| Stop | Title | Target View | Primary Highlight Control | Pain Point Answered |
|---:|---|---|---|---|
| 1 | Command Home & Strict Live-vs-Exercise Isolation | `#view-home` | `#btn-mode-exercise` (`Exercise`) & `#home-tier-issues` | Exercise-to-live bleed and training reluctance |
| 2 | Compact QRC Launch & Distinct Severity Sounds | `#view-home` → `#modal-launch` | `.btn-qrc-launch[data-launch-id="shooter"]` → `#launch-sound-preview` | Flat alert audio, prank sounds, stress-driven launch errors |
| 3 | One-Step FPCON Posture Change Prompt | Global Topbar → `#modal-fpcon` | `#fpcon-select` (`FPCON: BRAVO`) → `#btn-fpcon-review-send` | Disconnected posture updates and word-of-mouth security delays |
| 4 | New Alert Composer & Giant Voice Clarity | `#view-composer` | `#comp-fix-gv`, `#comp-voice-play`, `#comp-preview-all` | Robotic voice errors, muffled outdoor PA, indoor/outdoor gaps |
| 5 | Authoritative Directory, Multi-Org & TDY Filtering | `#view-directory` | `#btn-dir-sync`, `#dir-hide-tdy`, `[data-dir-dev="GFE"]` | Stale post-PCS lists, multi-org Guard lockouts, SMS STOP blind spots |
| 6 | Tactical GIS Geofencing & Full-Screen Projection | `#view-gis` | `#gis-btn-map-fullscreen` (`Expand Map to Full Screen`) | Over-broad base blasts, Giant Voice coverage gaps, unreadable EOC maps |
| 7 | Alert Templates, Foreign-Base Import & On-Screen Pop-Ups | `#view-templates` (& `#view-popups`) | `#btn-tpl-import` (`Import Templates`) & `#btn-pop-test-live` | Wrong-base template leaks and blocking workstation pop-ups |
| 8 | Scheduled & Recurring Alerts | `#view-scheduled` | `#sched-btn-new` (`+ Schedule Alert`) & `[data-sf-mode="LIVE"]` | Missed weekly EMNS tests and unseparated drill schedules |
| 9 | Two-Way Personnel Accountability & Smart Follow-Up | `#view-accountability` | `#btn-acct-send-fu` (`Send Follow-Up →`) & `[data-acct-route]` | 14+ repeat calls to accounted-for members and broken spreadsheets |
| 10 | AFMAN 10-207 Zulu Events Log & Shift Review | `#view-events` | `[data-ev-tab="exercise"]`, `#ev-print`, `[data-shift-rev]` | Mixed live/exercise logs, Zulu midnight errors, manual handovers |
| 11 | Unified Mobile Companion, QR/MDM/DEERS & Command Preview | `#view-profile` | `#prof-test-push`, `[data-prof-tab="command-preview"]`, `.phone-frame` | App registration loops, spouse gaps, GFE/BYOD privacy friction |
| 12 | Cloud + Local DDIL Failover & 7-Role CAC Governance | `#view-admin-monitoring` → `#modal-failover` & `#role-switcher` | `#btn-sync-status` (`Cloud + Local`) & `#role-switcher` | WAN-outage darkouts, over-broad admin access, bulk lockout risk |

---

### Stop 1 — Command Home & Strict Live-vs-Exercise Isolation

- **Target View / Screen:** Click `Command Home` (`button.nav-item[data-view="home"]`) → `#view-home`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#btn-mode-exercise` (`Exercise`) paired with `#btn-mode-live` (`LIVE OPS`) in the top bar (clicking `#btn-mode-exercise` opens `#modal-mode-switch` and activates purple `#banner-exercise` with `PA & Public SMS Blocked`)
  - `#home-incident-state` (`LIVE OPS — STANDBY` / `EXERCISE MODE`) and `#home-tier-issues` (`Issues Requiring Immediate Attention`, JS-rendered inside `#view-home`)
  - Secondary optional click: `#btn-theme-toggle` (switches between Daylight Light and Watch-Floor Dark)
- **Real-World Pain Point Answered:** Legacy alerting tools make controllers hesitate to run realistic drills for fear of triggering live base alerts or polluting real-world logs (`RESEARCH_PACKET F4, F8`; `FRICTION_POINT_MITIGATION_MATRIX Rows 12, 23, 25, 26`).
- **Evaluator-Ready Tour Copy:**
  > Command Home puts watch-floor priorities in a strict five-tier stack, with Daylight Light and Watch-Floor Dark themes built for 24/7 consoles. Switch to Exercise mode at any time to run named drills behind violet banners that block physical PA and public SMS while keeping exercise traffic out of live logs. Try the Exercise toggle to inspect the isolation guardrails without touching real-world operations.

---

### Stop 2 — Compact QRC Launch & Distinct Severity Alert Sounds

- **Target View / Screen:** Stay on `#view-home` (Tier 3 `Launch a QRC Alert`; full 100–700 library also accessible via `Scenarios & QRCs`, `button.nav-item[data-view="scenarios"]` → `#view-scenarios`) → opens `#modal-launch`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#home-qrc-grid` › `.btn-qrc-launch[data-launch-id="shooter"]` (`Launch QRC` on `QRC 400-01`, JS-rendered) → opens compact `#modal-launch` (`#launch-modal-sheet`)
  - Inside `#modal-launch`: `#launch-alert-sound` (`Alert Sound` dropdown with 6 Web Audio API tones across 4 severity groups), `#launch-sound-preview` (`▶ Preview`), `#btn-toggle-modify` (`▸ Edit Fields (14)`), and `#btn-hold-transmit` (`HOLD 1.5s TO TRANSMIT` leading into `#abort-buffer-panel` 5-second abort buffer)
- **Real-World Pain Point Answered:** Flat severity tones and ungoverned novelty audio undermine emergency credibility, while cluttered dispatch forms slow controllers under stress (`RESEARCH_PACKET F3, F6`; `legacy-emns-pain-points-to-ping-alert #5, #9`; `VERIFIED_INPUT_PACKET E4, E8`).
- **Evaluator-Ready Tour Copy:**
  > Launching a QRC opens a compact verification card with pre-staged targeting, channels, and languages, plus progressive disclosure for all 14 launch-time fields. Click Preview to hear distinct Web Audio severity tones—from tornado sirens and active-threat klaxons to calm advisory chimes and a separate exercise cadence. Life-safety alerts require a 1.5-second hold-to-transmit and a 5-second abort buffer to stop accidental dispatches.

---

### Stop 3 — One-Step FPCON Posture Change Prompt

- **Target View / Screen:** Global Topbar (visible on `#view-home` and all console views) → opens `#modal-fpcon`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#fpcon-select` (`FPCON: BRAVO`) in the top bar → changing the level opens compact `#modal-fpcon`
  - Inside `#modal-fpcon`: `#fpcon-directed-by` (`Directed / Authorized By`), `#fpcon-reason` (`Reason / Directive Reference (Required)`), `#btn-fpcon-review-send` (`Review & Send Alert (QRC 400-02) →`), and `#btn-fpcon-just-update` (`Just Update Posture`)
- **Real-World Pain Point Answered:** During fast-moving security posture shifts, disconnected status boards and manual alert drafting delay installation-wide notification and leave personnel relying on word of mouth (`legacy-emns-pain-points-to-ping-alert #11`; `FRICTION_POINT_MITIGATION_MATRIX Rows 27, 29`).
- **Evaluator-Ready Tour Copy:**
  > Changing the installation FPCON level immediately prompts controllers to authorize the directive, log the Zulu timestamp, and pre-fill QRC 400-02 with the mandatory base-name preface. Controllers can launch the matching posture broadcast in one step or update the board silently when higher headquarters directs a quiet shift. Cancel reverts the indicator cleanly so a misclick never alters base posture.

---

### Stop 4 — New Alert Composer, Giant Voice Clarity & Voice Preview

- **Target View / Screen:** Click `New Alert` (`button.nav-item[data-view="composer"]`) → `#view-composer`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#comp-fix-gv` (`Apply suggested wording`, JS-rendered when digits appear in `#comp-duty-body`) alongside the Giant Voice STI clarity check
  - `.voice-preview-box` › `#comp-voice-play` (`▶ Preview voice`) showing expanded `Spoken text` and duration readout (plus `#lex-save-btn` `Save Alias` Pronunciation Lexicon when viewed as CP Chief or Super User)
  - `#comp-excl-dep` (`Exclude known deployed personnel (-46)`), `#comp-inc-dep` (`Include Dependents (+318 DEERS)`), `#comp-preview-all` (`Preview` → opens `#recipient-preview-modal`), and `#comp-btn-cancel-header` (`Cancel` with dirty-state guard `#modal-composer-discard`)
- **Real-World Pain Point Answered:** Legacy automated calls mispronounce plain words, outdoor Giant Voice speakers sound garbled or fail to fire alongside on-screen warnings, and alerts waste reach on deployed members (`RESEARCH_PACKET F4, F6`; `legacy-emns-pain-points-to-ping-alert #6, #9, #10`; `VERIFIED_INPUT_PACKET E5, E8, E9`).
- **Evaluator-Ready Tour Copy:**
  > New Alert coordinates all seven LAN and WAN channels—including Giant Voice, signage, on-screen notifications, mobile push, and SMS—from a single composer with live recipient counts. The Giant Voice clarity coach flags hard-to-hear digits for one-click spelling fixes while the spoken-text transcript and pronunciation lexicon check abbreviations before dispatch. Toggle deployed exclusions or DEERS dependents and open Preview to inspect every channel before sending.

---

### Stop 5 — Authoritative Directory, DEERS, Multi-Org & TDY/Deployed Filtering

- **Target View / Screen:** Click `Users & Groups` (`button.nav-item[data-view="directory"]`) → `#view-directory`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#btn-dir-sync` (`Sync Authoritative Sources`, JS-rendered) beside live Active Directory and DEERS/MilPDS sync status timestamps
  - `[data-dir-tab="users"]` (`Users (5,022)`), `#dir-hide-tdy` (`Hide TDY / deployed`), `[data-dir-dev="GFE"]` (`GFE · MDM Verified`), and row badges showing `Primary` / `Attached: CAT`, `SMS STOP`, and `TDY/Deployed`
  - `[data-dir-tab="groups"]` (`Groups (5)`) with `#btn-dir-new-grp` (`+ New Group`) and `[data-dir-tab="policy"]` (`Location Policy (4 Modes)`)
- **Real-World Pain Point Answered:** Legacy alerting tools rely on manual self-updates, lock out Guard/Reserve/tenant personnel who belong to another unit, hide carrier SMS `STOP` opt-outs, and blast TDY or deployed members (`RESEARCH_PACKET F1, F3, F4, F7`; `legacy-emns-pain-points-to-ping-alert #1, #3, #5, #8`; `VERIFIED_INPUT_PACKET E1, E2, E7`).
- **Evaluator-Ready Tour Copy:**
  > Users & Groups consolidates Active Directory and DEERS/MilPDS records into one searchable directory with explicit Primary and Attached organization tags so Guard, Reserve, and tenant personnel are added without overwriting their home unit. Controllers filter out TDY and deployed members in one click and immediately spot carrier SMS STOP flags before an emergency hits. Switch to Location Policy to review all four privacy modes across MDM-managed GFE and personal BYOD devices.

---

### Stop 6 — Tactical GIS Geofencing & Full-Screen Projection Mode

- **Target View / Screen:** Click `GIS & Geofences` (`button.nav-item[data-view="gis"]`) → `#view-gis`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#gis-btn-map-fullscreen` (`Expand Map to Full Screen`, shortcut `F`) → expands `#gis-stage-fs-root` with high-contrast header, `#gis-fs-headcount`, toggleable `#gis-fs-layers-btn` (`Layers ▾`), and `#gis-btn-map-exit-fs` (`✕ Exit Full Screen (Esc)`)
  - Left rail controls (JS-rendered): base presets `[data-gis-preset="bldg420"]` (`Bldg 420`) & `[data-gis-preset="ring20"]` (`20-mi Ring`), `#chk-gis-opsec-rail` (`Exclude OPSEC Bldg 426 SCIF`), `#gis-layers-list` (9 layers including `Giant Voice Acoustic Rings` and `Accountability Heat Map`), `#gis-btn-export-kml` (`Export KML`), and bottom dock `#gis-target-alert` (`Use in New Alert`)
- **Real-World Pain Point Answered:** Broad base-wide alerts wake unaffected or out-of-area personnel, outdoor Giant Voice coverage gaps go unseen, and cramped map views cannot be read across an EOC briefing room (`RESEARCH_PACKET F4, F6`; `FRICTION_POINT_MITIGATION_MATRIX Rows 11, 20, 21`).
- **Evaluator-Ready Tour Copy:**
  > Target exact sectors, custom polygons, or 20-mile and 100-mile off-base rings—using stored home addresses even when mobile location tracking is turned off—while subtracting OPSEC exclusion zones automatically. Toggle Giant Voice acoustic rings and the Accountability Heat Map on an offline-ready vector basemap, or export polygons to Google Earth KML. Click Expand Map to Full Screen for a projection view built for 10-to-15-foot EOC wall legibility with zero accidental launch buttons.

---

### Stop 7 — Alert Templates, Foreign-Base Import Scanner & On-Screen Notification Builder

- **Target View / Screen:** Click `Templates` (`button.nav-item[data-view="templates"]`) → `#view-templates` (paired with adjacent sidebar view `On-Screen Notifications`, `button.nav-item[data-view="popups"]` → `#view-popups`)
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - In `#view-templates` (JS-rendered): `#btn-tpl-import` (`Import Templates` → opens `#modal-import-templates` with `#btn-import-load-sample` `Load Sample Bundle (Sheppard + Foreign-Base Test)`), `#btn-tpl-new` (`+ New Template` → full 19-field `#modal-template`), `[data-tpl-edit]` (`✎ Edit`), and `#btn-tpl-export` (`Export All Templates`)
  - Companion view `#view-popups` (JS-rendered): `#btn-pop-test-live` (`Preview On-Screen Notification` → opens `#desktop-popup-overlay`), placement chips `[data-pop-pos="top-right"]` (`Top-Right Toast`), `[data-pop-pos="bottom-ticker"]` (`Bottom Ticker`), and `[data-pop-pos="fullscreen"]` (`Full-Screen Alert`), `#pop-inp-rmode` (`Response Mode`), and `#pop-sound-preview` (`▶ Preview Sound`)
- **Real-World Pain Point Answered:** Sharing templates across bases leaks wrong installation names into live alerts, while stacked blocking workstation pop-ups freeze Outlook and drive Airmen to kill the alerting agent at login (`RESEARCH_PACKET F2, F6`; `legacy-emns-pain-points-to-ping-alert #4, #9`; `FRICTION_POINT_MITIGATION_MATRIX Rows 5, 19, 27`).
- **Evaluator-Ready Tour Copy:**
  > Standardized JSON templates let wings share playbooks, while the built-in import scanner flags foreign installation names and blocks dispatch until references are corrected to Sheppard AFB. Click Import Templates and load the sample bundle to watch the foreign-base guardrail catch mismatches automatically. Next door in the on-screen notification builder, tailor severity-stacked on-screen notifications—from quiet top-right toasts and bottom tickers for advisories to persistent life-safety overlays—with live workstation previews.

---

### Stop 8 — Scheduled & Recurring Alerts

- **Target View / Screen:** Click `Scheduled Alerts` (`button.nav-item[data-view="scheduled"]`) → `#view-scheduled`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#sched-btn-new` (`+ Schedule Alert`, JS-rendered)
  - Mode filter chips `[data-sf-mode="LIVE"]` (`LIVE`) and `[data-sf-mode="EXERCISE"]` (`EXERCISE`), plus row actions `[data-sched-toggle]` (`Pause` / `Resume`) and `[data-sched-cancel]` (`Cancel`, opening a safe confirmation dialog)
- **Real-World Pain Point Answered:** Manual tracking of weekly EMNS readiness tests and scheduled recalls leads to missed compliance windows or unannounced blasts hitting shift workers unexpectedly (`FRICTION_POINT_MITIGATION_MATRIX Rows 23, 25, 28`).
- **Evaluator-Ready Tour Copy:**
  > Scheduled Alerts manages recurring weekly EMNS tests, monthly contact checks, and timed exercise injects in one queue with automatic Zulu timestamps and strict Live-versus-Exercise filtering. Pause, duplicate, or cancel any queued run behind safe confirmation prompts that protect against accidental deletion. Upcoming runs also surface on Command Home so oncoming shifts see every scheduled broadcast at a glance.

---

### Stop 9 — Two-Way Personnel Accountability & Non-Responder Follow-Up

- **Target View / Screen:** Click `Accountability` (`button.nav-item[data-view="accountability"]`) → `#view-accountability`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#btn-acct-send-fu` (`Send Follow-Up →`, JS-rendered) → opens `#modal-generic` with non-responder targeting enabled by default, a live recipient preview count, and an enforced 3-attempt retry cap
  - `[data-acct-route]` (`Route Now / Notify CSS/COR`) on Needs Assistance rows, `#btn-acct-wave` (`Simulate Check-In Wave`), `#btn-acct-export` (`Export AFPAAS CSV`), and inside `[data-acct-tab="roster"]` (`By-Name Roster`): `#acct-hide-tdy` (`Hide TDY / deployed`) and `[data-proxy-id]` (`Record proxy check-in`)
- **Real-World Pain Point Answered:** Legacy accountability storms blast 14+ repeat calls to personnel who already reported safe, pull off-duty Airmen back onto NIPR computers, and force squadrons onto manual recall spreadsheets (`RESEARCH_PACKET F4`; `legacy-emns-pain-points-to-ping-alert #6`; `VERIFIED_INPUT_PACKET E5`).
- **Evaluator-Ready Tour Copy:**
  > Personnel Accountability unifies two-way Safe and Need Assistance check-ins with unit roll-ups, Needs Assistance routing to CSS/COR, and one-click AFPAAS CSV export. Click Send Follow-Up to see smart targeting that skips already-accounted personnel by default and enforces a three-attempt retry cap. Unit leaders can filter out TDY and deployed members or log audited proxy check-ins for personnel reached by phone or radio.

---

### Stop 10 — AFMAN 10-207 Zulu Events Log & Independent Shift Review

- **Target View / Screen:** Click `Events Log` (`button.nav-item[data-view="events"]`) → `#view-events`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `[data-ev-tab="live"]` (`Live Operations Log`) and `[data-ev-tab="exercise"]` (`EXERCISE Events Log`, JS-rendered)
  - `#ev-tpl-sel` (`Log from Template`), `[data-ev-amend]` (`Amend`, appending linked corrections while preserving original entries), `#ev-handover` (`Shift Changeover`), `#ev-print` (`Print / Export Zulu Shift Log`, 4 AFMAN 10-207 modes), and `#ev-export-csv` (`Export Log CSV`)
  - Bottom card `Completed Shifts & CP Chief Next-Duty-Day Review`: `[data-shift-rev]` (`Review / Initial Log`, active for Super User / CP Chief roles) locking reviewed shifts as `Reviewed / Initialed` (`🔒 Locked`)
- **Real-World Pain Point Answered:** Interleaved exercise and live history, local-vs-Zulu timestamp mismatches across midnight, and paper handover logs create recurring AFMAN 10-207 inspection findings (`FRICTION_POINT_MITIGATION_MATRIX Rows 24, 25, 30`; `RESEARCH_PACKET Part 1 — AFMAN 10-207 4.2.4, 2.6.12`).
- **Evaluator-Ready Tour Copy:**
  > Every dispatch, QRC step, FPCON change, and shift handover writes chronologically into a 24-hour Zulu Events Log built around AFMAN 10-207, with Live Operations and Exercise logs strictly separated. Amendments attach as linked records so original entries stay intact, and completed shifts support independent CP Chief next-duty-day review and row locking. Use Print / Export Zulu Shift Log or Export Log CSV to export shift log packets for review.

---

### Stop 11 — Unified Mobile Companion, QR/MDM/DEERS & Ping Alert Command Preview

- **Target View / Screen:** Click sidebar operator card `#btn-open-profile` or `Mobile` (`#btn-mobile-quick`) → `#view-profile`
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#prof-test-push` (`Send Test Push →`) delivering a live alert into the embedded interactive `.phone-frame` (`Ping Alert Mobile Companion Simulator`), where evaluators can click `#sim-btn-safe` (`I Am Safe`) or `#sim-btn-assist` (`Need Assistance`) and inspect `[data-sim-tab="accountability"]` (`Accountability` — DEERS/MilPDS Household) and `[data-sim-tab="profile"]` (`Profile` — Quiet Hours, Routine mute, SMS STOP notice, GFE/BYOD location policy)
  - Pairing & governance controls (JS-rendered): inline QR code + 6-character code (`A7K9P2`), `#prof-replay-setup` (`Replay Setup (W-01–W-03)`), `[data-sim-role="family"]` (`Family Member`), `[data-sim-mdm="gfe"]` (`GFE (MDM)`), `#prof-dl-mdm` (`⬇ Mobile App MDM Config (.mobileconfig)`), and `[data-prof-tab="command-preview"]` (`Ping Alert Command — Preview`)
- **Real-World Pain Point Answered:** Legacy mobile alerting apps suffer registration loops and poor family onboarding, while mixing BYOD privacy with GFE requirements creates pushback and security risk (`RESEARCH_PACKET F3, F5`; `legacy-emns-pain-points-to-ping-alert #7, #12`; `VERIFIED_INPUT_PACKET E6, E11`).
- **Evaluator-Ready Tour Copy:**
  > Airmen and DEERS-verified families enroll in the unified Ping Alert mobile app via a zero-PII QR scan or 6-character code, while alert origination stays isolated behind CAC/PKI boundaries shown in the Ping Alert Command preview tab. Click Send Test Push to test live two-way Safe and Need Assistance responses, household check-ins, and Quiet Hours inside the embedded Phone Simulator. Toggle GFE (MDM) versus BYOD to see MDM-locked tracking on government devices alongside user-controlled privacy on personal phones.

---

### Stop 12 — Cloud + Local Survivability (DDIL Failover) & 7-Role CAC Governance

- **Target View / Screen:** Click `Monitoring` (`button.nav-item[data-view="admin-monitoring"]`) → `#view-admin-monitoring` (with topbar `#btn-sync-status` → `#modal-failover` and sidebar `#role-switcher`; optionally inspect `Permissions`, `button.nav-item[data-view="admin-permissions"]` → `#view-admin-permissions`)
- **Live Control / Element to Highlight or Let Evaluator Click:**
  - `#btn-sync-status` (`Cloud + Local` in top bar) or `#mon-failover` (`Test Failover (DDIL)`, JS-rendered) → opens `#modal-failover` › `#btn-fo-cut` (`Simulate WAN Cut (DDIL)`) to activate `#banner-ddil` and test Base LAN continuity + WAN store-and-forward queuing (`#btn-ddil-restore` `Restore WAN & Resync`)
  - Sidebar `#role-switcher` (`Evaluator Control · Role View`) to preview all 7 CAC-bound roles—including `UCC / Cmdr` unit scoping, `IG / Auditor` non-editable inspection, `CP Chief` shift review, and `Recipient (403)` triggering the full-screen `#gate-403-overlay` lockout—paired with `#view-admin-permissions` (7-Role Matrix, `Super Users: 2`, `#perm-gfe-override`, and single-user `#btn-open-term-user` `Terminate user's access` with zero bulk termination)
- **Real-World Pain Point Answered:** Cloud-dependent platforms go dark when base WAN links drop, while coarse legacy permissions and bulk session-kill buttons threaten watch-floor continuity (`FRICTION_POINT_MITIGATION_MATRIX Rows 14, 31–35`; `EMNS_Marketing_Landscape §11.1`; `marketing-advocacy-review §2`).
- **Evaluator-Ready Tour Copy:**
  > Click Cloud + Local and simulate a WAN cut to watch Ping Alert switch to DDIL Local Survivability: Giant Voice, digital signage, on-screen notifications, and Base VoIP remain operational on the Base LAN while external push, SMS, and email queue for automatic resync. Use the Evaluator Control Role View in the sidebar to test all seven CAC-bound roles—from unit-scoped squadron leaders to the 403 Recipient Gate—showing least-privilege enforcement with no bulk session-termination risk.

---

## Part C — FEATURE AVAILABILITY CHECK (v10 `index.html` Audit)

Every item below was verified directly against `/Users/chrisbrown/Developer/v10-neon-mockup/index.html` (10,706 lines) rather than earlier v9 status tables. No live CUI or classified processing is claimed anywhere in the tour.

| Requested / Pre-Check Feature | Observed Status in v10 `index.html` | Exact Evidence in `index.html` | How Tour Copy Was Adjusted |
|---|---|---|---|
| **SHA-256 tamper-evident hash chain** | **NOT PRESENT** | `SHA-256` appears once (L9783) as `SHA-256 / AES-128` inside Admin › Monitoring › SNMPv3 Auth/Privacy. Zero hits for `hash` or `tamper`. | Stop 10 makes zero claims about cryptographic hash chaining or tamper-evident verification; it highlights live chronological Zulu logging and linked amendments preserving original text. |
| **CG AF Form 4377 print replica, FOUO/CLASS columns, verbatim EL-33 autocorrect-off** | **NOT PRESENT** (as form replica) | `4377` appears once (L4418) inside a completed-shift remark string (`Verified AF Form 4377 entries & CAP logs.`). `FOUO` appears once (L6981) as SMS guidance text. `autocorrect` has 0 hits. `#ev-print` opens a 4-mode dialog (`Print / Export 24-Hour Zulu Shift Log`) whose `#btn-trigger-print` button fires a confirmation toast rather than rendering a CG AF Form 4377 print layout. | Stop 10 cites AFMAN 10-207 24-hour Zulu logging, Live/Exercise separation, Shift Changeover, CSV export, and the 4-mode printable shift-log modal without claiming a formatted CG AF Form 4377 replica, FOUO/CLASS columns, or EL-33 keystroke locking. |
| **CP Manager next-duty-day review / signature & `LOCKED · SIGNED` shift signing** | **PARTIALLY PRESENT** | Zero hits for `CP Manager` or `LOCKED · SIGNED`. However, `#view-events` includes a live `Completed Shifts & CP Chief Next-Duty-Day Review (DEF-016)` table (L8084–8101) with `Shift Changeover Completed`, `[data-shift-rev]` (`Review / Initial Log`, gated to Super User / CP Chief), `Reviewed / Initialed` status, and a `🔒 Locked` badge, plus `#ev-review` (`Sign "Reviewed By"`). No cryptographic CAC/PKI signature or Senior Controller shift lock exists. | Stop 10 describes independent CP Chief next-duty-day review and row locking (`Reviewed / Initialed` / `🔒 Locked`) accurately, without claiming PKI digital signatures or Senior Controller `LOCKED · SIGNED` locks. |
| **Ping Alert Command (restricted sender mobile app)** | **PARTIALLY PRESENT** (static preview tab) | `#view-profile` includes `[data-prof-tab="command-preview"]` (`Ping Alert Command — Preview`) displaying a static boundary notice explaining that the recipient app is receive-restricted and origination requires CAC/PKI on NIPRNet or an approved Command mobile enclave. No interactive sender-app simulator or ABM/Managed Google Play screen is rendered. | Stop 11 frames Ping Alert Command accurately as a non-editable origination boundary preview contrasting with the live recipient simulator. |
| **Phone Simulator, QR & 6-character pairing** | **LIVE** (embedded browser simulator) | `#view-profile` renders inline SVG QR, 6-character code (`A7K9P2`), `Copy Link`, `Regenerate Session`, 3-step onboarding replay (`#prof-replay-setup`), live `Send Test Push →`, interactive `.phone-frame` simulator (Safe / Need Assistance / Acknowledge, Household, Quiet Hours, offline queue counter). Live pairing to a physical handset requires an external relay not bundled in the static HTML. | Stop 11 directs evaluators to test live round-trip behavior inside the embedded Phone Simulator and does not claim live over-the-air physical phone pairing from the static demo. |
| **MDM (GFE vs BYOD detection & override)** | **LIVE** (simulated controls) | `#view-profile` toggles `[data-sim-mdm="gfe"]` (`Managed by Command Post (MDM Locked ON)`, hiding BYOD unlink buttons) vs `[data-sim-mdm="byod"]` (user-controlled toggle + `Switch Base` / `Unlink This Device`), plus `#prof-dl-mdm` (`.mobileconfig`). `#view-directory` filters by `GFE · MDM Verified` vs `BYOD` and shows all 4 Location Policy modes. `#view-admin-permissions` includes audited `#perm-gfe-override` (`GFE Tracking Override`). | Stops 5, 11, and 12 highlight MDM policy differentiation, 4 location modes, and audited Command Post override accurately as interactive console/simulator behaviors. |
| **DEERS / MilPDS / AD sync & PCS/Separation auto-quarantine** | **PARTIALLY PRESENT** | `#view-directory` shows live AD & DEERS/MilPDS sync timestamps, `#btn-dir-sync`, `Primary` / `Attached: CAT` multi-org chips, `SMS STOP` / `TDY/Deployed` chips, and `DEERS Families & 20-Mi Ring`. `#view-profile` shows read-locked AD Full Name & Duty Location, editable Home Address, and a DEERS/MilPDS Household tab (spouse + roster-listed child, zero manual Add Dependent). **Missing in v10:** zero hits for `Departed · PCS` quarantine or automated `Separated` offboarding workflows; `#view-directory` retains a manual `+ Add Recipient` button (`#btn-dir-add-user`). | Stops 5 and 11 highlight AD + DEERS/MilPDS sync, read-locked duty identity, editable Home Address, multi-org chips, and DEERS household rosters without claiming live automated PCS quarantine or separation offboarding flows in the demo UI. |
| **Distinct severity alert sounds & Voice Pronunciation Preview** | **ALERT SOUNDS: LIVE (Web Audio); VOICE TTS: PARTIALLY PRESENT (simulated UI)** | `BUILTIN_ALERT_SOUNDS` (L3356–3363) synthesizes 6 audible Web Audio API tones across 4 severity groups with live `▶ Preview` buttons (`#launch-sound-preview`, `#comp-sound-preview`, `#pop-sound-preview`) plus custom upload (`>3s` validation — note: v10 permits custom uploads rather than blocking them per CF-38). In `#view-composer`, Giant Voice digit-spelling (`#comp-fix-gv`), `Spoken text` lexicon expansion, duration readout, and Pronunciation Lexicon editor (`#lex-save-btn`) are live, whereas `#comp-voice-play` animates scrubber progress + toast without real browser speech synthesis (`speechSynthesis` = 0 hits). | Stop 2 highlights real audible Web Audio severity tones; Stop 4 highlights Giant Voice STI digit fixes, spoken-text transcript, and Pronunciation Lexicon without claiming live synthesized TTS voice audio or custom-upload lockouts. |
| **Deployed & TDY exclusions** | **LIVE** (manual toggles/filters) | `#view-composer` `#comp-excl-dep` (`Exclude known deployed personnel (-46)`) dynamically updates target totals; `#view-directory` `#dir-hide-tdy` and `#view-accountability` `#acct-hide-tdy` filter TDY/deployed records; `TDY/Deployed` chips appear in rows. Automated TDY "follow-me" host-base handoff is not simulated. | Stops 4, 5, and 9 claim live deployed-exclusion checkboxes and TDY/deployed filters without claiming automated TDY follow-me routing. |
| **Non-blocking workstation on-screen notifications** | **PARTIALLY PRESENT** (browser simulation) | `#view-popups` provides 7 standard templates, 4 placements (`Top-Right Toast`, `Center Modal`, `Bottom Ticker`, `Full-Screen Alert`), a workstation preview labeled `Non-Focus-Stealing`, and `#btn-pop-test-live`. Inside the web mockup, `#desktop-popup-overlay` displays as a centered `aria-modal="true"` browser overlay; OS-level Outlook non-blocking behavior and routine alert coalescing belong to the native workstation agent. | Stop 7 highlights severity-tiered placements (subtle toasts and tickers for advisories vs. persistent life-safety overlays) and live previews without claiming OS-level Outlook focus tests inside the browser demo. |
| **Cloud + Local Failover & Survivable Architecture (DDIL)** | **LIVE** (interactive simulation) | Topbar `#btn-sync-status` and `#view-admin-monitoring` `#mon-failover` open `#modal-failover` (`#btn-fo-cut` / `#btn-fo-restore`), activating `#banner-ddil`, keeping all 4 Base LAN channels live, queuing 3 WAN channels, surfacing GIS offline fallback guidance, and queuing Mobile Simulator ACKs offline. `#view-admin-installation` displays server topology & Redis backplane config, not a "7 deployment options" catalog or timed sub-second switchover telemetry. | Stop 12 highlights live WAN-cut DDIL failover (Base LAN continuity + WAN store-and-forward resync) without claiming an unshown 7-option list or timed failover SLA numbers. |
| **Evaluator Role View & CAC 7-Role Governance** | **LIVE** | Sidebar `#role-switcher` (`Evaluator Control · Role View`) switches across all 7 roles including `#gate-403-overlay` (`Recipient`). `#view-admin-permissions` renders the 7-Role Matrix, `Super Users: 2`, EOC Send Grant, UCC View-All, GFE Override, Audit CSV, and single-user `Terminate user's access` (zero bulk termination). Note: v10 `canAuthorTemplatesAndQrcs()` (L4688) allows `eac`, `su`, and `cpc` to create/edit/import templates and QRCs so evaluators on default `eac` can test authoring immediately. | Stop 12 frames `#role-switcher` explicitly as an evaluation preview tool demonstrating CAC-bound role restrictions rather than an in-production operator role switcher. |

---

## Part D — IMPLEMENTATION NOTES FOR RENNIE (UD-174)

### 1. Tour Trigger & Lifecycle Behavior
- **Entry Point:** Keep `#btn-header-tour` (`Product Tour`) in the top bar (older parity notes referenced a sidebar tour button that does not exist in v10 `index.html`). Clicking `#btn-header-tour` opens the welcome card (`Step 0`), offering `Start Product Tour →` and `Explore on my own`.
- **Replace Static Modal Walkthrough:** The current `TOUR_STEPS` array (near line 6725) opens a centered `#modal-generic` dialog without navigating views or highlighting live controls. Replace it with a **non-blocking floating tour card** (repositioned opposite the highlighted element so it never overlaps the target, topbar banners, or Launch/ACK buttons) backed by a highlight spotlight ring and `scrollIntoView({ behavior: 'smooth', block: 'nearest' })`.
- **Active-Alert Step-Back:** Keep `#tour-paused-pill` (`#btn-resume-tour`). If an evaluator actually transmits a live or exercise alert during the tour, pause the tour cleanly and show `#tour-paused-pill` so the tour card never competes with active incident banners or All Clear actions.
- **Keyboard & Cleanup:** Support `←` / `→` navigation, `Esc` to exit (returning focus to `#btn-header-tour`), and automatic modal cleanup whenever moving between stops (close `#modal-launch`, `#modal-fpcon`, `#modal-import-templates`, `#modal-failover`, `#desktop-popup-overlay`, or exit GIS projection before navigating to the next stop).

### 2. Per-Stop Navigation, Highlight & Modal Map

| Stop | `navigateTo(...)` | Highlight Target Selector(s) | Auto-Open Modal / Sub-Tab? | Role Requirement / Notes |
|---:|---|---|---|---|
| **1** | `navigateTo('home')` | `#btn-mode-exercise`, `#home-incident-state`, `#home-tier-issues` | None (invite evaluator to click `#btn-mode-exercise` or `#btn-theme-toggle`; do not force mode switch automatically) | Works in default `eac`. If evaluator enters tour in `ucc`/`ig`, warn or switch back to `eac` via `applyRoleView('eac')` so Tier 3 QRCs are visible. |
| **2** | `navigateTo('home')` | `.btn-qrc-launch[data-launch-id="shooter"]` → `#launch-alert-sound`, `#launch-sound-preview`, `#btn-hold-transmit` | **Recommended auto-open:** call `openLaunchSheet(QRCS[0], false)` (QRC 400-01) so `#launch-sound-preview` and `#btn-toggle-modify` are immediately clickable without extra clicks; close `#modal-launch` on Next/Back. | Requires sending role (`eac`, `su`, or `cpc`). |
| **3** | Stay on `home` (global topbar) | `#fpcon-select` → `#modal-fpcon` (`#btn-fpcon-review-send`) | **Optional auto-open:** call `openFpconPromptModal(state.fpcon, 'CHARLIE')` to show `#modal-fpcon` live without mutating `state.fpcon`, reverting cleanly on Next/Back/Cancel. | Requires FPCON role (`eac`, `su`, `cpc`; disabled for `eoc`, `ucc`, `ig`). |
| **4** | `navigateTo('composer')` | `#comp-fix-gv` (if visible), `.voice-preview-box`, `#comp-excl-dep`, `#comp-preview-all` | None (ensure `state.composer.copyTab = 'duty'` before render so Giant Voice clarity coach and Voice Preview are visible). | Works in `eac`. Note: `#lex-save-btn` (Pronunciation Lexicon editor) renders for `su` and `cpc` (`canManageTemplatesAndQrcs()`); optionally note or skip lexicon highlight on `eac`. |
| **5** | `navigateTo('directory')` | `#btn-dir-sync`, `#dir-hide-tdy`, `[data-dir-dev="GFE"]` | Ensure `state.dirTab = 'users'` before render. Evaluator can freely click `[data-dir-tab="groups"]` and `[data-dir-tab="policy"]`. | Works in `eac`, `su`, `cpc`, `ig`. In `ucc`, directory filters to `362 TRS`. |
| **6** | `navigateTo('gis')` | `#gis-btn-map-fullscreen`, `#chk-gis-opsec-rail`, `#gis-layers-list` | Do **not** auto-enter native browser Fullscreen API (requires user gesture); highlight `#gis-btn-map-fullscreen` and let evaluator click it (or press `F`). On Next/Back, call `exitGisProjection()` if `state.gis.projectionOpen`. | Works in all console roles; launch button hides for non-send roles. |
| **7** | `navigateTo('templates')` (companion: `navigateTo('popups')`) | Primary: `#btn-tpl-import`, `#btn-tpl-new`, `[data-tpl-edit]` · Companion `#view-popups`: `#btn-pop-test-live`, `[data-pop-pos="bottom-ticker"]` | **Recommended:** highlight `#btn-tpl-import` on `#view-templates` (or auto-open `openImportTemplatesModal()`), and add a `Preview Pop-Up Builder →` secondary action button in the tour card that calls `navigateTo('popups')`—or split Stop 7 into 7A (`#view-templates`) and 7B (`#view-popups`) if a 13-step cadence is approved. | Template authoring (`#btn-tpl-import`, `#btn-tpl-new`, `[data-tpl-edit]`) works on default `eac` as well as `su`/`cpc` (`canAuthorTemplatesAndQrcs()`). |
| **8** | `navigateTo('scheduled')` | `#sched-btn-new`, `[data-sf-mode="LIVE"]`, `[data-sf-mode="EXERCISE"]` | None. | Works in `eac`, `su`, `cpc`; row actions hide for read-restricted roles. |
| **9** | `navigateTo('accountability')` | `#btn-acct-send-fu`, `[data-acct-route]`, `#btn-acct-export` | Ensure `state.acctTab = 'needs'` before render so Needs Assistance routing is immediately visible above the fold alongside `#btn-acct-send-fu`. Close `#modal-generic` on Next/Back. | `#btn-acct-send-fu` requires `canCurrentRoleSend()` (`eac`, `su`, `cpc`, or `eoc` with grant). |
| **10** | `navigateTo('events')` | `[data-ev-tab="exercise"]`, `#ev-print`, `[data-ev-amend]` (and `[data-shift-rev]` when `cpc`/`su`) | Ensure `state.eventsTab = 'live'` before render. | **Role note:** `[data-shift-rev]` (`Review / Initial Log`) in the Completed Shifts table renders as active for `cpc` and `su` (`canManageTemplatesAndQrcs()`); on default `eac` it shows a CP Chief / SU governance label. Either keep on `eac` (showing the governance label) or include a one-click `Preview as CP Chief` chip inside the Stop 10 tour card that calls `applyRoleView('cpc')` and restores `eac` on exit. |
| **11** | `navigateTo('profile')` | `#prof-test-push`, `[data-prof-tab="command-preview"]`, `.phone-frame` | Ensure `state.profile.profileTab = 'registration'` and `state.profile.simSetupStep = 0` before render so QR code, `Ping Alert Command` tab, and live Phone Simulator are visible together. | Works in all console roles (except `recipient` 403 lockout). |
| **12** | `navigateTo('admin-monitoring')` | `#btn-sync-status` (`Cloud + Local`) / `#mon-failover`, plus sidebar `#role-switcher` | **Optional auto-open:** call `openFailoverModal()` or highlight `#btn-sync-status` so the evaluator triggers `#btn-fo-cut` (`Simulate WAN Cut (DDIL)`). On Finish/Exit, offer to restore `state.ddilDegraded = false` and `applyRoleView('eac')` if the evaluator switched roles or triggered `#gate-403-overlay`. | **Role note:** If evaluator picks `recipient` in `#role-switcher`, `#gate-403-overlay` hides `#app-shell` cleanly (`btn-403-return` restores `eac`). Tour overlay z-index should stay beneath `#gate-403-overlay` (or auto-pause when `recipient` is selected) so the 403 lockout experience is unobstructed. |

### 3. Role-Switching Safety Guardrail for Tour Start
- If the evaluator clicks `#btn-header-tour` while currently previewing a restricted role (`ucc`, `ig`, or `eoc` without send grant), reset to `applyRoleView('eac')` on `Start Product Tour →` (with a toast `"Switched Evaluator Role View to EAC for full walkthrough"`) so every live dispatch, FPCON, template, and accountability follow-up control is active throughout Stops 1–12.
- If Stop 10 offers a `Preview as CP Chief` button to test `[data-shift-rev]` (`Review / Initial Log`) or Stop 12 highlights `#view-admin-permissions`, store `state.tourPrevRole` and restore cleanly when the tour finishes or exits.

---

## Marketing Bot Independent QC (Dec 23, 2026)

- Drafting: Google Antigravity CLI on Chris's Mac mini, model gemini-4-neon-high (Gemini Neon (High)). The shared-box Antigravity CLI asked for sign-in on two attempts, so the run moved to the Mac mini copy of v10, whose index.html is byte-identical to the box copy. index.html was not modified (same SHA-256 after the run).
- Research grounding: all research files named for this task were supplied, including the legacy pain-point mapping, the friction-point mitigation matrix, the verified input packet, the research packet, the Reddit digest and thread extracts, the friction-point UX fix spec, the Buyers Tour audit draft, the marketing landscape, and the marketing advocacy review.
- Guardrail scan: the whole file was scanned case-insensitively for competitor and vendor names, the former company name, the phrase that must be written as "on-screen notifications", pricing, prohibited program and service names, exclusivity words, win promises, and standalone rank-name errors. Result: 0 hits in the tour script.
- Selector check: all 103 #id selectors referenced in this file exist in v10 index.html; referenced data attributes and classes exist too. Button labels were spot-checked against the source.
- Copy length: every Evaluator-Ready Tour Copy block is 2-3 sentences.
- QC edits (2): Stop 7 tour copy now says "Next door in the on-screen notification builder" instead of naming the sidebar item; the Stop 4 summary-table pain point now reads "indoor/outdoor gaps". The remaining mentions of the sidebar item and its preview button are the app's literal control labels, kept in the implementation notes so Rennie can locate the controls; they are not tour copy.
- Feature-claim caution: v10 has no SHA-256 tamper-evident chain, no CG AF Form 4377 print replica, no FOUO/CLASS column, and no Senior Controller signed-lock state. The script correctly leaves these out (see Part C). Ping Alert Command is a non-editable preview tab. Keep tour claims at that level.
- Status: internal draft for Rennie (UD-174). Not yet routed to Compliance Librarian or Curtis QC.
