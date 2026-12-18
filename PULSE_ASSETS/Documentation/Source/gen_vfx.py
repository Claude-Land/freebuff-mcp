"""VFX library: 5 rings, 5 halos, 5 energy outlines, 5 activation, 5 impact, 12 static effects + previews."""
from __future__ import annotations

import math
import random

from PIL import Image, ImageDraw

from common import OUT, PREVIEWS, ensure_dirs, font, hex_rgb
from preview_utils import draw_header, make_bg
from svg_helpers import blur_filter, lin_grad, rad_grad, save_vector, sparkle, star_path, svg_doc

VFX = OUT / "VFX"


def _rays(cx, cy, n, r0, r1, col, w=6, op=0.8, rot=0.0, taper=True, rng=None):
    out = ""
    for i in range(n):
        a = rot + i * math.tau / n
        rr1 = r1 * (rng.uniform(0.75, 1.1) if rng else 1.0)
        x0, y0 = cx + math.cos(a) * r0, cy + math.sin(a) * r0
        x1, y1 = cx + math.cos(a) * rr1, cy + math.sin(a) * rr1
        if taper:
            px, py = -math.sin(a) * w, math.cos(a) * w
            out += f'<path d="M {x0 + px:.1f} {y0 + py:.1f} L {x1:.1f} {y1:.1f} L {x0 - px:.1f} {y0 - py:.1f} Z" fill="{col}" opacity="{op}"/>'
        else:
            out += f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" stroke="{col}" stroke-width="{w}" stroke-linecap="round" opacity="{op}"/>'
    return out


def _dots(rng, n, cx, cy, rmin, rmax, cols, smin=3, smax=12, op=(0.4, 0.95)):
    out = ""
    for _ in range(n):
        a = rng.uniform(0, math.tau); r = rng.uniform(rmin, rmax)
        x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        s = rng.uniform(smin, smax) * (1 - 0.45 * (r - rmin) / max(1, rmax - rmin))
        out += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{s:.1f}" fill="{rng.choice(cols)}" opacity="{rng.uniform(*op):.2f}"/>'
    return out


def _sparkles(rng, n, cx, cy, rmin, rmax, cols, smin=10, smax=30):
    out = ""
    for _ in range(n):
        a = rng.uniform(0, math.tau); r = rng.uniform(rmin, rmax)
        x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        out += sparkle(x, y, rng.uniform(smin, smax), rng.choice(cols), rng.uniform(0.7, 1.0), 0.17, rot=rng.uniform(-20, 20))
    return out


def _wavy_ring(cx, cy, r, amp, lobes, phase=0.0, n=180):
    pts = []
    for i in range(n):
        a = i / n * math.tau
        rr = r + amp * math.sin(lobes * a + phase)
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    return "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"


def _poly(cx, cy, r, n, rot=-math.pi / 2, inner=None):
    pts = []
    for i in range(n * (2 if inner else 1)):
        a = rot + i * math.tau / (n * (2 if inner else 1))
        rr = r if (not inner or i % 2 == 0) else inner
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    return "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"


# ============================================================================
# RINGS 768
# ============================================================================
def build_rings():
    W = H = 768
    cx = cy = 384
    specs = []

    def base(p, stops, glow, r=250, width=26):
        d = lin_grad(f"{p}_g", [(o, c) for c, o in stops], x1="0%", y1="0%", x2="100%", y2="100%")
        d += lin_grad(f"{p}_g2", [(o, c) for c, o in reversed(stops)], x1="0%", y1="0%", x2="100%", y2="100%")
        d += blur_filter(f"{p}_b", 22) + blur_filter(f"{p}_b2", 8)
        b = f"""
        <circle cx="{cx}" cy="{cy}" r="{r}" stroke="{glow}" stroke-width="{width + 46}" opacity=".38" filter="url(#{p}_b)" fill="none"/>
        <circle cx="{cx}" cy="{cy}" r="{r}" stroke="url(#{p}_g)" stroke-width="{width}" fill="none"/>
        <circle cx="{cx}" cy="{cy}" r="{r - width * 0.9:.0f}" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="4" fill="none"/>
        <circle cx="{cx}" cy="{cy}" r="{r + width * 0.9:.0f}" stroke="#FFFFFF" stroke-opacity=".22" stroke-width="3" fill="none"/>
        """
        return d, b

    # 01 cyan burst
    p = "vr1"; d, b = base(p, [("#B9F6FF", 0), ("#22D3EE", 0.45), ("#3F8CFF", 0.8), ("#6D4DFF", 1)], "#22D3EE")
    b += _rays(cx, cy, 24, 292, 368, "#B9F6FF", 9, 0.75, 0.0, True)
    b += _rays(cx, cy, 12, 300, 340, "#FFFFFF", 5, 0.85, 0.13, True)
    b += _dots(random.Random(1), 26, cx, cy, 290, 360, ["#FFFFFF", "#B9F6FF", "#22D3EE"], 3, 10)
    b += _sparkles(random.Random(2), 6, cx, cy, 290, 350, ["#FFFFFF", "#B9F6FF"], 12, 26)
    specs.append(("vfx_ring_01_cyan_burst", svg_doc(b, W, H, d)))

    # 02 violet pulse
    p = "vr2"; d, b = base(p, [("#E6D9FF", 0), ("#8B5CFF", 0.4), ("#6D4DFF", 0.7), ("#FF4FA8", 1)], "#8B5CFF", 240, 24)
    for rr, op, w in [(300, 0.55, 8), (340, 0.32, 6), (378, 0.18, 5)]:
        b += f'<circle cx="{cx}" cy="{cy}" r="{rr}" stroke="#C9B8FF" stroke-opacity="{op}" stroke-width="{w}" fill="none" stroke-dasharray="10 18" stroke-linecap="round"/>'
    b += _rays(cx, cy, 16, 270, 330, "#C9B8FF", 7, 0.5, 0.2, True)
    b += _sparkles(random.Random(3), 8, cx, cy, 270, 360, ["#FFFFFF", "#FF9AD5", "#C9B8FF"], 12, 28)
    specs.append(("vfx_ring_02_violet_pulse", svg_doc(b, W, H, d)))

    # 03 solar flare
    p = "vr3"; d, b = base(p, [("#FFF6D6", 0), ("#FFD24A", 0.35), ("#FF9A3D", 0.7), ("#FF4FA8", 1)], "#FF9A3D", 246, 28)
    b += _rays(cx, cy, 28, 290, 372, "#FFD24A", 10, 0.8, 0.0, True)
    b += _rays(cx, cy, 14, 300, 350, "#FFF6D6", 5, 0.9, 0.11, True)
    b += _dots(random.Random(4), 30, cx, cy, 285, 365, ["#FFF6D6", "#FFD24A", "#FF9A3D", "#FF4FA8"], 3, 11)
    specs.append(("vfx_ring_03_solar_flare", svg_doc(b, W, H, d)))

    # 04 rose bloom
    p = "vr4"; d, b = base(p, [("#FFF0F8", 0), ("#FF9AD5", 0.35), ("#FF4FA8", 0.7), ("#B04DFF", 1)], "#FF4FA8", 244, 24)
    for k in range(12):
        a = math.radians(k * 30 + 15); x = cx + math.cos(a) * 312; y = cy + math.sin(a) * 312
        b += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="34" ry="15" transform="rotate({k * 30 + 105:.0f} {x:.1f} {y:.1f})" fill="#FF9AD5" opacity=".8" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="3"/>'
    b += _sparkles(random.Random(5), 10, cx, cy, 280, 360, ["#FFFFFF", "#FFE38A", "#FF9AD5"], 12, 28)
    specs.append(("vfx_ring_04_rose_bloom", svg_doc(b, W, H, d)))

    # 05 prism wave
    p = "vr5"; d = lin_grad(f"{p}_g", [(0, "#FFFFFF"), (1, "#FFFFFF")]) + blur_filter(f"{p}_b", 22)
    cols = ["#6D4DFF", "#22D3EE", "#15D6B0", "#FFD24A", "#FF7A59", "#FF4FA8"]
    b = f'<circle cx="{cx}" cy="{cy}" r="250" stroke="#B18CFF" stroke-width="70" opacity=".32" filter="url(#{p}_b)" fill="none"/>'
    for i, col in enumerate(cols):
        a0 = i * 60 + 5; a1 = (i + 1) * 60 - 5
        x0, y0 = cx + math.cos(math.radians(a0)) * 250, cy + math.sin(math.radians(a0)) * 250
        x1, y1 = cx + math.cos(math.radians(a1)) * 250, cy + math.sin(math.radians(a1)) * 250
        b += f'<path d="M {x0:.1f} {y0:.1f} A 250 250 0 {1 if (a1 - a0) % 360 > 180 else 0} 1 {x1:.1f} {y1:.1f}" stroke="{col}" stroke-width="28" stroke-linecap="round" fill="none"/>'
        b += f'<path d="M {x0:.1f} {y0:.1f} A 250 250 0 {1 if (a1 - a0) % 360 > 180 else 0} 1 {x1:.1f} {y1:.1f}" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="6" stroke-linecap="round" fill="none"/>'
    b += f'<circle cx="{cx}" cy="{cy}" r="300" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="4" fill="none" stroke-dasharray="8 20" stroke-linecap="round"/>'
    b += _sparkles(random.Random(6), 8, cx, cy, 280, 350, ["#FFFFFF", "#FFE38A", "#B9F6FF"], 12, 26)
    specs.append(("vfx_ring_05_prism_wave", svg_doc(b, W, H, d)))

    for stem, svg in specs:
        save_vector(svg, VFX / "Rings", stem, W, H)


