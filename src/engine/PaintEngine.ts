import * as THREE from 'three';
import { createBrushStamp } from './stamps';
import type { RGBA, Stroke, Stamp, EngineSettings } from '../types';

const STAMP_SIZE = 160;
const MAX_HISTORY = 600;

export interface EngineCallbacks {
  onChange?: () => void; // painting data changed -> redraw
  onHistoryChange?: () => void; // undo/redo availability changed
}

/**
 * PaintEngine owns the offscreen 2D canvases that back the painting layer:
 *  - colorCanvas: accumulates RGBA paint colour (the "base colour").
 *  - heightCanvas: accumulates a grayscale height field (white = thick paint).
 * Both are wrapped in THREE.CanvasTextures consumed by the impasto shader.
 *
 * Strokes are stored as parameters (radius + chain of deposits), never as
 * pixel snapshots, so undo/redo re-deposits strokes cheaply.
 */
export class PaintEngine {
  readonly colorCanvas: HTMLCanvasElement;
  readonly heightCanvas: HTMLCanvasElement;
  readonly bgCanvas: HTMLCanvasElement;
  readonly colorTex: THREE.CanvasTexture;
  readonly heightTex: THREE.CanvasTexture;
  readonly bgTex: THREE.CanvasTexture;

  private colorCtx: CanvasRenderingContext2D;
  private heightCtx: CanvasRenderingContext2D;
  private bgCtx: CanvasRenderingContext2D;
  private tintCanvas: HTMLCanvasElement;
  private tintCtx: CanvasRenderingContext2D;
  private readonly mask: HTMLCanvasElement;

  private strokes: Stroke[] = [];
  private present = -1; // index of the last committed stroke
  private current: Stroke | null = null;

  private width: number;
  private height: number;
  settings: EngineSettings;
  private cb: EngineCallbacks;

  constructor(width: number, height: number, settings: EngineSettings, cb: EngineCallbacks = {}) {
    this.width = width;
    this.height = height;
    this.settings = settings;
    this.cb = cb;

    this.colorCanvas = document.createElement('canvas');
    this.heightCanvas = document.createElement('canvas');
    this.bgCanvas = document.createElement('canvas');
    this.tintCanvas = document.createElement('canvas');

    this.colorCanvas.width = width;
    this.colorCanvas.height = height;
    this.heightCanvas.width = width;
    this.heightCanvas.height = height;
    this.bgCanvas.width = width;
    this.bgCanvas.height = height;
    this.tintCanvas.width = STAMP_SIZE;
    this.tintCanvas.height = STAMP_SIZE;

    this.colorCtx = this.colorCanvas.getContext('2d')!;
    this.heightCtx = this.heightCanvas.getContext('2d')!;
    this.bgCtx = this.bgCanvas.getContext('2d', { willReadFrequently: true })!;
    this.tintCtx = this.tintCanvas.getContext('2d')!;

    this.mask = createBrushStamp(STAMP_SIZE);

    this.colorTex = new THREE.CanvasTexture(this.colorCanvas);
    this.heightTex = new THREE.CanvasTexture(this.heightCanvas);
    this.bgTex = new THREE.CanvasTexture(this.bgCanvas);
    this.configureTextures();

    this.clearBackground();
  }

  private configureTextures() {
    [this.colorTex, this.heightTex, this.bgTex].forEach((t) => {
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
    });
  }

  get engineWidth() {
    return this.width;
  }
  get engineHeight() {
    return this.height;
  }

  /** True if a reference image has been loaded (vs. blank casual canvas). */
  hasImage = false;

  /**
   * Resize every backing canvas. Clears all painting (a resize invalidates
   * pixel data). Used when an image is imported or the casual canvas changes.
   */
  setSize(width: number, height: number) {
    this.width = width;
    this.height = height;
    [this.colorCanvas, this.heightCanvas, this.bgCanvas].forEach((c) => {
      c.width = width;
      c.height = height;
    });
    this.configureTextures();
    this.resetPaint();
  }

  /** Load a reference image, sizing the canvas to the (downscaled) image. */
  loadImage(img: HTMLImageElement | ImageBitmap) {
    const maxDim = 1600;
    let w = (img as HTMLImageElement).naturalWidth || img.width;
    let h = (img as HTMLImageElement).naturalHeight || img.height;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
    this.setSize(w, h);
    this.bgCtx.clearRect(0, 0, w, h);
    this.bgCtx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    this.bgTex.needsUpdate = true;
    this.hasImage = true;
  }

  /** Replace the background with a blank white "paper". */
  clearBackground() {
    this.bgCtx.clearRect(0, 0, this.width, this.height);
    this.bgCtx.fillStyle = '#f4f1ea';
    this.bgCtx.fillRect(0, 0, this.width, this.height);
    this.bgTex.needsUpdate = true;
    this.hasImage = false;
  }

