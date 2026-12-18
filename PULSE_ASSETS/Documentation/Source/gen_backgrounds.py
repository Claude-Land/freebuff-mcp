"""Generate the six 1920x1080 PULSE environments (PNG + WebP) and their previews."""
from __future__ import annotations

import math
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter

from common import (
    OUT, PREVIEWS, ensure_dirs, fbm, font, gradient_image, hex_lin, hex_rgb, lin_to_srgb, mix, save_rgb_array, smoothstep, srgb_to_lin, vnoise,
)
from preview_utils import add_glass_card, draw_header, make_bg, paste_fit

W, H = 1920, 1080
A = W / H
SCALE = 2
BG_DIR = OUT / "Backgrounds"


# ----------------------------------------------------------------------------
# Shared helpers
# ----------------------------------------------------------------------------
def grid():
    x = (np.arange(W, dtype=np.float32) + 0.5) / W
    y = (np.arange(H, dtype=np.float32) + 0.5) / H
    X, Y = np.meshgrid(x, y)
    ax = (X - 0.5) * A
    ay = Y - 0.5
    return X.astype(np.float32), Y.astype(np.float32), ax.astype(np.float32), ay.astype(np.float32)


def calm_mask(ax, ay, sx=0.50, sy=0.40):
    return np.exp(-(((ax / sx) ** 2 + (ay / sy) ** 2) * 1.35)).astype(np.float32)


def ramp(t, colors):
    cols = np.stack([hex_lin(c) if isinstance(c, str) else np.asarray(c, dtype=np.float32) for c in colors], 0)
    n = len(cols) - 1
    x = np.clip(t, 0, 1) * n
    i0 = np.clip(np.floor(x).astype(np.int32), 0, n - 1)
    f = (x - i0)[..., None]
    return cols[i0] * (1 - f) + cols[i0 + 1] * f


def vignette(lin, strength=0.38, start=0.42, end=1.12):
    X, Y, ax, ay = grid()
    r = np.sqrt(ax * ax + ay * ay) / 0.95
    v = smoothstep(start, end, r)
    return lin * (1.0 - strength * v[..., None])


def bloom(lin, threshold=0.55, sigma=20, strength=0.22):
    lum = lin[..., 0] * 0.2126 + lin[..., 1] * 0.7152 + lin[..., 2] * 0.0722
    hi = lin * smoothstep(threshold, threshold + 0.35, lum)[..., None]
    small = hi[::4, ::4]
    bl = np.stack([gaussian_filter(small[..., c], sigma / 4.0) for c in range(3)], -1)
    bl = np.repeat(np.repeat(bl, 4, axis=0), 4, axis=1)[:H, :W]
    return lin + bl * strength


def add_grain(lin, amount=0.006, seed=1):
    rng = np.random.default_rng(seed)
    return lin + (rng.random((H, W, 1), dtype=np.float32) - 0.5) * amount


def new_layer():
    return Image.new("RGBA", (W * SCALE, H * SCALE), (0, 0, 0, 0))


def composite_layer(lin, layer: Image.Image, opacity=1.0, additive=False):
    """Composite a 2x RGBA layer (sRGB) onto linear RGB canvas."""
    small = layer.resize((W, H), Image.Resampling.LANCZOS)
    arr = np.asarray(small, dtype=np.float32) / 255.0
    rgb = srgb_to_lin(arr[..., :3])
    a = arr[..., 3:4] * opacity
    if additive:
        return lin + rgb * a
    return lin * (1.0 - a) + rgb * a


def composite_glow(lin, layer: Image.Image, blur=18, strength=0.6):
    small = layer.resize((W, H), Image.Resampling.LANCZOS)
    arr = np.asarray(small, dtype=np.float32) / 255.0
    rgb = srgb_to_lin(arr[..., :3])
    a = arr[..., 3:4]
    prem = rgb * a
    prem = np.stack([gaussian_filter(prem[..., c], blur) for c in range(3)], -1)
    return lin + prem * strength


def poly_gradient(layer: Image.Image, pts, stops, direction="vertical", alpha=255, outline=None, width=0):
    """Fill a polygon with a linear gradient (points in 2x layer coordinates)."""
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    x0 = max(0, int(math.floor(min(xs))) - 2)
    y0 = max(0, int(math.floor(min(ys))) - 2)
    x1 = min(layer.width, int(math.ceil(max(xs))) + 2)
    y1 = min(layer.height, int(math.ceil(max(ys))) + 2)
    if x1 <= x0 or y1 <= y0:
        return
    bw, bh = x1 - x0, y1 - y0
    grad = gradient_image(bw, bh, stops, direction)
    mask = Image.new("L", (bw, bh), 0)
    md = ImageDraw.Draw(mask)
    md.polygon([(p[0] - x0, p[1] - y0) for p in pts], fill=alpha)
    grad.putalpha(ImageChops.multiply(grad.getchannel("A"), mask))
    layer.alpha_composite(grad, (x0, y0))
    if outline and width > 0:
        d = ImageDraw.Draw(layer)
        d.line(list(pts) + [pts[0]], fill=outline, width=width, joint="curve")


def draw_glossy_ball(layer: Image.Image, cx, cy, r, base_hex, hi_hex, rim_hex, alpha=255, shadow=True, spec=True, squash=1.0, rot=0.0):
    """Shaded glossy sphere drawn at 2x layer coordinates."""
    cx, cy, r = cx * W * SCALE, cy * H * SCALE, r * SCALE
    pad = int(r * 1.35)
    size = pad * 2
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = (xx - pad) / r
    v = (yy - pad) / r
    if rot:
        c, s = math.cos(rot), math.sin(rot)
        u, v = c * u + s * v, -s * u + c * v
    v = v / squash
    rr = np.sqrt(u * u + v * v)
    mask = np.clip((1.0 - rr) * r / 1.5 + 0.5, 0, 1)
    nz = np.sqrt(np.clip(1.0 - rr * rr, 0, 1))
    base = hex_lin(base_hex)
    hi = hex_lin(hi_hex)
    rim = hex_lin(rim_hex)
    # light from upper-left
    L = np.array([-0.45, -0.55, 0.70], dtype=np.float32)
    L /= np.linalg.norm(L)
    diff = np.clip(u * L[0] + v * L[1] + nz * L[2], 0, 1)
    col = base[None, None, :] * (0.22 + 0.72 * diff[..., None]) + hi[None, None, :] * (0.42 * diff[..., None] ** 2.2)
    # rim light lower-right
    rimw = np.clip(1.0 - nz, 0, 1) ** 2.4 * np.clip(0.5 + 0.5 * (u * 0.6 + v * 0.8), 0, 1)
    col += rim[None, None, :] * (0.85 * rimw[..., None])
    # soft specular
    if spec:
        sp = np.exp(-(((u + 0.36) / 0.20) ** 2 + ((v + 0.40) / 0.13) ** 2))
        sp2 = np.exp(-(((u + 0.48) / 0.055) ** 2 + ((v + 0.52) / 0.045) ** 2))
        col += np.ones(3, dtype=np.float32) * (0.75 * sp + 0.9 * sp2)[..., None]
    col = lin_to_srgb(np.clip(col, 0, 1))
    rgba = np.dstack([col, mask[..., None] * (alpha / 255.0)])
    patch = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), "RGBA")
    if shadow:
        sh = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.ellipse([pad * 0.55, pad * 1.28, pad * 1.55, pad * 1.62], fill=(4, 2, 12, 110))
        sh = sh.filter(ImageFilter.GaussianBlur(r * 0.12))
        layer.alpha_composite(sh, (int(cx - pad), int(cy - pad)))
    layer.alpha_composite(patch, (int(cx - pad), int(cy - pad)))


