"""Validate the PULSE asset pack, compute background readability metrics, and write manifest + report."""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

import numpy as np
from PIL import Image

from common import write_json

_here = Path(__file__).resolve()
ROOT = _here.parents[2] / "PULSE_ASSETS" if (_here.parents[2] / "PULSE_ASSETS").is_dir() else _here.parents[2]
PREVIEWS = ROOT / "Documentation" / "Previews"
DOC = ROOT / "Documentation"
REQUIRED_DIRS = [
    "Branding", "Orbs/Glass", "Orbs/Chrome", "Orbs/Jelly", "Orbs/Energy", "Materials", "Particles", "VFX",
    "Backgrounds", "UI", "Icons", "Rewards", "Cosmetics", "SpriteSheets", "Documentation",
]
ISOLATED_DIRS = [
    "Orbs/Glass", "Orbs/Chrome", "Orbs/Jelly", "Orbs/Energy", "Cosmetics/Skins/Balls", "Cosmetics/Trails",
    "Cosmetics/ParticleEffects", "Cosmetics/HitRings", "Rewards/Icons", "Rewards/ProgressionBadges", "Icons",
    "Particles", "VFX/Rings", "VFX/Halos", "VFX/EnergyOutlines", "VFX/Activation", "VFX/Impact", "VFX/Static", "UI",
]


def svg_dims(p: Path):
    txt = p.read_text(encoding="utf-8", errors="ignore")[:600]
    m = re.search(r'width="([\d.]+)"', txt)
    n = re.search(r'height="([\d.]+)"', txt)
    return (int(float(m.group(1))) if m else None, int(float(n.group(1))) if n else None)


def img_info(p: Path):
    try:
        im = Image.open(p)
        info = {"width": im.width, "height": im.height, "mode": im.mode}
        if im.mode in ("RGBA", "LA"):
            a = im.getchannel("A")
            info["has_alpha"] = True
            info["transparent_pixels"] = int((np.asarray(a) < 250).sum())
            info["alpha_bbox"] = a.getbbox() is not None
        return info
    except Exception as e:
        return {"error": str(e)}


