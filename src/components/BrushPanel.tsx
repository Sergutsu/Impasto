import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowUpRight,
  Brush,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Droplets,
  Eye,
  EyeOff,
  ImagePlus,
  Layers3,
  LockKeyhole,
  Paintbrush,
  Pipette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Waves,
  type LucideIcon,
} from 'lucide-react';
import { BRUSH_PRESETS } from '../lib/presets';
import type {
  AdvancedBrushSettings,
  BrushPreset,
  BrushType,
  PaintModel,
  ReferenceImage,
  Tool,
} from '../types';

interface BrushPanelProps {
  tool: Tool;
  brushType: BrushType;
  onBrushTypeChange: (type: BrushType) => void;
  color: string;
  size: number;
  onSizeChange: (value: number) => void;
  opacity: number;
  onOpacityChange: (value: number) => void;
  thickness: number;
  onThicknessChange: (value: number) => void;
  advanced: AdvancedBrushSettings;
  onAdvancedChange: (value: AdvancedBrushSettings) => void;
  onApplyPreset: (preset: BrushPreset) => void;
  onReset: () => void;
  paintOpacity: number;
  onPaintOpacityChange: (value: number) => void;
  paintVisible: boolean;
  onPaintVisibleChange: (value: boolean) => void;
  reference: ReferenceImage | null;
  referenceOpacity: number;
  onReferenceOpacityChange: (value: number) => void;
  referenceVisible: boolean;
  onReferenceVisibleChange: (value: boolean) => void;
  autoSample: boolean;
  onAutoSampleChange: (value: boolean) => void;
  onUpload: () => void;
  onRemoveReference: () => void;
  onLoadExample: () => void;
  busy: boolean;
}

function RangeControl({
  label,
  value,
  min,
  max,
  unit,
  onChange,
  step = 1,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (value: number) => void;
  step?: number;
}) {
  const progress = ((value - min) / (max - min)) * 100;
  return (
    <label className="range-control">
      <span className="range-label">
        <span>{label}</span>
        <output>{value}<small>{unit}</small></output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ '--range-progress': `${progress}%` } as CSSProperties}
        aria-label={label}
      />
    </label>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
  disabled = false,
  icon,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      className="toggle-row"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      disabled={disabled}
    >
      <span className="toggle-copy">
        <strong>{icon}{title}</strong>
        <small>{description}</small>
      </span>
      <span className={`switch-track ${checked ? 'on' : ''}`} aria-hidden="true"><span /></span>
    </button>
  );
}

const brushTypes: { id: BrushType; label: string; icon: LucideIcon }[] = [
  { id: 'flat', label: 'Flat', icon: Brush },
  { id: 'round', label: 'Round', icon: Circle },
  { id: 'fan', label: 'Fan', icon: Waves },
  { id: 'knife', label: 'Knife', icon: Paintbrush },
];

const models: { id: PaintModel; label: string; description: string; icon: LucideIcon }[] = [
  { id: 'stamp', label: 'Stamp', description: 'Fast, shaped relief', icon: Circle },
  { id: 'bristle', label: 'Bristle', description: 'Loaded individual hairs', icon: Waves },
  { id: 'fluid', label: 'Fluid', description: 'Wet mix + leveling', icon: Droplets },
];

type PanelTab = 'brush' | 'surface' | 'layers';
type BrushSection = 'dynamics' | 'paint' | null;

