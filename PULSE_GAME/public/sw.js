/* PULSE service worker: offline app shell + full music/asset runtime cache. */
const CACHE = 'pulse-v5';
const abs = (p) => new URL(p, self.registration.scope).href;
const INDEX = abs('./index.html');
const SCOPE_FALLBACK = abs('./');

const CHARTS = [
  'tutorial',
  'aurora_drift_easy', 'aurora_drift_normal', 'aurora_drift_hard', 'aurora_drift_expert',
  'neon_orbit_easy', 'neon_orbit_normal', 'neon_orbit_hard', 'neon_orbit_expert',
  'crystal_echo_easy', 'crystal_echo_normal', 'crystal_echo_hard', 'crystal_echo_expert',
  'tidal_pulse_easy', 'tidal_pulse_normal', 'tidal_pulse_hard', 'tidal_pulse_expert',
  'sugar_rush_easy', 'sugar_rush_normal', 'sugar_rush_hard', 'sugar_rush_expert',
  'cyber_bloom_easy', 'cyber_bloom_normal', 'cyber_bloom_hard', 'cyber_bloom_expert',
].map((id) => `./content/charts/${id}.json`);

/* Small critical shell: precached during install, so the game opens offline. */
const SHELL = [
  './',
  './manifest.webmanifest',
  './apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './content/songs.json',
  './content/music/tutorial.mp3',
  './assets/pulse/Fonts/Unbounded.ttf',
  './assets/pulse/Fonts/Outfit.ttf',
  './assets/pulse/Fonts/Manrope.ttf',
  './assets/pulse/Fonts/Sora.ttf',
  ...CHARTS,
];

/* Background warm-up (started by the page when the network is not metered/save-data):
   all songs + default gameplay visuals. After this, every song is playable offline. */
const MUSIC = [
  'aurora_drift', 'neon_orbit', 'crystal_echo', 'tidal_pulse', 'sugar_rush', 'cyber_bloom',
].map((n) => `./content/music/${n}.mp3`);

