/**
 * menuLogo3d.js — Loud, animated Three.js 3D extruded main menu logo.
 *
 * Dynamically imported only when quality tier is medium/high, reduced-motion is
 * off, and the menu is visible. On low graphics settings (or if WebGL init
 * fails), the flat HTML/CSS #cr-title lockup remains untouched.
 */

import * as THREE from "three";
import { applyRendererColorGrading } from "../scene.js";
import { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import { ROAD_RAGE_LOGO_FONT } from "./menuLogoGlyphs.js";

const MIN_CONTAINER_WIDTH = 140;
const MIN_CONTAINER_HEIGHT = 60;
const SPARK_COUNT = 26;
const SPARK_EDGE_FADE = 0.28;
const SLAM_DURATION = 0.72;
const SLAM_IMPACT_T = 0.24;
const BONK_DURATION = 0.56;

const SPARK_COLORS = [0xffe53d, 0x22e6ff, 0xff2bd6, 0xffffff];

/**
 * Pure gating predicate for whether the 3D menu logo should mount/run.
 * Low graphics tier and prefers-reduced-motion ALWAYS keep the flat DOM logo.
 *
 * @param {{
 *   qualityTier: string,
 *   reducedMotion: boolean,
 *   menuVisible: boolean,
 *   suspended?: boolean,
 *   containerWidth: number,
 *   containerHeight: number,
 * }} opts
 * @returns {boolean}
 */
export function isMenuLogo3dEligible(opts) {
  if (!opts || opts.suspended || !opts.menuVisible) return false;
  if (opts.qualityTier === "low") return false;
  if (opts.reducedMotion) return false;
  return opts.containerWidth >= MIN_CONTAINER_WIDTH && opts.containerHeight >= MIN_CONTAINER_HEIGHT;
}

/** @param {number} t */
function easeOutBack(t) {
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/** @param {number} t */
function easeInExpo(t) {
  return t <= 0 ? 0 : Math.pow(2, 10 * t - 10);
}

/**
 * Center a TextGeometry on X and Y while keeping Z extruded backward from 0.
 * @param {TextGeometry} geom
 */
function centerWordGeometry(geom) {
  geom.computeBoundingBox();
  const bb = geom.boundingBox;
  if (!bb) return { width: 1, height: 1 };
  const cx = (bb.min.x + bb.max.x) * 0.5;
  const cy = (bb.min.y + bb.max.y) * 0.5;
  geom.translate(-cx, -cy, -bb.max.z * 0.5);
  return {
    width: Math.max(0.01, bb.max.x - bb.min.x),
    height: Math.max(0.01, bb.max.y - bb.min.y),
  };
}

export class MenuLogo3D {
  constructor() {
    /** @type {HTMLElement | null} */
    this.container = null;
    /** @type {THREE.WebGLRenderer | null} */
    this.renderer = null;
    /** @type {THREE.Scene | null} */
    this.scene = null;
    /** @type {THREE.PerspectiveCamera | null} */
    this.camera = null;
    /** @type {THREE.Group | null} */
    this.rigGroup = null;
    /** @type {THREE.Group | null} */
    this.cartGroup = null;
    /** @type {THREE.Group | null} */
    this.clashGroup = null;
    /** @type {THREE.PointLight | null} */
    this.sweepLight = null;
    /** @type {THREE.PointLight | null} */
    this.impactLight = null;
    /** @type {THREE.MeshStandardMaterial | null} */
    this.cartFaceMat = null;
    /** @type {THREE.MeshStandardMaterial | null} */
    this.clashFaceMat = null;
    /** @type {THREE.Mesh | null} */
    this.flashRing = null;
    /** @type {Array<{ mesh: THREE.Mesh, vel: THREE.Vector3, rotVel: THREE.Vector3, life: number, maxLife: number }>} */
    this.sparks = [];
    this.sparkViewPosition = new THREE.Vector3();
    /** @type {Array<{ dispose: () => void }>} */
    this.disposables = [];

    /** @type {ResizeObserver | null} */
    this.resizeObserver = null;
    this.rafId = 0;
    this.paused = false;
    this.disposed = false;
    this.lastTimeMs = 0;
    this.elapsed = 0;

    // Layout metrics (world units) for camera auto-framing
    this.logoWorldWidth = 4.6;
    this.logoWorldHeight = 2.6;
    this.cartRestY = 0.64;
    this.clashRestY = -0.62;
    this.clashRestX = -0.05;

    // Animation state
    this.beat = 0;
    this.beatSmooth = 0;
    this.beatSide = 1;
    this.prevBeat = 0;
    this.targetPointerX = 0;
    this.targetPointerY = 0;
    this.pointerX = 0;
    this.pointerY = 0;

    this.slamElapsed = SLAM_DURATION;
    this.slamImpactFired = true;
    this.bonkElapsed = BONK_DURATION;
    this.bonkDir = 1;
    this.shakeAmp = 0;
    this.qualityTier = "high";
  }

  /**
   * Mount the 3D WebGL canvas into `container`.
   * Returns `false` if WebGL context creation fails so the caller can keep the flat DOM logo.
   *
   * @param {HTMLElement} container
   * @param {{ qualityTier?: string, playSlam?: boolean }} [opts]
   * @returns {boolean}
   */
  init(container, { qualityTier = "high", playSlam = true } = {}) {
    if (this.disposed) return false;
    this.container = container;
    this.qualityTier = qualityTier;

    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: false,
      });
    } catch {
      return false;
    }

    const dprCap = qualityTier === "high" ? 2 : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    applyRendererColorGrading(renderer, undefined, 1.18);

    const canvas = renderer.domElement;
    canvas.className = "cr-title-3d-canvas";
    canvas.setAttribute("aria-hidden", "true");
    container.replaceChildren(canvas);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 0, 6.2);
    this.camera = camera;

    this._buildLights(scene);
    this._buildLogoMeshes(scene);
    this._buildSparkPool(scene);
    this._fitCamera(width, height);

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
    }

    if (playSlam) {
      this.triggerSlam();
    } else {
      this.slamElapsed = SLAM_DURATION;
      this.slamImpactFired = true;
    }

    this.lastTimeMs = performance.now();
    this._renderFrame(0);
    this._scheduleLoop();
    return true;
  }

  /** @param {THREE.Scene} scene */
  _buildLights(scene) {
    const hemi = new THREE.HemisphereLight(0xfff5ff, 0x1a0836, 1.35);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2.4, 3.6, 5.2);
    scene.add(key);

    // Hot cyan left-back rim
    const cyanRim = new THREE.DirectionalLight(0x22e6ff, 2.8);
    cyanRim.position.set(-4.8, 1.4, -1.5);
    scene.add(cyanRim);

    // Hot magenta right-back rim
    const magentaRim = new THREE.DirectionalLight(0xff2bd6, 2.6);
    magentaRim.position.set(4.8, -1.2, -1.2);
    scene.add(magentaRim);

    // Animated specular sweep across the bevels
    const sweepLight = new THREE.PointLight(0xffffff, 5.5, 9, 1.4);
    sweepLight.position.set(-3, 1.2, 2.8);
    scene.add(sweepLight);
    this.sweepLight = sweepLight;

    // Electric yellow impact / beat-kick flare
    const impactLight = new THREE.PointLight(0xffe53d, 0, 10, 1.5);
    impactLight.position.set(0, 0, 2.2);
    scene.add(impactLight);
    this.impactLight = impactLight;
  }

  /** @param {THREE.Scene} scene */
  _buildLogoMeshes(scene) {
    const font = new Font(
      /** @type {import("three/examples/jsm/loaders/FontLoader.js").FontData} */ (
        /** @type {unknown} */ (ROAD_RAGE_LOGO_FONT)
      ),
    );
    const rigGroup = new THREE.Group();
    // Slight -3.5deg lean matching Cart Clash's brand swagger
    rigGroup.rotation.z = 0.045;
    scene.add(rigGroup);
    this.rigGroup = rigGroup;

    const textOpts = {
      font,
      size: 1.28,
      depth: 0.48,
      curveSegments: 2,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.024,
      bevelOffset: 0,
      bevelSegments: 2,
    };

    // --- CART (top word: sticker-white face, deep ink-violet metallic extrusion) ---
    const cartGeom = new TextGeometry("CART", textOpts);
    const cartSize = centerWordGeometry(cartGeom);
    this.disposables.push(cartGeom);

    const cartFaceMat = new THREE.MeshStandardMaterial({
      color: 0xf7f3eb,
      emissive: 0x22e6ff,
      emissiveIntensity: 0.14,
      roughness: 0.24,
      metalness: 0.18,
    });
    const cartSideMat = new THREE.MeshStandardMaterial({
      color: 0x160a2e,
      emissive: 0x22e6ff,
      emissiveIntensity: 0.28,
      roughness: 0.32,
      metalness: 0.65,
    });
    this.cartFaceMat = cartFaceMat;
    this.disposables.push(cartFaceMat, cartSideMat);

    const cartMesh = new THREE.Mesh(cartGeom, [cartFaceMat, cartSideMat]);
    // Cyan hard shadow back-plate (mirrors the crisp 2D sticker offset)
    const cartBackMat = new THREE.MeshBasicMaterial({
      color: 0x0a0418,
      transparent: true,
      opacity: 0.9,
    });
    this.disposables.push(cartBackMat);
    const cartBackMesh = new THREE.Mesh(cartGeom, cartBackMat);
    cartBackMesh.position.set(0.075, -0.075, -0.24);
    cartBackMesh.scale.set(1.015, 1.015, 0.4);

    const cartGroup = new THREE.Group();
    cartGroup.add(cartBackMesh, cartMesh);
    rigGroup.add(cartGroup);
    this.cartGroup = cartGroup;

    // --- CLASH (bottom word: hot neon magenta face, cyan rim extrusion) ---
    const clashGeom = new TextGeometry("CLASH", textOpts);
    const clashSize = centerWordGeometry(clashGeom);
    this.disposables.push(clashGeom);

    const clashFaceMat = new THREE.MeshStandardMaterial({
      color: 0xff2bd6,
      emissive: 0xff1ec7,
      emissiveIntensity: 0.34,
      roughness: 0.22,
      metalness: 0.24,
    });
    const clashSideMat = new THREE.MeshStandardMaterial({
      color: 0x1d0638,
      emissive: 0xff2bd6,
      emissiveIntensity: 0.32,
      roughness: 0.28,
      metalness: 0.72,
    });
    this.clashFaceMat = clashFaceMat;
    this.disposables.push(clashFaceMat, clashSideMat);

    const clashMesh = new THREE.Mesh(clashGeom, [clashFaceMat, clashSideMat]);
    // Electric cyan offset back-plate for CLASH
    const clashBackMat = new THREE.MeshBasicMaterial({
      color: 0x22e6ff,
      transparent: true,
      opacity: 0.85,
    });
    this.disposables.push(clashBackMat);
    const clashBackMesh = new THREE.Mesh(clashGeom, clashBackMat);
    clashBackMesh.position.set(-0.065, -0.055, -0.23);
    clashBackMesh.scale.set(1.012, 1.012, 0.38);

    const clashGroup = new THREE.Group();
    clashGroup.add(clashBackMesh, clashMesh);
    rigGroup.add(clashGroup);
    this.clashGroup = clashGroup;

    // Clean separation so CART and CLASH never touch or overlap during idle/beat motion
    const lineGap = Math.max(cartSize.height, clashSize.height) * 0.57;
    this.cartRestY = lineGap;
    this.clashRestY = -lineGap;
    this.clashRestX = -0.04;

    cartGroup.position.set(0, this.cartRestY, 0.06);
    clashGroup.position.set(this.clashRestX, this.clashRestY, 0.16);

    this.logoWorldWidth = Math.max(cartSize.width, clashSize.width) + 0.55;
    this.logoWorldHeight = (cartSize.height + clashSize.height) * 1.12 + 0.45;

    // Impact shockwave ring behind the lockup
    const ringGeom = new THREE.RingGeometry(0.55, 0.74, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe53d,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(ringGeom, ringMat);
    const flashRing = new THREE.Mesh(ringGeom, ringMat);
    flashRing.position.set(0, 0, -0.35);
    rigGroup.add(flashRing);
    this.flashRing = flashRing;
  }

  /** @param {THREE.Scene} scene */
  _buildSparkPool(scene) {
    const sparkGeom = new THREE.OctahedronGeometry(0.085, 0);
    // Elongate into snappy comic speed-shards
    sparkGeom.scale(0.55, 2.2, 0.55);
    sparkGeom.computeBoundingSphere();
    this.disposables.push(sparkGeom);

    for (let i = 0; i < SPARK_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: SPARK_COLORS[i % SPARK_COLORS.length],
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(mat);
      const mesh = new THREE.Mesh(sparkGeom, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
      });
    }
  }

  /** @param {number} intensity */
  _burstSparks(intensity = 1) {
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      const angle = (i / this.sparks.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const speed = (2.6 + Math.random() * 4.4) * intensity;
      s.mesh.position.set(
        (Math.random() - 0.5) * 1.8,
        (Math.random() - 0.5) * 0.4,
        0.2 + Math.random() * 0.4,
      );
      s.vel.set(
        Math.cos(angle) * speed * 1.25,
        Math.sin(angle) * speed * 0.85 + 0.9,
        (Math.random() - 0.2) * 2.8,
      );
      s.rotVel.set(
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
      );
      s.maxLife = 0.34 + Math.random() * 0.32;
      s.life = s.maxLife;
      const sc = (0.65 + Math.random() * 0.85) * intensity;
      s.mesh.scale.setScalar(sc);
    }
  }

  /**
   * Auto-fit perspective camera so the 3D lockup fills the container cleanly
   * without clipping on any aspect ratio (1080p, 1077x606 short-win, or narrow).
   * @param {number} width
   * @param {number} height
   */
  _fitCamera(width, height) {
    if (!this.camera) return;
    const aspect = Math.max(0.4, width / Math.max(1, height));
    this.camera.aspect = aspect;
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const distForHeight = (this.logoWorldHeight * 0.58) / Math.tan(vFovRad * 0.5);
    const hFovHalfTan = Math.tan(vFovRad * 0.5) * aspect;
    const distForWidth = (this.logoWorldWidth * 0.55) / Math.max(0.2, hFovHalfTan);
    this.camera.position.z = Math.max(distForHeight, distForWidth, 4.4);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  resize() {
    if (this.disposed || !this.container || !this.renderer) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dprCap = this.qualityTier === "high" ? 2 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(width, height, false);
    this._fitCamera(width, height);
  }

  /** Play the loud slam-in entrance animation + spark burst. */
  triggerSlam() {
    this.slamElapsed = 0;
    this.slamImpactFired = false;
  }

  /** Click/tap playful 3D bonk spin + spark burst. */
  triggerBonk() {
    this.bonkElapsed = 0;
    this.bonkDir = -this.bonkDir;
    this.shakeAmp = Math.max(this.shakeAmp, 0.14);
    this._burstSparks(0.85);
  }

  /**
   * Feed music beat scalar (0..1) from menu animLoop.
   * @param {number} beat
   */
  setBeat(beat) {
    const clamped = Math.max(0, Math.min(1.5, Number.isFinite(beat) ? beat : 0));
    if (clamped > 0.45 && this.prevBeat <= 0.45) {
      this.beatSide = -this.beatSide;
    }
    this.prevBeat = clamped;
    this.beat = clamped;
  }

  /**
   * Feed normalized cursor parallax (-1..1).
   * @param {number} nx
   * @param {number} ny
   */
  setPointerParallax(nx, ny) {
    this.targetPointerX = Math.max(-1, Math.min(1, nx));
    this.targetPointerY = Math.max(-1, Math.min(1, ny));
  }

  resetPointerParallax() {
    this.targetPointerX = 0;
    this.targetPointerY = 0;
  }

  pause() {
    this.paused = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  resume() {
    if (this.disposed || !this.paused) return;
    this.paused = false;
    this.lastTimeMs = performance.now();
    this._scheduleLoop();
  }

  _scheduleLoop() {
    if (this.disposed || this.paused || this.rafId || !this.renderer || typeof requestAnimationFrame !== "function") {
      return;
    }
    this.rafId = requestAnimationFrame((nowMs) => {
      this.rafId = 0;
      if (this.disposed || this.paused) return;
      const dt = Math.min(0.05, Math.max(0, (nowMs - this.lastTimeMs) / 1000));
      this.lastTimeMs = nowMs;
      this._renderFrame(dt);
      this._scheduleLoop();
    });
  }

  /** @param {number} dt */
  _renderFrame(dt) {
    if (!this.renderer || !this.scene || !this.camera || !this.rigGroup || !this.cartGroup || !this.clashGroup) {
      return;
    }

    this.elapsed += dt;
    const t = this.elapsed;

    // Smooth pointer parallax & beat
    const damp = 1 - Math.exp(-8.5 * dt);
    this.pointerX += (this.targetPointerX - this.pointerX) * damp;
    this.pointerY += (this.targetPointerY - this.pointerY) * damp;
    this.beatSmooth += (this.beat - this.beatSmooth) * (1 - Math.exp(-18 * dt));
    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 0.95);

    // Base lively idle swagger
    const idleBobA = Math.sin(t * 2.5) * 0.05;
    const idleBobB = Math.sin(t * 2.5 + 1.1) * 0.055;
    const idleRockY = Math.sin(t * 1.45) * 0.24;
    const idleRockX = Math.cos(t * 1.9) * 0.095;

    // Beat kick (subtle Z-pop + gentle counter-tilt, dialed down ~75%)
    const beatPop = this.beatSmooth * 0.035;
    const beatTilt = this.beatSmooth * 0.016 * this.beatSide;

    let cartX = 0;
    let cartY = this.cartRestY + idleBobA;
    let cartZ = 0.06 + beatPop * 0.85;
    let cartRotX = 0;
    let cartRotY = Math.sin(t * 1.8) * 0.06;
    let cartRotZ = beatTilt;
    let cartScaleX = 1 + beatPop * 0.45;
    let cartScaleY = 1 + beatPop * 0.45;
    let cartScaleZ = 1 + beatPop * 0.7;

    let clashX = this.clashRestX;
    let clashY = this.clashRestY + idleBobB;
    let clashZ = 0.16 + beatPop * 1.15;
    let clashRotX = 0;
    let clashRotY = Math.sin(t * 1.8 + 0.9) * 0.075;
    let clashRotZ = -beatTilt * 1.15;
    let clashScaleX = 1 + beatPop * 0.52;
    let clashScaleY = 1 + beatPop * 0.52;
    let clashScaleZ = 1 + beatPop * 0.85;

    let impactFlash = this.beatSmooth * 0.45;

    // --- Slam-in entrance ---
    if (this.slamElapsed < SLAM_DURATION) {
      this.slamElapsed = Math.min(SLAM_DURATION, this.slamElapsed + dt);
      if (this.slamElapsed < SLAM_IMPACT_T) {
        const p = easeInExpo(this.slamElapsed / SLAM_IMPACT_T);
        const inv = 1 - p;
        cartX -= inv * 3.8;
        cartY += inv * 1.1;
        cartZ += inv * 2.4;
        cartRotY -= inv * 0.85;
        cartRotZ += inv * 0.28;

        clashX += inv * 4.0;
        clashY -= inv * 1.1;
        clashZ += inv * 2.6;
        clashRotY += inv * 0.85;
        clashRotZ -= inv * 0.28;
      } else {
        if (!this.slamImpactFired) {
          this.slamImpactFired = true;
          this.shakeAmp = 0.24;
          this._burstSparks(1.15);
        }
        const post = (this.slamElapsed - SLAM_IMPACT_T) / (SLAM_DURATION - SLAM_IMPACT_T);
        const bounce = easeOutBack(Math.min(1, post));
        const squash = Math.sin(post * Math.PI * 2.5) * Math.exp(-post * 4.5);
        cartScaleX *= 1 + squash * 0.22;
        cartScaleY *= 1 - squash * 0.18;
        cartScaleZ *= 1 + squash * 0.28;
        clashScaleX *= 1 + squash * 0.26;
        clashScaleY *= 1 - squash * 0.2;
        clashScaleZ *= 1 + squash * 0.34;
        cartZ += (1 - bounce) * 0.45;
        clashZ += (1 - bounce) * 0.55;
        impactFlash += Math.max(0, 1 - post * 2.4) * 14;
      }
    }

    // --- Click / tap bonk easter egg ---
    if (this.bonkElapsed < BONK_DURATION) {
      this.bonkElapsed = Math.min(BONK_DURATION, this.bonkElapsed + dt);
      const p = this.bonkElapsed / BONK_DURATION;
      const spin = (1 - easeOutBack(p)) * Math.PI * 0.45 * this.bonkDir;
      const pop = Math.sin(p * Math.PI) * 0.32;
      cartRotY += spin;
      clashRotY -= spin * 1.15;
      cartZ += pop;
      clashZ += pop * 1.2;
      cartScaleX *= 1 + pop * 0.35;
      clashScaleX *= 1 + pop * 0.42;
      impactFlash += Math.max(0, 1 - p * 2.6) * 9;
    }

    this.cartGroup.position.set(cartX - this.pointerX * 0.06, cartY - this.pointerY * 0.04, cartZ);
    this.cartGroup.rotation.set(cartRotX, cartRotY, cartRotZ);
    this.cartGroup.scale.set(cartScaleX, cartScaleY, cartScaleZ);

    this.clashGroup.position.set(clashX + this.pointerX * 0.08, clashY + this.pointerY * 0.05, clashZ);
    this.clashGroup.rotation.set(clashRotX, clashRotY, clashRotZ);
    this.clashGroup.scale.set(clashScaleX, clashScaleY, clashScaleZ);

    // Whole-rig parallax + swagger + micro-shake
    const shakeX = this.shakeAmp > 0 ? (Math.random() - 0.5) * this.shakeAmp : 0;
    const shakeY = this.shakeAmp > 0 ? (Math.random() - 0.5) * this.shakeAmp : 0;
    this.rigGroup.position.set(shakeX, shakeY, 0);
    this.rigGroup.rotation.y = idleRockY + this.pointerX * 0.36;
    this.rigGroup.rotation.x = idleRockX + this.pointerY * 0.24;
    this.rigGroup.rotation.z = 0.045 - this.pointerX * 0.04;

    // Animated specular sweep light gliding across the letters
    if (this.sweepLight) {
      this.sweepLight.position.set(
        Math.sin(t * 1.7) * 3.8,
        Math.cos(t * 1.15) * 1.4 + 0.4,
        2.7,
      );
    }

    if (this.impactLight) {
      this.impactLight.intensity = impactFlash;
    }

    if (this.cartFaceMat && this.clashFaceMat) {
      this.cartFaceMat.emissiveIntensity = 0.14 + this.beatSmooth * 0.045;
      this.clashFaceMat.emissiveIntensity = 0.34 + this.beatSmooth * 0.085;
    }

    // Impact shockwave ring
    if (this.flashRing) {
      const mat = /** @type {THREE.MeshBasicMaterial} */ (this.flashRing.material);
      if (this.slamElapsed >= SLAM_IMPACT_T && this.slamElapsed < SLAM_DURATION) {
        const post = (this.slamElapsed - SLAM_IMPACT_T) / (SLAM_DURATION - SLAM_IMPACT_T);
        const ringScale = 0.9 + post * 3.8;
        this.flashRing.scale.set(ringScale * 1.35, ringScale * 0.85, 1);
        mat.opacity = Math.max(0, (1 - post * 1.55) * 0.72);
        this.flashRing.visible = mat.opacity > 0.01;
      } else {
        this.flashRing.visible = false;
      }
    }

    // Update 3D spark shards
    const projection = this.camera.projectionMatrix.elements;
    const aspect = this.camera.aspect;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.visible = false;
        continue;
      }
      s.vel.y -= 6.5 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.rotVel.x * dt;
      s.mesh.rotation.y += s.rotVel.y * dt;
      s.mesh.rotation.z += s.rotVel.z * dt;
      const frac = s.life / s.maxLife;
      const mat = /** @type {THREE.MeshBasicMaterial} */ (s.mesh.material);
      // Fade the whole rotating shard before its nearest possible edge reaches the canvas.
      const view = this.sparkViewPosition.copy(s.mesh.position).applyMatrix4(this.camera.matrixWorldInverse);
      const radius = (s.mesh.geometry.boundingSphere?.radius ?? 0) * s.mesh.scale.x;
      const depth = Math.max(this.camera.near, -view.z - radius);
      const edgeX = (Math.abs(view.x) + radius) * projection[0] / depth;
      const edgeY = (Math.abs(view.y) + radius) * projection[5] / depth;
      // Measure the fade band against the shorter canvas dimension on both axes.
      const clearance = Math.min((1 - edgeX) * aspect, 1 - edgeY) / Math.min(1, aspect);
      const edgeFade = THREE.MathUtils.smoothstep(clearance, 0, SPARK_EDGE_FADE);
      mat.opacity = Math.min(1, frac * 1.4) * edgeFade;
      s.mesh.visible = mat.opacity > 0;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.pause();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    for (const item of this.disposables) {
      try {
        item.dispose();
      } catch { /* ignore */ }
    }
    this.disposables.length = 0;
    this.sparks.length = 0;

    if (this.renderer) {
      this.renderer.domElement.remove();
      this.renderer.dispose();
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
    this.rigGroup = null;
    this.cartGroup = null;
    this.clashGroup = null;
    this.sweepLight = null;
    this.impactLight = null;
    this.cartFaceMat = null;
    this.clashFaceMat = null;
    this.flashRing = null;
    this.container = null;
  }
}
