# PULSE — Architecture

Ce document décrit l'organisation du code, les responsabilités de chaque module et les flux de données entre le gameplay, l'audio, le rendu, la progression et l'interface.

## 1. Vue d'ensemble

```
┌──────────────────────────── UI (DOM / CSS) ────────────────────────────┐
│  App (routeur, thème, services)                                        │
│   ├─ LoadingScreen   ├─ HomeScreen      ├─ SongSelectScreen            │
│   ├─ GameScreen ─────┤  ResultScreen    ├─ CollectionScreen            │
│   ├─ ChallengesScreen├─ ProfileScreen   └─ SettingsScreen              │
└──────┬───────────────────────┬──────────────────────────┬──────────────┘
       │                       │                          │
┌──────▼────────┐     ┌────────▼─────────┐       ┌────────▼─────────────┐
│  AudioEngine  │     │  GameplayEngine  │       │  Renderer + VfxSystem│
│  (Web Audio)  │◄────┤  driven by audio │──────►│  (Canvas 2D)         │
│  Sfx          │     │  clock + input   │       │  sprites, particules │
└───────────────┘     │  ScoreSystem     │       └──────────────────────┘
                      └────────┬─────────┘
                               │ résultats
                      ┌────────▼─────────┐     ┌──────────────────────┐
                      │  PlayerState     │────►│  localStorage        │
                      │  (progression)   │     │  pulse.save.v1       │
                      └────────┬─────────┘     └──────────────────────┘
                               │
        Catalog (songs.json, charts) · challenges · cosmetics · Settings
```

Le gameplay, l'audio et le rendu sont **indépendants** :

- `GameplayEngine` ne connaît ni le DOM, ni le canvas, ni Web Audio. Il reçoit un temps en secondes et des appuis de pads.
- `AudioEngine` ne connaît pas le gameplay : il expose une horloge (`clock()`) et des contrôles de lecture.
- `Renderer` lit l'état des notes et le temps, mais n'écrit jamais dans le moteur.
- `PlayerState` ne dépend pas de l'UI ; il persiste via `JsonStore`.

## 2. Modules

| Module | Fichiers | Rôle |
|---|---|---|
| **Core** | `src/core/types.ts`, `utils.ts`, `Storage.ts`, `Assets.ts` | Types partagés, fonctions pures (formatage, easing, hash, RNG déterministe, couleurs), `JsonStore` sécurisé, cache et préchargeur d'images |
| **Audio** | `src/audio/AudioEngine.ts`, `Sfx.ts` | Contexte Web Audio, gain musique/effets, compresseur, chargement/décodage/cache des morceaux, source unique, horloge, compensation du délai codeur MP3, pause/reprise, fin de morceau avec fondu et arrêt réel, aperçus HTMLAudio, effets sonores synthétisés |
| **Chart / Timeline** | `src/gameplay/ChartRuntime.ts`, `src/content/Catalog.ts` | Validation et développement des charts (`double` → 2 taps liés), catalogue des morceaux, chargement JSON |
| **Gameplay** | `src/gameplay/GameplayEngine.ts`, `InputManager.ts` | Machine à états des notes (pending / holding / sliding / done), jugement, combo, gestion des pointeurs, multitouch et clavier |
| **Scoring** | `src/gameplay/ScoreSystem.ts` | Score déterministe, multiplicateurs, précision, rangs, score maximum |
| **Settings** | `src/settings/Settings.ts` | Réglages persistés (`pulse.settings.v1`), assainissement, facteurs VFX / particules / DPR |
| **Progression** | `src/progression/PlayerState.ts`, `challenges.ts`, `cosmetics.ts` | Sauvegarde joueur, récompenses, niveaux, boutique, équipement, succès, défis quotidiens et défi du jour, catalogue cosmétique |
| **Rendu** | `src/render/Renderer.ts`, `VfxSystem.ts` | Décor synchronisé au BPM, piste, anneaux, orbes, traînées, HOLD/SLIDE/DOUBLE/SPECIAL, spritesheets, particules, secousses, flashs |
| **UI** | `src/ui/App.ts`, `dom.ts`, `i18n.ts`, `screens/*.ts`, `styles/*.css` | Routeur d'écrans, composants DOM, traductions FR/EN, styles responsive paysage |
| **PWA** | `public/manifest.webmanifest`, `public/sw.js`, `src/main.ts` | Installation, plein écran paysage, précache de la coquille et des fichiers hachés, préchargement en arrière-plan des musiques et visuels (hors-ligne complet) |

## 3. Flux d'une partie

