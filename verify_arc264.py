#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""Playwright verification for ARC-264 (Re-scoped):
Google Translate-powered bilingual alerts (en + de/ja/ko/it/es),
100% English console UI, live async preview, and attribution.

Usage: python3 verify_arc264.py BASE_URL [OUTDIR]
"""

import os
import re
import sys
import tempfile
from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8799").rstrip("/")
OUTDIR = sys.argv[2] if len(sys.argv) > 2 else os.path.join(tempfile.gettempdir(), "arc264-verify")
os.makedirs(OUTDIR, exist_ok=True)

CHROME_PATH = "/usr/bin/google-chrome" if os.path.isfile("/usr/bin/google-chrome") else None

LANGS = ["de", "ja", "ko", "it", "es"]
BRACKET_TAG_RE = re.compile(
    r"\[(Deutsch|Español|Italiano|日本語|한국어|German|Spanish|Italian|Japanese|Korean)\]",
    re.I,
)
ATTRIBUTION = "Translated via Google Translate"

SCRIPT_CHECKS = {
    "ja": lambda s: bool(re.search(r"[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9faf]", s)),
    "ko": lambda s: bool(re.search(r"[\uac00-\ud7af]", s)),
    "de": lambda s: bool(
        re.search(r"[äöüß]|\b(Für|Das|Die|Der|ist|bis|auf|und|zum|nach|Gebäude|Nordtor|Sicherheit|Warnung|Schutz|sofort|Evakuier|Schließung|Unwetter|Tornado|Alarm|Bereich|Sektor|Übung|Achtung|Rauch|Feuer|Stützpunkt|Anweisung)\b", s, re.I)
    ),
    "it": lambda s: bool(
        re.search(r"[àèéìòù’]|\b(Per|Il|La|Lo|è|fino|tutti|verso|Edificio|sicurezza|Ingresso|chiuso|avviso|immediatamente|riparo|Allerta|allarme|Evacuare|Settore|Attenzione|Fumo|fuoco|operazioni|seguire)\b", s, re.I)
    ),
    "es": lambda s: bool(
        re.search(r"[áéíóúñ¿¡]|\b(Para|El|La|Los|Las|está|hasta|todos|hacia|Edificio|seguridad|Puerta|cerrad|aviso|inmediato|inmediatamente|refugi|Alerta|alarma|Evac|Sector|Atención|Humo|fuego|operaciones|siga)\b", s, re.I)
    ),
}

RESULTS = []
UPSTREAM_502_URLS = []


def check(name, ok, detail=""):
    RESULTS.append({"name": name, "ok": bool(ok), "detail": str(detail)})
    prefix = "PASS" if ok else "FAIL"
    suffix = f" — {detail}" if detail else ""
    print(f"[{prefix}] {name}{suffix}", flush=True)


def launch_browser(pw):
    if CHROME_PATH:
        return pw.chromium.launch(executable_path=CHROME_PATH, args=["--no-sandbox"])
    return pw.chromium.launch(channel="chrome", args=["--no-sandbox"])


def new_page(browser, w, h, theme="light", mobile=False):
    ctx = browser.new_context(
        viewport={"width": w, "height": h},
        is_mobile=mobile,
        has_touch=mobile,
    )
    ctx.add_init_script(
        f"try{{localStorage.setItem('pingalert_theme','{theme}');"
        "localStorage.setItem('pingalert_buyer_tour_seen','1');}catch(e){}"
    )
    pg = ctx.new_page()
    errs = []
    http_errs = []

    def on_console(m):
        if m.type == "error":
            if "502" in m.text and "/api/translate" in m.text:
                return
            errs.append("console:" + m.text)

    def on_response(r):
        if r.status >= 400 and BASE in r.url:
            if r.status == 502 and "/api/translate" in r.url:
                UPSTREAM_502_URLS.append(f"{r.status} {r.url}")
            else:
                http_errs.append(f"{r.status} {r.url}")

    pg.on("console", on_console)
    pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
    pg.on("response", on_response)
    pg.goto(BASE + "/", wait_until="networkidle")
    pg.wait_for_timeout(500)
    return ctx, pg, errs, http_errs


def overflow_px(pg):
    return pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")


def wait_no_loading(pg, root_sel, timeout_ms=10000):
    pg.wait_for_function(
        """(sel) => {
          const root = document.querySelector(sel);
          if (!root) return false;
          const loaders = Array.from(root.querySelectorAll('[data-trans-status="loading"]'));
          return loaders.every(el => el.classList.contains('hidden') || el.offsetParent === null);
        }""",
        arg=root_sel,
        timeout=timeout_ms,
    )


def get_preview_card(pg, lang):
    return pg.evaluate(
        """(lc) => {
          const card = document.querySelector(`#comp-trans-preview [data-preview-lang="${lc}"]`);
          if (!card) return null;
          const h = card.querySelector('[data-preview-field="headline"]');
          const d = card.querySelector('[data-preview-field="duty"]');
          const p = card.querySelector('[data-preview-field="personal"]');
          return {
            full: card.innerText.trim(),
            headline: h ? h.textContent.trim() : '',
            duty: d ? d.textContent.trim() : '',
            personal: p ? p.textContent.trim() : ''
          };
        }""",
        lang,
    )


def verify_real_translation(lang, headline, duty, en_headline, en_duty):
    if not headline or not duty:
        return False, "empty translated headline or duty"
    combined = f"{headline} {duty}"
    if BRACKET_TAG_RE.search(combined):
        return False, f"bracket tag leaked: {combined[:120]}"
    if headline.strip().lower() == en_headline.strip().lower():
        return False, f"headline identical to English: {headline}"
    if duty.strip().lower() == en_duty.strip().lower():
        return False, f"duty identical to English: {duty}"
    if not SCRIPT_CHECKS[lang](combined):
        return False, f"script/language check failed for {lang}: {combined[:120]}"
    return True, f"H='{headline[:42]}' D='{duty[:48]}'"


def run():
    all_errors = []
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        try:
            ctx, pg, errs, http_errs = new_page(browser, 1366, 768, theme="light")

            # 1. Sidebar has NO console language switcher
            has_sidebar_lang = pg.locator("#sidebar-lang-select").count() > 0
            has_console_lang_aria = pg.locator('[aria-label="Console language"]').count() > 0
            has_set_console_fn = pg.evaluate("typeof window.setConsoleLanguage === 'function'")
            check(
                "Sidebar has no console language switcher",
                (not has_sidebar_lang) and (not has_console_lang_aria) and (not has_set_console_fn),
                f"select={has_sidebar_lang}, aria={has_console_lang_aria}, fn={has_set_console_fn}",
            )

            # 2. Console UI labels remain English
            nav_texts = pg.evaluate(
                "Array.from(document.querySelectorAll('#app-sidebar .nav-item')).map(el => el.innerText.trim())"
            )
            expected_nav = ["Command Home", "New Alert", "Templates", "Alert History", "Scenarios & QRCs"]
            nav_ok = all(any(lbl in t for t in nav_texts) for lbl in expected_nav)
            check("Console navigation labels are English", nav_ok, f"nav={nav_texts[:5]}")

            # 3. Composer has toggleable Alert Languages (ARC-278: default English only, all 6 languages toggleable)
            pg.click('.nav-item[data-view="composer"]')
            pg.wait_for_timeout(300)

            sel_info = pg.evaluate(
                """() => {
                  const sel = document.getElementById('comp-trans-sel');
                  const chips = [...document.querySelectorAll('#comp-lang-chips button[data-comp-lang]')];
                  return {
                    chipCodes: chips.map(b => b.dataset.compLang),
                    activeCodes: chips.filter(b => b.classList.contains('active')).map(b => b.dataset.compLang),
                    options: sel ? Array.from(sel.options).map(o => ({ value: o.value, text: o.textContent.trim() })) : []
                  };
                }"""
            )
            expected_vals = ["none", "de", "ja", "ko", "it", "es"]
            opt_vals = [o["value"] for o in sel_info["options"]] if sel_info else []
            check(
                "Composer has toggleable Alert Languages defaulting to English only (ARC-278)",
                bool(
                    sel_info
                    and sel_info["chipCodes"] == ["en", "de", "ja", "ko", "it", "es"]
                    and sel_info["activeCodes"] == ["en"]
                    and opt_vals == expected_vals
                ),
                f"info={sel_info}",
            )

            # 4. Per-language live bilingual preview for EACH of de, ja, ko, it, es
            en_head_default = pg.input_value("#comp-headline").strip()
            en_duty_default = pg.input_value("#comp-msg-duty").strip()

            for lc in LANGS:
                pg.select_option("#comp-trans-sel", lc)
                pg.wait_for_selector(f'#comp-trans-preview [data-preview-lang="{lc}"]', timeout=8000)
                wait_no_loading(pg, "#comp-trans-preview", timeout_ms=12000)
                en_card = get_preview_card(pg, "en")
                tr_card = get_preview_card(pg, lc)
                prev_text = pg.locator("#comp-trans-preview").inner_text()
                ok_tr, det_tr = verify_real_translation(
                    lc,
                    tr_card["headline"] if tr_card else "",
                    tr_card["duty"] if tr_card else "",
                    en_head_default,
                    en_duty_default,
                )
                has_en = bool(en_card and en_card["headline"] == en_head_default)
                has_attr = ATTRIBUTION in prev_text
                check(
                    f"Composer live bilingual preview ({lc}) shows English + real translation + attribution",
                    ok_tr and has_en and has_attr,
                    f"{det_tr}; en={has_en}; attr={has_attr}",
                )

            # Confirm console UI stayed English after selecting non-English second language
            topbar_title = pg.locator("#topbar-view-title").inner_text().strip()
            check("Console UI remains English after selecting second language", "New Alert" in topbar_title, f"title='{topbar_title}'")

            # 5a. Preview updates for a built-in QRC scenario via unified Template dropdown (ARC-278)
            pg.select_option("#comp-template-sel", "QRC:shooter")
            pg.wait_for_timeout(200)
            pg.select_option("#comp-trans-sel", "de")
            pg.wait_for_timeout(200)
            wait_no_loading(pg, "#comp-trans-preview", timeout_ms=12000)
            sc_en_head = pg.input_value("#comp-headline").strip()
            sc_en_duty = pg.input_value("#comp-msg-duty").strip()
            sc_de = get_preview_card(pg, "de")
            ok_sc, det_sc = verify_real_translation("de", sc_de["headline"], sc_de["duty"], sc_en_head, sc_en_duty)
            check("Preview updates for built-in scenario (Active Shooter -> de)", ok_sc, det_sc)

            # 5b. Built-in template TPL-2 ("EN, ES") preselects 'es' and updates preview
            pg.select_option("#comp-template-sel", "TPL-2")
            pg.wait_for_timeout(250)
            # Confirm overwrite modal if dirty
            if pg.locator("#modal-draft-overwrite.open").count() > 0:
                pg.click("#modal-draft-overwrite button.btn-primary")
                pg.wait_for_timeout(200)
            sel_after_tpl = pg.eval_on_selector("#comp-trans-sel", "el => el.value")
            wait_no_loading(pg, "#comp-trans-preview", timeout_ms=12000)
            tpl_en_head = pg.input_value("#comp-headline").strip()
            tpl_en_duty = pg.input_value("#comp-msg-duty").strip()
            tpl_es = get_preview_card(pg, "es")
            ok_tpl, det_tpl = verify_real_translation("es", tpl_es["headline"], tpl_es["duty"], tpl_en_head, tpl_en_duty)
            check(
                "Template TPL-2 preselects first non-English language (es) and translates live",
                sel_after_tpl == "es" and ok_tpl,
                f"selected={sel_after_tpl}; {det_tpl}",
            )

            # 5c. Custom free-typed headline & body updates preview after debounce
            pg.select_option("#comp-trans-sel", "de")
            custom_head = "Fuel Spill Near Hangar Twelve — Evacuate Apron"
            custom_duty = "For Sheppard AFB. Fuel spill detected near Hangar Twelve. Evacuate the east apron immediately and stay clear until fire crews give All Clear."
            custom_pers = "For Sheppard AFB. Fuel spill at Hangar Twelve. Evacuate east apron immediately."
            pg.fill("#comp-headline", custom_head)
            pg.fill("#comp-msg-duty", custom_duty)
            pg.click('#comp-variant-group button[data-variant="personal"]')
            pg.fill("#comp-msg-personal", custom_pers)
            pg.click('#comp-variant-group button[data-variant="duty"]')
            pg.wait_for_timeout(650)  # debounce 400ms + start request
            wait_no_loading(pg, "#comp-trans-preview", timeout_ms=12000)
            cust_en = get_preview_card(pg, "en")
            cust_de = get_preview_card(pg, "de")
            ok_cust, det_cust = verify_real_translation("de", cust_de["headline"], cust_de["duty"], custom_head, custom_duty)
            check(
                "Custom free-typed alert updates live preview after debounce (de)",
                ok_cust and cust_en["headline"] == custom_head and cust_de["headline"] != sc_de["headline"],
                det_cust,
            )

            # 6. Send Confirmation modal shows English + second language + attribution
            pg.check("#comp-verify-chk")
            if pg.locator("#comp-voice-verify-chk").is_visible():
                pg.check("#comp-voice-verify-chk")
            pg.click("#comp-send-btn")
            pg.wait_for_selector("#modal-send-confirm.open", timeout=5000)
            wait_no_loading(pg, "#send-conf-translations", timeout_ms=12000)
            conf_text = pg.locator("#send-conf-translations").inner_text()
            conf_de_head = pg.locator('#send-conf-translations [data-confirm-lang="de"] [data-confirm-field="headline"]').inner_text().strip()
            conf_de_duty = pg.locator('#send-conf-translations [data-confirm-lang="de"] [data-confirm-field="duty"]').inner_text().strip()
            ok_conf, det_conf = verify_real_translation("de", conf_de_head, conf_de_duty, custom_head, custom_duty)
            check(
                "Send confirmation shows second language translation + Google Translate attribution",
                ok_conf and ATTRIBUTION in conf_text,
                f"{det_conf}; attr={ATTRIBUTION in conf_text}",
            )

            # 7a. After send, Command Home active alert shows English + second language + attribution (expand CH-27 copy disclosure)
            pg.click("#send-conf-go-btn")
            pg.wait_for_timeout(400)
            pg.click('.nav-item[data-view="home"]')
            pg.wait_for_timeout(200)
            if pg.locator("#home-active-alert-langs.hidden").count() > 0 and pg.locator("#btn-toggle-alert-copy").count() > 0:
                pg.click("#btn-toggle-alert-copy")
            pg.wait_for_selector("#home-active-alert-langs:not(.hidden)", timeout=5000)
            wait_no_loading(pg, "#home-active-alert-langs", timeout_ms=12000)
            home_box_text = pg.locator("#home-active-alert-langs").inner_text()
            home_en_head = pg.locator('#home-active-alert-langs [data-alert-lang="en"] [data-alert-field="headline"]').inner_text().strip()
            home_de_head = pg.locator('#home-active-alert-langs [data-alert-lang="de"] [data-alert-field="headline"]').inner_text().strip()
            home_de_duty = pg.locator('#home-active-alert-langs [data-alert-lang="de"] [data-alert-field="duty"]').inner_text().strip()
            ok_home, det_home = verify_real_translation("de", home_de_head, home_de_duty, custom_head, custom_duty)
            check(
                "Command Home active alert shows English + second language + attribution",
                ok_home and home_en_head == custom_head and ATTRIBUTION in home_box_text,
                f"{det_home}; attr={ATTRIBUTION in home_box_text}",
            )

            # 7b. Banner Details drawer shows translation + attribution
            if pg.locator("#btn-banner-details:not(.hidden)").count() > 0:
                pg.click("#btn-banner-details")
                pg.wait_for_selector("#banner-expanded-drawer:not(.hidden)", timeout=4000)
                pg.locator('#banner-expanded-drawer button[data-alert-lang="de"]').first.click()
                wait_no_loading(pg, "#banner-expanded-drawer", timeout_ms=10000)
                bd_text = pg.locator("#banner-expanded-drawer").inner_text()
                check(
                    "Banner Details drawer shows second language translation + attribution",
                    (home_de_head in bd_text) and (ATTRIBUTION in bd_text),
                    f"has_de={home_de_head in bd_text}, attr={ATTRIBUTION in bd_text}",
                )
                pg.click("#btn-banner-details")

            # 8. Recipient Preview language tabs work (including translated PA script + attribution)
            pg.locator('#home-active-alert-langs button:has-text("Recipient Preview")').click()
            pg.wait_for_selector("#recipient-preview-modal.open", timeout=5000)
            rp_pa_en = pg.locator("#rp-pa-script").inner_text().strip()
            pg.click('#rp-lang-tabs [data-rp-lang="de"]')
            wait_no_loading(pg, "#recipient-preview-modal", timeout_ms=12000)
            rp_desk_head = pg.locator("#rp-desk-headline").inner_text().strip()
            rp_desk_body = pg.locator("#rp-desk-body").inner_text().strip()
            rp_pa_de = pg.locator("#rp-pa-script").inner_text().strip()
            rp_attr = pg.locator("#rp-trans-attribution").inner_text().strip()
            ok_rp, det_rp = verify_real_translation("de", rp_desk_head, rp_desk_body, custom_head, custom_duty)
            pa_ok = bool(rp_pa_de and rp_pa_de != rp_pa_en and SCRIPT_CHECKS["de"](rp_pa_de))
            check(
                "Recipient Preview language tabs translate all surfaces + Giant Voice PA script + attribution",
                ok_rp and pa_ok and ATTRIBUTION in rp_attr,
                f"{det_rp}; pa_ok={pa_ok}; attr='{rp_attr}'",
            )
            pg.click('#recipient-preview-modal button:has-text("Close")')
            pg.wait_for_timeout(200)

            # 7c. Alert History detail drawer shows English + second language + attribution
            pg.click('.nav-item[data-view="history"]')
            pg.wait_for_timeout(300)
            pg.locator("#hist-sent-tbody tr").first.click()
            pg.wait_for_selector("#drawer-detail.open", timeout=5000)
            wait_no_loading(pg, "#drawer-detail", timeout_ms=12000)
            hist_text = pg.locator("#drawer-detail").inner_text()
            hist_de_head = pg.locator('#drawer-detail [data-alert-lang="de"] [data-detail-field="headline"]').inner_text().strip()
            hist_de_duty = pg.locator('#drawer-detail [data-alert-lang="de"] [data-detail-field="duty"]').inner_text().strip()
            ok_hist, det_hist = verify_real_translation("de", hist_de_head, hist_de_duty, custom_head, custom_duty)
            check(
                "Alert History detail drawer shows English + second language + attribution",
                ok_hist and (custom_head in hist_text) and (ATTRIBUTION in hist_text),
                f"{det_hist}; attr={ATTRIBUTION in hist_text}",
            )
            pg.click('#drawer-detail .drawer-close, #drawer-detail button[aria-label="Close detail drawer"], #drawer-detail button:has-text("Close")')
            pg.wait_for_timeout(200)

            # 9. Templates view translations drawer shows real translation + attribution
            pg.click('.nav-item[data-view="templates"]')
            pg.wait_for_timeout(300)
            pg.locator('#templates-tbody button[data-tpl-id="TPL-2"][data-tpl-lang="es"]').click()
            pg.wait_for_selector("#drawer-detail.open", timeout=5000)
            wait_no_loading(pg, "#drawer-detail", timeout_ms=12000)
            tpl_drawer_text = pg.locator("#drawer-detail").inner_text()
            tpl_d_head = pg.locator('#detail-lang-panel [data-detail-field="headline"]').inner_text().strip()
            tpl_d_duty = pg.locator('#detail-lang-panel [data-detail-field="duty"]').inner_text().strip()
            ok_tpl_d, det_tpl_d = verify_real_translation("es", tpl_d_head, tpl_d_duty, tpl_en_head, tpl_en_duty)
            check(
                "Templates view translation drawer shows Google Translate output + attribution",
                ok_tpl_d and ATTRIBUTION in tpl_drawer_text,
                f"{det_tpl_d}; attr={ATTRIBUTION in tpl_drawer_text}",
            )
            pg.click('#drawer-detail .drawer-close, #drawer-detail button[aria-label="Close detail drawer"], #drawer-detail button:has-text("Close")')
            pg.wait_for_timeout(200)

            # 10. Reload persistence of bilingual active alert + attribution (expand CH-27 copy disclosure)
            pg.click('.nav-item[data-view="home"]')
            pg.wait_for_timeout(200)
            pg.reload(wait_until="networkidle")
            pg.wait_for_timeout(400)
            if pg.locator("#home-active-alert-langs.hidden").count() > 0 and pg.locator("#btn-toggle-alert-copy").count() > 0:
                pg.click("#btn-toggle-alert-copy")
            pg.wait_for_selector("#home-active-alert-langs:not(.hidden)", timeout=8000)
            wait_no_loading(pg, "#home-active-alert-langs", timeout_ms=12000)
            rel_text = pg.locator("#home-active-alert-langs").inner_text()
            rel_de_head = pg.locator('#home-active-alert-langs [data-alert-lang="de"] [data-alert-field="headline"]').inner_text().strip()
            check(
                "Reload persists dispatched bilingual alert translations + attribution",
                rel_de_head == home_de_head and ATTRIBUTION in rel_text,
                f"reloaded='{rel_de_head[:44]}'",
            )

            # 11. Quick Launch defaults to saved QRC languages & allows toggling languages before launch (ARC-277/ARC-278)
            pg.locator('#home-qrc-grid .qrc-launch-card button:has-text("Launch")').first.click()
            pg.wait_for_selector("#modal-launch.open", timeout=5000)
            # QRC 400-01 saves EN/DE/JA/KO; interactively toggle ES on for this launch as well
            pg.click('#launch-lang-list button[data-launch-lang="es"]')
            pg.wait_for_timeout(150)
            pg.check("#launch-verify-chk")
            pg.click("#launch-confirm-btn")
            pg.wait_for_timeout(400)
            # Close QRC drawer if auto-opened
            if pg.locator("#drawer-qrc.open").count() > 0:
                pg.evaluate("closeDrawer('drawer-qrc')")
                pg.wait_for_timeout(200)
            if pg.locator("#home-active-alert-langs.hidden").count() > 0 and pg.locator("#btn-toggle-alert-copy").count() > 0:
                pg.click("#btn-toggle-alert-copy")
            wait_no_loading(pg, "#home-active-alert-langs", timeout_ms=15000)
            ql_tabs = pg.locator("#home-alert-lang-tabs [data-alert-lang]").count()
            ql_ok_langs = []
            ql_en_head = pg.locator('#home-alert-lang-panel [data-alert-field="headline"]').inner_text().strip()
            ql_en_duty = pg.locator('#home-alert-lang-panel [data-alert-field="duty"]').inner_text().strip()
            for lc in ["de", "ja", "es"]:
                pg.click(f'#home-alert-lang-tabs [data-alert-lang="{lc}"]')
                wait_no_loading(pg, "#home-active-alert-langs", timeout_ms=12000)
                h = pg.locator('#home-alert-lang-panel [data-alert-field="headline"]').inner_text().strip()
                d = pg.locator('#home-alert-lang-panel [data-alert-field="duty"]').inner_text().strip()
                ok_ql, _ = verify_real_translation(lc, h, d, ql_en_head, ql_en_duty)
                if ok_ql:
                    ql_ok_langs.append(lc)
            ql_attr = ATTRIBUTION in pg.locator("#home-active-alert-langs").inner_text()
            check(
                "Quick Launch shows multi-language Google Translate translations + attribution",
                ql_tabs == 5 and len(ql_ok_langs) == 3 and ql_attr,
                f"tabs={ql_tabs}, verified={ql_ok_langs}, attr={ql_attr}",
            )

            # Capture desktop screenshot
            pg.screenshot(path=os.path.join(OUTDIR, "arc264-home-active.png"))

            # 12. Horizontal overflow check at 1366x768, 1024x768, 390x844
            ov_1366_home = overflow_px(pg)
            pg.click('.nav-item[data-view="composer"]')
            pg.wait_for_timeout(250)
            pg.select_option("#comp-trans-sel", "ja")
            wait_no_loading(pg, "#comp-trans-preview", timeout_ms=12000)
            ov_1366_comp = overflow_px(pg)
            pg.screenshot(path=os.path.join(OUTDIR, "arc264-composer-bilingual.png"))
            check(
                "0 px horizontal overflow at 1366x768 (Home + Composer preview)",
                ov_1366_home <= 0 and ov_1366_comp <= 0,
                f"home={ov_1366_home}px, composer={ov_1366_comp}px",
            )

            all_errors.extend(errs)
            all_errors.extend(http_errs)
            ctx.close()

            # 1024x768
            ctx2, pg2, errs2, http2 = new_page(browser, 1024, 768, theme="dark")
            pg2.click('.nav-item[data-view="composer"]')
            pg2.wait_for_timeout(250)
            pg2.select_option("#comp-trans-sel", "ko")
            wait_no_loading(pg2, "#comp-trans-preview", timeout_ms=12000)
            ov_1024 = overflow_px(pg2)
            check("0 px horizontal overflow at 1024x768 (dark mode + Composer preview)", ov_1024 <= 0, f"overflow={ov_1024}px")
            all_errors.extend(errs2)
            all_errors.extend(http2)
            ctx2.close()

            # 390x844 mobile
            ctx3, pg3, errs3, http3 = new_page(browser, 390, 844, theme="light", mobile=True)
            pg3.click("button.mobile-menu-btn")
            pg3.wait_for_timeout(200)
            pg3.click('.nav-item[data-view="composer"]')
            pg3.wait_for_timeout(250)
            pg3.select_option("#comp-trans-sel", "it")
            wait_no_loading(pg3, "#comp-trans-preview", timeout_ms=12000)
            ov_390 = overflow_px(pg3)
            check("0 px horizontal overflow at 390x844 (mobile + Composer preview)", ov_390 <= 0, f"overflow={ov_390}px")
            all_errors.extend(errs3)
            all_errors.extend(http3)
            ctx3.close()

            if UPSTREAM_502_URLS:
                print(f"[WARN] Observed {len(UPSTREAM_502_URLS)} HTTP 502 responses from /api/translate (upstream blocking): {UPSTREAM_502_URLS[:3]}", flush=True)

            check("0 console/page/HTTP errors across all runs", len(all_errors) == 0, f"errors={all_errors[:5]}")
        finally:
            browser.close()

    passed = sum(1 for r in RESULTS if r["ok"])
    total = len(RESULTS)
    print(f"\nSUMMARY: {passed}/{total} passed", flush=True)
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(run())
