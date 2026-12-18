"""Generate the 6 material swatches + material specification sheet."""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from common import OUT, PREVIEWS, cosine_palette, fbm, hex_lin, lin_to_srgb, mix, save_rgb_array, smoothstep, vnoise, write_json, ensure_dirs
from orb_engine import make_pal, studio_env, _norm, _ramp, _box_mask, KEY_AXIS, STRIP_AXIS, _axis
from preview_utils import make_grid_preview

SIZE = 512


def _grid(size=SIZE):
    lin = ((np.arange(size, dtype=np.float32) + 0.5) / size - 0.5) * 2.0
    X, Yr = np.meshgrid(lin, lin)
    return X.astype(np.float32), (-Yr).astype(np.float32)


def _grade_srgb(rgb, sat=1.0, contrast=1.0):
    lum = (rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722)[..., None]
    rgb = lum + (rgb - lum) * sat
    rgb = (rgb - 0.5) * contrast + 0.5
    return np.clip(rgb, 0, 1)


def _finish(lin, path, sat=1.12, contrast=1.06, vignette=0.28, grain=0.012, seed=1):
    rgb = lin_to_srgb(np.clip(lin, 0, 1))
    size = rgb.shape[0]
    X, Y = _grid(size)
    r2 = np.clip((X * X + Y * Y) / 2.0, 0, 1)
    rgb = rgb * (1.0 - vignette * r2[..., None] ** 1.3)
    rng = np.random.default_rng(seed)
    rgb = rgb + (rng.random((size, size, 1), dtype=np.float32) - 0.5) * grain
    rgb = _grade_srgb(rgb, sat, contrast)
    save_rgb_array(rgb, path)
    return rgb


def swatch_glass():
    X, Y = _grid()
    C = {k: hex_lin(v) for k, v in make_pal(primary="#5E45FF", secondary="#24E0FF", accent="#FF4F9E", warm="#FFB547", deep="#050A24", tint="#4FD8FF").items()}
    # deep sea-glass base
    n1 = fbm(X * 1.6 + 2.0, Y * 1.6 - 1.0, 11, 4)
    n2 = fbm(X * 2.4 + 3.0 * n1, Y * 2.4 + 3.0 * n1, 23, 4)
    swirl = 0.5 + 0.5 * np.sin((X * 1.3 + Y * 1.9) * 2.4 + 5.4 * n1 + 0.5)
    col = C["deep"] * 0.80 + mix(C["primary"], C["secondary"], smoothstep(-1, 1, X)[..., None]) * (0.22 + 0.42 * n2[..., None])
    col += mix(C["accent"], C["secondary"], 0.4) * (0.40 * smoothstep(0.58, 0.94, swirl) * (0.6 + 0.4 * n2))[..., None]
    # luminous caustic filaments
    ridges = [
        np.exp(-((fbm(X * 1.6 + 1.2 * np.sin(Y * 2.1), Y * 1.6 - 0.8 * np.cos(X * 2.2), 31, 4) - 0.50) / 0.045) ** 2),
        np.exp(-((fbm(X * 2.0 - 1.0, Y * 2.0 + 1.0, 47, 3) - 0.43) / 0.030) ** 2) * 0.6,
    ]
    ridge = np.clip(ridges[0] + ridges[1], 0, 1.4)
    col += mix(C["secondary"], C["pearl"] if "pearl" in C else np.ones(3), 0.55) * (0.62 * ridge * smoothstep(0.30, 0.65, n1))[..., None]
    # broad diagonal wet highlight
    band = np.exp(-(((X * 0.72 + Y * 0.69) - 0.05) / 0.16) ** 2) * smoothstep(0.25, 0.75, fbm(X * 1.4, Y * 1.4, 71, 3))
    col += np.ones(3, dtype=np.float32) * (0.42 * band)[..., None]
    band2 = np.exp(-(((X * 0.62 + Y * 0.78) + 0.42) / 0.045) ** 2) * 0.55
    col += mix(C["secondary"], np.ones(3), 0.6) * (0.35 * band2)[..., None]
    # bubbles
    rng = np.random.default_rng(73)
    for _ in range(22):
        bx, by = rng.uniform(-0.88, 0.88), rng.uniform(-0.88, 0.88)
        br = rng.uniform(0.018, 0.065)
        d = np.sqrt((X - bx) ** 2 + (Y - by) ** 2)
        ring = np.exp(-((d - br) / (br * 0.24 + 1e-4)) ** 2)
        dot = np.exp(-(((X - bx + br * 0.3) ** 2 + (Y - by - br * 0.3) ** 2) / (br * 0.26 + 1e-4) ** 2))
        col += mix(C["secondary"], np.ones(3), 0.55) * (0.34 * ring + 0.30 * dot)[..., None]
    return col