  /** Sample the exact RGBA colour under a canvas-space point. */
  sampleColorAt(x: number, y: number): RGBA {
    const cx = Math.min(this.width - 1, Math.max(0, Math.round(x)));
    const cy = Math.min(this.height - 1, Math.max(0, Math.round(y)));
    const d = this.bgCtx.getImageData(cx, cy, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  }

  updateSettings(s: EngineSettings) {
    this.settings = s;
  }

  // ---- Stamping -----------------------------------------------------------

  private stamp(
    x: number,
    y: number,
    angle: number,
    radius: number,
    r: number,
    g: number,
    b: number,
    op: number,
  ) {
    const ss = STAMP_SIZE;
    const tc = this.tintCtx;
    tc.globalCompositeOperation = 'source-over';
    tc.globalAlpha = 1;
    tc.clearRect(0, 0, ss, ss);
    tc.drawImage(this.mask, 0, 0);
    // Tint the mask to the sampled colour, preserving its alpha pattern.
    tc.globalCompositeOperation = 'source-in';
    tc.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},1)`;
    tc.fillRect(0, 0, ss, ss);

    const rad = Math.max(0.5, radius);
    const d = rad * 2;
    const o = Math.min(1, Math.max(0, op));

    const cCtx = this.colorCtx;
    cCtx.save();
    cCtx.globalAlpha = o;
    cCtx.translate(x, y);
    cCtx.rotate(angle);
    cCtx.drawImage(this.tintCanvas, -rad, -rad, d, d);
    cCtx.restore();

    const hCtx = this.heightCtx;
    hCtx.save();
    hCtx.globalAlpha = o;
    hCtx.translate(x, y);
    hCtx.rotate(angle);
    hCtx.drawImage(this.mask, -rad, -rad, d, d);
    hCtx.restore();
  }

  /**
   * Re-deposit a stored stroke exactly as it was drawn. The stamps array is
   * already densely interpolated at draw time, so we stamp each point once
   * (no extra interpolation) to keep undo/redo visually identical.
   */
  private depositStroke(s: Stroke) {
    const st = s.stamps;
    if (st.length === 0) return;
    const first = st[0];
    this.stamp(first.x, first.y, 0, s.radius, first.r, first.g, first.b, first.op);
    for (let i = 1; i < st.length; i++) {
      const p = st[i];
      const prev = st[i - 1];
      const angle = Math.atan2(p.y - prev.y, p.x - prev.x);
      this.stamp(p.x, p.y, angle, s.radius, p.r, p.g, p.b, p.op);
    }
  }

  // ---- Stroke lifecycle ---------------------------------------------------

  beginStroke(x: number, y: number, r: number, g: number, b: number, op: number) {
    this.current = { radius: this.settings.brushSize, stamps: [{ x, y, r, g, b, op }] };
    this.stamp(x, y, 0, this.settings.brushSize, r, g, b, op);
    this.notifyChange();
  }

  extendStroke(x: number, y: number, r: number, g: number, b: number, op: number) {
    if (!this.current) return;
    const prev = this.current.stamps[this.current.stamps.length - 1];
    const dx = x - prev.x;
    const dy = y - prev.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.5) return;
    const angle = Math.atan2(dy, dx);
    const step = Math.max(1, this.settings.brushSize * 0.4);
    const n = Math.max(1, Math.ceil(dist / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const px = prev.x + dx * t;
      const py = prev.y + dy * t;
      this.current.stamps.push({ x: px, y: py, r, g, b, op });
      this.stamp(px, py, angle, this.settings.brushSize, r, g, b, op);
    }
    // The last interpolated point equals (x, y); no extra push needed.
    this.notifyChange();
  }

  endStroke() {
    if (!this.current) return;
    // Drop any redo branch.
    if (this.present < this.strokes.length - 1) {
      this.strokes = this.strokes.slice(0, this.present + 1);
    }
    this.strokes.push(this.current);
    this.present = this.strokes.length - 1;
    if (this.strokes.length > MAX_HISTORY) {
      this.strokes.shift();
      this.present--;
    }
    this.current = null;
    this.notifyChange();
    this.cb.onHistoryChange?.();
  }

  get strokeCount() {
    return this.present + 1;
  }
  canUndo() {
    return this.present >= 0;
  }
  canRedo() {
    return this.present < this.strokes.length - 1;
  }

  undo() {
    if (this.present < 0) return;
    this.present--;
    this.rerender();
    this.cb.onHistoryChange?.();
  }

  redo() {
    if (this.present >= this.strokes.length - 1) return;
    this.present++;
    this.rerender();
    this.cb.onHistoryChange?.();
  }

  clear() {
    this.strokes = [];
    this.present = -1;
    this.current = null;
    this.clearPaint();
    this.notifyChange();
    this.cb.onHistoryChange?.();
  }

  private rerender() {
    this.clearPaint();
    for (let i = 0; i <= this.present; i++) {
      this.depositStroke(this.strokes[i]);
    }
    this.notifyChange();
  }

  private clearPaint() {
    this.colorCtx.clearRect(0, 0, this.width, this.height);
    this.heightCtx.clearRect(0, 0, this.width, this.height);
  }

  private resetPaint() {
    this.strokes = [];
    this.present = -1;
    this.current = null;
    this.clearPaint();
    this.notifyChange();
    this.cb.onHistoryChange?.();
  }

  private notifyChange() {
    this.colorTex.needsUpdate = true;
    this.heightTex.needsUpdate = true;
    this.cb.onChange?.();
  }
}
