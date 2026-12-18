export type Tool = 'brush' | 'knife' | 'eraser' | 'dropper' | 'hand';
export type BrushType = 'flat' | 'round' | 'fan' | 'knife';
export type PaintModel = 'stamp' | 'bristle' | 'fluid';
export type SpecularModel = 'blinn' | 'ggx';

export interface ReferenceImage {
  image: HTMLImageElement;
  src: string;
  name: string;
  isObjectUrl: boolean;
}

export interface PaintSettings {
  color: string;
  size: number;
  opacity: number;
  thickness: number;
  brushType: BrushType;
}

/**
 * Deposition controls are snapshotted at pointer-down. Surface controls are
 * intentionally live so an existing painting can be relit without repainting.
 */
export interface AdvancedBrushSettings {
  model: PaintModel;
  bristleCount: number;
  spread: number;
  stiffness: number;
  jitter: number;
  paintLoad: number;
  dryOut: number;
  pickup: number;
  leveling: number;
  pressureSensitivity: number;
  colorVariation: number;
  relief: number;
  gloss: number;
  roughness: number;
  cavity: number;
  canvasTooth: number;
  lightAngle: number;
  lightElevation: number;
  smoothNormals: boolean;
  specularModel: SpecularModel;
}

export const DEFAULT_ADVANCED_BRUSH: AdvancedBrushSettings = {
  model: 'bristle',
  bristleCount: 24,
  spread: 75,
  stiffness: 55,
  jitter: 25,
  paintLoad: 85,
  dryOut: 22,
  pickup: 12,
  leveling: 18,
  pressureSensitivity: 65,
  colorVariation: 18,
  relief: 75,
  gloss: 45,
  roughness: 32,
  cavity: 35,
  canvasTooth: 22,
  lightAngle: 135,
  lightElevation: 55,
  smoothNormals: true,
  specularModel: 'blinn',
};

export interface BrushPreset {
  id: string;
  name: string;
  description: string;
  brushType: BrushType;
  size: number;
  opacity: number;
  thickness: number;
  settings: Partial<AdvancedBrushSettings>;
}
