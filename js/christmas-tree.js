import * as THREE from 'three';
import { DEVICE, PALETTE, TREE, pickWeighted } from './config.js';
import {
  TREE_VERTEX,
  TREE_FRAGMENT,
  HEART_VERTEX,
  HEART_FRAGMENT,
  FLOW_VERTEX,
  FLOW_FRAGMENT,
  MOTE_VERTEX,
  MOTE_FRAGMENT,
  RING_VERTEX,
  RING_FRAGMENT,
  TRAIL_VERTEX,
  TRAIL_FRAGMENT,
} from './shaders.js';
import { TAU, clamp, easeOutBack, gaussian, lerp, makeGlowTexture, makeStarTexture, rand } from './utils.js';

const TREE_PALETTE = PALETTE;
const HEART_PALETTE = [
  { hex: 0xfff4fa, weight: 24 },
  { hex: 0xffc0dc, weight: 24 },
  { hex: 0xff70b2, weight: 34 },
  { hex: 0xff9aca, weight: 18 },
];
const MOTE_PALETTE = [
  { hex: 0xfff7fc, weight: 28 },
  { hex: 0xffb7d6, weight: 27 },
  { hex: 0xff7db8, weight: 22 },
  { hex: 0xd7bcff, weight: 15 },
  { hex: 0xffd1b5, weight: 8 },
];
const WHITE = new THREE.Color(0xfff4fb);

function colorFor(list, brightness = 1) {
  const color = new THREE.Color(pickWeighted(list));
  color.multiplyScalar(brightness);
  return color;
}

/**
 * A tree made of ~44k GPU particles, plus the heart, gift, falling starlight
 * and the expanding click ring. The choreography is driven by uniforms.
 */
export class ChristmasTree {
  constructor(scene) {
    this.scene = scene;
    this.stage = new THREE.Group();
    this.spin = new THREE.Group();
    this.stage.add(this.spin);
    scene.add(this.stage);

    this.time = 0;
    this.formation = 0;
    this.heartReveal = 0;
    this.giftReveal = 0;
    this.lidOpen = 0;
    this.moteOpacity = 0;
    this.flowOpacity = 0;
    this.seedActive = false;
    this.seedOpacity = 0;
    this.ringActive = false;
    this.ringProgress = 0;
    this.shimmer = 0;
    this.pixelRatio = 1;
    this.pointer = new THREE.Vector2();
    this.trailPoints = [];

    this._buildTree();
    this._buildHeart();
    this._buildGift();
    this._buildMotes();
    this._buildFlow();
    this._buildRing();
    this._buildSeed();
    this._buildAuras();
  }

