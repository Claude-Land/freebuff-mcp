# PULSE — Touch the Beat

**PULSE** est un jeu de rythme mobile en paysage, complet et jouable, construit autour du pack graphique `PULSE_ASSETS`.
Des orbes descendent le long d'une piste horizontale à quatre anneaux de réception : le joueur les valide au rythme de la musique, avec cinq types de notes, quatre difficultés par morceau, six univers visuels, une progression complète, une collection cosmétique et des défis quotidiens.

Le jeu fonctionne intégralement côté client (aucun serveur, aucun compte) et peut s'installer comme application mobile (PWA).

**En ligne (HTTPS)** : <https://pulse-game-yb5kb0-preview.freebuff.site> — build de production déployé avec le service worker, testable sur téléphone. Voir [`docs/MOBILE_BUILD.md`](docs/MOBILE_BUILD.md) pour le déploiement et l'installation.

---

## 1. Aperçu des fonctionnalités

| Domaine | Contenu livré |
|---|---|
| Gameplay | 4 anneaux de réception, notes **TAP**, **HOLD**, **SLIDE**, **DOUBLE**, **SPECIAL**, traînée de glissement, multitouch (un doigt par note) et clavier `D F J K` |
| Timing | Fenêtres PERFECT ±48 ms, GREAT ±95 ms, GOOD ±140 ms, MISS au-delà ; tolérance de relâchement HOLD 140 ms ; grâce SLIDE 240 ms ; horloge audio Web Audio (jamais le framerate) |
| Score | Score déterministe, combo, multiplicateur ×1 à ×5 (palier 10/25/50/100), bonus SPECIAL +500, précision pondérée, rangs C → SSS |
| Musique | 6 morceaux originaux synthétisés (78 à 110 s, 100 à 140 BPM) + tutoriel 24 s ; MP3 160 kbps libres de droits |
| Charts | 24 charts (Facile / Normal / Difficile / Expert) + 1 chart tutoriel, 9 à 502 notes jugées, générés musicalement sur une structure de 46 mesures ; offset initial et sections musicales (intro → outro) dans chaque chart |
| Environnements | Liquid Dreams, Neon Galaxy, Crystal World, Digital Ocean, Candy Universe, Cyber Space (un morceau et un fond par univers) |
| Écrans | Chargement, Accueil, Sélection des morceaux, Jeu, Pause, Résultats, Collection, Défis & succès, Profil, Réglages |
| Progression | XP et niveaux (courbe 400 + 140 × (niveau − 1)), pièces gagnées en jouant, records par morceau et difficulté, écart en direct avec le record pendant la partie (vert en avance, discret en retard, effet unique au dépassement), statistiques cumulées |
| Collection | 76 éléments : 20 skins d'orbes, 10 traînées, 10 anneaux, 10 impacts, 10 effets de particules, 4 thèmes, 6 fonds, 6 badges. Rareté, description, aperçu, achat, équipement |
| Défis | 12 objectifs quotidiens (3 tirés de façon déterministe par date), 16 succès permanents, 6 badges de progression, et un défi du jour unique (même morceau, difficulté et objectif pour tous, calculés depuis la date locale) accessible depuis la sélection des morceaux |
| Réglages | Volume musique / effets, test d'effet, offset de synchronisation ±200 ms, calibration audio en 8 clics, intensité VFX, qualité graphique, grandes zones, réduction des mouvements, langue FR / EN |
| Sauvegarde | Locale (localStorage), versionnée, assainie à la lecture, secours en mémoire si le stockage est indisponible, réinitialisation (le pseudo est conservé) |
| Mobile / PWA | Manifest (icônes 192/512 + maskable, apple-touch-icon 180), service worker `pulse-v5` (coquille + 7 musiques + 25 charts + kit UI + visuels de jeu : 182 fichiers hors-ligne), orientation paysage, safe-areas, plein écran, réveil maintenu pendant la partie, qualité adaptative si les FPS baissent |
| Qualité | 80 tests Vitest (score, moteur, progression, contenu, assets, réglages, audio), validation du contenu, tests en navigateur mobile simulé (tactile, audio, PWA, hors-ligne) |

Le détail des règles et des formules se trouve dans [`docs/TECHNICAL_DESIGN.md`](docs/TECHNICAL_DESIGN.md).

---

## 2. Technologies

