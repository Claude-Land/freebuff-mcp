# PULSE — Conception technique et game design

Ce document décrit les règles de jeu, les formules, l'économie, le contenu et les choix de conception. Pour l'organisation du code, voir [`ARCHITECTURE.md`](ARCHITECTURE.md). Pour le format des charts, voir [`CONTENT_SPEC.md`](CONTENT_SPEC.md).

## 1. Concept et identité

PULSE est un jeu de rythme **en paysage** qui combine :

- l'accessibilité immédiate d'un jeu de tuiles (quatre zones de réception, une note = un geste),
- la précision d'un jeu de rythme à jugement fin (fenêtres en millisecondes, delta affiché, précision, rangs),
- une identité visuelle propre : une **piste fluide à quatre anneaux**, des **orbes matériels** qui tombent le long de la piste, des **traînées lumineuses**, et six univers organiques et colorés issus de `PULSE_ASSETS`.

Le joueur ne cherche pas à viser une position : il choisit le **bon anneau** au **bon moment**. Les patterns sont conçus musicalement (kick, snare, accents de section) et la difficulté augmente par la densité, la variété et les combinaisons, pas uniquement par la vitesse.

## 2. Terrain de jeu

- Quatre pads : indices `0..3`, positions horizontales 20 %, 40 %, 60 %, 80 % de la largeur utile.
- Rail de réception à environ 72,5 % de la hauteur. Les notes apparaissent au-dessus et descendent vers le rail.
- `approachTime` (2,6 s en Facile → 1,8 s en Expert ; 2,3 s en Normal) est le temps pendant lequel une note est visible avant son instant théorique.
- Le temps de jeu est l'horloge audio : `chartTime = audio.clock() − offsetMs / 1000 − chart.offset` (offset joueur en ms + offset initial du chart en secondes, 0 par défaut). `audio.clock()` retire en plus `AudioContext.outputLatency` (plafonnée à 500 ms) pour aligner les notes sur le son entendu (haut-parleur, Bluetooth).
- Un décompte de 2,4 s précède la musique (horloge négative).
- **Démarrage sur mobile** : le contexte Web Audio est créé et réactivé dans le geste de l'utilisateur (overlay « Touchez pour commencer ») ; s'il n'est pas `running`, la partie ne démarre pas et un message s'affiche. Sur iOS, `navigator.audioSession.type = 'playback'` permet de jouer malgré le mode silencieux. Un buffer silencieux est joué dans le geste pour déverrouiller la sortie.
- **Qualité adaptative** : après le décompte, les FPS sont mesurés par fenêtres de 2,5 s ; sous 50 FPS le DPR passe à 1 et les effets à 0,6/0,7, puis sous 42 FPS à 0,3/0,5. Un écran Wake Lock est demandé pendant la partie.
- Chaque chart décrit aussi sa structure musicale (`sections` : intro, A, B, build, drop 1, pont, drop 2, outro) avec bornes en mesures et en secondes, ainsi que son `offset` initial.
- HUD minimal : score, précision, combo + badge de multiplicateur, barre de progression, titre, bouton pause. Les informations de tutoriel remplacent le combo pendant le tutoriel.

## 3. Notes et interactions

| Type | Représentation | Validation |
|---|---|---|
| **TAP** | Orbe simple avec traînée | Appui sur le pad dans la fenêtre de GOOD |
| **HOLD** | Orbe + ruban lumineux ; le ruban se consume pendant le maintien | Appui initial jugé sur le timing, puis maintien jusqu'à `end`. Relâcher dans les **140 ms** avant la fin est accepté. La note se termine automatiquement à `end` si le doigt reste posé. Relâcher plus tôt = MISS ; glisser vers un autre pad = MISS. La pause relâche les appuis en cours : un HOLD non terminé (hors grâce) devient MISS et ne peut pas être validé sans doigt après la reprise |
| **SLIDE** | Orbe + flèche courbe vers l'anneau cible | Appui sur le pad source (jugé sur le timing de départ), puis le même doigt glisse jusqu'au pad cible (`pointermove`) **ou** un second doigt touche le pad cible. Grâce de **240 ms** après `end`. Relâcher avant d'atteindre la cible ou dépasser la grâce = MISS |
| **DOUBLE** | Deux orbes reliées par un lien | Deux notes TAP simultanées à jouer avec deux doigts (ou deux touches). Un seul côté touché laisse l'autre en MISS |
| **SPECIAL** | Orbe dorée à halo et étoile | TAP classique + onde de choc visuelle, son dédié et **+500 points** |

