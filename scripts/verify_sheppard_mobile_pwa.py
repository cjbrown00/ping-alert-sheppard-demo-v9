#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""Comprehensive Playwright QA suite for Ping Alert Sheppard AFB Mobile PWA.

Usage:
  python3 scripts/verify_sheppard_mobile_pwa.py [BASE_URL]
  Example: python3 scripts/verify_sheppard_mobile_pwa.py http://127.0.0.1:8080/mobile/
If BASE_URL is omitted, starts a local static HTTP server serving site/.
"""

import argparse
import http.server
import io
import json
import os
import socket
import sys
import threading
import urllib.request
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE_DIR = os.path.join(ROOT, "site")
MOBILE_DIR = os.path.join(SITE_DIR, "mobile")

RESULTS = []
IGNORED_API_ERRORS = []

JS_CONTRAST_CHECK = """(selectorList) => {
  function parseColor(c) {
    if (!c) return null;
    const m = c.match(/rgba?\\(([^)]+)\\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function blend(fg, bg) {
    const a = fg.a;
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
      a: 1
    };
  }
  function relLum(c) {
    const ch = [c.r, c.g, c.b].map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }
  function effectiveBg(el) {
    const layers = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const c = parseColor(getComputedStyle(cur).backgroundColor);
      if (c && c.a > 0) layers.push(c);
      if (c && c.a >= 0.999) break;
      cur = cur.parentElement;
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      bg = blend(layers[i], bg);
    }
    return bg;
  }
  function ratio(a, b) {
    const l1 = relLum(a), l2 = relLum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  const out = [];
  for (const sel of selectorList) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || cs.display === 'none' || cs.visibility === 'hidden') continue;
    const fgRaw = parseColor(cs.color);
    const bg = effectiveBg(el);
    const fg = fgRaw ? blend(fgRaw, bg) : { r: 0, g: 0, b: 0, a: 1 };
    const cr = ratio(fg, bg);
    const fs = parseFloat(cs.fontSize);
    const bold = parseInt(cs.fontWeight, 10) >= 700;
    const threshold = (fs >= 24 || (fs >= 18.66 && bold)) ? 3.0 : 4.5;
    out.push({
      sel,
      cr: Number(cr.toFixed(2)),
      threshold,
      ok: cr >= threshold,
      fg: cs.color,
      bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`
    });
  }
  return out;
}"""


def record(name, ok, detail=""):
    RESULTS.append((name, bool(ok), str(detail)))
    tag = "PASS" if ok else "FAIL"
    suffix = f" — {detail}" if detail and (not ok or len(detail) < 160) else (f" — {detail[:160]}..." if detail and not ok else "")
    print(f"[{tag}] {name}{suffix}", flush=True)


def find_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start_static_server():
    port = find_free_port()

    class QuietServer(http.server.ThreadingHTTPServer):
        allow_reuse_address = True

        def handle_error(self, request, client_address):
            pass

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=SITE_DIR, **kwargs)

        def log_message(self, format, *args):
            pass

    srv = QuietServer(("127.0.0.1", port), QuietHandler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}/mobile/"


def http_get(url):
    req = urllib.request.Request(url, method="GET")
    with urllib.request.urlopen(req, timeout=8) as resp:
        return resp.status, dict(resp.headers), resp.read()


def attach_error_collectors(page):
    errs = []

    def on_console(msg):
        if msg.type == "error":
            txt = msg.text
            loc_url = (msg.location or {}).get("url", "")
            if "/api/" in txt or "/api/" in loc_url:
                IGNORED_API_ERRORS.append(f"{txt} ({loc_url})" if loc_url else txt)
            else:
                errs.append(f"console.error: {txt}")

    def on_pageerror(ex):
        errs.append(f"pageerror: {ex}")

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)
    return errs


def verify_static_files_and_manifest(mobile_url):
    # 1. Zero "Desktop Alert" strings in site/mobile/ files & copyright headers
    bad_brand = []
    missing_copyright = []
    for dirpath, _, filenames in os.walk(MOBILE_DIR):
        for fn in filenames:
            fp = os.path.join(dirpath, fn)
            ext = os.path.splitext(fn)[1].lower()
            if ext in (".html", ".css", ".js", ".webmanifest", ".svg"):
                with open(fp, "r", encoding="utf-8", errors="ignore") as f:
                    txt = f.read()
                if "desktop alert" in txt.lower():
                    bad_brand.append(os.path.relpath(fp, ROOT))
                if ext in (".html", ".css", ".js", ".webmanifest"):
                    head_chunk = txt[:320]
                    if "Copyright (c) 2026 Christopher Brown" not in head_chunk:
                        missing_copyright.append(os.path.relpath(fp, ROOT))
    record("Zero 'Desktop Alert' strings in site/mobile/ source files", len(bad_brand) == 0, f"hits={bad_brand}")
    record("Copyright (c) 2026 Christopher Brown header in all modified site/mobile/ files", len(missing_copyright) == 0, f"missing={missing_copyright}")

    # 2. Manifest fetch & JSON validation
    man_url = mobile_url.rstrip("/") + "/manifest.webmanifest"
    st, _, raw = http_get(man_url)
    man = json.loads(raw.decode("utf-8"))
    req_fields = {
        "_copyright": "Copyright (c) 2026 Christopher Brown",
        "id": "/mobile/",
        "name": "Ping Alert — Sheppard AFB Mobile",
        "short_name": "Ping Alert",
        "start_url": "/mobile/",
        "scope": "/mobile/",
        "display": "standalone",
        "orientation": "portrait",
        "background_color": "#F4F7FA",
        "theme_color": "#00308F",
    }
    man_ok = (
        st == 200
        and all(
            (req_fields[k] in str(man.get(k, "")) if k == "_copyright" else man.get(k) == req_fields[k])
            for k in req_fields
        )
        and bool(man.get("description"))
        and "desktop alert" not in raw.decode("utf-8").lower()
    )
    record("Manifest HTTP 200, valid JSON, all required fields present", man_ok, f"name={man.get('name')}, theme={man.get('theme_color')}")

    # 3. Verify manifest icons + apple-touch-icon-180.png
    icons = man.get("icons", [])
    expected_icons = {
        "./icons/icon-192.png": (192, "any", False),
        "./icons/icon-512.png": (512, "any", False),
        "./icons/icon-maskable-512.png": (512, "maskable", True),
    }
    found_srcs = {ic.get("src"): ic for ic in icons}
    for src, (dim, purpose, req_opaque) in expected_icons.items():
        ic = found_srcs.get(src)
        rel_path = src[2:] if src.startswith("./") else src
        ic_url = mobile_url.rstrip("/") + "/" + rel_path
        ic_st, _, ic_bytes = http_get(ic_url)
        magic_ok = ic_bytes[:4] == b"\x89PNG"
        with Image.open(io.BytesIO(ic_bytes)) as im:
            im.load()
            sz_ok = im.size == (dim, dim)
            opaque_ok = (not req_opaque) or (im.mode == "RGB")
        ok = (
            ic is not None
            and ic.get("sizes") == f"{dim}x{dim}"
            and ic.get("purpose") == purpose
            and ic_st == 200
            and magic_ok
            and sz_ok
            and opaque_ok
        )
        record(f"Manifest icon {src} HTTP 200, valid PNG {dim}x{dim}, purpose={purpose}", ok, f"st={ic_st} opaque_ok={opaque_ok}")

    # Apple touch icon 180x180
    apple_url = mobile_url.rstrip("/") + "/icons/apple-touch-icon-180.png"
    a_st, _, a_bytes = http_get(apple_url)
    with Image.open(io.BytesIO(a_bytes)) as aim:
        aim.load()
        a_ok = a_st == 200 and a_bytes[:4] == b"\x89PNG" and aim.size == (180, 180) and aim.mode == "RGB"
    record("apple-touch-icon-180.png HTTP 200, valid opaque PNG 180x180", a_ok, f"st={a_st}")


def verify_viewport_and_theme(browser, mobile_url, label, vp, is_mobile):
    ctx = browser.new_context(viewport=vp, is_mobile=is_mobile, has_touch=is_mobile)
    page = ctx.new_page()
    errs = attach_error_collectors(page)

    page.goto(mobile_url, wait_until="networkidle")

    # Head tags check
    head_info = page.evaluate("""() => {
      const vpMeta = document.querySelector('meta[name="viewport"]')?.content || '';
      const manLink = document.querySelector('link[rel="manifest"]')?.getAttribute('href') || '';
      const appleIcon = document.querySelector('link[rel="apple-touch-icon"]');
      const themeMeta = document.querySelector('meta[name="theme-color"]')?.content || '';
      const appleCap = document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.content || '';
      const mobCap = document.querySelector('meta[name="mobile-web-app-capable"]')?.content || '';
      const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content || '';
      return {
        vpMeta,
        manLink,
        appleHref: appleIcon ? appleIcon.getAttribute('href') : '',
        appleSizes: appleIcon ? appleIcon.getAttribute('sizes') : '',
        themeMeta,
        appleCap,
        mobCap,
        appleTitle,
        dataTheme: document.documentElement.getAttribute('data-theme'),
        bodyText: document.body.innerText
      };
    }""")
    head_ok = (
        "viewport-fit=cover" in head_info["vpMeta"]
        and head_info["manLink"] == "./manifest.webmanifest"
        and head_info["appleHref"] == "./icons/apple-touch-icon-180.png"
        and head_info["appleSizes"] == "180x180"
        and head_info["appleCap"] == "yes"
        and head_info["mobCap"] == "yes"
        and head_info["appleTitle"] == "Ping Alert"
        and head_info["dataTheme"] == "light"
        and head_info["themeMeta"].upper() == "#00308F"
    )
    record(f"[{label}] Head PWA tags & Daylight Light default theme", head_ok, f"theme={head_info['dataTheme']} meta={head_info['themeMeta']}")
    record(f"[{label}] Zero 'Desktop Alert' in rendered DOM", "desktop alert" not in head_info["bodyText"].lower())

    # Light mode contrast & overflow
    light_overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    light_contrast = page.evaluate(JS_CONTRAST_CHECK, [
        ".mob-title", ".mob-subtitle", "#mob-theme-toggle", "#mob-install-app-btn",
        ".mob-section-title", ".mob-body-copy", "#mob-pair-btn", "#mob-setup-mdm-note"
    ])
    light_c_ok = all(r["ok"] for r in light_contrast)
    record(f"[{label}] Light theme 0 overflow & WCAG AA contrast >= 4.5:1", light_overflow <= 0 and light_c_ok,
           f"overflow={light_overflow} fails={[r for r in light_contrast if not r['ok']]}")

    # Check theme toggle button size >= 44x44 and toggle Light -> Dark -> persist across reload -> back to Light
    t_rect = page.locator("#mob-theme-toggle").bounding_box()
    t_size_ok = t_rect is not None and t_rect["width"] >= 44 and t_rect["height"] >= 44
    page.click("#mob-theme-toggle")
    dark_state = page.evaluate("""() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      saved: localStorage.getItem('ping_alert_mob_theme'),
      meta: document.querySelector('meta[name="theme-color"]')?.content || '',
      pressed: document.querySelector('#mob-theme-toggle')?.getAttribute('aria-pressed'),
      label: document.querySelector('#mob-theme-toggle')?.getAttribute('aria-label'),
      bg: getComputedStyle(document.body).backgroundColor
    })""")
    dark_overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    dark_contrast = page.evaluate(JS_CONTRAST_CHECK, [
        ".mob-title", ".mob-subtitle", "#mob-theme-toggle", "#mob-install-app-btn",
        ".mob-section-title", ".mob-body-copy", "#mob-pair-btn", "#mob-setup-mdm-note"
    ])
    dark_c_ok = all(r["ok"] for r in dark_contrast)

    page.reload(wait_until="networkidle")
    persisted_theme = page.evaluate("document.documentElement.getAttribute('data-theme')")

    theme_ok = (
        t_size_ok
        and dark_state["theme"] == "dark"
        and dark_state["saved"] == "dark"
        and dark_state["meta"].upper() == "#0F172A"
        and dark_state["pressed"] == "true"
        and "Daylight Light" in (dark_state["label"] or "")
        and persisted_theme == "dark"
    )
    record(f"[{label}] Theme toggle light<->dark, >=44px target, persists across reload", theme_ok, f"state={dark_state} persisted={persisted_theme}")
    record(f"[{label}] Dark theme 0 overflow & WCAG AA contrast >= 4.5:1", dark_overflow <= 0 and dark_c_ok,
           f"overflow={dark_overflow} fails={[r for r in dark_contrast if not r['ok']]}")

    # Toggle back to Light and check
    page.click("#mob-theme-toggle")
    back_light = page.evaluate("document.documentElement.getAttribute('data-theme')")
    record(f"[{label}] Theme toggles back to light", back_light == "light", f"theme={back_light}")

    # Install App sheet open / copy link / close / Escape / backdrop + focus restoration
    page.locator("#mob-install-app-btn").focus()
    page.click("#mob-install-app-btn")
    sheet_open = page.locator("#mob-install-sheet").is_visible()
    focus_in_sheet = page.evaluate("Boolean(document.activeElement && document.activeElement.closest('#mob-install-sheet'))")
    sheet_txt = page.locator("#mob-install-sheet").inner_text()
    steps_ok = (
        "Install on iPhone / Android" in sheet_txt
        and "Tap the Share button" in sheet_txt
        and "Add to Home Screen" in sheet_txt
        and "Tap \"Add\"" in sheet_txt
        and "Install app" in sheet_txt
        and "Tap \"Install\"" in sheet_txt
    )
    page.click("#mob-install-copy-link")
    page.wait_for_timeout(150)
    copy_txt = page.locator("#mob-install-copy-status").inner_text()
    copy_ok = page.locator("#mob-install-copy-status").is_visible() and "copied" in copy_txt.lower()

    page.click("#mob-install-sheet-close")
    closed_by_btn = not page.locator("#mob-install-sheet").is_visible()
    focus_returned = page.evaluate("document.activeElement && document.activeElement.id === 'mob-install-app-btn'")

    # Re-open and close with Escape
    page.click("#mob-install-app-btn")
    page.keyboard.press("Escape")
    closed_by_esc = not page.locator("#mob-install-sheet").is_visible()

    # Re-open and close by backdrop click
    page.click("#mob-install-app-btn")
    page.evaluate("document.getElementById('mob-install-sheet').dispatchEvent(new MouseEvent('click', { bubbles: true }))")
    closed_by_backdrop = not page.locator("#mob-install-sheet").is_visible()

    record(
        f"[{label}] Install App sheet (steps, Copy Link, focus, close btn, Escape, backdrop)",
        sheet_open and focus_in_sheet and steps_ok and copy_ok and closed_by_btn and focus_returned and closed_by_esc and closed_by_backdrop,
        f"open={sheet_open} focusIn={focus_in_sheet} steps={steps_ok} copy={copy_ok} closeBtn={closed_by_btn} focusBack={focus_returned} esc={closed_by_esc} backdrop={closed_by_backdrop}"
    )

    # Simulate native beforeinstallprompt on Android/Desktop Chromium
    bip_res = page.evaluate("""async () => {
      let prompted = false;
      const ev = new Event('beforeinstallprompt', { cancelable: true });
      ev.prompt = () => { prompted = true; };
      ev.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(ev);
      document.getElementById('mob-install-app-btn').click();
      await new Promise(r => setTimeout(r, 80));
      const fb = document.getElementById('mob-notify-fallback');
      return {
        prompted,
        fbVisible: fb && !fb.classList.contains('hidden'),
        fbText: fb ? fb.innerText : ''
      };
    }""")
    record(
        f"[{label}] beforeinstallprompt calls native prompt() & shows confirmation",
        bip_res["prompted"] and bip_res["fbVisible"] and "accepted" in bip_res["fbText"].lower(),
        str(bip_res)
    )
    if page.locator("#mob-notify-fallback-close").is_visible():
        page.click("#mob-notify-fallback-close")

    record(f"[{label}] Zero console/page errors", len(errs) == 0, "; ".join(errs))
    ctx.close()


def verify_service_worker_and_offline(browser, mobile_url):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    errs = attach_error_collectors(page)

    page.goto(mobile_url, wait_until="networkidle")
    sw_info = page.evaluate("""async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await navigator.serviceWorker.ready;
      return {
        supported: true,
        state: reg && reg.active ? reg.active.state : 'none',
        scope: reg ? reg.scope : ''
      };
    }""")
    record(
        "Service Worker registers, reaches activated state, scope /mobile/",
        sw_info.get("supported") and sw_info.get("state") == "activated" and "/mobile/" in sw_info.get("scope", ""),
        str(sw_info)
    )

    # Reload once online so SW controls the page, then go offline and reload
    page.reload(wait_until="networkidle")
    controlled = page.evaluate("Boolean(navigator.serviceWorker && navigator.serviceWorker.controller)")
    ctx.set_offline(True)
    page.reload(wait_until="domcontentloaded")
    page.wait_for_timeout(400)
    offline_ok = page.evaluate("""() => {
      const title = document.querySelector('.mob-title')?.innerText || '';
      const pairVis = !document.querySelector('#mob-pair-view')?.classList.contains('hidden');
      return title.includes('Ping Alert') && pairVis;
    }""")
    ctx.set_offline(False)
    record("Offline shell reload succeeds via Service Worker cache", controlled and offline_ok, f"controlled={controlled} offline_ok={offline_ok}")
    record("SW/Offline flow zero console/page errors", len(errs) == 0, "; ".join(errs))
    ctx.close()


def verify_ios_emulation(browser, mobile_url):
    iphone_ua = (
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) "
        "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
    )
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        user_agent=iphone_ua,
        is_mobile=True,
        has_touch=True,
    )
    page = ctx.new_page()
    errs = attach_error_collectors(page)
    page.goto(mobile_url, wait_until="networkidle")
    page.click("#mob-install-app-btn")
    ios_info = page.evaluate("""() => {
      const sheet = document.getElementById('mob-install-sheet');
      const iosBox = document.getElementById('mob-install-steps-ios');
      const pill = document.getElementById('mob-install-sheet-platform')?.innerText || '';
      return {
        vis: sheet && !sheet.classList.contains('hidden'),
        highlighted: iosBox && iosBox.classList.contains('is-highlighted'),
        pill,
        iosText: iosBox ? iosBox.innerText : ''
      };
    }""")
    ok = (
        ios_info["vis"]
        and ios_info["highlighted"]
        and "iPhone" in ios_info["pill"]
        and "Tap the Share button" in ios_info["iosText"]
        and "Add to Home Screen" in ios_info["iosText"]
        and "Tap \"Add\"" in ios_info["iosText"]
    )
    record("iPhone Safari emulation shows highlighted iOS install steps", ok, str(ios_info))
    record("iPhone emulation zero console/page errors", len(errs) == 0, "; ".join(errs))
    ctx.close()


def verify_notifications_granted_and_denied(browser, mobile_url):
    origin = "/".join(mobile_url.split("/")[:3])

    # A) Granted permission -> registration.getNotifications() verifies real notification!
    ctx_ok = browser.new_context(
        viewport={"width": 390, "height": 844},
        is_mobile=True,
        has_touch=True,
        permissions=["notifications"],
    )
    ctx_ok.grant_permissions(["notifications"], origin=origin)
    page = ctx_ok.new_page()
    cdp = ctx_ok.new_cdp_session(page)
    cdp.send("Browser.setPermission", {
        "permission": {"name": "notifications"},
        "setting": "granted",
        "origin": origin,
    })
    errs_ok = attach_error_collectors(page)
    page.goto(mobile_url, wait_until="networkidle")
    page.evaluate("() => navigator.serviceWorker.ready")

    # Pair & finish onboarding to reach Profile tab
    page.fill("#mob-code-input", "A7K9P2")
    page.click("#mob-pair-btn")
    page.click("#mob-onboard-role-continue")
    # Also verify Step 2 Enable Notifications produces real visible result when granted
    page.click("#mob-onboard-btn-enable-push")
    page.wait_for_timeout(350)
    step2_status = page.locator("#mob-onboard-push-status").inner_text()
    step2_ok = "enabled" in step2_status.lower() or "sent" in step2_status.lower()
    record("Onboarding Step 2 Enable Notifications works when granted", step2_ok, step2_status)

    page.click("#mob-onboard-btn-continue")
    page.click('button[data-mob-tab="profile"]')
    page.click("#mob-test-notify-btn")
    page.wait_for_timeout(450)

    notif_res = page.evaluate("""async () => {
      const reg = await navigator.serviceWorker.ready;
      const list = await reg.getNotifications();
      return list.map(n => ({ title: n.title, body: n.body, tag: n.tag }));
    }""")
    perm_txt = page.locator("#mob-notify-perm-status").inner_text()
    granted_ok = any(
        n.get("title") == "Ping Alert — Test Alert"
        and "Notifications are working on this device." in n.get("body", "")
        for n in notif_res
    )
    record("Send Test Alert (permission granted) dispatches real SW notification", granted_ok, f"notifs={notif_res} status={perm_txt}")
    record("Notifications granted flow zero console/page errors", len(errs_ok) == 0, "; ".join(errs_ok))
    ctx_ok.close()

    # B) Denied permission -> shows dismissible in-app fallback banner (#mob-notify-fallback)
    ctx_den = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    ctx_den.add_init_script("""
      try {
        Object.defineProperty(Notification, 'permission', { get: () => 'denied', configurable: true });
        Notification.requestPermission = () => Promise.resolve('denied');
      } catch (_) {}
    """)
    page2 = ctx_den.new_page()
    errs_den = attach_error_collectors(page2)
    page2.goto(mobile_url, wait_until="networkidle")
    page2.fill("#mob-code-input", "A7K9P2")
    page2.click("#mob-pair-btn")
    page2.click("#mob-onboard-role-continue")
    page2.click("#mob-onboard-btn-enable-push")
    page2.wait_for_timeout(200)
    fb_step2 = page2.locator("#mob-notify-fallback").is_visible()
    page2.click("#mob-notify-fallback-close")
    fb_step2_closed = not page2.locator("#mob-notify-fallback").is_visible()
    record("Onboarding Enable Notifications (denied) shows dismissible fallback banner", fb_step2 and fb_step2_closed)

    page2.click("#mob-onboard-btn-continue")
    page2.click('button[data-mob-tab="profile"]')
    page2.click("#mob-test-notify-btn")
    page2.wait_for_timeout(200)
    fb_vis = page2.locator("#mob-notify-fallback").is_visible()
    fb_txt = page2.locator("#mob-notify-fallback").inner_text()
    page2.click("#mob-notify-fallback-close")
    fb_dismissed = not page2.locator("#mob-notify-fallback").is_visible()
    denied_ok = (
        fb_vis
        and "Ping Alert — Test Alert" in fb_txt
        and "Notifications are working on this device." in fb_txt
        and fb_dismissed
    )
    record("Send Test Alert (permission denied) shows & dismisses #mob-notify-fallback", denied_ok, fb_txt[:120])
    record("Notifications denied flow zero console/page errors", len(errs_den) == 0, "; ".join(errs_den))
    ctx_den.close()


def verify_gfe_byod_and_full_control_inventory(browser, mobile_url):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    ctx.add_init_script("""
      try {
        Object.defineProperty(Notification, 'permission', { get: () => 'denied', configurable: true });
        Notification.requestPermission = () => Promise.resolve('denied');
      } catch (_) {}
    """)
    page = ctx.new_page()
    errs = attach_error_collectors(page)
    page.goto(mobile_url, wait_until="networkidle")

    tested_controls = []

    def assert_control(cid, ok, detail=""):
        tested_controls.append((cid, ok, detail))
        if not ok:
            record(f"Control check FAILED: {cid}", False, detail)

    # --- 1. PAIR VIEW CONTROLS ---
    # Invalid code error
    page.fill("#mob-code-input", "123")
    page.click("#mob-pair-btn")
    assert_control("#mob-pair-btn (invalid code)", page.locator("#mob-pair-err").is_visible())

    # MDM GFE / BYOD buttons on pair view
    page.click("#mob-mdm-btn-gfe")
    assert_control("#mob-mdm-btn-gfe", page.locator("#mob-setup-own-badge").inner_text() == "GFE · MDM Verified")
    page.click("#mob-mdm-btn-byod")
    assert_control("#mob-mdm-btn-byod", page.locator("#mob-setup-own-badge").inner_text() == "BYOD")

    # Valid 6-char code submit
    page.fill("#mob-code-input", "A7K9P2")
    assert_control("#mob-code-input", page.locator("#mob-code-input").input_value() == "A7K9P2")
    page.click("#mob-pair-btn")
    assert_control("#mob-pair-btn (valid code)", page.locator("#mob-onboard-role-view").is_visible())

    # --- 2. ONBOARDING STEP 1 CONTROLS ---
    page.click("#mob-onboard-role-family")
    assert_control("#mob-onboard-role-family", page.locator("#mob-onboard-role-family").get_attribute("aria-checked") == "true")
    page.click("#mob-onboard-role-base")
    assert_control("#mob-onboard-role-base", page.locator("#mob-onboard-role-base").get_attribute("aria-checked") == "true")
    # Keyboard roving tabindex
    page.locator("#mob-onboard-role-base").focus()
    page.keyboard.press("ArrowDown")
    assert_control("role radiogroup ArrowDown", page.locator("#mob-onboard-role-family").get_attribute("aria-checked") == "true")
    page.keyboard.press("ArrowUp")
    assert_control("role radiogroup ArrowUp", page.locator("#mob-onboard-role-base").get_attribute("aria-checked") == "true")

    page.click("#mob-onboard-role-continue")
    assert_control("#mob-onboard-role-continue", page.locator("#mob-onboard-notify-view").is_visible())

    # --- 3. ONBOARDING STEP 2 CONTROLS ---
    page.click("#mob-onboard-btn-back")
    assert_control("#mob-onboard-btn-back", page.locator("#mob-onboard-role-view").is_visible())
    page.click("#mob-onboard-role-continue")
    page.click("#mob-onboard-btn-enable-push")
    assert_control("#mob-onboard-btn-enable-push", page.locator("#mob-notify-fallback").is_visible())
    page.click("#mob-notify-fallback-close")
    assert_control("#mob-notify-fallback-close", not page.locator("#mob-notify-fallback").is_visible())
    page.click("#mob-onboard-btn-continue")
    assert_control("#mob-onboard-btn-continue", page.locator("#mob-connected-view").is_visible() and page.locator("#mob-bottom-nav").is_visible())

    # --- 4. CONNECTED HOME TAB CONTROLS ---
    # Role toggle
    page.click("#mob-role-family")
    assert_control("#mob-role-family", page.locator("#mob-idle-role").inner_text() == "Family Member")
    page.click("#mob-role-base")
    assert_control("#mob-role-base", page.locator("#mob-idle-role").inner_text() == "Base Personnel")

    # GFE vs BYOD location tracking rules
    # Default BYOD: OFF and enabled
    byod_default = page.evaluate("""() => {
      const t = document.getElementById('mob-loc-toggle');
      return { checked: t.checked, disabled: t.disabled, text: document.getElementById('mob-loc-state-text').innerText };
    }""")
    record("BYOD default location tracking is OFF and toggleable", (not byod_default["checked"]) and (not byod_default["disabled"]), str(byod_default))

    # Toggle BYOD location ON -> persists -> back OFF
    page.click("#mob-loc-toggle")
    byod_on = page.evaluate("({ checked: document.getElementById('mob-loc-toggle').checked, saved: localStorage.getItem('ping_alert_mob_byod_loc') })")
    assert_control("#mob-loc-toggle (BYOD ON)", byod_on["checked"] is True and byod_on["saved"] == "1", str(byod_on))
    page.click("#mob-loc-toggle")
    byod_off = page.evaluate("({ checked: document.getElementById('mob-loc-toggle').checked, saved: localStorage.getItem('ping_alert_mob_byod_loc') })")
    assert_control("#mob-loc-toggle (BYOD OFF)", byod_off["checked"] is False and byod_off["saved"] == "0", str(byod_off))

    # Switch to GFE: ON and disabled, Managed by Command Post visible, BYOD buttons removed
    page.click("#mob-conn-mdm-gfe")
    gfe_state = page.evaluate("""() => {
      const t = document.getElementById('mob-loc-toggle');
      const note = document.getElementById('mob-loc-managed-note');
      return {
        checked: t.checked,
        disabled: t.disabled,
        managedVis: note && !note.classList.contains('hidden'),
        hasSwitchBase: Boolean(document.getElementById('mob-btn-switch-base')),
        hasUnlink: Boolean(document.getElementById('mob-btn-unlink-device'))
      };
    }""")
    gfe_ok = (
        gfe_state["checked"] is True
        and gfe_state["disabled"] is True
        and gfe_state["managedVis"] is True
        and gfe_state["hasSwitchBase"] is False
        and gfe_state["hasUnlink"] is False
    )
    record("GFE location tracking is ON, disabled, managed note shown, BYOD offboarding removed", gfe_ok, str(gfe_state))
    assert_control("#mob-conn-mdm-gfe", gfe_ok)

    # Switch back to BYOD -> Switch Base button works
    page.click("#mob-conn-mdm-byod")
    assert_control("#mob-conn-mdm-byod", page.locator("#mob-btn-switch-base").is_visible())
    page.click("#mob-btn-switch-base")
    assert_control("#mob-btn-switch-base", page.locator("#mob-self-service-status").is_visible())

    # Install banner controls (#mob-btn-install, #mob-btn-push, #mob-install-dismiss)
    banner_vis = page.locator("#mob-install-banner").is_visible()
    assert_control("#mob-install-banner visible on home idle", banner_vis)
    if banner_vis:
        page.click("#mob-btn-install")
        assert_control("#mob-btn-install", page.locator("#mob-install-sheet").is_visible())
        page.click("#mob-install-sheet-close")
        page.click("#mob-btn-push")
        assert_control("#mob-btn-push", page.locator("#mob-push-status").is_visible() and page.locator("#mob-notify-fallback").is_visible())
        page.click("#mob-notify-fallback-close")
        page.click("#mob-install-dismiss")
        assert_control("#mob-install-dismiss", not page.locator("#mob-install-banner").is_visible())

    # --- 5. BOTTOM NAV TABS: ALERTS, ACCOUNTABILITY, PROFILE, HOME ---
    page.click('button[data-mob-tab="alerts"]')
    assert_control("tab:alerts", page.locator('button[data-mob-tab="alerts"]').get_attribute("aria-selected") == "true" and not page.locator("#mob-device-settings-card").is_visible())

    page.click('button[data-mob-tab="accountability"]')
    assert_control("tab:accountability", page.locator("#mob-household-panel").is_visible())
    # Household buttons
    hh_safe = page.locator('#mob-household-list button[data-hh-id="hh-c1"][data-hh-st="Safe"]')
    hh_safe.click()
    hh_saved = page.evaluate("JSON.parse(localStorage.getItem('ping_alert_mob_household_status') || '{}')['hh-c1']")
    assert_control("household Safe button", hh_saved == "Safe")
    hh_assist = page.locator('#mob-household-list button[data-hh-id="hh-c1"][data-hh-st="Need Assistance"]')
    hh_assist.click()
    hh_saved2 = page.evaluate("JSON.parse(localStorage.getItem('ping_alert_mob_household_status') || '{}')['hh-c1']")
    assert_control("household Need Assistance button", hh_saved2 == "Need Assistance")

    page.click('button[data-mob-tab="profile"]')
    assert_control("tab:profile", page.locator("#mob-profile-panel").is_visible())

    # Profile address form (validation + save + persist)
    page.fill("#mob-addr-zip", "12")
    page.click("#mob-addr-save-btn")
    assert_control("#mob-addr-save-btn (invalid zip)", page.locator("#mob-addr-err").is_visible())

    page.fill("#mob-addr-street", "820 Training Wing Blvd")
    page.fill("#mob-addr-city", "Wichita Falls")
    page.fill("#mob-addr-state", "tx")
    page.fill("#mob-addr-zip", "76311")
    page.click("#mob-addr-save-btn")
    addr_saved = page.evaluate("JSON.parse(localStorage.getItem('ping_alert_mob_home_addr') || '{}')")
    assert_control("#mob-addr-save-btn (valid save)", page.locator("#mob-addr-saved").is_visible() and addr_saved.get("street") == "820 Training Wing Blvd" and addr_saved.get("state") == "TX")

    # Profile Test Alert & Install App buttons
    page.click("#mob-test-notify-btn")
    assert_control("#mob-test-notify-btn", page.locator("#mob-notify-fallback").is_visible())
    page.click("#mob-notify-fallback-close")
    page.click("#mob-profile-install-btn")
    assert_control("#mob-profile-install-btn", page.locator("#mob-install-sheet").is_visible())
    page.click("#mob-install-sheet-close")

    # Profile Quiet Hours controls
    page.click("#mob-routine-mute")
    page.select_option("#mob-quiet-hours-sel", "2200-0600")
    q_saved = page.evaluate("JSON.parse(localStorage.getItem('ping_alert_mob_quiet_hours') || '{}')")
    assert_control("#mob-routine-mute", q_saved.get("routineMuted") is True)
    assert_control("#mob-quiet-hours-sel", q_saved.get("window") == "2200-0600")

    # Return to Home tab & test Unlink + Leave buttons
    page.click('button[data-mob-tab="home"]')
    assert_control("tab:home", page.locator('button[data-mob-tab="home"]').get_attribute("aria-selected") == "true" and page.locator("#mob-device-settings-card").is_visible())

    page.click("#mob-btn-unlink-device")
    assert_control("#mob-btn-unlink-device", page.locator("#mob-pair-view").is_visible())

    # Re-pair quickly and test #mob-leave-btn
    page.fill("#mob-code-input", "A7K9P2")
    page.click("#mob-pair-btn")
    page.click("#mob-leave-btn")
    assert_control("#mob-leave-btn", page.locator("#mob-pair-view").is_visible())

    # --- 6. ACTIVE ALERT & ALL CLEAR CONTROLS (DEMO ALERT + 360x740 ABOVE-THE-FOLD CHECK) ---
    page.set_viewport_size({"width": 360, "height": 740})
    page.goto(mobile_url + "?demo_alert=1&accountability=1", wait_until="networkidle")
    fold_info = page.evaluate("""() => {
      const s = document.getElementById('mob-btn-safe').getBoundingClientRect();
      const a = document.getElementById('mob-btn-assist').getBoundingClientRect();
      const nav = document.getElementById('mob-bottom-nav').getBoundingClientRect();
      return {
        safeH: Math.round(s.height),
        assistH: Math.round(a.height),
        gap: Math.round(a.top - s.bottom),
        assistBottom: Math.round(a.bottom),
        navTop: Math.round(nav.top),
        overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    }""")
    record(
        "360x740 Active Alert: Safe & Need Assistance >=44px, >=14px gap, above bottom nav, 0 overflow",
        fold_info["safeH"] >= 44 and fold_info["assistH"] >= 44 and fold_info["gap"] >= 14 and fold_info["assistBottom"] <= fold_info["navTop"] and fold_info["overflow"] <= 0,
        str(fold_info)
    )

    # Click I Am Safe then Need Assistance (after waiting out slip-lock)
    page.click("#mob-btn-safe")
    assert_control("#mob-btn-safe (I Am Safe)", page.locator("#mob-ack-status").is_visible() and "Reported Safe" in page.locator("#mob-ack-status").inner_text())
    page.wait_for_timeout(1600)
    page.click("#mob-btn-assist")
    assert_control("#mob-btn-assist (Need Assistance)", "Need Assistance" in page.locator("#mob-ack-status").inner_text())

    # Deliver All Clear via window.postMessage and test #mob-btn-standby
    page.evaluate("""() => {
      window.postMessage({
        __pingAlertPair: true,
        code: 'DEMO82',
        payload: { type: 'allclear', id: 'PA-SPS-2026-1222-ACCT', mode: 'LIVE', title: 'Stand-Down Issued', sentAt: new Date().toISOString() }
      }, '*');
    }""")
    page.wait_for_timeout(150)
    assert_control("All Clear card renders", page.locator("#mob-allclear-card").is_visible())
    page.click("#mob-btn-standby")
    assert_control("#mob-btn-standby", page.locator("#mob-idle-card").is_visible())

    # Verify contrast on Alert & Profile in both Light and Dark themes
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(mobile_url + "?demo_alert=1&accountability=1", wait_until="networkidle")
    for th in ("light", "dark"):
        cur = page.evaluate("document.documentElement.getAttribute('data-theme')")
        if cur != th:
            page.click("#mob-theme-toggle")
        alert_c = page.evaluate(JS_CONTRAST_CHECK, [
            "#mob-alert-banner", "#mob-alert-title", "#mob-alert-meta",
            "#mob-base-zone", "#mob-base-instructions", "#mob-btn-safe", "#mob-btn-assist"
        ])
        page.click('button[data-mob-tab="profile"]')
        prof_c = page.evaluate(JS_CONTRAST_CHECK, [
            "#mob-prof-fullname", "#mob-addr-save-btn", "#mob-test-notify-btn",
            "#mob-profile-install-btn", "#mob-notify-perm-status"
        ])
        page.click('button[data-mob-tab="home"]')
        all_c = alert_c + prof_c
        record(
            f"Alert & Profile WCAG AA contrast >= 4.5:1 ({th} theme)",
            all(r["ok"] for r in all_c),
            f"fails={[r for r in all_c if not r['ok']]}"
        )

    # Verify standalone mode hides #mob-install-app-btn and shows Installed badge
    ctx_sa = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    ctx_sa.add_init_script("""
      Object.defineProperty(window.navigator, 'standalone', { get: () => true, configurable: true });
    """)
    pg_sa = ctx_sa.new_page()
    pg_sa.goto(mobile_url, wait_until="networkidle")
    sa_ok = (not pg_sa.locator("#mob-install-app-btn").is_visible()) and pg_sa.locator("#mob-installed-badge").is_visible()
    record("Standalone mode hides #mob-install-app-btn and shows Installed badge", sa_ok)
    ctx_sa.close()

    # Verify real BroadcastChannel console-mobile live alert + ACK roundtrip
    page.goto(mobile_url + "?pair=K7M9P2&sim=1", wait_until="networkidle")
    bc_res = page.evaluate("""async () => {
      const bc = new BroadcastChannel('ping-alert-pair-K7M9P2');
      const ackPromise = new Promise(resolve => {
        const t = setTimeout(() => resolve(null), 1500);
        bc.onmessage = ev => {
          if (ev.data && ev.data.type === 'ack') {
            clearTimeout(t);
            resolve(ev.data);
          }
        };
      });
      bc.postMessage({
        type: 'alert',
        msgId: 'bc-sync-1',
        id: 'PA-SYNC-1',
        mode: 'LIVE',
        title: 'Console Sync Test Alert',
        accountability: false,
        sentAt: new Date().toISOString()
      });
      await new Promise(r => setTimeout(r, 150));
      const alertVis = !document.getElementById('mob-alert-card').classList.contains('hidden');
      document.getElementById('mob-btn-safe').click();
      const ack = await ackPromise;
      bc.close();
      return { alertVis, ackStatus: ack ? ack.status : null, ackAlertId: ack ? ack.alertId : null };
    }""")
    record(
        "Console-mobile BroadcastChannel live alert & ACK roundtrip preserved",
        bc_res["alertVis"] and bc_res["ackStatus"] == "acknowledged" and bc_res["ackAlertId"] == "PA-SYNC-1",
        str(bc_res)
    )

    # Verify zero "Desktop Alert" strings anywhere in connected DOM
    final_dom_text = page.evaluate("document.body.innerText")
    record("Zero 'Desktop Alert' in connected/alert DOM", "desktop alert" not in final_dom_text.lower())

    # Inventory summary
    failed_ctrls = [c for c in tested_controls if not c[1]]
    record(
        f"Full interactive control inventory ({len(tested_controls)} controls operated & verified)",
        len(failed_ctrls) == 0,
        f"failed={[c[0] for c in failed_ctrls]}" if failed_ctrls else "all interactive controls produced real state changes"
    )
    record("Full control inventory flow zero console/page errors", len(errs) == 0, "; ".join(errs))
    ctx.close()


def main():
    parser = argparse.ArgumentParser(description="Verify Ping Alert Sheppard AFB Mobile PWA")
    parser.add_argument("base_url", nargs="?", default=None, help="Base URL to /mobile/ (optional; starts local static server if omitted)")
    args = parser.parse_args()

    srv = None
    if args.base_url:
        mobile_url = args.base_url if args.base_url.endswith("/") else args.base_url + "/"
    else:
        srv, mobile_url = start_static_server()
        print(f"Started local static server at {mobile_url}", flush=True)

    try:
        verify_static_files_and_manifest(mobile_url)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, channel="chromium")
            try:
                verify_viewport_and_theme(browser, mobile_url, "Mobile 390x844", {"width": 390, "height": 844}, True)
                verify_viewport_and_theme(browser, mobile_url, "Desktop 1366x768", {"width": 1366, "height": 768}, False)
                verify_service_worker_and_offline(browser, mobile_url)
                verify_ios_emulation(browser, mobile_url)
                verify_notifications_granted_and_denied(browser, mobile_url)
                verify_gfe_byod_and_full_control_inventory(browser, mobile_url)
            finally:
                browser.close()
    finally:
        if srv:
            srv.shutdown()

    passed = sum(1 for _, ok, _ in RESULTS if ok)
    failed = sum(1 for _, ok, _ in RESULTS if not ok)
    print("\n" + "=" * 64, flush=True)
    print(f"QA SUMMARY: {passed} PASS, {failed} FAIL (total {len(RESULTS)})", flush=True)
    if IGNORED_API_ERRORS:
        print(f"Explicitly ignored expected static-host /api/ errors ({len(IGNORED_API_ERRORS)}):", flush=True)
        for e in IGNORED_API_ERRORS:
            print(f"  - {e}", flush=True)
    else:
        print("Ignored /api/ errors: 0 (clean static-host behavior)", flush=True)
    print("=" * 64, flush=True)
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
