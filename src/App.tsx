import { useCallback, useRef, useState } from 'react';
import Toolbar from './components/Toolbar';
import ImpastoCanvas, { type ImpastoHandle } from './components/ImpastoCanvas';
import './App.css';

export default function App() {
  const [brushColor, setBrushColor] = useState('#f5a623');
  const [brushSize, setBrushSize] = useState(52);
  const [brushOpacity, setBrushOpacity] = useState(65);
  const [bgOpacity, setBgOpacity] = useState(85);
  const [mode, setMode] = useState<'reference' | 'casual'>('reference');
  const [sampleMode, setSampleMode] = useState<'instant' | 'timer'>('instant');
  const [timerDuration, setTimerDuration] = useState(650);
  const [displayColor, setDisplayColor] = useState('#f5a623');
  const [busy, setBusy] = useState(false);
  const [hasImage, setHasImage] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const impastoRef = useRef<ImpastoHandle>(null);

  // Keep the displayed sampled colour up to date.
  const onColorSampled = useCallback((color: string) => {
    setDisplayColor(color);
    setBrushColor(color);
  }, []);

  const handleUpload = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) return;
    setBusy(true);
    const img = new Image();
    img.onload = () => {
      setHasImage(true);
      setBusy(false);
      setMode('reference');
      impastoRef.current?.setImage(img);
    };
    img.onerror = () => setBusy(false);
    img.src = URL.createObjectURL(file);
  }, []);

  const handleExport = useCallback(async () => {
    setExportBusy(true);
    try {
      const blob = await impastoRef.current?.exportPNG();
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'impasto-export.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error('Export failed', err);
    } finally {
      setExportBusy(false);
    }
  }, []);

  const handleUndo = useCallback(() => {
    impastoRef.current?.undo();
  }, []);

  const handleRedo = useCallback(() => {
    impastoRef.current?.redo();
  }, []);

  const handleClear = useCallback(() => {
    impastoRef.current?.clear();
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">Impasto — Tactile Oil Painting</div>
        <div className="actions">
          <button onClick={() => fileRef.current?.click()} disabled={busy}>
            {busy ? 'Loading…' : 'Upload image'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUpload(f);
              e.target.value = '';
            }}
            hidden
          />
          <button onClick={() => impastoRef.current?.clear()} disabled={busy}>
            🗑 Clear
          </button>
          <button onClick={handleExport} disabled={busy || exportBusy}>
            {exportBusy ? 'Exporting…' : '⬇ Export PNG'}
          </button>
        </div>
      </header>

      <Toolbar
        brushColor={brushColor}
        onColorChange={setBrushColor}
        brushSize={brushSize}
        onBrushSize={setBrushSize}
        brushOpacity={brushOpacity}
        onBrushOpacity={setBrushOpacity}
        bgOpacity={bgOpacity}
        onBgOpacity={setBgOpacity}
        hasImage={hasImage}
        mode={mode}
        onToggleMode={() => setMode((m) => (m === 'reference' ? 'casual' : 'reference'))}
        sampleMode={sampleMode}
        onToggleSampleMode={() =>
          setSampleMode((s) => (s === 'instant' ? 'timer' : 'instant'))
        }
        timerDuration={timerDuration}
        onTimerDuration={setTimerDuration}
        disabled={busy}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onClear={handleClear}
        onExport={handleExport}
        exportBusy={exportBusy}
      />

      <main className="canvas-wrap">
        <ImpastoCanvas
          ref={impastoRef}
          brushColor={brushColor}
          brushSize={brushSize}
          brushOpacity={brushOpacity}
          bgOpacity={bgOpacity}
          mode={mode}
          sampleMode={sampleMode}
          timerDuration={timerDuration}
          onColorSampled={onColorSampled}
          onHistoryChange={(u, r) => {
            setCanUndo(u);
            setCanRedo(r);
          }}
        />
        {mode === 'reference' && !hasImage && (
          <div className="overlay">
            <div className="card">
              <p>Upload or paste an image to paint in Reference mode.</p>
              <button onClick={() => fileRef.current?.click()}>Upload image</button>
              <small>…or press Ctrl+V</small>
            </div>
          </div>
        )}
        {mode === 'reference' && (
          <div className="sampled">
            <span>Sampled color:</span>
            <span
              className="chip"
              style={{ background: displayColor }}
              title={displayColor}
            />
            <span className="hex">{displayColor}</span>
          </div>
        )}
      </main>

      <footer className="hint">
        Mode: <strong>{mode === 'reference' ? 'Reference' : 'Casual'}</strong> ·
        Sample: <strong>{sampleMode}</strong> · Pointer + touch enabled
      </footer>
    </div>
  );
}
