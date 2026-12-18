# Impasto — tactile oil painting in your browser

Impasto is a complete, responsive oil-painting studio built with **React, TypeScript, Vite, and Three.js**. Paint over a reference or on warm blank paper with textured brushes, a palette knife, and a soft eraser. A custom WebGL shader turns a paint-height field into tactile ridges, grooves, and wet-oil highlights.

The interface is a quiet, editorial workspace: essential tools and an earthy palette on the left, the canvas in the center, and live brush/reference controls on the right. A built-in citrus still life makes the studio useful immediately.

## Features

- **Two independent layers** — a locked reference layer below and a transparent Paint layer above, with separate visibility and opacity controls. Clearing or hiding one layer never alters the other.
- **Five real tools** — oil brush (`B`), palette knife (`K`), eraser (`E`), color dropper (`I`), and pan (`H`).
- **Three brush shapes** — flat, round, and fan, plus a dedicated palette-knife stamp.
- **Tactile paint controls** — size, paint flow, impasto thickness, and wet sheen.
- **Stroke-safe history** — every stroke stores its own settings and stamp points, so undo/redo does not change earlier strokes when you adjust the brush.
- **Smooth relief compositing** — stamps within a stroke are merged before that stroke builds on earlier paint, avoiding artificial beads and crosshatch artifacts.
- **Reference-to-paint workflow** — upload or paste an image (`Ctrl/⌘+V`) into the locked reference layer. **Sample reference layer** is enabled by default, so the impasto brush reads colors directly from that layer as you paint. Choosing a manual color turns sampling off.
- **Color tools** — custom color input, curated palette, Alt-click sampling, and composite-canvas dropper.
- **Canvas navigation** — zoom buttons, `Ctrl/⌘ + scroll`, pan, and one-click fit/center.
- **Full-resolution export** — flatten the visible layer stack into a correctly oriented **2048 × 1152 PNG**, named after the artwork title (`Ctrl/⌘+S`). Layer visibility and opacity are respected.
- **Responsive and accessible** — touch-friendly pointer input, mobile color controls, keyboard shortcuts, focus-trapped dialogs, and reduced-motion support.
- **Private by design** — images and artwork never leave the browser. There is no account, backend, analytics, or upload service.

Artwork is **session-based**, not automatically persisted. Export a PNG to keep your work; reloading starts a fresh studio session.

## Run locally

Requires Node.js 20+ and a browser with **WebGL 2**.

```bash
npm ci
npm run dev
```

Vite listens on `0.0.0.0`, so the same command works locally and in a proxied development preview.

```bash
npm run typecheck     # TypeScript only
npm run check:shaders # Compile the actual application GLSL with glslang WASM
npm test              # Typecheck + shader validation
npm run build         # Typecheck + optimized production build in dist/
npm run preview       # Serve the production build
```

## Deploy to GitHub Pages

The repository includes `.github/workflows/deploy.yml`. It runs tests, builds `dist/`, and publishes the artifact with the official GitHub Pages actions. Pushes to `main` deploy automatically; **Workflow dispatch** allows a manual deployment from another branch.

1. In **Repository → Settings → Pages → Build and deployment**, select **GitHub Actions** as the source. (The API equivalent is a Pages site with `build_type: workflow`.)
2. Push to `main`, or open **Actions → Deploy to GitHub Pages → Run workflow** and choose the branch to publish.
3. The site is available at `https://<owner>.github.io/<repository>/`.

`vite.config.ts` uses `base: './'`; scripts, fonts, the favicon, and the built-in reference image therefore work from a GitHub Pages subpath without a router or server rewrites. The dev and preview servers allow the sandbox's `.e2b.app` preview hosts.

## Project structure

```text
src/
  App.tsx                    Studio state, upload/paste, shortcuts, export, dialogs
  App.css                    Responsive editorial UI and animation
  types.ts                   Shared tool, brush, and reference types
  components/
    ImpastoCanvas.tsx        WebGL scene, stroke engine, history, navigation, export
    Toolbar.tsx              Tool and color sidebar
    BrushPanel.tsx           Live preview, brush settings, reference controls
    Modal.tsx                Accessible dialog primitive
  lib/
    brushes.ts               Procedural color, height, and eraser stamps
    shaders.ts               Height-field lighting and wet-sheen GLSL
  main.tsx                   React entry and locally bundled fonts
public/
  favicon.svg
  images/studio-still-life.jpg  Built-in reference artwork
test/
  shader-check.mjs           Validates the actual shader source with glslang
```

## How the impasto works

The scene contains a paper plane, an optional locked reference plane, and a separate transparent painting plane above it. Color is deposited only into the painting layer's 2D canvas while a matched height canvas records paint relief. The fragment shader samples neighboring heights, reconstructs a surface normal, and applies directional diffuse light, ridge shading, and a Blinn–Phong wet sheen. Paint-layer opacity is applied independently in the shader.

With **Sample reference layer** enabled, the displayed color follows the reference beneath the cursor and each brush stamp reads the raw reference canvas beneath its position; it does not sample existing paint or the flattened composite. New color and height marks go only into the Paint layer. The separate dropper tool samples the visible composite, respecting both layers' visibility and opacity.

Each active stroke has its own height surface. Overlapping stamps use max blending inside that surface; the finished stroke is composited into the accumulated height field once. This gives smooth strokes while still allowing separate layers of paint to build thickness. Erasing participates in the same stroke-history model.

Pointer coordinates are raycast onto the paint plane, so sampling and painting remain aligned during zoom and pan. Export temporarily fits the camera to the full paint plane, reads a WebGL render target, flips its rows, and creates a PNG—without requiring `preserveDrawingBuffer`.
