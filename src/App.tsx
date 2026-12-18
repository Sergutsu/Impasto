import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  Eye,
  HelpCircle,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import BrushPanel from './components/BrushPanel';
import ImpastoCanvas, { type ImpastoHandle } from './components/ImpastoCanvas';
import Modal from './components/Modal';
import Toolbar from './components/Toolbar';
import type { BrushType, ReferenceImage, Tool } from './types';
import './App.css';

const EXAMPLE_IMAGE = `${import.meta.env.BASE_URL}images/studio-still-life.jpg`;
const DEFAULT_COLOR = '#c96f4a';

const toolHints: Record<Tool, string> = {
  brush: 'Drag to paint · Alt-click to sample',
  knife: 'Drag for smooth, buttery strokes',
  eraser: 'Drag to lift paint from the canvas',
  dropper: 'Click anywhere to sample a color',
  hand: 'Drag to pan · Ctrl/⌘ + scroll to zoom',
};

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="currentColor" />
      <path d="M9 14.5C15 10.5 24 18.5 31 12.5" fill="none" stroke="#f7f2e8" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M9 21C16 17 23 25 31 19" fill="none" stroke="#d99a68" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M9 27.5C15 24 24 31 29 26" fill="none" stroke="#f7f2e8" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const [tool, setTool] = useState<Tool>('brush');
  const [brushType, setBrushType] = useState<BrushType>('flat');
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [size, setSize] = useState(54);
  const [opacity, setOpacity] = useState(82);
  const [paintOpacity, setPaintOpacity] = useState(100);
  const [paintVisible, setPaintVisible] = useState(true);
  const [thickness, setThickness] = useState(68);
  const [wetSheen, setWetSheen] = useState(true);
  const [reference, setReference] = useState<ReferenceImage | null>(null);
  const [referenceOpacity, setReferenceOpacity] = useState(100);
  const [referenceVisible, setReferenceVisible] = useState(true);
  const [autoSample, setAutoSample] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [comparing, setComparing] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [title, setTitle] = useState('Citrus & sage');
  const [busy, setBusy] = useState(true);
  const [exportBusy, setExportBusy] = useState(false);
  const [canvasError, setCanvasError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [toast, setToast] = useState('');
  const impastoRef = useRef<ImpastoHandle>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const referenceRef = useRef<ReferenceImage | null>(null);
  const toastTimeoutRef = useRef<number | undefined>(undefined);

  const showToast = useCallback((message: string) => {
    window.clearTimeout(toastTimeoutRef.current);
    setToast(message);
    toastTimeoutRef.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  const commitReference = useCallback((next: ReferenceImage | null) => {
    const previous = referenceRef.current;
    if (previous?.isObjectUrl && previous.src !== next?.src) URL.revokeObjectURL(previous.src);
    referenceRef.current = next;
    setReference(next);
    setReferenceVisible(true);
    setAutoSample(Boolean(next));
    setComparing(false);
  }, []);

  const loadExample = useCallback((updateTitle = false) => {
    setBusy(true);
    const image = new Image();
    image.onload = () => {
      commitReference({ image, src: EXAMPLE_IMAGE, name: 'Citrus & sage.jpg', isObjectUrl: false });
      if (updateTitle) setTitle('Citrus & sage');
      setBusy(false);
    };
    image.onerror = () => {
      setBusy(false);
      showToast('The studio example could not be loaded. You can still paint on a blank canvas.');
    };
    image.src = EXAMPLE_IMAGE;
  }, [commitReference, showToast]);

  useEffect(() => {
    loadExample(false);
  }, [loadExample]);

  useEffect(() => () => {
    window.clearTimeout(toastTimeoutRef.current);
    if (referenceRef.current?.isObjectUrl) URL.revokeObjectURL(referenceRef.current.src);
  }, []);

  const handleFile = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('Please choose a PNG, JPG, WEBP, or another image file.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast('That image is a little too large. Please choose one under 15 MB.');
      return;
    }
    setBusy(true);
    const src = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      commitReference({ image, src, name: file.name, isObjectUrl: true });
      setTitle(file.name.replace(/\.[^/.]+$/, '') || 'Untitled study');
      setBusy(false);
      showToast('Reference layer added. Brush sampling is on.');
    };
    image.onerror = () => {
      URL.revokeObjectURL(src);
      setBusy(false);
      showToast('We could not read that image. Please try another file.');
    };
    image.src = src;
  }, [commitReference, showToast]);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith('image/'));
      if (file) {
        event.preventDefault();
        handleFile(file);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [handleFile]);

  const handleExport = useCallback(async () => {
    if (exportBusy) return;
    setExportBusy(true);
    try {
      const blob = await impastoRef.current?.exportPNG();
      if (!blob) throw new Error('Canvas is still getting ready.');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${title.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'impasto-study'}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Exported visible layers at 2048 × 1152.');
    } catch (error) {
      console.error('Export failed', error);
      showToast(error instanceof Error ? error.message : 'Export failed. Please try again.');
    } finally {
      setExportBusy(false);
    }
  }, [exportBusy, showToast, title]);

  const handleUndo = useCallback(() => impastoRef.current?.undo(), []);
  const handleRedo = useCallback(() => impastoRef.current?.redo(), []);
  const handleZoomChange = useCallback((value: number) => {
    setZoom(Math.max(0.5, Math.min(3, Math.round(value * 10) / 10)));
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const key = event.key.toLowerCase();
      const command = event.metaKey || event.ctrlKey;
      if (command && key === 's' && !helpOpen && !clearOpen) {
        event.preventDefault();
        void handleExport();
        return;
      }
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) return;
      if (helpOpen || clearOpen) return;
      if (command && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (command && key === 'y') {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (command || event.altKey) return;
      const toolKeys: Record<string, Tool> = { b: 'brush', k: 'knife', e: 'eraser', i: 'dropper', h: 'hand' };
      if (toolKeys[key]) setTool(toolKeys[key]);
      if (key === '[') setSize((value) => Math.max(4, value - 4));
      if (key === ']') setSize((value) => Math.min(160, value + 4));
      if (event.key === '?') setHelpOpen(true);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clearOpen, handleExport, handleRedo, handleUndo, helpOpen]);

  const handleColorChange = (next: string) => {
    setColor(next);
    setAutoSample(false);
  };

  const resetBrush = () => {
    setTool('brush');
    setBrushType('flat');
    setSize(54);
    setOpacity(82);
    setThickness(68);
    setWetSheen(true);
    showToast('Brush settings restored.');
  };

  const confirmClear = () => {
    impastoRef.current?.clear();
    setClearOpen(false);
    showToast('Paint layer cleared. Your reference layer is untouched.');
  };

  const removeReference = () => {
    commitReference(null);
    showToast('Reference layer removed. Your paint layer is untouched.');
  };

  const handleReferenceVisibility = (visible: boolean) => {
    setReferenceVisible(visible);
    setComparing(false);
    if (!visible) setAutoSample(false);
  };

  const handlePaintVisibility = (visible: boolean) => {
    setPaintVisible(visible);
    setComparing(false);
  };

  const hasPaint = canUndo || canRedo;
  const isSampling = Boolean(autoSample && reference && referenceVisible);
  const currentToolHint = isSampling && (tool === 'brush' || tool === 'knife')
    ? 'Drag to paint · Sampling color from the reference layer'
    : toolHints[tool];
  const stageLabel = comparing
    ? 'ORIGINAL REFERENCE LAYER'
    : !reference
      ? 'BLANK PAINT LAYER'
      : isSampling
        ? 'REFERENCE → PAINT LAYER'
        : 'INDEPENDENT PAINT LAYER';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand" aria-label="Impasto oil painting studio">
          <BrandMark />
          <div className="brand-copy"><span>impasto</span><small>OIL PAINTING STUDIO</small></div>
        </div>

        <div className="project-meta">
          <span className="project-kicker">YOUR WORKSPACE <span>/</span></span>
          <div className="project-title-row">
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={48} aria-label="Artwork title" spellCheck={false} />
            <span className="local-badge"><LockKeyhole size={11} /> On this device</span>
          </div>
        </div>

        <div className="header-actions">
          <button className="help-button" onClick={() => setHelpOpen(true)}><HelpCircle size={16} /><span>How it works</span></button>
          <span className="header-divider" />
          <button className="export-button" onClick={() => void handleExport()} disabled={exportBusy || Boolean(canvasError)} title="Flatten visible layers and export a PNG">
            {exportBusy ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
            <span>{exportBusy ? 'Exporting…' : 'Export PNG'}</span>
          </button>
        </div>
      </header>

      <div className="studio-layout">
        <Toolbar
          tool={tool}
          onToolChange={setTool}
          color={color}
          onColorChange={handleColorChange}
          sampling={isSampling}
          onUpload={() => fileRef.current?.click()}
          onClear={() => setClearOpen(true)}
          onLoadExample={() => loadExample(true)}
          hasReference={Boolean(reference)}
          hasPaint={hasPaint}
          busy={busy}
        />

        <main className="canvas-column">
          <div className="canvas-toolbar">
            <div className="canvas-heading">
              <span className="layer-mark" />
              <strong>Paint layer</strong>
              <span className="active-layer-badge">ACTIVE</span>
              <span className="canvas-dimensions">2048 × 1152</span>
            </div>
            <div className="history-controls">
              <button className="icon-button" onClick={handleUndo} disabled={!canUndo} title="Undo (Ctrl/⌘ Z)" aria-label="Undo"><Undo2 size={17} /></button>
              <button className="icon-button" onClick={handleRedo} disabled={!canRedo} title="Redo (Ctrl/⌘ Shift Z)" aria-label="Redo"><Redo2 size={17} /></button>
            </div>
            <div className="view-controls">
              <button
                className={`compare-button ${comparing ? 'active' : ''}`}
                disabled={!reference || !referenceVisible || !paintVisible}
                onPointerDown={() => setComparing(true)}
                onPointerUp={() => setComparing(false)}
                onPointerCancel={() => setComparing(false)}
                onPointerLeave={() => setComparing(false)}
                onKeyDown={(event) => {
                  if (event.key === ' ' || event.key === 'Enter') setComparing(true);
                }}
                onKeyUp={() => setComparing(false)}
                onBlur={() => setComparing(false)}
                title="Hold to see the original reference"
              >
                <Eye size={15} /><span>Hold to compare</span>
              </button>
              <span className="control-divider" />
              <button className="icon-button zoom-button" onClick={() => handleZoomChange(zoom - 0.1)} disabled={zoom <= 0.5} aria-label="Zoom out" title="Zoom out"><Minus size={15} /></button>
              <button className="zoom-value" onClick={() => impastoRef.current?.resetView()} title="Reset zoom and pan">{Math.round(zoom * 100)}%</button>
              <button className="icon-button zoom-button" onClick={() => handleZoomChange(zoom + 0.1)} disabled={zoom >= 3} aria-label="Zoom in" title="Zoom in"><Plus size={15} /></button>
              <button className="icon-button fit-button" onClick={() => impastoRef.current?.resetView()} aria-label="Fit canvas" title="Fit and center canvas"><Maximize2 size={15} /></button>
            </div>
          </div>

          <section className="canvas-stage" aria-label="Painting workspace">
            <ImpastoCanvas
              ref={impastoRef}
              color={color}
              size={size}
              opacity={opacity}
              paintOpacity={paintOpacity}
              paintVisible={paintVisible}
              thickness={thickness}
              brushType={brushType}
              tool={tool}
              reference={reference}
              referenceOpacity={referenceOpacity}
              referenceVisible={referenceVisible}
              autoSample={autoSample}
              wetSheen={wetSheen}
              zoom={zoom}
              comparing={comparing}
              onColorSampled={setColor}
              onHistoryChange={(undo, redo) => {
                setCanUndo(undo);
                setCanRedo(redo);
              }}
              onDrawingChange={setIsDrawing}
              onZoomChange={handleZoomChange}
              onNotice={showToast}
              onError={(message) => {
                setCanvasError(message);
                showToast(message);
              }}
            />

            {canvasError && (
              <div className="empty-reference-card webgl-error" role="alert">
                <span className="empty-icon"><HelpCircle size={21} /></span>
                <div><strong>The canvas needs WebGL 2</strong><p>{canvasError}</p></div>
              </div>
            )}

            <div className="stage-topline">
              <span className="stage-badge"><span />{stageLabel}</span>
              <span className="stage-edition">OIL / 01</span>
            </div>

            {!reference && !busy && !canvasError && (
              <div className="empty-reference-card">
                <span className="empty-icon"><ImagePlus size={21} /></span>
                <div><strong>Add a reference layer</strong><p>Lock an image underneath your transparent Paint layer and sample its colors as you paint.</p></div>
                <div className="empty-actions">
                  <button onClick={() => fileRef.current?.click()}><Upload size={14} /> Add image</button>
                  <button onClick={() => loadExample(true)}>Use example <ArrowRight size={13} /></button>
                </div>
              </div>
            )}

            <div className="canvas-hint"><MousePointer2 size={13} /><span>{canvasError ? 'Canvas unavailable in this browser' : busy ? 'Preparing your studio…' : currentToolHint}</span></div>
            <span className="stage-corner">16:9&nbsp;&nbsp;·&nbsp;&nbsp;RGB</span>
          </section>
        </main>

        <BrushPanel
          tool={tool}
          brushType={brushType}
          onBrushTypeChange={(type) => {
            setBrushType(type);
            setTool('brush');
          }}
          color={color}
          size={size}
          onSizeChange={setSize}
          opacity={opacity}
          onOpacityChange={setOpacity}
          thickness={thickness}
          onThicknessChange={setThickness}
          wetSheen={wetSheen}
          onWetSheenChange={setWetSheen}
          onReset={resetBrush}
          onKnife={() => setTool('knife')}
          paintOpacity={paintOpacity}
          onPaintOpacityChange={setPaintOpacity}
          paintVisible={paintVisible}
          onPaintVisibleChange={handlePaintVisibility}
          reference={reference}
          referenceOpacity={referenceOpacity}
          onReferenceOpacityChange={setReferenceOpacity}
          referenceVisible={referenceVisible}
          onReferenceVisibleChange={handleReferenceVisibility}
          autoSample={autoSample}
          onAutoSampleChange={setAutoSample}
          onUpload={() => fileRef.current?.click()}
          onRemoveReference={removeReference}
          onLoadExample={() => loadExample(true)}
          busy={busy}
        />
      </div>

      <footer className="statusbar">
        <div className="status-ready"><span className={isDrawing ? 'status-dot painting' : 'status-dot'} />{isDrawing ? 'Painting on paint layer…' : busy ? 'Preparing canvas…' : isSampling ? 'Sampling from reference layer' : 'Ready when you are'}</div>
        <div className="status-shortcuts"><span><kbd>B</kbd> Brush</span><span><kbd>K</kbd> Knife</span><span><kbd>E</kbd> Eraser</span><span><kbd>⌘ Z</kbd> Undo</span></div>
        <div className="status-private"><LockKeyhole size={11} /> No account. No uploads. Just paint.</div>
      </footer>

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/*"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) handleFile(file);
          event.target.value = '';
        }}
        hidden
      />

      {toast && <div className="toast" role="status" aria-live="polite"><CheckCircle2 size={17} /><span>{toast}</span><button onClick={() => setToast('')} aria-label="Dismiss notification">×</button></div>}

      {helpOpen && (
        <Modal
          eyebrow="WELCOME TO YOUR QUIET CORNER"
          title="A little paint. A lot of possibility."
          onClose={() => setHelpOpen(false)}
          className="help-modal"
          footer={<button className="primary-button" onClick={() => setHelpOpen(false)}>Let’s make something <ArrowRight size={16} /></button>}
        >
          <p className="modal-intro">Impasto is a tactile oil-painting studio that runs entirely in your browser. No account, no uploads—just you and the canvas.</p>
          <div className="help-steps">
            <div><span>01</span><section><strong>Two layers, clearly separate</strong><p>Your reference stays locked on the lower layer. The transparent Paint layer above it holds every impasto stroke. Add or paste an image with Ctrl/⌘ V.</p></section></div>
            <div><span>02</span><section><strong>Sample, then make it tactile</strong><p>With Sample reference layer on, the brush picks up colors beneath your cursor as you paint. Adjust flow and impasto; choosing a palette color switches to manual mixing.</p></section></div>
            <div><span>03</span><section><strong>Keep layers independent</strong><p>Hide or fade either layer without changing the other. Hold Compare to reveal the reference, then export to flatten the visible layers into a full-resolution PNG.</p></section></div>
          </div>
          <div className="shortcut-grid">
            <span><kbd>B</kbd> Brush</span><span><kbd>K</kbd> Palette knife</span><span><kbd>E</kbd> Eraser</span><span><kbd>I</kbd> Dropper</span><span><kbd>H</kbd> Pan</span><span><kbd>[ ]</kbd> Brush size</span><span><kbd>⌘ Z</kbd> Undo</span><span><kbd>⌘ S</kbd> Export</span>
          </div>
        </Modal>
      )}

      {clearOpen && (
        <Modal
          eyebrow="A FRESH START"
          title="Clear the painting?"
          onClose={() => setClearOpen(false)}
          className="confirm-modal"
          footer={<><button className="secondary-button" onClick={() => setClearOpen(false)}>Keep painting</button><button className="danger-button" onClick={confirmClear}><Check size={15} /> Clear paint</button></>}
        >
          <p className="modal-intro">This removes every stroke from the Paint layer only. Your locked reference layer, layer opacity settings, and brush settings will stay just as they are.</p>
          <div className="clear-note"><Sparkles size={17} /><span>Tip: export your current study first if you want to keep a copy.</span></div>
        </Modal>
      )}
    </div>
  );
}
