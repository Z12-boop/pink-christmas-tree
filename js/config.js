/**
 * Central art direction + adaptive quality settings.
 * Tweak this file first when changing the look of the scene.
 */

const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
const shortestSide = Math.min(window.innerWidth, window.innerHeight);
const isCompact = window.innerWidth < 760 || (isCoarse && shortestSide < 900);
const cores = navigator.hardwareConcurrency || 8;
const isLowPower = isCompact && cores <= 4;

export const DEVICE = {
  isCompact,
  isCoarse,
  isLowPower,
  dprCap: isLowPower ? 1.25 : isCompact ? 1.55 : 1.9,
  treeParticles: isLowPower ? 22000 : isCompact ? 29000 : 44000,
  starParticles: isLowPower ? 700 : isCompact ? 1050 : 1800,
  motes: isLowPower ? 55 : isCompact ? 80 : 140,
  flowParticles: isLowPower ? 100 : isCompact ? 140 : 220,
  heartParticles: isLowPower ? 900 : isCompact ? 1200 : 1800,
  trailParticles: isLowPower ? 56 : 84,
  bloomStrength: isCompact ? 0.26 : 0.38,
  bloomRadius: isCompact ? 0.4 : 0.48,
  bloomThreshold: 0.34,
};

export const TREE = {
  baseY: -2.3,
  height: 4.75,
  baseRadius: 1.82,
  tiers: 10,
  arms: 4,
  turns: 5.8,
  giftY: -2.52,
  get topY() {
    return this.baseY + this.height;
  },
};

/** A restrained rose / champagne / lilac palette. */
export const PALETTE = [
  { hex: 0xff79b5, weight: 31 },
  { hex: 0xff4f98, weight: 13 },
  { hex: 0xffb3d3, weight: 20 },
  { hex: 0xffd9e8, weight: 12 },
  { hex: 0xd9b7ff, weight: 9 },
  { hex: 0xffc6a8, weight: 6 },
  { hex: 0xfff4fb, weight: 9 },
];

export const STAR_PALETTE = [
  { hex: 0xffffff, weight: 36 },
  { hex: 0xffd8ea, weight: 25 },
  { hex: 0xffa8cc, weight: 18 },
  { hex: 0xd7c0ff, weight: 12 },
  { hex: 0xffc6a2, weight: 9 },
];

export function pickWeighted(list) {
  const total = list.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of list) {
    r -= item.weight;
    if (r <= 0) return item.hex;
  }
  return list[list.length - 1].hex;
}

/**
 * Camera and composition per aspect ratio. The desktop tree sits left of
 * centre to leave a quiet column for the lettering; portrait stacks the two.
 */
export function getLayout(width = window.innerWidth, height = window.innerHeight) {
  const aspect = width / Math.max(1, height);
  if (aspect >= 1.08) {
    const shortLandscape = height < 620;
    return {
      aspect,
      fov: 40,
      cameraZ: shortLandscape ? 12.1 : 11,
      cameraY: shortLandscape ? 0.02 : 0.08,
      treeX: shortLandscape ? -1.78 : -1.36,
      treeY: shortLandscape ? -0.28 : -0.35,
      treeScale: shortLandscape ? 0.95 : 1.06,
    };
  }

  if (aspect >= 0.72) {
    return {
      aspect,
      fov: 40,
      cameraZ: 12.8,
      cameraY: 0.12,
      treeX: 0,
      treeY: 1.35,
      treeScale: 0.76,
    };
  }

  const shortPhone = height < 720;
  return {
    aspect,
    fov: 40,
    cameraZ: aspect < 0.58 ? 13.5 : 13.2,
    cameraY: 0.16,
    treeX: 0,
    treeY: aspect < 0.58 ? (shortPhone ? 1.95 : 1.88) : 1.65,
    treeScale: aspect < 0.58 ? (shortPhone ? 0.62 : 0.68) : 0.72,
  };
}