1. `SongSelectScreen` appelle `app.navigate('game', { songId, difficulty })`.
2. `GameScreen.mount()` construit le HUD et les overlays, crée le canvas, puis `init()` :
   - lit `Catalog` et `settingsStore` ;
   - crée `GameRenderer` + `VfxSystem`, `InputManager` ;
   - lance en parallèle le chargement du chart (`freshChart`), du morceau (`audio.loadTrack`) et des images (`images.preload`), borné à 15 s (`LOAD_TIMEOUT_MS`) ; l'écran de chargement propose **Retour** (et Échap), et un échec ou un retard affiche l'overlay d'erreur avec **Réessayer** et **Retour aux morceaux** ;
   - crée `GameplayEngine` avec les notes neuves et un `ScoreSystem` neuf ;
   - passe l'état à `ready`.
3. Si le contexte audio est déjà `running` (geste utilisateur lors de la navigation), `beginPlay()` démarre automatiquement. Sinon l'overlay « Touchez pour commencer » appelle `onStartTap()` → `ensureContext()` → `beginPlay()`.
4. `beginPlay()` appelle `audio.startTrack(url, 2.4, duration)` : l'horloge du chart vaut `-2.4 s` pendant le décompte, `0` au premier temps audible.
5. Chaque frame (`requestAnimationFrame`) :
   - `time = audio.clock() - offsetSec` ;
   - `engine.update(time)` (MISS automatiques, fins de HOLD, expiration des SLIDE) ;
   - rendu Canvas avec `renderer.render(time, dt, engine.notes, meta)` ;
   - HUD mis à jour à partir de `engine.snapshot()`.
