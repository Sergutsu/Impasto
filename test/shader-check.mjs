/**
 * Headless compile check for the actual shader source used by the app.
 * Three.js injects a few built-in declarations at runtime; the standalone
 * check supplies those and expands the output color-space chunk as a no-op.
 */
import { readFileSync } from 'node:fs';
import { createGlslang } from 'glslang-wasm';

const shaderFile = readFileSync(new URL('../src/lib/shaders.ts', import.meta.url), 'utf8');

function extractShader(name) {
  const declarationIndex = shaderFile.indexOf(`export const ${name}`);
  const start = shaderFile.indexOf('`', declarationIndex);
  const end = shaderFile.indexOf('`;', start);
  if (declarationIndex < 0 || start < 0 || end < 0) {
    throw new Error(`Could not read ${name} from src/lib/shaders.ts`);
  }
  return shaderFile.slice(start + 1, end);
}

const vertexSource = `
  uniform mat4 projectionMatrix;
  uniform mat4 modelViewMatrix;
  attribute vec3 position;
  attribute vec2 uv;
  ${extractShader('impastoVertexShader')}
`;

const fragmentSource = `
  precision highp float;
  vec4 linearToOutputTexel(vec4 value) { return value; }
  ${extractShader('impastoFragmentShader').replace(
    '#include <colorspace_fragment>',
    'gl_FragColor = linearToOutputTexel(gl_FragColor);',
  )}
`;

const glslang = await createGlslang();
let failed = false;

async function check(source, { stage, name }) {
  const { diagnostics } = await glslang.check(source, { stage, defaultVersion: 100 });
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length) {
    failed = true;
    console.error(`❌ ${name} (${stage}): ${errors.length} error(s)`);
    for (const diagnostic of errors) {
      console.error('  ', diagnostic.formattedMessage || diagnostic.message);
    }
  } else {
    console.log(`✅ ${name} (${stage}): compiled cleanly`);
  }
}

await check(vertexSource, { stage: 'vertex', name: 'impastoVertexShader' });
await check(fragmentSource, { stage: 'fragment', name: 'impastoFragmentShader' });

if (failed) process.exit(1);
console.log('All application shaders compiled successfully.');