def swatch_chrome(variant="chrome"):
    X, Y = _grid()
    C = {k: hex_lin(v) for k, v in make_pal(primary="#6D4DFF", secondary="#2DE2E6", accent="#FF4F9E", warm="#FFB13D", deep="#09051E").items()}
    C["pearl"] = hex_lin("#FFF6FF")
    # wavy liquid-metal surface
    base = fbm(X * 1.25 + 0.6 * np.sin(Y * 2.2), Y * 1.55 + 0.5 * np.cos(X * 2.0), 101 if variant == "chrome" else 207, 4)
    z = 0.55 * base + 0.10 * np.sin(X * 4.2 + Y * 2.0) * np.cos(Y * 3.1 - X * 0.8)
    h = 2.0 / SIZE
    dzdx = np.gradient(z, h, axis=1).astype(np.float32)
    dzdy = -np.gradient(z, h, axis=0).astype(np.float32)
    sc = 0.55 if variant == "chrome" else 0.74
    N = _norm(np.stack([-dzdx * sc, -dzdy * sc, np.ones_like(z)], -1).astype(np.float32))
    R = _norm(2.0 * N[..., 2:3] * N - np.array([0, 0, 1], dtype=np.float32))
    raw = studio_env(R, C, "chrome") * 1.04
    c = np.clip(raw, 0, 1)
    col = c * c * (3 - 2 * c) * 1.03
    if variant == "chrome":
        # subtle brushed micro-lines and contrast
        col *= (1.0 - 0.035 * (0.5 + 0.5 * np.sin(Y * 190.0 + 8.0 * fbm(X * 2, Y * 2, 3, 2))))[..., None]
    else:
        # liquid: mercury pools with rich pigment + luminous ripples
        pool = fbm(X * 1.8 + 4.0 * (base - 0.5), Y * 1.8 - 3.0 * (base - 0.5), 211, 4)
        tintc = _ramp(np.clip((pool - 0.25) / 0.5, 0, 1), [C["deep"], C["primary"], C["secondary"], C["accent"], C["warm"]])
        col = mix(col, col * 0.35 + tintc * 0.72, (0.48 * smoothstep(0.42, 0.80, pool))[..., None])
        g = fbm(X * 2.1 + 2.2 * (pool - 0.5), Y * 2.1 - 2.0 * (pool - 0.5), 223, 4)
        ridge = np.exp(-((g - 0.51) / 0.040) ** 2) * smoothstep(0.12, 0.35, np.abs(base - 0.5) * 2)
        col += mix(C["secondary"], C["pearl"], 0.55) * (0.42 * ridge)[..., None]
    key = _box_mask(R, KEY_AXIS, (0.50, 0.14), 0.12, 0.02, rot=-0.18)
    col += C["pearl"] * (0.80 * key)[..., None]
    return col


