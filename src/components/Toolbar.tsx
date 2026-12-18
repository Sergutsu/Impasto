import type { CSSProperties } from 'react';
import {
  Brush,
  Eraser,
  Hand,
  ImagePlus,
  Paintbrush,
  Pipette,
  Sparkles,
  Trash2,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import type { Tool } from '../types';

interface ToolbarProps {
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  color: string;
  onColorChange: (color: string) => void;
  sampling: boolean;
  onUpload: () => void;
  onClear: () => void;
  onLoadExample: () => void;
  hasReference: boolean;
  hasPaint: boolean;
  busy: boolean;
}

const tools: { id: Tool; label: string; shortcut: string; icon: LucideIcon }[] = [
  { id: 'brush', label: 'Oil brush', shortcut: 'B', icon: Brush },
  { id: 'knife', label: 'Palette knife', shortcut: 'K', icon: Paintbrush },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: Eraser },
  { id: 'dropper', label: 'Color dropper', shortcut: 'I', icon: Pipette },
  { id: 'hand', label: 'Pan canvas', shortcut: 'H', icon: Hand },
];

const palette = [
  '#c96f4a',
  '#e2aa3b',
  '#f1e4ca',
  '#8fa58d',
  '#315c4b',
  '#496779',
  '#b87878',
  '#292d29',
];

export default function Toolbar({
  tool,
  onToolChange,
  color,
  onColorChange,
  sampling,
  onUpload,
  onClear,
  onLoadExample,
  hasReference,
  hasPaint,
  busy,
}: ToolbarProps) {
  return (
    <aside className="left-sidebar" aria-label="Painting tools">
      <section className="sidebar-section tools-section">
        <div className="section-heading">
          <span>Tools</span>
          <span className="section-meta">5 essentials</span>
        </div>
        <div className="tool-list">
          {tools.map(({ id, label, shortcut, icon: Icon }) => (
            <button
              key={id}
              className={`tool-button ${tool === id ? 'selected' : ''}`}
              onClick={() => onToolChange(id)}
              aria-pressed={tool === id}
              title={`${label} (${shortcut})`}
            >
              <Icon size={18} strokeWidth={1.7} />
              <span>{label}</span>
              <kbd>{shortcut}</kbd>
            </button>
          ))}
        </div>
      </section>

      <section className="sidebar-section color-section">
        <div className="section-heading">
          <span>Paint color</span>
          <span className="section-meta">{sampling ? 'From reference' : 'Earth & oil'}</span>
        </div>
        <label className={`current-color ${sampling ? 'sampling' : ''}`} title={sampling ? 'Sampling from the reference layer. Choose a color to switch to manual mixing.' : 'Choose a custom paint color'}>
          <span className="color-well" style={{ backgroundColor: color }}>
            <input
              type="color"
              value={color}
              onChange={(event) => onColorChange(event.target.value)}
              aria-label="Custom paint color"
            />
          </span>
          <span className="current-color-copy">
            <span>{sampling ? 'Reference sample' : 'Custom mix'}</span>
            <strong>{color.toUpperCase()}</strong>
          </span>
          <span className="color-edit">{sampling ? 'Auto' : 'Edit'}</span>
        </label>
        <div className="palette-grid" aria-label="Paint color palette">
          {palette.map((swatch) => (
            <button
              key={swatch}
              className={`color-swatch ${color.toLowerCase() === swatch ? 'selected' : ''}`}
              style={{ '--swatch': swatch } as CSSProperties}
              onClick={() => onColorChange(swatch)}
              aria-label={`Use paint color ${swatch}`}
              aria-pressed={color.toLowerCase() === swatch}
              title={swatch.toUpperCase()}
            />
          ))}
        </div>
      </section>

      <section className="sidebar-section canvas-actions">
        <div className="section-heading"><span>Canvas</span></div>
        <button className="sidebar-action" onClick={onUpload} disabled={busy}>
          <Upload size={16} />
          <span>{hasReference ? 'Replace reference layer' : 'Add reference layer'}</span>
        </button>
        {!hasReference && (
          <button className="example-link" onClick={onLoadExample}>
            <ImagePlus size={14} /> Load the studio example
          </button>
        )}
        <button className="sidebar-action muted" onClick={onClear} disabled={!hasPaint}>
          <Trash2 size={16} />
          <span>Clear paint layer</span>
        </button>
      </section>

      <div className="sidebar-note">
        <Sparkles size={17} strokeWidth={1.6} />
        <p>Build up thick strokes.<br /><strong>Light does the rest.</strong></p>
      </div>
    </aside>
  );
}
