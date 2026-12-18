# PULSE — Plan de tests et résultats

## 1. Stratégie

| Niveau | Outil | Ce qui est vérifié |
|---|---|---|
| Statique | `tsc --noEmit` (TypeScript strict) | Types de tout `src/` et `tests/` |
| Unitaire / intégration | Vitest 5, environnement Node | Score, timing, moteur de notes, charts, progression, économie, sauvegarde, réglages, catalogue cosmétique, cohérence du contenu et des assets |
| Contenu | `tools/content/validate_content.py` | Contrat `CONTENT_SPEC.md` : audio, charts, densité, structure |
| Build | `npm run build` | Bundle de production, chemins relatifs, taille |
| Navigateur réel | Chromium piloté par Playwright | Parcours complets (tutoriel, morceau entier, tactile, pause, boutique, réglages, persistance) et mises en page |
| Manuel (à faire sur appareil) | Téléphone / tablette | Installation PWA, ressenti audio réel, latence Bluetooth, rotation physique |

Commande unique pour les tests automatisés :

```bash
npm run typecheck && npm test && npm run build
```

## 2. Tests automatisés (Vitest)

5 suites, **80 tests**, tous verts au 18/12/2026 (durée ~1,5 s).

### `tests/score-engine.test.ts`

- Multiplicateurs de combo (×1, ×2, ×3, ×4, ×5) et bornes exactes (9/10, 24/25, 49/50, 99/100).
- Rangs C → SSS et seuils (72, 82, 90, 95, 98), comparaison `rankAtLeast`.
- Score maximum déterministe avec multiplicateurs et bonus SPECIAL.
- Système de score : séquence parfaite = score max, combo, combo max, précision pondérée, full combo, all perfect, rupture de combo sur MISS, déterminisme (même entrée → même instantané).
- Fenêtres de jugement aux bornes ±48 / ±95 / ±140 ms.
- `ChartRuntime` : expansion DOUBLE en deux TAP liées, tri par temps puis pad, rejet des charts invalides (pad hors limites, double avec pads identiques, type inconnu).
- `GameplayEngine` :
  - TAP (delta enregistré, appui vide ignoré, MISS automatique après la fenêtre, appui tardif sans score) ;
  - HOLD (maintien complet, fin automatique, relâchement anticipé = MISS, grâce de 140 ms, glissement vers un autre pad = MISS, et non-régression : un HOLD relâché au moment de la pause reste MISS même après la fin théorique de la note) ;
  - SLIDE (glissement du même pointeur via un pad intermédiaire, arrivée par un second pointeur, expiration après la grâce de 240 ms, relâchement prématuré = MISS) ;
  - DOUBLE à deux pointeurs simultanés ;
  - SPECIAL (+500, compteur de spéciales, score max) ;
  - rappels `onJudge` et `onComboBreak`.
- **Autoplayer déterministe sur les 25 charts livrés** : chaque chart atteint `totalNotes` jugées, 100 % PERFECT, score = score maximum, rang SSS, full combo et all perfect.

### `tests/progression.test.ts`

