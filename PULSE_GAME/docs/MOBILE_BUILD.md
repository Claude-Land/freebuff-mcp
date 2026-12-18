# PULSE — Build et déploiement mobile

Ce document explique comment produire la version de production, la tester sur mobile, l'installer comme application (PWA) et, en option, l'empaqueter en application native Android ou iOS.

## 1. Produire le build

```bash
cd PULSE_GAME
npm ci
npm run build
```

`npm run build` exécute `tsc --noEmit` puis `vite build`. Le dossier **`dist/`** contient tout ce qu'il faut déployer :

```
dist/
├── index.html                 # chemins relatifs (base './')
├── assets/index-*.js          # ≈ 177 kB (51 kB gzip)
├── assets/index-*.css         # ≈ 79 kB (16 kB gzip)
├── assets/pulse/…             # 259 assets (44 Mo)
├── content/…                  # songs.json, 25 charts, 7 MP3 (12 Mo)
├── icons/icon-192.png, icon-512.png
├── manifest.webmanifest
└── sw.js
```

Tester le build en local :

```bash
npm run preview     # http://localhost:4174
```

En mode build, `main.ts` enregistre le service worker (`./sw.js`). Le service worker `pulse-v5` précache la coquille (page, manifeste, icônes, polices, `songs.json`, 25 charts, tutoriel) et les fichiers JS/CSS hachés dès l'installation, puis précharge en arrière-plan toutes les musiques et les visuels de jeu (182 fichiers au total, ~24 Mo) sauf en mode économie de données ou 2G. Le jeu est ainsi jouable hors-ligne dès la première visite, pour les 6 morceaux.

> Le son ne démarre qu'après un geste de l'utilisateur (politique des navigateurs). C'est pourquoi le tutoriel et les morceaux affichent un bouton / overlay de démarrage si le contexte audio n'est pas encore actif.

## 2. Déployer en HTTPS

### Instance en ligne actuelle

Le build de production est déployé et publié sur **Sites** (Cloudflare) à l'adresse :

- Prévisualisation publiée : <https://pulse-game-yb5kb0-preview.freebuff.site> (HTTPS, HTTP/2, service worker actif)
- Production : `https://pulse-game-yb5kb0.freebuff.site` (même code, à publier depuis le tableau de bord Sites)

Le déploiement utilise [`deploy/worker.js`](../deploy/worker.js) (Worker statique qui sert la binding `ASSETS`) et [`deploy/sites-manifest.json`](../deploy/sites-manifest.json) (`assetsDirectory: "../dist"`, `spa: true`). L'identifiant du site est conservé dans `deploy/site-id.txt`. Commandes :

```bash
cd PULSE_GAME && npm run build
# puis, depuis l'outil Sites du chat :
#   sites deploy siteId=<id> environment=preview manifestPath=PULSE_GAME/deploy/sites-manifest.json requestId=<nouvel id>
# Le dossier deploy/ fait partie du projet et doit être versionné avec lui.
```

Vérifications effectuées sur le site HTTPS : types MIME corrects (`text/html`, `text/javascript`, `application/manifest+json`, `application/json`, `audio/mpeg`, `image/png`), `sw.js` et `index.html` en `must-revalidate`, `index.html` redirigé en 307 vers `/` par l'hébergeur (géré par le service worker).

### Autres hébergements

La PWA exige **HTTPS** (sauf `localhost`). N'importe quel hébergement statique convient :

- **Netlify / Vercel / Cloudflare Pages** : dossier de publication `dist`, commande de build `npm run build`.
- **GitHub Pages** : publier le contenu de `dist/`. Le build utilise des chemins relatifs (`base: './'`), le jeu fonctionne donc aussi sous un sous-chemin (`https://utilisateur.github.io/mon-depot/`).
- **nginx / Apache** : servir `dist/` ; vérifier que `.webmanifest`, `.js` et `.mp3` sont servis avec les bons types MIME (`application/manifest+json` ou `application/json`, `text/javascript`, `audio/mpeg`).
- **itch.io** : uploader un zip de `dist/` en projet HTML5, orientation paysage, plein écran conseillé.

