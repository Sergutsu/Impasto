import { useCallback, useEffect, useRef, useState } from 'react';
import Toolbar from './components/Toolbar';
import { ImpastoRenderer } from './engine/ImpastoRenderer';
import { PaintEngine } from './engine/PaintEngine';
import {
  DEFAULT_SETTINGS,
  type AppMode,
  type EngineSettings,
  type RGB,
  type SamplingMode,
} from './types';

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

interface BrushColor {
  r: number;
  g: number;
  b: number;
  op: number;
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<PaintEngine | null>(null);
  const rendererRef = useRef<ImpastoRenderer | null>(null);

  const cursorPosRef = useRef<{ x: number; y: number } | null>(null);
  const timerColorRef = useRef<{ r: number; g: number; b: number; a: number }>({
    r: 128,
    g: 128,
    b: 128,
    a: 1,
  });
  const drawingRef = useRef(false);

  // Latest UI values read by the pointer handlers (which are bound once).
  const uiRef = useRef<{
    mode: AppMode;
    sampling: SamplingMode;
    opacity: number;
    casualColor: string;
  }>({ mode: 'casual', sampling: 'instant', opacity: 0.9, casualColor: '#e07b3c' });

  // Track the last swatch colour so we skip redundant React re-renders when
  // sampling fires on every pointermove.
  const displayRef = useRef<RGB>(hexToRgb('#e07b3c'));
  const setDisplay = useCallback((c: RGB) => {
    const prev = displayRef.current;
    if (prev.r !== c.r || prev.g !== c.g || prev.b !== c.b) {
      displayRef.current = c;
      setDisplayColor(c);
    }
  }, []);

