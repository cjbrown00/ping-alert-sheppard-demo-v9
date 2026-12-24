#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""Playwright QC for Sheppard AFB Ping Alert:
  1) Dynamic Base GIS Layer & Feed Ingestion (ArcGIS REST, WebEOC/CAP GeoJSON, OGC WMS, Local GeoJSON/KML)
     across Leaflet backup imagery and Offline Vector SVG engines, popups, high-contrast markers,
     unoccluded panel framing at 1366x768/1440x900/1920x1080, opacity, real 30s auto-refresh polling
     + Manual stop, WMS tile layer verification, and persistence.
  2) Always-Available Read-Only Shift Log View (metadata, chronological Zulu entries, full visibility
     without clipping at 1366x768 & 1440x900, scroll cue when overflowing, CSV export, Print/PDF)
     and Full Chronological Log Preview inside the Review / Initial Shift Log modal.
Supports both local static server (default) and live target (--base-url https://...)."""

import argparse
import csv
import functools
import http.server
import io
import json
import re
import socketserver
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
results = []
REMOTE_FEED_HITS = {"count": 0}

SAMPLE_REMOTE_GEOJSON = {
    "type": "FeatureCollection",
    "features": [
        {
            "type": "Feature",
            "id": "REMOTE-HYDRANT-1",
            "geometry": {"type": "Point", "coordinates": [-98.5062, 33.9728]},
            "properties": {
                "Name": "Hydrant H-42 (82 CES Live Feed)",
                "Pressure_PSI": 68,
                "Status": "Operational",
                "Sector": "Central Training"
            }
        },
        {
            "type": "Feature",
            "id": "REMOTE-HYDRANT-2",
            "geometry": {"type": "Point", "coordinates": [-98.5112, 33.9762]},
            "properties": {
                "Name": "Hydrant H-55 (82 CES Live Feed)",
                "Pressure_PSI": 71,
                "Status": "Operational",
                "Sector": "Dormitory Row"
            }
        }
    ]
}

SAMPLE_UPLOAD_GEOJSON = {
    "type": "FeatureCollection",
    "features": [
        {
            "type": "Feature",
            "id": "UPLOAD-SHELTER-A",
            "geometry": {"type": "Point", "coordinates": [-98.5082, 33.9755]},
            "properties": {
                "Facility_Name": "Uploaded Shelter Alpha (Bldg 940)",
                "Capacity": 320,
                "Status": "Verified"
            }
        },
        {
            "type": "Feature",
            "id": "UPLOAD-CORDON-B",
            "geometry": {
                "type": "Polygon",
                "coordinates": [[
                    [-98.5088, 33.9761],
                    [-98.5074, 33.9761],
                    [-98.5074, 33.9750],
                    [-98.5088, 33.9750],
                    [-98.5088, 33.9761]
                ]]
            },
            "properties": {
                "Name": "Uploaded Assembly Perimeter",
                "Owner": "82 CES Emergency Management"
            }
        }
    ]
}

SAMPLE_UPLOAD_KML = """<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Sheppard Sample KML</name>
    <Placemark id="kml-pt-1">
      <name>KML Staging Point — Bldg 420 West</name>
      <description>Primary command staging point</description>
      <ExtendedData>
        <Data name="Unit"><value>82 TRW CP</value></Data>
      </ExtendedData>
      <Point><coordinates>-98.5105,33.9712,0</coordinates></Point>
    </Placemark>
    <Placemark id="kml-line-1">
      <name>KML Evacuation Corridor</name>
      <LineString><coordinates>-98.5105,33.9712,0 -98.5122,33.9680,0 -98.5123,33.9639,0</coordinates></LineString>
    </Placemark>
    <Placemark id="kml-poly-1">
      <name>KML Shelter Zone</name>
      <Polygon>
        <outerBoundaryIs><LinearRing><coordinates>
          -98.5140,33.9795,0 -98.5120,33.9795,0 -98.5120,33.9780,0 -98.5140,33.9780,0 -98.5140,33.9795,0
        </coordinates></LinearRing></outerBoundaryIs>
      </Polygon>
    </Placemark>
  </Document>
</kml>
"""


def record(ok, label, detail=""):
    results.append((bool(ok), label, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {label}" + (f" - {detail}" if detail != "" else ""), flush=True)


def guard(label, fn):
    try:
        fn()
    except Exception as e:  # noqa: BLE001
        record(False, f"{label}: raised", str(e).split("\n")[0][:240])


class LocalTestHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        return

    def do_GET(self):
        if self.path.startswith("/__test_remote_feed.geojson"):
            REMOTE_FEED_HITS["count"] += 1
            body = json.dumps(SAMPLE_REMOTE_GEOJSON).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/geo+json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


def serve_local():
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(
        ("127.0.0.1", 0),
        functools.partial(LocalTestHandler, directory=str(SITE)),
    )
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f"http://127.0.0.1:{s.server_address[1]}"


def parse_zulu_dtg(s):
    m = re.match(r"^\s*(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{2})(\d{2})Z\s*$", s or "")
    if not m:
        return None
    day, mon, yr, hh, mm = int(m.group(1)), m.group(2), int(m.group(3)), int(m.group(4)), int(m.group(5))
    dt = datetime.strptime(f"{day:02d} {mon} {yr}", "%d %b %Y").replace(tzinfo=timezone.utc)
    return dt.timestamp() + hh * 3600 + mm * 60


def new_authed_context(browser, role="eac", vw=1440, vh=900, block_google=True, errs=None, stub_print=False):
    ctx = browser.new_context(viewport={"width": vw, "height": vh}, accept_downloads=True)
    print_init = "window.__printCalls = 0; window.print = function() { window.__printCalls += 1; };" if stub_print else ""
    ctx.add_init_script(f"""
        sessionStorage.setItem('sheppard_eval_auth','1');
        sessionStorage.setItem('sheppard_eval_code','LeMay');
        sessionStorage.setItem('sheppard_eval_role','{role}');
        sessionStorage.setItem('sheppard_eval_autostart_tour','0');
        {print_init}
    """)
    if block_google:
        ctx.route("**/*", lambda r: r.abort() if "maps.googleapis" in r.request.url or "maps.gstatic" in r.request.url else r.continue_())
    page = ctx.new_page()
    if errs is not None:
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on(
            "console",
            lambda m: errs.append("console: " + m.text)
            if m.type == "error"
            and "/api/alerts" not in (m.location or {}).get("url", "")
            and "maps.googleapis" not in (m.location or {}).get("url", "")
            and "mesonet.agron.iastate.edu" not in (m.location or {}).get("url", "")
            else None,
        )
    return ctx, page


def open_console(page, base_url):
    page.goto(base_url.rstrip("/") + "/console.html", wait_until="domcontentloaded")
    page.wait_for_selector("#view-home", timeout=12000)
    page.wait_for_timeout(400)


def clear_toasts(page):
    page.evaluate("() => { const r = document.getElementById('toast-region'); if (r) r.innerHTML = ''; }")


def measure_feed_visibility_and_panel_clearance(page):
    return page.evaluate("""() => {
      const wrap = document.getElementById('gis-canvas-wrap');
      const panel = document.getElementById('gis-feeds-panel');
      if (!wrap || !panel) return null;
      const wR = wrap.getBoundingClientRect();
      const pR = panel.getBoundingClientRect();
      const overlaps = (a, b) => a && b && a.width > 0 && b.width > 0 &&
        !(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1);
      const blockedControls = [];
      for (const id of ['gis-tool-bar', 'gis-basemap-bar', 'gis-cam-stack', 'gis-btn-send-alert']) {
        const el = document.getElementById(id);
        if (el && overlaps(pR, el.getBoundingClientRect())) blockedControls.push(id);
      }
      const feats = [...wrap.querySelectorAll('.gis-feed-feature')];
      let total = 0, visibleClear = 0, coveredByPanel = 0, outsideMap = 0;
      for (const el of feats) {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 && r.height <= 0) continue;
        total += 1;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const inMap = cx >= wR.left && cx <= wR.right && cy >= wR.top && cy <= wR.bottom;
        const inPanel = cx >= pR.left && cx <= pR.right && cy >= pR.top && cy <= pR.bottom;
        if (!inMap) outsideMap += 1;
        else if (inPanel) coveredByPanel += 1;
        else visibleClear += 1;
      }
      // Verify >= 12px font inside #gis-feeds-panel
      const tinyFonts = [];
      const tw = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = tw.nextNode())) {
        const p = n.parentElement;
        if (!n.textContent.trim() || !p || !p.getClientRects().length) continue;
        const fs = parseFloat(getComputedStyle(p).fontSize);
        if (fs < 12) tinyFonts.push(n.textContent.trim().slice(0, 20) + ':' + fs);
      }
      return {
        total, visibleClear, coveredByPanel, outsideMap,
        blockedControls, tinyFonts,
        panelRect: { left: Math.round(pR.left), right: Math.round(pR.right), top: Math.round(pR.top), bottom: Math.round(pR.bottom) },
        mapRect: { left: Math.round(wR.left), right: Math.round(wR.right), top: Math.round(wR.top), bottom: Math.round(wR.bottom) }
      };
    }""")


def measure_shift_log_table_visibility(page):
    return page.evaluate("""() => {
      const wrap = document.querySelector('#generic-modal-body [data-shift-log-table="1"]');
      const cue = document.querySelector('#generic-modal-body [data-shift-log-scroll-cue="1"]');
      if (!wrap) return null;
      const wR = wrap.getBoundingClientRect();
      const rows = [...wrap.querySelectorAll('tbody tr')];
      if (!rows.length) return null;
      const firstR = rows[0].getBoundingClientRect();
      const lastR = rows[rows.length - 1].getBoundingClientRect();
      const allInside = firstR.top >= wR.top - 1 && lastR.bottom <= wR.bottom + 1;
      const cueVisible = !!(cue && getComputedStyle(cue).display !== 'none' && cue.getBoundingClientRect().height > 0);
      // Check if any row is cut mid-row against wrapper bottom
      let clippedMidRow = false;
      for (const tr of rows) {
        const r = tr.getBoundingClientRect();
        if (r.top < wR.bottom - 1 && r.bottom > wR.bottom + 1) {
          clippedMidRow = true;
          break;
        }
      }
      const rem = document.getElementById('sh-rev-rem');
      const conf = document.getElementById('btn-sh-rev-confirm');
      return {
        rowCount: rows.length,
        scrollHeight: wrap.scrollHeight,
        clientHeight: wrap.clientHeight,
        allInside,
        cueVisible,
        cueText: cue ? cue.innerText.trim() : '',
        clippedMidRow,
        firstTop: Math.round(firstR.top),
        lastBottom: Math.round(lastR.bottom),
        wrapTop: Math.round(wR.top),
        wrapBottom: Math.round(wR.bottom),
        remBottom: rem ? Math.round(rem.getBoundingClientRect().bottom) : null,
        confBottom: conf ? Math.round(conf.getBoundingClientRect().bottom) : null,
        innerHeight: window.innerHeight
      };
    }""")


def run_gis_feed_tests(browser, base_url, is_local, shots_dir):
    errs = []
    REMOTE_FEED_HITS["count"] = 0
    ctx, page = new_authed_context(browser, role="eac", vw=1440, vh=900, block_google=True, errs=errs)

    def handle_live_remote_route(route):
        REMOTE_FEED_HITS["count"] += 1
        route.fulfill(
            status=200,
            content_type="application/geo+json",
            headers={"Cache-Control": "no-store"},
            body=json.dumps(SAMPLE_REMOTE_GEOJSON),
        )

    if not is_local:
        ctx.route("**/__test_remote_feed.geojson*", handle_live_remote_route)

    open_console(page, base_url)
    page.click('button[data-view="gis"]')
    page.wait_for_selector("#gis-feeds-card", timeout=10000)
    page.wait_for_timeout(2000)

    engine_state = page.evaluate("() => window.__getGisOverlayState()")
    record(engine_state["engine"] in ("leaflet", "vector"), "GIS tab loaded on Leaflet backup or Vector engine", engine_state["engine"])

    # Open Base GIS Layers & Dynamic Feeds panel
    record(page.locator("#gis-feeds-card").is_visible() and page.locator("#gis-btn-feeds").is_visible(),
           "Base GIS Layers & Dynamic Feeds card and toolbar toggle are discoverable")
    page.click("#gis-btn-open-feeds-panel")
    page.wait_for_selector("#gis-feeds-panel:not([hidden])", timeout=5000)
    record(page.locator("#gis-feeds-panel").is_visible(), "Base GIS Layers & Dynamic Feeds panel opens cleanly")

    # Verify per-feed refresh button label is "Refresh Now"
    refresh_labels = page.eval_on_selector_all(
        "#gis-feeds-panel [data-feed-refresh]",
        "els => els.map(e => e.innerText.trim())"
    )
    record(len(refresh_labels) >= 3 and all(lbl == "Refresh Now" for lbl in refresh_labels),
           "All per-feed refresh buttons are labeled 'Refresh Now'", str(refresh_labels))

    # Toggle each of the 3 pre-wired feeds and check status pill + Zulu timestamp + rendered features
    for fid, label in (
        ("feed-sheppard-facilities", "Sheppard Base GIS ArcGIS Facilities"),
        ("feed-sheppard-webeoc", "Sheppard WebEOC Incidents & Road Closures"),
        ("feed-nws-alerts", "NWS Weather Alerts CAP/GeoJSON"),
    ):
        page.locator(f"[data-feed-toggle='{fid}']").check()
        if fid == "feed-nws-alerts":
            page.wait_for_function(
                "() => { const f = window.__getGisFeedState().find(x => x.id === 'feed-nws-alerts'); return f && f.status !== 'loading' && f.status !== 'off'; }",
                timeout=11000,
            )
            page.wait_for_timeout(300)
        else:
            page.wait_for_timeout(450)
        fs = next(f for f in page.evaluate("() => window.__getGisFeedState()") if f["id"] == fid)
        pill_txt = page.locator(f"[data-feed-status='{fid}']").inner_text().strip()
        zulu_txt = page.locator(f"[data-feed-updated='{fid}']").inner_text().strip() if page.locator(f"[data-feed-updated='{fid}']").count() else ""
        if fid == "feed-nws-alerts":
            ok_st = fs["status"] in ("live", "fallback") and ("Live" in pill_txt or "Simulated Fallback" in pill_txt)
            ok_feat = (fs["status"] == "live" and fs["featureCount"] >= 0) or (fs["status"] == "fallback" and fs["featureCount"] >= 1 and fs["renderedCount"] >= 1)
        else:
            ok_st = fs["status"] in ("live", "fallback") and ("Simulated Fallback" in pill_txt or "Live" in pill_txt)
            ok_feat = fs["featureCount"] >= 4 and fs["renderedCount"] >= 4
        record(ok_st and ok_feat and bool(re.search(r"\d{4}:\d{2}Z", zulu_txt)),
               f"Pre-wired feed {label} ingests and renders with status + Zulu timestamp",
               f"status={fs['status']}, feat={fs['featureCount']}, rendered={fs['renderedCount']}, pill='{pill_txt}', zulu='{zulu_txt}'")

    # Verify point markers are high-contrast with white halo and distinct symbols per feed type
    marker_check = page.evaluate("""() => {
      const fac = document.querySelectorAll(".gis-feed-point-icon[data-gis-feed-id='feed-sheppard-facilities'] svg");
      const web = document.querySelectorAll(".gis-feed-point-icon[data-gis-feed-id='feed-sheppard-webeoc'] svg");
      const facHasWhiteHalo = fac.length >= 6 && [...fac].every(s => s.innerHTML.includes('stroke="#FFFFFF"'));
      const webHasWhiteHalo = web.length >= 2 && [...web].every(s => s.innerHTML.includes('stroke="#FFFFFF"') && s.innerHTML.includes('<polygon'));
      const facOp = fac[0] ? parseFloat(getComputedStyle(fac[0].closest('.gis-feed-point-icon')).opacity) : 0;
      return { facCount: fac.length, webCount: web.length, facHasWhiteHalo, webHasWhiteHalo, facOp };
    }""")
    record(
        marker_check["facHasWhiteHalo"] and marker_check["webHasWhiteHalo"] and marker_check["facOp"] >= 0.85,
        "Point markers render with high-contrast fill, white halo, and distinct feed-type symbols",
        str(marker_check)
    )

    # Verify panel does NOT cover toolbar/zoom/style/Send Alert AND most .gis-feed-feature elements are NOT covered by #gis-feeds-panel
    # Check across 1440x900, 1366x768, and 1920x1080!
    for vw, vh in ((1440, 900), (1366, 768), (1920, 1080)):
        page.set_viewport_size({"width": vw, "height": vh})
        page.wait_for_timeout(450)
        # Re-open panel to trigger responsive framing at this viewport if needed
        page.click("#gis-feeds-close")
        page.wait_for_timeout(150)
        page.click("#gis-btn-feeds")
        page.wait_for_timeout(450)
        vis = measure_feed_visibility_and_panel_clearance(page)
        clear_ratio = (vis["visibleClear"] / vis["total"]) if vis and vis["total"] > 0 else 0
        record(
            bool(vis)
            and vis["total"] >= 10
            and clear_ratio >= 0.75
            and len(vis["blockedControls"]) == 0
            and len(vis["tinyFonts"]) == 0,
            f"At {vw}x{vh}, #gis-feeds-panel clears map controls (>=12px) and leaves plotted features clearly visible",
            f"clear={vis['visibleClear']}/{vis['total']} (covered={vis['coveredByPanel']}, outside={vis['outsideMap']}), blocked={vis['blockedControls']}, tiny={vis['tinyFonts']}"
        )

    # Return to 1440x900 and capture Screenshot 1 (panel open + plotted features naturally visible, NO manual map drag!)
    page.set_viewport_size({"width": 1440, "height": 900})
    page.wait_for_timeout(300)
    page.click("[data-gis-style=satellite]")
    page.wait_for_timeout(1400)
    # Re-open panel cleanly to ensure framing on satellite tiles
    page.click("#gis-feeds-close")
    page.wait_for_timeout(150)
    page.click("#gis-btn-feeds")
    page.wait_for_timeout(1200)
    vis_shot = measure_feed_visibility_and_panel_clearance(page)
    record(
        bool(vis_shot) and vis_shot["total"] >= 10 and vis_shot["visibleClear"] >= int(vis_shot["total"] * 0.8),
        "Before Screenshot 01, plotted ArcGIS/WebEOC features are clearly visible beside open #gis-feeds-panel",
        f"clear={vis_shot['visibleClear']}/{vis_shot['total']}, panel={vis_shot['panelRect']}, map={vis_shot['mapRect']}"
    )
    if shots_dir:
        shots_dir.mkdir(parents=True, exist_ok=True)
        clear_toasts(page)
        page.mouse.move(1430, 5)
        page.screenshot(path=str(shots_dir / "01_dynamic_gis_feeds_panel.png"))
        record((shots_dir / "01_dynamic_gis_feeds_panel.png").exists(), "Captured screenshot 01_dynamic_gis_feeds_panel.png")

    # Click an unobstructed plotted feature on Leaflet (North Gate, index 5) and verify popup shows layer name + attributes
    page.click("#gis-feeds-close")
    page.wait_for_timeout(250)
    page.locator(".gis-feed-point-icon[data-gis-feed-id='feed-sheppard-facilities']").nth(5).click()
    page.wait_for_timeout(350)
    pop_loc = page.locator(".gis-feed-popup-content[data-gis-feed-popup='1']")
    pop_txt = pop_loc.first.inner_text() if pop_loc.count() else ""
    record(pop_loc.count() > 0 and "Sheppard Base GIS" in pop_txt and ("North Gate" in pop_txt or "Building" in pop_txt or "Status" in pop_txt),
           "Clicking a plotted feed feature opens interactive popup with layer name & attributes",
           pop_txt.replace("\n", " ")[:120])

    # Re-open panel and test Opacity slider (verifying actual rendered CSS opacity changes!) and Refresh Now
    page.click("#gis-btn-feeds")
    page.wait_for_selector("#gis-feeds-panel:not([hidden])", timeout=5000)

    before_css_op = page.locator(".gis-feed-point-icon[data-gis-feed-id='feed-sheppard-facilities']").first.evaluate("el => parseFloat(getComputedStyle(el).opacity)")
    page.locator("[data-feed-opacity='feed-sheppard-facilities']").evaluate(
        "el => { el.value = '40'; el.dispatchEvent(new Event('input', { bubbles: true })); }"
    )
    page.wait_for_timeout(250)
    fs_op = next(f for f in page.evaluate("() => window.__getGisFeedState()") if f["id"] == "feed-sheppard-facilities")
    dom_op = page.locator("[data-gis-feed-id='feed-sheppard-facilities']").first.get_attribute("data-gis-feed-opacity")
    after_css_op = page.locator(".gis-feed-point-icon[data-gis-feed-id='feed-sheppard-facilities']").first.evaluate("el => parseFloat(getComputedStyle(el).opacity)")
    record(
        abs(fs_op["opacity"] - 0.4) < 0.01
        and dom_op is not None and abs(float(dom_op) - 0.4) < 0.01
        and before_css_op >= 0.85 and abs(after_css_op - 0.4) < 0.05,
        "Opacity slider visibly updates feed state, data attribute, and rendered CSS opacity",
        f"state={fs_op['opacity']}, dom={dom_op}, css={before_css_op:.2f}->{after_css_op:.2f}"
    )

    # Refresh Now updates Zulu timestamp
    before_zulu = fs_op["lastUpdated"]
    page.wait_for_timeout(1100)
    page.click("[data-feed-refresh='feed-sheppard-facilities']")
    page.wait_for_timeout(350)
    after_zulu = next(f for f in page.evaluate("() => window.__getGisFeedState()") if f["id"] == "feed-sheppard-facilities")["lastUpdated"]
    record(bool(after_zulu) and after_zulu != before_zulu,
           "Refresh Now updates last-updated Zulu timestamp", f"{before_zulu} -> {after_zulu}")

    # Set feed-sheppard-facilities interval to 30s (checked for persistence later)
    page.select_option("[data-feed-interval='feed-sheppard-facilities']", "30")
    page.wait_for_timeout(200)

    # Validation error check in Add Feed modal
    page.click("#gis-btn-add-feed")
    page.wait_for_selector("#gf-type", timeout=5000)
    page.fill("#gf-name", "Invalid Test")
    page.fill("#gf-url", "javascript:alert(1)")
    page.click("#btn-gf-submit")
    page.wait_for_timeout(200)
    val_err = page.locator("#gf-error").inner_text().strip()
    record(page.locator("#gf-error").is_visible() and len(val_err) > 5,
           "Add Feed modal rejects unsafe/invalid URL with clear validation error", val_err)

    # Add custom GeoJSON URL with 30s auto-refresh polling (real fetch against local HTTP server)
    page.select_option("#gf-type", "webeoc")
    page.fill("#gf-name", "82 CES Live Hydrants Feed")
    page.fill("#gf-url", base_url.rstrip("/") + "/__test_remote_feed.geojson")
    page.select_option("#gf-interval", "30")
    page.click("#btn-gf-submit")
    page.wait_for_timeout(700)
    all_feeds = page.evaluate("() => window.__getGisFeedState()")
    remote_f = next((f for f in all_feeds if f["name"] == "82 CES Live Hydrants Feed"), None)
    record(
        remote_f is not None and remote_f["status"] == "live" and remote_f["featureCount"] == 2 and remote_f["renderedCount"] == 2 and remote_f["pollingActive"],
        "Custom remote GeoJSON URL fetched live and plotted on map with 30s polling active",
        str(remote_f and (remote_f["status"], remote_f["featureCount"], remote_f["renderedCount"], remote_f["pollingActive"]))
    )

    # Real 30s auto-refresh polling check: verify Zulu timestamp actually changes AND real HTTP re-fetch occurs after ~31s
    poll_t0 = remote_f["lastUpdated"]
    poll_dom_t0 = page.locator(f"[data-feed-updated='{remote_f['id']}']").inner_text().strip()
    poll_hits_t0 = REMOTE_FEED_HITS["count"]
    print("  ... waiting ~31.5s to verify real 30s auto-refresh polling re-fetch ...", flush=True)
    page.wait_for_timeout(31500)
    remote_f_after = next((f for f in page.evaluate("() => window.__getGisFeedState()") if f["id"] == remote_f["id"]), None)
    poll_dom_t1 = page.locator(f"[data-feed-updated='{remote_f['id']}']").inner_text().strip()
    poll_hits_t1 = REMOTE_FEED_HITS["count"]
    record(
        bool(remote_f_after)
        and remote_f_after["lastUpdated"] != poll_t0
        and poll_dom_t1 != poll_dom_t0
        and poll_hits_t1 > poll_hits_t0,
        "30s auto-refresh polling performs real HTTP re-fetch and updates Zulu timestamp after ~31s",
        f"zulu: {poll_t0} -> {remote_f_after and remote_f_after['lastUpdated']}, httpHits: {poll_hits_t0} -> {poll_hits_t1}"
    )

    # Switch remote feed to Manual and record time so we can verify zero polling over >=31.5s
    page.select_option(f"[data-feed-interval='{remote_f['id']}']", "manual")
    page.wait_for_timeout(250)
    manual_started = time.monotonic()
    remote_manual_st = next(f for f in page.evaluate("() => window.__getGisFeedState()") if f["id"] == remote_f["id"])
    manual_t0 = remote_manual_st["lastUpdated"]
    manual_hits0 = REMOTE_FEED_HITS["count"]
    record(
        remote_manual_st["interval"] == "manual" and not remote_manual_st["pollingActive"],
        "Switching feed to Manual immediately clears polling timer",
        f"interval={remote_manual_st['interval']}, pollingActive={remote_manual_st['pollingActive']}"
    )

    # OGC WMS Layer test via Add Feed / Layer (real public NOAA/IEM NEXRAD WMS; honest status without faking success)
    page.click("#gis-btn-add-feed")
    page.wait_for_selector("#gf-type", timeout=5000)
    page.select_option("#gf-type", "wms")
    page.fill("#gf-name", "IEM / NOAA NEXRAD Base Reflectivity WMS")
    page.fill("#gf-url", "https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0r.cgi")
    page.fill("#gf-wms-layers", "nexrad-n0r-900913")
    page.select_option("#gf-interval", "manual")
    page.click("#btn-gf-submit")
    page.wait_for_timeout(2600)
    wms_f = next((f for f in page.evaluate("() => window.__getGisFeedState()") if f["name"] == "IEM / NOAA NEXRAD Base Reflectivity WMS"), None)
    wms_pill = page.locator(f"[data-feed-status='{wms_f['id']}']").inner_text().strip() if wms_f else ""
    wms_leaflet_check = page.evaluate("""(fid) => {
      const st = window.__getGisFeedState().find(x => x.id === fid);
      return st ? { hasLeafletWmsLayer: st.hasLeafletWmsLayer, status: st.status, statusDetail: st.statusDetail, loaded: st.wmsTileLoaded, err: st.wmsTileError } : null;
    }""", wms_f["id"]) if wms_f else None
    honest_wms_status = (
        bool(wms_leaflet_check)
        and wms_leaflet_check["hasLeafletWmsLayer"]
        and (
            (wms_leaflet_check["loaded"] > 0 and wms_leaflet_check["status"] == "live" and "Live" in wms_pill)
            or (wms_leaflet_check["loaded"] == 0 and wms_leaflet_check["err"] > 0 and wms_leaflet_check["status"] == "error" and "Error" in wms_pill)
            or (wms_leaflet_check["loaded"] == 0 and wms_leaflet_check["err"] == 0 and wms_leaflet_check["status"] == "loading" and "Connecting" in wms_pill)
        )
    )
    record(
        bool(wms_f) and wms_f["type"] == "wms" and wms_f["wmsLayers"] == "nexrad-n0r-900913" and honest_wms_status,
        "OGC WMS layer added via modal, creates real Leaflet L.TileLayer.WMS object, and reports honest live/error status",
        f"pill='{wms_pill}', state={wms_leaflet_check}"
    )

    # Write temporary GeoJSON & KML fixtures and upload them via the file picker
    with tempfile.TemporaryDirectory() as td:
        geo_path = Path(td) / "sheppard_shelters.geojson"
        kml_path = Path(td) / "sheppard_corridors.kml"
        geo_path.write_text(json.dumps(SAMPLE_UPLOAD_GEOJSON), encoding="utf-8")
        kml_path.write_text(SAMPLE_UPLOAD_KML, encoding="utf-8")

        # Upload GeoJSON file
        page.click("#gis-btn-add-feed")
        page.wait_for_selector("#gf-type", timeout=5000)
        page.select_option("#gf-type", "file")
        page.set_input_files("#gf-file", str(geo_path))
        page.wait_for_timeout(300)
        page.fill("#gf-name", "Uploaded Shelters GeoJSON")
        page.click("#btn-gf-submit")
        page.wait_for_timeout(500)
        geo_f = next((f for f in page.evaluate("() => window.__getGisFeedState()") if f["name"] == "Uploaded Shelters GeoJSON"), None)
        record(geo_f is not None and geo_f["type"] == "file" and geo_f["featureCount"] == 2 and geo_f["renderedCount"] == 2,
               "Local .geojson upload parsed and plotted on map",
               str(geo_f and (geo_f["featureCount"], geo_f["renderedCount"])))

        # Upload KML file (Point + LineString + Polygon)
        page.click("#gis-btn-add-feed")
        page.wait_for_selector("#gf-type", timeout=5000)
        page.select_option("#gf-type", "file")
        page.set_input_files("#gf-file", str(kml_path))
        page.wait_for_timeout(300)
        page.fill("#gf-name", "Uploaded Corridors KML")
        page.click("#btn-gf-submit")
        page.wait_for_timeout(500)
        kml_f = next((f for f in page.evaluate("() => window.__getGisFeedState()") if f["name"] == "Uploaded Corridors KML"), None)
        record(kml_f is not None and kml_f["type"] == "file" and kml_f["featureCount"] == 3 and kml_f["renderedCount"] == 3,
               "Local .kml upload (Point + LineString + Polygon) parsed and plotted on map",
               str(kml_f and (kml_f["featureCount"], kml_f["renderedCount"])))

    # Switch to Offline Vector SVG engine and verify vector feeds render + WMS shows "WMS needs tile map"
    page.click("[data-gis-style=vector]")
    page.wait_for_timeout(700)
    vec_eng = page.evaluate("() => window.__getGisOverlayState().engine")
    svg_groups = page.locator("#gis-svg-canvas [data-gis-feed-group]").count()
    svg_feats = page.locator("#gis-svg-canvas [data-gis-feed-idx]").count()
    wms_vec_pill = page.locator(f"[data-feed-status='{wms_f['id']}']").inner_text().strip() if wms_f else ""
    record(
        vec_eng == "vector" and svg_groups >= 4 and svg_feats >= 10 and "WMS needs tile map" in wms_vec_pill,
        "Enabled feeds render on offline Vector SVG engine and WMS displays 'WMS needs tile map'",
        f"engine={vec_eng}, groups={svg_groups}, features={svg_feats}, wmsPill='{wms_vec_pill}'"
    )

    # Click a plotted SVG feed feature and verify DOM popup appears
    page.click("#gis-feeds-close")
    page.wait_for_timeout(150)
    page.locator("#gis-svg-canvas [data-gis-feed-id='feed-sheppard-facilities']").first.dispatch_event("mousedown", {"button": 0})
    page.wait_for_timeout(250)
    vec_pop = page.locator("#gis-feed-popup .gis-feed-popup-content")
    record(vec_pop.count() > 0 and "Sheppard Base GIS" in vec_pop.first.inner_text(),
           "Clicking a feed feature on Vector SVG engine opens interactive popup")

    # Wait out the remainder of 31.5s since switching remote feed to Manual to prove zero re-fetches occurred
    elapsed_manual = time.monotonic() - manual_started
    rem_ms = int(max(0.0, 31.5 - elapsed_manual) * 1000)
    if rem_ms > 0:
        print(f"  ... waiting remaining {rem_ms / 1000:.1f}s to confirm Manual interval stopped polling ...", flush=True)
        page.wait_for_timeout(rem_ms)
    remote_manual_after = next((f for f in page.evaluate("() => window.__getGisFeedState()") if f["id"] == remote_f["id"]), None)
    record(
        bool(remote_manual_after)
        and remote_manual_after["lastUpdated"] == manual_t0
        and REMOTE_FEED_HITS["count"] == manual_hits0,
        "Manual interval stops auto-refresh polling (0 re-fetches & unchanged Zulu timestamp after >31s)",
        f"zulu={remote_manual_after and remote_manual_after['lastUpdated']} (expected {manual_t0}), httpHits={REMOTE_FEED_HITS['count']} (expected {manual_hits0})"
    )

    # Remove the remote custom feed & WMS feed, keep the uploaded GeoJSON & KML feeds, then reload to verify persistence
    page.click("#gis-btn-feeds")
    page.wait_for_selector("#gis-feeds-panel:not([hidden])", timeout=5000)
    page.click(f"[data-feed-remove='{remote_f['id']}']")
    page.wait_for_timeout(250)
    if wms_f:
        page.click(f"[data-feed-remove='{wms_f['id']}']")
        page.wait_for_timeout(250)
    after_rm = page.evaluate("() => window.__getGisFeedState()")
    record(not any(f["id"] == remote_f["id"] for f in after_rm), "Remove button deletes custom feed cleanly")

    # Reload page and verify custom feeds + toggle/opacity/interval choices survive reload
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("#view-home", timeout=10000)
    page.click('button[data-view="gis"]')
    page.wait_for_selector("#gis-feeds-card", timeout=10000)
    page.wait_for_timeout(1800)
    reloaded = page.evaluate("() => window.__getGisFeedState()")
    r_fac = next((f for f in reloaded if f["id"] == "feed-sheppard-facilities"), None)
    r_geo = next((f for f in reloaded if f["name"] == "Uploaded Shelters GeoJSON"), None)
    r_kml = next((f for f in reloaded if f["name"] == "Uploaded Corridors KML"), None)
    record(
        r_fac is not None and r_fac["visible"] and abs(r_fac["opacity"] - 0.4) < 0.01 and r_fac["interval"] == "30"
        and r_geo is not None and r_geo["featureCount"] == 2
        and r_kml is not None and r_kml["featureCount"] == 3,
        "Custom feeds, uploaded file features, visibility, opacity, and interval persist across page reload",
        f"fac=({r_fac and r_fac['visible']},{r_fac and r_fac['opacity']},{r_fac and r_fac['interval']}), geo={r_geo and r_geo['featureCount']}, kml={r_kml and r_kml['featureCount']}"
    )

    record(not errs, "Zero console or page errors during GIS Dynamic Feeds workflow", "; ".join(errs[:3]))
    ctx.close()


def run_shift_log_tests(browser, base_url, shots_dir):
    # First verify non-reviewer EAC role: View button present alongside 🔒 Locked AND alongside CP Chief / SU Only
    errs = []
    ctx_eac, page_eac = new_authed_context(browser, role="eac", vw=1440, vh=900, block_google=True, errs=errs, stub_print=True)
    open_console(page_eac, base_url)
    page_eac.evaluate("() => { const s = document.getElementById('role-switcher'); if (s) { s.value = 'eac'; s.dispatchEvent(new Event('change', { bubbles: true })); } }")
    page_eac.wait_for_timeout(300)
    page_eac.click('button[data-view="events"]')
    page_eac.wait_for_selector("[data-shift-view='SH-261222-C']", timeout=10000)
    eac_unrev_txt = page_eac.locator("tr", has=page_eac.locator("[data-shift-view='SH-261223-A']")).inner_text()
    record(
        page_eac.locator("[data-shift-view='SH-261222-C']").is_visible()
        and page_eac.locator("[data-shift-view='SH-261223-A']").is_visible()
        and "CP Chief / SU Only" in eac_unrev_txt
        and page_eac.locator("[data-shift-rev='SH-261223-A']").count() == 0,
        "Non-reviewer EAC role sees read-only View button on both locked and CP Chief/SU Only shift rows"
    )
    record(not errs, "Zero console/page errors in EAC shift log check", "; ".join(errs[:2]))
    ctx_eac.close()

    # Check BOTH modals at 1366x768 and 1440x900 for ZERO clipped rows (every row fully inside table wrapper)
    for vw, vh in ((1366, 768), (1440, 900)):
        errs_vp = []
        ctx_vp, page_vp = new_authed_context(browser, role="cpc", vw=vw, vh=vh, block_google=True, errs=errs_vp, stub_print=True)
        open_console(page_vp, base_url)
        page_vp.click('button[data-view="events"]')
        page_vp.wait_for_selector("[data-shift-view='SH-261222-C']", timeout=10000)

        # Shift Log View modal (7 entries)
        page_vp.click("[data-shift-view='SH-261222-C']")
        page_vp.wait_for_selector("[data-shift-view-modal='SH-261222-C']", timeout=5000)
        page_vp.wait_for_timeout(150)
        vm = measure_shift_log_table_visibility(page_vp)
        record(
            bool(vm) and vm["rowCount"] >= 7 and (vm["allInside"] or vm["cueVisible"]) and vm["allInside"] and not vm["clippedMidRow"],
            f"Shift Log View modal at {vw}x{vh} displays all {vm and vm['rowCount']} rows fully inside table wrapper without clipping",
            f"firstTop={vm['firstTop']}>={vm['wrapTop']}, lastBottom={vm['lastBottom']}<={vm['wrapBottom']}, scrollH={vm['scrollHeight']}/clientH={vm['clientHeight']}"
        )
        page_vp.click("#modal-generic [data-close-modal='modal-generic']")
        page_vp.wait_for_timeout(150)

        # Review / Initial Shift Log modal (6 entries)
        page_vp.click("[data-shift-rev='SH-261223-A']")
        page_vp.wait_for_selector("#sh-rev-log-wrap [data-shift-log-table='1']", timeout=5000)
        page_vp.wait_for_timeout(150)
        rm = measure_shift_log_table_visibility(page_vp)
        record(
            bool(rm)
            and rm["rowCount"] >= 6
            and (rm["allInside"] or rm["cueVisible"])
            and rm["allInside"]
            and not rm["clippedMidRow"]
            and rm["remBottom"] is not None and rm["remBottom"] <= vh
            and rm["confBottom"] is not None and rm["confBottom"] <= vh,
            f"Review / Initial Shift Log modal at {vw}x{vh} displays all {rm and rm['rowCount']} rows cleanly with Optional Remark & Confirm button visible",
            f"firstTop={rm['firstTop']}>={rm['wrapTop']}, lastBottom={rm['lastBottom']}<={rm['wrapBottom']}, remBottom={rm['remBottom']}/{vh}, confBottom={rm['confBottom']}/{vh}"
        )
        ctx_vp.close()

    # Now test full View (locked + unlocked), CSV export, Print trigger, cosmetic/placeholder checks, and CP Chief Review / Initial Log at 1440x900
    errs2 = []
    ctx, page = new_authed_context(browser, role="cpc", vw=1440, vh=900, block_google=True, errs=errs2, stub_print=True)
    open_console(page, base_url)
    page.click('button[data-view="events"]')
    page.wait_for_selector("[data-shift-view='SH-261222-C']", timeout=10000)

    # Verify View button appears beside 🔒 Locked AND beside Review / Initial Log
    locked_row = page.locator("tr", has=page.locator("[data-shift-view='SH-261222-C']"))
    unlocked_row = page.locator("tr", has=page.locator("[data-shift-view='SH-261223-A']"))
    record("🔒 Locked" in locked_row.inner_text() and locked_row.locator("[data-shift-view='SH-261222-C']").is_visible(),
           "Locked shift row (22 Dec 2026 Swing Shift C) displays View button right beside 🔒 Locked")
    record(unlocked_row.locator("[data-shift-rev='SH-261223-A']").is_visible() and unlocked_row.locator("[data-shift-view='SH-261223-A']").is_visible(),
           "Unlocked shift row (23 Dec 2026 Day Shift A) displays View button alongside Review / Initial Log")

    # Click View on 🔒 Locked row (22 Dec 2026 Swing Shift C)
    page.click("[data-shift-view='SH-261222-C']")
    page.wait_for_selector("[data-shift-view-modal='SH-261222-C']", timeout=5000)
    page.wait_for_timeout(150)
    modal_body = page.locator("#generic-modal-body")
    modal_txt = modal_body.inner_text()
    meta_ok = (
        "22 Dec 2026 Swing Shift C" in modal_txt
        and "TSgt A. Morgan + SSgt K. Brooks" in modal_txt
        and "MSgt R. Alvarez" in modal_txt
        and "23 Dec 2026 0715Z" in modal_txt
        and "Verified AF Form 4377 entries & CAP logs." in modal_txt
        and "Shift Changeover Completed" in modal_txt
    )
    record(meta_ok, "Locked Shift Log View modal displays full shift metadata, reviewer, timestamp, and remark")

    # Verify >= 5 chronological Zulu entries ordered oldest-first
    zulus = page.eval_on_selector_all(
        "#generic-modal-body [data-shift-entry-zulu]",
        "els => els.map(e => e.getAttribute('data-shift-entry-zulu'))"
    )
    ts_list = [parse_zulu_dtg(z) for z in zulus]
    ordered = len(ts_list) >= 5 and all(t is not None for t in ts_list) and ts_list == sorted(ts_list)
    record(ordered, "Locked Shift Log View renders >= 5 chronological Zulu entries in oldest-first order",
           f"{len(zulus)} entries: {zulus[0] if zulus else ''} .. {zulus[-1] if zulus else ''}")

    # Verify strictly read-only (no inputs, textareas, amend, or confirm buttons inside View modal)
    edit_ctrls = page.locator("#modal-generic input, #modal-generic textarea, #btn-sh-rev-confirm, #modal-generic [data-ev-amend]").count()
    record(edit_ctrls == 0, "Locked Shift Log View modal is strictly read-only (0 edit/amend/confirm controls)")

    # Capture Screenshot 2: Read-only Shift Log View modal opened from 🔒 Locked row
    if shots_dir:
        shots_dir.mkdir(parents=True, exist_ok=True)
        clear_toasts(page)
        page.mouse.move(1430, 5)
        page.screenshot(path=str(shots_dir / "02_locked_shift_log_view_modal.png"))
        record((shots_dir / "02_locked_shift_log_view_modal.png").exists(), "Captured screenshot 02_locked_shift_log_view_modal.png")

    # Verify real Export CSV download
    with page.expect_download(timeout=8000) as dl_info:
        page.click("#btn-shift-view-csv")
    dl = dl_info.value
    csv_text = Path(dl.path()).read_text(encoding="utf-8")
    parsed_rows = list(csv.DictReader(io.StringIO(csv_text)))
    record(
        dl.suggested_filename == "PingAlert-ShiftLog-SH-261222-C.csv"
        and len(parsed_rows) == len(zulus) >= 5
        and "Shift_ID" in parsed_rows[0]
        and "Zulu_DTG" in parsed_rows[0]
        and parsed_rows[0]["Shift_ID"] == "SH-261222-C"
        and "MSgt R. Alvarez" in parsed_rows[0]["Reviewed_By"],
        "Export CSV produces real parseable RFC-4180 CSV with full shift metadata & entries",
        f"{dl.suggested_filename} ({len(parsed_rows)} rows)"
    )

    # Verify real Print / Save PDF trigger
    before_print = page.evaluate("() => window.__printCalls")
    page.click("#btn-shift-view-print")
    page.wait_for_timeout(250)
    after_print = page.evaluate("() => window.__printCalls")
    print_html = page.locator("#shift-log-print-root").inner_text()
    record(
        after_print == before_print + 1 and "22 Dec 2026 Swing Shift C" in print_html and "AF Form 4377" in print_html,
        "Print / Save PDF triggers real window.print() with complete printable shift log sheet",
        f"printCalls={after_print}"
    )

    # Close View modal
    page.click("#modal-generic [data-close-modal='modal-generic']")
    page.wait_for_timeout(200)

    # Open Review / Initial Log on unreviewed shift (23 Dec 2026 Day Shift A)
    page.click("[data-shift-rev='SH-261223-A']")
    page.wait_for_selector("#sh-rev-log-wrap [data-shift-log-table='1']", timeout=5000)
    page.wait_for_timeout(150)

    # Verify spelling ("Inspect Complete Log Before Initialing") and empty Optional Remark with muted placeholder styling
    rev_sub = page.locator("#generic-modal-sub").inner_text()
    rem_info = page.evaluate("""() => {
      const inp = document.getElementById('sh-rev-rem');
      if (!inp) return null;
      const phStyle = getComputedStyle(inp, '::placeholder');
      return {
        value: inp.value,
        placeholder: inp.getAttribute('placeholder') || '',
        phFontStyle: phStyle.fontStyle,
        phOpacity: parseFloat(phStyle.opacity || '1')
      };
    }""")
    record(
        "Inspect Complete Log Before Initialing" in rev_sub and "Initialling" not in rev_sub
        and bool(rem_info) and rem_info["value"] == "" and len(rem_info["placeholder"]) > 10
        and (rem_info["phFontStyle"] == "italic" or rem_info["phOpacity"] < 0.85),
        "Review modal subtitle uses 'Initialing' spelling and Optional Remark is empty with styled placeholder",
        str(rem_info)
    )

    rev_zulus = page.eval_on_selector_all(
        "#sh-rev-log-wrap [data-shift-entry-zulu]",
        "els => els.map(e => e.getAttribute('data-shift-entry-zulu'))"
    )
    rev_ts = [parse_zulu_dtg(z) for z in rev_zulus]
    rev_ordered = len(rev_ts) >= 5 and all(t is not None for t in rev_ts) and rev_ts == sorted(rev_ts)
    is_wide = "wide" in (page.locator("#generic-modal-sheet").get_attribute("class") or "")
    tbl_box = page.locator("#sh-rev-log-wrap [data-shift-log-table='1']").bounding_box()
    rem_box = page.locator("#sh-rev-rem").bounding_box()
    above_ok = bool(tbl_box and rem_box and (tbl_box["y"] + tbl_box["height"]) <= rem_box["y"] + 2)
    record(
        is_wide and rev_ordered and above_ok,
        "Review / Initial Shift Log modal is wide and renders full chronological log ABOVE Optional Remark",
        f"wide={is_wide}, entries={len(rev_zulus)}, tableBottom={tbl_box['y']+tbl_box['height']:.1f} <= remarkTop={rem_box['y']:.1f}"
    )

    # Capture Screenshot 3: Review / Initial Shift Log modal showing full chronological shift log above Optional Remark
    if shots_dir:
        clear_toasts(page)
        # Blur auto-focused input so placeholder & clean form layout render naturally in screenshot
        page.evaluate("() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }")
        page.mouse.move(1430, 5)
        page.screenshot(path=str(shots_dir / "03_review_initial_shift_log_full_entries.png"))
        record((shots_dir / "03_review_initial_shift_log_full_entries.png").exists(), "Captured screenshot 03_review_initial_shift_log_full_entries.png")

    # Enter remark, click Confirm Reviewed / Initialed, verify row becomes 🔒 Locked + View, and View shows remark + reviewer
    test_remark = "Inspected all Day Shift A Zulu entries, CAP gateway & Giant Voice checks — certified."
    page.fill("#sh-rev-rem", test_remark)
    page.click("#btn-sh-rev-confirm")
    page.wait_for_timeout(400)

    post_row = page.locator("tr", has=page.locator("[data-shift-view='SH-261223-A']"))
    post_txt = post_row.inner_text()
    record(
        "🔒 Locked" in post_txt
        and post_row.locator("[data-shift-view='SH-261223-A']").is_visible()
        and post_row.locator("[data-shift-rev='SH-261223-A']").count() == 0,
        "After Confirm Reviewed / Initialed, shift row becomes 🔒 Locked with View button"
    )

    # Re-open View on newly locked shift and confirm remark & reviewer appear in shift metadata card
    page.click("[data-shift-view='SH-261223-A']")
    page.wait_for_selector("[data-shift-view-modal='SH-261223-A']", timeout=5000)
    post_meta_txt = page.locator("#shift-view-meta").inner_text()
    record(
        test_remark in post_meta_txt and ("SMSgt T. Mercer" in post_meta_txt or "MSgt R. Alvarez" in post_meta_txt),
        "Newly locked Shift Log View displays saved reviewer and remark",
        post_meta_txt.replace("\n", " ")[:140]
    )

    record(not errs2, "Zero console or page errors during Shift Log View & Review workflow", "; ".join(errs2[:3]))
    ctx.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="", help="Live target base URL (omit to serve local site/)")
    ap.add_argument("--shots", default="", help="Directory to save 3 Daylight Light verification screenshots")
    args = ap.parse_args()

    srv = None
    is_local = not bool(args.base_url.strip())
    if is_local:
        srv, base_url = serve_local()
    else:
        base_url = args.base_url.strip().rstrip("/")

    shots_dir = Path(args.shots) if args.shots else None

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            guard("GIS Dynamic Feeds", lambda: run_gis_feed_tests(browser, base_url, is_local, shots_dir))
            guard("Shift Log View & Review", lambda: run_shift_log_tests(browser, base_url, shots_dir))
            browser.close()
    finally:
        if srv is not None:
            srv.shutdown()

    ok = sum(1 for r in results if r[0])
    print(f"\nRESULT: {ok}/{len(results)} passed", flush=True)
    for r in results:
        if not r[0]:
            print("  FAIL:", r[1], "-", r[2], flush=True)
    sys.exit(0 if ok == len(results) else 1)


if __name__ == "__main__":
    main()
