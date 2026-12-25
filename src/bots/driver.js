/**
 * The bot driver. One routine for every arena.
 *
 * It asks the arena map which way to go, then tries out a handful of headings and pedals
 * with a small model of the cart, throws out the ones that end in a drop or a wall and
 * takes the one that gets there soonest. A new plan is made about fifteen times a second;
 * steering follows it on every physics step.
 *
 * Every cost is in seconds, so a detour, a turn and a risk can be compared directly.
 */
import * as THREE from "three";
import { CONFIG } from "../config.js";
import { arenaSource } from "../physics/arenaHazards.js";
import { wrapAngleRad, yawFromQuaternion } from "../physics/cartHeading.js";
import { _scratchAngvel, _scratchLinvel, _scratchPos, _scratchRot } from "../physics/stepState.js";
import { clamp } from "../utils.js";
import { ARRIVE_M, getArenaMap } from "./arenaMap.js";
import { PREDICT_STEP_S, advanceMotion, copyMotion, createMotion, cruiseSpeed } from "./cartPrediction.js";

/** Arenas on the new driver. The rest keep the edge and obstacle rules in avoidance.js. */
const TRIAL_ARENAS = new Set(["backrooms"]);
let enabled = true;

/** Switches between the new driver and the old rules. */
export function setNewDriverEnabled(on) {
  enabled = !!on;
}

/** The loaded arena's map when bots there use the new driver, else `null`. */
export function getDriverMap() {
  return enabled && TRIAL_ARENAS.has(arenaSource.levelId ?? "") ? getArenaMap() : null;
}

const PLAN_MS = 66;
const LOOK_AHEAD_STEPS = 18; // 0.9 s
/** Headings to try, as offsets from the way to the goal. */
const OFFSETS = [0, 10, -10, 22, -22, 38, -38, 58, -58, 85, -85, 120, -120, 160, -160].map((d) => (d * Math.PI) / 180);
/** Pedals to try with each heading. */
const GO = 0; // full throttle
const TIGHT = 1; // brake until the nose points the right way, then go
const STOP = 2; // brake to a halt
const BACK = 3; // reverse, for a cart with its nose in trouble
const TIGHT_ANGLE = 0.6; // radians off the heading before TIGHT lets go of the brake
const TIGHT_SPEED = 11;

const ROUTE_MARGIN_M = 1.9; // from a wall, or from the edge of a hole's pull
export const GOAL_MARGIN_M = 1.6; // the same, for a goal
export const GOAL_EDGE_M = 2.7; // a cart can still brake for a goal this far from the outer edge
const EDGE_M = 1.3; // floor to keep under the middle of the cart. Some decks slope off near the lip
const EXPOSED_M = 4; // a shove this close to the outer edge sends a cart over
const WALL_M = 1.5; // half a cart lengthwise, and the push a wall gives back
const HIT_M = 2; // centers this close have collided
const RIVAL_WITHIN_M = 45; // no two carts close a wider gap within the look ahead

const FALL_COST = 8; // a second closer to a drop costs this many seconds of driving
const PULL_COST = 6;
const EXPOSED_COST = 1.2;
const SLIDE_S = 0.2; // how long a cart slides on when a ram misses or only clips
const BRAKE_S = 0.12; // the same when it brakes at a goal: full speed takes under 3 m to stop
const OVERRUN_COST = 1.5;
const PREY_OVERRUN_COST = 0.3; // a good hit soaks up most of the speed
const BUMP_COST = 1; // running into a cart that is not worth ramming
const WALL_COST = 1.2;
const GOOD_ENOUGH_S = 0.25;
const SWERVE_COST = 0.05; // per radian away from the last plan
const SPEED_COST = 0.4; // what a cart standing still at the end, or a ram without speed, has given up
const TURN_RATE = 2.6; // rad/s at full lock

const STUCK_M = 1.5; // a cart that stays this close to one spot is not getting anywhere
const STUCK_SPEED = 1.4;
const STUCK_MS = 700;
const BACK_OUT_M = 5; // reversing reaches 8 m/s
const RUN_UP_M = 14;
const IDLE_ROLL_S = 0.45; // a cart that coasts from full speed covers this many seconds' worth

const _motion = createMotion();
/** The cart as the plan finds it, with the room it has. */
const _start = { ...createMotion(), depth: 0, edge: 0, wall: 0 };
const _way = { x: 0, z: 0 };
let _cruise = 1;
const _aim = new THREE.Vector3();

