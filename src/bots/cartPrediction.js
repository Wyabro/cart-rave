/**
 * Where will this cart be in a moment? A small model of the arcade controls that lets the
 * bot driver try out a move before making it.
 *
 * Throttle is a switch, as in `applyArcadeControls`: above zero is full power, zero coasts
 * and below zero brakes, then reverses. The numbers are fitted to recorded matches, where
 * floor friction and suspension already had their say. `tests/bots/driver.test.js` checks
 * them against a recording, so a handling change shows up there.
 */
import { CONFIG } from "../config.js";
import { getEffectiveBoostedMaxSpeed, getEffectiveMaxSpeed } from "../directives/directiveModifiers.js";
import { computeSquareHoleSuction } from "../simulation.js";

/** Seconds covered by one prediction step: three physics steps. */
export const PREDICT_STEP_S = 0.05;

const TICKS = 3;
const TICK_S = PREDICT_STEP_S / TICKS;
/**
 * `yaw`: rad/s gained each tick at full lock. `spinKeep` and `slipKeep`: share of the spin
 * and of the sideways slide left after a tick. Each grows by its `AtLock` at full lock.
 * `accel`: m/s².
 */
const PLAIN = { yaw: 0.992, spinKeep: 0.4635, spinAtLock: 0.183, slipKeep: 0.651, slipAtLock: 0.244, accel: 101 };
const BOOSTED = { yaw: 0.7644, spinKeep: 0.5985, spinAtLock: 0.129, slipKeep: 0.724, slipAtLock: 0.191, accel: 180 };
const SWING_OUT = 0.0095; // sideways speed a turn adds each tick, per m/s of speed
const DRIVE_ACCEL_DROP = 0.4; // m/s² lost per m/s of speed
const BRAKE_ACCEL = 120;
const BRAKE_ACCEL_RISE = 1.6;
const COAST_ACCEL = 26;
const FLOOR_LOSS = 0.9; // m/s below the speed cap that friction costs
const LAG = 0.33; // the first of the three ticks still moves at close to the old velocity
const REST_Y = 0.5; // a body lower than this has its wheels on a flat floor
const LIFT_OFF_VY = 2; // a floor that falls away faster than this, in m/s, leaves the cart in the air
const STEEPEST_VY = 12; // a floor that rises faster is a wall, not a slope
const GRIP_VY = 2; // the controls let go when a cart rises or falls faster than this, in m/s

/**
 * @typedef {{ x: number, z: number, vx: number, vz: number, yaw: number, spin: number,
 *   y: number, vy: number, floor: number, climb: number, boost: number }} Motion
 *   `floor`: height of the floor, `climb`: how fast it rises under the cart. `y` and `vy`
 *   count from the floor. `boost`: seconds of boost left.
 */

/** @returns {Motion} */
export function createMotion() {
  return { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, spin: 0, y: 0, vy: 0, floor: 0, climb: 0, boost: 0 };
}

/** @param {Motion} to @param {Motion} from */
export function copyMotion(to, from) {
  to.x = from.x;
  to.z = from.z;
  to.vx = from.vx;
  to.vz = from.vz;
  to.yaw = from.yaw;
  to.spin = from.spin;
  to.y = from.y;
  to.vy = from.vy;
  to.floor = from.floor;
  to.climb = from.climb;
  to.boost = from.boost;
  return to;
}

/** Seconds until a cart in the air lands. 0 on the floor. */
export function timeToLand(m) {
  const height = m.y - REST_Y;
  if (height <= 0) return 0;
  const g = -CONFIG.gravity;
  return (m.vy + Math.sqrt(m.vy * m.vy + 2 * g * height)) / g;
}

/** Follows a floor that is not flat. A cart leaves it over a ledge or at the top of a bank. */
export function followFloor(m, floor) {
  const climb = Math.min(STEEPEST_VY, (floor - m.floor) / PREDICT_STEP_S);
  const onFloor = m.y <= REST_Y;
  if (!onFloor) m.y = Math.max(REST_Y, m.y + m.floor - floor);
  else if (m.climb - climb > LIFT_OFF_VY) {
    m.vy = m.climb;
    m.y = REST_Y + m.climb * PREDICT_STEP_S + m.floor - floor;
  }
  if (m.y <= REST_Y && m.y >= 0 && m.vy < 0) m.vy = 0;
  m.climb = climb;
  m.floor = floor;
}

