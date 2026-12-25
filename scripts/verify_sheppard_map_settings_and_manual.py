#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""
Playwright verification for the Sheppard AFB Ping Alert batch:
  1. Administration -> Map & GIS dedicated sidebar page (below Settings) + GIS & Geofences quick link
  2. Centralized GIS Feeds Manager sync with GIS & Geofences (add, toggle, persist, reload)
  3. Pre-wired Live NEXRAD Weather Radar (NOAA / IEM) WMS + default-on NWS weather alerts (2/4 active)
  4. Map settings persistence (basemap, units, default radius, coordinate format, toggles) + Reset Defaults
  5. No "Backup imagery" pill on GIS & Geofences while online
  6. Giant Voice TTS preview: real sounds/*.mp3 tone, speechSynthesis with lexicon aliases, stop, reset
  7. Command Post Controller User's Manual links, screenshots, search, theme, print, branding
  8. Zero console errors and zero page errors
"""

import argparse
import functools
import http.server
import re
import socketserver
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = REPO_ROOT / "site"
results = []


def record(ok, label, detail=""):
    results.append((bool(ok), label, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {label}" + (f" ({detail})" if detail else ""), flush=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def start_local_server():
    srv = ThreadedHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(SITE_DIR)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


IGNORED = ("Failed to load resource", "net::ERR_", "/api/", "tile.openstreetmap", "arcgisonline",
           "maps.googleapis", "maps.gstatic", "mesonet.agron.iastate.edu", "api.weather.gov")


def attach_errors(page, label, errs):
    def on_console(msg):
        if msg.type == "error" and not any(k in msg.text for k in IGNORED):
            errs.append(f"[{label} console.error] {msg.text}")

    page.on("console", on_console)
    page.on("pageerror", lambda e: errs.append(f"[{label} pageerror] {e}"))


def unlock(page, base):
    page.route("**/*maps.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=b""))
    page.route("**/*maps.gstatic.com/**", lambda r: r.abort())
    page.goto(f"{base}/", wait_until="domcontentloaded")
    page.evaluate("""() => {
      sessionStorage.setItem('sheppard_eval_auth', '1');
      sessionStorage.setItem('sheppard_eval_code', 'LeMay');
      sessionStorage.setItem('sheppard_eval_autostart_tour', '0');
    }""")
    page.goto(f"{base}/console.html", wait_until="domcontentloaded")
    page.wait_for_selector("#sidebar-nav", timeout=15000)
    page.wait_for_timeout(500)


def active_view(page):
    return page.evaluate("() => { const a = document.querySelector('.view-section.active'); return a ? a.id : null; }")


def nav(page, view):
    page.click(f'#sidebar-nav .nav-item[data-view="{view}"], #admin-subnav .nav-item[data-view="{view}"]')
    page.wait_for_timeout(500)


def compliance():
    src = (SITE_DIR / "console.html").read_text(encoding="utf-8")
    stripped = re.sub(r"https://server\.arcgisonline\.com/ArcGIS/", "", src)
    banned = ["desktop " + "alert", "at" + "hoc", "ever" + "bridge", "aler" + "tus", "on" + "solve", "single" + "wire",
              "informa" + "cast", "sendword" + "now", "web" + "eoc", "arc" + "gis"]
    hits = [b for b in banned if b in stripped.lower()] + re.findall(r"\bRegroup\b|\bRave\b", stripped)
    record(not hits, "console.html has no banned brand, competitor, or restricted feed-vendor literals", str(hits) if hits else "")
    manual = SITE_DIR / "manual" / "index.html"
    m = manual.read_text(encoding="utf-8") if manual.exists() else ""
    mhits = [b for b in banned[:8] if b in m.lower()]
    record(manual.exists() and "Copyright (c) 2026 Christopher Brown" in m[:600] and not mhits,
           "Manual exists with copyright header and no banned branding", str(mhits) if mhits else "")
    record("Copyright (c) 2026 Christopher Brown" in src[:900] and (REPO_ROOT / "LICENSE").exists(),
           "Copyright header and root LICENSE preserved")
    ext = re.findall(r'(?:src|href)="https?://[^"]+"', m)
    record(not ext, "Manual is self-contained (no external scripts/styles)", str(ext[:3]) if ext else "")


