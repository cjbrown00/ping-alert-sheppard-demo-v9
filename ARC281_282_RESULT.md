# ARC-281 & ARC-282 Result Summary

## Files Changed

### Modified
- `site/index.html` — Added `"Hide dependents"` checkbox (`#chk-hide-dependents`) and dependent summary counter (`#acc-dep-count-txt`) next to `#chk-hide-tdy`; added inline Exercise Name error/status elements (`#ex-name-error`, `#ex-name-status`); added local Alert Expiration `datetime-local` input (`#comp-expire-dt`); removed mandatory voice preview checkbox gate (`#comp-voice-verify-wrap` / `#comp-voice-verify-chk`); wired `"Stay in Current Mode"` to `cancelPendingModeSwitch()`; added optional amendment reason input (`#amend-reason-input`) to `#modal-amend-log`; replaced `aria-label="Desktop alert sound tone"` with `"Ping Alert sound tone"`.
- `site/styles.css` — Restored visible `#toast` / `.toast` styling (replacing the ARC-262 `display: none !important` rule); raised `#modal-mode-switch` and `#modal-cancel` to `z-index: 1050` (above `.dpop-overlay-layer` `z-index: 950`); added styles for nested dependent rows, local TDY family group rows, Exercise inline error/status feedback, and inline Events Log amendments.
- `site/app.js` — Implemented Part A (named dependents with individual status badges in `ROSTER`/`ROSTER_EXERCISE`, one-click `"Mark Whole Family Safe"` updating counts/unit rollup/assistQueue/Events Log with reload persistence, `"Hide dependents"` toggle, deployed sponsor `TSgt M. Ramirez` with local on-base family visible when `"Hide TDY / deployed"` is checked and hidden when `"Hide dependents"` is also checked); implemented B1 strict Exercise vs Live Ops isolation helpers (`isExerciseRecord`, `getModeActiveAlerts`, `getModeRecentAlerts`, `getModeArchivedAlerts`, `getModeDrafts`, `getModeCapQueue`, `getModeScheduledAlerts`, `getModeRecurringAlerts`, `getActiveQrcDoneSteps`, separate `logReviewedByExercise`); hardened B2 mode-switch confirmation & cancellation; restored visible toast rendering in `renderActiveToast`/`showToast` and inline error/confirmation for `applyNamedExercise` (B3); converted all `LOG_TEMPLATES` date/time fields (including STARTEX/ENDEX) and Composer scheduling/expiration to Sheppard Local `datetime-local` inputs with automatic UTC conversion to full `"DD MMM YYYY HHMMZ"` Zulu timestamps (B4); implemented inline `"Original:"` + `"Amended:"` rendering with amendment #, full Zulu date/time, controller attribution, and reason (B5); removed mandatory voice preview checkbox gating (B6).
- `site/arc277-bundle.js` — Enforced strict Exercise Mode isolation across Command Home Tiers 1–5 and Scheduled Alerts (overriding CH-62 so Live alerts, Live CAP feeds, Live schedules, Live health/CAP/SMS metrics, and Live `"Last closed:"` banners never appear in Exercise Mode, and Exercise records never appear in Live Ops); included local on-base dependents of TDY/deployed sponsors in `"Include Dependents"` target counts & hints (A4); converted local `datetime-local` scheduled alert input properly to UTC ISO + full Zulu `"DD MMM YYYY HHMMZ"` in Events Log with visible toast feedback (B4).
- `site/alert-detail.js` — Updated `renderRichHistory()` (which wraps `window.renderHistory`) to strictly filter Sent, Scheduled, Recurring, Archived, and Confirmation tables by active operational mode (`getModeRecentAlerts`, `getModeScheduledAlerts`, `getModeRecurringAlerts`, `getModeArchivedAlerts`) so Exercise and Live Ops history stay isolated (B1).
- `site/shift-logs.js` — Updated `renderNormalizedEventsLog()` to enforce strict Exercise vs Live Ops Events Log isolation (B1), render full Zulu `"DD MMM YYYY HHMMZ"` timestamps (B4), and delegate row descriptions to `buildLogRowDescriptionHtml()` so inline `"Original:"` + `"Amended:"` entries display identically (B5).
- `site/window-popups.js` — Filtered on-screen Desktop Pop-Up overlays (`renderScreenOverlays` + `syncOverlayMode`) to the active operational mode so Live pop-ups never remain on screen during Exercise Mode and vice versa (B1).
- `verify_v9_pwa.py` — Narrowed the `501 (Unsupported method ('POST'))` console error filter in `run_simulator_check()` (B7).
- `verify_arc275_waves.py` — Updated `PW-38` to assert the optional voice preview panel is visible while the mandatory checkbox gate (`#comp-voice-verify-wrap` / `#comp-voice-verify-chk`) is NOT shown and does NOT block sending (B6).

