#!/usr/bin/env python3
# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, distribution,
# modification, or use of this file, via any medium, is strictly prohibited
# without the express prior written permission of Christopher Brown.

"""Generate crisp, 4x-supersampled PNG icons for the Ping Alert Sheppard AFB Mobile PWA."""

import math
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS_DIR = os.path.join(ROOT, "site", "mobile", "icons")

NAVY = (15, 23, 42, 255)      # #0F172A
NAVY_RGB = (15, 23, 42)
COBALT = (37, 99, 235, 255)   # #2563EB
WHITE = (255, 255, 255, 255)  # #FFFFFF

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def draw_annular_arc(draw, cx, cy, radius, stroke_width, start_deg, end_deg, color, steps=96):
    """Draw a smooth, round-capped circular arc using polygon ring + circular endcaps."""
    half_w = stroke_width / 2.0
    r_outer = radius + half_w
    r_inner = max(0.0, radius - half_w)

    outer_pts = []
    inner_pts = []
    for i in range(steps + 1):
        t = i / steps
        ang = math.radians(start_deg + (end_deg - start_deg) * t)
        ca, sa = math.cos(ang), math.sin(ang)
        outer_pts.append((cx + r_outer * ca, cy + r_outer * sa))
        inner_pts.append((cx + r_inner * ca, cy + r_inner * sa))

    ring = outer_pts + list(reversed(inner_pts))
    draw.polygon(ring, fill=color)

    # Round endcaps
    for deg in (start_deg, end_deg):
        ang = math.radians(deg)
        ex = cx + radius * math.cos(ang)
        ey = cy + radius * math.sin(ang)
        draw.ellipse((ex - half_w, ey - half_w, ex + half_w, ey + half_w), fill=color)


def draw_emblem(draw, canvas_size, inner_scale=1.0):
    """Draw the Ping Alert cobalt rounded square + white radar dot and arcs centered on canvas."""
    s = canvas_size / 512.0
    cx = canvas_size / 2.0
    cy = canvas_size / 2.0

    # Inner cobalt rounded square (base 424x424, rx=88 at 512px)
    inner_w = 424.0 * s * inner_scale
    inner_rx = 88.0 * s * inner_scale
    half = inner_w / 2.0
    draw.rounded_rectangle(
        (cx - half, cy - half, cx + half, cy + half),
        radius=inner_rx,
        fill=COBALT,
    )

    # White radar center dot (base r=32)
    dot_r = 32.0 * s * inner_scale
    draw.ellipse((cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r), fill=WHITE)

    # White radar arcs (base r=88 & r=150, stroke=30, angles -45..45 and 135..225)
    stroke_w = 30.0 * s * inner_scale
    for base_r in (88.0, 150.0):
        r = base_r * s * inner_scale
        draw_annular_arc(draw, cx, cy, r, stroke_w, -45.0, 45.0, WHITE)
        draw_annular_arc(draw, cx, cy, r, stroke_w, 135.0, 225.0, WHITE)


def render_standard_icon(size):
    """Standard rounded-square icon (dark navy rounded outer + cobalt inner + white radar)."""
    hi = size * 4
    img = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    outer_rx = 108.0 * (hi / 512.0)
    draw.rounded_rectangle((0, 0, hi - 1, hi - 1), radius=outer_rx, fill=NAVY)
    draw_emblem(draw, hi, inner_scale=1.0)
    return img.resize((size, size), Image.Resampling.LANCZOS)


def render_maskable_icon(size):
    """Full-bleed opaque icon with emblem safely inside central 80% safe zone."""
    hi = size * 4
    img = Image.new("RGBA", (hi, hi), NAVY)
    draw = ImageDraw.Draw(img)
    # 0.76 scale puts the 424px inner rounded square at ~322px (63% width),
    # comfortably inside the 80% circular maskable safe zone (radius 204.8px).
    draw_emblem(draw, hi, inner_scale=0.76)
    down = img.resize((size, size), Image.Resampling.LANCZOS)
    return down.convert("RGB")


def render_apple_touch_icon(size):
    """Full-bleed opaque square (no rounded outer corners; iOS applies its own mask)."""
    hi = size * 4
    img = Image.new("RGBA", (hi, hi), NAVY)
    draw = ImageDraw.Draw(img)
    draw_emblem(draw, hi, inner_scale=0.92)
    down = img.resize((size, size), Image.Resampling.LANCZOS)
    return down.convert("RGB")


def verify_png(path, expected_size, require_opaque=False):
    with open(path, "rb") as f:
        header = f.read(8)
    assert header[:4] == b"\x89PNG", f"{path}: invalid PNG magic bytes {header[:4]!r}"
    assert header == PNG_MAGIC, f"{path}: unexpected PNG header {header!r}"
    with Image.open(path) as im:
        im.load()
        assert im.format == "PNG", f"{path}: format={im.format}"
        assert im.size == (expected_size, expected_size), f"{path}: size={im.size}, expected {(expected_size, expected_size)}"
        if require_opaque:
            assert im.mode == "RGB", f"{path}: expected opaque RGB mode, got {im.mode}"
    print(f"OK {os.path.relpath(path, ROOT)} ({expected_size}x{expected_size}, opaque={require_opaque})")


def main():
    os.makedirs(ICONS_DIR, exist_ok=True)
    targets = [
        ("icon-192.png", 192, render_standard_icon, False),
        ("icon-512.png", 512, render_standard_icon, False),
        ("icon-maskable-512.png", 512, render_maskable_icon, True),
        ("apple-touch-icon-180.png", 180, render_apple_touch_icon, True),
    ]
    for fname, sz, fn, opaque in targets:
        out_path = os.path.join(ICONS_DIR, fname)
        im = fn(sz)
        im.save(out_path, format="PNG", optimize=True)
        verify_png(out_path, sz, require_opaque=opaque)


if __name__ == "__main__":
    main()
