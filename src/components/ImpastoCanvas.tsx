import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { impastoVertexShader, impastoFragmentShader } from '../lib/shaders';
import { createBrushBase, createHeightBase, tintBrush } from '../lib/brushes';

export interface ImpastoHandle {
  setImage: (img: HTMLImageElement) => void;
  exportPNG: () => Promise<Blob>;
  undo: () => void;
  redo: () => void;
  clear: () => void;
}

export interface ImpastoProps {
  brushColor: string;
  brushSize: number;
  brushOpacity: number;
  bgOpacity: number;
  mode: 'reference' | 'casual';
  sampleMode: 'instant' | 'timer';
  timerDuration: number;
  onColorSampled: (color: string) => void;
  onHistoryChange?: (undo: boolean, redo: boolean) => void;
}

const PAINT_W = 2048;
const ASPECT = 16 / 9;
const PAINT_H = Math.round(PAINT_W / ASPECT);

interface Stroke {
  opacity: number;
  angle: number; // stroke direction (radians), updates as the stroke moves
  heightStamp: number; // index into the precomputed height stamps
  points: { x: number; y: number; color: string }[];
}

interface SampledColor {
  color: string;
  alpha: number;
}

/** Letterbox an image into a PAINT_W x PAINT_H canvas on a white background. */
function drawImageLetterbox(ctx: CanvasRenderingContext2D, img: HTMLImageElement) {
  const ir = img.width / img.height;
  let dw = PAINT_W;
  let dh = PAINT_H;
  let dx = 0;
  let dy = 0;
  if (ir > ASPECT) {
    dh = PAINT_W / ir;
    dy = (PAINT_H - dh) / 2;
  } else {
    dw = PAINT_H * ir;
    dx = (PAINT_W - dw) / 2;
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAINT_W, PAINT_H);
  ctx.drawImage(img, dx, dy, dw, dh);
}

/**
 * ImpastoCanvas owns the Three.js scene and the offscreen painting canvases.
 *
 * Layers:
 *  - background: MeshBasicMaterial with the reference image (or white in casual).
 *  - painting:   ShaderMaterial that fakes 3D impasto relief from a height field.
 *
 * Paint is deposited as textured bristle stamps onto a colour canvas and an
 * additive height canvas, both wrapped in CanvasTextures consumed by the shader.
 * Each stroke gets its own height-stamp pattern and its bristle grooves are
 * rotated to align with the stroke direction, so strokes look distinct and
 * textured instead of uniform.
 *
 * Pointer -> canvas coordinates use raycasting against the paint plane, so they
 * are correct even when the camera letterboxes the plane into the viewport.
 */
