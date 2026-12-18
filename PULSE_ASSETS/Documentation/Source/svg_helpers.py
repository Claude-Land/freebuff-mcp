"""SVG generation helpers: self-contained vector text, gradients, filters, glow shapes."""
from __future__ import annotations

import math
from functools import lru_cache
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

from common import FONT_FILES, ensure_dirs, save_svg, svg_to_png_bytes

WEIGHTS = {
    "Thin": 100, "ExtraLight": 200, "Light": 300, "Regular": 400, "Medium": 500,
    "SemiBold": 600, "Bold": 700, "ExtraBold": 800, "Black": 900,
}


@lru_cache(maxsize=64)
def _static_font(name: str, weight: str):
    tt = TTFont(str(FONT_FILES[name]))
    target = WEIGHTS.get(weight, 600)
    if "fvar" in tt:
        axes = {a.axisTag: a for a in tt["fvar"].axes}
        if "wght" in axes:
            target = min(max(target, axes["wght"].minValue), axes["wght"].maxValue)
            tt = instantiateVariableFont(tt, {"wght": target}, inplace=False)
    return tt


def text_metrics(text: str, family: str = "outfit", weight: str = "Bold", size: float = 48, spacing: float = 0.0):
    tt = _static_font(family, weight)
    upm = tt["head"].unitsPerEm
    glyph_set = tt.getGlyphSet()
    cmap = tt.getBestCmap()
    scale = size / upm
    x = 0.0
    for ch in text:
        gname = cmap.get(ord(ch))
        if gname is None:
            x += size * 0.4 + spacing
            continue
        g = glyph_set[gname]
        x += g.width * scale + spacing
    if text:
        x -= spacing
    return x


def text_group(
    text: str,
    family: str = "outfit",
    weight: str = "Bold",
    size: float = 48,
    x: float = 0,
    y: float = 0,
    fill: str = "#FFFFFF",
    anchor: str = "start",
    spacing: float = 0.0,
    opacity: float | None = None,
    extra: str = "",
):
    """Self-contained outlined text. (x, y) is the baseline anchor."""
    tt = _static_font(family, weight)
    upm = tt["head"].unitsPerEm
    glyph_set = tt.getGlyphSet()
    cmap = tt.getBestCmap()
    scale = size / upm
    total = text_metrics(text, family, weight, size, spacing)
    start_x = x
    if anchor == "middle":
        start_x -= total / 2.0
    elif anchor == "end":
        start_x -= total
    pen_x = 0.0
    parts = []
    last_x = None
    for ch in text:
        gname = cmap.get(ord(ch))
        if gname is None:
            pen_x += size * 0.4 + spacing
            continue
        g = glyph_set[gname]
        pen = SVGPathPen(glyph_set, ntos=lambda v: f"{v:.1f}")
        g.draw(pen)
        d = pen.getCommands()
        if d:
            parts.append(f'<path transform="translate({pen_x / scale:.1f} 0)" d="{d}"/>')
        pen_x += g.width * scale + spacing
    op = f' opacity="{opacity}"' if opacity is not None else ""
    inner = "".join(parts)
    return (
        f'<g transform="translate({start_x:.2f} {y:.2f}) scale({scale:.6f} {-scale:.6f})" '
        f'fill="{fill}"{op} {extra}>{inner}</g>'
    )


def svg_doc(content: str, w: int, h: int, extra_defs: str = "", viewbox: str | None = None, bg: str | None = None) -> str:
    vb = viewbox or f"0 0 {w} {h}"
    bg_el = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="{vb}" fill="none">'
        f"<defs>{extra_defs}</defs>{bg_el}{content}</svg>"
    )


def lin_grad(gid: str, stops, x1="0%", y1="0%", x2="100%", y2="100%", extra: str = "") -> str:
    s = "".join(
        f'<stop offset="{off}" stop-color="{col}"' + (f' stop-opacity="{op}"' if op is not None else "") + "/>"
        for off, col, *rest in [(st[0], st[1], *(st[2:3])) for st in stops]
        for op in [rest[0] if rest else None]
    )
    return f'<linearGradient id="{gid}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" {extra}>{s}</linearGradient>'


