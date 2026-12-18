"""Generate 12 animated spritesheets (8 frames, 4x2 grid, 512px cells -> 2048x1024), JSON metadata, GIF previews and overview."""
from __future__ import annotations

import math
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from common import OUT, PREVIEWS, ensure_dirs, font, hex_rgb, write_json
from preview_utils import draw_header, make_bg

SS = OUT / "SpriteSheets"
GIFS = SS / "gifs"
CELL = 512
COLS, ROWS = 4, 2
FRAMES = 8


def glow_layer(size, cx, cy, r, color, strength=1.0):
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / max(r, 1)
    a = np.clip(1 - d, 0, 1) ** 2 * strength
    rgb = hex_rgb(color)
    arr = np.zeros((size, size, 4), dtype=np.float32)
    arr[..., 0] = rgb[0] / 255.0
    arr[..., 1] = rgb[1] / 255.0
    arr[..., 2] = rgb[2] / 255.0
    arr[..., 3] = a
    return Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "RGBA")


def load512(path):
    return Image.open(path).convert("RGBA").resize((CELL, CELL), Image.Resampling.LANCZOS)


def transform(src, scale=1.0, rot=0.0, alpha=1.0, dx=0, dy=0):
    w = max(1, int(src.width * scale))
    h = max(1, int(src.height * scale))
    im = src.resize((w, h), Image.Resampling.LANCZOS)
    if rot:
        im = im.rotate(rot, resample=Image.Resampling.BICUBIC, expand=True)
    if alpha < 0.999:
        a = np.asarray(im).astype(np.float32)
        a[..., 3] *= alpha
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    return im, (int(CELL / 2 - im.width / 2 + dx), int(CELL / 2 - im.height / 2 + dy))


def paste_center(canvas, im, pos):
    canvas.alpha_composite(im, pos)


