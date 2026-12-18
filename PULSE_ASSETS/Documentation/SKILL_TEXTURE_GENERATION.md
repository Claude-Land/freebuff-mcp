# PULSE — Skill : générer de nouvelles textures et assets

Ce document décrit la marche à suivre complète pour produire de **nouveaux assets** dans la direction artistique PULSE (boules 3D glossy, verre, chrome, jelly, holographique, énergie, liquide) : nouvelles variantes d'orbes, textures de surface, traînées, anneaux, particules, fonds, VFX, UI ou spritesheets.

Le même contenu est enregistré comme skill réutilisable (`pulse-texture-studio`) avec le générateur autonome `pulse_texture_studio.py`.

---

## 1. Principe

1. **Tout est procédural** : Python + NumPy + Pillow + SVG + resvg. Aucune image générée par IA générique.
2. **Fichiers individuels d'abord** : chaque asset est exporté seul (PNG transparent, SVG, WebP), puis on construit les aperçus.
3. **Cohérence avant variété** : palette, lumière (haut-gauche), gloss, ombre douce et halo sont communs à tous les assets.
4. **Lisibilité mobile** : silhouettes nettes, contraste de bord, détails lisibles à 96–128 px.
5. **Validation systématique** : comptages, dimensions, transparence, SVG/JSON valides, zone centrale des fonds.

---

## 2. Environnement

```bash
python -m venv .venv
.venv/bin/pip install pillow numpy scipy resvg-py fonttools
mkdir -p .tools/fonts
# Polices OFL (Google Fonts) à placer dans .tools/fonts/ :
#   Sora.ttf, Outfit.ttf, Unbounded.ttf, Manrope.ttf
```

- `resvg-py` rend les SVG en PNG (texte vectorisé en chemins avec `fontTools`).
- `scipy` n'est utile que pour le pipeline complet des orbes (`orb_engine.py`).
- Le générateur autonome `pulse_texture_studio.py` n'a besoin que de `pillow` et `numpy` (`resvg-py` en option pour les PNG des SVG).

---

## 3. Arborescence de sortie recommandée

```
MON_PACK/
├── Orbs/{Glass,Chrome,Jelly,Energy}/   orbes 1024 px PNG transparent
├── Materials/                          billes 768 px, swatches 512 px, tiles 512 px, materials.json
├── Cosmetics/
│   ├── Skins/Balls/                    skins 512 px
│   ├── Trails/                         traînées 1024 × 512 (SVG + PNG)
│   ├── ParticleEffects/                effets 512 px (SVG + PNG)
│   ├── HitRings/                       anneaux 512 px (SVG + PNG)
│   └── Themes/theme_XX/                10 assets + theme.json + theme_preview.jpg
├── Backgrounds/                        fonds 1920 × 1080 PNG + WebP
├── UI/                                 composants PNG + SVG
├── Icons/                              icônes 512 px SVG + PNG
├── Rewards/                            icônes 512 px + badges 512 px
├── Particles/                          sprites 256 px + sheet + particles.json
├── VFX/                                Rings, Halos, EnergyOutlines, Activation, Impact, Static
├── SpriteSheets/                       anim_XX.png 2048 × 1024 + JSON + gifs/
├── Branding/                           logos, app icons, palette, key art
└── Documentation/
    ├── Previews/                       aperçus JPG par collection
    ├── ASSET_MANIFEST.json
    └── VALIDATION_REPORT.md
```

---

## 4. Marche à suivre — génération rapide de nouvelles textures

### Option A — Générateur autonome (recommandé pour de nouvelles variantes)

```bash
# Tout : orbes + textures de surface + traînées + anneaux + particules + aperçu
.venv/bin/python pulse_texture_studio.py --out MON_PACK --theme aurora --seed 42 --size 768 --count 6

# Seulement certains types
.venv/bin/python pulse_texture_studio.py --out MON_PACK --only orbs,tiles --size 1024 --count 8

# Palette personnalisée (primary, secondary, accent, warm, pearl, deep)
.venv/bin/python pulse_texture_studio.py --out MON_PACK \
  --palette "#7C4DFF,#22D3EE,#FF4FA8,#FFD84D,#FFF6FF,#070614"
```