function pedalForward(pedal, yawError, along) {
  if (pedal === GO) return 1;
  if (pedal === TIGHT) return Math.abs(yawError) > TIGHT_ANGLE && along > TIGHT_SPEED ? -1 : 1;
  if (pedal === BACK) return -1;
  return along > 1 ? -1 : 0;
}

function steer(yawError, gain) {
  return clamp(yawError * gain, -1, 1);
}

/** How deep a point lies in the pull of a hole, 0 to 1. `room`: meters to the hole. */
function pullDepth(map, room) {
  return map.pull ? clamp(1 - room / map.pull, 0, 1) : 0;
}

/** How exposed a spot this close to the outer edge is. 1 at EDGE_M, and more out on the lip. */
function exposure(room) {
  return Math.max(0, (EXPOSED_M - room) / (EXPOSED_M - EDGE_M));
}

/** Seconds it takes to turn and face a spot. */
function turnTo(way, m) {
  return Math.abs(wrapAngleRad(Math.atan2(m.x - way.x, m.z - way.z) - m.yaw)) / TURN_RATE;
}

/** Would the cart run out of floor if it carried on for this long? */
function overruns(map, m, seconds) {
  return map.floorLeft(m.x + m.vx * seconds, m.z + m.vz * seconds) < EDGE_M;
}

/**
 * Tries one heading and pedal and returns its cost in seconds. Stops early once the cost
 * passes `limit`.
 */
function tryPlan(map, y, way, heading, pedal, gain, rivals, limit) {
  const m = copyMotion(_motion, _start);
  let cost = 0;
  let depth = _start.depth;
  for (let i = 1; i <= LOOK_AHEAD_STEPS; i += 1) {
    const left = (LOOK_AHEAD_STEPS - i) * PREDICT_STEP_S;
    const yawError = wrapAngleRad(heading - m.yaw);
    const along = -Math.sin(m.yaw) * m.vx - Math.cos(m.yaw) * m.vz;
    advanceMotion(m, pedalForward(pedal, yawError, along), steer(yawError, gain), depth > 0);
    const t = i * PREDICT_STEP_S;

    const outer = map.outerFloorLeft(m.x, m.z);
    const hole = map.holeLeft(m.x, m.z);
    if (outer < _start.edge || hole < _start.edge) return cost + t + (left + 0.1) * FALL_COST;
    depth = pullDepth(map, hole);
    cost += (depth * PULL_COST + exposure(outer) * EXPOSED_COST) * PREDICT_STEP_S;
    const toWay = Math.sqrt((way.x - m.x) ** 2 + (way.z - m.z) ** 2);
    // Even a straight dash from here cannot beat the best plan so far.
    if (cost + t + (toWay - ARRIVE_M) / _cruise > limit) return Infinity;
    if (map.solidLeft(m.x, m.z, y) < _start.wall) {
      return cost + t + left * WALL_COST + toWay / _cruise + turnTo(way, m) + SPEED_COST;
    }
    // A ram ends the move. Look for one before the goal, which is usually where the prey is.
    for (const rival of rivals) {
      const gapX = rival.x + rival.vx * t - m.x;
      const gapZ = rival.z + rival.vz * t - m.z;
      if (gapX * gapX + gapZ * gapZ < rival.reachSq) {
        const softness = 1 - Math.sqrt(m.vx * m.vx + m.vz * m.vz) / _cruise;
        const risk = overruns(map, m, SLIDE_S) ? (rival.prey ? PREY_OVERRUN_COST : OVERRUN_COST) : 0;
        return cost + t + Math.max(0, toWay - HIT_M) / _cruise + risk + (rival.prey ? softness * SPEED_COST : BUMP_COST);
      }
    }
    if (toWay < ARRIVE_M) return cost + t + (overruns(map, m, BRAKE_S) ? OVERRUN_COST : 0);
  }
  const dx = way.x - m.x;
  const dz = way.z - m.z;
  const along = -Math.sin(m.yaw) * m.vx - Math.cos(m.yaw) * m.vz;
  return cost + LOOK_AHEAD_STEPS * PREDICT_STEP_S + Math.sqrt(dx * dx + dz * dz) / _cruise + turnTo(way, m)
    + (1 - along / _cruise) * SPEED_COST;
}

