"""Generate cosmetics: 10 trails, 10 particle effects, 10 hit rings, 4 complete themes + previews."""
from __future__ import annotations

import math
import random
import shutil

from PIL import Image, ImageDraw, ImageFilter

from common import OUT, PREVIEWS, ensure_dirs, font, hex_rgb, write_json
from preview_utils import add_glass_card, draw_header, make_bg, paste_fit
from svg_helpers import (
    blur_filter, lin_grad, rad_grad, save_vector, shadow_filter, sparkle, star_path, svg_doc, text_group,
)

COS = OUT / "Cosmetics"
TRAILS = COS / "Trails"
PEFF = COS / "ParticleEffects"
RINGS = COS / "HitRings"
THEMES = COS / "Themes"


# ============================================================================
# TRAILS 1024 x 512
# ============================================================================
def _trail_defs(p, stops, glow):
    d = lin_grad(f"{p}_grad", [(o, c) for c, o in stops], x1="0%", y1="0%", x2="100%", y2="0%")
    d += lin_grad(f"{p}_grad2", [(o, c) for c, o in reversed(stops)], x1="0%", y1="0%", x2="100%", y2="0%")
    d += blur_filter(f"{p}_b1", 22)
    d += blur_filter(f"{p}_b2", 7)
    d += rad_grad(f"{p}_head", [(0, "#FFFFFF"), (0.35, glow), (1, glow, 0.0)], cx="50%", cy="50%", r="50%")
    return d


def _trail_layers(p, path, stops, glow, width=26, head=(930, 250), extra="", sparkles=()):
    d = _trail_defs(p, stops, glow)
    body = f"""
    <path d="{path}" stroke="{glow}" stroke-width="{width * 3.4:.0f}" stroke-linecap="round" fill="none" opacity=".38" filter="url(#{p}_b1)"/>
    <path d="{path}" stroke="url(#{p}_grad)" stroke-width="{width * 1.8:.0f}" stroke-linecap="round" fill="none" opacity=".75" filter="url(#{p}_b2)"/>
    <path d="{path}" stroke="url(#{p}_grad)" stroke-width="{width}" stroke-linecap="round" fill="none"/>
    <path d="{path}" stroke="#FFFFFF" stroke-width="{max(4, width * 0.34):.0f}" stroke-linecap="round" fill="none" opacity=".82"/>
    <path d="{path}" stroke="#FFFFFF" stroke-width="{max(2, width * 0.14):.0f}" stroke-linecap="round" fill="none" opacity=".55" stroke-dasharray="34 30" transform="translate(0 -7)"/>
    {extra}
    <circle cx="{head[0]}" cy="{head[1]}" r="86" fill="url(#{p}_head)" opacity=".85"/>
    <circle cx="{head[0]}" cy="{head[1]}" r="30" fill="#FFFFFF" opacity=".95"/>
    <circle cx="{head[0]}" cy="{head[1]}" r="46" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5" fill="none"/>
    """
    for (sx, sy, sr, col, op) in sparkles:
        body += sparkle(sx, sy, sr, col, op, 0.17)
    return svg_doc(body, 1024, 512, d)


