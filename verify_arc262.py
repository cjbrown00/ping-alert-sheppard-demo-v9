#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""Comprehensive Playwright verification for ARC-262:
  1. Project Tour rename + standout color/outline button + mobile >= 36px
  2. Command Home #fpcon-module removed + clickable #topbar-fpcon-pill + modal Send FPCON Alert
  3. Separate, adjustable Exercise FPCON (independent from Live Ops, persisted & resettable)
  4. Template JSON Export (single & all) & Import (validation, duplicates, XSS safety, reload persistence)
  5. Upper-right #toast permanently hidden across all actions + inline Profile feedback
  6. Project Tour FPCON pill step + recipient Profile / Personal Accountability callout (desktop + mobile)
  7. QR rendering on #view-profile, 0 console/page/HTTP>=400 errors, 0px overflow across all viewports & themes
"""
import json
import os
import re
import sys
import tempfile
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8799"
ROOT = os.path.dirname(os.path.abspath(__file__))
CHROME_PATH = next(
    (p for p in ("/usr/bin/google-chrome", "/opt/google/chrome/chrome") if os.path.isfile(p)),
    None,
)

RESULTS = []


def check(name, ok, detail=""):
    RESULTS.append({"name": name, "ok": bool(ok), "detail": str(detail)})
    prefix = "[PASS]" if ok else "[FAIL]"
    suffix = f" — {detail}" if detail and not ok else (f" — {detail}" if detail else "")
    print(f"{prefix} {name}{suffix}", flush=True)


def launch_browser(pw):
    if CHROME_PATH:
        return pw.chromium.launch(executable_path=CHROME_PATH, args=["--no-sandbox"])
    return pw.chromium.launch(channel="chrome", args=["--no-sandbox"])


CONTRAST_JS = """(sel) => {
  const e = document.querySelector(sel);
  if (!e) return null;
  const parse = c => {
    const m = (c || '').match(/[\\d.]+/g);
    if (!m || m.length < 3) return {r:0,g:0,b:0,a:0};
    return {r:+m[0], g:+m[1], b:+m[2], a:m.length>3 ? +m[3] : 1};
  };
  const lum = c => {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  let bg = null, n = e;
  while (n) {
    const c = parse(getComputedStyle(n).backgroundColor);
    if (c.a > 0.99) { bg = c; break; }
    n = n.parentElement;
  }
  if (!bg) bg = {r:255,g:255,b:255,a:1};
  const fg = parse(getComputedStyle(e).color);
  const L1 = lum(fg), L2 = lum(bg);
  const ratio = Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100;
  return { ratio, fg: getComputedStyle(e).color, bg: `rgb(${bg.r}, ${bg.g}, ${bg.b})` };
}"""


def is_visible(pg, sel):
    return pg.evaluate(
        """(s) => {
          const e = document.querySelector(s);
          if (!e) return false;
          if (e.classList.contains('hidden')) return false;
          const cs = getComputedStyle(e);
          if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }""",
        sel,
    )


def toast_never_visible(pg):
    return not is_visible(pg, "#toast")


def overflow_px(pg):
    return pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")


def new_context_page(browser, w, h, theme="light", seen=True, mobile=False):
    ctx = browser.new_context(
        viewport={"width": w, "height": h},
        is_mobile=mobile,
        has_touch=mobile,
        accept_downloads=True,
    )
    init = f"try{{localStorage.setItem('pingalert_theme','{theme}');"
    if seen:
        init += "localStorage.setItem('pingalert_buyer_tour_seen','1');"
    init += "}catch(e){}"
    ctx.add_init_script(init)
    pg = ctx.new_page()
    errs = []
    http_errs = []
    pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
    pg.on("response", lambda r: http_errs.append(f"{r.status} {r.url}") if r.status >= 400 and BASE in r.url else None)
    pg.goto(BASE + "/", wait_until="networkidle")
    pg.wait_for_timeout(900)
    return ctx, pg, errs, http_errs


def switch_mode(pg, to_exercise):
    pg.click("#btn-mode-ex" if to_exercise else "#btn-mode-live")
    pg.wait_for_timeout(300)
    if is_visible(pg, "#modal-mode-switch"):
        pg.click("#mode-switch-confirm-btn")
        pg.wait_for_timeout(400)


def main():
    with sync_playwright() as pw:
        browser = launch_browser(pw)

        # ------------------------------------------------------------------
        # 1. Viewport x Theme matrix: Project Tour button, FPCON pill, no #fpcon-module, overflow, errors
        # ------------------------------------------------------------------
        matrix = [
            (1440, 900, False),
            (1366, 768, False),
            (1024, 768, False),
            (390, 844, True),
        ]
        for (w, h, mobile) in matrix:
            for theme in ("light", "dark"):
                tag = f"{w}x{h}-{theme}"
                ctx, pg, errs, http_errs = new_context_page(browser, w, h, theme=theme, seen=False, mobile=mobile)
                pg.wait_for_timeout(600)

                # Req 1: No visible "Buyer" label anywhere in tour UI
                labels = pg.evaluate("""() => {
                  const btn = document.getElementById('btn-header-buyer-tour');
                  const wel = document.getElementById('buyer-tour-welcome');
                  const startBtn = document.getElementById('btn-tour-welcome-start');
                  const card = document.getElementById('buyer-tour-card');
                  const exitBtn = document.getElementById('btn-tour-exit');
                  const pill = document.getElementById('buyer-tour-paused-pill');
                  const pillExit = pill ? pill.querySelector('.tour-paused-exit') : null;
                  const lab = btn.querySelector('.tour-cta-label');
                  const sh = btn.querySelector('.tour-cta-short');
                  const cs = getComputedStyle(btn);
                  const r = btn.getBoundingClientRect();
                  const otherBgs = ['#btn-mode-live', '#btn-mode-ex', '#btn-sync-toggle', '#topbar-fpcon-pill', '.topbar-right .btn-primary']
                    .map(s => { const e = document.querySelector(s); return e ? getComputedStyle(e).backgroundColor : null; });
                  return {
                    btnText: btn.innerText.trim(),
                    btnAria: btn.getAttribute('aria-label') || '',
                    btnTitle: btn.getAttribute('title') || '',
                    labVis: lab ? getComputedStyle(lab).display !== 'none' : false,
                    shortVis: sh ? getComputedStyle(sh).display !== 'none' : false,
                    btnBg: cs.backgroundColor,
                    btnOutlineStyle: cs.outlineStyle,
                    btnOutlineW: parseFloat(cs.outlineWidth) || 0,
                    btnOutlineOffset: parseFloat(cs.outlineOffset) || 0,
                    btnH: Math.round(r.height),
                    otherBgs,
                    welText: wel ? wel.innerText.trim() : '',
                    startText: startBtn ? startBtn.innerText.trim() : '',
                    cardAria: card ? (card.getAttribute('aria-label') || '') : '',
                    exitAria: exitBtn ? (exitBtn.getAttribute('aria-label') || '') : '',
                    pillText: pill ? pill.textContent.trim() : '',
                    pillExitAria: pillExit ? (pillExit.getAttribute('aria-label') || '') : ''
                  };
                }""")
                no_buyer = all(
                    "buyer" not in str(labels[k]).lower()
                    for k in ("btnText", "btnAria", "btnTitle", "welText", "startText", "cardAria", "exitAria", "pillText", "pillExitAria")
                )
                label_ok = (
                    (labels["btnText"] == "Tour" and labels["shortVis"])
                    if mobile
                    else ("Project Tour" in labels["btnText"] and labels["labVis"])
                )
                check(
                    f"[{tag}] Req1 Project Tour relabeled everywhere (no 'Buyer') + label visible",
                    no_buyer and label_ok and labels["startText"] == "Start Project Tour",
                    json.dumps({k: labels[k] for k in ("btnText", "btnAria", "startText", "cardAria")}),
                )

                cta_contrast = pg.evaluate(CONTRAST_JS, "#btn-header-buyer-tour")
                distinct_bg = labels["btnBg"] not in labels["otherBgs"]
                outline_ok = labels["btnOutlineStyle"] == "solid" and labels["btnOutlineW"] >= 2 and labels["btnOutlineOffset"] >= 1
                check(
                    f"[{tag}] Req1 Project Tour button distinct color + 2px outline + contrast >= 4.5 + h >= 36",
                    distinct_bg and outline_ok and cta_contrast and cta_contrast["ratio"] >= 4.5 and labels["btnH"] >= 36,
                    f"bg={labels['btnBg']} outline={labels['btnOutlineW']}px/{labels['btnOutlineStyle']}/off={labels['btnOutlineOffset']} contrast={cta_contrast} h={labels['btnH']}",
                )

                # Req 2: #fpcon-module removed, #home-action-needed full width, #topbar-fpcon-pill visible & clickable
                home_fp = pg.evaluate("""() => {
                  const mod = document.getElementById('fpcon-module');
                  const scale = document.getElementById('fpcon-scale');
                  const grid = document.querySelector('.home-ops-top-grid');
                  const an = document.getElementById('home-action-needed');
                  const pill = document.getElementById('topbar-fpcon-pill');
                  const pr = pill ? pill.getBoundingClientRect() : null;
                  return {
                    hasMod: !!mod,
                    hasScale: !!scale,
                    gridW: grid ? Math.round(grid.getBoundingClientRect().width) : 0,
                    anW: an ? Math.round(an.getBoundingClientRect().width) : 0,
                    pillVis: !!pill && getComputedStyle(pill).display !== 'none' && pr.width > 0 && pr.height > 0,
                    pillH: pr ? Math.round(pr.height) : 0,
                    pillText: pill ? pill.innerText.replace(/\\s+/g, ' ').trim() : ''
                  };
                }""")
                # ARC-268 supersedes ARC-262's desktop full-width rule: #home-action-needed is
                # content-fit (width: fit-content) on desktop and stays full width only on
                # mobile (<= 680px, where CSS sets width: 100%).
                if mobile:
                    full_w_ok = home_fp["gridW"] > 0 and abs(home_fp["gridW"] - home_fp["anW"]) <= 4
                else:
                    full_w_ok = (home_fp["gridW"] > 0 and 0 < home_fp["anW"] <= home_fp["gridW"]
                                 and home_fp["anW"] < home_fp["gridW"] * 0.9)
                mobile_h_ok = (home_fp["pillH"] >= 36) if mobile else (home_fp["pillH"] >= 28)
                check(
                    f"[{tag}] Req2 #fpcon-module removed, Action Needed {'full width' if mobile else 'content-fit (ARC-268)'}, #topbar-fpcon-pill visible",
                    not home_fp["hasMod"] and not home_fp["hasScale"] and full_w_ok and home_fp["pillVis"] and mobile_h_ok,
                    json.dumps(home_fp),
                )

                # Check overflow + errors
                ov = overflow_px(pg)
                check(
                    f"[{tag}] 0px horizontal overflow + 0 console/page/HTTP>=400 errors",
                    ov <= 0 and len(errs) == 0 and len(http_errs) == 0,
                    f"overflow={ov} errs={errs[:3]} http={http_errs[:3]}",
                )
                ctx.close()

        # ------------------------------------------------------------------
        # 2. Req 2 & 3: FPCON modal controls, Send FPCON Alert, Live vs Exercise FPCON independence, persistence & reset
        # ------------------------------------------------------------------
        ctx, pg, errs, http_errs = new_context_page(browser, 1440, 900, theme="light", seen=True)

        # Contrast check for all 5 FPCON levels in Light & Dark (Live + Exercise)
        for theme in ("light", "dark"):
            pg.evaluate(f"document.documentElement.setAttribute('data-theme','{theme}')")
            for is_ex in (False, True):
                pg.evaluate(f"setExerciseMode({'true' if is_ex else 'false'}, true)")
                for lvl in ("NORMAL", "ALPHA", "BRAVO", "CHARLIE", "DELTA"):
                    pg.evaluate(f"state.{'exerciseFpcon' if is_ex else 'fpcon'}.level = '{lvl}'; renderFpconModule();")
                    c = pg.evaluate(CONTRAST_JS, "#topbar-fpcon-pill")
                    check(
                        f"Req3 FPCON pill contrast ({theme}, {'EX' if is_ex else 'LIVE'}, {lvl}) >= 4.5",
                        c and c["ratio"] >= 4.5,
                        str(c),
                    )
        # Restore defaults before interactive test
        pg.evaluate("document.documentElement.setAttribute('data-theme','light'); setExerciseMode(false, true); state.fpcon.level='BRAVO'; state.exerciseFpcon.level='BRAVO'; renderFpconModule();")
        pg.wait_for_timeout(200)

        # Open FPCON modal via header pill in Live Ops
        pg.click("#topbar-fpcon-pill")
        pg.wait_for_timeout(300)
        live_modal = pg.evaluate("""() => ({
          open: document.getElementById('modal-fpcon').classList.contains('open'),
          title: document.getElementById('fpcon-modal-title').textContent.trim(),
          exBadgeVis: !document.getElementById('fpcon-modal-mode-badge').classList.contains('hidden'),
          hasSendBtn: !!document.getElementById('btn-fpcon-modal-send-alert'),
          sendBtnText: (document.getElementById('btn-fpcon-modal-send-alert')||{}).textContent.trim()
        })""")
        check(
            "Req2 Live FPCON modal opens from #topbar-fpcon-pill with Send FPCON Alert button",
            live_modal["open"] and not live_modal["exBadgeVis"] and live_modal["hasSendBtn"] and "Send FPCON Alert" in live_modal["sendBtnText"],
            json.dumps(live_modal),
        )

        # Change Live FPCON to CHARLIE
        live_log_before = pg.evaluate("liveEventsLog.length")
        ex_log_before = pg.evaluate("exerciseEventsLog.length")
        pg.select_option("#fpcon-new-level", "CHARLIE")
        pg.fill("#fpcon-change-reason", "Live Ops security posture increase")
        pg.click("#btn-confirm-fpcon")
        pg.wait_for_timeout(350)
        after_live = pg.evaluate("""() => ({
          pill: document.getElementById('topbar-fpcon-val').textContent.trim(),
          strip: document.getElementById('home-fpcon-val').textContent.trim(),
          liveLvl: state.fpcon.level,
          exLvl: state.exerciseFpcon.level,
          liveLogLen: liveEventsLog.length,
          exLogLen: exerciseEventsLog.length,
          lastLive: liveEventsLog[liveEventsLog.length - 1].text
        })""")
        check(
            "Req2/3 Live FPCON updated to CHARLIE without affecting Exercise FPCON or Exercise Log + toast hidden",
            after_live["pill"] == "CHARLIE"
            and after_live["strip"] == "Charlie"
            and after_live["liveLvl"] == "CHARLIE"
            and after_live["exLvl"] == "BRAVO"
            and after_live["liveLogLen"] == live_log_before + 1
            and after_live["exLogLen"] == ex_log_before
            and toast_never_visible(pg),
            json.dumps(after_live),
        )

        # Click Send FPCON Alert from Live modal
        pg.click("#topbar-fpcon-pill")
        pg.wait_for_timeout(250)
        pg.click("#btn-fpcon-modal-send-alert")
        pg.wait_for_timeout(350)
        launch_live = pg.evaluate("""() => ({
          fpOpen: document.getElementById('modal-fpcon').classList.contains('open'),
          launchOpen: document.getElementById('modal-launch').classList.contains('open'),
          title: document.getElementById('launch-title').textContent.trim(),
          scName: document.getElementById('launch-sc-name').textContent.trim(),
          zone: document.getElementById('launch-sc-zone').textContent.trim()
        })""")
        check(
            "Req2 Send FPCON Alert closes FPCON modal and opens FPCON launch gate with Live CHARLIE context",
            not launch_live["fpOpen"] and launch_live["launchOpen"] and "CHARLIE" in launch_live["scName"] and "Live FPCON: CHARLIE" in launch_live["zone"],
            json.dumps(launch_live),
        )
        pg.evaluate("closeModal('modal-launch')")
        pg.wait_for_timeout(200)

        # Switch to Exercise mode -> pill must show Exercise FPCON (BRAVO, not Live CHARLIE)
        switch_mode(pg, True)
        ex_pill = pg.evaluate("""() => ({
          lbl: document.getElementById('topbar-fpcon-lbl').innerText.trim(),
          val: document.getElementById('topbar-fpcon-val').textContent.trim(),
          hasExCls: document.getElementById('topbar-fpcon-pill').classList.contains('fpcon-mode-exercise'),
          stripLbl: document.getElementById('home-fpcon-label').textContent.trim(),
          stripVal: document.getElementById('home-fpcon-val').textContent.trim()
        })""")
        check(
            "Req3 Exercise mode shows independent Exercise FPCON (BRAVO) with EXERCISE label & styling + toast hidden",
            ("EXERCISE" in ex_pill["lbl"] or "EX" in ex_pill["lbl"])
            and ex_pill["val"] == "BRAVO"
            and ex_pill["hasExCls"]
            and ex_pill["stripVal"] == "Bravo"
            and toast_never_visible(pg),
            json.dumps(ex_pill),
        )

        # Open Exercise FPCON modal and change Exercise FPCON to DELTA
        live_log_before2 = pg.evaluate("liveEventsLog.length")
        ex_log_before2 = pg.evaluate("exerciseEventsLog.length")
        pg.click("#topbar-fpcon-pill")
        pg.wait_for_timeout(300)
        ex_modal = pg.evaluate("""() => ({
          open: document.getElementById('modal-fpcon').classList.contains('open'),
          title: document.getElementById('fpcon-modal-title').textContent.trim(),
          exBadgeVis: !document.getElementById('fpcon-modal-mode-badge').classList.contains('hidden'),
          exBadgeTxt: document.getElementById('fpcon-modal-mode-badge').textContent.trim(),
          sendBtnTxt: document.getElementById('btn-fpcon-modal-send-alert').textContent.trim()
        })""")
        check(
            "Req3 Exercise FPCON modal titled 'Change Exercise FPCON' with EXERCISE FPCON indicator",
            ex_modal["open"] and ex_modal["title"] == "Change Exercise FPCON" and ex_modal["exBadgeVis"] and "EXERCISE FPCON" in ex_modal["exBadgeTxt"],
            json.dumps(ex_modal),
        )
        pg.select_option("#fpcon-new-level", "DELTA")
        pg.fill("#fpcon-change-reason", "Exercise inject — simulated elevated threat")
        pg.click("#btn-confirm-fpcon")
        pg.wait_for_timeout(350)
        after_ex = pg.evaluate("""() => ({
          pill: document.getElementById('topbar-fpcon-val').textContent.trim(),
          liveLvl: state.fpcon.level,
          exLvl: state.exerciseFpcon.level,
          liveLogLen: liveEventsLog.length,
          exLogLen: exerciseEventsLog.length,
          lastEx: exerciseEventsLog[exerciseEventsLog.length - 1].text
        })""")
        check(
            "Req3 Exercise FPCON changed to DELTA without altering Live CHARLIE, logged ONLY to Exercise Events Log",
            after_ex["pill"] == "DELTA"
            and after_ex["liveLvl"] == "CHARLIE"
            and after_ex["exLvl"] == "DELTA"
            and after_ex["liveLogLen"] == live_log_before2
            and after_ex["exLogLen"] == ex_log_before2 + 1
            and "DELTA" in after_ex["lastEx"]
            and toast_never_visible(pg),
            json.dumps(after_ex),
        )

        # Send Exercise FPCON Alert from modal
        pg.click("#topbar-fpcon-pill")
        pg.wait_for_timeout(250)
        pg.click("#btn-fpcon-modal-send-alert")
        pg.wait_for_timeout(350)
        launch_ex = pg.evaluate("""() => ({
          open: document.getElementById('modal-launch').classList.contains('open'),
          pill: document.getElementById('launch-pill').textContent.trim(),
          scName: document.getElementById('launch-sc-name').textContent.trim(),
          zone: document.getElementById('launch-sc-zone').textContent.trim()
        })""")
        check(
            "Req3 Send Exercise FPCON Alert opens EXERCISE launch gate with DELTA context",
            launch_ex["open"] and launch_ex["pill"] == "EXERCISE" and "DELTA" in launch_ex["scName"] and "Exercise FPCON: DELTA" in launch_ex["zone"],
            json.dumps(launch_ex),
        )
        pg.evaluate("closeModal('modal-launch')")
        pg.wait_for_timeout(200)

        # Toggle back to Live Ops -> pill returns to CHARLIE; reload -> both persist
        switch_mode(pg, False)
        back_live = pg.evaluate("({pill:document.getElementById('topbar-fpcon-val').textContent.trim(), exCls:document.getElementById('topbar-fpcon-pill').classList.contains('fpcon-mode-exercise'), exLvl:state.exerciseFpcon.level})")
        check(
            "Req3 Switching Exercise -> Live restores Live CHARLIE and preserves Exercise DELTA",
            back_live["pill"] == "CHARLIE" and not back_live["exCls"] and back_live["exLvl"] == "DELTA",
            json.dumps(back_live),
        )

        pg.reload(wait_until="networkidle")
        pg.wait_for_timeout(700)
        reloaded_fp = pg.evaluate("({live:state.fpcon.level, ex:state.exerciseFpcon.level, pill:document.getElementById('topbar-fpcon-val').textContent.trim()})")
        check(
            "Req3 Live and Exercise FPCON persist across page reload",
            reloaded_fp["live"] == "CHARLIE" and reloaded_fp["ex"] == "DELTA" and reloaded_fp["pill"] == "CHARLIE",
            json.dumps(reloaded_fp),
        )

        # ------------------------------------------------------------------
        # 3. Req 4: Template Export & Import (valid, invalid, duplicates, XSS, reload, reset)
        # ------------------------------------------------------------------
        pg.click('.nav-item[data-view="templates"]')
        pg.wait_for_timeout(400)
        tpl_btns = pg.evaluate("""() => ({
          imp: !!document.getElementById('btn-import-template'),
          impFile: !!document.getElementById('tpl-import-file'),
          expAll: !!document.getElementById('btn-export-templates-all'),
          rowExp: document.querySelectorAll('#templates-tbody button').length
        })""")
        check(
            "Req4 Templates view has Import Template, Export All Templates, and per-row Export buttons",
            tpl_btns["imp"] and tpl_btns["impFile"] and tpl_btns["expAll"] and tpl_btns["rowExp"] >= 8,
            json.dumps(tpl_btns),
        )

        # Test Export single template
        with pg.expect_download() as dl_single_info:
            pg.locator('#templates-tbody button', has_text="Export").first.click()
        dl_single = dl_single_info.value
        single_path = dl_single.path()
        single_json = json.loads(open(single_path, "r", encoding="utf-8").read())
        check(
            "Req4 Single template export downloads valid JSON in ping-alert-template format",
            dl_single.suggested_filename.startswith("PingAlert_Template_")
            and dl_single.suggested_filename.endswith(".json")
            and single_json.get("format") == "ping-alert-template"
            and single_json.get("version") == 1
            and isinstance(single_json.get("templates"), list)
            and len(single_json["templates"]) == 1,
            f"file={dl_single.suggested_filename} keys={list(single_json.keys())}",
        )

        # Test Export All Templates
        with pg.expect_download() as dl_all_info:
            pg.click("#btn-export-templates-all")
        dl_all = dl_all_info.value
        all_json = json.loads(open(dl_all.path(), "r", encoding="utf-8").read())
        check(
            "Req4 Export All Templates downloads valid JSON containing all templates",
            dl_all.suggested_filename == "PingAlert_Templates_All.json"
            and all_json.get("format") == "ping-alert-template"
            and len(all_json.get("templates", [])) == 4,
            f"file={dl_all.suggested_filename} count={len(all_json.get('templates', []))}",
        )

        # Test Import: re-importing exported single template handles duplicate ID & duplicate Name
        with tempfile.TemporaryDirectory() as tmpdir:
            dup_file = os.path.join(tmpdir, "dup.json")
            with open(dup_file, "w", encoding="utf-8") as f:
                json.dump(single_json, f)
            pg.set_input_files("#tpl-import-file", dup_file)
            pg.wait_for_timeout(400)
            dup_res = pg.evaluate("""() => ({
              count: templates.length,
              top: templates[0],
              idsUnique: new Set(templates.map(t => t.id)).size === templates.length,
              status: document.getElementById('tpl-io-status').textContent.trim(),
              statusVis: !document.getElementById('tpl-io-status').classList.contains('hidden'),
              selOpts: [...document.querySelectorAll('#comp-template-sel option')].map(o => o.textContent),
              wbCnt: document.getElementById('comp-wb-tpl-cnt').textContent.trim()
            })""")
            check(
                "Req4 Importing duplicate template assigns new ID, appends '(Imported)', updates library & composer, no toast",
                dup_res["count"] == 5
                and dup_res["idsUnique"]
                and "(Imported)" in dup_res["top"]["name"]
                and dup_res["statusVis"]
                and dup_res["wbCnt"] == "5"
                and any("(Imported)" in o for o in dup_res["selOpts"])
                and toast_never_visible(pg),
                json.dumps(dup_res),
            )

            # Test Import: single template object with HTML payload (XSS escaping check)
            xss_file = os.path.join(tmpdir, "xss.json")
            with open(xss_file, "w", encoding="utf-8") as f:
                json.dump(
                    {
                        "name": 'Mutual Aid <img src=x onerror="window.__xss=1">',
                        "priority": "Urgent",
                        "message": "For Sheppard AFB. <b>Mutual aid</b> activation test.",
                    },
                    f,
                )
            pg.set_input_files("#tpl-import-file", xss_file)
            pg.wait_for_timeout(400)
            xss_res = pg.evaluate("""() => ({
              count: templates.length,
              xssRan: !!window.__xss,
              injectedImg: document.querySelectorAll('#templates-tbody img').length,
              hasEscapedText: document.getElementById('templates-tbody').textContent.includes('<img src=x')
            })""")
            check(
                "Req4 Single-object import works & safely escapes HTML/XSS",
                xss_res["count"] == 6 and not xss_res["xssRan"] and xss_res["injectedImg"] == 0 and xss_res["hasEscapedText"],
                json.dumps(xss_res),
            )

            # Test Import: invalid JSON rejected cleanly with inline error
            bad_file = os.path.join(tmpdir, "bad.json")
            with open(bad_file, "w", encoding="utf-8") as f:
                f.write("{not valid json")
            pg.set_input_files("#tpl-import-file", bad_file)
            pg.wait_for_timeout(300)
            bad_res = pg.evaluate("""() => ({
              count: templates.length,
              role: document.getElementById('tpl-io-status').getAttribute('role'),
              errCls: document.getElementById('tpl-io-status').classList.contains('is-error'),
              msg: document.getElementById('tpl-io-status').textContent.trim()
            })""")
            check(
                "Req4 Invalid JSON rejected with inline role=alert error without mutating library",
                bad_res["count"] == 6 and bad_res["role"] == "alert" and bad_res["errCls"] and "valid JSON" in bad_res["msg"],
                json.dumps(bad_res),
            )

            # Test Import: missing required fields rejected cleanly
            empty_file = os.path.join(tmpdir, "missing.json")
            with open(empty_file, "w", encoding="utf-8") as f:
                json.dump({"format": "ping-alert-template", "version": 1, "templates": [{"name": "No Body"}]}, f)
            pg.set_input_files("#tpl-import-file", empty_file)
            pg.wait_for_timeout(300)
            miss_res = pg.evaluate("""() => ({
              count: templates.length,
              errCls: document.getElementById('tpl-io-status').classList.contains('is-error'),
              msg: document.getElementById('tpl-io-status').textContent.trim()
            })""")
            check(
                "Req4 Template missing message rejected cleanly with inline error",
                miss_res["count"] == 6 and miss_res["errCls"] and "missing" in miss_res["msg"].lower(),
                json.dumps(miss_res),
            )

        # Reload persistence of imported templates
        pg.reload(wait_until="networkidle")
        pg.wait_for_timeout(700)
        tpl_after_reload = pg.evaluate("templates.length")
        check("Req4 Imported templates persist across page reload", tpl_after_reload == 6, f"count={tpl_after_reload}")

        # ------------------------------------------------------------------
        # 4. Req 5 & QR: Profile page QR, inline status on Copy Link / Test Push / Regenerate, Launch + All Clear -> #toast NEVER visible
        # ------------------------------------------------------------------
        pg.click("#btn-sidebar-profile")
        pg.wait_for_timeout(800)
        qr_info = pg.evaluate("""() => {
          const box = document.getElementById('pwa-qr-container');
          return {
            active: document.getElementById('view-profile').classList.contains('active'),
            hasSvg: !!(box && box.querySelector('svg')),
            qrText: box ? box.getAttribute('data-qr-text') : '',
            code: (document.getElementById('pwa-pair-code')||{}).textContent.trim()
          };
        }""")
        check(
            "QR renders properly on #view-profile with valid pairing code & URL",
            qr_info["active"] and qr_info["hasSvg"] and "/mobile/?pair=" in qr_info["qrText"] and len(qr_info["code"]) == 6,
            json.dumps(qr_info),
        )

        # Copy link -> inline status visible, #toast hidden
        pg.click("#pwa-btn-copy-link")
        pg.wait_for_timeout(300)
        copy_status = pg.evaluate("""() => ({
          vis: !document.getElementById('pwa-inline-status').classList.contains('hidden'),
          txt: document.getElementById('pwa-inline-status').textContent.trim(),
          lastToast: window.__lastToastMsg || ''
        })""")
        check(
            "Req5 Profile Copy Link shows inline status and keeps #toast hidden",
            copy_status["vis"] and len(copy_status["txt"]) > 0 and toast_never_visible(pg),
            json.dumps(copy_status),
        )

        # Send Test Push with 0 devices -> inline status visible, #toast hidden
        pg.click("#pwa-btn-test-push")
        pg.wait_for_timeout(300)
        push_status = pg.evaluate("document.getElementById('pwa-inline-status').textContent.trim()")
        check(
            "Req5 Profile Send Test Push (0 devices) shows inline status and keeps #toast hidden",
            "No paired devices" in push_status and toast_never_visible(pg),
            push_status,
        )

        # Launch & clear an alert -> #toast NEVER visible
        pg.click('.nav-item[data-view="home"]')
        pg.wait_for_timeout(300)
        pg.locator("#home-scenarios-grid .scenario-card button").first.click()
        pg.wait_for_timeout(300)
        pg.check("#launch-verify-chk")
        pg.click("#launch-confirm-btn")
        pg.wait_for_timeout(500)
        toast_after_launch = toast_never_visible(pg)
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(200)
        pg.click("#banner-all-clear-btn")
        pg.wait_for_timeout(300)
        pg.check("#cancel-verify-chk")
        pg.click("#cancel-confirm-btn")
        pg.wait_for_timeout(400)
        toast_after_clear = toast_never_visible(pg)
        check(
            "Req5 #toast never visible after alert launch and All Clear",
            toast_after_launch and toast_after_clear,
            f"afterLaunch={toast_after_launch} afterClear={toast_after_clear}",
        )

        # Reset Demo State resets Exercise FPCON + imported templates back to defaults
        pg.click("#btn-sidebar-profile")
        pg.wait_for_timeout(300)
        pg.click("#btn-reset-demo")
        pg.wait_for_timeout(300)
        pg.fill("#dest-input", "CONFIRM")
        with pg.expect_navigation(wait_until="networkidle"):
            pg.click("#dest-btn")
        pg.wait_for_timeout(700)
        after_reset = pg.evaluate("({live:state.fpcon.level, ex:state.exerciseFpcon.level, tplCnt:templates.length})")
        check(
            "Req3/4 Reset Demo State restores default Live/Exercise FPCON (BRAVO) and default templates (4)",
            after_reset["live"] == "BRAVO" and after_reset["ex"] == "BRAVO" and after_reset["tplCnt"] == 4,
            json.dumps(after_reset),
        )
        check("Interactive flow 0 console/page/HTTP>=400 errors", len(errs) == 0 and len(http_errs) == 0, f"errs={errs} http={http_errs}")
        ctx.close()

        # ------------------------------------------------------------------
        # 5. Req 6: Project Tour FPCON pill step + recipient Profile & Personal Accountability callout (desktop + mobile)
        # ------------------------------------------------------------------
        for (w, h, mobile) in ((1366, 768, False), (390, 844, True)):
            tag = f"tour-{w}x{h}"
            ctx, pg, errs, http_errs = new_context_page(browser, w, h, theme="light", seen=True, mobile=mobile)
            pg.click("#btn-header-buyer-tour")
            pg.wait_for_timeout(700)

            all_copy = []
            fpcon_step_ok = False
            step_overlaps = 0
            total_steps = pg.evaluate("BUYER_TOUR_STEPS.length")
            for idx in range(total_steps):
                pg.wait_for_timeout(550)
                st = pg.evaluate("""(i) => {
                  const s = BUYER_TOUR_STEPS[i];
                  const t = document.querySelector(s.selector);
                  const c = document.getElementById('buyer-tour-card');
                  const tr = t ? t.getBoundingClientRect() : null;
                  const cr = c ? c.getBoundingClientRect() : null;
                  const ov = (tr && cr) ? Math.max(0, Math.min(tr.right, cr.right) - Math.max(tr.left, cr.left)) * Math.max(0, Math.min(tr.bottom, cr.bottom) - Math.max(tr.top, cr.top)) : -1;
                  return {
                    sel: s.selector,
                    title: document.getElementById('tour-step-title').textContent.trim(),
                    desc: document.getElementById('tour-step-desc').textContent.trim(),
                    badge: document.getElementById('tour-step-badge').textContent.trim(),
                    tVis: !!t && getComputedStyle(t).display !== 'none' && tr.width > 0 && tr.height > 0,
                    tHighlight: !!t && t.classList.contains('tour-highlight'),
                    ov: Math.round(ov)
                  };
                }""", idx)
                all_copy.append(st["title"] + " " + st["desc"])
                if st["sel"] == "#topbar-fpcon-pill":
                    fpcon_step_ok = (
                        st["tVis"]
                        and st["tHighlight"]
                        and st["ov"] == 0
                        and "FPCON" in st["title"]
                        and "Exercise FPCON" in st["desc"]
                        and "FPCON alert" in st["desc"]
                    )
                if st["ov"] != 0:
                    step_overlaps += 1
                if idx < total_steps - 1:
                    pg.click("#btn-tour-next")

            # Back + Exit check
            pg.click("#btn-tour-back")
            pg.wait_for_timeout(350)
            back_badge = pg.inner_text("#tour-step-badge").strip()
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(300)
            exited = not is_visible(pg, "#buyer-tour-card")

            joined = " ".join(all_copy)
            required_phrases = [
                "Profile page",
                "Personal Accountability",
                "dependents",
                "status and location",
                "mobile app",
                "desktop",
            ]
            missing_phrases = [p for p in required_phrases if p.lower() not in joined.lower()]
            check(
                f"[{tag}] Req6 Project Tour highlights visible #topbar-fpcon-pill with 0 overlap",
                fpcon_step_ok,
                f"totalSteps={total_steps} fpconStepOk={fpcon_step_ok}",
            )
            check(
                f"[{tag}] Req6 Project Tour includes recipient Profile & Personal Accountability callout phrases",
                len(missing_phrases) == 0,
                f"missing={missing_phrases}",
            )
            check(
                f"[{tag}] Req6 Project Tour end-to-end Next/Back/Esc with 0 target overlaps & 0 errors",
                back_badge == f"Step {total_steps - 1} of {total_steps}"
                and exited
                and step_overlaps == 0
                and len(errs) == 0
                and len(http_errs) == 0
                and overflow_px(pg) <= 0,
                f"back={back_badge} exited={exited} overlaps={step_overlaps} errs={errs} ov={overflow_px(pg)}",
            )
            ctx.close()

        browser.close()

    passed = sum(1 for r in RESULTS if r["ok"])
    failed = [r for r in RESULTS if not r["ok"]]
    print(f"\nARC-262 VERIFICATION SUMMARY: {passed}/{len(RESULTS)} passed, {len(failed)} failed")
    if failed:
        for f in failed:
            print(f"  FAIL: {f['name']} — {f['detail']}")
        sys.exit(1)


if __name__ == "__main__":
    main()
