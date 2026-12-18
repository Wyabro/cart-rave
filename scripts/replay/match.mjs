import assert from "node:assert/strict";
import { RAPIER } from "../../src/physics/rapierInstance.js";
import * as state from "../../src/stores/gameStore.js";
import { initBlueLight, updateBlueLight, getBlueLightView } from "../../src/modes/blueLightSpecial.js";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { checkRegulation, recordTimerResult } from "../../src/regulation.js";
import { CONFIG } from "../../src/config.js";
import { runFixedPhysicsStep } from "../../src/simulation.js";

// Fresh world and host clock. No tape, external scores, renderer or sound.
export function runMatch() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const eventQueue = new RAPIER.EventQueue(true);
  try {
    const dt = CONFIG.fixedTimeStep;
    world.timestep = dt;
    world.createCollider(RAPIER.ColliderDesc.cuboid(32, 1, 32).setTranslation(0, -1, 0));
    const allCarts = [];
    const start = 1000;
    state.resetRoundToLobby();
    initBlueLight({
      getIsHost: () => true,
      getZoneSeed: () => 42,
      getAllCarts: () => allCarts,
      addScores: state.addScores,
      getRulesetId: () => "blueLightSpecial",
      getArenaZoneParams: () => ({
        spawnRingRadius: 26.4, spawnAngleOffset: 0, innerRadius: 3.63, deckRadius: 26.4, hazards: null,
      }),
    });
    state.setRoundStartedAtMs(start);
    state.setRoundPhase("running");
    updateBlueLight(start);
    const { zoneX, zoneZ } = getBlueLightView();
    // One defender occupies the opening zone. The second cart starts outside the ring.
    for (const [slotIndex, x, z] of [[0, zoneX, zoneZ], [1, 0, 0]]) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.51, z));
      const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.8), body);
      allCarts.push({ slotIndex, body, collider, ramBoostActiveUntilMs: 0 });
    }
    const limit = Math.round(ROUND_DURATION_MS / (1000 * dt));
    const slots = allCarts.map(() => ({ kind: "human" }));
    const host = {
      getRoundState: state.getRoundState,
      isScoreTied: state.isScoreTied,
      getRoundScores: state.getRoundScores,
      endRound() {
        recordTimerResult(state);
        state.syncRoundPhase("podium");
      },
    };
    for (let step = 1; step <= limit; step++) {
      const now = start + step * (dt * 1000);
      runFixedPhysicsStep({ world, eventQueue, allCarts, localCart: allCarts[0], dt, now, isHost: true });
      updateBlueLight(now);
      checkRegulation(host, slots, now, ROUND_DURATION_MS, () => assert.fail("Unexpected tie"));
      if (step < limit) assert.equal(state.getRoundState().phase, "running");
    }
    const round = state.getRoundState();
    assert.equal(round.phase, "podium");
    assert.equal(round.winnerSlotIndex, 0);
    assert.deepEqual(round.scores, { 0: 20, 1: 0, 2: 0, 3: 0 });
    assert.equal(round.endReason, "timer");
    console.log("Blue Light", limit, round.scores, round.winnerSlotIndex);
  } finally {
    eventQueue.free();
    world.free();
  }
}