  _buildTree() {
    const count = DEVICE.treeParticles;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const delays = new Float32Array(count);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const twinkles = new Float32Array(count);
    const swirls = new Float32Array(count);
    const sparkles = new Float32Array(count);

    const { baseY, height, baseRadius, tiers, arms, turns } = TREE;

    for (let i = 0; i < count; i++) {
      const k = i * 3;

      // More particles near the broad lower tiers: area-weighted cone sampling.
      let h = 1 - Math.sqrt(1 - Math.random());
      let tierPos = h * tiers;
      let tier = Math.min(tiers - 1, Math.floor(tierPos));
      let local = tierPos - tier;

      // A brighter garland gathers at the base of each tier, making the
      // overlapping boughs legible even in a cloud of tiny particles.
      const garland = Math.random() < 0.115;
      if (garland) {
        h = Math.min(0.998, (tier + rand(0.025, 0.115)) / tiers);
        tierPos = h * tiers;
        tier = Math.min(tiers - 1, Math.floor(tierPos));
        local = tierPos - tier;
      }

      // Each tier tapers, then the next tier steps back out: a layered,
      // branch-like silhouette instead of a plain smooth cone.
      let envelope = baseRadius * Math.pow(1 - h, 1.02) * (1 - 0.34 * local);
      envelope *= 1 + 0.05 * Math.sin(tier * 1.93 + local * Math.PI * 1.2);

      const arm = Math.floor(Math.random() * arms);
      let angle =
        h * TAU * turns +
        arm * (TAU / arms) +
        gaussian(0, 0.072) +
        local * 0.24 +
        0.08 * Math.sin(tier * 2.4);
      // A little random dust keeps the four arms from looking mechanical.
      if (Math.random() < 0.19) angle += rand(-1.4, 1.4);

      const surface = Math.random() < 0.78;
      let radial;
      if (garland) {
        radial = rand(0.83, 1.02);
      } else {
        radial = surface
          ? 0.71 + 0.33 * Math.pow(Math.random(), 0.42)
          : 0.14 + 0.58 * Math.random();
      }

      // Loose needles and escaped sparks make the edge feel feathered.
      if (!garland && Math.random() < 0.05) radial += rand(0.04, 0.17);
      if (!garland && Math.random() < 0.04) radial *= rand(0.3, 0.68);

      // Bough rims catch the light and make each tier readable.
      const rim = garland || (local > 0.84 && radial > 0.58);
      if (rim && !garland) radial *= 1.035;

      const radius = envelope * radial;
      const y = baseY + h * height + gaussian(0, garland ? 0.028 : 0.05) + (local < 0.07 ? 0.012 : 0);

      const px = Math.cos(angle) * radius;
      const pz = Math.sin(angle) * radius;
      positions[k] = px;
      positions[k + 1] = y;
      positions[k + 2] = pz;

      const edgeBoost = radial > 0.9 ? 1.2 : 0.88;
      const heightBoost = 0.86 + h * 0.24;
      const depthShade = 0.74 + 0.26 * (pz / (baseRadius + 0.001) * 0.5 + 0.5);
      const color = colorFor(
        TREE_PALETTE,
        rand(0.45, 0.98) * edgeBoost * heightBoost * depthShade * (rim ? 1.28 : 1) * (garland ? 1.2 : 1),
      );
      color.lerp(WHITE, 0.05 + h * 0.18 + (garland ? 0.08 : 0));
      colors[k] = color.r;
      colors[k + 1] = color.g;
      colors[k + 2] = color.b;

      // Bottom-to-top formation: the tree gathers just behind the rising light.
      delays[i] = clamp(0.035 + h * 0.63 + Math.random() * 0.175, 0, 0.84);
      const big = Math.random() < 0.065 || (rim && Math.random() < 0.12);
      sizes[i] = big ? rand(2.0, 4.2) : rand(0.58, 1.8) * (garland ? 1.12 : rim ? 1.08 : 1);
      phases[i] = Math.random() * TAU;
      twinkles[i] = Math.random();
      swirls[i] = rand(-1, 1);
      sparkles[i] = big ? rand(0.8, 1.6) : rand(0.02, 0.24) * (garland ? 1.7 : 1);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 1));
    geometry.setAttribute('aSwirl', new THREE.BufferAttribute(swirls, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));
    geometry.computeBoundingSphere();

