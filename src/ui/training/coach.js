// Kevin coaches the lessons he appears in. He talks over the plain prompt and
// never replaces it. His cart is staged here, outside the match AI, so that
// training needs no round phase, bot targets or difficulty.
import { CONFIG } from "../../config.js";

const SHOW_MS = 2800;
const TOP_SPEED = 17;
const DASH_SPEED = 30;
const BRAKING = 24;
/** Metres kept clear around the raised sundial. */
const SUNDIAL_CLEARANCE = 12;
const DECK_REACH = 23;

/**
 * Kevin's marks in metres from the lesson's start. `side` points at the rim.
 * With a `path` he shows the move first. `delay` waits in ms, `leads` waits for
 * the player to set off and `hops` is where he takes off. `stays` keeps him parked after that.
 * @type {Record<number, { side: number, ahead: number, path?: number[][], delay?: number,
 *   leads?: boolean, boosts?: boolean, hops?: number[], stays?: boolean }>}
 */
const MARKS = {
  0: { side: 0, ahead: 8, path: [[0, 23], [5.2, 34]], leads: true },
  1: { side: 5.2, ahead: 6, path: [[5.2, 19]], delay: 1500, boosts: true },
  2: { side: 3, ahead: 3, path: [[2.5, 50.5]], delay: 1500, hops: [6.5, 25, 43.5], stays: true },
  3: { side: 0, ahead: 22, stays: true },
  4: { side: 5.2, ahead: 12 },
  5: { side: 4, ahead: 16, stays: true },
};
export const coached = index => Object.hasOwn(MARKS, index);

export const lines = {
  drive: "Follow me. Most people do.",
  boost: "I invented this.",
  hop: "My sponsors are watching.",
  ram: "Hit me. I won’t move.",
  ramPassed: "That was choreographed!",
  returned: "I let you have that one.",
  finale: "We have completely different styles.",
};
const openers = { 0: "drive", 1: "boost", 2: "hop", 3: "ram" };
const passes = { 3: "ramPassed", 5: "finale" };
/** True when Kevin has the last word on a lesson, so the result needs reading time. */
export const closes = index => Object.hasOwn(passes, index);

/** At most one line as a lesson starts and one as it ends. Retries stay quiet. */
export function createCoachScript() {
  let line = "", until = 0, ended = false;
  const heard = new Set();
  function say(key, now) {
    if (!key || heard.has(key)) return;
    heard.add(key);
    line = lines[key];
    until = now + SHOW_MS;
  }
  return {
    get line() { return line; },
    begin(index, now, { ramPassed = false } = {}) {
      line = "";
      ended = false;
      say(index === 4 && ramPassed ? "returned" : openers[index], now);
    },
    update(index, passed, now) {
      if (now >= until) line = "";
      if (!passed || ended) return;
      ended = true;
      line = "";
      say(passes[index], now);
    },
  };
}

const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

/** True when the straight path from a to b stays clear of the sundial. */
export function clearPath(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, -(a.x * dx + a.z * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a.x + t * dx, a.z + t * dz) > SUNDIAL_CLEARANCE;
}