def swatch_jelly():
    X, Y = _grid()
    prim, sec, acc, deep = [hex_lin(c) for c in ("#FF2E88", "#FFB13D", "#FF5C7A", "#30072C")]
    n1 = fbm(X * 1.9 + 2.3, Y * 1.9 - 1.1, 301, 4)
    n2 = fbm(X * 2.8 - 0.8, Y * 2.8 + 2.6, 311, 3)
    # jelly cells / marbling
    cell = 0.5 + 0.5 * np.sin((X * 1.5 + Y * 0.9) * 3.2 + 4.2 * n1 + 0.4)
    col = mix(deep, prim * 0.72, (0.25 + 0.55 * n2)[..., None])
    col += sec * (0.20 * smoothstep(0.55, 0.96, cell) * (0.6 + 0.4 * n1))[..., None]
    col += acc * (0.16 * smoothstep(0.55, 0.05, cell))[..., None]
    # translucent glow blobs
    for bx, by, br, w in [(-0.28, 0.22, 0.55, 0.36), (0.36, -0.30, 0.58, 0.28), (0.12, 0.45, 0.38, 0.22)]:
        d = np.sqrt((X - bx) ** 2 + (Y - by) ** 2)
        col += mix(sec, acc, 0.4) * (w * np.exp(-(d / br) ** 2))[..., None]
    # wet glossy highlight sheets
    h1 = np.exp(-(((Y - 0.45 * np.sin(X * 1.2 + 0.4) - 0.30) / 0.11) ** 2)) * smoothstep(0.3, 0.8, n1)
    h2 = np.exp(-(((X - 0.56) / 0.075) ** 2 + ((Y - 0.08) / 0.34) ** 2)) * 0.8
    h3 = np.exp(-(((n2 - 0.55) / 0.028) ** 2)) * 0.30
    pearl = np.ones(3, dtype=np.float32)
    col += pearl * (0.62 * h1 + 0.55 * h2)[..., None] + mix(sec, pearl, 0.5) * (0.34 * h3)[..., None]
    # suspended bubbles
    rng = np.random.default_rng(331)
    for _ in range(34):
        bx, by = rng.uniform(-0.88, 0.88), rng.uniform(-0.88, 0.88)
        br = rng.uniform(0.012, 0.052)
        d = np.sqrt((X - bx) ** 2 + (Y - by) ** 2)
        ring = np.exp(-((d - br) / (br * 0.30 + 1e-4)) ** 2)
        col += mix(sec, pearl, 0.55) * (0.36 * ring * (0.5 + 0.5 * n1))[..., None]
        col -= deep * (0.20 * np.exp(-(d / (br * 1.25 + 1e-4)) ** 2) * (d < br))[..., None]
    return col


def swatch_holo():
    X, Y = _grid()
    C = {k: hex_lin(v) for k, v in make_pal(primary="#7A4DFF", secondary="#21DFF2", accent="#FF3F9E", warm="#FFD24A", deep="#0C0622").items()}
    pearl = hex_lin("#FFF6FF")
    stops = [C["secondary"], C["primary"], C["accent"], C["warm"], C["secondary"]]
    n1 = fbm(X * 1.3 + 1.1, Y * 1.3 - 0.7, 401, 3)
    waves = 0.5 * np.sin(Y * 4.2 + 1.6 * np.sin(X * 2.6 + 0.6)) + 0.32 * np.sin((X + Y) * 5.0 + 1.8 * fbm(X * 1.5, Y * 1.5, 409, 3))
    phase = 0.20 + 0.24 * X + 0.30 * n1 + 0.20 * waves
    holo = cosine_palette(phase, stops)
    holo2 = cosine_palette(phase + 0.13, stops)
    holo = mix(holo, holo2, 0.30)
    lum = np.sum(holo * np.array([0.2126, 0.7152, 0.0722], dtype=np.float32), axis=-1, keepdims=True)
    holo = np.clip(lum + (holo - lum) * 1.25, 0, 1)
    # embossed foil relief shading from wave normals
    z = waves * 0.5
    h = 2.0 / SIZE
    dzdx = np.gradient(z, h, axis=1).astype(np.float32)
    dzdy = -np.gradient(z, h, axis=0).astype(np.float32)
    N = _norm(np.stack([-dzdx * 0.22, -dzdy * 0.22, np.ones_like(z)], -1).astype(np.float32))
    R = _norm(2.0 * N[..., 2:3] * N - np.array([0, 0, 1], dtype=np.float32))
    refl = studio_env(R, C, "holo") * 0.55
    shade = 0.68 + 0.32 * np.clip(N[..., 2], 0, 1)
    col = holo * (0.74 * shade[..., None]) + refl * 0.16
    # bright foil crease highlights
    crease = np.exp(-((waves / 0.11) ** 2))
    fine = (0.5 + 0.5 * np.cos((Y * 9.0 + 1.6 * np.sin(X * 3.4 + n1 * 4.0)) * 2 * math.pi)) ** 8
    col += mix(holo, pearl, 0.65) * (0.25 * crease + 0.10 * fine)[..., None]
    # tiny glints
    rng = np.random.default_rng(419)
    for _ in range(30):
        cx, cy = rng.uniform(-0.9, 0.9), rng.uniform(-0.9, 0.9)
        s = rng.uniform(0.025, 0.055)
        dx, dy = np.abs(X - cx), np.abs(Y - cy)
        star = np.exp(-(dx / s) ** 2 - (dy / (s * 0.16)) ** 2) + np.exp(-(dx / (s * 0.16)) ** 2 - (dy / s) ** 2)
        col += pearl * (0.55 * np.clip(star, 0, 1))[..., None]
    # softbox gloss
    key = _box_mask(R, KEY_AXIS, (0.42, 0.13), 0.11, 0.035, rot=-0.2)
    col += pearl * (0.60 * key)[..., None]
    return col