### Created
- `verify_arc281_282.py` — Playwright verification suite covering guardrails and all Part A + Part B requirements (starts Node `server/index.js` via `PORT` env when Node is installed, with `--static` fallback for environments without Node).
- `ARC281_282_RESULT.md` — This summary.

### Untouched Protected Files Verified
- `LICENSE` intact; `site/qrcode.js`, `vendor/**`, `server/analytics.js`, and `site/telemetry.js` are completely untouched (`git status --porcelain` empty).
- Every modified and newly created `.js`, `.css`, `.html`, and `.py` file carries `"Copyright (c) 2026 Christopher Brown. All rights reserved."`.

---

## Root Cause Analysis & Fixes

### 1. P0 Bug: "Switch to Live Ops" Failing When Alerts Are Active (B2)
- **Root Cause (reproduced in Playwright at 1100×720 with active alerts):**
  1. **Overlay pointer interception (primary):** When alerts are dispatched, `window.DesktopPopups.showOnScreen()` renders persistent non-blocking Desktop Pop-Up cards inside `#desktop-popup-overlay-layer` (`.dpop-overlay-layer`, `z-index: 950`). However, `.modal-backdrop` (including `#modal-mode-switch`) had `z-index: 300`. On standard laptop viewports (e.g. 1100px–1280px) or when 2+ active alerts stacked or the PWA Simulator drawer shifted `.dpop-overlay-layer` inward, the desktop pop-up cards physically sat **on top of** `#mode-switch-confirm-btn` ("Switch to Live Ops") and intercepted all pointer clicks (`<div class="dpop-headline"> intercepts pointer events`).
  2. **State & handler hardening:** `confirmPendingModeSwitch()` previously did nothing if `state.pendingModeSwitch` was cleared before invocation, `"Stay in Current Mode"` called `closeModal('modal-mode-switch')` without resetting `state.pendingModeSwitch`, and `renderBanners()` / `renderTier2Active()` kept displaying active alerts from the previous mode after switching.
- **Fix:**
  - Raised `#modal-mode-switch` and `#modal-cancel` to `z-index: 1050` in `site/styles.css` (above `.dpop-overlay-layer` `950`, below `#toast` `1200`, while leaving `#modal-launch` at `300` so launch-modal desktop pop-up previews stay visible).
  - Hardened `requestModeSwitch()`, `confirmPendingModeSwitch()`, `cancelPendingModeSwitch()`, and `closeModal('modal-mode-switch')` in `site/app.js` with `dataset.targetMode` fallback, clean pending-state reset on cancel/Escape, invocation through `window.setExerciseMode(target)`, and persistence via `saveOpsState()`.
  - Filtered on-screen Desktop Pop-Ups (`window.DesktopPopups.syncOverlayMode`) and all banners/views by the active mode (B1).

### 2. Silent Buttons & "Set & Log Start" (B3)
- **Root Cause:** Two separate suppression layers disabled all standard `showToast()` feedback:
  1. `site/styles.css` (~line 2218) applied `#toast, .toast { display: none !important; visibility: hidden !important; pointer-events: none !important; }` (from ARC-262).
  2. `renderActiveToast()` in `site/app.js` (~line 569) hid `#toast` whenever `opts.actionLabel` was not provided, turning all plain `showToast(msg)` calls into silent no-ops.
- **Fix:**
  - Restored clean visible bottom-right `#toast` styling in `site/styles.css` (hidden only when `.hidden` is present) and updated `renderActiveToast()` / `showToast()` in `site/app.js` so every `showToast()` call displays visible confirmation (auto-dismissing after 5s, dismissible immediately via `×`).
  - Updated `applyNamedExercise()` (`#btn-ex-apply-name`) with a visible inline error (`#ex-name-error`) when empty, visible inline confirmation (`#ex-name-status`) + visible toast when set, full-Zulu STARTEX entry in the Exercise Events Log, and persistence across reload.
  - Verified visible feedback for all listed controls: Sign Out; Monitoring (`Run Self-Test`, `Send Test Trap`, `Test OTLP`, `Columns`); API Server (`Reset`, `Save`); Installation (`Save Configuration`); Confirmation Messages (`Save Confirmation`).