/** Drives Kevin between marks. A ram always wins over his own steering. */
export function createCoachDriver(cart) {
  let goal = null, path = [], mark = MARKS[3], startAt = 0, hops = [], parkedAt = 0;
  const yawOf = q => Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
  function face(yaw) {
    cart.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    cart.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  return {
    get moving() { return goal != null; },
    /** @returns {{x: number, z: number, yaw: number}} his mark for this lesson */
    begin(state, now) {
      mark = MARKS[state.index];
      const spot = (side, ahead) => ({ x: state.x + Math.sign(state.x) * side, z: state.z - ahead });
      goal = null;
      path = (mark.path ?? []).map(([side, ahead]) => spot(side, ahead));
      hops = (mark.hops ?? []).map(ahead => state.z - ahead);
      startAt = now + (mark.delay ?? 0);
      parkedAt = now;
      cart.isChargingBoost = false;
      return { ...spot(mark.side, mark.ahead), yaw: path.length ? 0 : Math.PI };
    },
    /** @returns {"Boost" | "Hop" | null} the sound of a move he makes on this step */
    update(player, now, dt) {
      const p = cart.body.translation();
      let v = cart.body.linvel();
      const q = player.body.translation(), w = player.body.linvel();
      const pace = Math.hypot(w.x, w.z);
      // A shove rolls out before he steers again. In the ram lesson he never does.
      if (p.y < -.5 || (cart.lastRamTimeMs > 0 && (mark === MARKS[3] || now - cart.lastRamTimeMs < 1500))) {
        goal = null;
        path = [];
        hops = [];
        cart.isChargingBoost = false;
        parkedAt = now;
        return null;
      }
      let move = null;
      if (!goal && path.length) {
        const ready = mark.leads ? pace > .3 : now >= startAt;
        cart.isChargingBoost = Boolean(mark.boosts) && !ready && now >= startAt - 700;
        if (!ready) return null;
        goal = { ...path.shift(), top: mark.boosts ? DASH_SPEED : TOP_SPEED };
        if (mark.boosts) {
          cart.lastRamBoostTimeMs = now;
          move = "Boost";
        }
      }
      if (goal && hops.length && p.z < hops[0]) {
        hops.shift();
        cart.lastHopAtMs = now;
        cart.body.applyImpulse({ x: 0, y: CONFIG.cart.hop.impulse, z: 0 }, true);
        v = cart.body.linvel();
        move = "Hop";
      }
      const yaw = yawOf(cart.body.rotation());
      if (!goal) {
        if (!mark.stays && now - parkedAt > 900 && pace > 3 && Math.hypot(q.x - p.x, q.z - p.z) > 14) {
          // Wait further along the player's line, on the side he is already on.
          const fx = w.x / pace, fz = w.z / pace;
          const side = (p.x - q.x) * -fz + (p.z - q.z) * fx > 0 ? 5.5 : -5.5;
          const next = { x: q.x + fx * 12 - fz * side, z: q.z + fz * 12 + fx * side, top: TOP_SPEED };
          const reach = Math.hypot(next.x, next.z);
          if (reach > DECK_REACH) { next.x *= DECK_REACH / reach; next.z *= DECK_REACH / reach; }
          if (clearPath(p, next)) goal = next;
        }
        // Turn on the spot to watch the player.
        if (!goal && Math.hypot(v.x, v.z) < .6) {
          const turn = wrap(Math.atan2(p.x - q.x, p.z - q.z) - yaw);
          if (Math.abs(turn) > .05) face(yaw + Math.max(-2.4 * dt, Math.min(2.4 * dt, turn)));
        }
        return move;
      }
      const dx = goal.x - p.x, dz = goal.z - p.z;
      const left = Math.hypot(dx, dz);
      const near = Math.hypot(q.x - p.x, q.z - p.z) < 4 && (q.x - p.x) * dx + (q.z - p.z) * dz > 0;
      if (left < .5 || near) {
        goal = null;
        if (!near && path.length) {
          goal = { ...path.shift(), top: TOP_SPEED };
          return move;
        }
        path = [];
        parkedAt = now;
        cart.body.setLinvel({ x: 0, y: v.y, z: 0 }, true);
        return move;
      }
      const turn = wrap(Math.atan2(-dx, -dz) - yaw);
      const heading = yaw + Math.max(-4 * dt, Math.min(4 * dt, turn));
      // Leading, he keeps just ahead of the player.
      const top = mark.leads ? Math.max(goal.top, Math.min(27, pace + 4)) : goal.top;
      const wanted = Math.min(top, path.length ? top : Math.sqrt(2 * BRAKING * left)) * Math.max(0, Math.cos(turn));
      const speed = Math.min(wanted, Math.hypot(v.x, v.z) + (mark.leads || goal.top > TOP_SPEED ? 120 : 34) * dt);
      face(heading);
      cart.body.setLinvel({ x: -Math.sin(heading) * speed, y: v.y, z: -Math.cos(heading) * speed }, true);
      return move;
    },
  };
}
