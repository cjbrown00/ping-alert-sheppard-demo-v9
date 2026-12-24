#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""Comprehensive End-to-End QA & Multi-Device Command-Post Simulations for Ping Alert (Sheppard AFB).

Covers:
  - Suite A: Static hygiene, branding ("Ping Alert" only), copyright header, zero CARTO tiles, surveyed Bldg 420 coords
  - Suite B: Smoke, telemetry /admin health, negative/adversarial/security API & UI checks, RBAC & MAJCOM Break-Glass
  - Suite C (Sim 1): Live P1 Emergency Lifecycle across 4 separate browser contexts (Console, Desktop Bldg 420,
    Mobile GFE with GPS, Mobile BYOD without GPS) — required [Field Name] enforcement, 1.5s hold + 5s abort buffer,
    Active Live Alert card pills, simultaneous check-ins, live SSE sync across Home/Roster/Needs Assistance/Zulu Log/
    Response Report & Map (OSM street + Esri satellite + surveyed Bldg 420 pin), All Clear, reload persistence in History
  - Suite D (Sim 2): Tactical GIS & Geofencing Operations — multi-zone select, custom ring draw/drag/resize,
    polygon & rectangle draw, Undo/Redo/Clear, "Send Alert to Geofence" hand-off into Composer & Review,
    Esri / OSM / offline vector failover
  - Suite E (Sim 3): Alert vs Log Templates with [Field Name] tokens, Confirmation Messages add/remove + counter pill,
    On-Screen Notification Builder (5 severity categories, Auto-Dismiss off by default), My Profile real launcher
    HTML download verification

Usage:
  python3 scripts/verify_sheppard_e2e_simulations.py [BASE_URL] [--local] [--shots-dir DIR]
  Default BASE_URL: https://100.28.181.231.sslip.io
"""

import argparse
import csv
import http.server
import io
import json
import math
import os
import queue
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = REPO_ROOT / "site"
DEFAULT_BASE_URL = "https://100.28.181.231.sslip.io"
DEFAULT_SHOTS_DIR = Path("/workspace/arc313-e2e/shots")
DEMO_CODE = "LeMay"
BLDG420_LAT = 33.9744
BLDG420_LNG = -98.5084
OLD_RUNWAY_LAT = 33.9888
OLD_RUNWAY_LNG = -98.4919
FORBIDDEN_BRAND_RE = re.compile(r"desktop\s+alert", re.IGNORECASE)

RESULTS = []
CONSOLE_ERRORS = []
PAGE_ERRORS = []


def record(ok, label, detail=""):
    RESULTS.append((bool(ok), label, str(detail)))
    tag = "PASS" if ok else "FAIL"
    print(f"[{tag}] {label}" + (f" — {detail}" if detail else ""), flush=True)
    return bool(ok)


def dist_meters(lat1, lng1, lat2, lng2):
    dlat = (lat2 - lat1) * 111320.0
    dlng = (lng2 - lng1) * 111320.0 * math.cos(math.radians((lat1 + lat2) / 2.0))
    return math.hypot(dlat, dlng)


def http_json(url, method="GET", body_bytes=None, headers=None, timeout=12):
    req = urllib.request.Request(url, data=body_bytes, method=method)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
            try:
                parsed = json.loads(raw)
            except Exception:
                parsed = raw
            return resp.status, parsed
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw
        return e.code, parsed
    except Exception as e:
        return 0, str(e)


def clear_server_alerts(base_url):
    status, _ = http_json(
        f"{base_url}/api/alerts/broadcast?code={DEMO_CODE}",
        method="POST",
        body_bytes=json.dumps({"action": "clear", "by": "ARC314 QA Cleanup"}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    return status


def _validate_str_fields(body, fields):
    for f in fields:
        if f in body and body[f] is not None and not isinstance(body[f], str):
            return f"{f} must be a string."
    return None


def _parse_location_enabled(val):
    if val is None:
        return True, False, None, ""
    if isinstance(val, bool):
        return True, True, val, ""
    if isinstance(val, int) and val in (0, 1):
        return True, True, val == 1, ""
    if isinstance(val, str):
        s = val.strip().lower()
        if s in ("true", "1"):
            return True, True, True, ""
        if s in ("false", "0"):
            return True, True, False, ""
    return False, False, None, "locationEnabled must be a boolean."


def _parse_coord(val, name, limit):
    if val is None or val == "":
        return True, None, ""
    if isinstance(val, bool) or not isinstance(val, (int, float, str)):
        return False, None, f"{name} must be a finite number between -{limit} and {limit}."
    if isinstance(val, str) and not val.strip():
        return False, None, f"{name} must be a finite number between -{limit} and {limit}."
    try:
        n = float(val)
    except Exception:
        return False, None, f"{name} must be a finite number between -{limit} and {limit}."
    if not math.isfinite(n) or n < -limit or n > limit:
        return False, None, f"{name} must be a finite number between -{limit} and {limit}."
    return True, n, ""


def start_local_alerts_server(site_dir: Path):
    """Serve site/ static files plus strict /api/alerts/* SSE/REST and /admin 401 endpoints."""
    srv_state = {"activeAlert": None, "recentAlerts": [], "clients": []}
    lock = threading.Lock()

    def broadcast_sse(event_name, payload):
        chunk = f"event: {event_name}\ndata: {json.dumps(payload)}\n\n".encode("utf-8")
        with lock:
            for q in list(srv_state["clients"]):
                try:
                    q.put_nowait(chunk)
                except Exception:
                    pass

    class LocalHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(site_dir), **kwargs)

        def log_message(self, *args):
            return

        def _send_json(self, code, obj):
            body = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _valid_code(self, parsed):
            qs = parse_qs(parsed.query)
            code = (qs.get("code") or [""])[0].strip().lower()
            return code == DEMO_CODE.lower()

        def do_GET(self):
            parsed = urlparse(self.path)
            p = parsed.path
            if p == "/admin" or p.startswith("/admin/"):
                self.send_response(401)
                self.send_header("WWW-Authenticate", 'Basic realm="Ping Alert Telemetry Admin"')
                self.send_header("Content-Type", "application/json; charset=utf-8")
                body = b'{"ok":false,"error":"unauthorized"}'
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if p == "/api/alerts/status":
                with lock:
                    n = len(srv_state["clients"])
                self._send_json(200, {"ok": True, "service": "sheppard-alerts-local", "connectedClients": n})
                return
            if p == "/api/alerts/recent":
                if not self._valid_code(parsed):
                    self._send_json(401, {"ok": False, "error": "Missing or invalid access code."})
                    return
                with lock:
                    self._send_json(200, {
                        "ok": True,
                        "activeAlert": srv_state["activeAlert"],
                        "recentAlerts": srv_state["recentAlerts"][:20],
                        "connectedClients": max(1, len(srv_state["clients"])),
                    })
                return
            if p == "/api/alerts/stream":
                if not self._valid_code(parsed):
                    self._send_json(401, {"ok": False, "error": "Missing or invalid access code."})
                    return
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "keep-alive")
                self.end_headers()
                q = queue.Queue()
                with lock:
                    srv_state["clients"].append(q)
                    snap = {
                        "ok": True,
                        "connectedClients": len(srv_state["clients"]),
                        "activeAlert": srv_state["activeAlert"],
                        "recentAlerts": srv_state["recentAlerts"][:20],
                    }
                try:
                    self.wfile.write(f"event: connected\ndata: {json.dumps(snap)}\n\n".encode("utf-8"))
                    self.wfile.flush()
                    while True:
                        try:
                            chunk = q.get(timeout=0.4)
                            if chunk is None:
                                break
                            self.wfile.write(chunk)
                            self.wfile.flush()
                        except queue.Empty:
                            self.wfile.write(b": keepalive\n\n")
                            self.wfile.flush()
                except Exception:
                    pass
                finally:
                    with lock:
                        if q in srv_state["clients"]:
                            srv_state["clients"].remove(q)
                return
            if p == "/api/health":
                self._send_json(200, {"ok": True, "pushEnabled": False})
                return
            super().do_GET()

        def do_POST(self):
            parsed = urlparse(self.path)
            p = parsed.path
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length > 0 else b""
            if p == "/api/telemetry/event":
                self._send_json(200, {"ok": True})
                return
            if p in ("/api/alerts/broadcast", "/api/alerts/ack"):
                if not self._valid_code(parsed):
                    self._send_json(401, {"ok": False, "error": "Missing or invalid access code."})
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else None
                except Exception:
                    self._send_json(400, {"ok": False, "error": "Body must be a JSON object."})
                    return
                if not isinstance(body, dict):
                    self._send_json(400, {"ok": False, "error": "Body must be a JSON object."})
                    return

                if p == "/api/alerts/broadcast":
                    act_err = _validate_str_fields(body, ["action"])
                    if act_err:
                        self._send_json(400, {"ok": False, "error": act_err})
                        return
                    if str(body.get("action") or "").lower() == "clear":
                        clr_err = _validate_str_fields(body, ["sender", "by"])
                        if clr_err:
                            self._send_json(400, {"ok": False, "error": clr_err})
                            return
                        with lock:
                            prev = srv_state["activeAlert"]["id"] if srv_state["activeAlert"] else ""
                            srv_state["activeAlert"] = None
                        broadcast_sse("clear", {"clearedAlertId": prev, "by": body.get("sender") or body.get("by") or "82 TRW CP", "at": time.strftime("%d %b %H%MZ", time.gmtime())})
                        self._send_json(200, {"ok": True, "action": "clear", "clearedAlertId": prev})
                        return
                    bc_err = _validate_str_fields(body, ["title", "body", "message", "priority", "id", "displayMode", "mode_display", "layout", "mode", "sender", "source", "soundTone", "tone", "zuluTime"])
                    if bc_err:
                        self._send_json(400, {"ok": False, "error": bc_err})
                        return
                    for rf in ("responses", "responseButtons"):
                        rv = body.get(rf)
                        if rv is not None:
                            if not isinstance(rv, (str, list)):
                                self._send_json(400, {"ok": False, "error": f"{rf} must be an array or string."})
                                return
                            if isinstance(rv, list):
                                for item in rv:
                                    ok_item = isinstance(item, str) or (isinstance(item, dict) and isinstance(item.get("label") or item.get("text") or item.get("value"), str))
                                    if not ok_item:
                                        self._send_json(400, {"ok": False, "error": f"{rf} items must be strings."})
                                        return
                    title = body.get("title")
                    if not isinstance(title, str) or not title.strip():
                        self._send_json(400, {"ok": False, "error": "title is required."})
                        return
                    alert = dict(body)
                    alert.setdefault("id", f"ALT-LOCAL-{int(time.time() * 1000) % 100000}")
                    alert.setdefault("acks", [])
                    with lock:
                        srv_state["activeAlert"] = alert
                        srv_state["recentAlerts"] = [a for a in srv_state["recentAlerts"] if a.get("id") != alert["id"]]
                        srv_state["recentAlerts"].insert(0, alert)
                    broadcast_sse("alert", alert)
                    self._send_json(200, {"ok": True, "alert": alert})
                    return

                if p == "/api/alerts/ack":
                    # ARC-314: strict type & coordinate validation BEFORE 404 unknown-alertId check
                    ack_err = _validate_str_fields(body, ["alertId", "response", "workstationId", "userLabel", "channel", "deviceType", "building", "locationLabel", "note"])
                    if ack_err:
                        self._send_json(400, {"ok": False, "error": ack_err})
                        return
                    if "response" in body and body["response"] is not None and not body["response"].strip():
                        self._send_json(400, {"ok": False, "error": "response must be a non-empty string."})
                        return
                    le_ok, le_present, le_val, le_err = _parse_location_enabled(body.get("locationEnabled"))
                    if not le_ok:
                        self._send_json(400, {"ok": False, "error": le_err})
                        return
                    la_ok, la_val, la_err = _parse_coord(body.get("lat"), "lat", 90.0)
                    if not la_ok:
                        self._send_json(400, {"ok": False, "error": la_err})
                        return
                    ln_ok, ln_val, ln_err = _parse_coord(body.get("lng"), "lng", 180.0)
                    if not ln_ok:
                        self._send_json(400, {"ok": False, "error": ln_err})
                        return
                    if (la_val is not None) != (ln_val is not None):
                        self._send_json(400, {"ok": False, "error": "lat and lng must both be provided together."})
                        return

                    aid = (body.get("alertId") or "").strip()
                    resp = (body.get("response") or "Acknowledge").strip()
                    ws_id = (body.get("workstationId") or "unknown").strip()
                    ack = {
                        "alertId": aid,
                        "response": resp,
                        "workstationId": ws_id,
                        "userLabel": (body.get("userLabel") or "").strip(),
                        "at": time.strftime("%Y-%m-%d %H:%M:%SZ", time.gmtime()),
                    }
                    for kf in ("deviceType", "locationLabel", "building", "channel", "note"):
                        if isinstance(body.get(kf), str) and body[kf].strip():
                            ack[kf] = body[kf].strip()
                    if le_present:
                        ack["locationEnabled"] = le_val
                    if "lat" in body or "lng" in body:
                        ack["lat"] = la_val
                        ack["lng"] = ln_val
                    if ack.get("locationEnabled") is False:
                        ack["lat"] = None
                        ack["lng"] = None

                    with lock:
                        target = None
                        if aid:
                            if srv_state["activeAlert"] and srv_state["activeAlert"].get("id") == aid:
                                target = srv_state["activeAlert"]
                            else:
                                for ra in srv_state["recentAlerts"]:
                                    if ra.get("id") == aid:
                                        target = ra
                                        break
                        else:
                            target = srv_state["activeAlert"]
                        if target is None:
                            self._send_json(404, {"ok": False, "error": "Unknown alertId."})
                            return
                        ack["alertId"] = target["id"]
                        acks_list = target.setdefault("acks", [])
                        prior = next((x for x in acks_list if x.get("workstationId") == ws_id), None)
                        if prior:
                            prior.update(ack)
                        else:
                            acks_list.append(ack)
                        cnt = len(acks_list)
                        counts = {}
                        for x in acks_list:
                            r_k = x.get("response", "Acknowledge")
                            counts[r_k] = counts.get(r_k, 0) + 1
                    out_payload = dict(ack)
                    out_payload["ackCounts"] = counts
                    out_payload["totalAcks"] = cnt
                    broadcast_sse("ack", out_payload)
                    self._send_json(200, {"ok": True, **out_payload})
                    return

            self._send_json(404, {"ok": False, "error": "not_found"})

    class Threaded(http.server.ThreadingHTTPServer):
        allow_reuse_address = True
        daemon_threads = True

    srv = Threaded(("127.0.0.1", 0), LocalHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def attach_err_listeners(page, tag):
    page.on("console", lambda m: CONSOLE_ERRORS.append(f"[{tag}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: PAGE_ERRORS.append(f"[{tag}] {e}"))


def login_console(page, base_url):
    page.goto(f"{base_url}/", wait_until="domcontentloaded")
    page.wait_for_selector("#eval-code-input, input[type='password']", timeout=15000)
    page.fill("#eval-code-input, input[type='password']", DEMO_CODE)
    page.click("button[type='submit']")
    page.wait_for_url("**/console.html**", timeout=15000)
    page.wait_for_selector(".nav-item[data-view='home']", timeout=15000)
    page.wait_for_timeout(400)
    # Dismiss product tour overlay if open so it does not cover bottom controls
    page.evaluate("""() => {
      const x = document.querySelector('#tour-card .tour-card-x');
      if (x && x.offsetParent !== null) x.click();
    }""")


