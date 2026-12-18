# PULSE — Checklist qualité

Validation automatique : `Documentation/Source/validate_pack.py` → **0 erreur, 0 avertissement**.
Rapport complet : [`VALIDATION_REPORT.md`](VALIDATION_REPORT.md) • Catalogue : [`ASSET_MANIFEST.json`](ASSET_MANIFEST.json).

## 1. Structure et livrables

| Point | Attendu | Résultat |
|---|---|---|
| Arborescence imposée | `Branding`, `Orbs/{Glass,Chrome,Jelly,Energy}`, `Materials`, `Particles`, `VFX`, `Backgrounds`, `UI`, `Icons`, `Rewards`, `Cosmetics`, `SpriteSheets`, `Documentation` | PASS |
| Orbes principaux | 20 (5 par collection) | 20 — PASS |
| Matériaux | 6 familles (Glass, Chrome, Jelly, Holographic, Energy, Liquid) | 6 billes + 6 swatches — PASS |
| Skins cosmétiques | 20 | 20 — PASS |
| Traînées | 10 | 10 — PASS |
| Effets de particules cosmétiques | 10 | 10 — PASS |
| Anneaux de réception | 10 | 10 — PASS |
| Icônes de récompenses | 12 | 12 — PASS |
| Badges de progression | 6 | 6 — PASS |
| Thèmes complets | 4 | 4 — PASS |
| Fonds | 6 × 1920 × 1080 | 6 PNG + 6 WebP — PASS |
| Icônes UI | 20 | 20 — PASS |
| Composants UI | Boutons, cartes, barres, score, combo, navigation, difficulté, profil, badges | 76 PNG + 76 SVG — PASS |
| Particules brutes | 12 sprites + sheet + JSON | 12 + sheet + JSON — PASS |
| VFX | 5 anneaux, 5 halos, 5 contours, 5 activations, 5 impacts, 12 statiques | 37 — PASS |
| Spritesheets | 12 animations × 8 frames + JSON + GIF | 12 + 12 JSON + 12 GIF — PASS |
| Branding | Logos, app icons, palette, key art, brand board | PASS |
| Aperçus | Un aperçu par collection, sans remplacer les assets | 26 JPG — PASS |
| Skill de génération | Marche à suivre + générateur autonome | `SKILL_TEXTURE_GENERATION.md` + `Source/pulse_texture_studio.py` — PASS |

## 2. Spécifications techniques

| Point | Attendu | Résultat |
|---|---|---|
| Orbes | 512–1024 px, PNG transparent | 1024 × 1024 RGBA — PASS |
| Skins | 512 px, PNG transparent | 512 × 512 RGBA — PASS |
| Icônes / récompenses / badges | 256–512 px, PNG + SVG | 512 × 512 RGBA + SVG — PASS |
| Effets | 512–1024 px, PNG transparent | 512 / 768 / 1024 RGBA + SVG — PASS |
| Fonds | 1920 × 1080, WebP | PNG + WebP 1920 × 1080 — PASS |
| Spritesheets | PNG + métadonnées | 2048 × 1024, grille 4 × 2, 512 px/cellule, JSON — PASS |
| SVG | Sources vectorielles valides | Tous les SVG contiennent `<svg>` … `</svg>` — PASS |
| JSON | Métadonnées valides | Tous les JSON parsés sans erreur — PASS |
| Transparence | PNG isolés avec alpha réel | Tous les PNG isolés ont un canal alpha non trivial — PASS |
| Poids | Optimisé mobile | ~107 Mo pour 621 fichiers ; WebP pour les fonds ; PNG optimisés — PASS |

## 3. Lisibilité des fonds (zone centrale 50 % × 50 %)

| Fond | Luma moyenne | Luma centrale | Écart-type central | Arêtes centrales |
|---|---:|---:|---:|---:|
| `bg_01_liquid_dreams` | 84,3 | 53,0 | 22,5 | 1,13 |
| `bg_02_neon_galaxy` | 44,6 | 37,8 | 25,5 | 2,02 |
| `bg_03_crystal_world` | 77,9 | 63,6 | 30,8 | 1,61 |
| `bg_04_digital_ocean` | 69,2 | 102,5 | 37,1 | 1,97 |
| `bg_05_candy_universe` | 77,7 | 66,2 | 22,7 | 0,59 |
| `bg_06_cyber_space` | 34,9 | 43,7 | 9,4 | 2,21 |

Seuils de contrôle : écart-type central < 62, densité d'arêtes centrale < 22 → **tous les fonds PASS**.

## 4. Direction artistique

- [x] Formes arrondies et organiques, boules 3D stylisées.
- [x] Surfaces glossy, chromées, translucides, irisées.
- [x] Dégradés riches, reflets lumineux, effets de profondeur.
- [x] Particules et éléments énergétiques.
- [x] Palette violet électrique / cyan / rose fluorescent / corail / jaune / blanc nacré / noir profond.
- [x] 6 matériaux distincts et reconnaissables.
- [x] Aucun pixel art, aucun flat design simpliste, aucun cercle nu.
- [x] Aucune illustration IA générique : génération 100 % procédurale.
- [x] Néon maîtrisé, lisibilité prioritaire.

## 5. Cohérence et réutilisation

- [x] Chaque orbe, skin, traînée, anneau, particule, VFX, icône, récompense et composant UI est un fichier indépendant.
- [x] Les aperçus sont séparés dans `Documentation/Previews/` et ne remplacent pas les fichiers individuels.
- [x] Les 4 thèmes réutilisent les composants UI et les palettes signatures.
- [x] Les spritesheets ont des frames cohérentes (même cadrage, même pivot, même durée par frame).
- [x] Les SVG sont autonomes (texte vectorisé en chemins, aucune police externe requise).
- [x] Les noms de fichiers sont explicites et triables (`snake_case`, index sur 2 chiffres).

## 6. Contrôles visuels effectués

Aperçus inspectés : `orbs_overview`, `orbs_glass`, `materials_swatches`, `icons_overview`, `rewards_overview`, `badges_overview`, `backgrounds_overview`, `ui_overview`, `ui_hud_mockup`, `cosmetics_trails`, `cosmetics_particle_effects`, `cosmetics_hit_rings`, `cosmetics_themes`, `particles_overview`, `vfx_rings_halos`, `vfx_outlines_activation`, `vfx_impact`, `vfx_static`, `spritesheets_overview`, `brand_board`, `key_art_1920x1080`.

Corrections appliquées après inspection :
- fonds Liquid Dreams / Crystal World / Candy Universe : coordonnées des éléments décoratifs corrigées, éléments visibles et centrés sur les bords ;
- Cyber Space : portails reconstruits en SVG (rectangles arrondis à contour dégradé, brackets, diamants) au lieu d'ellipses ;
- UI : chiffres de score et de combo corrigés (dégradés appliqués), jugements et popup de score nets et contrastés ;
- key art : orbes repositionnés pour dégager la typographie ;
- brand board : mise en page corrigée (chevauchements supprimés) ;
- spritesheets : échelles et amplitudes augmentées pour des frames plus lisibles.

## 7. Limites connues

- Les orbes et skins sont des PNG rendus (pas de fichiers 3D sources) ; les scripts de génération sont fournis dans `Documentation/Source/` pour reproduire ou ajuster.
- Les GIF sont des aperçus 256 px ; utiliser les spritesheets PNG + JSON pour l'intégration en jeu.
- Les aperçus JPG sont destinés à la présentation et à la documentation, pas à l'import en jeu.
