/**
 * Motion blur driver. Decides when, how much and around which carts to blur.
 * The Ultra pass in src/webgpu/motionBlurTsl.js reads the values it writes.
 * No WebGPU import here, so the settings screen and WebGL tiers can load it.
 */
import * as THREE from "three";
import { settingsStore } from "../stores/settingsStore.js";
import { getDebugParams } from "../utils/debugParams.js";
import { getQualityTier } from "../utils/qualityMode.js";

/** Exposure in seconds at full intensity. Blur length is image speed times exposure, at any frame rate. */
export const MOTION_BLUR = {
  drive: 0.007,
  boost: 0.014,
  drift: 0.008,
  impact: 0.013,
  max: 0.028,
  /** Share of camera turning, tilting and zoom that still blurs. */
  turn: 0.25,
  /** Longest blur as a share of screen height, at full intensity. */
  reach: 0.05,
  /** The followed cart stays sharp inside this radius in metres, fading out to `clear`. */
  sharp: 1.5,
  clear: 2.7,
  /** Rival carts use their own motion inside this radius, at reduced strength. */
  rival: 2.2,
  rivalShare: 0.5,
};
export const MAX_CARTS = 4;

let cachedMatchMedia = globalThis.matchMedia;
let motionQuery = cachedMatchMedia?.("(prefers-reduced-motion: reduce)");

function isReducedMotion() {
  if (globalThis.matchMedia !== cachedMatchMedia) {
    cachedMatchMedia = globalThis.matchMedia;
    motionQuery = cachedMatchMedia?.("(prefers-reduced-motion: reduce)");
  }
  return Boolean(motionQuery?.matches);
}

/** The player's choice. Reduced motion and steady camera always win. */
export function motionBlurChoice() {
  const { motionBlur, motionBlurStrength, steadyCamera } = settingsStore.getState();
  const reduced = isReducedMotion();
  const steady = Boolean(steadyCamera);
  return { reduced, steadyCamera: steady, enabled: !reduced && !steady && motionBlur, intensity: motionBlurStrength / 100 };
}

/** Whether Ultra should include the pass. Everything else never builds it. */
export function wantsMotionBlur(tier = getQualityTier()) {
  const { ablate } = getDebugParams();
  return tier === "ultra" && !ablate.has("motionblur") && !ablate.has("all") && motionBlurChoice().enabled;
}

/** Adds or removes the pass. Call from menus and tier changes, never from a driving frame. */
export function syncMotionBlur(composer, tier = getQualityTier()) {
  if (composer?.motionBlur) composer.motionBlur.enabled = wantsMotionBlur(tier);
}

const ease = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);
const unit = v => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** Tracks the last drawn camera and turns it into reprojection matrices. */
export class MotionBlurState {
  constructor() {
    /** Multiplies the per-frame image motion. Zero skips every pixel. */
    this.scale = 0;
    this.reach = 0;
    /** Current clip space to last frame's clip space. */
    this.full = new THREE.Matrix4();
    /** The same with the camera's turn and zoom removed. */
    this.travel = new THREE.Matrix4();
    /** View-space cart centres. w is 0 for unused, 1 for a rival, 2 for the followed cart. */
    this.carts = Array.from({ length: MAX_CARTS }, () => new THREE.Vector4());
    this.boost = this.drift = this.impact = 0;
    this.gate = 0;
    this.ready = false;
    this.lastAt = 0;
    this.lastView = new THREE.Matrix4();
    this.lastProjection = new THREE.Matrix4();
    this.lastPosition = new THREE.Vector3();
    this.lastRotation = new THREE.Quaternion();
    this.lastFov = 0;
    this.lastAspect = 1;
    this.lastCarts = Array.from({ length: MAX_CARTS }, () => new THREE.Vector3(NaN, NaN, NaN));
    this.position = new THREE.Vector3();
    this.rotation = new THREE.Quaternion();
    this.size = new THREE.Vector3();
    this.toWorld = new THREE.Matrix4();
    this.scratch = new THREE.Matrix4();
  }

  /** Forget the last frame. The next one draws sharp. */
  reset() {
    this.ready = false;
    this.gate = 0;
    this.scale = 0;
  }