- **Vite 8** + **TypeScript 5.9** (mode strict), sans framework UI.
- **Canvas 2D** pour la scène de jeu (piste, orbes, traînées, spritesheets, particules, halos) et **DOM/CSS** pour les menus.
- **Web Audio API** : `AudioContext`, `AudioBufferSourceNode` programmé sur `AudioContext.currentTime`, gain musique/effets, compresseur maître, `suspend()/resume()` pour la pause.
- **PWA** : `manifest.webmanifest`, service worker `sw.js`, icônes générées, `viewport-fit=cover`.
- **Vitest 5** pour les tests unitaires et d'intégration (environnement Node).
- **Python 3** (numpy, scipy, lameenc) pour le pipeline de contenu : synthèse des musiques, génération des charts et validation. Non requis pour jouer.

Aucune dépendance runtime : le bundle de production fait environ 181 kB de JavaScript (52 kB gzip) et 79 kB de CSS (16 kB gzip), hors assets.

---

## 3. Structure des dossiers

```
PULSE_GAME/
├── index.html                  # Coquille HTML, meta PWA
├── package.json                # Scripts npm
├── vite.config.ts              # Vite + configuration Vitest
├── tsconfig.json
├── public/
│   ├── assets/pulse/           # 259 assets PULSE_ASSETS curatés (44 Mo)
│   ├── content/
│   │   ├── songs.json          # Catalogue : 6 morceaux + tutoriel
│   │   ├── charts/*.json       # 25 charts (6 × 4 difficultés + tutoriel)
│   │   ├── music/*.mp3         # 7 pistes originales (12 Mo avec les charts)
│   │   └── build_report.json   # Rapport du pipeline de contenu
│   ├── icons/                  # icon-192.png, icon-512.png
│   ├── manifest.webmanifest
│   └── sw.js                   # Service worker
├── src/
│   ├── main.ts                 # Point d'entrée, exposition QA, enregistrement SW
│   ├── core/                   # types.ts, utils.ts, Storage.ts, Assets.ts
│   ├── audio/                  # AudioEngine.ts, Sfx.ts
│   ├── content/                # Catalog.ts (chargement catalogue + charts)
│   ├── gameplay/               # ChartRuntime, GameplayEngine, ScoreSystem, InputManager
│   ├── settings/               # Settings.ts (réglages + facteurs visuels)
│   ├── progression/            # cosmetics.ts, challenges.ts, PlayerState.ts
│   ├── render/                 # Renderer.ts (Canvas 2D), VfxSystem.ts (particules/effets)
│   ├── ui/
│   │   ├── App.ts              # Routeur d'écrans, thème, services partagés
│   │   ├── dom.ts              # Helpers DOM, icônes, toasts
│   │   ├── i18n.ts             # Dictionnaires FR / EN
│   │   └── screens/            # Loading, Home, SongSelect, Game, Result, Collection, Challenges, Profile, Settings
│   └── styles/                 # main.css, game.css, screens.css
├── tests/                      # 5 suites Vitest (80 tests)
├── deploy/                     # Worker statique + manifeste de déploiement Sites (worker.js, sites-manifest.json, site-id.txt)
├── tools/
│   ├── sync_assets.py          # Copie curatée PULSE_ASSETS → public/assets/pulse
│   └── content/                # synth.py, charts.py, build_content.py, validate_content.py
├── docs/                       # CONTENT_SPEC, ARCHITECTURE, TECHNICAL_DESIGN, TEST_PLAN, MOBILE_BUILD
├── shots/                      # Captures de la campagne de tests navigateur
└── dist/                       # Build de production prêt à déployer
```

---

## 4. Installation

Prérequis : **Node.js 20 ou plus récent** (testé avec Node 24) et npm.

```bash
cd PULSE_GAME
npm ci          # installe les dépendances depuis package-lock.json
```

Le jeu est immédiatement exécutable : les assets et le contenu sont déjà présents dans `public/`.

Optionnel — régénérer le contenu musical et les charts (Python 3 avec `numpy`, `scipy`, `lameenc`) :

```bash
python tools/content/build_content.py            # tout régénérer
python tools/content/build_content.py --only aurora_drift
python tools/content/validate_content.py         # vérifie le contrat de contenu
python tools/sync_assets.py                      # recopie les assets PULSE_ASSETS curatés
```

---

## 5. Lancer le jeu

```bash
npm run dev       # serveur de développement sur http://localhost:4173 (écoute sur 0.0.0.0)
```

