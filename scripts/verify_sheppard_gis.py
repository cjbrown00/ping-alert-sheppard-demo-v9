#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""Playwright QC for the GIS & Geofences workbench: real mouse drags on the live Google basemap,
additive zones, surveyed geometry, layers, readouts, alert hand-off, exports, layout and themes."""

import argparse
import functools
import http.server
import json
import math
import re
import socketserver
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
results = []


def record(ok, label, detail=""):
    results.append((bool(ok), label, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {label}" + (f" - {detail}" if detail != "" else ""), flush=True)


def guard(label, fn):
    """Run one check group; an exception is a failure, never a skip."""
    try:
        fn()
    except Exception as e:  # noqa: BLE001
        record(False, f"{label}: raised", str(e).split("\n")[0][:220])


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        return


def serve():
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(SITE)))
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f"http://127.0.0.1:{s.server_address[1]}"


LIVE = False  # --live uses the Google basemap (counts against the key's daily map loads); default is the backup tile imagery


def open_gis(browser, base, vw=1366, vh=768, theme="light", style=None, errs=None):
    style = style or "satellite"
    ctx = browser.new_context(viewport={"width": vw, "height": vh}, accept_downloads=True)
    ctx.add_init_script("""
        sessionStorage.setItem('sheppard_eval_auth','1'); sessionStorage.setItem('sheppard_eval_code','LeMay');
        sessionStorage.setItem('sheppard_eval_role','eac'); sessionStorage.setItem('sheppard_eval_autostart_tour','0');""")
    if not LIVE:
        ctx.route("**/*", lambda r: r.abort() if "maps.googleapis" in r.request.url or "maps.gstatic" in r.request.url else r.continue_())
    page = ctx.new_page()
    if errs is not None:
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error"
                and "/api/alerts" not in (m.location or {}).get("url", "") and "maps.googleapis" not in (m.location or {}).get("url", "") else None)
    page.goto(base + "/console.html", wait_until="domcontentloaded")
    page.wait_for_selector("#view-home", timeout=10000)
    if theme == "dark":
        page.evaluate("() => { document.documentElement.setAttribute('data-theme','dark'); try { state.theme='dark'; } catch(e){} }")
    page.click('button[data-view="gis"]')
    page.wait_for_selector("[data-gis-tool=ring]", timeout=10000)
    if style:
        page.click(f"[data-gis-style={style}]")
    page.wait_for_timeout(3500 if LIVE else 2200)
    return ctx, page


def saved(page):
    """Persisted app state, as a reload would read it."""
    return json.loads(page.evaluate("() => localStorage.getItem('ping-alert-v10-state-v2') || '{}'"))


def st(page):
    return page.evaluate("() => window.__getGisOverlayState()")


def px(page, lat, lng):
    p = page.evaluate("([a,b]) => window.__gisLatLngToPage(a,b)", [lat, lng])
    return p["x"], p["y"]


def drag(page, a, b, steps=12, mid=None):
    page.mouse.move(*a)
    page.wait_for_timeout(80)
    page.mouse.down()
    for i in range(1, steps + 1):
        page.mouse.move(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps)
        page.wait_for_timeout(16)
    out = mid() if mid else None
    page.mouse.up()
    page.wait_for_timeout(300)
    return out


def dist(a, b):
    k = math.pi / 180
    h = math.sin((b["lat"] - a["lat"]) * k / 2) ** 2 + math.cos(a["lat"] * k) * math.cos(b["lat"] * k) * math.sin((b["lng"] - a["lng"]) * k / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(h))


def east(c, m):
    return c["lat"], c["lng"] + m / (111320 * math.cos(math.radians(c["lat"])))


def active(s):
    return next((z for z in s["zones"] if z["id"] == s["activeZoneId"]), None)


def inside(pt, poly):
    x, y, r = pt["lng"], pt["lat"], False
    for i in range(len(poly)):
        a, b = poly[i], poly[i - 1]
        if (a["lat"] > y) != (b["lat"] > y) and x < (b["lng"] - a["lng"]) * (y - a["lat"]) / (b["lat"] - a["lat"]) + a["lng"]:
            r = not r
    return r


def num(t):
    m = re.search(r"[\d,]+(?:\.\d+)?", t or "")
    return float(m.group().replace(",", "")) if m else None


def clear(page):
    if st(page)["zones"]:
        page.click("#gis-btn-clear")
        page.wait_for_timeout(200)


def mapbox(page, dx, dy):
    s = st(page)["mapCenter"]
    x, y = px(page, s["lat"], s["lng"])
    return x + dx, y + dy


def ring_tests(page, tag):
    clear(page)
    page.click("[data-gis-preset=bldg420]")
    page.wait_for_timeout(600)
    clear(page)
    page.click("[data-gis-tool=ring]")
    tgt = mapbox(page, -40, 30)
    page.mouse.click(*tgt)
    page.wait_for_timeout(400)
    s = st(page)
    z = active(s)
    record(len(s["zones"]) == 1 and z and z["kind"] == "ring", f"{tag} ring tool: one click places one ring")
    x, y = px(page, z["center"]["lat"], z["center"]["lng"])
    record(math.hypot(x - tgt[0], y - tgt[1]) < 4, f"{tag} ring is centred where the operator clicked", f"{math.hypot(x-tgt[0], y-tgt[1]):.1f}px off")
    page.click("[data-gis-radius='500']")
    page.wait_for_timeout(300)
    z2 = active(st(page))
    record(z2["radiusM"] == 500 and dist(z["center"], z2["center"]) < 1, f"{tag} 500 m preset keeps the ring's centre")
    # drag centre pin
    cam = st(page)["mapCenter"]
    c = px(page, z2["center"]["lat"], z2["center"]["lng"])
    to = (c[0] + 90, c[1] - 60)
    drag(page, c, to)
    z3 = active(st(page))
    p3 = px(page, z3["center"]["lat"], z3["center"]["lng"])
    record(math.hypot(p3[0] - to[0], p3[1] - to[1]) < 6, f"{tag} dragging the centre pin moves the ring", f"{math.hypot(p3[0]-to[0], p3[1]-to[1]):.1f}px off")
    record(abs(z3["radiusM"] - 500) < 1, f"{tag} moving the ring keeps its radius")
    record(dist(cam, st(page)["mapCenter"]) < 5, f"{tag} moving the ring does not pan the map")
    # drag body
    e = px(page, *east(z3["center"], 250))
    b0 = (e[0], e[1] + 14)
    drag(page, b0, (b0[0] - 70, b0[1] + 40))
    z4 = active(st(page))
    p4 = px(page, z4["center"]["lat"], z4["center"]["lng"])
    record(math.hypot(p4[0] - (p3[0] - 70), p4[1] - (p3[1] + 40)) < 8, f"{tag} dragging the ring body moves the ring")
    # edge resize, readout + slider live mid-drag
    before = (page.input_value("#gis-rad-slider"), page.inner_text("#gis-stat-area"))
    e = px(page, *east(z4["center"], z4["radiusM"]))
    c = px(page, z4["center"]["lat"], z4["center"]["lng"])
    grow = (e[0] - c[0])
    live = drag(page, e, (e[0] + grow, e[1]), mid=lambda: (page.input_value("#gis-rad-slider"), page.inner_text("#gis-stat-area"), page.input_value("#gis-rad-val")))
    z5 = active(st(page))
    record(abs(z5["radiusM"] - 1000) < 40, f"{tag} dragging the edge handle resizes the ring", f"500 m to {z5['radiusM']:.0f} m")
    record(dist(z4["center"], z5["center"]) < 1, f"{tag} resizing keeps the centre")
    record(live[0] != before[0] and live[1] != before[1], f"{tag} slider and area update during the drag", f"{before[1]} to {live[1]}")
    exp = math.pi * (z5["radiusM"] / 1000) ** 2
    record(abs(st(page)["stats"]["areaKm2"] - exp) / exp < 0.02, f"{tag} ring area is correct", f"{st(page)['stats']['areaKm2']:.3f} vs {exp:.3f} km2")
    # slider / input / units
    page.locator("#gis-rad-slider").focus()
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowRight")
    r1 = active(st(page))["radiusM"]
    record(r1 > z5["radiusM"], f"{tag} radius slider changes the ring from the keyboard")
    page.fill("#gis-rad-val", "1609.344")
    page.press("#gis-rad-val", "Enter")
    page.wait_for_timeout(200)
    page.select_option("#gis-rad-unit", "mi")
    page.wait_for_timeout(200)
    v = float(page.input_value("#gis-rad-val"))
    record(abs(v - 1) < 0.01 and abs(active(st(page))["radiusM"] - 1609.344) < 2, f"{tag} changing unit converts the number, not the ring", f"{v} mi")
    page.select_option("#gis-rad-unit", "km")
    page.wait_for_timeout(200)
    record(abs(float(page.input_value("#gis-rad-val")) - 1.609) < 0.01, f"{tag} km unit shows 1.61")
    page.select_option("#gis-rad-unit", "m")
    for bad in ("", "-5", "0"):
        page.fill("#gis-rad-val", bad)
        page.press("#gis-rad-val", "Enter")
    page.wait_for_timeout(200)
    r = active(st(page))["radiusM"]
    record(isinstance(r, (int, float)) and 50 <= r <= 200000, f"{tag} blank, negative and zero radius are refused", str(r))


def multi_tests(page):
    clear(page)
    s0 = st(page)
    record(len(s0["zones"]) == 0 and s0["selectionOverlayCount"] == 0, "Clear all removes every zone and overlay")
    for k in ("flightline", "bldg420", "northgate"):
        page.click(f"[data-gis-preset={k}]")
        page.wait_for_timeout(250)
    s = st(page)
    record(sorted(z.get("presetKey") or "" for z in s["zones"]) == ["bldg420", "flightline", "northgate"], "Three presets are selected together")
    record(all(page.get_attribute(f"[data-gis-preset={k}]", "aria-pressed") == "true" for k in ("flightline", "bldg420", "northgate")), "All three preset buttons show as on")
    record(page.locator("[data-gis-zone-chip]").count() == 3, "One chip per zone")
    page.click("[data-gis-preset=bldg420]")
    page.wait_for_timeout(250)
    s = st(page)
    record(sorted(z["presetKey"] for z in s["zones"]) == ["flightline", "northgate"] and page.get_attribute("[data-gis-preset=bldg420]", "aria-pressed") == "false", "Clicking an active preset turns only that one off")
    zid = next(z["id"] for z in s["zones"] if z["presetKey"] == "northgate")
    page.click(f"[data-gis-zone-remove='{zid}']")
    page.wait_for_timeout(200)
    record([z["presetKey"] for z in st(page)["zones"]] == ["flightline"], "Chip remove button removes its zone")
    page.click("#gis-btn-undo")
    page.wait_for_timeout(200)
    record(len(st(page)["zones"]) == 2, "Undo restores the removed zone")
    page.click("#gis-btn-redo")
    page.wait_for_timeout(200)
    record(len(st(page)["zones"]) == 1, "Redo removes it again")
    # no double counting
    clear(page)
    page.click("[data-gis-preset=bldg420]")
    page.wait_for_timeout(200)
    one = st(page)["stats"]
    page.click("[data-gis-preset=basewide]")
    page.wait_for_timeout(200)
    two = st(page)["stats"]
    page.click("[data-gis-preset=bldg420]")
    page.wait_for_timeout(200)
    base_only = st(page)["stats"]
    record(0 < one["personnel"] < two["personnel"] and abs(two["personnel"] - base_only["personnel"]) <= 1, "Overlapping zones count people once", f"420 {one['personnel']}, base {base_only['personnel']}, both {two['personnel']}")
    record(abs(two["areaKm2"] - base_only["areaKm2"]) / base_only["areaKm2"] < 0.02, "Overlapping zones count area once", f"{two['areaKm2']:.2f} vs {base_only['areaKm2']:.2f} km2")
    record(num(page.inner_text("#gis-stat-personnel")) == base_only["personnel"], "Personnel figure on screen matches the calculation")
    record(num(page.inner_text("#gis-stat-zones")) == 1, "Zone count on screen is right")
    a = page.inner_text("#gis-stat-area")
    nums = [float(n.replace(",", "")) for n in re.findall(r"[\d,]+\.\d+", a)]
    record(len(nums) >= 2 and abs(nums[0] * 0.386102 - nums[1]) < 0.02, "Area shows matching km2 and mi2", a.replace("\n", " "))
    # moving a preset
    clear(page)
    page.click("[data-gis-preset=maingate]")
    page.wait_for_timeout(800)
    z = active(st(page))
    c = px(page, z["center"]["lat"], z["center"]["lng"])
    drag(page, c, (c[0] + 60, c[1] + 20))
    z2 = active(st(page))
    record(not z2.get("presetKey") and "adjusted" in z2["name"] and page.get_attribute("[data-gis-preset=maingate]", "aria-pressed") == "false", "A moved preset becomes an adjusted custom ring", z2["name"])


def shape_tests(page, tag):
    clear(page)
    page.click("[data-gis-tool=polygon]")
    pts = [mapbox(page, *d) for d in ((-110, -70), (60, -80), (90, 60), (-60, 80))]
    for p in pts:
        page.mouse.click(*p)
        page.wait_for_timeout(330)
    page.click("#gis-btn-finish")
    page.wait_for_timeout(300)
    s = st(page)
    z = active(s)
    record(z and z["kind"] == "polygon" and len(z["path"]) == 4, f"{tag} polygon: four clicks and Finish make a four-corner zone", str(z and len(z.get("path") or [])))
    v = px(page, z["path"][0]["lat"], z["path"][0]["lng"])
    a0 = page.inner_text("#gis-stat-area")
    live = drag(page, v, (v[0] - 40, v[1] - 20), mid=lambda: page.inner_text("#gis-stat-area"))
    z2 = active(st(page))
    n = px(page, z2["path"][0]["lat"], z2["path"][0]["lng"])
    record(math.hypot(n[0] - v[0] + 40, n[1] - v[1] + 20) < 6 and len(z2["path"]) == 4, f"{tag} vertex handle drags the corner")
    record(live != a0, f"{tag} area updates while a corner is dragged")
    q, w = z2["path"][1], z2["path"][2]
    m = px(page, (q["lat"] + w["lat"]) / 2, (q["lng"] + w["lng"]) / 2)
    drag(page, m, (m[0] + 35, m[1]))
    record(len(active(st(page))["path"]) == 5, f"{tag} dragging a midpoint adds a corner")
    # keyboard finish, backspace, escape
    page.click("[data-gis-tool=polygon]")
    for d in ((-40, -30), (0, 50), (50, -10), (70, 40)):
        page.mouse.click(*mapbox(page, *d))
        page.wait_for_timeout(330)
    page.keyboard.press("Backspace")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    s = st(page)
    record(len(s["zones"]) == 2 and len(active(s)["path"]) == 3, f"{tag} Backspace drops the last corner, Enter finishes, zones add up")
    page.click("[data-gis-tool=polygon]")
    page.mouse.click(*mapbox(page, 20, 20))
    page.wait_for_timeout(330)
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)
    record(len(st(page)["zones"]) == 2, f"{tag} Esc cancels an unfinished polygon")
    # rectangle
    clear(page)
    page.click("[data-gis-tool=rect]")
    cam = st(page)["mapCenter"]
    a, b = mapbox(page, -80, -60), mapbox(page, 70, 60)
    drag(page, a, b)
    z = active(st(page))
    ok = bool(z) and z["kind"] == "rect" and len(z["path"]) == 4
    record(ok, f"{tag} rectangle: press and drag draws it")
    xs = [px(page, p["lat"], p["lng"]) for p in z["path"]]
    record(abs(min(x for x, _ in xs) - a[0]) < 5 and abs(max(y for _, y in xs) - b[1]) < 5, f"{tag} rectangle matches the drag")
    record(dist(cam, st(page)["mapCenter"]) < 5, f"{tag} drawing a rectangle does not pan the map")
    c = max(xs, key=lambda q: q[0] + q[1])
    drag(page, c, (c[0] + 40, c[1] + 25))
    xs2 = [px(page, p["lat"], p["lng"]) for p in active(st(page))["path"]]
    record(abs(max(x for x, _ in xs2) - c[0] - 40) < 6 and len({round(x) for x, _ in xs2}) == 2, f"{tag} corner handle resizes and it stays a rectangle")


def geometry_tests(page):
    src = (SITE / "console.html").read_text(encoding="utf-8")
    lit = re.search(r"const GIS_GEO = (\{.*?\n\s*\});", src, re.S).group(1)
    g = page.evaluate("s => (new Function('return ' + s))()", lit)
    record(len(g["basewide"]) == 48 and len(g["flightline"]) == 19 and len(g["buildings"]) == 211, "Surveyed geometry is embedded complete")
    civ = g["civilAirport"]
    for k, gt in g["gates"].items():
        record(not inside(gt, civ), f"{gt['name']} is not on the civilian airport")
    record(not any(inside(p, civ) for p in g["flightline"]), "Flightline zone does not touch the civilian airport")
    record(all(inside(g["sites"][k], g["basewide"]) for k in g["sites"]), "Every facility point is inside the base boundary")
    truth = {"northgate": (33.982440, -98.515440), "maingate": (33.963870, -98.512290), "clinicgate": (33.978470, -98.518280)}
    clear(page)
    for k, (la, lo) in truth.items():
        page.click(f"[data-gis-preset={k}]")
        page.wait_for_timeout(200)
        z = next(z for z in st(page)["zones"] if z.get("presetKey") == k)
        record(dist(z["center"], {"lat": la, "lng": lo}) < 2, f"{k} preset is centred on the surveyed gate")
    clear(page)
    for k in ("basewide", "flightline", "dorms", "medical", "ring20", "ring100", "nwscap"):
        page.click(f"[data-gis-preset={k}]")
        page.wait_for_timeout(300)
        s = st(page)
        record(any(z.get("presetKey") == k for z in s["zones"]) and s["selectionOverlayCount"] > 0, f"Preset {k} draws on the map")
    clear(page)


def layer_tests(page):
    keys = page.eval_on_selector_all("[data-gis-layer]", "e => e.map(x => x.getAttribute('data-gis-layer'))")
    record(len(keys) >= 11, "Layer list is complete", str(len(keys)))
    dead = []
    for k in keys:
        a = st(page)["layerOverlayCounts"].get(k, 0)
        page.eval_on_selector(f"[data-gis-layer='{k}']", "e => e.click()")
        page.wait_for_timeout(200)
        b = st(page)["layerOverlayCounts"].get(k, 0)
        page.eval_on_selector(f"[data-gis-layer='{k}']", "e => e.click()")
        page.wait_for_timeout(200)
        c = st(page)["layerOverlayCounts"].get(k, 0)
        if not ((a == 0) != (b == 0) and c == a):
            dead.append((k, a, b, c))
    record(not dead, "Every layer switch adds and removes real map overlays", str(dead) if dead else f"{len(keys)} layers")


def camera_tests(page):
    clear(page)
    page.click("[data-gis-preset=bldg420]")
    page.wait_for_timeout(500)
    z0 = st(page)
    page.click("#gis-btn-zoom-in"); page.wait_for_timeout(700)
    z1 = st(page)
    record(z1["mapZoom"] > z0["mapZoom"], "Zoom in works")
    page.click("#gis-btn-zoom-out"); page.wait_for_timeout(700)
    record(st(page)["mapZoom"] < z1["mapZoom"], "Zoom out works")
    for style in ("roadmap", "hybrid", "satellite"):
        a = st(page)
        page.click(f"[data-gis-style={style}]"); page.wait_for_timeout(1200)
        b = st(page)
        record(b["mapTypeId"] == style and dist(a["mapCenter"], b["mapCenter"]) < 5 and a["mapZoom"] == b["mapZoom"] and a["zones"] == b["zones"], f"Basemap {style} keeps view and zones")
    page.click("[data-gis-preset=ring20]"); page.wait_for_timeout(900)
    page.click("#gis-btn-recenter"); page.wait_for_timeout(900)
    s = st(page)
    record(dist(s["mapCenter"], {"lat": 33.9868, "lng": -98.4980}) < 2500 and len(s["zones"]) == 2, "Recenter moves only the camera")
    page.click("#gis-btn-fit"); page.wait_for_timeout(900)
    record(st(page)["mapZoom"] < s["mapZoom"], "Fit zones frames the largest zone")
    clear(page)


def keyboard_tests(page):
    clear(page)
    page.click("[data-gis-preset=bldg420]"); page.wait_for_timeout(500)
    for key, tool in (("p", "polygon"), ("b", "rect"), ("r", "ring"), ("v", "select")):
        page.keyboard.press(key); page.wait_for_timeout(120)
        record(st(page)["tool"] == tool, f"Shortcut {key.upper()} picks {tool}")
    c0 = active(st(page))["center"]
    page.keyboard.press("ArrowRight"); page.wait_for_timeout(200)
    record(active(st(page))["center"]["lng"] > c0["lng"], "Arrow key nudges the active zone")
    page.keyboard.press("Control+z"); page.wait_for_timeout(200)
    record(abs(active(st(page))["center"]["lng"] - c0["lng"]) < 1e-7, "Ctrl+Z undoes the nudge")
    page.keyboard.press("Delete"); page.wait_for_timeout(200)
    record(len(st(page)["zones"]) == 0, "Delete removes the active zone")
    page.keyboard.press("Control+z"); page.wait_for_timeout(200)
    record(len(st(page)["zones"]) == 1, "Ctrl+Z brings it back")
    page.focus("#gis-rad-val"); page.keyboard.press("p"); page.keyboard.press("Delete"); page.wait_for_timeout(150)
    s = st(page)
    record(s["tool"] == "select" and len(s["zones"]) == 1, "Shortcuts stay off while typing in a field")


def handoff_tests(page):
    clear(page)
    for k in ("flightline", "northgate"):
        page.click(f"[data-gis-preset={k}]"); page.wait_for_timeout(250)
    s = st(page)
    page.click("#gis-btn-send-alert"); page.wait_for_timeout(900)
    record(page.locator("#composer-geo-card [data-composer-zone]").count() == 2, "Send Alert opens New Alert with both zones listed")
    t = page.inner_text("#composer-geo-card")
    record("Flightline" in t and "North Gate" in t and f"{s['stats']['personnel']:,}" in t, "Zone names and personnel estimate carried over")
    gz = page.evaluate("() => window.__getComposerGeo().geoZones")
    record(len(gz) == 2 and any(z.get("path") and len(z["path"]) == 19 for z in gz) and any(z.get("radiusM") == 300 for z in gz), "Full coordinates and radius are in the alert data")
    page.locator("#composer-geo-card button", has_text=re.compile("edit on map", re.I)).first.click()
    page.wait_for_timeout(1200)
    record(len(st(page)["zones"]) == 2, "Edit on map returns with the same zones")
    page.click("#gis-btn-send-alert"); page.wait_for_timeout(600)
    page.locator("#composer-geo-card [data-composer-zone] button[aria-label*='emove' i]").first.click()
    page.wait_for_timeout(400)
    record(page.locator("#composer-geo-card [data-composer-zone]").count() == 1, "One zone can be removed in New Alert")
    page.locator("#composer-geo-card button", has_text=re.compile("^\\s*clear", re.I)).first.click()
    page.wait_for_timeout(400)
    record(page.locator("#composer-geo-card [data-composer-zone]").count() == 0 and page.locator("#composer-geo-card button", has_text=re.compile("choose on map", re.I)).count() == 1, "Clear leaves the empty card with Choose on map")


def dispatch_test(page):
    """Send a sample alert through the real review and launch steps (local static server only)."""
    page.click('button[data-view="gis"]'); page.wait_for_timeout(1500)
    clear(page)
    for k in ("bldg420", "northgate"):
        page.click(f"[data-gis-preset={k}]"); page.wait_for_timeout(250)
    before = (page.evaluate("() => window.__getLastAlertGeo()") or {}).get("id")
    page.click("#gis-btn-send-alert"); page.wait_for_timeout(700)
    page.fill("#comp-headline", "QC geofence test")
    page.locator("#view-composer textarea").first.fill("For Sheppard AFB. QC test. Shelter in place at Building 420 until 1500.")
    page.locator("[data-comp-ch]").first.evaluate("e => e.click()"); page.wait_for_timeout(400)
    page.eval_on_selector("#comp-stage-launch", "e => e.click()"); page.wait_for_timeout(900)
    sheet = page.locator("#btn-p2-transmit").locator("xpath=ancestor::*[contains(concat(' ',@class,' '),' modal-sheet ')][1]").inner_text()
    record("Wing HQ (Bldg 400) Cordon" in sheet and "North Gate" in sheet and "33.9824" in sheet, "Final review lists every zone with coordinates")
    page.locator("label:visible", has_text="I verified the target audience").locator("input").check()
    page.click("#btn-p2-transmit"); page.wait_for_timeout(8000)
    if page.locator("#drawer-qrc.open").count():
        page.locator("#drawer-qrc button:visible", has_text="Done").click(); page.wait_for_timeout(500)
    a = page.evaluate("() => window.__getLastAlertGeo()")
    record(a and a["id"] != before and sorted(z.get("radiusM") for z in a["geoZones"]) == [300, 500] and a["geoSummary"]["zoneCount"] == 2, "The sent alert record holds both zones and the totals", str(a and a["id"]))


def export_tests(page):
    page.click('button[data-view="gis"]'); page.wait_for_timeout(1500)
    clear(page)
    for k in ("flightline", "maingate"):
        page.click(f"[data-gis-preset={k}]"); page.wait_for_timeout(250)
    with page.expect_download(timeout=8000) as d:
        page.eval_on_selector("#gis-btn-export-kml", "e => e.click()")
    kml = Path(d.value.path()).read_text()
    record(kml.count("<Polygon>") >= 2 and "-98.51" in kml and "Flightline" in kml, "KML export has both zones", d.value.suggested_filename)
    page.eval_on_selector("#gis-btn-save-zone", "e => e.click()"); page.wait_for_timeout(700)
    inp = page.locator(".modal input[type=text]:visible, [role=dialog] input[type=text]:visible")
    if inp.count():
        inp.first.fill("QC set")
        page.locator(".modal button:visible, [role=dialog] button:visible", has_text=re.compile("save", re.I)).last.click()
        page.wait_for_timeout(500)
    snap = saved(page)
    sets = [v for k, v in list(snap.items()) + list((snap.get("gis") or {}).items()) if re.search("fence|saved", k, re.I) and k != "savedAt"]
    record("maingate" in json.dumps(sets) and "flightline" in json.dumps(sets), "Saved set keeps both zones")
    page.reload(wait_until="domcontentloaded"); page.wait_for_timeout(1500)
    page.click('button[data-view="gis"]'); page.wait_for_timeout(2500)
    record(len(st(page)["zones"]) >= 1, "View reloads cleanly after saving")


GOOGLE_STUB = """
window.__stub = true; (function(){ const cb = new URL(document.currentScript.src).searchParams.get('callback');
  setTimeout(() => { if (window.gm_authFailure) window.gm_authFailure(); }, 50);
  if (cb) { try { cb.split('.').reduce((o,k) => o[k], window)(); } catch (e) {} } })();"""


def fallback_tests(browser, base):
    """Google limit reached (gm_authFailure), then every tile host down: the map must never be blank."""
    for name, tiles_down in (("Google daily limit reached", False), ("Google and all tile hosts down", True)):
        errs = []
        ctx = browser.new_context(viewport={"width": 1366, "height": 768})
        ctx.add_init_script("sessionStorage.setItem('sheppard_eval_auth','1');sessionStorage.setItem('sheppard_eval_code','LeMay');sessionStorage.setItem('sheppard_eval_role','eac');sessionStorage.setItem('sheppard_eval_autostart_tour','0')")
        hits = []

        def route(r):
            u = r.request.url
            if "maps.googleapis" in u or "maps.gstatic" in u:
                hits.append(u)
                return r.fulfill(status=200, content_type="text/javascript", body=GOOGLE_STUB)
            if tiles_down and re.search("arcgisonline|cartocdn|openstreetmap", u):
                return r.abort()
            return r.continue_()
        ctx.route("**/*", route)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(base + "/console.html", wait_until="domcontentloaded")
        page.wait_for_selector("#view-home", timeout=10000)
        page.wait_for_timeout(500)
        record(not hits, f"{name}: Google is not loaded before the map view is opened")
        page.click('button[data-view="gis"]')
        page.wait_for_timeout(9000)
        s = st(page)
        want = "vector" if tiles_down else "leaflet"
        record((s["engine"] == want or s["basemap"] == want) and len(s["zones"]) == 1, f"{name}: map falls back and keeps its zone", f"{s['engine']}/{s['basemap']}")
        ring_ok = s["selectionOverlayCount"] > 0
        page.click("[data-gis-preset=northgate]")
        page.wait_for_timeout(500)
        record(ring_ok and len(st(page)["zones"]) == 2 and not errs, f"{name}: zones still work", "; ".join(errs[:2]))
        n = len(hits)
        page.click('button[data-view="home"]')
        page.wait_for_timeout(300)
        page.click('button[data-view="gis"]')
        page.wait_for_timeout(1500)
        record(len(hits) == n, f"{name}: returning to the map does not retry Google")
        ctx.close()


def migration_test(browser, base):
    errs = []
    ctx, page = open_gis(browser, base, errs=errs)
    page.evaluate("""() => { const k='ping-alert-v10-state-v2'; const s=JSON.parse(localStorage.getItem(k)||'{}');
        s.gis=Object.assign({}, s.gis, {preset:'flightline', polyPts:[{lat:33.98,lng:-98.5},{lat:33.97,lng:-98.5},{lat:33.97,lng:-98.49}], customRadiusActive:true, customRadiusVal:500, customRadiusUnit:'m', cleared:false, style:'satellite', tool:'poly'});
        delete s.gis.zones; delete s.gis.activeZoneId; localStorage.setItem(k, JSON.stringify(s)); }""")
    page.evaluate("() => { window.saveState = () => {}; }")
    page.goto(base + "/console.html", wait_until="domcontentloaded"); page.wait_for_timeout(1200)
    page.click('button[data-view="gis"]'); page.wait_for_timeout(2500)
    s = st(page)
    record(isinstance(s["zones"], list) and not errs, "Old saved map state loads without errors", "; ".join(errs[:2]))
    ctx.close()


LAYOUT_JS = """() => {
  const v = document.getElementById('view-gis') || document.querySelector('[data-gis-tool=ring]').closest('section,main,div[id]');
  const de = document.documentElement, out = {hx: de.scrollWidth - innerWidth, clipped: [], small: [], tiny: [], unnamed: [], off: []};
  const scope = [...document.querySelectorAll('[data-gis-tool],[data-gis-style],[data-gis-preset],[data-gis-radius],[id^=gis-btn-],[id^=gis-stat-],[data-gis-zone-remove]')];
  for (const e of scope) { const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const id = e.id || [...e.attributes].filter(a => a.name.startsWith('data-gis')).map(a => a.name + '=' + a.value).join();
    if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline') out.clipped.push(id);
    if (e.tagName === 'BUTTON') { if (r.width < 24 || r.height < 24) out.small.push(id + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      if (!(e.getAttribute('aria-label') || e.innerText.trim())) out.unnamed.push(id); }
    const bar = e.closest('[data-gis-zone-chip]'); if (r.right > innerWidth + 1 && !bar) out.off.push(id);
  }
  const sb = document.getElementById('gis-btn-send-alert').getBoundingClientRect(); out.sendBottom = sb.bottom - innerHeight;
  const w = document.createTreeWalker(v, NodeFilter.SHOW_TEXT); let n;
  while (n = w.nextNode()) { const p = n.parentElement; if (!n.textContent.trim() || !p || p.closest('svg,script,style,.gm-style')) continue;
    if (!p.getClientRects().length) continue; const f = parseFloat(getComputedStyle(p).fontSize); if (f < 12) out.tiny.push(n.textContent.trim().slice(0, 24) + ' ' + f); }
  return out; }"""


def layout_tests(browser, base):
    for (w, h) in ((1366, 768), (1024, 768), (1920, 1080)):
        for theme in ("light", "dark"):
            ctx, page = open_gis(browser, base, w, h, theme)
            clear(page)
            for k in ("flightline", "northgate", "dorms", "medical"):
                page.click(f"[data-gis-preset={k}]"); page.wait_for_timeout(120)
            r = page.evaluate(LAYOUT_JS)
            t = f"[{w}x{h} {theme}]"
            record(r["hx"] <= 1 and not r["off"], f"{t} no sideways scroll, nothing off screen", str(r["off"][:4]) if r["off"] else "")
            record(not r["clipped"], f"{t} no clipped controls or figures", str(r["clipped"][:6]) if r["clipped"] else "")
            record(r["sendBottom"] <= 0, f"{t} Send Alert button is visible without scrolling")
            if w == 1366:
                record(not r["small"] and not r["unnamed"], f"{t} buttons are 24 px or larger and named", str((r["small"] + r["unnamed"])[:6]) if r["small"] or r["unnamed"] else "")
                record(not r["tiny"], f"{t} text is 12 px or larger", str(r["tiny"][:6]) if r["tiny"] else "")
            ctx.close()


def compliance_tests():
    src = (SITE / "console.html").read_text(encoding="utf-8")
    # tile addresses contain the provider's host name; only visible wording and other code are checked
    src = re.sub(r"https://server\.arcgisonline\.com/ArcGIS/", "", src)
    banned = ["desktop " + "alert", "at" + "hoc", "ever" + "bridge", "aler" + "tus", "on" + "solve", "single" + "wire", "informa" + "cast", "sendword" + "now", "web" + "eoc", "arc" + "gis"]
    hits = [b for b in banned if b in src.lower()] + re.findall(r"\bRegroup\b|\bRave\b", src)
    record(not hits, "No banned brand or competitor names", str(hits) if hits else "")
    tiles = src[src.index("const GIS_TILE_URLS"):][:900]
    record("cartocdn" not in tiles and any((SITE / "vendor/leaflet").glob("LICENSE*")), "No key-gated map tiles; bundled map library keeps its license")
    record("Copyright (c) 2026 Christopher Brown" in src[:900] and (ROOT / "LICENSE").exists(), "Copyright header and LICENSE are in place")
    record("T. Mercer" in src and "Break-Glass" in src, "Operator default and Break-Glass work is preserved")


def shots(browser, base, out):
    """Proof screenshots on the satellite basemap."""
    out.mkdir(parents=True, exist_ok=True)

    def snap(page, name):
        page.mouse.move(1500, 5)
        page.wait_for_timeout(3500)
        page.screenshot(path=str(out / name))
        s = st(page)
        record(s["basemap"] == "satellite" and s["tilesLoaded"] > 0, f"Screenshot {name}", f"{s['engine']}, {s['tilesLoaded']} tiles, zones: {', '.join(z['name'] for z in s['zones'])}")

    for keys, name in ((("basewide",), "proof_1_base_wide_satellite.png"), (("flightline",), "proof_2_flightline_satellite.png"),
                       (("flightline", "northgate"), "proof_3_north_gate_plus_flightline_multiselect.png")):
        ctx, page = open_gis(browser, base)
        clear(page)
        for k in keys:
            page.click(f"[data-gis-preset={k}]")
            page.wait_for_timeout(400)
        page.click("#gis-btn-fit")
        snap(page, name)
        ctx.close()
    ctx, page = open_gis(browser, base)
    clear(page)
    page.click("[data-gis-preset=bldg420]")
    page.wait_for_timeout(1200)
    clear(page)
    page.click("[data-gis-tool=ring]")
    page.mouse.click(*mapbox(page, -60, 40))
    page.wait_for_timeout(300)
    page.click("[data-gis-radius='500']")
    page.wait_for_timeout(500)
    z = active(st(page))
    c = px(page, z["center"]["lat"], z["center"]["lng"])
    drag(page, c, (c[0] + 50, c[1] - 90))
    m = active(st(page))
    e = px(page, *east(m["center"], m["radiusM"]))
    drag(page, e, (e[0] + 45, e[1]))
    f = active(st(page))
    record(dist(z["center"], f["center"]) > 50 and f["radiusM"] > 520, "Proof ring was moved and resized with the mouse", f"moved {dist(z['center'], f['center']):.0f} m, 500 m to {f['radiusM']:.0f} m")
    snap(page, "proof_4_ring_moved_resized.png")
    ctx.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", default="")
    ap.add_argument("--live", action="store_true", help="use the live Google basemap")
    ap.add_argument("--shots-only", action="store_true")
    a = ap.parse_args()
    global LIVE
    LIVE = a.live
    srv, base = serve()
    with sync_playwright() as p:
        b = p.chromium.launch()
        if not a.shots_only:
            compliance_tests()
            errs = []
            ctx, page = open_gis(b, base, errs=errs)
            tag = "[Google satellite]" if LIVE else "[backup satellite]"
            if LIVE:
                record(st(page)["mapTypeId"] == "satellite" and page.locator(".gm-style img").count() > 0, "Live Google satellite basemap loaded")
            else:
                s = st(page)
                shown = page.locator("img[src*='World_Imagery']").count()
                record(s["engine"] == "leaflet" and s["basemap"] == "satellite" and s["tilesLoaded"] > 0 and shown > 0, "Google blocked: view switches itself to real backup satellite imagery", f"{shown} tiles")
                record(page.locator(".gm-err-container:visible, .gm-err-message:visible").count() == 0, "No Google error panel on screen")
            for n, f in (("Rings", lambda: ring_tests(page, tag)), ("Zones", lambda: multi_tests(page)), ("Shapes", lambda: shape_tests(page, tag)),
                         ("Geometry", lambda: geometry_tests(page)), ("Layers", lambda: layer_tests(page)), ("Camera", lambda: camera_tests(page)),
                         ("Keyboard", lambda: keyboard_tests(page)), ("Hand-off", lambda: handoff_tests(page)), ("Dispatch", lambda: dispatch_test(page)), ("Exports", lambda: export_tests(page))):
                guard(n, f)
            record(not errs, f"No console or page errors {tag}", "; ".join(errs[:3]))
            ctx.close()
            if True:
                errs = []
                ctx, page = open_gis(b, base, style="vector", errs=errs)
                guard("Vector rings", lambda: ring_tests(page, "[offline map]"))
                guard("Vector shapes", lambda: shape_tests(page, "[offline map]"))
                record(not errs, "No console or page errors on the offline map", "; ".join(errs[:3]))
                ctx.close()
            guard("Fallback", lambda: fallback_tests(b, base))
            guard("Migration", lambda: migration_test(b, base))
            guard("Layout", lambda: layout_tests(b, base))
        if a.shots:
            guard("Screenshots", lambda: shots(b, base, Path(a.shots)))
        b.close()
    srv.shutdown()
    ok = sum(1 for r in results if r[0])
    print(f"\nRESULT: {ok}/{len(results)} passed")
    for r in results:
        if not r[0]:
            print("  FAIL:", r[1], "-", r[2])
    sys.exit(0 if ok == len(results) else 1)


if __name__ == "__main__":
    main()