def map_gis_page_tests(browser, base, errs):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    attach_errors(page, "map-gis", errs)
    unlock(page, base)
    page.route("**/qc-verify-feed.geojson", lambda r: r.fulfill(status=200, content_type="application/geo+json", body='{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"name":"QC"},"geometry":{"type":"Point","coordinates":[-98.5084,33.9744]}}]}'))

    items = page.evaluate("() => [...document.querySelectorAll('#admin-subnav .nav-item')].map(b => [b.getAttribute('data-view'), b.textContent.trim()])")
    ok_nav = len(items) >= 2 and items[0][0] == "admin-settings" and items[1] == ["admin-map-gis", "Map & GIS"]
    record(ok_nav, "Administration sidebar has 'Map & GIS' directly below Settings", str(items[:3]))

    nav(page, "admin-map-gis")
    record(active_view(page) == "view-admin-map-gis" and page.locator("#view-admin-map-gis #map-gis-settings").count() == 1,
           "Sidebar Map & GIS opens its own dedicated admin page with the Map & GIS Settings panel")
    nav(page, "admin-settings")
    record(page.locator("#view-admin-settings #map-gis-settings").count() == 0 and page.locator("#settings-map-gis-link-card").count() == 1,
           "General Settings no longer buries the full panel and shows a one-line Map & GIS link card")
    page.click("#btn-settings-open-map-gis-page")
    page.wait_for_timeout(500)
    record(active_view(page) == "view-admin-map-gis", "Settings link card opens the dedicated Map & GIS page")

    nav(page, "gis")
    page.wait_for_timeout(2000)
    pill = page.locator("#gis-feeds-active-pill").inner_text().strip()
    record(pill.startswith("2/4"), "GIS & Geofences feeds card shows 2/4 active on first load (weather feeds default on)", pill)
    record(page.locator("#gis-backup-pill").count() == 0 and "Backup imagery" not in page.locator("#view-gis").inner_text(),
           "GIS & Geofences shows no 'Backup imagery' pill while online")
    feeds = page.evaluate("() => window.__getGisFeedState()")
    radar = next((f for f in feeds if f["id"] == "feed-nexrad-radar"), None)
    nws = next((f for f in feeds if f["id"] == "feed-nws-alerts"), None)
    record(radar is not None and radar["type"] == "wms" and radar["name"] == "Live NEXRAD Weather Radar (NOAA / IEM)"
           and "mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0r.cgi" in radar["url"] and radar["wmsLayers"] == "nexrad-n0r-900913"
           and abs(float(radar["opacity"]) - 0.55) < 0.001 and str(radar["interval"]) == "300" and radar["visible"],
           "Pre-wired Live NEXRAD Weather Radar WMS feed is configured and on by default", str(radar))
    record(nws is not None and nws["visible"], "Pre-wired NWS Weather Alerts feed is on by default", str(nws and nws["visible"]))
    ids = [f["id"] for f in feeds]
    record(ids.index("feed-nexrad-radar") == ids.index("feed-nws-alerts") + 1, "NEXRAD radar sits right beside NWS Weather Alerts", str(ids))

    page.click("#gis-btn-open-feeds-panel")
    page.wait_for_timeout(500)
    record(page.locator("[data-feed-toggle='feed-nexrad-radar']").count() == 1 and page.locator("[data-feed-toggle='feed-nexrad-radar']").is_checked(),
           "NEXRAD radar appears toggled on in the Base GIS Layers & Dynamic Feeds panel")

    link = page.locator("#btn-gis-map-settings-link")
    record(link.count() == 1 and link.is_visible() and "Map & GIS Settings" in link.inner_text(),
           "GIS & Geofences header has a visible 'Map & GIS Settings' button")
    link.click()
    page.wait_for_timeout(700)
    record(active_view(page) == "view-admin-map-gis", "GIS & Geofences 'Map & GIS Settings' button navigates to the dedicated Map & GIS page", str(active_view(page)))
    rows = page.evaluate("() => [...document.querySelectorAll('[data-mgs-feed-id]')].map(r => r.getAttribute('data-mgs-feed-id'))")
    record("feed-nexrad-radar" in rows and page.locator("[data-mgs-feed-toggle='feed-nexrad-radar']").is_checked(),
           "NEXRAD radar appears toggled on in Map & GIS Settings", str(rows))

    # Add custom feed in Map & GIS
    page.click("#mgs-add-feed")
    page.wait_for_timeout(300)
    page.select_option("#mgs-gf-type", "geojson")
    page.fill("#mgs-gf-name", "QC Verification Feed")
    page.fill("#mgs-gf-url", f"{base}/qc-verify-feed.geojson")
    page.click("#mgs-gf-submit")
    page.wait_for_timeout(1500)
    custom = page.evaluate("() => window.GisFeeds.listFeeds().find(f => f.name === 'QC Verification Feed')")
    record(custom is not None, "Custom GIS feed added from Map & GIS page", str(custom and custom["id"]))
    cid = custom["id"] if custom else ""

    nav(page, "gis")
    page.wait_for_timeout(1500)
    in_gis = page.evaluate("(id) => window.__getGisFeedState().find(f => f.id === id)", cid)
    record(in_gis is not None and in_gis["visible"], "Custom feed added in Map & GIS immediately appears enabled in GIS & Geofences", str(in_gis))
    if page.locator("#gis-feeds-panel").count() and not page.locator("#gis-feeds-panel").is_visible():
        page.click("#gis-btn-open-feeds-panel")
        page.wait_for_timeout(400)
    record(cid and page.locator(f"[data-feed-toggle='{cid}']").count() == 1, "Custom feed listed in the GIS feeds panel")

    # Toggle off in GIS panel -> reflected in Map & GIS
    if cid:
        page.locator(f"[data-feed-toggle='{cid}']").uncheck()
        page.wait_for_timeout(500)
    nav(page, "admin-map-gis")
    if cid:
        record(not page.locator(f"[data-mgs-feed-toggle='{cid}']").is_checked(), "Toggling the custom feed off in GIS & Geofences reflects in Map & GIS")
        page.locator(f"[data-mgs-feed-toggle='{cid}']").check()
        page.wait_for_timeout(800)
    nav(page, "gis")
    page.wait_for_timeout(1200)
    if cid:
        st = page.evaluate("(id) => window.__getGisFeedState().find(f => f.id === id)", cid)
        record(st is not None and st["visible"], "Toggling the custom feed on in Map & GIS reflects in GIS & Geofences", str(st and st["visible"]))

    # Toggle radar off in Map & GIS and confirm GIS panel follows
    nav(page, "admin-map-gis")
    page.locator("[data-mgs-feed-toggle='feed-nexrad-radar']").uncheck()
    page.wait_for_timeout(500)
    nav(page, "gis")
    page.wait_for_timeout(1000)
    record(not page.evaluate("() => window.__getGisFeedState().find(f => f.id === 'feed-nexrad-radar').visible"),
           "Turning NEXRAD radar off in Map & GIS turns it off in GIS & Geofences")
    nav(page, "admin-map-gis")
    page.locator("[data-mgs-feed-toggle='feed-nexrad-radar']").check()
    page.wait_for_timeout(500)

    # Map settings changes
    page.select_option("#mgs-basemap", "street")
    page.select_option("#mgs-units", "ft")
    page.fill("#mgs-default-radius", "2000")
    page.select_option("#mgs-coord-format", "dms")
    page.uncheck("#mgs-show-labels")
    page.check("#mgs-show-flightline")
    page.uncheck("#mgs-autozoom-responders")
    page.click("#mgs-save")
    page.wait_for_timeout(600)
    status = page.locator("#mgs-status").inner_text()
    record("Saved" in status, "Save Map Settings shows persisted saved status", status[:90])

    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("#sidebar-nav")
    page.wait_for_timeout(800)
    nav(page, "admin-map-gis")
    vals = page.evaluate("""() => ({
      basemap: document.getElementById('mgs-basemap').value,
      units: document.getElementById('mgs-units').value,
      radius: document.getElementById('mgs-default-radius').value,
      coord: document.getElementById('mgs-coord-format').value,
      labels: document.getElementById('mgs-show-labels').checked,
      flight: document.getElementById('mgs-show-flightline').checked,
      autozoom: document.getElementById('mgs-autozoom-responders').checked,
      custom: window.GisFeeds.listFeeds().some(f => f.name === 'QC Verification Feed'),
      radar: window.GisFeeds.listFeeds().find(f => f.id === 'feed-nexrad-radar').visible
    })""")
    record(vals["basemap"] == "street" and vals["units"] == "ft" and vals["coord"] == "dms"
           and not vals["labels"] and vals["flight"] and not vals["autozoom"],
           "Map settings persist across reload (basemap, units, coordinate format, display toggles)", str(vals))
    record(abs(float(vals["radius"]) - 2000) < 0.01, "Default ring radius 2000 ft round-trips exactly after reload", vals["radius"])
    record(vals["custom"] and vals["radar"], "Custom feed and radar state persist across reload", str(vals))

    nav(page, "gis")
    page.wait_for_timeout(1800)
    gis = page.evaluate("""() => ({
      style: (document.querySelector('#gis-basemap-bar [aria-pressed="true"]') || {}).textContent,
      unit: (document.getElementById('gis-rad-unit') || {}).value,
      coords: (document.getElementById('gis-coords-txt') || {}).textContent,
      labels: (document.querySelector('[data-gis-layer="labels"]') || {}).checked,
      flight: (document.querySelector('[data-gis-layer="flightline"]') || {}).checked
    })""")
    record(gis["unit"] == "ft" and "°" in (gis["coords"] or "") and "'" in (gis["coords"] or ""),
           "Saved units (ft) and DMS coordinate format apply to GIS & Geofences", str(gis))
    record(gis["labels"] is False and gis["flight"] is True, "Saved display toggles apply to GIS layers", str(gis))
    record((gis["style"] or "").strip() == "Map", "Saved default basemap Street applies to GIS & Geofences", str(gis["style"]))

    nav(page, "admin-map-gis")
    page.click("#mgs-reset")
    page.wait_for_timeout(600)
    rv = page.evaluate("""() => ({
      basemap: document.getElementById('mgs-basemap').value,
      coord: document.getElementById('mgs-coord-format').value,
      lat: document.getElementById('mgs-lat').value,
      lng: document.getElementById('mgs-lng').value,
      zoom: document.getElementById('mgs-zoom').value,
      labels: document.getElementById('mgs-show-labels').checked
    })""")
    record(rv["basemap"] == "satellite" and rv["coord"] == "dd" and rv["lat"] == "33.9744" and rv["lng"] == "-98.5084"
           and rv["zoom"] == "14" and rv["labels"], "Reset Defaults restores Sheppard AFB defaults", str(rv))

    # Remove custom feed so demo state stays clean
    if cid and page.locator(f"[data-mgs-feed-remove='{cid}']").count():
        page.locator(f"[data-mgs-feed-remove='{cid}']").click()
        page.wait_for_timeout(400)
    record(not page.evaluate("() => window.GisFeeds.listFeeds().some(f => f.name === 'QC Verification Feed')"),
           "Custom feed removed from Map & GIS (clean demo state)")
    ctx.close()


