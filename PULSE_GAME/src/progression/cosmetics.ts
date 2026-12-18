import type { CosmeticCategory, CosmeticItem, EquippedCosmetics, LocalizedText, Rarity } from '../core/types';
import { titleFromSlug } from '../core/utils';
import { settingsStore } from '../settings/Settings';

const P = 'assets/pulse/';
export const ASSET = P;

export const CATEGORY_ORDER: CosmeticCategory[] = [
  'skin',
  'trail',
  'ring',
  'impact',
  'particle',
  'theme',
  'background',
  'badge',
];

export const CATEGORY_SLOT: Partial<Record<CosmeticCategory, keyof EquippedCosmetics>> = {
  skin: 'skin',
  trail: 'trail',
  ring: 'ring',
  impact: 'impact',
  particle: 'particle',
  theme: 'theme',
  background: 'background',
};

export const RARITY_COLORS: Record<Rarity, string> = {
  common: '#9FB4D8',
  rare: '#22D3EE',
  epic: '#B56BFF',
  legendary: '#FFD84D',
};

const SKIN_FILES = [
  'skin_01_holo_dream', 'skin_02_liquid_mercury', 'skin_03_holo_sunset', 'skin_04_liquid_lagoon',
  'skin_05_holo_bubblegum', 'skin_06_liquid_magma', 'skin_07_glass_glacier', 'skin_08_glass_rosewater',
  'skin_09_glass_citrine', 'skin_10_glass_nebula', 'skin_11_chrome_aurora', 'skin_12_chrome_royal',
  'skin_13_chrome_candy', 'skin_14_jelly_kiwi', 'skin_15_jelly_peach', 'skin_16_jelly_galaxy',
  'skin_17_energy_blizzard', 'skin_18_energy_inferno', 'skin_19_energy_venom', 'skin_20_energy_aurora',
];
const SKIN_PRICES: Record<string, number> = {
  skin_01_holo_dream: 0, skin_02_liquid_mercury: 280, skin_03_holo_sunset: 320, skin_04_liquid_lagoon: 340,
  skin_05_holo_bubblegum: 520, skin_06_liquid_magma: 560, skin_07_glass_glacier: 600, skin_08_glass_rosewater: 640,
  skin_09_glass_citrine: 820, skin_10_glass_nebula: 860, skin_11_chrome_aurora: 900, skin_12_chrome_royal: 940,
  skin_13_chrome_candy: 1300, skin_14_jelly_kiwi: 360, skin_15_jelly_peach: 380, skin_16_jelly_galaxy: 980,
  skin_17_energy_blizzard: 700, skin_18_energy_inferno: 1350, skin_19_energy_venom: 680, skin_20_energy_aurora: 1500,
};
function rarityFromPrice(price: number): Rarity {
  if (price <= 0) return 'common';
  if (price < 520) return 'common';
  if (price < 800) return 'rare';
  if (price < 1250) return 'epic';
  return 'legendary';
}
function skinDesc(slug: string): LocalizedText {
  const mat = slug.split('_')[2] ?? 'holo';
  const map: Record<string, LocalizedText> = {
    holo: { fr: 'Reflets holographiques qui changent de teinte au fil de la piste.', en: 'Holographic reflections that shift colour along the track.' },
    liquid: { fr: 'Orbe liquide et profonde, comme une goutte de verre animée.', en: 'Deep liquid orb, like a living drop of glass.' },
    glass: { fr: 'Verre poli, caustiques lumineuses et transparence glacée.', en: 'Polished glass, bright caustics and icy transparency.' },
    chrome: { fr: 'Métal miroir aux reflets chromés et irisés.', en: 'Mirror metal with chromed, iridescent reflections.' },
    jelly: { fr: 'Gélatine souple, bulles internes et gloss gourmand.', en: 'Soft jelly, inner bubbles and a candy gloss.' },
    energy: { fr: 'Plasma vibrant parcouru d’éclairs et d’un cœur lumineux.', en: 'Vibrant plasma with lightning veins and a bright core.' },
  };
  return map[mat] ?? map.holo;
}

function buildSkins(): CosmeticItem[] {
  return SKIN_FILES.map((id) => {
    const price = SKIN_PRICES[id] ?? 300;
    return {
      id,
      category: 'skin' as const,
      name: titleFromSlug(id.replace(/^skin_\d+_/, '')),
      desc: skinDesc(id),
      rarity: rarityFromPrice(price),
      asset: `${P}Cosmetics/Skins/Balls/${id}.png`,
      unlock: price === 0 ? { type: 'default' as const } : { type: 'coins' as const, price },
      price,
    };
  });
}