def build_trails():
    W, H = 1024, 512
    specs = []

    # 01 aurora ribbon
    p = "t1"
    path = "M 70 310 C 230 120 370 430 540 270 C 700 130 800 320 930 250"
    sp = [(180, 190, 22, "#FFFFFF", 0.9), (340, 380, 16, "#B9F6FF", 0.9), (520, 180, 26, "#FFFFFF", 0.85), (700, 350, 18, "#FFE38A", 0.9), (820, 190, 14, "#FFFFFF", 0.85)]
    specs.append(("trail_01_aurora_ribbon", _trail_layers(p, path, [("#22D3EE", 0), ("#6D4DFF", 0.4), ("#FF4FA8", 0.75), ("#FFD24A", 1)], "#8B5CFF", 28, (930, 250), "", sp)))

    # 02 solar flare
    p = "t2"
    path = "M 70 330 C 210 240 300 360 420 280 C 540 200 620 300 740 240 C 820 200 880 250 930 230"
    extra = ""
    rng = random.Random(12)
    for _ in range(16):
        x = rng.randint(120, 860); y = rng.randint(150, 390); r = rng.randint(4, 12)
        extra += f'<circle cx="{x}" cy="{y}" r="{r}" fill="#FFD24A" opacity="{rng.uniform(0.35, 0.85):.2f}"/>'
    sp = [(240, 200, 24, "#FFF2B8", 0.95), (470, 340, 18, "#FFE38A", 0.9), (660, 170, 26, "#FFFFFF", 0.85), (800, 320, 16, "#FFD24A", 0.9)]
    specs.append(("trail_02_solar_flare", _trail_layers(p, path, [("#FFF2B8", 0), ("#FFD24A", 0.35), ("#FF7A59", 0.7), ("#FF3F9E", 1)], "#FF7A59", 30, (930, 230), extra, sp)))

    # 03 bubble stream
    p = "t3"
    path = "M 70 290 C 250 180 380 390 560 280 C 720 180 810 300 930 250"
    extra = ""
    rng = random.Random(33)
    for _ in range(22):
        t = rng.random(); x = 90 + t * 800; y = 270 + math.sin(t * 9) * 70 + rng.uniform(-70, 70); r = rng.uniform(6, 24)
        col = rng.choice(["#B9F6FF", "#FF9AD5", "#FFFFFF", "#8B5CFF"])
        extra += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="{col}" fill-opacity=".16" stroke="{col}" stroke-opacity=".8" stroke-width="3"/><circle cx="{x - r * 0.3:.0f}" cy="{y - r * 0.3:.0f}" r="{r * 0.22:.1f}" fill="#FFFFFF" opacity=".85"/>'
    sp = [(200, 200, 20, "#FFFFFF", 0.9), (480, 360, 18, "#B9F6FF", 0.9), (720, 170, 22, "#FFFFFF", 0.85)]
    specs.append(("trail_03_bubble_stream", _trail_layers(p, path, [("#B9F6FF", 0), ("#22D3EE", 0.35), ("#6D4DFF", 0.7), ("#FF7AC8", 1)], "#22D3EE", 24, (930, 250), extra, sp)))

    # 04 galaxy dust
    p = "t4"
    path = "M 70 280 C 220 160 360 380 540 260 C 700 150 820 300 930 250"
    extra = ""
    rng = random.Random(44)
    for _ in range(46):
        t = rng.random(); x = 80 + t * 820; y = 260 + math.sin(t * 8.5) * 60 + rng.uniform(-90, 90); r = rng.uniform(1.5, 5.5)
        col = rng.choice(["#FFFFFF", "#B9A8FF", "#22D3EE", "#FF9AD5", "#FFD24A"])
        extra += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="{col}" opacity="{rng.uniform(0.4, 0.95):.2f}"/>'
    sp = [(170, 180, 26, "#FFFFFF", 0.9), (360, 370, 18, "#B9F6FF", 0.9), (560, 170, 24, "#FFE38A", 0.9), (760, 340, 20, "#FFFFFF", 0.85)]
    specs.append(("trail_04_galaxy_dust", _trail_layers(p, path, [("#B9A8FF", 0), ("#6D4DFF", 0.35), ("#3F8CFF", 0.7), ("#FF4FA8", 1)], "#6D4DFF", 26, (930, 250), extra, sp)))

    # 05 rainbow prism (multi-band)
    p = "t5"
    path = "M 70 300 C 240 140 380 420 550 270 C 710 140 810 310 930 250"
    d = _trail_defs(p, [("#6D4DFF", 0), ("#22D3EE", 0.25), ("#15D6B0", 0.45), ("#FFD24A", 0.65), ("#FF7A59", 0.82), ("#FF4FA8", 1)], "#8B5CFF")
    body = f'<path d="{path}" stroke="#FFFFFF" stroke-width="120" stroke-linecap="round" fill="none" opacity=".22" filter="url(#{p}_b1)"/>'
    bands = ["#6D4DFF", "#22D3EE", "#15D6B0", "#FFD24A", "#FF7A59", "#FF4FA8"]
    for i, col in enumerate(bands):
        off = (i - 2.5) * 15
        body += f'<path d="{path}" stroke="{col}" stroke-width="15" stroke-linecap="round" fill="none" opacity=".92" transform="translate(0 {off:.1f})"/>'
        body += f'<path d="{path}" stroke="{col}" stroke-width="26" stroke-linecap="round" fill="none" opacity=".28" filter="url(#{p}_b2)" transform="translate(0 {off:.1f})"/>'
    body += f'<path d="{path}" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" fill="none" opacity=".65" transform="translate(0 -4)"/>'
    body += f'<circle cx="930" cy="250" r="96" fill="url(#{p}_head)" opacity=".85"/><circle cx="930" cy="250" r="32" fill="#FFFFFF"/><circle cx="930" cy="250" r="48" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="5" fill="none"/>'
    for (sx, sy, sr, col, op) in [(190, 180, 24, "#FFFFFF", 0.9), (420, 380, 18, "#FFE38A", 0.9), (640, 160, 24, "#FFFFFF", 0.85), (800, 340, 16, "#B9F6FF", 0.9)]:
        body += sparkle(sx, sy, sr, col, op, 0.17)
    specs.append(("trail_05_rainbow_prism", svg_doc(body, W, H, d)))

    # 06 rose silk
    p = "t6"
    path = "M 70 320 C 220 140 360 420 540 280 C 700 150 810 320 930 250"
    path2 = "M 70 250 C 240 400 380 140 560 280 C 720 400 820 190 930 250"
    d = _trail_defs(p, [("#FFF0F8", 0), ("#FF9AD5", 0.35), ("#FF4FA8", 0.7), ("#B04DFF", 1)], "#FF4FA8")
    body = f"""
    <path d="{path}" stroke="#FF4FA8" stroke-width="86" stroke-linecap="round" fill="none" opacity=".32" filter="url(#{p}_b1)"/>
    <path d="{path2}" stroke="#B04DFF" stroke-width="60" stroke-linecap="round" fill="none" opacity=".35" filter="url(#{p}_b1)"/>
    <path d="{path}" stroke="url(#{p}_grad)" stroke-width="30" stroke-linecap="round" fill="none" opacity=".9"/>
    <path d="{path2}" stroke="url(#{p}_grad2)" stroke-width="20" stroke-linecap="round" fill="none" opacity=".8"/>
    <path d="{path}" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" fill="none" opacity=".8"/>
    <path d="{path2}" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" fill="none" opacity=".55"/>
    <circle cx="930" cy="250" r="92" fill="url(#{p}_head)" opacity=".85"/><circle cx="930" cy="250" r="30" fill="#FFFFFF"/><circle cx="930" cy="250" r="46" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="5" fill="none"/>
    """
    for (sx, sy, sr, col, op) in [(200, 200, 22, "#FFFFFF", 0.9), (480, 360, 18, "#FFE38A", 0.9), (700, 170, 24, "#FFFFFF", 0.85), (820, 340, 16, "#FF9AD5", 0.9)]:
        body += sparkle(sx, sy, sr, col, op, 0.17)
    specs.append(("trail_06_rose_silk", svg_doc(body, W, H, d)))

    # 07 electric bolt
    p = "t7"
    path = "M 70 300 L 180 220 L 270 330 L 390 200 L 500 320 L 620 190 L 740 310 L 850 220 L 930 250"
    extra = ""
    rng = random.Random(77)
    for _ in range(8):
        x = rng.randint(150, 800); y = rng.randint(160, 360)
        extra += f'<path d="M {x} {y} l 22 -26 l -8 30 l 26 -18" stroke="#B9F6FF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity=".8"/>'
    sp = [(230, 190, 20, "#FFFFFF", 0.9), (560, 350, 18, "#B9F6FF", 0.9), (780, 180, 22, "#FFFFFF", 0.85)]
    specs.append(("trail_07_electric_bolt", _trail_layers(p, path, [("#B9F6FF", 0), ("#22D3EE", 0.4), ("#3F8CFF", 0.7), ("#8B5CFF", 1)], "#22D3EE", 20, (930, 250), extra, sp)))

    # 08 gold comet
    p = "t8"
    path = "M 70 330 C 260 280 420 230 620 250 C 760 262 850 250 930 240"
    extra = ""
    rng = random.Random(88)
    for _ in range(26):
        t = rng.random(); x = 100 + t * 800; y = 300 - t * 55 + rng.uniform(-50, 50); r = rng.uniform(2, 7)
        extra += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="#FFE38A" opacity="{rng.uniform(0.45, 0.95):.2f}"/>'
    sp = [(240, 250, 26, "#FFFFFF", 0.9), (430, 300, 18, "#FFF2B8", 0.9), (640, 190, 24, "#FFFFFF", 0.85), (800, 300, 18, "#FFE38A", 0.9)]
    specs.append(("trail_08_gold_comet", _trail_layers(p, path, [("#FFF6D6", 0), ("#FFD24A", 0.35), ("#FF9A3D", 0.7), ("#FF4FA8", 1)], "#FFB13D", 32, (930, 240), extra, sp)))

    # 09 liquid ink
    p = "t9"
    path = "M 70 300 C 220 180 360 380 540 270 C 700 170 810 310 930 250"
    extra = ""
    rng = random.Random(99)
    for _ in range(14):
        t = rng.random(); x = 110 + t * 780; y = 275 + math.sin(t * 8) * 55 + rng.uniform(-45, 45); r = rng.uniform(12, 34)
        col = rng.choice(["#22D3EE", "#6D4DFF", "#FF4FA8", "#B9F6FF"])
        extra += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="{col}" opacity=".55"/><circle cx="{x - r * 0.3:.0f}" cy="{y - r * 0.35:.0f}" r="{r * 0.28:.1f}" fill="#FFFFFF" opacity=".55"/>'
    sp = [(180, 200, 20, "#FFFFFF", 0.9), (500, 360, 18, "#B9F6FF", 0.9), (740, 170, 22, "#FFFFFF", 0.85)]
    specs.append(("trail_09_liquid_ink", _trail_layers(p, path, [("#B9F6FF", 0), ("#22D3EE", 0.35), ("#6D4DFF", 0.7), ("#FF4FA8", 1)], "#6D4DFF", 34, (930, 250), extra, sp)))

    # 10 holo wave
    p = "t10"
    path = "M 70 280 C 230 150 370 400 540 270 C 700 150 810 330 930 250"
    path2 = "M 70 330 C 230 200 370 450 540 320 C 700 200 810 380 930 300"
    d = _trail_defs(p, [("#FFD24A", 0), ("#FF7AC8", 0.25), ("#8B5CFF", 0.5), ("#22D3EE", 0.75), ("#B9F6FF", 1)], "#8B5CFF")
    body = f"""
    <path d="{path}" stroke="#8B5CFF" stroke-width="90" stroke-linecap="round" fill="none" opacity=".32" filter="url(#{p}_b1)"/>
    <path d="{path}" stroke="url(#{p}_grad)" stroke-width="30" stroke-linecap="round" fill="none"/>
    <path d="{path2}" stroke="url(#{p}_grad2)" stroke-width="18" stroke-linecap="round" fill="none" opacity=".75"/>
    <path d="{path}" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" fill="none" opacity=".8"/>
    <path d="{path2}" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" fill="none" opacity=".5" stroke-dasharray="26 22"/>
    <circle cx="930" cy="250" r="94" fill="url(#{p}_head)" opacity=".85"/><circle cx="930" cy="250" r="30" fill="#FFFFFF"/><circle cx="930" cy="250" r="46" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="5" fill="none"/>
    """
    for (sx, sy, sr, col, op) in [(200, 190, 24, "#FFFFFF", 0.9), (460, 360, 18, "#FFE38A", 0.9), (680, 170, 24, "#FFFFFF", 0.85), (820, 350, 16, "#B9F6FF", 0.9)]:
        body += sparkle(sx, sy, sr, col, op, 0.17)
    specs.append(("trail_10_holo_wave", svg_doc(body, W, H, d)))

    for stem, svg in specs:
        save_vector(svg, TRAILS, stem, W, H)
    print("trails done")


