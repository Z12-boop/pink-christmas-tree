import * as THREE from 'three';
import { DEVICE, STAR_PALETTE, pickWeighted } from './config.js';
import { NEBULA_VERTEX, NEBULA_FRAGMENT, STAR_VERTEX, STAR_FRAGMENT } from './shaders.js';
import { gaussian, makeGlowTexture, rand, TAU } from './utils.js';

/**
 * Painted background: a full-screen gradient nebula, a depth-layered star field
 * and a handful of soft bokeh veils. One draw call for all stars.
 */
export class NightSky {
  constructor(scene) {
    this.scene = scene;
    this.pointer = new THREE.Vector2();
    this.parallax = new THREE.Vector2();
    this.time = 0;
    this.opacity = 0;

    this._buildNebula();
    this._buildStars();
    this._buildBokeh();
  }

  _buildNebula() {
    const geometry = new THREE.PlaneGeometry(74, 54);
    this.nebulaMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
      },
      vertexShader: NEBULA_VERTEX,
      fragmentShader: NEBULA_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      transparent: false,
    });
    this.nebula = new THREE.Mesh(geometry, this.nebulaMaterial);
    this.nebula.position.set(0, 0, -30);
    this.nebula.renderOrder = -100;
    this.nebula.frustumCulled = false;
    this.scene.add(this.nebula);
  }

  _buildStars() {
    const count = DEVICE.starParticles;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const sparkles = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const z = rand(-15, -44);
      const k = i * 3;
      positions[k] = gaussian(0, 1) * 12.5;
      positions[k + 1] = gaussian(0, 1) * 7.2;
      positions[k + 2] = z;

      // A few hero stars get a visible four-point glint.
      const hero = Math.random() > 0.91;
      const color = new THREE.Color(pickWeighted(STAR_PALETTE));
      color.multiplyScalar(rand(0.55, hero ? 1.45 : 1.05));
      colors[k] = color.r;
      colors[k + 1] = color.g;
      colors[k + 2] = color.b;

      sizes[i] = hero ? rand(1.4, 2.4) : rand(0.42, 1.15);
      phases[i] = Math.random() * TAU;
      speeds[i] = rand(0.22, 1.25);
      sparkles[i] = hero ? rand(0.8, 1.5) : rand(0.02, 0.28);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));

    this.starMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0 },
        uParallax: { value: this.parallax },
      },
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });

    this.stars = new THREE.Points(geometry, this.starMaterial);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -80;
    this.scene.add(this.stars);
  }

  _buildBokeh() {
    const texture = new THREE.CanvasTexture(makeGlowTexture(256));
    texture.colorSpace = THREE.SRGBColorSpace;
    this.bokehMaterial = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      color: 0xff77b9,
    });
    this.bokehGroup = new THREE.Group();
    const spots = [
      [-4.8, 1.5, -11, 5.8, 0xff6db0, 0.12],
      [4.1, -2.4, -13, 7.2, 0xc7a4ff, 0.09],
      [1.4, 3.1, -16, 4.4, 0xffa6cc, 0.08],
      [-2.6, -2.8, -18, 8.7, 0xff5c9e, 0.06],
    ];
    for (const [x, y, z, scale, color, opacity] of spots) {
      const material = this.bokehMaterial.clone();
      material.color = new THREE.Color(color);
      material.opacity = opacity;
      const sprite = new THREE.Sprite(material);
      sprite.position.set(x, y, z);
      sprite.scale.setScalar(scale);
      this.bokehGroup.add(sprite);
    }
    this.bokehGroup.renderOrder = -70;
    this.scene.add(this.bokehGroup);
  }

  resize(width, height) {
    this.nebulaMaterial.uniforms.uResolution.value.set(width, height);
  }

  setPixelRatio(pixelRatio) {
    this.starMaterial.uniforms.uPixelRatio.value = pixelRatio;
  }

  setPointer(x, y) {
    this.pointer.set(x, y);
  }

  update(dt, elapsed) {
    this.time = elapsed;
    const ease = 1 - Math.exp(-dt * 1.7);
    this.parallax.x += (this.pointer.x * 1.35 - this.parallax.x) * ease;
    this.parallax.y += (this.pointer.y * 0.9 - this.parallax.y) * ease;
    this.starMaterial.uniforms.uTime.value = elapsed;
    this.nebulaMaterial.uniforms.uTime.value = elapsed;
    this.starMaterial.uniforms.uOpacity.value = this.opacity;
    this.bokehGroup.children.forEach((sprite, i) => {
      sprite.material.opacity = this.opacity * (0.022 + i * 0.007);
    });
    this.bokehGroup.position.x = this.parallax.x * 0.4;
    this.bokehGroup.position.y = this.parallax.y * 0.3;
  }
}