const TRAIL_FILES: [string, number][] = [
  ['trail_01_aurora_ribbon', 0], ['trail_02_solar_flare', 350], ['trail_03_bubble_stream', 380],
  ['trail_04_galaxy_dust', 620], ['trail_05_rainbow_prism', 900], ['trail_06_rose_silk', 400],
  ['trail_07_electric_bolt', 680], ['trail_08_gold_comet', 1500], ['trail_09_liquid_ink', 950],
  ['trail_10_holo_wave', 1450],
];
function buildTrails(): CosmeticItem[] {
  return TRAIL_FILES.map(([id, price]) => ({
    id,
    category: 'trail' as const,
    name: titleFromSlug(id.replace(/^trail_\d+_/, '')),
    desc: { fr: 'Traînée lumineuse qui suit les orbes en mouvement.', en: 'Luminous trail that follows moving orbs.' },
    rarity: rarityFromPrice(price),
    asset: `${P}Cosmetics/Trails/${id}.png`,
    unlock: price === 0 ? { type: 'default' as const } : { type: 'coins' as const, price },
    price,
  }));
}

const RING_FILES: [string, number][] = [
  ['hit_ring_01_neon_ring', 0], ['hit_ring_02_holo_ring', 320], ['hit_ring_03_gold_ring', 600],
  ['hit_ring_04_rose_ring', 340], ['hit_ring_05_aqua_ring', 360], ['hit_ring_06_prism_ring', 880],
  ['hit_ring_07_chrome_ring', 650], ['hit_ring_08_pulse_ring', 920], ['hit_ring_09_flame_ring', 1450],
  ['hit_ring_10_cosmic_ring', 1500],
];
function buildRings(): CosmeticItem[] {
  return RING_FILES.map(([id, price]) => ({
    id,
    category: 'ring' as const,
    name: titleFromSlug(id.replace(/^hit_ring_\d+_/, '')),
    desc: { fr: 'Anneau de réception réactif : il pulse à chaque validation.', en: 'Reactive reception ring: it pulses on every hit.' },
    rarity: rarityFromPrice(price),
    asset: `${P}Cosmetics/HitRings/${id}.png`,
    unlock: price === 0 ? { type: 'default' as const } : { type: 'coins' as const, price },
    price,
  }));
}

const IMPACT_DEFS: { file: string; name: LocalizedText; price: number }[] = [
  { file: 'vfx_static_01_particle_explosion', name: { fr: 'Explosion de particules', en: 'Particle Explosion' }, price: 0 },
  { file: 'vfx_static_02_circular_wave', name: { fr: 'Onde circulaire', en: 'Circular Wave' }, price: 380 },
  { file: 'vfx_static_03_shockwave', name: { fr: 'Onde de choc', en: 'Shockwave' }, price: 620 },
  { file: 'vfx_static_04_light_trail', name: { fr: 'Sillage de lumière', en: 'Light Trail' }, price: 560 },
  { file: 'vfx_static_05_flare', name: { fr: 'Éclat solaire', en: 'Flare' }, price: 700 },
  { file: 'vfx_static_06_crystal_fragmentation', name: { fr: 'Éclats de cristal', en: 'Crystal Shatter' }, price: 880 },
  { file: 'vfx_static_07_liquid_splash', name: { fr: 'Éclaboussure liquide', en: 'Liquid Splash' }, price: 760 },
  { file: 'vfx_static_08_energy_pulse', name: { fr: 'Pulsation d’énergie', en: 'Energy Pulse' }, price: 920 },
  { file: 'vfx_static_09_combo_burst', name: { fr: 'Éclat de combo', en: 'Combo Burst' }, price: 980 },
  { file: 'vfx_static_10_perfect_hit', name: { fr: 'Nova parfaite', en: 'Perfect Nova' }, price: 1200 },
];
function buildImpacts(): CosmeticItem[] {
  return IMPACT_DEFS.map((d) => ({
          id: d.file,
      category: 'impact' as const,
      name: `${d.name.fr}`,
      nameEn: d.name.en,
      desc: { fr: 'Effet d’impact joué derrière chaque orbe validée.', en: 'Impact effect played behind each validated orb.' },
    rarity: rarityFromPrice(d.price),
    asset: `${P}VFX/Static/${d.file}.png`,
    unlock: d.price === 0 ? { type: 'default' as const } : { type: 'coins' as const, price: d.price },
    price: d.price,
  }));
}