6. Les entrées (`InputManager`) appellent `engine.pressPad / releasePad / movePointer` avec `getTime()` = même horloge.
7. `engine` émet `onJudge`, `onHoldStart`, `onSlideStart`, `onComboBreak` : `GameScreen` déclenche les effets (particules, secousses, anneau, jugement, son, combo).
8. À `time >= endAt` : `finish()` appelle `audio.fadeOutAndStop(0.3)` (fondu et arrêt de la source programmés dans le graphe audio, donc indépendants du changement d'écran), construit `PlayResult`, appelle `player.completeTutorial()` ou `player.recordPlay()`, puis navigue vers `ResultScreen` (`replace: true`).

### Pause, reprise, recommencer, quitter

- **Pause** (`Échap`, `P`, bouton HUD, onglet masqué, ou perte de focus audio `statechange` / `interrupted`) : `input.releaseAll()` relâche les pointeurs et touches encore actifs (un HOLD relâché avant sa fin devient donc MISS, un HOLD dans la grâce de 140 ms est validé ; aucun HOLD ne peut être validé sans doigt après la reprise), puis `audio.pause()` (`ctx.suspend()`), arrêt de la boucle rAF, overlay affiché, Wake Lock relâché. L'horloge audio étant figée, le temps de jeu ne bouge pas. La reprise (`audio.resume()`, bornée à 800 ms) garde l'overlay et affiche un message si le navigateur refuse de réactiver le contexte ; si la reprise en attente aboutit trop tard, le contexte est re-suspendu pour que la musique ne joue jamais sous l'écran de pause. Un seul appel de reprise peut aboutir à la fois (`resuming`).
- **Reprise** : `audio.resume()` (`ctx.resume()`), la boucle redémarre. Si l'onglet est masqué pendant la reprise, le contexte est re-suspendu et le jeu reste en pause.
- **Démarrage en arrière-plan** : si l'onglet est masqué au moment où `beginPlay()` passe en `playing`, la partie est immédiatement mise en pause.
- **Recommencer** : arrêt du morceau, `ctx.resume()` dans le geste de clic, navigation `replace` vers une nouvelle instance de `GameScreen` (nouveau chart, nouveau score).
- **Quitter** : arrêt audio, retour à la sélection ou à l'accueil (tutoriel).

## 4. Horloge audio et synchronisation

- Un seul morceau est joué via un `AudioBufferSourceNode` créé par `AudioEngine.startTrack()`. Un jeton (`startToken`) invalide les démarrages en attente dès qu'un nouveau `startTrack()`, `stopTrack()` ou `fadeOutAndStop()` survient ; l'ancienne source est arrêtée et détachée avant d'en créer une nouvelle, et une lecture obsolète lève une erreur `AbortError` sans créer de source. `fadeOutAndStop()` programme le fondu et `src.stop(fin)` dans le graphe audio ; `onended` libère la source et restaure le gain musique.
- `startedAt = ctx.currentTime + leadIn` ; `src.start(startedAt, trim)` programme la lecture. `trim` vaut `1105 / 44100` s (~25 ms) quand le tampon décodé est plus long que la durée du chart : les MP3 sans étiquette gapless conservent le délai codeur LAME au début, et ce saut le retire pour que le temps 0 du chart tombe sur le premier temps. Si le décodeur a déjà retiré ce délai (tampon à la durée du chart), `trim = 0`. `clock() = ctx.currentTime - startedAt`. Pendant une pause, `ctx.suspend()` fige `currentTime` : l'horloge et les notes reprennent exactement au même endroit.
- `leadIn = 2.4 s` (constante `LEAD_IN` de `GameScreen`). Pendant le décompte, `time` est négatif : les premières notes approchent déjà.
- **Offset de synchronisation** : `chartTime = audio.clock() − offsetMs / 1000 − chart.offset`. L'offset joueur (réglages, ms) et l'offset initial du chart (`offset`, secondes, 0 par défaut) s'ajoutent ; une valeur positive retarde les notes et les jugements. L'horloge audio, elle, n'est jamais modifiée.
- **Latence de sortie** : `audio.clock()` retire aussi `AudioContext.outputLatency` (plafonnée à 500 ms) pour que les notes visuelles et les jugements correspondent au son réellement entendu (haut-parleur du téléphone, Bluetooth).
- **Calibration** : 8 clics espacés de 0,75 s sont programmés dans le futur (`ctx.currentTime + délai`) et joués par `Sfx`. Chaque appui enregistre `delta = ctx.currentTime - beat`. La recommandation est la moyenne des deltas, arrondie en ms et bornée à ±200 ms.
- Le rendu ne pilote jamais la synchronisation : même si une frame est en retard, `engine.update(time)` et le rendu utilisent tous deux l'horloge audio. Un `dt` seulement visuel est passé au rendu pour les animations.
- `AudioEngine.loadTrack()` garde au plus 2 `AudioBuffer` décodés en mémoire (environ 35 Mo de PCM par morceau) et libère le plus ancien.
- `ensureContext()` et `startTrack()` bornent les appels à `ctx.resume()` par une course de 300 ms : le chargement ne peut pas rester bloqué si le navigateur exige un geste utilisateur. Si le contexte reste suspendu, `beginPlay()` annule la source, revient à l'overlay « Touchez pour commencer » et affiche un message ; aucune lecture fantôme n'est laissée.

## 5. Entrées

`InputManager` (sur le canvas de jeu) :

- **Tactile / souris** : `pointerdown` → `pressPad(pad, t, pointerId)` ; `pointermove` → `movePointer(pointerId, nouveauPad, t)` ; `pointerup` / `pointercancel` / perte de capture → `releasePad(pad, t, pointerId)`.
- La géométrie du canvas est mise en cache par `renderer.padFromX(clientX)`. La capture de pointeur (`setPointerCapture`) est utilisée lorsqu'elle est disponible.
- **Clavier** : `D F J K` → pads 0..3 avec des identifiants virtuels `100 + pad`. `e.preventDefault()` et anti-répétition. Les événements sont ignorés dans les champs de saisie. `blur` relâche les touches maintenues.
- **Multitouch** : chaque pointeur possède sa propre entrée ; un DOUBLE se joue avec deux pointeurs simultanés ; un SLIDE se termine par `pointermove` vers le pad cible ou par un second pointeur qui touche la cible.
- `releaseAll()` est appelé à la pause pour convertir les HOLD/SLIDE en cours en jugements cohérents.
- Un `onPadTouch(pad)` alimente uniquement le retour visuel de l'anneau (aucun jugement).

## 6. Rendu et effets

`GameRenderer` (Canvas 2D, `devicePixelRatio` plafonné par le réglage qualité : 2 / 1,5 / 1) :

- **Géométrie** : rail horizontal à `railY ≈ 0,725 × H`, quatre pads répartis à 20 / 40 / 60 / 80 % de la largeur (écartés des bords et adaptés aux safe-areas), taille des orbes et des anneaux proportionnelle à la hauteur. `setLargeTargets(true)` agrandit anneaux et orbes.
- **Décor** : fond du morceau ou fond cosmétique, voile dégradé, bulles/particules ambiantes, pulsation au tempo (BPM du chart), onde de choc SPECIAL, vignette de rupture de combo.
- **Notes** : orbe (skin équipée), traînée (cosmétique), lien DOUBLE, repère SPECIAL, ruban HOLD (avec progression et tête active), flèche/rail SLIDE ; états actifs distincts.
- **Réception** : anneau (cosmétique ou `hit_ring_01`), halo, flash d'impact (VFX cosmétique), ouverture de l'anneau à l'approche.
- **Jugements** : images `judgment_*.png`, delta en ms pour PERFECT/GREAT/GOOD.
- **VfxSystem** : 260 particules préallouées (pool sans allocation par impact), spritesheets (anneau, burst parfait, flamme de combo, onde de choc, éclat de cristal), images de burst, ripples, flash, secousses. `drawBack()` est appelé avant les notes : bursts, particules et ripples passent sous les orbes pour ne jamais masquer la lecture ; `drawOverlay()` est appelé après les notes pour le flash léger et la vignette de rupture de combo. Les bursts et le flash sont dimensionnés pour rester lisibles enchaînés à haute densité, les effets spéciaux gardent une taille supérieure. Le nombre de particules et l'intensité sont réduits par `particleFactor` et `intensity` issus des réglages ; `reduceMotion` atténue secousses et zoom.
- **HUD** : score, précision, écart avec le record (`.hud-score-delta`, masqué sans record), combo et badge de multiplicateur (`combo_badge_x2..5.png`), barre de progression, titre, bouton pause. Le HUD est en DOM au-dessus du canvas.

## 7. Progression et sauvegarde

- `PlayerState` détient `PlayerSave` (schéma dans `src/core/types.ts`). Clé : `pulse.save.v1`.
- `JsonStore` encapsule `localStorage` : lecture JSON tolérante aux erreurs, écriture avec repli mémoire en cas de quota ou de stockage bloqué.
- `load()` réassainit tout : nombres finis et positifs, listes d'éléments valides, équipement possédé et cohérent avec sa catégorie, records valides, succès connus, objectifs quotidiens du jour ou régénérés, historique du défi du jour (dates valides, doublons fusionnés en conservant le succès, 7 entrées maximum).
- **Écriture** : `save()` est appelée après chaque action (partie terminée, tutoriel, achat, équipement, réclamation, renommage, reset).
- **Succès** : `evaluateAchievements()` recalcule les métriques, détecte les nouveaux succès, débloque les cosmétiques et badges associés. La réclamation des pièces reste explicite (`claimAchievement`).
- **Défis quotidiens** : `dailyDefsForDate(date)` tire 3 objectifs (un par groupe) avec un RNG déterministe semé par la date locale ; `refreshDaily()` les renouvelle au changement de jour.
- **Écart avec le record en direct** : `GameScreen` lit le record existant via `getRecord(song.id, difficulty)?.bestScore` au chargement (jamais pour le tutoriel) ; `recordDeltaDisplay(score, bestScore)` dans `src/core/utils.ts` renvoie `null` sans record utilisable (`bestScore <= 0`), sinon `{ delta, text, state }` avec `state` = `ahead` / `behind` / `even`. Le badge `.hud-score-delta` vit dans `.hud-score-meta` à côté de la précision et n'apparaît qu'à partir du temps 0. Au premier passage en `ahead`, `recordBeaten` déclenche une seule fois l'animation `recordBeat` + `recordRing` et le son `record` ; les animations sont coupées par `reduce-motion`.
- **Défi du jour** : `dailyChallengeForDate(date)` tire un seul défi (morceau, difficulté Facile/Normal/Difficile, objectif parmi Sans MISS / Précision ≥ 90 % / Rang A ou mieux / Score ≥ 80 %) avec un RNG déterministe semé par la date locale : même défi pour tous, sans serveur. `SongSelectScreen` affiche une carte compacte en tête de la liste ; un clic lance directement le morceau. Dans `recordPlay()`, `recordDailyChallenge()` évalue `dailyChallengeSuccess()` uniquement si le morceau et la difficulté correspondent, puis ajoute ou met à jour l'entrée du jour (`{ date, success }`, le succès reste acquis) et garde les 7 derniers jours. `dailyChallengeHistory` est la seule donnée stockée ; le résultat affiche un toast court.
- **Achats** : `buyItem()` vérifie l'existence, la possession et le solde ; `equipItem()` vérifie la possession et la catégorie (les badges ne s'équipent pas).
- **Reset** : `resetProgress()` crée une sauvegarde neuve en conservant le pseudo ; les réglages ne sont pas touchés.

