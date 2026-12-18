"""Compose a 1920x1080 in-context gameplay HUD mockup (preview only)."""
from __future__ import annotations

import math

from PIL import Image, ImageDraw, ImageFilter

from common import OUT, PREVIEWS, ensure_dirs, font, hex_rgb
from preview_utils import make_bg

UI = OUT / "UI"


def place(c, path, x, y, w, h, rot=0, alpha=1.0):
    im = Image.open(path).convert("RGBA").resize((int(w), int(h)), Image.Resampling.LANCZOS)
    if rot:
        im = im.rotate(rot, resample=Image.Resampling.BICUBIC, expand=True)
    if alpha < 0.999:
        import numpy as np
        a = np.asarray(im).astype("float32"); a[..., 3] *= alpha
        im = Image.fromarray(a.astype("uint8"), "RGBA")
    c.alpha_composite(im, (int(x), int(y)))


def build_hud():
    W, H = 1920, 1080
    bg = Image.open(OUT / "Backgrounds/bg_04_digital_ocean.png").convert("RGBA").resize((W, H), Image.Resampling.LANCZOS)
    # subtle dark vignette for HUD legibility
    import numpy as np
    yy, xx = np.mgrid[0:H, 0:W].astype("float32")
    nx = (xx / W - 0.5) * 2; ny = (yy / H - 0.5) * 2
    v = np.clip((nx ** 2 * 0.55 + ny ** 2 * 0.7), 0, 1)
    arr = np.zeros((H, W, 4), dtype="uint8")
    arr[..., 0] = 7; arr[..., 1] = 4; arr[..., 2] = 18
    arr[..., 3] = (v * 120 + 28).astype("uint8")
    c = Image.alpha_composite(bg, Image.fromarray(arr, "RGBA"))

    # 4 glass lanes
    lanes = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lanes)
    for i in range(4):
        x = 360 + i * 300
        ld.rounded_rectangle([x, 150, x + 280, 990], radius=44, fill=(255, 255, 255, 10), outline=(255, 255, 255, 34), width=2)
        ld.rounded_rectangle([x + 10, 160, x + 270, 980], radius=36, outline=(255, 255, 255, 14), width=2)
    # hit line
    ld.rounded_rectangle([330, 900, 1590, 912], radius=6, fill=(185, 246, 255, 90))
    ld.rounded_rectangle([330, 900, 1590, 912], radius=6, fill=(34, 211, 238, 60))
    c.alpha_composite(lanes)

    # trails behind orbs
    place(c, OUT / "Cosmetics/Trails/trail_01_aurora_ribbon.png", 300, 470, 440, 220, alpha=0.85)
    place(c, OUT / "Cosmetics/Trails/trail_07_electric_bolt.png", 1010, 560, 440, 220, alpha=0.8)
    place(c, OUT / "Cosmetics/Trails/trail_03_bubble_stream.png", 1290, 380, 420, 210, alpha=0.75)

    # hit rings behind orbs
    place(c, OUT / "Cosmetics/HitRings/hit_ring_01_neon_ring.png", 330, 440, 360, 360)
    place(c, OUT / "Cosmetics/HitRings/hit_ring_03_gold_ring.png", 940, 510, 360, 360)
    place(c, OUT / "Cosmetics/HitRings/hit_ring_05_aqua_ring.png", 1260, 320, 340, 340)

    # orbs in lanes
    place(c, OUT / "Orbs/Glass/glass_01_aurora_prism.png", 390, 500, 240, 240)
    place(c, OUT / "Orbs/Chrome/chrome_03_bubblegum.png", 700, 310, 240, 240)
    place(c, OUT / "Orbs/Energy/energy_01_nova_violet.png", 990, 570, 240, 240)
    place(c, OUT / "Orbs/Jelly/jelly_01_strawberry_pop.png", 1310, 390, 220, 220)

    # particles
    place(c, OUT / "Cosmetics/ParticleEffects/particle_fx_01_sparkle_burst.png", 760, 180, 260, 260, alpha=0.9)
    place(c, OUT / "Cosmetics/ParticleEffects/particle_fx_04_star_confetti.png", 1420, 640, 240, 240, alpha=0.85)
    place(c, OUT / "Cosmetics/ParticleEffects/particle_fx_02_bubble_pop.png", 250, 720, 220, 220, alpha=0.8)

    # HUD top
    place(c, UI / "Navigation/top_bar.png", 0, 0, 1920, 140)
    place(c, UI / "Progress/progress_track.png", 660, 96, 600, 64)
    place(c, UI / "Progress/progress_fill_violet.png", 660, 112, 420, 30)
    place(c, UI / "Score/score_plate.png", 44, 150, 400, 122)
    place(c, UI / "Combo/combo_plate.png", 1440, 150, 330, 153)
    place(c, UI / "Buttons/btn_icon_circle_normal.png", 1800, 150, 80, 80)
    # pause glyph
    d = ImageDraw.Draw(c)
    d.rounded_rectangle([1826, 176, 1835, 202], radius=4, fill=(255, 255, 255, 235))
    d.rounded_rectangle([1845, 176, 1854, 202], radius=4, fill=(255, 255, 255, 235))

    # judgment + popup
    place(c, UI / "Score/judgment_perfect.png", 690, 166, 380, 130)
    place(c, UI / "Score/score_popup_plus.png", 1080, 196, 230, 71)

    # bottom dock
    place(c, UI / "Navigation/bottom_dock.png", 600, 930, 720, 128)

    # footer caption
    d = ImageDraw.Draw(c)
    d.text((40, H - 34), "PULSE  •  HUD MOCKUP 1920 × 1080  •  aperçu d'intégration (fond Digital Ocean, orbes, VFX, UI)", font=font("manrope", 15, "SemiBold"), fill=(230, 224, 255, 190))
    d.text((W - 40, H - 34), "PULSE  /  ASSET PACK V1.0", font=font("manrope", 14, "SemiBold"), fill=(230, 224, 255, 150), anchor="ra")
    c.convert("RGB").save(PREVIEWS / "ui_hud_mockup.jpg", quality=94, optimize=True, progressive=True, subsampling=1)
    print("hud mockup done")


if __name__ == "__main__":
    build_hud()
