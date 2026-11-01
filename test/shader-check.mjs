// Validates the impasto shaders as GLSL ES 1.00 (Three.js ShaderMaterial).
import { createGlslang } from 'glslang-wasm';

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

const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uColorTex;
uniform sampler2D uHeightTex;
uniform vec2  uHeightTexel;
uniform vec3  uLightDir;
uniform vec3  uCameraDir;
uniform float uBumpStrength;
uniform float uSpecularStrength;
uniform float uShininess;
uniform float uAmbient;
void main() {
  vec4 color = texture2D(uColorTex, vUv);
  float h = texture2D(uHeightTex, vUv).r;
  float hx = texture2D(uHeightTex, vUv + vec2(uHeightTexel.x, 0.0)).r
           - texture2D(uHeightTex, vUv - vec2(uHeightTexel.x, 0.0)).r;
  float hy = texture2D(uHeightTex, vUv + vec2(0.0, uHeightTexel.y)).r
           - texture2D(uHeightTex, vUv - vec2(0.0, uHeightTexel.y)).r;
  vec3 N = normalize(vec3(-hx * uBumpStrength, -hy * uBumpStrength, 1.0));
  vec3 L = normalize(uLightDir);
  float diff = max(dot(N, L), 0.0);
  vec3 base = color.rgb;
  vec3 lit = base * (uAmbient + (1.0 - uAmbient) * diff);
  lit *= (0.55 + 0.45 * h);
  vec3 V = normalize(uCameraDir);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), uShininess) * uSpecularStrength;
  lit += vec3(spec) * color.a;
  gl_FragColor = vec4(lit, color.a);
}
`;

const glslang = await createGlslang();

async function check(name, source, stage) {
  const { diagnostics } = await glslang.check(source, {
    stage,
    name,
    defaultVersion: 100,
  });
  const errors = diagnostics.filter((d) => d.severity === 'error' || d.severity === 'fatal');
  const warnings = diagnostics.filter((d) => d.severity === 'warning');
  console.log(`\n=== ${name} (${stage}) ===`);
  console.log(`errors: ${errors.length}, warnings: ${warnings.length}`);
  for (const e of errors) console.log('  ERROR:', e.message);
  for (const w of warnings.slice(0, 5)) console.log('  warn:', w.message);
  return errors.length === 0;
}

const okV = await check('impasto.vert', VERTEX, 'vertex');
const okF = await check('impasto.frag', FRAGMENT, 'fragment');

console.log(`\nRESULT: vertex=${okV ? 'OK' : 'FAIL'}, fragment=${okF ? 'OK' : 'FAIL'}`);
process.exit(okV && okF ? 0 : 1);
