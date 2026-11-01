/**
 * Procedural brush stamp assets.
 *
 * - createBrushBase:  a white-alpha stamp with vertical bristle streaks and
 *   micro-noise. Tint it with a solid colour via tintBrush() to paint.
 * - createHeightBase: a grayscale stamp that deposits "height". Stamping it
 *   additively (globalCompositeOperation = 'lighter') builds ridges where
 *   strokes overlap.
 */

/** White alpha stamp with vertical bristle streaks (used for color layer). */
export function createBrushBase(size = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Bristle streaks + micro noise modulate the alpha.
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const bristle = Math.sin(x * 1.7 + Math.sin(y * 0.05) * 0.8) * 0.5 + 0.5;
      const micro = Math.sin(x * 4.1) * 0.5 + 0.5;
      const factor = 0.45 + bristle * 0.4 + micro * 0.15;
      d[i + 3] = Math.min(255, d[i + 3] * factor);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Grayscale height stamp — additive deposits produce ridges & grooves. */
export function createHeightBase(size = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Bristle modulation on the grayscale channel.
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const b = Math.sin(x * 1.7 + Math.sin(y * 0.05) * 0.8) * 0.5 + 0.5;
      const factor = 0.55 + b * 0.45;
      d[i] = d[i] * factor;
      d[i + 1] = d[i];
      d[i + 2] = d[i];
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Tint a white-alpha base stamp with a solid color (preserves alpha pattern). */
export function tintBrush(base: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = base.width;
  c.height = base.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}