# ============================================================================
# HALOS 768
# ============================================================================
def build_halos():
    W = H = 768
    cx = cy = 384
    specs = []
    variants = [
        ("vfx_halo_01_soft_aura", "#6D4DFF", "#22D3EE", "#FF4FA8", "soft"),
        ("vfx_halo_02_cyan_bloom", "#22D3EE", "#3F8CFF", "#B9F6FF", "bloom"),
        ("vfx_halo_03_solar_corona", "#FFD24A", "#FF7A59", "#FF4FA8", "corona"),
        ("vfx_halo_04_rose_glow", "#FF4FA8", "#FF7AC8", "#FFD24A", "rose"),
        ("vfx_halo_05_holo_sheen", "#8B5CFF", "#22D3EE", "#FFD24A", "holo"),
    ]
    for stem, c1, c2, c3, kind in variants:
        p = "hl"
        d = rad_grad(f"{p}_g", [(0, "#FFFFFF", 0.85), (0.16, c1, 0.62), (0.42, c2, 0.34), (0.72, c1, 0.12), (1, c1, 0.0)], cx="50%", cy="50%", r="50%")
        d += rad_grad(f"{p}_g2", [(0, c3, 0.55), (0.5, c2, 0.22), (1, c2, 0.0)], cx="50%", cy="50%", r="50%")
        d += blur_filter(f"{p}_b", 20)
        b = f'<circle cx="{cx}" cy="{cy}" r="360" fill="url(#{p}_g)"/>'
        if kind == "soft":
            b += f'<circle cx="{cx}" cy="{cy}" r="250" fill="url(#{p}_g2)" opacity=".55"/><circle cx="{cx}" cy="{cy}" r="270" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="3" fill="none"/>'
        elif kind == "bloom":
            b += _rays(cx, cy, 20, 150, 350, "#B9F6FF", 10, 0.35, 0.0, True)
            b += f'<circle cx="{cx}" cy="{cy}" r="230" stroke="#B9F6FF" stroke-opacity=".35" stroke-width="6" fill="none"/>'
        elif kind == "corona":
            b += _rays(cx, cy, 32, 160, 360, "#FFD24A", 12, 0.55, 0.0, True)
            b += _rays(cx, cy, 16, 170, 330, "#FFF6D6", 6, 0.7, 0.1, True)
            b += f'<circle cx="{cx}" cy="{cy}" r="220" stroke="#FFE38A" stroke-opacity=".45" stroke-width="8" fill="none"/>'
        elif kind == "rose":
            b += f'<circle cx="{cx}" cy="{cy}" r="240" fill="url(#{p}_g2)" opacity=".6"/>'
            for k in range(10):
                a = math.radians(k * 36); x = cx + math.cos(a) * 290; y = cy + math.sin(a) * 290
                b += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="40" ry="18" transform="rotate({k * 36 + 90:.0f} {x:.1f} {y:.1f})" fill="#FF9AD5" opacity=".35"/>'
            b += _sparkles(random.Random(7), 8, cx, cy, 200, 330, ["#FFFFFF", "#FFE38A"], 12, 28)
        else:
            b += f'<circle cx="{cx}" cy="{cy}" r="250" stroke="#B9F6FF" stroke-opacity=".35" stroke-width="10" fill="none" stroke-dasharray="60 30"/>'
            b += f'<circle cx="{cx}" cy="{cy}" r="300" stroke="#FFD24A" stroke-opacity=".25" stroke-width="6" fill="none" stroke-dasharray="20 34"/>'
            b += _sparkles(random.Random(8), 10, cx, cy, 180, 330, ["#FFFFFF", "#B9F6FF", "#FFE38A", "#FF9AD5"], 12, 26)
        specs.append((stem, svg_doc(b, W, H, d)))
    for stem, svg in specs:
        save_vector(svg, VFX / "Halos", stem, W, H)


