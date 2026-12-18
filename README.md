# Impasto — tactile oil painting in your browser

Impasto is a complete oil-painting studio built with **React, TypeScript, Vite, and Three.js**. Paint over a reference or on warm blank paper with selectable impasto deposition models, a palette knife, and a soft eraser. A custom WebGL shader turns an independent paint-height field into tactile ridges, grooves, cavity shading, and wet-oil highlights.

The workspace is a fixed, canvas-only viewport. The project bar, tool rail, paint lab, history/view controls, dialogs, and notifications all float above it. Brush, Surface, and Layers tabs use accordions on larger screens and compact pagers on short screens; Help does the same. Controls and dialog actions remain reachable **without document, panel, or dialog scrolling**, including phone and short-screen layouts.

## Features

- **Two independent layers** — a locked Reference layer below and a transparent Paint layer above, with separate visibility and opacity controls. Clearing or hiding one layer never alters the other.
- **Five real tools** — oil brush (`B`), palette knife (`K`), eraser (`E`), color dropper (`I`), and pan (`H`).
- **Four brush shapes** — flat, round, fan, and knife, with four editable starting presets: Loaded flat, Dry fan, Wet blend, and Palette knife.
- **Three deposition models**:
  - **Stamp** — fast procedural color/height stamps with finite load, pickup, pressure, and relief.
  - **Bristle** — deterministic individual hairs with count, spread, stiffness, jitter, per-bristle paint load, dry-out breakup, wet pickup, and color variation.
  - **Fluid** — bounded wet pigment compositing with subtractive-style pickup and conservative height leveling.
- **Deep brush controls** — size, flow, impasto, bristle count (1–64), spread, stiffness, jitter, paint load, dry out, wet pickup, leveling, pressure sensitivity, and color variation.
- **Live Surface lab** — relief, gloss, roughness, cavity shading, canvas tooth, light angle/elevation, central-difference or 3×3 Sobel normals, and Blinn or GGX specular response. Surface changes relight existing paint without rewriting stroke history.
- **Stroke-safe history** — deposition settings, seed, pressure, and per-stamp bristle state are recorded with every stroke. Undo/redo replays the same marks deterministically.
- **Reference-to-paint workflow** — upload or paste an image (`Ctrl/⌘+V`) into the locked Reference layer. **Sample reference layer** is enabled by default, so brush colors follow that layer as you paint. Choosing a manual color turns sampling off.
- **Color tools** — custom color input, curated palette, Alt-click sampling, and composite-canvas dropper.
- **Canvas navigation** — zoom buttons, `Ctrl/⌘ + scroll`, pan, and one-click fit/center.
- **Full-resolution export** — flatten the visible layer stack into a correctly oriented **2048 × 1152 PNG**, named after the artwork title (`Ctrl/⌘+S`). Layer visibility and opacity are respected.
- **Accessible and private** — touch-friendly pointer input, keyboard shortcuts, focus-trapped dialogs, reduced-motion support, and no account, backend, analytics, or upload service.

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
  App.css                    Fixed canvas and floating responsive controls
  types.ts                   Shared tool, brush, surface, and reference types
  components/
    ImpastoCanvas.tsx        WebGL scene, deposition engines, history, navigation, export
    Toolbar.tsx              Floating tool and color rail
    BrushPanel.tsx           Floating Brush/Surface/Layers paint lab and compact pager
    HelpContent.tsx          Full and paged zero-scroll Help content
    Modal.tsx                Accessible, focus-trapped dialog primitive
  lib/
    brushes.ts               Procedural stamps and seeded bristle layouts
    presets.ts               Editable artist starting points
    shaders.ts               Height-field normals, canvas tooth, and lighting GLSL
  main.tsx                   React entry and locally bundled fonts
public/
  favicon.svg
  images/studio-still-life.jpg  Built-in reference artwork
test/
  shader-check.mjs           Validates the actual shader source with glslang
```

## How the impasto works

The scene contains a paper plane, an optional locked Reference plane, and a separate transparent painting plane above it. Color is deposited only into the Paint layer's full-resolution 2D canvas while a matched height canvas records relief. The fragment shader reconstructs normals from neighboring heights and applies directional diffuse light, cavity shading, woven micro-normals, and selectable specular lighting. Paint-layer opacity is applied independently in the shader.

With **Sample reference layer** enabled, the displayed color follows the Reference beneath the cursor and brush marks read that layer rather than the flattened composite. A cached half-resolution reference is used for continuous bristle sampling to avoid expensive full-canvas readbacks. The separate dropper samples the visible composite, respecting both layers' visibility and opacity.

Each active stroke has its own height surface. Stamp and Fluid marks build that surface before the finished stroke is composited into the accumulated field; Bristle marks use seeded individual paths. Fluid leveling exchanges height between neighboring texels with pairwise flux in a bounded region, conserving height in the interior rather than simply blurring color. Erasing participates in the same stroke-history model.

Interactive presentation uses 1024 × 576 color/height textures and coalesced frames to avoid uploading two full-resolution canvases for every pointer event. Export temporarily binds the untouched 2048 × 1152 textures, fits the camera to the full paint plane, reads a WebGL render target, flips its rows, and creates a PNG—without requiring `preserveDrawingBuffer`.

### Research basis and scope

The implementation is a browser-feasible synthesis of height-field painting and bristle/deposition techniques, not a claim of full physical fluid or spectral pigment simulation:

- Baxter, Wendt, and Lin's [IMPaSTo paper](https://gamma.cs.unc.edu/IMPASTO/publications/Baxter-IMPaSTo_Web-NPAR04.pdf) — pigment/volume height fields, wet/dry layers, canvas height, and conservative advection.
- Stuyck et al.'s [real-time thick paint overview](https://graphics.cs.kuleuven.be/publications/SD2016RTOPOMH/SD2016RTOPOMH_paper.pdf) — viscosity, multi-layer pigment, and brush stamping as a practical real-time model.
- Hertzmann's [Fast Paint Texture](https://lacuna.tiptreesystems.com/work/fast-paint-texture/wrk_f174c48e744e8a0f9f0ae02caa8442e2) — separate color/height composition, derivative normals, and relighting.
- NVIDIA's [Wetbrush overview](https://developer.nvidia.com/blog/gpu-based-3d-painting-simulation/) — bristle-level interactions and hybrid particle/density representations as a more expensive research direction.

True mesh displacement, shallow-water fluid dynamics, spectral Kubelka–Munk pigment simulation, and CUDA-style bristle fluid simulation are intentionally not represented as implemented here. The Surface lab is a 2.5D height-field approximation; Fluid uses a small subtractive color approximation and bounded height diffusion.