def swatch_energy():
    X, Y = _grid()
    C = {k: hex_lin(v) for k, v in make_pal(primary="#6B35FF", secondary="#2FE4FF", accent="#FF3F9C", warm="#FFD24A", deep="#09031F", glow="#5C6CFF").items()}
    pearl = hex_lin("#FFF6FF")
    theta = np.arctan2(Y, X)
    r = np.sqrt(X * X + Y * Y)
    u, v = X * 1.45 + 0.6, Y * 1.45 - 0.3
    w1 = fbm(u + 2.7, v - 1.4, 503, 3) - 0.5
    w2 = fbm(u - 3.1, v + 2.2, 517, 3) - 0.5
    f1 = fbm(u + 2.2 * w1, v + 2.2 * w2, 521, 4)
    cloud = fbm(u * 1.9 + 2.0 * w2, v * 1.9 - 2.0 * w1, 539, 3)
    deep_tint = mix(C["deep"], C["primary"], 0.30)
    flow = _ramp(np.clip((f1 - 0.26) / 0.46, 0, 1), [deep_tint, mix(C["deep"], C["primary"], 0.58), C["primary"] * 0.86, C["accent"] * 0.88, C["warm"] * 0.86])
    col = flow * (0.58 + 0.42 * cloud[..., None])
    # flowing energy streams (spiral + diagonal ribbons)
    for k, freq, amp, ph, w in [(3, 3.4, 0.72, 0.3, 0.90), (4, 5.4, 0.55, 1.5, 0.55), (2, 2.2, 0.40, 2.4, 1.0)]:
        arm = 0.5 + 0.5 * np.cos(k * theta + freq * r + 3.6 * (f1 - 0.5) + ph)
        vein = smoothstep(0.90, 0.998, arm) * (0.50 + 0.50 * smoothstep(0.25, 0.8, cloud))
        col += mix(C["secondary"], pearl, 0.50) * (amp * vein * w)[..., None]
        col += mix(C["primary"], C["secondary"], 0.55) * (0.16 * smoothstep(0.55, 0.95, arm))[..., None]
    # hot core and scattered sparks
    core = np.exp(-((r / 0.28) ** 2) * 1.6)
    col += mix(C["warm"], pearl, 0.45) * (0.60 * core)[..., None]
    rng = np.random.default_rng(557)
    for _ in range(42):
        cx, cy = rng.uniform(-0.92, 0.92), rng.uniform(-0.92, 0.92)
        s = rng.uniform(0.018, 0.038)
        dx, dy = np.abs(X - cx), np.abs(Y - cy)
        star = np.exp(-(dx / s) ** 2 - (dy / (s * 0.20)) ** 2) + np.exp(-(dx / (s * 0.20)) ** 2 - (dy / s) ** 2)
        col += pearl * (0.50 * np.clip(star, 0, 1) * (0.4 + 0.6 * cloud))[..., None]
    col *= (0.88 + 0.18 * smoothstep(0.5, 0.1, r))[..., None]
    return col