# ============================================================================
# ENERGY OUTLINES 768
# ============================================================================
def build_outlines():
    W = H = 768
    cx = cy = 384
    specs = []

    def defs(p, stops, glow):
        d = lin_grad(f"{p}_g", [(o, c) for c, o in stops], x1="0%", y1="0%", x2="100%", y2="100%")
        d += lin_grad(f"{p}_g2", [(o, c) for c, o in reversed(stops)], x1="0%", y1="0%", x2="100%", y2="100%")
        d += blur_filter(f"{p}_b", 18) + blur_filter(f"{p}_b2", 6)
        return d

    # 01 plasma ring
    p = "eo1"; d = defs(p, [("#B9F6FF", 0), ("#22D3EE", 0.4), ("#6D4DFF", 0.75), ("#FF4FA8", 1)], "#22D3EE")
    path = _wavy_ring(cx, cy, 232, 16, 9, 0.4)
    b = f'<path d="{path}" stroke="#22D3EE" stroke-width="44" opacity=".4" filter="url(#{p}_b)" fill="none"/><path d="{path}" stroke="url(#{p}_g)" stroke-width="20" fill="none"/><path d="{path}" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="5" fill="none"/><path d="{_wavy_ring(cx, cy, 198, 10, 7, 1.2)}" stroke="#B9F6FF" stroke-opacity=".5" stroke-width="4" fill="none" stroke-dasharray="18 14"/>'
    b += _sparkles(random.Random(11), 8, cx, cy, 250, 320, ["#FFFFFF", "#B9F6FF", "#FF9AD5"], 12, 26)
    specs.append(("vfx_outline_01_plasma_ring", svg_doc(b, W, H, d)))

    # 02 hex shield
    p = "eo2"; d = defs(p, [("#B9F6FF", 0), ("#22D3EE", 0.45), ("#3F8CFF", 0.8), ("#8B5CFF", 1)], "#3F8CFF")
    hexp = _poly(cx, cy, 250, 6)
    b = f'<path d="{hexp}" stroke="#3F8CFF" stroke-width="46" opacity=".38" filter="url(#{p}_b)" fill="none" stroke-linejoin="round"/><path d="{hexp}" stroke="url(#{p}_g)" stroke-width="20" fill="none" stroke-linejoin="round"/><path d="{hexp}" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5" fill="none" stroke-linejoin="round"/><path d="{_poly(cx, cy, 212, 6)}" stroke="#B9F6FF" stroke-opacity=".45" stroke-width="4" fill="none" stroke-linejoin="round" stroke-dasharray="14 12"/>'
    for k in range(6):
        a = -math.pi / 2 + k * math.tau / 6; x, y = cx + math.cos(a) * 250, cy + math.sin(a) * 250
        b += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="16" fill="#FFFFFF" stroke="#22D3EE" stroke-width="5"/>'
    specs.append(("vfx_outline_02_hex_shield", svg_doc(b, W, H, d)))

    # 03 star aura
    p = "eo3"; d = defs(p, [("#FFF6D6", 0), ("#FFD24A", 0.35), ("#FF7A59", 0.7), ("#FF4FA8", 1)], "#FFB13D")
    star = _poly(cx, cy, 270, 8, -math.pi / 2, 150)
    b = f'<path d="{star}" stroke="#FFB13D" stroke-width="44" opacity=".4" filter="url(#{p}_b)" fill="none" stroke-linejoin="round"/><path d="{star}" stroke="url(#{p}_g)" stroke-width="20" fill="none" stroke-linejoin="round"/><path d="{star}" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="5" fill="none" stroke-linejoin="round"/><circle cx="{cx}" cy="{cy}" r="150" stroke="#FFE38A" stroke-opacity=".45" stroke-width="4" fill="none" stroke-dasharray="10 16"/>'
    b += _sparkles(random.Random(13), 8, cx, cy, 230, 330, ["#FFFFFF", "#FFE38A", "#FF9AD5"], 12, 26)
    specs.append(("vfx_outline_03_star_aura", svg_doc(b, W, H, d)))

    # 04 flame contour
    p = "eo4"; d = defs(p, [("#FFF2B8", 0), ("#FFD24A", 0.3), ("#FF7A59", 0.65), ("#FF3F9E", 1)], "#FF7A59")
    b = f'<circle cx="{cx}" cy="{cy}" r="226" stroke="#FF7A59" stroke-width="46" opacity=".38" filter="url(#{p}_b)" fill="none"/><circle cx="{cx}" cy="{cy}" r="226" stroke="url(#{p}_g)" stroke-width="22" fill="none"/><circle cx="{cx}" cy="{cy}" r="204" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="4" fill="none"/>'
    for k in range(18):
        a = k * math.tau / 18; x, y = cx + math.cos(a) * 264, cy + math.sin(a) * 264
        b += f'<path d="M {x:.1f} {y + 26:.1f} C {x - 22:.1f} {y:.1f} {x - 6:.1f} {y - 28:.1f} {x:.1f} {y - 50:.1f} C {x + 12:.1f} {y - 26:.1f} {x + 24:.1f} {y:.1f} {x:.1f} {y + 26:.1f} Z" fill="url(#{p}_g)" opacity=".85" transform="rotate({k * 20 + 90:.0f} {x:.1f} {y:.1f})"/>'
    specs.append(("vfx_outline_04_flame_contour", svg_doc(b, W, H, d)))

    # 05 holo contour
    p = "eo5"; d = defs(p, [("#FFD24A", 0), ("#FF7AC8", 0.25), ("#8B5CFF", 0.5), ("#22D3EE", 0.75), ("#B9F6FF", 1)], "#8B5CFF")
    b = f'<circle cx="{cx}" cy="{cy}" r="236" stroke="#8B5CFF" stroke-width="46" opacity=".35" filter="url(#{p}_b)" fill="none"/><circle cx="{cx}" cy="{cy}" r="236" stroke="url(#{p}_g)" stroke-width="20" fill="none" stroke-dasharray="90 26"/><circle cx="{cx}" cy="{cy}" r="204" stroke="url(#{p}_g2)" stroke-width="6" fill="none" stroke-dasharray="16 18"/><circle cx="{cx}" cy="{cy}" r="272" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="4" fill="none"/>'
    for ang in (0, 90, 180, 270):
        a = math.radians(ang); x, y = cx + math.cos(a) * 236, cy + math.sin(a) * 236
        b += f'<path d="M {x:.1f} {y - 26:.1f} L {x + 22:.1f} {y:.1f} L {x:.1f} {y + 26:.1f} L {x - 22:.1f} {y:.1f} Z" fill="#FFFFFF" stroke="#B9F6FF" stroke-width="4"/>'
    specs.append(("vfx_outline_05_holo_contour", svg_doc(b, W, H, d)))

    for stem, svg in specs:
        save_vector(svg, VFX / "EnergyOutlines", stem, W, H)


