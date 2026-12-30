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
import { wrapAngleRad, yawFromQuaternion } from "../physics/cartHeading.js";
import { _scratchAngvel, _scratchLinvel, _scratchPos, _scratchRot, _stepRoundNowMs } from "../physics/stepState.js";
import { getRampTravelVelocityY } from "../simulation.js";
import { clamp } from "../utils.js";
import { FAN_PULL_RADIUS, fanPullAcceleration } from "../physics/nightShiftFan.js";
import { ARRIVE_M } from "./arenaMap.js";
import { botTargetPosition } from "./targets.js";
import { PREDICT_STEP_S, advanceMotion, copyMotion, createMotion, cruiseSpeed, followFloor, timeToLand } from "./cartPrediction.js";

const PLAN_MS = 66;
const LOOK_AHEAD_STEPS = 18; // 0.9 s
/** Headings to try, as offsets from the way to the goal. */
const OFFSETS = [0, 10, -10, 22, -22, 38, -38, 58, -58, 85, -85, 120, -120, 160, -160].map((d) => (d * Math.PI) / 180);
/** Pedals to try with each heading. */
const GO = 0; // full throttle
const TIGHT = 1; // brake until the nose points the right way, then go
const STOP = 2; // brake to a halt
const BACK = 3; // reverse, for a cart with its nose in trouble
const SWEEP = 4; // TIGHT for the open floor: a wider turn that keeps the speed up
const CLIMB = 5; // keep enough grip to brake after cresting a bank
const TIGHT_ANGLE = 0.6; // radians off the heading before TIGHT lets go of the brake
const TIGHT_SPEED = 11;
const SWEEP_SPEED = 19;
const EITHER_WAY = 2.5; // radians. Beyond this both ways around take about as long

const ROUTE_MARGIN_M = 1.9; // from a wall, or from the edge of a hole's pull
export const GOAL_MARGIN_M = 1.6; // the same, for a goal
export const GOAL_EDGE_M = 2.7; // a cart can still brake for a goal this far from the outer edge
const EDGE_M = 1.3; // floor to keep under the middle of the cart. Some decks slope off near the lip
const EXPOSED_M = 4; // a shove this close to the outer edge sends a cart over
const WALL_M = 1.5; // half a cart lengthwise, and the push a wall gives back
const HIT_M = 2; // centers this close have collided
const SAME_LEVEL_M = 1.5; // carts further apart in height than this pass each other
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
const LAUNCH_COST = 4; // a launcher keeps a cart in the air this long
const PEEL_COST = 3; // a spin on a banana peel
const PEEL_M = 1.5; // a little more than the reach of a peel
const PEEL_M_SQ = PEEL_M * PEEL_M;
const GOOD_ENOUGH_S = 0.25;
const SWERVE_COST = 0.05; // per radian away from the last plan
const BELT_SWERVE_COST = 0.35; // the same against a belt, where going left and then right gets nowhere
const SPEED_COST = 0.8; // what a cart standing still at the end, or a ram without speed, has given up
const TURN_RATE = 2.6; // rad/s at full lock

const LOST_S = 0.12; // no plan saves a cart that runs out of floor this soon
const TURN_AROUND_S = 1; // from facing the drop at a standstill to driving away from it
const TREADMILL_COST = 1.5; // still on a belt that wins once the cart turns around
const CRAB_ANGLE = 0.8; // off straight out, when backing off the side of a belt

const STUCK_M = 1.5; // a cart that stays this close to one spot is not getting anywhere
const STUCK_SPEED = 1.4;
const STUCK_MS = 700;
const BACK_OUT_M = 5; // reversing reaches 8 m/s
const RUN_UP_M = 14;
const IDLE_ROLL_S = 0.45; // a cart that coasts from full speed covers this many seconds' worth

const _motion = createMotion();
/** The cart as the plan finds it, with the room it has. */
const _start = { ...createMotion(), depth: 0, edge: 0, wall: 0, inFan: false, fanRam: false, arrived: false };
const _way = { x: 0, z: 0 };
let _cruise = 1;
/** When the last plan tried runs out of floor, in seconds from now. */
let _fallsAt = Infinity;
const _aim = new THREE.Vector3();

/** @type {(() => ReadonlyArray<{ x: number, z: number }> | null) | null} */
let _aiPeelHazards = null;
/** The peels to steer around in this plan. */
const _peels = [];
// Plans run synchronously. Reuse rival records across bots and ignore inactive slots.
const _rivals = [];

