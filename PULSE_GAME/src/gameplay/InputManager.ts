import type { GameplayEngine } from './GameplayEngine';
import type { GameRenderer } from '../render/Renderer';

export interface InputOptions {
  getTime: () => number;
  isEnabled: () => boolean;
  onPadTouch?: (pad: number) => void;
}

const KEY_TO_PAD: Record<string, number> = {
  KeyD: 0,
  KeyF: 1,
  KeyJ: 2,
  KeyK: 3,
};

/**
 * Multi-touch pointer input (one pointer per finger) + keyboard fallback
 * (D, F, J, K), mapped to the four force pads by the renderer geometry.
 */
export class InputManager {
  private canvas: HTMLCanvasElement;
  private renderer: GameRenderer;
  private engine: GameplayEngine | null = null;
  private opts: InputOptions;
  private pointers = new Map<number, number>(); // pointerId -> current pad
  private keysDown = new Set<string>();
  private attached = false;

  constructor(canvas: HTMLCanvasElement, renderer: GameRenderer, opts: InputOptions) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.opts = opts;
  }

  setEngine(engine: GameplayEngine | null): void {
    this.engine = engine;
    this.pointers.clear();
    this.keysDown.clear();
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('lostpointercapture', this.onLostCapture);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('lostpointercapture', this.onLostCapture);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.pointers.clear();
    this.keysDown.clear();
  }

  private onContextMenu = (e: Event) => e.preventDefault();

  private onPointerDown = (e: PointerEvent) => {
    if (!this.opts.isEnabled()) return;
    e.preventDefault();
    const pad = this.renderer.padFromX(e.clientX);
    this.pointers.set(e.pointerId, pad);
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* not supported */
    }
    this.opts.onPadTouch?.(pad);
    this.engine?.pressPad(pad, this.opts.getTime(), e.pointerId);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.opts.isEnabled()) return;
    const prev = this.pointers.get(e.pointerId);
    if (prev === undefined) return;
    const pad = this.renderer.padFromX(e.clientX);
    if (pad === prev) return;
    this.pointers.set(e.pointerId, pad);
    this.opts.onPadTouch?.(pad);
    this.engine?.movePointer(e.pointerId, pad, this.opts.getTime());
  };

  private onPointerUp = (e: PointerEvent) => {
    const pad = this.pointers.get(e.pointerId);
    if (pad === undefined) return;
    this.pointers.delete(e.pointerId);
    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (this.opts.isEnabled()) {
      this.engine?.releasePad(pad, this.opts.getTime(), e.pointerId);
    }
  };

  private onLostCapture = (e: PointerEvent) => {
    const pad = this.pointers.get(e.pointerId);
    if (pad === undefined) return;
    this.pointers.delete(e.pointerId);
    if (this.opts.isEnabled()) this.engine?.releasePad(pad, this.opts.getTime(), e.pointerId);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.opts.isEnabled()) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    const pad = KEY_TO_PAD[e.code];
    if (pad === undefined || e.repeat || this.keysDown.has(e.code)) return;
    e.preventDefault();
    this.keysDown.add(e.code);
    const pid = 100 + pad;
    this.opts.onPadTouch?.(pad);
    this.engine?.pressPad(pad, this.opts.getTime(), pid);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const pad = KEY_TO_PAD[e.code];
    if (pad === undefined || !this.keysDown.has(e.code)) return;
    this.keysDown.delete(e.code);
    if (this.opts.isEnabled()) {
      this.engine?.releasePad(pad, this.opts.getTime(), 100 + pad);
    }
  };

  private onBlur = () => {
    // Release any held key when the window loses focus.
    for (const code of this.keysDown) {
      const pad = KEY_TO_PAD[code];
      if (pad !== undefined && this.opts.isEnabled()) {
        this.engine?.releasePad(pad, this.opts.getTime(), 100 + pad);
      }
    }
    this.keysDown.clear();
  };

  /** Release all active pointers and keys (used when pausing). */
  releaseAll(): void {
    for (const [pid, pad] of this.pointers) {
      this.engine?.releasePad(pad, this.opts.getTime(), pid);
    }
    this.pointers.clear();
    for (const code of this.keysDown) {
      const pad = KEY_TO_PAD[code];
      if (pad !== undefined) this.engine?.releasePad(pad, this.opts.getTime(), 100 + pad);
    }
    this.keysDown.clear();
  }
}