def make_frames(kind):
    """Return list of 8 RGBA 512 frames for the given animation kind."""
    frames = []
    if kind == "orb_pulse_glass":
        src = load512(OUT / "Orbs/Glass/glass_01_aurora_prism.png")
        for i in range(FRAMES):
            t = i / FRAMES
            ph = 2 * math.pi * i / FRAMES
            s = 0.86 + 0.12 * math.sin(ph)
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 245, "#22D3EE", 0.55 + 0.25 * math.sin(ph)))
            c.alpha_composite(glow_layer(CELL, 256, 256, 195, "#8B5CFF", 0.45))
            # expanding halo ring outside the orb silhouette
            ring_r = 250 + 55 * t
            ring = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            rd = ImageDraw.Draw(ring)
            rd.ellipse([256 - ring_r, 256 - ring_r, 256 + ring_r, 256 + ring_r], outline=(185, 246, 255, int(190 * (1 - t))), width=10)
            ring = ring.filter(ImageFilter.GaussianBlur(5))
            c.alpha_composite(ring)
            im, pos = transform(src, s)
            paste_center(c, im, pos)
            frames.append(c)
    elif kind == "orb_spin_chrome":
        src = load512(OUT / "Orbs/Chrome/chrome_03_bubblegum.png")
        for i in range(FRAMES):
            ang = i * 360 / FRAMES
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 230, "#22D3EE", 0.45))
            c.alpha_composite(glow_layer(CELL, 256, 256, 180, "#FF4FA8", 0.3))
            im, pos = transform(src, 0.94, rot=ang)
            paste_center(c, im, pos)
            # orbiting sparkle
            a = math.radians(ang)
            sx, sy = 256 + math.cos(a) * 205, 256 + math.sin(a) * 205
            sp = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            sd = ImageDraw.Draw(sp)
            sd.ellipse([sx - 26, sy - 26, sx + 26, sy + 26], fill=(255, 255, 255, 90))
            sd.ellipse([sx - 9, sy - 9, sx + 9, sy + 9], fill=(255, 255, 255, 255))
            sp = sp.filter(ImageFilter.GaussianBlur(3))
            c.alpha_composite(sp)
            frames.append(c)
    elif kind == "orb_wobble_jelly":
        src = load512(OUT / "Orbs/Jelly/jelly_01_strawberry_pop.png")
        for i in range(FRAMES):
            ph = 2 * math.pi * i / FRAMES
            sx = 1 + 0.14 * math.sin(ph)
            sy = 1 - 0.14 * math.sin(ph)
            rot = 7 * math.sin(ph)
            dy = -14 * abs(math.sin(ph))
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 230, "#FF4FA8", 0.5))
            w = int(src.width * 0.9 * sx); h = int(src.height * 0.9 * sy)
            im = src.resize((w, h), Image.Resampling.LANCZOS).rotate(rot, resample=Image.Resampling.BICUBIC, expand=True)
            paste_center(c, im, (int(256 - im.width / 2), int(256 - im.height / 2 + dy)))
            frames.append(c)
    elif kind == "orb_charge_energy":
        src = load512(OUT / "Orbs/Energy/energy_01_nova_violet.png")
        rng = random.Random(404)
        parts = [(rng.uniform(0, math.tau), rng.uniform(0.6, 1.0), rng.uniform(4, 10)) for _ in range(26)]
        for i in range(FRAMES):
            t = i / (FRAMES - 1)
            pulse = 0.5 - 0.5 * math.cos(t * math.pi)
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 250, "#8B5CFF", 0.45 + 0.45 * pulse))
            c.alpha_composite(glow_layer(CELL, 256, 256, 200, "#22D3EE", 0.3 + 0.3 * pulse))
            im, pos = transform(src, 0.86 + 0.10 * pulse)
            paste_center(c, im, pos)
            # converging particles
            layer = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            ld = ImageDraw.Draw(layer)
            for (a, r0, sz) in parts:
                r = (r0 * 240) * (1 - 0.75 * t)
                x, y = 256 + math.cos(a) * r, 256 + math.sin(a) * r
                col = (185, 246, 255, int(220 * (0.4 + 0.6 * pulse))) if int(a * 10) % 2 else (255, 154, 213, int(220 * (0.4 + 0.6 * pulse)))
                ld.ellipse([x - sz, y - sz, x + sz, y + sz], fill=col)
            layer = layer.filter(ImageFilter.GaussianBlur(2))
            c.alpha_composite(layer)
            frames.append(c)
    elif kind == "hit_ring_expand":
        src = load512(OUT / "Cosmetics/HitRings/hit_ring_01_neon_ring.png")
        for i in range(FRAMES):
            t = i / (FRAMES - 1)
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 260, "#22D3EE", 0.55 * (1 - 0.6 * t)))
            im, pos = transform(src, 0.50 + 1.0 * t, rot=30 * t, alpha=1.0 - 0.70 * t)
            paste_center(c, im, pos)
            frames.append(c)
    elif kind == "hit_burst_perfect":
        src = load512(OUT / "VFX/Static/vfx_static_10_perfect_hit.png")
        for i in range(FRAMES):
            t = i / (FRAMES - 1)
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 250, "#FFD24A", 0.75 * (1 - 0.7 * t)))
            im, pos = transform(src, 0.50 + 1.0 * t, rot=18 * t, alpha=1.0 - 0.75 * t)
            paste_center(c, im, pos)
            frames.append(c)
    elif kind == "combo_flame_loop":
        src = Image.open(OUT / "UI/Combo/combo_flame.png").convert("RGBA").resize((340, 436), Image.Resampling.LANCZOS)
        rng = random.Random(707)
        embers = [(rng.uniform(-80, 80), rng.uniform(0, 1), rng.uniform(3, 8)) for _ in range(14)]
        for i in range(FRAMES):
            ph = 2 * math.pi * i / FRAMES
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 280, 220, "#FF7A59", 0.55 + 0.15 * math.sin(ph)))
            im = src.resize((int(340 * (1 + 0.05 * math.sin(ph))), int(436 * (1 - 0.05 * math.sin(ph)))), Image.Resampling.LANCZOS).rotate(4 * math.sin(ph), resample=Image.Resampling.BICUBIC, expand=True)
            paste_center(c, im, (int(256 - im.width / 2), int(256 - im.height / 2 - 6 * math.sin(ph))))
            layer = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            ld = ImageDraw.Draw(layer)
            for (ex, e0, sz) in embers:
                ey = 300 - ((e0 + i / FRAMES) % 1.0) * 220
                exx = 256 + ex + 14 * math.sin(ph + e0 * 6)
                col = (255, 210, 74, 220) if int(e0 * 10) % 2 else (255, 122, 89, 220)
                ld.ellipse([exx - sz, ey - sz, exx + sz, ey + sz], fill=col)
            layer = layer.filter(ImageFilter.GaussianBlur(2))
            c.alpha_composite(layer)
            frames.append(c)
    elif kind == "particle_explosion":
        src = load512(OUT / "VFX/Static/vfx_static_01_particle_explosion.png")
        for i in range(FRAMES):
            t = i / (FRAMES - 1)
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 250, "#FF7A59", 0.7 * (1 - 0.6 * t)))
            im, pos = transform(src, 0.55 + 1.05 * t, rot=14 * t, alpha=1.0 - 0.75 * t)
            paste_center(c, im, pos)
            frames.append(c)
    elif kind == "shockwave_ring":
        src = load512(OUT / "VFX/Static/vfx_static_03_shockwave.png")
        for i in range(FRAMES):
            t = i / (FRAMES - 1)
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 260, "#FFD24A", 0.6 * (1 - 0.7 * t)))
            im, pos = transform(src, 0.50 + 1.05 * t, rot=8 * t, alpha=1.0 - 0.72 * t)
            paste_center(c, im, pos)
            frames.append(c)
    elif kind == "crystal_shatter":
        src = load512(OUT / "VFX/Static/vfx_static_06_crystal_fragmentation.png")
        for i in range(FRAMES):
            t = i / (FRAMES - 1)
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 250, "#22D3EE", 0.65 * (1 - 0.65 * t)))
            im, pos = transform(src, 0.55 + 1.0 * t, rot=22 * t, alpha=1.0 - 0.72 * t)
            paste_center(c, im, pos)
            frames.append(c)
    elif kind == "liquid_splash":
        src = load512(OUT / "VFX/Static/vfx_static_07_liquid_splash.png")
        for i in range(FRAMES):
            t = i / (FRAMES - 1)
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 280, 250, "#22D3EE", 0.6 * (1 - 0.6 * t)))
            im, pos = transform(src, 0.60 + 0.95 * t, alpha=1.0 - 0.72 * t, dy=int(20 * t))
            paste_center(c, im, pos)
            frames.append(c)
    elif kind == "portal_swirl":
        cols = ["#6D4DFF", "#22D3EE", "#FF4FA8", "#FFD24A", "#8B5CFF", "#B9F6FF"]
        for i in range(FRAMES):
            ph = i / FRAMES
            c = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            c.alpha_composite(glow_layer(CELL, 256, 256, 250, "#6D4DFF", 0.55))
            c.alpha_composite(glow_layer(CELL, 256, 256, 170, "#22D3EE", 0.4))
            layer = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            ld = ImageDraw.Draw(layer)
            for k, col in enumerate(cols):
                r = 150 + 16 * math.sin(2 * math.pi * (ph + k / 6))
                a0 = ph * 360 + k * 60
                ld.arc([256 - r, 256 - r, 256 + r, 256 + r], start=a0, end=a0 + 78, fill=col, width=26)
            glow = layer.filter(ImageFilter.GaussianBlur(14))
            c.alpha_composite(glow)
            c.alpha_composite(layer)
            # inner swirl
            inner = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            idd = ImageDraw.Draw(inner)
            for k in range(3):
                r = 70 + k * 22
                a0 = -ph * 360 + k * 120
                idd.arc([256 - r, 256 - r, 256 + r, 256 + r], start=a0, end=a0 + 110, fill=(255, 255, 255, 200 - k * 40), width=10)
            c.alpha_composite(inner.filter(ImageFilter.GaussianBlur(3)))
            c.alpha_composite(glow_layer(CELL, 256, 256, 70, "#FFFFFF", 0.85))
            # sparkles
            rng = random.Random(1212 + i)
            sp = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            sd = ImageDraw.Draw(sp)
            for _ in range(10):
                a = rng.uniform(0, math.tau); r = rng.uniform(170, 240)
                x, y = 256 + math.cos(a) * r, 256 + math.sin(a) * r
                sd.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(255, 255, 255, 230))
            c.alpha_composite(sp)
            frames.append(c)
    return frames