/** Below 500px height, page through small groups instead of clipping or scrolling. */
function CompactContent({ props, tab }: { props: BrushPanelProps; tab: PanelTab }) {
  const { advanced, reference } = props;
  const [section, setSection] = useState(() => tab === 'brush' ? 'preset' : tab === 'surface' ? 'relief' : 'reference');
  const update = <K extends keyof AdvancedBrushSettings>(key: K, value: AdvancedBrushSettings[K]) => {
    props.onAdvancedChange({ ...advanced, [key]: value });
  };
  const sectionSelect = (label: string, options: { id: string; label: string }[]) => (
    <div className="compact-section-heading">
      <span>{label}</span>
      <select aria-label={label} value={section} onChange={(event) => setSection(event.target.value)}>
        {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </div>
  );
  const paintLayer = (
    <div className={`layer-row paint-layer-row ${props.paintVisible ? '' : 'layer-hidden'}`} data-layer="paint">
      <span className="layer-thumbnail paint-layer-thumbnail"><Brush size={17} /></span>
      <div className="layer-copy"><strong>Paint layer</strong><span><i className="active-layer-dot" />{props.paintVisible ? 'Active · Impasto' : 'Hidden · Impasto'}</span></div>
      <button className="icon-button subtle" onClick={() => props.onPaintVisibleChange(!props.paintVisible)} aria-label={props.paintVisible ? 'Hide paint layer' : 'Show paint layer'} title={props.paintVisible ? 'Hide paint layer' : 'Show paint layer'}>
        {props.paintVisible ? <Eye size={15} /> : <EyeOff size={15} />}
      </button>
    </div>
  );
  const referenceLayer = reference ? (
    <div className={`layer-row reference-layer-row ${props.referenceVisible ? '' : 'layer-hidden'}`} data-layer="reference" title={reference.name}>
      <img className="layer-thumbnail" src={reference.src} alt="Reference layer thumbnail" />
      <div className="layer-copy"><strong>Reference layer</strong><span><LockKeyhole size={10} /> Locked · Color source</span></div>
      <button className="icon-button subtle" onClick={() => props.onReferenceVisibleChange(!props.referenceVisible)} aria-label={props.referenceVisible ? 'Hide reference layer' : 'Show reference layer'} title={props.referenceVisible ? 'Hide reference layer' : 'Show reference layer'}>
        {props.referenceVisible ? <Eye size={15} /> : <EyeOff size={15} />}
      </button>
    </div>
  ) : (
    <div className="reference-empty"><button onClick={props.onUpload} disabled={props.busy}><ImagePlus size={20} /><strong>Add reference layer</strong><span>PNG or JPG · up to 15 MB</span></button></div>
  );

  if (tab === 'brush') {
    return (
      <div className="compact-content" role="tabpanel" aria-label="Compact brush controls">
        {sectionSelect('Brush control section', [
          { id: 'preset', label: 'Preset & model' },
          { id: 'basic', label: 'Size & shape' },
          { id: 'dynamics', label: 'Bristle dynamics' },
          { id: 'paint', label: 'Paint load & mixing' },
        ])}
        {section === 'preset' && (
          <>
            <div className="preset-row"><label htmlFor="compact-brush-preset">Preset</label><select id="compact-brush-preset" aria-label="Brush preset" value="" onChange={(event) => { const preset = BRUSH_PRESETS.find((item) => item.id === event.target.value); if (preset) props.onApplyPreset(preset); }}><option value="" disabled>Load a starting point…</option>{BRUSH_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></div>
            <div className="model-grid" aria-label="Impasto paint model">{models.map(({ id, label, description, icon: Icon }) => <button key={id} data-model={id} className={advanced.model === id ? 'selected' : ''} aria-pressed={advanced.model === id} aria-label={`Paint model ${label}`} title={description} onClick={() => update('model', id)}><Icon size={15} /><span>{label}</span>{advanced.model === id && <Check size={11} />}</button>)}</div>
          </>
        )}
        {section === 'basic' && (
          <>
            <div className="brush-type-grid">{brushTypes.map(({ id, label, icon: Icon }) => <button key={id} className={props.tool !== 'eraser' && props.brushType === id ? 'selected' : ''} onClick={() => props.onBrushTypeChange(id)} aria-pressed={props.tool !== 'eraser' && props.brushType === id}><Icon size={15} /><span>{label}</span></button>)}</div>
            <section className="brush-ranges basic-ranges"><RangeControl label="Size" value={props.size} min={4} max={160} unit="px" onChange={props.onSizeChange} /><RangeControl label="Paint flow" value={props.opacity} min={5} max={100} unit="%" onChange={props.onOpacityChange} /><RangeControl label="Impasto" value={props.thickness} min={0} max={100} unit="%" onChange={props.onThicknessChange} /></section>
          </>
        )}
        {section === 'dynamics' && (
          <div className="advanced-grid compact-grid">
            <RangeControl label="Bristles" value={advanced.bristleCount} min={1} max={64} unit="" onChange={(value) => update('bristleCount', value)} />
            <RangeControl label="Spread" value={advanced.spread} min={0} max={100} unit="%" onChange={(value) => update('spread', value)} />
            <RangeControl label="Stiffness" value={advanced.stiffness} min={0} max={100} unit="%" onChange={(value) => update('stiffness', value)} />
            <RangeControl label="Jitter" value={advanced.jitter} min={0} max={100} unit="%" onChange={(value) => update('jitter', value)} />
            <RangeControl label="Pressure sensitivity" value={advanced.pressureSensitivity} min={0} max={100} unit="%" onChange={(value) => update('pressureSensitivity', value)} />
            <RangeControl label="Color variation" value={advanced.colorVariation} min={0} max={100} unit="%" onChange={(value) => update('colorVariation', value)} />
          </div>
        )}
        {section === 'paint' && (
          <div className="advanced-grid compact-grid">
            <RangeControl label="Paint load" value={advanced.paintLoad} min={1} max={100} unit="%" onChange={(value) => update('paintLoad', value)} />
            <RangeControl label="Dry out" value={advanced.dryOut} min={0} max={100} unit="%" onChange={(value) => update('dryOut', value)} />
            <RangeControl label="Wet pickup" value={advanced.pickup} min={0} max={100} unit="%" onChange={(value) => update('pickup', value)} />
            <RangeControl label="Leveling" value={advanced.leveling} min={0} max={100} unit="%" onChange={(value) => update('leveling', value)} />
          </div>
        )}
      </div>
    );
  }

  if (tab === 'surface') {
    return (
      <div className="compact-content" role="tabpanel" aria-label="Compact surface controls">
        {sectionSelect('Surface control section', [{ id: 'relief', label: 'Relief & texture' }, { id: 'lighting', label: 'Light & specular' }, { id: 'normals', label: 'Normals' }])}
        {section === 'relief' ? (
          <div className="advanced-grid compact-grid">
            <RangeControl label="Relief" value={advanced.relief} min={0} max={100} unit="%" onChange={(value) => update('relief', value)} />
            <RangeControl label="Gloss" value={advanced.gloss} min={0} max={100} unit="%" onChange={(value) => update('gloss', value)} />
            <RangeControl label="Roughness" value={advanced.roughness} min={1} max={100} unit="%" onChange={(value) => update('roughness', value)} />
            <RangeControl label="Cavity shading" value={advanced.cavity} min={0} max={100} unit="%" onChange={(value) => update('cavity', value)} />
            <RangeControl label="Canvas tooth" value={advanced.canvasTooth} min={0} max={100} unit="%" onChange={(value) => update('canvasTooth', value)} />
          </div>
        ) : section === 'lighting' ? (
          <>
            <div className="advanced-grid compact-grid"><RangeControl label="Light angle" value={advanced.lightAngle} min={0} max={360} unit="°" onChange={(value) => update('lightAngle', value)} /><RangeControl label="Light elevation" value={advanced.lightElevation} min={5} max={90} unit="°" onChange={(value) => update('lightElevation', value)} /></div>
            <div className="specular-row"><span>Specular model</span><div className="segmented-control" aria-label="Specular model"><button className={advanced.specularModel === 'blinn' ? 'selected' : ''} aria-pressed={advanced.specularModel === 'blinn'} onClick={() => update('specularModel', 'blinn')}>Blinn</button><button className={advanced.specularModel === 'ggx' ? 'selected' : ''} aria-pressed={advanced.specularModel === 'ggx'} onClick={() => update('specularModel', 'ggx')}>GGX</button></div></div>
          </>
        ) : (
          <ToggleRow title="Smooth normals" description="3×3 Sobel filtering" checked={advanced.smoothNormals} onChange={(value) => update('smoothNormals', value)} icon={<Waves size={13} />} />
        )}
      </div>
    );
  }

  return (
    <div className="compact-content layers-section reference-section" role="tabpanel" aria-label="Compact layer controls">
      {sectionSelect('Layer control section', [{ id: 'paint', label: 'Paint layer' }, { id: 'reference', label: 'Reference layer' }, { id: 'sampling', label: 'Sampling & file' }])}
      {section === 'paint' && <div className="layer-stack">{paintLayer}<RangeControl label="Paint layer opacity" value={props.paintOpacity} min={0} max={100} unit="%" onChange={props.onPaintOpacityChange} /></div>}
      {section === 'reference' && <div className="layer-stack">{referenceLayer}{reference && <RangeControl label="Reference layer opacity" value={props.referenceOpacity} min={0} max={100} unit="%" onChange={props.onReferenceOpacityChange} />}</div>}
      {section === 'sampling' && (
        <div className="layer-stack">
          {reference ? <><ToggleRow title="Sample reference layer" description="Follow the reference as you paint" checked={props.autoSample} onChange={props.onAutoSampleChange} disabled={!props.referenceVisible} icon={<Pipette size={13} />} /><div className="layer-actions"><button onClick={props.onUpload} disabled={props.busy}><Upload size={12} /> Replace</button><button onClick={props.onRemoveReference}><Trash2 size={12} /> Remove</button></div></> : <div className="reference-empty"><button onClick={props.onUpload} disabled={props.busy}><ImagePlus size={20} /><strong>Add reference layer</strong><span>PNG or JPG · up to 15 MB</span></button><button className="example-link" onClick={props.onLoadExample}>Load the studio example <ArrowUpRight size={12} /></button></div>}
        </div>
      )}
    </div>
  );
}

export default function BrushPanel(props: BrushPanelProps) {
  const { tool, brushType, color, size, opacity, reference, advanced } = props;
  const [tab, setTab] = useState<PanelTab>('brush');
  const [section, setSection] = useState<BrushSection>(() => (
    typeof window !== 'undefined' && (window.innerWidth < 700 || window.innerHeight < 800) ? null : 'dynamics'
  ));
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && window.innerHeight < 500);
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && (window.innerWidth < 700 || window.innerHeight < 500));
  useEffect(() => {
    const handleResize = () => {
      const next = window.innerHeight < 500;
      setCompact(next);
      if (next) setCollapsed(true);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  const previewColor = tool === 'eraser' ? '#9d9688' : color;
  const previewName = tool === 'knife'
    ? 'Palette knife'
    : tool === 'eraser'
      ? 'Soft eraser'
      : tool === 'dropper'
        ? 'Color dropper'
        : tool === 'hand'
          ? 'Pan & explore'
          : `${brushType.charAt(0).toUpperCase() + brushType.slice(1)} oil brush`;

  const update = <K extends keyof AdvancedBrushSettings>(key: K, value: AdvancedBrushSettings[K]) => {
    props.onAdvancedChange({ ...advanced, [key]: value });
  };

  const toggleSection = (next: Exclude<BrushSection, null>) => {
    setSection((current) => current === next ? null : next);
  };

  return (
    <aside className={`right-sidebar floating-panel ${collapsed ? 'collapsed' : ''} ${compact ? 'compact-height' : ''}`} aria-label="Brush and layer settings">
      <div className="panel-title-row">
        <div><SlidersHorizontal size={16} /><h2>{collapsed ? 'Controls' : 'Paint lab'}</h2></div>
        <div className="panel-header-actions">
          {!collapsed && (
            <button className="icon-button subtle" onClick={props.onReset} title="Reset brush settings" aria-label="Reset brush settings">
              <RotateCcw size={15} />
            </button>
          )}
          <button
            className="icon-button subtle panel-collapse"
            onClick={() => setCollapsed((value) => !value)}
            title={collapsed ? 'Open floating controls' : 'Collapse floating controls'}
            aria-label={collapsed ? 'Open controls' : 'Collapse controls'}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="panel-tabs" role="tablist" aria-label="Control categories">
            <button role="tab" aria-selected={tab === 'brush'} className={tab === 'brush' ? 'active' : ''} onClick={() => setTab('brush')}><Brush size={13} />Brush</button>
            <button role="tab" aria-selected={tab === 'surface'} className={tab === 'surface' ? 'active' : ''} onClick={() => setTab('surface')}><Sun size={13} />Surface</button>
            <button role="tab" aria-selected={tab === 'layers'} className={tab === 'layers' ? 'active' : ''} onClick={() => setTab('layers')}><Layers3 size={13} />Layers</button>
          </div>

          <div className="panel-content" data-active-tab={tab}>
            {compact ? <CompactContent key={tab} props={props} tab={tab} /> : (<>
            {tab === 'brush' && (
              <div className={`brush-tab ${section ? 'section-open' : ''}`} role="tabpanel" aria-label="Brush controls">
                <div className="preset-row">
                  <label htmlFor="brush-preset">Preset</label>
                  <select
                    id="brush-preset"
                    aria-label="Brush preset"
                    value=""
                    onChange={(event) => {
                      const preset = BRUSH_PRESETS.find((item) => item.id === event.target.value);
                      if (preset) props.onApplyPreset(preset);
                    }}
                  >
                    <option value="" disabled>Load a starting point…</option>
                    {BRUSH_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                  </select>
                </div>

                <div className="model-grid" aria-label="Impasto paint model">
                  {models.map(({ id, label, description, icon: Icon }) => (
                    <button
                      key={id}
                      data-model={id}
                      className={advanced.model === id ? 'selected' : ''}
                      aria-pressed={advanced.model === id}
                      aria-label={`Paint model ${label}`}
                      title={description}
                      onClick={() => update('model', id)}
                    >
                      <Icon size={15} /><span>{label}</span>{advanced.model === id && <Check size={11} />}
                    </button>
                  ))}
                </div>
                <p className="model-description">{models.find((model) => model.id === advanced.model)?.description} · settings are saved with each stroke.</p>

                <section className="panel-section brush-type-section">
                  <div className="section-heading"><span>Brush shape</span><span className="section-meta">{previewName}</span></div>
                  <div className="brush-type-grid">
                    {brushTypes.map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        className={tool !== 'eraser' && brushType === id ? 'selected' : ''}
                        onClick={() => props.onBrushTypeChange(id)}
                        aria-pressed={tool !== 'eraser' && brushType === id}
                      >
                        <Icon size={15} strokeWidth={1.6} /><span>{label}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="panel-section brush-ranges basic-ranges">
                  <RangeControl label="Size" value={size} min={4} max={160} unit="px" onChange={props.onSizeChange} />
                  <RangeControl label="Paint flow" value={opacity} min={5} max={100} unit="%" onChange={props.onOpacityChange} />
                  <RangeControl label="Impasto" value={props.thickness} min={0} max={100} unit="%" onChange={props.onThicknessChange} />
                </section>

                <div className="accordion-stack">
                  <button className="accordion-trigger" aria-expanded={section === 'dynamics'} aria-controls="bristle-dynamics" onClick={() => toggleSection('dynamics')}>
                    <span><Waves size={13} />Bristle dynamics</span><ChevronDown size={14} className={section === 'dynamics' ? 'rotated' : ''} />
                  </button>
                  {section === 'dynamics' && (
                    <div className="advanced-grid" id="bristle-dynamics">
                      <RangeControl label="Bristles" value={advanced.bristleCount} min={1} max={64} unit="" onChange={(value) => update('bristleCount', value)} />
                      <RangeControl label="Spread" value={advanced.spread} min={0} max={100} unit="%" onChange={(value) => update('spread', value)} />
                      <RangeControl label="Stiffness" value={advanced.stiffness} min={0} max={100} unit="%" onChange={(value) => update('stiffness', value)} />
                      <RangeControl label="Jitter" value={advanced.jitter} min={0} max={100} unit="%" onChange={(value) => update('jitter', value)} />
                      <RangeControl label="Pressure sensitivity" value={advanced.pressureSensitivity} min={0} max={100} unit="%" onChange={(value) => update('pressureSensitivity', value)} />
                      <RangeControl label="Color variation" value={advanced.colorVariation} min={0} max={100} unit="%" onChange={(value) => update('colorVariation', value)} />
                    </div>
                  )}
                  <button className="accordion-trigger" aria-expanded={section === 'paint'} aria-controls="paint-mixing" onClick={() => toggleSection('paint')}>
                    <span><Droplets size={13} />Paint load & mixing</span><ChevronDown size={14} className={section === 'paint' ? 'rotated' : ''} />
                  </button>
                  {section === 'paint' && (
                    <div className="advanced-grid" id="paint-mixing">
                      <RangeControl label="Paint load" value={advanced.paintLoad} min={1} max={100} unit="%" onChange={(value) => update('paintLoad', value)} />
                      <RangeControl label="Dry out" value={advanced.dryOut} min={0} max={100} unit="%" onChange={(value) => update('dryOut', value)} />
                      <RangeControl label="Wet pickup" value={advanced.pickup} min={0} max={100} unit="%" onChange={(value) => update('pickup', value)} />
                      <RangeControl label="Leveling" value={advanced.leveling} min={0} max={100} unit="%" onChange={(value) => update('leveling', value)} />
                    </div>
                  )}
                </div>
                <div className="engine-note"><Sparkles size={12} /><span>Seeded marks replay exactly on undo. Pressure works with pen input.</span></div>
              </div>
            )}

            {tab === 'surface' && (
              <div className="surface-tab" role="tabpanel" aria-label="Surface and lighting controls">
                <div className="surface-intro"><Sun size={15} /><div><strong>Relight the paint, not the pixels.</strong><span>Height stays independent from color, so these controls are non-destructive.</span></div></div>
                <div className="advanced-grid surface-grid">
                  <RangeControl label="Relief" value={advanced.relief} min={0} max={100} unit="%" onChange={(value) => update('relief', value)} />
                  <RangeControl label="Gloss" value={advanced.gloss} min={0} max={100} unit="%" onChange={(value) => update('gloss', value)} />
                  <RangeControl label="Roughness" value={advanced.roughness} min={1} max={100} unit="%" onChange={(value) => update('roughness', value)} />
                  <RangeControl label="Cavity shading" value={advanced.cavity} min={0} max={100} unit="%" onChange={(value) => update('cavity', value)} />
                  <RangeControl label="Canvas tooth" value={advanced.canvasTooth} min={0} max={100} unit="%" onChange={(value) => update('canvasTooth', value)} />
                  <RangeControl label="Light angle" value={advanced.lightAngle} min={0} max={360} unit="°" onChange={(value) => update('lightAngle', value)} />
                  <RangeControl label="Light elevation" value={advanced.lightElevation} min={5} max={90} unit="°" onChange={(value) => update('lightElevation', value)} />
                </div>
                <div className="specular-row">
                  <span>Specular model</span>
                  <div className="segmented-control" aria-label="Specular model">
                    <button className={advanced.specularModel === 'blinn' ? 'selected' : ''} aria-pressed={advanced.specularModel === 'blinn'} onClick={() => update('specularModel', 'blinn')}>Blinn</button>
                    <button className={advanced.specularModel === 'ggx' ? 'selected' : ''} aria-pressed={advanced.specularModel === 'ggx'} onClick={() => update('specularModel', 'ggx')}>GGX</button>
                  </div>
                </div>
                <ToggleRow title="Smooth normals" description="Use a 3×3 Sobel filter instead of crisp central differences" checked={advanced.smoothNormals} onChange={(value) => update('smoothNormals', value)} icon={<Waves size={13} />} />
                <div className="engine-note"><Sparkles size={12} /><span>2.5D height-field lighting · no mesh displacement or spectral pigment claim.</span></div>
              </div>
            )}

            {tab === 'layers' && (
              <div className="layers-tab" role="tabpanel" aria-label="Layer controls">
                <section className="panel-section reference-section layers-section" aria-label="Layers">
                  <div className="section-heading">
                    <span><Layers3 size={12} /> Layers</span>
                    <span className="section-meta">{reference ? '2 independent layers' : '1 layer'}</span>
                  </div>
                  <div className="layer-stack">
                    <div className={`layer-row paint-layer-row ${props.paintVisible ? '' : 'layer-hidden'}`} data-layer="paint">
                      <span className="layer-thumbnail paint-layer-thumbnail"><Brush size={17} /></span>
                      <div className="layer-copy">
                        <strong>Paint layer</strong>
                        <span><i className="active-layer-dot" />{props.paintVisible ? 'Active · Impasto' : 'Hidden · Impasto'}</span>
                      </div>
                      <button className="icon-button subtle" onClick={() => props.onPaintVisibleChange(!props.paintVisible)} title={props.paintVisible ? 'Hide paint layer' : 'Show paint layer'} aria-label={props.paintVisible ? 'Hide paint layer' : 'Show paint layer'}>
                        {props.paintVisible ? <Eye size={15} /> : <EyeOff size={15} />}
                      </button>
                    </div>
                    <RangeControl label="Paint layer opacity" value={props.paintOpacity} min={0} max={100} unit="%" onChange={props.onPaintOpacityChange} />

                    {reference ? (
                      <>
                        <div className={`layer-row reference-layer-row ${props.referenceVisible ? '' : 'layer-hidden'}`} data-layer="reference" title={reference.name}>
                          <img className="layer-thumbnail" src={reference.src} alt="Reference layer thumbnail" />
                          <div className="layer-copy">
                            <strong>Reference layer</strong>
                            <span><LockKeyhole size={10} /> Locked · Color source</span>
                          </div>
                          <button className="icon-button subtle" onClick={() => props.onReferenceVisibleChange(!props.referenceVisible)} title={props.referenceVisible ? 'Hide reference layer' : 'Show reference layer'} aria-label={props.referenceVisible ? 'Hide reference layer' : 'Show reference layer'}>
                            {props.referenceVisible ? <Eye size={15} /> : <EyeOff size={15} />}
                          </button>
                        </div>
                        <RangeControl label="Reference layer opacity" value={props.referenceOpacity} min={0} max={100} unit="%" onChange={props.onReferenceOpacityChange} />
                        <ToggleRow title="Sample reference layer" description="Brush colors follow the image as you paint" checked={props.autoSample} onChange={props.onAutoSampleChange} disabled={!props.referenceVisible} icon={<Pipette size={13} />} />
                        <div className="layer-actions">
                          <button onClick={props.onUpload} disabled={props.busy}><Upload size={12} /> Replace</button>
                          <button onClick={props.onRemoveReference}><Trash2 size={12} /> Remove</button>
                        </div>
                      </>
                    ) : (
                      <div className="reference-empty">
                        <button onClick={props.onUpload} disabled={props.busy}><ImagePlus size={22} /><strong>Add reference layer</strong><span>PNG or JPG · up to 15 MB</span></button>
                        <button className="example-link" onClick={props.onLoadExample}>or load the studio example <ArrowUpRight size={12} /></button>
                      </div>
                    )}
                  </div>
                </section>
                <div className="layer-footnote"><LockKeyhole size={12} /><span>Reference stays locked. Paint, visibility, opacity, dropper, and export remain independent.</span></div>
              </div>
            )}
            </>)}
          </div>
        </>
      )}
      {collapsed && <button className="collapsed-summary" onClick={() => setCollapsed(false)}><span className="color-dot" style={{ backgroundColor: previewColor }} /><span>{previewName}</span><ChevronLeft size={14} /></button>}
    </aside>
  );
}
