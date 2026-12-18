import { useEffect, useState } from 'react';

const steps = [
  {
    id: 'layers',
    label: 'Layers & sampling',
    title: 'Two layers, clearly separate',
    body: 'Your reference stays locked on the lower layer. The transparent Paint layer above it holds every impasto stroke. Add or paste an image with Ctrl/⌘ V. With Sample reference layer on, the brush picks up colors beneath your cursor; choosing a palette color switches to manual mixing.',
    compactBody: 'The Reference stays locked below the transparent Paint layer. Add or paste an image with Ctrl/⌘ V. Sample reference layer is on by default; choosing a palette color switches to manual mixing.',
  },
  {
    id: 'brush',
    label: 'Brush & impasto',
    title: 'Sample, then make it tactile',
    body: 'Choose Stamp, Bristle, or Fluid; open the accordions for load, bristles, pickup, mixing, and leveling. Every setting remains editable, and seeded marks replay exactly when you undo.',
    compactBody: 'Choose Stamp, Bristle, or Fluid. Use the control-section menu to reach size, bristles, paint load, pickup, mixing, and leveling without scrolling. Seeded marks replay exactly on undo.',
  },
  {
    id: 'surface',
    label: 'Surface & export',
    title: 'Relight and keep layers independent',
    body: 'The Surface tab changes lighting without repainting history. Hide or fade either layer independently, hold Compare to reveal the reference, then export the visible layers into a full-resolution PNG.',
    compactBody: 'Surface relights existing paint without rewriting history. Hide or fade either layer independently, hold Compare to reveal the reference, then export the visible layers at 2048 × 1152.',
  },
];

const shortcuts = [
  ['B', 'Brush'],
  ['K', 'Palette knife'],
  ['E', 'Eraser'],
  ['I', 'Dropper'],
  ['H', 'Pan'],
  ['[ ]', 'Brush size'],
  ['⌘ Z', 'Undo'],
  ['⌘ S', 'Export'],
];

function ShortcutGrid() {
  return (
    <div className="shortcut-grid">
      {shortcuts.map(([key, label]) => <span key={key}><kbd>{key}</kbd>{label}</span>)}
    </div>
  );
}

/** Small screens exchange Help pages rather than hiding content behind a scrollbar. */
export default function HelpContent() {
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && (window.innerWidth <= 700 || window.innerHeight < 700));
  const [page, setPage] = useState('layers');

  useEffect(() => {
    const handleResize = () => setCompact(window.innerWidth <= 700 || window.innerHeight < 700);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (!compact) {
    return (
      <>
        <p className="modal-intro">Impasto is a tactile oil-painting studio that runs entirely in your browser. The canvas stays fixed while every tool floats above it—no account, no uploads, and no sidebar scrolling.</p>
        <div className="help-steps">
          {steps.map((step, index) => (
            <div key={step.id}><span>0{index + 1}</span><section><strong>{step.title}</strong><p>{step.body}</p></section></div>
          ))}
        </div>
        <ShortcutGrid />
      </>
    );
  }

  const step = steps.find((item) => item.id === page);
  return (
    <div className="compact-help">
      <div className="compact-section-heading">
        <span>Help section</span>
        <select aria-label="Help section" value={page} onChange={(event) => setPage(event.target.value)}>
          {steps.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          <option value="shortcuts">Keyboard shortcuts</option>
        </select>
      </div>
      {step ? (
        <div className="help-steps compact-help-steps">
          <div><span>0{steps.indexOf(step) + 1}</span><section><strong>{step.title}</strong><p>{step.compactBody}</p></section></div>
        </div>
      ) : <ShortcutGrid />}
    </div>
  );
}