  const [mode, setMode] = useState<AppMode>('casual');
  const [sampling, setSampling] = useState<SamplingMode>('instant');
  const [bgOpacity, setBgOpacity] = useState(1);
  const [settings, setSettings] = useState<EngineSettings>(DEFAULT_SETTINGS);
  const [casualColor, setCasualColor] = useState('#e07b3c');
  const [timerInterval, setTimerInterval] = useState(350);
  const [displayColor, setDisplayColor] = useState<RGB>(hexToRgb('#e07b3c'));
  const [hasImage, setHasImage] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0);
  const [isDrawing, setIsDrawing] = useState(false);
  const [status, setStatus] = useState('Casual mode — paint freely, or import a reference.');

  uiRef.current = { mode, sampling, opacity: settings.opacity, casualColor };

  const onSettingsChange = useCallback((patch: Partial<EngineSettings>) => {
    setSettings((s) => ({ ...s, ...patch }));
  }, []);

  // ---- Pointer handlers (bound once; read state via refs) -----------------

  const currentBrushColor = useCallback((): BrushColor => {
    const u = uiRef.current;
    const engine = engineRef.current;
    if (u.mode === 'casual') {
      const rgb = hexToRgb(u.casualColor);
      return { r: rgb.r, g: rgb.g, b: rgb.b, op: u.opacity };
    }
    const pos = cursorPosRef.current;
    if (!engine || !pos) return { r: 128, g: 128, b: 128, op: u.opacity };
    if (u.sampling === 'timer') {
      const tc = timerColorRef.current;
      return { r: tc.r, g: tc.g, b: tc.b, op: u.opacity * tc.a };
    }
    const c = engine.sampleColorAt(pos.x, pos.y);
    return { r: c.r, g: c.g, b: c.b, op: u.opacity * c.a };
  }, []);

  const onPointerDown = useCallback((e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const renderer = rendererRef.current;
    const engine = engineRef.current;
    if (!renderer || !engine) return;
    const pos = renderer.pointerToCanvas(e.clientX, e.clientY);
    if (!pos) return;
    cursorPosRef.current = pos;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    setIsDrawing(true);
    // In reference mode, grab a fresh colour at the start point. For timer
    // mode this seeds the held colour so the first stroke isn't stale.
    const u = uiRef.current;
    if (u.mode === 'reference') {
      const c = engine.sampleColorAt(pos.x, pos.y);
      if (u.sampling === 'timer') timerColorRef.current = c;
      setDisplay({ r: c.r, g: c.g, b: c.b });
    }
    const c = currentBrushColor();
    engine.beginStroke(pos.x, pos.y, c.r, c.g, c.b, c.op);
  }, [currentBrushColor]);

  const onPointerMove = useCallback((e: PointerEvent) => {
    const renderer = rendererRef.current;
    const engine = engineRef.current;
    if (!renderer) return;
    const pos = renderer.pointerToCanvas(e.clientX, e.clientY);
    const ring = cursorRef.current;
    if (!pos) {
      if (ring) ring.style.opacity = '0';
      return;
    }
    cursorPosRef.current = pos;

    // Cursor ring (guide).
    if (ring && containerRef.current && engine) {
      const cr = containerRef.current.getBoundingClientRect();
      const plane = renderer.getPlaneScreenRect();
      const scale = plane.width / engine.engineWidth || 1;
      const size = Math.max(6, engine.settings.brushSize * 2 * scale);
      ring.style.opacity = '1';
      ring.style.width = `${size}px`;
      ring.style.height = `${size}px`;
      ring.style.left = `${e.clientX - cr.left - size / 2}px`;
      ring.style.top = `${e.clientY - cr.top - size / 2}px`;
    }

    const u = uiRef.current;
    // Update the colour swatch for reference mode.
    if (u.mode === 'reference' && u.sampling === 'instant' && engine) {
      const c = engine.sampleColorAt(pos.x, pos.y);
      setDisplay({ r: c.r, g: c.g, b: c.b });
    }
    if (drawingRef.current && engine) {
      const c = currentBrushColor();
      engine.extendStroke(pos.x, pos.y, c.r, c.g, c.b, c.op);
    }
  }, [currentBrushColor]);

  const onPointerUp = useCallback(() => {
    const engine = engineRef.current;
    if (engine && drawingRef.current) {
      engine.endStroke();
      drawingRef.current = false;
      setIsDrawing(false);
      setStrokeCount(engine.strokeCount);
      setCanUndo(engine.canUndo());
      setCanRedo(engine.canRedo());
    }
  }, []);

  const onPointerLeave = useCallback(() => {
    if (cursorRef.current) cursorRef.current.style.opacity = '0';
  }, []);

  // ---- Image loading -----------------------------------------------------

  const loadImageFile = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const engine = engineRef.current;
      const renderer = rendererRef.current;
      if (!engine || !renderer) {
        URL.revokeObjectURL(url);
        return;
      }
      engine.loadImage(img);
      renderer.refit();
      renderer.requestRender();
      setMode('reference');
      setHasImage(true);
      setStatus(`Loaded reference ${img.naturalWidth}×${img.naturalHeight}. Paint to auto-sample colour.`);
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setStatus('Could not read that image.');
    };
    img.src = url;
  }, []);

  const onFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadImageFile(file);
    e.target.value = '';
  }, [loadImageFile]);

  const onPaste = useCallback(
    (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.type.startsWith('image/')) {
          const file = it.getAsFile();
          if (file) {
            loadImageFile(file);
            break;
          }
        }
      }
    },
    [loadImageFile],
  );

  // ---- Eyedropper --------------------------------------------------------

  const eyedropperSupported =
    typeof window !== 'undefined' && 'EyeDropper' in window;

  const onEyedropper = useCallback(async () => {
    const ED = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBColor: string }> } })
      .EyeDropper;
    if (!ED) return;
    try {
      const res = await new ED().open();
      setCasualColor(res.sRGBColor);
      setMode('casual');
      setDisplay(hexToRgb(res.sRGBColor));
      setStatus('Sampled system colour — now painting in Casual mode.');
    } catch {
      /* user cancelled */
    }
  }, []);

  // ---- Export ------------------------------------------------------------

  const onExport = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    try {
      const url = renderer.exportPNG();
      const a = document.createElement('a');
      a.href = url;
      a.download = `impasto-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setStatus('Exported PNG (flattened layers).');
    } catch {
      setStatus('Export failed.');
    }
  }, []);

  // ---- History actions ---------------------------------------------------

  const onUndo = useCallback(() => engineRef.current?.undo(), []);
  const onRedo = useCallback(() => engineRef.current?.redo(), []);
  const onClear = useCallback(() => {
    engineRef.current?.clear();
    setStatus('Canvas cleared.');
  }, []);

  // ---- Initialise engine + renderer (once) -------------------------------

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const engine = new PaintEngine(1000, 700, settings, {
      onChange: () => rendererRef.current?.requestRender(),
      onHistoryChange: () => {
        setCanUndo(engine.canUndo());
        setCanRedo(engine.canRedo());
        setStrokeCount(engine.strokeCount);
      },
    });
    engineRef.current = engine;

    const renderer = new ImpastoRenderer(container, engine, { mode, bgOpacity, settings });
    rendererRef.current = renderer;
    renderer.resize(container.clientWidth, container.clientHeight);

    const el = renderer.domElement;
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerUp);
    el.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('paste', onPaste);

    const ro = new ResizeObserver(() => {
      renderer.resize(container.clientWidth, container.clientHeight);
    });
    ro.observe(container);

    setCanUndo(false);
    setCanRedo(false);
    setStrokeCount(0);

    return () => {
      ro.disconnect();
      window.removeEventListener('paste', onPaste);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('pointerleave', onPointerLeave);
      renderer.dispose();
      engineRef.current = null;
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Apply state changes to engine / renderer --------------------------

  useEffect(() => {
    engineRef.current?.updateSettings(settings);
    rendererRef.current?.applyState({ mode, bgOpacity, settings });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, mode, bgOpacity]);

  useEffect(() => {
    if (mode === 'casual') setDisplay(hexToRgb(casualColor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, casualColor]);

  // Timer-based colour sampling.
  useEffect(() => {
    if (mode !== 'reference' || sampling !== 'timer') return;
    const id = window.setInterval(() => {
      const engine = engineRef.current;
      const pos = cursorPosRef.current;
      if (!engine || !pos) return;
      const c = engine.sampleColorAt(pos.x, pos.y);
      timerColorRef.current = c;
      setDisplay({ r: c.r, g: c.g, b: c.b });
    }, timerInterval);
    return () => window.clearInterval(id);
  }, [mode, sampling, timerInterval]);

  // ---- Render ------------------------------------------------------------

  return (
    <div className="app">
      <Toolbar
        mode={mode}
        onModeChange={(m) => {
          setMode(m);
          if (m === 'reference' && !hasImage) {
            setStatus('Reference mode — import an image to begin.');
          }
        }}
        sampling={sampling}
        onSamplingChange={setSampling}
        hasImage={hasImage}
        onImportClick={() => fileInputRef.current?.click()}
        bgOpacity={bgOpacity}
        onBgOpacityChange={setBgOpacity}
        settings={settings}
        onSettingsChange={onSettingsChange}
        displayColor={displayColor}
        casualColor={casualColor}
        onCasualColorChange={setCasualColor}
        eyedropperSupported={eyedropperSupported}
        onEyedropper={onEyedropper}
        timerInterval={timerInterval}
        onTimerIntervalChange={setTimerInterval}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        onClear={onClear}
        strokeCount={strokeCount}
        onExport={onExport}
        isDrawing={isDrawing}
      />

      <div className="stage">
        <div className="viewport" ref={containerRef}>
          <div className="cursor-ring" ref={cursorRef} />
          {mode === 'reference' && !hasImage && (
            <div className="overlay">
              <div className="overlay-card">
                <h3>Import a reference</h3>
                <p>Load an image to paint over it with auto-sampled colours.</p>
                <button className="btn primary" type="button" onClick={() => fileInputRef.current?.click()}>
                  Choose image
                </button>
                <p className="hint">or paste from clipboard</p>
              </div>
            </div>
          )}
          {!hasImage && mode === 'casual' && (
            <div className="watermark">Impasto</div>
          )}
        </div>
        <div className="statusbar">
          <span className="status-dot" />
          <span>{status}</span>
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={onFileChange} />
    </div>
  );
}