# ============================================================================
# PARTICLE EFFECTS 512 x 512
# ============================================================================
def _heart(cx, cy, s, fill, op=1.0, rot=0):
    return f'<path transform="rotate({rot} {cx} {cy})" d="M {cx} {cy + s * 0.85} C {cx - s * 1.35} {cy + s * 0.05} {cx - s * 0.95} {cy - s * 0.95} {cx} {cy - s * 0.35} C {cx + s * 0.95} {cy - s * 0.95} {cx + s * 1.35} {cy + s * 0.05} {cx} {cy + s * 0.85} Z" fill="{fill}" opacity="{op}"/>'


def _note(cx, cy, s, fill, op=1.0, rot=0):
    return (
        f'<g transform="rotate({rot} {cx} {cy})" opacity="{op}">'
        f'<ellipse cx="{cx - s * 0.35}" cy="{cy + s * 0.55}" rx="{s * 0.52}" ry="{s * 0.38}" transform="rotate(-20 {cx - s * 0.35} {cy + s * 0.55})" fill="{fill}"/>'
        f'<rect x="{cx + s * 0.05}" y="{cy - s * 0.95}" width="{s * 0.18}" height="{s * 1.55}" rx="{s * 0.08}" fill="{fill}"/>'
        f'<path d="M {cx + s * 0.2} {cy - s * 0.95} C {cx + s * 0.95} {cy - s * 0.75} {cx + s * 0.95} {cy - s * 0.2} {cx + s * 0.55} {cy + s * 0.05}" stroke="{fill}" stroke-width="{s * 0.2}" stroke-linecap="round" fill="none"/>'
        "</g>"
    )


def _snowflake(cx, cy, s, col, op=0.9, rot=0):
    out = f'<g transform="rotate({rot} {cx} {cy})" opacity="{op}" stroke="{col}" stroke-linecap="round" fill="none">'
    for k in range(6):
        a = math.radians(k * 60)
        x2, y2 = cx + math.cos(a) * s, cy + math.sin(a) * s
        out += f'<line x1="{cx}" y1="{cy}" x2="{x2:.1f}" y2="{y2:.1f}" stroke-width="{max(2, s * 0.12):.1f}"/>'
        for f in (0.55, 0.8):
            bx, by = cx + math.cos(a) * s * f, cy + math.sin(a) * s * f
            for da in (-0.7, 0.7):
                out += f'<line x1="{bx:.1f}" y1="{by:.1f}" x2="{bx + math.cos(a + da) * s * 0.28:.1f}" y2="{by + math.sin(a + da) * s * 0.28:.1f}" stroke-width="{max(1.5, s * 0.08):.1f}"/>'
    out += "</g>"
    return out


