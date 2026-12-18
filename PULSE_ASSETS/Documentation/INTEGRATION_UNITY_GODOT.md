# PULSE — Intégration Unity & Godot

Ce guide donne les réglages recommandés pour importer les assets dans un projet mobile paysage (1920 × 1080 de référence, safe area 16:9).

## 1. Réglages d'import généraux

### Unity
- **Texture Type** : `Sprite (2D and UI)` pour orbes, UI, VFX, particules, récompenses, icônes ; `Default` pour les fonds.
- **sRGB** : activé pour tous les assets colorés.
- **Alpha Is Transparency** : activé pour les PNG transparents.
- **Generate Mip Maps** : désactivé pour l'UI et les sprites 2D ; activé pour les fonds 1920 × 1080.
- **Filter Mode** : `Bilinear` ; **Compression** : `High Quality` ou `ASTC 6x6` (mobile), `Max Size` 1024 pour les orbes, 512 pour les skins/icônes/VFX, 2048 pour les spritesheets.
- **Pivot** : `Center` par défaut ; pour les traînées, pivot au niveau de la tête (à droite) si vous les accrochez à un orbe.
- **Packing Tag** : `pulse_ui`, `pulse_orbs`, `pulse_vfx` pour regrouper les atlas.

### Godot 4
- **Import** : PNG en `Texture2D` (Compress `Lossless` pour l'UI, `VRAM Compressed` pour les orbes/fonds sur mobile).
- **Mipmaps** : activés pour les fonds, désactivés pour l'UI.
- **Filter** : `Linear` ; **Repeat** : `Disabled`.
- **SpriteFrames** : importer le PNG 2048 × 1024, créer une animation de 8 frames (grille 4 × 2, 512 × 512) ou générer les `AtlasTexture` depuis le JSON.
- **Fonds** : utiliser les `.webp` pour réduire le poids, garder les `.png` comme master.

## 2. Orbes et skins

- Les orbes principaux sont en 1024 × 1024 ; les afficher entre 96 px et 320 px à l'écran.
- Pour un rendu net à petite taille, conserver le halo et le reflet principal ; éviter de réduire sous 72 px sans version dédiée.
- Les 20 skins 512 × 512 sont interchangeables avec les orbes : même cadrage centré, même marge de sécurité (~6 %).
- Ajouter une ombre douce ou un halo (VFX `Halos`) derrière l'orbe pour le détacher du fond.
- Pour la pulsation : `scale = 1 + 0.06 * sin(t * 2π * bpm / 60)` ; pour un impact : scale 1.0 → 1.18 → 1.0 en 180 ms.

## 3. Traînées, anneaux et particules

- **Traînées** (`Cosmetics/Trails/`, 1024 × 512) : la tête lumineuse est à droite (x ≈ 930/1024). Ancrer la traînée derrière l'orbe, faire défiler l'UV ou activer un `TrailRenderer` avec la texture en mode `Tile`/`Stretch`.
- **Anneaux de réception** (`Cosmetics/HitRings/`, 512 × 512) : centrer sur la cible, faire grandir de 0.85 à 1.15 puis fade sur 180–250 ms. Les anneaux ont un centre transparent.
- **Effets de particules** (`Cosmetics/ParticleEffects/`, 512 × 512) : à utiliser comme burst one-shot ou comme émetteur de particules (texture unique découpée en sous-sprites).
- **Particules brutes** (`Particles/`, 12 sprites 256 × 256) : à assigner à un `ParticleSystem` (Unity) ou `GPUParticles2D` (Godot). `particles.json` donne les rectangles de la sheet 4 × 3.

## 4. VFX

| Dossier | Taille | Usage |
|---|---|---|
| `VFX/Rings/` | 768 | onde de choc / anneau d'activation autour d'un orbe |
| `VFX/Halos/` | 768 | halo additif derrière un orbe ou un bouton |
| `VFX/EnergyOutlines/` | 768 | contour énergétique (plasma, hex, étoile, flamme, holo) |
| `VFX/Activation/` | 768 | flash, pop d'anneaux, surcharge, bloom d'étoile, ripple liquide |
| `VFX/Impact/` | 768 | shockwave, sparks, fissure cristalline, splash, combo pop |
| `VFX/Static/` | 1024 | 12 effets indépendants (explosion, ondes, traînée, flare, cristal, liquide, pulsation, combo, perfect hit, transition, distorsion) |

Conseils :
- Mode de fusion **Additive** pour halos, rings, activation, impact et la plupart des VFX ; **Alpha** pour les effets liquides/cristallins qui ont des zones opaques.
- Durée typique : 0,25–0,5 s pour un impact, 0,6–1,0 s pour une explosion ou une transition.
- Éviter de superposer plus de 3 VFX additifs plein écran pour préserver la lisibilité et les performances mobiles.

## 5. Spritesheets animés

Chaque animation dispose de :
- `SpriteSheets/anim_XX_*.png` : 2048 × 1024, grille 4 × 2, 8 frames de 512 × 512 ;
- `SpriteSheets/anim_XX_*.json` : `fps`, `loop`, `pivot`, `frames[]` (`x`, `y`, `w`, `h`, `duration_ms`) ;
- `SpriteSheets/gifs/anim_XX_*.gif` : aperçu 256 px (ne pas utiliser en jeu) ;
- `SpriteSheets/spritesheets.json` : index complet.

### Unity (Sprite Sheet)
1. Importer le PNG, `Sprite Mode = Multiple`, `Pixels Per Unit = 100`.
2. `Slice → Grid By Cell Size` : 512 × 512, 4 colonnes × 2 lignes (ou `Slice` depuis les rects du JSON).
3. Créer une `AnimationClip` avec les 8 sprites, `Sample Rate = fps` du JSON, `Loop Time` = `loop`.
4. Pour les one-shots, détruire ou désactiver le GameObject à la fin de l'AnimationClip.

### Godot 4 (SpriteFrames)
1. Créer un `SpriteFrames`, ajouter une animation, `Add Frames from Sprite Sheet`.
2. Sélectionner le PNG, grille 4 × 2, 8 frames, 512 × 512.
3. Régler `Speed = fps`, `Loop = loop` ; pour un one-shot, connecter `animation_finished` pour libérer l'effet.

## 6. UI

- Résolution de référence : **1920 × 1080** ; utiliser un `CanvasScaler` (Unity) ou `CanvasLayer` + `Control` avec ancres (Godot).
- Les composants sont fournis en PNG transparent + SVG ; les PNG sont prêts à l'emploi, les SVG permettent de recolorer ou d'exporter d'autres tailles.
- **Boutons** : les états `normal`, `pressed`, `disabled` sont des images séparées (pas de 9-slice nécessaire, la forme pilule est complète). Pour un bouton étiré, utiliser le SVG source ou un 9-slice sur les bords arrondis.
- **Barres de progression** : `progress_track.png` (900 × 96) + `progress_fill_*.png` (900 × 64). Utiliser `Image.Type = Filled` (Unity) ou `TextureProgressBar` (Godot) en mode horizontal, ou masquer le fill avec un `Mask`.
- **Score** : `score_plate.png` (720 × 220) ou `score_pill.png` (480 × 140) + `Score/Digits/` (112 × 152 par glyphe) pour un compteur dynamique.
- **Combo** : `combo_plate.png` + `combo_flame.png` + `combo_badge_x2..x5.png`.
- **Jugements** : `judgment_perfect/great/good/miss.png` (700 × 240), à afficher 350–500 ms avec un scale pop 0.8 → 1.08 → 1.0.
- **Navigation** : `top_bar.png` (1920 × 140), `bottom_dock.png` (900 × 160), `tab_active/inactive.png` (260 × 110).
- **Profil** : avatars 512 × 512 + cadres 512 × 512 (superposer cadre sur avatar), `level_ring.png`, `nameplate.png`.
- **Badges de contenu** : `NEW`, `HOT`, `LIMITED`, `SS`, `FC`, `CLEAR` (320 × 128).

## 7. Thèmes

Chaque dossier `Cosmetics/Themes/theme_XX_*/` contient un kit prêt à charger :
- `background.png` 1920 × 1080 ;
- `skin.png`, `trail.png`, `hit_ring.png`, `particles.png` ;
- `button.png`, `card.png`, `bar.png`, `badge.png`, `score_plate.png` ;
- `theme.json` (palette, description, sources) ;
- `theme_preview.jpg` (aperçu).

Pour changer de thème à l'exécution, charger les textures du dossier et remplacer les références dans un `ThemeConfig` (ScriptableObject Unity / Resource Godot).

## 8. Fonds et performance mobile

- Six fonds 1920 × 1080 : `bg_01_liquid_dreams`, `bg_02_neon_galaxy`, `bg_03_crystal_world`, `bg_04_digital_ocean`, `bg_05_candy_universe`, `bg_06_cyber_space`.
- Utiliser les `.webp` en jeu (poids réduit) et les `.png` comme masters.
- Ajouter un voile sombre léger (alpha 0.15–0.35) ou un `Vignette` si le HUD doit rester lisible sur les zones claires.
- Les zones centrales sont calibrées pour rester calmes : voir `VALIDATION_REPORT.md`.
- Éviter les textures > 2048 px sur mobile ; les spritesheets 2048 × 1024 sont déjà à la limite recommandée.

## 9. Organisation recommandée dans le moteur

```
Assets/PULSE/
├── Branding/
├── Orbs/{Glass,Chrome,Jelly,Energy}/
├── Materials/
├── Particles/
├── VFX/{Rings,Halos,EnergyOutlines,Activation,Impact,Static}/
├── Backgrounds/
├── UI/{Buttons,Cards,Progress,Score,Combo,Navigation,Difficulty,Profile,Badges}/
├── Icons/
├── Rewards/
├── Cosmetics/{Skins,Trails,ParticleEffects,HitRings,Themes}/
└── SpriteSheets/
```

Conserver `ASSET_MANIFEST.json` à la racine du projet pour retrouver rapidement un asset par nom, dimensions ou catégorie.