# ============================================================================
# ACTIVATION 768
# ============================================================================
def build_activation():
    W = H = 768
    cx = cy = 384
    specs = []

    def glow_defs(p, c1, c2, c3):
        d = rad_grad(f"{p}_core", [(0, "#FFFFFF", 0.98), (0.18, c1, 0.85), (0.45, c2, 0.4), (0.75, c2, 0.12), (1, c2, 0.0)], cx="50%", cy="50%", r="50%")
        d += lin_grad(f"{p}_g", [(0, c1), (0.5, c2), (1, c3)], x1="0%", y1="0%", x2="100%", y2="100%")
        d += blur_filter(f"{p}_b", 20) + blur_filter(f"{p}_b2", 8)
        return d

    # 01 flash burst
    p = "va1"; d = glow_defs(p, "#FFF6D6", "#FFD24A", "#FF4FA8")
    b = f'<circle cx="{cx}" cy="{cy}" r="330" fill="url(#{p}_core)"/>' + _rays(cx, cy, 28, 60, 360, "#FFE38A", 12, 0.7, 0.0, True) + _rays(cx, cy, 14, 80, 300, "#FFFFFF", 6, 0.85, 0.11, True)
    b += f'<circle cx="{cx}" cy="{cy}" r="200" stroke="#FFF6D6" stroke-opacity=".7" stroke-width="8" fill="none"/><circle cx="{cx}" cy="{cy}" r="240" stroke="#FFD24A" stroke-opacity=".4" stroke-width="5" fill="none" stroke-dasharray="20 18"/>'
    b += _sparkles(random.Random(21), 8, cx, cy, 180, 330, ["#FFFFFF", "#FFF6D6", "#FF9AD5"], 14, 30)
    specs.append(("vfx_activate_01_flash_burst", svg_doc(b, W, H, d)))

    # 02 ring pop
    p = "va2"; d = glow_defs(p, "#B9F6FF", "#22D3EE", "#6D4DFF")
    b = f'<circle cx="{cx}" cy="{cy}" r="240" fill="url(#{p}_core)" opacity=".7"/>'
    for rr, w, op in [(120, 18, 0.95), (180, 14, 0.75), (240, 10, 0.55), (300, 7, 0.35), (350, 5, 0.22)]:
        b += f'<circle cx="{cx}" cy="{cy}" r="{rr}" stroke="url(#{p}_g)" stroke-width="{w}" opacity="{op}" fill="none"/><circle cx="{cx}" cy="{cy}" r="{rr}" stroke="#22D3EE" stroke-width="{w + 22}" opacity="{op * 0.35:.2f}" filter="url(#{p}_b)" fill="none"/>'
    b += _sparkles(random.Random(22), 10, cx, cy, 130, 340, ["#FFFFFF", "#B9F6FF", "#FF9AD5"], 12, 28)
    specs.append(("vfx_activate_02_ring_pop", svg_doc(b, W, H, d)))

    # 03 energy surge
    p = "va3"; d = glow_defs(p, "#E6D9FF", "#8B5CFF", "#22D3EE")
    b = f'<ellipse cx="{cx}" cy="{cy}" rx="300" ry="300" fill="url(#{p}_core)" opacity=".65"/>'
    b += f'<path d="M {cx} 40 L {cx - 44} 300 L {cx + 10} 286 L {cx - 34} 520 L {cx + 70} 330 L {cx + 18} 344 L {cx + 54} 40 Z" fill="#FFFFFF" opacity=".95"/>'
    b += f'<path d="M {cx} 40 L {cx - 44} 300 L {cx + 10} 286 L {cx - 34} 520 L {cx + 70} 330 L {cx + 18} 344 L {cx + 54} 40 Z" fill="#8B5CFF" opacity=".5" filter="url(#{p}_b)"/>'
    for rr, op in [(150, 0.7), (220, 0.45), (290, 0.25)]:
        b += f'<ellipse cx="{cx}" cy="{cy}" rx="{rr}" ry="{rr * 0.42}" stroke="#B9F6FF" stroke-opacity="{op}" stroke-width="6" fill="none" transform="rotate(-18 {cx} {cy})"/>'
    b += _dots(random.Random(23), 34, cx, cy, 80, 340, ["#FFFFFF", "#B9F6FF", "#C9B8FF", "#FF9AD5"], 3, 10)
    specs.append(("vfx_activate_03_energy_surge", svg_doc(b, W, H, d)))

    # 04 star bloom
    p = "va4"; d = glow_defs(p, "#FFF6D6", "#FFD24A", "#FF4FA8")
    b = f'<circle cx="{cx}" cy="{cy}" r="280" fill="url(#{p}_core)" opacity=".8"/>'
    b += f'<path d="{_poly(cx, cy, 320, 8, -math.pi / 2, 110)}" fill="url(#{p}_g)" opacity=".85" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5" stroke-linejoin="round"/>'
    b += f'<path d="{_poly(cx, cy, 190, 8, -math.pi / 2 + 0.2, 70)}" fill="#FFFFFF" opacity=".85"/>'
    b += _sparkles(random.Random(24), 10, cx, cy, 160, 340, ["#FFFFFF", "#FFF6D6", "#FF9AD5"], 14, 32)
    specs.append(("vfx_activate_04_star_bloom", svg_doc(b, W, H, d)))

    # 05 liquid ripple
    p = "va5"; d = glow_defs(p, "#B9F6FF", "#22D3EE", "#FF4FA8")
    b = f'<circle cx="{cx}" cy="{cy}" r="250" fill="url(#{p}_core)" opacity=".65"/>'
    for i, (rr, amp, op) in enumerate([(110, 8, 0.95), (170, 12, 0.75), (235, 16, 0.55), (300, 20, 0.35)]):
        b += f'<path d="{_wavy_ring(cx, cy, rr, amp, 7, i * 0.7)}" stroke="url(#{p}_g)" stroke-width="{16 - i * 2}" opacity="{op}" fill="none"/><path d="{_wavy_ring(cx, cy, rr, amp, 7, i * 0.7)}" stroke="#22D3EE" stroke-width="{30 - i * 3}" opacity="{op * 0.3:.2f}" filter="url(#{p}_b)" fill="none"/>'
    b += _dots(random.Random(25), 26, cx, cy, 80, 330, ["#FFFFFF", "#B9F6FF", "#FF9AD5", "#C9B8FF"], 4, 14)
    specs.append(("vfx_activate_05_liquid_ripple", svg_doc(b, W, H, d)))

    for stem, svg in specs:
        save_vector(svg, VFX / "Activation", stem, W, H)


