/**
 * Procedural brush stamp assets.
 *
 * - createBrushBase:  a white-alpha mound with strong vertical bristle
 *   streaks and fine grain. Tint it with a solid colour via tintBrush().
 * - createHeightBase: a grayscale mound that deposits "height", with sharp
 *   bristle grooves (ridge/groove pattern). Stamping it additively
 *   (globalCompositeOperation = 'lighter') builds ridges where strokes
 *   overlap and grooves where the brush drags.
 *
 * The `seed` parameter varies the bristle pattern so different strokes get
 * distinct textures instead of looking identical.
 */

/** White-alpha mound with bristle streaks + grain (color layer base). */
export function createBrushBase(size = 256, seed = 0): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  // Soft radial mound.
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.8, 'rgba(255,255,255,0.3)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Bristle streaks + grain modulate the alpha so the colour layer shows texture.
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const so = seed * 12.9898;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const bristle = Math.sin(x * 2.1 + Math.sin(y * 0.05 + so) * 0.9) * 0.5 + 0.5;
      const grain = Math.sin(x * 6.7 + y * 5.3 + so) * 0.5 + 0.5;
      const factor = 0.35 + bristle * 0.5 + grain * 0.15;
      d[i + 3] = Math.min(255, d[i + 3] * factor);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Grayscale height mound with sharp bristle grooves (height layer). */
export function createHeightBase(size = 256, seed = 0): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  // Soft radial mound (alpha = how much height is deposited).
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.8, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Strong bristle grooves + grain modulate the grayscale value, so the
  // deposited height has ridges (bright) and grooves (dark) inside the stroke.
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const so = seed * 12.9898;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const bristle = Math.sin(x * 2.4 + Math.sin(y * 0.06 + so) * 1.2) * 0.5 + 0.5;
      const grain = Math.sin(x * 7.1 + y * 6.1 + so) * 0.5 + 0.5;
      const factor = 0.25 + bristle * 0.6 + grain * 0.15;
      const v = Math.min(255, Math.round(d[i] * factor));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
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
