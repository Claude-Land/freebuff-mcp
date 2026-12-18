"""PULSE brand identity: mark, wordmark, primary logo, app icons, palette, key art, brand board."""
from __future__ import annotations

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from common import OUT, PREVIEWS, ensure_dirs, font, hex_lin, hex_rgb, lin_to_srgb, save_rgb_array, write_json, load_rgba
from preview_utils import add_glass_card, draw_header, draw_spaced, make_bg, paste_fit
from svg_helpers import (
    blur_filter, lin_grad, rad_grad, save_vector, sparkle, star_path, svg_doc, text_group, text_metrics,
)

BRAND = OUT / "Branding"


def mark_defs(prefix: str = "mk") -> str:
    return (
        lin_grad(f"{prefix}_stem", [(0, "#8B5CFF"), (0.55, "#6D4DFF"), (1, "#22D3EE")], x1="20%", y1="0%", x2="85%", y2="100%")
        + lin_grad(f"{prefix}_bowl", [(0, "#FF4FA8"), (0.55, "#FF5F9E"), (1, "#FF8A4C")], x1="0%", y1="0%", x2="100%", y2="100%")
        + lin_grad(f"{prefix}_hl", [(0, "#FFFFFF", 0.85), (1, "#FFFFFF", 0.08)], x1="0%", y1="0%", x2="0%", y2="100%")
        + blur_filter(f"{prefix}_soft", 7)
    )


def mark_svg(x: float = 0, y: float = 0, scale: float = 1.0, prefix: str = "mk", with_glow: bool = False, rot: float = 0.0) -> str:
    """PULSE mark: a glossy P built from a kinetic stem and orbital bowl."""
    glow = ""
    if with_glow:
        glow = (
            f'<g filter="url(#{prefix}_soft)" opacity=".65">'
            f'<rect x="89" y="70" width="92" height="408" rx="46" fill="#6D4DFF"/>'
            f'<path d="M160 116 H270 A107 107 0 0 1 270 330 H160" stroke="#FF4FA8" stroke-width="92" stroke-linecap="round" stroke-linejoin="round"/>'
            f"</g>"
        )
    body = f"""
    <g>
      <rect x="89" y="70" width="92" height="408" rx="46" fill="url(#{prefix}_stem)"/>
      <path d="M160 116 H270 A107 107 0 0 1 270 330 H160" stroke="url(#{prefix}_bowl)" stroke-width="92" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <!-- depth shading on the lower bowl -->
      <path d="M 284 331 A 107 107 0 0 0 374 274" stroke="#8C1D5B" stroke-width="12" stroke-linecap="round" opacity=".28" fill="none"/>
      <!-- glass gloss highlights -->
      <rect x="104" y="90" width="20" height="154" rx="10" fill="url(#{prefix}_hl)"/>
      <path d="M 184 97 H 268 A 89 89 0 0 1 345 133" stroke="#FFFFFF" stroke-width="14" stroke-linecap="round" opacity=".62" fill="none"/>
      <path d="M 132 436 C 140 456 160 462 178 456" stroke="#0A0520" stroke-width="10" stroke-linecap="round" opacity=".22" fill="none"/>
      <!-- orbital sparkles -->
      {sparkle(402, 104, 40, "#FFF6FF", 1.0, 0.16, None, 12)}
      {sparkle(438, 164, 17, "#FFE27A", 0.95, 0.2, None, -8)}
      <circle cx="392" cy="396" r="13" fill="#22D3EE"/>
      <circle cx="386" cy="390" r="4.5" fill="#FFFFFF" opacity=".8"/>
    </g>
    """
    return f'<g transform="translate({x} {y}) rotate({rot} 256 256) scale({scale})">{glow}{body}</g>'


def build_logo_mark():
    defs = mark_defs("lm")
    svg = svg_doc(mark_svg(0, -18, 1.0, "lm"), 512, 512, defs)
    return save_vector(svg, BRAND / "Logo", "pulse_logo_mark", 512, 512)


