import type { BrushType } from '../types';

export interface BrushStamp {
  color: HTMLCanvasElement;
  height: HTMLCanvasElement;
  eraseHeight: HTMLCanvasElement;
}

const STAMP_SIZE = 256;

function hash(x: number, y: number, seed: number) {
  const value = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return value - Math.floor(value);
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function shapeDistance(type: BrushType, nx: number, ny: number) {
  if (type === 'flat') {
    return Math.hypot(nx, ny / 0.6);
  }
  if (type === 'fan') {
    const spread = 0.34 + ((nx + 1) / 2) * 0.42;
    return Math.hypot(nx * 0.92, ny / spread);
  }
  if (type === 'knife') {
    const qx = Math.abs(nx) - 0.78;
    const qy = Math.abs(ny) - 0.34;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 0.1;
  }
  return Math.hypot(nx, ny);
}

/**
 * Builds matched colour and height stamps. Both have transparent edges. The
 * renderer composites each stroke's height onto an opaque field separately,
 * which keeps overlapping stamps from creating artificial beads.
 */
export function createBrushStamp(type: BrushType, seed: number): BrushStamp {
  const color = document.createElement('canvas');
  const height = document.createElement('canvas');
  const eraseHeight = document.createElement('canvas');
  color.width = color.height = STAMP_SIZE;
  height.width = height.height = STAMP_SIZE;
  eraseHeight.width = eraseHeight.height = STAMP_SIZE;

  const colorCtx = color.getContext('2d', { willReadFrequently: true })!;
  const heightCtx = height.getContext('2d', { willReadFrequently: true })!;
  const eraseCtx = eraseHeight.getContext('2d', { willReadFrequently: true })!;
  const colorImage = colorCtx.createImageData(STAMP_SIZE, STAMP_SIZE);
  const heightImage = heightCtx.createImageData(STAMP_SIZE, STAMP_SIZE);
  const eraseImage = eraseCtx.createImageData(STAMP_SIZE, STAMP_SIZE);

  for (let y = 0; y < STAMP_SIZE; y++) {
    for (let x = 0; x < STAMP_SIZE; x++) {
      const i = (y * STAMP_SIZE + x) * 4;
      const nx = ((x + 0.5) / STAMP_SIZE) * 2 - 1;
      const ny = ((y + 0.5) / STAMP_SIZE) * 2 - 1;
      const distance = shapeDistance(type, nx, ny);
      const mask = 1 - smoothstep(0.76, 1, distance);
      const grain = hash(x, y, seed) - 0.5;

      // Long, slightly wavering bristle grooves run along the stroke (x axis).
      const warp = Math.sin(nx * 5 + seed * 1.7) * 0.8 + Math.sin(nx * 13 + seed) * 0.25;
      const bristle = Math.sin(ny * (type === 'knife' ? 20 : 54) + warp) * 0.5 + 0.5;
      const fineBristle = Math.sin(ny * 113 + warp * 2.4) * 0.5 + 0.5;
      const ridge = type === 'knife'
        ? 0.82 + bristle * 0.12 + grain * 0.06
        : 0.42 + bristle * 0.38 + fineBristle * 0.12 + grain * 0.08;
      const alpha = Math.max(0, Math.min(1, mask * (0.7 + ridge * 0.3)));

      colorImage.data[i] = 255;
      colorImage.data[i + 1] = 255;
      colorImage.data[i + 2] = 255;
      colorImage.data[i + 3] = Math.round(alpha * 255);

      const h = Math.round(Math.max(0, Math.min(1, mask * ridge)) * 255);
      heightImage.data[i] = h;
      heightImage.data[i + 1] = h;
      heightImage.data[i + 2] = h;
      heightImage.data[i + 3] = h > 0 ? 255 : 0;

      eraseImage.data[i] = 0;
      eraseImage.data[i + 1] = 0;
      eraseImage.data[i + 2] = 0;
      eraseImage.data[i + 3] = Math.round(mask * 255);
    }
  }

  colorCtx.putImageData(colorImage, 0, 0);
  heightCtx.putImageData(heightImage, 0, 0);
  eraseCtx.putImageData(eraseImage, 0, 0);
  return { color, height, eraseHeight };
}

export interface BristleSpec {
  /** Perpendicular offset in brush-size units. */
  offset: number;
  /** Along-stroke offset in brush-size units. */
  along: number;
  /** Relative bristle width; the renderer multiplies this by size / count. */
  width: number;
  /** Relative length of the bristle mark. */
  length: number;
  /** Normalized sideways bend at the end of the mark. */
  bend: number;
  phase: number;
  tone: number;
}

/**
 * A stable, seeded bristle layout. The same settings and seed produce the same
 * marks during live painting and history replay; no random state is hidden in
 * the canvas context.
 */
export function getBristleSpecs(
  type: BrushType,
  count: number,
  spread: number,
  stiffness: number,
  jitter: number,
  seed: number,
): BristleSpec[] {
  const amount = Math.max(1, Math.min(64, Math.round(count)));
  const spreadAmount = 0.12 + Math.max(0, Math.min(100, spread)) / 100 * 0.88;
  const loose = 1 - Math.max(0, Math.min(100, stiffness)) / 100;
  const rough = Math.max(0, Math.min(100, jitter)) / 100;
  return Array.from({ length: amount }, (_, index) => {
    const centered = amount === 1 ? 0 : index / (amount - 1) - 0.5;
    const randomA = hash(index + 1, 3, seed);
    const randomB = hash(index + 1, 7, seed + 19);
    const randomC = hash(index + 1, 11, seed + 41);
    let offset = centered * 0.96 * spreadAmount;
    let length = 0.78 + randomA * 0.22;
    if (type === 'round') {
      offset *= 0.82;
      length *= Math.max(0.42, Math.sqrt(Math.max(0.08, 1 - Math.pow(centered * 1.7, 2))));
    } else if (type === 'fan') {
      offset *= 0.82 + (centered + 0.5) * 0.42;
      length *= 0.78 + (centered + 0.5) * 0.34;
    } else if (type === 'knife') {
      offset *= 0.58;
      length = 0.94 + randomA * 0.06;
    }
    return {
      offset: offset + (randomB - 0.5) * rough * 0.075,
      along: (randomC - 0.5) * rough * 0.22,
      width: 0.52 + randomB * 0.94,
      length,
      bend: (randomA - 0.5) * loose * 0.22 + (randomC - 0.5) * rough * 0.08,
      phase: randomC * Math.PI * 2,
      tone: randomA,
    };
  });
}

export function tintBrush(base: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const tinted = document.createElement('canvas');
  tinted.width = base.width;
  tinted.height = base.height;
  const ctx = tinted.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, tinted.width, tinted.height);
  return tinted;
}