def bg_metrics(p: Path):
    im = Image.open(p).convert("RGB").resize((480, 270), Image.Resampling.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255.0
    lum = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    h, w = lum.shape
    cy0, cy1 = int(h * 0.25), int(h * 0.75)
    cx0, cx1 = int(w * 0.25), int(w * 0.75)
    c = lum[cy0:cy1, cx0:cx1]
    gx = np.abs(np.diff(lum, axis=1)).mean() * 255
    gy = np.abs(np.diff(lum, axis=0)).mean() * 255
    cgx = np.abs(np.diff(c, axis=1)).mean() * 255
    cgy = np.abs(np.diff(c, axis=0)).mean() * 255
    return {
        "mean_luma": round(float(lum.mean() * 255), 1),
        "central_mean_luma": round(float(c.mean() * 255), 1),
        "central_std_luma": round(float(c.std() * 255), 1),
        "edge_density_full": round(float((gx + gy) / 2), 2),
        "edge_density_central": round(float((cgx + cgy) / 2), 2),
    }


def main():
    errors = []
    warnings = []
    files = []
    by_ext = Counter()
    by_cat = defaultdict(list)
    total_bytes = 0
    for p in sorted(ROOT.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(ROOT).as_posix()
        if rel.startswith("Documentation/") and p.name in ("ASSET_MANIFEST.json", "VALIDATION_REPORT.md"):
            continue
        ext = p.suffix.lower().lstrip(".")
        by_ext[ext] += 1
        size = p.stat().st_size
        total_bytes += size
        entry = {"path": rel, "format": ext, "bytes": size}
        if ext in ("png", "jpg", "jpeg", "webp"):
            entry.update(img_info(p))
        elif ext == "svg":
            w, h = svg_dims(p)
            entry.update({"width": w, "height": h})
            txt = p.read_text(encoding="utf-8", errors="ignore")
            if not txt.lstrip().startswith("<svg") or "</svg>" not in txt:
                errors.append(f"SVG invalide: {rel}")
        elif ext == "json":
            try:
                json.loads(p.read_text(encoding="utf-8"))
            except Exception as e:
                errors.append(f"JSON invalide: {rel} ({e})")
        files.append(entry)
        cat = rel.split("/")[0]
        by_cat[cat].append(entry)

    # required dirs
    for d in REQUIRED_DIRS:
        if not (ROOT / d).is_dir():
            errors.append(f"Dossier manquant: {d}")

    def count_png(rel, pattern="*.png"):
        return len(list((ROOT / rel).glob(pattern)))

    expected = {
        "Orbs/Glass": 5, "Orbs/Chrome": 5, "Orbs/Jelly": 5, "Orbs/Energy": 5,
        "Cosmetics/Skins/Balls": 20, "Cosmetics/Trails": 10, "Cosmetics/ParticleEffects": 10, "Cosmetics/HitRings": 10,
        "Rewards/Icons": 12, "Rewards/ProgressionBadges": 6, "Icons": 20,
        "VFX/Rings": 5, "VFX/Halos": 5, "VFX/EnergyOutlines": 5, "VFX/Activation": 5, "VFX/Impact": 5, "VFX/Static": 12,
        "SpriteSheets": 12, "Backgrounds": 6,
    }
    for rel, n in expected.items():
        got = count_png(rel)
        if got != n:
            errors.append(f"{rel}: {got} PNG au lieu de {n}")
    if count_png("Particles", "particle_*.png") != 12:
        errors.append("Particles: 12 sprites attendus")
    if len(list((ROOT / "Cosmetics/Themes").glob("theme_*"))) != 4:
        errors.append("Cosmetics/Themes: 4 thèmes attendus")

    # dimensions
    dim_checks = [
        ("Orbs/Glass", (1024, 1024)), ("Orbs/Chrome", (1024, 1024)), ("Orbs/Jelly", (1024, 1024)), ("Orbs/Energy", (1024, 1024)),
        ("Cosmetics/Skins/Balls", (512, 512)), ("Cosmetics/Trails", (1024, 512)), ("Cosmetics/ParticleEffects", (512, 512)),
        ("Cosmetics/HitRings", (512, 512)), ("Rewards/Icons", (512, 512)), ("Rewards/ProgressionBadges", (512, 512)),
        ("Icons", (512, 512)), ("Particles", (256, 256)), ("VFX/Rings", (768, 768)), ("VFX/Halos", (768, 768)),
        ("VFX/EnergyOutlines", (768, 768)), ("VFX/Activation", (768, 768)), ("VFX/Impact", (768, 768)), ("VFX/Static", (1024, 1024)),
        ("SpriteSheets", (2048, 1024)), ("Backgrounds", (1920, 1080)),
    ]
    for rel, (w, h) in dim_checks:
        for p in sorted((ROOT / rel).glob("*.png")):
            if rel == "Particles" and p.name == "particles_sheet.png":
                continue
            im = Image.open(p)
            if (im.width, im.height) != (w, h):
                errors.append(f"Dimension {p.relative_to(ROOT)}: {im.width}x{im.height} != {w}x{h}")

    # alpha checks
    for rel in ISOLATED_DIRS:
        for p in sorted((ROOT / rel).glob("*.png")):
            im = Image.open(p)
            if im.mode != "RGBA":
                errors.append(f"Pas RGBA: {p.relative_to(ROOT)}")
                continue
            a = np.asarray(im.getchannel("A"))
            if a.min() >= 250:
                errors.append(f"Pas de transparence: {p.relative_to(ROOT)}")
            if a.max() < 10:
                errors.append(f"Image vide: {p.relative_to(ROOT)}")

    # backgrounds metrics
    bg_stats = {}
    for p in sorted((ROOT / "Backgrounds").glob("*.png")):
        m = bg_metrics(p)
        bg_stats[p.stem] = m
        if m["central_std_luma"] > 62:
            warnings.append(f"{p.stem}: zone centrale chargée (std {m['central_std_luma']})")
        if m["edge_density_central"] > 22:
            warnings.append(f"{p.stem}: arêtes centrales élevées ({m['edge_density_central']})")

    # spritesheets metadata
    for p in sorted((ROOT / "SpriteSheets").glob("anim_*.json")):
        meta = json.loads(p.read_text(encoding="utf-8"))
        if meta.get("frame_count") != 8 or len(meta.get("frames", [])) != 8:
            errors.append(f"{p.name}: 8 frames attendues")
        if not (ROOT / "SpriteSheets" / meta["file"]).exists():
            errors.append(f"{p.name}: spritesheet manquant")
        if not (ROOT / "SpriteSheets" / meta["gif_preview"]).exists():
            errors.append(f"{p.name}: gif manquant")

    # themes
    for td in sorted((ROOT / "Cosmetics/Themes").glob("theme_*")):
        need = ["background.png", "skin.png", "trail.png", "hit_ring.png", "particles.png", "button.png", "card.png", "bar.png", "badge.png", "score_plate.png", "theme.json", "theme_preview.jpg"]
        for n in need:
            if not (td / n).exists():
                errors.append(f"{td.name}: {n} manquant")

    # previews
    previews = sorted(p.name for p in PREVIEWS.glob("*.jpg"))
    if len(previews) < 20:
        warnings.append(f"Seulement {len(previews)} aperçus")

    # manifest
    manifest = {
        "pack": "PULSE — Premium Rhythm Game Asset Pack",
        "version": "1.0",
        "generated": str(date.today()),
        "root": "PULSE_ASSETS",
        "summary": {
            "total_files": len(files),
            "total_size_bytes": total_bytes,
            "total_size_mb": round(total_bytes / (1024 * 1024), 2),
            "by_format": dict(sorted(by_ext.items())),
            "previews": previews,
            "backgrounds_metrics": bg_stats,
        },
        "collections": {
            "orbs": {"count": 20, "collections": {"Glass": 5, "Chrome": 5, "Jelly": 5, "Energy": 5}, "resolution": [1024, 1024]},
            "materials": {"count": 6, "swatches": 6, "balls_resolution": [768, 768], "swatch_resolution": [512, 512]},
            "cosmetic_skins": {"count": 20, "resolution": [512, 512]},
            "trails": {"count": 10, "resolution": [1024, 512]},
            "particle_effects": {"count": 10, "resolution": [512, 512]},
            "hit_rings": {"count": 10, "resolution": [512, 512]},
            "themes": {"count": 4, "folders": [p.name for p in sorted((ROOT / "Cosmetics/Themes").glob("theme_*"))]},
            "backgrounds": {"count": 6, "resolution": [1920, 1080], "formats": ["png", "webp"]},
            "ui": {"png": len(list((ROOT / "UI").rglob("*.png"))), "svg": len(list((ROOT / "UI").rglob("*.svg")))},
            "icons": {"count": 20, "resolution": [512, 512]},
            "rewards": {"icons": 12, "progression_badges": 6, "resolution": [512, 512]},
            "particles": {"sprites": 12, "resolution": [256, 256], "sheet": [1024, 768]},
            "vfx": {"rings": 5, "halos": 5, "energy_outlines": 5, "activation": 5, "impact": 5, "static": 12},
            "spritesheets": {"animations": 12, "frames": 8, "grid": [4, 2], "cell": [512, 512], "sheet": [2048, 1024]},
            "branding": {"logos": ["mark", "wordmark", "primary", "ink", "on_dark", "on_light"], "app_icons": 3, "palette": True, "key_art": True, "brand_board": True},
        },
        "files": files,
    }
    write_json(DOC / "ASSET_MANIFEST.json", manifest)

    # report
    lines = []
    lines.append("# PULSE — Validation Report\n")
    lines.append(f"Generated: {date.today()}  •  Root: `PULSE_ASSETS/`\n")
    lines.append("## Summary\n")
    lines.append(f"- **Total files:** {len(files)}")
    lines.append(f"- **Total size:** {total_bytes / (1024 * 1024):.2f} MB")
    lines.append("- **By format:** " + ", ".join(f"{k.upper()} {v}" for k, v in sorted(by_ext.items())))
    lines.append(f"- **Previews:** {len(previews)} JPG in `Documentation/Previews/`")
    lines.append(f"- **Errors:** {len(errors)}  •  **Warnings:** {len(warnings)}\n")
    lines.append("## Collection checks\n")
    lines.append("| Collection | Expected | Found | Status |")
    lines.append("|---|---:|---:|---|")
    for rel, n in expected.items():
        got = count_png(rel)
        lines.append(f"| `{rel}` | {n} | {got} | {'PASS' if got == n else 'FAIL'} |")
    lines.append(f"| `Particles` sprites | 12 | {count_png('Particles', 'particle_*.png')} | {'PASS' if count_png('Particles', 'particle_*.png') == 12 else 'FAIL'} |")
    lines.append(f"| `Cosmetics/Themes` | 4 | {len(list((ROOT / 'Cosmetics/Themes').glob('theme_*')))} | {'PASS' if len(list((ROOT / 'Cosmetics/Themes').glob('theme_*'))) == 4 else 'FAIL'} |")
    lines.append(f"| `UI` PNG components | 76 | {len(list((ROOT / 'UI').rglob('*.png')))} | {'PASS' if len(list((ROOT / 'UI').rglob('*.png'))) == 76 else 'FAIL'} |")
    lines.append("\n## Backgrounds — central readability metrics\n")
    lines.append("| Background | Mean luma | Central mean | Central std | Edge density (full) | Edge density (central) |")
    lines.append("|---|---:|---:|---:|---:|---:|")
    for k, m in bg_stats.items():
        lines.append(f"| `{k}` | {m['mean_luma']} | {m['central_mean_luma']} | {m['central_std_luma']} | {m['edge_density_full']} | {m['edge_density_central']} |")
    lines.append("\n## Previews\n")
    for p in previews:
        lines.append(f"- `Documentation/Previews/{p}`")
    lines.append("\n## Errors\n")
    if errors:
        for e in errors:
            lines.append(f"- {e}")
    else:
        lines.append("Aucune erreur bloquante.")
    lines.append("\n## Warnings\n")
    if warnings:
        for w in warnings:
            lines.append(f"- {w}")
    else:
        lines.append("Aucun avertissement.")
    (DOC / "VALIDATION_REPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"files={len(files)} size={total_bytes / (1024 * 1024):.2f}MB errors={len(errors)} warnings={len(warnings)}")
    for e in errors:
        print("ERROR:", e)
    for w in warnings:
        print("WARN:", w)
    for k, m in bg_stats.items():
        print("BG", k, m)


if __name__ == "__main__":
    main()