def draw_donut(layer: Image.Image, cx, cy, r, glaze_hex, dough_hex, hi_hex, rim_hex, rot=0.0, sprinkles=True, seed=1):
    """Glossy torus donut at 2x layer coordinates."""
    cx, cy, r = cx * W * SCALE, cy * H * SCALE, r * SCALE
    pad = int(r * 1.35)
    size = pad * 2
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = (xx - pad) / r
    v = (yy - pad) / r
    c, s = math.cos(rot), math.sin(rot)
    ur, vr = c * u + s * v, -s * u + c * v
    d = np.sqrt(ur * ur + vr * vr)
    R0, tube = 0.62, 0.30
    q = np.abs(d - R0)
    mask = np.clip((tube - q) * r / 1.5 + 0.5, 0, 1)
    # tube cross-section normal
    ang = np.arctan2(vr, ur)
    radial = (d - R0) / tube
    nz = np.sqrt(np.clip(1.0 - radial * radial, 0, 1))
    nx = np.cos(ang) * radial
    ny = np.sin(ang) * radial
    L = np.array([-0.45, -0.55, 0.70], dtype=np.float32)
    L /= np.linalg.norm(L)
    diff = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    glaze = hex_lin(glaze_hex)
    dough = hex_lin(dough_hex)
    hi = hex_lin(hi_hex)
    rim = hex_lin(rim_hex)
    # dough base, glaze on top (upper/outer half)
    glaze_mask = smoothstep(-0.15, 0.25, nz * 0.7 + (-ny) * 0.55 + 0.25 * np.sin(ang * 3 + 0.4))
    base = mix(dough[None, None, :] * np.ones_like(u)[..., None], glaze[None, None, :] * np.ones_like(u)[..., None], glaze_mask[..., None])
    col = base * (0.24 + 0.78 * diff[..., None]) + hi[None, None, :] * (0.34 * diff[..., None] ** 2.4)
    rimw = np.clip(1.0 - nz, 0, 1) ** 2.2 * np.clip(0.5 + 0.5 * (nx * 0.5 + ny * 0.8), 0, 1)
    col += rim[None, None, :] * (0.55 * rimw[..., None])
    # wet glaze highlights
    sp = np.exp(-(((ur + 0.36) / 0.20) ** 2 + ((vr + 0.42) / 0.075) ** 2)) * glaze_mask
    sp2 = np.exp(-(((ur - 0.48) / 0.07) ** 2 + ((vr - 0.12) / 0.24) ** 2)) * glaze_mask * 0.5
    col += np.ones(3, dtype=np.float32) * (0.70 * sp + 0.45 * sp2)[..., None]
    col = lin_to_srgb(np.clip(col, 0, 1))
    rgba = np.dstack([col, mask[..., None]])
    patch = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), "RGBA")
    # shadow
    sh = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([pad * 0.45, pad * 1.30, pad * 1.55, pad * 1.62], fill=(4, 2, 12, 105))
    sh = sh.filter(ImageFilter.GaussianBlur(r * 0.12))
    layer.alpha_composite(sh, (int(cx - pad), int(cy - pad)))
    layer.alpha_composite(patch, (int(cx - pad), int(cy - pad)))
    if sprinkles:
        rng = np.random.default_rng(seed)
        d2 = ImageDraw.Draw(layer)
        cols = ["#FFF6FF", "#FFD84D", "#22D3EE", "#FF4FA8", "#8B5CFF", "#FF8A4C"]
        for _ in range(26):
            a = rng.uniform(0, 2 * math.pi)
            rr = R0 + rng.uniform(-0.14, 0.14)
            px = cx + (math.cos(a) * rr * c - math.sin(a) * rr * s) * r
            py = cy + (math.sin(a) * rr * c + math.cos(a) * rr * s) * r
            # only on upper/glazed side
            if math.sin(a) * 0.7 + 0.4 < 0.05:
                continue
            ln = rng.uniform(0.055, 0.085) * r
            wd = max(3, int(r * 0.032))
            ang2 = rng.uniform(0, math.pi)
            dx, dy = math.cos(ang2) * ln, math.sin(ang2) * ln
            col = cols[int(rng.integers(0, len(cols)))]
            d2.line([(px - dx, py - dy), (px + dx, py + dy)], fill=col, width=wd)
            d2.ellipse([px - dx - wd / 2, py - dy - wd / 2, px - dx + wd / 2, py - dy + wd / 2], fill=col)
            d2.ellipse([px + dx - wd / 2, py + dy - wd / 2, px + dx + wd / 2, py + dy + wd / 2], fill=col)
            # tiny highlight
            d2.line([(px - dx * 0.6, py - dy * 0.6 - wd * 0.18), (px + dx * 0.2, py + dy * 0.2 - wd * 0.18)], fill=(255, 255, 255, 150), width=max(1, wd // 4))


def draw_sparkle_layer(layer: Image.Image, cx, cy, r, color="#FFFFFF", alpha=255, rot=0.0):
    """4-point sparkle at 2x layer coords."""
    cx, cy, r = cx * SCALE, cy * SCALE, r * SCALE
    d = ImageDraw.Draw(layer)
    pts = []
    for i in range(8):
        rad = r if i % 2 == 0 else r * 0.16
        a = rot + i * math.pi / 4
        pts.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))
    fill = hex_rgb(color) + (alpha,) if isinstance(color, str) else color
    d.polygon(pts, fill=fill)


def star_field(lin, count, seed, calm, max_y=1.0, bright=1.0):
    rng = np.random.default_rng(seed)
    X, Y, ax, ay = grid()
    layer = np.zeros((H, W, 3), dtype=np.float32)
    placed = 0
    tries = 0
    while placed < count and tries < count * 8:
        tries += 1
        px = rng.uniform(0, W - 1)
        py = rng.uniform(0, H * max_y - 1)
        ix, iy = int(px), int(py)
        if rng.random() < 0.90 * calm[iy, ix]:
            continue
        placed += 1
        mag = rng.random() ** 3.2
        size = 0.55 + 2.0 * mag
        inten = (0.25 + 1.6 * mag) * bright
        col = np.array([1.0, 0.96, 1.0], dtype=np.float32)
        if rng.random() < 0.3:
            col = np.array(hex_lin(rng.choice(["#7FE9FF", "#FF9BDD", "#FFE38A", "#B9A8FF"])), dtype=np.float32)
        rad = int(math.ceil(size * 3.2))
        x0, x1 = max(0, ix - rad), min(W, ix + rad + 1)
        y0, y1 = max(0, iy - rad), min(H, iy + rad + 1)
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        g = np.exp(-(((xx - px) ** 2 + (yy - py) ** 2) / (2 * size * size)))
        layer[y0:y1, x0:x1] += g[..., None] * col[None, None, :] * inten
    return lin + layer


def save_background(name, lin, seed=1, sat=1.10, contrast=1.04):
    lin = np.clip(lin, 0, 1.2)
    rgb = lin_to_srgb(np.clip(lin, 0, 1))
    lum = (rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722)[..., None]
    rgb = lum + (rgb - lum) * sat
    rgb = (rgb - 0.5) * contrast + 0.5
    rgb = np.clip(rgb, 0, 1)
    ensure_dirs(BG_DIR)
    png = BG_DIR / f"{name}.png"
    save_rgb_array(rgb, png)
    Image.fromarray((rgb * 255 + 0.5).astype(np.uint8), "RGB").save(BG_DIR / f"{name}.webp", quality=90, method=6)
    return png


