# PULSE — Guide du pack d'assets

Ce document décrit l'organisation, les formats, les conventions de nommage et l'utilisation des assets.
Tous les fichiers sont individuels et réutilisables ; les aperçus ne remplacent jamais les assets sources.

## 1. Arborescence

```
PULSE_ASSETS/
├── Branding/
│   ├── Logo/            mark, wordmark, primary, ink, on_dark, on_light (SVG + PNG/WebP)
│   ├── AppIcon/         app_icon_512, app_icon_256, app_icon_rounded_512 (SVG + PNG)
│   ├── Palette/         palette.svg/png + palette.json
│   └── KeyArt/          key_art_1920x1080.jpg/.webp + key_art_overlay.svg
├── Orbs/
│   ├── Glass/           5 orbes 1024 × 1024 PNG transparent
│   ├── Chrome/          5 orbes 1024 × 1024 PNG transparent
│   ├── Jelly/           5 orbes 1024 × 1024 PNG transparent
│   └── Energy/          5 orbes 1024 × 1024 PNG transparent
├── Materials/           6 billes 768 px + 6 swatches 512 px + materials.json
├── Particles/           12 sprites 256 px (SVG + PNG) + particles_sheet.png + particles.json
├── VFX/
│   ├── Rings/           5 anneaux lumineux 768 px
│   ├── Halos/           5 halos 768 px
│   ├── EnergyOutlines/  5 contours énergétiques 768 px
│   ├── Activation/      5 effets d'activation 768 px
│   ├── Impact/          5 effets d'impact 768 px
│   └── Static/          12 effets statiques 1024 px
├── Backgrounds/         6 fonds 1920 × 1080 (PNG + WebP)
├── UI/
│   ├── Buttons/         primary normal/pressed/disabled, secondary, accent, dark, ghost, pill, icon circle, close
│   ├── Cards/           song, reward, profile, leaderboard row, album placeholder, glass panel
│   ├── Progress/        track, fills violet/cyan/sunset/rainbow, segmented, ring
│   ├── Score/           plate, pill, judgments PERFECT/GREAT/GOOD/MISS, popup +1,250, Digits/ (0–9, ×, +, %, ,)
│   ├── Combo/           plate, badges ×2–×5, flame
│   ├── Navigation/      top bar, bottom dock, tab active/inactive
│   ├── Difficulty/      5 pills EASY → MASTER + star full/empty
│   ├── Profile/         3 avatars, 3 frames, level ring, nameplate
│   └── Badges/          NEW, HOT, LIMITED, SS, FC, CLEAR
├── Icons/               20 icônes 512 px (SVG + PNG)
├── Rewards/
│   ├── Icons/           12 icônes de récompense 512 px (SVG + PNG)
│   └── ProgressionBadges/ 6 badges de progression 512 px (SVG + PNG)
├── Cosmetics/
│   ├── Skins/Balls/     20 skins 512 px
│   ├── Trails/          10 traînées 1024 × 512 (SVG + PNG)
│   ├── ParticleEffects/ 10 effets 512 px (SVG + PNG)
│   ├── HitRings/        10 anneaux 512 px (SVG + PNG)
│   └── Themes/          4 thèmes complets (10 assets + theme.json + theme_preview.jpg)
├── SpriteSheets/        12 spritesheets 2048 × 1024 + 12 JSON + gifs/ + spritesheets.json
└── Documentation/
    ├── Previews/        26 aperçus JPG
    ├── Fonts/           polices variables OFL
    ├── Source/          scripts Python de génération
    ├── ASSET_MANIFEST.json
    ├── VALIDATION_REPORT.md
    └── *.md
```

## 2. Formats et conventions

