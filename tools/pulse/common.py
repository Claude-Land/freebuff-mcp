"""Shared helpers for the PULSE asset pipeline."""
from __future__ import annotations

import io
import json
import math
import os
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "PULSE_ASSETS"
TOOLS = ROOT / ".tools"
FONTS_DIR = TOOLS / "fonts"
PREVIEWS = OUT / "Documentation" / "Previews"

FONT_FILES = {
    "sora": FONTS_DIR / "Sora.ttf",
    "outfit": FONTS_DIR / "Outfit.ttf",
    "unbounded": FONTS_DIR / "Unbounded.ttf",
    "manrope": FONTS_DIR / "Manrope.ttf",
}
FONT_DEFAULT_WEIGHT = {
    "sora": "Bold",
    "outfit": "Bold",
    "unbounded": "ExtraBold",
    "manrope": "SemiBold",
}


def ensure_dirs(*paths: Path) -> None:
    for p in paths:
        p.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=256)
def font(name: str = "outfit", size: int = 48, weight: str | None = None) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(FONT_FILES[name]), size)
    w = weight or FONT_DEFAULT_WEIGHT[name]
    try:
        names = [n.decode() if isinstance(n, bytes) else str(n) for n in f.get_variation_names()]
        if w not in names:
            # map to closest available
            order = ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold", "ExtraBold", "Black"]
            target = order.index(w) if w in order else 5
            names_sorted = [n for n in order if n in names]
            w = min(names_sorted, key=lambda n: abs(order.index(n) - target))
        f.set_variation_by_name(w)
    except Exception:
        pass
    return f


# ----------------------------------------------------------------------------
# Colour helpers
# ----------------------------------------------------------------------------
def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def hex_norm(h: str) -> np.ndarray:
    return np.asarray(hex_rgb(h), dtype=np.float32) / 255.0


def hex_lin(h: str) -> np.ndarray:
    return srgb_to_lin(hex_norm(h))


def srgb_to_lin(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def lin_to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * (c ** (1 / 2.4)) - 0.055).astype(np.float32)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-12), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def mix(a, b, t):
    return a * (1.0 - t) + b * t


def clamp01(x):
    return np.clip(x, 0.0, 1.0)


def rgba_from_hex(h: str, a: int = 255) -> tuple[int, int, int, int]:
    r, g, b = hex_rgb(h)
    return (r, g, b, a)


# ----------------------------------------------------------------------------
# Noise helpers (vectorised lattice value noise + fbm)
# ----------------------------------------------------------------------------
_NOISE_TABS = {}


def _noise_tab(seed: int) -> np.ndarray:
    seed = int(seed) % 1000003
    if seed not in _NOISE_TABS:
        rng = np.random.default_rng(seed * 7919 + 17)
        _NOISE_TABS[seed] = rng.random((256, 256), dtype=np.float32)
    return _NOISE_TABS[seed]


def vnoise(x, y, seed: int = 0) -> np.ndarray:
    """Smooth 2D value noise in [0, 1] on arbitrary coordinates."""
    tab = _noise_tab(seed)
    x = np.asarray(x, dtype=np.float32) + (seed % 37) * 0.371
    y = np.asarray(y, dtype=np.float32) + (seed % 53) * 0.613
    xi = np.floor(x).astype(np.int32)
    yi = np.floor(y).astype(np.int32)
    xf = x - xi
    yf = y - yi
    u = xf * xf * (3 - 2 * xf)
    v = yf * yf * (3 - 2 * yf)
    x0 = xi & 255
    y0 = yi & 255
    x1 = (xi + 1) & 255
    y1 = (yi + 1) & 255
    a = tab[y0, x0]
    b = tab[y0, x1]
    c = tab[y1, x0]
    d = tab[y1, x1]
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v


def fbm(x, y, seed: int = 0, octaves: int = 4, lacunarity: float = 2.0, gain: float = 0.5) -> np.ndarray:
    total = 0.0
    amp = 1.0
    norm = 0.0
    f = 1.0
    for i in range(octaves):
        total = total + amp * vnoise(x * f, y * f, seed + i * 101)
        norm += amp
        amp *= gain
        f *= lacunarity
    return (total / norm).astype(np.float32)


def cosine_palette(t, stops):
    """Cyclic blend through a list of colour stops (arrays or hex strings)."""
    cols = [hex_lin(c) if isinstance(c, str) else np.asarray(c, dtype=np.float32) for c in stops]
    n = len(cols)
    t = np.asarray(t, dtype=np.float32) % 1.0
    x = t * n
    i0 = np.floor(x).astype(np.int32) % n
    i1 = (i0 + 1) % n
    f = x - np.floor(x)
    f = f * f * (3 - 2 * f)
    cols_arr = np.stack(cols, 0)
    return cols_arr[i0] * (1 - f[..., None]) + cols_arr[i1] * f[..., None]