const PARTICLE_DEFS: { file: string; slug: string; price: number }[] = [
  { file: 'particle_fx_01_sparkle_burst', slug: 'sparkle-burst', price: 0 },
  { file: 'particle_fx_02_bubble_pop', slug: 'bubble-pop', price: 300 },
  { file: 'particle_fx_03_heart_petals', slug: 'heart-petals', price: 560 },
  { file: 'particle_fx_04_star_confetti', slug: 'star-confetti', price: 340 },
  { file: 'particle_fx_05_snow_crystal', slug: 'snow-crystal', price: 600 },
  { file: 'particle_fx_06_fire_embers', slug: 'fire-embers', price: 880 },
  { file: 'particle_fx_07_music_notes', slug: 'music-notes', price: 360 },
  { file: 'particle_fx_08_lightning_sparks', slug: 'lightning-sparks', price: 920 },
  { file: 'particle_fx_09_petal_swirl', slug: 'petal-swirl', price: 640 },
  { file: 'particle_fx_10_galaxy_dust', slug: 'galaxy-dust', price: 1450 },
];
function buildParticles(): CosmeticItem[] {
  return PARTICLE_DEFS.map((d) => ({
    id: d.file,
    category: 'particle' as const,
    name: titleFromSlug(d.slug.replace(/-/g, '_')),
    desc: { fr: 'Gerbe de particules projetée à chaque impact réussi.', en: 'Particle burst sprayed on every successful hit.' },
    rarity: rarityFromPrice(d.price),
    asset: `${P}Cosmetics/ParticleEffects/${d.file}.png`,
    unlock: d.price === 0 ? { type: 'default' as const } : { type: 'coins' as const, price: d.price },
    price: d.price,
  }));
}

export interface ThemeDef {
  id: string;
  name: string;
  bg: string;
  palette: string[];
  accent: string;
  accent2: string;
  unlock: 'default' | string;
}
export const THEME_DEFS: ThemeDef[] = [
  { id: 'theme_01_aurora_dream', name: 'Aurora Dream', bg: `${P}Backgrounds/bg_01_liquid_dreams.webp`, palette: ['#7C4DFF', '#22D3EE', '#FF4FA8', '#FFD84D', '#FFF6FF', '#070614'], accent: '#7C4DFF', accent2: '#22D3EE', unlock: 'default' },
  { id: 'theme_02_neon_galaxy', name: 'Neon Galaxy', bg: `${P}Backgrounds/bg_02_neon_galaxy.webp`, palette: ['#6D4DFF', '#3F8CFF', '#FF4FA8', '#FFD24A', '#FFF6FF', '#070614'], accent: '#FF4FA8', accent2: '#7C4DFF', unlock: 'rank_s' },
  { id: 'theme_03_crystal_frost', name: 'Crystal Frost', bg: `${P}Backgrounds/bg_03_crystal_world.webp`, palette: ['#22D3EE', '#B9F6FF', '#8B5CFF', '#FF4FA8', '#FFF6FF', '#070614'], accent: '#22D3EE', accent2: '#8B5CFF', unlock: 'fc' },
  { id: 'theme_04_cyber_pulse', name: 'Cyber Pulse', bg: `${P}Backgrounds/bg_06_cyber_space.webp`, palette: ['#22D3EE', '#8B5CFF', '#FF4FA8', '#FFD24A', '#FFF6FF', '#070614'], accent: '#FF6A3D', accent2: '#22D3EE', unlock: 'expert_clear' },
];
export function themeDef(id: string): ThemeDef {
  return THEME_DEFS.find((t) => t.id === id) ?? THEME_DEFS[0];
}

const BG_DEFS: { id: string; name: string; price: number; desc: LocalizedText }[] = [
  { id: 'bg_01_liquid_dreams', name: 'Liquid Dreams', price: 0, desc: { fr: 'Rubans liquides, bulles et lumière organique.', en: 'Liquid ribbons, bubbles and organic light.' } },
  { id: 'bg_02_neon_galaxy', name: 'Neon Galaxy', price: 450, desc: { fr: 'Espace profond, planètes et poussière d’étoiles.', en: 'Deep space, planets and stardust.' } },
  { id: 'bg_03_crystal_world', name: 'Crystal World', price: 500, desc: { fr: 'Cristaux irisés et reflets glacés.', en: 'Iridescent crystals and icy reflections.' } },
  { id: 'bg_04_digital_ocean', name: 'Digital Ocean', price: 550, desc: { fr: 'Vagues lumineuses et dégradés fluides.', en: 'Luminous waves and fluid gradients.' } },
  { id: 'bg_05_candy_universe', name: 'Candy Universe', price: 600, desc: { fr: 'Bonbons glossy et couleurs pastel.', en: 'Glossy candy and pastel colours.' } },
  { id: 'bg_06_cyber_space', name: 'Cyber Space', price: 650, desc: { fr: 'Portails géométriques et horizon néon.', en: 'Geometric portals and neon horizon.' } },
];
function buildBackgrounds(): CosmeticItem[] {
  return BG_DEFS.map((b) => ({
    id: b.id,
    category: 'background' as const,
    name: b.name,
    desc: b.desc,
    rarity: rarityFromPrice(b.price),
    asset: `${P}Backgrounds/${b.id}.webp`,
    unlock: b.price === 0 ? { type: 'default' as const } : { type: 'coins' as const, price: b.price },
    price: b.price,
  }));
}