# ----------------------------------------------------------------------------
# 1. Liquid Dreams
# ----------------------------------------------------------------------------
def bg_liquid_dreams():
    X, Y, ax, ay = grid()
    calm = calm_mask(ax, ay, 0.52, 0.41)
    n1 = fbm(X * 2.0 + 0.4, Y * 2.0 - 0.3, 11, 5)
    n2 = fbm(X * 2.0 + 2.4 * n1, Y * 2.0 + 2.4 * n1, 23, 5)
    n3 = fbm(X * 2.8 - 1.8 * n2, Y * 2.8 + 1.8 * n2, 31, 4)
    t = np.clip(0.5 + 1.35 * (n2 - 0.5) + 0.30 * np.sin((X * 1.2 + Y * 0.8) * 4.0 + 4.0 * n1), 0, 1)
    base = ramp(t, ["#07051C", "#1B0B5E", "#4A1FE0", "#8B3DFF", "#FF3F9E", "#FF7A59", "#FFD24A"]) * 0.62
    base += hex_lin("#22D3EE")[None, None, :] * (0.30 * smoothstep(0.58, 0.9, n3))[..., None]
    # calm centre: deep violet glass
    center_col = mix(hex_lin("#07051C"), hex_lin("#2A126B"), (0.55 + 0.35 * ay)[..., None])
    base = mix(base, center_col, (0.72 * calm)[..., None])

    layer = new_layer()
    # flowing glossy ribbons along top and bottom edges
    def ribbon(y0, amp, freq, phase, thick, stops, flip=1, x_start=-0.05, x_end=1.05, hi="#FFFFFF"):
        xs = np.linspace(x_start, x_end, 240)
        top, bot = [], []
        for xv in xs:
            env = 0.55 + 0.45 * math.sin((xv - x_start) / (x_end - x_start) * math.pi)
            yc = y0 + amp * math.sin(xv * freq * 2 * math.pi + phase) + 0.35 * amp * math.sin(xv * freq * 5.1 + phase * 1.7)
            th = thick * env
            top.append((xv * W * SCALE, (yc - th * 0.5 * flip) * H * SCALE))
            bot.append((xv * W * SCALE, (yc + th * 0.5 * flip) * H * SCALE))
        pts = top + bot[::-1]
        poly_gradient(layer, pts, stops, "vertical")
        # highlight along top edge
        hl = Image.new("RGBA", layer.size, (0, 0, 0, 0))
        hd = ImageDraw.Draw(hl)
        hd.line(top, fill=hi + "CC", width=int(5 * SCALE), joint="curve")
        hl = hl.filter(ImageFilter.GaussianBlur(2 * SCALE))
        layer.alpha_composite(hl)
        d = ImageDraw.Draw(layer)
        d.line(top, fill=hi + "AA", width=int(2.2 * SCALE), joint="curve")

    ribbon(0.865, 0.060, 1.25, 0.4, 0.155, [(0, "#3B1CFF"), (0.45, "#8B3DFF"), (0.8, "#FF3F9E"), (1, "#FF7A59")], hi="#FFE6FA")
    ribbon(0.955, 0.045, 1.75, 1.9, 0.105, [(0, "#FF3F9E"), (0.5, "#FF7A59"), (1, "#FFD24A")], hi="#FFF6D6")
    ribbon(0.085, 0.050, 1.45, 2.1, 0.095, [(0, "#22D3EE"), (0.5, "#6D4DFF"), (1, "#FF3F9E")], flip=-1, hi="#D9FBFF")
    ribbon(0.035, 0.030, 2.1, 0.7, 0.060, [(0, "#8B3DFF"), (0.6, "#FF4FA8"), (1, "#FFB547")], flip=-1, hi="#FFE6FA")

    # glossy liquid blobs at the edges
    blobs = [
        (0.075, 0.72, 118, "#7C4DFF", "#FF6FD8", "#22D3EE"),
        (0.165, 0.87, 66, "#FF4FA8", "#FFD24A", "#22D3EE"),
        (0.925, 0.22, 108, "#22D3EE", "#B9F6FF", "#FF4FA8"),
        (0.845, 0.105, 52, "#FF7A59", "#FFE38A", "#FF4FA8"),
        (0.955, 0.80, 76, "#8B3DFF", "#FF7AC8", "#22D3EE"),
        (0.035, 0.28, 54, "#FF4FA8", "#FFD24A", "#8B5CFF"),
    ]
    for bx, by, br, c1, c2, c3 in blobs:
        draw_glossy_ball(layer, bx, by, br, c1, c2, c3, alpha=245)
    # translucent bubbles
    rng = np.random.default_rng(77)
    d = ImageDraw.Draw(layer)
    for _ in range(26):
        bx, by = rng.uniform(0.02, 0.98), rng.uniform(0.04, 0.96)
        if abs(bx - 0.5) < 0.28 and abs(by - 0.5) < 0.30:
            continue
        br = rng.uniform(5, 22) * SCALE
        x, y = bx * W * SCALE, by * H * SCALE
        d.ellipse([x - br, y - br, x + br, y + br], outline=(255, 255, 255, 90), width=max(2, int(br * 0.12)))
        d.arc([x - br * 0.7, y - br * 0.7, x + br * 0.7, y + br * 0.7], 200, 260, fill=(255, 255, 255, 190), width=max(2, int(br * 0.16)))
    lin = composite_layer(base, layer)
    # calm overlay again to protect the play zone
    lin = mix(lin, center_col * 0.9, (0.26 * calm)[..., None])
    lin = bloom(lin, 0.58, 22, 0.24)
    lin = vignette(lin, 0.40)
    return add_grain(lin, 0.005, 1)


# ----------------------------------------------------------------------------
# 2. Neon Galaxy
# ----------------------------------------------------------------------------
def composite_planet(lin, cx, cy, R, c1, c2, c3, ring=True, ring_cols=("#22D3EE", "#FF4FA8")):
    X, Y, ax, ay = grid()
    px, py = cx * W, cy * H
    pad = int(R * 2.6)
    x0, x1 = max(0, int(px - pad)), min(W, int(px + pad))
    y0, y1 = max(0, int(py - pad)), min(H, int(py + pad))
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    u = (xx - px) / R
    v = (yy - py) / R
    # ring coordinates (tilted)
    ang = math.radians(-22)
    ca, sa = math.cos(ang), math.sin(ang)
    ur, vr = ca * u + sa * v, -sa * u + ca * v
    rd = np.sqrt((ur / 1.95) ** 2 + (vr / 0.46) ** 2)
    ring_mask = smoothstep(0.70, 0.76, rd) * (1 - smoothstep(0.93, 1.0, rd))
    ring_col = mix(hex_lin(ring_cols[0]), hex_lin(ring_cols[1]), (0.5 + 0.5 * np.sin(np.arctan2(vr, ur) * 3.0 + 0.6))[..., None])
    ring_col = ring_col * (0.55 + 0.45 * smoothstep(-0.8, 0.8, ur))[..., None]
    # planet
    rr = np.sqrt(u * u + v * v)
    pmask = np.clip((1 - rr) * R / 1.5 + 0.5, 0, 1)
    nz = np.sqrt(np.clip(1 - rr * rr, 0, 1))
    L = np.array([-0.52, -0.46, 0.72], dtype=np.float32)
    L /= np.linalg.norm(L)
    diff = np.clip(u * L[0] + v * L[1] + nz * L[2], 0, 1)
    bands = 0.5 + 0.5 * np.sin(v * 9.0 + 1.3 * np.sin(u * 3.2 + 0.4) + 0.6)
    pcol = mix(hex_lin(c1), hex_lin(c2), bands[..., None])
    pcol = pcol * (0.10 + 0.95 * diff[..., None] ** 1.2) + hex_lin(c3)[None, None, :] * (0.55 * np.clip(1 - nz, 0, 1) ** 2.6 * np.clip(0.4 + 0.6 * (u * 0.5 + v * 0.8), 0, 1))[..., None]
    pcol += np.ones(3, dtype=np.float32) * (0.35 * np.exp(-(((u + 0.45) / 0.35) ** 2 + ((v + 0.42) / 0.22) ** 2)) * diff)[..., None]
    # composite ring back, planet, ring front
    patch = lin[y0:y1, x0:x1]
    back = ring_mask * (vr < 0.02)
    patch = patch * (1 - 0.75 * back[..., None]) + ring_col * (0.75 * back[..., None])
    patch = patch * (1 - pmask[..., None]) + pcol * pmask[..., None]
    front = ring_mask * (vr >= 0.02)
    patch = patch * (1 - 0.85 * front[..., None]) + ring_col * (0.85 * front[..., None])
    lin[y0:y1, x0:x1] = patch
    return lin


def bg_neon_galaxy():
    X, Y, ax, ay = grid()
    calm = calm_mask(ax, ay, 0.50, 0.40)
    n1 = fbm(X * 2.1 + 0.5, Y * 2.1 - 0.2, 41, 5)
    n2 = fbm(X * 2.1 + 2.6 * n1, Y * 2.1 - 2.6 * n1, 53, 5)
    n3 = fbm(X * 3.0 - 2.0 * n2, Y * 3.0 + 2.0 * n2, 67, 4)
    # deep space base
    base = mix(hex_lin("#040318"), hex_lin("#0C0728"), smoothstep(0.0, 1.0, Y)[..., None])
    base += hex_lin("#3A1BFF")[None, None, :] * (0.10 * np.exp(-(((ax + 0.25) / 0.55) ** 2 + ((ay + 0.20) / 0.45) ** 2)))[..., None]
    # diagonal nebula band from lower-left to upper-right
    line_y = 0.94 - 0.80 * X
    dist = Y - line_y + 0.20 * (n1 - 0.5)
    band = np.exp(-((dist / 0.20) ** 2))
    cloud = smoothstep(0.40, 0.78, n2)
    neb_mask = band * cloud * (1.0 - 0.86 * calm)
    neb_col = ramp(np.clip(0.5 + 0.9 * (n3 - 0.5) + 0.25 * (n2 - 0.5), 0, 1), ["#2A1B8A", "#5B2BFF", "#22D3EE", "#FF4FA8", "#FFB86B"])
    lin = base + neb_col * (0.62 * neb_mask)[..., None]
    lin += hex_lin("#22D3EE")[None, None, :] * (0.26 * band * smoothstep(0.55, 0.86, n3) * (1 - 0.8 * calm))[..., None]
    # secondary corner nebula
    corner = np.exp(-(((X - 0.93) / 0.30) ** 2 + ((Y - 0.88) / 0.26) ** 2)) * smoothstep(0.38, 0.8, n2)
    lin += ramp(n3, ["#5B2BFF", "#FF3F9E", "#FF8A5C"]) * (0.42 * corner)[..., None]
    corner2 = np.exp(-(((X - 0.05) / 0.26) ** 2 + ((Y - 0.12) / 0.22) ** 2)) * smoothstep(0.42, 0.8, n1)
    lin += hex_lin("#22D3EE")[None, None, :] * (0.28 * corner2)[..., None]
    # dark dust lanes
    dust = smoothstep(0.55, 0.75, fbm(X * 3.2 + 1.2 * n2, Y * 3.2 - 1.2 * n2, 71, 4)) * band * (1 - 0.9 * calm)
    lin *= (1.0 - 0.55 * dust)[..., None]

    # planet + moon
    lin = composite_planet(lin, 0.865, 0.205, 112, "#3A1BFF", "#FF4FA8", "#22D3EE", ring=True)
    lin = composite_planet(lin, 0.115, 0.33, 26, "#22D3EE", "#8B5CFF", "#FF9BDD", ring=False)

    # stars (kept out of the central play zone)
    lin = star_field(lin, 760, 91, calm, max_y=1.0, bright=1.0)
    lin = star_field(lin, 90, 97, calm, max_y=1.0, bright=2.2)

    # vector sparkles + bokeh at edges
    layer = new_layer()
    rng = np.random.default_rng(101)
    for _ in range(16):
        bx, by = rng.uniform(0.03, 0.97), rng.uniform(0.05, 0.95)
        if abs(bx - 0.5) < 0.30 and abs(by - 0.5) < 0.32:
            continue
        br = rng.uniform(10, 34) * SCALE
        col = rng.choice(["#22D3EE", "#FF4FA8", "#8B5CFF", "#FFD24A"])
        d = ImageDraw.Draw(layer)
        x, y = bx * W * SCALE, by * H * SCALE
        d.ellipse([x - br, y - br, x + br, y + br], fill=col + "30")
        d.ellipse([x - br, y - br, x + br, y + br], outline=col + "70", width=max(2, int(br * 0.08)))
    layer = layer.filter(ImageFilter.GaussianBlur(2.2 * SCALE))
    for sx, sy, sr, col in [(0.075, 0.14, 22, "#FFFFFF"), (0.93, 0.45, 18, "#B9F6FF"), (0.08, 0.62, 15, "#FFD9F2"), (0.90, 0.70, 24, "#FFFFFF"), (0.74, 0.09, 14, "#FFE38A"), (0.28, 0.90, 16, "#B9F6FF")]:
        draw_sparkle_layer(layer, sx, sy, sr, col, 235)
    lin = composite_layer(lin, layer, additive=True)
    # central dark glass + vignette
    center_col = mix(hex_lin("#040318"), hex_lin("#160B3E"), (0.5 + 0.4 * ay)[..., None])
    lin = mix(lin, center_col, (0.46 * calm)[..., None])
    lin = bloom(lin, 0.52, 24, 0.26)
    lin = vignette(lin, 0.46)
    return add_grain(lin, 0.005, 2)


