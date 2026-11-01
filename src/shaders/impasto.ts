/**
 * Impasto brush shader.
 *
 * The painting layer is a flat plane whose fragment shader fakes 3D paint
 * relief by deriving a surface normal from a height field (stored in a
 * separate texture). A raking directional light turns height ridges into
 * bright highlights and grooves into dark shadows, and a Blinn-Phong
 * specular term adds the wet-oil sheen.
 */

export const ImpastoVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const ImpastoFragmentShader = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uColorTex;
  uniform sampler2D uHeightTex;
  uniform vec2  uHeightTexel;   // 1 / heightTextureSize
  uniform vec3  uLightDir;      // direction TOWARD the light (world/view space)
  uniform vec3  uCameraDir;     // direction from surface toward camera
  uniform float uBumpStrength;
  uniform float uSpecularStrength;
  uniform float uShininess;
  uniform float uAmbient;

  void main() {
    vec4 color = texture2D(uColorTex, vUv);
    float h = texture2D(uHeightTex, vUv).r;

    // Finite-difference height gradient -> surface normal.
    float hx = texture2D(uHeightTex, vUv + vec2(uHeightTexel.x, 0.0)).r
             - texture2D(uHeightTex, vUv - vec2(uHeightTexel.x, 0.0)).r;
    float hy = texture2D(uHeightTex, vUv + vec2(0.0, uHeightTexel.y)).r
             - texture2D(uHeightTex, vUv - vec2(0.0, uHeightTexel.y)).r;

    vec3 N = normalize(vec3(-hx * uBumpStrength, -hy * uBumpStrength, 1.0));

    vec3 L = normalize(uLightDir);
    float diff = max(dot(N, L), 0.0);

    vec3 base = color.rgb;
    // Raking light + ambient. Thin paint (low height) is darkened for depth.
    vec3 lit = base * (uAmbient + (1.0 - uAmbient) * diff);
    lit *= (0.55 + 0.45 * h);

    // Wet-oil specular sheen (Blinn-Phong).
    vec3 V = normalize(uCameraDir);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), uShininess) * uSpecularStrength;
    lit += vec3(spec) * color.a;

    gl_FragColor = vec4(lit, color.a);
  }
`;