/**
 * CH1-W4B Staff Refreshments: active banana peels rivals steer around unless boosting.
 * Injected by gameBoot so the bots keep no import edge into src/modes/.
 * @param {(() => ReadonlyArray<{ x: number, z: number }> | null) | null} getter
 * @returns {void}
 */
export function setAiPeelHazards(getter) {
  _aiPeelHazards = typeof getter === "function" ? getter : null;
}

function pedalForward(pedal, yawError, along) {
  if (pedal === GO) return 1;
  if (pedal === CLIMB) return along > TIGHT_SPEED ? 0 : 1;
  if (pedal === TIGHT || pedal === SWEEP) {
    return Math.abs(yawError) > TIGHT_ANGLE && along > (pedal === TIGHT ? TIGHT_SPEED : SWEEP_SPEED) ? -1 : 1;
  }
  if (pedal === BACK) return -1;
  return along > 1 ? -1 : 0;
}

/** Radians left to turn. For a cart facing almost the other way, it carries on the way it is turning. */
function turnLeft(heading, yaw, spin) {
  const error = wrapAngleRad(heading - yaw);
  return Math.abs(error) > EITHER_WAY && error * spin < 0 ? error - Math.sign(error) * 2 * Math.PI : error;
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

function onPeel(x, z) {
  for (let i = 0; i < _peels.length; i += 1) {
    const dx = _peels[i].x - x;
    const dz = _peels[i].z - z;
    if (dx * dx + dz * dz < PEEL_M_SQ) return true;
  }
  return false;
}

/** Would a belt here carry a cart too close to the edge while it turns around? */
function carriedOver(map, x, z, seconds) {
  const atMs = Number.isFinite(_stepRoundNowMs) ? _stepRoundNowMs + seconds * 1000 : undefined;
  const belt = map.floorVelocity?.(x, z, atMs);
  return !!belt && map.outerFloorLeft(x + belt.x * TURN_AROUND_S, z + belt.z * TURN_AROUND_S) < EDGE_M;
}

/**
 * Tries one heading and pedal and returns its cost in seconds. Stops early once the cost
 * passes `limit`.
 */
function tryPlan(map, y, way, heading, pedal, gain, rivalCount, limit) {
  const m = copyMotion(_motion, _start);
  let along = -Math.sin(m.yaw) * m.vx - Math.cos(m.yaw) * m.vz;
  _fallsAt = Infinity;
  let cost = 0;
  let depth = _start.depth;
  let slipped = false;
  for (let i = 1; i <= LOOK_AHEAD_STEPS; i += 1) {
    const left = (LOOK_AHEAD_STEPS - i) * PREDICT_STEP_S;
    const yawError = turnLeft(heading, m.yaw, m.spin);
    const atMs = Number.isFinite(_stepRoundNowMs) ? _stepRoundNowMs + i * PREDICT_STEP_S * 1000 : undefined;
    const belt = map.floorVelocity?.(m.x, m.z, atMs);
    along = advanceMotion(m, pedalForward(pedal, yawError, along), steer(yawError, gain), depth > 0, belt);
    if (map.banked) {
      followFloor(m, map.floorY(m.x, m.z, m.floor + m.y));
      y = m.floor + m.y;
    }
    const t = i * PREDICT_STEP_S;

    const outer = map.outerFloorLeft(m.x, m.z);
    const hole = map.holeLeft(m.x, m.z);
    const toWay = Math.sqrt((way.x - m.x) ** 2 + (way.z - m.z) ** 2);
    if (outer < _start.edge || hole < _start.edge) {
      _fallsAt = t;
      return cost + t + (left + 0.1) * FALL_COST + toWay / _cruise;
    }
    depth = pullDepth(map, hole);
    cost += (depth * PULL_COST + exposure(outer) * EXPOSED_COST) * PREDICT_STEP_S;
    // Even a straight dash from here cannot beat the best plan so far.
    if (cost + t + (toWay - ARRIVE_M) / _cruise > limit) return Infinity;
    if (map.solidLeft(m.x, m.z, y) < _start.wall) {
      return cost + t + left * WALL_COST + toWay / _cruise + turnTo(way, m) + SPEED_COST;
    }
    if (map.fan && !_start.fanRam && y < 1.55) {
      const dx = map.fan.x - m.x, dz = map.fan.z - m.z;
      const distSq = dx*dx + dz*dz;
      if (distSq < FAN_PULL_RADIUS ** 2) {
        const r = Math.sqrt(distSq);
        if (!_start.inFan && r <= map.fan.radius) return cost + t + toWay / _cruise + LAUNCH_COST;
        if (map.fanPhase === "pull" || map.fanPhase === "warning") {
          // Mirror the host's one-metre falloff. This is predicted velocity
          // only: being dragged sideways into the grille can spoil a near miss.
          const accel = fanPullAcceleration(map.fanPhase);
          const pull = Math.min(1, FAN_PULL_RADIUS - r);
          const dv = accel * PREDICT_STEP_S * pull / Math.max(1, r);
          m.vx += dx * dv;
          m.vz += dz * dv;
          cost += PULL_COST * PREDICT_STEP_S * pull;
        }
      }
    }
    if (!slipped && _peels.length && onPeel(m.x, m.z)) {
      slipped = true;
      cost += PEEL_COST;
    }
    // A ram ends the move. Look for one before the goal, which is usually where the prey is.
    for (let i = 0; i < rivalCount; i++) {
      const rival = _rivals[i];
      const gapX = rival.x + rival.vx * t - m.x;
      const gapZ = rival.z + rival.vz * t - m.z;
      if (gapX * gapX + gapZ * gapZ < rival.reachSq) {
        const softness = 1 - Math.sqrt(m.vx * m.vx + m.vz * m.vz) / _cruise;
        const risk = overruns(map, m, SLIDE_S) ? (rival.prey ? PREY_OVERRUN_COST : OVERRUN_COST) : 0;
        return cost + t + Math.max(0, toWay - HIT_M) / _cruise + risk + (rival.prey ? softness * SPEED_COST : BUMP_COST);
      }
    }
    if (toWay < ARRIVE_M && !_start.arrived) {
      // Nothing slows a cart that is still in the air.
      const flight = timeToLand(m.y, m.vy);
      return cost + t + (overruns(map, m, BRAKE_S + flight) ? (flight > 0.1 ? FALL_COST / 2 : OVERRUN_COST) : 0);
    }
  }
  const dx = way.x - m.x;
  const dz = way.z - m.z;
  if (carriedOver(map, m.x, m.z, LOOK_AHEAD_STEPS * PREDICT_STEP_S)) cost += TREADMILL_COST;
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
  _start.floor = map.floorY(p.x, p.z, p.y);
  _start.y = p.y - _start.floor;
  _start.climb = getRampTravelVelocityY(p, lv);
  _start.vy = lv.y - _start.climb;
  _start.boost = cart.isChargingBoost ? 0 : Math.max(0, ((cart.ramBoostActiveUntilMs ?? 0) - now) / 1000);

  // A cart already closer than it should be is judged on not getting closer still.
  const hole = map.holeLeft(p.x, p.z);
  const room = Math.min(hole, map.outerFloorLeft(p.x, p.z));
  _start.depth = pullDepth(map, hole);
  _start.edge = Math.min(EDGE_M, room - 0.1);
  _start.wall = Math.min(WALL_M, map.solidLeft(p.x, p.z, p.y) - 0.05);
  _start.inFan = map.inFan(p.x, p.z);
  _start.fanRam = !!map.fan && goal.tactic === "fanRam";
  const inPull = map.fan && !_start.fanRam && map.fanPhase !== "blast"
    && Math.hypot(p.x - map.fan.x, p.z - map.fan.z) < FAN_PULL_RADIUS;

  // A cart that is boosting, or on a peel already, goes straight through.
  const peels = _start.boost > 0 ? null : _aiPeelHazards?.();
  _peels.length = 0;
  if (peels) for (const peel of peels) {
    if (Math.hypot(peel.x - p.x, peel.z - p.z) >= PEEL_M) _peels.push(peel);
  }

  const treadmill = carriedOver(map, p.x, p.z, 0);
  const cornered = inPull || treadmill || room < EDGE_M || _start.depth > 0 || _start.wall < WALL_M;

  let rivalCount = 0;
  for (let i = 0; i < (allCarts?.length ?? 0); i++) {
    const other = allCarts[i];
    if (other === cart) continue;
    const op = botTargetPosition(other);
    if (!op) continue;
    const gap = Math.hypot(op.x - p.x, op.z - p.z);
    const prey = isPrey(other);
    // On a slope, compare how far both are off the floor.
    const height = op.y - map.floorY(op.x, op.z, op.y) - _start.y;
    if (Math.abs(height) > SAME_LEVEL_M || gap > RIVAL_WITHIN_M || (prey && gap < HIT_M)) continue;
    // Never follow a cart that is already on its way down.
    if (map.floorLeft(op.x, op.z) < 0) continue;
    const ov = other.body.linvel();
    const rival = _rivals[rivalCount] ??= {};
    rivalCount++;
    rival.x = op.x;
    rival.z = op.z;
    rival.vx = ov.x;
    rival.vz = ov.z;
    rival.prey = prey;
    rival.reachSq = Math.max(0, Math.min(HIT_M, gap - 0.1)) ** 2;
  }

  // A deliberate shove may cross the intake, but still pays the cost
  // of running out of roof. Everyone else takes the detour.
  const corner = _start.fanRam ? null : map.nextCorner(p, goal, ROUTE_MARGIN_M, p.y);
  _way.x = (corner ?? goal).x;
  _way.z = (corner ?? goal).z;
  // Standing on the spot already. Judge a plan by where it leaves the cart instead.
  _start.arrived = Math.hypot(_way.x - p.x, _way.z - p.z) < ARRIVE_M;
  const direct = Math.atan2(p.x - _way.x, p.z - _way.z);
  // A fast cart is harder to hit and hits harder. It slows down for corners and trouble.
  const uphill = map.banked && map.floorY(_way.x, _way.z, p.y) > _start.floor;
  const turning = corner || cornered ? TIGHT : SWEEP;
  const lastYaw = cart.aiPlanYaw;
  const swerveCost = treadmill ? BELT_SWERVE_COST : SWERVE_COST;
  let best = Infinity;
  let fallsAt = Infinity;
  const consider = (heading, pedal) => {
    const swerve = Math.abs(wrapAngleRad(heading - lastYaw)) * swerveCost;
    const cost = swerve + tryPlan(map, p.y, _way, heading, pedal, cart.aiSteerGain, rivalCount, best - swerve);
    if (!(cost < best)) return;
    best = cost;
    fallsAt = _fallsAt;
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
    if (uphill && Math.abs(offset) < 0.7) consider(heading, CLIMB);
    // Without a turn to make, both are the same as GO.
    if (Math.abs(wrapAngleRad(heading - _start.yaw)) > TIGHT_ANGLE) consider(heading, turning);
    if (Math.abs(offset) < 0.1 || Math.abs(offset) > 1.4) consider(heading, STOP);
    if (cornered && Math.abs(offset) < 1.1) consider(heading, BACK);
  }
  if (inPull) {
    // Offer both ways to resist the pull, even when chasing a cart
    // across the fan. Reversing can be faster than turning around.
    const away = Math.atan2(map.fan.x - p.x, map.fan.z - p.z);
    consider(away, GO);
    consider(away + Math.PI, BACK);
  }
  if (treadmill) {
    // Reversing is hardly faster than the belt. At an angle it holds its ground and slides off the side.
    const drop = map.nearestDrop(p.x, p.z);
    const out = Math.atan2(-drop.x, -drop.z);
    for (const offset of [CRAB_ANGLE, -CRAB_ANGLE]) consider(out + offset, BACK);
  }
  if (fallsAt < LOST_S) {
    // Going over whatever it does. Drive off with the end that points away from the drop.
    const drop = map.nearestDrop(p.x, p.z);
    const away = Math.atan2(drop.x, drop.z);
    const noseOut = Math.cos(away - _start.yaw) > 0;
    cart.aiPlanYaw = noseOut ? away : away + Math.PI;
    cart.aiPlanPedal = noseOut ? GO : BACK;
  }
  cart.aiPlanMadeAtMs = now;
  cart.aiPlanEscaping = !!inPull || room < EDGE_M + 0.5 || _start.depth > 0.15;
}

/** Can this cart let go of the pedals for a moment without rolling into trouble? */
export function canIdle(map) {
  const p = _scratchPos;
  const x = p.x + _scratchLinvel.x * IDLE_ROLL_S;
  const z = p.z + _scratchLinvel.z * IDLE_ROLL_S;
  if (map.banked && p.y > map.floorY(p.x, p.z, p.y) + 1.25) return false;
  if (map.fan && (Math.hypot(p.x - map.fan.x, p.z - map.fan.z) < FAN_PULL_RADIUS
    || Math.hypot(x - map.fan.x, z - map.fan.z) < FAN_PULL_RADIUS)) return false;
  return Math.min(map.floorLeft(p.x, p.z), map.floorLeft(x, z)) > EXPOSED_M;
}

/**
 * An open spot to drive through after a ram, as straight ahead as the floor allows. It
 * gives the bot a run-up and the other cart a moment to breathe.
 * @param {ReturnType<typeof import("./arenaMap.js").getArenaMap>} map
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
 * @param {ReturnType<typeof import("./arenaMap.js").getArenaMap>} map
 * @param {number} now
 * @param {any} cart
 * @param {any[] | null} allCarts
 * @param {(other: any) => boolean} isPrey Whether this bot wants to ram that cart.
 * @param {boolean} waiting True while standing still is the point, such as holding a ring.
 * @param {boolean} [replan] The previous target just left play.
 * @returns {{ forward: number, turn: number, yawError: number }}
 */
export function drive(map, now, cart, allCarts, isPrey, waiting, replan = false) {
  const p = _scratchPos;
  const lv = _scratchLinvel;
  const goal = cart.aiTarget;
  const yaw = yawFromQuaternion(_scratchRot);
  // The long vent flight outlasts a normal plan. Project through landing
  // and braking, then push inward with whichever end is already aligned.
  // Use only normal controls: a fast enough shove can still send a bot off.
  if (map.banked && cart._acLauncherState != null && p.y > map.floorY(p.x, p.z, p.y) + 1.25) {
    const flight = timeToLand(p.y, lv.y);
    const x = p.x + lv.x * (flight + BRAKE_S);
    const z = p.z + lv.z * (flight + BRAKE_S);
    if (map.outerFloorLeft(x, z) < EXPOSED_M) {
      const inward = Math.atan2(x, z);
      const reverse = Math.cos(inward - yaw) < 0;
      const heading = reverse ? inward + Math.PI : inward;
      const yawError = turnLeft(heading, yaw, _scratchAngvel.y);
      cart.aiPlanEscaping = true;
      cart.aiPlanYaw = heading;
      cart.aiPlanPedal = reverse ? BACK : GO;
      cart.aiPlanMadeAtMs = now - PLAN_MS;
      cart.aiDriveIntent = "recover";
      cart.aiMotionAnchorMs = null;
      return { forward: reverse ? -1 : 1, turn: steer(yawError, cart.aiSteerGain), yawError };
    }
  }
  if (cart.aiPlanMadeAtMs == null) {
    // Bots take turns planning, so no single step pays for all of them.
    cart.aiPlanMadeAtMs = now - PLAN_MS + ((cart.slotIndex || 0) % 3) * (PLAN_MS / 3);
    cart.aiPlanYaw = yaw;
    cart.aiPlanPedal = GO;
  }
  if (replan || now - cart.aiPlanMadeAtMs >= PLAN_MS) makePlan(map, now, cart, allCarts, isPrey);

  backOutWhenStuck(map, now, cart, yaw, waiting);

  const intent = goal.aiDriveIntent ?? "patrol";
  if (cart.aiPlanEscaping) cart.aiDriveIntent = "escape";
  else if (cart.aiDriveIntent === "escape" || cart.aiDriveIntent === "recover") cart.aiDriveIntent = intent;

  _aim.set(-Math.sin(cart.aiPlanYaw), 0, -Math.cos(cart.aiPlanYaw));
  cart.aiBoostDirection ??= { x: 0, z: 0 };
  cart.aiBoostDirection.x = p.x + _aim.x * 6;
  cart.aiBoostDirection.z = p.z + _aim.z * 6;

  const yawError = turnLeft(cart.aiPlanYaw, yaw, _scratchAngvel.y);
  const wobble = Math.sin(now * 0.0022 + (cart.slotIndex || 0) * 1.7) * 0.1;
  const turn = clamp(steer(yawError, cart.aiSteerGain) + wobble, -1, 1);
  if (now < cart.aiReverseUntilMs) {
    cart.aiDriveIntent = "recover";
    return { forward: -1, turn, yawError };
  }
  const along = -Math.sin(yaw) * lv.x - Math.cos(yaw) * lv.z;
  return { forward: pedalForward(cart.aiPlanPedal, yawError, along), turn, yawError };
}