/** Top speed the throttle can hold, friction included. */
export function cruiseSpeed(boosting) {
  return (boosting ? getEffectiveBoostedMaxSpeed() : getEffectiveMaxSpeed()) - FLOOR_LOSS;
}

/**
 * Moves the predicted cart one step ahead.
 * @param {Motion} m Changed in place.
 * @param {number} forward
 * @param {number} turn
 * @param {boolean} pulled True inside the band around a hole that drags carts in.
 * @param {{ x: number, z: number } | null} [belt] Velocity of a moving floor.
 * @returns {number} Speed along the nose after the step.
 */
export function advanceMotion(m, forward, turn, pulled, belt = null) {
  const fromX = m.vx;
  const fromZ = m.vz;
  let fx;
  let fz;
  m.boost -= PREDICT_STEP_S;
  if (m.y > REST_Y || m.vy > GRIP_VY) {
    m.vy += CONFIG.gravity * PREDICT_STEP_S;
    m.y += m.vy * PREDICT_STEP_S;
    if (m.y <= REST_Y) m.vy = 0;
  } else if (m.y >= 0 && m.vy < 0) {
    m.vy = 0;
  }
  if (Math.abs(m.vy) < GRIP_VY) {
    const boosting = m.boost > 0 && forward > 0;
    const feel = boosting ? BOOSTED : PLAIN;
    const lock = Math.abs(turn);
    const keep = feel.spinKeep + feel.spinAtLock * lock;
    const steady = (feel.yaw * turn) / (1 - keep);
    const extra = m.spin - steady;
    const keep3 = keep * keep * keep;
    m.yaw += (steady * TICKS + extra * (keep + keep * keep + keep3)) * TICK_S;
    m.spin = steady + extra * keep3;

    fx = -Math.sin(m.yaw);
    fz = -Math.cos(m.yaw);
    if (belt) {
      // Tires only know how fast the cart moves over the belt.
      m.vx -= belt.x;
      m.vz -= belt.z;
    }
    let along = m.vx * fx + m.vz * fz;
    const slipKeep = feel.slipKeep + feel.slipAtLock * lock;
    const slip = (m.vz * fx - m.vx * fz) * slipKeep * slipKeep * slipKeep
      + SWING_OUT * Math.abs(along) * turn * (1 + slipKeep + slipKeep * slipKeep);
    if (forward > 0) {
      const top = cruiseSpeed(boosting);
      const gain = (feel.accel - DRIVE_ACCEL_DROP * along) * PREDICT_STEP_S;
      along = along > top ? Math.max(top, along - gain) : Math.min(top, along + gain);
    } else if (forward < 0) {
      along = Math.max(-CONFIG.driving.reverseMaxSpeed,
        along - (BRAKE_ACCEL + BRAKE_ACCEL_RISE * Math.max(0, along)) * PREDICT_STEP_S);
    } else {
      along = Math.sign(along) * Math.max(0, Math.abs(along) - COAST_ACCEL * PREDICT_STEP_S);
    }
    m.vx = fx * along - fz * slip;
    m.vz = fz * along + fx * slip;
    if (belt) {
      m.vx += belt.x;
      m.vz += belt.z;
    }
    if (pulled) {
      const drag = computeSquareHoleSuction(m.x, m.z, m.vx, m.vz);
      if (drag) {
        m.vx += drag.inwardX * drag.accel * PREDICT_STEP_S;
        m.vz += drag.inwardZ * drag.accel * PREDICT_STEP_S;
      }
    }
  }
  m.x += (m.vx + (fromX - m.vx) * LAG) * PREDICT_STEP_S;
  m.z += (m.vz + (fromZ - m.vz) * LAG) * PREDICT_STEP_S;
  fx ??= -Math.sin(m.yaw);
  fz ??= -Math.cos(m.yaw);
  return fx * m.vx + fz * m.vz;
}
