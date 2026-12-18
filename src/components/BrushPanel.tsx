import type { CSSProperties, ReactNode } from 'react';
import {
  ArrowUpRight,
  Brush,
  Circle,
  Eye,
  EyeOff,
  Hand,
  ImagePlus,
  Layers3,
  LockKeyhole,
  Paintbrush,
  Pipette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Waves,
  type LucideIcon,
} from 'lucide-react';
import type { BrushType, ReferenceImage, Tool } from '../types';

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
  wetSheen: boolean;
  onWetSheenChange: (value: boolean) => void;
  onReset: () => void;
  onKnife: () => void;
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
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (value: number) => void;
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
];

export default function BrushPanel(props: BrushPanelProps) {
  const {
    tool,
    brushType,
    color,
    size,
    opacity,
    reference,
  } = props;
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
  const strokeWidth = Math.min(28, 11 + size / 10);

  return (
    <aside className="right-sidebar" aria-label="Brush and layer settings">
      <div className="panel-title-row">
        <div><SlidersHorizontal size={16} /><h2>Brush studio</h2></div>
        <button className="icon-button subtle" onClick={props.onReset} title="Reset brush settings" aria-label="Reset brush settings">
          <RotateCcw size={15} />
        </button>
      </div>

      <div className={`brush-preview preview-${tool === 'knife' ? 'knife' : brushType}`}>
        <span className="preview-eyebrow">LIVE PREVIEW</span>
        <svg viewBox="0 0 240 88" role="img" aria-label={`${previewName} preview`}>
          <defs>
            <filter id="bristle-roughen" x="-10%" y="-30%" width="120%" height="160%">
              <feTurbulence type="fractalNoise" baseFrequency="0.015 0.16" numOctaves="2" seed={brushType === 'fan' ? 8 : 3} result="noise" />
              <feDisplacementMap in="SourceGraphic" in2="noise" scale={tool === 'knife' ? 2 : 5} />
            </filter>
          </defs>
          {tool === 'dropper' ? (
            <g transform="translate(83 10) rotate(-35 35 35)" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 50 L48 16 L60 28 L26 62 L12 66 Z" fill={color} fillOpacity="0.16" />
              <path d="M48 16 L56 8 L68 20 L60 28" />
              <path d="M14 50 L26 62" />
            </g>
          ) : tool === 'hand' ? (
            <g transform="translate(86 12)" fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M25 34 V17 C25 10 35 10 35 17 V31 V10 C35 3 45 3 45 10 V30 V13 C45 6 55 6 55 13 V33 V20 C55 13 65 13 65 20 V43 C65 60 54 70 39 70 C29 70 23 65 17 56 L7 42 C3 35 12 29 17 35 L25 44" fill={color} fillOpacity="0.08" />
            </g>
          ) : tool === 'knife' ? (
            <path d="M14 59 L204 20 Q224 16 222 31 L42 70 Q20 74 14 59 Z" fill={previewColor} fillOpacity={0.35 + opacity / 160} filter="url(#bristle-roughen)" />
          ) : brushType === 'fan' && tool !== 'eraser' ? (
            <g fill="none" stroke={previewColor} strokeLinecap="round" filter="url(#bristle-roughen)" opacity={0.35 + opacity / 150}>
              {[0, 1, 2, 3, 4].map((line) => (
                <path key={line} d={`M18 ${66 - line * 7} C78 ${30 - line * 2} 148 ${74 - line * 9} 222 ${26 + line * 5}`} strokeWidth={line === 2 ? 5 : 3} />
              ))}
            </g>
          ) : (
            <g filter="url(#bristle-roughen)" opacity={0.3 + opacity / 140}>
              <path d={brushType === 'round' ? 'M20 58 C82 62 148 24 220 28' : 'M16 55 C74 20 150 72 224 31'} fill="none" stroke={previewColor} strokeWidth={tool === 'eraser' ? strokeWidth * 0.8 : strokeWidth} strokeLinecap={brushType === 'round' ? 'round' : 'butt'} strokeDasharray={tool === 'eraser' ? '5 4' : undefined} />
              {tool !== 'eraser' && <path d="M22 49 C82 22 150 62 214 28" fill="none" stroke="#fffaf0" strokeOpacity="0.28" strokeWidth="2" strokeLinecap="round" />}
            </g>
          )}
        </svg>
        <div className="preview-caption"><strong>{previewName}</strong><span>Oil · tactile</span></div>
      </div>

      <section className="panel-section brush-type-section">
        <div className="section-heading"><span>Brush shape</span></div>
        <div className="brush-type-grid">
          {brushTypes.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={tool === 'brush' && brushType === id ? 'selected' : ''}
              onClick={() => props.onBrushTypeChange(id)}
              aria-pressed={tool === 'brush' && brushType === id}
            >
              <Icon size={17} strokeWidth={1.6} /><span>{label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="panel-section brush-ranges">
        <RangeControl label="Size" value={size} min={4} max={160} unit="px" onChange={props.onSizeChange} />
        <RangeControl label="Paint flow" value={opacity} min={5} max={100} unit="%" onChange={props.onOpacityChange} />
        <RangeControl label="Impasto" value={props.thickness} min={0} max={100} unit="%" onChange={props.onThicknessChange} />
        <ToggleRow
          title="Wet sheen"
          description="A soft highlight on fresh paint"
          checked={props.wetSheen}
          onChange={props.onWetSheenChange}
        />
      </section>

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
            <button
              className="icon-button subtle"
              onClick={() => props.onPaintVisibleChange(!props.paintVisible)}
              title={props.paintVisible ? 'Hide paint layer' : 'Show paint layer'}
              aria-label={props.paintVisible ? 'Hide paint layer' : 'Show paint layer'}
            >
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
                <button
                  className="icon-button subtle"
                  onClick={() => props.onReferenceVisibleChange(!props.referenceVisible)}
                  title={props.referenceVisible ? 'Hide reference layer' : 'Show reference layer'}
                  aria-label={props.referenceVisible ? 'Hide reference layer' : 'Show reference layer'}
                >
                  {props.referenceVisible ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>
              </div>
              <RangeControl label="Reference layer opacity" value={props.referenceOpacity} min={0} max={100} unit="%" onChange={props.onReferenceOpacityChange} />
              <ToggleRow
                title="Sample reference layer"
                description="Brush colors follow the image as you paint"
                checked={props.autoSample}
                onChange={props.onAutoSampleChange}
                disabled={!props.referenceVisible}
                icon={<Pipette size={13} />}
              />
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

      {tool !== 'knife' && (
        <button className="knife-tip" onClick={props.onKnife}>
          <span className="knife-tip-icon"><Paintbrush size={17} /></span>
          <span><strong>Try the palette knife</strong><small>Smooth, buttery strokes</small></span>
          <ArrowUpRight size={15} />
        </button>
      )}
      {tool === 'hand' && <div className="tool-inline-tip"><Hand size={14} /> Drag the canvas to find your perspective.</div>}
      {tool === 'dropper' && <div className="tool-inline-tip"><Sparkles size={14} /> Click any color. Alt-click works with any tool.</div>}
    </aside>
  );
}