const CORE_ASSETS = [
  // Menu visuals so the very first visit also reloads cleanly offline.
  './assets/pulse/Branding/Logo/pulse_logo_primary_on_dark.png',
  './assets/pulse/Cosmetics/Skins/Balls/skin_05_holo_bubblegum.png',
  './assets/pulse/Cosmetics/Skins/Balls/skin_08_glass_rosewater.png',
  './assets/pulse/Cosmetics/Skins/Balls/skin_16_jelly_galaxy.png',
  './assets/pulse/Rewards/Icons/reward_02_pulse_coin.png',
  './assets/pulse/UI/Profile/avatar_placeholder_01.png',
  './assets/pulse/UI/Profile/avatar_placeholder_02.png',
  './assets/pulse/UI/Profile/avatar_placeholder_03.png',
  './assets/pulse/UI/Profile/avatar_frame_01.png',
  './assets/pulse/UI/Profile/avatar_frame_02.png',
  './assets/pulse/UI/Profile/avatar_frame_03.png',
  ...['back', 'bolt', 'check', 'close', 'crown', 'gift', 'heart', 'home', 'info', 'lock', 'music', 'pause',
    'play', 'profile', 'restart', 'settings', 'shop', 'star', 'trophy', 'volume',
  ].map((n) => `./assets/pulse/Icons/icon_${n}.png`),
  // Full UI kit + rewards/branding: menus, pause, results and badges render offline.
  ...Object.entries({
    'UI/Badges': ['badge_clear', 'badge_fc', 'badge_hot', 'badge_limited', 'badge_new', 'badge_ss'],
    'UI/Buttons': ['btn_accent_normal', 'btn_close', 'btn_dark_normal', 'btn_ghost_normal', 'btn_icon_circle_normal', 'btn_pill_small',
      'btn_primary_disabled', 'btn_primary_normal', 'btn_primary_pressed', 'btn_secondary_normal', 'btn_secondary_pressed'],
    'UI/Cards': ['card_album_placeholder', 'card_glass_panel', 'card_leaderboard_row', 'card_profile', 'card_reward', 'card_song'],
    'UI/Combo': ['combo_badge_x2', 'combo_badge_x3', 'combo_badge_x4', 'combo_badge_x5', 'combo_flame', 'combo_plate'],
    'UI/Difficulty': ['difficulty_easy', 'difficulty_expert', 'difficulty_hard', 'difficulty_master', 'difficulty_normal', 'difficulty_star_empty', 'difficulty_star_full'],
    'UI/Navigation': ['bottom_dock', 'tab_active', 'tab_inactive', 'top_bar'],
    'UI/Profile': ['avatar_frame_01', 'avatar_frame_02', 'avatar_frame_03', 'avatar_placeholder_01', 'avatar_placeholder_02', 'avatar_placeholder_03', 'level_ring', 'nameplate'],
    'UI/Progress': ['progress_fill_cyan', 'progress_fill_rainbow', 'progress_fill_sunset', 'progress_fill_violet', 'progress_ring_512', 'progress_segmented', 'progress_track'],
    'UI/Score': ['judgment_good', 'judgment_great', 'judgment_miss', 'judgment_perfect', 'score_pill', 'score_plate', 'score_popup_plus'],
    'Rewards/Icons': ['reward_01_prism_gem', 'reward_02_pulse_coin', 'reward_03_starlight_shard', 'reward_04_melody_key', 'reward_05_neon_ticket',
      'reward_06_aurora_chest', 'reward_07_combo_core', 'reward_08_lucky_capsule', 'reward_09_heart_note', 'reward_10_star_trophy', 'reward_11_royal_crown', 'reward_12_mystery_box'],
    'Rewards/ProgressionBadges': ['badge_01_rookie', 'badge_02_rising', 'badge_03_pro', 'badge_04_elite', 'badge_05_master', 'badge_06_legend'],
  }).flatMap(([dir, names]) => names.map((n) => `./assets/pulse/${dir}/${n}.png`)),
  './assets/pulse/Branding/Logo/pulse_logo_mark.png',
  './assets/pulse/Branding/Logo/pulse_logo_primary.png',
  './assets/pulse/Branding/Logo/pulse_wordmark.png',
  './assets/pulse/Branding/AppIcon/app_icon_rounded_512.png',
  './assets/pulse/Backgrounds/bg_01_liquid_dreams.webp',
  './assets/pulse/Backgrounds/bg_02_neon_galaxy.webp',
  './assets/pulse/Backgrounds/bg_03_crystal_world.webp',
  './assets/pulse/Backgrounds/bg_04_digital_ocean.webp',
  './assets/pulse/Backgrounds/bg_05_candy_universe.webp',
  './assets/pulse/Backgrounds/bg_06_cyber_space.webp',
  './assets/pulse/Cosmetics/Skins/Balls/skin_01_holo_dream.png',
  './assets/pulse/Cosmetics/Trails/trail_01_aurora_ribbon.png',
  './assets/pulse/Cosmetics/HitRings/hit_ring_01_neon_ring.png',
  './assets/pulse/VFX/Static/vfx_static_01_particle_explosion.png',
  './assets/pulse/Cosmetics/ParticleEffects/particle_fx_01_sparkle_burst.png',
  './assets/pulse/SpriteSheets/anim_05_hit_ring_expand.png',
  './assets/pulse/SpriteSheets/anim_06_hit_burst_perfect.png',
  './assets/pulse/SpriteSheets/anim_07_combo_flame_loop.png',
  './assets/pulse/SpriteSheets/anim_09_shockwave_ring.png',
  './assets/pulse/SpriteSheets/anim_10_crystal_shatter.png',
  './assets/pulse/UI/Score/judgment_perfect.png',
  './assets/pulse/UI/Score/judgment_great.png',
  './assets/pulse/UI/Score/judgment_good.png',
  './assets/pulse/UI/Score/judgment_miss.png',
  './assets/pulse/UI/Combo/combo_flame.png',
  './assets/pulse/UI/Combo/combo_badge_x2.png',
  './assets/pulse/UI/Combo/combo_badge_x3.png',
  './assets/pulse/UI/Combo/combo_badge_x4.png',
  './assets/pulse/UI/Combo/combo_badge_x5.png',
  ...['particle_dot_glow', 'particle_spark_4point', 'particle_spark_soft', 'particle_star_5point',
    'particle_dust_mote', 'particle_ring_soft', 'particle_bubble', 'particle_note',
    'particle_petal', 'particle_heart', 'particle_shard_crystal', 'particle_ember',
  ].map((n) => `./assets/pulse/Particles/${n}.png`),
];