/** Chooses the heading and pedal for the next moments and leaves them on the cart. */
function makePlan(map, now, cart, allCarts, isPrey) {
  const goal = cart.aiTarget;
  const p = _scratchPos;
  const lv = _scratchLinvel;
  _cruise = cruiseSpeed(false);
  _start.x = p.x;
  _start.z = p.z;
  _start.vx = lv.x;
  _start.vz = lv.z;
  _start.yaw = yawFromQuaternion(_scratchRot);
  _start.spin = _scratchAngvel.y;
  _start.y = p.y;
  _start.vy = lv.y;
  _start.boost = cart.isChargingBoost ? 0 : Math.max(0, ((cart.ramBoostActiveUntilMs ?? 0) - now) / 1000);

  // A cart already closer than it should be is judged on not getting closer still.
  const hole = map.holeLeft(p.x, p.z);
  const room = Math.min(hole, map.outerFloorLeft(p.x, p.z));
  _start.depth = pullDepth(map, hole);
  _start.edge = Math.min(EDGE_M, room - 0.1);
  _start.wall = Math.min(WALL_M, map.solidLeft(p.x, p.z, p.y) - 0.05);

  const cornered = room < EDGE_M || _start.depth > 0 || _start.wall < WALL_M;

  const rivals = [];
  for (const other of allCarts ?? []) {
    if (other === cart || !other?.body || other.respawnAtMs != null) continue;
    const op = other.body.translation();
    const gap = Math.hypot(op.x - p.x, op.z - p.z);
    const prey = isPrey(other);
    if (Math.abs(op.y - p.y) > 1.5 || gap > RIVAL_WITHIN_M || (prey && gap < HIT_M)) continue;
    // Never follow a cart that is already on its way down.
    if (map.floorLeft(op.x, op.z) < 0) continue;
    const ov = other.body.linvel();
    rivals.push({ x: op.x, z: op.z, vx: ov.x, vz: ov.z, prey, reachSq: Math.min(HIT_M, gap - 0.1) ** 2 });
  }

  const corner = map.nextCorner(p, goal, ROUTE_MARGIN_M, p.y);
  _way.x = (corner ?? goal).x;
  _way.z = (corner ?? goal).z;
  const direct = Math.atan2(p.x - _way.x, p.z - _way.z);
  const lastYaw = cart.aiPlanYaw;
  let best = Infinity;
  const consider = (heading, pedal) => {
    const swerve = Math.abs(wrapAngleRad(heading - lastYaw)) * SWERVE_COST;
    const cost = swerve + tryPlan(map, p.y, _way, heading, pedal, cart.aiSteerGain, rivals, best - swerve);
    if (cost >= best) return;
    best = cost;
    cart.aiPlanYaw = heading;
    cart.aiPlanPedal = pedal;
  };
  // The last plan is usually still good. Trying it first rules out most others early.
  consider(lastYaw, cart.aiPlanPedal);
  // Nothing beats a straight dash by much, so a plan this close to one needs no rivals.
  const dash = (Math.hypot(_way.x - p.x, _way.z - p.z) - ARRIVE_M) / _cruise;
  for (const offset of OFFSETS) {
    if (best < dash + GOOD_ENOUGH_S) break;
    const heading = direct + offset;
    consider(heading, GO);
    // Without a turn to make, TIGHT is the same as GO.
    if (Math.abs(wrapAngleRad(heading - _start.yaw)) > TIGHT_ANGLE) consider(heading, TIGHT);
    if (Math.abs(offset) < 0.1 || Math.abs(offset) > 1.4) consider(heading, STOP);
    if (cornered && Math.abs(offset) < 1.1) consider(heading, BACK);
  }
  if (best > FALL_COST * LOOK_AHEAD_STEPS * PREDICT_STEP_S) {
    // Going over whatever it does. Drive off with the end that points away from the drop.
    const drop = map.nearestDrop(p.x, p.z);
    const away = Math.atan2(drop.x, drop.z);
    const noseOut = Math.cos(away - _start.yaw) > 0;
    cart.aiPlanYaw = noseOut ? away : away + Math.PI;
    cart.aiPlanPedal = noseOut ? GO : BACK;
  }
  cart.aiPlanMadeAtMs = now;
  cart.aiPlanEscaping = room < EDGE_M + 0.5 || _start.depth > 0.15;
}

/** Can this cart let go of the pedals for a moment without rolling into trouble? */
export function canIdle(map) {
  const p = _scratchPos;
  const x = p.x + _scratchLinvel.x * IDLE_ROLL_S;
  const z = p.z + _scratchLinvel.z * IDLE_ROLL_S;
  return Math.min(map.floorLeft(p.x, p.z), map.floorLeft(x, z)) > EXPOSED_M;
}

/**
 * An open spot to drive through after a ram, as straight ahead as the floor allows. It
 * gives the bot a run-up and the other cart a moment to breathe.
 * @param {NonNullable<ReturnType<typeof getDriverMap>>} map
 */
