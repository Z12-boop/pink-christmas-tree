import * as THREE from 'three';

export const TAU = Math.PI * 2;

export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
export const easeOutBack = (t, overshoot = 1.70158) => {
  const c = overshoot + 1;
  return 1 + c * Math.pow(t - 1, 3) + overshoot * Math.pow(t - 1, 2);
};

export function rand(min = 0, max = 1) {
  return min + Math.random() * (max - min);
}

export function gaussian(mean = 0, spread = 1) {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v) * spread;
}

export function makeGlowTexture(size = 128, stops = null) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  const colorStops = stops ?? [
    [0, 'rgba(255,255,255,1)'],
    [0.08, 'rgba(255,238,246,0.98)'],
    [0.22, 'rgba(255,173,212,0.68)'],
    [0.48, 'rgba(255,104,169,0.18)'],
    [1, 'rgba(255,80,150,0)'],
  ];
  for (const [offset, color] of colorStops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export function makeSpriteTexture(size = 128) {
  const canvas = makeGlowTexture(size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeStarTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.1, 'rgba(255,245,251,0.95)');
  glow.addColorStop(0.28, 'rgba(255,155,205,0.42)');
  glow.addColorStop(0.62, 'rgba(255,95,160,0.08)');
  glow.addColorStop(1, 'rgba(255,80,150,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  const ray = (angle, length, thickness) => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, -length);
    ctx.lineTo(thickness, 0);
    ctx.lineTo(0, length);
    ctx.lineTo(-thickness, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  ray(0, c * 0.94, c * 0.018);
  ray(Math.PI / 2, c * 0.94, c * 0.018);
  ray(Math.PI / 4, c * 0.35, c * 0.011);
  ray(-Math.PI / 4, c * 0.35, c * 0.011);

  return canvas;
}

export function debounce(fn, wait = 120) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
