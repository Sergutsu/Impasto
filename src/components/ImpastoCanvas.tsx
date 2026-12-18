import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { createBrushStamp, tintBrush, type BrushStamp } from '../lib/brushes';
import { impastoFragmentShader, impastoVertexShader } from '../lib/shaders';
import type { BrushType, ReferenceImage, Tool } from '../types';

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
  reference: ReferenceImage | null;
  referenceOpacity: number;
  referenceVisible: boolean;
  autoSample: boolean;
  wetSheen: boolean;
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

interface StampPoint {
  x: number;
  y: number;
  color: string;
  angle: number;
}

interface Stroke {
  tool: 'brush' | 'knife' | 'eraser';
  brushType: BrushType;
  color: string;
  size: number;
  opacity: number;
  thickness: number;
  seed: number;
  points: StampPoint[];
}

interface Point {
  x: number;
  y: number;
}

const PAINT_W = 2048;
const PAINT_H = 1152;
const ASPECT = PAINT_W / PAINT_H;
const PAPER = '#f8f3e9';
const SEEDS_PER_BRUSH = 4;

function rgbToHex(r: number, g: number, b: number) {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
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
  const colorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const needsRenderRef = useRef(true);
  const apiRef = useRef<InternalHandle | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heightComposeDirtyRef = useRef(false);

  const stampBookRef = useRef<Record<BrushType, BrushStamp[]>>({
    flat: [],
    round: [],
    fan: [],
    knife: [],
  });
  const tintCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const strokeHeightStampsRef = useRef<WeakMap<Stroke, HTMLCanvasElement>>(new WeakMap());
  const strokesRef = useRef<Stroke[]>([]);
  const presentRef = useRef(-1);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const drawingRef = useRef(false);
  const activePointerRef = useRef<number | null>(null);
  const lastPositionRef = useRef<Point | null>(null);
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
    const sampleCanvas = document.createElement('canvas');
    for (const canvas of [colorCanvas, heightCanvas, completedHeightCanvas, strokeHeightCanvas, referenceCanvas]) {
      canvas.width = PAINT_W;
      canvas.height = PAINT_H;
    }
    sampleCanvas.width = sampleCanvas.height = 1;
    colorCanvasRef.current = colorCanvas;
    heightCanvasRef.current = heightCanvas;
    referenceCanvasRef.current = referenceCanvas;
    sampleCanvasRef.current = sampleCanvas;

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

    const colorTexture = new THREE.CanvasTexture(colorCanvas);
    colorTexture.colorSpace = THREE.SRGBColorSpace;
    colorTexture.minFilter = THREE.LinearFilter;
    colorTexture.magFilter = THREE.LinearFilter;
    colorTexture.generateMipmaps = false;
    const heightTexture = new THREE.CanvasTexture(heightCanvas);
    heightTexture.colorSpace = THREE.NoColorSpace;
    heightTexture.minFilter = THREE.LinearFilter;
    heightTexture.magFilter = THREE.LinearFilter;
    heightTexture.generateMipmaps = false;

    const paintMaterial = new THREE.ShaderMaterial({
      vertexShader: impastoVertexShader,
      fragmentShader: impastoFragmentShader,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uColorTex: { value: colorTexture },
        uHeightTex: { value: heightTexture },
        uTexelSize: { value: new THREE.Vector2(1 / PAINT_W, 1 / PAINT_H) },
        uHeightStrength: { value: 9 },
        uShininess: { value: 24 },
        uSpecStrength: { value: propsRef.current.wetSheen ? 0.42 : 0 },
        uLayerOpacity: { value: propsRef.current.paintOpacity / 100 },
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

    const sampleReference = (point: Point) => {
      const canvas = referenceCanvasRef.current!;
      const x = Math.max(0, Math.min(PAINT_W - 1, Math.round(point.x)));
      const y = Math.max(0, Math.min(PAINT_H - 1, Math.round(point.y)));
      const data = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, 1, 1).data;
      if (!propsRef.current.reference || data[3] === 0) return PAPER;
      return rgbToHex(data[0], data[1], data[2]);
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
      const key = `${stroke.brushType}:${stroke.seed}:${color}`;
      const cached = tintCacheRef.current.get(key);
      if (cached) return cached;
      if (tintCacheRef.current.size >= 72) tintCacheRef.current.clear();
      const tinted = tintBrush(stamp.color, color);
      tintCacheRef.current.set(key, tinted);
      return tinted;
    };

    const getStrokeHeightStamp = (stroke: Stroke) => {
      const cached = strokeHeightStampsRef.current.get(stroke);
      if (cached) return cached;
      const scaled = document.createElement('canvas');
      scaled.width = scaled.height = 256;
      const ctx = scaled.getContext('2d')!;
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

    const paintAt = (stroke: Stroke, point: StampPoint) => {
      const stamp = getStamp(stroke);
      const half = stroke.size / 2;
      const colorCtx = colorCanvas.getContext('2d')!;
      colorCtx.save();
      colorCtx.translate(point.x, point.y);
      colorCtx.rotate(point.angle);
      colorCtx.globalAlpha = stroke.opacity;
      colorCtx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
      colorCtx.drawImage(getTintedStamp(stroke, point.color), -half, -half, stroke.size, stroke.size);
      colorCtx.restore();

      const heightCtx = strokeHeightCanvas.getContext('2d')!;
      heightCtx.save();
      heightCtx.translate(point.x, point.y);
      heightCtx.rotate(point.angle);
      if (stroke.tool === 'eraser') {
        heightCtx.globalCompositeOperation = 'source-over';
        heightCtx.globalAlpha = stroke.opacity * 0.92;
        heightCtx.drawImage(stamp.eraseHeight, -half, -half, stroke.size, stroke.size);
      } else {
        // Max blending keeps overlapping stamps inside one stroke smooth.
        // The completed stroke is added to earlier strokes only once.
        heightCtx.globalCompositeOperation = 'lighten';
        heightCtx.globalAlpha = 1;
        heightCtx.drawImage(getStrokeHeightStamp(stroke), -half, -half, stroke.size, stroke.size);
      }
      heightCtx.restore();
      heightComposeDirtyRef.current = true;
      needsRenderRef.current = true;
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
      const ctx = strokeHeightCanvas.getContext('2d')!;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, PAINT_W, PAINT_H);
      ctx.restore();
    };

    const composeHeight = () => {
      const ctx = heightCanvas.getContext('2d')!;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, PAINT_W, PAINT_H);
      ctx.drawImage(completedHeightCanvas, 0, 0);
      const current = currentStrokeRef.current;
      if (current) {
        ctx.globalCompositeOperation = current.tool === 'eraser' ? 'source-over' : 'lighter';
        ctx.globalAlpha = current.tool === 'eraser' ? 1 : 0.65;
        ctx.drawImage(strokeHeightCanvas, 0, 0);
      }
      ctx.restore();
      needsRenderRef.current = true;
    };

    const commitStrokeHeight = (stroke: Stroke) => {
      const ctx = completedHeightCanvas.getContext('2d')!;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'source-over' : 'lighter';
      ctx.globalAlpha = stroke.tool === 'eraser' ? 1 : 0.65;
      ctx.drawImage(strokeHeightCanvas, 0, 0);
      ctx.restore();
    };

    const flushHeight = () => {
      if (!heightComposeDirtyRef.current) return;
      composeHeight();
      heightComposeDirtyRef.current = false;
    };

    const clearPaint = () => {
      colorCanvas.getContext('2d')!.clearRect(0, 0, PAINT_W, PAINT_H);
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

    const resolveStrokeColor = (stroke: Stroke, point: Point) => {
      if (stroke.tool === 'eraser') return stroke.color;
      if (propsRef.current.autoSample && propsRef.current.reference && propsRef.current.referenceVisible) {
        const sampled = sampleReference(point);
        notifySampled(sampled);
        return sampled;
      }
      return stroke.color;
    };

    const beginStroke = (point: Point) => {
      const current = propsRef.current;
      if (current.tool !== 'brush' && current.tool !== 'knife' && current.tool !== 'eraser') return;
      const stroke: Stroke = {
        tool: current.tool,
        brushType: current.tool === 'knife' ? 'knife' : current.brushType,
        color: current.color,
        size: current.size,
        opacity: current.opacity / 100,
        thickness: current.thickness / 100,
        seed: Math.floor(Math.random() * SEEDS_PER_BRUSH),
        points: [],
      };
      currentStrokeRef.current = stroke;
      prepareStrokeHeight();
      drawingRef.current = true;
      lastPositionRef.current = point;
      const stampedPoint = { ...point, color: resolveStrokeColor(stroke, point), angle: 0 };
      stroke.points.push(stampedPoint);
      paintAt(stroke, stampedPoint);
      propsRef.current.onDrawingChange(true);
    };

    const extendStroke = (point: Point) => {
      const stroke = currentStrokeRef.current;
      const from = lastPositionRef.current;
      if (!stroke || !from) return;
      const distance = Math.hypot(point.x - from.x, point.y - from.y);
      if (distance < 0.65) return;
      const spacing = Math.max(1, stroke.size * (stroke.brushType === 'knife' ? 0.09 : 0.055));
      const steps = Math.max(1, Math.ceil(distance / spacing));
      const angle = Math.atan2(point.y - from.y, point.x - from.x);

      for (let index = 1; index <= steps; index++) {
        const t = index / steps;
        const stampedPoint: StampPoint = {
          x: from.x + (point.x - from.x) * t,
          y: from.y + (point.y - from.y) * t,
          color: stroke.color,
          angle,
        };
        stampedPoint.color = resolveStrokeColor(stroke, stampedPoint);
        stroke.points.push(stampedPoint);
        paintAt(stroke, stampedPoint);
      }
      lastPositionRef.current = point;
    };

    const endStroke = () => {
      const stroke = currentStrokeRef.current;
      if (stroke && stroke.points.length) {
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
      beginStroke(point);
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
          if (hoverPoint) notifySampled(sampleReference(hoverPoint));
        }
      }
      if (!drawingRef.current || activePointerRef.current !== event.pointerId) return;
      const coalesced = event.getCoalescedEvents?.() ?? [];
      const events = coalesced.length ? coalesced : [event];
      events.forEach((item) => {
        const point = pointerToCanvas(item.clientX, item.clientY);
        if (point) extendStroke(point);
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
      const padding = width < 640 || height < 480 ? 24 : 52;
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
    const render = () => {
      flushHeight();
      if (needsRenderRef.current) {
        colorTexture.needsUpdate = true;
        heightTexture.needsUpdate = true;
        renderer.render(scene, camera);
        needsRenderRef.current = false;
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
        referenceTexture.needsUpdate = true;
        referenceMesh.visible = Boolean(reference) && propsRef.current.referenceVisible;
        lastSampledColorRef.current = '';
        if (reference && propsRef.current.autoSample && propsRef.current.referenceVisible) {
          // Give the brush a meaningful starting color before the first pointer move.
          notifySampled(sampleReference({ x: PAINT_W / 2, y: PAINT_H / 2 }));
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
      planeGeometry.dispose();
      paperMaterial.dispose();
      referenceMaterial.dispose();
      paintMaterial.dispose();
      renderer.dispose();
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
    if (paintMaterialRef.current) {
      paintMaterialRef.current.uniforms.uSpecStrength.value = props.wetSheen ? 0.42 : 0;
    }
    needsRenderRef.current = true;
  }, [props.wetSheen]);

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
