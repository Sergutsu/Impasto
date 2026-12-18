import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import {
  createBrushStamp,
  getBristleSpecs,
  tintBrush,
  type BristleSpec,
  type BrushStamp,
} from '../lib/brushes';
import { impastoFragmentShader, impastoVertexShader } from '../lib/shaders';
import type {
  AdvancedBrushSettings,
  BrushType,
  ReferenceImage,
  Tool,
} from '../types';

export interface ImpastoHandle {
  exportPNG: () => Promise<Blob>;
  undo: () => void;
  redo: () => void;
  clear: () => void;
  resetView: () => void;
}

interface ImpastoProps {
  color: string;
  size: number;
  opacity: number;
  paintOpacity: number;
  paintVisible: boolean;
  thickness: number;
  brushType: BrushType;
  tool: Tool;
  advanced: AdvancedBrushSettings;
  reference: ReferenceImage | null;
  referenceOpacity: number;
  referenceVisible: boolean;
  autoSample: boolean;
  zoom: number;
  comparing: boolean;
  onColorSampled: (color: string) => void;
  onHistoryChange: (canUndo: boolean, canRedo: boolean) => void;
  onDrawingChange: (drawing: boolean) => void;
  onZoomChange: (zoom: number) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

interface InternalHandle extends ImpastoHandle {
  setReference: (reference: ReferenceImage | null) => void;
}

interface Point {
  x: number;
  y: number;
}

interface InputPoint extends Point {
  pressure: number;
}

interface StampPoint extends InputPoint {
  color: string;
  angle: number;
  order: number;
  scale: number;
  load: number;
  bristleLoads?: number[];
  bristleColors?: string[];
}

interface Stroke {
  tool: 'brush' | 'knife' | 'eraser';
  brushType: BrushType;
  color: string;
  size: number;
  opacity: number;
  thickness: number;
  advanced: AdvancedBrushSettings;
  seed: number;
  points: StampPoint[];
  bounds?: Bounds;
}

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface BristleGeometry {
  offset: number;
  along: number;
  length: number;
  bend: number;
  width: number;
}

const PAINT_W = 2048;
const PAINT_H = 1152;
const DISPLAY_W = 1024;
const DISPLAY_H = 576;
const ASPECT = PAINT_W / PAINT_H;
const PAPER = '#f8f3e9';
const SEEDS_PER_BRUSH = 4;
const FLUID_TILE = 384;

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function hash01(x: number, y: number, seed: number) {
  const value = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return value - Math.floor(value);
}

function hexToRgb(color: string): [number, number, number] {
  const normalized = color.replace('#', '');
  const expanded = normalized.length === 3
    ? normalized.split('').map((character) => character + character).join('')
    : normalized;
  const value = Number.parseInt(expanded.slice(0, 6), 16);
  if (!Number.isFinite(value)) return [201, 111, 74];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHex(r: number, g: number, b: number) {
  return `#${[r, g, b].map((value) => Math.round(clamp(value, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
}

/** A small, browser-friendly subtractive approximation, not a spectral simulation. */
function mixChannel(a: number, b: number, amount: number) {
  const t = clamp(amount);
  const linear = a + (b - a) * t;
  const subtractive = (a * b) / 255;
  return linear * (1 - t * 0.28) + subtractive * (t * 0.28);
}

function mixPigment(a: string, b: string, amount: number) {
  const first = hexToRgb(a);
  const second = hexToRgb(b);
  const t = clamp(amount);
  return rgbToHex(
    mixChannel(first[0], second[0], t),
    mixChannel(first[1], second[1], t),
    mixChannel(first[2], second[2], t),
  );
}

function varyColor(color: string, amount: number, seed: number) {
  if (amount <= 0) return color;
  const rgb = hexToRgb(color);
  const strength = clamp(amount) * 42;
  return rgbToHex(
    rgb[0] + (hash01(seed, 1, 17) - 0.5) * strength,
    rgb[1] + (hash01(seed, 2, 29) - 0.5) * strength,
    rgb[2] + (hash01(seed, 3, 43) - 0.5) * strength,
  );
}

function quantizeColor(color: string) {
  const rgb = hexToRgb(color);
  return rgbToHex(...rgb.map((value) => Math.round(value / 16) * 16) as [number, number, number]);
}

function drawImageContain(canvas: HTMLCanvasElement, image: HTMLImageElement | null) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!image) return;

  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  if (!imageWidth || !imageHeight) return;
  const imageAspect = imageWidth / imageHeight;
  let width = canvas.width;
  let height = canvas.height;
  let x = 0;
  let y = 0;

  if (imageAspect > ASPECT) {
    height = canvas.width / imageAspect;
    y = (canvas.height - height) / 2;
  } else {
    width = canvas.height * imageAspect;
    x = (canvas.width - width) / 2;
  }
  ctx.drawImage(image, x, y, width, height);
}

function eventPressure(event: PointerEvent) {
  // Mouse pointers commonly report 0 or 0.5; pen and touch can report a useful
  // analog value. A neutral mouse value keeps the default stroke predictable.
  return clamp(event.pressure > 0 ? event.pressure : 0.5, 0.05, 1);
}

function localToWorld(point: Point, angle: number, x: number, y: number): Point {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return {
    x: point.x + x * cosine - y * sine,
    y: point.y + x * sine + y * cosine,
  };
}

function bristleGeometry(stroke: Stroke, spec: BristleSpec, point: StampPoint, index: number): BristleGeometry {
  const settings = stroke.advanced;
  const size = stroke.size * point.scale;
  const loose = 1 - settings.stiffness / 100;
  const rough = settings.jitter / 100;
  const phase = spec.phase + point.order * 0.37;
  const drift = Math.sin(phase) * loose * size * 0.035
    + (hash01(index + 1, point.order + 1, stroke.seed) - 0.5) * rough * size * 0.035;
  return {
    offset: spec.offset * size + drift,
    along: spec.along * size,
    length: size * spec.length * (0.84 + point.pressure * 0.16),
    bend: spec.bend * size + Math.sin(phase * 1.7) * loose * size * 0.04,
    width: Math.max(0.55, size / Math.max(1, settings.bristleCount) * spec.width * 1.35)
      * (0.72 + point.pressure * 0.28),
  };
}

function strokeBounds(stroke: Stroke): Bounds {
  if (!stroke.points.length) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = PAINT_W;
  let minY = PAINT_H;
  let maxX = 0;
  let maxY = 0;
  for (const point of stroke.points) {
    const radius = stroke.size * point.scale * 0.9 + 10;
    minX = Math.min(minX, point.x - radius);
    minY = Math.min(minY, point.y - radius);
    maxX = Math.max(maxX, point.x + radius);
    maxY = Math.max(maxY, point.y + radius);
  }
  const x = Math.max(0, Math.floor(minX));
  const y = Math.max(0, Math.floor(minY));
  return {
    x,
    y,
    width: Math.max(0, Math.min(PAINT_W, Math.ceil(maxX)) - x),
    height: Math.max(0, Math.min(PAINT_H, Math.ceil(maxY)) - y),
  };
}

const ImpastoCanvas = forwardRef<ImpastoHandle, ImpastoProps>((props, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const referenceMeshRef = useRef<THREE.Mesh | null>(null);
  const paintMeshRef = useRef<THREE.Mesh | null>(null);
  const paintMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const referenceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const referenceSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const colorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const needsRenderRef = useRef(true);
  const apiRef = useRef<InternalHandle | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heightComposeDirtyRef = useRef(false);
  const surfaceUpdateRef = useRef<(() => void) | null>(null);

  const stampBookRef = useRef<Record<BrushType, BrushStamp[]>>({
    flat: [],
    round: [],
    fan: [],
    knife: [],
  });
  const tintCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const strokeHeightStampsRef = useRef<WeakMap<Stroke, HTMLCanvasElement>>(new WeakMap());
  const bristleSpecsRef = useRef<WeakMap<Stroke, BristleSpec[]>>(new WeakMap());
  const strokesRef = useRef<Stroke[]>([]);
  const presentRef = useRef(-1);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const drawingRef = useRef(false);
  const activePointerRef = useRef<number | null>(null);
  const lastPositionRef = useRef<InputPoint | null>(null);
  const lastSampledColorRef = useRef('');
  const panRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    cameraX: number;
    cameraY: number;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current!;
    const colorCanvas = document.createElement('canvas');
    const heightCanvas = document.createElement('canvas');
    const completedHeightCanvas = document.createElement('canvas');
    const strokeHeightCanvas = document.createElement('canvas');
    const referenceCanvas = document.createElement('canvas');
    const referenceSampleCanvas = document.createElement('canvas');
    const paintSampleCanvas = document.createElement('canvas');
    const sampleCanvas = document.createElement('canvas');
    const fluidBaseCanvas = document.createElement('canvas');
    const fluidMaskCanvas = document.createElement('canvas');
    for (const canvas of [colorCanvas, heightCanvas, completedHeightCanvas, strokeHeightCanvas, referenceCanvas]) {
      canvas.width = PAINT_W;
      canvas.height = PAINT_H;
    }
    for (const canvas of [fluidBaseCanvas, fluidMaskCanvas]) {
      canvas.width = FLUID_TILE;
      canvas.height = FLUID_TILE;
    }
    referenceSampleCanvas.width = 512;
    referenceSampleCanvas.height = 288;
    paintSampleCanvas.width = 256;
    paintSampleCanvas.height = 144;
    sampleCanvas.width = sampleCanvas.height = 1;
    colorCanvasRef.current = colorCanvas;
    heightCanvasRef.current = heightCanvas;
    referenceCanvasRef.current = referenceCanvas;
    referenceSampleCanvasRef.current = referenceSampleCanvas;
    sampleCanvasRef.current = sampleCanvas;

    const colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true })!;
    const heightCtx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
    const completedHeightCtx = completedHeightCanvas.getContext('2d', { willReadFrequently: true })!;
    const strokeHeightCtx = strokeHeightCanvas.getContext('2d', { willReadFrequently: true })!;
    const fluidBaseCtx = fluidBaseCanvas.getContext('2d', { willReadFrequently: true })!;
    const fluidMaskCtx = fluidMaskCanvas.getContext('2d', { willReadFrequently: true })!;
    const referenceSampleCtx = referenceSampleCanvas.getContext('2d', { willReadFrequently: true })!;
    const paintSampleCtx = paintSampleCanvas.getContext('2d', { willReadFrequently: true })!;

    for (const canvas of [heightCanvas, completedHeightCanvas]) {
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, PAINT_W, PAINT_H);
    }

    (Object.keys(stampBookRef.current) as BrushType[]).forEach((type) => {
      stampBookRef.current[type] = Array.from({ length: SEEDS_PER_BRUSH }, (_, seed) =>
        createBrushStamp(type, seed + 1),
      );
    });

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (error) {
      console.error('WebGL initialization failed', error);
      propsRef.current.onError('This studio needs WebGL 2. Enable hardware acceleration or try a current browser, then reload this page.');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(PAPER, 1);
    renderer.domElement.setAttribute('aria-label', 'Interactive oil painting canvas');
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.flex = '0 0 auto';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#ded8cc');
    const camera = new THREE.OrthographicCamera(-ASPECT, ASPECT, 1, -1, 0.1, 10);
    camera.position.z = 2;
    cameraRef.current = camera;

    const planeGeometry = new THREE.PlaneGeometry(ASPECT * 2, 2);
    const paperMaterial = new THREE.MeshBasicMaterial({ color: PAPER, toneMapped: false });
    const paperMesh = new THREE.Mesh(planeGeometry, paperMaterial);
    paperMesh.position.z = -0.2;
    paperMesh.renderOrder = 0;
    scene.add(paperMesh);

    const referenceTexture = new THREE.CanvasTexture(referenceCanvas);
    referenceTexture.colorSpace = THREE.SRGBColorSpace;
    referenceTexture.minFilter = THREE.LinearFilter;
    referenceTexture.magFilter = THREE.LinearFilter;
    const referenceMaterial = new THREE.MeshBasicMaterial({
      map: referenceTexture,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
    });
    const referenceMesh = new THREE.Mesh(planeGeometry, referenceMaterial);
    referenceMesh.position.z = -0.1;
    referenceMesh.renderOrder = 1;
    referenceMesh.visible = false;
    scene.add(referenceMesh);
    referenceMeshRef.current = referenceMesh;

    // Interactive textures are half resolution; the full-resolution canvases
    // remain untouched and are bound only for the final PNG export.
    const displayColorCanvas = document.createElement('canvas');
    const displayHeightCanvas = document.createElement('canvas');
    displayColorCanvas.width = DISPLAY_W;
    displayColorCanvas.height = DISPLAY_H;
    displayHeightCanvas.width = DISPLAY_W;
    displayHeightCanvas.height = DISPLAY_H;
    const displayColorCtx = displayColorCanvas.getContext('2d', { willReadFrequently: true })!;
    const displayHeightCtx = displayHeightCanvas.getContext('2d', { willReadFrequently: true })!;
    const colorTexture = new THREE.CanvasTexture(displayColorCanvas);
    colorTexture.colorSpace = THREE.SRGBColorSpace;
    colorTexture.minFilter = THREE.LinearFilter;
    colorTexture.magFilter = THREE.LinearFilter;
    colorTexture.generateMipmaps = false;
    const heightTexture = new THREE.CanvasTexture(displayHeightCanvas);
    heightTexture.colorSpace = THREE.NoColorSpace;
    heightTexture.minFilter = THREE.LinearFilter;
    heightTexture.magFilter = THREE.LinearFilter;
    heightTexture.generateMipmaps = false;
    const exportColorTexture = new THREE.CanvasTexture(colorCanvas);
    exportColorTexture.colorSpace = THREE.SRGBColorSpace;
    exportColorTexture.minFilter = THREE.LinearFilter;
    exportColorTexture.magFilter = THREE.LinearFilter;
    exportColorTexture.generateMipmaps = false;
    const exportHeightTexture = new THREE.CanvasTexture(heightCanvas);
    exportHeightTexture.colorSpace = THREE.NoColorSpace;
    exportHeightTexture.minFilter = THREE.LinearFilter;
    exportHeightTexture.magFilter = THREE.LinearFilter;
    exportHeightTexture.generateMipmaps = false;

    const paintMaterial = new THREE.ShaderMaterial({
      vertexShader: impastoVertexShader,
      fragmentShader: impastoFragmentShader,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uColorTex: { value: colorTexture },
        uHeightTex: { value: heightTexture },
        uTexelSize: { value: new THREE.Vector2(1 / DISPLAY_W, 1 / DISPLAY_H) },
        uHeightStrength: { value: 16 },
        uShininess: { value: 32 },
        uSpecStrength: { value: 0.32 },
        uLayerOpacity: { value: propsRef.current.paintOpacity / 100 },
        uRoughness: { value: 0.32 },
        uCavity: { value: 0.35 },
        uCanvasTooth: { value: 0.22 },
        uSmoothNormals: { value: 1 },
        uSpecularModel: { value: 0 },
        uLightDir: { value: new THREE.Vector3(-0.55, 0.75, 1) },
        uLightColor: { value: new THREE.Color('#fff4df') },
      },
    });
    const paintMesh = new THREE.Mesh(planeGeometry, paintMaterial);
    paintMesh.renderOrder = 2;
    paintMesh.visible = propsRef.current.paintVisible;
    scene.add(paintMesh);
    paintMeshRef.current = paintMesh;
    paintMaterialRef.current = paintMaterial;

    const updateSurface = () => {
      const settings = propsRef.current.advanced;
      const angle = THREE.MathUtils.degToRad(settings.lightAngle);
      const elevation = THREE.MathUtils.degToRad(settings.lightElevation);
      const light = paintMaterial.uniforms.uLightDir.value as THREE.Vector3;
      light.set(
        Math.cos(angle) * Math.cos(elevation),
        Math.sin(angle) * Math.cos(elevation),
        Math.max(0.08, Math.sin(elevation)),
      ).normalize();
      paintMaterial.uniforms.uHeightStrength.value = settings.relief / 100 * 22;
      paintMaterial.uniforms.uShininess.value = 4 + (1 - settings.roughness / 100) * 110;
      paintMaterial.uniforms.uSpecStrength.value = settings.gloss / 100 * 0.72;
      paintMaterial.uniforms.uRoughness.value = Math.max(0.025, settings.roughness / 100);
      paintMaterial.uniforms.uCavity.value = settings.cavity / 100;
      paintMaterial.uniforms.uCanvasTooth.value = settings.canvasTooth / 100;
      paintMaterial.uniforms.uSmoothNormals.value = settings.smoothNormals ? 1 : 0;
      paintMaterial.uniforms.uSpecularModel.value = settings.specularModel === 'ggx' ? 1 : 0;
      needsRenderRef.current = true;
    };
    surfaceUpdateRef.current = updateSurface;
    updateSurface();

    const cursor = document.createElement('div');
    cursor.className = 'brush-cursor';
    cursor.style.display = 'none';
    container.appendChild(cursor);
    cursorRef.current = cursor;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const paintPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const hitPoint = new THREE.Vector3();

    const pointerToCanvas = (clientX: number, clientY: number): Point | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      camera.updateMatrixWorld();
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(paintPlane, hitPoint)) return null;
      if (Math.abs(hitPoint.x) > ASPECT || Math.abs(hitPoint.y) > 1) return null;
      return {
        x: (hitPoint.x / ASPECT + 1) * 0.5 * PAINT_W,
        y: (1 - hitPoint.y) * 0.5 * PAINT_H,
      };
    };

    const readPixel = (canvas: HTMLCanvasElement, x: number, y: number) => {
      const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true })!;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, 1, 1);
      ctx.drawImage(canvas, x, y, 1, 1, 0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      ctx.restore();
      return data;
    };

    const sampleReference = (point: Point, fast = false) => {
      const canvas = fast ? referenceSampleCanvasRef.current! : referenceCanvasRef.current!;
      const x = Math.max(0, Math.min(canvas.width - 1, Math.round(point.x / PAINT_W * canvas.width)));
      const y = Math.max(0, Math.min(canvas.height - 1, Math.round(point.y / PAINT_H * canvas.height)));
      const data = fast ? referenceSampleCtx.getImageData(x, y, 1, 1).data : readPixel(canvas, x, y);
      if (!propsRef.current.reference || data[3] === 0) return PAPER;
      return rgbToHex(data[0], data[1], data[2]);
    };

    const samplePaint = (point: Point): string | null => {
      // Refresh a small CPU-backed copy instead of reading back the 2048px
      // painting for every bristle. The copy is only refreshed at pickup cadence.
      paintSampleCtx.save();
      paintSampleCtx.setTransform(1, 0, 0, 1, 0, 0);
      paintSampleCtx.globalCompositeOperation = 'source-over';
      paintSampleCtx.globalAlpha = 1;
      paintSampleCtx.clearRect(0, 0, 256, 144);
      paintSampleCtx.drawImage(colorCanvas, 0, 0, 256, 144);
      paintSampleCtx.restore();
      const x = Math.max(0, Math.min(255, Math.round(point.x / PAINT_W * 256)));
      const y = Math.max(0, Math.min(143, Math.round(point.y / PAINT_H * 144)));
      const data = paintSampleCtx.getImageData(x, y, 1, 1).data;
      return data[3] < 8 ? null : rgbToHex(data[0], data[1], data[2]);
    };

    const sampleComposite = (point: Point) => {
      const x = Math.max(0, Math.min(PAINT_W - 1, Math.round(point.x)));
      const y = Math.max(0, Math.min(PAINT_H - 1, Math.round(point.y)));
      const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true })!;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, 1, 1);
      if (propsRef.current.reference && propsRef.current.referenceVisible) {
        ctx.globalAlpha = propsRef.current.referenceOpacity / 100;
        ctx.drawImage(referenceCanvas, x, y, 1, 1, 0, 0, 1, 1);
      }
      if (propsRef.current.paintVisible) {
        ctx.globalAlpha = propsRef.current.paintOpacity / 100;
        ctx.drawImage(colorCanvas, x, y, 1, 1, 0, 0, 1, 1);
      }
      ctx.globalAlpha = 1;
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return rgbToHex(data[0], data[1], data[2]);
    };

    const notifySampled = (color: string) => {
      if (color === lastSampledColorRef.current) return;
      lastSampledColorRef.current = color;
      propsRef.current.onColorSampled(color);
    };

    const getStamp = (stroke: Stroke) => {
      const stamps = stampBookRef.current[stroke.brushType];
      return stamps[stroke.seed % stamps.length];
    };

    const getTintedStamp = (stroke: Stroke, color: string) => {
      const stamp = getStamp(stroke);
      if (stroke.tool === 'eraser') return stamp.color;
      const tintColor = quantizeColor(color);
      const key = `${stroke.brushType}:${stroke.seed}:${tintColor}`;
      const cached = tintCacheRef.current.get(key);
      if (cached) return cached;
      if (tintCacheRef.current.size >= 128) tintCacheRef.current.clear();
      const tinted = tintBrush(stamp.color, tintColor);
      tintCacheRef.current.set(key, tinted);
      return tinted;
    };

    const getStrokeHeightStamp = (stroke: Stroke) => {
      const cached = strokeHeightStampsRef.current.get(stroke);
      if (cached) return cached;
      const scaled = document.createElement('canvas');
      scaled.width = scaled.height = 256;
      const ctx = scaled.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(getStamp(stroke).height, 0, 0);
      const amount = Math.round(stroke.thickness * (0.35 + stroke.opacity * 0.65) * 255);
      const image = ctx.getImageData(0, 0, scaled.width, scaled.height);
      for (let index = 0; index < image.data.length; index += 4) {
        image.data[index] = Math.round(image.data[index] * amount / 255);
        image.data[index + 1] = Math.round(image.data[index + 1] * amount / 255);
        image.data[index + 2] = Math.round(image.data[index + 2] * amount / 255);
      }
      ctx.putImageData(image, 0, 0);
      strokeHeightStampsRef.current.set(stroke, scaled);
      return scaled;
    };

    const getBristles = (stroke: Stroke) => {
      const cached = bristleSpecsRef.current.get(stroke);
      if (cached) return cached;
      const settings = stroke.advanced;
      const specs = getBristleSpecs(
        stroke.brushType,
        settings.bristleCount,
        settings.spread,
        settings.stiffness,
        settings.jitter,
        stroke.seed + 1,
      );
      bristleSpecsRef.current.set(stroke, specs);
      return specs;
    };

    const resolveStrokeColor = (stroke: Stroke, point: Point) => {
      if (stroke.tool === 'eraser') return stroke.color;
      if (propsRef.current.autoSample && propsRef.current.reference && propsRef.current.referenceVisible) {
        const sampled = sampleReference(point, true);
        notifySampled(sampled);
        return sampled;
      }
      return stroke.color;
    };

    /** Capture all mutable brush state in the point so replay needs no RNG. */
    const prepareStampPoint = (
      stroke: Stroke,
      point: InputPoint,
      angle: number,
      previous: StampPoint | null,
      distance: number,
    ): StampPoint => {
      const settings = stroke.advanced;
      const order = stroke.points.length;
      const pressure = clamp(point.pressure, 0.05, 1);
      const scale = clamp(1 + (pressure - 0.5) * settings.pressureSensitivity / 100 * 0.9, 0.55, 1.35);
      const initialLoad = 0.25 + settings.paintLoad / 100 * 0.75;
      const load = previous
        ? clamp(previous.load - distance / 260 * settings.dryOut / 100, 0.015, 1)
        : initialLoad;
      const sampled = resolveStrokeColor(stroke, point);
      const pickup = settings.pickup / 100;
      // Read the large paint surface at a restrained cadence. Bristle color
      // state still carries the pickup between those samples.
      const pickupCadence = settings.model === 'bristle' ? 8 : 12;
      const sharedPickup = previous && pickup > 0 && (order === 1 || order % pickupCadence === 0)
        ? samplePaint(point)
        : null;
      let color = varyColor(sampled, settings.colorVariation / 100, stroke.seed + order * 13);
      if (stroke.tool !== 'eraser' && settings.model === 'stamp' && sharedPickup) {
        color = mixPigment(color, sharedPickup, pickup * 0.35);
      }
      const stamped: StampPoint = {
        x: point.x,
        y: point.y,
        pressure,
        color,
        angle,
        order,
        scale,
        load,
      };
      if (stroke.tool === 'eraser' || settings.model !== 'bristle') return stamped;

      const specs = getBristles(stroke);
      const previousLoads = previous?.bristleLoads ?? specs.map(() => initialLoad);
      const previousColors = previous?.bristleColors ?? specs.map(() => sampled);
      stamped.bristleLoads = specs.map((spec, index) => {
        const geometry = bristleGeometry(stroke, spec, stamped, index);
        const world = localToWorld(point, angle, geometry.along, geometry.offset);
        const depletion = distance / 260 * settings.dryOut / 100 * (0.55 + spec.tone * 0.9);
        return clamp((previousLoads[index] ?? initialLoad) - depletion, 0.015, 1);
      });
      stamped.bristleColors = specs.map((spec, index) => {
        const geometry = bristleGeometry(stroke, spec, stamped, index);
        const world = localToWorld(point, angle, geometry.along, geometry.offset);
        const referenceColor = propsRef.current.autoSample && propsRef.current.reference && propsRef.current.referenceVisible
          ? sampleReference(world, true)
          : sampled;
        const carried = previousColors[index] ?? sampled;
        const base = mixPigment(carried, referenceColor, propsRef.current.autoSample ? 0.42 : 0.16);
        const varied = varyColor(base, settings.colorVariation / 100, stroke.seed + order * 31 + index * 17);
        const pickedUp = sharedPickup;
        const bristleLoad = stamped.bristleLoads?.[index] ?? load;
        return pickedUp
          ? mixPigment(varied, pickedUp, pickup * (0.28 + bristleLoad * 0.32))
          : varied;
      });
      return stamped;
    };

    const traceBristle = (ctx: CanvasRenderingContext2D, geometry: BristleGeometry) => {
      const startX = geometry.along - geometry.length * 0.5;
      const endX = geometry.along + geometry.length * 0.5;
      ctx.beginPath();
      ctx.moveTo(startX, geometry.offset - geometry.bend * 0.5);
      ctx.quadraticCurveTo(
        geometry.along,
        geometry.offset + geometry.bend * 0.18,
        endX,
        geometry.offset + geometry.bend,
      );
      ctx.stroke();
    };

    const paintBristle = (stroke: Stroke, point: StampPoint) => {
      const specs = getBristles(stroke);
      colorCtx.save();
      strokeHeightCtx.save();
      colorCtx.translate(point.x, point.y);
      colorCtx.rotate(point.angle);
      strokeHeightCtx.translate(point.x, point.y);
      strokeHeightCtx.rotate(point.angle);
      colorCtx.globalCompositeOperation = 'source-over';
      colorCtx.lineCap = 'round';
      colorCtx.lineJoin = 'round';
      strokeHeightCtx.globalCompositeOperation = 'lighten';
      strokeHeightCtx.lineCap = 'round';
      strokeHeightCtx.lineJoin = 'round';
      specs.forEach((spec, index) => {
        const geometry = bristleGeometry(stroke, spec, point, index);
        const bristleLoad = point.bristleLoads?.[index] ?? point.load;
        // Sparse skips at low load create dry-brush breakup rather than merely
        // lowering the opacity of an otherwise perfect solid mark.
        if (bristleLoad < 0.42 && hash01(index + 1, point.order + 1, stroke.seed + 91) > 0.28 + bristleLoad * 1.25) return;
        const color = point.bristleColors?.[index] ?? point.color;
        const alpha = stroke.opacity * clamp(0.18 + bristleLoad * 0.92, 0.04, 1) * (0.76 + point.pressure * 0.24);
        colorCtx.globalAlpha = alpha;
        colorCtx.strokeStyle = color;
        colorCtx.lineWidth = geometry.width;
        traceBristle(colorCtx, geometry);

        const height = Math.round(255 * stroke.thickness * (0.35 + stroke.opacity * 0.65) * (0.25 + bristleLoad * 0.75));
        if (height > 0) {
          strokeHeightCtx.globalAlpha = 1;
          strokeHeightCtx.strokeStyle = `rgb(${height},${height},${height})`;
          strokeHeightCtx.lineWidth = geometry.width * 1.08;
          traceBristle(strokeHeightCtx, geometry);
        }
      });
      colorCtx.restore();
      strokeHeightCtx.restore();
      heightComposeDirtyRef.current = true;
      needsRenderRef.current = true;
    };

    const paintStamp = (stroke: Stroke, point: StampPoint) => {
      const stamp = getStamp(stroke);
      const half = stroke.size * point.scale / 2;
      colorCtx.save();
      colorCtx.translate(point.x, point.y);
      colorCtx.rotate(point.angle);
      const loadFlow = stroke.advanced.model === 'stamp' ? 0.35 + point.load * 0.65 : 1;
      colorCtx.globalAlpha = stroke.opacity * (0.76 + point.pressure * 0.24) * loadFlow;
      colorCtx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
      colorCtx.drawImage(getTintedStamp(stroke, point.color), -half, -half, half * 2, half * 2);
      colorCtx.restore();

      strokeHeightCtx.save();
      strokeHeightCtx.translate(point.x, point.y);
      strokeHeightCtx.rotate(point.angle);
      if (stroke.tool === 'eraser') {
        strokeHeightCtx.globalCompositeOperation = 'source-over';
        strokeHeightCtx.globalAlpha = stroke.opacity * 0.92;
        strokeHeightCtx.drawImage(stamp.eraseHeight, -half, -half, half * 2, half * 2);
      } else {
        // Max blending keeps overlapping stamps inside one stroke smooth.
        strokeHeightCtx.globalCompositeOperation = 'lighter';
        strokeHeightCtx.globalAlpha = stroke.advanced.model === 'stamp' ? 0.12 + point.load * 0.12 : 0.18;
        strokeHeightCtx.drawImage(getStrokeHeightStamp(stroke), -half, -half, half * 2, half * 2);
      }
      strokeHeightCtx.restore();
      heightComposeDirtyRef.current = true;
      needsRenderRef.current = true;
    };

    /** Bounded wet compositing keeps Fluid interactive even at 2048 × 1152. */
    const paintFluid = (stroke: Stroke, point: StampPoint) => {
      const size = stroke.size * point.scale;
      const half = size / 2;
      const extent = Math.ceil(size * 0.74 + 8);
      const x0 = Math.max(0, Math.floor(point.x - extent));
      const y0 = Math.max(0, Math.floor(point.y - extent));
      const x1 = Math.min(PAINT_W, Math.ceil(point.x + extent));
      const y1 = Math.min(PAINT_H, Math.ceil(point.y + extent));
      const width = x1 - x0;
      const height = y1 - y0;
      if (width <= 0 || height <= 0) return;

      fluidBaseCtx.save();
      fluidBaseCtx.setTransform(1, 0, 0, 1, 0, 0);
      fluidBaseCtx.globalCompositeOperation = 'source-over';
      fluidBaseCtx.globalAlpha = 1;
      fluidBaseCtx.clearRect(0, 0, FLUID_TILE, FLUID_TILE);
      fluidBaseCtx.drawImage(colorCanvas, x0, y0, width, height, 0, 0, width, height);
      fluidBaseCtx.restore();

      fluidMaskCtx.save();
      fluidMaskCtx.setTransform(1, 0, 0, 1, 0, 0);
      fluidMaskCtx.globalCompositeOperation = 'source-over';
      fluidMaskCtx.globalAlpha = 1;
      fluidMaskCtx.clearRect(0, 0, FLUID_TILE, FLUID_TILE);
      fluidMaskCtx.translate(point.x - x0, point.y - y0);
      fluidMaskCtx.rotate(point.angle);
      fluidMaskCtx.drawImage(getStamp(stroke).color, -half, -half, size, size);
      fluidMaskCtx.restore();

      const baseImage = fluidBaseCtx.getImageData(0, 0, width, height);
      const maskImage = fluidMaskCtx.getImageData(0, 0, width, height);
      const source = hexToRgb(point.color);
      const flow = stroke.opacity * (0.76 + point.pressure * 0.24) * (0.38 + point.load * 0.62);
      const pickup = stroke.advanced.pickup / 100 * (0.35 + point.load * 0.65);
      for (let index = 0; index < baseImage.data.length; index += 4) {
        const sourceAlpha = maskImage.data[index + 3] / 255 * flow;
        if (sourceAlpha <= 0.001) continue;
        const destinationAlpha = baseImage.data[index + 3] / 255;
        const destinationR = baseImage.data[index];
        const destinationG = baseImage.data[index + 1];
        const destinationB = baseImage.data[index + 2];
        const mixAmount = pickup * destinationAlpha;
        const mixedR = mixChannel(source[0], destinationR, mixAmount);
        const mixedG = mixChannel(source[1], destinationG, mixAmount);
        const mixedB = mixChannel(source[2], destinationB, mixAmount);
        const outputAlpha = sourceAlpha + destinationAlpha * (1 - sourceAlpha);
        if (outputAlpha <= 0) continue;
        const destinationWeight = destinationAlpha * (1 - sourceAlpha);
        baseImage.data[index] = Math.round((mixedR * sourceAlpha + destinationR * destinationWeight) / outputAlpha);
        baseImage.data[index + 1] = Math.round((mixedG * sourceAlpha + destinationG * destinationWeight) / outputAlpha);
        baseImage.data[index + 2] = Math.round((mixedB * sourceAlpha + destinationB * destinationWeight) / outputAlpha);
        baseImage.data[index + 3] = Math.round(outputAlpha * 255);
      }
      colorCtx.save();
      colorCtx.setTransform(1, 0, 0, 1, 0, 0);
      colorCtx.globalAlpha = 1;
      colorCtx.globalCompositeOperation = 'source-over';
      colorCtx.putImageData(baseImage, x0, y0);
      colorCtx.restore();

      strokeHeightCtx.save();
      strokeHeightCtx.translate(point.x, point.y);
      strokeHeightCtx.rotate(point.angle);
      strokeHeightCtx.globalCompositeOperation = 'lighter';
      strokeHeightCtx.globalAlpha = 0.12 + point.load * 0.12;
      strokeHeightCtx.drawImage(getStrokeHeightStamp(stroke), -half, -half, size, size);
      strokeHeightCtx.restore();
      heightComposeDirtyRef.current = true;
      needsRenderRef.current = true;
    };

    const paintAt = (stroke: Stroke, point: StampPoint) => {
      if (stroke.tool === 'eraser' || stroke.advanced.model === 'stamp') paintStamp(stroke, point);
      else if (stroke.advanced.model === 'bristle') paintBristle(stroke, point);
      else paintFluid(stroke, point);
    };

    const fillHeight = (canvas: HTMLCanvasElement) => {
      const ctx = canvas.getContext('2d')!;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, PAINT_W, PAINT_H);
      ctx.restore();
    };

    const prepareStrokeHeight = () => {
      strokeHeightCtx.save();
      strokeHeightCtx.setTransform(1, 0, 0, 1, 0, 0);
      strokeHeightCtx.globalCompositeOperation = 'source-over';
      strokeHeightCtx.globalAlpha = 1;
      strokeHeightCtx.clearRect(0, 0, PAINT_W, PAINT_H);
      strokeHeightCtx.restore();
    };

    const composeHeight = () => {
      heightCtx.save();
      heightCtx.setTransform(1, 0, 0, 1, 0, 0);
      heightCtx.globalCompositeOperation = 'source-over';
      heightCtx.globalAlpha = 1;
      heightCtx.fillStyle = '#000000';
      heightCtx.fillRect(0, 0, PAINT_W, PAINT_H);
      heightCtx.drawImage(completedHeightCanvas, 0, 0);
      const current = currentStrokeRef.current;
      if (current) {
        heightCtx.globalCompositeOperation = current.tool === 'eraser' ? 'source-over' : 'lighter';
        heightCtx.globalAlpha = current.tool === 'eraser' ? 1 : 0.65;
        heightCtx.drawImage(strokeHeightCanvas, 0, 0);
      }
      heightCtx.restore();
      needsRenderRef.current = true;
    };

    /** Pairwise flux exchanges conserve height in the interior of the region. */
    const levelHeightRegion = (bounds: Bounds, leveling: number) => {
      if (bounds.width < 2 || bounds.height < 2 || leveling <= 0) return;
      const image = completedHeightCtx.getImageData(bounds.x, bounds.y, bounds.width, bounds.height);
      const source = new Float32Array(bounds.width * bounds.height);
      const next = new Float32Array(source.length);
      for (let index = 0; index < source.length; index++) {
        source[index] = image.data[index * 4];
        next[index] = source[index];
      }
      const amount = clamp(leveling / 100 * 0.22, 0, 0.22);
      for (let y = 0; y < bounds.height; y++) {
        for (let x = 0; x < bounds.width; x++) {
          const index = y * bounds.width + x;
          if (x + 1 < bounds.width) {
            const right = index + 1;
            const flux = (source[index] - source[right]) * amount * 0.25;
            next[index] -= flux;
            next[right] += flux;
          }
          if (y + 1 < bounds.height) {
            const below = index + bounds.width;
            const flux = (source[index] - source[below]) * amount * 0.25;
            next[index] -= flux;
            next[below] += flux;
          }
        }
      }
      for (let index = 0; index < next.length; index++) {
        const value = Math.round(clamp(next[index], 0, 255));
        image.data[index * 4] = value;
        image.data[index * 4 + 1] = value;
        image.data[index * 4 + 2] = value;
        image.data[index * 4 + 3] = 255;
      }
      completedHeightCtx.putImageData(image, bounds.x, bounds.y);
    };

    const commitStrokeHeight = (stroke: Stroke) => {
      completedHeightCtx.save();
      completedHeightCtx.setTransform(1, 0, 0, 1, 0, 0);
      completedHeightCtx.globalCompositeOperation = stroke.tool === 'eraser' ? 'source-over' : 'lighter';
      completedHeightCtx.globalAlpha = stroke.tool === 'eraser' ? 1 : 0.65;
      completedHeightCtx.drawImage(strokeHeightCanvas, 0, 0);
      completedHeightCtx.restore();
      if (stroke.tool !== 'eraser') {
        stroke.bounds = stroke.bounds ?? strokeBounds(stroke);
        levelHeightRegion(stroke.bounds, stroke.advanced.leveling);
      }
      heightComposeDirtyRef.current = true;
    };

    const flushHeight = () => {
      if (!heightComposeDirtyRef.current) return;
      composeHeight();
      heightComposeDirtyRef.current = false;
    };

    const clearPaint = () => {
      colorCtx.save();
      colorCtx.setTransform(1, 0, 0, 1, 0, 0);
      colorCtx.globalAlpha = 1;
      colorCtx.globalCompositeOperation = 'source-over';
      colorCtx.clearRect(0, 0, PAINT_W, PAINT_H);
      colorCtx.restore();
      fillHeight(heightCanvas);
      fillHeight(completedHeightCanvas);
      prepareStrokeHeight();
      heightComposeDirtyRef.current = false;
      needsRenderRef.current = true;
    };

    const notifyHistory = () => {
      propsRef.current.onHistoryChange(
        presentRef.current >= 0,
        presentRef.current < strokesRef.current.length - 1,
      );
    };

    const repaintAll = () => {
      clearPaint();
      for (let index = 0; index <= presentRef.current; index++) {
        const stroke = strokesRef.current[index];
        prepareStrokeHeight();
        stroke.points.forEach((point) => paintAt(stroke, point));
        commitStrokeHeight(stroke);
      }
      prepareStrokeHeight();
      composeHeight();
      heightComposeDirtyRef.current = false;
      needsRenderRef.current = true;
    };

    const beginStroke = (point: InputPoint) => {
      const current = propsRef.current;
      if (current.tool !== 'brush' && current.tool !== 'knife' && current.tool !== 'eraser') return;
      const stroke: Stroke = {
        tool: current.tool,
        brushType: current.tool === 'knife' ? 'knife' : current.brushType,
        color: current.color,
        size: current.size,
        opacity: current.opacity / 100,
        thickness: current.thickness / 100,
        advanced: { ...current.advanced },
        seed: Math.floor(Math.random() * 997),
        points: [],
      };
      currentStrokeRef.current = stroke;
      prepareStrokeHeight();
      drawingRef.current = true;
      lastPositionRef.current = point;
      const stampedPoint = prepareStampPoint(stroke, point, 0, null, 0);
      stroke.points.push(stampedPoint);
      paintAt(stroke, stampedPoint);
      propsRef.current.onDrawingChange(true);
    };

    const extendStroke = (point: InputPoint) => {
      const stroke = currentStrokeRef.current;
      const from = lastPositionRef.current;
      if (!stroke || !from) return;
      const distance = Math.hypot(point.x - from.x, point.y - from.y);
      if (distance < 0.65) return;
      const model = stroke.advanced.model;
      const spacing = Math.max(1, stroke.size * (stroke.brushType === 'knife' ? 0.09 : model === 'bristle' ? 0.045 : model === 'fluid' ? 0.07 : 0.055));
      const steps = Math.max(1, Math.ceil(distance / spacing));
      const angle = Math.atan2(point.y - from.y, point.x - from.x);

      for (let index = 1; index <= steps; index++) {
        const t = index / steps;
        const previous = stroke.points[stroke.points.length - 1] ?? null;
        const stampedPoint = prepareStampPoint(stroke, {
          x: from.x + (point.x - from.x) * t,
          y: from.y + (point.y - from.y) * t,
          pressure: from.pressure + (point.pressure - from.pressure) * t,
        }, angle, previous, distance / steps);
        stroke.points.push(stampedPoint);
        paintAt(stroke, stampedPoint);
      }
      lastPositionRef.current = point;
    };

    const endStroke = () => {
      const stroke = currentStrokeRef.current;
      if (stroke && stroke.points.length) {
        stroke.bounds = strokeBounds(stroke);
        strokesRef.current = strokesRef.current.slice(0, presentRef.current + 1);
        strokesRef.current.push(stroke);
        presentRef.current = strokesRef.current.length - 1;
        commitStrokeHeight(stroke);
      }
      currentStrokeRef.current = null;
      prepareStrokeHeight();
      heightComposeDirtyRef.current = true;
      flushHeight();
      drawingRef.current = false;
      activePointerRef.current = null;
      lastPositionRef.current = null;
      propsRef.current.onDrawingChange(false);
      notifyHistory();
    };

    const updateCursor = (event: PointerEvent) => {
      const current = propsRef.current;
      const isBrush = current.tool === 'brush' || current.tool === 'knife' || current.tool === 'eraser';
      if (!isBrush) {
        cursor.style.display = 'none';
        return;
      }
      const containerRect = container.getBoundingClientRect();
      const canvasRect = renderer.domElement.getBoundingClientRect();
      const diameter = Math.max(7, (current.size / PAINT_W) * canvasRect.width * camera.zoom);
      cursor.style.display = 'block';
      cursor.style.width = `${diameter}px`;
      cursor.style.height = `${diameter}px`;
      cursor.style.left = `${event.clientX - containerRect.left}px`;
      cursor.style.top = `${event.clientY - containerRect.top}px`;
      cursor.style.borderStyle = current.tool === 'eraser' ? 'dashed' : 'solid';
    };

    const updateNativeCursor = () => {
      const tool = propsRef.current.tool;
      renderer.domElement.style.cursor = tool === 'hand'
        ? panRef.current ? 'grabbing' : 'grab'
        : tool === 'dropper'
          ? 'crosshair'
          : 'none';
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const tool = propsRef.current.tool;
      const point = pointerToCanvas(event.clientX, event.clientY);
      if (!point && tool !== 'hand') return;
      event.preventDefault();
      updateCursor(event);

      if (tool === 'hand') {
        renderer.domElement.setPointerCapture(event.pointerId);
        panRef.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          cameraX: camera.position.x,
          cameraY: camera.position.y,
        };
        updateNativeCursor();
        return;
      }

      if (!point) return;
      if (tool === 'dropper' || event.altKey) {
        const color = sampleComposite(point);
        notifySampled(color);
        propsRef.current.onNotice(`Sampled ${color.toUpperCase()}`);
        return;
      }

      if (!propsRef.current.paintVisible) {
        propsRef.current.onNotice('The paint layer is hidden. Show it in Layers to keep painting.');
        return;
      }
      renderer.domElement.setPointerCapture(event.pointerId);
      activePointerRef.current = event.pointerId;
      beginStroke({ ...point, pressure: eventPressure(event) });
    };

    const handlePointerMove = (event: PointerEvent) => {
      updateCursor(event);
      const pan = panRef.current;
      if (pan && pan.pointerId === event.pointerId) {
        const rect = renderer.domElement.getBoundingClientRect();
        const worldPerPixel = (camera.top - camera.bottom) / rect.height / camera.zoom;
        camera.position.x = pan.cameraX - (event.clientX - pan.x) * worldPerPixel;
        camera.position.y = pan.cameraY + (event.clientY - pan.y) * worldPerPixel;
        camera.lookAt(camera.position.x, camera.position.y, 0);
        camera.updateMatrixWorld();
        needsRenderRef.current = true;
        return;
      }
      if (!drawingRef.current && !panRef.current) {
        const current = propsRef.current;
        if (current.autoSample && current.reference && current.referenceVisible && (current.tool === 'brush' || current.tool === 'knife')) {
          const hoverPoint = pointerToCanvas(event.clientX, event.clientY);
          if (hoverPoint) notifySampled(sampleReference(hoverPoint, true));
        }
      }
      if (!drawingRef.current || activePointerRef.current !== event.pointerId) return;
      const coalesced = event.getCoalescedEvents?.() ?? [];
      const events = coalesced.length ? coalesced : [event];
      events.forEach((item) => {
        const point = pointerToCanvas(item.clientX, item.clientY);
        if (point) extendStroke({ ...point, pressure: eventPressure(item) });
      });
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (panRef.current?.pointerId === event.pointerId) {
        panRef.current = null;
        updateNativeCursor();
      }
      if (drawingRef.current && activePointerRef.current === event.pointerId) endStroke();
      if (renderer.domElement.hasPointerCapture(event.pointerId)) {
        renderer.domElement.releasePointerCapture(event.pointerId);
      }
    };

    const handlePointerLeave = () => {
      if (!drawingRef.current && !panRef.current) cursor.style.display = 'none';
    };

    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const next = Math.max(0.5, Math.min(3, propsRef.current.zoom + (event.deltaY > 0 ? -0.1 : 0.1)));
      propsRef.current.onZoomChange(Number(next.toFixed(1)));
    };

    const canvasElement = renderer.domElement;
    canvasElement.addEventListener('pointerdown', handlePointerDown);
    canvasElement.addEventListener('pointermove', handlePointerMove);
    canvasElement.addEventListener('pointerup', handlePointerUp);
    canvasElement.addEventListener('pointercancel', handlePointerUp);
    canvasElement.addEventListener('pointerleave', handlePointerLeave);
    canvasElement.addEventListener('wheel', handleWheel, { passive: false });
    updateNativeCursor();

    const resizeObserver = new ResizeObserver(() => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      const padding = width < 640 || height < 480 ? 20 : 64;
      const availableWidth = Math.max(32, width - padding * 2);
      const availableHeight = Math.max(32, height - padding * 2);
      const displayWidth = Math.min(availableWidth, availableHeight * ASPECT);
      const displayHeight = displayWidth / ASPECT;
      renderer.setSize(Math.round(displayWidth), Math.round(displayHeight), false);
      canvasElement.style.width = `${displayWidth}px`;
      canvasElement.style.height = `${displayHeight}px`;
      needsRenderRef.current = true;
    });
    resizeObserver.observe(container);

    let animationFrame = 0;
    let lastRenderAt = -Infinity;
    const render = (time = 0) => {
      // Coalesce bursts of pointer events into one texture upload/render. The
      // painting itself remains full resolution; only presentation is capped.
      if (needsRenderRef.current && time - lastRenderAt >= 32) {
        flushHeight();
        displayColorCtx.clearRect(0, 0, DISPLAY_W, DISPLAY_H);
        displayColorCtx.drawImage(colorCanvas, 0, 0, DISPLAY_W, DISPLAY_H);
        displayHeightCtx.clearRect(0, 0, DISPLAY_W, DISPLAY_H);
        displayHeightCtx.drawImage(heightCanvas, 0, 0, DISPLAY_W, DISPLAY_H);
        colorTexture.needsUpdate = true;
        heightTexture.needsUpdate = true;
        renderer.render(scene, camera);
        needsRenderRef.current = false;
        lastRenderAt = time;
      }
      animationFrame = requestAnimationFrame(render);
    };
    render();

    const resetCamera = () => {
      camera.zoom = 1;
      camera.position.set(0, 0, 2);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      needsRenderRef.current = true;
    };

    const exportPNG = async (): Promise<Blob> => {
      flushHeight();
      const savedColorTexture = paintMaterial.uniforms.uColorTex.value;
      const savedHeightTexture = paintMaterial.uniforms.uHeightTex.value;
      const savedTexelSize = (paintMaterial.uniforms.uTexelSize.value as THREE.Vector2).clone();
      paintMaterial.uniforms.uColorTex.value = exportColorTexture;
      paintMaterial.uniforms.uHeightTex.value = exportHeightTexture;
      paintMaterial.uniforms.uTexelSize.value.set(1 / PAINT_W, 1 / PAINT_H);
      exportColorTexture.needsUpdate = true;
      exportHeightTexture.needsUpdate = true;
      const savedZoom = camera.zoom;
      const savedPosition = camera.position.clone();
      const savedQuaternion = camera.quaternion.clone();
      const savedPaintVisibility = paintMesh.visible;
      const savedTarget = renderer.getRenderTarget();
      camera.zoom = 1;
      camera.position.set(0, 0, 2);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // Compare is a temporary view only; export flattens the actual layer state.
      paintMesh.visible = propsRef.current.paintVisible;

      const target = new THREE.WebGLRenderTarget(PAINT_W, PAINT_H, {
        colorSpace: THREE.SRGBColorSpace,
      });
      const pixels = new Uint8Array(PAINT_W * PAINT_H * 4);
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, PAINT_W, PAINT_H, pixels);
      } finally {
        renderer.setRenderTarget(savedTarget);
        target.dispose();
        paintMaterial.uniforms.uColorTex.value = savedColorTexture;
        paintMaterial.uniforms.uHeightTex.value = savedHeightTexture;
        paintMaterial.uniforms.uTexelSize.value.copy(savedTexelSize);
        camera.zoom = savedZoom;
        camera.position.copy(savedPosition);
        camera.quaternion.copy(savedQuaternion);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        paintMesh.visible = savedPaintVisibility;
        needsRenderRef.current = true;
      }

      const output = document.createElement('canvas');
      output.width = PAINT_W;
      output.height = PAINT_H;
      const ctx = output.getContext('2d')!;
      const imageData = ctx.createImageData(PAINT_W, PAINT_H);
      for (let y = 0; y < PAINT_H; y++) {
        const source = (PAINT_H - 1 - y) * PAINT_W * 4;
        imageData.data.set(pixels.subarray(source, source + PAINT_W * 4), y * PAINT_W * 4);
      }
      ctx.putImageData(imageData, 0, 0);
      return new Promise((resolve, reject) => {
        output.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('The browser could not create a PNG.'));
        }, 'image/png');
      });
    };

    apiRef.current = {
      setReference: (reference) => {
        drawImageContain(referenceCanvas, reference?.image ?? null);
        drawImageContain(referenceSampleCanvas, reference?.image ?? null);
        referenceTexture.needsUpdate = true;
        referenceMesh.visible = Boolean(reference) && propsRef.current.referenceVisible;
        lastSampledColorRef.current = '';
        if (reference && propsRef.current.autoSample && propsRef.current.referenceVisible) {
          notifySampled(sampleReference({ x: PAINT_W / 2, y: PAINT_H / 2 }, true));
        }
        needsRenderRef.current = true;
      },
      exportPNG,
      undo: () => {
        if (drawingRef.current || presentRef.current < 0) return;
        presentRef.current -= 1;
        repaintAll();
        notifyHistory();
      },
      redo: () => {
        if (drawingRef.current || presentRef.current >= strokesRef.current.length - 1) return;
        presentRef.current += 1;
        repaintAll();
        notifyHistory();
      },
      clear: () => {
        strokesRef.current = [];
        presentRef.current = -1;
        currentStrokeRef.current = null;
        drawingRef.current = false;
        clearPaint();
        notifyHistory();
        propsRef.current.onDrawingChange(false);
      },
      resetView: () => {
        resetCamera();
        propsRef.current.onZoomChange(1);
      },
    };

    return () => {
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      canvasElement.removeEventListener('pointerdown', handlePointerDown);
      canvasElement.removeEventListener('pointermove', handlePointerMove);
      canvasElement.removeEventListener('pointerup', handlePointerUp);
      canvasElement.removeEventListener('pointercancel', handlePointerUp);
      canvasElement.removeEventListener('pointerleave', handlePointerLeave);
      canvasElement.removeEventListener('wheel', handleWheel);
      cursor.remove();
      canvasElement.remove();
      tintCacheRef.current.clear();
      referenceTexture.dispose();
      colorTexture.dispose();
      heightTexture.dispose();
      exportColorTexture.dispose();
      exportHeightTexture.dispose();
      planeGeometry.dispose();
      paperMaterial.dispose();
      referenceMaterial.dispose();
      paintMaterial.dispose();
      renderer.dispose();
      surfaceUpdateRef.current = null;
      apiRef.current = null;
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    lastSampledColorRef.current = '';
  }, [props.autoSample]);

  useEffect(() => {
    apiRef.current?.setReference(props.reference);
  }, [props.reference]);

  useEffect(() => {
    const mesh = referenceMeshRef.current;
    if (!mesh) return;
    const material = mesh.material as THREE.MeshBasicMaterial;
    material.opacity = props.referenceOpacity / 100;
    mesh.visible = Boolean(props.reference) && props.referenceVisible;
    needsRenderRef.current = true;
  }, [props.reference, props.referenceOpacity, props.referenceVisible]);

  useEffect(() => {
    if (paintMeshRef.current) {
      paintMeshRef.current.visible = props.paintVisible && !props.comparing;
    }
    needsRenderRef.current = true;
  }, [props.comparing, props.paintVisible]);

  useEffect(() => {
    if (paintMaterialRef.current) {
      paintMaterialRef.current.uniforms.uLayerOpacity.value = props.paintOpacity / 100;
    }
    needsRenderRef.current = true;
  }, [props.paintOpacity]);

  useEffect(() => {
    surfaceUpdateRef.current?.();
  }, [props.advanced]);

  useEffect(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    camera.zoom = props.zoom;
    camera.updateProjectionMatrix();
    needsRenderRef.current = true;
  }, [props.zoom]);

  useEffect(() => {
    const canvas = rendererRef.current?.domElement;
    if (!canvas) return;
    canvas.style.cursor = props.tool === 'hand' ? 'grab' : props.tool === 'dropper' ? 'crosshair' : 'none';
    if (props.tool === 'hand' || props.tool === 'dropper') {
      if (cursorRef.current) cursorRef.current.style.display = 'none';
    }
  }, [props.tool]);

  useImperativeHandle(ref, () => ({
    exportPNG: () => apiRef.current?.exportPNG() ?? Promise.reject(new Error('Canvas is still getting ready.')),
    undo: () => apiRef.current?.undo(),
    redo: () => apiRef.current?.redo(),
    clear: () => apiRef.current?.clear(),
    resetView: () => apiRef.current?.resetView(),
  }), []);

  return <div ref={containerRef} className="impasto-container" />;
});

export default ImpastoCanvas;