# ============================================================================
# IMPACT 768
# ============================================================================
def build_impact():
    W = H = 768
    cx = cy = 384
    specs = []

    def defs(p, c1, c2, c3):
        d = rad_grad(f"{p}_core", [(0, "#FFFFFF", 0.95), (0.2, c1, 0.8), (0.5, c2, 0.35), (1, c2, 0.0)], cx="50%", cy="50%", r="50%")
        d += lin_grad(f"{p}_g", [(0, c1), (0.5, c2), (1, c3)], x1="0%", y1="0%", x2="100%", y2="100%")
        d += blur_filter(f"{p}_b", 18) + blur_filter(f"{p}_b2", 7)
        return d

    # 01 shockwave
    p = "vi1"; d = defs(p, "#FFF6D6", "#FFD24A", "#FF4FA8")
    b = f'<circle cx="{cx}" cy="{cy}" r="260" fill="url(#{p}_core)" opacity=".7"/>'
    b += f'<path d="{_wavy_ring(cx, cy, 230, 22, 11, 0.3)}" stroke="#FFD24A" stroke-width="54" opacity=".4" filter="url(#{p}_b)" fill="none"/><path d="{_wavy_ring(cx, cy, 230, 22, 11, 0.3)}" stroke="url(#{p}_g)" stroke-width="22" fill="none"/><path d="{_wavy_ring(cx, cy, 230, 22, 11, 0.3)}" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="6" fill="none"/>'
    b += _rays(cx, cy, 20, 270, 360, "#FFE38A", 10, 0.65, 0.0, True) + _dots(random.Random(31), 30, cx, cy, 200, 360, ["#FFFFFF", "#FFE38A", "#FF9AD5"], 3, 10)
    specs.append(("vfx_impact_01_shockwave", svg_doc(b, W, H, d)))

    # 02 spark burst
    p = "vi2"; d = defs(p, "#B9F6FF", "#22D3EE", "#6D4DFF")
    rng = random.Random(32)
    b = f'<circle cx="{cx}" cy="{cy}" r="230" fill="url(#{p}_core)" opacity=".75"/>'
    for _ in range(46):
        a = rng.uniform(0, math.tau); r0 = rng.uniform(30, 90); r1 = rng.uniform(180, 360)
        x0, y0 = cx + math.cos(a) * r0, cy + math.sin(a) * r0; x1, y1 = cx + math.cos(a) * r1, cy + math.sin(a) * r1
        col = rng.choice(["#FFFFFF", "#B9F6FF", "#22D3EE", "#C9B8FF", "#FF9AD5"])
        b += f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" stroke="{col}" stroke-width="{rng.uniform(3, 9):.1f}" stroke-linecap="round" opacity="{rng.uniform(0.55, 0.95):.2f}"/>'
        b += f'<circle cx="{x1:.1f}" cy="{y1:.1f}" r="{rng.uniform(4, 12):.1f}" fill="{col}" opacity=".9"/>'
    b += _sparkles(rng, 8, cx, cy, 120, 320, ["#FFFFFF", "#B9F6FF"], 12, 28)
    specs.append(("vfx_impact_02_spark_burst", svg_doc(b, W, H, d)))

    # 03 crystal crack
    p = "vi3"; d = defs(p, "#E6F9FF", "#22D3EE", "#8B5CFF")
    rng = random.Random(33)
    b = f'<circle cx="{cx}" cy="{cy}" r="240" fill="url(#{p}_core)" opacity=".65"/>'
    for k in range(10):
        a = k * math.tau / 10 + rng.uniform(-0.15, 0.15); r1 = rng.uniform(230, 350); r0 = rng.uniform(40, 80)
        x0, y0 = cx + math.cos(a) * r0, cy + math.sin(a) * r0; x1, y1 = cx + math.cos(a) * r1, cy + math.sin(a) * r1
        w = rng.uniform(22, 46)
        px, py = -math.sin(a) * w, math.cos(a) * w
        mx, my = (x0 + x1) / 2 + rng.uniform(-30, 30), (y0 + y1) / 2 + rng.uniform(-30, 30)
        col = rng.choice(["#B9F6FF", "#22D3EE", "#8B5CFF", "#FFFFFF", "#FF9AD5"])
        b += f'<path d="M {x0:.1f} {y0:.1f} L {mx + px:.1f} {my + py:.1f} L {x1:.1f} {y1:.1f} L {mx - px:.1f} {my - py:.1f} Z" fill="{col}" opacity=".8" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="3" stroke-linejoin="round"/>'
    for k in range(8):
        a = rng.uniform(0, math.tau); r1 = rng.uniform(100, 300)
        pts = [(cx, cy)]
        for _ in range(3):
            pts.append((pts[-1][0] + math.cos(a + rng.uniform(-0.5, 0.5)) * r1 / 3, pts[-1][1] + math.sin(a + rng.uniform(-0.5, 0.5)) * r1 / 3))
        b += '<path d="M ' + " L ".join(f"{x:.1f} {y:.1f}" for x, y in pts) + '" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity=".8"/>'
    specs.append(("vfx_impact_03_crystal_crack", svg_doc(b, W, H, d)))

    # 04 liquid splash
    p = "vi4"; d = defs(p, "#B9F6FF", "#22D3EE", "#FF4FA8")
    rng = random.Random(34)
    b = f'<ellipse cx="{cx}" cy="{cy + 40}" rx="310" ry="210" fill="url(#{p}_core)" opacity=".85"/>'
    # central crown splash
    for k, (dx, hh, ww) in enumerate([(-90, 150, 34), (-30, 210, 42), (36, 180, 38), (96, 130, 30)]):
        x = cx + dx; top = cy - hh
        b += f'<path d="M {x - ww:.1f} {cy + 70:.1f} C {x - ww * 0.8:.1f} {cy - hh * 0.3:.1f} {x - ww * 0.2:.1f} {top:.1f} {x:.1f} {top - 18:.1f} C {x + ww * 0.3:.1f} {top + 20:.1f} {x + ww * 0.9:.1f} {cy - hh * 0.2:.1f} {x + ww:.1f} {cy + 70:.1f} Z" fill="url(#{p}_g)" opacity=".9" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="4"/>'
    for _ in range(44):
        a = rng.uniform(-math.pi * 0.95, -math.pi * 0.05); r = rng.uniform(80, 330)
        x, y = cx + math.cos(a) * r, cy + 60 + math.sin(a) * r * 0.9
        s = rng.uniform(9, 36) * (1 - r / 430)
        col = rng.choice(["#B9F6FF", "#22D3EE", "#6D4DFF", "#FF9AD5", "#FFFFFF"])
        b += f'<path d="M {x:.1f} {y - s * 1.4:.1f} C {x + s:.1f} {y - s * 0.2:.1f} {x + s * 0.9:.1f} {y + s:.1f} {x:.1f} {y + s:.1f} C {x - s * 0.9:.1f} {y + s:.1f} {x - s:.1f} {y - s * 0.2:.1f} {x:.1f} {y - s * 1.4:.1f} Z" fill="{col}" opacity=".95"/><circle cx="{x - s * 0.25:.1f}" cy="{y - s * 0.1:.1f}" r="{s * 0.22:.1f}" fill="#FFFFFF" opacity=".8"/>'
    b += f'<path d="{_wavy_ring(cx, cy + 70, 190, 26, 6, 0.5)}" stroke="url(#{p}_g)" stroke-width="24" fill="none" opacity=".9"/><path d="{_wavy_ring(cx, cy + 70, 190, 26, 6, 0.5)}" stroke="#FFFFFF" stroke-width="6" fill="none" opacity=".55"/>'
    specs.append(("vfx_impact_04_liquid_splash", svg_doc(b, W, H, d)))

    # 05 combo pop
    p = "vi5"; d = defs(p, "#FFF6D6", "#FF4FA8", "#8B5CFF")
    rng = random.Random(35)
    b = f'<circle cx="{cx}" cy="{cy}" r="250" fill="url(#{p}_core)" opacity=".75"/>'
    b += f'<path d="{_poly(cx, cy, 320, 12, -math.pi / 2, 130)}" fill="url(#{p}_g)" opacity=".8" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="5" stroke-linejoin="round"/>'
    b += f'<circle cx="{cx}" cy="{cy}" r="150" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="8" fill="none"/><circle cx="{cx}" cy="{cy}" r="200" stroke="#FFE38A" stroke-opacity=".45" stroke-width="5" fill="none" stroke-dasharray="16 16"/>'
    cols = ["#FFD24A", "#FF4FA8", "#22D3EE", "#8B5CFF", "#FF7A59", "#FFFFFF", "#15D6B0"]
    for _ in range(36):
        a = rng.uniform(0, math.tau); r = rng.uniform(160, 350); x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        col = rng.choice(cols); s = rng.uniform(8, 22)
        if rng.random() < 0.5:
            b += f'<path d="{star_path(x, y, s, s * 0.45, 5, rng.uniform(0, 6.28), 0.2)}" fill="{col}" opacity=".9"/>'
        else:
            b += f'<rect x="{x - s / 2:.1f}" y="{y - s / 4:.1f}" width="{s:.1f}" height="{s / 2:.1f}" rx="3" fill="{col}" opacity=".9" transform="rotate({rng.uniform(0, 180):.0f} {x:.1f} {y:.1f})"/>'
    specs.append(("vfx_impact_05_combo_pop", svg_doc(b, W, H, d)))

    for stem, svg in specs:
        save_vector(svg, VFX / "Impact", stem, W, H)