- Sauvegarde neuve : valeurs, 7 cosmétiques par défaut, 3 objectifs quotidiens, succès initialisés.
- Courbe de niveaux (400 + 140 × (n − 1)), progression, borne 99.
- Tutoriel : récompense unique (+150 pièces, +80 XP), succès « Premier élan », réclamation unique.
- `recordPlay` : formules de pièces et d'XP, bonus première victoire / full combo / all perfect / nouveau record, niveau avant/après, succès complétés (16 définis), thèmes et badges débloqués, enregistrement du record, statistiques cumulées, environnement joué, objectifs quotidiens mis à jour.
- Rejeu plus faible : record conservé, bonus retirés, nombre de parties incrémenté, records séparés par difficulté.
- Résultats non terminés ou tutoriel ignorés.
- Succès Difficile (3 charts distincts) et Expert, badges et thème débloqués.
- Boutique : élément inconnu, solde insuffisant, déjà possédé, achat réussi, élément non achetable (thème, badge), équipement d'un élément possédé seulement, badge non équipable.
- Déblocage par succès et équipement d'un thème (identifiant, accents, fond).
- Fond : mode auto, achat + équipement, retour en auto.
- Pseudo : espaces supprimés, pseudo vide refusé, limite de 16 caractères.
- Quotidiens : déterminisme par date, 3 objectifs distincts, réclamation unique, solde, objectif non terminé, nouveau jour → nouveaux objectifs non réclamés ; `ensureDaily()` persiste le renouvellement (vérifié dans le stockage simulé).
- Défi du jour : un défi déterministe par date locale (même résultat au même jour, liste des morceaux identique au catalogue, difficulté et objectif valides, variété sur 30 jours) ; `dailyChallengeSuccess()` vrai uniquement sur le couple morceau + difficulté exact et si l'objectif est atteint (Sans MISS, précision ≥ 90 %, rang ≥ A, score ≥ 80 % du max), faux pour un autre morceau, le tutoriel ou un résultat non terminé ; `recordPlay` enregistre réussi/raté une fois par jour, conserve un succès acquis, ignore les autres charts, limite l'historique à 7 jours ; assainissement au chargement (dates invalides, doublons, plus de 7 entrées) et remise à zéro avec la progression.
- Persistance : aller-retour complet via un stockage simulé (pseudo, tutoriel, achat, équipement, record, succès réclamé, pièces, XP).
- Robustesse : JSON corrompu, sauvegarde étrangère (valeurs négatives, éléments inconnus, équipement non possédé, record invalide, succès inconnu) → assainissement ou sauvegarde neuve.
- Stockage qui lève des exceptions (quota / privé) → fonctionnement en mémoire.
- Réinitialisation : conservation du pseudo, remise à zéro complète.
- Écart avec le record en direct : `recordDeltaDisplay` renvoie `null` sans record utilisable (absent, 0 ou négatif), formate « +1,250 » en vert `ahead`, « -300 » discret `behind` et « 0 » `even` ; le record est stocké par couple morceau + difficulté, un rejeu plus faible le conserve et une autre difficulté n'a pas de record à comparer.
- Catalogue cosmétique : effectifs 20/10/10/10/10/4/6/6 (76 éléments, identifiants uniques), champs obligatoires, règles de déblocage cohérentes, aucun champ de gameplay, existence et taille de chaque fichier d'asset, badges liés à de vrais succès, noms d'impacts FR/EN, comptage des découvertes, 4 thèmes valides et fonds existants.

### `tests/content-assets.test.ts`

- Catalogue : 6 morceaux, 6 environnements distincts, fonds et MP3 présents (> 100 kB), 4 difficultés par morceau, tutoriel présent.
- Cohérence chart/morceau : BPM, durée, difficulté, niveaux strictement croissants.
- Difficulté progressive : densité strictement croissante par morceau, 5 types présents partout, spéciales non décroissantes, densité < 7 notes/s, experts avec beaucoup plus de doubles et de slides que les faciles.
- Validation des 25 charts : `noteCount` = notes jugées, `counts` = notes source, `offset` numérique borné, `sections` présentes (8 sections contiguës intro → outro couvrant les mesures 0 à 46 pour les morceaux, 1 section pour le tutoriel) avec noms FR/EN et bornes en secondes cohérentes, identifiants uniques, tri chronologique, notes dans la durée du morceau, HOLD/SLIDE avec pad valide et `end > time`, SLIDE `to ≠ pad` et durée 0,25–1,2 s, DOUBLE avec deux pads distincts, absence de conflit entre notes simultanées sur un même pad, absence de chevauchement sur un HOLD/SLIDE actif.
- Tutoriel : 9 notes jugées, 5 types, étapes couvrant TAP/HOLD/SLIDE/DOUBLE/SPECIAL, textes FR/EN, proximité d'une note.
- Assets : tous les sprites, images UI et particules référencés par `Assets.ts` existent ; polices et images `url(...)` du CSS existent ; manifest PWA (nom, plein écran, paysage, icônes existantes dont une maskable, apple-touch-icon), service worker et métadonnées `index.html`.
- Service worker : toutes les entrées de préchargement (`SHELL`, `MUSIC`, `CORE_ASSETS`) existent dans `public/`, les 25 charts et les 7 musiques sont listés ; aucune entrée fantôme.

