import * as THREE from "three";

/**
 * lockerCamera.js — the Customize camera.
 *
 * Each tab has a shot. Buttons, drag, scroll and the controller move the goal,
 * and every value eases to it, so nothing jumps. A view that the player sets
 * stays put until they pick another tab or reset.
 */

/** Camera direction around the cart, in radians. The cart turns, not the camera. */
const AZIMUTH = 0.85;
/** Cart yaw that points its face straight at the camera. */
const FRONT = Math.PI + AZIMUTH;
/** Middle of the cart and turntable. */
const CENTER_Y = 1.05;
const MIN_PITCH = 0.04;
const MAX_PITCH = 1.25;
const MIN_ZOOM = 0.85;
const MAX_ZOOM = 2.4;
const IDLE_SPIN = 0.21;
/** Seconds to ease: following a finger, one button press, and a change of shot. */
const FOLLOW = 0.05;
const STEP = 0.16;
const TRAVEL = 0.3;

/**
 * `yaw` turns the cart, `y` and `z` are the point to look at in cart space, and
 * `spin` keeps the turntable moving. Shots of one part hold still instead.
 */
export const LOCKER_SHOTS = {
  whole: { yaw: Math.PI + 0.41, pitch: 0.295, zoom: 1, y: CENTER_Y, z: 0, spin: true },
  pattern: { yaw: FRONT - 1.05, pitch: 0.24, zoom: 1.2, y: 1.1, z: 0, spin: true },
  basket: { yaw: Math.PI + 0.41, pitch: 0.6, zoom: 1.2, y: 1.35, z: 0, spin: true },
  sunglasses: { yaw: FRONT - 0.32, pitch: 0.16, zoom: 1.6, y: 1.3, z: -0.6, spin: false },
  wheels: { yaw: FRONT - 0.95, pitch: 0.1, zoom: 1.3, y: 1.1, z: 0, spin: false },
  grips: { yaw: AZIMUTH + 0.5, pitch: 0.42, zoom: 1.6, y: 1.75, z: 0.6, spin: false },
};

const CHANNELS = /** @type {const} */ (["yaw", "pitch", "zoom", "y", "z"]);

export class LockerCamera {
  /** @param {() => boolean} reducedMotion */
  constructor(reducedMotion) {
    this._reducedMotion = reducedMotion;
    this._shot = LOCKER_SHOTS.whole;
    this._ease = TRAVEL;
    this._spin = false;
    this._rate = { yaw: 0, pitch: 0, zoom: 0 };
    this._target = new THREE.Vector3();
    this.now = { yaw: 0, pitch: 0, zoom: 1, y: 0, z: 0 };
    this.goal = { ...this.now };
    this._speed = { yaw: 0, pitch: 0, zoom: 0, y: 0, z: 0 };
    this.show("whole", { snap: true });
  }

  /**
   * Move to a tab's shot by the shortest turn.
   * @param {string} name @param {{ snap?: boolean }} [options]
   */
  show(name, { snap = false } = {}) {
    this._shot = LOCKER_SHOTS[name] ?? LOCKER_SHOTS.whole;
    const { yaw, pitch, zoom, spin } = this._shot;
    const turn = 2 * Math.PI;
    this.goal.yaw = yaw + Math.round((this.now.yaw - yaw) / turn) * turn;
    this.goal.pitch = pitch;
    this.goal.zoom = zoom;
    this.hold();
    this._spin = spin && !this._reducedMotion();
    this._ease = TRAVEL;
    this._aim();
    if (snap) this._settle();
  }

  /**
   * Nudge the view. `follow` tracks a finger or stick closely; a button press eases.
   * @param {{ yaw?: number, pitch?: number, zoom?: number, follow?: boolean }} move
   *   `zoom` multiplies the current zoom.
   */
  move({ yaw = 0, pitch = 0, zoom = 1, follow = false }) {
    // Zooming alone keeps the turntable going.
    if (yaw || pitch) this._spin = false;
    this.goal.yaw += yaw;
    this.goal.pitch = THREE.MathUtils.clamp(this.goal.pitch + pitch, MIN_PITCH, MAX_PITCH);
    this.goal.zoom = THREE.MathUtils.clamp(this.goal.zoom * zoom, MIN_ZOOM, MAX_ZOOM);
    this._ease = follow ? FOLLOW : STEP;
    this._aim();
  }

  /**
   * Keep moving while a button or stick is held. Call with nothing to stop.
   * @param {{ yaw?: number, pitch?: number, zoom?: number }} [rate] per second, -1 to 1
   */
  hold({ yaw = 0, pitch = 0, zoom = 0 } = {}) {
    this._rate = { yaw, pitch, zoom };
  }

  /** Coast to a stop after a flick. @param {number} yawSpeed radians per second */
  release(yawSpeed) {
    if (this._reducedMotion()) return;
    this.goal.yaw += THREE.MathUtils.clamp(yawSpeed, -9, 9) * 0.22;
    this._ease = 0.22;
  }

  /** @param {number} dt seconds */
  update(dt) {
    // The first frame after opening can be stamped before the clock was reset.
    // Running the springs backwards or with non-finite dt would fling the cart around.
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    const { yaw, pitch, zoom } = this._rate;
    if (yaw || pitch || zoom) {
      this.move({ yaw: yaw * 2.4 * dt, pitch: pitch * 1.3 * dt, zoom: Math.exp(zoom * 1.1 * dt) });
    }
    if (this._spin) this.goal.yaw += IDLE_SPIN * dt;
    if (this._reducedMotion()) return this._settle();
    for (const key of CHANNELS) this._follow(key, dt);
  }

  /** Critically damped spring: starts and stops softly, never overshoots. @private */
  _follow(key, dt) {
    const omega = 2 / this._ease;
    const decay = Math.exp(-omega * dt);
    const offset = this.now[key] - this.goal[key];
    const push = (this._speed[key] + omega * offset) * dt;
    this._speed[key] = (this._speed[key] - omega * push) * decay;
    this.now[key] = this.goal[key] + (offset + push) * decay;
  }

  /** Drift from the shot's part back to the whole cart as the player zooms out. @private */
  _aim() {
    const { zoom, y, z } = this._shot;
    const near = zoom > 1 ? THREE.MathUtils.clamp((this.goal.zoom - 1) / (zoom - 1), 0, 1) : 1;
    this.goal.y = THREE.MathUtils.lerp(CENTER_Y, y, near);
    this.goal.z = z * near;
  }

  /** @private */
  _settle() {
    for (const key of CHANNELS) {
      this.now[key] = this.goal[key];
      this._speed[key] = 0;
    }
  }

  /** @param {THREE.PerspectiveCamera} camera */
  place(camera) {
    const { yaw, pitch, zoom, y, z } = this.now;
    // A fixed distance across outfits. Measuring a turning cart would pump the camera.
    const distance = Math.max(6.56, 6.65 / camera.aspect) / zoom;
    const flat = Math.cos(pitch) * distance;
    this._target.set(Math.sin(yaw) * z, y, Math.cos(yaw) * z);
    camera.position.set(Math.sin(AZIMUTH) * flat, Math.sin(pitch) * distance, Math.cos(AZIMUTH) * flat)
      .add(this._target);
    camera.lookAt(this._target);
  }
}