def build_particle_effects():
    W = H = 512
    cx = cy = 256
    specs = []

    def wrap(p, glow, body, extra_defs=""):
        d = rad_grad(f"{p}_bg", [(0, glow, 0.55), (0.45, glow, 0.16), (1, glow, 0.0)], cx="50%", cy="50%", r="50%")
        d += blur_filter(f"{p}_b", 10) + blur_filter(f"{p}_b2", 4) + extra_defs
        full = f'<circle cx="{cx}" cy="{cy}" r="250" fill="url(#{p}_bg)"/><g filter="url(#{p}_b2)">{body}</g>'
        return svg_doc(full, W, H, d)

    # 01 sparkle burst
    p = "pf1"; rng = random.Random(101); body = ""
    for i in range(26):
        a = rng.uniform(0, math.tau); r = rng.uniform(30, 215); x = cx + math.cos(a) * r; y = cy + math.sin(a) * r
        s = rng.uniform(8, 34) * (1 - r / 320)
        col = rng.choice(["#FFFFFF", "#B9F6FF", "#FFE38A", "#FF9AD5", "#C9B8FF"])
        body += sparkle(x, y, s, col, rng.uniform(0.65, 1.0), 0.16, rot=rng.uniform(-20, 20))
    body += sparkle(cx, cy, 62, "#FFFFFF", 0.95, 0.15) + sparkle(cx, cy, 96, "#B9F6FF", 0.35, 0.12)
    specs.append(("particle_fx_01_sparkle_burst", wrap(p, "#8B5CFF", body)))

    # 02 bubble pop
    p = "pf2"; rng = random.Random(202); body = ""
    for i in range(28):
        a = rng.uniform(0, math.tau); r = rng.uniform(20, 220); x = cx + math.cos(a) * r; y = cy + math.sin(a) * r
        rad = rng.uniform(5, 26) * (1 - r / 360)
        col = rng.choice(["#B9F6FF", "#22D3EE", "#FF9AD5", "#FFFFFF", "#8B5CFF"])
        body += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rad:.1f}" fill="{col}" fill-opacity=".14" stroke="{col}" stroke-opacity=".85" stroke-width="3"/><circle cx="{x - rad * 0.32:.1f}" cy="{y - rad * 0.32:.1f}" r="{rad * 0.24:.1f}" fill="#FFFFFF" opacity=".85"/>'
    body += '<circle cx="256" cy="256" r="58" fill="#22D3EE" fill-opacity=".16" stroke="#B9F6FF" stroke-opacity=".8" stroke-width="5"/><circle cx="238" cy="236" r="16" fill="#FFFFFF" opacity=".7"/>'
    specs.append(("particle_fx_02_bubble_pop", wrap(p, "#22D3EE", body)))

    # 03 heart petals
    p = "pf3"; rng = random.Random(303); body = ""
    for i in range(20):
        a = rng.uniform(0, math.tau); r = rng.uniform(40, 210); x = cx + math.cos(a) * r; y = cy + math.sin(a) * r
        s = rng.uniform(10, 26) * (1 - r / 340)
        col = rng.choice(["#FF4FA8", "#FF7AC8", "#FF9A6A", "#FFD24A", "#FFFFFF"])
        if i % 3 == 0:
            body += _heart(x, y, s, col, 0.9, rng.uniform(-25, 25))
        else:
            body += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{s * 1.1:.1f}" ry="{s * 0.55:.1f}" transform="rotate({rng.uniform(0, 180):.0f} {x:.1f} {y:.1f})" fill="{col}" opacity=".85"/>'
    body += _heart(cx, cy, 54, "#FF4FA8", 0.95, 0) + _heart(cx - 8, cy - 8, 30, "#FFFFFF", 0.55, 0)
    specs.append(("particle_fx_03_heart_petals", wrap(p, "#FF4FA8", body)))

    # 04 star confetti
    p = "pf4"; rng = random.Random(404); body = ""
    cols = ["#FFD24A", "#FF4FA8", "#22D3EE", "#8B5CFF", "#FF7A59", "#FFFFFF", "#15D6B0"]
    for i in range(34):
        a = rng.uniform(0, math.tau); r = rng.uniform(30, 225); x = cx + math.cos(a) * r; y = cy + math.sin(a) * r
        col = rng.choice(cols)
        if i % 2 == 0:
            s = rng.uniform(10, 28) * (1 - r / 360)
            body += f'<path d="{star_path(x, y, s, s * 0.45, 5, rng.uniform(0, 6.28), 0.2)}" fill="{col}" opacity=".92"/>'
        else:
            w = rng.uniform(8, 18); h = rng.uniform(4, 9)
            body += f'<rect x="{x - w / 2:.1f}" y="{y - h / 2:.1f}" width="{w:.1f}" height="{h:.1f}" rx="3" fill="{col}" opacity=".9" transform="rotate({rng.uniform(0, 180):.0f} {x:.1f} {y:.1f})"/>'
    body += f'<path d="{star_path(cx, cy, 58, 25, 5, -math.pi / 2, 0.25)}" fill="#FFD24A" opacity=".95"/>'
    specs.append(("particle_fx_04_star_confetti", wrap(p, "#FFB13D", body)))

    # 05 snow crystal
    p = "pf5"; rng = random.Random(505); body = ""
    for i in range(14):
        a = rng.uniform(0, math.tau); r = rng.uniform(40, 205); x = cx + math.cos(a) * r; y = cy + math.sin(a) * r
        s = rng.uniform(12, 34) * (1 - r / 380)
        body += _snowflake(x, y, s, rng.choice(["#FFFFFF", "#B9F6FF", "#C9B8FF"]), rng.uniform(0.65, 0.95), rng.uniform(0, 60))
    for _ in range(26):
        a = rng.uniform(0, math.tau); r = rng.uniform(20, 230)
        body += f'<circle cx="{cx + math.cos(a) * r:.1f}" cy="{cy + math.sin(a) * r:.1f}" r="{rng.uniform(2, 5):.1f}" fill="#FFFFFF" opacity="{rng.uniform(0.4, 0.9):.2f}"/>'
    body += _snowflake(cx, cy, 62, "#FFFFFF", 0.95, 0)
    specs.append(("particle_fx_05_snow_crystal", wrap(p, "#22D3EE", body)))

    # 06 fire embers
    p = "pf6"; rng = random.Random(606); body = ""
    for i in range(44):
        a = rng.uniform(0, math.tau); r = rng.uniform(20, 220); x = cx + math.cos(a) * r; y = cy + math.sin(a) * r * 0.9
        rad = rng.uniform(2, 11) * (1 - r / 330)
        col = rng.choice(["#FFF2B8", "#FFD24A", "#FF9A3D", "#FF7A59", "#FF4FA8"])
        body += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rad:.1f}" fill="{col}" opacity="{rng.uniform(0.5, 0.95):.2f}"/>'
    for k in range(7):
        a = math.radians(k * 51.4 + 10); x = cx + math.cos(a) * 90; y = cy + math.sin(a) * 90
        body += f'<path d="M {x:.1f} {y + 26:.1f} C {x - 22:.1f} {y:.1f} {x - 6:.1f} {y - 26:.1f} {x:.1f} {y - 44:.1f} C {x + 12:.1f} {y - 22:.1f} {x + 24:.1f} {y:.1f} {x:.1f} {y + 26:.1f} Z" fill="url(#pf6_fl)" opacity=".85"/>'
    extra = lin_grad("pf6_fl", [(0, "#FFF2B8"), (0.5, "#FF9A3D"), (1, "#FF3F9E")], x1="0%", y1="0%", x2="0%", y2="100%")
    specs.append(("particle_fx_06_fire_embers", wrap(p, "#FF7A59", body, extra)))

    # 07 music notes
    p = "pf7"; rng = random.Random(707); body = ""
    for i in range(12):
        a = rng.uniform(0, math.tau); r = rng.uniform(50, 200); x = cx + math.cos(a) * r; y = cy + math.sin(a) * r
        s = rng.uniform(18, 34) * (1 - r / 400)
        body += _note(x, y, s, rng.choice(["#FFFFFF", "#B9F6FF", "#FF9AD5", "#FFE38A", "#C9B8FF"]), rng.uniform(0.75, 0.95), rng.uniform(-25, 25))
    for _ in range(14):
        a = rng.uniform(0, math.tau); r = rng.uniform(30, 220)
        body += sparkle(cx + math.cos(a) * r, cy + math.sin(a) * r, rng.uniform(6, 16), "#FFFFFF", 0.8, 0.17)
    body += _note(cx, cy, 58, "#FFFFFF", 0.95, -8)
    specs.append(("particle_fx_07_music_notes", wrap(p, "#8B5CFF", body)))

    # 08 lightning sparks
    p = "pf8"; rng = random.Random(808); body = ""
    for i in range(12):
        a = rng.uniform(0, math.tau); r = rng.uniform(60, 190); x = cx + math.cos(a) * r; y = cy + math.sin(a) * r
        pts = [(x, y)]
        for k in range(4):
            pts.append((pts[-1][0] + rng.uniform(-26, 26), pts[-1][1] + rng.uniform(-26, 26)))
        dpath = "M " + " L ".join(f"{px:.1f} {py:.1f}" for px, py in pts)
        col = rng.choice(["#B9F6FF", "#22D3EE", "#C9B8FF", "#FFFFFF"])
        body += f'<path d="{dpath}" stroke="{col}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity=".9"/>'
    for _ in range(30):
        a = rng.uniform(0, math.tau); r = rng.uniform(20, 230)
        body += f'<circle cx="{cx + math.cos(a) * r:.1f}" cy="{cy + math.sin(a) * r:.1f}" r="{rng.uniform(2, 6):.1f}" fill="#B9F6FF" opacity="{rng.uniform(0.4, 0.95):.2f}"/>'
    body += '<path d="M 256 130 L 214 262 L 262 252 L 232 390 L 318 236 L 266 246 L 300 130 Z" fill="#B9F6FF" opacity=".95"/><path d="M 256 130 L 214 262 L 262 252 L 232 390 L 318 236 L 266 246 L 300 130 Z" fill="#22D3EE" opacity=".45" filter="url(#pf8_b)"/>'
    specs.append(("particle_fx_08_lightning_sparks", wrap(p, "#22D3EE", body)))

    # 09 petal swirl
    p = "pf9"; rng = random.Random(909); body = ""
    for i in range(30):
        t = i / 30; a = t * math.tau * 2.2; r = 26 + t * 205
        x = cx + math.cos(a) * r; y = cy + math.sin(a) * r * 0.92
        s = 8 + t * 16
        col = rng.choice(["#FF4FA8", "#FF7AC8", "#FFB9E6", "#FFD24A", "#C9B8FF", "#FFFFFF"])
        body += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{s * 1.25:.1f}" ry="{s * 0.55:.1f}" transform="rotate({math.degrees(a) + 35:.0f} {x:.1f} {y:.1f})" fill="{col}" opacity="{0.55 + 0.4 * (1 - t):.2f}"/>'
    body += '<circle cx="256" cy="256" r="22" fill="#FFFFFF" opacity=".85"/>'
    specs.append(("particle_fx_09_petal_swirl", wrap(p, "#FF7AC8", body)))

    # 10 galaxy dust
    p = "pf10"; rng = random.Random(1010); body = ""
    for rr, op in [(70, 0.4), (130, 0.3), (195, 0.22)]:
        body += f'<ellipse cx="{cx}" cy="{cy}" rx="{rr}" ry="{rr * 0.55}" transform="rotate(-22 {cx} {cy})" stroke="#B9A8FF" stroke-opacity="{op}" stroke-width="3" fill="none"/>'
    for _ in range(80):
        a = rng.uniform(0, math.tau); r = rng.uniform(8, 235); x = cx + math.cos(a) * r; y = cy + math.sin(a) * r
        col = rng.choice(["#FFFFFF", "#B9A8FF", "#22D3EE", "#FF9AD5", "#FFD24A"])
        body += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rng.uniform(1.5, 5.5):.1f}" fill="{col}" opacity="{rng.uniform(0.35, 0.95):.2f}"/>'
    for _ in range(8):
        a = rng.uniform(0, math.tau); r = rng.uniform(40, 200)
        body += sparkle(cx + math.cos(a) * r, cy + math.sin(a) * r, rng.uniform(10, 26), rng.choice(["#FFFFFF", "#FFE38A", "#B9F6FF"]), 0.9, 0.17)
    body += '<ellipse cx="256" cy="256" rx="90" ry="46" transform="rotate(-22 256 256)" fill="#8B5CFF" opacity=".35" filter="url(#pf10_b)"/>'
    specs.append(("particle_fx_10_galaxy_dust", wrap(p, "#6D4DFF", body)))

    for stem, svg in specs:
        save_vector(svg, PEFF, stem, W, H)
    print("particle effects done")