### `tests/audio.test.ts`

Environnement Web Audio simulé (contexte, gains, sources, tampons factices) :

- `startTrack` remplace la source en cours (l'ancienne est arrêtée et détachée) : un seul lecteur actif.
- Un `startTrack` obsolète (chargement lent) est annulé sans créer de seconde source quand un démarrage plus récent survient.
- `fadeOutAndStop` programme le fondu et l'arrêt réel de la source dans le graphe audio (sans minuterie JS) ; `onended` libère la source et restaure le gain ; un nouveau morceau ou `stopTrack` annule un fondu en cours.
- Délai codeur MP3 : un tampon décodé plus long que la durée du chart démarre avec `offset = 1105 / 44100` s (~25 ms) sans décaler l'horloge ; un tampon déjà à la durée du chart démarre sans saut.
- Pause / reprise : l'horloge musicale est figée pendant la suspension et reprend exactement au même endroit.
- Reprise bloquée : `resume()` reste borné à 800 ms, reste en pause si le navigateur refuse, et suspend à nouveau le contexte si la reprise en attente aboutit trop tard.
- Audio bloqué avant la première interaction : `ensureContext()` rend un contexte suspendu sans bloquer (course de 300 ms).
- Volume musique et effets à zéro : gains à 0, fondu sans erreur, restauration à 0,8.

### `tests/settings-utils.test.ts`

- Formatage (entiers, score, temps, pourcentage, offset signé), bornes, interpolation, easings.
- Couleurs (hex → RGB, rgba, mélange).
- Hash, RNG déterministe, titres depuis slugs, clé de date locale.
- Réglages : valeurs par défaut, assainissement (bornes, valeurs invalides), mise à jour, persistance, abonnés, reset, facteurs VFX / particules / DPR selon qualité, intensité et réduction des mouvements.

## 3. Validation du contenu

`python tools/content/validate_content.py` vérifie la grille des 46 mesures, la durée réelle des MP3, le BPM, l'alignement des notes, les densités cibles, l'absence de conflits, les types et le tutoriel. Résultat attendu : `OK` (voir `public/content/build_report.json`).

## 4. Campagne navigateur réelle

Environnement : Chromium headless via Playwright sur le serveur de développement Vite, fenêtre cloud. Tailles testées : **1024×693** (bureau), **844×390**, **667×375** et **568×320** (paysage mobile). Événements clavier et `PointerEvent` synthétiques (l'API `InputManager` ne filtre pas `isTrusted`, comme pour tout périphérique réel).

| Scénario | Résultat observé |
|---|---|
| Premier lancement | Chargement → tutoriel « First Pulse » → overlay « Touchez pour commencer » → décompte → notes, HUD, consignes, jugements → fin automatique → résultat tutoriel. Sauvegarde : 150 pièces, 80 XP, tutoriel terminé, succès « Premier élan » |
| Accueil | Rendu complet (logo, hero, bouton Jouer, carte Continuer, objectifs du jour, 4 tuiles, profil, pièces), aucune erreur JS |
| Sélection des morceaux | Navigation par clic depuis l'accueil, 6 morceaux, 4 difficultés par morceau, fiche détaillée, record, mini-guide, boutons Lancer / Écouter un extrait |
| Partie complète clavier (Sugar Rush, Facile) | 107/107 PERFECT, score 355 500 = score max, SSS, full combo, all perfect, 3 notes spéciales ; 220 événements clavier programmés par rAF sur l'horloge audio ; fin automatique ; écran de résultats complet (617 pièces, 658 XP, niveau 2, 6 succès, 4 badges et 2 thèmes débloqués, nouveau record) ; sauvegarde vérifiée ; aucune erreur JS |
| Partie tactile multipoint (Aurora Drift, Normal, 24 premières secondes) | 33/33 PERFECT incluant TAP, HOLD, SLIDE au glissement, DOUBLE à deux pointeurs et SPECIAL ; 0 MISS ; aucun delta > 20 ms |
| Pause / Reprise | `Échap` et bouton HUD : état `paused`, contexte audio suspendu, overlay ; reprise : état `playing`, horloge qui reprend |
| Pause pendant un HOLD (vérifié après revue) | Appui sur `F` au début du HOLD du tutoriel, pause à mi-ruban, relâchement de `F` pendant la pause, reprise : la note est comptée MISS dès la pause (score 0, combo 0) et le reste après la fin théorique ; plus aucune validation sans doigt |
| Écran « Touchez pour commencer » | Bouton « Retour » et touche Échap : retour à la sélection, musique arrêtée ; capture de l'overlay relue |
| Scores sans zéro parasite (vérifié après revue) | Record 50 000 injecté dans la sauvegarde : fiche morceau « Score 50,000 », profil « 50,000 », accueil « Record 50,000 » ; aucun préfixe « 0 » |
| Badge possédé | Carte « Rookie » : « Possédé » (et non « Équipé »), pas de coche d'équipement |
| Libellé de niveau en anglais | « Lv. 2 » sur le bouton Jouer en mode EN, « Niv. 2 » en FR ; noms d'impacts traduits |
| Recommencer | Depuis la pause : nouvel état `playing` automatique, horloge revenue au décompte, score et compteurs remis à zéro |
| Quitter | Retour à la sélection, musique arrêtée |
| Collection | Achat de « Bubble Pop » (300 pièces), solde débité, toast, bouton passé à Équiper ; équipement, emplacement `particle` mis à jour, toast, bouton Équipé désactivé |
| Défis & succès | Réclamation de « Premier élan » (+150 pièces), toast, bouton disparu, solde mis à jour |
| Accueil — objectif quotidien | Bouton Récupérer → +160 pièces, bouton passé à Récupéré ; les autres objectifs restent récupérables |
| Profil | Édition du pseudo (« Nova »), sauvegarde locale et affichage mis à jour ; statistiques, badges, records |
| Réglages | Curseurs volumes et offset, segments intensité/qualité/langue, interrupteurs ; valeurs persistées ; test d'effet ; changement FR → EN → FR (textes mis à jour) |
| Calibration | 8 clics simulés à +40 ms : recommandation +49 ms, application : offset 49 ms enregistré, remise à 0 ms ensuite |
| Persistance | Rechargement complet : pièces 617, niveau 2, pseudo Nova, record Sugar Rush SSS, objectif réclamé conservé, morceau sélectionné avec record |
| Volume en jeu | Gain musique 0,80 → 0,40 → 0,80 appliqué pendant la lecture |
| Performance | 60,3 FPS moyens (121 frames en 2,0 s) en jeu, canvas 1019×690, DPR 1 |
| Téléphone simulé — démarrage audio | Chromium mobile 844×390, DPR 3, tactile, UA Android : état `ready`, contexte `suspended` → toucher de « Touchez pour commencer » → `playing`, contexte `running`, décompte puis musique |
| Téléphone simulé — son | Analyseur branché sur `musicGain` pendant la lecture : RMS 0,117, pic 0,386, durée décodée 24,03 s, horloge qui avance (0,995× temps réel) |
| Téléphone simulé — tactile (5 types) | Événements pointeur tactiles programmés par rAF sur le tutoriel : TAP, HOLD (maintien puis relâchement dans la grâce), SLIDE (glissement du même doigt vers la cible), DOUBLE (deux pointeurs simultanés), SPECIAL → 9/9 PERFECT, deltas de −1 à +20 ms, score 9 500, SSS, full combo |
| Téléphone simulé — pause | Bouton HUD touché : `paused`, contexte `suspended`, horloge figée (4,47 s → 4,47 s sur 500 ms) ; reprise touchée : `playing`, contexte `running`, horloge qui reprend ; HOLD en cours + pause : MISS immédiat et conservé après reprise |
| Téléphone simulé — 60 FPS et qualité adaptative | Rendu logiciel headless à DPR 2 (1680×776) : 49,4 FPS sur la première fenêtre → réduction automatique (DPR 1, canvas 844×390, particules 0,6, intensité 0,7) → 60,2 FPS (p95 16,8 ms) ; bridage CPU ×4 : premier palier puis second palier (particules 0,3, intensité 0,5) déclenché |
| PWA en ligne (HTTPS) | `Page.getAppManifest` sans erreur ; icônes 192/512/maskable décodées aux bonnes tailles, apple-touch 180 ; service worker `activated`, `controller=true` ; `Page.getInstallabilityErrors` : seul `in-incognito` (contexte privé de test) |
| Hors-ligne (première visite uniquement) | Service worker `pulse-v5` : 182 fichiers en cache après préchargement (5,3 s) — 7 musiques, 25 charts, 62 fichiers UI, 5 spritesheets, 12 particules, polices, JS/CSS hachés ; coupure réseau → rechargement en 1,0 s servi par le worker, tutoriel jouable avec musique (RMS 0,123), note PERFECT, 0 requête en échec, 0 erreur console |
| Mises en page | 1024×693, 844×390, 667×375 : aucun débordement horizontal ; captures de chaque écran relues ; collection en 8 onglets sur une ligne, grilles adaptatives ; profil et réglages défilent verticalement si besoin |
| Tutoriel rejoué depuis les Réglages | Lancement du tutoriel, pause, « Passer le tutoriel » → retour à l'accueil, audio arrêté |

Aucune erreur JavaScript non gérée n'a été relevée pendant ces scénarios (`window.__errors` vide).

### Défauts trouvés et corrigés pendant la campagne

- Badge « 0 » parasite sur la tuile Collection de l'accueil.
- Logo d'accueil trop petit et peu lisible → logo principal officiel sur fond sombre.
- Placeholder `{n}` non remplacé dans « Parties » sur la fiche morceau.
- « Niv. » en dur dans l'en-tête des Réglages en anglais.
- Boutons « Récupérer » animés par `transform` (cible mouvante) → pulsation lumineuse sans déplacement.
- Onglets Collection coupés sur mobile → barre d'onglets pleine largeur, compteurs masqués en petit écran.
- « Recommencer » depuis la pause demandait un second appui (contexte audio encore suspendu) → reprise du contexte dans le geste de clic et garde de 300 ms dans `startTrack`.
- Noms d'impacts VFX non traduits en anglais → `nameEn` + helper `cosmeticName`.
- Espacement de l'en-tête des écrans de menu resserré.
- **Revue de qualité** : pause pendant un HOLD (le clavier n'était pas relâché par `InputManager.releaseAll()`, un HOLD pouvait être validé sans touche après reprise) ; zéros parasites de `formatScore` sur les écrans de résultats, fiche morceau, profil et accueil ; « Niv. » en dur en anglais ; overlay « Touchez pour commencer » sans retour ; objectifs quotidiens non rafraîchis sur l'accueil après minuit ; badges affichés « Équipé » ; texte « 4 gestes » du tutoriel ; champs `offset` et `sections` ajoutés aux charts (types, pipeline Python, validation, documentation).
- **Mise en ligne HTTPS et tests mobile/PWA** :
  - hors-ligne cassé à la première visite (l'hébergeur redirige `/index.html` en 307 ; la réponse redirigée mise en cache était refusée pour les navigations) → réponse propre mise en cache sous `index.html` et `/`, nettoyage des réponses redirigées ;
  - JS/CSS hachés absents du cache hors-ligne lors de la première visite (chargés avant le contrôle du service worker) → détection et préchargement des fichiers `assets/index-*` depuis `index.html` ;
  - icônes PWA aux coins transparents pour l'icône « maskable » et apple-touch → icônes pleines générées depuis le master carré (192, 512, maskable 512, apple-touch 180) ;
  - offset du chart perdu au démarrage de la partie (`beginPlay` ne gardait que l'offset joueur) → offset chart réintégré ;
  - latence de sortie audio ignorée → `ctx.outputLatency` retirée de l'horloge (plafond 500 ms), mode silencieux iOS contourné (`navigator.audioSession.type = 'playback'`), déverrouillage audio par buffer silencieux ;
  - reprise de pause bloquée si le navigateur refusait `resume()` → reprise bornée à 800 ms, maintien de l'overlay de pause et message si le contexte reste suspendu ; démarrage refusé si le contexte n'est pas `running` ; pause automatique sur perte de focus audio (`statechange`) ; lecture d'échantillon des aperçus musicaux sur iOS après `loadedmetadata` ;
  - écran qui s'éteint pendant un long morceau → Screen Wake Lock demandé en jeu et relâché en pause/fin ;
  - FPS insuffisants sur téléphone en qualité haute → qualité adaptative en fenêtres de 2,5 s après le décompte (deux paliers : DPR 1 + effets 0,6/0,7, puis 0,3/0,5) ;
  - hors-ligne partiel après la première visite → préchargement en arrière-plan de toutes les musiques, du kit UI, des fonds, particules, spritesheets, polices et cosmétiques par défaut (182 fichiers) ; réseau d'abord pour les JSON, cache d'abord pour les assets ; le beacon Cloudflare `/cdn-cgi/` n'est plus intercepté.
- **Passe proactive — écran de fin sur mobile paysage** :
  - à 844×390 et 667×375, les libellés de statistiques étaient tronqués (« PRÉCIS… », « MEILLE… ») et la carte des jugements affichait une barre de défilement inutile (filigrane débordant en bas) → mise en page compacte dédiée jusqu'à 900 px de large, filigrane contenu dans la carte, libellé « Combo max », boutons d'action agrandis (39–41 px de haut) ; captures 52 à 54 dans `shots/` (après) contre 50 et 51 (avant).
- **Passe — écart avec le record en direct** :
  - badge compact à côté de la précision : `-148,000` puis `-147,000` gris discret avec un record existant, masqué au premier essai (aucun record) et sur une autre difficulté ; `+3,900` vert avec animation `recordBeat` + anneau `recordRing` au dépassement, puis `+8,900` stable ; vérifié en navigateur à 844×390, 667×375 et 568×320 (captures 100 à 106), aucun chevauchement avec le combo ; comptage `animationstart` et son `record` à 1 après plusieurs secondes ; 80 tests OK.
- **Passe — défi du jour** :
  - défi unique déterministe par date locale (morceau + difficulté + objectif, sans serveur), carte compacte en tête de la sélection des morceaux avec état « À faire / Réussi / Raté » et 7 points d'historique ; clic → lancement direct du morceau ; toast court sur l'écran de résultats ; vérifié en navigateur : carte et états aux tailles 844×390, 667×375 et 568×320 (captures 92 à 97), clic → partie « Sugar Rush · Facile » conforme au défi du 18/12/2026, résultat raté → toast « Défi du jour manqué » + carte « Raté » + point rouge, résultat réussi → toast « Défi du jour réussi » + carte « Réussi » + point vert, un autre morceau ne modifie pas l'historique ; 76 tests OK.
- **Passe proactive — ressenti de jeu (timing et lisibilité)** :
  - synchronisation : l'analyse du signal décodé (analyse du tampon Web Audio, dérivée autour des temps forts) montre que les 6 MP3 + le tutoriel conservent le délai codeur MP3 de 1105 échantillons (~25 ms) : le premier kick de « Sugar Rush » arrivait à +24,7 ms du temps 0 du chart. `startTrack(url, leadIn, duration)` saute maintenant ce délai quand le tampon décodé dépasse la durée du chart ; vérifié dans le navigateur : source démarrée avec `offset = 0,025057 s`, kick ramené à −0,4 ms du temps théorique ; test unitaire ajouté. Parties complètes automatiques (appuis `PointerEvent` calés sur l'horloge audio) : « Aurora Drift » Normal 232/232 PERFECT, « Sugar Rush » Expert 475 PERFECT + 10 MISS volontaires pour le retour de raté, « Neon Orbit » Difficile 351/351 PERFECT ; moyennes des deltas par tiers début/milieu/fin : 7,3/9,1/8,6 ms, 7,0/7,1/7,5 ms et 9,0/8,1/8,7 ms (latence de dispatch rAF), soit aucune dérive ; 60 FPS constants, horloge à taux 1,00001 ;
  - lisibilité : dans les drops denses Expert (8 à 9 notes/s), les gros bursts blancs dessinés par-dessus les notes masquaient les orbes, les pads et le jugement sur 667×375 et 568×320. Les bursts sont réduits (205/140 u au lieu de 250/170 u, alpha 0,68/0,48), le flash PERFECT passe de 0,16 à 0,10, et `VfxSystem.drawBack()` est dessiné sous les notes tandis que `drawOverlay()` garde le flash et la vignette de rupture au-dessus. Vérifié par captures avant/après 73 à 79 → 80 à 83 : orbes et anneaux nets sous les impacts, jugement PERFECT/MISS lisible, score/combo/multiplicateur/barre de progression entièrement visibles à 667×375 et 568×320 ;
  - courbe de difficulté et jouabilité : densité jugée par section croissante et régulière (Facile ~1,1 note/s, Normal 2,2–4,5, Difficile 3,3–6,7, Expert 4,8–9,3 en drop), aucun moment ne demande 4 doigts simultanés (3 au maximum : deux HOLD + un TAP), aucun conflit de pad ou chevauchement HOLD/SLIDE (validé par les tests de contenu) ; les 485 notes de « Sugar Rush » Expert et les 351 de « Neon Orbit » Difficile sont toutes atteignables en timing parfait. Aucun rééquilibrage de chart nécessaire ;
  - la calibration existante (offset ±200 ms + 8 clics dans les Réglages) reste disponible et n'a pas été dupliquée dans le HUD ou la pause pour éviter d'alourdir l'écran.
- **Passe proactive — fiabilité audio et chargement** :
  - fin de morceau : le fondu était lancé mais sa minuterie d'arrêt était annulée au changement d'écran, et le gain restait au plancher du fondu → `fadeOutAndStop()` programme maintenant le fondu et `source.stop()` dans le graphe audio, `onended` libère la source et restaure le gain (0,8) ; vérifié en navigateur : source libérée, `isPlaying=false`, gain 0,8 sur l'écran de résultats, morceau suivant audible ;
  - relance / changement de morceau : `startTrack` invalide les démarrages en attente (jeton) et arrête l'ancienne source avant d'en créer une nouvelle ; clic de reprise bloqué contre les doubles appuis (garde `resuming`) ;
  - pause / reprise : une reprise lente restait « en attente » et pouvait relancer la musique sous l'écran de pause → le contexte est re-suspendu si la reprise aboutit après le délai de 800 ms ; reprise pendant que l'onglet passe en arrière-plan → contexte re-suspendu, jeu laissé en pause ; démarrage pendant que l'onglet est masqué → pause immédiate ; vérifié en navigateur : horloge figée (écart 0 ms pendant 0,9 s de pause et 0,7 s onglet masqué), reprise au même endroit (écart 41 ms sur la première image, latence du clic), relance depuis la pause → décompte à −2,0 s et son actif ;
  - audio bloqué avant interaction : vérifié avec un contexte forcé suspendu → overlay « Touchez pour commencer » + message « Impossible de démarrer l’audio. Touchez à nouveau. », aucune source ni lecture fantôme, puis démarrage normal une fois l'audio autorisé ;
  - chargement : délai maximal de 15 s, bouton **Retour** sur l'écran de chargement (et touche Échap), écran d'erreur avec **Réessayer** et **Retour aux morceaux** ; vérifié en navigateur : requête audio en échec → erreur + réessai concluant ; requête bloquée → message « Le morceau met trop de temps à charger. » après 14,9 s puis réessai concluant ; captures 60 à 68 dans `shots/`.

## 5. Ce qui n'a pas été vérifié

- **Téléphone physique** : aucun appareil réel n'est connecté à l'environnement de développement. Les tests « mobile » ont été faits en émulation Chromium (format 844×390, DPR 3, tactile, UA Android, bridage CPU). Restent non vérifiés sur un vrai appareil : l'installation depuis l'écran d'accueil (Android et iOS), le rendu sonore à l'oreille et le volume réel, la compensation Bluetooth réelle, l'orientation verrouillée en mode installé, les encoches et zones sûres physiques, le réveil d'écran (Wake Lock) et la rotation matérielle.
- **Écoute réelle** : le son ne peut pas être écouté dans l'environnement de test. La chaîne audio a été validée par l'état du contexte (`running`), un analyseur sur le bus musique (RMS/pic non nuls), l'évolution de l'horloge et la synchronisation des notes (deltas ≤ 20 ms sur des appuis calés sur l'horloge). Le rendu sonore des 7 MP3 et des effets n'a pas été vérifié à l'oreille.
- **Navigateurs autres que Chromium** : Safari iOS, Firefox, Samsung Internet non testés. Les correctifs iOS sont écrits d'après les contraintes connues de Safari (AudioSession, déverrouillage dans le geste, seek après `loadedmetadata`) mais non exécutés sur Safari. La compensation du délai codeur MP3 ne s'active que si le tampon décodé dépasse la durée du chart ; le comportement réel du décodeur Safari sur ces MP3 sans étiquette gapless reste à confirmer sur appareil (si Safari retire déjà ce délai, la compensation est nulle).
- **Installation PWA réelle** : le manifeste, les icônes et le service worker sont validés sur le site HTTPS (contrôles d'installabilité Chromium : seul `in-incognito` signale le contexte de test privé). L'installation effective par l'OS (invite « Installer l'application », lancement en plein écran) n'a pas été cliquée dans un navigateur non privé.
- **Mode avion matériel** : le hors-ligne a été simulé par la coupure réseau de Playwright (`context.setOffline(true)`) sur le site HTTPS, après préchargement complet. Un vrai mode avion n'a pas été activé sur téléphone.
- **Tests E2E versionnés** : la campagne Playwright a été exécutée manuellement ; aucun script n'est inclus dans le dépôt.
- **Export natif** : non réalisé.

## 6. Liste de contrôle pour une version mobile

1. Installer la PWA depuis Chrome Android (HTTPS) et vérifier le plein écran paysage et l'icône.
2. Lancer le tutoriel au doigt : TAP, HOLD (relâchement naturel), SLIDE au glissement, DOUBLE à deux pouces, SPECIAL.
3. Vérifier le son, la synchronisation à l'oreille, puis calibrer si nécessaire (Bluetooth).
4. Tester un morceau complet en Facile et en Normal, la pause (bouton + changement d'application), la reprise.
5. Vérifier 60 FPS perçus avec l'intensité complète et la qualité haute, puis en qualité basse sur un appareil modeste.
6. Tester un achat, un équipement, un objectif quotidien, un succès, le renommage, le rechargement de l'application (persistance).
7. Tester le mode avion après une première visite (coquille hors-ligne).
8. Vérifier le message de rotation en portrait et les zones sûres sur un écran à encoche.
