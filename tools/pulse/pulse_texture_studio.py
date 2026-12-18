#!/usr/bin/env python3
"""PULSE Texture Studio — standalone procedural texture generator (PULSE style).

Generates new assets that follow the PULSE art direction:
  - glossy 3D-style orbs (glass, chrome, jelly, energy, holo, liquid)
  - seamless 512x512 surface textures for the 6 material families
  - SVG + PNG trails, reception rings and particle bursts from a palette
  - a contact-sheet preview and a JSON manifest

Dependencies: pillow, numpy (optional: resvg-py for SVG rasterisation).
CLI:
  python pulse_texture_studio.py --out MY_PACK --theme aurora --seed 42 --size 768 --count 6
  python pulse_texture_studio.py --out MY_PACK --palette "#7C4DFF,#22D3EE,#FF4FA8,#FFD84D,#FFF6FF,#070614"
  python pulse_texture_studio.py --out MY_PACK --only orbs,tiles
"""
from __future__ import annotations

import argparse
import json
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# ----------------------------------------------------------------------------
# Themes and colour helpers
# ----------------------------------------------------------------------------
THEMES = {
    "pulse": ["#7C4DFF", "#22D3EE", "#FF4FA8", "#FFD84D", "#FFF6FF", "#070614"],
    "aurora": ["#6D4DFF", "#2DE2E6", "#FF5FA2", "#FFB547", "#F4F0FF", "#080624"],
    "sunset": ["#FF4F6E", "#FF8A4C", "#FFD24A", "#FF4FA8", "#FFF6E8", "#1A0614"],
    "ocean": ["#2F4DFF", "#1FE7F2", "#54F2D0", "#8B7CFF", "#E8FBFF", "#03102A"],
    "candy": ["#FF3F9E", "#FF7AC8", "#FFD24A", "#4CE0FF", "#FFF6FF", "#1B0620"],
    "galaxy": ["#5B2BFF", "#3F8CFF", "#FF4FA8", "#FFD24A", "#EDE6FF", "#07040F"],
}
MATERIALS = ["glass", "chrome", "jelly", "energy", "holo", "liquid"]
SHAPES = ["sphere", "squish", "pebble", "wavy", "dewdrop"]


def hexc(h: str) -> np.ndarray:
    h = h.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32) / 255.0


def resolve_palette(palette: list[str]) -> dict:
    p = list(palette)
    while len(p) < 6:
        p.append(p[-1])
    return {
        "primary": hexc(p[0]), "secondary": hexc(p[1]), "accent": hexc(p[2]),
        "warm": hexc(p[3]), "pearl": hexc(p[4]), "deep": hexc(p[5]),
        "hex": p[:6],
    }


def mixc(a, b, t):
    t = np.asarray(t, dtype=np.float32)
    if t.ndim == 2:
        t = t[..., None]
    return a * (1.0 - t) + b * t


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-9), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def periodic_noise(size: int, seed: int, beta: float = 2.2) -> np.ndarray:
    """Seamless multi-scale noise in [0, 1] via 1/f^beta spectrum."""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.fftfreq(size)[None, :]
    f = np.sqrt(fx * fx + fy * fy)
    amp = 1.0 / np.maximum(f, 1.0 / size) ** (beta / 2.0)
    amp[0, 0] = 0.0
    phase = rng.uniform(0.0, 2.0 * math.pi, (size, size))
    n = np.fft.irfft2(amp * np.exp(1j * phase), s=(size, size)).astype(np.float32)
    lo, hi = np.percentile(n, [1, 99])
    return np.clip((n - lo) / (hi - lo + 1e-9), 0.0, 1.0)


def _palette_ramp(t, cols):
    """Blend through a list of RGB colours with t in [0,1]."""
    t = np.clip(t, 0.0, 1.0) * (len(cols) - 1)
    i0 = np.floor(t).astype(np.int32)
    i0 = np.clip(i0, 0, len(cols) - 2)
    f = (t - i0)[..., None]
    arr = np.stack(cols, 0)
    return arr[i0] * (1.0 - f) + arr[i0 + 1] * f