### 3. `verify_v9_pwa.py` 501 Console Error Filter Investigation (B7)
- **Finding:** Confirmed via Playwright against Python's `SimpleHTTPRequestHandler` that `site/telemetry.js` (protected, untouched) issues `POST /api/telemetry/event` (and `pwa-companion.js` probes `/api/sessions`) on load. Python's built-in static `SimpleHTTPRequestHandler` does not implement `do_POST`, returning `HTTP 501 (Unsupported method ('POST'))` specifically for `/api/...` routes during the static HTTP / `file://` simulator fallback checks.
- **Fix:** Replaced the blanket `"501 (Unsupported method ('POST'))" not in m.text` check in `run_simulator_check()` with `_is_expected_static_fallback_501(msg, is_static_fallback)`, which ignores `501 (Unsupported method ('POST'))` **only** when running in static/file fallback mode **and** the failing request URL (`msg.location["url"]`) targets `/api/`. All Node-server checks (`run_browser_checks` and `run_v9_ux_regressions`) have no 501 filter and continue asserting strictly zero console errors.

### 4. `verify_arc275_waves.py` `PW-38` Update (B6)
- Updated `PW-38` in `verify_arc275_waves.py` so it asserts `#comp-voice-preview-panel` is visible with phonetic transcript (`SHEP-erd`) and duration readout (`Voice:`), while `#comp-voice-verify-wrap` / `#comp-voice-verify-chk` is **not** shown and `#comp-send-btn` is **not** disabled/blocked.

---

## Verification & Test Results

> Note: `node` is not installed on this Mac; Playwright verification ran against the Python `ThreadingHTTPServer` static fallback (`--static`), and Python syntax compilation (`py_compile`) passed on all modified/new test scripts. `verify_arc281_282.py` automatically launches `node server/index.js` via `PORT` env when Node is available.

- `python3 -m py_compile verify_arc281_282.py verify_v9_pwa.py verify_arc275_waves.py` — **PASS**
- `python3 verify_arc281_282.py --static` — **19/19 PASS** (0 console errors):
  - `GR-01-LICENSE` — PASS
  - `GR-02-COPYRIGHT` — PASS
  - `GR-03-UNTOUCHED` — PASS
  - `GR-04-NO-DESKTOP-ALERT` — PASS
  - `A1-NAMED-DEPENDENTS` — PASS
  - `A2-MARK-WHOLE-FAMILY-SAFE` — PASS (including reload persistence)
  - `A3-HIDE-DEPENDENTS` — PASS
  - `A4-TDY-LOCAL-FAMILY` — PASS (including `Include Dependents` targeting & combined hide checkboxes)
  - `B2-LIVE-TO-EXERCISE-WITH-ACTIVE` — PASS
  - `B1-EXERCISE-MODE-STRICT-ISOLATION` — PASS (Tiers 1–5, banners, pop-ups, Drafts, History, Scheduled, CAP Feeds, Accountability, Events Log)
  - `B2-STAY-IN-CURRENT-MODE` — PASS
  - `B2-SWITCH-TO-LIVE-OPS-WITH-ACTIVE-ALERTS` — PASS (at 1100×720 with 2 active alerts + pop-up overlays, plus reload persistence)
  - `B1-NO-EXERCISE-RECORDS-IN-LIVE-OPS` — PASS
  - `B3-SET-AND-LOG-START` — PASS (empty inline error, STARTEX full-Zulu log, visible confirmation, reload persistence)
  - `B3-ALL-8-CONTROLS-VISIBLE-FEEDBACK` — PASS (all 9 controls verified visibly rendered)
  - `B4-LOCAL-DATETIME-TO-FULL-ZULU` — PASS (STARTEX/ENDEX/Scheduled/Expiration `datetime-local` inputs + full `DD MMM YYYY HHMMZ` Zulu timestamps)
  - `B5-INLINE-AMENDMENTS-LIVE-AND-EXERCISE` — PASS (inline `Original:` + `Amended:` + Amendment # + full Zulu + controller + reason)
  - `B6-OPTIONAL-VOICE-PREVIEW` — PASS (optional panel + Play button visible, no checkbox gate, send opens confirm modal unblocked)
  - `ZERO-CONSOLE-ERRORS` — PASS
- Updated `PW-38` check (Playwright) — **PASS**