## 8. Interface et thème

- `App` est un routeur minimal : `navigate(name, params, { replace })` démonte l'écran courant, vide la racine, instancie le nouvel écran (`createScreen`) et appelle `mount(root, { app, params })`. Un jeton de navigation annule les montages asynchrones obsolètes.
- `applyTheme()` applique les variables CSS `--accent`, `--accent-2`, `--menu-bg` du thème équipé ; `applyLocalAccent()` permet à un écran (jeu, fiche morceau) d'utiliser les couleurs du morceau.
- Chaque écran est autonome : il construit son DOM avec les helpers `el()`, `icon()`, `toast()`, s'abonne au clavier si nécessaire et nettoie dans `unmount()`.
- Les textes passent par `t(clé, params)` ; `loc({fr, en})` choisit la langue active. Le HTML porte `lang` et la classe `reduce-motion`.
- CSS : trois feuilles (`main.css` base et composants, `game.css` HUD/jeu/résultats, `screens.css` menus). Mise en page fluide en `clamp()`/`vh`/`vw`, media queries de hauteur pour les petits écrans paysage, zones sûres `env(safe-area-inset-*)`, overlay « Tourne ton téléphone » en portrait.

## 9. Contenu

- `public/content/songs.json` décrit les morceaux et le tutoriel. Chaque difficulté référence un fichier de chart et un niveau.
- `Catalog` charge le catalogue, met en cache les JSON et renvoie des charts frais (`parseChart`) à chaque partie.
- `parseChart()` valide les types, pads, doubles et trie les notes ; un DOUBLE devient deux notes `tap` liées (`linkedId`, `part`). Chaque chart déclare aussi son `offset` initial et ses `sections` musicales (bornes en mesures et en secondes), disponibles pour la progression et de futurs événements.
- Le pipeline Python (`tools/content/`) génère musiques (synthèse numpy/scipy → MP3 lameenc), charts (alignés sur la grille musicale de 46 mesures) et `songs.json`. `validate_content.py` vérifie le contrat `docs/CONTENT_SPEC.md`.
- Ajouter un morceau : ajouter la définition dans le générateur (ou à la main dans `songs.json` + un chart conforme), placer les fichiers dans `public/content/`, lancer `validate_content.py` et `npm test`. Aucun code de gameplay n'est à modifier.

