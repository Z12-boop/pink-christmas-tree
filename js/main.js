import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { DEVICE, TREE, getLayout } from './config.js';
import { ChristmasTree } from './christmas-tree.js';
import { NightSky } from './starfield.js';
import { Stardust } from './stardust.js';
import { ChristmasAudio } from './audio.js';
import { QrPanel } from './qr.js';
import {
  clamp,
  debounce,
  easeInOutCubic,
  prefersReducedMotion,
  smoothstep,
} from './utils.js';

const app = document.querySelector('#app');
const webglCanvas = document.querySelector('#webgl');
const sparkCanvas = document.querySelector('#spark-canvas');
const loader = document.querySelector('.loading-screen');
const loaderBar = document.querySelector('.loading__bar span');
const loaderPct = document.querySelector('.loading__pct');
const loaderSub = document.querySelector('.loading__sub');
const musicButton = document.querySelector('#music-toggle');
const replayButton = document.querySelector('#replay');
const shareButton = document.querySelector('#share');
const toast = document.querySelector('#toast');
const cursorGlow = document.querySelector('#cursor-glow');
const interactionHint = document.querySelector('#interaction-hint');

const reducedMotion = prefersReducedMotion();
const layoutState = { width: window.innerWidth, height: window.innerHeight };
let layout = getLayout(layoutState.width, layoutState.height);
let renderer;
let composer;
let bloomPass;
let camera;
let scene;
let nightSky;
let tree;
let stardust;
let usePostProcessing = true;
let introStart = 0;
let introRevealed = false;
let introComplete = false;
let introActive = false;
let elapsed = 0;
let lastFrame = performance.now() / 1000;
let pointerX = 0;
let pointerY = 0;
let pointerSmoothX = 0;
let pointerSmoothY = 0;
let cursorX = layoutState.width / 2;
let cursorY = layoutState.height / 2;
let toastTimer = null;

const audio = new ChristmasAudio();
let qrPanel;

const INTRO = {
  gift: [0.25, 1.35],
  lid: [1.15, 1.95],
  seed: [1.95, 5.2],
  formation: [1.75, 7.0],
  heart: [5.05, 6.12],
  text: 6.55,
  done: 7.55,
};

function showToast(message, duration = 2600) {
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('is-visible');
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), duration);
}

function setLoaderProgress(value, label) {
  const pct = Math.round(clamp(value) * 100);
  if (loaderBar) loaderBar.style.width = `${pct}%`;
  if (loaderPct) loaderPct.textContent = `${String(pct).padStart(2, '0')}%`;
  if (label && loaderSub) loaderSub.textContent = label;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms) {
  return Promise.race([promise, wait(ms)]);
}

function initThree() {
  renderer = new THREE.WebGLRenderer({
    canvas: webglCanvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setClearColor(0x040109, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(layout.fov, layout.aspect, 0.1, 120);
  camera.position.set(0, layout.cameraY, layout.cameraZ);
  camera.lookAt(0, 0, 0);

  nightSky = new NightSky(scene);
  tree = new ChristmasTree(scene);
  stardust = new Stardust(sparkCanvas, { reducedMotion });

  try {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(layoutState.width, layoutState.height),
      DEVICE.bloomStrength,
      DEVICE.bloomRadius,
      DEVICE.bloomThreshold,
    );
    bloomPass.enabled = !DEVICE.isLowPower;
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  } catch (error) {
    console.warn('Post-processing unavailable, falling back to direct rendering.', error);
    usePostProcessing = false;
  }

  applyLayout(true);
}

function applyLayout(initial = false) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  layoutState.width = width;
  layoutState.height = height;
  layout = getLayout(width, height);

  if (!renderer) return;
  const dpr = Math.min(window.devicePixelRatio || 1, DEVICE.dprCap);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  if (composer) {
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);
  }

  camera.fov = layout.fov;
  camera.aspect = layout.aspect;
  camera.position.set(0, layout.cameraY, layout.cameraZ);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();

  tree.stage.position.set(layout.treeX, layout.treeY, 0);
  tree.stage.scale.setScalar(layout.treeScale);
  tree.setPixelRatio(dpr, DEVICE.isCompact);
  nightSky.resize(width, height);
  nightSky.setPixelRatio(dpr);
  stardust?.resize();

  if (!initial) {
    document.documentElement.style.setProperty('--viewport-height', `${height}px`);
  }
}

