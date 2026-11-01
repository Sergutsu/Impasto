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
- **Two sampling modes** — `Instant` (colour follows the cursor) and `Timer`
  (colour is re‑sampled on a configurable interval and held).
- **Casual mode** — toggle off the reference and colour sampling for free
  painting on a blank canvas with a colour picker (plus the EyeDropper API
  where supported).
- **Heavy impasto strokes** — every stroke is deposited as a soft bristle
  stamp and lit in a custom shader using a height field → normal → raking
  light + specular. Ridges are bright, grooves are dark.
- **Undo / Redo** via a stroke‑parameter history (no pixel snapshots).
- **Brush size & opacity** sliders, plus live lighting controls (bump strength,
  specular, shininess, light angle/height).
- **Export PNG** — flattens the visible layers (background + painting, with the
  current reference opacity) and downloads.
- **Desktop + touch** via Pointer Events, with a live brush‑size cursor.

## How the impasto works

Each layer is a `THREE.Mesh`:

- **Background** — `MeshBasicMaterial` with the imported image as `map`. It is
  *not* affected by impasto lighting.
- **Painting** — a custom `ShaderMaterial` on a plane that sits slightly above
  the background. It is backed by two offscreen `CanvasTexture`s:
  - a **colour canvas** (RGBA paint), and
  - a **height canvas** (grayscale; white = thick paint).

As you drag, the engine deposits soft brush **stamps** (a radial mound with
carved bristle grooves) onto *both* canvases. The stamps are rotated to align
the bristle hairs with the stroke direction.

The fragment shader reconstructs a surface normal from the height field via a
finite‑difference gradient, then lights it:

```glsl
vec3 N = normalize(vec3(-hx * bump, -hy * bump, 1.0));
float diff = max(dot(N, lightDir), 0.0);
// ... raking diffuse + ambient, thin paint darkened ...
float spec = pow(max(dot(N, halfVector), 0.0), shininess) * specular;
```

This produces bright ridges where the surface faces the raking light, dark
grooves in the bristle indentations, and a specular sheen on the wet paint.

## Project structure

```
src/
  main.tsx                 React entry
  App.tsx                 UI state, pointer handling, lifecycle
  styles.css              App styling
  types.ts                Shared types & defaults
  shaders/impasto.ts      Vertex + fragment shaders
  engine/
    stamps.ts             Procedural brush stamp (mound + bristle grooves)
    PaintEngine.ts        Colour/height canvases, strokes, undo/redo, sampling
    ImpastoRenderer.ts    Three.js scene, camera, picking, PNG export
  components/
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

- Strokes are stored as parameters (radius + deposit chain) and re‑deposited on
  undo/redo, so history stays small and resolution‑independent. History is capped
  at 600 strokes.
- The painting canvas is capped at a 1600px longest edge to keep memory and
  stamping responsive.
- `preserveDrawingBuffer` is enabled so the PNG export is reliable.