const THEME_ITEMS: CosmeticItem[] = THEME_DEFS.map((t) => ({
  id: t.id,
  category: 'theme',
  name: t.name,
  desc: { fr: 'Palette d’interface et ambiance visuelle complète.', en: 'Full UI palette and visual ambience.' },
  rarity: t.id === 'theme_01_aurora_dream' ? 'common' : 'legendary',
  asset: t.bg,
  colors: t.palette,
  unlock: t.unlock === 'default' ? { type: 'default' } : { type: 'achievement', achievementId: t.unlock },
}));

export const BADGE_ACHIEVEMENT: Record<string, string> = {
  badge_01_rookie: 'first_clear',
  badge_02_rising: 'combo_100',
  badge_03_pro: 'rank_s',
  badge_04_elite: 'hard_clear_3',
  badge_05_master: 'expert_clear',
  badge_06_legend: 'sss',
};
const BADGE_DEFS: { id: string; name: string; desc: LocalizedText; rarity: Rarity }[] = [
  { id: 'badge_01_rookie', name: 'Rookie', desc: { fr: 'Termine ton premier morceau.', en: 'Finish your first song.' }, rarity: 'common' },
  { id: 'badge_02_rising', name: 'Rising', desc: { fr: 'Atteins un combo de 100.', en: 'Reach a 100 combo.' }, rarity: 'rare' },
  { id: 'badge_03_pro', name: 'Pro', desc: { fr: 'Obtiens un rang S sur un morceau.', en: 'Earn an S rank on a song.' }, rarity: 'rare' },
  { id: 'badge_04_elite', name: 'Elite', desc: { fr: 'Termine 3 morceaux en Hard.', en: 'Clear 3 songs on Hard.' }, rarity: 'epic' },
  { id: 'badge_05_master', name: 'Master', desc: { fr: 'Termine un morceau en Expert.', en: 'Clear a song on Expert.' }, rarity: 'legendary' },
  { id: 'badge_06_legend', name: 'Legend', desc: { fr: 'Obtiens un rang SSS.', en: 'Earn an SSS rank.' }, rarity: 'legendary' },
];
const BADGE_ITEMS: CosmeticItem[] = BADGE_DEFS.map((b) => ({
  id: b.id,
  category: 'badge',
  name: b.name,
  desc: b.desc,
  rarity: b.rarity,
  asset: `${P}Rewards/ProgressionBadges/${b.id}.png`,
  unlock: { type: 'badge' },
}));

export const COSMETICS: CosmeticItem[] = [
  ...buildSkins(),
  ...buildTrails(),
  ...buildRings(),
  ...buildImpacts(),
  ...buildThemes(),
  ...buildParticles(),
  ...buildBackgrounds(),
  ...BADGE_ITEMS,
];

function buildThemes(): CosmeticItem[] {
  return THEME_ITEMS;
}

const ITEM_MAP = new Map(COSMETICS.map((i) => [i.id, i]));
export function getItem(id: string): CosmeticItem | undefined {
  return ITEM_MAP.get(id);
}
/** Display name in the active language. */
export function cosmeticName(item: CosmeticItem): string {
  return settingsStore.get().language === 'en' && item.nameEn ? item.nameEn : item.name;
}
export function itemsByCategory(category: CosmeticCategory): CosmeticItem[] {
  return COSMETICS.filter((i) => i.category === category);
}
export function defaultOwnedIds(): string[] {
  return COSMETICS.filter((i) => i.unlock.type === 'default').map((i) => i.id);
}
export function defaultEquipped(): EquippedCosmetics {
  return {
    skin: 'skin_01_holo_dream',
    trail: 'trail_01_aurora_ribbon',
    ring: 'hit_ring_01_neon_ring',
    impact: 'vfx_static_01_particle_explosion',
    particle: 'particle_fx_01_sparkle_burst',
    theme: 'theme_01_aurora_dream',
    background: 'auto',
  };
}
export function unlockedCount(owned: string[]): number {
  let n = 0;
  for (const id of owned) {
    const it = ITEM_MAP.get(id);
    if (it && it.unlock.type !== 'default' && it.category !== 'badge') n++;
  }
  return n;
}
