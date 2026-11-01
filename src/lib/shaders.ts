/**
 * Impasto brush shaders.
 *
 * The painting layer is a flat plane whose fragment shader fakes 3D paint
 * relief by deriving a surface normal from a height field (stored in a
 * separate texture). A warm directional "raking light" turns height ridges
 * into bright highlights and grooves into dark shadows, and a Blinn-Phong
 * specular term adds the wet-oil sheen.
 */

export const impastoVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const impastoFragmentShader = /* glsl */ `
  uniform sampler2D uColorTex;
  uniform sampler2D uHeightTex;
  uniform vec2  uTexelSize;
  uniform float uHeightStrength;
  uniform float uShininess;
  uniform float uAmbient;
  uniform vec3  uLightDir;
  uniform vec3  uLightColor;

  varying vec2 vUv;

  void main() {
    vec4 color = texture2D(uColorTex, vUv);
    if (color.a < 0.01) discard;

    // Finite-difference height gradient -> surface normal.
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

    // Raking diffuse light + ambient, plus a warm specular sheen.
    vec3 lit = color.rgb * (uAmbient + diff * 0.9) + uLightColor * spec * 0.5;

    gl_FragColor = vec4(lit, color.a);
  }
`;