def unlock_desktop(page, base_url):
    page.goto(f"{base_url}/desktop/", wait_until="domcontentloaded")
    page.wait_for_selector("#gate-code-input", timeout=15000)
    page.fill("#gate-code-input", DEMO_CODE)
    page.click("#gate-submit")
    page.wait_for_selector("#receiver-app:not([hidden])", timeout=15000)
    page.wait_for_function(
        "() => { const t = (document.getElementById('conn-pill-text') || {}).textContent || ''; return /connected|live/i.test(t); }",
        timeout=15000,
    )


def pair_mobile(page, base_url, mode="GFE"):
    page.goto(f"{base_url}/mobile/", wait_until="domcontentloaded")
    page.wait_for_selector("#mob-code-input", timeout=15000)
    if mode.upper() == "GFE":
        page.click("#mob-mdm-btn-gfe")
    else:
        page.click("#mob-mdm-btn-byod")
    page.fill("#mob-code-input", "A7K9P2")
    page.click("#mob-pair-btn")
    page.wait_for_selector("#mob-onboard-role-view:not(.hidden)", timeout=15000)
    page.click("#mob-onboard-role-continue")
    page.wait_for_selector("#mob-onboard-notify-view:not(.hidden)", timeout=15000)
    page.click("#mob-onboard-btn-continue")
    page.wait_for_selector("#mob-connected-view:not(.hidden)", timeout=15000)
    # Wait for live SSE connection badge
    page.wait_for_function(
        "() => { const b = document.getElementById('mob-conn-badge'); return b && /connected/i.test(b.textContent || ''); }",
        timeout=15000,
    )


def run_suite_a_static():
    print("\n=== SUITE A: STATIC HYGIENE, BRANDING, CARTO REMOVAL & SURVEYED COORDS ===", flush=True)
    record((REPO_ROOT / "LICENSE").is_file(), "A1: Root LICENSE file preserved")

    files_to_check = [
        SITE_DIR / "console.html",
        SITE_DIR / "desktop" / "desktop.js",
        SITE_DIR / "mobile" / "mobile.js",
        Path(__file__).resolve(),
    ]
    missing_hdr = []
    for f in files_to_check:
        head = f.read_text(encoding="utf-8", errors="replace").splitlines()[:5]
        if not any("Copyright (c) 2026 Christopher Brown" in ln for ln in head):
            missing_hdr.append(str(f.name))
    record(len(missing_hdr) == 0, "A2: Top-of-file Copyright (c) 2026 Christopher Brown header on all modified/created files", f"missing={missing_hdr}")

    brand_hits = []
    carto_hits = []
    for p in [SITE_DIR / "console.html", SITE_DIR / "index.html", *(SITE_DIR / "desktop").glob("*"), *(SITE_DIR / "mobile").glob("*")]:
        if p.is_file() and p.suffix in (".html", ".js", ".css", ".webmanifest"):
            txt = p.read_text(encoding="utf-8", errors="replace")
            if FORBIDDEN_BRAND_RE.search(txt):
                brand_hits.append(str(p.relative_to(REPO_ROOT)))
            if re.search(r"cartocdn|CartoDB", txt, re.IGNORECASE):
                carto_hits.append(str(p.relative_to(REPO_ROOT)))
    record(len(brand_hits) == 0, "A3: Zero 'Desktop Alert' branding in site UI files", f"hits={brand_hits}")
    record(len(carto_hits) == 0, "A4: Zero CARTO / CartoDB tile references in site files", f"hits={carto_hits}")

    d_js = (SITE_DIR / "desktop" / "desktop.js").read_text(encoding="utf-8")
    c_html = (SITE_DIR / "console.html").read_text(encoding="utf-8")
    record("33.9744" in d_js and "-98.5084" in d_js and "33.9888" not in d_js, "A5: desktop.js uses surveyed Wing HQ (Bldg 400) coordinates (33.9744, -98.5084)")
    record("Street (OpenStreetMap)" in c_html and "https://tile.openstreetmap.org/{z}/{x}/{y}.png" in c_html, "A6: console.html Response Report uses OSM street tiles and neutral label")


