"""Reusable preview / contact-sheet builders for the PULSE pack."""
from __future__ import annotations

import math
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from common import (
    OUT,
    PREVIEWS,
    ensure_dirs,
    font,
    hex_lin,
    hex_rgb,
    lin_to_srgb,
    smoothstep,
)


def _lerp(c1, c2, t):
    return tuple(int(round(a + (b - a) * t)) for a, b in zip(c1, c2))


def make_bg(
    w: int,
    h: int,
    top: str = "#130A2C",
    bottom: str = "#05030E",
    glows: Iterable[tuple[float, float, float, str, float]] | None = None,
    grain: float = 0.012,
    seed: int = 7,
) -> Image.Image:
    """Rich dark gradient background with soft colour glows."""
    yy = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    xx = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    c0 = hex_lin(top)
    c1 = hex_lin(bottom)
    t = smoothstep(0.0, 1.0, yy)[..., None] * 0.85 + 0.15 * xx[..., None]
    arr = c0[None, None, :] * (1 - t) + c1[None, None, :] * t
    if glows is None:
        glows = [(0.10, 0.05, 0.55, "#6D3DFF", 0.22), (0.92, 0.92, 0.55, "#1CC8FF", 0.16), (0.60, 0.10, 0.45, "#FF3F9E", 0.10)]
    Y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    X = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    aspect = h / w
    for gx, gy, gr, col, alpha in glows:
        r, g, b = hex_lin(col)
        dx = (X - gx) / gr
        dy = (Y - gy) / (gr * aspect * (w / h) * (h / w) if False else gr)
        d2 = dx * dx + dy * dy
        fall = np.exp(-d2 * 2.3) * alpha
        arr += np.array([r, g, b], dtype=np.float32)[None, None, :] * fall[..., None]
    rng = np.random.default_rng(seed)
    arr += (rng.random((h, w, 1), dtype=np.float32) - 0.5) * grain
    arr = lin_to_srgb(np.clip(arr, 0, 1))
    return Image.fromarray((arr * 255 + 0.5).astype(np.uint8), "RGB").convert("RGBA")


def hex_norm(h: str) -> np.ndarray:
    return np.asarray(hex_rgb(h), dtype=np.float32) / 255.0


def add_glass_card(canvas: Image.Image, box, radius=34, fill=(255, 255, 255, 14), border=(255, 255, 255, 34), highlight=True):
    """Draw a translucent glass card onto an RGBA canvas (in place)."""
    x0, y0, x1, y1 = [int(v) for v in box]
    w, h = x1 - x0, y1 - y0
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    # vertical subtle gradient fill
    grad = Image.new("RGBA", (1, 64), (0, 0, 0, 0))
    gp = grad.load()
    for i in range(64):
        f = i / 63
        gp[0, i] = (fill[0], fill[1], fill[2], int(fill[3] * (1.25 - 0.55 * f)))
    grad = grad.resize((w, h), Image.Resampling.BILINEAR)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)
    layer.paste(grad, (0, 0), mask)
    ld = ImageDraw.Draw(layer)
    ld.rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, outline=border, width=2)
    if highlight:
        # top inner gloss line
        ld.arc([18, 2, w - 18, min(h - 2, 110)], start=205, end=335, fill=(255, 255, 255, 58), width=3)
    # soft drop shadow drawn first via blurred copy is skipped for speed; use subtle outer glow
    canvas.alpha_composite(layer, (x0, y0))


