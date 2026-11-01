import type { AppMode, EngineSettings, RGB, SamplingMode } from '../types';

interface ToolbarProps {
  mode: AppMode;
  onModeChange: (m: AppMode) => void;
  sampling: SamplingMode;
  onSamplingChange: (s: SamplingMode) => void;
  hasImage: boolean;
  onImportClick: () => void;

  bgOpacity: number;
  onBgOpacityChange: (v: number) => void;

  settings: EngineSettings;
  onSettingsChange: (patch: Partial<EngineSettings>) => void;

  displayColor: RGB;
  casualColor: string;
  onCasualColorChange: (hex: string) => void;
  eyedropperSupported: boolean;
  onEyedropper: () => void;

  timerInterval: number;
  onTimerIntervalChange: (v: number) => void;

  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  strokeCount: number;

  onExport: () => void;
  isDrawing: boolean;
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <label className="ctrl">
      <span className="ctrl-label">
        {label} <em>{format ? format(value) : value}</em>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button
          key={o.value}
          className={value === o.value ? 'seg active' : 'seg'}
          onClick={() => onChange(o.value)}
          type="button"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function Toolbar(props: ToolbarProps) {
  const {
    mode,
    onModeChange,
    sampling,
    onSamplingChange,
    hasImage,
    onImportClick,
    bgOpacity,
    onBgOpacityChange,
    settings,
    onSettingsChange,
    displayColor,
    casualColor,
    onCasualColorChange,
    eyedropperSupported,
    onEyedropper,
    timerInterval,
    onTimerIntervalChange,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    onClear,
    strokeCount,
    onExport,
    isDrawing,
  } = props;

  const sw = `rgb(${displayColor.r | 0}, ${displayColor.g | 0}, ${displayColor.b | 0})`;

  return (
    <aside className="toolbar">
      <div className="brand">
        <span className="brand-mark">◍</span>
        <div>
          <h1>Impasto</h1>
          <p>Tactile oil painting</p>
        </div>
      </div>

      <section className="group">
        <h2>Input</h2>
        <button className="btn primary" type="button" onClick={onImportClick}>
          Import image
        </button>
        <p className="hint">or paste from clipboard (Ctrl/⌘+V)</p>
      </section>

      <section className="group">
        <h2>Mode</h2>
        <Segmented<AppMode>
          value={mode}
          onChange={onModeChange}
          options={[
            { value: 'reference', label: 'Reference' },
            { value: 'casual', label: 'Casual' },
          ]}
        />
        {mode === 'reference' && (
          <>
            <Slider
              label="Reference opacity"
              value={bgOpacity}
              min={0}
              max={1}
              step={0.01}
              onChange={onBgOpacityChange}
              format={(v) => `${Math.round(v * 100)}%`}
            />
            <Segmented<SamplingMode>
              value={sampling}
              onChange={onSamplingChange}
              options={[
                { value: 'instant', label: 'Instant' },
                { value: 'timer', label: 'Timer' },
              ]}
            />
            {sampling === 'timer' && (
              <Slider
                label="Sample interval"
                value={timerInterval}
                min={100}
                max={2000}
                step={50}
                onChange={onTimerIntervalChange}
                format={(v) => `${v}ms`}
              />
            )}
          </>
        )}
        {mode === 'casual' && (
          <div className="color-row">
            <input
              type="color"
              value={casualColor}
              onChange={(e) => onCasualColorChange(e.target.value)}
            />
            <button
              className="btn ghost"
              type="button"
              onClick={onEyedropper}
              disabled={!eyedropperSupported}
              title={eyedropperSupported ? 'Pick any system colour' : 'Not supported in this browser'}
            >
              Eyedropper
            </button>
          </div>
        )}
        <div className="swatch-row">
          <span className="swatch" style={{ background: sw }} />
          <code>{`#${[displayColor.r, displayColor.g, displayColor.b]
            .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
            .join('')}`}</code>
        </div>
      </section>

      <section className="group">
        <h2>Brush</h2>
        <Slider
          label="Brush size"
          value={settings.brushSize}
          min={4}
          max={140}
          step={1}
          onChange={(v) => onSettingsChange({ brushSize: v })}
          format={(v) => `${v}px`}
        />
        <Slider
          label="Opacity"
          value={settings.opacity}
          min={0.05}
          max={1}
          step={0.01}
          onChange={(v) => onSettingsChange({ opacity: v })}
          format={(v) => `${Math.round(v * 100)}%`}
        />
      </section>

      <section className="group">
        <h2>Impasto Lighting</h2>
        <Slider
          label="Bump strength"
          value={settings.bumpStrength}
          min={0}
          max={20}
          step={0.1}
          onChange={(v) => onSettingsChange({ bumpStrength: v })}
        />
        <Slider
          label="Specular"
          value={settings.specularStrength}
          min={0}
          max={2}
          step={0.05}
          onChange={(v) => onSettingsChange({ specularStrength: v })}
        />
        <Slider
          label="Shininess"
          value={settings.shininess}
          min={4}
          max={160}
          step={1}
          onChange={(v) => onSettingsChange({ shininess: v })}
        />
        <Slider
          label="Light angle"
          value={settings.lightAngle}
          min={0}
          max={360}
          step={1}
          onChange={(v) => onSettingsChange({ lightAngle: v })}
          format={(v) => `${v}°`}
        />
        <Slider
          label="Light height"
          value={settings.lightElevation}
          min={5}
          max={85}
          step={1}
          onChange={(v) => onSettingsChange({ lightElevation: v })}
          format={(v) => `${v}°`}
        />
      </section>

      <section className="group">
        <h2>History</h2>
        <div className="btn-row">
          <button className="btn" type="button" onClick={onUndo} disabled={!canUndo}>
            Undo
          </button>
          <button className="btn" type="button" onClick={onRedo} disabled={!canRedo}>
            Redo
          </button>
          <button className="btn danger" type="button" onClick={onClear} disabled={strokeCount === 0}>
            Clear
          </button>
        </div>
        <p className="hint">{strokeCount} stroke{strokeCount === 1 ? '' : 's'} · {isDrawing ? 'painting…' : 'ready'}</p>
      </section>

      <section className="group push">
        <button className="btn primary big" type="button" onClick={onExport}>
          Export PNG
        </button>
      </section>

      {!hasImage && <div className="toast">No image loaded — paint freely or import a reference.</div>}
    </aside>
  );
}
