// Kevin coaches the lessons he appears in. He talks over the plain prompt and
// never replaces it. His cart is staged here, outside the match AI, so that
// training needs no round phase, bot targets or difficulty.

const SHOW_MS = 3600;
const TOP_SPEED = 17;
const DASH_SPEED = 30;
const BRAKING = 24;
/** Metres kept clear around the raised sundial. */
const SUNDIAL_CLEARANCE = 12;
const DECK_REACH = 23;

/** Where Kevin waits, relative to the lesson's start. He stays on the rim side of the lane. */
const MARKS = {
  1: { side: 5.2, ahead: 6, dash: 13 },
  3: { side: 0, ahead: 22, dash: 0 },
  4: { side: 5.2, ahead: 12, dash: 0 },
};
export const coached = index => Object.hasOwn(MARKS, index);

export const lines = {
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
  cargoPassed: "We have completely different styles.",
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
      if (index === 1) say("boost", now);
      if (index === 3) say("ram", now);
      if (index === 4) {
        say(ramPassed ? "returned" : "cargo", now);
        queued = "paint";
      }
    },
    /** `distance` is from the player to Kevin. `bumped` marks a ram outside the ram lesson. */
    update(state, { player, distance, bumped, outcome }, now) {
      if (!coached(state.index)) return;
      if (outcome === "passed") {
        if (once("passed", true)) say(state.index === 1 ? "boostPassed" : state.index === 3 ? "ramPassed" : "cargoPassed", now);
        return;
      }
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
      } else if (once("bumped", bumped)) say("bumped", now);
      if (now < until) return;
      if (queued) say(queued, now);
      else line = "";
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
  let goal = null, dashAt = Infinity, dashed = false, parkedAt = 0, index = -1;
  const yawOf = q => Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
  function face(yaw) {
    cart.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    cart.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  return {
    get moving() { return goal != null; },
    /** @returns {{x: number, z: number, yaw: number}} his mark for this lesson */
    begin(state, now) {
      index = state.index;
      const { side, ahead, dash } = MARKS[index];
      const mark = { x: state.x + Math.sign(state.x) * side, z: state.z - ahead };
      goal = null;
      dashed = false;
      parkedAt = now;
      dashAt = dash ? now + 1500 : Infinity;
      cart.isChargingBoost = false;
      return { ...mark, yaw: dash ? 0 : Math.PI };
    },
    /** @returns {boolean} true on the step his demonstration boost fires */
    update(player, now, dt) {
      const p = cart.body.translation(), v = cart.body.linvel();
      const q = player.body.translation(), w = player.body.linvel();
      // The ram lesson leaves him parked. Everywhere else, a shove rolls out first.
      if (index === 3 || p.y < -.5 || (cart.lastRamTimeMs > 0 && now - cart.lastRamTimeMs < 1500)) {
        goal = null;
        cart.isChargingBoost = false;
        parkedAt = now;
        return false;
      }
      let fired = false;
      if (!dashed && now >= dashAt - 700) cart.isChargingBoost = now < dashAt;
      if (!dashed && now >= dashAt) {
        dashed = fired = true;
        cart.lastRamBoostTimeMs = now;
        goal = { x: p.x, z: p.z - MARKS[index].dash, top: DASH_SPEED };
      }
      const yaw = yawOf(cart.body.rotation());
      if (!goal) {
        if (now < dashAt) return fired;
        const speed = Math.hypot(w.x, w.z);
        if (now - parkedAt > 900 && speed > 3 && Math.hypot(q.x - p.x, q.z - p.z) > 14) {
          // Wait further along the player's line, on the side he is already on.
          const fx = w.x / speed, fz = w.z / speed;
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
        return fired;
      }
      const dx = goal.x - p.x, dz = goal.z - p.z;
      const left = Math.hypot(dx, dz);
      const near = Math.hypot(q.x - p.x, q.z - p.z) < 4 && (q.x - p.x) * dx + (q.z - p.z) * dz > 0;
      if (left < .5 || near) {
        goal = null;
        parkedAt = now;
        cart.body.setLinvel({ x: 0, y: v.y, z: 0 }, true);
        return fired;
      }
      const turn = wrap(Math.atan2(-dx, -dz) - yaw);
      const heading = yaw + Math.max(-4 * dt, Math.min(4 * dt, turn));
      const wanted = Math.min(goal.top, Math.sqrt(2 * BRAKING * left)) * Math.max(0, Math.cos(turn));
      const speed = Math.min(wanted, Math.hypot(v.x, v.z) + (goal.top > TOP_SPEED ? 120 : 26) * dt);
      face(heading);
      cart.body.setLinvel({ x: -Math.sin(heading) * speed, y: v.y, z: -Math.cos(heading) * speed }, true);
      return fired;
    },
  };
}