## 10. PWA et performances

- `main.ts` enregistre `./sw.js` uniquement en production (`import.meta.env.PROD`), puis envoie `PULSE_WARM` au worker (sauf `saveData`/2G) et demande `navigator.storage.persist()`.
- Le service worker `pulse-v5` précache à l'installation la coquille (page servie par `/` sous forme de réponse 200 non redirigée, manifest, icônes, apple-touch-icon, polices, `songs.json`, 7 musiques du tutoriel, 25 charts), puis les fichiers `assets/index-*.js|css` référencés par `index.html`. Le préchargement en arrière-plan complète ensuite les 7 musiques et ~140 visuels (kit UI, fonds, spritesheets, particules, cosmétiques par défaut, récompenses, polices, icônes). Navigations et JSON sont en réseau d'abord avec repli cache ; le reste est en cache d'abord. `/cdn-cgi/` n'est pas intercepté.
- Le bundle de production est petit (≈ 52 kB gzip JS, 16 kB gzip CSS) ; les gros assets (fonds WebP, PNG d'orbes, MP3) sont préchargés en arrière-plan ou chargés à la demande puis mis en cache.
- En jeu, les seules allocations par frame sont limitées au rendu ; les particules sont préallouées (pool de 260), les notes sont des objets stables créés une fois par partie. Les réglages de qualité et d'accessibilité réduisent le nombre de particules, le DPR et les mouvements.
- **Qualité adaptative** : `GameScreen` mesure les FPS réels en fenêtres de 2,5 s après le décompte. Sous 50 FPS, il passe le DPR à 1 et réduit particules/intensité (0,6/0,7) ; sous 42 FPS à la fenêtre suivante, il réduit encore (0,3/0,5).
- **Appareil mobile** : `AudioEngine` configure `navigator.audioSession.type = 'playback'` (iOS), déverrouille la sortie par un buffer silencieux dans le geste, et `GameScreen` demande un Screen Wake Lock pendant la partie (relâché en pause, fin ou perte de visibilité).

## 11. Points d'extension prévus

- **Nouveaux types de notes** : ajouter le type dans `SourceNoteType`, `ChartRuntime.parseChart`, `GameplayEngine` et `Renderer`.
- **Nouveaux cosmétiques** : ajouter l'entrée dans `cosmetics.ts` (asset dans `public/assets/pulse/Cosmetics/...`). Les tests vérifient l'existence des fichiers.
- **Nouvelles langues** : ajouter un dictionnaire dans `i18n.ts` et étendre `Language`.
- **Classements / cloud** : `PlayerState` isole déjà les écritures ; un adaptateur distant pourrait s'abonner à `save()`.
