import { gsap } from "gsap";
/**
 * cartPreview.js — Three.js cart preview for the customization panel.
 *
 * Rave theme uses the shared GLTF cart (`cartRaveGltf.js`); other themes use procedural
 * `buildCart()` + `applyCartTheme()`. Color updates go through `applyThemeColorToCache`.
 */

import * as THREE from "three";
import { createCupActor, replacesCargo } from "../carts/cupCast.js";
import { buildCart } from "../carts/cart.js";
import { applyCartPattern } from "../carts/cartPatterns.js";
import { renderPatternSamples } from "./patternSamples.js";
import {
  resetRaveGltfCartVisualState,
  setEmissiveTrimMul,
  updateRaveGltfCartVisuals,
} from "../carts/cartRaveGltf.js";
import { DEFAULT_CART_PATTERN, normalizePatternId } from "../carts/cartPatternConfig.js";
import {
  DEFAULT_CART_THEME,
  DEFAULT_SUNGLASSES_STYLE,
  getCartTheme,
  normalizeThemeId,
  resolveSunglassesStyle,
} from "../carts/cartThemeConfig.js";
import {
  applyCartTheme,
  applyThemeColorToCache,
  buildCartThemeMaterialCache,
  disposeCartThemeResources,
} from "../carts/cartThemes.js";
import { applyRendererColorGrading, patchSafeCompileAsync, setupSceneEnvironment } from "../scene.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import {
  applyPreviewPlaceholderColor,
  disposePreviewCartGltf,
  isPreviewGltfCached,
  loadPreviewCartGltf,
  preparePreviewCartGltf,
} from "./cartPreviewGltf.js";
import { LockerCamera } from "./lockerCamera.js";
import { gameStore, RoundPhase } from "../stores/gameStore.js";
import { DEFAULT_BASKET_ID, normalizeBasketId } from "../../shared/baskets.js";
import {
  removeThemedBasketFromCart,
  syncPreviewBasketOnCart,
  tickPreviewBasket,
} from "../effects/basketVisuals.js";

const ROTATION_SPEED_RAD_PER_SEC = 0.45;

/**
 * @param {number | string} value
 * @returns {number}
 */
function parseHexColor(value) {
  if (typeof value === "number") return value;
  const digits = String(value).trim().replace(/^#/, "");
  return parseInt(digits, 16);
}

/** Uniform padding around the cart in frame (1 = tight, >1 = more breathing room). */
const FRAME_PADDING = 1.16;
/** Fraction of cart height for the fixed look-at point on the Y-spin axis. */
const LOOK_AT_Y_RATIO = 0.36;
/** Camera elevation above the look-at target, in radians. */
const CAMERA_ELEVATION = 0.2;
/** Raised elevation + look-at height for the BASKET tab so basket contents read clearly. */
const BASKET_CAMERA_ELEVATION = 0.65;
const BASKET_LOOK_AT_Y_RATIO = 0.56;
/** Camera azimuth around the cart, in radians (~49° — balances perspective foreshortening). */
const CAMERA_AZIMUTH = 0.85;
const PLATFORM_Y = 0.002;

const SHOWROOM_FEINT_CYCLE_MS = 16000;
const SHOWROOM_FEINT_START_MS = 10400;
const SHOWROOM_FEINT_PREP_MS = 550;
const SHOWROOM_FEINT_RAM_MS = 400;
const SHOWROOM_FEINT_RECOVER_MS = 900;
const ZOOM_TRANSITION_MS = 240;

// * MENU-CART-FOLLOW-1 — menu pointer offsets are presentation-only. The menu
// * maps pointer position to normalized [-1, 1] targets; CartPreview owns the
// * damping and composes them with the showroom feint in one pose writer.
const POINTER_MAX_YAW = THREE.MathUtils.degToRad(5);
const POINTER_MAX_LEAN = THREE.MathUtils.degToRad(2);
// * 90% response in ~180ms / ~350ms: t90 = tau * ln(10).
const POINTER_FOLLOW_TAU_SEC = 0.18 / Math.LN10;
const POINTER_RETURN_TAU_SEC = 0.35 / Math.LN10;

// Keep the approved cubic showroom timing. Ease the locker lens in more gradually.
const easeInOutCubic = gsap.parseEase("power2.inOut");
const previewEase = gsap.parseEase("sine.inOut");

/** Ease into a pose, hold it briefly, then settle back to rest.
 * @param {number} ms @param {number} start @param {number} peak
 * @param {number} release @param {number} end
 */
function gesture(ms, start, peak, release, end) {
  if (ms <= start || ms >= end) return 0;
  if (ms < peak) return THREE.MathUtils.smoothstep(ms, start, peak);
  return 1 - THREE.MathUtils.smoothstep(ms, release, end);
}

/** @param {number} current @param {number} target @param {number} dtSec @param {number} tauSec */
function dampTo(current, target, dtSec, tauSec) {
  const alpha = 1 - Math.exp(-Math.max(dtSec, 0) / Math.max(tauSec, 0.0001));
  return THREE.MathUtils.lerp(current, target, alpha);
}

/**
 * Centers the cart footprint on the origin with wheel bottoms at y = 0.
 *
 * @param {THREE.Group} root
 */
function centerCartGroup(root) {
  const bounds = new THREE.Box3().setFromObject(root);
  const center = bounds.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -bounds.min.y, -center.z);
}

// Keep the steering pivots in model space, but isolate them from the basket tilt.
/** @param {THREE.Group} cart */
function groundMenuWheels(cart) {
  const visual = cart.userData.cartVisual;
  const casters = visual?.casters;
  if (!casters?.length || casters.some(c => !c.rollPivot)) return null;
  const chassis = new THREE.Group();
  const model = casters[0].swivelPivot.parent;
  const mounts = new THREE.Group();
  mounts.position.copy(model.position);
  mounts.quaternion.copy(model.quaternion);
  mounts.scale.copy(model.scale);
  cart.add(chassis);
  chassis.add(mounts);
  cart.updateMatrixWorld(true);
  for (const { swivelPivot, rollPivot } of casters) {
    // Measure the actual tread once. The four imported tires differ by a few mm.
    const bottom = new THREE.Box3().setFromObject(rollPivot, true).min.y;
    mounts.add(swivelPivot);
    swivelPivot.position.y += (PLATFORM_Y - bottom) / mounts.scale.y;
  }
  // The camera moves for the charge. The tires steer but don't roll in place.
  visual.wheelRollEnabled = false;
  return chassis;
}