def _save_rgba(arr, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")
    img.save(path, optimize=True)


# ----------------------------------------------------------------------------
# Orb renderer
# ----------------------------------------------------------------------------
def render_orb(size: int, material: str, pal: dict, seed: int, shape: str = "sphere") -> np.ndarray:
    """Render one RGBA orb. Returns float array (size, size, 4) in straight alpha."""
    S = int(size)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = (xx + 0.5) / S * 2.0 - 1.0
    v = (yy + 0.5) / S * 2.0 - 1.0
    R0 = 0.78
    theta = np.arctan2(v, u)
    sx, sy = 1.0, 1.0
    if shape == "squish":
        sx, sy = 1.07, 0.93
    elif shape == "dewdrop":
        sx, sy = 0.97, 1.05
    px, py = u / sx, v / sy
    r = np.sqrt(px * px + py * py)
    rr = r / R0
    if shape == "pebble":
        rr = rr * (1.0 - 0.04 * np.cos(3.0 * theta + 0.6) - 0.018 * np.cos(4.0 * theta - 0.4))
    elif shape == "wavy":
        rr = rr * (1.0 + 0.03 * np.sin(4.0 * theta + 0.7) + 0.016 * np.sin(5.0 * theta - 0.3))
    inside = smoothstep(1.012, 0.985, rr)
    nx = np.clip(px / R0, -1.2, 1.2)
    ny = np.clip(py / R0, -1.2, 1.2)
    nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.0, 1.0))
    n = np.stack([nx, ny, nz], -1)
    n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)

    L = np.array([-0.52, -0.62, 0.59], dtype=np.float32)
    L = L / np.linalg.norm(L)
    Hv = L + np.array([0.0, 0.0, 1.0], dtype=np.float32)
    Hv = Hv / np.linalg.norm(Hv)
    diff = np.clip((n * L).sum(-1), 0.0, 1.0)
    ndh = np.clip((n * Hv).sum(-1), 0.0, 1.0)
    rim = np.clip(1.0 - nz, 0.0, 1.0) ** 2.1
    fres = np.clip(1.0 - nz, 0.0, 1.0) ** 3.6

    noise = periodic_noise(S, seed, 3.4)
    noise_b = periodic_noise(S, seed + 17, 3.8)
    # smooth periodic domain warp for organic flows
    wu = u + (noise - 0.5) * 0.34
    wv = v + (noise_b - 0.5) * 0.34

    c1, c2, c3, c4, pearl, deep = pal["primary"], pal["secondary"], pal["accent"], pal["warm"], pal["pearl"], pal["deep"]

    if material == "glass":
        flow = 0.5 + 0.5 * np.sin(wu * 1.7 + wv * 1.2 + 0.5 + (noise_b - 0.5) * 1.4)
        base = _palette_ramp(flow, [c1, mixc(c1, c2, 0.55), c2, mixc(c2, pearl, 0.55), c3])
        swirl = smoothstep(0.62, 0.95, noise_b)
        col = mixc(base, pearl, swirl[..., None] * 0.20)
        # caustic hot spot (refracted light at bottom-right)
        caust = np.exp(-(((u - 0.26) / 0.24) ** 2 + ((v - 0.34) / 0.18) ** 2))
        col = col + c4 * caust[..., None] * 0.40
        col = col * (0.64 + 0.50 * diff[..., None])
        col = mixc(col, mixc(c2, pearl, 0.5), (rim * 0.55)[..., None])
        spec = (ndh ** 96) * 1.15 + np.exp(-(((u + 0.36) / 0.19) ** 2 + ((v + 0.42) / 0.115) ** 2)) * 0.90
        col = col + pearl * spec[..., None]
        opacity = 1.0
        shadow = 1.0 - 0.28 * smoothstep(0.05, 1.0, (v - 0.05) / 0.95) * (1 - diff)
        col = col * shadow[..., None]
        aura_col = c2

    elif material == "chrome":
        band = 0.5 + 0.5 * np.sin((wu * 1.0 + wv * 0.78) * 3.8 + (noise - 0.5) * 0.8 + 0.6)
        horizon = smoothstep(-0.02, 0.24, v + 0.10 * np.sin(u * 1.9 + 0.8))
        col = _palette_ramp(band, [deep * 0.55, c1, c2, pearl, c3, c4, c1])
        col = mixc(col, _palette_ramp(1.0 - band, [deep, c2, pearl, c1, c3]), horizon * 0.58)
        col = col * (0.60 + 0.58 * diff[..., None])
        col = col + pearl * (fres * 0.72 + ndh ** 60 * 1.0)[..., None]
        # sharp reflection bars
        col = col + pearl * (np.exp(-(((v + 0.43 + 0.06 * np.sin(u * 3.2)) / 0.060) ** 2)) * 0.62)[..., None]
        col = col + c4 * (np.exp(-(((v - 0.37) / 0.050) ** 2)) * 0.50)[..., None]
        col = col + c2 * (np.exp(-(((u + 0.42 - 0.05 * np.sin(v * 3.0)) / 0.055) ** 2)) * 0.35)[..., None]
        opacity = 1.0
        aura_col = c1

    elif material == "jelly":
        flow = 0.5 + 0.5 * np.sin(wu * 1.4 + wv * 1.7 + 0.9 + (noise_b - 0.5) * 1.0)
        base = _palette_ramp(flow, [c1, mixc(c1, c2, 0.60), c2, mixc(c2, c3, 0.5), c3])
        sss = np.exp(-((r / 0.74) ** 2)) * 0.32
        col = base * (0.66 + 0.44 * diff[..., None]) + c4 * sss[..., None] * 0.24
        col = col + c2 * (np.exp(-(((u - 0.08) / 0.34) ** 2 + ((v - 0.22) / 0.28) ** 2)) * 0.32)[..., None]
        col = mixc(col, mixc(c3, pearl, 0.45), (rim * 0.55)[..., None])
        gloss = np.exp(-(((u + 0.34) / 0.25) ** 2 + ((v + 0.40) / 0.145) ** 2)) * 0.98
        col = col + pearl * (gloss + (ndh ** 64) * 0.58)[..., None]
        bubbles = smoothstep(0.86, 0.94, periodic_noise(S, seed + 51, 1.6)) * 0.55
        col = mixc(col, pearl, (bubbles * inside)[..., None])
        opacity = 1.0
        aura_col = c1

    elif material == "energy":
        ridged = 1.0 - np.abs(2.0 * noise - 1.0)
        veins = np.clip((ridged - 0.62) / 0.38, 0.0, 1.0) ** 2.2
        core = np.exp(-((rr / 0.72) ** 3.0))
        col = _palette_ramp(np.clip(veins * 0.85 + core * 0.38 + 0.06, 0, 1), [deep * 0.7, c1, c2, c3, c4, pearl])
        col = col * (0.52 + 0.72 * core[..., None])
        col = col + c3 * (np.exp(-(((u + 0.08) / 0.44) ** 2 + ((v - 0.06) / 0.44) ** 2)) * 0.32)[..., None]
        col = col + c2 * (veins[..., None] * 0.20)
        col = mixc(col, pearl, (np.clip(rim * 1.15, 0, 1) * 0.62)[..., None])
        col = col + pearl * (np.exp(-(((u + 0.28) / 0.21) ** 2 + ((v + 0.34) / 0.13) ** 2)) * 0.70 + (ndh ** 72) * 0.58)[..., None]
        opacity = 1.0
        aura_col = c2

    elif material == "holo":
        t = 0.5 + 0.5 * np.sin((wu * 1.15 - wv * 0.9) * 3.1 + 0.4 + (noise - 0.5) * 0.9)
        col = _palette_ramp(t, [c1, c2, c4, c3, pearl, c2, c1])
        col = col * (0.70 + 0.40 * diff[..., None])
        col = mixc(col, pearl, (fres * 0.52 + rim * 0.30)[..., None])
        col = col + pearl * (np.exp(-(((u + 0.34) / 0.23) ** 2 + ((v + 0.40) / 0.125) ** 2)) * 0.88 + (ndh ** 82) * 0.68)[..., None]
        facet = 0.5 + 0.5 * np.sin((u * 2.6 - v * 1.9 + (noise - 0.5) * 0.8) * 5.0)
        col = col + c2 * (smoothstep(0.90, 1.0, facet) * 0.30)[..., None]
        opacity = 1.0
        aura_col = c3

    else:  # liquid
        t = np.clip(0.5 + 0.5 * np.sin((wu * 1.5 + wv * 1.15 + (noise_b - 0.5) * 2.0) * 2.3), 0, 1)
        col = _palette_ramp(t, [c1, c2, mixc(c2, pearl, 0.55), c3, c4])
        col = col * (0.62 + 0.50 * diff[..., None])
        col = mixc(col, mixc(c2, pearl, 0.45), (rim * 0.55)[..., None])
        droplet = np.exp(-(((u + 0.22 + 0.08 * np.sin(v * 5)) / 0.21) ** 2 + ((v + 0.32) / 0.125) ** 2))
        col = col + pearl * (droplet * 0.88 + (ndh ** 72) * 0.68)[..., None]
        col = col + c2 * (np.exp(-(((u - 0.20) / 0.32) ** 2 + ((v - 0.28) / 0.26) ** 2)) * 0.24)[..., None]
        opacity = 1.0
        aura_col = c3

    # soft contact shadow + outer aura
    aura = np.exp(-(((rr - 1.0) / 0.135) ** 2)) * (1.0 - inside) * 0.42
    aura_rgb = np.broadcast_to(aura_col, (S, S, 3))
    alpha = np.clip(inside * opacity + aura, 0.0, 1.0)
    rgb_premult = col * (inside * opacity)[..., None] + aura_rgb * aura[..., None]
    rgb = rgb_premult / np.maximum(alpha[..., None], 1e-5)
    out = np.zeros((S, S, 4), dtype=np.float32)
    out[..., :3] = np.clip(rgb, 0.0, 1.0)
    out[..., 3] = alpha
    return out


