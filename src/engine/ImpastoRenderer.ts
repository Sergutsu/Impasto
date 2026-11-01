import * as THREE from 'three';
import { PaintEngine } from './PaintEngine';
import { ImpastoVertexShader, ImpastoFragmentShader } from '../shaders/impasto';
import type { EngineSettings } from '../types';

export type AppMode = 'reference' | 'casual';

export interface RenderState {
  mode: AppMode;
  bgOpacity: number;
  settings: EngineSettings;
}

export interface PlaneScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * ImpastoRenderer builds the Three.js scene: a background plane (MeshBasic,
 * the reference image) behind a painting plane (custom ShaderMaterial) that
 * fakes 3D impasto relief from a height field. Handles camera fitting,
 * pointer picking and PNG export by rendering the scene to a render target.
 */
export class ImpastoRenderer {
  readonly domElement: HTMLCanvasElement;
  readonly engine: PaintEngine;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private bgMesh: THREE.Mesh;
  private paintMesh: THREE.Mesh;
  private paintMat: THREE.ShaderMaterial;
  private bgMat: THREE.MeshBasicMaterial;
  private whiteTex: THREE.CanvasTexture;

  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  private rafId: number | null = null;
  private pending = false;
  private dirty = false;
  private aspect = 1;

  constructor(container: HTMLElement, engine: PaintEngine, state: RenderState) {
    this.engine = engine;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.setClearColor(0x000000, 0);
    this.domElement = this.renderer.domElement;
    this.domElement.style.display = 'block';
    this.domElement.style.touchAction = 'none';
    this.domElement.style.cursor = 'crosshair';
    container.appendChild(this.domElement);

    this.scene = new THREE.Scene();

    // Orthographic camera (no perspective distortion for a 2D painting surface).
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    this.camera.position.set(0, 0, 10);
    this.camera.lookAt(0, 0, 0);

    this.whiteTex = new THREE.CanvasTexture(makeWhiteTexture(2, 2));

    // ---- Background layer (reference image, no impasto lighting) ----------
    this.bgMat = new THREE.MeshBasicMaterial({
      map: engine.bgTex,
      transparent: true,
      depthWrite: false,
    });
    const planeGeo = new THREE.PlaneGeometry(engine.engineWidth, engine.engineHeight);
    this.bgMesh = new THREE.Mesh(planeGeo, this.bgMat);
    this.bgMesh.position.z = -0.1;
    this.bgMesh.renderOrder = 0;
    this.scene.add(this.bgMesh);

    // ---- Painting layer (custom impasto shader) ---------------------------
    this.paintMat = new THREE.ShaderMaterial({
      uniforms: {
        uColorTex: { value: engine.colorTex },
        uHeightTex: { value: engine.heightTex },
        uHeightTexel: { value: new THREE.Vector2(1 / engine.engineWidth, 1 / engine.engineHeight) },
        uLightDir: { value: new THREE.Vector3(-0.5, 0.5, 0.7) },
        uCameraDir: { value: new THREE.Vector3(0, 0, 1) },
        uBumpStrength: { value: state.settings.bumpStrength },
        uSpecularStrength: { value: state.settings.specularStrength },
        uShininess: { value: state.settings.shininess },
        uAmbient: { value: state.settings.ambient },
      },
      vertexShader: ImpastoVertexShader,
      fragmentShader: ImpastoFragmentShader,
      transparent: true,
      depthWrite: false,
    });
    const paintGeo = new THREE.PlaneGeometry(engine.engineWidth, engine.engineHeight);
    this.paintMesh = new THREE.Mesh(paintGeo, this.paintMat);
    this.paintMesh.position.z = 0.05;
    this.paintMesh.renderOrder = 1;
    this.scene.add(this.paintMesh);

    this.applyState(state);
    this.fitCamera();
    this.requestRender();
  }

  // ---- Sizing -------------------------------------------------------------

  resize(width: number, height: number) {
    this.renderer.setSize(width, height);
    this.aspect = width / height;
    this.fitCamera();
    this.requestRender();
  }

  /** Re-fit the camera to the (possibly resized) engine canvas. */
  refit() {
    const W = this.engine.engineWidth;
    const H = this.engine.engineHeight;
    this.paintMesh.geometry.dispose();
    this.bgMesh.geometry.dispose();
    const g = new THREE.PlaneGeometry(W, H);
    this.paintMesh.geometry = g;
    this.bgMesh.geometry = g;
    this.fitCamera();
    this.requestRender();
  }

  private fitCamera() {
    const W = this.engine.engineWidth;
    const H = this.engine.engineHeight;
    const aspect = this.aspect;
    const pad = 0.12;
    const planeAspect = W / H;
    let halfX: number;
    let halfY: number;
    if (planeAspect >= aspect) {
      halfX = (W / 2) * (1 + pad);
      halfY = halfX / aspect;
    } else {
      halfY = (H / 2) * (1 + pad);
      halfX = halfY * aspect;
    }
    this.camera.left = -halfX;
    this.camera.right = halfX;
    this.camera.top = halfY;
    this.camera.bottom = -halfY;
    this.camera.updateProjectionMatrix();
  }

  // ---- State -------------------------------------------------------------