# ============================================================================
# STATIC EFFECTS 1024
# ============================================================================
def build_static():
    W = H = 1024
    cx = cy = 512
    specs = []

    def defs(p, c1, c2, c3, blur=24):
        d = rad_grad(f"{p}_core", [(0, "#FFFFFF", 0.95), (0.18, c1, 0.8), (0.48, c2, 0.35), (1, c2, 0.0)], cx="50%", cy="50%", r="50%")
        d += lin_grad(f"{p}_g", [(0, c1), (0.5, c2), (1, c3)], x1="0%", y1="0%", x2="100%", y2="100%")
        d += lin_grad(f"{p}_g2", [(0, c3), (0.5, c2), (1, c1)], x1="0%", y1="0%", x2="100%", y2="100%")
        d += blur_filter(f"{p}_b", blur) + blur_filter(f"{p}_b2", 8)
        return d

    # 01 particle explosion
    p = "vs1"; d = defs(p, "#FFF6D6", "#FF7A59", "#FF4FA8"); rng = random.Random(101)
    b = f'<circle cx="{cx}" cy="{cy}" r="330" fill="url(#{p}_core)" opacity=".8"/>'
    b += _rays(cx, cy, 24, 80, 430, "#FFE38A", 12, 0.55, 0.0, True)
    for _ in range(120):
        a = rng.uniform(0, math.tau); r = rng.uniform(50, 470); x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        col = rng.choice(["#FFFFFF", "#FFF6D6", "#FFD24A", "#FF7A59", "#FF4FA8", "#C9B8FF"])
        s = rng.uniform(3, 16) * (1 - 0.5 * r / 480)
        if rng.random() < 0.22:
            b += sparkle(x, y, s * 2.2, col, rng.uniform(0.7, 1.0), 0.17)
        else:
            b += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{s:.1f}" fill="{col}" opacity="{rng.uniform(0.45, 0.95):.2f}"/>'
    specs.append(("vfx_static_01_particle_explosion", svg_doc(b, W, H, d)))

    # 02 circular wave
    p = "vs2"; d = defs(p, "#B9F6FF", "#22D3EE", "#6D4DFF")
    b = f'<circle cx="{cx}" cy="{cy}" r="300" fill="url(#{p}_core)" opacity=".65"/>'
    for i, rr in enumerate([110, 170, 230, 290, 350, 410]):
        w = 26 - i * 3; op = 0.95 - i * 0.13
        b += f'<circle cx="{cx}" cy="{cy}" r="{rr}" stroke="url(#{p}_g)" stroke-width="{w}" opacity="{op:.2f}" fill="none"/><circle cx="{cx}" cy="{cy}" r="{rr}" stroke="#22D3EE" stroke-width="{w + 26}" opacity="{op * 0.3:.2f}" filter="url(#{p}_b)" fill="none"/>'
    b += _sparkles(random.Random(102), 12, cx, cy, 150, 440, ["#FFFFFF", "#B9F6FF", "#FF9AD5"], 14, 34)
    specs.append(("vfx_static_02_circular_wave", svg_doc(b, W, H, d)))

    # 03 shockwave
    p = "vs3"; d = defs(p, "#FFF6D6", "#FFD24A", "#FF4FA8"); rng = random.Random(103)
    b = f'<circle cx="{cx}" cy="{cy}" r="300" fill="url(#{p}_core)" opacity=".7"/>'
    b += f'<path d="{_wavy_ring(cx, cy, 300, 34, 13, 0.2)}" stroke="#FFD24A" stroke-width="70" opacity=".35" filter="url(#{p}_b)" fill="none"/><path d="{_wavy_ring(cx, cy, 300, 34, 13, 0.2)}" stroke="url(#{p}_g)" stroke-width="28" fill="none"/><path d="{_wavy_ring(cx, cy, 300, 34, 13, 0.2)}" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="7" fill="none"/>'
    b += _rays(cx, cy, 28, 340, 480, "#FFE38A", 12, 0.6, 0.0, True)
    for _ in range(50):
        a = rng.uniform(0, math.tau); r = rng.uniform(240, 490); x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        b += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rng.uniform(3, 12):.1f}" fill="{rng.choice(["#FFFFFF", "#FFE38A", "#FF9AD5"])}" opacity="{rng.uniform(0.4, 0.9):.2f}"/>'
    specs.append(("vfx_static_03_shockwave", svg_doc(b, W, H, d)))

    # 04 light trail (diagonal)
    p = "vs4"; d = defs(p, "#B9F6FF", "#22D3EE", "#FF4FA8")
    path = "M 90 820 C 260 640 380 760 520 560 C 660 360 760 460 930 200"
    b = f'<path d="{path}" stroke="#22D3EE" stroke-width="120" stroke-linecap="round" fill="none" opacity=".35" filter="url(#{p}_b)"/><path d="{path}" stroke="url(#{p}_g)" stroke-width="46" stroke-linecap="round" fill="none" opacity=".85"/><path d="{path}" stroke="url(#{p}_g)" stroke-width="22" stroke-linecap="round" fill="none"/><path d="{path}" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" fill="none" opacity=".85"/>'
    b += f'<circle cx="930" cy="200" r="130" fill="url(#{p}_core)" opacity=".9"/><circle cx="930" cy="200" r="34" fill="#FFFFFF"/>'
    b += _sparkles(random.Random(104), 14, cx, cy, 100, 440, ["#FFFFFF", "#B9F6FF", "#FFE38A", "#FF9AD5"], 14, 36)
    specs.append(("vfx_static_04_light_trail", svg_doc(b, W, H, d)))

    # 05 flare
    p = "vs5"; d = defs(p, "#FFF6D6", "#FFD24A", "#FF4FA8")
    b = f'<circle cx="{cx}" cy="{cy}" r="360" fill="url(#{p}_core)" opacity=".85"/>'
    b += f'<ellipse cx="{cx}" cy="{cy}" rx="470" ry="26" fill="url(#{p}_g)" opacity=".8"/><ellipse cx="{cx}" cy="{cy}" rx="26" ry="470" fill="url(#{p}_g)" opacity=".8"/>'
    b += f'<ellipse cx="{cx}" cy="{cy}" rx="430" ry="12" fill="#FFFFFF" opacity=".85"/><ellipse cx="{cx}" cy="{cy}" rx="12" ry="430" fill="#FFFFFF" opacity=".85"/>'
    b += f'<path d="{_poly(cx, cy, 420, 8, -math.pi / 2, 80)}" fill="url(#{p}_g)" opacity=".55"/>'
    b += f'<circle cx="{cx}" cy="{cy}" r="150" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="8" fill="none"/><circle cx="{cx}" cy="{cy}" r="220" stroke="#FFE38A" stroke-opacity=".4" stroke-width="5" fill="none" stroke-dasharray="18 18"/>'
    b += _sparkles(random.Random(105), 10, cx, cy, 180, 430, ["#FFFFFF", "#FFF6D6", "#FF9AD5"], 14, 34)
    specs.append(("vfx_static_05_flare", svg_doc(b, W, H, d)))

    # 06 crystal fragmentation
    p = "vs6"; d = defs(p, "#E6F9FF", "#22D3EE", "#8B5CFF"); rng = random.Random(106)
    b = f'<circle cx="{cx}" cy="{cy}" r="320" fill="url(#{p}_core)" opacity=".65"/>'
    for k in range(18):
        a = k * math.tau / 18 + rng.uniform(-0.12, 0.12); r0 = rng.uniform(70, 150); r1 = rng.uniform(300, 470); w = rng.uniform(26, 62)
        x0, y0 = cx + math.cos(a) * r0, cy + math.sin(a) * r0; x1, y1 = cx + math.cos(a) * r1, cy + math.sin(a) * r1
        px, py = -math.sin(a) * w, math.cos(a) * w
        mx, my = (x0 + x1) / 2 + rng.uniform(-40, 40), (y0 + y1) / 2 + rng.uniform(-40, 40)
        col = rng.choice(["#B9F6FF", "#22D3EE", "#8B5CFF", "#FFFFFF", "#FF9AD5", "#6D4DFF"])
        b += f'<path d="M {x0:.1f} {y0:.1f} L {mx + px:.1f} {my + py:.1f} L {x1:.1f} {y1:.1f} L {mx - px:.1f} {my - py:.1f} Z" fill="{col}" opacity=".8" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="4" stroke-linejoin="round"/>'
    b += _sparkles(rng, 10, cx, cy, 180, 440, ["#FFFFFF", "#B9F6FF", "#FFE38A"], 14, 34)
    specs.append(("vfx_static_06_crystal_fragmentation", svg_doc(b, W, H, d)))

    # 07 liquid splash
    p = "vs7"; d = defs(p, "#B9F6FF", "#22D3EE", "#FF4FA8"); rng = random.Random(107)
    b = f'<ellipse cx="{cx}" cy="{cy + 80}" rx="420" ry="280" fill="url(#{p}_core)" opacity=".85"/>'
    # central crown splash columns
    for k, (dx, hh, ww) in enumerate([(-150, 210, 48), (-70, 300, 58), (10, 360, 66), (92, 280, 56), (170, 190, 44)]):
        x = cx + dx; top = cy - hh
        b += f'<path d="M {x - ww:.1f} {cy + 120:.1f} C {x - ww * 0.8:.1f} {cy - hh * 0.3:.1f} {x - ww * 0.2:.1f} {top:.1f} {x:.1f} {top - 26:.1f} C {x + ww * 0.3:.1f} {top + 24:.1f} {x + ww * 0.9:.1f} {cy - hh * 0.2:.1f} {x + ww:.1f} {cy + 120:.1f} Z" fill="url(#{p}_g)" opacity=".9" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5"/>'
        b += f'<ellipse cx="{x - ww * 0.25:.1f}" cy="{cy - hh * 0.35:.1f}" rx="{ww * 0.16:.1f}" ry="{hh * 0.16:.1f}" fill="#FFFFFF" opacity=".45"/>'
    for _ in range(70):
        a = rng.uniform(-math.pi * 0.98, -math.pi * 0.02); r = rng.uniform(100, 450)
        x, y = cx + math.cos(a) * r, cy + 90 + math.sin(a) * r * 0.92
        s = rng.uniform(11, 46) * (1 - r / 570)
        col = rng.choice(["#B9F6FF", "#22D3EE", "#6D4DFF", "#FF9AD5", "#FFFFFF", "#8B5CFF"])
        b += f'<path d="M {x:.1f} {y - s * 1.5:.1f} C {x + s:.1f} {y - s * 0.2:.1f} {x + s * 0.9:.1f} {y + s:.1f} {x:.1f} {y + s:.1f} C {x - s * 0.9:.1f} {y + s:.1f} {x - s:.1f} {y - s * 0.2:.1f} {x:.1f} {y - s * 1.5:.1f} Z" fill="{col}" opacity=".95"/><circle cx="{x - s * 0.25:.1f}" cy="{y - s * 0.1:.1f}" r="{s * 0.22:.1f}" fill="#FFFFFF" opacity=".8"/>'
    for i, rr in enumerate([180, 250, 320]):
        b += f'<path d="{_wavy_ring(cx, cy + 110, rr, 28, 7, i * 0.8)}" stroke="url(#{p}_g)" stroke-width="{24 - i * 4}" fill="none" opacity="{0.9 - i * 0.2:.2f}"/><path d="{_wavy_ring(cx, cy + 110, rr, 28, 7, i * 0.8)}" stroke="#FFFFFF" stroke-width="5" fill="none" opacity="{0.5 - i * 0.12:.2f}"/>'
    specs.append(("vfx_static_07_liquid_splash", svg_doc(b, W, H, d)))

    # 08 energy pulse
    p = "vs8"; d = defs(p, "#E6D9FF", "#8B5CFF", "#22D3EE")
    b = f'<circle cx="{cx}" cy="{cy}" r="320" fill="url(#{p}_core)" opacity=".75"/>'
    b += _rays(cx, cy, 32, 120, 460, "#C9B8FF", 14, 0.55, 0.0, True) + _rays(cx, cy, 16, 150, 400, "#B9F6FF", 7, 0.75, 0.1, True)
    for rr, op, w in [(160, 0.95, 20), (240, 0.7, 14), (320, 0.5, 10), (400, 0.3, 7)]:
        b += f'<circle cx="{cx}" cy="{cy}" r="{rr}" stroke="url(#{p}_g)" stroke-width="{w}" opacity="{op}" fill="none"/><circle cx="{cx}" cy="{cy}" r="{rr}" stroke="#8B5CFF" stroke-width="{w + 26}" opacity="{op * 0.3:.2f}" filter="url(#{p}_b)" fill="none"/>'
    b += _sparkles(random.Random(108), 12, cx, cy, 180, 450, ["#FFFFFF", "#C9B8FF", "#B9F6FF"], 14, 34)
    specs.append(("vfx_static_08_energy_pulse", svg_doc(b, W, H, d)))

    # 09 combo burst
    p = "vs9"; d = defs(p, "#FFF6D6", "#FF4FA8", "#8B5CFF"); rng = random.Random(109)
    b = f'<circle cx="{cx}" cy="{cy}" r="330" fill="url(#{p}_core)" opacity=".75"/>'
    b += f'<path d="{_poly(cx, cy, 430, 14, -math.pi / 2, 170)}" fill="url(#{p}_g)" opacity=".8" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="6" stroke-linejoin="round"/>'
    b += f'<circle cx="{cx}" cy="{cy}" r="200" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="10" fill="none"/><circle cx="{cx}" cy="{cy}" r="270" stroke="#FFE38A" stroke-opacity=".45" stroke-width="6" fill="none" stroke-dasharray="20 20"/>'
    cols = ["#FFD24A", "#FF4FA8", "#22D3EE", "#8B5CFF", "#FF7A59", "#FFFFFF", "#15D6B0"]
    for _ in range(70):
        a = rng.uniform(0, math.tau); r = rng.uniform(200, 470); x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        col = rng.choice(cols); s = rng.uniform(10, 28)
        if rng.random() < 0.5:
            b += f'<path d="{star_path(x, y, s, s * 0.45, 5, rng.uniform(0, 6.28), 0.2)}" fill="{col}" opacity=".9"/>'
        else:
            b += f'<rect x="{x - s / 2:.1f}" y="{y - s / 4:.1f}" width="{s:.1f}" height="{s / 2:.1f}" rx="4" fill="{col}" opacity=".9" transform="rotate({rng.uniform(0, 180):.0f} {x:.1f} {y:.1f})"/>'
    specs.append(("vfx_static_09_combo_burst", svg_doc(b, W, H, d)))

    # 10 perfect hit
    p = "vs10"; d = defs(p, "#FFF6D6", "#FFD24A", "#FF4FA8")
    b = f'<circle cx="{cx}" cy="{cy}" r="350" fill="url(#{p}_core)" opacity=".85"/>'
    b += _rays(cx, cy, 36, 150, 470, "#FFE38A", 14, 0.65, 0.0, True) + _rays(cx, cy, 18, 170, 420, "#FFFFFF", 7, 0.8, 0.09, True)
    b += f'<path d="{_poly(cx, cy, 300, 8, -math.pi / 2, 120)}" fill="url(#{p}_g)" opacity=".9" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="6" stroke-linejoin="round"/>'
    b += f'<path d="{_poly(cx, cy, 170, 8, -math.pi / 2 + 0.2, 66)}" fill="#FFFFFF" opacity=".9"/>'
    for rr, op in [(240, 0.7), (310, 0.45), (380, 0.25)]:
        b += f'<circle cx="{cx}" cy="{cy}" r="{rr}" stroke="#FFF6D6" stroke-opacity="{op}" stroke-width="7" fill="none" stroke-dasharray="24 22"/>'
    b += _sparkles(random.Random(110), 14, cx, cy, 200, 460, ["#FFFFFF", "#FFF6D6", "#FF9AD5"], 16, 38)
    specs.append(("vfx_static_10_perfect_hit", svg_doc(b, W, H, d)))

    # 11 light transition (horizontal beam)
    p = "vs11"; d = defs(p, "#FFF6D6", "#FF4FA8", "#6D4DFF")
    b = f'<ellipse cx="{cx}" cy="{cy}" rx="520" ry="180" fill="url(#{p}_core)" opacity=".65"/>'
    b += f'<rect x="0" y="{cy - 70}" width="{W}" height="140" fill="url(#{p}_g)" opacity=".35" filter="url(#{p}_b)"/>'
    b += f'<rect x="0" y="{cy - 34}" width="{W}" height="68" fill="url(#{p}_g)" opacity=".85"/><rect x="0" y="{cy - 12}" width="{W}" height="24" fill="#FFFFFF" opacity=".95"/>'
    b += f'<ellipse cx="{cx}" cy="{cy}" rx="200" ry="200" fill="url(#{p}_core)" opacity=".8"/>'
    b += _rays(cx, cy, 24, 100, 420, "#FFE38A", 10, 0.55, 0.0, True)
    b += _sparkles(random.Random(111), 14, cx, cy, 120, 440, ["#FFFFFF", "#FFF6D6", "#FF9AD5", "#B9F6FF"], 14, 36)
    specs.append(("vfx_static_11_light_transition", svg_doc(b, W, H, d)))

    # 12 distortion
    p = "vs12"; d = defs(p, "#B9F6FF", "#8B5CFF", "#FF4FA8")
    b = f'<circle cx="{cx}" cy="{cy}" r="340" fill="url(#{p}_core)" opacity=".6"/>'
    for i, (rr, amp, lobes) in enumerate([(110, 18, 5), (170, 26, 6), (235, 34, 7), (305, 42, 8), (380, 48, 9)]):
        b += f'<path d="{_wavy_ring(cx, cy, rr, amp, lobes, i * 0.6)}" stroke="url(#{p}_g)" stroke-width="{20 - i * 2}" opacity="{0.9 - i * 0.13:.2f}" fill="none"/><path d="{_wavy_ring(cx, cy, rr, amp, lobes, i * 0.6)}" stroke="#8B5CFF" stroke-width="{34 - i * 3}" opacity="{0.3 - i * 0.04:.2f}" filter="url(#{p}_b)" fill="none"/>'
    for k in range(12):
        a = k * math.tau / 12; x0, y0 = cx + math.cos(a) * 60, cy + math.sin(a) * 60; x1, y1 = cx + math.cos(a) * 450, cy + math.sin(a) * 450
        b += f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" stroke="#B9F6FF" stroke-width="3" opacity=".28"/>'
    b += _sparkles(random.Random(112), 10, cx, cy, 160, 440, ["#FFFFFF", "#B9F6FF", "#FF9AD5"], 14, 34)
    specs.append(("vfx_static_12_distortion", svg_doc(b, W, H, d)))

    for stem, svg in specs:
        save_vector(svg, VFX / "Static", stem, W, H)