# ============================================================================
# HIT RINGS 512 x 512
# ============================================================================
def _arc(cx, cy, r, a0, a1):
    x0, y0 = cx + math.cos(math.radians(a0)) * r, cy + math.sin(math.radians(a0)) * r
    x1, y1 = cx + math.cos(math.radians(a1)) * r, cy + math.sin(math.radians(a1)) * r
    large = 1 if (a1 - a0) % 360 > 180 else 0
    return f"M {x0:.1f} {y0:.1f} A {r} {r} 0 {large} 1 {x1:.1f} {y1:.1f}"


def build_hit_rings():
    W = H = 512
    cx = cy = 256
    R = 186
    specs = []

    def ring_defs(p, stops, glow, blur=14):
        d = lin_grad(f"{p}_g", [(o, c) for c, o in stops], x1="0%", y1="0%", x2="100%", y2="100%")
        d += lin_grad(f"{p}_g2", [(o, c) for c, o in reversed(stops)], x1="0%", y1="0%", x2="100%", y2="100%")
        d += blur_filter(f"{p}_b", blur)
        return d

    def base_ring(p, stops, glow, width=22, dash=None, r=R):
        d = ring_defs(p, stops, glow)
        da = f' stroke-dasharray="{dash}"' if dash else ""
        body = f"""
        <circle cx="{cx}" cy="{cy}" r="{r}" stroke="{glow}" stroke-width="{width + 22}" opacity=".35" filter="url(#{p}_b)" fill="none"/>
        <circle cx="{cx}" cy="{cy}" r="{r}" stroke="url(#{p}_g)" stroke-width="{width}" fill="none"{da}/>
        <circle cx="{cx}" cy="{cy}" r="{r - width * 0.62:.0f}" stroke="#FFFFFF" stroke-opacity=".28" stroke-width="3" fill="none"/>
        <circle cx="{cx}" cy="{cy}" r="{r + width * 0.62:.0f}" stroke="#FFFFFF" stroke-opacity=".2" stroke-width="2.5" fill="none"/>
        """
        return d, body

    # 01 neon ring
    p = "hr1"; d, b = base_ring(p, [("#22D3EE", 0), ("#6D4DFF", 0.5), ("#FF4FA8", 1)], "#8B5CFF", 24)
    for ang in (0, 90, 180, 270):
        a = math.radians(ang); x = cx + math.cos(a) * R; y = cy + math.sin(a) * R
        b += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="15" fill="#FFFFFF"/><circle cx="{x:.1f}" cy="{y:.1f}" r="24" stroke="#B9F6FF" stroke-opacity=".7" stroke-width="3" fill="none"/>'
    for (sx, sy, sr) in [(110, 120, 22), (400, 140, 16), (390, 390, 22), (120, 390, 16)]:
        b += sparkle(sx, sy, sr, "#FFFFFF", 0.9, 0.17)
    specs.append(("hit_ring_01_neon_ring", svg_doc(b, W, H, d)))

    # 02 holo ring
    p = "hr2"; d, b = base_ring(p, [("#FFD24A", 0), ("#FF7AC8", 0.3), ("#8B5CFF", 0.55), ("#22D3EE", 0.8), ("#B9F6FF", 1)], "#B18CFF", 22, dash="78 24")
    b += f'<circle cx="{cx}" cy="{cy}" r="{R - 34}" stroke="url(#{p}_g2)" stroke-width="6" fill="none" opacity=".8" stroke-dasharray="14 18"/>'
    for ang in (45, 135, 225, 315):
        a = math.radians(ang); x = cx + math.cos(a) * R; y = cy + math.sin(a) * R
        b += f'<path d="{star_path(x, y, 20, 8, 4, -math.pi / 2, 0.3)}" fill="#FFFFFF"/>'
    specs.append(("hit_ring_02_holo_ring", svg_doc(b, W, H, d)))

    # 03 gold ring
    p = "hr3"; d, b = base_ring(p, [("#FFF6D6", 0), ("#FFD24A", 0.45), ("#FF9A3D", 0.8), ("#FF4FA8", 1)], "#FFB13D", 20)
    b += f'<circle cx="{cx}" cy="{cy}" r="{R - 28}" stroke="url(#{p}_g)" stroke-width="6" fill="none" opacity=".85"/>'
    for k in range(12):
        a = math.radians(k * 30); r0, r1 = R + 26, R + 44
        b += f'<line x1="{cx + math.cos(a) * r0:.1f}" y1="{cy + math.sin(a) * r0:.1f}" x2="{cx + math.cos(a) * r1:.1f}" y2="{cy + math.sin(a) * r1:.1f}" stroke="#FFE38A" stroke-width="5" stroke-linecap="round"/>'
    for ang in (0, 90, 180, 270):
        a = math.radians(ang); x = cx + math.cos(a) * R; y = cy + math.sin(a) * R
        b += f'<path d="{star_path(x, y, 24, 10, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" stroke="#FFD24A" stroke-width="3"/>'
    specs.append(("hit_ring_03_gold_ring", svg_doc(b, W, H, d)))

    # 04 rose ring
    p = "hr4"; d, b = base_ring(p, [("#FFF0F8", 0), ("#FF9AD5", 0.4), ("#FF4FA8", 0.75), ("#B04DFF", 1)], "#FF4FA8", 22)
    for k in range(8):
        a = math.radians(k * 45 + 22.5); x = cx + math.cos(a) * (R + 34); y = cy + math.sin(a) * (R + 34)
        b += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="24" ry="11" transform="rotate({k * 45 + 22.5 + 90:.0f} {x:.1f} {y:.1f})" fill="#FF9AD5" opacity=".85" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="2"/>'
    for (sx, sy, sr) in [(120, 130, 20), (392, 128, 26), (390, 386, 18), (118, 384, 22)]:
        b += sparkle(sx, sy, sr, "#FFFFFF", 0.9, 0.17)
    specs.append(("hit_ring_04_rose_ring", svg_doc(b, W, H, d)))

    # 05 aqua ring
    p = "hr5"; d, b = base_ring(p, [("#B9F6FF", 0), ("#22D3EE", 0.45), ("#3F8CFF", 0.8), ("#6D4DFF", 1)], "#22D3EE", 22)
    b += f'<circle cx="{cx}" cy="{cy}" r="{R - 32}" stroke="#B9F6FF" stroke-opacity=".7" stroke-width="5" fill="none" stroke-dasharray="6 16" stroke-linecap="round"/>'
    rng = random.Random(55)
    for _ in range(14):
        a = rng.uniform(0, math.tau); r = R + rng.uniform(24, 54); rad = rng.uniform(5, 16)
        x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        b += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rad:.1f}" fill="#B9F6FF" fill-opacity=".16" stroke="#B9F6FF" stroke-opacity=".85" stroke-width="3"/><circle cx="{x - rad * 0.3:.1f}" cy="{y - rad * 0.3:.1f}" r="{rad * 0.25:.1f}" fill="#FFFFFF" opacity=".85"/>'
    specs.append(("hit_ring_05_aqua_ring", svg_doc(b, W, H, d)))

    # 06 prism ring
    p = "hr6"; d = ring_defs(p, [("#FFFFFF", 0), ("#FFFFFF", 1)], "#B18CFF", 14)
    cols = ["#6D4DFF", "#22D3EE", "#15D6B0", "#FFD24A", "#FF7A59", "#FF4FA8"]
    b = f'<circle cx="{cx}" cy="{cy}" r="{R}" stroke="#B18CFF" stroke-width="46" opacity=".3" filter="url(#{p}_b)" fill="none"/>'
    for i, col in enumerate(cols):
        a0 = i * 60 + 4; a1 = (i + 1) * 60 - 4
        b += f'<path d="{_arc(cx, cy, R, a0, a1)}" stroke="{col}" stroke-width="24" stroke-linecap="round" fill="none"/>'
        b += f'<path d="{_arc(cx, cy, R, a0 + 8, a1 - 8)}" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="5" stroke-linecap="round" fill="none"/>'
    b += f'<circle cx="{cx}" cy="{cy}" r="{R - 34}" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="3" fill="none"/>'
    specs.append(("hit_ring_06_prism_ring", svg_doc(b, W, H, d)))

    # 07 chrome ring
    p = "hr7"
    d = lin_grad(f"{p}_g", [(0, "#FFFFFF"), (0.2, "#B9F6FF"), (0.42, "#6D4DFF"), (0.58, "#FF4FA8"), (0.78, "#FFD24A"), (1, "#FFFFFF")], x1="0%", y1="0%", x2="100%", y2="100%")
    d += blur_filter(f"{p}_b", 14)
    b = f"""
    <circle cx="{cx}" cy="{cy}" r="{R}" stroke="#8B5CFF" stroke-width="48" opacity=".32" filter="url(#{p}_b)" fill="none"/>
    <circle cx="{cx}" cy="{cy}" r="{R}" stroke="url(#{p}_g)" stroke-width="30" fill="none"/>
    <path d="{_arc(cx, cy, R, 200, 320)}" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" fill="none" opacity=".85"/>
    <path d="{_arc(cx, cy, R, 20, 140)}" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" fill="none" opacity=".55"/>
    <path d="{_arc(cx, cy, R, 40, 90)}" stroke="#0A0618" stroke-width="10" stroke-linecap="round" fill="none" opacity=".3"/>
    <circle cx="{cx}" cy="{cy}" r="{R - 26}" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="3" fill="none"/>
    <circle cx="{cx}" cy="{cy}" r="{R + 26}" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="3" fill="none"/>
    """
    for ang in (0, 90, 180, 270):
        a = math.radians(ang); x = cx + math.cos(a) * R; y = cy + math.sin(a) * R
        b += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="12" fill="#FFFFFF" stroke="#B9F6FF" stroke-width="4"/>'
    specs.append(("hit_ring_07_chrome_ring", svg_doc(b, W, H, d)))

    # 08 pulse ring
    p = "hr8"; d, b = base_ring(p, [("#B9F6FF", 0), ("#22D3EE", 0.35), ("#8B5CFF", 0.7), ("#FF4FA8", 1)], "#8B5CFF", 20)
    for rr, op, w in [(R + 36, 0.5, 5), (R + 58, 0.28, 4), (R - 38, 0.45, 4)]:
        b += f'<circle cx="{cx}" cy="{cy}" r="{rr}" stroke="#B9F6FF" stroke-opacity="{op}" stroke-width="{w}" fill="none" stroke-dasharray="4 14" stroke-linecap="round"/>'
    for ang in (0, 90, 180, 270):
        a = math.radians(ang); x = cx + math.cos(a) * R; y = cy + math.sin(a) * R
        b += f'<path d="M {x:.1f} {y - 20:.1f} L {x + 16:.1f} {y:.1f} L {x:.1f} {y + 20:.1f} L {x - 16:.1f} {y:.1f} Z" fill="#FFFFFF"/>'
    specs.append(("hit_ring_08_pulse_ring", svg_doc(b, W, H, d)))

    # 09 flame ring
    p = "hr9"; d, b = base_ring(p, [("#FFF2B8", 0), ("#FFD24A", 0.3), ("#FF7A59", 0.65), ("#FF3F9E", 1)], "#FF7A59", 22)
    for k in range(16):
        a = math.radians(k * 22.5); x = cx + math.cos(a) * (R + 30); y = cy + math.sin(a) * (R + 30)
        b += f'<path d="M {x:.1f} {y + 18:.1f} C {x - 14:.1f} {y:.1f} {x - 4:.1f} {y - 18:.1f} {x:.1f} {y - 32:.1f} C {x + 8:.1f} {y - 16:.1f} {x + 16:.1f} {y:.1f} {x:.1f} {y + 18:.1f} Z" fill="#FFD24A" opacity=".85" transform="rotate({k * 22.5 + 90:.0f} {x:.1f} {y:.1f})"/>'
    specs.append(("hit_ring_09_flame_ring", svg_doc(b, W, H, d)))

    # 10 cosmic ring
    p = "hr10"; d, b = base_ring(p, [("#B9A8FF", 0), ("#6D4DFF", 0.4), ("#3F8CFF", 0.7), ("#FF4FA8", 1)], "#6D4DFF", 24)
    b += f'<circle cx="{cx}" cy="{cy}" r="{R - 32}" stroke="#FFD24A" stroke-opacity=".75" stroke-width="4" fill="none" stroke-dasharray="2 14" stroke-linecap="round"/>'
    rng = random.Random(1010)
    for _ in range(18):
        a = rng.uniform(0, math.tau); r = R + rng.uniform(-10, 42)
        b += sparkle(cx + math.cos(a) * r, cy + math.sin(a) * r, rng.uniform(7, 18), rng.choice(["#FFFFFF", "#FFE38A", "#B9F6FF"]), 0.9, 0.17)
    for ang in (45, 135, 225, 315):
        a = math.radians(ang); x = cx + math.cos(a) * R; y = cy + math.sin(a) * R
        b += f'<path d="{star_path(x, y, 22, 9, 5, -math.pi / 2, 0.25)}" fill="#FFFFFF" stroke="#FFD24A" stroke-width="2.5"/>'
    specs.append(("hit_ring_10_cosmic_ring", svg_doc(b, W, H, d)))

    for stem, svg in specs:
        save_vector(svg, RINGS, stem, W, H)
    print("hit rings done")


