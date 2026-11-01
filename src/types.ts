export type RGB = { r: number; g: number; b: number };
export type RGBA = RGB & { a: number };

/** A single deposited paint deposit along a stroke (canvas-space pixel coords). */
export interface Stamp {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  /** Effective deposit opacity (slider opacity * sampled alpha). */
  op: number;
}

/** A complete brush stroke: a radius and a chain of deposited stamps. */
export interface Stroke {
  radius: number;
  stamps: Stamp[];
}

export type SamplingMode = 'instant' | 'timer';
export type AppMode = 'reference' | 'casual';

export interface EngineSettings {
  brushSize: number;
  opacity: number;
  bumpStrength: number;
  specularStrength: number;
  shininess: number;
  lightAngle: number; // azimuth, degrees
  lightElevation: number; // degrees
  ambient: number; // 0..1
}

export const DEFAULT_SETTINGS: EngineSettings = {
  brushSize: 30,
  opacity: 0.9,
  bumpStrength: 6.5,
  specularStrength: 1.1,
  shininess: 16.0,
  lightAngle: 315,
  lightElevation: 42,
  ambient: 0.32,
};

export const SAMPLING_INTERVALS: Record<SamplingMode, number> = {
  instant: 0,
  timer: 350,
};
