import { yawFromQuaternion } from "../../src/simulation.js";
import { getRoundState } from "../../src/stores/gameStore.js";
import { CONFIG } from "../../src/config.js";
import { updateBlueLight } from "../../src/modes/blueLightSpecial.js";

const BOOST_CYCLE_STEPS = 300;
const BOOST_HOLD_STEPS = 80;

/**
 * Stand-in for the local driver. It chases the nearest rival and boosts often, so the
 * bots see a moving target, get rammed and get offered shoves. It ignores the edges.
 */
export function chaseNearest(carts, local, step) {
  const idle = { forward: 0, turn: 0, boostHeld: false };
  if (!local?.body || local.respawnAtMs != null) return idle;
  const p = local.body.translation();
  let nearest = null;
  let best = Infinity;
  for (const c of carts) {
    if (c === local || !c?.body || c.respawnAtMs != null) continue;
    const q = c.body.translation();
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < best) {
      best = d;
      nearest = q;
    }
  }
  if (!nearest) return idle;
  const error = Math.atan2(p.x - nearest.x, p.z - nearest.z) - yawFromQuaternion(local.body.rotation());
  const turn = Math.atan2(Math.sin(error), Math.cos(error)) * 1.6;
  return {
    forward: 0.9,
    turn: Math.max(-1, Math.min(1, turn)),
    boostHeld: step % BOOST_CYCLE_STEPS < BOOST_HOLD_STEPS,
  };
}

/**
 * Runs the rest of a live round in one loop on a simulated clock. It uses the normal
 * host physics step and round flow, without drawing. Only the recorder calls it.
 */
export function runFastRound({ loopState, physics, runPhysicsStep, updateFlow }) {
  const dt = CONFIG.fixedTimeStep;
  const carts = physics.getAllCartsRef();
  const local = physics.getLocalCart();
  const api = window.replay01;
  let now = performance.now();
  let step = 0;
  physics.getSimulationCallbacks(true).getAxis = () => chaseNearest(carts, local, step);
  performance.now = () => now;
  try {
    while (!api.done && getRoundState().phase === "running") {
      now += dt * 1000;
      step += 1;
      loopState.accumulator = dt;
      runPhysicsStep(loopState, physics, { now, dt });
      updateBlueLight(now, local?.slotIndex);
      updateFlow(now, dt);
    }
  } finally {
    delete performance.now;
  }
}