Recommandations de cache serveur : les fichiers `assets/index-*.js|css` peuvent être mis en cache longtemps (noms hachés) ; `index.html`, `songs.json`, `sw.js` et `manifest.webmanifest` doivent être revalidés (pas de cache long).

### Mise à jour

Après un nouveau déploiement, le service worker existant sert les anciens fichiers hachés tant que l'utilisateur n'a pas rechargé avec le nouveau `index.html` (réseau d'abord pour les navigations et les JSON, `skipWaiting` + `clients.claim`). Pour forcer une mise à jour propre du cache, changer la constante `CACHE` dans `public/sw.js` (`pulse-v5`).

### Stratégie hors-ligne (`public/sw.js`)

- **Installation** : précache de la coquille (page servie par `/`, manifeste, icônes, apple-touch-icon, polices, `songs.json`, 7 musiques du tutoriel et 25 charts), puis des fichiers `assets/index-*.js|css` et de l'icône référencés par `index.html`. La page est mise en cache sous forme de réponse 200 non redirigée (l'hébergeur redirige `/index.html` → `/`, ce qui rendrait une navigation hors-ligne invalide).
- **Préchargement en arrière-plan** : à l'ouverture, la page envoie `PULSE_WARM` au worker (sauf `saveData` ou 2G). Le worker télécharge séquentiellement 7 musiques + ~140 visuels (fonds, kit UI complet, badges, récompenses, spritesheets, particules, cosmétiques par défaut, polices, icônes). `navigator.storage.persist()` est demandé pour limiter l'éviction.
- **Requêtes** : navigations et `.json`/`.webmanifest` en réseau d'abord avec repli cache ; images, polices, scripts, styles et musiques en cache d'abord puis réseau. Le beacon `/cdn-cgi/` de l'hébergeur n'est pas intercepté.

## 3. Tester sur un téléphone

### Option A — serveur de développement sur le réseau local

```bash
npm run dev       # écoute sur 0.0.0.0:4173
```

Ouvrir `http://<IP-de-l-ordinateur>:4173` sur le téléphone (même Wi-Fi). Le service worker n'est pas actif en développement ; pratique pour itérer.

### Option B — build de production

```bash
npm run build
npm run preview   # écoute sur 0.0.0.0:4174
```

Ouvrir `http://<IP>:4174`. Alternative : `npx serve dist -l 8080` ou tout serveur statique.

### Option C — tunnel HTTPS

Pour tester l'installation PWA sans déployer : `npx vite preview --host` puis un tunnel HTTPS (ngrok, Cloudflare Tunnel, localtunnel…) vers le port 4174.

## 4. Installer la PWA

### Android (Chrome, Edge, Samsung Internet)

1. Ouvrir l'URL HTTPS dans Chrome.
2. Menu ⋮ → **Installer l'application** / **Ajouter à l'écran d'accueil**.
3. Lancer depuis l'icône : l'application s'ouvre en plein écran, verrouillée en paysage par le manifeste (`orientation: landscape`, `display: fullscreen`).
4. Pour un rendu totalement immersif, activer le mode plein écran du système ou utiliser le menu « Ajouter à l'écran d'accueil » de Chrome (mode standalone).

### iOS / iPadOS (Safari)

1. Ouvrir l'URL dans Safari.
2. Partager → **Sur l'écran d'accueil**.
3. Lancer depuis l'icône. iOS applique `apple-mobile-web-app-capable`, `status-bar-style: black-translucent`, le titre « PULSE » et l'icône 180×180 `apple-touch-icon.png` (générée depuis le master carré, sans transparence). iOS ne verrouille pas l'orientation via le manifeste : le message « Tourne ton téléphone » s'affiche en portrait et invite à passer en paysage.

### Ordinateur

Chrome / Edge proposent « Installer PULSE » depuis la barre d'adresse ; le jeu s'ouvre alors dans sa propre fenêtre.

## 5. Empaquetage natif (optionnel, non fourni)

Le dossier `dist/` étant 100 % statique, il peut être emballé dans une coque native avec **Capacitor** (Android/iOS) ou un **TWA** (Trusted Web Activity) pour le Play Store.