# ----------------------------------------------------------------------------
# Seamless material tiles
# ----------------------------------------------------------------------------
def render_tile(size: int, material: str, pal: dict, seed: int) -> np.ndarray:
    S = int(size)
    n1 = periodic_noise(S, seed, 3.6)
    n2 = periodic_noise(S, seed + 31, 4.0)
    n3 = periodic_noise(S, seed + 67, 3.0)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = (xx + 0.5) / S
    v = (yy + 0.5) / S
    tau = 2.0 * math.pi
    c1, c2, c3, c4, pearl, deep = pal["primary"], pal["secondary"], pal["accent"], pal["warm"], pal["pearl"], pal["deep"]

    if material == "glass":
        band = 0.5 + 0.5 * np.sin(tau * (u + v) + (n1 - 0.5) * 2.2)
        col = _palette_ramp(band, [c1, mixc(c1, c2, 0.5), c2, mixc(c2, pearl, 0.6), pearl, c2, c3])
        caust = np.clip(1.0 - np.abs(2.0 * n2 - 1.0) * 2.4, 0, 1) ** 2
        col = col + pearl * (caust * 0.35)[..., None]
        col = col * (0.82 + 0.24 * n1[..., None])
    elif material == "chrome":
        band = 0.5 + 0.5 * np.sin(tau * u + (n1 - 0.5) * 1.2 + 0.4)
        band2 = 0.5 + 0.5 * np.sin(tau * v + (n2 - 0.5) * 1.2 + 1.0)
        col = _palette_ramp(band, [deep, c1, c2, pearl, c3, c4, c1])
        col = mixc(col, _palette_ramp(band2, [deep, c2, pearl, c1, c3]), 0.30)
        col = col * (0.78 + 0.25 * n3[..., None])
        col = col + pearl * (smoothstep(0.93, 1.0, band) * 0.50)[..., None]
    elif material == "jelly":
        col = _palette_ramp(np.clip(0.55 * n1 + 0.45 * n2, 0, 1), [c1, mixc(c1, c2, 0.5), c2, c3, c2])
        col = mixc(col, pearl, (smoothstep(0.86, 0.95, n3) * 0.45)[..., None])
        col = col * (0.85 + 0.22 * n1[..., None])
    elif material == "energy":
        ridged = 1.0 - np.abs(2.0 * n1 - 1.0)
        veins = np.clip((ridged - 0.62) / 0.38, 0.0, 1.0) ** 2.2
        col = _palette_ramp(np.clip(veins * 0.85 + 0.15 * n2, 0, 1), [deep * 0.75, c1, c2, c3, c4, pearl])
        col = col + c2 * (veins[..., None] * 0.22)
    elif material == "holo":
        t = 0.5 + 0.5 * np.sin(tau * (u - v) + (n1 - 0.5) * 1.8)
        col = _palette_ramp(t, [c1, c2, c4, c3, pearl, c2, c1])
        col = col * (0.84 + 0.22 * n2[..., None])
        col = col + pearl * (smoothstep(0.90, 1.0, 0.5 + 0.5 * np.sin(tau * (u * 2 + v) + (n3 - 0.5) * 2.4)) * 0.25)[..., None]
    else:  # liquid
        t = np.clip(0.5 + 0.5 * np.sin(tau * (u + v) + (n1 - 0.5) * 2.8 + (n2 - 0.5) * 1.6), 0, 1)
        col = _palette_ramp(t, [c1, c2, mixc(c2, pearl, 0.55), c3, c4, c1])
        col = col * (0.82 + 0.26 * n3[..., None])
        ridges = np.clip(1.0 - np.abs(2.0 * n2 - 1.0) * 2.4, 0, 1) ** 2
        col = col + pearl * (ridges * 0.28)[..., None]

    out = np.zeros((S, S, 4), dtype=np.float32)
    out[..., :3] = np.clip(col, 0.0, 1.0)
    out[..., 3] = 1.0
    return out