STATS = [
    dict(id="glass", name="Glass", swatch="swatch_glass.png", ball="material_glass_aurora.png",
         keywords=["transparent", "refraction", "caustics", "colored ribbons", "cool highlights"],
         description="Verre translucide teinté. Lumière transmise, absorption cyan/violette, caustique en croissant, deux reflets nets et rubans internes.",
         use_for="Orbes rares, anneaux cristallins, transitions premium, fonds cristallins."),
    dict(id="chrome", name="Chrome", swatch="swatch_chrome.png", ball="material_chrome_aurora.png",
         keywords=["mirror", "crisp horizon", "bright sky", "dark floor", "colored softboxes", "graphic motifs"],
         description="Métal miroir à fort contraste. Ciel coloré, plancher sombre, horizon net et panneaux lumineux nets; motifs gravés optionnels.",
         use_for="Skins premium, badges, icônes de récompense, armor/anneaux métalliques."),
    dict(id="jelly", name="Jelly", swatch="swatch_jelly.png", ball="material_jelly_strawberry.png",
         keywords=["soft body", "subsurface glow", "wet glossy specular", "bubbles", "saturated"],
         description="Gelée douce et translucide. Corps saturé non clippé, diffusion sous-surface en bas à droite, reflets mouillés très nets, micro-bulles.",
         use_for="Orbes faciles à lire, cibles débutantes, éléments candy, feedback tactile."),
    dict(id="holo", name="Holographic", swatch="swatch_holo.png", ball="material_holo_prism.png",
         keywords=["thin-film iridescence", "pastel rainbow", "foil relief", "pearl highlights"],
         description="Feuille holographique à bandes fines cyan → violet → rose → or, relief ondulé, plis lumineux et reflets nacrés.",
         use_for="Récompenses, skins collection, cartes de score, badges d'événement."),
    dict(id="energy", name="Energy", swatch="swatch_energy.png", ball="material_energy_nova.png",
         keywords=["plasma", "spiral arms", "glowing core", "glass shell", "outer aura"],
         description="Plasma lumineux sous coque de verre. Bras spiraux lisibles, filaments, cœur chaud, liseré électrique et aura extérieure.",
         use_for="Orbes signature, effets de combo/impact, états chargés, thème Cyber Storm."),
    dict(id="liquid", name="Liquid", swatch="swatch_liquid.png", ball="material_liquid_chrome.png",
         keywords=["flowing metal", "mercury pools", "wavy reflections", "organic silhouette"],
         description="Métal liquide et mercure coloré. Silhouette ondulée, reflets déformés, bassins pigmentés et crêtes liquides brillantes.",
         use_for="Skins rares, traînées, effets liquides, fonds Liquid Dreams."),
]


def main():
    mat_dir = OUT / "Materials"
    ensure_dirs(mat_dir)
    renderers = {
        "glass": swatch_glass,
        "chrome": lambda: swatch_chrome("chrome"),
        "jelly": swatch_jelly,
        "holo": swatch_holo,
        "energy": swatch_energy,
        "liquid": lambda: swatch_chrome("liquid"),
    }
    grades = {
        "glass": (1.22, 1.10, 0.26), "chrome": (1.14, 1.05, 0.24), "jelly": (1.16, 1.10, 0.24),
        "holo": (1.28, 1.08, 0.20), "energy": (1.14, 1.08, 0.22), "liquid": (1.16, 1.10, 0.24),
    }
    for i, (key, fn) in enumerate(renderers.items()):
        lin = fn()
        sat, con, vig = grades[key]
        out = mat_dir / f"swatch_{key}.png"
        _finish(lin, out, sat=sat, contrast=con, vignette=vig, seed=50 + i)
        print("wrote", out.name)
    write_json(mat_dir / "materials.json", {"families": STATS})
    # preview of swatches
    items = [(mat_dir / s["swatch"], s["name"], ", ".join(s["keywords"][:3])) for s in STATS]
    make_grid_preview(
        PREVIEWS / "materials_swatches.jpg",
        kicker="Material Library  /  Swatches",
        title="Material Swatches 512 px",
        subtitle="Textures de référence pour identifier chaque famille : verre, chrome, gelée, holographique, énergie, liquide.",
        items=items, columns=3, cell_size=330, accent="#5ADFFF",
        extra_footer="6 swatches  •  512 × 512 px  •  PNG RGB — voir materials.json",
    )


if __name__ == "__main__":
    main()