ANIMS = [
    ("anim_01_orb_pulse_glass", "Orb Pulse — Glass", "orb_pulse_glass", 12, True, "Boucle de pulsation lumineuse pour orbe Glass."),
    ("anim_02_orb_spin_chrome", "Orb Spin — Chrome", "orb_spin_chrome", 12, True, "Rotation d'un orbe Chrome avec reflet orbital."),
    ("anim_03_orb_wobble_jelly", "Orb Wobble — Jelly", "orb_wobble_jelly", 12, True, "Oscillation gélatineuse d'un orbe Jelly."),
    ("anim_04_orb_charge_energy", "Orb Charge — Energy", "orb_charge_energy", 12, True, "Charge énergétique avec particules convergentes."),
    ("anim_05_hit_ring_expand", "Hit Ring Expand", "hit_ring_expand", 16, False, "Anneau de réception qui s'étend et s'efface."),
    ("anim_06_hit_burst_perfect", "Perfect Hit Burst", "hit_burst_perfect", 16, False, "Explosion dorée de perfect hit."),
    ("anim_07_combo_flame_loop", "Combo Flame Loop", "combo_flame_loop", 12, True, "Flamme de combo animée en boucle avec braises."),
    ("anim_08_particle_explosion", "Particle Explosion", "particle_explosion", 16, False, "Explosion de particules colorées."),
    ("anim_09_shockwave_ring", "Shockwave Ring", "shockwave_ring", 16, False, "Onde de choc circulaire en expansion."),
    ("anim_10_crystal_shatter", "Crystal Shatter", "crystal_shatter", 16, False, "Fragmentation cristalline en éclats."),
    ("anim_11_liquid_splash", "Liquid Splash", "liquid_splash", 16, False, "Éclaboussure liquide organique."),
    ("anim_12_portal_swirl", "Portal Swirl", "portal_swirl", 12, True, "Portail tourbillonnant multicolore en boucle."),
]