const ImpastoCanvas = forwardRef<ImpastoHandle, ImpastoProps>((props, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  }, [props]);

  // Three.js refs
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const bgMeshRef = useRef<THREE.Mesh | null>(null);
  const paintMeshRef = useRef<THREE.Mesh | null>(null);
  const colorTexRef = useRef<THREE.CanvasTexture | null>(null);
  const heightTexRef = useRef<THREE.CanvasTexture | null>(null);
  const bgTexRef = useRef<THREE.CanvasTexture | null>(null);
  const colorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const apiRef = useRef<ImpastoHandle | null>(null);

  // Stroke state
  const strokesRef = useRef<Stroke[]>([]);
  const presentRef = useRef(-1);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const drawingRef = useRef(false);
  const waitingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const timerPosRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const ringElRef = useRef<HTMLDivElement | null>(null);
  const needsRenderRef = useRef(true);
  const lastSampledColorRef = useRef<string>('');

  // Brush assets
  const brushBaseRef = useRef<HTMLCanvasElement | null>(null);
  const heightStampsRef = useRef<HTMLCanvasElement[]>([]);
  const tintCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());

  // ---------- init ----------
  useEffect(() => {
    const container = containerRef.current!;
    brushBaseRef.current = createBrushBase();
    // Precompute several height-stamp patterns so each stroke gets its own texture.
    heightStampsRef.current = [0, 1, 2, 3, 4].map((s) => createHeightBase(256, s));

    // Offscreen painting canvases.
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = PAINT_W;
    colorCanvas.height = PAINT_H;
    colorCanvasRef.current = colorCanvas;

    const heightCanvas = document.createElement('canvas');
    heightCanvas.width = PAINT_W;
    heightCanvas.height = PAINT_H;
    heightCanvasRef.current = heightCanvas;

    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = PAINT_W;
    bgCanvas.height = PAINT_H;
    bgCanvasRef.current = bgCanvas;
    bgCanvas.getContext('2d', { willReadFrequently: true })!.fillStyle = '#ffffff';
    bgCanvas.getContext('2d', { willReadFrequently: true })!.fillRect(0, 0, PAINT_W, PAINT_H);

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.cursor = 'crosshair';
    rendererRef.current = renderer;

    // Scene + orthographic camera (fitted to the plane, letterboxed to viewport).
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.OrthographicCamera(-ASPECT, ASPECT, 1, -1, 0.1, 10);
    camera.position.z = 2;
    cameraRef.current = camera;

    // Background layer (reference image / white paper).
    const bgTex = new THREE.CanvasTexture(bgCanvas);
    bgTex.colorSpace = THREE.SRGBColorSpace;
    const bgMat = new THREE.MeshBasicMaterial({ map: bgTex, transparent: true, opacity: 1 });
    const bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(ASPECT * 2, 2), bgMat);
    bgMesh.position.z = -0.1;
    scene.add(bgMesh);
    bgMeshRef.current = bgMesh;
    bgTexRef.current = bgTex;

    // Painting layer (custom impasto shader).
    const colorTex = new THREE.CanvasTexture(colorCanvas);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.minFilter = THREE.LinearFilter;
    colorTex.magFilter = THREE.LinearFilter;
    colorTexRef.current = colorTex;

    const heightTex = new THREE.CanvasTexture(heightCanvas);
    heightTex.colorSpace = THREE.NoColorSpace;
    heightTex.minFilter = THREE.LinearFilter;
    heightTex.magFilter = THREE.LinearFilter;
    heightTexRef.current = heightTex;

    const mat = new THREE.ShaderMaterial({
      vertexShader: impastoVertexShader,
      fragmentShader: impastoFragmentShader,
      transparent: true,
      uniforms: {
        uColorTex: { value: colorTex },
        uHeightTex: { value: heightTex },
        uTexelSize: { value: new THREE.Vector2(1 / PAINT_W, 1 / PAINT_H) },
        uHeightStrength: { value: 8.0 },
        uShininess: { value: 22.0 },
        uAmbient: { value: 0.5 },
        uLightDir: { value: new THREE.Vector3(-0.6, 0.7, 1.0) },
        uLightColor: { value: new THREE.Color('#fff6e0') },
      },
    });
    const paintMesh = new THREE.Mesh(new THREE.PlaneGeometry(ASPECT * 2, 2), mat);
    scene.add(paintMesh);
    paintMeshRef.current = paintMesh;

    // Timer/sampling ring overlay.
    const ring = document.createElement('div');
    ring.className = 'sample-ring';
    ring.style.display = 'none';
    container.appendChild(ring);
    ringElRef.current = ring;

    // ---------- helpers ----------
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const pointerToCanvas = (clientX: number, clientY: number): { x: number; y: number } | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObject(paintMesh, false);
      if (hits.length === 0) return null;
      const p = hits[0].point;
      return {
        x: (p.x / ASPECT + 1) * 0.5 * PAINT_W,
        y: (1 - p.y) * 0.5 * PAINT_H,
      };
    };

    const sampleColor = (x: number, y: number): SampledColor => {
      const ctx = bgCanvas.getContext('2d', { willReadFrequently: true })!;
      const cx = Math.max(0, Math.min(PAINT_W - 1, Math.round(x)));
      const cy = Math.max(0, Math.min(PAINT_H - 1, Math.round(y)));
      const d = ctx.getImageData(cx, cy, 1, 1).data;
      return { color: `rgb(${d[0]},${d[1]},${d[2]})`, alpha: d[3] / 255 };
    };

    const notifySampled = (color: string) => {
      if (color !== lastSampledColorRef.current) {
        lastSampledColorRef.current = color;
        propsRef.current.onColorSampled(color);
      }
    };

    const getTinted = (color: string): HTMLCanvasElement => {
      let t = tintCacheRef.current.get(color);
      if (!t) {
        // Bound the cache so a long session with many sampled colours can't
        // exhaust memory (each tinted stamp is a 256x256 canvas).
        if (tintCacheRef.current.size > 64) tintCacheRef.current.clear();
        t = tintBrush(brushBaseRef.current!, color);
        tintCacheRef.current.set(color, t);
      }
      return t;
    };

    /** Deposit one rotated, textured stamp onto both canvases. */
    const paintAt = (
      x: number,
      y: number,
      color: string,
      opacity: number,
      angle: number,
      heightStamp: HTMLCanvasElement,
    ) => {
      const cctx = colorCanvas.getContext('2d')!;
      const hctx = heightCanvas.getContext('2d')!;
      const tinted = getTinted(color);
      const size = propsRef.current.brushSize;
      const half = size / 2;

      cctx.save();
      cctx.translate(x, y);
      cctx.rotate(angle);
      cctx.globalAlpha = opacity;
      cctx.drawImage(tinted, -half, -half, size, size);
      cctx.restore();

      hctx.save();
      hctx.translate(x, y);
      hctx.rotate(angle);
      hctx.globalCompositeOperation = 'lighter';
      hctx.globalAlpha = 0.18 * opacity;
      hctx.drawImage(heightStamp, -half, -half, size, size);
      hctx.globalCompositeOperation = 'source-over';
      hctx.restore();

      needsRenderRef.current = true;
    };

    /** Interpolate stamps along a segment. `getColor` supplies the color per stamp. */
    const strokeSegment = (
      from: { x: number; y: number },
      to: { x: number; y: number },
      opacity: number,
      getColor: (x: number, y: number) => string,
      angle: number,
      heightStamp: HTMLCanvasElement,
    ) => {
      const spacing = Math.max(1, propsRef.current.brushSize * 0.15);
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const steps = Math.max(1, Math.ceil(dist / spacing));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = from.x + (to.x - from.x) * t;
        const y = from.y + (to.y - from.y) * t;
        paintAt(x, y, getColor(x, y), opacity, angle, heightStamp);
      }
    };

    const beginStrokeAt = (
      p: { x: number; y: number },
      color: string,
      opacity: number,
      live: boolean,
    ) => {
      drawingRef.current = true;
      lastPosRef.current = p;
      const heightStamp = heightStampsRef.current[
        Math.floor(Math.random() * heightStampsRef.current.length)
      ];
      currentStrokeRef.current = {
        opacity,
        angle: 0,
        heightStamp: heightStampsRef.current.indexOf(heightStamp),
        points: [{ x: p.x, y: p.y, color }],
      };
      paintAt(p.x, p.y, color, opacity, 0, heightStamp);
      if (live) showRing(p.x, p.y);
    };

    const extendStrokeAt = (p: { x: number; y: number }) => {
      const cur = currentStrokeRef.current;
      if (!cur) return;
      const last = lastPosRef.current;
      const live = propsRef.current.sampleMode === 'timer';

      if (last) {
        const angle = Math.atan2(p.y - last.y, p.x - last.x);
        cur.angle = angle;
        const heightStamp = heightStampsRef.current[cur.heightStamp];
        // Timer mode re-samples the colour under the cursor so the stroke can
        // change colour as you paint. Instant mode keeps the stroke colour.
        const getColor = live
          ? (x: number, y: number) => sampleColor(x, y).color
          : () => cur.points[0].color;
        strokeSegment(last, p, cur.opacity, getColor, angle, heightStamp);
        if (live) {
          const sc = sampleColor(p.x, p.y);
          notifySampled(sc.color);
        }
      }
      lastPosRef.current = p;
      const pointColor = live
        ? sampleColor(p.x, p.y).color
        : cur.points[0].color;
      cur.points.push({ x: p.x, y: p.y, color: pointColor });
    };

    const endStroke = () => {
      if (currentStrokeRef.current) {
        if (presentRef.current < strokesRef.current.length - 1) {
          strokesRef.current = strokesRef.current.slice(0, presentRef.current + 1);
        }
        strokesRef.current.push(currentStrokeRef.current);
        presentRef.current = strokesRef.current.length - 1;
        currentStrokeRef.current = null;
      }
      drawingRef.current = false;
      lastPosRef.current = null;
      notifyHistory();
    };

    const showRing = (cx: number, cy: number) => {
      const ring = ringElRef.current!;
      const rect = renderer.domElement.getBoundingClientRect();
      // cx/cy are canvas coords; convert back to client coords for the ring.
      const clientX = (cx / PAINT_W) * rect.width + rect.left;
      const clientY = ((1 - cy / PAINT_H) * rect.height) + rect.top;
      ring.style.display = 'block';
      ring.style.left = `${clientX - rect.left}px`;
      ring.style.top = `${clientY - rect.top}px`;
      ring.style.animationDuration = `${propsRef.current.timerDuration}ms`;
      ring.classList.remove('ring-fill');
      void ring.offsetWidth; // reflow to restart animation
      ring.classList.add('ring-fill');
    };

    const moveRing = (clientX: number, clientY: number) => {
      const ring = ringElRef.current!;
      const rect = renderer.domElement.getBoundingClientRect();
      ring.style.display = 'block';
      ring.style.left = `${clientX - rect.left}px`;
      ring.style.top = `${clientY - rect.top}px`;
    };

    const hideRing = () => {
      if (ringElRef.current) ringElRef.current.style.display = 'none';
    };

    const notifyHistory = () => {
      propsRef.current.onHistoryChange?.(
        presentRef.current >= 0,
        presentRef.current < strokesRef.current.length - 1,
      );
    };

    // ---------- repaint / export ----------
    const repaintAll = () => {
      colorCanvas.getContext('2d')!.clearRect(0, 0, PAINT_W, PAINT_H);
      heightCanvas.getContext('2d')!.clearRect(0, 0, PAINT_W, PAINT_H);
      for (let i = 0; i <= presentRef.current; i++) {
        const s = strokesRef.current[i];
        const heightStamp = heightStampsRef.current[s.heightStamp] ?? heightStampsRef.current[0];
        for (let j = 0; j < s.points.length; j++) {
          if (j === 0) {
            paintAt(s.points[0].x, s.points[0].y, s.points[0].color, s.opacity, 0, heightStamp);
          } else {
            const from = s.points[j - 1];
            const to = s.points[j];
            const angle = Math.atan2(to.y - from.y, to.x - from.x);
            strokeSegment(from, to, s.opacity, () => to.color, angle, heightStamp);
          }
        }
      }
      needsRenderRef.current = true;
    };

    const exportPNG = (): Promise<Blob> => {
      // Temporarily frame the camera exactly on the plane for a 1:1 export.
      const saved = { left: camera.left, right: camera.right, top: camera.top, bottom: camera.bottom };
      camera.left = -ASPECT;
      camera.right = ASPECT;
      camera.top = 1;
      camera.bottom = -1;
      camera.updateProjectionMatrix();

      const rt = new THREE.WebGLRenderTarget(PAINT_W, PAINT_H, { colorSpace: THREE.SRGBColorSpace });
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      const buf = new Uint8Array(PAINT_W * PAINT_H * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, PAINT_W, PAINT_H, buf);
      renderer.setRenderTarget(null);
      rt.dispose();

      camera.left = saved.left;
      camera.right = saved.right;
      camera.top = saved.top;
      camera.bottom = saved.bottom;
      camera.updateProjectionMatrix();

      // readRenderTargetPixels is bottom-up; flip into a normal image.
      const out = document.createElement('canvas');
      out.width = PAINT_W;
      out.height = PAINT_H;
      const ctx = out.getContext('2d')!;
      const imgData = ctx.createImageData(PAINT_W, PAINT_H);
      for (let y = 0; y < PAINT_H; y++) {
        const src = ((PAINT_H - 1 - y) * PAINT_W) * 4;
        const dst = y * PAINT_W * 4;
        imgData.data.set(buf.subarray(src, src + PAINT_W * 4), dst);
      }
      ctx.putImageData(imgData, 0, 0);
      return new Promise((resolve, reject) =>
        out.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'),
      );
    };

    // ---------- pointer handlers ----------
    const el = renderer.domElement;

    const handlePointerDown = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      const p = pointerToCanvas(e.clientX, e.clientY);
      if (!p) return;
      const mode = propsRef.current.mode;
      const sampleMode = propsRef.current.sampleMode;

      if (mode === 'casual') {
        beginStrokeAt(p, propsRef.current.brushColor, propsRef.current.brushOpacity, false);
        return;
      }

      if (sampleMode === 'instant') {
        // Auto-pick the exact background colour at the stroke start; fixed for
        // the whole stroke.
        const sc = sampleColor(p.x, p.y);
        notifySampled(sc.color);
        beginStrokeAt(p, sc.color, propsRef.current.brushOpacity * sc.alpha, false);
      } else {
        // Timer mode: sample live so the colour changes during the stroke.
        const sc = sampleColor(p.x, p.y);
        notifySampled(sc.color);
        beginStrokeAt(p, sc.color, propsRef.current.brushOpacity * sc.alpha, true);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (drawingRef.current) {
        const p = pointerToCanvas(e.clientX, e.clientY);
        if (p) extendStrokeAt(p);
        if (propsRef.current.sampleMode === 'timer') moveRing(e.clientX, e.clientY);
      }
    };

    const handlePointerUp = () => {
      hideRing();
      if (drawingRef.current) endStroke();
    };

    el.addEventListener('pointerdown', handlePointerDown);
    el.addEventListener('pointermove', handlePointerMove);
    el.addEventListener('pointerup', handlePointerUp);
    el.addEventListener('pointercancel', handlePointerUp);

    // ---------- resize ----------
    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h);
      const contAspect = w / h;
      if (contAspect > ASPECT) {
        camera.left = -contAspect;
        camera.right = contAspect;
        camera.top = 1;
        camera.bottom = -1;
      } else {
        const s = 1 / contAspect;
        camera.left = -ASPECT * s;
        camera.right = ASPECT * s;
        camera.top = 1 * s;
        camera.bottom = -1 * s;
      }
      camera.updateProjectionMatrix();
      needsRenderRef.current = true;
    });
    ro.observe(container);

    // ---------- render loop (on-demand) ----------
    let rafId = 0;
    const tick = () => {
      if (needsRenderRef.current) {
        colorTex.needsUpdate = true;
        heightTex.needsUpdate = true;
        renderer.render(scene, camera);
        needsRenderRef.current = false;
      }
      rafId = requestAnimationFrame(tick);
    };
    tick();

    // ---------- imperative API ----------
    apiRef.current = {
      setImage: (img: HTMLImageElement) => {
        imageRef.current = img;
        drawImageLetterbox(bgCanvas.getContext('2d', { willReadFrequently: true })!, img);
        bgTex.needsUpdate = true;
        needsRenderRef.current = true;
      },
      exportPNG,
      undo: () => {
        if (presentRef.current < 0) return;
        presentRef.current--;
        repaintAll();
        notifyHistory();
      },
      redo: () => {
        if (presentRef.current >= strokesRef.current.length - 1) return;
        presentRef.current++;
        repaintAll();
        notifyHistory();
      },
      clear: () => {
        strokesRef.current = [];
        presentRef.current = -1;
        currentStrokeRef.current = null;
        colorCanvas.getContext('2d')!.clearRect(0, 0, PAINT_W, PAINT_H);
        heightCanvas.getContext('2d')!.clearRect(0, 0, PAINT_W, PAINT_H);
        needsRenderRef.current = true;
        notifyHistory();
      },
    };

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      el.removeEventListener('pointerdown', handlePointerDown);
      el.removeEventListener('pointermove', handlePointerMove);
      el.removeEventListener('pointerup', handlePointerUp);
      el.removeEventListener('pointercancel', handlePointerUp);
      hideRing();
      renderer.dispose();
      if (el.parentElement) el.parentElement.removeChild(el);
      if (ring.parentElement) ring.parentElement.removeChild(ring);
      apiRef.current = null;
    };
  }, []);

  // ---------- external effects ----------
  useEffect(() => {
    if (bgMeshRef.current) {
      (bgMeshRef.current.material as THREE.MeshBasicMaterial).opacity = props.bgOpacity;
      needsRenderRef.current = true;
    }
  }, [props.bgOpacity]);

  // Redraw the background when mode changes: casual -> white paper; reference
  // -> the loaded image (if any).
  useEffect(() => {
    const bgCanvas = bgCanvasRef.current;
    const bgTex = bgTexRef.current;
    if (!bgCanvas || !bgTex) return;
    const ctx = bgCanvas.getContext('2d', { willReadFrequently: true })!;
    if (props.mode === 'casual') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, PAINT_W, PAINT_H);
    } else if (imageRef.current) {
      drawImageLetterbox(ctx, imageRef.current);
    }
    bgTex.needsUpdate = true;
    needsRenderRef.current = true;
  }, [props.mode]);

  useImperativeHandle(
    ref,
    () => ({
      setImage: (img: HTMLImageElement) => apiRef.current?.setImage(img),
      exportPNG: () => apiRef.current?.exportPNG() ?? Promise.resolve(new Blob()),
      undo: () => {
        apiRef.current?.undo();
      },
      redo: () => {
        apiRef.current?.redo();
      },
      clear: () => {
        apiRef.current?.clear();
      },
    }),
    [],
  );

  return <div ref={containerRef} className="impasto-container" />;
});

export default ImpastoCanvas;