# ============================================================================
# PREVIEWS
# ============================================================================
def _bg(W, H):
    return make_bg(W, H, top="#140B2E", bottom="#05030E", glows=[(0.08, 0.05, 0.5, "#5B2BFF", 0.22), (0.92, 0.45, 0.45, "#FF3F9E", 0.12), (0.55, 0.95, 0.45, "#22D3EE", 0.10)])


def _grid_preview(stems, folder, out_name, title, kicker, subtitle, accent, cols=5, cell=340, label_size=15):
    rows = math.ceil(len(stems) / cols)
    W = 1920
    H = 170 + rows * (cell + 56) + 40
    c = _bg(W, H)
    draw_header(c, kicker, title, subtitle, accent=accent, x=64, y=42)
    gap = (W - 128 - cols * cell) / max(1, cols - 1)
    for i, stem in enumerate(stems):
        r, col = divmod(i, cols)
        x = 64 + col * (cell + gap)
        y = 170 + r * (cell + 56)
        im = Image.open(VFX / folder / f"{stem}.png").convert("RGBA").resize((cell, cell), Image.Resampling.LANCZOS)
        c.alpha_composite(im, (int(x), int(y)))
        d = ImageDraw.Draw(c)
        label = stem.replace("vfx_", "").replace("_", " ").title()
        d.text((x + cell / 2, y + cell + 10), label, font=font("manrope", label_size, "SemiBold"), fill=(204, 194, 236, 195), anchor="ma")
    c.convert("RGB").save(PREVIEWS / out_name, quality=93, optimize=True, progressive=True, subsampling=1)