Exemple Capacitor (à exécuter dans un environnement équipé d'Android Studio / Xcode) :

```bash
cd PULSE_GAME
npm install --save-dev @capacitor/cli @capacitor/core @capacitor/android
npm run build
npx cap init PULSE com.pulsesoundlab.pulse --web-dir=dist
npx cap add android
npx cap sync android
npx cap open android
```

Points d'attention :

- **Orientation** : dans `android/app/src/main/AndroidManifest.xml`, ajouter `android:screenOrientation="sensorLandscape"` (ou `"landscape"`) sur l'activité principale. Sur iOS, cocher uniquement Landscape Left / Landscape Right dans les orientations de la cible.
- **Plein écran / encoches** : conserver `viewport-fit=cover` (déjà dans `index.html`) ; les styles utilisent `env(safe-area-inset-*)`. En natif, activer le mode immersif (Edge-to-edge) dans le thème Android.
- **Service worker** : dans une coque Capacitor, les fichiers sont servis localement ; le service worker peut rester actif ou être désactivé sans impact sur le fonctionnement hors-ligne (les fichiers sont embarqués).
- **Audio** : Web Audio fonctionne dans la WebView Android récente et WKWebView iOS ; le premier son nécessite toujours un geste. Prévoir un test de calibration sur appareil pour les sorties Bluetooth.
- **Performance** : `quality` basse réduit le DPR à 1 et les particules à 40 % ; utile sur les appareils d'entrée de gamme.
- **Politique de confidentialité** : aucune donnée n'est collectée ni transmise ; la sauvegarde reste sur l'appareil.

## 6. Vérification avant publication

- [ ] `npm run typecheck && npm test && npm run build` passent.
- [ ] Le build déployé en HTTPS s'ouvre, le service worker s'installe (onglet Application → Service Workers) et le manifeste est valide (onglet Application → Manifest).
- [ ] Sur Android : installation, icône, lancement en paysage plein écran.
- [ ] Sur iOS : ajout à l'écran d'accueil, icône, zone sûre, message de rotation.
- [ ] Au toucher : TAP, HOLD, SLIDE au glissement, DOUBLE à deux doigts, SPECIAL ; pas de blocage du défilement ni de zoom (meta viewport verrouillée).
- [ ] Son et synchronisation vérifiés à l'oreille ; calibration testée avec des écouteurs Bluetooth.
- [ ] Pause automatique lors d'un changement d'application, reprise correcte.
- [ ] Mode avion après la première visite : l'accueil se charge ; les morceaux déjà joués restent disponibles.
- [ ] Sauvegarde conservée après fermeture complète de l'application.

## 7. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| Pas de son au premier écran | Contexte audio suspendu avant tout geste | Toucher l'écran (overlay de démarrage) ; vérifier le volume musique dans les Réglages |
| Musique décalée avec des écouteurs Bluetooth | Latence de sortie résiduelle (la latence déclarée `outputLatency` est déjà retirée de l'horloge, plafonnée à 500 ms ; certains appareils la sous-estiment) | Utiliser la calibration audio (8 clics) ou ajuster l'offset manuellement |
| Le service worker ne s'enregistre pas | Test sur `http://` non localhost, ou serveur de développement | Servir le build de production en HTTPS ou sur `localhost` |
| Ancienne version affichée après déploiement | Cache du service worker | Recharger deux fois, ou incrémenter `CACHE` dans `public/sw.js` (actuellement `pulse-v5`) |
| Hors-ligne incomplet après la première visite | Préchargement en arrière-plan interrompu (mauvaise connexion) | Revenir en ligne quelques secondes : le préchargement reprend là où il s'est arrêté ; les éléments non préchargés s'affichent sans bloquer le jeu |
| Pas de son sur iPhone en mode silencieux | Mode silencieux / sonnerie coupé | Le jeu demande `navigator.audioSession.type = 'playback'` (Safari 16.4+) ; sinon désactiver le mode silencieux |
| Manifeste refusé par un proxy de prévisualisation | Le proxy bloque certains types de fichiers | Tester sur l'hébergement final ; le jeu reste fonctionnel sans installation |
| Écran « Tourne ton téléphone » | Appareil en portrait | Passer en paysage |
