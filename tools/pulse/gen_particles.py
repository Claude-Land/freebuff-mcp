"""Top-level Particles library: 12 raw particle sprites (SVG+PNG 256), sheet, metadata, overview."""
from __future__ import annotations

import math
import random

from PIL import Image, ImageDraw

from common import OUT, PREVIEWS, ensure_dirs, font, write_json
from preview_utils import draw_header, make_bg
from svg_helpers import blur_filter, lin_grad, rad_grad, save_vector, sparkle, star_path, svg_doc

PART = OUT / "Particles"


def _defs(p, glow="#8B5CFF"):
    return (
        rad_grad(f"{p}_glow", [(0, "#FFFFFF", 0.95), (0.35, glow, 0.65), (1, glow, 0.0)], cx="50%", cy="50%", r="50%")
        + blur_filter(f"{p}_b", 8)
        + blur_filter(f"{p}_b2", 3)
    )


def build_sprites():
    W = H = 256
    c = 128
    sprites = {}

    # 1 spark 4 point
    p = "sp1"
    body = f'<circle cx="{c}" cy="{c}" r="118" fill="url(#{p}_glow)" opacity=".55"/><g filter="url(#{p}_b2)">{sparkle(c, c, 96, "#FFFFFF", 0.95, 0.14)}</g>{sparkle(c, c, 84, "#FFFFFF", 1.0, 0.14)}'
    sprites["particle_spark_4point"] = svg_doc(body, W, H, _defs(p, "#8B5CFF"))

    # 2 spark soft
    p = "sp2"
    body = f'<circle cx="{c}" cy="{c}" r="120" fill="url(#{p}_glow)" opacity=".8"/><circle cx="{c}" cy="{c}" r="46" fill="#FFFFFF" opacity=".9" filter="url(#{p}_b)"/><circle cx="{c}" cy="{c}" r="20" fill="#FFFFFF"/>'
    sprites["particle_spark_soft"] = svg_doc(body, W, H, _defs(p, "#22D3EE"))

    # 3 dot glow
    p = "sp3"
    body = f'<circle cx="{c}" cy="{c}" r="112" fill="url(#{p}_glow)" opacity=".9"/><circle cx="{c}" cy="{c}" r="30" fill="#FFFFFF" opacity=".95"/><circle cx="{c}" cy="{c}" r="14" fill="#FFFFFF"/>'
    sprites["particle_dot_glow"] = svg_doc(body, W, H, _defs(p, "#FF4FA8"))

    # 4 star 5 point
    p = "sp4"
    d = lin_grad(f"{p}_g", [(0, "#FFF6D6"), (0.5, "#FFD24A"), (1, "#FF9A3D")], x1="0%", y1="0%", x2="0%", y2="100%") + _defs(p, "#FFB13D")
    body = f'<circle cx="{c}" cy="{c}" r="116" fill="url(#{p}_glow)" opacity=".55"/><path d="{star_path(c, c + 4, 92, 40, 5, -math.pi / 2, 0.28)}" fill="#FFB13D" opacity=".6" filter="url(#{p}_b)"/><path d="{star_path(c, c + 4, 88, 38, 5, -math.pi / 2, 0.28)}" fill="url(#{p}_g)" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="4"/><path d="M 96 86 Q 110 66 132 62" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="7" stroke-linecap="round" fill="none"/>'
    sprites["particle_star_5point"] = svg_doc(body, W, H, d)

    # 5 bubble
    p = "sp5"
    d = rad_grad(f"{p}_fill", [(0, "#FFFFFF", 0.05), (0.65, "#B9F6FF", 0.12), (0.9, "#22D3EE", 0.35), (1, "#22D3EE", 0.05)], cx="38%", cy="32%", r="72%") + _defs(p, "#22D3EE")
    body = f'<circle cx="{c}" cy="{c}" r="112" fill="url(#{p}_glow)" opacity=".35"/><circle cx="{c}" cy="{c}" r="88" fill="url(#{p}_fill)" stroke="#B9F6FF" stroke-opacity=".9" stroke-width="6"/><ellipse cx="98" cy="92" rx="26" ry="16" transform="rotate(-35 98 92)" fill="#FFFFFF" opacity=".85"/><circle cx="168" cy="164" r="10" fill="#FFFFFF" opacity=".55"/>'
    sprites["particle_bubble"] = svg_doc(body, W, H, d)

    # 6 ring soft
    p = "sp6"
    d = lin_grad(f"{p}_g", [(0, "#B9F6FF"), (0.5, "#8B5CFF"), (1, "#FF4FA8")], x1="0%", y1="0%", x2="100%", y2="100%") + _defs(p, "#8B5CFF")
    body = f'<circle cx="{c}" cy="{c}" r="92" stroke="#8B5CFF" stroke-width="34" opacity=".45" filter="url(#{p}_b)" fill="none"/><circle cx="{c}" cy="{c}" r="92" stroke="url(#{p}_g)" stroke-width="16" fill="none"/><circle cx="{c}" cy="{c}" r="80" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="3" fill="none"/>'
    sprites["particle_ring_soft"] = svg_doc(body, W, H, d)

    # 7 crystal shard
    p = "sp7"
    d = lin_grad(f"{p}_g", [(0, "#FFFFFF"), (0.35, "#B9F6FF"), (0.7, "#22D3EE"), (1, "#6D4DFF")], x1="0%", y1="0%", x2="100%", y2="100%") + _defs(p, "#22D3EE")
    body = f'<circle cx="{c}" cy="{c}" r="112" fill="url(#{p}_glow)" opacity=".45"/><path d="M 128 22 L 196 112 L 164 226 L 96 206 L 62 118 Z" fill="url(#{p}_g)" stroke="#FFFFFF" stroke-opacity=".65" stroke-width="5" stroke-linejoin="round"/><path d="M 128 22 L 128 150 L 62 118 Z" fill="#FFFFFF" opacity=".28"/><path d="M 128 150 L 164 226 L 96 206 Z" fill="#0B0618" opacity=".18"/>'
    sprites["particle_shard_crystal"] = svg_doc(body, W, H, d)

    # 8 petal
    p = "sp8"
    d = lin_grad(f"{p}_g", [(0, "#FFF0F8"), (0.45, "#FF9AD5"), (1, "#FF4FA8")], x1="0%", y1="0%", x2="100%", y2="100%") + _defs(p, "#FF4FA8")
    body = f'<circle cx="{c}" cy="{c}" r="108" fill="url(#{p}_glow)" opacity=".4"/><path d="M 128 28 C 196 66 208 148 160 212 C 140 238 112 232 98 202 C 66 136 84 68 128 28 Z" fill="url(#{p}_g)" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="4"/><path d="M 128 56 C 150 96 150 150 128 196" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="5" stroke-linecap="round" fill="none"/>'
    sprites["particle_petal"] = svg_doc(body, W, H, d)

    # 9 ember
    p = "sp9"
    d = lin_grad(f"{p}_g", [(0, "#FFF6C8"), (0.45, "#FFD24A"), (1, "#FF4FA8")], x1="0%", y1="0%", x2="0%", y2="100%") + _defs(p, "#FF7A59")
    body = f'<circle cx="{c}" cy="{c}" r="116" fill="url(#{p}_glow)" opacity=".65"/><path d="M 128 26 C 176 82 184 138 156 186 C 138 218 100 224 78 194 C 48 152 72 104 96 76 C 100 104 114 112 122 96 C 130 76 126 50 128 26 Z" fill="url(#{p}_g)" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="4"/><path d="M 126 122 C 146 146 144 176 126 190 C 110 200 92 188 94 168 C 96 150 114 140 126 122 Z" fill="#FFF6D6" opacity=".85"/>'
    sprites["particle_ember"] = svg_doc(body, W, H, d)

    # 10 note
    p = "sp10"
    d = lin_grad(f"{p}_g", [(0, "#FFFFFF"), (0.5, "#C9B8FF"), (1, "#8B5CFF")], x1="0%", y1="0%", x2="100%", y2="100%") + _defs(p, "#8B5CFF")
    body = f'<circle cx="{c}" cy="{c}" r="112" fill="url(#{p}_glow)" opacity=".45"/><g><ellipse cx="104" cy="178" rx="40" ry="30" transform="rotate(-20 104 178)" fill="url(#{p}_g)" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="4"/><rect x="134" y="54" width="16" height="122" rx="8" fill="url(#{p}_g)"/><path d="M 146 58 C 196 70 204 112 172 140" stroke="url(#{p}_g)" stroke-width="18" stroke-linecap="round" fill="none"/></g>'
    sprites["particle_note"] = svg_doc(body, W, H, d)

    # 11 heart
    p = "sp11"
    d = lin_grad(f"{p}_g", [(0, "#FFF0F8"), (0.4, "#FF7AC8"), (1, "#FF3F6E")], x1="0%", y1="0%", x2="100%", y2="100%") + _defs(p, "#FF4FA8")
    body = f'<circle cx="{c}" cy="{c}" r="112" fill="url(#{p}_glow)" opacity=".45"/><path d="M 128 212 C 44 152 38 86 82 62 C 108 48 126 68 128 88 C 130 68 148 48 174 62 C 218 86 212 152 128 212 Z" fill="url(#{p}_g)" stroke="#FFFFFF" stroke-opacity=".6" stroke-width="5"/><path d="M 82 92 C 88 78 102 74 112 80" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="7" stroke-linecap="round" fill="none"/>'
    sprites["particle_heart"] = svg_doc(body, W, H, d)

    # 12 dust mote
    p = "sp12"
    body = f'<circle cx="{c}" cy="{c}" r="104" fill="url(#{p}_glow)" opacity=".7"/><circle cx="{c}" cy="{c}" r="18" fill="#FFFFFF" opacity=".95"/><circle cx="86" cy="82" r="5" fill="#FFFFFF" opacity=".7"/><circle cx="176" cy="164" r="7" fill="#B9F6FF" opacity=".7"/><circle cx="184" cy="84" r="4" fill="#FFE38A" opacity=".8"/>'
    sprites["particle_dust_mote"] = svg_doc(body, W, H, _defs(p, "#FFD24A"))

    for stem, svg in sprites.items():
        save_vector(svg, PART, stem, W, H)
    return list(sprites.keys())


