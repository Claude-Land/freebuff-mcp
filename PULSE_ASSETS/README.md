# PULSE — Premium Rhythm Game Asset Pack

Pack graphique complet pour un jeu mobile de rythme en paysage (style osu! / Magic Tiles).
Direction artistique glossy, organique et premium : boules 3D stylisées, verre, chrome, jelly, holographique, énergie et liquide.

**Version 1.0 • 17 décembre 2026 • 100 % procédural (Python / SVG / NumPy / Pillow / resvg) — aucune image IA générique.**

## Démarrage rapide

| Besoin | Dossier |
|---|---|
| Orbes principaux (20) | `Orbs/{Glass,Chrome,Jelly,Energy}/` |
| Matériaux (6 billes + 6 swatches) | `Materials/` |
| Skins cosmétiques (20) | `Cosmetics/Skins/Balls/` |
| Traînées (10), effets de particules (10), anneaux (10) | `Cosmetics/{Trails,ParticleEffects,HitRings}/` |
| 4 thèmes complets | `Cosmetics/Themes/` |
| Fonds 1920 × 1080 (6) | `Backgrounds/` |
| Interface (76 composants PNG + SVG) | `UI/` |
| Icônes (20), récompenses (12), badges (6) | `Icons/`, `Rewards/` |
| Particules brutes (12 sprites + sheet) | `Particles/` |
| VFX (37 effets) | `VFX/` |
| Spritesheets animés (12 × 8 frames) | `SpriteSheets/` |
| Branding (logos, app icons, palette, key art) | `Branding/` |
| Documentation, manifest, aperçus | `Documentation/` |

## Aperçus

Tous les aperçus sont dans [`Documentation/Previews/`](Documentation/Previews/) :

- `brand_board.jpg`, `brand_palette.jpg`
- `orbs_overview.jpg`, `orbs_glass.jpg`, `orbs_chrome.jpg`, `orbs_jelly.jpg`, `orbs_energy.jpg`
- `materials_overview.jpg`, `materials_swatches.jpg`, `cosmetics_skins.jpg`
- `cosmetics_trails.jpg`, `cosmetics_particle_effects.jpg`, `cosmetics_hit_rings.jpg`, `cosmetics_themes.jpg`
- `backgrounds_overview.jpg`
- `ui_overview.jpg`, `ui_hud_mockup.jpg`
- `icons_overview.jpg`, `rewards_overview.jpg`, `badges_overview.jpg`
- `particles_overview.jpg`
- `vfx_rings_halos.jpg`, `vfx_outlines_activation.jpg`, `vfx_impact.jpg`, `vfx_static.jpg`
- `spritesheets_overview.jpg`

## Documentation

- [`Documentation/README.md`](Documentation/README.md) — guide complet du pack, arborescence, nommage, formats.
- [`Documentation/ART_DIRECTION.md`](Documentation/ART_DIRECTION.md) — direction artistique, palette, matériaux, lumière, typographie.
- [`Documentation/INTEGRATION_UNITY_GODOT.md`](Documentation/INTEGRATION_UNITY_GODOT.md) — import, découpe des spritesheets, UI, VFX, thèmes.
- [`Documentation/QUALITY_CHECKLIST.md`](Documentation/QUALITY_CHECKLIST.md) — checklist qualité et résultats de validation.
- [`Documentation/VALIDATION_REPORT.md`](Documentation/VALIDATION_REPORT.md) — rapport de validation automatique (0 erreur).
- [`Documentation/ASSET_MANIFEST.json`](Documentation/ASSET_MANIFEST.json) — catalogue JSON exhaustif (dimensions, formats, tailles, métriques).
- [`Documentation/SKILL_TEXTURE_GENERATION.md`](Documentation/SKILL_TEXTURE_GENERATION.md) — skill réutilisable : marche à suivre pour générer de nouvelles textures et assets.
- [`Documentation/CREDITS_AND_LICENSES.md`](Documentation/CREDITS_AND_LICENSES.md) — polices OFL et crédits.
- `Documentation/Fonts/` — polices variables utilisées (Sora, Outfit, Unbounded, Manrope).
- `Documentation/Source/` — scripts Python de génération pour reproduire ou ajuster les assets, dont `pulse_texture_studio.py` (générateur autonome de nouvelles textures).

## Chiffres clés

- **621 fichiers** (hors manifest/rapport), **~107 Mo**.
- **20 orbes** 1024 px, **20 skins** 512 px, **6 matériaux**.
- **6 fonds** 1920 × 1080 (PNG + WebP), zone centrale lisible.
- **76 composants UI** (PNG transparent + source SVG), **20 icônes**, **12 récompenses**, **6 badges**.
- **10 traînées**, **10 effets de particules**, **10 anneaux**, **4 thèmes complets**.
- **12 sprites de particules**, **37 VFX**, **12 spritesheets animés** (8 frames, 4 × 2, 512 px/cellule).
- **26 aperçus JPG** haute définition.

## Licence d'utilisation

Assets conçus pour PULSE. Les polices embarquées sont sous SIL Open Font License 1.1 (voir `Documentation/CREDITS_AND_LICENSES.md`).