function updateChoreography(t) {
  nightSky.opacity = smoothstep(0, 1.2, t);

  const gift = smoothstep(INTRO.gift[0], INTRO.gift[1], t);
  tree.setGiftReveal(gift);
  const lid = easeInOutCubic(clamp((t - INTRO.lid[0]) / (INTRO.lid[1] - INTRO.lid[0])));
  tree.setLidOpen(lid * (1 - smoothstep(4.9, 6.5, t)));

  const formation = easeInOutCubic(clamp((t - INTRO.formation[0]) / (INTRO.formation[1] - INTRO.formation[0])));
  tree.setFormation(formation);

  const seed = clamp((t - INTRO.seed[0]) / (INTRO.seed[1] - INTRO.seed[0]));
  if (t >= INTRO.seed[0] && t < INTRO.seed[1]) {
    tree.setSeed(seed, true);
  } else if (t >= INTRO.seed[1]) {
    tree.hideSeed();
  }

  const heart = clamp((t - INTRO.heart[0]) / (INTRO.heart[1] - INTRO.heart[0]));
  tree.setHeartReveal(heart);
  tree.setMoteOpacity(smoothstep(1.15, 3.5, t) * 0.86);
  tree.setFlowOpacity(smoothstep(5.6, 7.4, t));

  if (bloomPass) {
    bloomPass.strength = DEVICE.bloomStrength * (0.34 + formation * 0.86);
  }

  if (!introRevealed && t >= INTRO.text) {
    introRevealed = true;
    app.classList.add('is-revealed');
    document.body.classList.add('is-revealed');
  }

  if (!introComplete && t >= INTRO.done) {
    introComplete = true;
    introActive = false;
    app.classList.add('is-complete');
    document.body.classList.add('is-complete');
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const time = now / 1000;
  const dt = Math.min(0.05, Math.max(0, time - lastFrame));
  lastFrame = time;
  elapsed += dt;

  const pointerEase = 1 - Math.exp(-dt * 4.5);
  pointerSmoothX += (pointerX - pointerSmoothX) * pointerEase;
  pointerSmoothY += (pointerY - pointerSmoothY) * pointerEase;
  tree?.setPointer(pointerSmoothX, pointerSmoothY);
  nightSky?.setPointer(pointerSmoothX, pointerSmoothY);

  if (tree) {
    tree.stage.position.x = layout.treeX + pointerSmoothX * 0.045;
    tree.stage.position.y = layout.treeY + pointerSmoothY * 0.025;
    tree.update(dt, elapsed);
  }
  nightSky?.update(dt, elapsed);

  if (introActive) {
    updateChoreography(Math.max(0, time - introStart));
  }

  stardust?.update(dt, elapsed);

  if (cursorGlow) {
    cursorX += (pointerX * layoutState.width * 0.5 + layoutState.width * 0.5 - cursorX) * (1 - Math.exp(-dt * 8));
    cursorY += (pointerY * layoutState.height * 0.5 + layoutState.height * 0.5 - cursorY) * (1 - Math.exp(-dt * 8));
    cursorGlow.style.transform = `translate3d(${cursorX}px, ${cursorY}px, 0)`;
  }

  if (usePostProcessing && composer) composer.render();
  else renderer.render(scene, camera);
}

function pointOnTree(x, y, bounds) {
  const dx = (x - bounds.cx) / bounds.rx;
  const dy = (y - bounds.cy) / bounds.ry;
  return dx * dx + dy * dy <= 1;
}

function handlePointerDown(event) {
  if (event.button !== undefined && event.button !== 0) return;
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('button, a, .qr-modal, .loading-screen, .toast')) return;
  if (qrPanel?.isOpen()) return;

  const x = event.clientX;
  const y = event.clientY;
  const count = DEVICE.isCompact ? 52 : 88;
  stardust.burst(x, y, { count, power: DEVICE.isCompact ? 0.9 : 1, palette: 'pink' });

  const bounds = tree.getScreenBounds(camera, layoutState.width, layoutState.height);
  const onTree = tree.formation > 0.25 && pointOnTree(x, y, bounds);
  if (onTree) {
    const norm = clamp((bounds.bottomY - y) / Math.max(1, bounds.bottomY - bounds.topY));
    const localY = TREE.baseY + 0.2 + norm * (TREE.height - 0.2);
    tree.triggerRing(localY);
    tree.shimmerPulse();
    stardust.burst(x, y, { count: 30, power: 1.15, palette: 'blush' });
    audio.chime(1);
  } else {
    audio.chime(0.28);
  }
}

function updateMusicButton(playing) {
  musicButton.classList.toggle('is-playing', playing);
  musicButton.setAttribute('aria-pressed', String(playing));
  musicButton.setAttribute('aria-label', playing ? '关闭背景音乐' : '开启背景音乐');
  musicButton.dataset.tooltip = playing ? '关闭音乐' : '开启音乐';
}