- **PNG transparent** : tous les éléments isolés (orbes, skins, traînées, particules, anneaux, VFX, UI, icônes, récompenses, badges).
- **SVG** : sources vectorielles pour les éléments vectoriels (icônes, récompenses, badges, UI, traînées, effets de particules, anneaux, VFX, particules, branding). Le texte est vectorisé en chemins (aucune dépendance de police à l'ouverture).
- **WebP** : fonds 1920 × 1080 et key art (qualité 92–93), en complément des PNG.
- **Spritesheets** : PNG 2048 × 1024, grille 4 × 2, cellules 512 × 512, 8 frames ; métadonnées JSON par animation + index `spritesheets.json` ; GIF 256 px dans `gifs/` pour prévisualisation.
- **JSON** : `materials.json`, `particles.json`, `spritesheets.json`, `theme.json` par thème, `palette.json`, `ASSET_MANIFEST.json`.
- **Nommage** : `snake_case`, préfixe de collection (`glass_`, `chrome_`, `jelly_`, `energy_`, `skin_`, `trail_`, `particle_fx_`, `hit_ring_`, `vfx_`, `anim_`, `theme_`), numérotation sur 2 chiffres.

## 3. Collections principales

### Orbes (20)
| Collection | Fichiers | Style |
|---|---|---|
| Glass | `glass_01_aurora_prism` → `glass_05_opaline_dream` | verre translucide, réfraction, caustiques, reflets nacrés |
| Chrome | `chrome_01_aurora_prime` → `chrome_05_prism_core` | métal miroir, reflets colorés, gradients irisés |
| Jelly | `jelly_01_strawberry_pop` → `jelly_05_grape_glow` | gélatine douce, translucidité, bulles internes, gloss |
| Energy | `energy_01_nova_violet` → `energy_05_pearl_singularity` | énergie interne, plasma, éclairs, cœur lumineux |

Chaque orbe est rendu en 1024 × 1024 avec transparence, lisible à petite taille (contraste de silhouette, reflet principal marqué).

### Matériaux (6)
`Materials/material_*.png` (bille 768 px) + `Materials/swatch_*.png` (512 px) : Glass, Chrome, Jelly, Holographic, Energy, Liquid. `materials.json` décrit les paramètres et couleurs.

### Cosmétiques
- **20 skins** : `Cosmetics/Skins/Balls/skin_01_holo_dream.png` → `skin_20_energy_aurora.png` (512 px).
- **10 traînées** : `trail_01_aurora_ribbon` → `trail_10_holo_wave` (1024 × 512).
- **10 effets de particules** : `particle_fx_01_sparkle_burst` → `particle_fx_10_galaxy_dust` (512 px).
- **10 anneaux de réception** : `hit_ring_01_neon_ring` → `hit_ring_10_cosmic_ring` (512 px).
- **4 thèmes** : `theme_01_aurora_dream`, `theme_02_neon_galaxy`, `theme_03_crystal_frost`, `theme_04_cyber_pulse`.

Chaque thème contient : `background.png` (1920 × 1080), `skin.png`, `trail.png`, `hit_ring.png`, `particles.png`, `button.png`, `card.png`, `bar.png`, `badge.png`, `score_plate.png`, `theme.json`, `theme_preview.jpg`.

## 4. Fonds (6 × 1920 × 1080)

| Fichier | Ambiance | Zone centrale |
|---|---|---|
| `bg_01_liquid_dreams` | liquide, organique, rubans colorés | lisible, formes repoussées sur les bords |
| `bg_02_neon_galaxy` | espace abstrait, planètes, poussière d'étoiles | profondeur sombre, centre dégagé |
| `bg_03_crystal_world` | structures cristallines, reflets | cristaux sur les bords, centre clair |
| `bg_04_digital_ocean` | vagues lumineuses, dégradés fluides | centre lumineux et fluide |
| `bg_05_candy_universe` | formes arrondies glossy, bonbons | centre pastel dégagé |
| `bg_06_cyber_space` | portails géométriques, grille, profondeur | tunnel central lisible |

Métriques de lisibilité dans `VALIDATION_REPORT.md` (luminance, écart-type central, densité d'arêtes).

## 5. UI (76 composants)

Tous les composants sont fournis en PNG transparent + SVG dans `UI/`. Les composants sont sans texte (sauf jugements, difficultés, tags, badges, chiffres) pour être composés librement. Voir `ui_overview.jpg` et `ui_hud_mockup.jpg`.

## 6. VFX et SpriteSheets

- **VFX** : 37 effets indépendants (anneaux, halos, contours, activation, impact, statiques) en 768 ou 1024 px, PNG + SVG.
- **SpriteSheets** : 12 animations (orbes, anneaux, burst, flamme, explosion, onde de choc, cristal, liquide, portail). Chaque JSON contient `fps`, `loop`, `pivot`, `frames[]` (x, y, w, h, duration_ms).

## 7. Générer de nouvelles textures

Le guide [`SKILL_TEXTURE_GENERATION.md`](SKILL_TEXTURE_GENERATION.md) décrit la marche à suivre complète (skill `pulse-texture-studio`). Le générateur autonome `Source/pulse_texture_studio.py` produit de nouvelles variantes dans le même style :

```bash
.venv/bin/python PULSE_ASSETS/Documentation/Source/pulse_texture_studio.py \
  --out MON_PACK --theme aurora --seed 42 --size 768 --count 6
```

Options : `--palette`, `--only orbs,tiles,trails,rings,particles,preview`, `--tile-size`, `--count`. Sorties : orbes PNG transparents (intérieur opaque, halo extérieur), textures de surface 512 px sans couture, traînées/anneaux/particules SVG + PNG, `preview.jpg`, `manifest.json`.

## 8. Validation

Le script `Source/validate_pack.py` vérifie : dossiers requis, comptages, dimensions, transparence, validité SVG/JSON, métadonnées spritesheets, thèmes, fonds. Résultat : **0 erreur, 0 avertissement** (voir `VALIDATION_REPORT.md`).
