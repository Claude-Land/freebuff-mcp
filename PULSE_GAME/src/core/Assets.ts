/** Image cache + preloader with graceful fallback on missing files. */
export class ImageStore {
  private cache = new Map<string, HTMLImageElement | null>();
  private pending = new Map<string, Promise<HTMLImageElement | null>>();

  get(url: string | undefined): HTMLImageElement | null {
    if (!url) return null;
    if (this.cache.has(url)) return this.cache.get(url) ?? null;
    void this.load(url);
    return null;
  }

  load(url: string): Promise<HTMLImageElement | null> {
    if (this.cache.has(url)) return Promise.resolve(this.cache.get(url) ?? null);
    const p = this.pending.get(url);
    if (p) return p;
    const promise = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.cache.set(url, img);
        this.pending.delete(url);
        resolve(img);
      };
      img.onerror = () => {
        console.warn('[assets] image manquante:', url);
        this.cache.set(url, null);
        this.pending.delete(url);
        resolve(null);
      };
      img.src = url;
    });
    this.pending.set(url, promise);
    return promise;
  }

  /** Preload a list of images, reporting progress 0..1. Missing files don't reject. */
  async preload(urls: string[], onProgress?: (loaded: number, total: number) => void): Promise<void> {
    const unique = [...new Set(urls)];
    let loaded = 0;
    const total = unique.length;
    onProgress?.(0, total);
    const queue = [...unique];
    const workers = new Array(Math.min(6, Math.max(1, queue.length))).fill(null).map(async () => {
      while (queue.length) {
        const url = queue.shift()!;
        await this.load(url);
        loaded++;
        onProgress?.(loaded, total);
      }
    });
    await Promise.all(workers);
  }
}

export const images = new ImageStore();

export const SPRITES = {
  hitRing: { src: 'assets/pulse/SpriteSheets/anim_05_hit_ring_expand.png', frames: 8, cols: 4, fw: 512, fh: 512, fps: 16, loop: false },
  perfectBurst: { src: 'assets/pulse/SpriteSheets/anim_06_hit_burst_perfect.png', frames: 8, cols: 4, fw: 512, fh: 512, fps: 16, loop: false },
  comboFlame: { src: 'assets/pulse/SpriteSheets/anim_07_combo_flame_loop.png', frames: 8, cols: 4, fw: 512, fh: 512, fps: 12, loop: true },
  shockwave: { src: 'assets/pulse/SpriteSheets/anim_09_shockwave_ring.png', frames: 8, cols: 4, fw: 512, fh: 512, fps: 16, loop: false },
  crystal: { src: 'assets/pulse/SpriteSheets/anim_10_crystal_shatter.png', frames: 8, cols: 4, fw: 512, fh: 512, fps: 16, loop: false },
} as const;

export type SheetKey = keyof typeof SPRITES;

export const PARTICLE_SPRITES = [
  'particle_dot_glow', 'particle_spark_4point', 'particle_spark_soft', 'particle_star_5point',
  'particle_dust_mote', 'particle_ring_soft', 'particle_bubble', 'particle_note',
  'particle_petal', 'particle_heart', 'particle_shard_crystal', 'particle_ember',
].map((n) => `assets/pulse/Particles/${n}.png`);

export const UI_IMAGES = {
  logoOnDark: 'assets/pulse/Branding/Logo/pulse_logo_primary_on_dark.png',
  logoPrimary: 'assets/pulse/Branding/Logo/pulse_logo_primary.png',
  logoMark: 'assets/pulse/Branding/Logo/pulse_logo_mark.png',
  wordmark: 'assets/pulse/Branding/Logo/pulse_wordmark.png',
  appIcon: 'assets/pulse/Branding/AppIcon/app_icon_rounded_512.png',
  keyArt: 'assets/pulse/Branding/KeyArt/key_art_1920x1080.webp',
  coin: 'assets/pulse/Rewards/Icons/reward_02_pulse_coin.png',
  gem: 'assets/pulse/Rewards/Icons/reward_01_prism_gem.png',
  chest: 'assets/pulse/Rewards/Icons/reward_06_aurora_chest.png',
  trophy: 'assets/pulse/Rewards/Icons/reward_10_star_trophy.png',
  judgment: {
    perfect: 'assets/pulse/UI/Score/judgment_perfect.png',
    great: 'assets/pulse/UI/Score/judgment_great.png',
    good: 'assets/pulse/UI/Score/judgment_good.png',
    miss: 'assets/pulse/UI/Score/judgment_miss.png',
  },
  badges: {
    new: 'assets/pulse/UI/Badges/badge_new.png',
    hot: 'assets/pulse/UI/Badges/badge_hot.png',
    fc: 'assets/pulse/UI/Badges/badge_fc.png',
    ss: 'assets/pulse/UI/Badges/badge_ss.png',
    clear: 'assets/pulse/UI/Badges/badge_clear.png',
    limited: 'assets/pulse/UI/Badges/badge_limited.png',
  },
  comboBadges: {
    2: 'assets/pulse/UI/Combo/combo_badge_x2.png',
    3: 'assets/pulse/UI/Combo/combo_badge_x3.png',
    4: 'assets/pulse/UI/Combo/combo_badge_x4.png',
    5: 'assets/pulse/UI/Combo/combo_badge_x5.png',
  } as Record<number, string>,
  comboFlame: 'assets/pulse/UI/Combo/combo_flame.png',
  progressTrack: 'assets/pulse/UI/Progress/progress_track.png',
  progressFill: 'assets/pulse/UI/Progress/progress_fill_violet.png',
  difficulty: {
    easy: 'assets/pulse/UI/Difficulty/difficulty_easy.png',
    normal: 'assets/pulse/UI/Difficulty/difficulty_normal.png',
    hard: 'assets/pulse/UI/Difficulty/difficulty_hard.png',
    expert: 'assets/pulse/UI/Difficulty/difficulty_expert.png',
    master: 'assets/pulse/UI/Difficulty/difficulty_master.png',
  },
  avatars: [
    'assets/pulse/UI/Profile/avatar_placeholder_01.png',
    'assets/pulse/UI/Profile/avatar_placeholder_02.png',
    'assets/pulse/UI/Profile/avatar_placeholder_03.png',
  ],
  avatarFrames: [
    'assets/pulse/UI/Profile/avatar_frame_01.png',
    'assets/pulse/UI/Profile/avatar_frame_02.png',
    'assets/pulse/UI/Profile/avatar_frame_03.png',
  ],
  backgrounds: [
    'assets/pulse/Backgrounds/bg_01_liquid_dreams.webp',
    'assets/pulse/Backgrounds/bg_02_neon_galaxy.webp',
    'assets/pulse/Backgrounds/bg_03_crystal_world.webp',
    'assets/pulse/Backgrounds/bg_04_digital_ocean.webp',
    'assets/pulse/Backgrounds/bg_05_candy_universe.webp',
    'assets/pulse/Backgrounds/bg_06_cyber_space.webp',
  ],
  icons: (name: string) => `assets/pulse/Icons/icon_${name}.png`,
};