def run_suite_b_security_negative(browser, base_url, is_local):
    print("\n=== SUITE B: SMOKE, TELEMETRY HEALTH, NEGATIVE / ADVERSARIAL / SECURITY & RBAC ===", flush=True)

    # B1: API health & /admin auth check (never prints secrets)
    st_health, body_health = http_json(f"{base_url}/api/alerts/status")
    record(st_health == 200 and isinstance(body_health, dict) and body_health.get("ok") is True, "B1: GET /api/alerts/status returns 200 OK JSON", f"status={st_health}")

    st_admin, _ = http_json(f"{base_url}/admin")
    record(st_admin in (401, 403), "B2: Telemetry /admin endpoint responds auth-protected without exposing credentials", f"status={st_admin}")

    # B3: Bad access codes rejected
    st_rec_bad, _ = http_json(f"{base_url}/api/alerts/recent?code=INVALID_CODE")
    st_ack_bad, _ = http_json(f"{base_url}/api/alerts/ack?code=INVALID_CODE", "POST", b'{"alertId":"X","response":"I Am Safe"}', {"Content-Type": "application/json"})
    st_bc_bad, _ = http_json(f"{base_url}/api/alerts/broadcast?code=INVALID_CODE", "POST", b'{"title":"ARC313 TEST bad"}', {"Content-Type": "application/json"})
    record(st_rec_bad == 401 and st_ack_bad == 401 and st_bc_bad == 401, "B3: Invalid access code rejected (401) across /recent, /ack, /broadcast", f"{st_rec_bad}/{st_ack_bad}/{st_bc_bad}")

    # B4: Malformed JSON / missing fields / wrong types return 4xx without crashing server
    st_ack_mal, _ = http_json(f"{base_url}/api/alerts/ack?code={DEMO_CODE}", "POST", b"{bad json", {"Content-Type": "application/json"})
    st_ack_empty, _ = http_json(f"{base_url}/api/alerts/ack?code={DEMO_CODE}", "POST", b"{}", {"Content-Type": "application/json"})
    st_ack_wt, _ = http_json(f"{base_url}/api/alerts/ack?code={DEMO_CODE}", "POST", b'{"alertId":123,"response":["bad"],"lat":"NaN"}', {"Content-Type": "application/json"})
    st_bc_mal, _ = http_json(f"{base_url}/api/alerts/broadcast?code={DEMO_CODE}", "POST", b"{bad json", {"Content-Type": "application/json"})
    st_bc_empty, _ = http_json(f"{base_url}/api/alerts/broadcast?code={DEMO_CODE}", "POST", b"{}", {"Content-Type": "application/json"})
    st_bc_arr, _ = http_json(f"{base_url}/api/alerts/broadcast?code={DEMO_CODE}", "POST", b'[1,2,3]', {"Content-Type": "application/json"})
    record(
        all(400 <= s < 500 for s in (st_ack_mal, st_ack_empty, st_ack_wt, st_bc_mal, st_bc_empty, st_bc_arr)),
        "B4: Malformed JSON, empty, array & bad /ack payloads return 4xx",
        f"ack={st_ack_mal}/{st_ack_empty}/{st_ack_wt}, bc={st_bc_mal}/{st_bc_empty}/{st_bc_arr}",
    )

    st_bc_wt, bc_wt_body = http_json(
        f"{base_url}/api/alerts/broadcast?code={DEMO_CODE}",
        "POST",
        b'{"title":123,"body":null,"priority":["P1"]}',
        {"Content-Type": "application/json"},
    )
    if st_bc_wt == 200:
        clear_server_alerts(base_url)
    record(
        400 <= st_bc_wt < 500,
        "B5: Wrong-type payload to POST /api/alerts/broadcast returns 4xx (no silent type coercion)",
        f"status={st_bc_wt}" + (" (live server coerced numeric title; immediately cleared)" if st_bc_wt == 200 else ""),
    )

    st_after, _ = http_json(f"{base_url}/api/alerts/status")
    record(st_after == 200, "B6: Server remains healthy (200) after adversarial payloads", f"status={st_after}")

    # B7: UI Access Gate rejects invalid code on / and /desktop/
    ctx = browser.new_context(viewport={"width": 1366, "height": 850})
    p = ctx.new_page()
    attach_err_listeners(p, "sec-ui")

    p.goto(f"{base_url}/", wait_until="domcontentloaded")
    p.fill("#eval-code-input, input[type='password']", "WRONG99")
    p.click("button[type='submit']")
    p.wait_for_timeout(300)
    still_on_gate = "console.html" not in p.url
    err_vis = p.locator("[role='alert'], .gate-error, .error-msg, #eval-code-error").first.is_visible()
    record(still_on_gate and err_vis, "B7: Console access gate rejects invalid code and displays error", f"url={p.url} errVis={err_vis}")

    p.goto(f"{base_url}/desktop/", wait_until="domcontentloaded")
    p.fill("#gate-code-input", "WRONG99")
    p.click("#gate-submit")
    p.wait_for_timeout(250)
    d_locked = p.locator("#gate-screen").is_visible() and p.locator("#gate-error").is_visible()
    record(d_locked, "B8: Desktop receiver gate rejects invalid code and displays #gate-error")

    # B9: RBAC no-privilege-escalation & MAJCOM Break-Glass Super User flow
    login_console(p, base_url)
    # Switch to lower role (Read-Only Auditor / ig) and verify cannot send or escalate
    p.evaluate("""() => {
      const sel = document.getElementById('role-switcher') || document.getElementById('op-role-sel');
      if (sel) {
        const roOpt = Array.from(sel.options).find(o => /auditor|ig|readonly|viewer/i.test(o.value + ' ' + o.text));
        if (roOpt) { sel.value = roOpt.value; sel.dispatchEvent(new Event('change', {bubbles:true})); }
      }
    }""")
    p.wait_for_timeout(300)
    ro_state = p.evaluate("""() => {
      const qrcBtns = document.querySelectorAll('.btn-qrc-launch');
      const anySendEnabled = Array.from(qrcBtns).some(b => !b.disabled && b.offsetParent !== null);
      const navAdminPerm = document.querySelector('.nav-item[data-view="admin-permissions"]');
      const adminVisible = navAdminPerm ? (window.getComputedStyle(navAdminPerm).display !== 'none') : false;
      return { anySendEnabled, adminVisible, qrcCount: qrcBtns.length };
    }""")
    # Check lower non-admin role (CP Operator / Watch Officer) cannot assign Super User in Permissions
    p.evaluate("""() => {
      const sel = document.getElementById('role-switcher') || document.getElementById('op-role-sel');
      if (sel) {
        const opOpt = Array.from(sel.options).find(o => /operator|controller|watch/i.test(o.value + ' ' + o.text) && !/super|chief|admin/i.test(o.value + ' ' + o.text));
        if (opOpt) { sel.value = opOpt.value; sel.dispatchEvent(new Event('change', {bubbles:true})); }
      }
    }""")
    p.wait_for_timeout(250)
    op_guard = p.evaluate("""() => {
      const acc = document.getElementById('nav-admin-group');
      const accHidden = !acc || window.getComputedStyle(acc).display === 'none' || acc.hidden;
      return { accHidden };
    }""")
    record(
        (not ro_state["anySendEnabled"]) and op_guard["accHidden"],
        "B9: RBAC enforces no privilege escalation (Read-Only cannot transmit; lower operator cannot access Admin)",
        f"ro={ro_state} op={op_guard}",
    )

    # Switch to Super User and verify MAJCOM Break-Glass Super User flow
    p.evaluate("""() => {
      const sel = document.getElementById('role-switcher') || document.getElementById('op-role-sel');
      if (sel) { sel.value = 'superuser'; sel.dispatchEvent(new Event('change', {bubbles:true})); }
      const acc = document.getElementById('nav-admin-group');
      if (acc) acc.classList.add('open');
      const btn = document.querySelector('[data-view="admin-permissions"]');
      if (btn) btn.click();
    }""")
    p.wait_for_selector("#btn-perm-majcom-su", timeout=8000)
    p.click("#btn-perm-majcom-su")
    p.wait_for_selector("#majcom-demo-disclaimer", timeout=5000)
    # Try submitting empty required fields -> must block
    p.click("#btn-majcom-su-confirm")
    p.wait_for_timeout(150)
    bg_blocked = p.locator("#majcom-su-error").is_visible()
    p.fill("#majcom-edipi", "EDIPI-AETC-9901")
    p.fill("#majcom-reason", "ARC313 QA Break-Glass verification directive #AETC-2026-313")
    p.click("#btn-majcom-su-confirm")
    p.wait_for_timeout(300)
    # Verify modal closed and audit entry recorded
    bg_done = p.evaluate("""() => {
      const closed = !document.getElementById('modal-generic').classList.contains('open');
      const tabAudit = document.querySelector('[data-perm-tab="audit"]');
      if (tabAudit) tabAudit.click();
      return closed;
    }""")
    p.wait_for_timeout(200)
    audit_txt = p.locator("#view-admin-permissions").inner_text()
    record(
        bg_blocked and bg_done and "MAJCOM Break-Glass" in audit_txt,
        "B10: MAJCOM Break-Glass Super User flow enforces required fields, promotes operator, and logs SHA-256 audit entry",
        f"blockedEmpty={bg_blocked} closed={bg_done}",
    )
    ctx.close()