def rad_grad(gid: str, stops, cx="50%", cy="50%", r="50%", extra: str = "") -> str:
    s = "".join(
        f'<stop offset="{st[0]}" stop-color="{st[1]}"' + (f' stop-opacity="{st[2]}"' if len(st) > 2 else "") + "/>"
        for st in stops
    )
    return f'<radialGradient id="{gid}" cx="{cx}" cy="{cy}" r="{r}" {extra}>{s}</radialGradient>'


def blur_filter(fid: str, std: float, pad: float = 0.6) -> str:
    return (
        f'<filter id="{fid}" x="-{int(pad * 100)}%" y="-{int(pad * 100)}%" width="{100 + int(pad * 200)}%" '
        f'height="{100 + int(pad * 200)}%" color-interpolation-filters="sRGB">'
        f'<feGaussianBlur stdDeviation="{std}"/></filter>'
    )


def shadow_filter(fid: str, dx=0, dy=8, std=14, color="#05020F", opacity=0.55) -> str:
    return (
        f'<filter id="{fid}" x="-40%" y="-40%" width="180%" height="180%" color-interpolation-filters="sRGB">'
        f'<feDropShadow dx="{dx}" dy="{dy}" stdDeviation="{std}" flood-color="{color}" flood-opacity="{opacity}"/></filter>'
    )


def star_path(cx, cy, r_out, r_in, points=4, rot=-math.pi / 2, roundness=0.0):
    pts = []
    for i in range(points * 2):
        rad = r_out if i % 2 == 0 else r_in
        a = rot + i * math.pi / points
        pts.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))
    if roundness <= 0:
        d = f"M{pts[0][0]:.2f} {pts[0][1]:.2f}"
        for p in pts[1:]:
            d += f" L{p[0]:.2f} {p[1]:.2f}"
        return d + " Z"
    # smooth star via quadratic curves through midpoints
    mids = [((pts[i][0] + pts[(i + 1) % len(pts)][0]) / 2, (pts[i][1] + pts[(i + 1) % len(pts)][1]) / 2) for i in range(len(pts))]
    d = f"M{mids[-1][0]:.2f} {mids[-1][1]:.2f}"
    for i, p in enumerate(pts):
        d += f" Q{p[0]:.2f} {p[1]:.2f} {mids[i][0]:.2f} {mids[i][1]:.2f}"
    return d + " Z"


def sparkle(cx, cy, r, fill="#FFFFFF", opacity=1.0, thin=0.18, glow: str | None = None, rot=0.0):
    """Four-point curved sparkle."""
    s = f'<g transform="rotate({rot} {cx} {cy})" opacity="{opacity}">'
    if glow:
        s += f'<path d="{star_path(cx, cy, r, r * thin, 4, -math.pi / 2, 0.4)}" fill="{glow}" filter="url(#glow)"/>'
    s += f'<path d="{star_path(cx, cy, r, r * thin, 4, -math.pi / 2, 0.4)}" fill="{fill}"/>'
    s += "</g>"
    return s


def gloss_rect(gid: str, x, y, w, h, rx, top_opacity=0.32):
    """Clip path + top gloss rectangle to be used inside clipped groups."""
    return (
        f'<clipPath id="{gid}"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}"/></clipPath>'
    )


def rounded_rect(x, y, w, h, rx, fill, stroke=None, sw=0, extra=""):
    st = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}"{st} {extra}/>'


def save_vector(svg: str, out_dir: Path, stem: str, png_w: int, png_h: int | None = None, png_dir: Path | None = None, transparent: bool = True) -> tuple[Path, Path]:
    out_dir = Path(out_dir)
    ensure_dirs(out_dir)
    svg_path = out_dir / f"{stem}.svg"
    png_dir = Path(png_dir) if png_dir else out_dir
    ensure_dirs(png_dir)
    png_path = png_dir / f"{stem}.png"
    save_svg(svg, svg_path, png_path, width=png_w, height=png_h)
    return svg_path, png_path
