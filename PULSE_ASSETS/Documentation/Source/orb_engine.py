"""Procedural PBR-inspired orb renderer for PULSE.

Renders standalone RGBA orbs (1024 or 512 px) with transparent backgrounds.
Six material families: glass, chrome, jelly, energy, holo, liquid.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Iterable

import numpy as np
from scipy.ndimage import gaussian_filter

from common import (
    clamp01,
    cosine_palette,
    fbm,
    hex_lin,
    lin_to_srgb,
    mix,
    save_png_array,
    smoothstep,
    vnoise,
)


# ----------------------------------------------------------------------------
# Palettes and shapes
# ----------------------------------------------------------------------------
def make_pal(**kw) -> dict:
    """Build a palette dict. Keys are hex colours; missing keys get safe defaults."""
    defaults = dict(
        primary="#7C4DFF",
        secondary="#2DE2E6",
        accent="#FF5FA2",
        warm="#FFB547",
        pearl="#FFF6FF",
        deep="#09051C",
    )
    defaults.update(kw)
    return defaults


# Shapes are smooth analytic warps of the unit disk. The mapping is regular at
# the centre, so normals never pinch or cusp when the silhouette is organic.
SHAPES = {
    "sphere": dict(sx=1.0, sy=1.0, rot=0.0, terms=[]),
    "squish": dict(sx=1.07, sy=0.93, rot=0.0, terms=[(4, -0.018, 0.4)]),
    "tall": dict(sx=0.93, sy=1.07, rot=0.0, terms=[(4, 0.016, 0.3)]),
    "dewdrop": dict(sx=0.96, sy=1.02, rot=0.0, terms=[(2, 0.060, math.pi / 2), (3, 0.024, math.pi / 2)]),
    "mochi": dict(sx=1.07, sy=0.92, rot=0.0, terms=[(3, 0.035, math.pi)]),
    "wavy": dict(sx=1.0, sy=1.0, rot=0.2, terms=[(4, 0.036, 0.4), (5, 0.020, 1.0), (3, 0.018, 0.55)]),
    "pebble": dict(sx=1.03, sy=0.96, rot=0.25, terms=[(3, 0.038, 0.8), (4, 0.020, 1.3)]),
    "cloud": dict(sx=1.0, sy=1.0, rot=0.0, terms=[(4, 0.034, 0.5), (5, 0.028, 1.4), (6, 0.014, 0.2)]),
    "gummy": dict(sx=0.98, sy=1.0, rot=0.0, terms=[(3, 0.040, 0.9), (5, 0.022, 0.3)]),
}


def _prepare_colors(pal: dict) -> dict:
    c = {}
    for k, v in pal.items():
        if isinstance(v, str):
            c[k] = hex_lin(v)
        else:
            c[k] = np.asarray(v, dtype=np.float32)
    if "tint" not in c:
        c["tint"] = mix(c["secondary"], c["pearl"], 0.42).astype(np.float32)
    return c


def _ramp(t, colors: Iterable[np.ndarray]) -> np.ndarray:
    cols = np.stack([np.asarray(c, dtype=np.float32) for c in colors], 0)
    n = len(cols) - 1
    x = np.clip(t, 0.0, 1.0) * n
    i0 = np.floor(x).astype(np.int32)
    i0 = np.clip(i0, 0, n - 1)
    f = (x - i0)[..., None]
    return cols[i0] * (1 - f) + cols[i0 + 1] * f


def _norm(v: np.ndarray) -> np.ndarray:
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-8)


# ----------------------------------------------------------------------------
# Studio environment (reflection map) built from soft boxes
# ----------------------------------------------------------------------------
def _axis(x, y, z):
    a = np.array([x, y, z], dtype=np.float32)
    return a / np.linalg.norm(a)


KEY_AXIS = _axis(-0.44, 0.50, 0.74)
STRIP_AXIS = _axis(0.66, 0.25, 0.71)
LEFT_AXIS = _axis(-0.80, -0.02, 0.60)
BOUNCE_AXIS = _axis(0.10, -0.84, 0.53)
ACCENT_AXIS = _axis(0.72, -0.48, 0.50)
TOP_AXIS = _axis(0.05, 0.86, 0.50)
BACK_AXIS = _axis(-0.25, 0.35, -0.90)


def _box_mask(d: np.ndarray, axis, half, radius: float, soft: float, rot: float = 0.0) -> np.ndarray:
    """Soft rounded box in angular coordinates around `axis` (clean, no pinching)."""
    a = _axis(*axis)
    up = np.array([0.0, 1.0, 0.0], dtype=np.float32) if abs(a[1]) < 0.9 else np.array([1.0, 0.0, 0.0], dtype=np.float32)
    rv = np.cross(up, a)
    rv = rv / np.linalg.norm(rv)
    uv = np.cross(a, rv)
    uv = uv / np.linalg.norm(uv)
    rx, ry, rz = d[..., 0], d[..., 1], d[..., 2]
    pu = rx * rv[0] + ry * rv[1] + rz * rv[2]
    pv = rx * uv[0] + ry * uv[1] + rz * uv[2]
    w = rx * a[0] + ry * a[1] + rz * a[2]
    if rot:
        c, s = math.cos(rot), math.sin(rot)
        pu, pv = c * pu - s * pv, s * pu + c * pv
    qx = np.abs(pu) - half[0] + radius
    qy = np.abs(pv) - half[1] + radius
    outside = np.sqrt(np.maximum(qx, 0.0) ** 2 + np.maximum(qy, 0.0) ** 2)
    inside = np.minimum(np.maximum(qx, qy), 0.0)
    sd = outside + inside - radius
    m = smoothstep(soft, -soft * 0.55, sd)
    m = m * smoothstep(-0.22, -0.02, w)
    return m.astype(np.float32)


DARKBAR_AXIS = _axis(0.06, 0.58, 0.81)


def studio_env(d: np.ndarray, C: dict, style: str = "studio") -> np.ndarray:
    """Return linear RGB studio radiance for unit directions d [...,3].

    A bright coloured sky, crisp horizon and deep glossy floor give the chrome and
    liquid materials strong, readable form even at mobile icon sizes.
    """
    rx, ry, rz = d[..., 0], d[..., 1], d[..., 2]
    front = smoothstep(-0.55, 0.35, rz)
    pearl = C["pearl"]
    chrome = style == "chrome"

    sx = smoothstep(-0.55, 0.55, rx)[..., None]
    hue = C["primary"] * (1.0 - sx) + C["secondary"] * sx

    # bright coloured sky above a sharp horizon, deep floor below
    sky_grad = np.clip(0.5 + 0.5 * ry, 0.0, 1.0)[..., None]
    sky_col = hue * (0.70 if chrome else 0.50) + C["deep"] * (0.16 if chrome else 0.24) + pearl * ((0.16 if chrome else 0.22) * sky_grad ** 1.4)
    floor_col = C["deep"] * (0.44 if chrome else 0.50) + hue * (0.05 if chrome else 0.10)
    hstep = smoothstep(-0.035, 0.035, ry)[..., None]
    col = floor_col * (1.0 - hstep) + sky_col * hstep

    # horizon glow
    hglow = np.exp(-(ry / 0.055) ** 2) * front
    col += mix(C["primary"], pearl, 0.5) * ((0.50 if chrome else 0.36) * hglow)[..., None]

    # colour walls and floor bounce
    col += C["primary"] * ((0.24 if chrome else 0.28) * smoothstep(0.05, 1.0, -rx) * front)[..., None]
    col += C["secondary"] * ((0.18 if chrome else 0.20) * smoothstep(0.05, 1.0, rx) * front)[..., None]
    col += C["accent"] * ((0.22 if chrome else 0.24) * smoothstep(-0.20, -0.95, ry) * smoothstep(-0.45, 0.85, rx))[..., None]
    col += C["warm"] * ((0.12 if chrome else 0.15) * smoothstep(-0.50, -0.95, ry))[..., None]

    crisp = 0.014 if chrome else 0.032
    sec_b = mix(C["secondary"], pearl, 0.18)
    prim_b = mix(C["primary"], pearl, 0.12)
    acc_b = mix(C["accent"], pearl, 0.20)
    warm_b = mix(C["warm"], pearl, 0.18)

    # big key soft box (upper left) + nested hot spot
    key = _box_mask(d, KEY_AXIS, (0.305, 0.180), 0.105, crisp, rot=-0.24)
    col += pearl * ((2.60 if chrome else 1.75) * key)[..., None]
    hot = _box_mask(d, KEY_AXIS, (0.110, 0.050), 0.040, crisp * 0.8, rot=-0.24)
    col += pearl * (0.85 * hot)[..., None]

    # tall cyan strip on the right
    strip = _box_mask(d, STRIP_AXIS, (0.085, 0.36), 0.070, crisp * 0.9, rot=0.18)
    col += sec_b * ((1.70 if chrome else 1.15) * strip)[..., None]

    # violet panel on the far left
    panel = _box_mask(d, LEFT_AXIS, (0.075, 0.34), 0.065, 0.035, rot=-0.10)
    col += prim_b * ((1.35 if chrome else 1.10) * panel)[..., None]

    # warm lower bounce
    lower = _box_mask(d, BOUNCE_AXIS, (0.34, 0.075), 0.065, 0.040, rot=0.04)
    col += warm_b * ((1.20 if chrome else 0.92) * lower)[..., None]

    # coral accent panel lower right
    accentp = _box_mask(d, ACCENT_AXIS, (0.070, 0.130), 0.060, crisp, rot=-0.30)
    col += acc_b * ((1.45 if chrome else 1.30) * accentp)[..., None]

    # thin white top strip
    top = _box_mask(d, TOP_AXIS, (0.250, 0.040), 0.032, 0.020, rot=0.02)
    col += pearl * ((1.10 if chrome else 0.72) * top)[..., None]

    # dark studio bars cutting through the sky for crisp chrome contrast
    darkbar = _box_mask(d, DARKBAR_AXIS, (0.042, 0.30), 0.036, 0.020, rot=-0.28)
    col *= (1.0 - (0.78 if chrome else 0.26) * darkbar)[..., None]
    if chrome:
        darkbar2 = _box_mask(d, _axis(0.43, 0.36, 0.82), (0.19, 0.030), 0.028, 0.02, rot=-0.24)
        col *= (1.0 - 0.55 * darkbar2)[..., None]

    # cool back glow so silhouettes never read as flat black
    back = smoothstep(0.10, -0.90, rz)
    col += mix(C["primary"], C["secondary"], 0.5) * ((0.22 if chrome else 0.18) * back)[..., None]
    return col.astype(np.float32)


# ----------------------------------------------------------------------------
# Material shaders. They take the prepared geometry and return linear RGB + mask.
# ----------------------------------------------------------------------------
def _shade_glass(X, Y, rn, nx, ny, nz, R, C, seed, R0, p, s) -> np.ndarray:
    refl = studio_env(R, C, "glass")
    F = 0.05 + 0.95 * np.clip(1.0 - nz, 0, 1) ** 5

    # refraction through the sphere (two interfaces, Snell + TIR fallback)
    I = np.broadcast_to(np.array([0.0, 0.0, -1.0], dtype=np.float32), nx.shape + (3,))
    N = np.stack([nx, ny, nz], -1).astype(np.float32)
    eta = 1.0 / 1.46
    cosi = -np.sum(I * N, -1)
    k = 1.0 - eta * eta * (1.0 - cosi * cosi)
    t1 = eta * I + (eta * cosi - np.sqrt(np.maximum(k, 0.0)))[..., None] * N
    zshape = np.sqrt(np.maximum(1.0 - np.clip(rn, 0, 0.9999) ** 2, 0.0))
    P = np.stack([X / R0, Y / R0, zshape], -1).astype(np.float32)
    P = _norm(P)
    s_exit = np.maximum(-2.0 * np.sum(P * t1, -1), 0.0)
    P2 = P + s_exit[..., None] * t1
    n2 = _norm(P2)
    I2 = t1
    N2 = -n2
    coso = -np.sum(I2 * N2, -1)
    eta_out = 1.46
    k2 = 1.0 - eta_out * eta_out * (1.0 - coso * coso)
    tir = k2 < 0.0
    t2 = eta_out * I2 + (eta_out * coso - np.sqrt(np.maximum(k2, 0.0)))[..., None] * N2
    tir_dir = I2 - 2.0 * np.sum(I2 * n2, -1)[..., None] * n2
    t2 = _norm(np.where(tir[..., None], tir_dir, t2))
    env_t = studio_env(t2, C, "glass")

    # Beer-Lambert tinted absorption
    tint = C["tint"]
    absorb = -np.log(np.clip(tint, 0.045, 0.985))
    thickness = 0.55 + 0.55 * np.clip(s_exit, 0.0, 2.0)
    trans = np.exp(-absorb[None, None, :] * thickness[..., None] * 1.25)

    # internal marbled ribbons carved from domain-warped noise contours
    px, py, pz = P2[..., 0], P2[..., 1], P2[..., 2]
    cloud = fbm(px * 1.9 + 1.7, py * 1.9 + pz * 1.1, seed + 5, 4)
    g = fbm(px * 1.55 + 0.85 * np.sin(py * 1.9 + 0.5), py * 1.55 + 0.35 * pz - 0.4, seed + 13, 4)
    ribbon = np.exp(-((g - 0.505) / 0.050) ** 2)
    ribbon2 = np.exp(-((g - 0.405) / 0.026) ** 2) * 0.75
    swirl = 0.5 + 0.5 * np.sin((px * 1.4 - py * 1.8 + pz * 0.5) * 2.2 + 4.8 * cloud + 0.65)
    veil = smoothstep(0.58, 0.92, swirl)
    rcol = _ramp(clamp01(cloud * 1.55 - 0.16), [C["primary"], C["accent"], C["secondary"]])
    rcol_b = mix(rcol, C["pearl"], 0.32)
    rib_col = mix(_ramp(clamp01(ny * 0.55 + 0.5 + 0.25 * cloud), [C["accent"], C["secondary"], C["primary"]]), C["pearl"], 0.22)

    inner = env_t * trans * 0.36 + C["deep"][None, None, :] * 0.16
    inner += tint[None, None, :] * (0.05 + 0.10 * cloud[..., None])
    inner += rcol * (0.28 * veil + 0.10 * cloud)[..., None]
    inner += rib_col * (0.64 * ribbon + 0.42 * ribbon2)[..., None]
    inner += mix(C["secondary"], C["pearl"], 0.4) * (0.10 * smoothstep(0.30, 0.55, g) * (1 - smoothstep(0.55, 0.72, g)))[..., None]
    inner *= (0.68 + 0.44 * cloud[..., None])

    # caustic crescent hugging the lower-right rim
    theta = np.arctan2(ny, nx)
    crescent = np.exp(-((rn - 0.82) / 0.052) ** 2) * smoothstep(0.05, 0.72, np.cos(theta + 0.92))
    inner += mix(C["secondary"], C["pearl"], 0.50) * (0.88 * crescent)[..., None]
    focus = np.exp(-((rn - 0.78) / 0.095) ** 2) * smoothstep(0.75, 0.99, np.cos(theta + 0.92))
    inner += C["pearl"] * (0.32 * focus)[..., None]

    # a few subtle suspended bubbles
    rng = np.random.default_rng(seed + 71)
    for _ in range(4):
        ang = rng.uniform(0, 2 * math.pi)
        rad = rng.uniform(0.14, 0.56)
        bx, by = math.cos(ang) * rad, math.sin(ang) * rad
        br = rng.uniform(0.022, 0.046)
        dist = np.sqrt((X - bx) ** 2 + (Y - by) ** 2)
        ring = np.exp(-((dist - br) / (br * 0.30 + 1e-4)) ** 2)
        dot = np.exp(-(((X - (bx - br * 0.32)) ** 2 + (Y - (by + br * 0.32)) ** 2) / (br * 0.28 + 1e-4) ** 2))
        inner += mix(C["secondary"], C["pearl"], 0.5) * (0.30 * ring + 0.28 * dot)[..., None]

    # combine transmission and front-surface reflection
    col = inner * (1.0 - 0.22 * F[..., None]) + refl * (0.25 + 0.72 * F)[..., None]
    rim = np.exp(-((rn - 0.958) / 0.028) ** 2)
    col += mix(C["secondary"], C["pearl"], 0.55) * (0.30 * rim * (0.45 + 0.55 * (1.0 - nz)))[..., None]
    return col.astype(np.float32)


def _shade_chrome(X, Y, rn, nx, ny, nz, R, C, seed, R0, p, s) -> np.ndarray:
    d = R.copy()
    # optional engraved / printed surface motifs keep the chrome reflective
    pattern = p.get("pattern")
    motif = None
    if pattern == "stripe":
        v = np.abs(np.sin((nx * 0.85 + ny * 0.55) * 3.6 + 0.35))
        motif = smoothstep(0.16, 0.02, v)
    elif pattern == "rings":
        q = np.sqrt((nx + 0.18) ** 2 + (ny - 0.10) ** 2)
        motif = smoothstep(0.035, 0.0, np.abs(q - 0.42)) + 0.8 * smoothstep(0.025, 0.0, np.abs(q - 0.28))
        motif = np.clip(motif, 0, 1)
    elif pattern == "dots":
        gx = (X * 5.5 + 0.25) % 1.0 - 0.5
        gy = (Y * 5.5 + 0.25) % 1.0 - 0.5
        motif = smoothstep(0.20, 0.13, np.sqrt(gx * gx + gy * gy))
    elif pattern == "chevron":
        v = np.abs((((X * 2.3 + np.abs(Y) * 1.45) % 0.9) - 0.45))
        motif = smoothstep(0.11, 0.03, v)
    elif pattern == "meridian":
        ang = np.arctan2(nx, nz)
        motif = smoothstep(0.07, 0.015, np.abs(np.sin(ang * 2.0 + 0.3))) * smoothstep(0.002, 0.12, nz)
        motif2 = smoothstep(0.045, 0.01, np.abs(np.sin((ny + 0.2) * 2.0))) * 0.8
        motif = np.clip(motif + motif2, 0, 1)
    elif pattern == "waves":
        v = np.sin(ny * 8.0 + np.sin(nx * 3.2) * 1.2 + 0.4)
        motif = smoothstep(0.82, 0.97, v) + 0.7 * smoothstep(-0.92, -0.99, v)
        motif = np.clip(motif, 0, 1)

    raw = studio_env(d, C, "chrome") * 1.04
    c = np.clip(raw, 0.0, 1.0)
    # gentle S-curve in linear light keeps the chrome graphic and contrasty
    col = (c * c * (3.0 - 2.0 * c)) * 1.03

    if motif is not None:
        # tinted metallic inlay with a dark crisp outline for depth
        inlay = mix(C["accent"], C["pearl"], 0.12) * 0.95 + col * 0.25
        dark_edge = np.clip(motif - 0.35, 0, 1) * (1 - motif) * 4.0
        col = col * (1.0 - 0.62 * motif[..., None]) + inlay * (0.62 * motif[..., None])
        col *= (1.0 - 0.35 * dark_edge[..., None])

    # high-contrast chrome grading: keep highlights pearly, deepen reflections
    lum = np.sum(col * np.array([0.2126, 0.7152, 0.0722], dtype=np.float32), axis=-1, keepdims=True)
    col = col * 1.06
    col = np.clip(col, 0.0, 1.25)
    # pearly rim + coloured fresnel edge
    F = np.clip(1.0 - nz, 0, 1)
    rim = smoothstep(0.62, 0.98, F)
    edge_col = mix(C["secondary"], C["accent"], 0.35)
    col += C["pearl"] * (0.32 * rim ** 2)[..., None]
    col += edge_col * (0.30 * rim)[..., None]
    # small crisp specular hotspot
    hx, hy = nx + 0.30, ny - 0.36
    hot = np.exp(-(hx * hx / 0.006 + hy * hy / 0.004))
    col += C["pearl"] * (0.42 * hot)[..., None]
    return col.astype(np.float32)


def _shade_jelly(X, Y, rn, nx, ny, nz, R, C, seed, R0, p, s) -> np.ndarray:
    L = KEY_AXIS
    ndl = nx * L[0] + ny * L[1] + nz * L[2]
    diff = np.clip(0.5 + 0.5 * ndl, 0.0, 1.0)

    cloud = fbm(X * 1.8 + 2.3, Y * 1.8 - 1.1, seed + 9, 4)
    cloud2 = fbm(X * 2.5 - 0.8, Y * 2.5 + 2.6, seed + 23, 3)

    # deep saturated gummy body with a rich tonal ramp (kept below clipping)
    shadow = C["primary"] * 0.12 + C["deep"] * 0.72
    d1 = smoothstep(0.03, 0.78, diff)
    d2 = smoothstep(0.64, 1.0, diff)
    body = mix(shadow, C["primary"] * 0.68, d1[..., None])
    body += C["secondary"] * ((0.20 * d2 * d2) * (0.60 + 0.40 * cloud))[..., None]
    body *= (0.76 + 0.44 * cloud[..., None])

    # cut-out depth in the lower-left, light pooling at upper-left
    dark_edge = smoothstep(0.58, 1.0, rn) * smoothstep(0.10, -0.85, ny) * smoothstep(0.15, -0.65, nx)
    body *= (1.0 - 0.66 * dark_edge)[..., None]
    bottom_shadow = smoothstep(0.15, -0.9, ny) * smoothstep(0.25, 0.9, nx)
    body *= (1.0 - 0.22 * bottom_shadow)[..., None]
    topglow = np.exp(-(((nx + 0.26) / 0.44) ** 2 + ((ny - 0.36) / 0.40) ** 2))
    body += mix(C["primary"], C["secondary"], 0.45) * (0.10 * topglow)[..., None]

    # subsurface glow on lower-right rim (translucent backlight)
    theta = np.arctan2(ny, nx)
    sss = np.exp(-((rn - 0.86) / 0.095) ** 2) * smoothstep(0.08, 0.80, np.cos(theta + 0.58))
    body += mix(C["secondary"], C["accent"], 0.30) * (0.36 * sss * (0.50 + 0.55 * cloud2))[..., None]
    inner = np.exp(-(((nx - 0.22) / 0.5) ** 2 + ((ny + 0.30) / 0.42) ** 2))
    body += C["accent"] * (0.10 * inner)[..., None]

    # suspended micro-bubbles
    rng = np.random.default_rng(seed + 33)
    for _ in range(6):
        ang = rng.uniform(0, 2 * math.pi)
        rad = rng.uniform(0.12, 0.68)
        bx, by = math.cos(ang) * rad, math.sin(ang) * rad * 0.92
        br = rng.uniform(0.018, 0.042)
        dist = np.sqrt((X - bx) ** 2 + (Y - by) ** 2)
        ring = np.exp(-((dist - br) / (br * 0.34 + 1e-4)) ** 2)
        body += mix(C["secondary"], C["pearl"], 0.55) * (0.22 * ring)[..., None]
        body -= C["deep"] * (0.20 * np.exp(-(dist / (br * 1.4 + 1e-4)) ** 2) * (dist < br * 0.9))[..., None]

    # glossy wet reflection
    refl = studio_env(R, C, "jelly")
    F = 0.045 + 0.55 * np.clip(1.0 - nz, 0, 1) ** 3
    key = _box_mask(R, KEY_AXIS, (0.235, 0.135), 0.110, 0.012, rot=-0.24)
    hot = _box_mask(R, KEY_AXIS, (0.072, 0.038), 0.034, 0.009, rot=-0.24)
    strip = _box_mask(R, STRIP_AXIS, (0.042, 0.24), 0.040, 0.014, rot=0.20)
    col = body * 0.96
    col += refl * (0.09 + 0.32 * F)[..., None]
    col += C["pearl"] * (1.42 * key + 1.00 * hot)[..., None]
    col += mix(C["secondary"], C["pearl"], 0.30) * (0.42 * strip)[..., None]
    col += mix(C["secondary"], C["pearl"], 0.4) * (0.26 * sss)[..., None]
    # crisp secondary specular dot near the right shoulder
    hx, hy = nx + 0.56, ny - 0.06
    spot = np.exp(-(hx * hx / 0.0012 + hy * hy / 0.006))
    col += C["pearl"] * (0.55 * spot)[..., None]
    return col.astype(np.float32)


def _shade_energy(X, Y, rn, nx, ny, nz, R, C, seed, R0, p, s) -> np.ndarray:
    theta = np.arctan2(ny, nx)
    u = X * 1.30 + 0.6
    v = Y * 1.30 - 0.3
    w1 = fbm(u + 2.7, v - 1.4, seed + 3, 3) - 0.5
    w2 = fbm(u - 3.1, v + 2.2, seed + 17, 3) - 0.5
    f1 = fbm(u + 2.2 * w1, v + 2.2 * w2, seed + 5, 4)
    cloud = fbm(u * 1.9 + 2.0 * w2, v * 1.9 - 2.0 * w1, seed + 23, 3)
    fade = smoothstep(0.05, 0.34, rn)
    fade_edge = 1.0 - 0.55 * smoothstep(0.86, 1.0, rn)

    # deep stellar plasma with a controlled warm core
    deep_tint = mix(C["deep"], C["primary"], 0.30)
    flow = _ramp(
        clamp01((f1 - 0.27) / 0.46),
        [deep_tint, mix(C["deep"], C["primary"], 0.58), C["primary"] * 0.86, C["accent"] * 0.88, C["warm"] * 0.86],
    )
    core = np.exp(-((rn / 0.74) ** 2) * 1.8)
    neb = 0.72 + 0.42 * cloud
    col = flow * ((0.46 + 0.23 * core) * neb)[..., None]

    # spiral arms, faded near the centre so they never converge into a pinch
    twist = 4.6 * rn + 3.2 * (f1 - 0.5) + 0.62 * seed * 0.01
    arm_a = 0.5 + 0.5 * np.cos(3.0 * theta + twist + 0.35)
    arm_b = 0.5 + 0.5 * np.cos(5.0 * theta - 0.62 * twist + 1.65)
    arm_a = 0.5 + (arm_a - 0.5) * fade
    arm_b = 0.5 + (arm_b - 0.5) * fade
    vein1 = smoothstep(0.925, 0.998, arm_a)
    vein2 = smoothstep(0.955, 0.999, arm_b) * 0.60
    halo1 = smoothstep(0.66, 0.96, arm_a)

    # fine plasma filaments carved from a noise contour
    f2 = fbm(u * 2.2 + 2.0 * w2 + 1.4 * f1, v * 2.2 - 2.0 * w1 - 1.4 * f1, seed + 31, 4)
    thin = np.exp(-((f2 - 0.545) / 0.032) ** 2) * smoothstep(0.38, 0.62, f1) * fade * fade_edge
    veil = fade_edge * (0.60 + 0.40 * core)
    col += mix(C["primary"], C["secondary"], 0.55) * (halo1 * veil * (0.20 + 0.10 * cloud))[..., None]
    vein_col = mix(C["secondary"], C["pearl"], 0.52)
    col += vein_col * ((vein1 * 0.80 + vein2 * 0.48 + thin * 0.42) * veil * (0.68 + 0.38 * core))[..., None]

    # warm core star and a few bright nebula flecks
    hotcore = np.exp(-(((nx + 0.04) / 0.22) ** 2 + ((ny + 0.06) / 0.20) ** 2))
    col += mix(C["warm"], C["pearl"], 0.42) * (0.46 * hotcore)[..., None]
    fleck = smoothstep(0.66, 0.78, cloud) * (1 - smoothstep(0.80, 0.92, cloud)) * fade_edge
    col += C["pearl"] * (0.16 * fleck)[..., None]

    # spherical shading for volume
    ndl = nx * KEY_AXIS[0] + ny * KEY_AXIS[1] + nz * KEY_AXIS[2]
    shade = 0.70 + 0.34 * np.clip(ndl * 0.5 + 0.5, 0, 1)
    col *= shade[..., None]
    # dark inner edge + thin electric rim
    edge = smoothstep(0.72, 1.0, rn)
    col *= (1.0 - 0.55 * edge)[..., None]
    rim = np.exp(-((rn - 0.950) / 0.024) ** 2) * (0.55 + 0.45 * smoothstep(0.25, 0.75, cloud))
    col += mix(C["secondary"], C["pearl"], 0.35) * (0.85 * rim)[..., None]

    # glassy plasma shell
    refl = studio_env(R, C, "glass")
    F = 0.04 + 0.42 * np.clip(1.0 - nz, 0, 1) ** 4
    key = _box_mask(R, KEY_AXIS, (0.220, 0.130), 0.105, 0.032, rot=-0.24)
    hot = _box_mask(R, KEY_AXIS, (0.068, 0.036), 0.032, 0.028, rot=-0.24)
    strip = _box_mask(R, STRIP_AXIS, (0.042, 0.21), 0.038, 0.030, rot=0.18)
    col += refl * (0.045 + 0.16 * F)[..., None]
    col += C["pearl"] * (0.58 * key + 0.42 * hot)[..., None]
    col += mix(C["secondary"], C["pearl"], 0.35) * (0.24 * strip)[..., None]
    return col.astype(np.float32)


def _shade_holo(X, Y, rn, nx, ny, nz, R, C, seed, R0, p, s) -> np.ndarray:
    # distort reflection rays for a liquid-iridescent feel
    wx = fbm(X * 1.7 + 4.2, Y * 1.7 - 1.3, seed + 3, 3) - 0.5
    wy = fbm(X * 1.7 - 2.7, Y * 1.7 + 3.8, seed + 19, 3) - 0.5
    wz = fbm(X * 1.4 + 1.1, Y * 1.4 + 0.6, seed + 37, 3) - 0.5
    d = R + np.stack([0.19 * wx, 0.19 * wy, 0.12 * wz], -1).astype(np.float32)
    d = _norm(d)
    refl = studio_env(d, C, "holo")

    # broad smooth thin-film bands (no noisy speckle)
    stops = [C["secondary"], C["primary"], C["accent"], C["warm"], C["secondary"]]
    blend = fbm(X * 1.05 + 0.7 * wy, Y * 1.05 - 0.6 * wx, seed + 7, 3)
    phase = 0.44 + 0.50 * blend + 0.24 * (nx * 0.8 + ny * 0.6) - 0.11 * nz + 0.045 * np.sin(ny * 6.5 + nx * 2.0 + seed * 0.1)
    holo = cosine_palette(phase * 1.16, stops)
    holo2 = cosine_palette(phase * 1.16 + 0.11, stops)
    holo = mix(holo, holo2, 0.28)
    # richer chroma while keeping the pastel foil softness
    lum = np.sum(holo * np.array([0.2126, 0.7152, 0.0722], dtype=np.float32), axis=-1, keepdims=True)
    holo = np.clip(lum + (holo - lum) * 1.22, 0.0, 1.0)

    ndl = np.clip(nx * KEY_AXIS[0] + ny * KEY_AXIS[1] + nz * KEY_AXIS[2], -1, 1)
    shade = 0.46 + 0.54 * np.clip(ndl * 0.5 + 0.5, 0, 1)
    edge_dark = 1.0 - 0.36 * smoothstep(0.58, 1.0, rn)
    col = holo * ((0.82 * shade) * edge_dark)[..., None] + refl * (0.11 * shade)[..., None]

    # luminous interference pinstripes
    lines = (0.5 + 0.5 * np.cos(phase * 10.0 * math.pi + 0.8 * np.sin((nx - ny) * 4.0))) ** 3
    col += mix(holo, C["pearl"], 0.55) * (0.13 * lines * shade)[..., None]

    F = 0.06 + 0.46 * np.clip(1.0 - nz, 0, 1) ** 4
    key = _box_mask(d, KEY_AXIS, (0.225, 0.132), 0.105, 0.014, rot=-0.24)
    hot = _box_mask(d, KEY_AXIS, (0.072, 0.036), 0.032, 0.010, rot=-0.24)
    strip = _box_mask(d, STRIP_AXIS, (0.050, 0.25), 0.045, 0.016, rot=0.18)
    arc = _box_mask(d, _axis(0.40, 0.55, 0.73), (0.028, 0.12), 0.028, 0.012, rot=0.55)
    col += refl * (0.06 * F)[..., None]
    col += C["pearl"] * (1.18 * key + 0.70 * hot + 0.50 * arc)[..., None]
    col += mix(C["secondary"], C["pearl"], 0.28) * (0.40 * strip)[..., None]
    rim = smoothstep(0.82, 1.0, rn)
    col += cosine_palette(phase + 0.32, stops) * (0.26 * rim * shade)[..., None]
    col += C["pearl"] * (0.20 * np.exp(-((rn - 0.975) / 0.020) ** 2))[..., None]
    return col.astype(np.float32)


def _shade_liquid(X, Y, rn, nx, ny, nz, R, C, seed, R0, p, s) -> np.ndarray:
    w1 = fbm(X * 1.65 + 1.9, Y * 1.65 - 3.2, seed + 3, 4) - 0.5
    w2 = fbm(X * 1.65 - 4.1, Y * 1.65 + 2.2, seed + 17, 4) - 0.5
    w3 = fbm(X * 2.2 + 0.7, Y * 2.2 + 1.4, seed + 31, 3) - 0.5
    rip1 = np.sin(ny * 7.0 + nx * 2.6 + 3.0 * w1)
    rip2 = np.cos(nx * 6.0 - ny * 3.4 + 2.6 * w2)
    Nw = np.stack([nx + 0.23 * w1 + 0.040 * rip1, ny + 0.23 * w2 + 0.040 * rip2, nz + 0.06 * w3], -1).astype(np.float32)
    Nw = _norm(Nw)
    Rw = 2.0 * Nw[..., 2:3] * Nw - np.array([0.0, 0.0, 1.0], dtype=np.float32)
    Rw = _norm(Rw)
    raw = studio_env(Rw, C, "chrome") * 1.04
    c = np.clip(raw, 0.0, 1.0)
    refl = (c * c * (3.0 - 2.0 * c)) * 1.03

    # mercury pools: blend rich pigments into darker reflection zones
    pool = fbm(X * 1.8 + 4.6 * w1, Y * 1.8 + 4.6 * w2, seed + 47, 4)
    tintc = _ramp(clamp01((pool - 0.24) / 0.50), [C["deep"], C["primary"], C["secondary"], C["accent"], C["warm"]])
    pmask = smoothstep(0.42, 0.78, pool)
    col = refl * 0.90
    col = mix(col, col * 0.34 + tintc * 0.72, (0.46 * pmask)[..., None])

    # bright liquid metal contour ripples, faded at centre and rim
    g = fbm(X * 1.9 + 4.0 * w2, Y * 1.9 - 4.0 * w1, seed + 53, 4)
    fade = smoothstep(0.05, 0.30, rn) * (1.0 - smoothstep(0.82, 0.98, rn))
    ridge = np.exp(-((g - 0.51) / 0.040) ** 2) * fade
    col += mix(C["secondary"], C["pearl"], 0.55) * (0.36 * ridge)[..., None]

    F = 0.05 + 0.62 * np.clip(1.0 - nz, 0, 1) ** 4
    key = _box_mask(Rw, KEY_AXIS, (0.225, 0.130), 0.105, 0.034, rot=-0.24)
    hot = _box_mask(Rw, KEY_AXIS, (0.072, 0.038), 0.034, 0.028, rot=-0.24)
    strip = _box_mask(Rw, STRIP_AXIS, (0.055, 0.27), 0.050, 0.032, rot=0.18)
    col += C["pearl"] * (1.05 * key + 0.65 * hot)[..., None]
    col += mix(C["secondary"], C["pearl"], 0.25) * (0.55 * strip)[..., None]
    col += refl * (0.06 * F)[..., None]
    rim = smoothstep(0.78, 1.0, rn)
    col += mix(C["secondary"], C["accent"], 0.35) * (0.30 * rim)[..., None]
    return col.astype(np.float32)


# ----------------------------------------------------------------------------
# Public API
# ----------------------------------------------------------------------------
SHADERS = {
    "glass": _shade_glass,
    "chrome": _shade_chrome,
    "jelly": _shade_jelly,
    "energy": _shade_energy,
    "holo": _shade_holo,
    "liquid": _shade_liquid,
}

AURA = {
    "glass": (0.16, 0.022),
    "chrome": (0.10, 0.020),
    "jelly": (0.16, 0.024),
    "energy": (0.62, 0.036),
    "holo": (0.24, 0.028),
    "liquid": (0.16, 0.022),
}

GRADE = {
    "glass": (1.30, 1.10),
    "chrome": (1.14, 1.06),
    "jelly": (1.18, 1.12),
    "energy": (1.14, 1.10),
    "holo": (1.34, 1.12),
    "liquid": (1.16, 1.12),
}


def render_orb(
    size: int = 1024,
    material: str = "glass",
    pal: dict | None = None,
    shape: str | dict = "sphere",
    seed: int = 1,
    ss: int = 2,
    orb_scale: float = 0.78,
    aura: float | None = None,
    params: dict | None = None,
) -> np.ndarray:
    """Render an orb and return float32 RGBA (straight alpha, 0..1)."""
    pal = pal or make_pal()
    C = _prepare_colors(pal)
    p = dict(params or {})
    S = size * ss
    R0 = orb_scale

    lin = ((np.arange(S, dtype=np.float32) + 0.5) / S - 0.5) * 2.0
    Xg, Yrow = np.meshgrid(lin, lin)
    X = Xg.astype(np.float32)
    Y = (-Yrow).astype(np.float32)

    if isinstance(shape, str):
        shp = SHAPES.get(shape, SHAPES["sphere"])
    else:
        shp = shape
    sx = float(shp.get("sx", 1.0))
    sy = float(shp.get("sy", 1.0))
    rot = float(shp.get("rot", 0.0))
    terms = shp.get("terms", [])

    # Smooth analytic warp W(z) of the unit disk (regular at the centre).
    ca, sa = math.cos(rot), math.sin(rot)
    u = (X * ca + Y * sa) / sx
    v = (-X * sa + Y * ca) / sy
    rho = np.sqrt(u * u + v * v)
    phi = np.arctan2(v, u)
    Wu = u.copy()
    Wv = v.copy()
    for k, amp, phase in terms:
        rk = rho ** k
        Wu += amp * rk * np.cos(k * phi + phase)
        Wv += amp * rk * np.sin(k * phi + phase)
    q = Wu * Wu + Wv * Wv
    # inside is q < 1; rn is the normalised radial parameter used by the shaders
    z = R0 * np.sqrt(np.maximum(1.0 - q, 0.0)) / max(math.sqrt(sx * sy), 1e-4)
    rn = np.sqrt(q)
    rn_c = np.clip(rn, 0.0, 0.999999)
    grad_bound = np.sqrt(np.maximum((Wu * Wu + Wv * Wv), 1e-8))

    h = 2.0 / S
    dzdx = np.gradient(z, h, axis=1).astype(np.float32)
    dzdy = -np.gradient(z, h, axis=0).astype(np.float32)
    nx = -dzdx
    ny = -dzdy
    nz = np.ones_like(z)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nx *= inv
    ny *= inv
    nz *= inv

    R = np.stack([2.0 * nz * nx, 2.0 * nz * ny, 2.0 * nz * nz - 1.0], -1).astype(np.float32)
    R = _norm(R)

    aa = 1.4 * (2.0 / S)
    # signed distance to the blob boundary, in canvas units
    sd = (1.0 - rn) * R0 * 0.86
    mask = np.clip(sd / aa + 0.5, 0.0, 1.0).astype(np.float32)

    # path length through the object (for absorption)
    path_s = 2.0 * np.sqrt(np.maximum(1.0 - rn_c * rn_c, 0.0))

    shader = SHADERS[material]
    rgb_lin = shader(X, Y, rn_c, nx, ny, nz, R, C, seed, R0, p, path_s)
    rgb_lin = np.nan_to_num(rgb_lin, nan=0.0, posinf=2.0, neginf=0.0)
    rgb = lin_to_srgb(np.clip(rgb_lin, 0.0, 1.0))
    # per-material final grade: richer chroma and a gentle contrast lift
    gs, gc = GRADE.get(material, (1.0, 1.0))
    if gs != 1.0 or gc != 1.0:
        lum_g = (rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722)[..., None]
        rgb = lum_g + (rgb - lum_g) * gs
        rgb = (rgb - 0.5) * gc + 0.5
        rgb = np.clip(rgb, 0.0, 1.0)

    # ---- composite interior + soft aura on transparent canvas ----
    P = rgb * mask[..., None]
    A = mask.copy()

    aura_amt, aura_sig = AURA.get(material, (0.14, 0.022))
    if aura is not None:
        aura_amt = aura_amt * aura
    if aura_amt > 0:
        blur = gaussian_filter(mask, sigma=S * aura_sig)
        r_win = np.sqrt(X * X + Y * Y)
        edge_window = 1.0 - smoothstep(0.88, 0.995, r_win)
        glow_a = np.clip(blur * aura_amt * 1.5, 0.0, 0.85) * (1.0 - mask) * edge_window
        glow_c = C.get("glow", C["secondary"])
        if material == "energy":
            glow_c = mix(C["glow"], C["accent"], 0.35)
        gc = lin_to_srgb(np.clip(glow_c, 0.0, 1.0))
        P = P + gc[None, None, :] * glow_a[..., None]
        A = A + glow_a * (1.0 - A)

    if ss > 1:
        P2 = P.reshape(size, ss, size, ss, 3).mean(axis=(1, 3))
        A2 = A.reshape(size, ss, size, ss).mean(axis=(1, 3))
    else:
        P2, A2 = P, A
    rgb_out = P2 / np.maximum(A2[..., None], 1e-6)
    out = np.concatenate([np.clip(rgb_out, 0.0, 1.0), np.clip(A2[..., None], 0.0, 1.0)], axis=-1)
    return out.astype(np.float32)


def render_orb_to_png(path: Path, **kwargs) -> np.ndarray:
    arr = render_orb(**kwargs)
    save_png_array(arr, path)
    return arr


if __name__ == "__main__":
    # quick smoke test
    import sys

    which = sys.argv[1] if len(sys.argv) > 1 else "glass"
    pal = make_pal(primary="#7C4DFF", secondary="#2DE2E6", accent="#FF5FA2", warm="#FFB547", tint="#B9F6FF")
    shape = {"glass": "sphere", "chrome": "sphere", "jelly": "squish", "energy": "sphere", "holo": "sphere", "liquid": "wavy"}[which]
    arr = render_orb(1024, which, pal, shape=shape, seed=4)
    outp = Path("tools/pulse/_test_" + which + ".png")
    save_png_array(arr, outp)
    print("wrote", outp)
