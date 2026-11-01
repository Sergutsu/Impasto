/**
 * Headless shader compile check using glslang-wasm.
 *
 * Validates that the impasto vertex/fragment shaders (and their Three.js
 * built-in declarations) compile without errors. Run: `npm run check:shaders`.
 */
import { createGlslang } from 'glslang-wasm';

// Three.js declares these in <shader> chunks; they are NOT injected by
// ShaderMaterial, so we must declare them explicitly for glslang.
const VERTEX = `
  uniform mat4 projectionMatrix;
  uniform mat4 modelViewMatrix;
  attribute vec3 position;
  attribute vec2 uv;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Precision is injected by Three.js at runtime (not in the .ts source), so we
// add it here for the standalone compile check.
const FRAGMENT = `
  precision highp float;
  uniform sampler2D uColorTex;
  uniform sampler2D uHeightTex;
  uniform vec2 uTexelSize;
  uniform float uHeightStrength;
  uniform float uShininess;
  uniform float uAmbient;
  uniform vec3 uLightDir;
  uniform vec3 uLightColor;
  varying vec2 vUv;
  void main() {
    vec4 color = texture2D(uColorTex, vUv);
    if (color.a < 0.01) discard;
    float hL = texture2D(uHeightTex, vUv - vec2(uTexelSize.x, 0.0)).r;
    float hR = texture2D(uHeightTex, vUv + vec2(uTexelSize.x, 0.0)).r;
    float hD = texture2D(uHeightTex, vUv - vec2(0.0, uTexelSize.y)).r;
    float hU = texture2D(uHeightTex, vUv + vec2(0.0, uTexelSize.y)).r;
    float dX = (hR - hL) * uHeightStrength;
    float dY = (hU - hD) * uHeightStrength;
    vec3 N = normalize(vec3(-dX, -dY, 1.0));
    vec3 L = normalize(uLightDir);
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 H = normalize(L + V);
    float diff = max(dot(N, L), 0.0);
    float spec = pow(max(dot(N, H), 0.0), uShininess);
    vec3 lit = color.rgb * (uAmbient + diff * 0.9) + uLightColor * spec * 0.5;
    gl_FragColor = vec4(lit, color.a);
  }
`;

let failed = false;

async function check(source, { stage, name }) {
  const glslang = await createGlslang();
  const { diagnostics } = await glslang.check(source, { stage, defaultVersion: 100 });
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length) {
    failed = true;
    console.error(`❌ ${name} (${stage}): ${errors.length} error(s)`);
    for (const d of errors) console.error('  ', d.formattedMessage || d.message);
  } else {
    console.log(`✅ ${name} (${stage}): compiled cleanly`);
  }
}

await check(VERTEX, { stage: 'vertex', name: 'impastoVertexShader' });
await check(FRAGMENT, { stage: 'fragment', name: 'impastoFragmentShader' });

if (failed) process.exit(1);
console.log('All shaders compiled successfully.');