# ----------------------------------------------------------------------------
# 3. Crystal World
# ----------------------------------------------------------------------------
def draw_crystal(layer, bx, by, tx, ty, width, c_top, c_mid, c_bot, alpha=255, glow=True):
    """Faceted crystal shard from base (bx, by) to tip (tx, ty) in 2x layer coords."""
    bx, by, tx, ty, width = bx * W * SCALE, by * H * SCALE, tx * W * SCALE, ty * H * SCALE, width * SCALE
    dx, dy = tx - bx, ty - by
    L = math.hypot(dx, dy)
    ux, uy = dx / L, dy / L
    px, py = -uy, ux
    bl = (bx + px * width * 0.5, by + py * width * 0.5)
    br = (bx - px * width * 0.5, by - py * width * 0.5)
    ridge = (bx + ux * L * 0.34 + px * width * 0.16, by + uy * L * 0.34 + py * width * 0.16)
    tip = (tx, ty)
    shoulder_l = (bx + ux * L * 0.72 + px * width * 0.30, by + uy * L * 0.72 + py * width * 0.30)
    shoulder_r = (bx + ux * L * 0.72 - px * width * 0.30, by + uy * L * 0.72 - py * width * 0.30)
    # glow copy
    if glow:
        gl = Image.new("RGBA", layer.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(gl)
        gd.polygon([bl, shoulder_l, tip, shoulder_r, br], fill=c_mid + "80")
        gl = gl.filter(ImageFilter.GaussianBlur(14 * SCALE))
        layer.alpha_composite(gl)
    # left facet (bright)
    poly_gradient(layer, [bl, ridge, shoulder_l, tip], [(0, c_bot), (0.55, c_mid), (1, c_top)], "vertical", alpha=alpha)
    # right facet (darker)
    poly_gradient(layer, [br, ridge, shoulder_r, tip], [(0, c_bot), (0.5, c_mid), (1, c_top)], "vertical", alpha=int(alpha * 0.82))
    # top tip facet
    poly_gradient(layer, [shoulder_l, tip, shoulder_r, ridge], [(0, c_top), (1, c_mid)], "vertical", alpha=int(alpha * 0.9))
    d = ImageDraw.Draw(layer)
    lw = max(2, int(2.2 * SCALE))
    d.line([bl, ridge, shoulder_l, tip], fill="#FFFFFF", width=lw, joint="curve")
    d.line([ridge, shoulder_r, tip], fill="#D9FBFF", width=max(2, int(1.4 * SCALE)), joint="curve")
    d.line([ridge, tip], fill="#FFFFFF", width=max(2, int(1.8 * SCALE)))
    d.line([bl, br], fill="#B9F6FF", width=max(2, int(1.2 * SCALE)))
    # inner highlight streak
    hx0, hy0 = bx + ux * L * 0.42 + px * width * 0.05, by + uy * L * 0.42 + py * width * 0.05
    hx1, hy1 = bx + ux * L * 0.86 + px * width * 0.03, by + uy * L * 0.86 + py * width * 0.03
    d.line([(hx0, hy0), (hx1, hy1)], fill=(255, 255, 255, 170), width=max(2, int(1.4 * SCALE)))


def bg_crystal_world():
    X, Y, ax, ay = grid()
    calm = calm_mask(ax, ay, 0.50, 0.40)
    n1 = fbm(X * 2.2 + 0.6, Y * 2.2 - 0.4, 131, 5)
    n2 = fbm(X * 2.2 + 2.2 * n1, Y * 2.2 + 2.2 * n1, 149, 4)
    # icy cavern base
    base = mix(hex_lin("#040A20"), hex_lin("#0B1B4A"), smoothstep(0.0, 0.75, Y)[..., None])
    base = mix(base, hex_lin("#2A1B6B"), (0.55 * smoothstep(0.45, 1.0, Y))[..., None])
    # central mist glow
    mist = np.exp(-(((ax / 0.62) ** 2 + ((ay - 0.06) / 0.42) ** 2) * 1.2))
    base += mix(hex_lin("#22D3EE"), hex_lin("#8B5CFF"), smoothstep(-0.4, 0.4, ax)[..., None]) * (0.24 * mist * (0.55 + 0.45 * n2))[..., None]
    base += hex_lin("#FF4FA8")[None, None, :] * (0.10 * np.exp(-(((ax - 0.35) / 0.35) ** 2 + ((ay - 0.25) / 0.30) ** 2)))[..., None]
    base += hex_lin("#B9F6FF")[None, None, :] * (0.10 * smoothstep(0.55, 0.85, n1) * (1 - 0.7 * calm))[..., None]
    # darken centre for readability
    center_col = mix(hex_lin("#040A20"), hex_lin("#121B52"), (0.5 + 0.35 * ay)[..., None])
    base = mix(base, center_col, (0.58 * calm)[..., None])

    # far crystal silhouettes (blurred, low contrast)
    far = new_layer()
    rng = np.random.default_rng(151)
    for side in (-1, 1):
        for _ in range(7):
            bx = (0.5 + side * rng.uniform(0.34, 0.52)) * W
            tx = bx + rng.uniform(-0.10, 0.10) * W
            ty = rng.uniform(0.12, 0.42) * H
            draw_crystal(far, bx, 1.04, tx, ty, rng.uniform(55, 110), "#7FE9FF", "#4A5BFF", "#1B1B6B", alpha=120, glow=False)
    far = far.filter(ImageFilter.GaussianBlur(4 * SCALE))
    lin = composite_layer(base, far, opacity=0.75)

    # main crystal clusters
    layer = new_layer()
    clusters = [
        # bottom-left
        [(0.02, 1.05, 0.07, 0.34, 150, "#B9F6FF", "#3F8CFF", "#2A1B8A"),
         (0.10, 1.05, 0.16, 0.22, 135, "#FFD9F2", "#B04DFF", "#3A1B8A"),
         (0.17, 1.05, 0.25, 0.42, 120, "#B9F6FF", "#22D3EE", "#1B3A9A"),
         (0.06, 1.05, 0.015, 0.55, 95, "#FFE6FA", "#FF4FA8", "#5B2BFF"),
         (0.22, 1.05, 0.31, 0.62, 86, "#D9FBFF", "#5B8CFF", "#2A1B8A"),
         (0.13, 1.05, 0.10, 0.52, 72, "#FFFFFF", "#7FE9FF", "#3A4BFF")],
        # bottom-right
        [(0.98, 1.05, 0.93, 0.30, 155, "#B9F6FF", "#3F8CFF", "#2A1B8A"),
         (0.90, 1.05, 0.84, 0.24, 135, "#FFE6FA", "#FF4FA8", "#5B2BFF"),
         (0.83, 1.05, 0.75, 0.44, 118, "#D9FBFF", "#22D3EE", "#1B3A9A"),
         (0.94, 1.05, 0.985, 0.52, 92, "#FFE38A", "#FF8A5C", "#8B2E8E"),
         (0.78, 1.05, 0.70, 0.64, 82, "#D9FBFF", "#5B8CFF", "#2A1B8A"),
         (0.87, 1.05, 0.90, 0.50, 68, "#FFFFFF", "#7FE9FF", "#3A4BFF")],
        # top-left hanging
        [(0.02, -0.05, 0.08, 0.30, 105, "#B9F6FF", "#5B8CFF", "#2A1B8A"),
         (0.10, -0.05, 0.16, 0.22, 90, "#FFE6FA", "#B04DFF", "#3A1B8A"),
         (0.18, -0.05, 0.24, 0.16, 70, "#D9FBFF", "#22D3EE", "#1B3A9A")],
        # top-right hanging
        [(0.98, -0.05, 0.92, 0.26, 100, "#B9F6FF", "#5B8CFF", "#2A1B8A"),
         (0.90, -0.05, 0.84, 0.18, 86, "#FFE6FA", "#FF4FA8", "#5B2BFF"),
         (0.82, -0.05, 0.77, 0.14, 64, "#D9FBFF", "#22D3EE", "#1B3A9A")],
    ]
    for cl in clusters:
        for bx, by, tx, ty, wd, c1, c2, c3 in cl:
            draw_crystal(layer, bx, by, tx, ty, wd, c1, c2, c3, alpha=238)
    # floating shards near edges
    for bx, by, tx, ty, wd, c1, c2, c3 in [
        (0.29, 0.78, 0.32, 0.66, 34, "#FFFFFF", "#7FE9FF", "#3F8CFF"),
        (0.72, 0.72, 0.69, 0.60, 30, "#FFE6FA", "#FF7AC8", "#8B3DFF"),
        (0.26, 0.30, 0.29, 0.20, 26, "#FFFFFF", "#B9F6FF", "#5B8CFF"),
        (0.74, 0.34, 0.71, 0.24, 24, "#FFF6FF", "#FFB86B", "#FF4F9E"),
    ]:
        draw_crystal(layer, bx, by, tx, ty, wd, c1, c2, c3, alpha=220, glow=True)
    # sparkles
    for sx, sy, sr, col in [(0.20, 0.36, 20, "#FFFFFF"), (0.82, 0.34, 18, "#D9FBFF"), (0.30, 0.62, 12, "#FFE6FA"), (0.69, 0.55, 13, "#FFFFFF"), (0.12, 0.58, 11, "#B9F6FF"), (0.90, 0.62, 12, "#FFE38A")]:
        draw_sparkle_layer(layer, sx, sy, sr, col, 230)
    lin = composite_layer(lin, layer)

    # light shafts from top
    shaft = Image.new("RGBA", (W * SCALE, H * SCALE), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shaft)
    for x0, x1, wdt, col in [(0.30, 0.16, 0.10, "#B9F6FF"), (0.38, 0.28, 0.06, "#D9C8FF"), (0.66, 0.82, 0.08, "#FFB9E6")]:
        sd.polygon([(x0 * W * SCALE, 0), ((x0 + wdt) * W * SCALE, 0), ((x1 + wdt * 1.8) * W * SCALE, H * SCALE), (x1 * W * SCALE, H * SCALE)], fill=col + "1E")
    shaft = shaft.filter(ImageFilter.GaussianBlur(22 * SCALE))
    lin = composite_layer(lin, shaft, additive=True, opacity=0.9)

    # floor reflection glow
    floor = np.exp(-(((Y - 0.93) / 0.06) ** 2)) * (0.5 + 0.5 * np.sin(X * 22.0 + 2.0 * n1))
    lin += mix(hex_lin("#22D3EE"), hex_lin("#FF4FA8"), smoothstep(0.2, 0.8, X)[..., None]) * (0.10 * floor)[..., None]

    lin = mix(lin, center_col, (0.30 * calm)[..., None])
    lin = bloom(lin, 0.55, 22, 0.24)
    lin = vignette(lin, 0.42)
    return add_grain(lin, 0.005, 3)


# ----------------------------------------------------------------------------
# 4. Digital Ocean
# ----------------------------------------------------------------------------
def bg_digital_ocean():
    X, Y, ax, ay = grid()
    calm = calm_mask(ax, ay, 0.50, 0.40)
    horizon = 0.615
    # sky gradient
    sky_t = np.clip(Y / horizon, 0, 1)
    sky = ramp(sky_t, ["#03061C", "#0A0B38", "#2A1B7A", "#7A2E9E", "#E24A8A", "#FF7A6A"])
    sky += hex_lin("#FFD24A")[None, None, :] * (0.20 * np.exp(-(((X - 0.72) / 0.28) ** 2 + ((Y - horizon) / 0.10) ** 2)))[..., None]
    sky += hex_lin("#22D3EE")[None, None, :] * (0.10 * np.exp(-(((X - 0.18) / 0.30) ** 2 + ((Y - 0.30) / 0.25) ** 2)))[..., None]
    # subtle cloud bands
    n1 = fbm(X * 2.0 + 0.5, Y * 4.0, 181, 4)
    cloud = smoothstep(0.55, 0.82, n1) * smoothstep(0.12, 0.45, Y) * (1 - smoothstep(0.56, 0.63, Y)) * (1 - 0.7 * calm)
    sky += mix(hex_lin("#FF4FA8"), hex_lin("#FFB86B"), smoothstep(0.2, 0.8, X)[..., None]) * (0.16 * cloud)[..., None]
    lin = sky.copy()

    # stars in upper sky
    star_calm = np.clip(calm + smoothstep(0.35, 0.6, Y), 0, 1)
    lin = star_field(lin, 260, 191, star_calm, max_y=0.48, bright=0.9)

    # vector layer: aurora ribbons, sun, waves, grid
    layer = new_layer()
    # aurora ribbons top-left
    for k, (y0, amp, freq, ph, col) in enumerate([(0.16, 0.035, 1.1, 0.2, "#22D3EE"), (0.22, 0.030, 1.4, 1.5, "#8B5CFF"), (0.11, 0.022, 1.8, 2.6, "#FF4FA8")]):
        xs = np.linspace(-0.02, 0.62, 160)
        top, bot = [], []
        for xv in xs:
            env = math.sin(np.clip((xv + 0.02) / 0.64, 0, 1) * math.pi) ** 1.2
            yc = y0 + amp * math.sin(xv * freq * 2 * math.pi + ph) + 0.012 * math.sin(xv * 17 + ph)
            top.append((xv * W * SCALE, (yc - 0.012 * env) * H * SCALE))
            bot.append((xv * W * SCALE, (yc + 0.012 * env) * H * SCALE))
        poly_gradient(layer, top + bot[::-1], [(0, col + "00"), (0.5, col + "88"), (1, col + "00")], "horizontal")
    layer = layer.filter(ImageFilter.GaussianBlur(3 * SCALE))

    # sun with retro stripes
    sun_layer = Image.new("RGBA", (W * SCALE, H * SCALE), (0, 0, 0, 0))
    sx, sy, sr = 0.72 * W * SCALE, (horizon - 0.005) * H * SCALE, 0.135 * H * SCALE
    sun_grad = gradient_image(int(sr * 2.2), int(sr * 2.2), [(0, "#FFF2A8"), (0.35, "#FFD24A"), (0.65, "#FF8A5C"), (1, "#FF3F8E")], "vertical")
    smask = Image.new("L", sun_grad.size, 0)
    sd = ImageDraw.Draw(smask)
    cxs, cys = sun_grad.width / 2, sun_grad.height / 2
    sd.ellipse([cxs - sr, cys - sr, cxs + sr, cys + sr], fill=255)
    # horizontal cut stripes in lower half
    for i, yy in enumerate(np.linspace(cys + sr * 0.05, cys + sr * 0.95, 6)):
        hgt = sr * (0.035 + 0.012 * i)
        sd.rectangle([0, yy, sun_grad.width, yy + hgt], fill=0)
    sun_grad.putalpha(smask)
    sun_layer.alpha_composite(sun_grad, (int(sx - cxs), int(sy - cys)))
    # sun glow
    glow = Image.new("RGBA", (W * SCALE, H * SCALE), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([sx - sr * 1.6, sy - sr * 1.6, sx + sr * 1.6, sy + sr * 1.6], fill=(255, 138, 92, 110))
    glow = glow.filter(ImageFilter.GaussianBlur(38 * SCALE))
    layer.alpha_composite(glow)
    layer.alpha_composite(sun_layer)

    # ocean waves layers
    wave_cols = [
        (0.625, 0.014, 1.6, 0.2, ["#FF6B9A", "#B23A9E", "#5B2BFF"], "#FFE6FA"),
        (0.665, 0.020, 1.4, 1.3, ["#8B4DFF", "#4A2BD0", "#2A1B8A"], "#FF9BDD"),
        (0.715, 0.024, 1.25, 2.4, ["#22D3EE", "#3F6BFF", "#1B2A9A"], "#D9FBFF"),
        (0.775, 0.028, 1.1, 3.2, ["#2A2BB0", "#1B1B7A", "#0E0E4A"], "#7FE9FF"),
        (0.845, 0.030, 1.0, 4.0, ["#1A1B6B", "#10104A", "#07082A"], "#5B8CFF"),
        (0.925, 0.026, 0.9, 5.1, ["#0E0E3A", "#07082A", "#03041A"], "#FF7AC8"),
    ]
    for y0, amp, freq, ph, cols, hi in wave_cols:
        xs = np.linspace(-0.03, 1.03, 260)
        top = []
        for xv in xs:
            yv = y0 + amp * math.sin(xv * freq * 2 * math.pi + ph) + 0.35 * amp * math.sin(xv * freq * 4.7 + ph * 1.8)
            top.append((xv * W * SCALE, yv * H * SCALE))
        pts = top + [(1.03 * W * SCALE, H * SCALE), (-0.03 * W * SCALE, H * SCALE)]
        poly_gradient(layer, pts, [(0, cols[0]), (0.45, cols[1]), (1, cols[2])], "vertical")
        # crest line + glow
        hl = Image.new("RGBA", layer.size, (0, 0, 0, 0))
        ImageDraw.Draw(hl).line(top, fill=hi + "D0", width=int(4 * SCALE), joint="curve")
        hl = hl.filter(ImageFilter.GaussianBlur(3 * SCALE))
        layer.alpha_composite(hl)
        ImageDraw.Draw(layer).line(top, fill=hi + "E6", width=int(1.8 * SCALE), joint="curve")

    # digital grid on the water
    grid_layer = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(grid_layer)
    vpx, vpy = 0.5 * W * SCALE, horizon * H * SCALE
    for i in range(1, 13):
        z = 1.0 + i * 0.55
        yy = vpy + (H * SCALE - vpy) / z
        alpha = int(24 + 42 * (1 - 1 / z))
        gd.line([(0, yy), (W * SCALE, yy)], fill=(185, 246, 255, alpha), width=max(2, int(1.2 * SCALE)))
    for k in range(-12, 13):
        xb = vpx + k * 0.14 * W * SCALE
        gd.line([(vpx, vpy), (xb, H * SCALE)], fill=(185, 246, 255, 34), width=max(2, int(1.1 * SCALE)))
    # mask grid to water region only
    mask = Image.new("L", layer.size, 0)
    ImageDraw.Draw(mask).rectangle([0, int((horizon + 0.012) * H * SCALE), W * SCALE, H * SCALE], fill=255)
    grid_layer.putalpha(ImageChops.multiply(grid_layer.getchannel("A"), mask))
    layer.alpha_composite(grid_layer)

    # sun reflection dashes on water
    refl = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    rd = ImageDraw.Draw(refl)
    rng = np.random.default_rng(197)
    for i in range(22):
        yy = horizon + 0.025 + i * 0.017
        wdt = (0.10 - i * 0.003) * W * SCALE * rng.uniform(0.6, 1.2)
        cx = (0.72 + rng.uniform(-0.02, 0.02)) * W * SCALE
        col = ["#FFE38A", "#FFB86B", "#FF7AC8"][i % 3]
        rd.line([(cx - wdt / 2, yy * H * SCALE), (cx + wdt / 2, yy * H * SCALE)], fill=col + "90", width=int((4 - i * 0.1) * SCALE))
    refl = refl.filter(ImageFilter.GaussianBlur(1.6 * SCALE))
    layer.alpha_composite(refl)

    # floating particles near horizon
    for _ in range(26):
        px = rng.uniform(0.05, 0.95) * W * SCALE
        py = rng.uniform(horizon - 0.12, horizon + 0.05) * H * SCALE
        if abs(px / (W * SCALE) - 0.5) < 0.26:
            continue
        rr = rng.uniform(1.5, 4.0) * SCALE
        col = rng.choice(["#FFE38A", "#B9F6FF", "#FF9BDD"])
        ImageDraw.Draw(layer).ellipse([px - rr, py - rr, px + rr, py + rr], fill=col + "B0")

    lin = composite_layer(lin, layer)
    # calm centre overlay
    center_col = mix(hex_lin("#05061E"), hex_lin("#2A1B6B"), (0.45 + 0.3 * ay)[..., None])
    lin = mix(lin, center_col, (0.34 * calm)[..., None])
    lin = bloom(lin, 0.56, 24, 0.26)
    lin = vignette(lin, 0.38)
    return add_grain(lin, 0.005, 4)


# ----------------------------------------------------------------------------
# 5. Candy Universe
# ----------------------------------------------------------------------------
def bg_candy_universe():
    X, Y, ax, ay = grid()
    calm = calm_mask(ax, ay, 0.50, 0.40)
    n1 = fbm(X * 2.0 + 0.3, Y * 2.0 - 0.4, 211, 4)
    n2 = fbm(X * 2.0 + 2.2 * n1, Y * 2.0 + 2.2 * n1, 223, 4)
    # rich berry-candy swirl base
    sw = 0.5 + 0.5 * np.sin((X * 1.15 + Y * 0.65) * 5.2 + 4.2 * n1 + 2.2 * n2)
    base = ramp(np.clip(0.25 + 0.55 * sw + 0.25 * (n2 - 0.5), 0, 1), ["#1A062E", "#4A125E", "#8A1F7E", "#FF4F9E", "#FF8A6A", "#FFD86A"]) * 0.58
    base += hex_lin("#22D3EE")[None, None, :] * (0.16 * smoothstep(0.55, 0.85, n1) * (1 - 0.8 * calm))[..., None]
    center_col = mix(hex_lin("#1A062E"), hex_lin("#4A1A6E"), (0.5 + 0.35 * ay)[..., None])
    base = mix(base, center_col, (0.72 * calm)[..., None])

    layer = new_layer()
    # big glossy gumballs at edges
    balls = [
        (0.075, 0.20, 92, "#FF4FA8", "#FFD0EC", "#22D3EE"),
        (0.155, 0.82, 112, "#22D3EE", "#D9FBFF", "#FF4FA8"),
        (0.925, 0.22, 104, "#FFB13D", "#FFF0B8", "#FF4FA8"),
        (0.885, 0.84, 124, "#8B4DFF", "#FFB9F2", "#22D3EE"),
        (0.04, 0.56, 52, "#FF7A59", "#FFE0B8", "#FF4FA8"),
        (0.965, 0.56, 58, "#FF4FA8", "#FFD0EC", "#FFD24A"),
    ]
    for bx, by, br, c1, c2, c3 in balls:
        draw_glossy_ball(layer, bx, by, br, c1, c2, c3, alpha=250)
    # donuts
    draw_donut(layer, 0.235, 0.085, 132, "#FF4FA8", "#FFB86B", "#FFE6FA", "#22D3EE", rot=0.35, seed=231)
    draw_donut(layer, 0.79, 0.94, 150, "#22D3EE", "#FFB86B", "#D9FBFF", "#FF4FA8", rot=-0.4, seed=233)
    # small macarons (two shells + cream)
    def macaron(cx, cy, r, c1, c2, c3, rot=0.0):
        cx2, cy2, r2 = cx * W * SCALE, cy * H * SCALE, r * SCALE
        # simple stacked ellipses with shading
        for dy, col, hh in [(-r2 * 0.30, c1, r2 * 0.42), (0.0, "#FFF2D8", r2 * 0.20), (r2 * 0.30, c2, r2 * 0.42)]:
            d = ImageDraw.Draw(layer)
            d.ellipse([cx2 - r2, cy2 + dy - hh, cx2 + r2, cy2 + dy + hh], fill=col)
            d.arc([cx2 - r2 * 0.9, cy2 + dy - hh * 0.9, cx2 + r2 * 0.9, cy2 + dy + hh * 0.9], 200, 320, fill="#FFFFFF", width=max(2, int(3 * SCALE)))
        d = ImageDraw.Draw(layer)
        d.ellipse([cx2 - r2 * 0.55, cy2 - r2 * 0.52, cx2 - r2 * 0.05, cy2 - r2 * 0.36], fill=(255, 255, 255, 150))
    macaron(0.065, 0.40, 44, "#FF7AC8", "#FF4FA8", "#FFD24A")
    macaron(0.94, 0.40, 42, "#8B5CFF", "#5B2BFF", "#22D3EE")
    # sprinkles & tiny candies around edges
    rng = np.random.default_rng(241)
    d = ImageDraw.Draw(layer)
    cols = ["#FFF6FF", "#FFD84D", "#22D3EE", "#FF4FA8", "#8B5CFF", "#FF8A4C", "#B9FF6A"]
    for _ in range(70):
        bx, by = rng.uniform(0.02, 0.98), rng.uniform(0.03, 0.97)
        if abs(bx - 0.5) < 0.30 and abs(by - 0.5) < 0.33:
            continue
        x, y = bx * W * SCALE, by * H * SCALE
        ln = rng.uniform(9, 19) * SCALE
        wd = max(3, int(rng.uniform(3.5, 6.0) * SCALE))
        a = rng.uniform(0, math.pi)
        dx, dy = math.cos(a) * ln, math.sin(a) * ln
        col = cols[int(rng.integers(0, len(cols)))]
        d.line([(x - dx, y - dy), (x + dx, y + dy)], fill=col, width=wd)
        d.ellipse([x - dx - wd / 2, y - dy - wd / 2, x - dx + wd / 2, y - dy + wd / 2], fill=col)
        d.ellipse([x + dx - wd / 2, y + dy - wd / 2, x + dx + wd / 2, y + dy + wd / 2], fill=col)
        d.line([(x - dx * 0.6, y - dy * 0.6 - wd * 0.2), (x + dx * 0.3, y + dy * 0.3 - wd * 0.2)], fill=(255, 255, 255, 150), width=max(1, wd // 4))
    # glossy bubbles
    for _ in range(20):
        bx, by = rng.uniform(0.02, 0.98), rng.uniform(0.03, 0.97)
        if abs(bx - 0.5) < 0.30 and abs(by - 0.5) < 0.33:
            continue
        br = rng.uniform(5, 16) * SCALE
        x, y = bx * W * SCALE, by * H * SCALE
        d.ellipse([x - br, y - br, x + br, y + br], outline=(255, 255, 255, 110), width=max(2, int(br * 0.14)))
        d.arc([x - br * 0.7, y - br * 0.7, x + br * 0.7, y + br * 0.7], 200, 260, fill=(255, 255, 255, 210), width=max(2, int(br * 0.18)))
    # sparkles
    for sx, sy, sr, col in [(0.30, 0.16, 16, "#FFFFFF"), (0.70, 0.14, 14, "#FFE38A"), (0.28, 0.88, 15, "#D9FBFF"), (0.72, 0.86, 18, "#FFFFFF"), (0.05, 0.72, 12, "#FFE6FA"), (0.95, 0.72, 12, "#FFE38A")]:
        draw_sparkle_layer(layer, sx, sy, sr, col, 230)
    lin = composite_layer(base, layer)
    lin = mix(lin, center_col, (0.30 * calm)[..., None])
    lin = bloom(lin, 0.58, 22, 0.24)
    lin = vignette(lin, 0.38)
    return add_grain(lin, 0.005, 5)


# ----------------------------------------------------------------------------
# 6. Cyber Space
# ----------------------------------------------------------------------------
def bg_cyber_space():
    X, Y, ax, ay = grid()
    calm = calm_mask(ax, ay, 0.48, 0.40)
    vpx, vpy = 0.5, 0.47
    # deep base with central portal glow
    base = np.empty((H, W, 3), dtype=np.float32)
    base[:] = hex_lin("#03030C")
    base += hex_lin("#1B0B5E")[None, None, :] * (0.55 * np.exp(-(((X - vpx) / 0.30) ** 2 + ((Y - vpy) / 0.32) ** 2)))[..., None]
    base += hex_lin("#22D3EE")[None, None, :] * (0.12 * np.exp(-(((X - 0.12) / 0.25) ** 2 + ((Y - 0.30) / 0.35) ** 2)))[..., None]
    base += hex_lin("#FF3F9E")[None, None, :] * (0.12 * np.exp(-(((X - 0.88) / 0.25) ** 2 + ((Y - 0.30) / 0.35) ** 2)))[..., None]
    n1 = fbm(X * 2.2 + 0.4, Y * 2.2 - 0.3, 271, 4)
    base += hex_lin("#5B2BFF")[None, None, :] * (0.10 * smoothstep(0.45, 0.8, n1) * (1 - 0.8 * calm))[..., None]

    layer = new_layer()
    cx, cy = vpx * W * SCALE, vpy * H * SCALE
    # side pylons (trapezoids) with bevels
    for side in (-1, 1):
        for i, z in enumerate([1.05, 1.45, 2.05, 2.9, 4.2]):
            x_in = cx + side * (0.50 * W * SCALE) / z
            x_out = cx + side * (0.72 * W * SCALE) / z
            y_top = cy - (0.50 * H * SCALE) / z
            y_bot = cy + (0.56 * H * SCALE) / z
            xa, xb = sorted([x_in, x_out])
            pts = [(xa, y_top), (xb, y_top), (xb, y_bot), (xa, y_bot)]
            poly_gradient(layer, pts, [(0, "#141038"), (0.5, "#0A0824"), (1, "#050414")], "vertical", alpha=235)
            d = ImageDraw.Draw(layer)
            edge_col = "#22D3EE" if side < 0 else "#FF3F9E"
            d.line([(x_in, y_top), (x_in, y_bot)], fill=edge_col, width=max(2, int((4.5 - i * 0.5) * SCALE)))
            d.line([(x_in, y_top), (x_out, y_top)], fill="#B9F6FF", width=max(2, int(2.0 * SCALE)))
            # indicator light
            ly = y_top + (y_bot - y_top) * 0.22
            lr = max(3, int((9 - i * 1.2) * SCALE))
            d.ellipse([x_in - lr, ly - lr, x_in + lr, ly + lr], fill="#FFD24A" if side > 0 else "#22D3EE")

    # portal frames receding to vanishing point (crisp SVG layer with gradient strokes)
    import io
    from common import svg_to_png_bytes
    from svg_helpers import blur_filter, lin_grad, svg_doc

    fdefs = (
        lin_grad("fr_grad", [(0, "#22D3EE"), (0.35, "#8B5CFF"), (0.7, "#FF4FA8"), (1, "#FF8A5C")], x1="0%", y1="0%", x2="100%", y2="100%")
        + lin_grad("fr_grad2", [(0, "#B9F6FF"), (0.5, "#FF4FA8"), (1, "#FFD24A")], x1="0%", y1="0%", x2="100%", y2="100%")
        + blur_filter("fr_glow", 12)
    )
    fparts = []
    for i, z in enumerate([5.2, 4.0, 3.05, 2.3, 1.72, 1.28, 1.02]):
        hw = (0.47 * W * SCALE) / z
        hh_top = (0.45 * H * SCALE) / z
        hh_bot = (0.50 * H * SCALE) / z
        x0, x1 = cx - hw, cx + hw
        y0, y1 = cy - hh_top, cy + hh_bot
        rad = max(10.0, 52.0 * SCALE / z)
        fill_a = 0.20 + 0.16 * (1 - 1 / z)
        lw = max(3.0, (7.0 - i * 0.55) * SCALE)
        grad = "fr_grad" if i % 2 == 0 else "fr_grad2"
        fparts.append(f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}" rx="{rad:.1f}" fill="#060416" fill-opacity="{fill_a:.2f}"/>')
        fparts.append(f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}" rx="{rad:.1f}" stroke="url(#{grad})" stroke-width="{lw * 2.2:.1f}" opacity=".35" filter="url(#fr_glow)"/>')
        fparts.append(f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}" rx="{rad:.1f}" stroke="url(#{grad})" stroke-width="{lw:.1f}"/>')
        # inner thin pearl line
        inset = lw * 1.6
        fparts.append(f'<rect x="{x0 + inset:.1f}" y="{y0 + inset:.1f}" width="{x1 - x0 - 2 * inset:.1f}" height="{y1 - y0 - 2 * inset:.1f}" rx="{max(4.0, rad - inset):.1f}" stroke="#FFFFFF" stroke-opacity=".16" stroke-width="{max(2.0, lw * 0.25):.1f}"/>')
        # corner brackets
        bl = max(18.0, 58.0 * SCALE / z)
        bw = max(4.0, 9.0 * SCALE / z)
        for (px, py, sx, sy) in [(x0, y0, 1, 1), (x1, y0, -1, 1), (x1, y1, -1, -1), (x0, y1, 1, -1)]:
            fparts.append(f'<path d="M {px:.1f} {py + sy * bl:.1f} V {py:.1f} H {px + sx * bl:.1f}" stroke="#FFF6FF" stroke-width="{bw:.1f}" stroke-linecap="round" fill="none"/>')
        # small diamond markers at top and bottom centre
        dm = max(6.0, 15.0 * SCALE / z)
        fparts.append(f'<path d="M {cx:.1f} {y0 - dm:.1f} L {cx + dm:.1f} {y0:.1f} L {cx:.1f} {y0 + dm:.1f} L {cx - dm:.1f} {y0:.1f} Z" fill="#B9F6FF" opacity=".85"/>')
        fparts.append(f'<path d="M {cx:.1f} {y1 - dm:.1f} L {cx + dm:.1f} {y1:.1f} L {cx:.1f} {y1 + dm:.1f} L {cx - dm:.1f} {y1:.1f} Z" fill="#FF7AC8" opacity=".85"/>')
    fsvg = svg_doc("".join(fparts), W * SCALE, H * SCALE, fdefs)
    flayer = Image.open(io.BytesIO(svg_to_png_bytes(fsvg, W * SCALE, H * SCALE))).convert("RGBA")
    layer.alpha_composite(flayer)

    # floor + ceiling perspective grids
    grid_layer = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(grid_layer)
    for z in [1.0, 1.16, 1.36, 1.62, 1.96, 2.4, 3.0, 3.8, 4.9, 6.4, 8.5, 12.0]:
        # floor
        yf = cy + (H * SCALE - cy) / z
        a = int(30 + 90 * (1 - 1 / z))
        gd.line([(0, yf), (W * SCALE, yf)], fill=(34, 211, 238, a), width=max(2, int((1.2 + 2.0 * (1 - 1 / z)) * SCALE)))
        # ceiling
        yc = cy - (cy) / z
        gd.line([(0, yc), (W * SCALE, yc)], fill=(139, 92, 255, int(a * 0.55)), width=max(2, int(1.4 * SCALE)))
    for k in range(-14, 15):
        xb = cx + k * 0.115 * W * SCALE
        gd.line([(cx, cy), (xb, H * SCALE)], fill=(34, 211, 238, 46), width=max(2, int(1.2 * SCALE)))
        gd.line([(cx, cy), (xb, 0)], fill=(139, 92, 255, 30), width=max(2, int(1.1 * SCALE)))
    # mask grids outside the central portal (keep centre clean)
    mask = Image.new("L", layer.size, 0)
    md = ImageDraw.Draw(mask)
    md.rectangle([0, 0, W * SCALE, H * SCALE], fill=255)
    md.ellipse([cx - 0.24 * W * SCALE, cy - 0.26 * H * SCALE, cx + 0.24 * W * SCALE, cy + 0.26 * H * SCALE], fill=0)
    grid_layer.putalpha(ImageChops.multiply(grid_layer.getchannel("A"), mask))
    layer.alpha_composite(grid_layer)

    # light beams from top corners
    beam = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    bd = ImageDraw.Draw(beam)
    bd.polygon([(0, 0), (0.16 * W * SCALE, 0), (0.42 * W * SCALE, 0.58 * H * SCALE), (0.30 * W * SCALE, 0.62 * H * SCALE)], fill=(34, 211, 238, 26))
    bd.polygon([(W * SCALE, 0), (0.84 * W * SCALE, 0), (0.58 * W * SCALE, 0.58 * H * SCALE), (0.70 * W * SCALE, 0.62 * H * SCALE)], fill=(255, 63, 158, 24))
    beam = beam.filter(ImageFilter.GaussianBlur(16 * SCALE))
    layer.alpha_composite(beam)

    # floating particles
    rng = np.random.default_rng(281)
    d = ImageDraw.Draw(layer)
    for _ in range(70):
        bx, by = rng.uniform(0.02, 0.98), rng.uniform(0.04, 0.96)
        if abs(bx - 0.5) < 0.24 and abs(by - 0.5) < 0.28:
            continue
        rr = rng.uniform(1.2, 3.6) * SCALE
        col = rng.choice(["#22D3EE", "#FF4FA8", "#B9F6FF", "#FFD24A", "#8B5CFF"])
        x, y = bx * W * SCALE, by * H * SCALE
        d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=col + "C0")
    lin = composite_layer(base, layer)
    # glow pass for neon edges
    lin = composite_glow(lin, layer, blur=14, strength=0.35)
    # central portal glow + dark glass
    portal = np.exp(-(((X - vpx) / 0.22) ** 2 + ((Y - vpy) / 0.26) ** 2))
    lin += mix(hex_lin("#5B2BFF"), hex_lin("#22D3EE"), 0.35)[None, None, :] * (0.20 * portal)[..., None]
    center_col = mix(hex_lin("#04031A"), hex_lin("#1B0B5E"), (0.5 + 0.3 * ay)[..., None])
    lin = mix(lin, center_col, (0.42 * calm)[..., None])
    lin = bloom(lin, 0.52, 22, 0.26)
    lin = vignette(lin, 0.46)
    return add_grain(lin, 0.005, 6)


# ----------------------------------------------------------------------------
# Preview + main
# ----------------------------------------------------------------------------
BACKGROUNDS = [
    ("bg_01_liquid_dreams", "Liquid Dreams", "Liquide coloré, organique et glossy", bg_liquid_dreams, "#FF6FB7"),
    ("bg_02_neon_galaxy", "Neon Galaxy", "Espace abstrait, nébuleuses et planète", bg_neon_galaxy, "#8B7CFF"),
    ("bg_03_crystal_world", "Crystal World", "Structures cristallines et reflets", bg_crystal_world, "#5ADFFF"),
    ("bg_04_digital_ocean", "Digital Ocean", "Vagues lumineuses et dégradés fluides", bg_digital_ocean, "#FFB86B"),
    ("bg_05_candy_universe", "Candy Universe", "Couleurs vives, donuts et matériaux glossy", bg_candy_universe, "#FF6FB7"),
    ("bg_06_cyber_space", "Cyber Space", "Géométrie futuriste, lignes et profondeur", bg_cyber_space, "#6FE9FF"),
]


def build_preview():
    width, height = 1920, 1140
    canvas = make_bg(width, height, top="#130A2C", bottom="#05030E", glows=[(0.08, 0.05, 0.6, "#5B2BFF", 0.24), (0.92, 0.92, 0.55, "#FF3F9E", 0.14), (0.55, 0.1, 0.45, "#22D3EE", 0.08)])
    draw_header(canvas, "Environments  /  6 Backgrounds", "PULSE Backgrounds 1920 × 1080", "Six ambiances paysage 16:9, zone centrale dégagée pour le gameplay — PNG + WebP.", accent="#5ADFFF", x=64, y=42)
    margin, gap = 64, 24
    cw = (width - 2 * margin - 2 * gap) // 3
    img_h = int(cw * 9 / 16)
    ch = img_h + 88
    top = 172
    for i, (name, title, sub, _, accent) in enumerate(BACKGROUNDS):
        r, c = divmod(i, 3)
        x0 = margin + c * (cw + gap)
        y0 = top + r * (ch + gap)
        add_glass_card(canvas, (x0, y0, x0 + cw, y0 + ch), radius=26)
        img = Image.open(BG_DIR / f"{name}.png").convert("RGBA")
        paste_fit(canvas, img, (x0 + 10, y0 + 10, x0 + cw - 10, y0 + img_h + 4), pad=0)
        d = ImageDraw.Draw(canvas)
        d.text((x0 + 22, y0 + img_h + 16), f"{i + 1:02d}", font=font("manrope", 17, "Bold"), fill=accent)
        d.text((x0 + 58, y0 + img_h + 10), title, font=font("outfit", 27, "Bold"), fill=(255, 255, 255, 245))
        d.text((x0 + 58, y0 + img_h + 46), sub, font=font("manrope", 17, "Medium"), fill=(204, 194, 236, 185))
    d = ImageDraw.Draw(canvas)
    d.text((margin, height - 38), "Chaque fond existe en PNG et WebP 1920 × 1080 px. Zone de jeu conseillée : 60 % central.", font=font("manrope", 17, "Medium"), fill=(190, 180, 224, 160))
    d.text((width - margin, height - 38), "PULSE  •  PREMIUM RHYTHM GAME ASSETS", font=font("manrope", 16, "SemiBold"), fill=(190, 180, 224, 130), anchor="ra")
    ensure_dirs(PREVIEWS)
    canvas.convert("RGB").save(PREVIEWS / "backgrounds_overview.jpg", quality=93, optimize=True, progressive=True, subsampling=1)


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", default=None)
    ap.add_argument("--preview-only", action="store_true")
    args = ap.parse_args()
    t0 = time.time()
    if not args.preview_only:
        for name, title, sub, fn, accent in BACKGROUNDS:
            if args.only and name not in args.only and title not in args.only:
                continue
            t = time.time()
            lin = fn()
            save_background(name, lin, seed=hash(name) % 1000)
            print(f"wrote {name} ({time.time() - t:.1f}s)", flush=True)
    build_preview()
    print(f"backgrounds done in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
