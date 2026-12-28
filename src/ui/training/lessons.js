import { CONFIG } from "../../config.js";
import { getEffectiveBoostChargeTimeMs } from "../../directives/directiveModifiers.js";
import { createCheckoutRush } from "../../modes/checkoutRush.js";

export const boostReps = 2;

// Parallel lanes stay clear of the raised sundial. The ram lane ends between
// two mooring posts on the north edge. Distances are in world metres.
/** @type {Array<[string, string, number, number, string, string]>} */
const rows = [
  ["Drive", "Steer through three gates, then brake.", 14, 18, "#22e6ff", "Nice stop"],
  ["Boost", "Use boost without the throttle.", -14, 21, "#ffdb5b", "Both boosts mastered"],
  ["Hop", "Hop over all three light bars. You can steer in the air.", -16, 26, "#ff55d7", "Tip · Hop while turning to drift"],
  ["Ram", "Knock Kevin off the edge. Stay on deck.", 10, 1, "#ff55d7", "Ring out"],
  ["Cargo", "Bank three bags. A full load earns a bonus.", 14, 18, "#54ffbc", "Checked out"],
  ["Blue Light", "Stay in the blue ring to score.", -18, 13, "#22e6ff", "Point earned"],
];
export const lessons = rows.map(([title, goal, x, z, color, success]) => ({ title, goal, x, z, color, success }));

const practice = { title: "Free practice", goal: "Turn at speed, then hop and hold boost to charge faster.", x: 14, z: 18, color: "#22e6ff" };
export function beginLesson(index) {
  const info = index === lessons.length ? practice : lessons[index];
  const { x, z } = info;
  const gates = index === 0 ? [10, 20, 30] : [];
  // Spaced so that a cart at top speed lands before the next bar.
  const bars = index === 2 ? [10, 28.5, 47] : [];
  const rush = index === 4 ? createCheckoutRush({
    homes: [8, 16, 24].map(d => ({ x, z: z - d })),
    checkout: { x, z: z - 34, radius: 3.4 },
    drop: (x, z) => ({ x, z }),
  }, "practice") : null;
  const zone = index === 5 ? {
    zoneX: x, zoneY: 0, zoneZ: z - 16, index: 0, personalInside: false,
    personalProgress01: 0, warnRemainingMs: null,
  } : null;
  return {
    index, info, x, z, gates, bars, rush, zone, cleared: 0, hit: false, elapsed: 0,
    short: 0, full: 0, lastBoostAt: -Infinity, charging: false, tooQuick: false, banked: 0, hoppedAt: 0,
  };
}

// The accumulated training clock can put a half-charge a fraction above 0.5.
export function isShortBurst(multiplier) {
  return multiplier > 0 && multiplier <= .5 + 1e-9;
}

/** @returns {string} the boost lesson's prompt. `spent` covers the burst and its cooldown. */
export function boostHint(state, player, spent, now) {
  const needFull = state.short === boostReps;
  if (spent) {
    const multiplier = player.boostChargeMultiplier;
    if (needFull && state.full === boostReps) return "Both boosts mastered";
    if (multiplier >= CONFIG.cart.ramBoost.boostCharge.boostMaxMultiplier) {
      return needFull ? "Full boost! Release for the next one" : "Full boost! Next, try a short press";
    }
    if (!isShortBurst(multiplier)) return needFull ? "Too early. Hold until it fires" : "Release sooner for a short burst";
    return needFull ? "Next, hold for full boost" : "Short burst! One more";
  }
  if (player.isChargingBoost) {
    if (needFull) return "Keep holding until it fires";
    // Physics samples release on the next tick. A drift advances the charge
    // meter only while held, and never shortens the 100 ms cancellation window.
    const releaseAt = now + CONFIG.fixedTimeStep * 1000;
    const pressedAt = player.driftPressMs ?? player.boostChargeStartedAtMs;
    if (releaseAt - pressedAt <= 100.000001) return "Hold briefly";
    const charge = (releaseAt - player.boostChargeStartedAtMs) / getEffectiveBoostChargeTimeMs();
    if (isShortBurst(charge)) return "Release now";
    return state.full < boostReps ? "Keep holding for full boost" : "Release sooner on the next try";
  }
  if (state.tooQuick) return needFull ? "Too quick. Hold until it fires" : "Press a little longer, then release";
  return needFull ? "Hold for full boost" : "Hold briefly, then release";
}

export function advanceLesson(state, player, bot, now, dt) {
  const p = player.body.translation();
  const dx = p.x - state.x;
  const distance = state.z - p.z;
  if (p.y < -1 || Math.max(Math.abs(p.x), Math.abs(p.z), (Math.abs(p.x) + Math.abs(p.z)) * Math.SQRT1_2) > 32) {
    return "Off the deck";
  }
  switch (state.index) {
    case 0: {
      const gate = state.gates[state.cleared];
      if (gate != null && Math.abs(distance - gate) < .65 && Math.abs(dx) <= 4.25) state.cleared++;
      if (state.cleared === state.gates.length) {
        const v = player.body.linvel();
        if (Math.hypot(v.x, v.z) < 2) return "passed";
      }
      break;
    }
    case 1: {
      // Each launch spans many physics ticks. Count it once, in either order.
      if (player.ramBoostActiveUntilMs > now) {
        if (state.lastBoostAt !== player.lastRamBoostTimeMs) {
          state.lastBoostAt = player.lastRamBoostTimeMs;
          if (player.boostChargeMultiplier >= CONFIG.cart.ramBoost.boostCharge.boostMaxMultiplier) {
            state.full = Math.min(boostReps, state.full + 1);
          } else if (isShortBurst(player.boostChargeMultiplier)) {
            state.short = Math.min(boostReps, state.short + 1);
          }
        }
      } else if (state.charging && !player.isChargingBoost) state.tooQuick = true;
      // Show the last launch before freezing the lesson for its result.
      if (state.short === boostReps && state.full === boostReps && now - state.lastBoostAt >= 450) return "passed";
      state.charging = player.isChargingBoost;
      if (state.charging) state.tooQuick = false;
      break;
    }
    case 2: {
      // One bar per hop, in any order and either direction, so a missed bar
      // can be hopped on the way back.
      if (player.lastHopAtMs !== state.hoppedAt && Math.abs(dx) <= 6 && player.hopAirborne && p.y > .65) {
        const i = state.bars.findIndex(bar => Math.abs(distance - bar) <= 1.5);
        if (i >= 0) {
          state.bars.splice(i, 1);
          state.cleared++;
          state.hoppedAt = player.lastHopAtMs;
          if (!state.bars.length) return "passed";
        }
      }
      break;
    }
    case 3:
      state.hit ||= bot.lastRamTimeMs > 0;
      if (state.hit && bot.body.translation().y < -2) return "passed";
      break;
    case 4: {
      const awards = state.rush.step([player], dt);
      if (awards.length) state.banked += state.rush.slots[0].receipt.values.length;
      if (state.banked >= 3) return "passed";
      break;
    }
    case 5: {
      const { radiusM, accrualMs } = CONFIG.modes.blueLightSpecial;
      const ring = state.zone;
      ring.personalInside = Math.hypot(p.x - ring.zoneX, p.z - ring.zoneZ) <= radiusM;
      if (ring.personalInside) state.elapsed += dt * 1000;
      // Round out floating-point error at the fixed-step boundary.
      ring.personalProgress01 = state.elapsed >= accrualMs - 1e-6 ? 1 : state.elapsed / accrualMs;
      if (ring.personalProgress01 >= 1) return "passed";
    }
  }
  return null;
}
