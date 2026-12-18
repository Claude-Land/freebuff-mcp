# PULSE — Générateurs (source)

Copie des scripts Python ayant produit le pack. Ils sont fournis pour référence, reproduction et ajustements.

| Script | Rôle |
|---|---|
| `common.py` | helpers couleurs, bruit, polices, SVG → PNG, sauvegardes |
| `orb_engine.py`, `orb_defs.py`, `gen_orbs.py` | moteur 6 matériaux, 20 orbes, 6 billes matériaux, 20 skins, aperçus |
| `gen_materials.py` | swatches 512, `materials.json`, aperçus |
| `preview_utils.py` | fonds d'aperçu, cartes glass, en-têtes, grilles |
| `svg_helpers.py` | texte vectorisé, dégradés, filtres, étoiles, sparkles |
| `gen_branding.py`, `gen_brand_board.py` | logos, app icons, palette, key art, brand board |
| `gen_backgrounds.py` | 6 fonds 1920 × 1080 PNG + WebP |
| `gen_icons.py` | 20 icônes, 12 récompenses, 6 badges |
| `gen_ui.py`, `gen_ui_preview.py`, `gen_hud_mockup.py` | kit UI 76 composants, aperçus, maquette HUD |
| `gen_cosmetics.py` | 10 traînées, 10 effets de particules, 10 anneaux, 4 thèmes |
| `gen_particles.py` | 12 sprites de particules, sheet, JSON, aperçu |
| `gen_vfx.py` | 37 VFX + aperçus |
| `gen_spritesheets.py` | 12 spritesheets animés, JSON, GIF, aperçu |
| `validate_pack.py` | validation, manifest, rapport |
| `pulse_texture_studio.py` | générateur autonome de nouvelles textures (orbes, tiles, traînées, anneaux, particules, aperçu, manifest) |

Les scripts du pipeline supposent l'arborescence du projet (`tools/pulse/`, `.tools/fonts/`, `.venv/`) et écrivent dans `PULSE_ASSETS/`. Exception : `pulse_texture_studio.py` est autonome (il lit `--out` et ne dépend que de `pillow` et `numpy`, `resvg-py` en option).
