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
  uniform vec2 uTexelSize;
  uniform float uHeightStrength;
  uniform float uShininess;
  uniform float uSpecStrength;
  uniform float uLayerOpacity;
  uniform vec3 uLightDir;
  uniform vec3 uLightColor;

  varying vec2 vUv;

  void main() {
    vec4 paint = texture2D(uColorTex, vUv);
    if (paint.a < 0.008) discard;

    float hL = texture2D(uHeightTex, vUv - vec2(uTexelSize.x, 0.0)).r;
    float hR = texture2D(uHeightTex, vUv + vec2(uTexelSize.x, 0.0)).r;
    float hD = texture2D(uHeightTex, vUv - vec2(0.0, uTexelSize.y)).r;
    float hU = texture2D(uHeightTex, vUv + vec2(0.0, uTexelSize.y)).r;
    float hC = texture2D(uHeightTex, vUv).r;

    vec3 normal = normalize(vec3(
      -(hR - hL) * uHeightStrength,
      -(hU - hD) * uHeightStrength,
      1.0
    ));
    vec3 lightDir = normalize(uLightDir);
    vec3 viewDir = vec3(0.0, 0.0, 1.0);
    vec3 halfDir = normalize(lightDir + viewDir);

    float diffuse = max(dot(normal, lightDir), 0.0);
    float specular = pow(max(dot(normal, halfDir), 0.0), uShininess);
    float ridge = clamp((hC - (hL + hR + hD + hU) * 0.25) * 1.8, -0.18, 0.22);
    float illumination = 0.7 + diffuse * 0.38 + ridge;

    vec3 lit = paint.rgb * illumination + uLightColor * specular * uSpecStrength;
    gl_FragColor = vec4(lit, paint.a * uLayerOpacity);

    #include <colorspace_fragment>
  }
`;