Thèmes intégrés : `pulse`, `aurora`, `sunset`, `ocean`, `candy`, `galaxy`.

Sorties :
- `Orbs/orb_XX_<material>_<shape>.png` : 6 matériaux (`glass`, `chrome`, `jelly`, `energy`, `holo`, `liquid`), 5 formes (`sphere`, `squish`, `pebble`, `wavy`, `dewdrop`), taille 512–1024 px, alpha transparent, intérieur opaque et halo extérieur.
- `Materials/texture_<material>_tile_512.png` : 6 textures de surface sans couture (bruit périodique FFT + fréquences entières), 512 × 512.
- `Trails/trail_XX.svg + .png` : 1024 × 512.
- `Rings/hit_ring_XX.svg + .png` : 512 × 512.
- `Particles/particle_burst_XX.svg + .png` : 512 × 512.
- `preview.jpg` : planche contact sur fond sombre.
- `manifest.json` : palette, seed, dimensions (taille d'orbe plafonnée à 1024), liste des fichiers réellement écrits (SVG + PNG).

Pour changer le style : modifier les formules dans `render_orb()` (blocs `glass`, `chrome`, `jelly`, `energy`, `holo`, `liquid`) ou `render_tile()`. Pour un nouveau matériau, ajouter une branche et l'ajouter à `MATERIALS`.

### Option B — Pipeline complet PULSE (variantes dans le pack existant)

1. **Ajouter une définition d'orbe** dans `orb_defs.py` :
   ```python
   dict(group="Glass", slug="glass_06_new_name", title="New Name", material="glass",
        shape="pebble", seed=777,
        pal=_p("#6D4DFF", "#2DE2E6", "#FF5FA2", "#FFB547"),
        description="...")
   ```
   Champs : `group` (Glass/Chrome/Jelly/Energy), `slug`, `title`, `material` (glass/chrome/jelly/energy/holo/liquid), `shape` (sphere/squish/tall/dewdrop/mochi/wavy/pebble/cloud/gummy), `seed`, `pal`, `params` optionnels (`pattern`: stripe/dots/waves/meridian), `description`.
2. **Générer** :
   ```bash
   .venv/bin/python tools/pulse/gen_orbs.py core --groups Glass --force
   .venv/bin/python tools/pulse/gen_orbs.py previews
   ```
3. **Nouveau skin** : ajouter dans `COSMETIC_SKINS` de `orb_defs.py`, puis `gen_orbs.py skins --force` et `gen_orbs.py previews`.
4. **Nouveau matériau** : ajouter dans `MATERIAL_BALLS` + branche dans `orb_engine.py`, puis `gen_orbs.py materials --force`, `gen_materials.py`.
5. **Nouvelle texture de surface** : ajouter une fonction dans `gen_materials.py` ou utiliser `render_tile()` de `pulse_texture_studio.py`.

### Option C — SVG (traînées, anneaux, particules, UI, VFX, icônes)

1. Définir les dégradés (`lin_grad`, `rad_grad`), flous (`blur_filter`), ombres (`shadow_filter`) dans les `defs`.
2. Construire le corps en SVG : formes arrondies, glow large + trait principal + cœur blanc, sparkles 4 branches.
3. **Texte** : utiliser `text_group()` de `svg_helpers.py` (vectorise en chemins via fontTools). Ne jamais mettre de `<text>` dépendant d'une police.
4. Sauvegarder avec `save_vector(svg, dossier, stem, w, h)` → écrit `.svg` + `.png` via resvg.
5. **Piège f-string** : dans une f-string, un appel `text_group(..., "url(#{p}_grad)")` garde `#{p}` littéral. Écrire `f"url(#{p}_grad)"` ou passer par une variable.
6. **Filtres** : ne pas appliquer `feDropShadow` sur le texte principal (resvg le rend flou) ; mettre l'ombre sur une copie derrière et garder le texte net devant.

### Option D — Fonds 1920 × 1080

1. Base dégradée sombre + halos colorés doux (`make_bg`).
2. Éléments décoratifs sur les bords/coins uniquement (planètes, cristaux, bonbons, portails, vagues).
3. Zone centrale 50 % × 50 % calme : pas de texte, pas de contraste dur.
4. Exporter PNG master + WebP qualité 92–93.
5. Contrôler : écart-type de luminance central < 62, densité d'arêtes centrale < 22.

### Option E — Spritesheets animés

1. 8 frames 512 × 512, grille 4 × 2 → PNG 2048 × 1024.
2. Une frame = une étape cohérente (même pivot, même cadrage). Vérifier que deux frames consécutives diffèrent (pas de doublon).
3. JSON : `fps`, `loop`, `pivot`, `frames[]` (`x`, `y`, `w`, `h`, `duration_ms`). Aligner `duration_ms` sur la durée réelle du GIF (arrondi 10 ms : 12 fps → 80 ms, 16 fps → 60 ms).
4. GIF d'aperçu 256 px dans `gifs/` (ne pas utiliser en jeu).

---

## 5. Direction artistique à respecter

- **Palette** : violet électrique `#7C4DFF`, cyan `#22D3EE`, rose fluorescent `#FF4FA8`, corail `#FF7A59`, jaune `#FFD84D`, blanc nacré `#FFF6FF`, noir profond `#070614`.
- **Lumière** : source principale haut-gauche, reflet spéculaire net, rim light colorée, ombre douce en bas.
- **Gloss** : bande de gloss supérieure, reflet secondaire, sparkles discrets.
- **Formes** : arrondies, organiques, sphères, gouttes, pétales, étoiles adoucies.
- **À éviter** : pixel art, flat simpliste, cercles nus, néon excessif, images IA génériques, surcharge centrale des fonds.

---

## 6. Aperçus et validation

1. **Un aperçu par collection** dans `Documentation/Previews/` (JPG), sans jamais remplacer les fichiers individuels.
2. **Valider** :
   ```bash
   .venv/bin/python tools/pulse/validate_pack.py
   ```
   Contrôles : dossiers requis, comptages, dimensions, transparence RGBA, SVG/JSON valides, métadonnées spritesheets, thèmes, métriques des fonds.
3. **Inspecter visuellement** les aperçus modifiés (lire les images) et corriger tout rognage, chevauchement, texte flou ou asset trop sombre.
4. **Audit** : si des fichiers ont changé, lancer `freebuff-auditor` une seule fois, corriger les points utiles, puis re-valider.

---

## 7. Checklist de livraison

- [ ] Fichiers individuels exportés (PNG transparent / SVG / WebP) aux bonnes dimensions.
- [ ] Aperçus générés pour chaque collection.
- [ ] `manifest.json` / `ASSET_MANIFEST.json` à jour.
- [ ] Validation automatique : 0 erreur, 0 avertissement.
- [ ] Aperçus inspectés visuellement.
- [ ] Documentation mise à jour (README, guide, crédits).
- [ ] Réponse finale courte en français, avec le résultat et les liens.

---

## 8. Dépannage

| Problème | Cause | Solution |
|---|---|---|
| PNG vide / texte invisible | `fill="url(#{p}_...)"` non interpolé dans une f-string | utiliser `f"url(#{p}_...)"` |
| Texte flou | `feDropShadow` appliqué sur le texte | ombre sur une copie derrière, texte sans filtre |
| `cairosvg` / `skia` indisponible | bibliothèques système manquantes | utiliser `resvg-py` |
| Glyphes manquants | police sans le caractère | vérifier `cmap` ; fallback ou texte différent |
| Texture trop bruitée | bruit haute fréquence trop fort | augmenter `beta` (3.4–4.0) ou réduire l'amplitude |
| Couture visible sur une tile | fréquence non entière dans `sin(tau * ...)` | n'utiliser que des multiples entiers de `u` et `v` |
| Fond central trop chargé | éléments décoratifs au centre | déplacer les éléments sur les bords, ajouter un voile sombre doux |
| GIF avec moins de frames que le JSON | frames identiques dédupliquées | rendre chaque frame distincte (phase, échelle, alpha) |
| Script de validation copié ne trouve pas le pack | `ROOT` calculé depuis `tools/pulse/` | le script détecte `PULSE_ASSETS/` ou le dossier parent |