# ============================================================================
# PREVIEWS
# ============================================================================
def _preview_bg(W, H):
    return make_bg(W, H, top="#140B2E", bottom="#05030E", glows=[(0.08, 0.05, 0.5, "#5B2BFF", 0.22), (0.92, 0.45, 0.45, "#FF3F9E", 0.12), (0.55, 0.95, 0.45, "#22D3EE", 0.10)])


def _place(canvas, path, x, y, w, h, label=None, label_size=15):
    im = Image.open(path).convert("RGBA").resize((int(w), int(h)), Image.Resampling.LANCZOS)
    canvas.alpha_composite(im, (int(x), int(y)))
    if label:
        d = ImageDraw.Draw(canvas)
        d.text((x + w / 2, y + h + 10), label, font=font("manrope", label_size, "SemiBold"), fill=(204, 194, 236, 195), anchor="ma")


def build_cosmetics_previews():
    # trails overview
    W, H = 1920, 1560
    c = _preview_bg(W, H)
    draw_header(c, "Cosmetics  /  Trails", "Luminous Trails", "10 traînées lumineuses 1024 × 512 px — PNG transparent + sources SVG.", accent="#FF4FA8", x=64, y=42)
    names = ["Aurora Ribbon", "Solar Flare", "Bubble Stream", "Galaxy Dust", "Rainbow Prism", "Rose Silk", "Electric Bolt", "Gold Comet", "Liquid Ink", "Holo Wave"]
    files = sorted(TRAILS.glob("trail_*.png"))
    for i, f in enumerate(files):
        r, col = divmod(i, 2)
        x = 64 + col * 910
        y = 180 + r * 262
        _place(c, f, x, y, 880, 220, f"{i + 1:02d}  {names[i]}")
    c.convert("RGB").save(PREVIEWS / "cosmetics_trails.jpg", quality=93, optimize=True, progressive=True, subsampling=1)

    # particle effects overview
    W, H = 1920, 1320
    c = _preview_bg(W, H)
    draw_header(c, "Cosmetics  /  Particle Effects", "Particle Effects", "10 effets de particules 512 × 512 px — PNG transparent + sources SVG.", accent="#22D3EE", x=64, y=42)
    names = ["Sparkle Burst", "Bubble Pop", "Heart Petals", "Star Confetti", "Snow Crystal", "Fire Embers", "Music Notes", "Lightning Sparks", "Petal Swirl", "Galaxy Dust"]
    files = sorted(PEFF.glob("particle_fx_*.png"))
    cw = (W - 128 - 4 * 18) / 5
    for i, f in enumerate(files):
        r, col = divmod(i, 5)
        x = 64 + col * (cw + 18)
        y = 180 + r * 540
        _place(c, f, x, y, cw, cw, f"{i + 1:02d}  {names[i]}")
    c.convert("RGB").save(PREVIEWS / "cosmetics_particle_effects.jpg", quality=93, optimize=True, progressive=True, subsampling=1)

    # hit rings overview
    W, H = 1920, 1320
    c = _preview_bg(W, H)
    draw_header(c, "Cosmetics  /  Hit Rings", "Reception Rings", "10 anneaux de réception 512 × 512 px — PNG transparent + sources SVG.", accent="#FFD24A", x=64, y=42)
    names = ["Neon Ring", "Holo Ring", "Gold Ring", "Rose Ring", "Aqua Ring", "Prism Ring", "Chrome Ring", "Pulse Ring", "Flame Ring", "Cosmic Ring"]
    files = sorted(RINGS.glob("hit_ring_*.png"))
    for i, f in enumerate(files):
        r, col = divmod(i, 5)
        x = 64 + col * (cw + 18)
        y = 180 + r * 540
        _place(c, f, x, y, cw, cw, f"{i + 1:02d}  {names[i]}")
    c.convert("RGB").save(PREVIEWS / "cosmetics_hit_rings.jpg", quality=93, optimize=True, progressive=True, subsampling=1)