def build_wordmark():
    defs = lin_grad("wm_fill", [(0, "#FFFFFF"), (0.55, "#FFE6FA"), (1, "#C6F6FF")], x1="0%", y1="0%", x2="100%", y2="20%")
    txt = text_group("PULSE", "unbounded", "Black", 196, 700, 250, "url(#wm_fill)", anchor="middle", spacing=8)
    # small accent underline bar & tagline
    tag = text_group("RHYTHM  •  TOUCH  •  FLOW", "manrope", "Bold", 25, 700, 328, "#C9B8FF", anchor="middle", spacing=8)
    bar = '<rect x="574" y="284" width="252" height="6" rx="3" fill="url(#wm_bar)"/>'
    defs += lin_grad("wm_bar", [(0, "#8B5CFF"), (0.5, "#FF4FA8"), (1, "#22D3EE")], x1="0%", y1="0%", x2="100%", y2="0%")
    svg = svg_doc(bar + txt + tag, 1400, 380, defs)
    return save_vector(svg, BRAND / "Logo", "pulse_wordmark", 1400, 380)


def build_logo_primary():
    defs = mark_defs("lp") + lin_grad("lp_fill", [(0, "#FFFFFF"), (0.55, "#FFE6FA"), (1, "#C6F6FF")], x1="0%", y1="0%", x2="100%", y2="20%")
    defs += lin_grad("lp_bar", [(0, "#8B5CFF"), (0.5, "#FF4FA8"), (1, "#22D3EE")], x1="0%", y1="0%", x2="100%", y2="0%")
    defs += blur_filter("lp_glow", 24)
    mark = f'<g filter="url(#lp_glow)" opacity=".35"><ellipse cx="262" cy="262" rx="150" ry="132" fill="#6D4DFF"/></g>' + mark_svg(72, 12, 0.94, "lp")
    word = text_group("PULSE", "unbounded", "Black", 210, 560, 282, "url(#lp_fill)", spacing=8)
    tag = text_group("TOUCH THE BEAT", "manrope", "Bold", 31, 568, 366, "#C9B8FF", spacing=10)
    bar = '<rect x="568" y="305" width="330" height="7" rx="3.5" fill="url(#lp_bar)"/>'
    # small sparkle at top right
    sp = sparkle(1404, 140, 26, "#FFE27A", 0.95, 0.17) + sparkle(1462, 196, 14, "#22D3EE", 0.9, 0.2)
    svg = svg_doc(mark + word + tag + bar + sp, 1600, 520, defs)
    return save_vector(svg, BRAND / "Logo", "pulse_logo_primary", 1600, 520)


def build_app_icons():
    defs = mark_defs("ai")
    defs += lin_grad("ai_bg", [(0, "#3B1CFF"), (0.32, "#7C3AED"), (0.62, "#FF3F9E"), (1, "#FF8A4C")], x1="8%", y1="0%", x2="92%", y2="100%")
    defs += rad_grad("ai_top", [(0, "#FFFFFF", 0.55), (0.55, "#FFFFFF", 0.06), (1, "#FFFFFF", 0)], cx="24%", cy="14%", r="78%")
    defs += rad_grad("ai_bottom", [(0, "#12062E", 0.0), (0.6, "#12062E", 0.05), (1, "#12062E", 0.55)], cx="55%", cy="45%", r="72%")
    defs += blur_filter("ai_glow", 26) + blur_filter("ai_blur2", 16)
    defs += lin_grad("ai_ring", [(0, "#FFFFFF", 0.7), (0.5, "#FFFFFF", 0.05), (1, "#FFE27A", 0.5)], x1="0%", y1="0%", x2="100%", y2="100%")
    bg_square = (
        '<rect width="512" height="512" rx="0" fill="url(#ai_bg)"/>'
        '<rect width="512" height="512" fill="url(#ai_top)"/>'
        '<rect width="512" height="512" fill="url(#ai_bottom)"/>'
        # decorative kinetic ribbons behind the mark
        '<path d="M -40 400 C 90 300 140 440 260 360 C 380 280 430 360 560 230" stroke="#FFFFFF" stroke-opacity=".18" stroke-width="34" fill="none"/>'
        '<path d="M -30 132 C 92 60 180 168 286 84 C 392 0 468 48 560 10" stroke="#22D3EE" stroke-opacity=".34" stroke-width="20" fill="none" filter="url(#ai_blur2)"/>'
        '<circle cx="92" cy="406" r="96" fill="#FF4F9E" opacity=".55" filter="url(#ai_glow)"/>'
        '<circle cx="428" cy="96" r="104" fill="#22D3EE" opacity=".42" filter="url(#ai_glow)"/>'
        # frosted inner tile
        '<rect x="42" y="42" width="428" height="428" rx="112" fill="#090418" opacity=".22"/>'
        '<rect x="42" y="42" width="428" height="428" rx="112" stroke="#FFFFFF" stroke-opacity=".28" stroke-width="3"/>'
        '<path d="M 84 128 C 118 78 178 58 240 56" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="5" stroke-linecap="round"/>'
    )
    mark = '<g transform="translate(256 252) scale(.64) translate(-256 -256)">' + mark_svg(0, -18, 1.0, "ai", with_glow=False) + "</g>"
    spark = sparkle(380, 118, 26, "#FFF6FF", 0.95, 0.16) + sparkle(122, 398, 15, "#FFE27A", 0.9, 0.18)
    sq_svg = svg_doc(bg_square + mark + spark, 512, 512, defs)
    save_vector(sq_svg, BRAND / "AppIcon", "app_icon_512", 512, 512)
    save_vector(sq_svg, BRAND / "AppIcon", "app_icon_256", 256, 256)
    # rounded variant
    rounded = (
        '<clipPath id="ai_clip"><rect x="0" y="0" width="512" height="512" rx="116"/></clipPath>'
        f'<g clip-path="url(#ai_clip)">{bg_square}{mark}{spark}</g>'
        '<rect x="2" y="2" width="508" height="508" rx="114" stroke="url(#ai_ring)" stroke-width="4"/>'
    )
    rnd_svg = svg_doc(rounded, 512, 512, defs)
    save_vector(rnd_svg, BRAND / "AppIcon", "app_icon_rounded_512", 512, 512)