def build_all():
    ensure_dirs(SS, GIFS)
    index = []
    for stem, title, kind, fps, loop, desc in ANIMS:
        frames = make_frames(kind)
        assert len(frames) == FRAMES
        sheet = Image.new("RGBA", (COLS * CELL, ROWS * CELL), (0, 0, 0, 0))
        for i, fr in enumerate(frames):
            r, c = divmod(i, COLS)
            sheet.alpha_composite(fr, (c * CELL, r * CELL))
        sheet.save(SS / f"{stem}.png", optimize=True)
        # gif preview 256
        dur = int(round(1000 / fps / 10) * 10)
        gif_frames = [fr.resize((256, 256), Image.Resampling.LANCZOS) for fr in frames]
        gif_frames[0].save(GIFS / f"{stem}.gif", save_all=True, append_images=gif_frames[1:], duration=dur, loop=0, disposal=2, optimize=True)
        meta = {
            "name": title, "id": stem, "description": desc, "file": f"{stem}.png",
            "sheet_size": [COLS * CELL, ROWS * CELL], "frame_width": CELL, "frame_height": CELL,
            "columns": COLS, "rows": ROWS, "frame_count": FRAMES, "fps": fps, "duration_ms": dur,
            "loop": loop, "pivot": [0.5, 0.5], "transparent": True,
            "frames": [{"index": i, "x": (i % COLS) * CELL, "y": (i // COLS) * CELL, "w": CELL, "h": CELL, "duration_ms": dur} for i in range(FRAMES)],
            "gif_preview": f"gifs/{stem}.gif",
        }
        write_json(SS / f"{stem}.json", meta)
        index.append(meta)
        print("sheet", stem)
    write_json(SS / "spritesheets.json", {"pack": "PULSE", "count": len(index), "cell_size": [CELL, CELL], "grid": [COLS, ROWS], "animations": index})

    # overview board
    W, H = 1920, 1900
    c = make_bg(W, H, top="#140B2E", bottom="#05030E", glows=[(0.08, 0.05, 0.5, "#5B2BFF", 0.22), (0.92, 0.45, 0.45, "#FF3F9E", 0.12), (0.55, 0.95, 0.45, "#22D3EE", 0.10)])
    draw_header(c, "SpriteSheets  /  Animations", "Animated SpriteSheets", "12 animations • 8 frames • grille 4 × 2 • cellules 512 px (2048 × 1024) • PNG + JSON + GIF d'aperçu.", accent="#22D3EE", x=64, y=42)
    cols = 3
    cw = (W - 128 - 2 * 28) / cols
    ch = cw * 0.5
    for i, (stem, title, kind, fps, loop, desc) in enumerate(ANIMS):
        r, col = divmod(i, cols)
        x = 64 + col * (cw + 28)
        y = 180 + r * (ch + 118)
        im = Image.open(SS / f"{stem}.png").convert("RGBA").resize((int(cw), int(ch)), Image.Resampling.LANCZOS)
        c.alpha_composite(im, (int(x), int(y)))
        d = ImageDraw.Draw(c)
        d.rounded_rectangle([x - 1, y - 1, x + cw + 1, y + ch + 1], radius=14, outline=(255, 255, 255, 40), width=2)
        d.text((x + 4, y + ch + 14), f"{i + 1:02d}  {title}", font=font("outfit", 24, "Bold"), fill=(255, 255, 255, 240))
        d.text((x + 4, y + ch + 48), f"{fps} fps  •  {FRAMES} frames  •  {'loop' if loop else 'one-shot'}  •  2048 × 1024", font=font("manrope", 15, "SemiBold"), fill=(185, 246, 255, 200))
        d.text((x + 4, y + ch + 74), desc, font=font("manrope", 14, "Medium"), fill=(204, 194, 236, 175))
    c.convert("RGB").save(PREVIEWS / "spritesheets_overview.jpg", quality=93, optimize=True, progressive=True, subsampling=1)
    print("spritesheets done")


if __name__ == "__main__":
    build_all()