# ============================================================================
# THEMES
# ============================================================================
THEME_DEFS = [
    {
        "folder": "theme_01_aurora_dream", "name": "Aurora Dream", "tagline": "Liquid Dreams • glass irisé & rubans aurora",
        "bg": "bg_01_liquid_dreams.png", "skin": "skin_01_holo_dream.png", "trail": "trail_01_aurora_ribbon.png",
        "ring": "hit_ring_01_neon_ring.png", "particles": "particle_fx_01_sparkle_burst.png",
        "button": "btn_primary_normal.png", "card": "card_song.png", "bar": "progress_fill_violet.png",
        "badge": "badge_new.png", "score": "score_plate.png",
        "palette": ["#7C4DFF", "#22D3EE", "#FF4FA8", "#FFD84D", "#FFF6FF", "#070614"],
        "desc": "Thème onirique et liquide : dégradés violet/cyan, rubans aurora et reflets nacrés.",
    },
    {
        "folder": "theme_02_neon_galaxy", "name": "Neon Galaxy", "tagline": "Neon Galaxy • poussière d'étoiles & cosmic glow",
        "bg": "bg_02_neon_galaxy.png", "skin": "skin_16_jelly_galaxy.png", "trail": "trail_04_galaxy_dust.png",
        "ring": "hit_ring_10_cosmic_ring.png", "particles": "particle_fx_10_galaxy_dust.png",
        "button": "btn_accent_normal.png", "card": "card_reward.png", "bar": "progress_fill_sunset.png",
        "badge": "badge_hot.png", "score": "score_plate.png",
        "palette": ["#6D4DFF", "#3F8CFF", "#FF4FA8", "#FFD24A", "#FFF6FF", "#070614"],
        "desc": "Thème spatial profond : nébuleuses, planètes, poussière d'étoiles et accents rose/corail.",
    },
    {
        "folder": "theme_03_crystal_frost", "name": "Crystal Frost", "tagline": "Crystal World • glace holographique & reflets prismatiques",
        "bg": "bg_03_crystal_world.png", "skin": "skin_07_glass_glacier.png", "trail": "trail_10_holo_wave.png",
        "ring": "hit_ring_02_holo_ring.png", "particles": "particle_fx_05_snow_crystal.png",
        "button": "btn_secondary_normal.png", "card": "card_profile.png", "bar": "progress_fill_cyan.png",
        "badge": "badge_ss.png", "score": "score_plate.png",
        "palette": ["#22D3EE", "#B9F6FF", "#8B5CFF", "#FF4FA8", "#FFF6FF", "#070614"],
        "desc": "Thème cristallin : structures de glace, verre glacier et éclats holographiques cyan/violet.",
    },
    {
        "folder": "theme_04_cyber_pulse", "name": "Cyber Pulse", "tagline": "Cyber Space • géométrie futuriste & éclairs énergétiques",
        "bg": "bg_06_cyber_space.png", "skin": "skin_20_energy_aurora.png", "trail": "trail_07_electric_bolt.png",
        "ring": "hit_ring_08_pulse_ring.png", "particles": "particle_fx_08_lightning_sparks.png",
        "button": "btn_primary_normal.png", "card": "card_song.png", "bar": "progress_fill_rainbow.png",
        "badge": "badge_fc.png", "score": "score_plate.png",
        "palette": ["#22D3EE", "#8B5CFF", "#FF4FA8", "#FFD24A", "#FFF6FF", "#070614"],
        "desc": "Thème cyber : portails géométriques, lignes de grille, éclairs cyan et énergie interne.",
    },
]


def _find_asset(rel):
    """Resolve a source asset by basename across known folders."""
    for base in [OUT / "Backgrounds", OUT / "Cosmetics/Skins/Balls", OUT / "Cosmetics/Trails", OUT / "Cosmetics/HitRings", OUT / "Cosmetics/ParticleEffects", OUT / "UI/Buttons", OUT / "UI/Cards", OUT / "UI/Progress", OUT / "UI/Badges", OUT / "UI/Score"]:
        p = base / rel
        if p.exists():
            return p
    raise FileNotFoundError(rel)