  /**
   * Call once for each drawn frame, just before drawing.
   * @param {THREE.PerspectiveCamera} camera
   * @param {null | {now: number, active: boolean, carts?: any[], focus?: number, pace?: number, boost?: boolean, drift?: number, impact?: number}} drive
   *   null for menus, warm-up and cinematics.
   * @param {number} intensity 0 to 1
   */
  update(camera, drive, intensity) {
    camera.updateMatrixWorld();
    camera.matrixWorld.decompose(this.position, this.rotation, this.size);
    const now = drive?.now ?? 0;
    const dt = (now - this.lastAt) / 1000;
    const active = Boolean(drive?.active) && intensity > 0;
    const continuous = this.ready && dt > 0 && dt < 0.1 && !this.isCut(camera, dt);

    if (active && continuous) {
      this.boost = ease(this.boost, drive.boost ? 1 : 0, drive.boost ? 10 : 5, dt);
      this.drift = ease(this.drift, unit(drive.drift), 7, dt);
      this.impact = ease(this.impact, unit(drive.impact), drive.impact > this.impact ? 40 : 9, dt);
      this.gate = ease(this.gate, 1, 9, dt);
      const m = MOTION_BLUR;
      // Use the chase lens's filtered cart speed. Camera rotation alone should
      // not smear the arena at a standstill. A hit can still move the view.
      const moving = (m.drive + m.boost * this.boost + m.drift * this.drift) * unit(drive.pace ?? 1);
      const exposure = Math.min(m.max, moving + m.impact * this.impact);
      // An exposure longer than the frame extrapolates the same motion.
      this.scale = exposure < 1e-5 ? 0 : exposure * intensity * this.gate / Math.max(dt, 1 / 500);
      this.reach = m.reach * intensity;
      this.reproject(camera);
      this.placeCarts(camera, drive, dt);
    } else {
      this.scale = this.gate = 0;
      this.boost = this.drift = this.impact = 0;
      if (active) this.placeCarts(camera, drive, Math.max(dt, 0));
    }

    this.ready = active;
    this.lastAt = now;
    this.lastView.copy(camera.matrixWorldInverse);
    this.lastProjection.copy(camera.projectionMatrix);
    this.lastPosition.copy(this.position);
    this.lastRotation.copy(this.rotation);
    this.lastFov = camera.fov;
    this.lastAspect = camera.aspect || 1;
  }

  /** The chase camera never moves, turns or zooms this fast between two frames of one shot. */
  isCut(camera, dt) {
    return this.position.distanceTo(this.lastPosition) > 0.6 + 90 * dt
      || this.rotation.angleTo(this.lastRotation) > 0.08 + 9 * dt
      || Math.abs(camera.fov - this.lastFov) > 1 + 160 * dt
      || Math.abs((camera.aspect || 1) - this.lastAspect) > 0.01;
  }

  reproject(camera) {
    const inverse = this.toWorld.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.full.multiplyMatrices(this.lastProjection, this.lastView).multiply(inverse);
    // Last frame's position with this frame's direction and lens.
    this.scratch.makeRotationFromQuaternion(this.rotation).setPosition(this.lastPosition).invert();
    this.travel.multiplyMatrices(camera.projectionMatrix, this.scratch).multiply(inverse);
  }

  placeCarts(camera, drive, dt) {
    for (let i = 0; i < MAX_CARTS; i += 1) {
      const cart = drive.carts?.[i], at = cart?.mesh?.position;
      const target = this.carts[i], last = this.lastCarts[i];
      if (!at || !cart.mesh.visible) {
        target.w = 0;
        last.setScalar(NaN);
        continue;
      }
      // A respawned rival has no usable motion for one frame. NaN also fails this test.
      const steady = last.distanceTo(at) < 0.6 + 90 * dt;
      last.copy(at);
      target.set(at.x, at.y, at.z, 1).applyMatrix4(camera.matrixWorldInverse);
      target.w = i === drive.focus ? 2 : steady ? 1 : 0;
    }
  }
}

const drive = { now: 0, active: false, carts: /** @type {any[]} */ ([]), focus: -1, pace: 0, boost: false, drift: 0, impact: 0 };

/**
 * Hands one driving frame to the pass. A frame drawn without this call stays sharp.
 * @param {any} composer
 * @param {THREE.PerspectiveCamera} camera
 * @param {any[]} carts
 * @param {{ now: number, running: boolean, pulse?: {until: number, durationMs: number, strength: number} | null }} frame
 */
export function driveMotionBlur(composer, camera, carts, { now, running, pulse }) {
  const blur = composer?.motionBlur;
  if (!blur?.enabled) return;
  const view = camera.userData;
  const follow = view.followState;
  const focus = follow?.slot ?? -1;
  const cart = carts[focus];
  drive.now = now;
  // Respawn and countdown swoops blend between two shots. Keep them sharp.
  drive.active = Boolean(running && follow && view.cameraMode === "follow" && !view.cinematicState
    && !follow.transition && cart && !cart.respawnAtMs && !cart.isShattering);
  drive.carts = drive.active ? carts : [];
  drive.focus = focus;
  drive.pace = unit(follow?.pace);
  drive.boost = cart?.ramBoostActiveUntilMs > now && !cart.isChargingBoost;
  drive.drift = cart?.driftMix ?? 0;
  drive.impact = pulse && pulse.until > now ? pulse.strength * (pulse.until - now) / pulse.durationMs : 0;
  blur.next = drive;
}