  applyState(state: RenderState) {
    const s = state.settings;
    const el = THREE.MathUtils.degToRad(s.lightElevation);
    const az = THREE.MathUtils.degToRad(s.lightAngle);
    // Direction toward the light, in plane/view space (y up, z toward camera).
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el));
    this.paintMat.uniforms.uLightDir.value.copy(dir);
    this.paintMat.uniforms.uBumpStrength.value = s.bumpStrength;
    this.paintMat.uniforms.uSpecularStrength.value = s.specularStrength;
    this.paintMat.uniforms.uShininess.value = s.shininess;
    this.paintMat.uniforms.uAmbient.value = s.ambient;

    if (state.mode === 'casual') {
      this.bgMat.map = this.whiteTex;
      this.bgMat.opacity = 1;
    } else {
      this.bgMat.map = this.engine.bgTex;
      this.bgMat.opacity = state.bgOpacity;
    }
    this.bgMat.needsUpdate = true;
    this.requestRender();
  }

  setBgOpacity(opacity: number) {
    this.bgMat.opacity = opacity;
    this.bgMat.transparent = true;
    this.requestRender();
  }

  // ---- Picking ----------------------------------------------------------

  /** Convert a pointer (client coords) to painting-canvas pixel coords. */
  pointerToCanvas(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.paintMesh, false);
    if (hits.length === 0) return null;
    const p = hits[0].point;
    const W = this.engine.engineWidth;
    const H = this.engine.engineHeight;
    return { x: p.x + W / 2, y: H / 2 - p.y };
  }

  /** The painting plane's bounding rect in screen (CSS) pixels, for cursor UI. */
  getPlaneScreenRect(): PlaneScreenRect {
    const W = this.engine.engineWidth;
    const H = this.engine.engineHeight;
    const a = new THREE.Vector3(-W / 2, -H / 2, 0);
    const b = new THREE.Vector3(W / 2, H / 2, 0);
    a.project(this.camera);
    b.project(this.camera);
    const rect = this.domElement.getBoundingClientRect();
    const left = (a.x * 0.5 + 0.5) * rect.width;
    const top = (a.y * 0.5 + 0.5) * rect.height;
    const right = (b.x * 0.5 + 0.5) * rect.width;
    const bottom = (b.y * 0.5 + 0.5) * rect.height;
    return { left, top, width: right - left, height: bottom - top };
  }

  // ---- Rendering loop (on-demand) ---------------------------------------

  requestRender() {
    this.dirty = true;
    if (this.pending) return;
    this.pending = true;
    this.rafId = requestAnimationFrame(() => {
      this.pending = false;
      if (this.dirty) {
        this.dirty = false;
        this.doRender();
      }
    });
  }

  private doRender() {
    this.paintMat.uniforms.uCameraDir.value.copy(this.camera.position).normalize();
    this.paintMat.uniforms.uHeightTexel.value.set(1 / this.engine.engineWidth, 1 / this.engine.engineHeight);
    this.renderer.render(this.scene, this.camera);
  }

  // ---- Export ------------------------------------------------------------

  /** Render the current visible layers to a flattened PNG data URL. */
  exportPNG(): string {
    const W = this.engine.engineWidth;
    const H = this.engine.engineHeight;

    // Temporarily frame the camera exactly on the plane for a 1:1 export.
    const saved = {
      left: this.camera.left,
      right: this.camera.right,
      top: this.camera.top,
      bottom: this.camera.bottom,
    };
    this.camera.left = -W / 2;
    this.camera.right = W / 2;
    this.camera.top = H / 2;
    this.camera.bottom = -H / 2;
    this.camera.updateProjectionMatrix();

    const target = new THREE.WebGLRenderTarget(W, H, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
    });

    this.renderer.setRenderTarget(target);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.doRender();

    const buf = new Uint8Array(W * H * 4);
    this.renderer.readRenderTargetPixels(target, 0, 0, W, H, buf);
    this.renderer.setRenderTarget(null);

    // Restore camera.
    this.camera.left = saved.left;
    this.camera.right = saved.right;
    this.camera.top = saved.top;
    this.camera.bottom = saved.bottom;
    this.camera.updateProjectionMatrix();
    target.dispose();

    // readRenderTargetPixels returns bottom-up rows; flip for a normal image.
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const cx = canvas.getContext('2d')!;
    const img = cx.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const sy = H - 1 - y;
      for (let x = 0; x < W; x++) {
        const si = (sy * W + x) * 4;
        const di = (y * W + x) * 4;
        img.data[di] = buf[si];
        img.data[di + 1] = buf[si + 1];
        img.data[di + 2] = buf[si + 2];
        img.data[di + 3] = buf[si + 3];
      }
    }
    cx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
  }

  // ---- Lifecycle ---------------------------------------------------------

  dispose() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.paintMesh.geometry.dispose();
    this.bgMesh.geometry.dispose();
    this.paintMat.dispose();
    this.bgMat.dispose();
    this.whiteTex.dispose();
    this.engine.colorTex.dispose();
    this.engine.heightTex.dispose();
    this.engine.bgTex.dispose();
    this.renderer.dispose();
    if (this.domElement.parentElement) {
      this.domElement.parentElement.removeChild(this.domElement);
    }
  }
}

function makeWhiteTexture(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, w, h);
  return c;
}