# ----------------------------------------------------------------------------
# SVG generators (trails, rings, particle bursts)
# ----------------------------------------------------------------------------
def _svg_doc(body: str, w: int, h: int, defs: str = "") -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" fill="none">'
            f"<defs>{defs}</defs>{body}</svg>")


def _lin(gid, stops, x1="0%", y1="0%", x2="100%", y2="100%"):
    s = "".join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a is not None else "") + "/>" for o, c, a in stops)
    return f'<linearGradient id="{gid}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">{s}</linearGradient>'


def _rad(gid, stops, cx="50%", cy="50%", r="50%"):
    s = "".join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a is not None else "") + "/>" for o, c, a in stops)
    return f'<radialGradient id="{gid}" cx="{cx}" cy="{cy}" r="{r}">{s}</radialGradient>'


def _blur(fid, std):
    return f'<filter id="{fid}" x="-60%" y="-60%" width="220%" height="220%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="{std}"/></filter>'


def _star(cx, cy, r, fill, op=1.0, rot=0.0, points=4, thin=0.17):
    pts = []
    for i in range(points * 2):
        rad = r if i % 2 == 0 else r * thin
        a = -math.pi / 2 + i * math.pi / points + math.radians(rot)
        pts.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))
    d = "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"
    return f'<path d="{d}" fill="{fill}" opacity="{op}"/>'