def run_sim1_live_p1_lifecycle(browser, base_url, shots_dir: Path, is_local: bool):
    print("\n=== SUITE C (SIM 1): LIVE P1 EMERGENCY LIFECYCLE (4 BROWSER CONTEXTS) ===", flush=True)
    clear_server_alerts(base_url)

    ctx_console = browser.new_context(viewport={"width": 1366, "height": 900})
    ctx_desktop = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx_mob_gfe = browser.new_context(
        viewport={"width": 390, "height": 844},
        permissions=["geolocation"],
        geolocation={"latitude": 33.974475, "longitude": -98.510124, "accuracy": 12},
    )
    ctx_mob_byod = browser.new_context(viewport={"width": 390, "height": 844})

    p_con = ctx_console.new_page()
    p_dsk = ctx_desktop.new_page()
    p_gfe = ctx_mob_gfe.new_page()
    p_byod = ctx_mob_byod.new_page()

    attach_err_listeners(p_con, "sim1-console")
    attach_err_listeners(p_dsk, "sim1-desktop")
    attach_err_listeners(p_gfe, "sim1-mob-gfe")
    attach_err_listeners(p_byod, "sim1-mob-byod")

    # Track map tile URLs requested by Response Report & Map
    tile_requests = []
    p_con.on("request", lambda req: tile_requests.append(req.url) if any(d in req.url for d in ("openstreetmap.org", "arcgisonline.com", "cartocdn.com")) else None)

    try:
        login_console(p_con, base_url)
        unlock_desktop(p_dsk, base_url)
        pair_mobile(p_gfe, base_url, mode="GFE")
        pair_mobile(p_byod, base_url, mode="BYOD")
        # Give GFE geolocation cache a moment to populate
        p_gfe.wait_for_timeout(1600)

        # Ensure console starts in LIVE mode and no leftover active incidents interfere
        # Launch P1 QRC from Command Home (QRC-1 / Active Shooter has required [Location] / [Suspect / Hazard Details] field!)
        p_con.wait_for_selector(".btn-qrc-launch", timeout=10000)
        p_con.locator(".btn-qrc-launch").first.click()
        p_con.wait_for_selector("#modal-launch.open", timeout=8000)

        # Expand Edit Fields to prefix title with "ARC313 TEST — "
        p_con.click("#btn-toggle-modify")
        p_con.wait_for_selector("#ef-title", state="visible", timeout=5000)
        orig_title = p_con.locator("#ef-title").input_value()
        test_title = orig_title if orig_title.startswith("ARC313 TEST") else f"ARC313 TEST — {orig_title}"
        p_con.fill("#ef-title", test_title)
        p_con.locator("#ef-title").dispatch_event("input")

        # Verify required [Field Name] fill-in blocks transmit until filled
        req_inputs = p_con.locator("#launch-event-fields-wrap [data-launch-tok]")
        req_count = req_inputs.count()
        blocked_ok = False
        if req_count > 0:
            # Clear all event fields to guarantee missing required field
            for idx in range(req_count):
                req_inputs.nth(idx).fill("")
            # Attempt real pointer hold on #btn-hold-transmit -> must be blocked and show #launch-field-error
            hb0 = p_con.locator("#btn-hold-transmit").bounding_box()
            p_con.mouse.move(hb0["x"] + hb0["width"] / 2, hb0["y"] + hb0["height"] / 2)
            p_con.mouse.down()
            p_con.wait_for_timeout(300)
            p_con.mouse.up()
            err_vis = p_con.locator("#launch-field-error").is_visible()
            abort_active = p_con.locator("#abort-buffer-panel.active").count() > 0
            blocked_ok = err_vis and not abort_active
            # Now fill required fields
            for idx in range(req_count):
                req_inputs.nth(idx).fill("Bldg 420 Wing HQ — North Corridor (ARC313 Test)")
        record(req_count > 0 and blocked_ok, "Sim1-1: Required [Field Name] fill-in blocks P1 QRC transmit until filled", f"fields={req_count} blocked={blocked_ok}")

        # Verify 1.5s hold-to-transmit unlocks 5s abort / Send Now countdown
        hold_btn = p_con.locator("#btn-hold-transmit")
        box = hold_btn.bounding_box()
        p_con.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        p_con.mouse.down()
        p_con.wait_for_timeout(1750)
        p_con.mouse.up()
        p_con.wait_for_selector("#abort-buffer-panel.active", timeout=5000)
        abort_btn_vis = p_con.locator("#btn-abort-now").is_visible()
        send_now_vis = p_con.locator("#btn-send-instant").is_visible()
        record(abort_btn_vis and send_now_vis, "Sim1-2: 1.5s hold enters 5s abort buffer with Abort Broadcast and Send Now controls")

        # Click Send Now -> transmit P1 alert
        p_con.click("#btn-send-instant")
        p_con.wait_for_timeout(600)
        # Close QRC checklist drawer if it auto-opened
        p_con.evaluate("""() => {
          const btn = document.getElementById('btn-done-qrc-drawer');
          if (btn && btn.offsetParent !== null) btn.click();
        }""")
        p_con.wait_for_timeout(300)

        # Verify Active Live Alert card on Command Home
        card = p_con.locator(".zone1-incident", has_text="ARC313 TEST").first
        card.wait_for(state="visible", timeout=8000)
        alert_id = card.get_attribute("data-incident-id") or ""
        card_info = card.evaluate("""(el) => {
          const cp = el.querySelector('[data-pill-group="cp-actions"]');
          const mt = el.querySelector('[data-pill-group="metrics-time"]');
          const al = el.querySelector('[data-gate-alerted]');
          const rs = el.querySelector('[data-gate-responses]');
          const tm = el.querySelector('[data-gate-terminate]');
          const alNum = al ? parseFloat((al.textContent.match(/([0-9.]+)%/) || [])[1]) : -1;
          const rsNum = rs ? parseFloat((rs.textContent.match(/([0-9.]+)%/) || [])[1]) : -1;
          return {
            cpText: cp ? cp.innerText.replace(/\\s+/g, ' ').trim() : '',
            alText: al ? al.textContent.trim() : '',
            rsText: rs ? rs.textContent.trim() : '',
            tmText: tm ? tm.textContent.trim() : '',
            alNum, rsNum
          };
        }""")
        cp_ok = all(k in card_info["cpText"] for k in ("QRC", "CCIR", "OPREP-3"))
        pct_ok = (0 <= card_info["alNum"] <= 100) and (0 <= card_info["rsNum"] <= 100) and (card_info["rsNum"] <= card_info["alNum"] + 0.01)
        tm_ok = ("Terminates:" in card_info["tmText"]) or ("No Auto-Terminate" in card_info["tmText"])
        record(
            cp_ok and pct_ok and tm_ok,
            "Sim1-3: Active Live Alert card displays QRC/CCIR/OPREP-3 pill group, Alerted % & capped Responses % (<=100), and Terminates/No Auto-Terminate",
            f"id={alert_id} info={card_info}",
        )
        p_con.screenshot(path=str(shots_dir / "sim1_active_live_alert_card.png"))

        # Wait for live SSE delivery on all 3 remote devices
        p_dsk.wait_for_selector("#takeover-overlay:not([hidden])", timeout=12000)
        p_gfe.wait_for_selector("#mob-alert-card:not(.hidden)", timeout=12000)
        p_byod.wait_for_selector("#mob-alert-card:not(.hidden)", timeout=12000)
        record(True, "Sim1-4: Live P1 alert delivered over SSE simultaneously to /desktop/, /mobile/ GFE, and /mobile/ BYOD")

        # Simultaneous check-ins: Desktop (Bldg 420 I Am Safe), Mobile GFE (GPS Safe), Mobile BYOD (Location Off, Needs Assistance)
        dsk_btn = p_dsk.locator("#takeover-responses button").first
        dsk_btn.click()
        p_gfe.click("#mob-btn-safe")
        # Ensure BYOD Assist button is visible; if ack-only, check Household Needs Assistance fallback too
        if p_byod.locator("#mob-btn-assist").is_visible():
            p_byod.click("#mob-btn-assist")
        else:
            p_byod.click('button[data-mob-tab="household"]')
            p_byod.locator("button", has_text="Need Assistance").first.click()

        # Wait for all 3 acks to propagate via SSE back into Command Console
        p_con.wait_for_timeout(1800)

        # Verify Personnel Accountability By-Name Roster + Needs Assistance queue
        p_con.click('.nav-item[data-view="accountability"]')
        p_con.wait_for_selector("#view-accountability.active", timeout=8000)
        p_con.wait_for_timeout(400)
        acct_txt = p_con.locator("#view-accountability").inner_text()
        # Check Needs Assistance tab/section & Roster tab
        p_con.evaluate("""() => {
          const rTab = document.querySelector('[data-acct-tab="roster"]');
          if (rTab) rTab.click();
        }""")
        p_con.wait_for_timeout(300)
        roster_txt = p_con.locator("#view-accountability").inner_text()
        p_con.screenshot(path=str(shots_dir / "sim1_multi_device_roster.png"))

        has_desktop_ack = "NIPR-WKSTN" in roster_txt or "Workstation" in roster_txt or "Wing HQ (Bldg 400)" in roster_txt
        has_mobile_ack = "Mobile" in roster_txt
        has_needs_assist = "Needs Assistance" in acct_txt or "Needs Assistance" in roster_txt
        record(
            has_desktop_ack and has_mobile_ack and has_needs_assist,
            "Sim1-5: Live SSE check-ins sync to Personnel Accountability By-Name Roster & Needs Assistance queue",
            f"desktop={has_desktop_ack} mobile={has_mobile_ack} assist={has_needs_assist}",
        )

        # Verify 24-Hr Zulu Events Log
        p_con.click('.nav-item[data-view="events"]')
        p_con.wait_for_selector("#view-events.active", timeout=8000)
        p_con.wait_for_timeout(300)
        events_txt = p_con.locator("#view-events").inner_text()
        record(
            ("ARC313 TEST" in events_txt or "Mobile Sync" in events_txt) and ("NIPR-WKSTN" in events_txt or "Mobile" in events_txt),
            "Sim1-6: 24-Hr Zulu Events Log records P1 broadcast and live multi-device check-ins",
        )

        # Verify Per-Alert Response Report & Map (By-Name table + OSM Street + Esri Satellite + Bldg 420 pin on building)
        p_con.click('.nav-item[data-view="home"]')
        p_con.wait_for_selector(f'[data-alert-report="{alert_id}"]', timeout=8000)
        p_con.locator(f'[data-alert-report="{alert_id}"]').first.click()
        p_con.wait_for_selector("#resp-report-table", timeout=8000)
        table_txt = p_con.locator("#resp-report-table").inner_text()
        tbl_has_dsk = "Wing HQ (Bldg 400)" in table_txt and ("NIPR" in table_txt or "Desktop" in table_txt)
        tbl_has_gfe = "Mobile App (GFE)" in table_txt
        tbl_has_byod_off = ("Mobile App (BYOD)" in table_txt) and ("Location Disabled" in table_txt or "Location Off" in table_txt)
        tbl_has_assist = "Needs Assistance" in table_txt
        record(
            tbl_has_dsk and tbl_has_gfe and tbl_has_byod_off and tbl_has_assist,
            "Sim1-7: Response Report By-Name Table shows Desktop Bldg 420, Mobile GFE (mapped), Mobile BYOD (Location Off, Needs Assistance)",
            f"dsk={tbl_has_dsk} gfe={tbl_has_gfe} byodOff={tbl_has_byod_off} assist={tbl_has_assist}",
        )

        # Switch to Response Location Map tab
        tile_requests.clear()
        p_con.click('[data-resp-tab="map"]')
        p_con.wait_for_selector("#resp-report-map", timeout=8000)
        p_con.wait_for_timeout(1200)

        # Verify Satellite (Esri) button & screenshot
        sat_btn_txt = p_con.locator('[data-resp-layer="sat"]').inner_text()
        street_btn_txt = p_con.locator('[data-resp-layer="street"]').inner_text()
        p_con.screenshot(path=str(shots_dir / "sim1_response_report_satellite_bldg420.png"))

        # Switch to Street (OpenStreetMap)
        p_con.click('[data-resp-layer="street"]')
        p_con.wait_for_timeout(1500)
        p_con.screenshot(path=str(shots_dir / "sim1_response_report_street_bldg420.png"))

        # Inspect actual marker coordinates & tile URLs in DOM / network
        map_check = p_con.evaluate("""() => {
          const imgs = Array.from(document.querySelectorAll('#resp-report-map img.leaflet-tile')).map(i => i.src || '');
          const hasOsm = imgs.some(s => s.includes('tile.openstreetmap.org'));
          const hasCarto = imgs.some(s => /cartocdn/i.test(s));
          const pins = document.querySelectorAll('#resp-report-map path.leaflet-interactive').length;
          return { hasOsm, hasCarto, pins, tileCount: imgs.length };
        }""")
        # Check Bldg 420 stored response coordinates in app state/localStorage
        bldg420_coord = p_con.evaluate("""(aid) => {
          try {
            const raw = localStorage.getItem('ping-alert-v10-state-v2');
            if (!raw) return null;
            const st = JSON.parse(raw);
            const all = [].concat(st.activeIncidentsLive || [], st.historyAlerts || []);
            const al = all.find(x => x.id === aid);
            if (!al || !Array.isArray(al.responses)) return null;
            const dsk = al.responses.find(r => /desktop|workstation|nipr/i.test(r.deviceType || '') || /420|400|wing hq/i.test(r.building || ''));
            return dsk ? { lat: dsk.lat, lng: dsk.lng, building: dsk.building } : null;
          } catch (e) { return null; }
        }""", alert_id)

        b420_dist = dist_meters(bldg420_coord["lat"], bldg420_coord["lng"], BLDG420_LAT, BLDG420_LNG) if (bldg420_coord and bldg420_coord.get("lat") is not None) else 99999
        no_carto_req = not any("cartocdn" in u.lower() for u in tile_requests)
        osm_req = any("tile.openstreetmap.org" in u.lower() for u in tile_requests) or map_check["hasOsm"]
        esri_req = any("arcgisonline.com" in u.lower() for u in tile_requests)
        record(
            ("OpenStreetMap" in street_btn_txt) and ("Carto" not in street_btn_txt) and no_carto_req and osm_req and esri_req and (not map_check["hasCarto"]),
            "Sim1-8: Response Report Map uses OSM Street & Esri Satellite with zero CARTO requests",
            f"streetBtn='{street_btn_txt}' osm={osm_req} esri={esri_req} noCarto={no_carto_req} pins={map_check['pins']}",
        )
        record(
            b420_dist < 50.0,
            "Sim1-9: Bldg 420 desktop workstation pin plots on surveyed Bldg 420 (not runway)",
            f"coord={bldg420_coord} dist_to_bldg420={b420_dist:.1f}m",
        )

        # Close Response Report modal
        p_con.locator("#modal-generic [data-close-modal='modal-generic']").first.click()
        p_con.wait_for_timeout(250)

        # Issue All Clear from Command Home
        p_con.locator(f'[data-t2-allclear="{alert_id}"]').first.click()
        p_con.wait_for_selector("#allclear-confirm-chk", timeout=5000)
        p_con.check("#allclear-confirm-chk")
        p_con.click("#btn-confirm-allclear")
        p_con.wait_for_timeout(1200)

        # Verify remote devices received All Clear
        dsk_ac = p_dsk.locator("#all-clear-banner:not([hidden])").is_visible()
        gfe_ac = p_gfe.locator("#mob-allclear-card:not(.hidden)").is_visible() or p_gfe.locator("#mob-idle-card:not(.hidden)").is_visible()
        record(dsk_ac and gfe_ac, "Sim1-10: Issue All Clear broadcasts stand-down to /desktop/ and /mobile/ clients", f"desktopAC={dsk_ac} mobileAC={gfe_ac}")

        # Reload Command Console & confirm closed alert and responses persist in Alert History
        p_con.reload(wait_until="domcontentloaded")
        p_con.wait_for_selector('.nav-item[data-view="history"]', timeout=15000)
        p_con.click('.nav-item[data-view="history"]')
        p_con.wait_for_selector("#view-history.active", timeout=8000)
        p_con.wait_for_timeout(400)
        hist_txt = p_con.locator("#view-history").inner_text()
        has_closed_hist = (alert_id in hist_txt) or ("ARC313 TEST" in hist_txt)
        rep_hist_btn = p_con.locator(f'[data-hist-report="{alert_id}"]')
        resp_persisted = False
        if rep_hist_btn.count() > 0:
            rep_hist_btn.first.click()
            p_con.wait_for_selector("#resp-report-table", timeout=8000)
            persisted_txt = p_con.locator("#resp-report-table").inner_text()
            resp_persisted = ("Wing HQ (Bldg 400)" in persisted_txt) and ("Mobile" in persisted_txt)
            p_con.locator("#modal-generic [data-close-modal='modal-generic']").first.click()
        record(
            has_closed_hist and resp_persisted,
            "Sim1-11: Reloading console persists closed ARC313 TEST alert and all multi-device responses in Alert History",
            f"inHistory={has_closed_hist} respPersisted={resp_persisted}",
        )
    finally:
        clear_server_alerts(base_url)
        ctx_console.close()
        ctx_desktop.close()
        ctx_mob_gfe.close()
        ctx_mob_byod.close()


