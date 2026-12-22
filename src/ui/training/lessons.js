import { CONFIG } from "../../config.js";
import { createCheckoutRush } from "../../modes/checkoutRush.js";

// Parallel lanes stay clear of the raised sundial. The ram lane ends between
// two mooring posts on the north edge. Distances are in world metres.
/** @type {Array<[string, string, number, number, string, string]>} */
const rows = [
  ["Drive", "Pass through all three gates.", 14, 18, "#22e6ff", "All gates cleared"],
  ["Boost", "Boost through the gold gate.", -14, 21, "#ffdb5b", "Full boost"],
  ["Drift", "Hop as you turn right. Drift through the bend.", -14, 18, "#ff55d7", "Drift complete"],
  ["Ram", "Knock the bot off the edge. Stay on deck.", 10, 1, "#ff55d7", "Ring out"],
  ["Cargo", "Take three bags to checkout.", 14, 18, "#54ffbc", "Banked +4"],
  ["Blue Light", "Stay in the blue ring to score.", -18, 13, "#22e6ff", "Point earned"],
];
export const lessons = rows.map(([title, goal, x, z, color, success]) => ({ title, goal, x, z, color, success }));

export function beginLesson(index) {
  const { x, z } = lessons[index];
  const gates = index === 0 ? [10, 20, 30] : index === 1 ? [28] : [];
  const rush = index === 4 ? createCheckoutRush({
    homes: [8, 16, 24].map(d => ({ x, z: z - d })),
    checkout: { x, z: z - 34, radius: 3.4 },
    drop: (x, z) => ({ x, z }),
  }, "practice") : null;
  const zone = index === 5 ? {
    zoneX: x, zoneY: 0, zoneZ: z - 16, index: 0, personalInside: false,
    personalProgress01: 0, warnRemainingMs: null,
  } : null;
  return { index, x, z, gates, rush, zone, cleared: 0, drifted: false, hit: false, elapsed: 0 };
}

export function advanceLesson(state, player, bot, now, dt) {
  const p = player.body.translation();
  const dx = p.x - state.x;
  const distance = state.z - p.z;
  if (p.y < -1 || Math.max(Math.abs(p.x), Math.abs(p.z), (Math.abs(p.x) + Math.abs(p.z)) * Math.SQRT1_2) > 32) {
    return "Off the deck";
  }
  switch (state.index) {
    case 0:
    case 1: {
      if (state.index === 1 && player.ramBoostActiveUntilMs > now && player.boostChargeMultiplier < .99) {
        return "Short boost. Hold until full";
      }
      const gate = state.gates[state.cleared];
      if (distance < gate) break;
      if (Math.abs(dx) > 3.75) return "Missed the gate";
      if (state.index === 1 && !(player.ramBoostActiveUntilMs > now && player.boostChargeMultiplier >= .99)) {
        return "Hold boost until it fires";
      }
      state.cleared++;
      return state.cleared === state.gates.length ? "passed" : null;
    }
    case 2:
      if (player.driftMix > .4 && distance > 17 && distance < 41 && dx < 10 && player.body.linvel().x > 1) state.drifted = true;
      if (state.drifted && dx > 9 && distance > 24 && distance < 42) return "passed";
      if (dx > 12 || distance > 44 || dx < -9) return "Turn and hop at the arrows";
      break;
    case 3:
      state.hit ||= bot.lastRamTimeMs > 0;
      if (state.hit && bot.body.translation().y < -2) return "passed";
      break;
    case 4: {
      state.rush.step([player], dt);
      const receipt = state.rush.slots[0].receipt;
      if (receipt) return receipt.values.length === 3 ? "passed" : "Collect all three bags";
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