def _write_svg(svg, out_svg: Path, png: Path, w: int, h: int) -> bool:
    out_svg.parent.mkdir(parents=True, exist_ok=True)
    out_svg.write_text(svg.strip() + "\n", encoding="utf-8")
    try:
        import resvg_py
        data = resvg_py.svg_to_bytes(svg_string=svg, width=w, height=h)
        png.write_bytes(bytes(data))
        return True
    except Exception as exc:  # pragma: no cover - optional dependency
        print(f"  [svg only] {out_svg.name}: {exc}")
        return False


def make_trail_svg(pal: dict, seed: int, w: int = 1024, h: int = 512) -> str:
    rng = random.Random(seed)
    p = f"tr{seed}"
    cols = [pal["hex"][0], pal["hex"][1], pal["hex"][2], pal["hex"][3]]
    stops = [(0, cols[0], None), (0.38, cols[1], None), (0.72, cols[2], None), (1, cols[3], None)]
    defs = _lin(f"{p}_g", stops, "0%", "0%", "100%", "0%")
    defs += _blur(f"{p}_b1", 20) + _blur(f"{p}_b2", 6)
    defs += _rad(f"{p}_head", [(0, "#FFFFFF", None), (0.35, cols[2], None), (1, cols[2], 0.0)])
    y0 = 250 + rng.uniform(-34, 34)
    path = f"M 70 {y0 + 40:.0f} C 230 {y0 - 160:.0f} 380 {y0 + 170:.0f} 540 {y0 + 10:.0f} C 700 {y0 - 140:.0f} 810 {y0 + 70:.0f} 930 {y0:.0f}"
    body = (f'<path d="{path}" stroke="{cols[1]}" stroke-width="96" stroke-linecap="round" fill="none" opacity=".34" filter="url(#{p}_b1)"/>'
            f'<path d="{path}" stroke="url(#{p}_g)" stroke-width="46" stroke-linecap="round" fill="none" opacity=".78" filter="url(#{p}_b2)"/>'
            f'<path d="{path}" stroke="url(#{p}_g)" stroke-width="28" stroke-linecap="round" fill="none"/>'
            f'<path d="{path}" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" fill="none" opacity=".85"/>'
            f'<path d="{path}" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" fill="none" opacity=".5" stroke-dasharray="34 30" transform="translate(0 -7)"/>'
            f'<circle cx="930" cy="{y0:.0f}" r="86" fill="url(#{p}_head)" opacity=".85"/>'
            f'<circle cx="930" cy="{y0:.0f}" r="30" fill="#FFFFFF"/><circle cx="930" cy="{y0:.0f}" r="46" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5" fill="none"/>')
    for _ in range(7):
        body += _star(rng.randint(120, 850), rng.randint(120, 400), rng.randint(12, 28), rng.choice(["#FFFFFF", cols[1], cols[3]]), 0.9, rng.uniform(-20, 20))
    return _svg_doc(body, w, h, defs)