def voice_tests(browser, base, errs):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_init_script("""
      window.__spoken = [];
      if (window.speechSynthesis) {
        const orig = window.speechSynthesis.speak.bind(window.speechSynthesis);
        window.speechSynthesis.speak = function (u) { window.__spoken.push({ text: u.text, rate: u.rate }); return orig(u); };
        const oc = window.speechSynthesis.cancel.bind(window.speechSynthesis);
        window.__cancelCalls = 0;
        window.speechSynthesis.cancel = function () { window.__cancelCalls += 1; return oc(); };
      }
    """)
    page = ctx.new_page()
    attach_errors(page, "voice", errs)
    unlock(page, base)
    nav(page, "composer")
    page.wait_for_timeout(600)
    if page.locator("#comp-duty-body").count():
        page.fill("#comp-duty-body", "For Sheppard AFB. Tornado Warning near Bldg 400. Report status via AFPAAS.")
        page.locator("#comp-duty-body").dispatch_event("input")
        page.wait_for_timeout(500)
    record(page.locator("#comp-voice-play").count() == 1 and page.inner_text("#comp-voice-play").strip() == "▶ Preview Giant Voice",
           "Composer voice button is labeled '▶ Preview Giant Voice'")
    record(page.locator("#comp-voice-tts").count() == 1 and page.locator("#comp-voice-rate").count() == 1,
           "TTS Voice dropdown and Cadence / Speed selector are present")
    rate = page.locator("#comp-voice-rate").input_value() if page.locator("#comp-voice-rate").count() else ""
    record(rate == "0.85", "Cadence defaults to 0.85× Giant Voice PA", rate)
    spoken_line = page.locator("#comp-voice-spoken").inner_text()
    record("Building Four Hundred" in spoken_line and "Air Force Personnel Accountability" in spoken_line,
           "Spoken text line shows lexicon-resolved Giant Voice text", spoken_line[:140])

    tones = [("Standard Chime", "standard-notify.mp3"), ("Weather Alert Tone", "severe-weather.mp3"), ("Attention Signal", "severe-weather-eas-attention.mp3")]
    for label, fname in tones:
        page.select_option("#comp-voice-tone", label=label)
        page.click("#comp-voice-play")
        page.wait_for_timeout(600)
        info = page.evaluate("""() => ({ src: window.__paLastPreviewAudio ? window.__paLastPreviewAudio.src : '',
                                         paused: window.__paLastPreviewAudio ? window.__paLastPreviewAudio.paused : null,
                                         btn: document.getElementById('comp-voice-play').textContent.trim() })""")
        record(info["src"].endswith("/sounds/" + fname) and info["btn"] == "■ Stop preview",
               f"Preview Giant Voice plays real sounds/{fname} for '{label}'", str(info))
        page.wait_for_timeout(250)
        scrub = page.evaluate("() => Number(document.getElementById('comp-voice-scrub').value)")
        if label == "Standard Chime":
            record(scrub > 0, "Scrubber advances during tone playback", str(scrub))
        page.click("#comp-voice-play")
        page.wait_for_timeout(300)
        stop = page.evaluate("""() => ({ paused: window.__paLastPreviewAudio ? window.__paLastPreviewAudio.paused : null,
                                        btn: document.getElementById('comp-voice-play').textContent.trim(),
                                        scrub: Number(document.getElementById('comp-voice-scrub').value),
                                        cancels: window.__cancelCalls })""")
        record(stop["paused"] is True and stop["btn"] == "▶ Preview Giant Voice" and stop["scrub"] == 0 and stop["cancels"] >= 1,
               f"Stop preview halts the MP3 and cancels speech, resetting the button ('{label}')", str(stop))

    # Full sequence: tone -> TTS
    page.select_option("#comp-voice-tone", label="Standard Chime")
    page.evaluate("() => { window.__spoken = []; }")
    page.click("#comp-voice-play")
    try:
        page.wait_for_function("() => window.__spoken.length > 0", timeout=15000)
    except Exception:
        pass
    spoken = page.evaluate("() => window.__spoken")
    record(len(spoken) >= 1 and "Building Four Hundred" in spoken[0]["text"] and "Air Force Personnel Accountability" in spoken[0]["text"]
           and abs(float(spoken[0]["rate"]) - 0.85) < 0.01,
           "After the tone, speechSynthesis speaks the lexicon-resolved text at the selected cadence", str(spoken)[:200])
    if "Stop" in page.inner_text("#comp-voice-play"):
        page.click("#comp-voice-play")
        page.wait_for_timeout(300)
    end = page.evaluate("() => ({ btn: document.getElementById('comp-voice-play').textContent.trim(), scrub: Number(document.getElementById('comp-voice-scrub').value) })")
    record(end["btn"] == "▶ Preview Giant Voice" and end["scrub"] == 0, "Preview resets cleanly after stop/finish", str(end))
    ctx.close()