PALETTE = [
    ("Electric Violet", "#7C4DFF", "Primaire • énergie, magie, profondeur"),
    ("Cyan Pulse", "#22D3EE", "Secondaire • fraîcheur, vitesse, reflets"),
    ("Fluorescent Rose", "#FF4FA8", "Accent • désir, feedback, combos"),
    ("Coral Orange", "#FF7A59", "Chaleur • récompenses, caustiques"),
    ("Luminous Yellow", "#FFD84D", "Éclat • perfect hit, étoiles, or"),
    ("Pearl White", "#FFF6FF", "Lumière • highlights, textes, verre"),
    ("Deep Ink", "#070614", "Fond profond • environnements"),
    ("Midnight Dusk", "#130B2C", "Surfaces UI • panneaux, cartes"),
    ("Soft Lavender", "#C9B8FF", "Texte secondaire • bordures"),
    ("Ice Glow", "#B9F6FF", "Verre • halos froids"),
]


def build_palette():
    d = BRAND / "Palette"
    ensure_dirs(d)
    write_json(d / "palette.json", {
        "brand": "PULSE",
        "updated": "2026-12-17",
        "core": [{"name": n, "hex": h, "usage": u} for n, h, u in PALETTE[:7]],
        "extended": [{"name": n, "hex": h, "usage": u} for n, h, u in PALETTE[7:]],
        "gradients": {
            "brand_flow": ["#7C4DFF", "#FF4FA8", "#FF8A4C", "#FFD84D"],
            "cool_glass": ["#6D4DFF", "#22D3EE", "#B9F6FF"],
            "aurora": ["#5B2BFF", "#22D3EE", "#FF4FA8"],
            "sunset_chrome": ["#FF4F5E", "#FF7A59", "#FFD24A"],
        },
        "dark_backgrounds": ["#070614", "#0B0618", "#130B2C", "#1B1238"],
    })
    W, H = 1800, 1040
    defs = lin_grad("pal_bg", [(0, "#140B2E"), (1, "#060411")], x1="0%", y1="0%", x2="100%", y2="100%")
    defs += blur_filter("pal_blur", 90)
    parts = [f'<rect width="{W}" height="{H}" fill="url(#pal_bg)"/>']
    parts.append('<ellipse cx="200" cy="80" rx="420" ry="280" fill="#6D4DFF" opacity=".26" filter="url(#pal_blur)"/>')
    parts.append('<ellipse cx="1580" cy="960" rx="420" ry="280" fill="#FF3F9E" opacity=".16" filter="url(#pal_blur)"/>')
    parts.append('<ellipse cx="1250" cy="100" rx="320" ry="220" fill="#22D3EE" opacity=".12" filter="url(#pal_blur)"/>')
    parts.append(text_group("PULSE  /  COLOUR SYSTEM", "manrope", "Bold", 20, 72, 70, "#C9B8FF", spacing=4))
    parts.append(text_group("Colour Palette", "outfit", "ExtraBold", 62, 72, 140, "#FFFFFF"))
    parts.append(text_group("Violet électrique, cyan, rose fluorescent, corail, jaune lumineux, blanc nacré et noir profond.", "manrope", "Medium", 22, 72, 182, "#CFC2EF"))
    parts.append(text_group("PULSE", "unbounded", "ExtraBold", 30, W - 72, 86, "#FFFFFF", anchor="end"))
    # 7 core swatches row
    x0, y0 = 72, 236
    gap = 18
    cw = (W - 2 * x0 - 6 * gap) / 7
    ch = 300
    for i, (name, hx, usage) in enumerate(PALETTE[:7]):
        x = x0 + i * (cw + gap)
        r, g, b = hex_rgb(hx)
        lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
        txt = "#0B0618" if lum > 0.62 else "#FFFFFF"
        parts.append(f'<rect x="{x:.1f}" y="{y0}" width="{cw:.1f}" height="{ch}" rx="30" fill="{hx}"/>')
        # gloss highlight
        parts.append(f'<path d="M {x + 26:.1f} {y0 + 22} H {x + cw - 26:.1f}" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="3" stroke-linecap="round"/>')
        parts.append(text_group(hx.upper(), "unbounded", "ExtraBold", 23, x + 24, y0 + ch - 68, txt))
        parts.append(text_group(name, "outfit", "Bold", 23, x + 24, y0 + ch - 32, txt))
        parts.append(text_group(usage.split("•")[0].strip(), "manrope", "SemiBold", 17, x + 24, y0 + 54, txt, opacity=0.72))
    # extended palette row
    y1 = 588
    parts.append(text_group("EXTENDED NEUTRALS & SECONDARIES", "manrope", "Bold", 19, 72, y1 - 18, "#C9B8FF", spacing=4))
    gap2 = 16
    ew = (W - 144 - 4 * gap2) / 5
    for i, (name, hx, usage) in enumerate(PALETTE[7:] + [("Aurora Gradient", "GRAD", "Violet → rose → corail → or")]):
        x = 72 + i * (ew + gap2)
        if hx == "GRAD":
            parts.append(f'<rect x="{x:.1f}" y="{y1}" width="{ew:.1f}" height="150" rx="24" fill="url(#pal_grad)"/>')
            parts.append(text_group("Aurora Flow", "outfit", "Bold", 29, x + 24, y1 + 192, "#FFFFFF"))
            parts.append(text_group(usage, "manrope", "Medium", 18, x + 24, y1 + 222, "#CFC2EF"))
            continue
        r, g, b = hex_rgb(hx)
        lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
        txt = "#0B0618" if lum > 0.62 else "#FFFFFF"
        parts.append(f'<rect x="{x:.1f}" y="{y1}" width="{ew:.1f}" height="150" rx="24" fill="{hx}" stroke="#FFFFFF" stroke-opacity=".16" stroke-width="2"/>')
        parts.append(text_group(hx.upper(), "unbounded", "ExtraBold", 21, x + 22, y1 + 88, txt))
        parts.append(text_group(name, "outfit", "Bold", 26, x + 24, y1 + 192, "#FFFFFF"))
        parts.append(text_group(usage.split("•")[0].strip(), "manrope", "Medium", 17, x + 24, y1 + 222, "#CFC2EF"))
    # gradient legend row
    y2 = 880
    grads = [("Brand Flow", ["#7C4DFF", "#FF4FA8", "#FF8A4C", "#FFD84D"]), ("Cool Glass", ["#6D4DFF", "#22D3EE", "#B9F6FF"]), ("Aurora", ["#5B2BFF", "#22D3EE", "#FF4FA8"]), ("Sunset Chrome", ["#FF4F5E", "#FF7A59", "#FFD24A"])]
    gw = (W - 144 - 3 * 16) / 4
    for i, (gn, cs) in enumerate(grads):
        gx = 72 + i * (gw + 16)
        gid = f"gpal{i}"
        defs += lin_grad(gid, [(j / (len(cs) - 1), c) for j, c in enumerate(cs)], x1="0%", y1="0%", x2="100%", y2="0%")
        parts.append(f'<rect x="{gx:.1f}" y="{y2}" width="{gw:.1f}" height="56" rx="16" fill="url(#{gid})"/>')
        parts.append(text_group(gn, "outfit", "Bold", 22, gx + 4, y2 + 90, "#FFFFFF"))
        parts.append(text_group("  ".join(cs), "manrope", "SemiBold", 15, gx + 4, y2 + 116, "#AFA2D9", spacing=1))
    defs += lin_grad("pal_grad", [(0, "#7C4DFF"), (0.35, "#FF4FA8"), (0.7, "#FF8A4C"), (1, "#FFD84D")])
    svg = svg_doc("".join(parts), W, H, defs)
    save_vector(svg, d, "palette", W, H)
    # standalone large palette PNG copies for docs/previews (jpg preview)
    Image.open(d / "palette.png").convert("RGB").save(PREVIEWS / "brand_palette.jpg", quality=93, optimize=True)


