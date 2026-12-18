# PULSE — Crédits et licences

## Création

- **Direction artistique, design des assets et génération** : studio PULSE (pipeline procédural Python).
- **Méthode** : génération 100 % procédurale — shaders NumPy/Pillow pour les orbes et matériaux, SVG + resvg pour les éléments vectoriels, composition Pillow pour les aperçus et spritesheets.
- **Aucune image générée par IA générique** n'est utilisée dans le pack.

## Outils

- Python 3.12, Pillow, NumPy, SciPy, fontTools, resvg-py.
- Les scripts de génération sont fournis dans `Documentation/Source/` (dossier `tools/pulse/` du projet).

## Polices

Les polices suivantes sont distribuées sous **SIL Open Font License 1.1** et sont incluses dans `Documentation/Fonts/` :

| Police | Fonderie / auteur | Licence | Usage dans PULSE |
|---|---|---|---|
| **Unbounded** | Studio Forma / Google Fonts | SIL OFL 1.1 | wordmark, titres, scores, combos, jugements, chiffres |
| **Outfit** | Rodrigo Fuenzalida / Google Fonts | SIL OFL 1.1 | titres de cartes, labels, boutons |
| **Manrope** | Mikhail Sharanda / Google Fonts | SIL OFL 1.1 | texte courant, métadonnées, tags |
| **Sora** | Jonathan Barnbrook / Google Fonts | SIL OFL 1.1 | documentation, interfaces secondaires |

Les textes des SVG sont vectorisés en chemins : les polices ne sont pas requises pour afficher les SVG. Elles sont fournies pour recréer ou étendre les assets.

## Assets

Tous les fichiers de `PULSE_ASSETS/` (PNG, SVG, WebP, JPG, GIF, JSON) sont des créations originales générées pour ce pack. Ils peuvent être utilisés, modifiés et intégrés dans le jeu PULSE et ses supports de communication.

## Aperçus

Les aperçus JPG de `Documentation/Previews/` sont des planches de présentation générées à partir des assets du pack. Ils ne remplacent pas les fichiers individuels.
