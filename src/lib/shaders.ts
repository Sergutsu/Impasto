export const impastoVertexShader = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * A relightable 2.5D paint surface. Color and height are deposited separately;
 * this shader derives central-difference or Sobel normals and adds cavity,
 * canvas-tooth, and selectable Blinn/GGX specular lighting at display time.
 */
export const impastoFragmentShader = /* glsl */ `
  uniform sampler2D uColorTex;
  uniform sampler2D uHeightTex;
  uniform vec2 uTexelSize;
  uniform float uHeightStrength;
  uniform float uShininess;
  uniform float uSpecStrength;
  uniform float uLayerOpacity;
  uniform float uRoughness;
  uniform float uCavity;
  uniform float uCanvasTooth;
  uniform float uSmoothNormals;
  uniform float uSpecularModel;
  uniform vec3 uLightDir;
  uniform vec3 uLightColor;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float heightAt(vec2 uv) {
    return texture2D(uHeightTex, uv).r;
  }

  void main() {
    vec4 paint = texture2D(uColorTex, vUv);
    if (paint.a < 0.008) discard;

    vec2 t = uTexelSize;
    float hC = heightAt(vUv);
    float hL = heightAt(vUv - vec2(t.x, 0.0));
    float hR = heightAt(vUv + vec2(t.x, 0.0));
    float hD = heightAt(vUv - vec2(0.0, t.y));
    float hU = heightAt(vUv + vec2(0.0, t.y));

    // Central differences are crisp; the 3x3 Sobel operator is softer and
    // less sensitive to a single noisy height texel.
    vec2 central = vec2(hR - hL, hU - hD) * 0.5;
    float hTL = heightAt(vUv + vec2(-t.x, t.y));
    float hTR = heightAt(vUv + vec2(t.x, t.y));
    float hBL = heightAt(vUv + vec2(-t.x, -t.y));
    float hBR = heightAt(vUv + vec2(t.x, -t.y));
    float sobelX = (hTR + 2.0 * hR + hBR) - (hTL + 2.0 * hL + hBL);
    float sobelY = (hTL + 2.0 * hU + hTR) - (hBL + 2.0 * hD + hBR);
    vec2 sobel = vec2(sobelX, sobelY) * 0.125;
    vec2 gradient = mix(central, sobel, clamp(uSmoothNormals, 0.0, 1.0));

    // A low-amplitude woven micro-normal makes the canvas tooth visible in
    // raking light without pretending to be a displacement mesh.
    vec2 pixel = vUv / t;
    float weaveX = sin(pixel.x * 0.73) + 0.35 * sin(pixel.y * 0.29);
    float weaveY = sin(pixel.y * 0.81) + 0.35 * sin(pixel.x * 0.31);
    gradient += vec2(weaveX, weaveY) * (0.0025 * uCanvasTooth);

    vec3 normal = normalize(vec3(-gradient * uHeightStrength, 1.0));
    vec3 lightDir = normalize(uLightDir);
    vec3 viewDir = vec3(0.0, 0.0, 1.0);
    vec3 halfDir = normalize(lightDir + viewDir);
    float diffuse = max(dot(normal, lightDir), 0.0);
    float ridge = clamp((hC - (hL + hR + hD + hU) * 0.25) * 1.8, -0.18, 0.22);

    float toothNoise = hash21(floor(pixel * 0.5)) - 0.5;
    float weaveLight = 1.0 + toothNoise * uCanvasTooth * 0.12;
    float cavityShade = 1.0 - clamp(-ridge * 2.2, 0.0, 0.32) * uCavity;
    float edgeLight = max(ridge, 0.0) * uCavity * 0.12;
    vec3 base = paint.rgb * (0.70 + diffuse * 0.38) * weaveLight * cavityShade;
    base += uLightColor * edgeLight;

    float nDotH = max(dot(normal, halfDir), 0.0);
    float blinn = pow(nDotH, max(1.0, uShininess));
    float alpha = max(0.002, uRoughness * uRoughness);
    float alpha2 = alpha * alpha;
    float denominator = nDotH * nDotH * (alpha2 - 1.0) + 1.0;
    float ggx = alpha2 / max(0.0001, 3.14159265 * denominator * denominator);
    float specular = mix(blinn, ggx * 0.12, clamp(uSpecularModel, 0.0, 1.0));
    float specularMask = 0.35 + 0.65 * diffuse;
    vec3 lit = base + uLightColor * specular * uSpecStrength * specularMask;

    gl_FragColor = vec4(lit, paint.a * uLayerOpacity);

    #include <colorspace_fragment>
  }
`;