def build_key_art():
    """1920x1080 brand key art composed from rendered orbs + brand typography."""
    bg_path = OUT / "Backgrounds" / "bg_02_neon_galaxy.png"
    if not bg_path.exists():
        return False
    W, H = 1920, 1080
    bg = Image.open(bg_path).convert("RGBA").resize((W, H), Image.Resampling.LANCZOS)
    # darken center-left for typography legibility
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    arr = np.zeros((H, W, 4), dtype=np.float32)
    x = np.linspace(0, 1, W, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    arr[..., 0] = 5 / 255
    arr[..., 1] = 3 / 255
    arr[..., 2] = 16 / 255
    arr[..., 3] = np.clip(0.70 - 0.42 * np.clip((x - 0.45) / 0.45, 0, 1) + 0.08 * np.abs(y - 0.5), 0, 0.82)
    ov = Image.fromarray((arr * 255).astype("uint8"), "RGBA")
    canvas = Image.alpha_composite(bg, ov)
    # place orbs: hero glass + chrome + jelly + energy from generated assets
    def put(name, path, cx, cy, size, glow_col):
        p = OUT / path
        if not p.exists():
            return
        im = Image.open(p).convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
        # soft radial glow behind
        gl = Image.new("RGBA", (size * 2, size * 2), (0, 0, 0, 0))
        gd = ImageDraw.Draw(gl)
        r, g, b = hex_rgb(glow_col)
        gd.ellipse([size * 0.25, size * 0.25, size * 1.75, size * 1.75], fill=(r, g, b, 100))
        gl = gl.filter(ImageFilter.GaussianBlur(size * 0.28))
        canvas.alpha_composite(gl, (int(cx - size), int(cy - size)))
        canvas.alpha_composite(im, (int(cx - size // 2), int(cy - size // 2)))
    put("energy", "Orbs/Energy/energy_01_nova_violet.png", 1540, 300, 480, "#6D4DFF")
    put("chrome", "Orbs/Chrome/chrome_03_bubblegum.png", 1670, 760, 540, "#22D3EE")
    put("glass", "Orbs/Glass/glass_01_aurora_prism.png", 1280, 840, 360, "#22D3EE")
    put("jelly", "Orbs/Jelly/jelly_01_strawberry_pop.png", 1710, 160, 260, "#FF4FA8")
    # SVG typography overlay
    defs = mark_defs("ka") + lin_grad("ka_head", [(0, "#FFFFFF"), (0.55, "#FFE0F7"), (1, "#BDF5FF")], x1="0%", y1="0%", x2="100%", y2="20%")
    defs += lin_grad("ka_bar", [(0, "#8B5CFF"), (0.5, "#FF4FA8"), (1, "#22D3EE")], x1="0%", y1="0%", x2="100%", y2="0%")
    defs += blur_filter("ka_glow", 16)
    ty = []
    ty.append('<g filter="url(#ka_glow)" opacity=".4"><rect x="120" y="150" width="640" height="26" rx="13" fill="#FF4FA8"/></g>')
    ty.append(text_group("PREMIUM RHYTHM ASSET PACK", "manrope", "Bold", 24, 124, 156, "#D9CCFF", spacing=5))
    ty.append(mark_svg(105, 195, 0.56, "ka"))
    ty.append(text_group("PULSE", "unbounded", "Black", 210, 420, 462, "url(#ka_head)", spacing=6))
    ty.append('<rect x="440" y="504" width="500" height="8" rx="4" fill="url(#ka_bar)"/>')
    ty.append(text_group("TOUCH THE BEAT.", "outfit", "ExtraBold", 60, 436, 596, "#FFFFFF", spacing=2))
    ty.append(text_group("20 orbes 3D  •  VFX  •  6 fonds  •  UI complète", "manrope", "Medium", 24, 440, 652, "#D2C5F5"))
    # chips row
    for i, (label, col) in enumerate([("GLASS", "#22D3EE"), ("CHROME", "#C9B8FF"), ("JELLY", "#FF7AC8"), ("ENERGY", "#FFD84D"), ("HOLO", "#FF9A6A")]):
        cx = 440 + i * 132
        ty.append(f'<rect x="{cx}" y="712" width="116" height="42" rx="21" fill="#FFFFFF" fill-opacity=".09" stroke="{col}" stroke-opacity=".7" stroke-width="1.5"/>')
        ty.append(text_group(label, "manrope", "Bold", 17, cx + 58, 740, col, anchor="middle", spacing=2))
    ty.append(text_group("PULSE  /  ASSET PACK  V1.0  /  2026", "manrope", "SemiBold", 19, 124, 1008, "#B7A9DC", spacing=2))
    svg = svg_doc(f'<rect width="{W}" height="{H}" fill="none"/>' + "".join(ty), W, H, defs)
    # render overlay via resvg and composite
    from common import svg_to_png_bytes
    import io
    ov_img = Image.open(io.BytesIO(svg_to_png_bytes(svg, W, H))).convert("RGBA")
    canvas.alpha_composite(ov_img)
    out_dir = ensure_dirs(BRAND / "KeyArt") or (BRAND / "KeyArt")
    canvas.convert("RGB").save(out_dir / "key_art_1920x1080.jpg", quality=94, optimize=True, progressive=True, subsampling=1)
    canvas.convert("RGB").save(out_dir / "key_art_1920x1080.webp", quality=92, method=6)
    (out_dir / "key_art_overlay.svg").write_text(svg, encoding="utf-8")
    return True


def build_logo_variants():
    """Ink version for light surfaces + opaque on-dark / on-light lockups."""
    defs = mark_defs("li") + lin_grad("li_fill", [(0, "#1B1238"), (0.6, "#130B2C"), (1, "#0A0618")], x1="0%", y1="0%", x2="0%", y2="100%")
    defs += lin_grad("li_bar", [(0, "#8B5CFF"), (0.5, "#FF4FA8"), (1, "#22D3EE")], x1="0%", y1="0%", x2="100%", y2="0%")
    mark = mark_svg(72, 12, 0.94, "li")
    word = text_group("PULSE", "unbounded", "Black", 210, 560, 282, "url(#li_fill)", spacing=8)
    tag = text_group("TOUCH THE BEAT", "manrope", "Bold", 31, 568, 366, "#4A3A7A", spacing=10)
    bar = '<rect x="568" y="305" width="330" height="7" rx="3.5" fill="url(#li_bar)"/>'
    svg = svg_doc(mark + word + tag + bar, 1600, 520, defs)
    save_vector(svg, BRAND / "Logo", "pulse_logo_ink", 1600, 520)

    # on dark
    bg = make_bg(1600, 520, top="#1B1238", bottom="#07040F", glows=[(0.12, 0.1, 0.5, "#5B2BFF", 0.35), (0.88, 0.8, 0.45, "#FF3F9E", 0.2), (0.6, 0.1, 0.35, "#22D3EE", 0.14)])
    logo = Image.open(BRAND / "Logo" / "pulse_logo_primary.png").convert("RGBA")
    bg.alpha_composite(logo)
    bg.convert("RGB").save(BRAND / "Logo" / "pulse_logo_primary_on_dark.png", optimize=True)
    bg.convert("RGB").save(BRAND / "Logo" / "pulse_logo_primary_on_dark.webp", quality=93, method=6)

    # on light
    bg2 = make_bg(1600, 520, top="#FFF6FF", bottom="#E9DEFF", glows=[(0.1, 0.1, 0.5, "#FF9AD5", 0.35), (0.9, 0.85, 0.45, "#22D3EE", 0.28), (0.55, 0.1, 0.35, "#8B5CFF", 0.2)])
    ink = Image.open(BRAND / "Logo" / "pulse_logo_ink.png").convert("RGBA")
    bg2.alpha_composite(ink)
    bg2.convert("RGB").save(BRAND / "Logo" / "pulse_logo_primary_on_light.png", optimize=True)
    bg2.convert("RGB").save(BRAND / "Logo" / "pulse_logo_primary_on_light.webp", quality=93, method=6)


def main():
    build_logo_mark()
    build_wordmark()
    build_logo_primary()
    build_app_icons()
    build_palette()
    build_logo_variants()
    print("branding core done")


if __name__ == "__main__":
    main()