    this.treeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 1 },
        uSizeScale: { value: 1 },
        uShimmer: { value: 0 },
        uBaseY: { value: TREE.baseY },
        uHeight: { value: TREE.height },
        uGiftY: { value: TREE.giftY },
      },
      vertexShader: TREE_VERTEX,
      fragmentShader: TREE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    this.tree = new THREE.Points(geometry, this.treeMaterial);
    this.tree.frustumCulled = false;
    this.tree.renderOrder = 3;
    this.spin.add(this.tree);
  }

  _buildHeart() {
    const count = DEVICE.heartParticles;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const sparkles = new Float32Array(count);
    const scale = 0.034;

    for (let i = 0; i < count; i++) {
      const k = i * 3;
      const t = Math.random() * TAU;
      const outline = Math.random() < 0.42;
      const edge = outline ? rand(0.96, 1.03) : Math.sqrt(Math.random()) * 0.9;

      let x = 16 * Math.pow(Math.sin(t), 3);
      let y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      x *= scale * edge;
      y *= scale * edge;

      positions[k] = x;
      positions[k + 1] = y;
      positions[k + 2] = gaussian(0, 0.055) * (1 - edge * 0.45);

      const color = colorFor(HEART_PALETTE, rand(0.86, 1.32));
      colors[k] = color.r;
      colors[k + 1] = color.g;
      colors[k + 2] = color.b;

      const big = Math.random() < 0.1;
      sizes[i] = big ? rand(2.3, 4.2) : rand(0.8, 2.05);
      phases[i] = Math.random() * TAU;
      sparkles[i] = big ? rand(0.9, 1.5) : rand(0.12, 0.38);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));

    this.heartMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0 },
        uSizeScale: { value: 1.32 },
      },
      vertexShader: HEART_VERTEX,
      fragmentShader: HEART_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    this.heartGroup = new THREE.Group();
    this.heartGroup.position.y = TREE.topY + 0.46;
    this.heart = new THREE.Points(geometry, this.heartMaterial);
    this.heart.frustumCulled = false;
    this.heart.renderOrder = 5;
    this.heartGroup.add(this.heart);
    this.heartGroup.scale.setScalar(0.001);
    this.spin.add(this.heartGroup);

    const glowTexture = new THREE.CanvasTexture(makeGlowTexture(192));
    glowTexture.colorSpace = THREE.SRGBColorSpace;
    this.heartGlowMaterial = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xff7fbd,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.heartGlow = new THREE.Sprite(this.heartGlowMaterial);
    this.heartGlow.scale.setScalar(2.1);
    this.heartGlow.renderOrder = 4;
    this.spin.add(this.heartGlow);
    this.heartGlow.position.copy(this.heartGroup.position);
  }

  _buildGift() {
    this.giftGroup = new THREE.Group();
    this.giftGroup.position.set(0, TREE.giftY, 0.7);
    this.spin.add(this.giftGroup);

    this.giftBox = new THREE.Group();
    this.giftBox.scale.setScalar(0.76);
    this.giftGroup.add(this.giftBox);

    const bodyGeometry = new THREE.BoxGeometry(1.14, 0.78, 1.14, 3, 3, 3);
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0x2a0919,
      roughness: 0.3,
      metalness: 0.52,
      emissive: 0x63163a,
      emissiveIntensity: 0.58,
    });
    const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
    body.position.y = 0.39;
    this.giftBox.add(body);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeometry),
      new THREE.LineBasicMaterial({
        color: 0xffa7cf,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    edges.position.copy(body.position);
    this.giftBox.add(edges);

    const ribbonMaterial = new THREE.MeshStandardMaterial({
      color: 0xffb7d4,
      roughness: 0.2,
      metalness: 0.62,
      emissive: 0xff3f88,
      emissiveIntensity: 0.38,
    });

    const ribbonA = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.8, 1.17), ribbonMaterial);
    ribbonA.position.y = 0.39;
    const ribbonB = new THREE.Mesh(new THREE.BoxGeometry(1.17, 0.8, 0.155), ribbonMaterial);
    ribbonB.position.y = 0.39;
    this.giftBox.add(ribbonA, ribbonB);

    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.535, 0);
    this.lidGroup = new THREE.Group();
    lidPivot.add(this.lidGroup);
    this.giftBox.add(lidPivot);

    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.11, 1.24),
      new THREE.MeshStandardMaterial({
        color: 0x3a0d23,
        roughness: 0.26,
        metalness: 0.6,
        emissive: 0x711d43,
        emissiveIntensity: 0.5,
      }),
    );
    lid.position.y = 0.055;
    this.lidGroup.add(lid);

    const lidRibbonA = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.025, 1.26), ribbonMaterial);
    lidRibbonA.position.y = 0.115;
    const lidRibbonB = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.025, 0.155), ribbonMaterial);
    lidRibbonB.position.y = 0.115;
    this.lidGroup.add(lidRibbonA, lidRibbonB);

    const bowMaterial = new THREE.MeshStandardMaterial({
      color: 0xffc9de,
      roughness: 0.18,
      metalness: 0.55,
      emissive: 0xff5e9d,
      emissiveIntensity: 0.46,
    });
    const bowGeometry = new THREE.TorusGeometry(0.13, 0.024, 8, 26, Math.PI * 1.68);
    const bowL = new THREE.Mesh(bowGeometry, bowMaterial);
    bowL.position.set(-0.105, 0.31, 0.015);
    bowL.rotation.set(0.24, 0.3, 0.78);
    bowL.scale.set(0.88, 1.15, 1);
    const bowR = new THREE.Mesh(bowGeometry, bowMaterial);
    bowR.position.set(0.105, 0.31, 0.015);
    bowR.rotation.set(0.24, -0.3, -0.78);
    bowR.scale.set(-0.88, 1.15, 1);
    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), bowMaterial);
    bowKnot.position.set(0, 0.31, 0.02);

    const tailGeometry = new THREE.BoxGeometry(0.042, 0.22, 0.012);
    const tailL = new THREE.Mesh(tailGeometry, bowMaterial);
    tailL.position.set(-0.055, 0.15, 0.04);
    tailL.rotation.z = 0.34;
    const tailR = new THREE.Mesh(tailGeometry, bowMaterial);
    tailR.position.set(0.055, 0.15, 0.04);
    tailR.rotation.z = -0.34;
    this.lidGroup.add(bowL, bowR, bowKnot, tailL, tailR);

    const giftLight = new THREE.PointLight(0xff5ea6, 12, 8, 2);
    giftLight.position.set(0.7, 1.3, 1.7);
    this.giftGroup.add(giftLight);
    this.giftLight = giftLight;

    const glowTexture = new THREE.CanvasTexture(makeGlowTexture(192));
    glowTexture.colorSpace = THREE.SRGBColorSpace;
    this.giftGlowMaterial = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xff5ca8,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.giftGlow = new THREE.Sprite(this.giftGlowMaterial);
    this.giftGlow.scale.set(2.1, 1.8, 1);
    this.giftGlow.position.y = 0.36;
    this.giftGlow.renderOrder = 1;
    this.giftGroup.add(this.giftGlow);

    const floorTexture = new THREE.CanvasTexture(makeGlowTexture(256));
    floorTexture.colorSpace = THREE.SRGBColorSpace;
    this.floorGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: floorTexture,
        color: 0xff4f9a,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.floorGlow.rotation.x = -Math.PI / 2;
    this.floorGlow.position.y = TREE.baseY - 0.34;
    this.floorGlow.scale.set(6.2, 3.8, 1);
    this.floorGlow.renderOrder = 0;
    this.spin.add(this.floorGlow);

    this.giftGroup.scale.setScalar(0.001);
  }

  _buildMotes() {
    const count = DEVICE.motes;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const drifts = new Float32Array(count);
    const sparkles = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const k = i * 3;
      const angle = Math.random() * TAU;
      const radius = rand(2.35, 4.65);
      positions[k] = Math.cos(angle) * radius;
      positions[k + 1] = rand(-1.9, 3.55);
      positions[k + 2] = Math.sin(angle) * radius * 0.72;

      const color = colorFor(MOTE_PALETTE, rand(0.72, 1.25));
      colors[k] = color.r;
      colors[k + 1] = color.g;
      colors[k + 2] = color.b;

      const big = Math.random() < 0.16;
      sizes[i] = big ? rand(1.7, 3.2) : rand(0.55, 1.5);
      phases[i] = Math.random() * TAU;
      speeds[i] = rand(0.35, 1.3);
      drifts[i] = rand(0.12, 0.5);
      sparkles[i] = big ? rand(0.7, 1.3) : rand(0.05, 0.3);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('aDrift', new THREE.BufferAttribute(drifts, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));

    this.moteMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0 },
      },
      vertexShader: MOTE_VERTEX,
      fragmentShader: MOTE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });

    this.motes = new THREE.Points(geometry, this.moteMaterial);
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 6;
    this.spin.add(this.motes);
  }

  _buildFlow() {
    const count = DEVICE.flowParticles;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const angles = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    const sparkles = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const k = i * 3;
      angles[i] = Math.random() * TAU;
      phases[i] = Math.random();
      speeds[i] = rand(0.018, 0.05);
      sizes[i] = rand(0.55, 1.9);
      sparkles[i] = rand(0.2, 0.9);

      const color = colorFor(
        [
          { hex: 0xfff4fb, weight: 38 },
          { hex: 0xffc2dd, weight: 30 },
          { hex: 0xff7db8, weight: 22 },
          { hex: 0xdcc4ff, weight: 10 },
        ],
        rand(0.8, 1.25),
      );
      colors[k] = color.r;
      colors[k + 1] = color.g;
      colors[k + 2] = color.b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));

    this.flowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 1 },
        uBaseY: { value: TREE.baseY },
        uHeight: { value: TREE.height },
        uBaseRadius: { value: TREE.baseRadius },
      },
      vertexShader: FLOW_VERTEX,
      fragmentShader: FLOW_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });

    this.flow = new THREE.Points(geometry, this.flowMaterial);
    this.flow.frustumCulled = false;
    this.flow.renderOrder = 7;
    this.spin.add(this.flow);
  }

  _buildRing() {
    const count = 280;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const angles = new Float32Array(count);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const k = i * 3;
      angles[i] = Math.random() * TAU;
      speeds[i] = rand(0.55, 1.55);
      phases[i] = Math.random() * TAU;
      sizes[i] = rand(0.9, 3.1);
      const color = colorFor(
        [
          { hex: 0xfff8fc, weight: 34 },
          { hex: 0xffb6d8, weight: 36 },
          { hex: 0xff6cac, weight: 20 },
          { hex: 0xdcc4ff, weight: 10 },
        ],
        rand(0.9, 1.4),
      );
      colors[k] = color.r;
      colors[k + 1] = color.g;
      colors[k + 2] = color.b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    this.ringMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uPixelRatio: { value: 1 },
        uY: { value: TREE.baseY + 1.2 },
        uOpacity: { value: 0 },
      },
      vertexShader: RING_VERTEX,
      fragmentShader: RING_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });

    this.ring = new THREE.Points(geometry, this.ringMaterial);
    this.ring.frustumCulled = false;
    this.ring.renderOrder = 8;
    this.ring.visible = false;
    this.spin.add(this.ring);
  }

  _buildSeed() {
    const texture = new THREE.CanvasTexture(makeGlowTexture(192));
    texture.colorSpace = THREE.SRGBColorSpace;
    this.seedMaterial = new THREE.SpriteMaterial({
      map: texture,
      color: 0xffc9e2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.seed = new THREE.Sprite(this.seedMaterial);
    this.seed.scale.setScalar(0.9);
    this.seed.visible = false;
    this.seed.renderOrder = 9;
    this.spin.add(this.seed);

    this.seedCoreMaterial = new THREE.SpriteMaterial({
      map: texture,
      color: 0xfff7fc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.seedCore = new THREE.Sprite(this.seedCoreMaterial);
    this.seedCore.scale.setScalar(0.3);
    this.seedCore.visible = false;
    this.seedCore.renderOrder = 11;
    this.spin.add(this.seedCore);

    const starTexture = new THREE.CanvasTexture(makeStarTexture(256));
    starTexture.colorSpace = THREE.SRGBColorSpace;
    this.seedStarMaterial = new THREE.SpriteMaterial({
      map: starTexture,
      color: 0xffeaf5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.seedStar = new THREE.Sprite(this.seedStarMaterial);
    this.seedStar.scale.setScalar(1.35);
    this.seedStar.visible = false;
    this.seedStar.renderOrder = 12;
    this.spin.add(this.seedStar);

    const count = DEVICE.trailParticles;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const alphas = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const k = i * 3;
      const color = new THREE.Color(i % 4 === 0 ? 0xfff5fb : i % 3 === 0 ? 0xd9b7ff : 0xff8ec1);
      color.multiplyScalar(rand(0.8, 1.35));
      colors[k] = color.r;
      colors[k + 1] = color.g;
      colors[k + 2] = color.b;
      sizes[i] = rand(1.15, 2.8);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    this.trailMaterial = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: 1 } },
      vertexShader: TRAIL_VERTEX,
      fragmentShader: TRAIL_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });

    this.trail = new THREE.Points(geometry, this.trailMaterial);
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 10;
    this.spin.add(this.trail);

    // A fine ribbon of light makes the spiral legible between the sparkles.
    const linePositions = new Float32Array(count * 3);
    const lineColors = new Float32Array(count * 3);
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    lineGeometry.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
    this.trailLineMaterial = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.33,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.trailLine = new THREE.Line(lineGeometry, this.trailLineMaterial);
    this.trailLine.frustumCulled = false;
    this.trailLine.renderOrder = 9;
    this.spin.add(this.trailLine);
    this.trailLineColors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const k = i * 3;
      const color = new THREE.Color(i % 5 === 0 ? 0xfff7fc : i % 3 === 0 ? 0xff8fc2 : 0xffb9d8);
      color.multiplyScalar(rand(0.42, 0.78));
      this.trailLineColors[k] = color.r;
      this.trailLineColors[k + 1] = color.g;
      this.trailLineColors[k + 2] = color.b;
    }

    this.trailPoints = Array.from({ length: count }, () => new THREE.Vector3(0, TREE.giftY, 0));
  }

  _buildAuras() {
    const texture = new THREE.CanvasTexture(makeGlowTexture(256));
    texture.colorSpace = THREE.SRGBColorSpace;
    this.auraMaterial = new THREE.SpriteMaterial({
      map: texture,
      color: 0xff5ba5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.aura = new THREE.Sprite(this.auraMaterial);
    this.aura.scale.set(7.8, 8.6, 1);
    this.aura.position.set(0, 0.1, -1.6);
    this.aura.renderOrder = -2;
    this.spin.add(this.aura);

    const ambient = new THREE.AmbientLight(0xffd8e5, 1.7);
    this.spin.add(ambient);
    this.ambient = ambient;
  }

  setPixelRatio(pixelRatio, compact) {
    this.pixelRatio = pixelRatio;
    this.treeMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.treeMaterial.uniforms.uSizeScale.value = compact ? 0.86 : 1.02;
    this.heartMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.moteMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.flowMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.ringMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.trailMaterial.uniforms.uPixelRatio.value = pixelRatio;
  }

  setFormation(value) {
    this.formation = value;
    this.treeMaterial.uniforms.uProgress.value = value;
  }

  setHeartReveal(value) {
    this.heartReveal = value;
    const eased = clamp(value);
    this.heartGroup.scale.setScalar(Math.max(0.001, easeOutBack(eased, 1.35)));
    this.heartMaterial.uniforms.uOpacity.value = clamp(value * 1.45);
    this.heartGlowMaterial.opacity = value * 0.26;
    this.heartGlow.scale.setScalar(lerp(1.1, 2.2, eased));
  }

  setGiftReveal(value) {
    this.giftReveal = value;
    this.giftGroup.scale.setScalar(Math.max(0.001, easeOutBack(clamp(value), 1.6)));
    this.giftGlowMaterial.opacity = 0.34 * value;
    this.floorGlow.material.opacity = 0.34 * value;
  }

  setLidOpen(value) {
    this.lidOpen = clamp(value);
  }

  setMoteOpacity(value) {
    this.moteOpacity = value;
    this.moteMaterial.uniforms.uOpacity.value = value;
  }

  setFlowOpacity(value) {
    this.flowOpacity = value;
  }

  _seedPoint(progress, target) {
    const t = clamp(progress);
    const eased = t * t * (3 - 2 * t);
    const angle = eased * TAU * 3.25;
    const radius = 0.12 + Math.sin(Math.PI * eased) * 1.52 + eased * 0.02;
    const y = TREE.giftY + 0.48 + eased * (TREE.height + 0.72);
    target.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    return target;
  }

  setSeed(progress, active = true) {
    this.seedActive = active;
    if (!active) return;
    const t = clamp(progress);
    this._seedPoint(t, this.seed.position);

    this.seed.visible = true;
    this.seedCore.visible = true;
    this.seedStar.visible = true;
    this.seedCore.position.copy(this.seed.position);
    this.seedCore.position.z += 0.02;
    this.seedStar.position.copy(this.seed.position);
    this.seedStar.position.z += 0.04;
    this.seedOpacity = Math.sin(Math.PI * Math.min(1, t * 1.14)) * 0.95;
    this.seedMaterial.opacity = this.seedOpacity;
    this.seedCoreMaterial.opacity = this.seedOpacity * 0.95;
    this.seedStarMaterial.opacity = this.seedOpacity * 0.9;
    const seedScale = 0.7 + Math.sin(t * Math.PI) * 0.45 + Math.sin(this.time * 9) * 0.025;
    this.seed.scale.setScalar(seedScale);
    this.seedCore.scale.setScalar(0.22 + Math.sin(t * Math.PI) * 0.14);
    this.seedStar.scale.setScalar(1.05 + Math.sin(t * Math.PI) * 0.55);

    // Sample the parametric spiral analytically: a smooth ribbon independent
    // of frame rate, with 0.26 of the journey glowing behind the seed.
    const count = this.trailPoints.length;
    for (let i = 0; i < count; i++) {
      const tailProgress = clamp(t - (i / Math.max(1, count - 1)) * 0.26);
      this._seedPoint(tailProgress, this.trailPoints[i]);
    }
    this._updateTrail();
  }

  _updateTrail() {
    const count = this.trailPoints.length;
    const positions = this.trail.geometry.attributes.position.array;
    const alphas = this.trail.geometry.attributes.aAlpha.array;
    const linePositions = this.trailLine.geometry.attributes.position.array;
    const lineColors = this.trailLine.geometry.attributes.color.array;
    for (let i = 0; i < count; i++) {
      const p = this.trailPoints[i];
      const k = i * 3;
      const fade = Math.pow(1 - i / count, 1.35) * this.seedOpacity;
      positions[k] = p.x;
      positions[k + 1] = p.y;
      positions[k + 2] = p.z;
      alphas[i] = fade;
      linePositions[k] = p.x;
      linePositions[k + 1] = p.y;
      linePositions[k + 2] = p.z;
      lineColors[k] = this.trailLineColors[k] * fade;
      lineColors[k + 1] = this.trailLineColors[k + 1] * fade;
      lineColors[k + 2] = this.trailLineColors[k + 2] * fade;
    }
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.trail.geometry.attributes.aAlpha.needsUpdate = true;
    this.trailLine.geometry.attributes.position.needsUpdate = true;
    this.trailLine.geometry.attributes.color.needsUpdate = true;
  }

  hideSeed() {
    this.seedActive = false;
  }

  triggerRing(worldY) {
    this.ringMaterial.uniforms.uY.value = clamp(worldY, TREE.baseY + 0.35, TREE.topY + 0.1);
    this.ringProgress = 0;
    this.ringActive = true;
    this.ring.visible = true;
    this.ringMaterial.uniforms.uOpacity.value = 1;
    this.ringMaterial.uniforms.uProgress.value = 0;
  }

  shimmerPulse() {
    this.shimmer = 1;
  }

  reset() {
    this.formation = 0;
    this.heartReveal = 0;
    this.giftReveal = 0;
    this.lidOpen = 0;
    this.moteOpacity = 0;
    this.flowOpacity = 0;
    this.seedActive = false;
    this.ringActive = false;
    this.ringProgress = 0;
    this.shimmer = 0;

    this.treeMaterial.uniforms.uProgress.value = 0;
    this.treeMaterial.uniforms.uShimmer.value = 0;
    this.heartMaterial.uniforms.uOpacity.value = 0;
    this.heartGroup.scale.setScalar(0.001);
    this.heartGlowMaterial.opacity = 0;
    this.giftGroup.scale.setScalar(0.001);
    this.giftGlowMaterial.opacity = 0;
    this.floorGlow.material.opacity = 0;
    this.moteMaterial.uniforms.uOpacity.value = 0;
    this.flowMaterial.uniforms.uProgress.value = 0;
    this.flowMaterial.uniforms.uOpacity.value = 0;
    this.ring.visible = false;
    this.ringMaterial.uniforms.uOpacity.value = 0;
    this.seed.visible = false;
    this.seedMaterial.opacity = 0;
    this.seedCore.visible = false;
    this.seedCoreMaterial.opacity = 0;
    this.seedStar.visible = false;
    this.seedStarMaterial.opacity = 0;
    this.seedOpacity = 0;
    this.auraMaterial.opacity = 0;
    this.trail.geometry.attributes.aAlpha.array.fill(0);
    this.trail.geometry.attributes.aAlpha.needsUpdate = true;
    this.trailLine.geometry.attributes.color.array.fill(0);
    this.trailLine.geometry.attributes.color.needsUpdate = true;
    this.trailPoints = this.trailPoints.map(() => new THREE.Vector3(0, TREE.giftY, 0));
    this.lidGroup.position.set(0, 0, 0);
    this.lidGroup.rotation.set(0, 0, 0);
  }

  update(dt, elapsed) {
    this.time = elapsed;

    this.treeMaterial.uniforms.uTime.value = elapsed;
    this.heartMaterial.uniforms.uTime.value = elapsed;
    this.moteMaterial.uniforms.uTime.value = elapsed;
    this.flowMaterial.uniforms.uTime.value = elapsed;
    this.flowMaterial.uniforms.uProgress.value = this.formation;
    this.flowMaterial.uniforms.uOpacity.value = this.flowOpacity;

    this.shimmer = Math.max(0, this.shimmer - dt * 1.4);
    this.treeMaterial.uniforms.uShimmer.value = this.shimmer;

    // Very slow turn gives the 3D spiral real parallax without becoming a turntable.
    this.spin.rotation.y = elapsed * 0.035 + this.pointer.x * 0.075;
    this.spin.rotation.x = this.pointer.y * 0.018;
    this.spin.position.y = Math.sin(elapsed * 0.42) * 0.012;

    this.giftGroup.position.y = TREE.giftY + Math.sin(elapsed * 0.75) * 0.025 * this.giftReveal;
    this.giftGroup.position.z = 0.7;
    this.lidGroup.position.y = this.lidOpen * 0.3;
    this.lidGroup.position.z = -this.lidOpen * 0.035;
    this.lidGroup.rotation.z = -this.lidOpen * 0.26;
    this.lidGroup.rotation.y = this.lidOpen * 0.22;
    this.lidGroup.rotation.x = this.lidOpen * 0.06;
    this.giftLight.intensity = 9 + Math.sin(elapsed * 2.1) * 2.2 + this.lidOpen * 5;
    this.giftGlowMaterial.opacity = this.giftReveal * (0.28 + Math.sin(elapsed * 1.8) * 0.04);

    this.heartGlow.position.copy(this.heartGroup.position);
    this.heartGlow.position.y += Math.sin(elapsed * 1.2) * 0.03;
    this.heartGroup.rotation.y = Math.sin(elapsed * 0.5) * 0.08;

    if (!this.seedActive && this.seedMaterial.opacity > 0.001) {
      const decay = Math.pow(0.02, dt);
      this.seedMaterial.opacity *= decay;
      this.seedCoreMaterial.opacity *= decay;
      this.seedStarMaterial.opacity *= decay;
      const alpha = this.trail.geometry.attributes.aAlpha.array;
      const lineColors = this.trailLine.geometry.attributes.color.array;
      for (let i = 0; i < alpha.length; i++) {
        alpha[i] *= Math.pow(0.08, dt);
        lineColors[i * 3] *= 0.9;
        lineColors[i * 3 + 1] *= 0.9;
        lineColors[i * 3 + 2] *= 0.9;
      }
      this.trail.geometry.attributes.aAlpha.needsUpdate = true;
      this.trailLine.geometry.attributes.color.needsUpdate = true;
      if (this.seedMaterial.opacity < 0.002) {
        this.seed.visible = false;
        this.seedCore.visible = false;
        this.seedStar.visible = false;
      }
    }

    this.ringActive = this.ringProgress < 1;
    if (this.ringActive) {
      this.ringProgress = Math.min(1, this.ringProgress + dt / 1.15);
      this.ringMaterial.uniforms.uProgress.value = this.ringProgress;
      this.ringMaterial.uniforms.uOpacity.value = 1 - Math.pow(this.ringProgress, 2.4);
    } else if (this.ring.visible) {
      this.ring.visible = false;
    }

    this.auraMaterial.opacity = this.formation * 0.16 * (0.85 + Math.sin(elapsed * 0.5) * 0.15);
    this.floorGlow.material.opacity = this.giftReveal * 0.28 * (0.85 + Math.sin(elapsed * 1.1) * 0.15);
  }

  /** Screen-space ellipse used for click hit-testing and the click ring height. */
  getScreenBounds(camera, width, height) {
    const center = new THREE.Vector3(0, TREE.baseY + TREE.height * 0.5, 0);
    const top = new THREE.Vector3(0, TREE.topY + 0.4, 0);
    const bottom = new THREE.Vector3(0, TREE.baseY - 0.3, 0);
    const side = new THREE.Vector3(TREE.baseRadius * 0.98, TREE.baseY + TREE.height * 0.38, 0);

    this.stage.updateWorldMatrix(true, false);
    center.applyMatrix4(this.stage.matrixWorld).project(camera);
    top.applyMatrix4(this.stage.matrixWorld).project(camera);
    bottom.applyMatrix4(this.stage.matrixWorld).project(camera);
    side.applyMatrix4(this.stage.matrixWorld).project(camera);

    const cx = (center.x * 0.5 + 0.5) * width;
    const cy = (-center.y * 0.5 + 0.5) * height;
    const topY = (-top.y * 0.5 + 0.5) * height;
    const bottomY = (-bottom.y * 0.5 + 0.5) * height;
    const rx = Math.abs(side.x - center.x) * 0.5 * width + 26;
    const ry = Math.abs(bottomY - topY) * 0.5 + 28;

    return {
      cx,
      cy: (topY + bottomY) * 0.5,
      rx,
      ry,
      topY,
      bottomY,
    };
  }

  setPointer(x, y) {
    this.pointer.set(x, y);
  }
}
