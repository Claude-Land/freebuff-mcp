# PULSE — Direction artistique

## 1. Intention

PULSE est un jeu de rythme mobile en paysage, inspiré de la lisibilité d'osu! et de l'énergie tactile de Magic Tiles.
L'univers visuel doit donner envie de **toucher** les éléments : formes arrondies, boules 3D stylisées, surfaces glossy, reflets riches, profondeur douce et énergie colorée.

Mots-clés : **premium, glossy, organique, lumineux, tactile, festif, lisible**.

À éviter absolument :
- pixel art, flat design simpliste, cercles nus sans matière ;
- illustrations génériques générées par IA ;
- néon excessif qui écrase la lisibilité ;
- assets qui ressemblent à des planches de présentation plutôt qu'à des ressources de jeu.

## 2. Palette

| Rôle | Nom | Hex | Usage |
|---|---|---|---|
| Primaire | Electric Violet | `#7C4DFF` | énergie, magie, profondeur, UI primaire |
| Secondaire | Cyan Pulse | `#22D3EE` | fraîcheur, vitesse, reflets, verre |
| Accent | Fluorescent Rose | `#FF4FA8` | désir, feedback, combos, CTA accent |
| Chaleur | Coral Orange | `#FF7A59` | récompenses, caustiques, dégradés chauds |
| Éclat | Luminous Yellow | `#FFD84D` | perfect hit, étoiles, or, highlights chauds |
| Lumière | Pearl White | `#FFF6FF` | highlights, textes, verre, reflets |
| Environnement | Deep Ink | `#070614` | fonds profonds, noir profond |
| Surface UI | Midnight Dusk | `#130B2C` | panneaux, cartes, barres |
| Texte secondaire | Soft Lavender | `#C9B8FF` | labels, bordures, métadonnées |
| Verre froid | Ice Glow | `#B9F6FF` | halos froids, reflets de verre |

Dégradés signatures :
- **Brand Flow** : `#7C4DFF → #FF4FA8 → #FF8A4C → #FFD84D`
- **Cool Glass** : `#6D4DFF → #22D3EE → #B9F6FF`
- **Aurora** : `#5B2BFF → #22D3EE → #FF4FA8`
- **Sunset Chrome** : `#FF4F5E → #FF7A59 → #FFD24A`

Les fichiers `Branding/Palette/palette.json` et `palette.png/svg` sont la référence officielle.

## 3. Matériaux

| Matériau | Signature visuelle | Où le voir |
|---|---|---|
| **Glass** | translucidité, réfraction, caustiques, reflets blancs nets, bord lumineux | `Orbs/Glass/`, `Materials/material_glass.png` |
| **Chrome** | miroir métallique, bandes de reflets colorés, fort contraste clair/sombre | `Orbs/Chrome/`, `Materials/material_chrome.png` |
| **Jelly** | gélatine douce, translucidité laiteuse, bulles internes, gloss épais | `Orbs/Jelly/`, `Materials/material_jelly.png` |
| **Holographic** | iridescence, dégradés changeants, facettes prismatiques | `Materials/material_holographic.png`, `skin_01_holo_dream`, `trail_10_holo_wave` |
| **Energy** | cœur lumineux, plasma, éclairs internes, halo énergétique | `Orbs/Energy/`, `Materials/material_energy.png` |
| **Liquid** | déformations organiques, gouttes, vagues, reflets fluides | `Materials/material_liquid.png`, `skin_02_liquid_mercury`, `vfx_static_07_liquid_splash` |

Chaque matériau doit rester reconnaissable à 96–128 px : silhouette ronde, reflet principal en haut à gauche, ombre douce en bas, bord ou halo distinctif.

## 4. Formes et lumière

- **Formes** : disques, sphères, pétales, gouttes, rubans, étoiles arrondies, hexagones adoucis. Les angles vifs sont réservés aux éclats cristallins et aux portails cyber.
- **Lumière** : source principale en haut à gauche (highlight spéculaire), lumière d'appoint colorée en bas à droite (rim light cyan/rose), ombre de contact douce.
- **Profondeur** : dégradés multi-stops, flou de halo, particules en avant/arrière-plan, ombres portées douces.
- **Gloss** : bande de gloss supérieure, reflet secondaire fin, micro-sparkles (4 branches) avec parcimonie.
- **Contraste** : les assets de gameplay (orbes, anneaux, boutons) gardent un bord ou un halo clair pour rester lisibles sur les six fonds.

## 5. Typographie

- **Unbounded** (Black / ExtraBold) : wordmark, titres, scores, combos, jugements, chiffres.
- **Outfit** (Bold / ExtraBold / SemiBold) : titres de cartes, labels de difficulté, boutons.
- **Manrope** (Medium / SemiBold / Bold) : texte courant, métadonnées, tags, sous-titres.
- **Sora** : réserve pour les textes de documentation et interfaces secondaires.

Règles : titres en majuscules avec interlettrage léger (2–6 px), chiffres tabulaires pour les scores, jamais plus de deux familles dans un même écran de HUD.

## 6. Composition des fonds

- Format 16:9, 1920 × 1080, zone centrale (50 % × 50 %) volontairement calme : pas de visage, pas de texte, pas de contraste dur.
- Les éléments narratifs (planètes, cristaux, bonbons, portails, vagues) vivent sur les bords et les coins.
- Luminance centrale maîtrisée : voir les métriques dans `VALIDATION_REPORT.md`.
- Les fonds existent en PNG (master) et WebP (poids réduit pour le mobile).

## 7. UI et feedback

- Panneaux en verre dépoli sombre (`#130B2C` → `#0A0618`) avec rim gradient blanc/lavande, gloss supérieur et lueur colorée diffuse.
- Boutons : forme pilule, base extrudée sombre, dégradé vif, gloss supérieur, sparkle discret. États normal / pressed (enfoncé, plus sombre) / disabled (désaturé).
- Feedback de jeu : jugements PERFECT (or/rose), GREAT (cyan/violet), GOOD (rose/corail), MISS (lavande grisé) ; popup de score chaud ; combo avec flamme et paliers ×2 → ×5.
- Les éléments de HUD sont pensés pour un écran horizontal de smartphone : cibles tactiles ≥ 88 px, marges latérales ≥ 48 px, texte ≥ 24 px.

## 8. Animation

- Boucles douces : pulsation d'orbe, rotation chrome, oscillation jelly, charge énergétique, flamme de combo, portail.
- One-shots : anneau qui s'étend, perfect hit, explosion de particules, onde de choc, fragmentation cristalline, éclaboussure liquide.
- Courbes recommandées : ease-out pour les expansions, ease-in-out pour les boucles, fade alpha en fin de one-shot.
- Les spritesheets 4 × 2 (8 frames, 512 px) sont prêtes pour Unity / Godot ; les GIF servent uniquement de prévisualisation.

## 9. Cohérence entre collections

- Les 4 thèmes réutilisent les mêmes composants UI et les mêmes familles de couleurs pour garantir une intégration immédiate.
- Les 20 skins prolongent les 6 matériaux ; les 10 traînées et 10 anneaux reprennent les dégradés signatures.
- Les VFX et les particules brutes partagent la même palette et les mêmes formes (sparkle 4 branches, étoile 5 branches, bulle, pétale, éclat, goutte).