- Sur ordinateur : ouvrir `http://localhost:4173`.
- Sur mobile connecté au même Wi-Fi : ouvrir `http://<IP-de-la-machine>:4173` (le son nécessite une interaction : toucher l'écran).
- Format **paysage** recommandé (téléphone ou tablette). Sur un écran portrait, un message demande de pivoter l'appareil.

Build de production et prévisualisation :

```bash
npm run build     # typecheck + bundle dans dist/
npm run preview   # http://localhost:4174 (build de production, service worker actif)
```

Le contenu de `dist/` est statique et peut être déployé sur n'importe quel hébergement HTTPS (Netlify, Vercel, Cloudflare Pages, GitHub Pages, nginx, itch.io…). Voir [`docs/MOBILE_BUILD.md`](docs/MOBILE_BUILD.md).

Autres commandes :

```bash
npm run typecheck   # tsc --noEmit
npm test            # 80 tests Vitest
npm run content     # régénère public/content (Python)
npm run sync-assets # resynchronise public/assets/pulse (Python)
```

---

## 6. Comment jouer

1. Au premier lancement, le **tutoriel interactif** « First Pulse » (24 s) apprend dans l'ordre TAP, HOLD, SLIDE, DOUBLE puis SPECIAL. Il est rejouable depuis les Réglages.
2. Sur l'accueil, **Jouer** ouvre la sélection des morceaux. Choisir un morceau et une difficulté, puis **Lancer la partie**.
3. Les orbes descendent vers les quatre anneaux. Les lettres `D F J K` rappellent les quatre zones :

| Note | Geste tactile | Clavier |
|---|---|---|
| **TAP** (orbe simple) | Toucher l'anneau quand l'orbe l'atteint | `D` / `F` / `J` / `K` |
| **HOLD** (orbe + ruban) | Garder le doigt jusqu'à la fin du ruban (relâcher dans les 140 ms avant la fin est accepté) | Maintenir la touche |
| **SLIDE** (orbe + flèche vers un autre anneau) | Poser le doigt sur l'anneau de départ puis glisser jusqu'à l'anneau cible (ou toucher l'anneau cible) | Touche de départ puis touche cible |
| **DOUBLE** (deux orbes reliés) | Toucher les deux anneaux simultanément (deux doigts) | Deux touches en même temps |
| **SPECIAL** (orbe dorée à étoile) | TAP classique + onde de choc visuelle et bonus de +500 points | Touche simple |

- `Échap` ou `P` met en pause (ou le bouton pause du HUD). La musique est suspendue et le chrono se fige.
- Les orbes se déplacent selon l'horloge audio : la précision ne dépend pas du framerate.
- PERFECT ±48 ms · GREAT ±95 ms · GOOD ±140 ms · MISS au-delà.
- Le multiplicateur monte à ×2 (10 combo), ×3 (25), ×4 (50) et ×5 (100).
- Rangs : SSS ≥ 98 %, SS ≥ 95 %, S ≥ 90 %, A ≥ 82 %, B ≥ 72 %, C sinon.

Après chaque morceau, l'écran de résultats détaille score, précision, combo, jugements, récompenses, XP, éléments débloqués et succès validés (à récupérer dans **Défis**).

---

## 7. Ce qui a été testé