export function pickRunUp(map) {
  const p = _scratchPos;
  const course = Math.atan2(-_scratchLinvel.x, -_scratchLinvel.z);
  for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6]) {
    const spot = {
      x: p.x - Math.sin(course + turn) * RUN_UP_M,
      z: p.z - Math.cos(course + turn) * RUN_UP_M,
    };
    if (map.floorLeft(spot.x, spot.z) > EXPOSED_M + map.pull && map.pathClear(p, spot, ROUTE_MARGIN_M, p.y)) return spot;
  }
  return null;
}

/**
 * The look ahead does not know about every wedge, such as two carts nose to nose. A cart
 * that has not moved for a while backs up, if there is floor behind it, or picks a new goal.
 */
function backOutWhenStuck(map, now, cart, yaw, waiting) {
  const p = _scratchPos;
  if (cart.aiMotionAnchorMs == null || waiting || now < cart.aiReverseUntilMs
    || Math.hypot(p.x - cart.aiMotionX, p.z - cart.aiMotionZ) > STUCK_M) {
    cart.aiMotionAnchorMs = now;
    cart.aiMotionX = p.x;
    cart.aiMotionZ = p.z;
    return;
  }
  if (now - cart.aiMotionAnchorMs < STUCK_MS) return;
  if (Math.hypot(_scratchLinvel.x, _scratchLinvel.z) > STUCK_SPEED) return;
  const behind = { x: p.x + Math.sin(yaw) * BACK_OUT_M, z: p.z + Math.cos(yaw) * BACK_OUT_M };
  if (map.outerFloorLeft(behind.x, behind.z) > EDGE_M && map.holeLeft(behind.x, behind.z) > map.pull + EDGE_M
    && map.solidLeft(behind.x, behind.z, p.y) > WALL_M && map.pathClear(p, behind, 0, p.y)) {
    cart.aiReverseUntilMs = now + 300 + Math.random() * 300;
  }
  cart.aiNextDecisionMs = now;
  cart.aiMotionAnchorMs = null;
}

/**
 * Drives one cart toward its goal. Call after the goal for this step is settled.
 *
 * @param {NonNullable<ReturnType<typeof getDriverMap>>} map
 * @param {number} now
 * @param {any} cart
 * @param {any[] | null} allCarts
 * @param {(other: any) => boolean} isPrey Whether this bot wants to ram that cart.
 * @param {boolean} waiting True while standing still is the point, such as holding a ring.
 * @returns {{ forward: number, turn: number, yawError: number }}
 */
export function drive(map, now, cart, allCarts, isPrey, waiting) {
  const p = _scratchPos;
  const lv = _scratchLinvel;
  const goal = cart.aiTarget;
  const yaw = yawFromQuaternion(_scratchRot);
  if (cart.aiPlanMadeAtMs == null) {
    // Bots take turns planning, so no single step pays for all of them.
    cart.aiPlanMadeAtMs = now - PLAN_MS + ((cart.slotIndex || 0) % 3) * (PLAN_MS / 3);
    cart.aiPlanYaw = yaw;
    cart.aiPlanPedal = GO;
  }
  if (now - cart.aiPlanMadeAtMs >= PLAN_MS) makePlan(map, now, cart, allCarts, isPrey);

  backOutWhenStuck(map, now, cart, yaw, waiting);

  const intent = goal.aiDriveIntent ?? "patrol";
  if (cart.aiPlanEscaping) cart.aiDriveIntent = "escape";
  else if (cart.aiDriveIntent === "escape" || cart.aiDriveIntent === "recover") cart.aiDriveIntent = intent;

  _aim.set(-Math.sin(cart.aiPlanYaw), 0, -Math.cos(cart.aiPlanYaw));
  cart.aiBoostDirection ??= { x: 0, z: 0 };
  cart.aiBoostDirection.x = p.x + _aim.x * 6;
  cart.aiBoostDirection.z = p.z + _aim.z * 6;

  const yawError = wrapAngleRad(cart.aiPlanYaw - yaw);
  const wobble = Math.sin(now * 0.0022 + (cart.slotIndex || 0) * 1.7) * 0.1;
  const turn = clamp(steer(yawError, cart.aiSteerGain) + wobble, -1, 1);
  if (now < cart.aiReverseUntilMs) {
    cart.aiDriveIntent = "recover";
    return { forward: -1, turn, yawError };
  }
  const along = -Math.sin(yaw) * lv.x - Math.cos(yaw) * lv.z;
  return { forward: pedalForward(cart.aiPlanPedal, yawError, along), turn, yawError };
}