def make_ring_svg(pal: dict, seed: int, w: int = 512, h: int = 512) -> str:
    rng = random.Random(seed)
    p = f"rg{seed}"
    cx = cy = 256
    r = 186
    cols = pal["hex"]
    defs = _lin(f"{p}_g", [(0, cols[0], None), (0.45, cols[1], None), (0.75, cols[2], None), (1, cols[3], None)])
    defs += _blur(f"{p}_b", 14)
    width = 20 + 4 * (seed % 3)
    dash = "" if seed % 3 else ' stroke-dasharray="76 24"'
    body = (f'<circle cx="{cx}" cy="{cy}" r="{r}" stroke="{cols[1]}" stroke-width="{width + 24}" opacity=".35" filter="url(#{p}_b)" fill="none"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" stroke="url(#{p}_g)" stroke-width="{width}" fill="none"{dash}/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r - 34}" stroke="#FFFFFF" stroke-opacity=".32" stroke-width="4" fill="none"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r + 34}" stroke="#FFFFFF" stroke-opacity=".22" stroke-width="3" fill="none"/>')
    for k in range(8):
        a = k * math.tau / 8 + 0.2
        body += f'<circle cx="{cx + math.cos(a) * (r + 44):.1f}" cy="{cy + math.sin(a) * (r + 44):.1f}" r="{4 + (k % 3) * 3}" fill="{cols[3]}" opacity=".85"/>'
    for ang in (0, 90, 180, 270):
        a = math.radians(ang)
        x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        body += f'<path d="M {x:.1f} {y - 20:.1f} L {x + 16:.1f} {y:.1f} L {x:.1f} {y + 20:.1f} L {x - 16:.1f} {y:.1f} Z" fill="#FFFFFF"/>'
    for _ in range(5):
        a = rng.uniform(0, math.tau)
        body += _star(cx + math.cos(a) * (r + rng.uniform(40, 80)), cy + math.sin(a) * (r + rng.uniform(40, 80)), rng.uniform(12, 26), "#FFFFFF", 0.9, rng.uniform(-20, 20))
    return _svg_doc(body, w, h, defs)


def make_burst_svg(pal: dict, seed: int, w: int = 512, h: int = 512) -> str:
    rng = random.Random(seed)
    p = f"pb{seed}"
    cx = cy = 256
    cols = pal["hex"]
    defs = _rad(f"{p}_bg", [(0, cols[2], 0.5), (0.45, cols[1], 0.16), (1, cols[1], 0.0)]) + _blur(f"{p}_b", 8)
    body = f'<circle cx="{cx}" cy="{cy}" r="250" fill="url(#{p}_bg)"/>'
    for i in range(28):
        a = rng.uniform(0, math.tau)
        rad = rng.uniform(26, 220)
        x, y = cx + math.cos(a) * rad, cy + math.sin(a) * rad
        s = rng.uniform(8, 34) * (1 - rad / 340)
        col = rng.choice(["#FFFFFF", cols[0], cols[1], cols[2], cols[3]])
        mode = seed % 4
        if mode == 0:
            body += _star(x, y, s, col, rng.uniform(0.65, 1.0), rng.uniform(-20, 20))
        elif mode == 1:
            body += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{s * 0.7:.1f}" fill="{col}" fill-opacity=".18" stroke="{col}" stroke-opacity=".9" stroke-width="3"/><circle cx="{x - s * 0.2:.1f}" cy="{y - s * 0.2:.1f}" r="{s * 0.16:.1f}" fill="#FFFFFF" opacity=".85"/>'
        elif mode == 2:
            body += f'<path d="M {x:.1f} {y + s * 0.7:.1f} C {x - s:.1f} {y:.1f} {x - s * 0.7:.1f} {y - s * 0.8:.1f} {x:.1f} {y - s * 0.25:.1f} C {x + s * 0.7:.1f} {y - s * 0.8:.1f} {x + s:.1f} {y:.1f} {x:.1f} {y + s * 0.7:.1f} Z" fill="{col}" opacity=".9"/>'
        else:
            body += _star(x, y, s * 0.85, col, rng.uniform(0.65, 1.0), rng.uniform(0, 72), points=5, thin=0.45) if i % 2 else f'<rect x="{x - s * 0.6:.1f}" y="{y - s * 0.3:.1f}" width="{s * 1.2:.1f}" height="{s * 0.6:.1f}" rx="3" fill="{col}" opacity=".9" transform="rotate({rng.uniform(0, 180):.0f} {x:.1f} {y:.1f})"/>'
    body += _star(cx, cy, 58, "#FFFFFF", 0.95, 0)
    return _svg_doc(body, w, h, defs)