- `npx tsc --noEmit` : OK.
- `npm test` : 80 tests / 5 suites, tous verts. Ils couvrent le scoring, les fenêtres de timing, les cinq types de notes, le multitouch du moteur, une lecture parfaite automatique des 25 charts, la progression, les succès, la boutique, la persistance, la robustesse de la sauvegarde, le catalogue cosmétique, les fichiers de contenu (offset, sections, compteurs), les assets et la liste de préchargement du service worker (tous les fichiers mis en cache existent, toutes les musiques et tous les charts sont couverts), et le moteur audio (source unique, annulation d'un démarrage obsolète, fondu avec arrêt réel, pause/reprise sans dérive, reprise bloquée puis différée, volume zéro).
- `npm run build` : OK (bundle 181 kB JS / 79 kB CSS).
- Campagne navigateur réelle (Chromium via Playwright, plusieurs tailles d'écran) : tutoriel complet, morceau complet « Sugar Rush » en Facile (107/107 PERFECT, rang SSS, 355 500 points, 617 pièces, niveau 2, records et déblocages enregistrés), partie tactile multipoint sur « Aurora Drift » Normal (33/33 PERFECT incluant HOLD, SLIDE, DOUBLE et SPECIAL), pause / reprise / recommencer / quitter, achat et équipement d'un cosmétique, récupération de défi quotidien et de succès, calibration audio, changement de langue, édition du pseudo, persistance après rechargement, mise en page 1024×693, 844×390 et 667×375.
- Performance mesurée en jeu : 60,3 FPS en moyenne sur le navigateur de test (Canvas 1019×690, DPR 1).
- Après revue de qualité : un HOLD relâché pendant la pause est bien compté MISS (plus de validation sans doigt ni touche), les scores s'affichent sans zéro parasite (« 50,000 » et non « 050,000 »), le libellé de niveau suit la langue (« Lv. 2 » en anglais), l'écran « Touchez pour commencer » propose un bouton Retour et la touche Échap, et les badges possédés affichent « Possédé » au lieu de « Équipé ».
- **Build en ligne HTTPS + téléphone simulé (Chromium, 844×390, DPR 3, tactile, UA Android)** : le contexte audio démarre suspendu puis passe `running` au toucher de « Touchez pour commencer » ; signal audio non silencieux mesuré sur le bus musique (RMS 0,117, pic 0,386) ; horloge audio qui avance ; tutoriel complet au doigt (TAP, HOLD, SLIDE au glissement, DOUBLE à deux poings, SPECIAL) : 9/9 PERFECT (deltas ≤ 20 ms), score 9 500, SSS, full combo ; pause par bouton tactile : horloge figée (4,47 s → 4,47 s), contexte suspendu, reprise `running` ; HOLD + pause : MISS dès la pause et après reprise ; qualité adaptative : 49,4 FPS en rendu logiciel à DPR 2 → réduction automatique à DPR 1 → 60,2 FPS ; sous bridage CPU ×4, second palier d'effets déclenché.
- **PWA et hors-ligne sur le site HTTPS** : manifeste valide (aucune erreur DevTools, noms, `display: fullscreen`, `orientation: landscape`, icônes 192/512/maskable vérifiées par décodage, apple-touch 180), service worker `activated` et `controller=true`, seul avertissement d'installabilité Chromium : `in-incognito` (contexte de test privé). Préchargement complet en 5,3 s (182 entrées : 7 musiques, 25 charts, 62 fichiers UI, 5 spritesheets, 12 particules, polices, JS/CSS). **Hors-ligne dès la première visite** : rechargement servi par le service worker en 1,0 s, tutoriel jouable au doigt avec musique non silencieuse (RMS 0,123), note jugée PERFECT, aucune requête manquante ni erreur console.

- **Fiabilité audio et chargement** : un seul lecteur à la fois (un démarrage obsolète ne crée pas de seconde source), fin de morceau avec fondu puis arrêt réel programmé dans le graphe audio (même après changement d'écran, gain restauré), pause/reprise avec horloge figée puis reprise au même endroit (écart mesuré 41 ms au premier rendu, sans décalage), reprise bloquée par le navigateur qui reste en pause et se fige à nouveau si elle aboutit trop tard, onglet masqué mis en pause automatique, relance depuis les résultats avec musique audible (pic 0,148) ; chargement borné à 15 s avec bouton Retour, réessai et message dédié si le morceau échoue ou tarde.
- **Écart en direct avec le record** : pendant une partie, un petit badge à côté de la précision compare le score live au meilleur score du même morceau à difficulté égale (déjà stocké dans `records`) : vert « +1,250 » en avance, gris discret « -300 » en retard, « 0 » à égalité. Rien n'est affiché au premier essai (aucun record ou record à 0) ni pendant le décompte ; un autre morceau ou une autre difficulté n'affiche pas le record. Au premier dépassement du record : le badge passe au vert avec une animation unique (pop + anneau) et le son de record, une seule fois par partie. Vérifié en navigateur : aucun badge sans record (capture 100), « -148,000 » discret puis « -147,000 » à 844×390, 667×375 et 568×320 (101 à 103, aucun chevauchement du combo), dépassement réel en autoplay → « +3,900 » animé (104 à 106), `animationstart` recordBeat/recordRing et son de record comptés une seule fois après plusieurs secondes ; 4 tests ajoutés (80 au total).
- **Défi du jour** : un seul défi par date locale, identique pour tous sans serveur (`dailyChallengeForDate` : morceau, difficulté et objectif tirés par RNG déterministe). Carte compacte en tête de la liste des morceaux : objectif, morceau · difficulté, état « À faire / Réussi / Raté » et 7 points d'historique. Un clic lance directement le morceau ; seuls les résultats sur le couple morceau + difficulté exact sont enregistrés (réussi ou raté, une entrée par jour, 7 derniers jours ; un succès reste acquis, un autre morceau ne compte pas). Toast court sur l'écran de résultats (« Défi du jour réussi / manqué »). Vérifié en navigateur : carte 844×390, 667×375 et 568×320 (aucun débordement), clic → partie Sugar Rush·Facile, échec → état « Raté » + point rouge, réussite → « Réussi » + point vert, historique unique ; captures 92 à 97 dans `shots/`. 4 tests ajoutés.
- **Ressenti de jeu (timing et lisibilité)** : le délai codeur MP3 (1105 échantillons, ~25 ms) conservé par le décodeur Web Audio est sauté au démarrage quand le tampon décodé dépasse la durée du chart ; le premier temps de « Sugar Rush » passe ainsi de +24,7 ms à −0,4 ms par rapport au temps 0 du chart. Parties complètes automatiques sur « Aurora Drift » Normal (232/232 PERFECT), « Sugar Rush » Expert (475 PERFECT, 10 MISS volontaires), « Neon Orbit » Difficile (351/351 PERFECT) : dérive nulle entre début, milieu et fin (moyennes 7 à 9 ms selon les tiers, 60 FPS), aucun pic de latence d'horloge. Les bursts de hit sont plus discrets et dessinés sous les notes, le flash plein écran est réduit : les orbes restent lisibles dans les drops denses Expert sur 667×375 et 568×320, sans masquer le HUD, le combo, le score ni le jugement MISS/PERFECT. Captures 70 à 83 dans `shots/`.

Le plan de tests détaillé et les résultats sont dans [`docs/TEST_PLAN.md`](docs/TEST_PLAN.md).

---

## 8. Fonctionnalités restant à développer

Le jeu est complet et jouable de bout en bout. Les axes suivants sont des extensions possibles, hors périmètre de cette version :

- **Classements en ligne et comptes cloud** : aujourd'hui tout est local ; pas de serveur, pas de synchronisation multi-appareils, pas de classements mondiaux.
- **Achats réels / publicité** : aucune monétisation ; les pièces ne s'obtiennent qu'en jouant (pas de pay-to-win).
- **Éditeur de charts intégré** : les charts s'ajoutent par le pipeline Python ou à la main selon `docs/CONTENT_SPEC.md`.
- **Contenu supplémentaire** : 6 morceaux et 4 thèmes ; l'architecture permet d'en ajouter sans toucher au moteur.
- **Export natif Android / iOS** : la version mobile est une PWA installable ; un empaquetage Capacitor / TWA est décrit dans `docs/MOBILE_BUILD.md` mais non fourni.
- **Accessibilité avancée** : pas de navigation complète des menus au clavier ou à la manette, pas de mode daltonien dédié. La latence de sortie audio est compensée automatiquement (`AudioContext.outputLatency`, plafonnée à 500 ms) ; l'offset manuel et la calibration en 8 clics restent disponibles pour affiner.
- **Langues** : français et anglais uniquement.
- **Mode entraînement** : pas de boucle libre sur une section précise.
- **Tests automatisés de bout en bout** : la campagne Playwright a été menée manuellement ; aucun script E2E n'est versionné dans le dépôt.
- **Validation sur appareils physiques** : aucun téléphone réel n'était connecté à l'environnement de développement ; les tests tactiles, audio, PWA et hors-ligne ont été menés en émulation mobile Chromium. Restent à confirmer sur un vrai téléphone : l'installation depuis l'écran d'accueil, le rendu sonore à l'oreille, l'orientation verrouillée en mode installé et le comportement Safari iOS.

---

## 9. Documentation

- [`docs/TECHNICAL_DESIGN.md`](docs/TECHNICAL_DESIGN.md) — règles de jeu, formules, économie, système de fichiers, réglages.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture logicielle, flux de données, horloge audio, rendu, sauvegarde.
- [`docs/TEST_PLAN.md`](docs/TEST_PLAN.md) — stratégie de test, couverture, campagne réelle, résultats.
- [`docs/MOBILE_BUILD.md`](docs/MOBILE_BUILD.md) — build, déploiement, installation PWA, empaquetage natif.
- [`docs/CONTENT_SPEC.md`](docs/CONTENT_SPEC.md) — contrat de contenu (format des charts, grille musicale, règles de validation).

---

## 10. Crédits

- Direction artistique et assets : pack `PULSE_ASSETS` (polices Unbounded, Outfit, Manrope, Sora sous licence SIL OFL 1.1).
- Musiques et charts : originales, synthétisées par le pipeline `tools/content/` (aucun sample, aucun morceau commercial).
- Jeu : PULSE Sound Lab — version 1.0.0.