async function toggleMusic() {
  if (musicButton.disabled) return;
  musicButton.disabled = true;
  try {
    const playing = await audio.toggle();
    updateMusicButton(playing);
    showToast(playing ? '音乐已开启 · Silent Night' : '音乐已暂停');
  } catch (error) {
    console.error(error);
    showToast('当前浏览器无法播放音乐');
  } finally {
    musicButton.disabled = false;
  }
}

function replay() {
  introRevealed = false;
  introComplete = false;
  app.classList.remove('is-revealed', 'is-complete');
  document.body.classList.remove('is-revealed', 'is-complete');
  tree.reset();
  stardust.clear();
  introStart = performance.now() / 1000 + 0.12;
  introActive = true;
  updateChoreography(0);
  showToast('星光重新开始旅程');
}

function finishIntroForDebug() {
  introStart = performance.now() / 1000 - (INTRO.done + 0.3);
  introActive = true;
  introRevealed = false;
  introComplete = false;
}

function seekForDebug(time) {
  introStart = performance.now() / 1000 - Math.max(0, Number(time) || 0);
  introActive = true;
  introRevealed = false;
  introComplete = false;
  app.classList.remove('is-revealed', 'is-complete');
  document.body.classList.remove('is-revealed', 'is-complete');
}

function bindEvents() {
  window.addEventListener('pointermove', (event) => {
    pointerX = (event.clientX / layoutState.width) * 2 - 1;
    pointerY = -((event.clientY / layoutState.height) * 2 - 1);
    document.body.classList.add('has-pointer');
  }, { passive: true });

  window.addEventListener('pointerdown', handlePointerDown, { passive: true });
  musicButton.addEventListener('click', toggleMusic);
  replayButton.addEventListener('click', replay);
  shareButton.addEventListener('click', () => {
    qrPanel.open(window.location.href);
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && qrPanel.isOpen()) qrPanel.close();
    if (event.key.toLowerCase() === 'm') toggleMusic();
    if (event.key.toLowerCase() === 'r') replay();
  });

  const onResize = debounce(() => applyLayout(), 100);
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(() => applyLayout(), 180));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.suspend();
    else audio.resume();
  });
}

async function boot() {
  try {
    setLoaderProgress(0.06, '正在织一片夜空');
    initThree();

    qrPanel = new QrPanel({
      root: document.querySelector('#qr-modal'),
      canvas: document.querySelector('#qr-canvas'),
      urlEl: document.querySelector('#qr-url'),
      downloadBtn: document.querySelector('#qr-download'),
      copyBtn: document.querySelector('#qr-copy'),
      closeBtn: document.querySelector('#qr-close'),
      onToast: showToast,
    });

    bindEvents();
    setLoaderProgress(0.32, '正在唤醒粉色星尘');

    try {
      await withTimeout(
        Promise.all([
          document.fonts.load('400 16px "Great Vibes"'),
          document.fonts.load('300 16px "Cormorant Garamond"'),
          document.fonts.load('400 16px "Noto Serif SC"'),
          document.fonts.ready,
        ]),
        2800,
      );
    } catch {
      /* Local fonts still render with graceful fallbacks. */
    }

    setLoaderProgress(0.66, '正在点亮圣诞树');
    try {
      renderer.compile(scene, camera);
    } catch {
      /* A compile warm-up is nice-to-have, not required. */
    }
    await wait(220);
    setLoaderProgress(0.92, '最后一颗星即将亮起');
    await wait(220);
    setLoaderProgress(1, '圣诞快乐');

    requestAnimationFrame(animate);
    await wait(380);
    loader.classList.add('is-hidden');
    window.setTimeout(() => loader.setAttribute('aria-hidden', 'true'), 1200);
    document.body.classList.add('is-loaded');
    app.dataset.stage = 'intro';

    introStart = performance.now() / 1000 + 0.35;
    introActive = true;
    lastFrame = performance.now() / 1000;
    setLoaderProgress(1, '愿星光与你相遇');

    window.__SCENE_READY__ = true;
    window.__PINK_TREE__ = {
      scene,
      tree,
      camera,
      stardust,
      audio,
      replay,
      finishIntro: finishIntroForDebug,
      seek: seekForDebug,
      renderer,
      composer,
    };
  } catch (error) {
    console.error(error);
    loader.classList.add('is-error');
    loaderSub.textContent = '星尘未能降临，请检查浏览器是否支持 WebGL 后刷新页面';
    setLoaderProgress(1, 'Oops');
  }
}

boot();