/**
 * Frames the cart using its world bounding sphere so padding stays even while it spins.
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {THREE.Group} cartGroup
 * @param {number} viewportAspect
 * @param {number} [zoomMultiplier=1] - >1 moves camera closer (divides distance)
 * @returns {THREE.Vector3} look-at target used for this frame
 */
function frameCartInCamera(camera, cartGroup, viewportAspect, zoomMultiplier = 1, elevation = CAMERA_ELEVATION, lookAtYRatio = LOOK_AT_Y_RATIO) {
  const bounds = new THREE.Box3().setFromObject(cartGroup);
  const size = bounds.getSize(new THREE.Vector3());

  const target = new THREE.Vector3(0, size.y * lookAtYRatio, 0);

  const spinRadius = Math.hypot(size.x, size.z) * 0.5;
  const spinHalfHeight = size.y * 0.5;
  const orbitRadius = Math.hypot(spinRadius, spinHalfHeight) * FRAME_PADDING;

  const fovRad = THREE.MathUtils.degToRad(camera.fov);
  const fitHeightDistance = orbitRadius / Math.tan(fovRad * 0.5);
  const fitWidthDistance = orbitRadius / (Math.tan(fovRad * 0.5) * Math.max(viewportAspect, 0.01));
  const distance = Math.max(fitHeightDistance, fitWidthDistance) / Math.max(zoomMultiplier, 0.01);

  const cosElev = Math.cos(elevation);
  camera.position.set(
    target.x + Math.sin(CAMERA_AZIMUTH) * distance * cosElev,
    target.y + Math.sin(elevation) * distance,
    target.z + Math.cos(CAMERA_AZIMUTH) * distance * cosElev,
  );
  camera.lookAt(target);

  return target;
}

/**
 * Small rotating cart preview renderer for UI panels.
 */
export class CartPreview {
  constructor() {
    /** @type {HTMLElement | null} */
    this.container = null;

    /** @type {THREE.WebGLRenderer | null} */
    this.renderer = null;

    /** @type {boolean} Whether this preview created and must dispose `renderer`. */
    this._ownsRenderer = false;
    this._previewWarm = "cold";

    /** @type {THREE.Scene | null} */
    this.scene = null;

    /** @type {THREE.PerspectiveCamera | null} */
    this.camera = null;

    /** @type {THREE.Group | null} */
    this.cartGroup = null;

    /** @type {import("../carts/cartThemes.js").CartThemeMaterialCache | null} */
    this._materialCache = null;

    /** @type {THREE.Group | null} */
    this._stageGroup = null;
    this._menuChassis = null;
    this._tireShadows = [];
    this._uniform = "";
    this._rig = null;
    this._motionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    /** @type {LockerCamera | null} Owns the view and the cart's turn in Customize. */
    this.view = null;
    /** @type {{ hex: number, tiles: ReturnType<typeof renderPatternSamples> } | null} */
    this._samples = null;

    /** @type {number | null} */
    this._rafId = null;

    /** @type {ResizeObserver | null} */
    this._resizeObserver = null;

    /** @type {number} */
    this._lastFrameTime = 0;

    /** @type {string} */
    this._themeId = DEFAULT_CART_THEME;

    /** @type {string} */
    this._patternId = DEFAULT_CART_PATTERN;

    /** @type {string} */
    this._sunglassesStyle = DEFAULT_SUNGLASSES_STYLE;
    /** @type {string} */
    this._basketId = DEFAULT_BASKET_ID;

    /** @type {number} */
    this._neonHex = 0xff2bd6;

    /** @type {(() => void) | null} */
    this._disposeEnvironment = null;

    /** @type {boolean} */
    this._disposed = false;

    /** @type {boolean} */
    this._isBuilding = false;

    /** @type {boolean} */
    this._needsRebuild = false;

    /** @type {number} */
    this._loadSeq = 0;

    /** @type {THREE.Group | null} */
    this._placeholderGroup = null;

    /** @type {THREE.MeshStandardMaterial | null} */
    this._placeholderMat = null;

    /** @type {boolean} */
    this._gltfReady = false;

    /** @type {boolean} */
    this._usesRaveGltf = false;

    /** @type {number} Cumulative Y spin (radians) — survives cart mesh swaps. */
    this._spinY = 0;

    /** @type {boolean} Whether the cart auto-rotates in the tick loop. */
    this._autoRotate = true;

    /** @type {number} Camera distance divisor (1.0 = default, 1.35 = 35% closer). */
    this._zoomMultiplier = 1;

    /** @type {{ from: number, to: number, elapsedMs: number } | null} */
    this._zoomTransition = null;
    /** @type {number} Camera elevation in radians (raised on the BASKET tab). */
    this._cameraElevation = CAMERA_ELEVATION;
    /** @type {number} Look-at Y ratio along cart height. */
    this._lookAtYRatio = LOOK_AT_Y_RATIO;
    /** @type {{ fromElev: number, toElev: number, fromY: number, toY: number, elapsedMs: number } | null} */
    this._elevationTransition = null;

    /** Rest transform after centering; feint offsets are always relative to this. */
    this._showroomRestPosition = new THREE.Vector3();
    this._showroomLastPosition = new THREE.Vector3();
    this._showroomForward = new THREE.Vector3();
    this._showroomLinvel = new THREE.Vector3();
    this._showroomAngvel = new THREE.Vector3();
    this._showroomUp = new THREE.Vector3(0, 1, 0);
    this._levelYaw = new THREE.Quaternion();
    this._showroomLastYaw = 0;
    this._showroomLastMs = 0;
    this._showroomAnimating = false;
    this._showroomCameraPush = 0;
    this._showroomLastCameraPush = 0;

    /** Normalized menu-pointer target translated into presentation offsets. */
    this._pointerTargetYaw = 0;
    this._pointerTargetLean = 0;
    this._pointerYaw = 0;
    this._pointerLean = 0;
    this._pointerActive = false;

    /** Feint samples compose with pointer offsets instead of racing them. */
    this._showroomYawOffset = 0;
    this._showroomLean = 0;
    this._showroomFeintWeight = 0;
  }

