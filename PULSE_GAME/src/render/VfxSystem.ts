import { images, PARTICLE_SPRITES, SPRITES, type SheetKey } from '../core/Assets';
import { clamp, easeOutCubic, seededRandom } from '../core/utils';
import type { Judgment } from '../core/types';

const MAX_PARTICLES = 260;

interface Particle {
  active: boolean;
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number;
  size: number; rot: number; vr: number;
  gravity: number; drag: number;
  color: string; imgIndex: number; additive: boolean;
}

interface SheetAnim {
  key: SheetKey;
  x: number; y: number; size: number; rot: number;
  elapsed: number; dur: number; tintAlpha: number;
}

interface ImageBurst {
  src: string;
  x: number; y: number; size: number;
  elapsed: number; dur: number; rot: number; vr: number;
  additive: boolean; startScale: number; endScale: number; alpha: number;
}

interface Ripple {
  x: number; y: number; size: number; elapsed: number; dur: number; color: string; width: number;
}

export interface HitVfxOptions {
  accent: string;
  accent2: string;
  intensity: number;
  particleFactor: number;
  u: number;
  impactUrl?: string;
  particleFxUrl?: string;
  isSpecial?: boolean;
  noteType?: string;
}

export class VfxSystem {
  private particles: Particle[] = [];
  private sheets: SheetAnim[] = [];
  private bursts: ImageBurst[] = [];
  private ripples: Ripple[] = [];
  private rng = seededRandom(4242);
  private rand = () => this.rng();
  flash = 0; // 0..1 white/accent flash strength
  flashColor = '#FFFFFF';
  shake = 0; // px amplitude
  comboBreak = 0; // 0..1 vignette

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 8, rot: 0, vr: 0,
        gravity: 0, drag: 0.98, color: '#FFFFFF', imgIndex: 0, additive: true,
      });
    }
  }

  reset(): void {
    for (const p of this.particles) p.active = false;
    this.sheets = [];
    this.bursts = [];
    this.ripples = [];
    this.flash = 0;
    this.shake = 0;
    this.comboBreak = 0;
  }

  private spawnParticle(
    x: number, y: number, vx: number, vy: number, life: number, size: number, color: string,
    imgIndex: number, gravity = 0, drag = 0.97, additive = true,
  ): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = 0; p.maxLife = life; p.size = size;
      p.rot = this.rand() * Math.PI * 2;
      p.vr = (this.rand() - 0.5) * 8;
      p.gravity = gravity; p.drag = drag;
      p.color = color; p.imgIndex = imgIndex; p.additive = additive;
      return;
    }
  }

  spawnPress(x: number, y: number, accent: string, u: number): void {
    this.ripples.push({ x, y, size: 80 * u, elapsed: 0, dur: 0.32, color: accent, width: 3 * u });
  }

  spawnBeat(x: number, y: number, accent: string, strong: boolean, u: number): void {
    this.ripples.push({
      x, y, size: (strong ? 260 : 150) * u, elapsed: 0, dur: strong ? 0.75 : 0.45,
      color: accent, width: (strong ? 3 : 1.5) * u,
    });
  }

  spawnMiss(x: number, y: number, accent: string, u: number, factor: number): void {
    this.ripples.push({ x, y, size: 70 * u, elapsed: 0, dur: 0.28, color: '#FF4D6D', width: 2 * u });
    const n = Math.round(8 * factor);
    for (let i = 0; i < n; i++) {
      const a = this.rand() * Math.PI * 2;
      const sp = (60 + this.rand() * 130) * u;
      this.spawnParticle(
        x, y, Math.cos(a) * sp, Math.sin(a) * sp - 40 * u, 0.4 + this.rand() * 0.25,
        (8 + this.rand() * 8) * u, i % 2 ? '#FF4D6D' : accent, 10, 260 * u, 0.94, false,
      );
    }
    this.comboBreak = Math.min(1, this.comboBreak + 0.8);
  }

  spawnHit(x: number, y: number, judgment: Judgment, opts: HitVfxOptions): void {
    const { accent, accent2, intensity, particleFactor, u } = opts;
    const f = clamp(intensity, 0.1, 1.4);
    const pf = clamp(particleFactor, 0.1, 1.4);
    const isPerfect = judgment === 'perfect';
    const isGreat = judgment === 'great';
    const countBase = isPerfect ? 16 : isGreat ? 9 : 5;
    const count = Math.round(countBase * f * pf);
    const colors = [accent, accent2, '#FFFFFF', isPerfect ? '#FFE27A' : accent2];

    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (this.rand() - 0.5) * Math.PI * 1.75;
      const speed = (110 + this.rand() * (isPerfect ? 340 : 200)) * u;
      this.spawnParticle(
        x + (this.rand() - 0.5) * 34 * u, y + (this.rand() - 0.5) * 20 * u,
        Math.cos(a) * speed, Math.sin(a) * speed,
        0.38 + this.rand() * (isPerfect ? 0.4 : 0.25),
        (7 + this.rand() * (isPerfect ? 14 : 9)) * u,
        colors[Math.floor(this.rand() * colors.length)],
        Math.floor(this.rand() * PARTICLE_SPRITES.length),
        160 * u, 0.94, true,
      );
    }

    // Equipped impact VFX (image burst).
    if (opts.impactUrl && (isPerfect || isGreat)) {
      this.bursts.push({
        src: opts.impactUrl, x, y,
        size: (isPerfect ? 205 : 140) * u,
        elapsed: 0, dur: isPerfect ? 0.45 : 0.34,
        rot: this.rand() * 0.6 - 0.3, vr: (this.rand() - 0.5) * 1.5,
        additive: true, startScale: 0.55, endScale: 1.15, alpha: isPerfect ? 0.68 : 0.48,
      });
    }
    // Equipped particle FX image (slightly delayed, rotating).
    if (opts.particleFxUrl && isPerfect) {
      this.bursts.push({
        src: opts.particleFxUrl, x, y, size: 150 * u,
        elapsed: 0, dur: 0.5, rot: this.rand() * Math.PI, vr: 2.2,
        additive: true, startScale: 0.4, endScale: 1.12, alpha: 0.68,
      });
    }

    // Spritesheet animations from PULSE_ASSETS.
    this.sheets.push({
      key: 'hitRing', x, y, size: (isPerfect ? 195 : 150) * u, rot: this.rand() * 0.5 - 0.25,
      elapsed: 0, dur: 8 / SPRITES.hitRing.fps, tintAlpha: 0.9,
    });
    if (isPerfect) {
      this.sheets.push({
        key: 'perfectBurst', x, y, size: (opts.isSpecial ? 285 : 215) * u, rot: this.rand() * 0.6 - 0.3,
        elapsed: 0, dur: 8 / SPRITES.perfectBurst.fps, tintAlpha: 0.85,
      });
    }
    if (opts.isSpecial) {
      this.sheets.push({
        key: 'shockwave', x, y, size: 360 * u, rot: 0, elapsed: 0, dur: 8 / SPRITES.shockwave.fps, tintAlpha: 0.95,
      });
      this.sheets.push({
        key: 'crystal', x, y, size: 220 * u, rot: this.rand() * 0.8, elapsed: 0, dur: 8 / SPRITES.crystal.fps, tintAlpha: 0.95,
      });
      this.spawnParticleBurstExtra(x, y, '#FFD84D', u, f * pf);
    }

    if (isPerfect || opts.isSpecial) {
      // Keep the full-screen flash light so fast streams do not wash out the notes.
      this.flash = Math.min(1, this.flash + (opts.isSpecial ? 0.5 : 0.1) * f);
      this.flashColor = opts.isSpecial ? '#FFE9A8' : accent2;
      this.shake = Math.max(this.shake, (opts.isSpecial ? 4.5 : 1.8) * u * f);
    }
  }

  private spawnParticleBurstExtra(x: number, y: number, color: string, u: number, factor: number): void {
    const n = Math.round(24 * factor);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.2;
      const speed = (180 + this.rand() * 320) * u;
      this.spawnParticle(
        x, y, Math.cos(a) * speed, Math.sin(a) * speed, 0.5 + this.rand() * 0.45,
        (8 + this.rand() * 12) * u, i % 3 === 0 ? '#FFFFFF' : color,
        i % 2 ? 3 : 1, 80 * u, 0.95, true,
      );
    }
  }

  spawnComboMilestone(x: number, y: number, accent: string, accent2: string, u: number): void {
    this.sheets.push({ key: 'comboFlame', x, y, size: 210 * u, rot: 0, elapsed: 0, dur: 0.9, tintAlpha: 1 });
    for (let i = 0; i < 20; i++) {
      const a = -Math.PI / 2 + (this.rand() - 0.5) * 2.2;
      const sp = (160 + this.rand() * 260) * u;
      this.spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.6 + this.rand() * 0.35, (8 + this.rand() * 10) * u, i % 2 ? accent : accent2, i % 3, 120 * u, 0.95, true);
    }
    this.ripples.push({ x, y, size: 240 * u, elapsed: 0, dur: 0.6, color: accent, width: 3 * u });
  }

  update(dt: number): void {
    const d = Math.min(0.05, Math.max(0, dt));
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += d;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * d;
      p.vx *= Math.pow(p.drag, d * 60);
      p.vy *= Math.pow(p.drag, d * 60);
      p.x += p.vx * d;
      p.y += p.vy * d;
      p.rot += p.vr * d;
    }
    for (let i = this.sheets.length - 1; i >= 0; i--) {
      const s = this.sheets[i];
      s.elapsed += d;
      if (s.elapsed >= s.dur) this.sheets.splice(i, 1);
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.elapsed += d;
      b.rot += b.vr * d;
      if (b.elapsed >= b.dur) this.bursts.splice(i, 1);
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.elapsed += d;
      if (r.elapsed >= r.dur) this.ripples.splice(i, 1);
    }
    this.flash = Math.max(0, this.flash - d * 3.4);
    this.shake = Math.max(0, this.shake - d * 38);
    this.comboBreak = Math.max(0, this.comboBreak - d * 2.4);
  }

  /** Random current shake offset (call once per frame if shake > 0). */
  shakeOffset(): [number, number] {
    if (this.shake <= 0.05) return [0, 0];
    return [(this.rand() - 0.5) * 2 * this.shake, (this.rand() - 0.5) * 2 * this.shake];
  }

  /** Gameplay effects drawn under the notes (bursts, sheets, particles, ripples). */
  drawBack(ctx: CanvasRenderingContext2D): void {
    // Ripples (ring outlines).
    for (const r of this.ripples) {
      const t = clamp(r.elapsed / r.dur, 0, 1);
      const rad = r.size * (0.35 + easeOutCubic(t) * 0.9);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - t) * 0.7;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - t * 0.5);
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad, rad * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Image bursts (equipped VFX).
    for (const b of this.bursts) {
      const img = images.get(b.src);
      const t = clamp(b.elapsed / b.dur, 0, 1);
      if (!img) continue;
      const size = b.size * (b.startScale + (b.endScale - b.startScale) * easeOutCubic(t));
      ctx.save();
      if (b.additive) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = b.alpha * (1 - t * t);
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
      ctx.restore();
    }

    // Spritesheet animations.
    for (const s of this.sheets) {
      const def = SPRITES[s.key];
      const img = images.get(def.src);
      const t = clamp(s.elapsed / s.dur, 0, 1);
      if (!img) continue;
      let frame = Math.min(def.frames - 1, Math.floor((s.elapsed / s.dur) * def.frames));
      if (def.loop) frame = Math.floor(s.elapsed * def.fps) % def.frames;
      const sx = (frame % def.cols) * def.fw;
      const sy = Math.floor(frame / def.cols) * def.fh;
      const alpha = (s.key === 'perfectBurst' ? Math.min(1, 1.4 - t) : 1 - t * 0.35) * s.tintAlpha;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.drawImage(img, sx, sy, def.fw, def.fh, -s.size / 2, -s.size / 2, s.size, s.size);
      ctx.restore();
    }

    // Pooled particles.
    ctx.save();
    for (const p of this.particles) {
      if (!p.active) continue;
      const t = p.life / p.maxLife;
      const alpha = clamp(1 - t, 0, 1) * 0.95;
      const img = images.get(PARTICLE_SPRITES[p.imgIndex % PARTICLE_SPRITES.length]);
      ctx.save();
      if (p.additive) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      const s = p.size * (1 - 0.45 * t);
      if (img) {
        ctx.drawImage(img, -s / 2, -s / 2, s, s);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /** Full-canvas overlays drawn above notes: soft flash and combo-break vignette. */
  drawOverlay(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Perfect flash overlay.
    if (this.flash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(w / 2, h * 0.68, 0, w / 2, h * 0.68, w * 0.62);
      g.addColorStop(0, hexA(this.flashColor, 0.16 * this.flash));
      g.addColorStop(0.5, hexA(this.flashColor, 0.06 * this.flash));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Combo-break vignette.
    if (this.comboBreak > 0.02) {
      ctx.save();
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(255,40,80,0)');
      g.addColorStop(1, `rgba(255,40,90,${0.2 * this.comboBreak})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
}

function hexA(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
}
