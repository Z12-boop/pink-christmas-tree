/**
 * GLSL for the particle systems and the painted night sky.
 * Everything is additive, unlit and depth-sorted in the painterly way.
 */

export const NEBULA_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const NEBULA_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec2 uResolution;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 p = (uv - vec2(0.5)) * vec2(aspect, 1.0);

    vec3 top = vec3(0.00046, 0.00072, 0.0032);
    vec3 bottom = vec3(0.0018, 0.00034, 0.00155);
    vec3 col = mix(bottom, top, smoothstep(0.0, 1.0, uv.y));

    // A rose nebula breathing behind the tree.
    float aurora = exp(-length(p - vec2(0.10, 0.055)) * 2.15);
    float aurora2 = exp(-length(p - vec2(-0.33, -0.19)) * 3.4);
    float violet = exp(-length(p - vec2(0.39, 0.20)) * 3.1);
    float floorGlow = exp(-max(0.0, -p.y - 0.18) * 4.2);

    col += vec3(0.022, 0.0024, 0.0105) * aurora * (0.84 + 0.12 * sin(uTime * 0.16));
    col += vec3(0.0075, 0.0026, 0.017) * violet * 0.72;
    col += vec3(0.016, 0.0019, 0.0082) * aurora2 * 0.48;
    col += vec3(0.012, 0.0014, 0.0056) * floorGlow * 0.44;

    // Faint cloudy band. Cheap value-noise taps are enough at this contrast.
    vec2 q = p * 3.2 + vec2(uTime * 0.008, 0.0);
    float n = hash(floor(q)) * 0.5 + hash(floor(q * 2.0)) * 0.3 + hash(floor(q * 4.0)) * 0.2;
    col += vec3(0.0052, 0.0012, 0.0054) * smoothstep(0.34, 0.92, n) * smoothstep(0.95, 0.05, abs(p.y + 0.15));

    // Vignette keeps the precious centre luminous.
    float vig = smoothstep(1.18, 0.25, length(p * vec2(0.86, 1.0)));
    col *= 0.46 + 0.54 * vig;

    // Very fine dithering prevents banding on OLED screens.
    col += (hash(gl_FragCoord.xy) - 0.5) * 0.0015;
    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  }
`;

export const STAR_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;

    float halo = exp(-d * d * 10.0);
    float core = exp(-d * d * 62.0);
    float rays = max(0.0, 1.0 - abs(p.x) * 31.0) * max(0.0, 1.0 - abs(p.y) * 2.15)
               + max(0.0, 1.0 - abs(p.y) * 31.0) * max(0.0, 1.0 - abs(p.x) * 2.15);
    rays *= smoothstep(0.5, 0.035, d) * vSparkle;

    vec3 color = vColor * (0.88 + core * 1.6 + rays * 0.55);
    float alpha = (halo * 0.54 + core * 0.92 + rays * 0.68) * vAlpha;
    gl_FragColor = vec4(color, alpha);
  }
`;

export const STAR_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform vec2 uParallax;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSparkle;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    vec3 p = position;
    p.xy += uParallax * (0.22 + max(0.0, -position.z) * 0.018);
    p.x += sin(uTime * 0.045 + aPhase) * 0.11;
    p.y += cos(uTime * 0.036 + aPhase * 1.7) * 0.08;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.52 + 0.48 * sin(uTime * aSpeed + aPhase);
    gl_PointSize = aSize * uPixelRatio * (0.62 + twinkle * 0.58);
    vColor = aColor;
    vAlpha = uOpacity * (0.28 + twinkle * 0.72);
    vSparkle = aSparkle * smoothstep(0.35, 0.9, twinkle);
  }
`;

export const TREE_VERTEX = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform float uSizeScale;
  uniform float uShimmer;
  uniform float uBaseY;
  uniform float uHeight;
  uniform float uGiftY;
  attribute float aDelay;
  attribute float aSize;
  attribute float aPhase;
  attribute float aTwinkle;
  attribute float aSwirl;
  attribute float aSparkle;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    float delay = aDelay * 0.84;
    float local = clamp((uProgress - delay) / 0.17, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - local, 3.0);

    float h = clamp((position.y - uBaseY) / uHeight, 0.0, 1.0);
    float angle = atan(position.z, position.x);
    float targetRadius = length(position.xz);
    float swirlAngle = angle + (1.0 - e) * (6.28318 * 2.35 + aSwirl * 1.7) + h * 0.42;

    float radius = mix(0.035, targetRadius, e) * (1.0 + sin(e * 3.14159) * 0.085);
    float y = mix(uGiftY + 0.22, position.y, e) + sin(e * 3.14159) * (0.20 + aSwirl * 0.12);
    float transit = sin(e * 3.14159);

    vec3 p = vec3(cos(swirlAngle) * radius, y, sin(swirlAngle) * radius);
    p.x += sin(uTime * 0.55 + aPhase * 6.0) * 0.014 * (0.45 + transit);
    p.z += cos(uTime * 0.48 + aPhase * 5.0) * 0.014 * (0.45 + transit);
    p.y += sin(uTime * 0.80 + aPhase * 7.0) * 0.012;
    p.x += sin(uTime * 0.24 + aPhase * 3.0) * 0.007 * e;
    p.y += cos(uTime * 0.30 + aPhase * 2.0) * 0.006 * e;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.55 + 0.45 * sin(uTime * (1.15 + aTwinkle * 1.9) + aPhase);
    float birth = smoothstep(0.0, 0.11, local);
    gl_PointSize = aSize * uPixelRatio * uSizeScale * (20.0 / max(1.0, -mvPosition.z))
                 * (0.72 + twinkle * 0.38) * (1.0 + uShimmer * 0.55) * birth;

    vColor = aColor * (0.78 + twinkle * 0.22);
    vAlpha = uOpacity * birth * (0.075 + twinkle * 0.20);
    vSparkle = aSparkle * (0.42 + twinkle * 0.48);
  }
`;

