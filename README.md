# Impasto — Tactile Oil‑Painting Web App

Paint over a reference image (or on a blank canvas) with brush strokes that
render with real **3D impasto** relief — visible thickness, ridge highlights,
bristle grooves and a wet‑oil specular sheen — then export a flattened PNG.

Built with **Vite + React + TypeScript + Three.js (WebGL)**.

## Features

- **Import** an image (file picker) or **paste** from the clipboard (Ctrl/⌘+V).
  It appears as a locked **Background Layer** with adjustable opacity.
- **Reference‑guided painting** — a transparent **Painting Layer** sits on top.
  By default the brush colour is **auto‑sampled from the background** at the
  cursor, so you start painting with the exact underlying colour.
- **Two sampling modes** — `Instant` (sample once at the stroke start) and
  `Timer` (hold to charge, then sample the colour under the cursor).
- **Casual mode** — hides the background and disables sampling for free painting
  on a blank white canvas with a colour picker. The painting shader is identical.
- **Heavy impasto strokes** — every stroke is deposited as a soft bristle stamp
  and lit in a custom shader using a height field → normal → raking light +
  specular. Ridges are bright, grooves are dark.
- **Undo / Redo** via a stroke‑parameter history (no pixel snapshots).
- **Brush size & opacity** sliders, plus reference‑opacity control.
- **Export PNG** — flattens the visible layers (background + painting, at the
  current reference opacity) at full painting resolution and downloads.
- **Desktop + touch** via Pointer Events (pointer capture + `touch-action:none`).

## How the impasto works

The scene has two `THREE.Mesh` planes:

- **Background** — `MeshBasicMaterial` with the imported image (letterboxed onto
  a white canvas) as a `CanvasTexture`. Not affected by impasto lighting.
- **Painting** — a custom `ShaderMaterial` backed by two offscreen
  `CanvasTexture`s:
  - a **colour canvas** (RGBA paint), and
  - a **height canvas** (grayscale; white = thick paint).

As you drag, the engine deposits soft brush **stamps** onto *both* canvases.
The colour canvas uses `source-over` blending; the height canvas uses
additive (`lighter`) blending so overlapping strokes build up ridges.

The fragment shader reconstructs a surface normal from the height field via a
finite‑difference gradient, then lights it:

```glsl
vec3 N = normalize(vec3(-hx * bump, -hy * bump, 1.0));
float diff = max(dot(N, lightDir), 0.0);
// raking diffuse + ambient, plus a warm specular sheen
float spec = pow(max(dot(N, halfVector), 0.0), shininess);
```

This produces bright ridges where the surface faces the raking light, dark
grooves in the bristle indentations, and a specular sheen on the wet paint.

Pointer → canvas coordinates are resolved by **raycasting** against the paint
plane, so the mapping stays correct even when the plane is letterboxed into
the viewport — this is what makes colour sampling accurate.

## Project structure

```
src/
  main.tsx                 React entry
  App.tsx                 UI state, upload/paste, export, undo/redo wiring
  App.css                 App styling
  lib/
    shaders.ts            Vertex + fragment shaders
    brushes.ts            Procedural brush / height stamps + tinting
  components/
    ImpastoCanvas.tsx     Three.js scene, painting engine, pointer handling, export
    Toolbar.tsx           Controls
test/
  shader-check.mjs        Validates the GLSL (glslang WASM)
```

## Develop

```bash
npm install
npm run dev            # dev server with HMR
npm run build          # type-check + production build to dist/
npm run preview        # serve the built app
npm run check:shaders  # validate the GLSL shaders
```

## Deploy to GitHub Pages

A workflow at `.github/workflows/deploy.yml` builds and deploys `dist/` to
Pages on every push to `main`.

1. Push to `main`.
2. In the repo **Settings → Pages → Build and deployment**, set the source to
   the **GitHub Actions** runner.
3. The site is published at `https://<user>.github.io/<repo>/`.

`vite.config.ts` uses `base: './'` so the built assets use relative paths and
work from any subpath.

## Notes

- Strokes are stored as parameters (colour, opacity, sampled point list) and
  re‑deposited on undo/redo, so history stays small and resolution‑independent.
- The painting canvas is 2048 × 1152 (16:9) to keep the height field detailed
  while staying responsive.
- Export uses a `WebGLRenderTarget` + `readRenderTargetPixels` (no
  `preserveDrawingBuffer` needed) and flips the rows for a correct PNG.