# ----------------------------------------------------------------------------
# Preview + manifest
# ----------------------------------------------------------------------------
def build_preview(out_dir: Path, images: list[tuple[Path, str]], pal: dict):
    if not images:
        return None
    cols = 4
    rows = math.ceil(len(images) / cols)
    cell = 300
    gap = 26
    head = 150
    W = 64 * 2 + cols * cell + (cols - 1) * gap
    H = head + rows * (cell + 58) + 50
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    t = yy / max(H - 1, 1)
    top = hexc(pal["hex"][5]) * 0.7 + 0.03
    bot = hexc(pal["hex"][5]) * 0.45 + 0.02
    arr = top[None, None, :] * (1 - t[..., None]) + bot[None, None, :] * t[..., None]
    for gx, gy, gr, ci, ga in [(0.08, 0.05, 0.5, 0, 0.28), (0.92, 0.55, 0.45, 2, 0.16), (0.55, 1.0, 0.45, 1, 0.12)]:
        d2 = ((xx / W - gx) / gr) ** 2 + ((yy / H - gy) / gr) ** 2
        arr += hexc(pal["hex"][ci])[None, None, :] * (np.exp(-d2 * 2.3) * ga)[..., None]
    arr += (np.random.default_rng(7).random((H, W, 1), dtype=np.float32) - 0.5) * 0.015
    canvas = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "RGB").convert("RGBA")
    d = ImageDraw.Draw(canvas)

    def fnt(size):
        try:
            return ImageFont.load_default(size=size)
        except Exception:
            return ImageFont.load_default()

    d.text((64, 42), "PULSE  /  TEXTURE STUDIO", font=fnt(18), fill=(220, 210, 250, 220))
    d.text((64, 72), "Generated Texture Sheet", font=fnt(42), fill=(255, 255, 255, 245))
    d.text((64, 124), f"{len(images)} assets  |  procedural PULSE style  |  palette {' '.join(pal['hex'][:5])}", font=fnt(17), fill=(200, 190, 236, 200))
    for i, (path, label) in enumerate(images):
        r, c = divmod(i, cols)
        x = 64 + c * (cell + gap)
        y = head + r * (cell + 58)
        try:
            im = Image.open(path).convert("RGBA")
        except Exception:
            continue
        scale = min(cell / im.width, cell / im.height)
        im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.Resampling.LANCZOS)
        canvas.alpha_composite(im, (x + (cell - im.width) // 2, y + (cell - im.height) // 2))
        d.text((x + cell / 2, y + cell + 12), label, font=fnt(15), fill=(214, 206, 240, 220), anchor="ma")
    d.text((64, H - 34), "PULSE  |  Texture Studio skill  |  SVG + PNG + JSON", font=fnt(14), fill=(190, 180, 224, 160))
    out = out_dir / "preview.jpg"
    canvas.convert("RGB").save(out, quality=93, optimize=True, progressive=True, subsampling=1)
    return out


# ----------------------------------------------------------------------------
# Main pipeline
# ----------------------------------------------------------------------------
def generate(out_dir: Path, palette: list[str], seed: int = 7, size: int = 768, count: int = 6,
             only: list[str] | None = None, tile_size: int = 512):
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    only = only or ["orbs", "tiles", "trails", "rings", "particles", "preview"]
    pal = resolve_palette(palette)
    generated: list[tuple[str, Path, list[int]]] = []
    outputs: list[dict] = []

    def record(kind: str, path: Path, dims: list[int], preview: bool = False):
        outputs.append({"kind": kind, "file": path.relative_to(out_dir).as_posix(), "dimensions": dims})
        if preview:
            generated.append((kind, path, dims))

    if "orbs" in only:
        print("Generating orbs...")
        d = out_dir / "Orbs"
        for i in range(count):
            material = MATERIALS[i % len(MATERIALS)]
            shape = SHAPES[(i + seed) % len(SHAPES)]
            s = min(int(size), 1024)
            arr = render_orb(s, material, pal, seed + i * 13, shape)
            path = d / f"orb_{i + 1:02d}_{material}_{shape}.png"
            _save_rgba(arr, path)
            record("orbs", path, [s, s], preview=True)

    if "tiles" in only:
        print("Generating seamless material tiles...")
        d = out_dir / "Materials"
        for i, material in enumerate(MATERIALS):
            arr = render_tile(tile_size, material, pal, seed + 101 + i * 17)
            path = d / f"texture_{material}_tile_{tile_size}.png"
            _save_rgba(arr, path)
            record("tiles", path, [tile_size, tile_size], preview=True)

    if "trails" in only:
        print("Generating trails...")
        d = out_dir / "Trails"
        for i in range(min(count, 6)):
            svg = make_trail_svg(pal, seed + 200 + i * 7)
            stem = f"trail_{i + 1:02d}"
            svg_p, png_p = d / f"{stem}.svg", d / f"{stem}.png"
            _write_svg(svg, svg_p, png_p, 1024, 512)
            record("trails", svg_p, [1024, 512])
            if png_p.exists():
                record("trails", png_p, [1024, 512], preview=True)

    if "rings" in only:
        print("Generating reception rings...")
        d = out_dir / "Rings"
        for i in range(min(count, 6)):
            svg = make_ring_svg(pal, seed + 300 + i * 11)
            stem = f"hit_ring_{i + 1:02d}"
            svg_p, png_p = d / f"{stem}.svg", d / f"{stem}.png"
            _write_svg(svg, svg_p, png_p, 512, 512)
            record("rings", svg_p, [512, 512])
            if png_p.exists():
                record("rings", png_p, [512, 512], preview=True)

    if "particles" in only:
        print("Generating particle bursts...")
        d = out_dir / "Particles"
        for i in range(min(count, 6)):
            svg = make_burst_svg(pal, seed + 400 + i * 5 + i)
            stem = f"particle_burst_{i + 1:02d}"
            svg_p, png_p = d / f"{stem}.svg", d / f"{stem}.png"
            _write_svg(svg, svg_p, png_p, 512, 512)
            record("particles", svg_p, [512, 512])
            if png_p.exists():
                record("particles", png_p, [512, 512], preview=True)

    images = []
    for kind, path, _ in generated:
        label = f"{kind[:-1].capitalize()}  |  {path.stem}"
        if path.exists():
            images.append((path, label))
    preview = None
    if "preview" in only and images:
        preview = build_preview(out_dir, images, pal)
    elif "preview" in only:
        print("No assets generated; preview skipped.")

    manifest = {
        "generator": "pulse_texture_studio",
        "style": "PULSE procedural glossy",
        "seed": seed, "size": min(int(size), 1024), "tile_size": tile_size, "count": count,
        "palette": pal["hex"], "outputs": outputs,
        "preview": preview.name if preview else None,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Done: {len(generated)} assets -> {out_dir}")
    return manifest


def main():
    ap = argparse.ArgumentParser(description="PULSE Texture Studio — generate new textures in the PULSE art direction.")
    ap.add_argument("--out", required=True, help="Output folder")
    ap.add_argument("--theme", default="pulse", choices=sorted(THEMES), help="Preset palette")
    ap.add_argument("--palette", default=None, help="Comma-separated hex palette (primary,secondary,accent,warm,pearl,deep)")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--size", type=int, default=768, help="Orb size (max 1024)")
    ap.add_argument("--count", type=int, default=6, help="Number of orbs / max 6 per SVG family")
    ap.add_argument("--tile-size", type=int, default=512)
    ap.add_argument("--only", default=None, help="Comma list: orbs,tiles,trails,rings,particles,preview")
    args = ap.parse_args()
    palette = [c.strip() for c in args.palette.split(",")] if args.palette else THEMES[args.theme]
    only = [s.strip() for s in args.only.split(",")] if args.only else None
    generate(Path(args.out), palette, args.seed, args.size, args.count, only, args.tile_size)


if __name__ == "__main__":
    main()