### Fenêtres de timing

| Jugement | Écart `|delta|` | Poids précision | Score de base |
|---|---|---|---|
| PERFECT | ≤ 48 ms | 1,0 | 1 000 |
| GREAT | ≤ 95 ms | 0,8 | 700 |
| GOOD | ≤ 140 ms | 0,5 | 400 |
| MISS | > 140 ms ou non jouée | 0 | 0 |

Le delta est `tempsDeJeu − tempsThéoriqueDeLaNote`. Un MISS est prononcé automatiquement dès que `tempsDeJeu > tempsThéorique + 140 ms` pour une note encore en attente, ou à l'expiration d'un HOLD/SLIDE.

## 4. Score, combo et rangs

Tout est **déterministe** et indépendant du rendu (`ScoreSystem`) :

- Score d'une note réussie : `arrondi(scoreDeBase × multiplicateur)` + `500` si SPECIAL.
- Le multiplicateur dépend du combo **après** la note : ×1 (< 10), ×2 (10–24), ×3 (25–49), ×4 (50–99), ×5 (≥ 100).
- Une note SPECIAL réussie compte aussi comme une note jugée normale pour le combo ; un MISS remet le combo à 0.
- **Précision en direct** : `somme(poids) / notesJugées × 100`. **Précision finale** : `somme(poids) / totalNotes × 100`.
- **Score maximum** : somme des `1000 × multiplicateur(combo)` pour chaque note, plus `500 × nombre de SPECIAL`. Un sans-faute total donne exactement le score maximum.
- **Rangs** (sur la précision finale) : SSS ≥ 98 %, SS ≥ 95 %, S ≥ 90 %, A ≥ 82 %, B ≥ 72 %, C sinon.
- **Full combo** : au moins une note jugée et aucun MISS. **All perfect** : toutes les notes en PERFECT.

## 5. Contenu musical