def paste_fit(canvas: Image.Image, img: Image.Image, box, pad: int = 0, shadow: bool = False):
    x0, y0, x1, y1 = [int(v) for v in box]
    bw, bh = x1 - x0 - 2 * pad, y1 - y0 - 2 * pad
    im = img.convert("RGBA")
    scale = min(bw / im.width, bh / im.height)
    nw, nh = max(1, int(im.width * scale)), max(1, int(im.height * scale))
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    px = x0 + pad + (bw - nw) // 2
    py = y0 + pad + (bh - nh) // 2
    if shadow:
        a = im.getchannel("A").filter(ImageFilter.GaussianBlur(max(6, nw // 22)))
        sh = Image.new("RGBA", im.size, (4, 2, 14, 0))
        sh.putalpha(a.point(lambda v: int(v * 0.45)))
        canvas.alpha_composite(sh, (px, py + max(8, nh // 36)))
    canvas.alpha_composite(im, (px, py))


def draw_spaced(draw: ImageDraw.ImageDraw, xy, text: str, fnt, fill, spacing: int = 4, anchor: str = "la"):
    """Draw text with manual letter-spacing. anchor supports 'la', 'ma', 'ra'."""
    widths = [draw.textlength(ch, font=fnt) for ch in text]
    total = sum(widths) + spacing * (len(text) - 1)
    x, y = xy
    if anchor[0] == "m":
        x -= total / 2
    elif anchor[0] == "r":
        x -= total
    for ch, w in zip(text, widths):
        draw.text((x, y), ch, font=fnt, fill=fill)
        x += w + spacing
    return total


def draw_header(canvas: Image.Image, kicker: str, title: str, subtitle: str | None = None, accent: str = "#FF4FA8", x: int = 72, y: int = 48):
    d = ImageDraw.Draw(canvas)
    fk = font("manrope", 21, "Bold")
    ft = font("outfit", 58, "ExtraBold")
    fs = font("manrope", 23, "Medium")
    # kicker with accent dot
    dot_col = hex_rgb(accent) + (255,)
    d.ellipse([x, y + 9, x + 12, y + 21], fill=dot_col)
    draw_spaced(d, (x + 24, y), kicker.upper(), fk, (255, 255, 255, 205), spacing=3)
    d.text((x, y + 26), title, font=ft, fill=(255, 255, 255, 255))
    if subtitle:
        d.text((x, y + 96), subtitle, font=fs, fill=(216, 208, 244, 200))
    # small brand mark at right
    bx = canvas.width - x
    fb = font("unbounded", 30, "ExtraBold")
    d.text((bx, y + 6), "PULSE", font=fb, fill=(255, 255, 255, 235), anchor="ra")
    fbs = font("manrope", 16, "SemiBold")
    draw_spaced(d, (bx, y + 48), "ASSET PACK  /  V1.0", fbs, (210, 200, 240, 150), spacing=2, anchor="ra")


def make_grid_preview(
    out_path: Path,
    kicker: str,
    title: str,
    subtitle: str | None,
    items: list[tuple[Path, str, str]],
    columns: int = 5,
    width: int = 1920,
    margin: int = 72,
    gap: int = 26,
    cell_size: int | None = None,
    top: str = "#140A2E",
    bottom: str = "#05030E",
    accent: str = "#FF4FA8",
    glows=None,
    label_height: int = 92,
    extra_footer: str | None = None,
):
    """Create a premium contact sheet with framed glass cards."""
    n = len(items)
    rows = math.ceil(n / columns)
    inner_w = width - 2 * margin
    cw = (inner_w - gap * (columns - 1)) // columns
    img_box = cell_size or cw
    ch = img_box + label_height
    header_h = 180 if subtitle else 140
    footer_h = 66 if extra_footer else 34
    height = header_h + rows * ch + (rows - 1) * gap + footer_h
    canvas = make_bg(width, height, top=top, bottom=bottom, glows=glows)
    draw_header(canvas, kicker, title, subtitle, accent=accent, x=margin, y=46)
    d = ImageDraw.Draw(canvas)
    ft = font("outfit", 25, "Bold")
    fs = font("manrope", 16, "SemiBold")
    tag_col = hex_rgb(accent)
    for i, (img_path, label, sub) in enumerate(items):
        r, c = divmod(i, columns)
        x0 = margin + c * (cw + gap)
        y0 = header_h + r * (ch + gap)
        add_glass_card(canvas, (x0, y0, x0 + cw, y0 + ch), radius=28)
        img = Image.open(img_path).convert("RGBA")
        paste_fit(canvas, img, (x0 + 8, y0 + 8, x0 + cw - 8, y0 + img_box - 4), pad=6)
        d = ImageDraw.Draw(canvas)
        # index tag
        d.text((x0 + 22, y0 + img_box + 8), f"{i + 1:02d}", font=fs, fill=tag_col + (235,))
        d.text((x0 + cw // 2, y0 + img_box + 26), label, font=ft, fill=(255, 255, 255, 240), anchor="mm")
        d.text((x0 + cw // 2, y0 + img_box + 58), sub, font=fs, fill=(204, 194, 236, 180), anchor="mm")
    if extra_footer:
        d = ImageDraw.Draw(canvas)
        d.text((margin, height - 42), extra_footer, font=font("manrope", 17, "Medium"), fill=(190, 180, 224, 150))
        d.text((width - margin, height - 42), "PULSE  •  PREMIUM RHYTHM GAME ASSETS", font=font("manrope", 16, "SemiBold"), fill=(190, 180, 224, 130), anchor="ra")
    ensure_dirs(out_path.parent)
    canvas.convert("RGB").save(out_path, quality=93, optimize=True, progressive=True, subsampling=1)
    return canvas


def image_stats(path: Path) -> dict:
    img = Image.open(path)
    w, h = img.size
    mode = img.mode
    ext = path.suffix.lower()
    size = path.stat().st_size
    out = dict(width=w, height=h, mode=mode, format=img.format, bytes=size)
    if "A" in img.getbands():
        a = np.asarray(img.getchannel("A"), dtype=np.float32) / 255.0
        out["alpha_bbox"] = list(img.getchannel("A").getbbox() or ())
        out["transparent_ratio"] = round(float((a < 0.02).mean()), 4)
        out["opaque_ratio"] = round(float((a > 0.98).mean()), 4)
    return out