def build_previews():
    rings = sorted(p.stem for p in (VFX / "Rings").glob("*.png"))
    halos = sorted(p.stem for p in (VFX / "Halos").glob("*.png"))
    outlines = sorted(p.stem for p in (VFX / "EnergyOutlines").glob("*.png"))
    acts = sorted(p.stem for p in (VFX / "Activation").glob("*.png"))
    impacts = sorted(p.stem for p in (VFX / "Impact").glob("*.png"))
    statics = sorted(p.stem for p in (VFX / "Static").glob("*.png"))
    # combined rings + halos board
    W = 1920; cell = 330; cols = 5
    rows = 2; H = 170 + rows * (cell + 56) + 40
    c = _bg(W, H)
    draw_header(c, "VFX  /  RINGS & HALOS", "Rings & Halos", "5 anneaux lumineux + 5 halos 768 × 768 px — PNG transparent + SVG.", accent="#22D3EE", x=64, y=42)
    gap = (W - 128 - cols * cell) / (cols - 1)
    for i, (folder, stem) in enumerate([("Rings", s) for s in rings] + [("Halos", s) for s in halos]):
        r, col = divmod(i, cols)
        x = 64 + col * (cell + gap); y = 170 + r * (cell + 56)
        im = Image.open(VFX / folder / f"{stem}.png").convert("RGBA").resize((cell, cell), Image.Resampling.LANCZOS)
        c.alpha_composite(im, (int(x), int(y)))
        d = ImageDraw.Draw(c)
        d.text((x + cell / 2, y + cell + 10), stem.replace("vfx_", "").replace("_", " ").title(), font=font("manrope", 15, "SemiBold"), fill=(204, 194, 236, 195), anchor="ma")
    c.convert("RGB").save(PREVIEWS / "vfx_rings_halos.jpg", quality=93, optimize=True, progressive=True, subsampling=1)

    W = 1920; cell = 330; cols = 5; rows = 2; H = 170 + rows * (cell + 56) + 40
    c = _bg(W, H)
    draw_header(c, "VFX  /  OUTLINES & ACTIVATION", "Energy Outlines & Activation", "5 contours énergétiques + 5 effets d'activation 768 × 768 px — PNG transparent + SVG.", accent="#FF4FA8", x=64, y=42)
    for i, (folder, stem) in enumerate([("EnergyOutlines", s) for s in outlines] + [("Activation", s) for s in acts]):
        r, col = divmod(i, cols)
        x = 64 + col * (cell + gap); y = 170 + r * (cell + 56)
        im = Image.open(VFX / folder / f"{stem}.png").convert("RGBA").resize((cell, cell), Image.Resampling.LANCZOS)
        c.alpha_composite(im, (int(x), int(y)))
        d = ImageDraw.Draw(c)
        d.text((x + cell / 2, y + cell + 10), stem.replace("vfx_", "").replace("_", " ").title(), font=font("manrope", 15, "SemiBold"), fill=(204, 194, 236, 195), anchor="ma")
    c.convert("RGB").save(PREVIEWS / "vfx_outlines_activation.jpg", quality=93, optimize=True, progressive=True, subsampling=1)

    _grid_preview(impacts, "Impact", "vfx_impact.jpg", "Impact Effects", "VFX  /  IMPACT", "5 effets d'impact 768 × 768 px — PNG transparent + SVG.", "#FFD24A", cols=5, cell=330)
    _grid_preview(statics, "Static", "vfx_static.jpg", "Static VFX Library", "VFX  /  STATIC EFFECTS", "12 effets graphiques indépendants 1024 × 1024 px — explosion, ondes, éclat, cristal, liquide, distorsion…", "#8B7CFF", cols=4, cell=400, label_size=16)


def build_all():
    build_rings()
    build_halos()
    build_outlines()
    build_activation()
    build_impact()
    build_static()
    build_previews()
    print("vfx done")


if __name__ == "__main__":
    build_all()
