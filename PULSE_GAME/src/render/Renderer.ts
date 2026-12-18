import { images, PARTICLE_SPRITES } from '../core/Assets';
import type { RuntimeNote } from '../core/types';
import { clamp, lerp, seededRandom } from '../core/utils';
import { VfxSystem } from './VfxSystem';

export interface RenderMeta {
  accent: string;
  accent2: string;
  background: string;
  skinUrl: string;
  trailUrl?: string;
  ringUrl?: string;
  impactUrl?: string;
  particleFxUrl?: string;
  approachTime: number;
  intensity: number;
  particleFactor: number;
  reduceMotion: boolean;
  largeTargets: boolean;
  bpm: number;
  duration: number;
  desktop: boolean;
}

export interface Geometry {
  W: number;
  H: number;
  u: number;
  railY: number;
  pads: number[];
  noteR: number;
  ringSize: number;
  spawnY: number;
}

interface AmbientDot {
  x: number; y: number; size: number; phase: number; speed: number; drift: number; img: number; alpha: number;
}

const KEY_LABELS = ['D', 'F', 'J', 'K'];

export class GameRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly vfx = new VfxSystem();
  private dpr = 1;
  private dprCap = 2;
  geom: Geometry;
  private ambient: AmbientDot[] = [];
  private lastBeatIdx = -1;
  private padPulse = [0, 0, 0, 0];
  private doubleGroups: { a: RuntimeNote; b: RuntimeNote }[] = [];

  constructor(canvas: HTMLCanvasElement, desktopHint = false) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D indisponible');
    this.ctx = ctx;
    this.desktopHint = desktopHint;
    this.geom = { W: 1, H: 1, u: 1, railY: 0, pads: [0, 0, 0, 0], noteR: 44, ringSize: 0, spawnY: 0 };
    this.buildAmbient();
    this.resize(2);
  }

  desktopHint: boolean;

  setDprCap(cap: number): void {
    this.dprCap = cap;
    this.resize(cap);
  }

  /** Actual DPR in use (after the quality cap and adaptive reduction). */
  get effectiveDpr(): number {
    return this.dpr;
  }

  resize(_cap?: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const W = Math.max(320, rect.width || window.innerWidth);
    const H = Math.max(240, rect.height || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(H * this.dpr);
    this.updateGeometry(W, H);
  }

  private updateGeometry(W: number, H: number): void {
    const u = Math.min(H / 900, W / 1500);
    const railY = H * 0.725;
    const pads = [0.2, 0.4, 0.6, 0.8].map((f) => W * f);
    const noteR = 46 * u * (this.largeTargets ? 1.12 : 1);
    const ringSize = 236 * u * (this.largeTargets ? 1.14 : 1);
    const spawnY = -noteR * 3.0;
    this.geom = { W, H, u, railY, pads, noteR, ringSize, spawnY };
    this.buildAmbient();
  }

  private largeTargets = false;

  setLargeTargets(v: boolean): void {
    if (this.largeTargets === v) return;
    this.largeTargets = v;
    const W = this.geom?.W ?? window.innerWidth;
    const H = this.geom?.H ?? window.innerHeight;
    this.updateGeometry(W, H);
  }

  private buildAmbient(): void {
    const rng = seededRandom(99);
    this.ambient = [];
    for (let i = 0; i < 26; i++) {
      this.ambient.push({
        x: rng(), y: rng(), size: 0.6 + rng() * 1.8, phase: rng() * Math.PI * 2,
        speed: 0.015 + rng() * 0.03, drift: 10 + rng() * 24,
        img: Math.floor(rng() * 6), alpha: 0.12 + rng() * 0.22,
      });
    }
  }

  padFromX(clientX: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * this.geom.W;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < 4; i++) {
      const d = Math.abs(x - this.geom.pads[i]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  padPos(pad: number): [number, number] {
    return [this.geom.pads[pad], this.geom.railY];
  }

  pulsePad(pad: number): void {
    if (pad >= 0 && pad < 4) this.padPulse[pad] = 1;
  }

  reset(notes: RuntimeNote[]): void {
    this.vfx.reset();
    this.lastBeatIdx = -1;
    this.padPulse = [0, 0, 0, 0];
    void notes;
  }

  setNotes(notes: RuntimeNote[]): void {
    // Pair linked double notes once.
    const map = new Map<string, RuntimeNote>();
    this.doubleGroups = [];
    for (const n of notes) {
      if (!n.linkedId) continue;
      if (n.part === 0) map.set(n.linkedId, n);
      else {
        const a = map.get(n.linkedId);
        if (a) this.doubleGroups.push({ a, b: n });
      }
    }
  }

  render(time: number, dt: number, notes: RuntimeNote[], meta: RenderMeta): void {
    const ctx = this.ctx;
    const { W, H, u, railY, pads, noteR, ringSize, spawnY } = this.geom;
    const d = Math.min(0.05, Math.max(0, dt));
    for (let i = 0; i < 4; i++) this.padPulse[i] = Math.max(0, this.padPulse[i] - d * 5.5);
    this.vfx.update(d);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const [shx, shy] = meta.reduceMotion ? [0, 0] : this.vfx.shakeOffset();
    ctx.save();
    ctx.translate(shx, shy);

    const beatF = time * (meta.bpm / 60);
    const beatIdx = Math.floor(beatF);
    const beatPhase = beatF - beatIdx;
    const beatPulse = time >= 0 ? Math.pow(1 - beatPhase, 3) : 0;
    const strongBeat = ((beatIdx % 4) + 4) % 4 === 0;
    if (beatIdx !== this.lastBeatIdx) {
      if (this.lastBeatIdx >= -1 && beatIdx === this.lastBeatIdx + 1 && time >= 0 && meta.intensity > 0.15) {
        this.vfx.spawnBeat(W / 2, railY, meta.accent, strongBeat, u * 0.9);
      }
      this.lastBeatIdx = beatIdx;
    }

    this.drawBackground(ctx, time, meta, beatPulse, strongBeat);
    const activePads = this.activePadMap(notes);
    this.drawRail(ctx, time, meta, beatPulse, u, railY, pads);
    // Hit bursts and particles sit under the notes so dense streams stay readable.
    this.vfx.drawBack(ctx);

    // Double links under orbs.
    for (const g of this.doubleGroups) {
      if (g.a.state !== 'pending' || g.b.state !== 'pending') continue;
      const tA = (g.a.time - time) / meta.approachTime;
      if (tA > 1.05) continue;
      const y = lerp(spawnY, railY, clamp(tA, 0, 1));
      this.drawDoubleLink(ctx, pads[g.a.pad], pads[g.b.pad], y, time, meta, noteR);
    }

    this.drawReceptors(ctx, time, meta, beatPulse, strongBeat, activePads);

    for (const n of notes) {
      if (n.state === 'done') continue;
      const t = (n.time - time) / meta.approachTime;
      const x = pads[n.pad];
      if (n.state === 'pending') {
        if (t > 1.06) continue;
        if (n.type === 'hold') this.drawHold(ctx, n, x, t, time, meta, noteR, ringSize, railY, spawnY, pads);
        else if (n.type === 'slide') this.drawSlide(ctx, n, x, t, time, meta, noteR, ringSize, railY, spawnY, pads);
        const y = lerp(spawnY, railY, clamp(t, 0, 1));
        const alpha = clamp((1.06 - t) / 0.1, 0, 1);
        this.drawTrail(ctx, x, y, t, meta, noteR, alpha);
        if (n.type === 'special') this.drawSpecialHalo(ctx, x, y, time, noteR);
        this.drawOrb(ctx, x, y, noteR, meta, alpha, n.type === 'special' ? 1.08 : 1, n.type, t);
        if (n.linkedId) this.drawTwinMark(ctx, x, y, noteR, meta, time, alpha);
      } else if (n.state === 'holding') {
        this.drawActiveHold(ctx, n, x, time, meta, noteR, ringSize, railY, pads, spawnY);
      } else if (n.state === 'sliding') {
        this.drawActiveSlide(ctx, n, time, meta, noteR, ringSize, railY, pads);
      }
    }

    this.vfx.drawOverlay(ctx, W, H);

    // Soft readability vignette on the edges.
    const vg = ctx.createRadialGradient(W / 2, H * 0.58, Math.min(W, H) * 0.34, W / 2, H * 0.58, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(4,2,14,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  private activePadMap(notes: RuntimeNote[]): boolean[] {
    const active = [false, false, false, false];
    for (const n of notes) {
      if (n.state === 'holding' || n.state === 'sliding') active[n.pad] = true;
    }
    return active;
  }

  private drawBackground(ctx: CanvasRenderingContext2D, time: number, meta: RenderMeta, beatPulse: number, strong: boolean): void {
    const { W, H } = this.geom;
    const img = images.get(meta.background);
    ctx.save();
    if (img) {
      const scale = Math.max(W / img.width, H / img.height) * (meta.reduceMotion ? 1.03 : 1.07 + 0.018 * Math.sin(time * 0.12));
      const dw = img.width * scale;
      const dh = img.height * scale;
      const drift = meta.reduceMotion ? 0 : Math.sin(time * 0.07) * W * 0.012;
      const dx = (W - dw) / 2 + drift;
      const dy = (H - dh) / 2 + (meta.reduceMotion ? 0 : Math.cos(time * 0.05) * H * 0.008);
      ctx.drawImage(img, dx, dy, dw, dh);
    } else {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#1a0f3d');
      g.addColorStop(0.5, '#120b2c');
      g.addColorStop(1, '#070614');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // Darken top and bottom for HUD legibility.
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(6,4,18,0.72)');
    shade.addColorStop(0.28, 'rgba(6,4,18,0.22)');
    shade.addColorStop(0.62, 'rgba(6,4,18,0.26)');
    shade.addColorStop(1, 'rgba(6,4,18,0.86)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);

    // Beat-reactive light.
    if (meta.intensity > 0.12) {
      const a = (0.06 + 0.1 * beatPulse * (strong ? 1.4 : 1)) * meta.intensity;
      const g = ctx.createRadialGradient(W / 2, H * 0.74, 0, W / 2, H * 0.74, W * 0.55);
      g.addColorStop(0, hexA(meta.accent, a));
      g.addColorStop(0.55, hexA(meta.accent2, a * 0.45));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Ambient floating particles using PULSE particle sprites.
    const count = Math.round(this.ambient.length * clamp(meta.particleFactor, 0.15, 1));
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
      const p = this.ambient[i];
      const px = p.x * W + Math.sin(time * 0.25 + p.phase) * p.drift * this.geom.u;
      const pyRaw = (p.y - time * p.speed) % 1;
      const py = (((pyRaw % 1) + 1) % 1) * H;
      const tw = 0.55 + 0.45 * Math.sin(time * 1.3 + p.phase * 2);
      const img = images.get(PARTICLE_SPRITES[p.img]);
      const size = (14 + p.size * 22) * this.geom.u;
      ctx.globalAlpha = p.alpha * tw * clamp(meta.intensity, 0.2, 1.2);
      if (img) ctx.drawImage(img, px - size / 2, py - size / 2, size, size);
      else {
        ctx.fillStyle = hexA(meta.accent2, 0.8);
        ctx.beginPath();
        ctx.arc(px, py, size * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawRail(
    ctx: CanvasRenderingContext2D, time: number, meta: RenderMeta, beatPulse: number, u: number,
    railY: number, pads: number[],
  ): void {
    const x0 = pads[0];
    const x3 = pads[3];
    const inset = this.geom.ringSize * 0.26;
    ctx.save();
    // Glass strip.
    const stripH = 26 * u;
    ctx.fillStyle = 'rgba(8,5,24,0.52)';
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5 * u;
    roundRect(ctx, x0 - inset, railY - stripH / 2, x3 - x0 + inset * 2, stripH, stripH / 2);
    ctx.fill();
    ctx.stroke();

    // Main glowing rail.
    const grad = ctx.createLinearGradient(x0, 0, x3, 0);
    grad.addColorStop(0, meta.accent);
    grad.addColorStop(0.5, meta.accent2);
    grad.addColorStop(1, meta.accent);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = grad;
    ctx.globalAlpha = 0.55 + 0.25 * beatPulse;
    ctx.lineWidth = 10 * u;
    ctx.shadowColor = meta.accent;
    ctx.shadowBlur = 26 * u * (0.7 + 0.5 * beatPulse);
    ctx.beginPath();
    ctx.moveTo(x0 - inset * 0.6, railY);
    ctx.lineTo(x3 + inset * 0.6, railY);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    ctx.moveTo(x0 - inset * 0.5, railY);
    ctx.lineTo(x3 + inset * 0.5, railY);
    ctx.stroke();

    // Energy wave along the rail.
    if (meta.intensity > 0.2) {
      ctx.globalAlpha = 0.34 * meta.intensity;
      ctx.strokeStyle = meta.accent2;
      ctx.lineWidth = 2.2 * u;
      ctx.beginPath();
      const N = 60;
      for (let i = 0; i <= N; i++) {
        const f = i / N;
        const px = lerp(x0 - inset, x3 + inset, f);
        const amp = (5 + 9 * beatPulse) * u;
        const py = railY + Math.sin(f * 16 + time * 4.2) * amp * Math.sin(f * Math.PI);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawReceptors(
    ctx: CanvasRenderingContext2D, time: number, meta: RenderMeta, beatPulse: number, strong: boolean,
    activePads: boolean[],
  ): void {
    const { u, railY, pads, noteR, ringSize } = this.geom;
    for (let i = 0; i < 4; i++) {
      const x = pads[i];
      const pressed = this.padPulse[i];
      const active = activePads[i];
      const scale = 1 + 0.028 * beatPulse + 0.055 * pressed + (active ? 0.035 : 0);
      ctx.save();
      // Outer glow.
      const glowR = ringSize * 0.62;
      const g = ctx.createRadialGradient(x, railY, ringSize * 0.1, x, railY, glowR);
      const glowA = (0.22 + 0.18 * pressed + 0.12 * beatPulse * (strong ? 1.3 : 1)) * clamp(meta.intensity, 0.35, 1.2);
      g.addColorStop(0, hexA(meta.accent, glowA));
      g.addColorStop(0.55, hexA(meta.accent2, glowA * 0.45));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, railY, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Ring asset.
      const ringImg = images.get(meta.ringUrl);
      const rot = meta.reduceMotion ? 0 : time * 0.22 + i * 0.4;
      ctx.translate(x, railY);
      ctx.rotate(rot);
      if (ringImg) {
        const s = ringSize * scale;
        ctx.drawImage(ringImg, -s / 2, -s / 2, s, s);
      } else {
        ctx.strokeStyle = meta.accent;
        ctx.lineWidth = 6 * u;
        ctx.beginPath();
        ctx.arc(0, 0, ringSize * 0.35 * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.rotate(-rot);

      // Glass core.
      const coreR = noteR * 1.04;
      const cg = ctx.createRadialGradient(0, -coreR * 0.2, coreR * 0.1, 0, 0, coreR);
      cg.addColorStop(0, 'rgba(24,16,58,0.72)');
      cg.addColorStop(1, 'rgba(7,5,20,0.88)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hexA(meta.accent2, 0.35 + 0.35 * pressed);
      ctx.lineWidth = 1.8 * u;
      ctx.stroke();

      // Active hold/slide progress arc.
      if (active) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 3 * u;
        ctx.beginPath();
        ctx.arc(0, 0, ringSize * 0.365, -Math.PI / 2, Math.PI * 2 - Math.PI / 2 - 0.9);
        ctx.stroke();
      }
      ctx.restore();

      // Key hint (desktop only).
      if (meta.desktop) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = '#FFF6FF';
        ctx.font = `600 ${Math.max(10, 13 * u)}px Manrope, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(KEY_LABELS[i], x, railY + ringSize * 0.44);
        ctx.restore();
      }
    }
  }

  private drawOrb(
    ctx: CanvasRenderingContext2D, x: number, y: number, r: number, meta: RenderMeta, alpha: number,
    scale = 1, type?: string, t = 1,
  ): void {
    const img = images.get(meta.skinUrl);
    ctx.save();
    ctx.globalAlpha = alpha;
    const press = t < 0.12 ? 1 - clamp(t, 0, 0.12) / 0.12 : 0;
    const s = r * (2.42 * scale + press * 0.16);
    // Halo.
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * (type === 'special' ? 2.0 : 1.55));
    g.addColorStop(0, hexA(type === 'special' ? '#FFD84D' : meta.accent, 0.42 * alpha));
    g.addColorStop(0.6, hexA(meta.accent2, 0.16 * alpha));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * (type === 'special' ? 2.0 : 1.55), 0, Math.PI * 2);
    ctx.fill();
    if (img) {
      ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
    } else {
      // Fallback orb if the skin image is missing.
      const og = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      og.addColorStop(0, '#FFF6FF');
      og.addColorStop(0.4, meta.accent2);
      og.addColorStop(1, meta.accent);
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.86, 0, Math.PI * 2);
      ctx.fill();
    }
    // White rim for readability on bright backgrounds.
    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.2, r * 0.045);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawTrail(
    ctx: CanvasRenderingContext2D, x: number, y: number, t: number, meta: RenderMeta, noteR: number, alpha: number,
  ): void {
    const trail = images.get(meta.trailUrl);
    if (!trail || t < 0.02 || t > 1.0 || meta.intensity < 0.1) return;
    const w = noteR * 5.4;
    const h = noteR * 2.5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5 * alpha;
    ctx.translate(x, y - noteR * 1.85);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(trail, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  private drawDoubleLink(
    ctx: CanvasRenderingContext2D, xa: number, xb: number, y: number, time: number, meta: RenderMeta, noteR: number,
  ): void {
    const x0 = Math.min(xa, xb);
    const x1 = Math.max(xa, xb);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, hexA(meta.accent, 0.15));
    g.addColorStop(0.5, '#FFFFFF');
    g.addColorStop(1, hexA(meta.accent2, 0.15));
    ctx.strokeStyle = g;
    ctx.lineWidth = noteR * 0.16;
    ctx.shadowColor = meta.accent;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.setLineDash([noteR * 0.32, noteR * 0.28]);
    ctx.lineDashOffset = -time * 100;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1.5, noteR * 0.055);
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.restore();
  }

  private drawTwinMark(
    ctx: CanvasRenderingContext2D, x: number, y: number, noteR: number, meta: RenderMeta, time: number, alpha: number,
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y - noteR * 1.25);
    ctx.rotate(time * 1.1);
    const s = noteR * 0.42;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.6, noteR * 0.07);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s, 0);
    ctx.lineTo(0, s);
    ctx.lineTo(-s, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = meta.accent2;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSpecialHalo(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, noteR: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 7);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(x, y);
    ctx.rotate(time * 1.4);
    ctx.strokeStyle = hexA('#FFD84D', 0.9);
    ctx.lineWidth = Math.max(2, noteR * 0.075);
    for (let k = 0; k < 2; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 4);
      const r1 = noteR * (1.42 + 0.1 * pulse);
      const r2 = noteR * 0.4;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rr = i % 2 === 0 ? r1 : r2;
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = hexA('#FFF6FF', 0.6 + 0.3 * pulse);
    ctx.lineWidth = Math.max(1.5, noteR * 0.05);
    ctx.beginPath();
    ctx.arc(0, 0, noteR * (1.2 + 0.08 * pulse), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawHold(
    ctx: CanvasRenderingContext2D, n: RuntimeNote, x: number, t: number, time: number, meta: RenderMeta,
    noteR: number, _ringSize: number, railY: number, spawnY: number, _pads: number[],
  ): void {
    const travel = railY - spawnY;
    const yHead = railY - travel * clamp(t, 0, 1);
    const tEnd = ((n.end ?? n.time) - time) / meta.approachTime;
    const yTail = Math.max(spawnY - travel * 0.4, railY - travel * tEnd);
    if (yHead <= yTail + 4) return;
    const w = noteR * 1.1;
    ctx.save();
    ctx.globalAlpha = 0.95;
    const g = ctx.createLinearGradient(0, yTail, 0, yHead);
    g.addColorStop(0, hexA(meta.accent2, 0.25));
    g.addColorStop(0.5, hexA(meta.accent, 0.62));
    g.addColorStop(1, hexA(meta.accent2, 0.92));
    ctx.fillStyle = g;
    roundRect(ctx, x - w / 2, yTail, w, yHead - yTail, w / 2);
    ctx.fill();
    // Clip trail texture inside the ribbon.
    const trail = images.get(meta.trailUrl);
    ctx.save();
    roundRect(ctx, x - w / 2, yTail, w, yHead - yTail, w / 2);
    ctx.clip();
    if (trail) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55;
      const tw = w * 2.1;
      const th = yHead - yTail + w;
      ctx.drawImage(trail, x - tw / 2, yTail - w * 0.3, tw, th);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = Math.max(1.5, noteR * 0.06);
    ctx.setLineDash([noteR * 0.5, noteR * 0.5]);
    ctx.lineDashOffset = -time * 110;
    ctx.beginPath();
    ctx.moveTo(x, yTail + w * 0.4);
    ctx.lineTo(x, yHead - w * 0.2);
    ctx.stroke();
    ctx.restore();
    // Bright outline.
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = Math.max(1.2, noteR * 0.045);
    ctx.setLineDash([]);
    roundRect(ctx, x - w / 2, yTail, w, yHead - yTail, w / 2);
    ctx.stroke();
    // Tail cap.
    ctx.globalAlpha = 1;
    ctx.fillStyle = meta.accent2;
    ctx.beginPath();
    ctx.arc(x, yTail + w * 0.32, w * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.5, noteR * 0.06);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x, yTail + w * 0.32, w * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawActiveHold(
    ctx: CanvasRenderingContext2D, n: RuntimeNote, x: number, time: number, meta: RenderMeta, noteR: number,
    ringSize: number, railY: number, pads: number[], spawnY: number,
  ): void {
    const travel = railY - spawnY;
    const tEnd = ((n.end ?? n.time) - time) / meta.approachTime;
    const yTail = Math.max(spawnY - travel * 0.4, railY - travel * tEnd);
    const w = noteR * 1.1;
    const progress = clamp((time - n.time) / Math.max(0.001, (n.end ?? n.time) - n.time), 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, yTail, 0, railY);
    g.addColorStop(0, hexA(meta.accent2, 0.1));
    g.addColorStop(0.6, hexA(meta.accent, 0.6));
    g.addColorStop(1, '#FFFFFF');
    ctx.fillStyle = g;
    roundRect(ctx, x - w / 2, yTail, w, Math.max(8, railY - yTail), w / 2);
    ctx.fill();
    // Energy pulses rising along the beam.
    for (let k = 0; k < 3; k++) {
      const f = ((time * 1.8 + k / 3) % 1);
      const py = lerp(railY, yTail, f);
      ctx.globalAlpha = 0.65 * (1 - f);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(x, py, w * 0.34, w * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const px = pads[n.pad];
    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4.5 * this.geom.u;
    ctx.shadowColor = meta.accent2;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(px, railY, ringSize * 0.365, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();
    ctx.restore();

    this.drawOrb(ctx, px, railY, noteR, meta, 1, 1.06 + 0.04 * Math.sin(time * 18), 'hold', 0);
  }

  private drawSlide(
    ctx: CanvasRenderingContext2D, n: RuntimeNote, x: number, t: number, time: number, meta: RenderMeta,
    noteR: number, ringSize: number, railY: number, spawnY: number, pads: number[],
  ): void {
    const to = n.to ?? n.pad;
    const xt = pads[to];
    const yHead = lerp(spawnY, railY, clamp(t, 0, 1));
    const endX = xt;
    const endY = railY - ringSize * 0.06;
    const cpX = (x + xt) / 2;
    const cpY = Math.min(yHead, railY - noteR * 2.6) - noteR * 1.3;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(x, yHead, xt, railY);
    g.addColorStop(0, hexA(meta.accent2, 0.9));
    g.addColorStop(1, hexA(meta.accent, 0.35));
    ctx.strokeStyle = g;
    ctx.lineWidth = noteR * 0.5;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(x, yHead);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1.8, noteR * 0.09);
    ctx.setLineDash([noteR * 0.42, noteR * 0.38]);
    ctx.lineDashOffset = -time * 140;
    ctx.beginPath();
    ctx.moveTo(x, yHead);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);
    // Arrow head near the target.
    const q = quadraticPoint(x, yHead, cpX, cpY, endX, endY, 0.82);
    const q2 = quadraticPoint(x, yHead, cpX, cpY, endX, endY, 0.9);
    const ang = Math.atan2(q2.y - q.y, q2.x - q.x);
    ctx.translate(q2.x, q2.y);
    ctx.rotate(ang);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(noteR * 0.42, 0);
    ctx.lineTo(-noteR * 0.22, -noteR * 0.3);
    ctx.lineTo(-noteR * 0.22, noteR * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Highlight the target receptor.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.6 + 0.4 * Math.sin(time * 6);
    ctx.strokeStyle = hexA('#FFFFFF', 0.55 + 0.35 * pulse);
    ctx.lineWidth = 3.5 * this.geom.u;
    ctx.beginPath();
    ctx.arc(xt, railY, ringSize * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = hexA(meta.accent2, 0.8);
    ctx.lineWidth = 2 * this.geom.u;
    ctx.beginPath();
    ctx.arc(xt, railY, ringSize * 0.47, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawActiveSlide(
    ctx: CanvasRenderingContext2D, n: RuntimeNote, time: number, meta: RenderMeta, noteR: number,
    ringSize: number, railY: number, pads: number[],
  ): void {
    const xs = pads[n.pad];
    const xt = pads[n.to ?? n.pad];
    const progress = clamp((time - n.time) / Math.max(0.001, (n.end ?? n.time) - n.time), 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(xs, railY, xt, railY);
    g.addColorStop(0, hexA(meta.accent, 0.25));
    g.addColorStop(0.5, '#FFFFFF');
    g.addColorStop(1, hexA(meta.accent2, 0.35));
    ctx.strokeStyle = g;
    ctx.lineWidth = noteR * 0.7;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(xs, railY);
    ctx.lineTo(xt, railY);
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(2, noteR * 0.1);
    ctx.setLineDash([noteR * 0.45, noteR * 0.35]);
    ctx.lineDashOffset = -time * 180;
    ctx.beginPath();
    ctx.moveTo(xs, railY);
    ctx.lineTo(xt, railY);
    ctx.stroke();
    ctx.setLineDash([]);
    // Target beacon.
    const pulse = 0.65 + 0.35 * Math.sin(time * 14);
    ctx.strokeStyle = hexA('#FFFFFF', pulse);
    ctx.lineWidth = 4 * this.geom.u;
    ctx.beginPath();
    ctx.arc(xt, railY, ringSize * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    // Moving marker along the path.
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(lerp(xs, xt, Math.min(1, progress + 0.12)), railY - noteR * 0.55, noteR * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.drawOrb(ctx, xs, railY - noteR * 0.15, noteR * 0.9, meta, 1, 1.0, 'slide', 0);
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function quadraticPoint(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, t: number): { x: number; y: number } {
  const u = 1 - t;
  return { x: u * u * x0 + 2 * u * t * cx + t * t * x1, y: u * u * y0 + 2 * u * t * cy + t * t * y1 };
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