const WARM_URLS = [...CORE_ASSETS, ...MUSIC];

async function warmContent() {
  const cache = await caches.open(CACHE);
  for (const rel of WARM_URLS) {
    const url = abs(rel);
    try {
      if (await cache.match(url)) continue;
      const res = await fetch(url, { cache: 'force-cache' });
      if (res && res.ok) await cache.put(url, res.clone());
    } catch {
      /* offline or interrupted: next online visit resumes the warm-up */
    }
  }
}

/* Static hosts often answer /index.html with a redirect to /. A redirected
   Response cannot answer a navigation request, so cache a clean copy instead. */
async function cleanResponse(res) {
  if (!res.redirected) return res.clone();
  const body = await res.clone().blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

/* Cache the hashed JS/CSS entry files referenced by index.html. On a first visit the
   page loads before the worker takes control, so these would otherwise be missing
   from the runtime cache when the user goes offline. */
async function precacheEntryAssets(cache) {
  try {
    const htmlRes = (await cache.match(INDEX)) || (await fetch(SCOPE_FALLBACK));
    const html = await htmlRes.clone().text();
    const refs = [...html.matchAll(/(?:src|href)="(?:\.\/)?(assets\/[^"]+)"/g)].map((m) => abs(`./${m[1]}`));
    await Promise.all(
      refs.map(async (url) => {
        if (await cache.match(url)) return;
        try {
          const res = await fetch(url);
          if (res && res.ok) await cache.put(url, res.clone());
        } catch {
          /* retried on next load */
        }
      }),
    );
  } catch {
    /* non-fatal */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(async (cache) => {
        await cache.addAll(SHELL.map(abs));
        // Store the app page as a non-redirected 200 response under both shell keys.
        const pageRes = await fetch(SCOPE_FALLBACK);
        const page = await cleanResponse(pageRes);
        await cache.put(INDEX, page.clone());
        await cache.put(SCOPE_FALLBACK, page.clone());
        await precacheEntryAssets(cache);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'PULSE_WARM') event.waitUntil(warmContent());
  if (data.type === 'PULSE_SKIP_WAITING') self.skipWaiting();
});

async function networkFirst(req, fallbackUrl) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    let clean = res;
    if (res && res.ok) {
      const key = fallbackUrl || req;
      clean = await cleanResponse(res);
      cache.put(key, clean.clone()).catch(() => {});
    }
    return res.redirected ? clean : res;
  } catch {
    const cached = fallbackUrl ? await cache.match(fallbackUrl) : await cache.match(req, { ignoreSearch: true });
    if (cached) return cleanResponse(cached);
    const shell = (await cache.match(INDEX)) || (await cache.match(SCOPE_FALLBACK));
    if (shell) return cleanResponse(shell);
    return new Response(JSON.stringify({ error: 'offline' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && res.status === 200 && res.type === 'basic') {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch {
    return new Response('', { status: 504, statusText: 'offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Cloudflare edge analytics beacon: never intercept.
  if (url.pathname.startsWith('/cdn-cgi/')) return;

  // App navigations: network first, fallback to the cached shell (offline).
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, INDEX));
    return;
  }

  // Dynamic JSON (catalogue, charts, manifest): network first so content updates land;
  // cached copy (or precached shell) answers when offline.
  if (url.pathname.endsWith('.json') || url.pathname.endsWith('.webmanifest')) {
    event.respondWith(networkFirst(req));
    return;
  }

  // Static assets, fonts, images and music: cache first, then network + cache.
  event.respondWith(cacheFirst(req));
});