Toutes les pistes sont originales, synthétisées par `tools/content/` (pas d'échantillons, pas de musique commerciale) : 44,1 kHz stéréo, MP3 160 kbps.

| Morceau | Univers (`environment`) | BPM | Durée | Style | Niveaux F/N/D/E | Notes jugées F/N/D/E |
|---|---|---|---|---|---|---|
| Aurora Drift | Liquid Dreams | 112 | 1:38.57 | Future bass liquide | 2 / 6 / 8 / 11 | 107 / 232 / 349 / 490 |
| Neon Orbit | Neon Galaxy | 124 | 1:29.03 | Synthwave electro | 3 / 5 / 9 / 10 | 105 / 232 / 351 / 492 |
| Crystal Echo | Crystal World | 100 | 1:50.40 | Ambient pop cristallin | 2 / 6 / 8 / 11 | 107 / 231 / 356 / 502 |
| Tidal Pulse | Digital Ocean | 128 | 1:26.25 | Deep house tropical | 3 / 5 / 9 / 10 | 105 / 230 / 349 / 487 |
| Sugar Rush | Candy Universe | 140 | 1:18.86 | Future bass kawaii | 2 / 6 / 8 / 11 | 107 / 228 / 351 / 485 |
| Cyber Bloom | Cyber Space | 132 | 1:23.64 | Trance cyberpunk | 3 / 5 / 9 / 10 | 105 / 234 / 349 / 488 |
| First Pulse (tutoriel) | Digital Ocean | 90 | ~24 s | Boucle d'apprentissage | — | 9 (dont 1 DOUBLE) |

- Structure commune : 46 mesures 4/4 — intro (4), A (8), B (8), build (4), drop 1 (8), break (4), drop 2 (8), outro (2). Les premières notes arrivent après l'intro ; les charts suivent les accents de la batterie et les changements de section.
- Chaque difficulté emploie les cinq types de notes. Densité croissante (notes jugées par seconde) :

| Morceau | Facile | Normal | Difficile | Expert |
|---|---|---|---|---|
| Aurora Drift | 1,09 | 2,35 | 3,54 | 4,97 |
| Neon Orbit | 1,18 | 2,61 | 3,94 | 5,53 |
| Crystal Echo | 0,97 | 2,09 | 3,22 | 4,55 |
| Tidal Pulse | 1,22 | 2,67 | 4,05 | 5,65 |
| Sugar Rush | 1,36 | 2,89 | 4,45 | 6,15 |
| Cyber Bloom | 1,26 | 2,80 | 4,17 | 5,83 |

- Le tutoriel « First Pulse » enchaîne 2 TAP, 1 HOLD, 1 SLIDE, 1 DOUBLE, 1 SPECIAL puis 2 TAP, avec des consignes courtes affichées au bon moment. À la première réussite : +150 pièces, +80 XP et succès « Premier élan ». Il est sauté possible via la pause et rejouable depuis les Réglages.
- Un morceau se termine à `durée − 0,35 s` (fondu de 0,3 s). Le tutoriel se termine 2,6 s après la dernière note.

## 6. Économie et progression

Aucune monnaie réelle, aucune publicité, aucun avantage de gameplay lié à un cosmétique : **pas de pay-to-win**.

### Récompenses de fin de partie

Pour une partie terminée (hors tutoriel) :

- `baseCoins = arrondi(score / 4000 + précision × 1,5 + niveau × 4)`
- Bonus : première victoire sur ce chart **+120**, full combo **+80**, all perfect **+120**, nouveau record **+50**.
- `xpGagnée = arrondi(score / 2500 + précision × 3 + niveau × 8 + 60 (FC) + 100 (AP) + 40 (record))`
- Les pièces sont ajoutées immédiatement à la sauvegarde ; l'XP aussi.
- Les succès validés ne sont pas encaissés automatiquement : ils apparaissent sur l'écran de résultats avec la mention « à récupérer dans Défis » et sont réclamés dans l'écran Défis & succès.

### Niveaux

- `XP requise pour passer du niveau n au niveau n+1 = 400 + 140 × (n − 1)` (niveau 1 : 400 XP ; niveau 2 : 540 XP ; …).
- Affichage plafonné au niveau 99 ; l'XP continue d'être cumulée.
- Le niveau sert de palier de progression et intervient dans les formules de pièces et d'XP. Il n'affecte jamais le gameplay.

### Records

Un record est stocké par couple `(songId, difficulté)` : meilleur score, score maximum, meilleure précision, meilleur combo, meilleur rang, nombre de parties terminées, full combo, all perfect, date de dernière partie. Un enregistrement conserve toujours les meilleures valeurs.

### Tutoriel

Première réussite uniquement : +150 pièces, +80 XP, succès `tutorial_done` (récompense +150 pièces). Les tentatives suivantes ne donnent rien.

## 7. Collection cosmétique

76 éléments, tous purement visuels (aucune statistique de jeu). Chaque élément possède un identifiant, une catégorie, un nom (FR/EN pour les impacts), une description FR/EN, une rareté, un aperçu (asset du pack), une règle de déblocage et, si applicable, un prix.

Raretés selon le prix : commun (< 520), rare (520–799), épique (800–1 249), légendaire (≥ 1 250). Les thèmes non par défaut et les badges « Elite / Master / Legend » sont légendaires, « Rookie » commun, « Rising / Pro » rares.

| Catégorie | Nombre | Déblocage | Prix (pièces) |
|---|---|---|---|
| Skins d'orbes | 20 | 1 par défaut + 19 en boutique | 280 à 1 500 |
| Traînées | 10 | 1 par défaut + 9 en boutique | 350 à 1 500 |
| Anneaux de réception | 10 | 1 par défaut + 9 en boutique | 320 à 1 500 |
| Impacts VFX | 10 | 1 par défaut + 9 en boutique | 380 à 1 200 |
| Particules | 10 | 1 par défaut + 9 en boutique | 300 à 1 450 |
| Thèmes | 4 | Aurora Dream par défaut ; Neon Galaxy (rang S), Crystal Frost (sans faute), Cyber Pulse (victoire en Expert) | — |
| Fonds | 6 | Liquid Dreams par défaut ; les 5 autres en boutique | 450 à 650 |
| Badges | 6 | liés aux succès (voir ci-dessous) | — |

- **Équipement** : un élément par emplacement (skin, traînée, anneau, impact, particules, thème, fond). Les badges ne s'équipent pas : ils sont affichés sur le mur de badges du profil.
- **Fond** : mode « auto » par défaut (fond de l'environnement du morceau) ou fond cosmétique équipé.
- **Thème** : change les couleurs d'accent et l'image de fond des menus ; en jeu, le morceau impose ses propres couleurs et son environnement.
- **Achat** : possible seulement avec assez de pièces ; le solde est débité, l'élément rejoint l'inventaire. Un élément déjà possédé n'est pas rachetable.
- Les cosmétiques issus de succès sont débloqués automatiquement dès que le succès est validé (avant même la réclamation des pièces).

## 8. Succès et défis

### Succès permanents (16)

| id | Titre FR | Condition | Récompense | Déblocage |
|---|---|---|---|---|
| `tutorial_done` | Premier élan | Terminer le tutoriel | 150 | — |
| `first_clear` | Première scène | Terminer un morceau | 200 | badge Rookie |
| `combo_100` | Enchaînement | Combo ≥ 100 | 200 | badge Rising |
| `combo_250` | Flux continu | Combo ≥ 250 | 350 | — |
| `perfect_100` | Précision 100 | 100 PERFECT cumulés | 200 | — |
| `perfect_1000` | Précision 1000 | 1 000 PERFECT cumulés | 500 | — |
| `perfect_3000` | Horloger | 3 000 PERFECT cumulés | 800 | — |
| `fc` | Sans faute | 1 chart sans MISS | 400 | thème Crystal Frost |
| `rank_s` | Niveau S | Rang S ou mieux sur 1 chart | 350 | badge Pro, thème Neon Galaxy |
| `hard_clear_3` | Élite | 3 charts distincts terminés en Difficile | 500 | badge Elite |
| `rank_s_4` | Virtuose | Rang S ou mieux sur 4 charts | 600 | — |
| `expert_clear` | Maître | 1 chart terminé en Expert | 600 | badge Master, thème Cyber Pulse |
| `sss` | Légende | Rang SSS sur 1 chart | 1 000 | badge Legend |
| `all_env` | Grand voyage | Jouer dans les 6 environnements | 500 | — |
| `discover_5` | Collectionneur | Débloquer 5 cosmétiques (hors défauts et badges) | 250 | — |
| `collector_20` | Galerie personnelle | Débloquer 20 cosmétiques | 600 | — |

### Objectifs quotidiens (12 objectifs, 3 par jour)

Trois groupes ; la date locale sert de graine déterministe (`pulse-daily:AAAA-MM-JJ`) pour tirer un objectif par groupe :

- **Groupe 1** : Jouer 2 morceaux (+150) · Jouer 3 morceaux (+220) · Jouer 2 morceaux en Normal ou plus (+200).
- **Groupe 2** : 60 PERFECT (+160) · 120 PERFECT (+220) · 12 notes spéciales (+160) · combo 60 (+160) · combo 120 (+240).
- **Groupe 3** : 40 000 points dans un morceau (+180) · 100 000 points dans un morceau (+280) · terminer sans MISS (+300) · 85 % de précision sur un morceau (+200).

La progression est mise à jour à chaque fin de morceau (hors tutoriel) ; `scoreOne`, `comboOne`, `accuracyOne` et `noMiss` conservent le meilleur résultat de la journée. Les récompenses se récupèrent manuellement dans Accueil ou Défis. Les objectifs se renouvellent automatiquement au changement de date locale.

## 9. Écrans

| Écran | Contenu clé |
|---|---|
| **Chargement** | Logo, barre de progression, préchargement des images clés (logo, icônes, fonds, sprites) ; redirige vers le tutoriel au premier lancement, sinon vers l'accueil |
| **Accueil** | Logo PULSE, message de bienvenue, bouton **Jouer**, carte **Continuer** (dernier morceau + record), carte **Objectifs du jour** avec récupération directe, tuiles Collection / Défis / Profil / Paramètres, profil (pseudo, niveau, XP, pièces), fond de thème animé |
| **Sélection des morceaux** | Liste des 6 morceaux (pochette, titre, univers, BPM, durée, badge NOUVEAU ou rang), fiche détaillée (visuel, description, BPM, tonalité, durée, environnement), sélecteur de difficulté avec niveau et nombre de notes, record personnel, mini-guide, **Lancer la partie**, **Écouter un extrait** (12 s à partir de `previewStart`) |
| **Jeu** | Canvas plein écran, HUD minimal, décompte, overlay de démarrage si le navigateur exige un geste, tutoriel avec consignes contextuelles, pause (Reprendre / Recommencer / Quitter), indicateurs SPECIAL, messages de combo |
| **Résultats** | Rang animé, badges NOUVEAU RECORD / FULL COMBO / ALL PERFECT, score compté, précision, combo max, notes spéciales, répartition PERFECT/GREAT/GOOD/MISS en barres, pièces gagnées avec détail des bonus, barre d'XP et passage de niveau, liste des éléments débloqués, succès validés, **Rejouer** / **Changer de morceau**. Le tutoriel possède un écran de résultat dédié (compétences apprises, récompense) |
| **Collection** | Onglets par catégorie avec compteurs (possédés/total), grille de cartes (aperçu, nom, rareté, prix ou état équipé), panneau de détail (aperçu, description, prérequis de déblocage ou solde manquant, bouton Débloquer / Équiper / Équipé), option fond Automatique |
| **Défis & succès** | Deux onglets : Objectifs du jour (3 cartes avec barre de progression et bouton Récupérer) et Succès permanents (16 cartes avec progression, récompense, état réclamé) |
| **Profil** | Carte joueur (avatar, pseudo modifiable, niveau, barre d'XP, date de création), statistiques (parties, score cumulé, notes, PERFECT, combo record, précision moyenne, temps de jeu, pièces gagnées), mur des 6 badges, records par morceau × difficulté |
| **Réglages** | Audio (volumes, test d'effet, offset, calibration), Affichage & accessibilité (intensité, qualité, grandes zones, réduction des mouvements, langue), Données & tutoriel (rejouer le tutoriel, réinitialiser avec confirmation), À propos |

## 10. Réglages et accessibilité

| Réglage | Plage / valeurs | Effet |
|---|---|---|
| Volume musique | 0–100 % | Gain du bus musique (appliqué en direct, aussi aux aperçus) |
| Volume effets | 0–100 % | Gain du bus effets (jugements, interface, clics de calibration) |
| Offset de synchronisation | −200 à +200 ms (pas de 5 ms) | Retarde les notes si positif ; bouton « 0 ms » |
| Calibration audio | 8 clics | Estime l'offset moyen du joueur (arrondi en ms, borné ±200) |
| Intensité des effets | Complète / Équilibrée / Minimale | Facteur VFX 1 / 0,7 / 0,35 |
| Qualité graphique | Haute / Moyenne / Basse | Facteur particules 1 / 0,7 / 0,4 et plafond DPR 2 / 1,5 / 1 |
| Grandes zones de réception | booléen | Agrandit anneaux et orbes |
| Réduction des mouvements | booléen | Classes CSS `reduce-motion`, moindre secousse/zoom, particules × 0,5 |
| Langue | Français / English | Traductions d'interface et noms d'impacts |

Facteur de particules final : `qualité × intensité × (réduction ? 0,5 : 1)`.

Autres mesures d'accessibilité : textes contrastés, zones tactiles généreuses, pas de flash stroboscopique rapide, retours sonores et visuels redondants, mode sans mouvement, interface entièrement lisible en 844×390 et 667×375, message de rotation en portrait, pause automatique lorsque l'onglet est masqué, pas de dépendance à la couleur seule (formes et lettres des jugements, icônes).

## 11. Sauvegarde

- Clés : `pulse.save.v1` (joueur) et `pulse.settings.v1` (réglages), format JSON.
- Le pseudo est limité à 16 caractères après suppression des espaces de début/fin ; un pseudo vide est refusé.
- La sauvegarde contient : version, pseudo, XP, pièces, tutoriel terminé, statistiques cumulées, meilleur combo, pièces gagnées, éléments possédés, équipement, records, environnements joués, succès (progression + réclamé), objectifs du jour, dernier morceau joué, dates de création/mise à jour.
- Toute lecture passe par un assainissement (valeurs numériques finies et positives, identifiants connus, équipement possédé, records valides, succès connus). Une sauvegarde corrompue ou étrangère retombe sur une sauvegarde neuve sans planter.
- Si `localStorage` est indisponible (navigation privée, quota), `JsonStore` conserve les données en mémoire pour la session.
- Réinitialiser la progression efface joueur, records, collection, succès et défis ; le pseudo et les réglages sont conservés.

## 12. Limites connues et choix assumés

- Le rendu utilise Canvas 2D (pas de WebGL) pour rester léger et compatible avec tous les navigateurs mobiles récents ; les effets sont limités par un pool de 260 particules.
- La synchronisation repose sur `AudioContext.currentTime` ; la latence de sortie Bluetooth ne peut pas être compensée automatiquement, d'où la calibration manuelle.
- Les fonds et les thèmes sont des images pré-rendues du pack ; les transitions entre univers utilisent des fondus CSS et le fondu de fin de morceau.
- Le service worker ne précache pas les 12 Mo de musiques et de charts : le mode hors-ligne complet s'installe au fil de la navigation (cache runtime).
- Les courbes de difficulté sont générées par règles musicales (structure, accents, densité cible) et validées par script et tests ; il n'y a pas d'éditeur visuel de charts.
- Français et anglais seulement ; pas de support manette ; pas de classement en ligne.
