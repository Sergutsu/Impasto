interface ToolbarProps {
  brushColor: string;
  onColorChange: (c: string) => void;
  brushSize: number;
  onBrushSize: (n: number) => void;
  brushOpacity: number;
  onBrushOpacity: (n: number) => void;
  bgOpacity: number;
  onBgOpacity: (n: number) => void;
  hasImage: boolean;
  mode: 'reference' | 'casual';
  onToggleMode: () => void;
  sampleMode: 'instant' | 'timer';
  onToggleSampleMode: () => void;
  timerDuration: number;
  onTimerDuration: (n: number) => void;
  disabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onExport: () => void;
  exportBusy: boolean;
}

export default function Toolbar(props: ToolbarProps) {
  return (
    <div className="toolbar">
      <div className="row">
        <button
          onClick={props.onToggleMode}
          className={props.mode === 'reference' ? 'active' : ''}
          disabled={props.disabled}
        >
          🖼️ Reference
        </button>
        <button
          onClick={props.onToggleMode}
          className={props.mode === 'casual' ? 'active' : ''}
        >
          🎨 Casual
        </button>
      </div>

      <div className="row">
        <label className="inline">
          Color
          <input
            type="color"
            value={props.brushColor}
            onChange={(e) => props.onColorChange(e.target.value)}
          />
        </label>
        <button
          onClick={props.onToggleSampleMode}
          className={props.sampleMode === 'instant' ? 'active' : ''}
          disabled={props.mode !== 'reference'}
          title="Reference mode only"
        >
          Instant sample
        </button>
        <button
          onClick={props.onToggleSampleMode}
          className={props.sampleMode === 'timer' ? 'active' : ''}
          disabled={props.mode !== 'reference'}
          title="Reference mode only — re-samples live during the stroke"
        >
          Timer (live) · {props.timerDuration}ms
        </button>
        <label className="inline" title="Sample pulse duration">
          <input
            type="range"
            min={200}
            max={2000}
            step={50}
            value={props.timerDuration}
            onChange={(e) => props.onTimerDuration(Number(e.target.value))}
          />
        </label>
      </div>

      <div className="row sliders">
        <label>
          Brush size
          <input
            type="range"
            min={2}
            max={120}
            value={props.brushSize}
            onChange={(e) => props.onBrushSize(Number(e.target.value))}
          />
          <span className="val">{props.brushSize}px</span>
        </label>
        <label>
          Brush opacity
          <input
            type="range"
            min={5}
            max={100}
            value={props.brushOpacity}
            onChange={(e) => props.onBrushOpacity(Number(e.target.value))}
          />
          <span className="val">{props.brushOpacity}%</span>
        </label>
        <label>
          Bg opacity
          <input
            type="range"
            min={0}
            max={100}
            value={props.bgOpacity}
            onChange={(e) => props.onBgOpacity(Number(e.target.value))}
          />
          <span className="val">{props.bgOpacity}%</span>
        </label>
      </div>

      <div className="row">
        <button onClick={props.onUndo} disabled={!props.canUndo}>↩ Undo</button>
        <button onClick={props.onRedo} disabled={!props.canRedo}>↪ Redo</button>
        <button onClick={props.onClear} disabled={props.disabled}>🗑 Clear</button>
        <button onClick={props.onExport} disabled={props.disabled || props.exportBusy}>
          {props.exportBusy ? 'Exporting…' : '⬇ Export PNG'}
        </button>
      </div>
    </div>
  );
}