def build_themes():
    for t in THEME_DEFS:
        d = THEMES / t["folder"]
        ensure_dirs(d)
        mapping = {
            "background.png": t["bg"], "skin.png": t["skin"], "trail.png": t["trail"], "hit_ring.png": t["ring"],
            "particles.png": t["particles"], "button.png": t["button"], "card.png": t["card"], "bar.png": t["bar"],
            "badge.png": t["badge"], "score_plate.png": t["score"],
        }
        for dst, src in mapping.items():
            shutil.copyfile(_find_asset(src), d / dst)
        write_json(d / "theme.json", {
            "id": t["folder"], "name": t["name"], "tagline": t["tagline"], "description": t["desc"],
            "palette": t["palette"],
            "assets": {
                "background": {"file": "background.png", "size": [1920, 1080], "source": t["bg"]},
                "skin": {"file": "skin.png", "size": [512, 512], "source": t["skin"]},
                "trail": {"file": "trail.png", "size": [1024, 512], "source": t["trail"]},
                "hit_ring": {"file": "hit_ring.png", "size": [512, 512], "source": t["ring"]},
                "particles": {"file": "particles.png", "size": [512, 512], "source": t["particles"]},
                "button": {"file": "button.png", "size": [720, 200], "source": t["button"]},
                "card": {"file": "card.png", "source": t["card"]},
                "bar": {"file": "bar.png", "size": [900, 64], "source": t["bar"]},
                "badge": {"file": "badge.png", "size": [320, 128], "source": t["badge"]},
                "score_plate": {"file": "score_plate.png", "size": [720, 220], "source": t["score"]},
            },
        })
        build_theme_preview(t, d)
    print("themes done")


def build_theme_preview(t, d):
    W, H = 1600, 900
    bg = Image.open(d / "background.png").convert("RGBA").resize((W, H), Image.Resampling.LANCZOS)
    # darken left/bottom for legibility
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    arr = Image.new("RGBA", (W, H), (7, 4, 18, 0))
    import numpy as np
    a = np.zeros((H, W, 4), dtype=np.uint8)
    x = np.linspace(0, 1, W, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    a[..., 0] = 7; a[..., 1] = 4; a[..., 2] = 18
    a[..., 3] = (np.clip(0.78 - 0.45 * x + 0.25 * y, 0, 0.86) * 255).astype(np.uint8)
    canvas = Image.alpha_composite(bg, Image.fromarray(a, "RGBA"))
    # place skin, trail, ring, particles
    skin = Image.open(d / "skin.png").convert("RGBA").resize((380, 380), Image.Resampling.LANCZOS)
    ring = Image.open(d / "hit_ring.png").convert("RGBA").resize((430, 430), Image.Resampling.LANCZOS)
    canvas.alpha_composite(ring, (1050, 120))
    canvas.alpha_composite(skin, (1075, 145))
    trail = Image.open(d / "trail.png").convert("RGBA").resize((620, 310), Image.Resampling.LANCZOS)
    canvas.alpha_composite(trail, (900, 520))
    part = Image.open(d / "particles.png").convert("RGBA").resize((250, 250), Image.Resampling.LANCZOS)
    canvas.alpha_composite(part, (1320, 40))
    # UI strip bottom-left
    btn = Image.open(d / "button.png").convert("RGBA").resize((300, 83), Image.Resampling.LANCZOS)
    card = Image.open(d / "card.png").convert("RGBA")
    card.thumbnail((280, 220), Image.Resampling.LANCZOS)
    bar = Image.open(d / "bar.png").convert("RGBA").resize((300, 21), Image.Resampling.LANCZOS)
    badge = Image.open(d / "badge.png").convert("RGBA").resize((130, 52), Image.Resampling.LANCZOS)
    score = Image.open(d / "score_plate.png").convert("RGBA").resize((300, 92), Image.Resampling.LANCZOS)
    canvas.alpha_composite(btn, (64, 760))
    canvas.alpha_composite(card, (390, 640))
    canvas.alpha_composite(bar, (64, 720))
    canvas.alpha_composite(badge, (64, 660))
    canvas.alpha_composite(score, (64, 560))
    # typography overlay via SVG
    defs = lin_grad("tp_fill", [(0, "#FFFFFF"), (0.6, "#FFE6FA"), (1, "#C6F6FF")], x1="0%", y1="0%", x2="100%", y2="20%")
    defs += lin_grad("tp_bar", [(0, t["palette"][0]), (0.5, t["palette"][2]), (1, t["palette"][1])], x1="0%", y1="0%", x2="100%", y2="0%")
    defs += blur_filter("tp_sh", 10)
    ty = text_group("PULSE  /  THEME", "manrope", "Bold", 20, 64, 70, "#D9CCFF", spacing=5)
    ty += text_group(t["name"], "unbounded", "Black", 82, 64, 180, "url(#tp_fill)", spacing=2)
    ty += '<rect x="64" y="204" width="360" height="7" rx="3.5" fill="url(#tp_bar)"/>'
    ty += text_group(t["tagline"], "manrope", "Medium", 22, 64, 252, "#E4DAFF")
    ty += text_group(t["desc"], "manrope", "Medium", 19, 64, 292, "#C9BCEB")
    # palette dots
    for i, col in enumerate(t["palette"]):
        ty += f'<circle cx="{84 + i * 44}" cy="342" r="16" fill="{col}" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="2"/>'
    ty += text_group("PULSE  •  THEME COLLECTION  /  04", "manrope", "SemiBold", 16, W - 48, H - 32, "#D2C5F5", anchor="end", spacing=2)
    from common import svg_to_png_bytes
    import io
    ov_img = Image.open(io.BytesIO(svg_to_png_bytes(svg_doc(ty, W, H, defs), W, H))).convert("RGBA")
    canvas.alpha_composite(ov_img)
    canvas.convert("RGB").save(d / "theme_preview.jpg", quality=93, optimize=True, progressive=True, subsampling=1)


def build_themes_overview():
    W, H = 1920, 1500
    c = _preview_bg(W, H)
    draw_header(c, "Cosmetics  /  Themes", "4 Complete Visual Themes", "Chaque thème : fond 1920 × 1080, skin, traînée, anneau, particules, bouton, carte, barre, badge, plaque score, theme.json + aperçu.", accent="#FFD24A", x=64, y=42)
    for i, t in enumerate(THEME_DEFS):
        d = THEMES / t["folder"]
        r, col = divmod(i, 2)
        x = 64 + col * 910
        y = 180 + r * 640
        im = Image.open(d / "theme_preview.jpg").convert("RGB").resize((880, 495), Image.Resampling.LANCZOS)
        c.paste(im, (x, y))
        dr = ImageDraw.Draw(c)
        dr.rounded_rectangle([x - 2, y - 2, x + 882, y + 497], radius=18, outline=(255, 255, 255, 40), width=2)
        dr.text((x + 4, y + 512), f"{i + 1:02d}  {t['name']}", font=font("outfit", 28, "Bold"), fill=(255, 255, 255, 240))
        dr.text((x + 4, y + 550), t["tagline"], font=font("manrope", 16, "Medium"), fill=(204, 194, 236, 190))
    c.convert("RGB").save(PREVIEWS / "cosmetics_themes.jpg", quality=93, optimize=True, progressive=True, subsampling=1)


def build_all():
    build_trails()
    build_particle_effects()
    build_hit_rings()
    build_themes()
    build_cosmetics_previews()
    build_themes_overview()
    print("cosmetics done")


if __name__ == "__main__":
    build_all()
