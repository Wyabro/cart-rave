// Kevin coaches the lessons he appears in. He talks over the plain prompt and
// never replaces it. His cart is staged here, outside the match AI, so that
// training needs no round phase, bot targets or difficulty.
import { CONFIG } from "../../config.js";

const SHOW_MS = 3600;
const TOP_SPEED = 17;
const DASH_SPEED = 30;
const BRAKING = 24;
/** Metres kept clear around the raised sundial. */
const SUNDIAL_CLEARANCE = 12;
const DECK_REACH = 23;

/**
 * Kevin's marks in metres from the lesson's start. `side` points at the rim.
 * With a `path` he shows the move first. `delay` waits in ms, `leads` waits for
 * the player to set off and `hopAt` is where he takes off. `stays` keeps him parked.
 * @type {Record<number, { side: number, ahead: number, path?: number[][], delay?: number,
 *   leads?: boolean, boosts?: boolean, hopAt?: number, stays?: boolean }>}
 */
const MARKS = {
  0: { side: 0, ahead: 8, path: [[0, 23], [5.2, 34]], leads: true },
  1: { side: 5.2, ahead: 6, path: [[5.2, 19]], delay: 1500, boosts: true },
  2: { side: 4, ahead: 4, path: [[4, 25]], delay: 1500, hopAt: 11.5 },
  3: { side: 0, ahead: 22, stays: true },
  4: { side: 5.2, ahead: 12 },
  5: { side: 4, ahead: 16, stays: true },
};
export const coached = index => Object.hasOwn(MARKS, index);

export const lines = {
  drive: "Follow me. Most people do.",
  missedGate: "You missed one. I’ve never missed one.",
  drivePassed: "Good stop. Mine have more meaning.",
  hop: "Over the bar. My sponsors are watching.",
  missedBar: "Under it. Interesting choice.",
  hopPassed: "I’d have held the pose.",
  boost: "Hold it, then let go. I invented that.",
  tooQuick: "That was a tap. Professionals hold.",
  short: "Not bad. I held mine slightly better.",
  early: "You let go. I never let go.",
  tooMuch: "Too much talent. Try a smaller amount.",
  boostPassed: "I taught you that.",
  ram: "Now hit me. My wheels are locked.",
  ramClose: "You won’t even mo—",
  ramPassed: "That was choreographed!",
  playerFell: "I’ll count that as a win.",
  bumped: "Ramming is lesson four.",
  returned: "I let you have that one.",
  cargo: "I’m only here to supervise.",
  paint: "New paint. No relation.",
  cargoPassed: "I usually carry four.",
  ring: "Just stand there and look sponsored.",
  leftRing: "You left. That was the whole job.",
  bumpedAgain: "We covered ramming.",
  finale: "We have completely different styles.",
};

/** Chooses Kevin's line from the lesson state. Each cue fires once until it clears. */
export function createCoachScript() {
  let line = "", until = 0, queued = null, seen = {};
  function say(key, now, ms = SHOW_MS) {
    line = lines[key];
    until = now + ms;
    queued = null;
  }
  /** True on the first step that a condition holds. */
  function once(key, on) {
    const first = on && !seen[key];
    seen[key] = on;
    return first;
  }
  return {
    get line() { return line; },
    begin(index, now, { retry = false, ramPassed = false } = {}) {
      seen = {};
      line = "";
      queued = null;
      if (!coached(index)) return;
      if (retry) return say("playerFell", now);
      say(index === 4 && ramPassed ? "returned" : openers[index], now);
      if (index === 4) queued = "paint";
    },
    /** `distance` is from the player to Kevin. `missed` marks a gate left behind. */
    update(state, { player, distance, bumped, missed, outcome }, now) {
      if (!coached(state.index)) return;
      if (outcome === "passed") {
        if (once("passed", true)) say(passes[state.index], now);
        return;
      }
      if (state.index === 0 && once("missedGate", missed)) say("missedGate", now);
      if (state.index === 2 && once("bar" + state.bar, state.bar > 15)) say("missedBar", now);
      if (state.index === 5 && once("leftRing", state.elapsed > 0 && !state.zone.personalInside)) say("leftRing", now);
      if (state.index === 1) {
        const multiplier = player.boostChargeMultiplier;
        const fired = player.ramBoostActiveUntilMs > now;
        if (once("tooQuick", state.tooQuick)) say("tooQuick", now);
        if (once("fired", fired)) {
          // Before the short burst, any longer hold is too long. After it, any release is too early.
          if (multiplier <= .5) say("short", now);
          else say(state.short ? "early" : "tooMuch", now);
        }
      }
      if (state.index === 3) {
        // The hit cuts him off, so his half sentence stays up until he falls.
        if (once("close", distance < 10 && !state.hit)) say("ramClose", now, 9000);
      } else if (once("bumped", bumped)) say(state.index > 3 ? "bumpedAgain" : "bumped", now);
      if (now < until) return;
      if (queued) say(queued, now);
      else line = "";
    },
  };
}

const openers = ["drive", "boost", "hop", "ram", "cargo", "ring"];
const passes = ["drivePassed", "boostPassed", "hopPassed", "ramPassed", "cargoPassed", "finale"];

const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

/** True when the straight path from a to b stays clear of the sundial. */
export function clearPath(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, -(a.x * dx + a.z * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a.x + t * dx, a.z + t * dz) > SUNDIAL_CLEARANCE;
}

/** Drives Kevin between marks. A ram always wins over his own steering. */
export function createCoachDriver(cart) {
  let goal = null, path = [], mark = MARKS[3], startAt = 0, hopZ = null, parkedAt = 0;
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
      hopZ = mark.hopAt == null ? null : state.z - mark.hopAt;
      startAt = now + (mark.delay ?? 0);
      parkedAt = now;
      cart.isChargingBoost = false;
      return { ...spot(mark.side, mark.ahead), yaw: path.length ? 0 : Math.PI };
    },
    /** @returns {"Boost" | "Hop" | null} the sound of a move he makes on this step */
    update(player, now, dt) {
      const p = cart.body.translation(), v = cart.body.linvel();
      const q = player.body.translation(), w = player.body.linvel();
      const pace = Math.hypot(w.x, w.z);
      // A shove rolls out before he steers again. In the ram lesson he never does.
      if (p.y < -.5 || (cart.lastRamTimeMs > 0 && (mark === MARKS[3] || now - cart.lastRamTimeMs < 1500))) {
        goal = hopZ = null;
        path = [];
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
      if (hopZ != null && p.z < hopZ) {
        hopZ = null;
        cart.lastHopAtMs = now;
        cart.body.applyImpulse({ x: 0, y: CONFIG.cart.hop.impulse, z: 0 }, true);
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