  /**
   * Mounts the preview into `container` and starts the render loop.
   *
   * @param {HTMLElement} container
   */
  init(container) {
    if (!container) {
      throw new Error("CartPreview.init: container is required");
    }

    if (this.renderer || this.scene) {
      this.dispose();
    }

    this._disposed = false;
    this._ownsRenderer = true;
    this.container = container;
    this.view = container.id === "cr-customize-cart-holder"
      ? new LockerCamera(() => this._motionQuery?.matches === true) : null;

    const { width, height } = this._getContentSize();
    this._createScene(width, height);

    // * Preview obeys the quality tier like the main renderer: MSAA + full DPR are
    // * a hidden cost on phones (this canvas previously ignored quality entirely).
    const knobs = getQualityKnobs();
    this.renderer = new THREE.WebGLRenderer({ antialias: knobs.postFx, alpha: true });
    patchSafeCompileAsync(this.renderer);
    this._previewWarm = "cold";
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, knobs.pixelRatioCap));
    this._resizeTo(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // * Match in-game grading (scene.js OutputPass path) so carts look identical in
    // * the customize preview and gameplay.
    applyRendererColorGrading(this.renderer);

    const env = setupSceneEnvironment(this.renderer, this.scene, { preview: true });
    this._disposeEnvironment = env.dispose;

    this.renderer.domElement.classList.add("cr-cart-preview-canvas");

    container.appendChild(this.renderer.domElement);
    this._syncCanvasLayout();

    this._resizeObserver = new ResizeObserver(() => {
      this._syncCanvasLayout();
    });
    this._resizeObserver.observe(container);

    this._lastFrameTime = performance.now();
    this._tick = this._tick.bind(this);
    this._rafId = requestAnimationFrame(this._tick);

    this._showPlaceholder();
    this._setLoadingState(true);
    this._rebuildCart();
  }

  /**
   * Builds the context-independent preview scene. Renderer ownership stays with the
   * caller, which is why IBL setup happens in each public init path instead.
   * @param {number} width
   * @param {number} height
   * @private
   */
  _createScene(width, height) {
    this.scene = new THREE.Scene();
    this.scene.background = null;
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 50);

    const hemi = new THREE.HemisphereLight(0x9eb8ff, 0x1a0a1e, 0.42);
    this.scene.add(hemi);
    const ambient = new THREE.AmbientLight(0xffffff, 0.28);
    this.scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
    keyLight.position.set(2.8, 4.5, 3.5);
    this.scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x88ccff, 0.45);
    fillLight.position.set(-3, 2.2, 1.5);
    this.scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xff44dd, 0.5);
    rimLight.position.set(-0.5, 2.5, -4.2);
    this.scene.add(rimLight);

    this._stageGroup = new THREE.Group();
    const groundGeo = new THREE.CircleGeometry(1.85, 48);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x202d49,
      metalness: 0.15,
      roughness: 0.48,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = PLATFORM_Y;
    this._stageGroup.add(ground);

    const shadowGeo = new THREE.CircleGeometry(0.95, 32);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const shadowDisk = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisk.rotation.x = -Math.PI / 2;
    shadowDisk.position.y = 0.008;
    shadowDisk.renderOrder = 1;
    this._stageGroup.add(shadowDisk);
    if (this.container?.id === "cr-menu-cart-holder") {
      // Fade the basket and tire shadows from a dark center to a transparent rim.
      const colors = new THREE.BufferAttribute(new Float32Array(shadowGeo.attributes.position.count * 4), 4);
      colors.setW(0, 1);
      shadowGeo.setAttribute("color", colors);
      shadowMat.vertexColors = true;
      shadowDisk.scale.setScalar(1.55);
      const ink = shadowMat.clone();
      ink.opacity = 1;
      for (let i = 0; i < 4; i++) {
        const shadow = new THREE.Mesh(shadowGeo, ink);
        shadow.scale.setScalar(0.36);
        shadow.rotation.x = -Math.PI / 2;
        shadow.renderOrder = 2;
        shadow.visible = false;
        this._tireShadows.push(shadow);
        this._stageGroup.add(shadow);
      }
    }
    // Both menu previews use the same turntable and lighting.
    {
      const layer = (geo, material, height) => {
        const ring = new THREE.Mesh(geo, material);
        ring.position.y = height;
        this._stageGroup.add(ring);
      };
      const matte = new THREE.MeshStandardMaterial({ color:0x101625, metalness:.5, roughness:.36 });
      const led = new THREE.MeshBasicMaterial({ color:0x61f9ff, toneMapped:false });
      layer(new THREE.CylinderGeometry(1.98,2.06,.23,80),matte,-.122);
      layer(new THREE.CylinderGeometry(2.033,2.046,.042,80),led,-.164);
      const arc = (r, width, angle, length, material) => {
        const geo = new THREE.RingGeometry(r, r+width, 80, 1, angle, length);
        geo.rotateX(-Math.PI/2);
        layer(geo, material, .009);
      };
      arc(1.84,.15,0,2*Math.PI,matte);
      arc(1.80,.018,0,2*Math.PI,led);
      // Six radial registration marks rotate with the cart.
      for (let i = 0; i < 6; i++) arc(1.65,.085,i*Math.PI/3,.17,led);
      rimLight.intensity = 1.6;
      fillLight.intensity = .8;
    }
    this.scene.add(this._stageGroup);
  }

  /**
   * Toggles CSS loading state on the holder.
   * @param {boolean} loading
   * @private
   */
  _setLoadingState(loading) {
    this.container?.classList.toggle("cr-cart-preview-loading", loading);
  }

  /**
   * Instantly visible low-poly stand-in while the GLTF downloads/parses.
   * @private
   */
  _showPlaceholder() {
    this._clearPlaceholder();

    const group = new THREE.Group();
    group.name = "CartPlaceholder";
    group.userData.isPlaceholder = true;

    const geo = new THREE.BoxGeometry(1.35, 1.05, 1.85);
    const mat = new THREE.MeshStandardMaterial({
      color: this._neonHex,
      emissive: this._neonHex,
      emissiveIntensity: 1.15,
      metalness: 0.55,
      roughness: 0.16,
      toneMapped: false,
    });
    applyPreviewPlaceholderColor(mat, this._neonHex);

    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    centerCartGroup(group);
    this._captureShowroomRestPosition(group);

    this._placeholderGroup = group;
    this._placeholderMat = mat;
    this.cartGroup = group;
    this._gltfReady = false;
    this.scene?.add(group);

    this._applySpinRotation();

    if (this.camera && this.renderer) {
      const { width, height } = this._getContentSize();
      frameCartInCamera(this.camera, group, width / height, this._zoomMultiplier, this._cameraElevation, this._lookAtYRatio);
    }
  }

  /** @private */
  _applySpinRotation() {
    this._applyPresentationPose();
  }

  /**
   * Applies the one authoritative presentation pose for the preview cart.
   * The fake ram owns the pose at full feint weight; its prep/recovery blend
   * cursor life out and back in so neither animation can snap the other.
   * @private
   */
  _applyPresentationPose() {
    if (!this.cartGroup) return;
    const pointerWeight = 1 - this._showroomFeintWeight;
    this.cartGroup.position.copy(this._showroomRestPosition);
    this.cartGroup.rotation.set(
      this._showroomLean + this._pointerLean * pointerWeight,
      this._spinY + this._showroomYawOffset + this._pointerYaw * pointerWeight,
      this._showroomLean * 0.18,
    );
    if (this._menuChassis) {
      const yaw = this.cartGroup.rotation.y;
      this._menuChassis.quaternion.copy(this.cartGroup.quaternion).invert()
        .multiply(this._levelYaw.setFromAxisAngle(this._showroomUp, yaw));
    }
  }

  /**
   * Sets the normalized pointer target for an opted-in presentation surface.
   * Customize never calls this API, so its preview keeps the exact old pose.
   * @param {number} normalizedX
   * @param {number} normalizedY
   */
  setPointerParallax(normalizedX, normalizedY) {
    if (this._motionQuery?.matches) {
      this.resetPointerParallax({ immediate: true });
      return;
    }
    const x = THREE.MathUtils.clamp(Number(normalizedX) || 0, -1, 1);
    const y = THREE.MathUtils.clamp(Number(normalizedY) || 0, -1, 1);
    this._pointerTargetYaw = x * POINTER_MAX_YAW;
    this._pointerTargetLean = y * POINTER_MAX_LEAN;
    this._pointerActive = true;
  }

  /**
   * Clears the menu pointer target. Immediate resets cover hidden/suspended
   * surfaces; normal leaves use the deliberately slower return damping.
   * @param {{ immediate?: boolean }} [options]
   */
  resetPointerParallax({ immediate = false } = {}) {
    this._pointerTargetYaw = 0;
    this._pointerTargetLean = 0;
    this._pointerActive = false;
    if (!immediate) return;
    this._pointerYaw = 0;
    this._pointerLean = 0;
    this._applyPresentationPose();
  }

  /** @param {number} dtSec @private */
  _advancePointerParallax(dtSec) {
    if (this._motionQuery?.matches) {
      this.resetPointerParallax({ immediate: true });
      return;
    }
    const tau = this._pointerActive ? POINTER_FOLLOW_TAU_SEC : POINTER_RETURN_TAU_SEC;
    this._pointerYaw = dampTo(this._pointerYaw, this._pointerTargetYaw, dtSec, tau);
    this._pointerLean = dampTo(this._pointerLean, this._pointerTargetLean, dtSec, tau);
    if (!this._pointerActive
      && Math.abs(this._pointerYaw) < 0.00001
      && Math.abs(this._pointerLean) < 0.00001) {
      this._pointerYaw = 0;
      this._pointerLean = 0;
    }
    this._applyPresentationPose();
  }

  /**
   * Enables or disables auto-rotation of the cart preview.
   * When disabled, the cart resets to face forward.
   *
   * @param {boolean} isEnabled
   */
  setAutoRotate(isEnabled) {
    this._autoRotate = Boolean(isEnabled);
    if (!this._autoRotate) {
      this._spinY = Math.PI + 0.37;
      this._applySpinRotation();
    }
  }

  /**
   * Zooms the cart by adjusting camera distance. 1.0 = default, >1 = tighter.
   * Triggers an immediate camera re-frame when a cart mesh is mounted unless
   * `{ animate: true }` is requested.
   *
   * @param {number} multiplier
   * @param {{ animate?: boolean }} [options]
   */
  setZoom(multiplier, { animate = false } = {}) {
    const nextMultiplier = Number.isFinite(multiplier) ? Math.max(multiplier, 0.01) : 1;
    const currentMultiplier = this._zoomMultiplier;
    const currentTarget = this._zoomTransition?.to ?? currentMultiplier;
    if (animate && Math.abs(currentTarget - nextMultiplier) < 0.0001) return;

    this._zoomTransition = null;
    const canAnimate = animate
      && !this._motionQuery?.matches
      && this.cartGroup
      && this.camera
      && this.renderer
      && Math.abs(currentMultiplier - nextMultiplier) >= 0.0001;

    if (canAnimate) {
      this._zoomTransition = {
        from: currentMultiplier,
        to: nextMultiplier,
        elapsedMs: 0,
      };
      return;
    }

    this._zoomMultiplier = nextMultiplier;
    this._frameCartAtZoom(nextMultiplier);
  }

  /**
   * Frame the cart and the turntable together on the main menu.
   *
   * @param {{ animate?: boolean }} [options]
   */
  setHeroPose(options = {}) {
    this.setAutoRotate(false);
    this.setZoom(1.21, options);
  }

  /**
   * Raises or restores the preview camera elevation (e.g. BASKET tab vs default tabs).
   *
   * @param {number} [elevation=CAMERA_ELEVATION]
   * @param {{ animate?: boolean, lookAtYRatio?: number }} [options]
   */
  setCameraElevation(elevation = CAMERA_ELEVATION, { animate = false, lookAtYRatio } = {}) {
    const nextElev = Number.isFinite(elevation) ? elevation : CAMERA_ELEVATION;
    const nextY = Number.isFinite(lookAtYRatio) ? lookAtYRatio : LOOK_AT_Y_RATIO;
    const targetElev = this._elevationTransition?.toElev ?? this._cameraElevation;
    const targetY = this._elevationTransition?.toY ?? this._lookAtYRatio;
    if (animate && Math.abs(targetElev - nextElev) < 0.0001 && Math.abs(targetY - nextY) < 0.0001) return;

    this._elevationTransition = null;
    const canAnimate = animate
      && !this._motionQuery?.matches
      && this.cartGroup
      && this.camera
      && this.renderer
      && (Math.abs(this._cameraElevation - nextElev) >= 0.0001 || Math.abs(this._lookAtYRatio - nextY) >= 0.0001);

    if (canAnimate) {
      this._elevationTransition = {
        fromElev: this._cameraElevation,
        toElev: nextElev,
        fromY: this._lookAtYRatio,
        toY: nextY,
        elapsedMs: 0,
      };
      return;
    }

    this._cameraElevation = nextElev;
    this._lookAtYRatio = nextY;
    this._frameCartAtZoom(this._zoomMultiplier);
  }

  /**
   * Raised, slightly closer rotating pose for the BASKET customization tab so the
   * full basket interior reads clearly without changing other tabs.
   *
   * @param {{ animate?: boolean }} [options]
   */
  setBasketPose(options = {}) {
    this.setAutoRotate(true);
    this.setCameraElevation(BASKET_CAMERA_ELEVATION, { ...options, lookAtYRatio: BASKET_LOOK_AT_Y_RATIO });
    this.setZoom(1.22, options);
  }

  /** @param {number} elapsedMs @private */
  _advanceElevationTransition(elapsedMs) {
    const transition = this._elevationTransition;
    if (!transition) return;
    transition.elapsedMs = Math.min(transition.elapsedMs + Math.max(elapsedMs, 0), ZOOM_TRANSITION_MS);
    const progress = previewEase(transition.elapsedMs / ZOOM_TRANSITION_MS);
    this._cameraElevation = THREE.MathUtils.lerp(transition.fromElev, transition.toElev, progress);
    this._lookAtYRatio = THREE.MathUtils.lerp(transition.fromY, transition.toY, progress);
    this._frameCartAtZoom(this._zoomMultiplier);
    if (transition.elapsedMs >= ZOOM_TRANSITION_MS) {
      this._cameraElevation = transition.toElev;
      this._lookAtYRatio = transition.toY;
      this._elevationTransition = null;
      this._frameCartAtZoom(this._zoomMultiplier);
    }
  }

  /** @private */
  _frameCartAtZoom(multiplier) {
    if (!this.cartGroup || !this.camera || !this.renderer) return;
    const { width, height } = this._getContentSize();
    frameCartInCamera(this.camera, this.cartGroup, width / height, multiplier, this._cameraElevation, this._lookAtYRatio);
  }

  /**
   * Advances the presentation-only camera transition without changing cart state.
   *
   * @param {number} elapsedMs
   * @private
   */
  _advanceZoomTransition(elapsedMs) {
    const transition = this._zoomTransition;
    if (!transition) return;

    transition.elapsedMs = Math.min(
      transition.elapsedMs + Math.max(elapsedMs, 0),
      ZOOM_TRANSITION_MS,
    );
    const progress = previewEase(transition.elapsedMs / ZOOM_TRANSITION_MS);
    this._zoomMultiplier = THREE.MathUtils.lerp(transition.from, transition.to, progress);
    this._frameCartAtZoom(this._zoomMultiplier);

    if (transition.elapsedMs >= ZOOM_TRANSITION_MS) {
      this._zoomMultiplier = transition.to;
      this._zoomTransition = null;
      this._frameCartAtZoom(this._zoomMultiplier);
    }
  }

  /**
   * Samples the menu gestures and mock charge. It is presentation only:
   * no gameplay rigid body is touched, and the velocity passed to wheel/caster
   * cosmetics is derived from this visible trajectory rather than simulation.
   *
   * @param {number} elapsedMs Time since this menu showcase mounted.
   * @returns {boolean} Only the mock charge counts as a feint for diagnostics.
   */
  applyShowroomFeint(elapsedMs) {
    if (!this.cartGroup) return false;
    if (this._motionQuery?.matches) {
      this.resetShowroomFeint();
      return false;
    }
    const phaseMs = ((elapsedMs % SHOWROOM_FEINT_CYCLE_MS) + SHOWROOM_FEINT_CYCLE_MS) % SHOWROOM_FEINT_CYCLE_MS;
    const prepEndMs = SHOWROOM_FEINT_START_MS + SHOWROOM_FEINT_PREP_MS;
    const ramEndMs = prepEndMs + SHOWROOM_FEINT_RAM_MS;
    const recoverEndMs = ramEndMs + SHOWROOM_FEINT_RECOVER_MS;
    const charging = phaseMs >= SHOWROOM_FEINT_START_MS && phaseMs < recoverEndMs;

    let cameraPush = 0;
    let lean = 0;
    let yawOffset = 0;
    let feintWeight = 0;
    if (!charging) {
      // Turn first, then lean in. Mirror the glance on the next pass.
      const glance = gesture(phaseMs, 950, 1560, 2190, 3080);
      const peek = gesture(phaseMs, 1320, 1920, 2130, 2770);
      const nod = gesture(phaseMs, 4910, 5180, 5200, 5520)
        + 0.62 * gesture(phaseMs, 5520, 5740, 5760, 6130);
      const shift = gesture(phaseMs, 13300, 13750, 13820, 14350)
        - 0.65 * gesture(phaseMs, 14350, 14700, 14750, 15450);
      if (!glance && !nod && !shift) {
        this.resetShowroomFeint();
        return false;
      }
      const direction = Math.floor(elapsedMs / SHOWROOM_FEINT_CYCLE_MS) % 2 ? -1 : 1;
      yawOffset = direction * (0.19 * glance - 0.105 * shift);
      lean = -0.046 * peek + 0.078 * nod + 0.033 * shift;
      cameraPush = 0.032 * peek + 0.012 * nod;
    } else if (phaseMs < prepEndMs) {
      const p = easeInOutCubic((phaseMs - SHOWROOM_FEINT_START_MS) / SHOWROOM_FEINT_PREP_MS);
      cameraPush = -0.018 * p;
      lean = 0.055 * p;
      yawOffset = -0.05 * p;
      feintWeight = p;
    } else if (phaseMs < ramEndMs) {
      const p = easeInOutCubic((phaseMs - prepEndMs) / SHOWROOM_FEINT_RAM_MS);
      cameraPush = THREE.MathUtils.lerp(-0.018, 0.085, p);
      lean = THREE.MathUtils.lerp(0.055, -0.105, p);
      yawOffset = THREE.MathUtils.lerp(-0.05, 0.075, p);
      feintWeight = 1;
    } else {
      const p = easeInOutCubic((phaseMs - ramEndMs) / SHOWROOM_FEINT_RECOVER_MS);
      cameraPush = THREE.MathUtils.lerp(0.085, 0, p);
      lean = THREE.MathUtils.lerp(-0.105, 0, p);
      yawOffset = THREE.MathUtils.lerp(0.075, 0, p);
      feintWeight = 1 - p;
    }

    const yaw = this._spinY + yawOffset;
    this._showroomForward.set(0, 0, -1).applyAxisAngle(this._showroomUp, yaw);
    // * `cartGroup.position` is the GLTF centering transform (see centerCartGroup),
    // * not a presentation parent. Keep it exact and sell the surge as a small camera
    // * push, otherwise the origin-framed preview throws the whole cart offscreen.
    this._showroomYawOffset = yawOffset;
    this._showroomLean = lean;
    this._showroomFeintWeight = feintWeight;
    this._applyPresentationPose();
    this._showroomCameraPush = cameraPush;

    const dtSec = this._showroomLastMs > 0
      ? Math.min(Math.max((elapsedMs - this._showroomLastMs) * 0.001, 1 / 240), 0.05)
      : 1 / 30;
    const linvelWorld = this._showroomLinvel.set(0, 0, 0);
    if (this._showroomAnimating) {
      linvelWorld.copy(this._showroomForward).multiplyScalar(
        (cameraPush - this._showroomLastCameraPush) / dtSec,
      );
    }
    const yawSpeed = this._showroomAnimating ? (yaw - this._showroomLastYaw) / dtSec : 0;
    const angvelWorld = this._showroomAngvel.set(0, yawSpeed, 0);
    if (this._usesRaveGltf) {
      updateRaveGltfCartVisuals(this.cartGroup, linvelWorld, dtSec, angvelWorld);
    }
    this._showroomLastPosition.copy(this.cartGroup.position);
    this._showroomLastYaw = yaw;
    this._showroomLastMs = elapsedMs;
    this._showroomLastCameraPush = cameraPush;
    this._showroomAnimating = true;
    return charging;
  }

  /** Restores the exact hero pose and releases presentation-only wheel/caster state. */
  resetShowroomFeint() {
    if (!this.cartGroup || !this._showroomAnimating) return;
    const hadCameraPush = this._showroomCameraPush !== 0;
    this._showroomYawOffset = 0;
    this._showroomLean = 0;
    this._showroomFeintWeight = 0;
    this._applyPresentationPose();
    if (this._usesRaveGltf) resetRaveGltfCartVisualState(this.cartGroup);
    this._showroomLastMs = 0;
    this._showroomCameraPush = 0;
    this._showroomLastCameraPush = 0;
    this._showroomAnimating = false;
    if (hadCameraPush && this._motionQuery?.matches) this._frameCartAtZoom(this._zoomMultiplier);
  }

  /** @param {THREE.Group} group @private */
  _captureShowroomRestPosition(group) {
    this._menuChassis = this.container?.id === "cr-menu-cart-holder" ? groundMenuWheels(group) : null;
    this._showroomRestPosition.copy(group.position);
    this._showroomLastPosition.copy(group.position);
    this._showroomLastYaw = this._spinY;
    this._showroomLastMs = 0;
    this._showroomCameraPush = 0;
    this._showroomLastCameraPush = 0;
    this._showroomAnimating = false;
    this._showroomYawOffset = 0;
    this._showroomLean = 0;
    this._showroomFeintWeight = 0;
  }

  /**
   * @private
   */
  _clearPlaceholder() {
    if (!this._placeholderGroup) return;

    if (this.cartGroup === this._placeholderGroup) {
      this.cartGroup = null;
    }

    this.scene?.remove(this._placeholderGroup);
    this._placeholderGroup.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry?.dispose?.();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) m?.dispose?.();
    });

    this._placeholderGroup = null;
    this._placeholderMat = null;
  }

  /**
   * @private
   */
  _disposeCurrentCart() {
    this._clearUniform();
    if (!this.cartGroup) return;

    if (this._usesRaveGltf) {
      removeThemedBasketFromCart(this.cartGroup);
      disposePreviewCartGltf(this.cartGroup);
    } else {
      disposeCartThemeResources(this.cartGroup);
      const disposedGeos = new Set();
      const disposedMats = new Set();
      this.cartGroup.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const ud = child.userData || {};
        if (ud.isSharedGeometry) return;
        if (child.geometry && !disposedGeos.has(child.geometry)) {
          disposedGeos.add(child.geometry);
          child.geometry.dispose?.();
        }
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m && !disposedMats.has(m) && !ud.isWheel) {
            disposedMats.add(m);
            m.dispose?.();
          }
        }
      });
    }

    this.scene?.remove(this.cartGroup);
    this.cartGroup = null;
    this._materialCache = null;
    this._gltfReady = false;
    this._usesRaveGltf = false;
  }

  /**
   * Sync rebuild for non-rave procedural themes.
   * @private
   */
  _rebuildProceduralCart() {
    this._clearPlaceholder();
    this._setLoadingState(false);
    this._disposeCurrentCart();

    const cart = buildCart(this._neonHex);
    applyCartTheme(cart, this._themeId, this._neonHex);
    applyCartPattern(cart, this._patternId, this._neonHex, { allowFoil: true });

    const theme = getCartTheme(this._themeId);
    if (theme.patternPolicy === "disable") {
      // * Pattern is baked into the CartFrame material — clear to "classic" to disable it.
      applyCartPattern(cart, "classic", this._neonHex, { allowFoil: true });
    }

    centerCartGroup(cart);
    this._captureShowroomRestPosition(cart);
    this._materialCache = buildCartThemeMaterialCache(cart);
    applyThemeColorToCache(this._materialCache, this._themeId, this._neonHex);

    this.cartGroup = cart;
    this._gltfReady = true;
    this._usesRaveGltf = false;
    this._mountUniform();
    this.scene?.add(cart);
    this._applySpinRotation();

    if (this.camera && this.renderer) {
      const { width, height } = this._getContentSize();
      frameCartInCamera(this.camera, cart, width / height, this._zoomMultiplier, this._cameraElevation, this._lookAtYRatio);
    }
  }

  /**
   * Loads/replaces the GLTF preview cart for the current theme (async — stale loads are ignored).
   * @private
   */
  async _rebuildCart() {
    if (!this.scene) return;

    if (this._isBuilding) {
      this._needsRebuild = true;
      return;
    }

    if (normalizeThemeId(this._themeId) !== "rave") {
      this._rebuildProceduralCart();
      return;
    }

    const seq = ++this._loadSeq;
    const themeId = this._themeId;
    const gltfCached = isPreviewGltfCached(themeId);
    /** @type {THREE.Group | null} */
    let retiringCart = null;

    if (this._gltfReady && this.cartGroup) {
      if (gltfCached) {
        retiringCart = this.cartGroup;
        this.cartGroup = null;
        this._materialCache = null;
        this._gltfReady = false;
        this._usesRaveGltf = false;
      } else {
        this._disposeCurrentCart();
      }
    }

    if (!this._placeholderGroup && !gltfCached) {
      this._showPlaceholder();
    }
    this._setLoadingState(!gltfCached);

    this._isBuilding = true;
    try {
      const cart = await loadPreviewCartGltf(themeId, this._sunglassesStyle);
      if (
        seq !== this._loadSeq
        || this._disposed
        || !this.scene
        || this._themeId !== themeId
      ) {
        disposePreviewCartGltf(cart);
        if (retiringCart) {
          this.scene.add(retiringCart);
          this.cartGroup = retiringCart;
          this._gltfReady = true;
        }
        this._isBuilding = false;
        if (this._needsRebuild) {
          this._needsRebuild = false;
          this._rebuildCart();
        }
        return;
      }

      // * Read color/pattern after await so syncCartPreviewLook() can update them while loading.
      this._materialCache = preparePreviewCartGltf(
        cart,
        themeId,
        this._neonHex,
        this._patternId,
      );
      centerCartGroup(cart);
      this._captureShowroomRestPosition(cart);
      this._clearUniform();

      this._clearPlaceholder();
      if (retiringCart) {
        removeThemedBasketFromCart(retiringCart);
        this.scene.remove(retiringCart);
        disposePreviewCartGltf(retiringCart);
      }
      this.cartGroup = cart;
      this._gltfReady = true;
      this._usesRaveGltf = true;
      this._mountUniform();
      this.scene.add(cart);
      this._applySpinRotation();
      this._applyNeonColor();
      this._setLoadingState(false);

      if (this.camera && this.renderer) {
        const { width, height } = this._getContentSize();
        frameCartInCamera(this.camera, cart, width / height, this._zoomMultiplier, this._cameraElevation, this._lookAtYRatio);
      }

      this._isBuilding = false;
      if (this._needsRebuild) {
        this._needsRebuild = false;
        this._rebuildCart();
      }
    } catch (err) {
      console.warn("[CartPreview] GLTF load failed — showing placeholder:", err);
      this._setLoadingState(false);
      if (this._placeholderMat) {
        applyPreviewPlaceholderColor(this._placeholderMat, this._neonHex);
      }
      this._isBuilding = false;
      if (this._needsRebuild) {
        this._needsRebuild = false;
        this._rebuildCart();
      }
    }
  }

  /**
   * Applies the current neon color to the cached theme materials and pattern overlay.
   * @private
   */
  _applyNeonColor() {
    if (!this._gltfReady) {
      if (this._placeholderMat) {
        applyPreviewPlaceholderColor(this._placeholderMat, this._neonHex);
      }
      return;
    }

    if (this._materialCache) {
      // * FIX-EMISSIVE — before the recolor, and unconditionally: the Customize screen switches
      // * pattern without rebuilding the cart, so a birth-set multiplier would go stale in both
      // * directions (classic→patterned and back).
      setEmissiveTrimMul(this._materialCache, this._patternId, this.cartGroup);
      applyThemeColorToCache(this._materialCache, this._themeId, this._neonHex);
    }
    if (this.cartGroup) {
      applyCartPattern(this.cartGroup, this._patternId, this._neonHex, { allowFoil: true });
    }
  }

  /**
   * Switches the preview cart theme (unknown ids fall back to default).
   *
   * @param {string} themeId
   */
  setTheme(themeId) {
    this._themeId = normalizeThemeId(themeId);
    this._rebuildCart();

    if (import.meta.env?.DEV) {
      console.debug("[CartPreview] setTheme:", themeId, "→", this._themeId);
    }
  }

  /**
   * Sets the player neon color shown on the cart.
   *
   * @param {number | string | null} hexOrNull — e.g. `0xff2bd6`, `"#ff2bd6"`, or `null` for default pink
   * @returns {number}
   */
  setColor(hexOrNull) {
    this._neonHex = hexOrNull == null ? 0xff2bd6 : parseHexColor(hexOrNull);
    this._applyNeonColor();

    if (import.meta.env?.DEV) {
      console.debug("[CartPreview] setColor:", hexOrNull, "→", `0x${this._neonHex.toString(16)}`);
    }

    return this._neonHex;
  }

  /**
   * Sets the wireframe pattern overlay id.
   *
   * @param {string} patternId
   */
  setPattern(patternId) {
    this._patternId = normalizePatternId(patternId);
    if (this._gltfReady && this.cartGroup) {
      applyCartPattern(this.cartGroup, this._patternId, this._neonHex, { allowFoil: true });
    }
  }

  /**
   * Sets the sunglasses "Mirror Finish" style applied to the rave GLTF face assembly.
   * The style is baked into the cloned GLTF instance materials, so changing it requires
   * a full cart rebuild. Callers that are about to trigger their own rebuild (e.g. via
   * {@link setTheme}) can pass `{ rebuild: false }` to just update the stored field.
   *
   * @param {string} styleId — SunglassesStyleDef id (unknown ids fall back to silver mirror)
   * @param {{ rebuild?: boolean }} [options]
   */
  setSunglassesStyle(styleId, { rebuild = true } = {}) {
    const resolved = resolveSunglassesStyle(styleId).id;
    const changed = resolved !== this._sunglassesStyle;
    this._sunglassesStyle = resolved;
    if (changed && rebuild) {
      this._rebuildCart();
    }

    if (import.meta.env?.DEV) {
      console.debug("[CartPreview] setSunglassesStyle:", styleId, "→", this._sunglassesStyle, "rebuild=", rebuild);
    }
  }

  async patternSamples(hex) {
    if (this._disposed || !this.renderer) return [];
    if (this._samples?.hex !== hex) {
      this._samples = { hex, tiles:renderPatternSamples(this.renderer, hex) };
    }
    return this._samples.tiles;
  }

  _clearUniform() {
    this._rig?.dispose();
    this._rig = null;
  }

  _mountUniform() {
    if (!this.cartGroup || !this._gltfReady) return;
    this._clearUniform();
    if (this._uniform) {
      // The preview loop owns idle motion so the preference can change without remounting the uniform.
      this._rig = createCupActor("player", { isRave:this._usesRaveGltf, uniform:this._uniform, tag:false });
      this.cartGroup.add(this._rig.group);
    }
    if (replacesCargo(this._uniform)) {
      delete this.cartGroup.userData._themedBasketMountSeq;
      removeThemedBasketFromCart(this.cartGroup);
    } else {
      syncPreviewBasketOnCart(this.cartGroup, this._basketId);
    }
  }

  setUniform(uniform = "") {
    if (uniform === this._uniform) return;
    this._uniform = uniform;
    this._mountUniform();
  }

  setBasket(basketId) {
    this._basketId = normalizeBasketId(basketId);
    if (this._gltfReady && this.cartGroup && !replacesCargo(this._uniform)) {
      syncPreviewBasketOnCart(this.cartGroup, this._basketId);
    }
  }

  getCurrentTheme() {
    return getCartTheme(this._themeId);
  }

  /**
   * @returns {string}
   */
  getCurrentThemeId() {
    return this._themeId;
  }

  /**
   * Stops the loop and releases GPU/DOM resources.
   */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }

    this._clearUniform();
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;

    if (this._usesRaveGltf && this.cartGroup) {
      removeThemedBasketFromCart(this.cartGroup);
      disposePreviewCartGltf(this.cartGroup);
      this.scene?.remove(this.cartGroup);
    } else {
      this._clearPlaceholder();
      if (this.cartGroup) this._disposeCurrentCart();
    }
    this._loadSeq += 1;
    this.cartGroup = null;
    this._materialCache = null;
    this._gltfReady = false;
    this._usesRaveGltf = false;

    this.container?.classList.remove("cr-cart-preview-loading");

    this._disposeObjectGroup(this._stageGroup);
    this._tireShadows.length = 0;
    this._menuChassis = null;

    this._disposeEnvironment?.();
    this._disposeEnvironment = null;

    if (this._ownsRenderer) this.renderer?.dispose();

    if (this._ownsRenderer && this.renderer?.domElement?.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }

    this.container = null;
    this.renderer = null;
    this._ownsRenderer = false;
    this.scene = null;
    this.camera = null;
    this._stageGroup = null;
    this.view = null;
    this._samples = null;
  }

  /**
   * Releases geometries/materials for a scene subtree (stage only).
   * @param {THREE.Object3D | null} group
   * @private
   */
  _disposeObjectGroup(group) {
    if (!group) return;

    const geometries = new Set();
    const materials = new Set();

    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry) geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat) materials.add(mat);
      }
    });

    for (const geo of geometries) geo.dispose();
    for (const mat of materials) mat.dispose();
    this.scene?.remove(group);
  }

  /**
   * Drawable area inside the holder — matches the absolutely positioned canvas inset.
   * @returns {{ width: number, height: number }}
   * @private
   */
  _getContentSize() {
    if (!this.container) return { width: 1, height: 1 };

    const canvas = this.renderer?.domElement;
    if (canvas?.parentElement === this.container) {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0) return { width: w, height: h };
    }

    const style = getComputedStyle(this.container);
    const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);

    return {
      width: Math.max(this.container.clientWidth - padX, 1),
      height: Math.max(this.container.clientHeight - padY, 1),
    };
  }

  /**
   * Sizes the drawing buffer to the canvas element's laid-out CSS box.
   * @private
   */
  _syncCanvasLayout() {
    if (!this.renderer || !this.camera) return;

    const { width, height } = this._getContentSize();
    this._resizeTo(width, height);
  }

  /**
   * @param {number} width
   * @param {number} height
   * @private
   */
  _resizeTo(width, height) {
    if (!this.renderer || !this.camera) return;

    const w = Math.max(width, 1);
    const h = Math.max(height, 1);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this._ownsRenderer) this.renderer.setSize(w, h, false);

    if (this.cartGroup) {
      const target = frameCartInCamera(this.camera, this.cartGroup, w / h, this._zoomMultiplier, this._cameraElevation, this._lookAtYRatio);
      if (this._showroomCameraPush !== 0) {
        this.camera.position.sub(target).multiplyScalar(1 - this._showroomCameraPush).add(target);
      }
    }
  }

  /**
   * Pauses the preview rendering loop when UI is hidden.
   */
  pause() {
    this._paused = true;
    if (this._rafId != null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  /**
   * Resumes the preview rendering loop when UI is shown.
   */
  resume() {
    if (!this._paused || this._disposed) return;
    this._paused = false;
    this._syncCanvasLayout();
    this._lastFrameTime = performance.now();
    if (this._rafId == null) {
      this._rafId = requestAnimationFrame(this._tick);
    }
  }

  /** @private */
  _tick(now) {
    if (this._disposed || this._paused) return;

    // * Skip rendering when match is running or container is hidden/detached from DOM.
    const currentPhase = gameStore.getState().roundPhase;
    if (currentPhase !== RoundPhase.LOBBY) {
      this._rafId = requestAnimationFrame(this._tick);
      return;
    }

    if (this.container) {
      const isDetached = !document.body.contains(this.container);
      const isZeroBox = this.container.offsetWidth === 0 && this.container.offsetHeight === 0;
      if (isDetached || isZeroBox) {
        this._rafId = requestAnimationFrame(this._tick);
        return;
      }
    }

    const dt = Math.max(0, Math.min((now - this._lastFrameTime) * 0.001, 0.05));
    this._lastFrameTime = now;
    const reduced = this._motionQuery?.matches;

    if (this.view) {
      this.view.update(dt);
      this._spinY = this.view.now.yaw;
      this._applySpinRotation();
    } else if (this._autoRotate && !reduced) {
      this._spinY += ROTATION_SPEED_RAD_PER_SEC * dt;
      this._applySpinRotation();
    }

    if (reduced) this.resetShowroomFeint();
    const lensStep = reduced ? ZOOM_TRANSITION_MS : dt * 1000;
    this._advanceZoomTransition(lensStep);
    this._advanceElevationTransition(lensStep);
    this._advancePointerParallax(dt);
    if (this.view) {
      this._stageGroup.rotation.y = this._spinY;
      this.view.place(this.camera);
    }
    if (!reduced) {
      this._rig?.update(dt, now * .001);
      tickPreviewBasket(this.cartGroup, dt);
    }
    this._updateTireShadows();

    if (this.renderer && this.scene && this.camera) {
      this._drawPreview(this.renderer);
    }

    this._rafId = requestAnimationFrame(this._tick);
  }

  /** @private @param {THREE.WebGLRenderer} renderer */
  _drawPreview(renderer) {
    // The first complete cart can take a second to link. Keep the UI responsive
    // while the driver works. The normal tick still owns visibility and drawing.
    if (this._ownsRenderer && this._gltfReady && this._previewWarm === "cold") {
      this._previewWarm = "pending";
      const markReady = () => {
        if (this.renderer === renderer) this._previewWarm = "ready";
      };
      renderer.compileAsync(this.scene, this.camera).then(markReady, markReady);
    }
    if (this._previewWarm !== "pending") renderer.render(this.scene, this.camera);
  }

  /** @private */
  _updateTireShadows() {
    for (let i = 0; i < this._tireShadows.length; i++) {
      const shadow = this._tireShadows[i];
      const hub = this.cartGroup?.userData.cartVisual?.casters?.[i]?.rollPivot;
      shadow.visible = !!hub;
      if (hub) {
        hub.getWorldPosition(shadow.position);
        shadow.position.y = 0.01;
      }
    }
  }
}