def build_sheet_and_preview(stems):
    # sheet 4 x 3, 256 cells
    cols, rows = 4, 3
    sheet = Image.new("RGBA", (cols * 256, rows * 256), (0, 0, 0, 0))
    for i, stem in enumerate(stems):
        im = Image.open(PART / f"{stem}.png").convert("RGBA")
        r, c = divmod(i, cols)
        sheet.alpha_composite(im, (c * 256, r * 256))
    sheet.save(PART / "particles_sheet.png", optimize=True)
    write_json(PART / "particles.json", {
        "name": "PULSE Particle Sprites", "cell_size": [256, 256], "grid": [cols, rows], "count": len(stems),
        "sprites": [{"name": s, "file": f"{s}.png", "svg": f"{s}.svg", "rect": [(i % cols) * 256, (i // cols) * 256, 256, 256]} for i, s in enumerate(stems)],
    })
    # overview
    W, H = 1920, 1240
    c = make_bg(W, H, top="#140B2E", bottom="#05030E", glows=[(0.08, 0.05, 0.5, "#5B2BFF", 0.22), (0.92, 0.45, 0.45, "#FF3F9E", 0.12), (0.55, 0.95, 0.45, "#22D3EE", 0.10)])
    draw_header(c, "Particles  /  Raw Sprites", "Particle Sprite Library", "12 sprites de particules 256 × 256 px — PNG transparent + SVG + spritesheet 4 × 3 + particles.json.", accent="#22D3EE", x=64, y=42)
    names = ["Spark 4-point", "Spark Soft", "Dot Glow", "Star 5-point", "Bubble", "Ring Soft", "Crystal Shard", "Petal", "Ember", "Music Note", "Heart", "Dust Mote"]
    cw = (W - 128 - 5 * 18) / 6
    for i, stem in enumerate(stems):
        r, col = divmod(i, 6)
        x = 64 + col * (cw + 18)
        y = 180 + r * 500
        im = Image.open(PART / f"{stem}.png").convert("RGBA").resize((int(cw), int(cw)), Image.Resampling.LANCZOS)
        c.alpha_composite(im, (int(x), int(y)))
        d = ImageDraw.Draw(c)
        d.text((x + cw / 2, y + cw + 12), f"{i + 1:02d}  {names[i]}", font=font("manrope", 16, "SemiBold"), fill=(204, 194, 236, 195), anchor="ma")
    c.convert("RGB").save(PREVIEWS / "particles_overview.jpg", quality=93, optimize=True, progressive=True, subsampling=1)


def build_all():
    stems = build_sprites()
    build_sheet_and_preview(stems)
    print("particles done")


if __name__ == "__main__":
    build_all()