def manual_tests(browser, base, errs):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    attach_errors(page, "manual-links", errs)
    unlock(page, base)
    loc = page.locator("#btn-header-manual")
    ok = loc.count() == 1 and loc.is_visible() and loc.get_attribute("target") == "_blank" and "noopener" in (loc.get_attribute("rel") or "")
    href = loc.get_attribute("href") if loc.count() else ""
    in_header = page.locator(".topbar-right #btn-header-manual").count() == 1
    record(ok and in_header and "manual/" in (href or ""), "User's Manual link in console topbar opens manual in a new tab", f"href={href}, in_header={in_header}")
    placement = page.evaluate("""() => ({
      headerManual: document.querySelectorAll('.topbar-right #btn-header-manual').length,
      sidebarManual: document.querySelectorAll('#btn-sidebar-manual').length,
      sidebarFeedback: document.querySelectorAll('.sidebar-footer-actions #btn-sidebar-feedback').length,
      headerFeedback: document.querySelectorAll('#btn-header-feedback').length
    })""")
    record(placement["headerManual"] == 1 and placement["sidebarManual"] == 0,
           "Exactly 1 User's Manual trigger (#btn-header-manual) in the top header and 0 #btn-sidebar-manual", str(placement))
    record(placement["sidebarFeedback"] == 1 and placement["headerFeedback"] == 0,
           "Exactly 1 System Feedback trigger (#btn-sidebar-feedback) in the sidebar footer and 0 #btn-header-feedback", str(placement))
    record(page.locator("#nav-admin-feedback").count() == 1, "Administration Feedback Inbox (#nav-admin-feedback) remains")
    ctx.close()

    resp = ctx_resp = None
    import urllib.request
    try:
        with urllib.request.urlopen(f"{base}/manual/", timeout=15) as r:
            code = r.status
    except Exception as e:
        code = str(e)
    try:
        with urllib.request.urlopen(f"{base}/manual/index.html", timeout=15) as r:
            code2 = r.status
    except Exception as e:
        code2 = str(e)
    record(code == 200 and code2 == 200, "Manual /manual/ and /manual/index.html return HTTP 200", f"{code} / {code2}")

    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_init_script("window.__printCalls = 0; window.print = function () { window.__printCalls += 1; };")
    page = ctx.new_page()
    attach_errors(page, "manual", errs)
    page.goto(f"{base}/manual/index.html", wait_until="load")
    page.wait_for_timeout(800)
    page.evaluate("() => document.querySelectorAll('img').forEach(i => { i.loading = 'eager'; })")
    page.evaluate("() => window.scrollTo(0, document.body.scrollHeight)")
    page.wait_for_timeout(1500)
    imgs = page.evaluate("() => [...document.images].map(i => [i.getAttribute('src'), i.naturalWidth])")
    bad = [i for i in imgs if not i[1]]
    record(len(imgs) >= 10 and not bad, "All embedded manual screenshots load (naturalWidth > 0)", f"{len(imgs)} images, broken={bad[:4]}")
    chapters = page.evaluate("() => [...Array(10).keys()].filter(i => document.getElementById('chapter-' + (i + 1))).length")
    record(chapters == 10 and page.locator("#quick-reference").count() == 1, "Manual has Quick Reference card and 10 chapters", f"chapters={chapters}")

    before = page.evaluate("() => [...document.querySelectorAll('.manual-section')].filter(s => s.offsetParent !== null).length")
    page.fill("#manual-search", "Break-Glass")
    page.wait_for_timeout(400)
    after = page.evaluate("() => [...document.querySelectorAll('.manual-section')].filter(s => s.offsetParent !== null).map(s => s.id)")
    record(0 < len(after) < before, "Search filter narrows manual sections", f"before={before}, after={after}")
    page.fill("#manual-search", "zzqxnotfound")
    page.wait_for_timeout(300)
    none_visible = page.evaluate("() => [...document.querySelectorAll('.manual-section')].filter(s => s.offsetParent !== null).length")
    record(none_visible == 0, "Search with no matches hides all sections", str(none_visible))
    page.click("#manual-search-clear")
    page.wait_for_timeout(300)
    restored = page.evaluate("() => [...document.querySelectorAll('.manual-section')].filter(s => s.offsetParent !== null).length")
    record(restored == before, "Clear restores all manual sections", f"{restored}/{before}")

    theme0 = page.evaluate("() => document.documentElement.getAttribute('data-theme') || document.body.getAttribute('data-theme') || ''")
    page.click("#manual-theme-toggle")
    page.wait_for_timeout(300)
    theme1 = page.evaluate("() => document.documentElement.getAttribute('data-theme') || document.body.getAttribute('data-theme') || ''")
    record(theme0 != theme1, "Watch-Floor Dark / Daylight Light toggle switches theme", f"{theme0!r} -> {theme1!r}")
    page.click("#manual-theme-toggle")
    page.click("#manual-print")
    page.wait_for_timeout(200)
    record(page.evaluate("() => window.__printCalls") == 1, "Print / Save PDF button calls window.print()")
    record(page.locator("#manual-return").get_attribute("href") in ("../console.html", "/console.html", "../console.html#"),
           "Return to Console link points back to the console", str(page.locator("#manual-return").get_attribute("href")))
    body = page.inner_text("body")
    record(("desktop " + "alert") not in body.lower(), "Manual page shows no banned branding")
    ctx.close()


def main():
    ap = argparse.ArgumentParser(description="Verify Sheppard Map & GIS settings, Giant Voice preview, and Controller User's Manual")
    ap.add_argument("base_url", nargs="?", default="", help="Optional target base URL (otherwise serves site/ statically)")
    ap.add_argument("--base-url", dest="base_url_opt", default="")
    args = ap.parse_args()
    base = (args.base_url_opt or args.base_url).rstrip("/")
    srv = None
    if not base:
        srv, base = start_local_server()
    errs = []
    try:
        compliance()
        with sync_playwright() as p:
            browser = p.chromium.launch()
            map_gis_page_tests(browser, base, errs)
            voice_tests(browser, base, errs)
            manual_tests(browser, base, errs)
            browser.close()
        record(len(errs) == 0, "Zero console errors and zero page errors across run", "; ".join(errs[:5]) if errs else "clean")
    finally:
        if srv:
            srv.shutdown()
    passed = sum(1 for ok, _, _ in results if ok)
    print(f"\nRESULT: {passed}/{len(results)} passed", flush=True)
    for ok, lbl, det in results:
        if not ok:
            print(f"  FAIL: {lbl} — {det}", flush=True)
    sys.exit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    main()
