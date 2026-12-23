// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyRammingImpulse } from "../../src/simulation.js";
import { drainHostCollisionBatch } from "../../src/hostCollisionBatch.js";
import { attackNotice, resetCombatFeedback } from "../../src/scoring/combatFeedback.js";
import { PerspectiveCamera } from "three";
import { initCameraFollow } from "../../src/camera.js";
import { CONFIG } from "../../src/config.js";
import * as Netcode from "../../src/netcode.js";
import { encodeHostStateSnapshot } from "../../src/netcode/binary.js";
import { createCartOrchestration } from "../../src/orchestration/cartOrchestration.js";
import { buildNetcodeGameBridge } from "../../src/orchestration/gameSession.js";
import * as GameState from "../../src/stores/gameStore.js";

const hooks = Netcode.__netcodeTestHooks;
const original = Netcode.getRegisteredGameCallbacksForTest();
let carts, context, camera;

beforeEach(() => {
  hooks.resetNetState();
  GameState.setRoundPhase("running");
  hooks.setHostIdForTest("host");
  hooks.setHostStateForTest({ youConnId: "guest", netSlots: [{ connId: "guest" }, { connId: "host" }] });
  carts = [{ slotIndex: 0, body: { linvel: () => ({ x: 0, y: 0, z: 0 }) } }, { slotIndex: 1 }];
  hooks.setGetAllCartsForTest(() => carts);
  camera = new PerspectiveCamera(55);
  initCameraFollow(camera, CONFIG.camera);
  context = null;
  Netcode.registerGameCallbacks(buildNetcodeGameBridge(() => context, { returnToMenu() {} }));
});

afterEach(() => {
  Netcode.restoreGameCallbacksForTest(original);
  hooks.resetNetState();
  GameState.resetRoundToLobby();
});

function replay(slotB, slotA = 0) {
  const impact = { slotA, slotB, intensity: 0.8, midpoint: { x: 0, y: 1, z: 0 } };
  if (slotB >= 0) impact.rammerSlot = slotA;
  hooks.dispatchP2P(encodeHostStateSnapshot({ seq: 7, tHost: 1000, carts: [], collisions: [impact] }), "host");
}

it.each([[-1, "floor", 4], [-2, "edge", 0.2], [-3, "edge", 0.2]])(
  "uses the host's impact category for slotB %i even when guest velocity has changed",
  (slotB, type, lostSpeed) => {
    carts[0]._preStepLinvel = { x: lostSpeed, y: 0, z: 0 };
    const cart = createCartOrchestration({ camera, getAllCartsRef: () => carts });
    context = { onCartImpactSquash: vi.fn(cart.squashCartsOnImpact) };
    replay(slotB);
    const kick = camera.userData.followState.kickVelocity;
    if (type === "floor") {
      expect(kick.y).toBeGreaterThan(0);
      expect(kick.x).toBe(0);
    } else {
      expect(kick.x).toBeLessThan(0);
      expect(kick.y).toBe(0);
    }
    expect(context.onCartImpactSquash).toHaveBeenCalledWith(null, carts[0], 0.8, 0, 0, type);
  },
);

it("counts a guest's boost contact when the host wins a clash without awarding a guest hit", () => {
  resetCombatFeedback();
  carts[0].ramBoostActiveUntilMs = performance.now() + 1000;
  const collisions = [{ slotA: 1, slotB: 0, rammerSlot: 1, clash: true, isBoosting: true,
    intensity: 1.35, midpoint: { x: 0, y: 1, z: 0 } }];
  hooks.dispatchP2P(encodeHostStateSnapshot({ seq: 7, tHost: 1000, carts: [], collisions }), "host");
  expect(carts[0]._boostHitLanded).toBe(true);
  expect(attackNotice()).toBeNull();
});

it("keeps the original three arguments for a ram", () => {
  context = { onCartImpactSquash: vi.fn() };
  replay(0, 1);
  expect(context.onCartImpactSquash).toHaveBeenCalledWith(carts[1], carts[0], 0.8);
});

it("safely ignores an impact before the session context is available", () => {
  expect(() => replay(-2)).not.toThrow();
});

it("plays a solver-only impact through the host snapshot without a guest hit notice", () => {
  resetCombatFeedback();
  drainHostCollisionBatch();
  context = { onCartImpactSquash: vi.fn() };
  const pos = { x: 0, y: 1, z: 2 };
  carts[0].body.translation = () => pos;
  applyRammingImpulse(carts[0], carts[1],
    { pos, linvel: { x: 0, y: 0, z: -6 } },
    { pos: { ...pos, z: 0 }, linvel: { x: 0, y: 0, z: 0 } },
    {}, true, 1000);
  const collisions = drainHostCollisionBatch();
  expect(collisions).toMatchObject([{ presentationOnly: true, rammerSlot: 0 }]);
  hooks.dispatchP2P(encodeHostStateSnapshot({ seq: 7, tHost: 1000, carts: [], collisions }), "host");
  expect(context.onCartImpactSquash).toHaveBeenCalledOnce();
  expect(attackNotice()).toBeNull();
});
