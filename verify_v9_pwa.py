#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""End-to-end verification suite for Ping Alert v9 Mobile App Registration & QR-Paired PWA.
Usage:
  python3 verify_v9_pwa.py [--base http://127.0.0.1:PORT]
"""
import argparse
import http.server
import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.abspath(__file__))
SITE_DIR = os.path.join(ROOT, "site")
SHOTS_DIR = os.path.join(ROOT, "verify-shots")
RESULTS_PATH = os.path.join(ROOT, "verify-v9-results.json")
CHROME_PATH = "/usr/bin/google-chrome"

CODE_RE = re.compile(r"^[A-HJ-NP-Z2-9]{6}$")

CHECKS = []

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
  const results = [];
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
    results.push({ sel, cr: Number(cr.toFixed(2)), threshold, ok: cr >= threshold, fg: cs.color, bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})` });
  }
  return results;
}"""

JS_SMALL_TEXT = """(rootSel) => {
  const root = document.querySelector(rootSel) || document.body;
  const bad = [];
  root.querySelectorAll('*').forEach(e => {
    if (e.closest('[aria-hidden="true"]')) return;
    const hasDirectText = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0);
    if (!hasDirectText) return;
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    if (r.width <= 0 || r.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none') return;
    const fs = parseFloat(cs.fontSize);
    if (fs < 12) bad.push({ tag: e.tagName, id: e.id, cls: String(e.className).slice(0, 30), fs, txt: e.textContent.trim().slice(0, 30) });
  });
  return bad;
}"""


def record(name, ok, detail="", show_detail=False):
    CHECKS.append({"name": name, "ok": bool(ok), "detail": str(detail)})
    status = "PASS" if ok else "FAIL"
    suffix = f" — {detail}" if detail and (show_detail or not ok) else ""
    print(f"[{status}] {name}{suffix}", flush=True)


def find_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def http_json(url, method="GET", body=None, timeout=5):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            parsed = json.loads(raw) if raw else {}
        except Exception:
            parsed = {"raw": raw}
        return e.code, parsed


def wait_for_server(base_url, timeout=10.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            st, data = http_json(base_url + "/api/health", timeout=2)
            if st == 200 and data.get("ok"):
                return True
        except Exception:
            pass
        time.sleep(0.15)
    return False


def start_node_server(port, extra_env=None):
    env = os.environ.copy()
    env["PORT"] = str(port)
    env["HOST"] = "127.0.0.1"
    if extra_env:
        env.update({k: str(v) for k, v in extra_env.items()})
    proc = subprocess.Popen(
        ["node", os.path.join(ROOT, "server", "index.js")],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    base = f"http://127.0.0.1:{port}"
    if not wait_for_server(base):
        proc.terminate()
        out, err = proc.communicate(timeout=3)
        raise RuntimeError(f"Relay server failed to start on {base}: {out} {err}")
    return proc, base


def stop_proc(proc):
    if not proc:
        return
    try:
        proc.terminate()
        proc.wait(timeout=4)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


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
    return srv, f"http://127.0.0.1:{port}"


def run_static_and_server_checks(base_url):
    for rel in ("server/index.js", "server/relay-core.js"):
        r = subprocess.run(["node", "--check", os.path.join(ROOT, rel)], capture_output=True, text=True)
        record(f"node --check {rel}", r.returncode == 0, r.stderr.strip())

    with open(os.path.join(ROOT, "Dockerfile"), "r", encoding="utf-8") as f:
        df = f.read()
    record("Dockerfile has FROM, EXPOSE 8080, USER node, HEALTHCHECK, CMD",
           all(tok in df for tok in ("FROM node:", "EXPOSE 8080", "USER node", "HEALTHCHECK", "CMD ")),
           df[:200])

    with open(os.path.join(ROOT, "docker-compose.yml"), "r", encoding="utf-8") as f:
        dc = f.read()
    record("docker-compose.yml has services, ports 8080:8080, restart",
           all(tok in dc for tok in ("services:", "8080", "restart:")),
           dc[:200])

    st, data = http_json(base_url + "/api/health")
    record("/api/health returns ok:true", st == 200 and data.get("ok") is True and "pushEnabled" in data, f"{st} {data}")

    st, room = http_json(base_url + "/api/pair/create", method="POST", body={})
    code = room.get("code", "")
    record("POST /api/pair/create returns valid 6-char code", st == 201 and bool(CODE_RE.match(code)), f"{st} {room}")

    st404, d404 = http_json(base_url + "/api/pair/ZZZZZZ/join", method="POST", body={"deviceId": "x", "role": "base"})
    record("Unknown room join returns 404", st404 == 404, f"{st404} {d404}")

    st_u, d_u = http_json(base_url + "/api/does-not-exist")
    record("Unknown /api route returns 404 JSON", st_u == 404 and "error" in d_u, f"{st_u} {d_u}")

    st_c, r10 = http_json(base_url + "/api/pair/create", method="POST", body={})
    c10 = r10.get("code", "")
    statuses = []
    for i in range(1, 12):
        s, _ = http_json(base_url + f"/api/pair/{c10}/join", method="POST", body={"deviceId": f"dev-{i}", "role": "base"})
        statuses.append(s)
    record("Room enforces max 10 devices (11th join returns 409)",
           statuses[:10] == [200] * 10 and statuses[10] == 409, f"statuses={statuses}")

    rl_port = find_free_port()
    rl_proc, rl_base = start_node_server(rl_port, {"RATE_LIMIT_CREATE": 3, "RATE_LIMIT_WINDOW_MS": 60000})
    try:
        rl_statuses = []
        for _ in range(4):
            s, _ = http_json(rl_base + "/api/pair/create", method="POST", body={})
            rl_statuses.append(s)
        record("Rate limit returns 429 when exceeded",
               rl_statuses[:3] == [201, 201, 201] and rl_statuses[3] == 429, f"statuses={rl_statuses}")
    finally:
        stop_proc(rl_proc)

    ttl_port = find_free_port()
    ttl_proc, ttl_base = start_node_server(ttl_port, {"ROOM_TTL_MINUTES": 0.02})
    try:
        s1, tr = http_json(ttl_base + "/api/pair/create", method="POST", body={})
        tcode = tr.get("code", "")
        time.sleep(1.8)
        s2, _ = http_json(ttl_base + f"/api/pair/{tcode}/join", method="POST", body={"deviceId": "late", "role": "base"})
        record("Room TTL expiry removes idle room (returns 404)", s1 == 201 and s2 == 404, f"create={s1} after_ttl={s2}")
    finally:
        stop_proc(ttl_proc)


def get_events_rows(page, tab_label):
    page.click('.nav-item[data-view="events"]')
    page.wait_for_timeout(400)
    page.locator('#view-events button', has_text=tab_label).first.click()
    page.wait_for_timeout(350)
    return page.evaluate("""() => [...document.querySelectorAll('#events-log-container tbody tr')].map(tr => tr.innerText.replace(/\\s+/g, ' ').trim())""")


def launch_home_scenario(page, idx=0):
    page.click('.nav-item[data-view="home"]')
    page.wait_for_timeout(350)
    btn = page.locator('#view-home .scenario-card button', has_text="Launch").nth(idx)
    btn.scroll_into_view_if_needed()
    btn.click()
    page.wait_for_timeout(400)
    page.check("#launch-verify-chk")
    page.click("#launch-confirm-btn")
    page.wait_for_timeout(600)
    if page.locator("#drawer-qrc.open").count():
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)


def mode_switch(page, to_ex):
    page.click("#btn-mode-ex" if to_ex else "#btn-mode-live")
    page.wait_for_timeout(350)
    if page.locator("#modal-mode-switch.open").count():
        page.click("#mode-switch-confirm-btn")
        page.wait_for_timeout(450)


def launch_browser(pw):
    for p in (CHROME_PATH, "/opt/google/chrome/chrome"):
        if os.path.isfile(p):
            return pw.chromium.launch(executable_path=p)
    try:
        return pw.chromium.launch(channel="chrome")
    except Exception:
        return pw.chromium.launch()


def rect_intersect_area(a, b):
    if not a or not b:
        return 0.0
    ix = max(0.0, min(a["x"] + a["width"], b["x"] + b["width"]) - max(a["x"], b["x"]))
    iy = max(0.0, min(a["y"] + a["height"], b["y"] + b["height"]) - max(a["y"], b["y"]))
    return round(ix * iy, 2)


def run_v9_ux_regressions(browser, base_url):
    """Comprehensive regression checks for Gate 2 Rennie findings V9-UX-01..14 + 200% reflow."""

    # V9-UX-03 & V9-UX-09 & V9-UX-13 (desktop): Drawer QR/code above fold, no false is-done stepper, radio arrow keys
    for (w, h, theme) in ((1366, 768, "light"), (1366, 768, "dark"), (1024, 768, "light"), (1024, 768, "dark")):
        ctx = browser.new_context(viewport={"width": w, "height": h})
        pg = ctx.new_page()
        pg.goto(base_url + "/", wait_until="domcontentloaded")
        pg.wait_for_timeout(600)
        if theme == "dark":
            pg.click("#btn-theme-toggle")
            pg.wait_for_timeout(250)
        pg.click(".operator-btn")
        pg.wait_for_timeout(700)

        fold = pg.evaluate("""() => {
          const profActive = document.querySelector('#view-profile').classList.contains('active');
          const qr = document.querySelector('#pwa-qr-container');
          const code = document.querySelector('#pwa-pair-code');
          const simBtn = document.querySelector('#pwa-btn-simulator');
          const qrr = qr.getBoundingClientRect();
          const cr = code.getBoundingClientRect();
          const sr = simBtn.getBoundingClientRect();
          const hasSvg = !!qr.querySelector('svg');
          const falseDone = document.querySelectorAll('#pwa-companion-drawer .pwa-stepper-item.is-done').length;
          return {
            profActive,
            hasSvg,
            scrollY: window.scrollY,
            vh: window.innerHeight,
            qrTop: Math.round(qrr.top), qrBottom: Math.round(qrr.bottom), qrW: Math.round(qrr.width), qrH: Math.round(qrr.height),
            codeTop: Math.round(cr.top), codeBottom: Math.round(cr.bottom),
            simTop: Math.round(sr.top), simBottom: Math.round(sr.bottom),
            falseDone
          };
        }""")
        qr_ok = fold["profActive"] and fold["hasSvg"] and fold["qrW"] > 0 and fold["qrH"] > 0 and fold["qrTop"] >= 0 and fold["qrBottom"] <= fold["vh"] + 2
        code_ok = fold["codeTop"] >= 0 and fold["codeBottom"] <= fold["vh"] + 2
        record(
            f"V9-UX-03 {w}x{h} {theme}: QR & pairing code visible on Profile page open",
            fold["scrollY"] == 0 and qr_ok and code_ok,
            f"vh={fold['vh']} qr=[{fold['qrTop']}..{fold['qrBottom']}] code=[{fold['codeTop']}..{fold['codeBottom']}] svg={fold['hasSvg']}",
            show_detail=True,
        )
        if (w, h) == (1366, 768) and theme == "light":
            # V9-UX-09: No false is-done and anchor scrolls
            pg.locator('.pwa-stepper-anchor[data-scroll-target="pwa-reg-step-alerts"]').click()
            pg.wait_for_timeout(450)
            after_scroll = pg.evaluate("window.scrollY")
            record(
                "V9-UX-09: Registration section anchors have 0 false is-done states and scroll target into view",
                fold["falseDone"] == 0 and after_scroll > 0,
                f"falseDone={fold['falseDone']} scrollYAfterAnchor={round(after_scroll)}",
                show_detail=True,
            )
            # V9-UX-13 desktop radiogroup arrow keys + roving tabindex
            pg.locator("#pwa-reg-role-base").focus()
            pg.keyboard.press("ArrowRight")
            pg.wait_for_timeout(150)
            r_after_right = pg.evaluate("""() => {
              const b = document.querySelector('#pwa-reg-role-base');
              const f = document.querySelector('#pwa-reg-role-family');
              return { active: document.activeElement.id, bChk: b.getAttribute('aria-checked'), fChk: f.getAttribute('aria-checked'), bTab: b.tabIndex, fTab: f.tabIndex };
            }""")
            pg.keyboard.press("ArrowLeft")
            pg.wait_for_timeout(150)
            r_after_left = pg.evaluate("""() => {
              const b = document.querySelector('#pwa-reg-role-base');
              const f = document.querySelector('#pwa-reg-role-family');
              return { active: document.activeElement.id, bChk: b.getAttribute('aria-checked'), fChk: f.getAttribute('aria-checked'), bTab: b.tabIndex, fTab: f.tabIndex };
            }""")
            record(
                "V9-UX-13 (desktop): Role radiogroup supports ArrowRight/ArrowLeft & roving tabindex",
                r_after_right["active"] == "pwa-reg-role-family" and r_after_right["fChk"] == "true" and r_after_right["fTab"] == 0 and r_after_right["bTab"] == -1 and
                r_after_left["active"] == "pwa-reg-role-base" and r_after_left["bChk"] == "true" and r_after_left["bTab"] == 0 and r_after_left["fTab"] == -1,
                f"right={r_after_right} left={r_after_left}",
                show_detail=True,
            )
        ctx.close()

    # V9-UX-04, V9-UX-05 (simulator), V9-UX-08, V9-UX-14 across 1366x768 & 1024x768, Light & Dark
    for (w, h, theme) in ((1366, 768, "light"), (1366, 768, "dark"), (1024, 768, "light"), (1024, 768, "dark")):
        ctx = browser.new_context(viewport={"width": w, "height": h})
        pg = ctx.new_page()
        pg.goto(base_url + "/", wait_until="domcontentloaded")
        pg.wait_for_timeout(650)
        if theme == "dark":
            pg.click("#btn-theme-toggle")
            pg.wait_for_timeout(250)
        pg.click(".operator-btn")
        pg.wait_for_timeout(600)
        pg.click("#pwa-btn-simulator")
        pg.wait_for_timeout(850)

        geom = pg.evaluate("""() => {
          const dock = document.querySelector('#pwa-sim-dock').getBoundingClientRect();
          const dockBox = { x: dock.x, y: dock.y, width: dock.width, height: dock.height };
          const controls = [];
          const pushCtrl = (label, el) => {
            if (!el) return;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return;
            controls.push({ label, x: r.x, y: r.y, width: r.width, height: r.height });
          };
          pushCtrl('Show All 11 Scenarios', document.querySelector('#btn-toggle-all-sc'));
          pushCtrl('Open Scenarios & QRCs', [...document.querySelectorAll('#home-tier-qrc button')].find(b => /Open Scenarios/i.test(b.innerText)));
          document.querySelectorAll('#home-qrc-grid .qrc-launch-card button').forEach((b, i) => {
            if (/Launch/i.test(b.innerText)) pushCtrl(`Launch[${i}]:${b.innerText.trim()}`, b);
          });
          const overflow = document.documentElement.scrollWidth - window.innerWidth;
          return { dockBox, controls, overflow };
        }""")
        overlaps = []
        for c in geom["controls"]:
            area = rect_intersect_area(geom["dockBox"], c)
            if area > 0:
                overlaps.append((c["label"], area, c))
        record(
            f"V9-UX-04 {w}x{h} {theme}: Simulator dock has 0 overlap with Launch/Scenarios controls & 0 overflow",
            len(overlaps) == 0 and geom["overflow"] <= 0 and len(geom["controls"]) >= 4,
            f"dock=[x={round(geom['dockBox']['x'])},w={round(geom['dockBox']['width'])}] controls={len(geom['controls'])} overlaps={overlaps} overflow={geom['overflow']}",
            show_detail=True,
        )

        # V9-UX-14 once (also verify button height/gap on both widths)
        bar_info = pg.evaluate("""() => {
          const bar = document.querySelector('.pwa-sim-bar');
          const dBtn = document.querySelector('#pwa-sim-drawer');
          const rBtn = document.querySelector('#pwa-sim-replay');
          const cBtn = document.querySelector('#pwa-sim-close');
          const btns = [rBtn, dBtn, cBtn].filter(Boolean).map(b => {
            const r = b.getBoundingClientRect();
            return { id: b.id, text: b.innerText.trim(), h: Math.round(r.height), x: r.x, right: r.right };
          }).sort((a, b) => a.x - b.x);
          const gaps = [];
          for (let i = 1; i < btns.length; i += 1) gaps.push(Math.round(btns[i].x - btns[i - 1].right));
          return { barText: bar.innerText, btns, gaps };
        }""")
        if (w, h) == (1366, 768) and theme == "light":
            d_txt = next((b["text"] for b in bar_info["btns"] if b["id"] == "pwa-sim-drawer"), "")
            record(
                "V9-UX-14: Simulator bar uses 'Registration', drops '390×620', buttons >=32px tall & >=8px apart",
                d_txt == "Registration" and "390×620" not in bar_info["barText"] and "390x620" not in bar_info["barText"] and
                all(b["h"] >= 32 for b in bar_info["btns"]) and all(g >= 8 for g in bar_info["gaps"]),
                f"btns={bar_info['btns']} gaps={bar_info['gaps']}",
                show_detail=True,
            )

        # V9-UX-05 inside simulator iframe (Live alert, Base Personnel)
        launch_home_scenario(pg, 0)
        pg.wait_for_timeout(700)
        sim_frame = pg.frame_locator("#pwa-sim-iframe")
        sim_ack_geo = sim_frame.locator("body").evaluate("""() => {
          const s = document.querySelector('#mob-btn-safe').getBoundingClientRect();
          const a = document.querySelector('#mob-btn-assist').getBoundingClientRect();
          return {
            innerH: window.innerHeight,
            safeTop: Math.round(s.top), safeBottom: Math.round(s.bottom), safeH: Math.round(s.height),
            assistTop: Math.round(a.top), assistBottom: Math.round(a.bottom), assistH: Math.round(a.height),
            gap: Math.round(a.top - s.bottom)
          };
        }""")
        record(
            f"V9-UX-05 (sim) {w}x{h} {theme}: Safe & Need Assistance both fully visible in simulator viewport",
            sim_ack_geo["safeTop"] >= 0 and sim_ack_geo["safeBottom"] <= sim_ack_geo["innerH"] and
            sim_ack_geo["assistTop"] >= 0 and sim_ack_geo["assistBottom"] <= sim_ack_geo["innerH"] and
            sim_ack_geo["safeH"] >= 44 and sim_ack_geo["assistH"] >= 44 and sim_ack_geo["gap"] >= 14,
            f"innerH={sim_ack_geo['innerH']} safe=[{sim_ack_geo['safeTop']}..{sim_ack_geo['safeBottom']}] assist=[{sim_ack_geo['assistTop']}..{sim_ack_geo['assistBottom']}] gap={sim_ack_geo['gap']}",
            show_detail=True,
        )

        # ARC-275 SM-88 / Batch B ARC-271 3b: Accountability alerts show Need Assistance for Family Member too
        sim_frame.locator("#mob-role-family").click()
        pg.wait_for_timeout(200)
        fam_assist_vis = sim_frame.locator("#mob-btn-assist").is_visible()
        record(
            f"V9-UX-05 (sim family) {w}x{h} {theme}: Family Member shows Need Assistance on accountability alerts (SM-88)",
            fam_assist_vis,
            f"assist_vis={fam_assist_vis}",
        )
        sim_frame.locator("#mob-role-base").click()
        pg.wait_for_timeout(200)

        if (w, h) == (1366, 768) and theme == "light":
            # V9-UX-08: Replay Setup triggers 2-step mobile onboarding inside simulator
            pg.click("#pwa-sim-replay")
            pg.wait_for_timeout(400)
            s1_vis = sim_frame.locator("#mob-onboard-role-view").is_visible()
            sim_frame.locator("#mob-onboard-role-continue").click()
            pg.wait_for_timeout(300)
            s2_vis = sim_frame.locator("#mob-onboard-notify-view").is_visible()
            sim_frame.locator("#mob-onboard-btn-continue").click()
            pg.wait_for_timeout(350)
            alert_back = sim_frame.locator("#mob-alert-card").is_visible()
            record(
                "V9-UX-08: Simulator 'Replay Setup' previews 2-step onboarding and returns to active alert",
                s1_vis and s2_vis and alert_back,
                f"step1={s1_vis} step2={s2_vis} alert_restored={alert_back}",
                show_detail=True,
            )
            pg.screenshot(path=os.path.join(SHOTS_DIR, "v9_fix_simulator_1366_light.png"))
        if (w, h) == (1024, 768) and theme == "dark":
            pg.screenshot(path=os.path.join(SHOTS_DIR, "v9_fix_simulator_1024_dark.png"))
        ctx.close()

    # V9-UX-01: Late-join after LIVE alert launched BEFORE drawer/session creation (real phone + simulator)
    for alert_mode in ("LIVE", "EXERCISE"):
        d_ctx = browser.new_context(viewport={"width": 1366, "height": 768})
        d = d_ctx.new_page()
        d.goto(base_url + "/", wait_until="domcontentloaded")
        d.wait_for_timeout(650)
        if alert_mode == "EXERCISE":
            mode_switch(d, True)
        # Launch alert BEFORE ever opening Mobile App Registration
        launch_home_scenario(d, 0)
        d.click(".operator-btn")
        d.wait_for_timeout(750)
        code = d.locator("#pwa-pair-code").inner_text().strip()
        pair_url = f"{base_url}/mobile/?pair={code}"

        # Real mobile page joins late
        m_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        m = m_ctx.new_page()
        m.goto(pair_url, wait_until="domcontentloaded")
        m.wait_for_timeout(900)

        # V9-UX-06: Check pending banner color & text on Step 1 and Step 2
        p1 = m.evaluate("""() => {
          const el = document.querySelector('#mob-onboard-pending-role');
          const cs = getComputedStyle(el);
          return { vis: !el.classList.contains('hidden'), text: el.innerText.trim(), bg: cs.backgroundColor, border: cs.borderColor };
        }""")
        p1_contrast = m.evaluate(JS_CONTRAST_CHECK, ["#mob-onboard-pending-role"])
        m.click("#mob-onboard-role-continue")
        m.wait_for_timeout(350)
        p2 = m.evaluate("""() => {
          const el = document.querySelector('#mob-onboard-pending-banner');
          const cs = getComputedStyle(el);
          return { vis: !el.classList.contains('hidden'), text: el.innerText.trim(), bg: cs.backgroundColor, border: cs.borderColor };
        }""")
        p2_contrast = m.evaluate(JS_CONTRAST_CHECK, ["#mob-onboard-pending-banner"])

        if alert_mode == "EXERCISE":
            # ARC-275 DEF-014 (SM-89): Must be purple (#6D28D9 / #7C3AED, not amber/red) with EXERCISE + NOT A REAL EMERGENCY
            rgb = [int(x) for x in re.findall(r"\d+", p1["bg"])[:3]]
            is_purple = rgb[2] > rgb[0] and rgb[2] > rgb[1] and rgb[1] < 120
            record(
                "V9-UX-06 (EXERCISE): Pending banners use purple styling & EXERCISE wording on Steps 1-2",
                p1["vis"] and p2["vis"] and is_purple and
                "EXERCISE" in p1["text"] and "NOT A REAL EMERGENCY" in p1["text"] and
                "EXERCISE" in p2["text"] and "NOT A REAL EMERGENCY" in p2["text"] and
                all(r["ok"] for r in p1_contrast + p2_contrast),
                f"step1={p1} step2={p2} c1={p1_contrast} c2={p2_contrast}",
                show_detail=True,
            )
        else:
            rgb = [int(x) for x in re.findall(r"\d+", p1["bg"])[:3]]
            is_red = rgb[0] > 100 and rgb[1] < 60
            record(
                "V9-UX-06 (LIVE): Pending banners use alarm-red styling on Steps 1-2",
                p1["vis"] and p2["vis"] and is_red and all(r["ok"] for r in p1_contrast + p2_contrast),
                f"step1={p1} step2={p2} c1={p1_contrast} c2={p2_contrast}",
                show_detail=True,
            )

        m.click("#mob-onboard-btn-continue")
        m.wait_for_timeout(600)
        mob_alert_vis = m.locator("#mob-alert-card").is_visible()
        mob_banner = m.locator("#mob-alert-banner").inner_text()
        mob_title = m.locator("#mob-alert-title").inner_text()
        mode_match = ("EXERCISE" in mob_banner and "NOT A REAL EMERGENCY" in mob_banner) if alert_mode == "EXERCISE" else ("EMERGENCY ALERT" in mob_banner and "EXERCISE" not in mob_banner)

        # V9-UX-07: Exercise title must contain EXERCISE strictly once
        if alert_mode == "EXERCISE":
            ex_count = len(re.findall(r"\bEXERCISE\b", mob_title, re.I))
            record(
                "V9-UX-07 (phone): Exercise alert title contains EXERCISE exactly once",
                ex_count == 1,
                f"count={ex_count} title={mob_title!r}",
                show_detail=True,
            )
            # Send ACK and verify Exercise Events Log row contains EXERCISE only once
            m.click("#mob-btn-safe")
            m.wait_for_timeout(650)
            d.click("#pwa-drawer-done")
            d.wait_for_timeout(200)
            ex_rows = get_events_rows(d, "EXERCISE")
            ack_row = next((r for r in ex_rows if "Mobile evaluator (Base Personnel) acknowledged – Safe" in r), "")
            log_ex_count = len(re.findall(r"\bEXERCISE\b", ack_row))
            # Table columns: # (0), Zulu (1), Category (2), Controller (3), Event Description (4), Trail (5)
            ack_msg_cell = d.evaluate("""() => {
              const rows = [...document.querySelectorAll('#events-log-container tbody tr')];
              const tr = rows.find(r => r.innerText.includes('Mobile evaluator (Base Personnel) acknowledged'));
              if (!tr) return '';
              const tds = [...tr.querySelectorAll('td')];
              return tds[4] ? tds[4].innerText.trim() : tr.innerText.trim();
            }""")
            msg_ex_count = len(re.findall(r"\bEXERCISE\b", ack_msg_cell))
            record(
                "V9-UX-07 (log): Exercise ACK log text contains EXERCISE exactly once (no duplicate prefix/suffix)",
                bool(ack_msg_cell) and msg_ex_count == 1,
                f"msg_ex_count={msg_ex_count} cell={ack_msg_cell!r}",
                show_detail=True,
            )
            d.click(".operator-btn")
            d.wait_for_timeout(350)

        # Phone Simulator opened AFTER alert launched before session creation
        d.click("#pwa-btn-simulator")
        d.wait_for_timeout(850)
        sim_frame = d.frame_locator("#pwa-sim-iframe")
        sim_vis = sim_frame.locator("#mob-alert-card").is_visible()
        sim_banner = sim_frame.locator("#mob-alert-banner").inner_text() if sim_vis else ""
        sim_mode_match = ("EXERCISE" in sim_banner) if alert_mode == "EXERCISE" else ("EMERGENCY ALERT" in sim_banner and "EXERCISE" not in sim_banner)
        record(
            f"V9-UX-01 ({alert_mode}): Late-joining phone AND simulator receive alert launched before session creation",
            mob_alert_vis and mode_match and sim_vis and sim_mode_match,
            f"code={code} phone={mob_alert_vis}/{mob_banner!r} sim={sim_vis}/{sim_banner!r}",
            show_detail=True,
        )
        m_ctx.close()
        d_ctx.close()

    # V9-UX-01 All Clear before session creation clears tracked alert
    ac_ctx = browser.new_context(viewport={"width": 1366, "height": 768})
    ac = ac_ctx.new_page()
    ac.goto(base_url + "/", wait_until="domcontentloaded")
    ac.wait_for_timeout(600)
    launch_home_scenario(ac, 0)
    ac.click("#banner-all-clear-btn")
    ac.wait_for_timeout(300)
    ac.check("#cancel-verify-chk")
    ac.click("#cancel-confirm-btn")
    ac.wait_for_timeout(400)
    ac.click(".operator-btn")
    ac.wait_for_timeout(600)
    ac.click("#pwa-btn-simulator")
    ac.wait_for_timeout(700)
    ac_idle = ac.frame_locator("#pwa-sim-iframe").locator("#mob-idle-card").is_visible()
    record(
        "V9-UX-01 (all-clear): Alert cleared before session creation does NOT appear to late-joining simulator",
        ac_idle,
        f"idle_visible={ac_idle}",
        show_detail=True,
    )
    ac_ctx.close()

    # V9-UX-02: Regenerate confirmation dialog (alertdialog, focus trap, Escape cancel) + session_ended on phone & simulator
    rd_ctx = browser.new_context(viewport={"width": 1366, "height": 768})
    rd = rd_ctx.new_page()
    rd.goto(base_url + "/", wait_until="domcontentloaded")
    rd.wait_for_timeout(650)
    rd.click(".operator-btn")
    rd.wait_for_timeout(700)
    old_code = rd.locator("#pwa-pair-code").inner_text().strip()

    rm_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    rm = rm_ctx.new_page()
    rm.goto(f"{base_url}/mobile/?pair={old_code}", wait_until="domcontentloaded")
    rm.wait_for_timeout(850)
    rm.click("#mob-onboard-role-continue")
    rm.wait_for_timeout(250)
    rm.click("#mob-onboard-btn-continue")
    rm.wait_for_timeout(600)

    # Also open simulator paired to same session
    rd.click("#pwa-btn-simulator")
    rd.wait_for_timeout(800)
    rd.click("#pwa-sim-drawer")
    rd.wait_for_timeout(450)

    # Click Regenerate -> assert alertdialog with device count, Escape cancels & returns focus
    rd.click("#pwa-btn-regenerate")
    rd.wait_for_timeout(300)
    dlg_info = rd.evaluate("""() => {
      const m = document.querySelector('#pwa-regen-confirm-modal');
      return {
        open: m.classList.contains('open'),
        role: m.getAttribute('role'),
        ariaModal: m.getAttribute('aria-modal'),
        desc: (document.querySelector('#pwa-regen-modal-desc') || {}).innerText || ''
      };
    }""")
    dlg_trapped = True
    for _ in range(6):
        rd.keyboard.press("Tab")
        if not rd.evaluate("!!document.activeElement.closest('#pwa-regen-confirm-modal')"):
            dlg_trapped = False
    rd.keyboard.press("Escape")
    rd.wait_for_timeout(250)
    after_cancel_focus = rd.evaluate("document.activeElement ? document.activeElement.id : ''")
    after_cancel_code = rd.locator("#pwa-pair-code").inner_text().strip()
    phone_badge_cancel = rm.locator("#mob-conn-badge").inner_text().strip()
    record(
        "V9-UX-02 (cancel): Regenerate shows alertdialog mentioning paired devices; Escape cancels & keeps session",
        dlg_info["open"] and dlg_info["role"] == "alertdialog" and dlg_info["ariaModal"] == "true" and
        "disconnects" in dlg_info["desc"].lower() and dlg_trapped and
        after_cancel_focus == "pwa-btn-regenerate" and after_cancel_code == old_code and
        phone_badge_cancel == "Connected",
        f"dlg={dlg_info} trapped={dlg_trapped} focus={after_cancel_focus} code={after_cancel_code} badge={phone_badge_cancel}",
        show_detail=True,
    )

    # Confirm Regenerate -> phone AND simulator immediately leave Connected & show Session ended
    rd.click("#pwa-btn-regenerate")
    rd.wait_for_timeout(250)
    rd.click("#pwa-regen-confirm-btn")
    rd.wait_for_timeout(900)
    new_code = rd.locator("#pwa-pair-code").inner_text().strip()
    phone_badge = rm.locator("#mob-conn-badge").inner_text().strip()
    phone_pair_vis = rm.locator("#mob-pair-view").is_visible()
    phone_err = rm.locator("#mob-pair-err").inner_text().strip()
    sim_frame = rd.frame_locator("#pwa-sim-iframe")
    sim_badge = sim_frame.locator("#mob-conn-badge").inner_text().strip()
    sim_pair_vis = sim_frame.locator("#mob-pair-view").is_visible()
    sim_err = sim_frame.locator("#mob-pair-err").inner_text().strip()

    # Launch new alert and verify disconnected old phone does NOT receive it
    rd.click("#pwa-drawer-done")
    rd.wait_for_timeout(200)
    launch_home_scenario(rd, 0)
    rm.wait_for_timeout(600)
    old_phone_got_alert = rm.locator("#mob-alert-card").is_visible()
    record(
        "V9-UX-02 (confirm): Regenerate disconnects phone & simulator with session-ended state; new alerts do not leak",
        new_code != old_code and phone_badge == "Disconnected" and phone_pair_vis and "Session ended" in phone_err and
        sim_badge == "Disconnected" and sim_pair_vis and "Session ended" in sim_err and (not old_phone_got_alert),
        f"old={old_code}->new={new_code} phone={phone_badge}/{phone_pair_vis}/{phone_err[:40]!r} sim={sim_badge}/{sim_pair_vis}/{sim_err[:40]!r} leaked={old_phone_got_alert}",
        show_detail=True,
    )
    rm_ctx.close()
    rd_ctx.close()

    # V9-UX-05 (mobile 390x844 & 360x740), V9-UX-10 (360x740 Step 2), V9-UX-11 (install banner hidden), V9-UX-12 (placeholder contrast), V9-UX-13 (mobile radio keys)
    for (mw, mh) in ((390, 844), (360, 740)):
        d2_ctx = browser.new_context(viewport={"width": 1366, "height": 768})
        d2 = d2_ctx.new_page()
        d2.goto(base_url + "/", wait_until="domcontentloaded")
        d2.wait_for_timeout(600)
        d2.click(".operator-btn")
        d2.wait_for_timeout(600)
        c2 = d2.locator("#pwa-pair-code").inner_text().strip()
        d2.click("#pwa-drawer-done")
        d2.wait_for_timeout(200)

        m2_ctx = browser.new_context(viewport={"width": mw, "height": mh}, is_mobile=True, has_touch=True)
        m2 = m2_ctx.new_page()

        if (mw, mh) == (360, 740):
            # V9-UX-12: placeholder contrast on #mob-code-input
            m2.goto(f"{base_url}/mobile/", wait_until="domcontentloaded")
            m2.wait_for_timeout(500)
            ph = m2.evaluate("""() => {
              const inp = document.querySelector('#mob-code-input');
              const phColor = getComputedStyle(inp, '::placeholder').color;
              const bgColor = getComputedStyle(inp).backgroundColor;
              const p = s => s.match(/\\d+/g).slice(0,3).map(Number);
              const lum = ([r,g,b]) => [r,g,b].map(v => { const x=v/255; return x<=0.03928 ? x/12.92 : Math.pow((x+0.055)/1.055,2.4); })
                .reduce((acc,v,i)=>acc+v*[0.2126,0.7152,0.0722][i],0);
              const l1 = lum(p(phColor)), l2 = lum(p(bgColor));
              const cr = (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
              return { phColor, bgColor, cr: Number(cr.toFixed(2)) };
            }""")
            record(
                "V9-UX-12: #mob-code-input::placeholder contrast >= 4.5:1",
                ph["cr"] >= 4.5,
                f"placeholder={ph['phColor']} on {ph['bgColor']} => {ph['cr']}:1",
                show_detail=True,
            )

        m2.goto(f"{base_url}/mobile/?pair={c2}", wait_until="domcontentloaded")
        m2.wait_for_timeout(750)

        if (mw, mh) == (390, 844):
            # V9-UX-13 (mobile radiogroup arrow keys + roving tabindex)
            m2.locator("#mob-onboard-role-base").focus()
            m2.keyboard.press("ArrowDown")
            m2.wait_for_timeout(150)
            mr = m2.evaluate("""() => {
              const b = document.querySelector('#mob-onboard-role-base');
              const f = document.querySelector('#mob-onboard-role-family');
              return { active: document.activeElement.id, bChk: b.getAttribute('aria-checked'), fChk: f.getAttribute('aria-checked'), bTab: b.tabIndex, fTab: f.tabIndex };
            }""")
            m2.keyboard.press("ArrowUp")
            m2.wait_for_timeout(150)
            ml = m2.evaluate("""() => {
              const b = document.querySelector('#mob-onboard-role-base');
              const f = document.querySelector('#mob-onboard-role-family');
              return { active: document.activeElement.id, bChk: b.getAttribute('aria-checked'), fChk: f.getAttribute('aria-checked'), bTab: b.tabIndex, fTab: f.tabIndex };
            }""")
            record(
                "V9-UX-13 (mobile): Role radiogroup supports ArrowDown/ArrowUp & roving tabindex",
                mr["active"] == "mob-onboard-role-family" and mr["fChk"] == "true" and mr["fTab"] == 0 and mr["bTab"] == -1 and
                ml["active"] == "mob-onboard-role-base" and ml["bChk"] == "true" and ml["bTab"] == 0 and ml["fTab"] == -1,
                f"down={mr} up={ml}",
                show_detail=True,
            )

        m2.click("#mob-onboard-role-continue")
        m2.wait_for_timeout(350)

        if (mw, mh) == (360, 740):
            # V9-UX-10: Step 2 Continue button fully above fold at 360x740
            cont_geo = m2.evaluate("""() => {
              const b = document.querySelector('#mob-onboard-btn-continue').getBoundingClientRect();
              return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), scrollY: window.scrollY };
            }""")
            record(
                "V9-UX-10 (360x740): Step 2 'Continue to Ping Alert' fully above fold",
                cont_geo["scrollY"] == 0 and cont_geo["bottom"] <= 740 and cont_geo["h"] >= 44,
                f"continue=[{cont_geo['top']}..{cont_geo['bottom']}] h={cont_geo['h']} scrollY={cont_geo['scrollY']}",
                show_detail=True,
            )

        m2.click("#mob-onboard-btn-continue")
        m2.wait_for_timeout(550)
        # On idle, install banner can be shown
        launch_home_scenario(d2, 0)
        m2.wait_for_timeout(750)
        # V9-UX-11: Install banner hidden during active alert
        inst_during_alert = m2.locator("#mob-install-banner").is_visible()
        ack_geo = m2.evaluate("""() => {
          const s = document.querySelector('#mob-btn-safe').getBoundingClientRect();
          const a = document.querySelector('#mob-btn-assist').getBoundingClientRect();
          return {
            innerH: window.innerHeight,
            safeTop: Math.round(s.top), safeBottom: Math.round(s.bottom), safeH: Math.round(s.height),
            assistTop: Math.round(a.top), assistBottom: Math.round(a.bottom), assistH: Math.round(a.height),
            gap: Math.round(a.top - s.bottom),
            ov: document.documentElement.scrollWidth - window.innerWidth
          };
        }""")
        record(
            f"V9-UX-05 (mobile) {mw}x{mh}: Safe & Need Assistance fully visible above fold with >=44px & >=14px gap",
            ack_geo["safeTop"] >= 0 and ack_geo["safeBottom"] <= ack_geo["innerH"] and
            ack_geo["assistTop"] >= 0 and ack_geo["assistBottom"] <= ack_geo["innerH"] and
            ack_geo["safeH"] >= 44 and ack_geo["assistH"] >= 44 and ack_geo["gap"] >= 14 and ack_geo["ov"] <= 0,
            f"safe=[{ack_geo['safeTop']}..{ack_geo['safeBottom']}] assist=[{ack_geo['assistTop']}..{ack_geo['assistBottom']}] gap={ack_geo['gap']} ov={ack_geo['ov']}",
            show_detail=True,
        )

        # All Clear -> install banner must remain hidden
        d2.click("#banner-all-clear-btn")
        d2.wait_for_timeout(300)
        d2.check("#cancel-verify-chk")
        d2.click("#cancel-confirm-btn")
        m2.wait_for_timeout(700)
        inst_during_clear = m2.locator("#mob-install-banner").is_visible()
        record(
            f"V9-UX-11 (mobile {mw}x{mh}): Install banner hidden during active alert and All Clear",
            (not inst_during_alert) and (not inst_during_clear),
            f"during_alert={inst_during_alert} during_allclear={inst_during_clear}",
            show_detail=True,
        )
        m2_ctx.close()
        d2_ctx.close()

    # 200% zoom reflow overflow checks (683x384, 512x384, 195x422, 180x370)
    for (rw, rh, rpath) in ((683, 384, "/"), (512, 384, "/"), (195, 422, "/mobile/"), (180, 370, "/mobile/")):
        rc = browser.new_context(viewport={"width": rw, "height": rh})
        rp = rc.new_page()
        rp.goto(base_url + rpath, wait_until="domcontentloaded")
        rp.wait_for_timeout(450)
        ov = rp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        record(f"200% reflow {rw}x{rh} ({rpath}): 0 horizontal overflow", ov <= 0, f"overflow={ov}", show_detail=True)
        rc.close()


def run_browser_checks(base_url):
    os.makedirs(SHOTS_DIR, exist_ok=True)
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        try:
            # 1. Desktop checks at 1366x768 & 1024x768, Light & Command Dark
            for (w, h, theme) in ((1366, 768, "light"), (1366, 768, "dark"), (1024, 768, "light"), (1024, 768, "dark")):
                ctx = browser.new_context(viewport={"width": w, "height": h})
                pg = ctx.new_page()
                errs = []
                pg.on("console", lambda m, e=errs: e.append(m.text) if m.type == "error" else None)
                pg.on("pageerror", lambda ex, e=errs: e.append(str(ex)))
                pg.goto(base_url + "/", wait_until="domcontentloaded")
                pg.wait_for_timeout(700)
                if theme == "dark":
                    pg.click("#btn-theme-toggle")
                    pg.wait_for_timeout(350)
                overflow = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
                hdr_reg_cnt = pg.locator("#btn-test-phone").count()
                op_vis = pg.locator(".operator-btn").is_visible()
                op_rect = pg.locator(".operator-btn").bounding_box()
                in_bounds = bool(op_rect and op_rect["x"] >= 0 and (op_rect["x"] + op_rect["width"]) <= w + 1)
                title_info = pg.evaluate("""() => {
                  const t = document.querySelector('#topbar-view-title');
                  return { text: t ? t.innerText.trim() : '', sw: t ? t.scrollWidth : 999, cw: t ? t.clientWidth : 0 };
                }""")
                title_ok = title_info["text"] == "Command Home" and title_info["sw"] <= title_info["cw"] + 1
                record(f"Desktop {w}x{h} {theme}: 0 errors, 0 overflow, header clean, sidebar profile chip & full title visible",
                       len(errs) == 0 and overflow <= 0 and hdr_reg_cnt == 0 and op_vis and in_bounds and title_ok,
                       f"errs={errs} overflow={overflow} hdr_reg_cnt={hdr_reg_cnt} op_vis={op_vis} rect={op_rect} title={title_info}")
                if (w, h) == (1366, 768) and theme == "light":
                    pg.screenshot(path=os.path.join(SHOTS_DIR, "desktop_1366_light.png"))
                if (w, h) == (1024, 768) and theme == "light":
                    pg.screenshot(path=os.path.join(SHOTS_DIR, "desktop_1024_light.png"))
                if (w, h) == (1366, 768) and theme == "dark":
                    pg.screenshot(path=os.path.join(SHOTS_DIR, "desktop_1366_dark.png"))
                ctx.close()

            # 2. Full Relay End-to-End Registration & Round-Trip Flow (Desktop + Mobile PWA)
            desk_ctx = browser.new_context(viewport={"width": 1366, "height": 768})
            desk = desk_ctx.new_page()
            desk_errs = []
            desk.on("console", lambda m: desk_errs.append(m.text) if m.type == "error" else None)
            desk.on("pageerror", lambda ex: desk_errs.append(str(ex)))
            desk.goto(base_url + "/", wait_until="domcontentloaded")
            desk.wait_for_timeout(800)

            desk.locator(".operator-btn").focus()
            desk.click(".operator-btn")
            desk.wait_for_timeout(900)

            # Registration drawer content checks
            reg_info = desk.evaluate("""() => {
              const drawer = document.querySelector('#pwa-companion-drawer');
              const inputs = [...drawer.querySelectorAll('input, textarea')];
              return {
                title: (document.querySelector('#pwa-drawer-title') || {}).innerText || '',
                installCtx: (document.querySelector('#pwa-install-context') || {}).innerText || '',
                labelledBy: drawer.getAttribute('aria-labelledby'),
                bodyText: drawer.innerText,
                inputCount: inputs.length,
                roleBase: (document.querySelector('#pwa-reg-role-base') || {}).innerText || '',
                roleFamily: (document.querySelector('#pwa-reg-role-family') || {}).innerText || '',
                alertsText: (document.querySelector('#pwa-reg-step-alerts') || {}).innerText || ''
              };
            }""")
            record("Desktop registration drawer has installation context, sandbox roles, zero PII inputs, Critical Alerts preview",
                   "Mobile App Registration" in reg_info["title"] and
                   "Sheppard AFB (82d Training Wing · AETC)" in reg_info["installCtx"] and
                   reg_info["labelledBy"] == "pwa-drawer-title" and
                   reg_info["inputCount"] == 0 and
                   "Base Personnel" in reg_info["roleBase"] and "Evaluator Sandbox" in reg_info["roleBase"] and
                   "Family Member" in reg_info["roleFamily"] and "Evaluator Sandbox" in reg_info["roleFamily"] and
                   "SANDBOX-82TRW" in reg_info["roleFamily"] and
                   "iOS Critical Alerts" in reg_info["alertsText"] and
                   "Android DND-Bypass" in reg_info["alertsText"] and
                   "Web Push" in reg_info["alertsText"],
                   json.dumps(reg_info)[:500])

            # Check font sizes >= 12px and contrast spot check (Light)
            desk_small = desk.evaluate(JS_SMALL_TEXT, "#pwa-companion-drawer")
            desk_contrast_light = desk.evaluate(JS_CONTRAST_CHECK, [
                "#pwa-drawer-title", "#pwa-install-context", "#pwa-reg-step-install .pwa-sandbox-badge",
                "#pwa-reg-role-base .pwa-role-option-title", "#pwa-reg-role-family .pwa-role-option-title",
                "#pwa-btn-simulator", "#pwa-alerts-preview-list"
            ])
            desk_light_ok = len(desk_small) == 0 and all(r["ok"] for r in desk_contrast_light)
            record("Desktop registration drawer (Light): fonts >= 12px and contrast >= 4.5:1",
                   desk_light_ok, f"small={desk_small[:5]} contrast={desk_contrast_light}")

            pair_code = desk.locator("#pwa-pair-code").inner_text().strip()
            qr_text = desk.locator("#pwa-qr-container").get_attribute("data-qr-text") or ""
            qr_svg_ok = desk.locator("#pwa-qr-container svg path").count() > 0
            transport_txt = desk.locator("#pwa-transport-text").inner_text().strip()
            expected_url = f"{base_url}/mobile/?pair={pair_code}"
            record("Pairing step renders QR SVG, valid 6-char code, and exact URL",
                   bool(CODE_RE.match(pair_code)) and qr_svg_ok and qr_text == expected_url and "Relay connected" in transport_txt,
                   f"code={pair_code} svg={qr_svg_ok} qr_text={qr_text} transport={transport_txt}")

            # Verify desktop role selection updates suggested URL query param
            desk.click("#pwa-reg-role-family")
            desk.wait_for_timeout(150)
            fam_qr_text = desk.locator("#pwa-qr-container").get_attribute("data-qr-text") or ""
            desk.click("#pwa-reg-role-base")
            desk.wait_for_timeout(150)
            base_qr_text = desk.locator("#pwa-qr-container").get_attribute("data-qr-text") or ""
            record("Desktop role selection updates suggested role on QR URL",
                   fam_qr_text == f"{expected_url}&role=family" and base_qr_text == expected_url,
                   f"fam={fam_qr_text} base={base_qr_text}")

            desk.screenshot(path=os.path.join(SHOTS_DIR, "drawer_registration_light.png"))

            # Verify Profile page in-flow semantics (region, not modal drawer) and Back to Command Home button
            prof_semantics = desk.evaluate("""() => {
              const reg = document.querySelector('#pwa-companion-drawer');
              const prof = document.querySelector('#view-profile');
              const opBtn = document.querySelector('.operator-btn');
              return {
                profActive: prof.classList.contains('active'),
                role: reg.getAttribute('role'),
                ariaModal: reg.getAttribute('aria-modal'),
                isBackdrop: reg.classList.contains('drawer-backdrop'),
                ariaCurrent: opBtn ? opBtn.getAttribute('aria-current') : null,
                testPushExists: !!document.querySelector('#pwa-btn-test-push')
              };
            }""")
            desk.click("#pwa-drawer-done")
            desk.wait_for_timeout(250)
            back_home = desk.evaluate("document.querySelector('#view-home').classList.contains('active')")
            record("Mobile Registration runs in-flow on Profile page (region, aria-current, Back to Command Home)",
                   prof_semantics["profActive"] and prof_semantics["role"] == "region" and
                   prof_semantics["ariaModal"] is None and (not prof_semantics["isBackdrop"]) and
                   prof_semantics["ariaCurrent"] == "page" and prof_semantics["testPushExists"] and back_home,
                   f"semantics={prof_semantics} back_home={back_home}")

            # Re-open in dark mode for contrast check & screenshot
            desk.click("#btn-theme-toggle")
            desk.wait_for_timeout(250)
            desk.click(".operator-btn")
            desk.wait_for_timeout(350)
            desk_contrast_dark = desk.evaluate(JS_CONTRAST_CHECK, [
                "#pwa-drawer-title", "#pwa-install-context", "#pwa-reg-step-install .pwa-sandbox-badge",
                "#pwa-reg-role-base .pwa-role-option-title", "#pwa-reg-role-family .pwa-role-option-title",
                "#pwa-btn-simulator"
            ])
            record("Desktop registration section (Command Dark): contrast >= 4.5:1",
                   all(r["ok"] for r in desk_contrast_dark), f"contrast={desk_contrast_dark}")
            desk.screenshot(path=os.path.join(SHOTS_DIR, "drawer_registration_dark.png"))
            desk.click("#pwa-drawer-done")
            desk.wait_for_timeout(200)
            desk.click("#btn-theme-toggle")
            desk.wait_for_timeout(200)
            desk.click(".operator-btn")
            desk.wait_for_timeout(300)

            # Verify Ping Alert Command read-only preview
            desk.click("#pwa-tab-command")
            desk.wait_for_timeout(300)
            cmd_info = desk.evaluate("""() => {
              const panel = document.querySelector('#pwa-panel-command');
              const wrap = document.querySelector('#pwa-command-preview');
              const btns = [...wrap.querySelectorAll('button')];
              return {
                text: panel.innerText,
                ariaDisabled: wrap.getAttribute('aria-disabled'),
                allDisabled: btns.length > 0 && btns.every(b => b.disabled && b.getAttribute('aria-disabled') === 'true' && b.tabIndex === -1),
                btnCount: btns.length
              };
            }""")
            desk.locator("#pwa-tab-command").focus()
            landed_inside = False
            for _ in range(10):
                desk.keyboard.press("Tab")
                if desk.evaluate("!!document.activeElement.closest('#pwa-command-preview')"):
                    landed_inside = True
            record("Ping Alert Command preview is labeled read-only and non-interactive",
                   cmd_info["ariaDisabled"] == "true" and cmd_info["allDisabled"] and not landed_inside and
                   "preview only" in cmd_info["text"].lower() and "not interactive" in cmd_info["text"].lower(),
                   f"{cmd_info} landed_inside={landed_inside}")
            desk.screenshot(path=os.path.join(SHOTS_DIR, "drawer_command_preview.png"))
            desk.click("#pwa-tab-recipient")
            desk.wait_for_timeout(200)

            # 2a. Manual code entry check (opened without ?pair)
            man_ctx = browser.new_context(viewport={"width": 360, "height": 740}, is_mobile=True, has_touch=True)
            man = man_ctx.new_page()
            man.goto(f"{base_url}/mobile/", wait_until="domcontentloaded")
            man.wait_for_timeout(600)
            man_ov = man.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            man_vis = man.locator("#mob-pair-view").is_visible()
            man.fill("#mob-code-input", pair_code)
            man.click("#mob-pair-btn")
            man.wait_for_timeout(700)
            man_step1 = man.locator("#mob-onboard-role-view").is_visible()
            man_step1_ov = man.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            record("Mobile manual code entry (360x740): enters onboarding Step 1 with 0 overflow",
                   man_vis and man_step1 and man_ov <= 0 and man_step1_ov <= 0,
                   f"vis={man_vis} step1={man_step1} ov={man_ov} step1_ov={man_step1_ov}")
            man.screenshot(path=os.path.join(SHOTS_DIR, "mobile_onboard_role_360.png"))
            man_ctx.close()

            # 2b. Mobile PWA auto-pair onboarding flow at 390x844
            mob_ctx = browser.new_context(
                viewport={"width": 390, "height": 844},
                is_mobile=True,
                has_touch=True,
            )
            mob = mob_ctx.new_page()
            mob_errs = []
            mob.on("console", lambda m: mob_errs.append(m.text) if m.type == "error" else None)
            mob.on("pageerror", lambda ex: mob_errs.append(str(ex)))
            mob.goto(expected_url, wait_until="domcontentloaded")
            mob.wait_for_timeout(1200)

            manifest_href = mob.locator('link[rel="manifest"]').get_attribute("href")
            sw_state = mob.evaluate("""async () => {
              if (!('serviceWorker' in navigator)) return 'unsupported';
              const reg = await navigator.serviceWorker.ready;
              return reg && reg.active ? reg.active.state : 'none';
            }""")
            mst, mdata = http_json(f"{base_url}/mobile/manifest.webmanifest")
            record("Mobile PWA manifest present/fetchable & Service Worker activates",
                   bool(manifest_href) and mst == 200 and mdata.get("name") == "Ping Alert" and sw_state == "activated",
                   f"href={manifest_href} manifest_status={mst} name={mdata.get('name')} sw={sw_state}")

            # Verify Onboarding Step 1 (installation header, sandbox role choice, zero PII inputs, HFE metrics)
            step1_info = mob.evaluate("""() => {
              const hdr = document.querySelector('.mob-header').innerText;
              const view = document.querySelector('#mob-onboard-role-view');
              const inputs = view ? view.querySelectorAll('input, textarea').length : -1;
              const bodyFs = parseFloat(getComputedStyle(document.body).fontSize);
              const btns = [...view.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 0).map(b => {
                const r = b.getBoundingClientRect();
                return { id: b.id, w: Math.round(r.width), h: Math.round(r.height) };
              });
              return {
                hdr,
                vis: view && !view.classList.contains('hidden'),
                txt: view ? view.innerText : '',
                inputs,
                bodyFs,
                btns,
                overflow: document.documentElement.scrollWidth - window.innerWidth
              };
            }""")
            mob_small_1 = mob.evaluate(JS_SMALL_TEXT, ".mob-app")
            record("Mobile onboarding Step 1: Sheppard AFB header, sandbox roles, 0 PII inputs, >=44px targets, >=14px body, 0 overflow",
                   step1_info["vis"] and "Ping Alert" in step1_info["hdr"] and
                   "Sheppard AFB" in step1_info["hdr"] and "82d Training Wing" in step1_info["hdr"] and
                   "Evaluator Sandbox" in step1_info["txt"] and "SANDBOX-82TRW" in step1_info["txt"] and
                   step1_info["inputs"] == 0 and step1_info["bodyFs"] >= 14 and
                   all(b["h"] >= 44 and b["w"] >= 44 for b in step1_info["btns"]) and
                   len(mob_small_1) == 0 and step1_info["overflow"] <= 0,
                   f"{step1_info} small={mob_small_1[:5]}")
            mob.screenshot(path=os.path.join(SHOTS_DIR, "mobile_onboard_role.png"))

            # Select Family Member in Step 1 & advance to Step 2 (Critical Alerts / Web Push opt-in)
            mob.click("#mob-onboard-role-family")
            mob.click("#mob-onboard-role-continue")
            mob.wait_for_timeout(450)

            step2_info = mob.evaluate("""() => {
              const view = document.querySelector('#mob-onboard-notify-view');
              const cont = document.querySelector('#mob-onboard-btn-continue');
              const push = document.querySelector('#mob-onboard-btn-enable-push');
              const cr = cont ? cont.getBoundingClientRect() : { width: 0, height: 0 };
              const pr = push ? push.getBoundingClientRect() : { width: 0, height: 0 };
              return {
                vis: view && !view.classList.contains('hidden'),
                txt: view ? view.innerText : '',
                status: (document.querySelector('#mob-onboard-push-status') || {}).innerText || '',
                contDisabled: cont ? cont.disabled : true,
                contH: Math.round(cr.height),
                pushH: Math.round(pr.height),
                overflow: document.documentElement.scrollWidth - window.innerWidth
              };
            }""")
            record("Mobile onboarding Step 2: Critical Alerts explanation, non-blocking Continue, >=44px targets, 0 overflow",
                   step2_info["vis"] and "iOS Critical Alerts" in step2_info["txt"] and
                   "Android DND-Bypass" in step2_info["txt"] and "Web Push" in step2_info["txt"] and
                   len(step2_info["status"].strip()) > 10 and
                   (not step2_info["contDisabled"]) and step2_info["contH"] >= 44 and step2_info["pushH"] >= 44 and
                   step2_info["overflow"] <= 0,
                   json.dumps(step2_info)[:500])
            mob.screenshot(path=os.path.join(SHOTS_DIR, "mobile_onboard_notify.png"))

            # Continue to live idle alert screen
            mob.click("#mob-onboard-btn-continue")
            mob.wait_for_timeout(700)

            idle_txt = mob.locator("#mob-idle-msg").inner_text()
            mob_overflow = mob.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            record("Mobile PWA completes onboarding and shows live idle screen at 390x844",
                   pair_code in idle_txt and mob_overflow <= 0,
                   f"idle={idle_txt} overflow={mob_overflow}")
            mob.screenshot(path=os.path.join(SHOTS_DIR, "mobile_idle.png"))

            desk_devices_txt = desk.locator("#pwa-device-list").inner_text()
            record("Mobile onboarding role choice updates desktop paired-device pill (Family Member)",
                   "Family Member" in desk_devices_txt, desk_devices_txt)

            # Return to Command Home from Profile page
            desk.click("#pwa-drawer-done")
            desk.wait_for_timeout(300)

            # Exercise flow
            mode_switch(desk, True)
            launch_home_scenario(desk, 0)
            mob.wait_for_timeout(800)
            ex_banner = mob.locator("#mob-alert-banner").inner_text()
            ex_title = mob.locator("#mob-alert-title").inner_text()
            ex_assist_vis = mob.locator("#mob-btn-assist").is_visible()
            record("Exercise alert delivered to phone with EXERCISE banner (Family shows Need Assistance on accountability alert, SM-88)",
                   "EXERCISE" in ex_banner and "NOT A REAL EMERGENCY" in ex_banner and "EXERCISE" in ex_title and ex_assist_vis,
                   f"banner={ex_banner} title={ex_title} assist_vis={ex_assist_vis}")
            mob.screenshot(path=os.path.join(SHOTS_DIR, "mobile_exercise_alert.png"))

            # Contrast spot check & double-tap slip protection on Safe ACK
            mob_ex_contrast = mob.evaluate(JS_CONTRAST_CHECK, [
                "#mob-alert-banner", "#mob-alert-title", "#mob-family-text", "#mob-btn-safe"
            ])
            safe_rect = mob.locator("#mob-btn-safe").bounding_box()
            mob.locator("#mob-btn-safe").dblclick()
            mob.wait_for_timeout(900)
            ack_txt = mob.locator("#mob-ack-status").inner_text()
            safe_confirmed = mob.locator("#mob-btn-safe").is_disabled() and "Reported Safe" in ack_txt and "EXERCISE" in ack_txt
            ex_rows = get_events_rows(desk, "EXERCISE")
            live_rows = get_events_rows(desk, "Live")
            ex_ack_hits = [r for r in ex_rows if "Mobile evaluator (Family Member) acknowledged – Safe" in r]
            live_ack_hits = [r for r in live_rows if "Mobile evaluator (Family Member) acknowledged – Safe" in r]
            record("Exercise ACK: contrast >= 4.5:1, >= 44px target, double-tap sends once to EXERCISE log only",
                   all(r["ok"] for r in mob_ex_contrast) and bool(safe_rect and safe_rect["height"] >= 44) and
                   safe_confirmed and len(ex_ack_hits) == 1 and len(live_ack_hits) == 0,
                   f"contrast={mob_ex_contrast} rect={safe_rect} confirmed={safe_confirmed} ex_hits={len(ex_ack_hits)} live_hits={len(live_ack_hits)}")

            desk.click(".operator-btn")
            desk.wait_for_timeout(400)
            pill_txt = desk.locator("#pwa-device-list").inner_text()
            record("Desktop paired-device pill shows Acknowledged – Safe",
                   "Acknowledged – Safe" in pill_txt, pill_txt)
            desk.click("#pwa-drawer-done")
            desk.wait_for_timeout(250)

            desk.click("#banner-all-clear-btn")
            desk.wait_for_timeout(400)
            desk.check("#cancel-verify-chk")
            desk.click("#cancel-confirm-btn")
            mob.wait_for_timeout(800)
            record("Exercise All Clear reaches phone",
                   mob.locator("#mob-allclear-card").is_visible() and "EXERCISE" in mob.locator("#mob-allclear-banner").inner_text(),
                   mob.locator("#mob-allclear-banner").inner_text())

            # Live flow (switch phone back to Base Personnel)
            mob.click("#mob-role-base")
            mob.wait_for_timeout(500)
            mode_switch(desk, False)
            desk.wait_for_timeout(1600)
            launch_home_scenario(desk, 0)
            mob.wait_for_timeout(800)
            live_banner = mob.locator("#mob-alert-banner").inner_text()
            assist_vis = mob.locator("#mob-btn-assist").is_visible()
            ack_spacing = mob.evaluate("""() => {
              const s = document.querySelector('#mob-btn-safe').getBoundingClientRect();
              const a = document.querySelector('#mob-btn-assist').getBoundingClientRect();
              return Math.round(a.top - s.bottom);
            }""")
            mob_live_contrast = mob.evaluate(JS_CONTRAST_CHECK, [
                "#mob-alert-banner", "#mob-btn-safe", "#mob-btn-assist"
            ])
            record("Live alert delivered with EMERGENCY banner, >= 14px ACK button gap, and AA contrast",
                   "EMERGENCY ALERT" in live_banner and "EXERCISE" not in live_banner and assist_vis and
                   ack_spacing >= 14 and all(r["ok"] for r in mob_live_contrast),
                   f"banner={live_banner} assist_vis={assist_vis} gap={ack_spacing} contrast={mob_live_contrast}")
            mob.screenshot(path=os.path.join(SHOTS_DIR, "mobile_live_alert.png"))

            mob.click("#mob-btn-assist")
            mob.wait_for_timeout(800)
            ex_rows2 = get_events_rows(desk, "EXERCISE")
            live_rows2 = get_events_rows(desk, "Live")
            live_assist_hits = [r for r in live_rows2 if "Mobile evaluator (Base Personnel) reported Need Assistance" in r]
            ex_assist_hits = [r for r in ex_rows2 if "Mobile evaluator (Base Personnel) reported Need Assistance" in r]
            record("Live Need Assistance ACK logs strictly to Live log and not EXERCISE log",
                   len(live_assist_hits) >= 1 and len(ex_assist_hits) == 0,
                   f"live_hits={len(live_assist_hits)} ex_hits={len(ex_assist_hits)}")

            desk.click(".operator-btn")
            desk.wait_for_timeout(350)
            pill_txt2 = desk.locator("#pwa-device-list").inner_text()
            record("Desktop paired-device pill shows Need Assistance",
                   "Need Assistance" in pill_txt2, pill_txt2)
            desk.click("#pwa-drawer-done")
            desk.wait_for_timeout(250)

            desk.click("#banner-all-clear-btn")
            desk.wait_for_timeout(400)
            desk.check("#cancel-verify-chk")
            desk.click("#cancel-confirm-btn")
            mob.wait_for_timeout(800)
            record("Live All Clear reaches phone",
                   mob.locator("#mob-allclear-card").is_visible() and "EXERCISE" not in mob.locator("#mob-allclear-banner").inner_text(),
                   mob.locator("#mob-allclear-banner").inner_text())

            record("Relay flow has 0 desktop and 0 mobile console errors",
                   len(desk_errs) == 0 and len(mob_errs) == 0,
                   f"desk={desk_errs} mob={mob_errs}")

            mob_ctx.close()
            desk_ctx.close()

            # 3. Phone Simulator fallback — plain static HTTP server (no relay)
            static_srv, static_base = start_static_server()
            try:
                run_simulator_check(browser, static_base + "/", "Static HTTP simulator fallback")
            finally:
                static_srv.shutdown()

            # 4. Phone Simulator fallback — file://
            file_url = "file://" + os.path.join(SITE_DIR, "index.html")
            run_simulator_check(browser, file_url, "file:// simulator fallback")

            # 5. Gate 2 Rennie UX regression checks (V9-UX-01..14 + 200% reflow)
            run_v9_ux_regressions(browser, base_url)
        finally:
            browser.close()


def _is_expected_static_fallback_501(msg, is_static_fallback):
    """Ignore Python SimpleHTTPRequestHandler 501 POST errors ONLY on static/file fallback for /api/ routes."""
    if not is_static_fallback:
        return False
    if "501 (Unsupported method ('POST'))" not in (msg.text or ""):
        return False
    loc_url = (msg.location or {}).get("url", "")
    return "/api/" in loc_url


def run_simulator_check(browser, url, label):
    is_static_fallback = url.startswith("file://") or "Static HTTP" in label
    ctx = browser.new_context(viewport={"width": 1366, "height": 768})
    pg = ctx.new_page()
    errs = []
    pg.on(
        "console",
        lambda m: errs.append(m.text)
        if m.type == "error" and "favicon" not in m.text and not _is_expected_static_fallback_501(m, is_static_fallback)
        else None,
    )
    pg.on("pageerror", lambda ex: errs.append(str(ex)))
    pg.goto(url, wait_until="domcontentloaded")
    pg.wait_for_timeout(900)
    pg.click(".operator-btn")
    pg.wait_for_timeout(700)
    transport = pg.locator("#pwa-transport-text").inner_text().strip()
    pg.click("#pwa-btn-simulator")
    pg.wait_for_timeout(900)
    sim_frame = pg.frame_locator("#pwa-sim-iframe")
    sim_visible = pg.locator("#pwa-sim-dock").is_visible()

    launch_home_scenario(pg, 0)
    pg.wait_for_timeout(700)
    sim_alert_vis = sim_frame.locator("#mob-alert-card").is_visible()
    sim_frame.locator("#mob-btn-safe").click()
    pg.wait_for_timeout(700)

    live_rows = get_events_rows(pg, "Live")
    ack_hits = [r for r in live_rows if "Mobile evaluator (Base Personnel) acknowledged – Safe" in r]
    pg.click(".operator-btn")
    pg.wait_for_timeout(350)
    pill_ok = "Acknowledged – Safe" in pg.locator("#pwa-device-list").inner_text()
    record(f"{label}: local mode, alert->simulator->ACK->log/pill, 0 console errors",
           "Local simulator only" in transport and sim_visible and sim_alert_vis and len(ack_hits) >= 1 and pill_ok and len(errs) == 0,
           f"transport={transport} sim_vis={sim_visible} alert_vis={sim_alert_vis} acks={len(ack_hits)} pill={pill_ok} errs={errs}")
    if "Static HTTP" in label:
        pg.screenshot(path=os.path.join(SHOTS_DIR, "simulator_fallback.png"))
    ctx.close()

    # Also test V9-UX-01 late-join AND V9-UX-02 regenerate disconnect over this fallback transport
    ctx2 = browser.new_context(viewport={"width": 1366, "height": 768})
    pg2 = ctx2.new_page()
    errs2 = []
    pg2.on(
        "console",
        lambda m: errs2.append(m.text)
        if m.type == "error" and "favicon" not in m.text and not _is_expected_static_fallback_501(m, is_static_fallback)
        else None,
    )
    pg2.on("pageerror", lambda ex: errs2.append(str(ex)))
    pg2.goto(url, wait_until="domcontentloaded")
    pg2.wait_for_timeout(750)
    launch_home_scenario(pg2, 0)
    pg2.click(".operator-btn")
    pg2.wait_for_timeout(550)
    pg2.click("#pwa-btn-simulator")
    pg2.wait_for_timeout(850)
    sf2 = pg2.frame_locator("#pwa-sim-iframe")
    late_vis = sf2.locator("#mob-alert-card").is_visible()
    pg2.click("#pwa-sim-drawer")
    pg2.wait_for_timeout(350)
    pg2.click("#pwa-btn-regenerate")
    pg2.wait_for_timeout(250)
    pg2.click("#pwa-regen-confirm-btn")
    pg2.wait_for_timeout(600)
    disc_badge = sf2.locator("#mob-conn-badge").inner_text().strip()
    disc_err = sf2.locator("#mob-pair-err").inner_text().strip()
    record(
        f"{label} (V9-UX-01/02): late-join alert sync & regenerate disconnect via postMessage",
        late_vis and disc_badge == "Disconnected" and "Session ended" in disc_err and len(errs2) == 0,
        f"late_vis={late_vis} badge={disc_badge!r} err={disc_err[:45]!r} errs={errs2}",
        show_detail=True,
    )
    ctx2.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=None, help="Optional base URL of already-running relay server")
    args = ap.parse_args()

    proc = None
    try:
        if args.base:
            base_url = args.base.rstrip("/")
        else:
            port = find_free_port()
            proc, base_url = start_node_server(port)
        run_static_and_server_checks(base_url)
        run_browser_checks(base_url)
    finally:
        stop_proc(proc)

    passed = sum(1 for c in CHECKS if c["ok"])
    total = len(CHECKS)
    with open(RESULTS_PATH, "w", encoding="utf-8") as f:
        json.dump({"passed": passed, "total": total, "checks": CHECKS}, f, indent=2)
    print(f"V9 PWA: {passed}/{total} passed", flush=True)
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