export const TREE_FRAGMENT = STAR_FRAGMENT;

export const HEART_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform float uSizeScale;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSparkle;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    vec3 p = position;
    float pulse = 1.0 + sin(uTime * 2.15) * 0.028;
    p.xz *= pulse;
    p.y += sin(uTime * 1.15 + aPhase) * 0.012;
    p.z += cos(uTime * 0.85 + aPhase * 2.0) * 0.015;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.58 + 0.42 * sin(uTime * 2.2 + aPhase);
    gl_PointSize = aSize * uPixelRatio * uSizeScale * (20.0 / max(1.0, -mvPosition.z))
                 * (0.78 + twinkle * 0.34);
    vColor = aColor * (0.9 + twinkle * 0.28);
    vAlpha = uOpacity * (0.13 + twinkle * 0.26);
    vSparkle = aSparkle * (0.6 + twinkle * 0.6);
  }
`;

export const HEART_FRAGMENT = STAR_FRAGMENT;

export const FLOW_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform float uBaseY;
  uniform float uHeight;
  uniform float uBaseRadius;
  attribute float aAngle;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aSparkle;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    float travel = fract(uTime * aSpeed + aPhase);
    float h = 1.0 - travel;
    float radius = uBaseRadius * pow(max(h, 0.001), 1.01)
                 * (1.0 + 0.028 * sin(travel * 36.0 + aAngle * 2.2));
    float angle = aAngle + travel * 7.2;
    vec3 p = vec3(
      cos(angle) * radius,
      mix(uBaseY + uHeight + 0.10, uBaseY - 0.04, travel),
      sin(angle) * radius
    );

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.55 + 0.45 * sin(uTime * 3.6 + aPhase * 30.0);
    gl_PointSize = aSize * uPixelRatio * (16.0 / max(1.0, -mvPosition.z)) * (0.7 + 0.4 * twinkle);
    vColor = aColor;
    vAlpha = uOpacity * smoothstep(0.0, 0.08, travel) * (1.0 - smoothstep(0.74, 1.0, travel))
           * smoothstep(0.58, 1.0, uProgress) * (0.55 + twinkle * 0.45);
    vSparkle = aSparkle * twinkle;
  }
`;

export const FLOW_FRAGMENT = STAR_FRAGMENT;

export const MOTE_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aDrift;
  attribute float aSparkle;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.13 * aSpeed + aPhase) * aDrift;
    p.y += cos(uTime * 0.10 * aSpeed + aPhase * 1.6) * aDrift * 0.75;
    p.z += sin(uTime * 0.08 * aSpeed + aPhase * 2.2) * aDrift * 0.6;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.45 + 0.55 * sin(uTime * aSpeed * 1.7 + aPhase * 3.0);
    gl_PointSize = aSize * uPixelRatio * (16.0 / max(1.0, -mvPosition.z)) * (0.55 + twinkle * 0.65);
    vColor = aColor;
    vAlpha = uOpacity * (0.10 + twinkle * 0.26);
    vSparkle = aSparkle * twinkle;
  }
`;

export const MOTE_FRAGMENT = STAR_FRAGMENT;

export const RING_VERTEX = /* glsl */ `
  uniform float uProgress;
  uniform float uPixelRatio;
  uniform float uY;
  uniform float uOpacity;
  attribute float aAngle;
  attribute float aSpeed;
  attribute float aPhase;
  attribute float aSize;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    float radius = 0.18 + uProgress * 3.7;
    float angle = aAngle + uProgress * 0.5 * aSpeed;
    vec3 p = vec3(
      cos(angle) * radius,
      uY + sin(aAngle * 4.0 + uProgress * 9.0) * 0.09,
      sin(angle) * radius
    );

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.65 + 0.35 * sin(aPhase * 12.0 + uProgress * 20.0);
    gl_PointSize = aSize * uPixelRatio * (23.0 / max(1.0, -mvPosition.z))
                 * (1.0 + uProgress * 0.85) * (0.6 + 0.4 * twinkle);
    vColor = aColor * 1.12;
    vAlpha = uOpacity * pow(max(0.0, 1.0 - uProgress), 0.72) * (0.62 + twinkle * 0.38);
    vSparkle = 1.0 * (1.0 - uProgress);
  }
`;

export const RING_FRAGMENT = STAR_FRAGMENT;

export const TRAIL_VERTEX = /* glsl */ `
  uniform float uPixelRatio;
  attribute float aAlpha;
  attribute float aSize;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio * (26.0 / max(1.0, -mvPosition.z)) * (0.6 + aAlpha);
    vColor = aColor;
    vAlpha = aAlpha;
    vSparkle = aAlpha;
  }
`;

export const TRAIL_FRAGMENT = STAR_FRAGMENT;