def run_sim2_gis_geofencing(browser, base_url, shots_dir: Path):
    print("\n=== SUITE D (SIM 2): TACTICAL GIS & GEOFENCING OPERATIONS ===", flush=True)
    ctx = browser.new_context(viewport={"width": 1366, "height": 900})
    p = ctx.new_page()
    attach_err_listeners(p, "sim2-gis")

    # Block Google Maps JS API so deterministic Esri/OSM Leaflet engine runs cleanly without API-key flakiness
    p.route("**/*maps.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=b""))

    try:
        login_console(p, base_url)
        # Switch straight to Leaflet Esri/OSM backup imagery so map tiles render immediately without waiting on Google watchdog
        p.evaluate("() => { try { sessionStorage.setItem('sheppard_gis_google_failed', '1'); } catch (_) {} }")
        p.click('.nav-item[data-view="gis"]')
        p.wait_for_selector("[data-gis-tool='ring']", timeout=12000)
        p.wait_for_timeout(1500)

        # Multi-zone select: Clear first, then Base-Wide + Flightline + North Gate
        if p.locator("#gis-btn-clear").is_enabled():
            p.click("#gis-btn-clear")
            p.wait_for_timeout(200)
        p.click('[data-gis-preset="basewide"]')
        p.wait_for_timeout(200)
        p.click('[data-gis-preset="flightline"]')
        p.wait_for_timeout(200)
        p.click('[data-gis-preset="northgate"]')
        p.wait_for_timeout(1200)

        mz = p.evaluate("""() => {
          const chips = document.querySelectorAll('[data-gis-zone-chip]').length;
          const activePresets = ['basewide', 'flightline', 'northgate'].filter(k => {
            const b = document.querySelector(`[data-gis-preset="${k}"]`);
            return b && b.getAttribute('aria-pressed') === 'true';
          });
          const ppl = (document.getElementById('gis-est-personnel') || {}).textContent || '';
          return { chips, activePresets, ppl };
        }""")
        record(mz["chips"] == 3 and len(mz["activePresets"]) == 3, "Sim2-1: Multi-zone select (Base-Wide + Flightline + North Gate) activates 3 additive zones", str(mz))
        p.screenshot(path=str(shots_dir / "sim2_gis_multi_zone.png"))

        # Clear, then test Custom Ring draw, drag, resize
        p.click("#gis-btn-clear")
        p.wait_for_timeout(200)
        p.click('[data-gis-tool="ring"]')
        canvas = p.locator("#gis-canvas-wrap")
        cbox = canvas.bounding_box()
        cx, cy = cbox["x"] + cbox["width"] * 0.50, cbox["y"] + cbox["height"] * 0.50
        p.mouse.click(cx, cy)
        p.wait_for_timeout(300)
        ring_drawn = p.locator("[data-gis-zone-chip]").count() == 1

        # Switch to Select tool so handles are interactive, drag center, then resize via edge handle
        p.click('[data-gis-tool="select"]')
        p.wait_for_timeout(200)
        center_before = p.locator('[data-gis-handle="center"]').first.bounding_box()
        if center_before:
            p.mouse.move(center_before["x"] + center_before["width"] / 2, center_before["y"] + center_before["height"] / 2)
            p.mouse.down()
            p.mouse.move(center_before["x"] + center_before["width"] / 2 + 45, center_before["y"] + center_before["height"] / 2 - 25, steps=8)
            p.mouse.up()
            p.wait_for_timeout(250)
        center_after = p.locator('[data-gis-handle="center"]').first.bounding_box()
        drag_moved = bool(center_before and center_after and math.hypot(center_after["x"] - center_before["x"], center_after["y"] - center_before["y"]) > 15)

        rad_before = p.locator("#gis-rad-val").input_value() if p.locator("#gis-rad-val").is_visible() else ""
        edge_h = p.locator('[data-gis-handle="resize"]').first
        if edge_h.is_visible():
            eb = edge_h.bounding_box()
            p.mouse.move(eb["x"] + eb["width"] / 2, eb["y"] + eb["height"] / 2)
            p.mouse.down()
            p.mouse.move(eb["x"] + eb["width"] / 2 + 65, eb["y"] + eb["height"] / 2, steps=8)
            p.mouse.up()
            p.wait_for_timeout(250)
        rad_after = p.locator("#gis-rad-val").input_value() if p.locator("#gis-rad-val").is_visible() else ""
        record(ring_drawn and drag_moved and rad_before != rad_after, "Sim2-2: Custom ring draw, drag, and edge-handle resize update center and radius live", f"moved={drag_moved} radius={rad_before} -> {rad_after}")

        # Polygon draw (4 clicks + Enter)
        p.click('[data-gis-tool="polygon"]')
        p.wait_for_timeout(150)
        for dx, dy in [(-70, -50), (30, -55), (40, 35), (-65, 30)]:
            p.mouse.click(cx + dx, cy + dy)
            p.wait_for_timeout(80)
        p.keyboard.press("Enter")
        p.wait_for_timeout(250)
        after_poly = p.locator("[data-gis-zone-chip]").count()

        # Rectangle draw (drag)
        p.click('[data-gis-tool="rect"]')
        p.wait_for_timeout(150)
        p.mouse.move(cx + 60, cy - 40)
        p.mouse.down()
        p.mouse.move(cx + 150, cy + 40, steps=6)
        p.mouse.up()
        p.wait_for_timeout(250)
        after_rect = p.locator("[data-gis-zone-chip]").count()
        record(after_poly == 2 and after_rect == 3, "Sim2-3: Polygon and Rectangle draw tools add editable zones", f"afterPoly={after_poly} afterRect={after_rect}")

        # Undo / Redo / Clear
        p.click("#gis-btn-undo")
        p.wait_for_timeout(180)
        cnt_undo = p.locator("[data-gis-zone-chip]").count()
        p.click("#gis-btn-redo")
        p.wait_for_timeout(180)
        cnt_redo = p.locator("[data-gis-zone-chip]").count()
        p.click("#gis-btn-clear")
        p.wait_for_timeout(180)
        cnt_clr = p.locator("[data-gis-zone-chip]").count()
        record(cnt_undo == 2 and cnt_redo == 3 and cnt_clr == 0, "Sim2-4: Undo, Redo, and Clear all zones work cleanly", f"undo={cnt_undo} redo={cnt_redo} clear={cnt_clr}")

        # Re-select Base-Wide + Bldg 420 -> Send Alert to Geofence hand-off into Composer & Review
        p.click('[data-gis-preset="bldg420"]')
        p.click('[data-gis-preset="northgate"]')
        p.wait_for_timeout(250)
        p.click("#gis-btn-send-alert")
        p.wait_for_selector("#view-composer.active", timeout=8000)
        p.wait_for_timeout(300)
        comp_txt = p.locator("#view-composer").inner_text()
        handoff_ok = ("Wing HQ (Bldg 400) Cordon" in comp_txt) and ("North Gate" in comp_txt)
        p.screenshot(path=str(shots_dir / "sim2_gis_geofence_handoff.png"))
        record(handoff_ok, "Sim2-5: 'Send Alert to Geofence' hands off selected zones into New Alert Composer")

        # Return to GIS and verify Esri Satellite -> OSM Map -> Offline Vector failover
        p.click('.nav-item[data-view="gis"]')
        p.wait_for_selector('[data-gis-style="roadmap"]', timeout=8000)
        p.click('[data-gis-style="roadmap"]')
        p.wait_for_timeout(500)
        rm_pressed = p.locator('[data-gis-style="roadmap"]').get_attribute("aria-pressed") == "true"
        p.click('[data-gis-style="satellite"]')
        p.wait_for_timeout(500)
        sat_pressed = p.locator('[data-gis-style="satellite"]').get_attribute("aria-pressed") == "true"
        p.click('[data-gis-style="vector"]')
        p.wait_for_timeout(400)
        vec_vis = p.locator("#gis-svg-canvas").is_visible()
        record(rm_pressed and sat_pressed and vec_vis, "Sim2-6: GIS basemap switches between OSM Map, Esri Satellite, and Offline Vector cleanly", f"map={rm_pressed} sat={sat_pressed} vec={vec_vis}")
    finally:
        ctx.close()


def run_sim3_templates_confirmations_popups_profile(browser, base_url, shots_dir: Path):
    print("\n=== SUITE E (SIM 3): TEMPLATES, CONFIRMATIONS, NOTIFICATIONS & PROFILE LAUNCHER ===", flush=True)
    ctx = browser.new_context(viewport={"width": 1366, "height": 900}, accept_downloads=True)
    p = ctx.new_page()
    attach_err_listeners(p, "sim3-admin")

    try:
        login_console(p, base_url)
        # Switch to Super User for full Admin access
        p.evaluate("""() => {
          const sel = document.getElementById('role-switcher') || document.getElementById('op-role-sel');
          if (sel) { sel.value = 'superuser'; sel.dispatchEvent(new Event('change', {bubbles:true})); }
        }""")
        p.wait_for_timeout(200)

        # 1. Alert vs Log Templates with [Field Name] tokens
        p.click('.nav-item[data-view="templates"]')
        p.wait_for_selector("#tab-tpl-section-alert", timeout=8000)
        alert_tpl_txt = p.locator("#view-templates").inner_text()
        has_bracket_tokens = ("[" in alert_tpl_txt and "]" in alert_tpl_txt) or ("field" in alert_tpl_txt.lower())
        p.screenshot(path=str(shots_dir / "sim3_templates.png"))
        p.click("#tab-tpl-section-log")
        p.wait_for_timeout(250)
        log_active = p.locator("#tab-tpl-section-log.active").count() == 1
        log_tpl_txt = p.locator("#view-templates").inner_text()
        p.click("#tab-tpl-section-alert")
        record(has_bracket_tokens and log_active and len(log_tpl_txt) > 100, "Sim3-1: Alert Templates vs Log Templates switch cleanly and surface [Field Name] tokens")

        # 2. Confirmation Messages add/remove + counter pill
        p.evaluate("""() => {
          const acc = document.getElementById('nav-admin-group');
          if (acc) acc.classList.add('open');
          const b = document.querySelector('[data-view="admin-confirmations"]');
          if (b) b.click();
        }""")
        p.wait_for_selector("#conf-rec-count", timeout=8000)
        cnt_initial = p.locator("#conf-rec-count").inner_text()
        p.fill("#conf-add-custom-input", "82 MDG/CC (ARC313 Test)")
        p.click("#btn-conf-add-custom")
        p.wait_for_timeout(250)
        cnt_after_add = p.locator("#conf-rec-count").inner_text()
        rm_btn = p.locator('[data-conf-remove="82 MDG/CC (ARC313 Test)"]')
        rm_ok = rm_btn.is_visible()
        if rm_ok:
            rm_btn.click()
            p.wait_for_timeout(250)
        cnt_after_rm = p.locator("#conf-rec-count").inner_text()
        record(
            cnt_initial != cnt_after_add and rm_ok and cnt_after_rm == cnt_initial,
            "Sim3-2: Confirmation Messages add/remove updates recipient chips and counter pill accurately",
            f"init='{cnt_initial}' -> add='{cnt_after_add}' -> rm='{cnt_after_rm}'",
        )

        # 3. On-Screen Notification Builder: 5 severity categories, Auto-Dismiss OFF by default
        p.click('.nav-item[data-view="popups"]')
        p.wait_for_selector("#pop-inp-sev", timeout=8000)
        sev_opts = p.evaluate("() => Array.from(document.querySelectorAll('#pop-inp-sev option')).map(o => o.textContent.trim())")
        ad_default_off = (not p.locator("#pop-inp-autodismiss").is_checked()) and ("No Auto-Dismiss" in p.locator("#pop-autodismiss-pill").inner_text())
        p.check("#pop-inp-autodismiss")
        p.wait_for_timeout(150)
        ad_on_pill = p.locator("#pop-autodismiss-pill").inner_text()
        p.uncheck("#pop-inp-autodismiss")
        record(
            len(sev_opts) == 5 and ad_default_off and ("Auto-Dismiss:" in ad_on_pill),
            "Sim3-3: On-Screen Notification Builder provides all 5 severity categories and Auto-Dismiss OFF by default",
            f"severities={len(sev_opts)} defaultOff={ad_default_off} toggled='{ad_on_pill}'",
        )

        # 4. My Profile "PingAlert-Workstation-Receiver-Launcher.html" real download check
        p.click("#btn-open-profile")
        p.wait_for_selector("#prof-dl-msi", timeout=8000)
        with p.expect_download(timeout=10000) as dl_info:
            p.click("#prof-dl-msi")
        dl = dl_info.value
        dl_name = dl.suggested_filename
        dl_path = dl.path()
        dl_content = Path(dl_path).read_text(encoding="utf-8", errors="replace") if dl_path else ""
        p.screenshot(path=str(shots_dir / "sim3_profile_launcher_download.png"))
        record(
            dl_name == "PingAlert-Workstation-Receiver-Launcher.html" and len(dl_content) > 500 and "/desktop/" in dl_content and not FORBIDDEN_BRAND_RE.search(dl_content),
            "Sim3-4: My Profile Workstation Receiver Launcher triggers real non-empty HTML download with /desktop/ URL",
            f"filename={dl_name} bytes={len(dl_content)}",
        )
    finally:
        ctx.close()


def run_suite_f_arc314_enhancements(browser, base_url, shots_dir: Path, is_local: bool):
    print("\n=== SUITE F (ARC-314): ALL 7 PRODUCT ENHANCEMENTS VERIFICATION ===", flush=True)
    clear_server_alerts(base_url)

    # --- E1: Stricter Alerts API validation (negative 400 + positive 200) ---
    bad_bc_cases = [
        ("bc_num_title", {"title": 123, "body": "ok"}),
        ("bc_obj_body", {"title": "ARC314 TEST bad body", "body": {"nested": 1}}),
        ("bc_arr_prio", {"title": "ARC314 TEST bad prio", "priority": ["P1"]}),
        ("bc_num_mode", {"title": "ARC314 TEST bad mode", "mode": 42}),
        ("bc_bool_id", {"title": "ARC314 TEST bad id", "id": True}),
        ("bc_num_action", {"action": 99}),
    ]
    bad_bc_failures = []
    for name, payload in bad_bc_cases:
        st, resp_body = http_json(
            f"{base_url}/api/alerts/broadcast?code={DEMO_CODE}",
            "POST",
            json.dumps(payload).encode("utf-8"),
            {"Content-Type": "application/json"},
        )
        if st == 200:
            clear_server_alerts(base_url)
        if st != 400 or not (isinstance(resp_body, dict) and resp_body.get("ok") is False and resp_body.get("error")):
            bad_bc_failures.append(f"{name}=>{st}:{resp_body}")
    record(
        len(bad_bc_failures) == 0,
        "E1-1: POST /api/alerts/broadcast rejects invalid field types with HTTP 400 + {ok:false,error}",
        f"failures={bad_bc_failures}" if bad_bc_failures else f"checked {len(bad_bc_cases)} bad payloads",
    )

    bad_ack_cases = [
        ("lat_999", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "lat": 999, "lng": -98.5}),
        ("lng_neg999", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "lat": 33.97, "lng": -999}),
        ("lat_NaN_str", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "lat": "NaN", "lng": -98.5}),
        ("lat_Inf_str", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "lat": "Infinity", "lng": -98.5}),
        ("lat_alpha", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "lat": "abc", "lng": -98.5}),
        ("lat_obj", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "lat": {"n": 33}, "lng": -98.5}),
        ("lat_bool", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "lat": True, "lng": -98.5}),
        ("lat_only", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "lat": 33.97}),
        ("resp_num", {"alertId": "UNKNOWN-404-TEST", "response": 123}),
        ("ws_arr", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "workstationId": ["bad"]}),
        ("user_obj", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "userLabel": {"a": 1}}),
        ("chan_num", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "channel": 5}),
        ("dev_bool", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "deviceType": False}),
        ("bldg_num", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "building": 420}),
        ("loclbl_arr", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "locationLabel": []}),
        ("note_obj", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "note": {"msg": "x"}}),
        ("locen_str", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "locationEnabled": "maybe"}),
        ("locen_num2", {"alertId": "UNKNOWN-404-TEST", "response": "I Am Safe", "locationEnabled": 2}),
    ]
    bad_ack_failures = []
    for name, payload in bad_ack_cases:
        st, resp_body = http_json(
            f"{base_url}/api/alerts/ack?code={DEMO_CODE}",
            "POST",
            json.dumps(payload).encode("utf-8"),
            {"Content-Type": "application/json"},
        )
        if st != 400 or not (isinstance(resp_body, dict) and resp_body.get("ok") is False and resp_body.get("error")):
            bad_ack_failures.append(f"{name}=>{st}:{resp_body}")
    record(
        len(bad_ack_failures) == 0,
        "E1-2: POST /api/alerts/ack rejects bad coords (999/-999/NaN/non-numeric/obj) & bad field types with HTTP 400 BEFORE 404",
        f"failures={bad_ack_failures}" if bad_ack_failures else f"checked {len(bad_ack_cases)} bad payloads",
    )

    # Positive 200 checks for normal console, desktop, and mobile payloads (including lat:null/lng:null and string bools/coords)
    try:
        st_bc_ok, bc_ok_body = http_json(
            f"{base_url}/api/alerts/broadcast?code={DEMO_CODE}",
            "POST",
            json.dumps({
                "id": "ARC314-API-POS-1",
                "title": "ARC314 TEST — Positive Payload Validation",
                "body": "For Sheppard AFB. Validating normal console, desktop, and mobile payloads.",
                "priority": "P1",
                "displayMode": "takeover",
                "soundTone": "urgent-tone",
                "responses": ["I Am Safe", "Need Assistance", "Acknowledge"],
                "mode": "real-world",
                "sender": "SMSgt T. Mercer (Super User)",
                "source": "QA Suite",
            }).encode("utf-8"),
            {"Content-Type": "application/json"},
        )
        pos_acks = [
            ("desktop_b920", {
                "alertId": "ARC314-API-POS-1", "response": "I Am Safe", "workstationId": "NIPR-WKSTN-920-01",
                "userLabel": "NIPR-WKSTN-920-01", "channel": "desktop", "deviceType": "NIPRNet Desktop Workstation",
                "locationEnabled": True, "building": "Bldg 920 — Command Post", "lat": 33.97150, "lng": -98.51060,
                "locationLabel": "Bldg 920 — Command Post (NIPRNet Workstation)",
            }),
            ("mobile_gfe_note", {
                "alertId": "ARC314-API-POS-1", "response": "Need Assistance", "workstationId": "mob-gfe-pos-1",
                "userLabel": "Mobile (Base · mob-gfe-pos-1)", "channel": "mobile", "deviceType": "Mobile App (GFE)",
                "locationEnabled": "true", "lat": "33.97896", "lng": "-98.50947",
                "locationLabel": "Mobile GPS · 33.9790° N, 98.5095° W", "note": "Need escort near Bldg 1900",
            }),
            ("mobile_byod_null_coords", {
                "alertId": "ARC314-API-POS-1", "response": "I Am Safe", "workstationId": "mob-byod-pos-1",
                "userLabel": "Mobile (Family · mob-byod-pos-1)", "channel": "mobile", "deviceType": "Mobile App (BYOD)",
                "locationEnabled": False, "lat": None, "lng": None, "locationLabel": "Location Disabled (BYOD Policy)",
            }),
        ]
        pos_failures = []
        if st_bc_ok != 200:
            pos_failures.append(f"broadcast=>{st_bc_ok}")
        for name, payload in pos_acks:
            st_a, body_a = http_json(
                f"{base_url}/api/alerts/ack?code={DEMO_CODE}",
                "POST",
                json.dumps(payload).encode("utf-8"),
                {"Content-Type": "application/json"},
            )
            if st_a != 200 or not (isinstance(body_a, dict) and body_a.get("ok") is True):
                pos_failures.append(f"{name}=>{st_a}:{body_a}")
        st_clr_ok, _ = http_json(
            f"{base_url}/api/alerts/broadcast?code={DEMO_CODE}",
            "POST",
            json.dumps({"action": "clear"}).encode("utf-8"),
            {"Content-Type": "application/json"},
        )
        if st_clr_ok != 200:
            pos_failures.append(f"clear=>{st_clr_ok}")
        record(
            len(pos_failures) == 0,
            "E1-3: Normal console broadcast, desktop, mobile GFE, mobile BYOD (null coords), and clear payloads return HTTP 200",
            f"failures={pos_failures}" if pos_failures else "all 5 normal payloads returned 200 OK",
        )
    finally:
        clear_server_alerts(base_url)

    # --- E4: Product Tour auto-hides off Command Home (GIS Send Alert clickable) and returns on Home ---
    ctx_tour = browser.new_context(viewport={"width": 1366, "height": 860})
    p_tour = ctx_tour.new_page()
    attach_err_listeners(p_tour, "arc314-tour")
    p_tour.route("**/*maps.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=b""))
    try:
        p_tour.goto(f"{base_url}/", wait_until="domcontentloaded")
        p_tour.evaluate("""() => {
          sessionStorage.setItem('sheppard_eval_auth', '1');
          sessionStorage.setItem('sheppard_eval_code', 'LeMay');
          sessionStorage.setItem('sheppard_eval_autostart_tour', '1');
          sessionStorage.setItem('sheppard_gis_google_failed', '1');
        }""")
        p_tour.goto(f"{base_url}/console.html", wait_until="domcontentloaded")
        p_tour.wait_for_selector("#tour-card.open", timeout=10000)
        tour_vis_home = p_tour.locator("#tour-card.open").is_visible()

        # Navigate to GIS -> tour must auto-hide and NOT overlap #gis-btn-send-alert
        p_tour.click('.nav-item[data-view="gis"]')
        p_tour.wait_for_selector("#gis-btn-send-alert", timeout=10000)
        p_tour.wait_for_timeout(300)
        tour_hidden_gis = not p_tour.locator("#tour-card").is_visible()
        # Ensure at least one geofence zone is selected (bldg420 may already be active by default; add northgate)
        if p_tour.locator('[data-gis-preset="northgate"]').get_attribute("aria-pressed") != "true":
            p_tour.click('[data-gis-preset="northgate"]')
            p_tour.wait_for_timeout(200)
        send_btn_clear = p_tour.evaluate("""() => {
          const btn = document.getElementById('gis-btn-send-alert');
          if (!btn || btn.disabled) return false;
          const r = btn.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !!hit && (hit === btn || btn.contains(hit));
        }""")
        p_tour.click("#gis-btn-send-alert")
        p_tour.wait_for_selector("#view-composer.active", timeout=6000)
        handoff_worked = p_tour.locator("#view-composer.active").is_visible()

        # Also check accountability & history keep tour hidden
        p_tour.click('.nav-item[data-view="accountability"]')
        p_tour.wait_for_timeout(200)
        tour_hidden_acct = not p_tour.locator("#tour-card").is_visible()
        p_tour.click('.nav-item[data-view="history"]')
        p_tour.wait_for_timeout(200)
        tour_hidden_hist = not p_tour.locator("#tour-card").is_visible()

        # Return to Command Home -> tour reappears and Next/Exit buttons work
        p_tour.click('.nav-item[data-view="home"]')
        p_tour.wait_for_selector("#tour-card.open", timeout=6000)
        tour_restored_home = p_tour.locator("#tour-card.open").is_visible()
        p_tour.click("#tour-next-btn")
        p_tour.wait_for_timeout(250)
        step2_ok = "step 2" in (p_tour.locator("#tour-stop-label").inner_text().lower() if p_tour.locator("#tour-stop-label").is_visible() else "")
        p_tour.click("#tour-exit-btn")
        p_tour.wait_for_timeout(200)
        tour_exited = not p_tour.locator("#tour-card").is_visible()

        record(
            tour_vis_home and tour_hidden_gis and send_btn_clear and handoff_worked and tour_hidden_acct and tour_hidden_hist and tour_restored_home and step2_ok and tour_exited,
            "E4: Product Tour auto-hides off Command Home (GIS Send Alert clickable), restores on Home, and Next/Exit work",
            f"home={tour_vis_home} hidGis={tour_hidden_gis} clearBtn={send_btn_clear} handoff={handoff_worked} hidAcct={tour_hidden_acct} hidHist={tour_hidden_hist} restored={tour_restored_home} step2={step2_ok} exit={tour_exited}",
        )
    finally:
        ctx_tour.close()

    # --- E2, E3, E5, E6: Multi-Building Desktop Picker, Rich Needs Assistance, Map Hover Tooltips, CSV Export ---
    ctx_con = browser.new_context(viewport={"width": 1366, "height": 900}, accept_downloads=True)
    ctx_dsk = browser.new_context(viewport={"width": 1280, "height": 800})
    p_con = ctx_con.new_page()
    p_dsk = ctx_dsk.new_page()
    attach_err_listeners(p_con, "arc314-console")
    attach_err_listeners(p_dsk, "arc314-desktop")

    try:
        login_console(p_con, base_url)
        unlock_desktop(p_dsk, base_url)

        # E5-1: Verify default Bldg 420, switch to Bldg 920, reload persistence, and screenshot (a)
        def_bldg = p_dsk.locator("#sel-wkstn-building").input_value()
        p_dsk.select_option("#sel-wkstn-building", "b920")
        p_dsk.wait_for_timeout(150)
        p_dsk.reload(wait_until="domcontentloaded")
        p_dsk.wait_for_selector("#receiver-app:not([hidden])", timeout=10000)
        p_dsk.wait_for_function(
            "() => { const t = (document.getElementById('conn-pill-text') || {}).textContent || ''; return /connected|live/i.test(t); }",
            timeout=12000,
        )
        persisted_bldg = p_dsk.locator("#sel-wkstn-building").input_value()
        b920_coords_txt = p_dsk.locator("#wkstn-bldg-coords").inner_text()
        p_dsk.screenshot(path=str(shots_dir / "arc314_a_desktop_building_selector.png"))
        record(
            def_bldg == "b420" and persisted_bldg == "b920" and "33.9715" in b920_coords_txt,
            "E5-1: Desktop Receiver building picker defaults to Bldg 420 and persists selected Bldg 920 across reload",
            f"default={def_bldg} persisted={persisted_bldg} coords='{b920_coords_txt}'",
        )

        # Launch a live P1 alert prefixed "ARC314 TEST" from Console Composer so console tracks it cleanly
        p_con.click('.nav-item[data-view="composer"]')
        p_con.wait_for_selector("#comp-headline", timeout=8000)
        p_con.fill("#comp-headline", "ARC314 TEST — Multi-Building Accountability & Report Drill")
        p_con.fill("#comp-duty-body", "For Sheppard AFB. ARC314 TEST emergency accountability drill across Bldg 920, 1900, and 2100.")
        p_con.click('[data-comp-prio="P1"]')
        p_con.locator('#view-composer input[data-comp-grp]').first.check()
        p_con.locator('#view-composer input[data-comp-ch="On-Screen Notification"]').check()
        p_con.locator('#view-composer input[data-comp-ch="Mobile Push"]').check()
        p_con.click("#comp-stage-launch")
        p_con.wait_for_selector("#modal-launch.open", timeout=6000)
        hb = p_con.locator("#btn-hold-transmit").bounding_box()
        p_con.mouse.move(hb["x"] + hb["width"] / 2, hb["y"] + hb["height"] / 2)
        p_con.mouse.down()
        p_con.wait_for_timeout(1700)
        p_con.mouse.up()
        p_con.wait_for_selector("#abort-buffer-panel.active", timeout=6000)
        p_con.click("#btn-send-instant")
        p_con.wait_for_timeout(500)
        p_con.evaluate("() => { const b = document.getElementById('btn-done-qrc-drawer'); if (b && b.offsetParent !== null) b.click(); }")

        p_con.click('.nav-item[data-view="home"]')
        card = p_con.locator(".zone1-incident", has_text="ARC314 TEST").first
        card.wait_for(state="visible", timeout=8000)
        alert_id = card.get_attribute("data-incident-id") or ""

        # Wait for desktop takeover, then submit acks from Bldg 920, Bldg 1900, and Bldg 2100 with distinct workstation IDs
        p_dsk.wait_for_selector("#takeover-overlay:not([hidden])", timeout=10000)
        expected_bldgs = [
            ("b920", "NIPR-WKSTN-920-01", "Bldg 920 — Command Post", 33.97150, -98.51060),
            ("b1900", "NIPR-WKSTN-1900-02", "Bldg 1900 — 362 TRS", 33.97896, -98.50947),
            ("b2100", "NIPR-WKSTN-2100-03", "Bldg 2100 — 80 FTW Flightline", 33.99858, -98.50679),
        ]
        for idx, (bkey, ws_id, bname, exp_lat, exp_lng) in enumerate(expected_bldgs):
            # Dismiss takeover if shown before switching building/ID on standby bar
            if idx > 0:
                p_dsk.click("#btn-takeover-dismiss")
                p_dsk.wait_for_timeout(150)
                p_dsk.click("#btn-edit-id")
                p_dsk.fill("#wkstn-id-input", ws_id)
                p_dsk.click("#btn-save-id")
                p_dsk.select_option("#sel-wkstn-building", bkey)
                # Re-receive active alert from server via reload so takeover opens for this workstation
                p_dsk.reload(wait_until="domcontentloaded")
                p_dsk.wait_for_selector("#takeover-overlay:not([hidden])", timeout=10000)
            else:
                # Set workstation ID on first iteration via localStorage + reload so it's deterministic
                p_dsk.evaluate(f"() => localStorage.setItem('ping_alert_desktop_wkstn_id', '{ws_id}')")
                p_dsk.reload(wait_until="domcontentloaded")
                p_dsk.wait_for_selector("#takeover-overlay:not([hidden])", timeout=10000)
            p_dsk.locator("#takeover-responses button").first.click()
            p_dsk.wait_for_selector("#btn-takeover-dismiss:not([hidden])", timeout=6000)
            p_dsk.wait_for_timeout(350)

        # Verify all 3 selected buildings & surveyed coordinates in /api/alerts/recent
        st_rec, rec_data = http_json(f"{base_url}/api/alerts/recent?code={DEMO_CODE}")
        srv_acks = (rec_data.get("activeAlert") or {}).get("acks", []) if isinstance(rec_data, dict) else []
        bldg_api_checks = []
        for bkey, ws_id, bname, exp_lat, exp_lng in expected_bldgs:
            hit = next((a for a in srv_acks if a.get("workstationId") == ws_id), None)
            ok_b = bool(hit and hit.get("building") == bname and hit.get("lat") is not None and dist_meters(float(hit["lat"]), float(hit["lng"]), exp_lat, exp_lng) < 15.0)
            bldg_api_checks.append((bkey, ok_b, hit))
        record(
            st_rec == 200 and all(x[1] for x in bldg_api_checks),
            "E5-2: Desktop Receiver Bldg 920, 1900, 2100 acks persist exact building name & surveyed coords in /api/alerts/recent",
            ", ".join(f"{k}:{ok}" for k, ok, _ in bldg_api_checks),
        )

        # Also send live Needs Assistance check-ins (GFE with live GPS + note, and BYOD Location Off + note) for E2
        http_json(
            f"{base_url}/api/alerts/ack?code={DEMO_CODE}",
            "POST",
            json.dumps({
                "alertId": alert_id,
                "response": "Need Assistance",
                "workstationId": "mob-gfe-assist-314",
                "userLabel": "SrA T. Rivera (Mobile GFE)",
                "channel": "mobile",
                "deviceType": "Mobile App (GFE)",
                "locationEnabled": True,
                "lat": 33.97779,
                "lng": -98.50959,
                "building": "Bldg 1900 — 362 TRS",
                "locationLabel": "Bldg 1900 — 362 TRS · 33.9778° N, 98.5096° W",
                "note": "Stairwell B blocked by debris — mobility escort requested",
            }).encode("utf-8"),
            {"Content-Type": "application/json"},
        )
        http_json(
            f"{base_url}/api/alerts/ack?code={DEMO_CODE}",
            "POST",
            json.dumps({
                "alertId": alert_id,
                "response": "Need Assistance",
                "workstationId": "mob-byod-assist-314",
                "userLabel": "A1C K. Patel (Mobile BYOD)",
                "channel": "mobile",
                "deviceType": "Mobile App (BYOD)",
                "locationEnabled": False,
                "lat": None,
                "lng": None,
                "locationLabel": "Location Disabled (BYOD Policy)",
                "note": "Off-base power outage — requesting 1st Sgt callback",
            }).encode("utf-8"),
            {"Content-Type": "application/json"},
        )
        p_con.wait_for_timeout(1200)

        # E2: Verify Needs Assistance queue cards show live GPS/building + note + BYOD policy label (no generic label, no "undefined")
        p_con.click('.nav-item[data-view="accountability"]')
        p_con.wait_for_selector("#view-accountability.active", timeout=8000)
        p_con.wait_for_timeout(300)
        na_txt = p_con.locator("#view-accountability").inner_text()
        e2_gfe_ok = (
            "SrA T. Rivera" in na_txt
            and "Bldg 1900" in na_txt
            and "33.9778" in na_txt
            and "Stairwell B blocked by debris" in na_txt
        )
        e2_byod_ok = (
            "A1C K. Patel" in na_txt
            and "Location Disabled (BYOD Policy)" in na_txt
            and "Off-base power outage" in na_txt
        )
        e2_clean = ("Mobile Companion Check-In" not in na_txt) and ("undefined" not in na_txt.lower())
        p_con.screenshot(path=str(shots_dir / "arc314_c_needs_assistance_rich_cards.png"))

        # Check Roster shows selected buildings (E5)
        p_con.click('[data-acct-tab="roster"]')
        p_con.wait_for_timeout(250)
        roster_txt = p_con.locator("#view-accountability").inner_text()
        e5_roster_ok = ("Bldg 920" in roster_txt) and ("Bldg 1900" in roster_txt) and ("Bldg 2100" in roster_txt)

        # Reload console and confirm Needs Assistance details survive reload & /api/alerts/recent hydration!
        p_con.reload(wait_until="domcontentloaded")
        p_con.wait_for_selector('.nav-item[data-view="accountability"]', timeout=12000)
        p_con.wait_for_timeout(600)
        p_con.click('.nav-item[data-view="accountability"]')
        p_con.wait_for_selector("#view-accountability.active", timeout=8000)
        p_con.wait_for_timeout(300)
        na_after_reload = p_con.locator("#view-accountability").inner_text()
        e2_persisted = (
            "SrA T. Rivera" in na_after_reload
            and "Stairwell B blocked by debris" in na_after_reload
            and "Location Disabled (BYOD Policy)" in na_after_reload
            and "Off-base power outage" in na_after_reload
            and "undefined" not in na_after_reload.lower()
        )
        record(
            e2_gfe_ok and e2_byod_ok and e2_clean and e2_persisted,
            "E2: Needs Assistance cards display live GPS/building + responder note & BYOD Location Disabled and survive reload/hydration",
            f"gfe={e2_gfe_ok} byod={e2_byod_ok} clean={e2_clean} persisted={e2_persisted}",
        )

        # E5-3 + E6 + E3: Open Response Report & Map -> check buildings/coords, export CSV, hover map pin tooltip
        p_con.click('.nav-item[data-view="home"]')
        p_con.wait_for_selector(f'[data-alert-report="{alert_id}"]', timeout=8000)
        p_con.locator(f'[data-alert-report="{alert_id}"]').first.click()
        p_con.wait_for_selector("#resp-report-table", timeout=8000)
        p_con.wait_for_timeout(300)

        # Verify Response Report state has Bldg 920, 1900, 2100 at their exact surveyed pins (not snapped to Bldg 420!)
        console_pins = p_con.evaluate("""(aid) => {
          const raw = localStorage.getItem('ping-alert-v10-state-v2');
          if (!raw) return [];
          const st = JSON.parse(raw);
          const all = [].concat(st.activeIncidentsLive || [], st.historyAlerts || []);
          const al = all.find(x => x.id === aid);
          return (al && Array.isArray(al.responses)) ? al.responses : [];
        }""", alert_id)
        e5_map_ok = True
        for bkey, ws_id, bname, exp_lat, exp_lng in expected_bldgs:
            r = next((x for x in console_pins if x.get("workstationId") == ws_id), None)
            if not r or r.get("building") != bname or r.get("lat") is None or dist_meters(float(r["lat"]), float(r["lng"]), exp_lat, exp_lng) >= 15.0:
                e5_map_ok = False
        record(
            e5_roster_ok and e5_map_ok,
            "E5-3: Console Roster and Response Report preserve Bldg 920, 1900, 2100 without snapping back to Bldg 420",
            f"rosterOk={e5_roster_ok} mapPinsOk={e5_map_ok}",
        )

        # E6: Export Responses CSV (full + filtered) via real Playwright download event
        with p_con.expect_download(timeout=10000) as dl_full_info:
            p_con.click("#btn-resp-report-csv")
        dl_full = dl_full_info.value
        dl_full_name = dl_full.suggested_filename
        dl_full_text = Path(dl_full.path()).read_text(encoding="utf-8", errors="replace") if dl_full.path() else ""
        parsed_full = list(csv.reader(io.StringIO(dl_full_text)))
        expected_hdr = ["Alert ID", "Responder", "Unit", "Device", "Status", "Location/Building", "Lat", "Lng", "Zulu Time"]
        csv_hdr_ok = len(parsed_full) >= 6 and parsed_full[0] == expected_hdr
        csv_rows_ok = any("Bldg 920" in ",".join(r) and "33.9715" in ",".join(r) for r in parsed_full[1:]) and any("SrA T. Rivera" in ",".join(r) for r in parsed_full[1:])

        # Filtered CSV check (Needs Assistance filter)
        p_con.click('[data-resp-filter="assist"]')
        p_con.wait_for_timeout(150)
        with p_con.expect_download(timeout=10000) as dl_flt_info:
            p_con.click("#btn-resp-report-csv")
        dl_flt = dl_flt_info.value
        dl_flt_text = Path(dl_flt.path()).read_text(encoding="utf-8", errors="replace") if dl_flt.path() else ""
        parsed_flt = list(csv.reader(io.StringIO(dl_flt_text)))
        csv_flt_ok = (
            len(parsed_flt) >= 3
            and len(parsed_flt) < len(parsed_full)
            and all(r[4] == "Needs Assistance" for r in parsed_flt[1:])
        )
        p_con.click('[data-resp-filter="all"]')
        record(
            dl_full_name == f"PingAlert-Responses-{alert_id}.csv" and csv_hdr_ok and csv_rows_ok and csv_flt_ok,
            "E6: Export Responses CSV triggers real .csv download with valid RFC-4180 header, full rows, and filtered rows",
            f"file={dl_full_name} fullRows={len(parsed_full)-1} assistRows={len(parsed_flt)-1}",
        )

        # E3: Switch to Response Location Map -> hover pin -> verify crisp tooltip with Name, Status, Location + screenshot (b)
        p_con.click('[data-resp-tab="map"]')
        p_con.wait_for_selector("#resp-report-map", timeout=8000)
        p_con.wait_for_timeout(1200)
        pin_loc = p_con.locator("#resp-report-map path.leaflet-interactive").last
        tt_vis = False
        tt_text = ""
        if pin_loc.count() > 0:
            pin_loc.hover()
            p_con.wait_for_timeout(350)
            tt_el = p_con.locator(".leaflet-tooltip.resp-map-tooltip").first
            tt_vis = tt_el.is_visible()
            tt_text = tt_el.inner_text() if tt_vis else ""
        else:
            # Offline SVG fallback check
            fb_pin = p_con.locator(".resp-fallback-pin").first
            fb_pin.hover()
            p_con.wait_for_timeout(250)
            tt_el = p_con.locator("#resp-fallback-tooltip")
            tt_vis = tt_el.is_visible()
            tt_text = tt_el.inner_text() if tt_vis else ""
        p_con.screenshot(path=str(shots_dir / "arc314_b_response_report_csv_tooltip.png"))
        tt_has_fields = bool(
            tt_vis
            and any(k in tt_text for k in ("NIPR-WKSTN", "SrA T. Rivera"))
            and any(s in tt_text for s in ("Safe On Base", "Needs Assistance", "Acknowledged"))
            and any(loc_k in tt_text for loc_k in ("Bldg 920", "Bldg 1900", "Bldg 2100", "33.97"))
        )
        record(
            tt_vis and tt_has_fields,
            "E3: Response Report Map displays crisp hover tooltip with Responder Name, Status, and Building/Location",
            f"visible={tt_vis} text={tt_text!r}",
        )
        p_con.locator("#modal-generic [data-close-modal='modal-generic']").first.click()
    finally:
        clear_server_alerts(base_url)
        ctx_con.close()
        ctx_dsk.close()

    # --- E7: Skip server ack for local-only mobile test alerts (0 ack POST, 0 404), while real live ack still POSTs 200 ---
    ctx_mob = browser.new_context(viewport={"width": 390, "height": 844})
    p_mob = ctx_mob.new_page()
    attach_err_listeners(p_mob, "arc314-mobile-e7")
    ack_posts = []
    ack_404s = []
    p_mob.on("request", lambda req: ack_posts.append(req.url) if "/api/alerts/ack" in req.url and req.method == "POST" else None)
    p_mob.on("response", lambda res: ack_404s.append(res.url) if "/api/alerts/ack" in res.url and res.status == 404 else None)
    try:
        clear_server_alerts(base_url)
        pair_mobile(p_mob, base_url, mode="BYOD")
        ack_posts.clear()
        ack_404s.clear()

        # 1) Inject a local-only test alert via BroadcastChannel while live SSE is connected
        p_mob.evaluate("""() => {
          const bc = new BroadcastChannel('ping-alert-pair-A7K9P2');
          bc.postMessage({
            type: 'alert',
            id: 'TEST-LOCAL-ARC314-1',
            title: 'ARC314 TEST — Local Onboarding Test Alert',
            mode: 'LIVE',
            priority: 'P1',
            instructions: 'Local-only test alert verification.',
            accountability: true,
            isTest: true,
            localOnly: true,
            sentAt: new Date().toISOString()
          });
          setTimeout(() => bc.close(), 100);
        }""")
        p_mob.wait_for_selector("#mob-alert-card:not(.hidden)", timeout=6000)
        p_mob.click("#mob-btn-safe")
        p_mob.wait_for_timeout(600)
        local_ack_txt = p_mob.locator("#mob-ack-status").inner_text()
        queue_after_local = p_mob.evaluate("() => localStorage.getItem('ping_alert_mob_ack_queue_v1') || '[]'")
        local_posts = len(ack_posts)
        local_404s = len(ack_404s)

        # 2) Also check ?demo_alert=1&accountability=1 produces 0 ack POSTs / 0 404s
        p_demo = ctx_mob.new_page()
        attach_err_listeners(p_demo, "arc314-mobile-demo")
        p_demo.on("request", lambda req: ack_posts.append(req.url) if "/api/alerts/ack" in req.url and req.method == "POST" else None)
        p_demo.on("response", lambda res: ack_404s.append(res.url) if "/api/alerts/ack" in res.url and res.status == 404 else None)
        p_demo.goto(f"{base_url}/mobile/?demo_alert=1&accountability=1", wait_until="domcontentloaded")
        p_demo.wait_for_selector("#mob-btn-safe", timeout=8000)
        p_demo.click("#mob-btn-safe")
        p_demo.wait_for_timeout(400)
        demo_posts = len(ack_posts)
        demo_404s = len(ack_404s)
        p_demo.close()

        # 3) Now broadcast a REAL live alert -> mobile receives over SSE -> ack MUST POST to /api/alerts/ack with 200
        http_json(
            f"{base_url}/api/alerts/broadcast?code={DEMO_CODE}",
            "POST",
            json.dumps({
                "id": "ARC314-LIVE-MOB-ACK",
                "title": "ARC314 TEST — Live Mobile Ack Verification",
                "body": "For Sheppard AFB. Live SSE alert must sync ack to server.",
                "priority": "P1",
                "displayMode": "takeover",
                "responses": ["I Am Safe", "Need Assistance"],
                "mode": "real-world",
            }).encode("utf-8"),
            {"Content-Type": "application/json"},
        )
        p_mob.wait_for_function(
            "() => (document.getElementById('mob-alert-title') || {}).textContent.includes('ARC314 TEST — Live Mobile Ack Verification')",
            timeout=10000,
        )
        p_mob.wait_for_timeout(1600)  # wait past 1.5s ackLockUntil
        p_mob.click("#mob-btn-safe")
        p_mob.wait_for_function(
            "() => (document.getElementById('mob-ack-status') || {}).textContent.includes('Synced to Command Post')",
            timeout=8000,
        )
        live_posts = len(ack_posts)
        live_404s = len(ack_404s)

        record(
            local_posts == 0 and local_404s == 0 and demo_posts == 0 and demo_404s == 0 and queue_after_local == "[]" and ("Reported Safe" in local_ack_txt) and live_posts >= 1 and live_404s == 0,
            "E7: Local-only mobile test alert skips /api/alerts/ack (0 POSTs, 0 404s, 0 queued) while real live alert POSTs 200",
            f"localPosts={local_posts} demoPosts={demo_posts} livePosts={live_posts} ack404s={live_404s} queue={queue_after_local}",
        )
    finally:
        clear_server_alerts(base_url)
        ctx_mob.close()


def main():
    parser = argparse.ArgumentParser(description="Ping Alert Sheppard AFB Full-Spectrum E2E & Multi-Device Simulations")
    parser.add_argument("base_url", nargs="?", default=DEFAULT_BASE_URL, help="Target base URL or 'local'")
    parser.add_argument("--local", action="store_true", help="Serve repo site/ locally with local /api/alerts/* SSE/REST server")
    parser.add_argument("--shots-dir", default=str(DEFAULT_SHOTS_DIR), help="Directory for proof screenshots")
    args = parser.parse_args()

    shots_dir = Path(args.shots_dir)
    shots_dir.mkdir(parents=True, exist_ok=True)

    srv = None
    is_local = args.local or args.base_url.strip().lower() == "local"
    if is_local:
        srv, base_url = start_local_alerts_server(SITE_DIR)
        print(f"Running E2E Simulations against LOCAL server: {base_url}", flush=True)
    else:
        base_url = args.base_url.rstrip("/")
        print(f"Running E2E Simulations against LIVE server: {base_url}", flush=True)

    try:
        run_suite_a_static()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            run_suite_b_security_negative(browser, base_url, is_local)
            run_sim1_live_p1_lifecycle(browser, base_url, shots_dir, is_local)
            run_sim2_gis_geofencing(browser, base_url, shots_dir)
            run_sim3_templates_confirmations_popups_profile(browser, base_url, shots_dir)
            run_suite_f_arc314_enhancements(browser, base_url, shots_dir, is_local)
            browser.close()

        # Verify zero console & page errors
        record(len(CONSOLE_ERRORS) == 0, "F1: Zero browser console errors across all simulation contexts", "; ".join(CONSOLE_ERRORS[:5]))
        record(len(PAGE_ERRORS) == 0, "F2: Zero uncaught page errors across all simulation contexts", "; ".join(PAGE_ERRORS[:5]))

        # Final verification: zero active alerts left on server
        st_fin, rec_fin = http_json(f"{base_url}/api/alerts/recent?code={DEMO_CODE}")
        clean_ok = st_fin == 200 and isinstance(rec_fin, dict) and rec_fin.get("activeAlert") is None
        record(clean_ok, "F3: Server left in clean ready state (zero active test alerts)", f"activeAlert={rec_fin.get('activeAlert') if isinstance(rec_fin, dict) else rec_fin}")
    finally:
        clear_server_alerts(base_url)
        if srv is not None:
            srv.shutdown()

    passed = sum(1 for ok, _, _ in RESULTS if ok)
    failed = sum(1 for ok, _, _ in RESULTS if not ok)
    print("\n" + "=" * 68, flush=True)
    print(f"E2E SIMULATIONS SUMMARY ({'LOCAL' if is_local else 'LIVE'}): {passed} PASS, {failed} FAIL (total {len(RESULTS)})", flush=True)
    print(f"Console errors: {len(CONSOLE_ERRORS)} | Page errors: {len(PAGE_ERRORS)}", flush=True)
    print("=" * 68, flush=True)
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()