# ----------------------------------------------------------------------------
# Image IO and SVG rasterisation
# ----------------------------------------------------------------------------
def save_png_array(arr, path: Path, optimize: bool = True) -> None:
    """Save float RGBA (0..1, straight alpha) or uint8 array to PNG."""
    path = Path(path)
    ensure_dirs(path.parent)
    if arr.dtype != np.uint8:
        arr = (np.clip(arr, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)
    Image.fromarray(arr, "RGBA").save(path, optimize=optimize, compress_level=9)


def save_rgb_array(arr, path: Path, quality: int | None = None, optimize: bool = True) -> None:
    path = Path(path)
    ensure_dirs(path.parent)
    if arr.dtype != np.uint8:
        arr = (np.clip(arr, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)
    img = Image.fromarray(arr, "RGB")
    if str(path).lower().endswith((".jpg", ".jpeg")):
        img.save(path, quality=quality or 90, optimize=optimize, progressive=True, subsampling=1)
    elif str(path).lower().endswith(".webp"):
        img.save(path, quality=quality or 90, method=6)
    else:
        img.save(path, optimize=optimize)


def svg_to_png_bytes(svg: str, width: int, height: int | None = None) -> bytes:
    import resvg_py

    data = resvg_py.svg_to_bytes(
        svg_string=svg,
        width=int(width),
        height=int(height) if height else None,
        font_files=[str(FONT_FILES[k]) for k in FONT_FILES],
        skip_system_fonts=False,
    )
    return bytes(data)


def save_svg(svg: str, svg_path: Path, png_path: Path | None = None, width: int | None = None, height: int | None = None) -> None:
    svg_path = Path(svg_path)
    ensure_dirs(svg_path.parent)
    svg_path.write_text(svg.strip() + "\n", encoding="utf-8")
    if png_path is not None:
        png_path = Path(png_path)
        ensure_dirs(png_path.parent)
        png_bytes = svg_to_png_bytes(svg, width or 512, height)
        png_path.write_bytes(png_bytes)


def load_rgba(path: Path) -> Image.Image:
    return Image.open(path).convert("RGBA")


def resize_rgba(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    return img.resize(size, Image.Resampling.LANCZOS)


# ----------------------------------------------------------------------------
# Pillow text helpers
# ----------------------------------------------------------------------------
def text_size(draw: ImageDraw.ImageDraw, text: str, fnt: ImageFont.FreeTypeFont) -> tuple[int, int]:
    box = draw.textbbox((0, 0), text, font=fnt)
    return box[2] - box[0], box[3] - box[1]


def draw_text_center(draw: ImageDraw.ImageDraw, xy, text: str, fnt, fill, anchor: str = "mm", **kw):
    draw.text(xy, text, font=fnt, fill=fill, anchor=anchor, **kw)


def gradient_image(width: int, height: int, colors, direction: str = "vertical") -> Image.Image:
    """Linear gradient RGBA image from list of (stop, '#rrggbb') pairs."""
    arr = np.zeros((height, width, 3), dtype=np.float32)
    cols = np.array([hex_lin(c) for _, c in colors], dtype=np.float32)
    stops = np.array([s for s, _ in colors], dtype=np.float32)
    if direction == "vertical":
        t = np.linspace(0, 1, height, dtype=np.float32)[:, None] * np.ones((1, width), dtype=np.float32)
    elif direction == "horizontal":
        t = np.ones((height, 1), dtype=np.float32) * np.linspace(0, 1, width, dtype=np.float32)[None, :]
    else:
        yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
        t = (xx / max(width - 1, 1) + yy / max(height - 1, 1)) / 2
    for i in range(len(stops) - 1):
        m = (t >= stops[i]) & (t <= stops[i + 1])
        if not m.any():
            continue
        f = np.clip((t - stops[i]) / (stops[i + 1] - stops[i] + 1e-9), 0, 1)[..., None]
        arr = np.where(m[..., None], cols[i] * (1 - f) + cols[i + 1] * f, arr)
    arr = np.where((t < stops[0])[..., None], cols[0], arr)
    arr = np.where((t > stops[-1])[..., None], cols[-1], arr)
    out = (lin_to_srgb(arr) * 255 + 0.5).astype(np.uint8)
    return Image.fromarray(out, "RGB").convert("RGBA")


def write_json(path: Path, data) -> None:
    path = Path(path)
    ensure_dirs(path.parent)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
