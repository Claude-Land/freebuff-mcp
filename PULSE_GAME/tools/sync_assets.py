#!/usr/bin/env python3
"""Copy the curated PULSE_ASSETS subset used by the game into public/assets/pulse.

Idempotent: run from the repository root or from PULSE_GAME:
    .venv/bin/python PULSE_GAME/tools/sync_assets.py
"""
from __future__ import annotations

import shutil
from pathlib import Path

HERE = Path(__file__).resolve()
GAME = HERE.parents[1]
ROOT = GAME.parent
SRC = ROOT / "PULSE_ASSETS"
DST = GAME / "public" / "assets" / "pulse"

RULES: list[tuple[str, str, bool]] = [
    # (source glob relative to PULSE_ASSETS, destination relative to DST, recursive)
    ("Backgrounds/*.webp", "Backgrounds", False),
    ("Orbs/*/*.png", "Orbs", False),
    ("Materials/swatch_*.png", "Materials", False),
    ("Materials/material_*.png", "Materials", False),
    ("Cosmetics/Skins/Balls/*.png", "Cosmetics/Skins/Balls", False),
    ("Cosmetics/Trails/*.png", "Cosmetics/Trails", False),
    ("Cosmetics/HitRings/*.png", "Cosmetics/HitRings", False),
    ("Cosmetics/ParticleEffects/*.png", "Cosmetics/ParticleEffects", False),
    ("Cosmetics/Themes/theme_*/theme.json", "Cosmetics", True),
    ("Particles/*.png", "Particles", False),
    ("VFX/Static/*.png", "VFX/Static", False),
    ("SpriteSheets/anim_05_hit_ring_expand.*", "SpriteSheets", False),
    ("SpriteSheets/anim_06_hit_burst_perfect.*", "SpriteSheets", False),
    ("SpriteSheets/anim_07_combo_flame_loop.*", "SpriteSheets", False),
    ("SpriteSheets/anim_09_shockwave_ring.*", "SpriteSheets", False),
    ("SpriteSheets/anim_10_crystal_shatter.*", "SpriteSheets", False),
    ("UI/**/*.png", "UI", True),
    ("Icons/*.png", "Icons", False),
    ("Rewards/Icons/*.png", "Rewards/Icons", False),
    ("Rewards/ProgressionBadges/*.png", "Rewards/ProgressionBadges", False),
    ("Branding/Logo/*.png", "Branding/Logo", False),
    ("Branding/AppIcon/*.png", "Branding/AppIcon", False),
    ("Branding/Palette/palette.json", "Branding/Palette", False),
    ("Branding/KeyArt/key_art_1920x1080.jpg", "Branding/KeyArt", False),
    ("Branding/KeyArt/key_art_1920x1080.webp", "Branding/KeyArt", False),
    ("Documentation/Fonts/*.ttf", "Fonts", False),
    ("Documentation/Fonts/OFL_NOTICE.md", "Fonts", False),
    ("Documentation/CREDITS_AND_LICENSES.md", "Licenses", False),
]


def main() -> None:
    if not SRC.is_dir():
        raise SystemExit(f"PULSE_ASSETS not found: {SRC}")
    if DST.exists():
        shutil.rmtree(DST)
    DST.mkdir(parents=True)
    copied = 0
    total = 0
    for pattern, dest, recursive in RULES:
        files = sorted(SRC.glob(pattern))
        if not files:
            print(f"  [warn] no match: {pattern}")
            continue
        for f in files:
            if not f.is_file():
                continue
            if recursive:
                rel = f.relative_to(SRC / pattern.split("/")[0])
                target = DST / dest / rel
            else:
                target = DST / dest / f.name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, target)
            copied += 1
            total += f.stat().st_size
    print(f"synced {copied} files ({total / 1e6:.1f} MB) -> {DST.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
