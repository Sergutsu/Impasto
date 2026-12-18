import type { BrushPreset } from '../types';

/** Artist starting points, not separate physics engines. Every control remains editable. */
export const BRUSH_PRESETS: BrushPreset[] = [
  {
    id: 'loaded-flat',
    name: 'Loaded flat',
    description: 'Distinct bristle ridges with a slow, buttery dry-out.',
    brushType: 'flat',
    size: 64,
    opacity: 88,
    thickness: 76,
    settings: {
      model: 'bristle', bristleCount: 28, spread: 78, stiffness: 68, jitter: 18,
      paintLoad: 92, dryOut: 16, pickup: 10, leveling: 12, colorVariation: 14,
    },
  },
  {
    id: 'dry-fan',
    name: 'Dry fan',
    description: 'Broken, scratchy marks for dragging paint over canvas tooth.',
    brushType: 'fan',
    size: 82,
    opacity: 72,
    thickness: 48,
    settings: {
      model: 'bristle', bristleCount: 36, spread: 96, stiffness: 28, jitter: 62,
      paintLoad: 38, dryOut: 78, pickup: 20, leveling: 8, colorVariation: 28,
    },
  },
  {
    id: 'wet-blend',
    name: 'Wet blend',
    description: 'Soft pigment pickup, subtractive mixing, and conservative leveling.',
    brushType: 'round',
    size: 72,
    opacity: 68,
    thickness: 54,
    settings: {
      model: 'fluid', bristleCount: 18, spread: 62, stiffness: 72, jitter: 12,
      paintLoad: 88, dryOut: 10, pickup: 68, leveling: 52, colorVariation: 10,
    },
  },
  {
    id: 'knife',
    name: 'Palette knife',
    description: 'A clean, raised smear with broad highlights and minimal bristle noise.',
    brushType: 'knife',
    size: 92,
    opacity: 92,
    thickness: 88,
    settings: {
      model: 'stamp', spread: 40, stiffness: 92, jitter: 4,
      paintLoad: 96, dryOut: 4, pickup: 8, leveling: 30, colorVariation: 5,
    },
  },
];
