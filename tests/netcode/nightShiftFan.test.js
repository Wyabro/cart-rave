// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { __netcodeTestHooks as hooks, applySnapshotToCartBody, getLatestSnap,
  getIsHost, sampleAuthoritativeCartState, serializeCartToWire } from "../../src/netcode.js";
import { encodeHostStateSnapshot } from "../../src/netcode/binary.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import { runFixedPhysicsStep, setLevelHazards } from "../../src/simulation.js";
import { getRoundClockNowMs } from "../../src/roundClock.js";
import * as GameState from "../../src/stores/gameStore.js";

const roof = getNightShiftBlockoutHazards();
const [fan] = roof.acLaunchers;
let start;

function cartAt(x, y, vx, vy) {
  let p = { x, y, z: 0 }, lv = { x: vx, y: vy, z: 0 };
  return {
    slotIndex: 0, respawnAtMs: null,
    body: {
      translation: () => p, linvel: () => lv,
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
      angvel: () => ({ x: 0, y: 0, z: 0 }),
      setTranslation: v => { p = v; }, setLinvel: v => { lv = v; },
      setRotation() {}, setAngvel() {}, applyTorqueImpulse() {},
      mass: () => 1,
      applyImpulse(v) { lv = { x: lv.x + v.x, y: lv.y + v.y, z: lv.z + v.z }; },
    },
  };
}

function step(cart, elapsed, isHost, onAcLauncherFired) {
  runFixedPhysicsStep({
    world: { step() {} }, eventQueue: { drainCollisionEvents() {} },
    allCarts: [cart], localCart: isHost ? null : cart, remoteInputs: null,
    dt: 1/60, now: elapsed, roundNowMs: start + elapsed, isHost,
    callbacks: { getAxis: () => ({ forward: 0, turn: 0 }), onAcLauncherFired },
  });
}

function send(cart, seq, elapsed, attr = null) {
  hooks.dispatchP2P(encodeHostStateSnapshot({
    tHost: start + elapsed, seq, attr,
    carts: [serializeCartToWire(cart)],
  }), "host");
}

beforeEach(() => {
  start = Math.floor(getRoundClockNowMs()) - 13500;
  hooks.resetNetState();
  hooks.setHostIdForTest("host");
  hooks.setHostStateForTest({ isHost: false, youConnId: "guest",
    netSlots: [{ kind: "human", connId: "guest" }] });
  GameState.setRoundPhase("running");
  GameState.setRoundStartedAtMs(start);
  setLevelHazards(roof);
});

afterEach(() => {
  hooks.setGetAllCartsForTest(null);
  hooks.resetNetState();
  setLevelHazards(null);
  GameState.resetRoundToLobby();
});

it("waits for the host blast, presents it once and follows the airborne and landing packets", () => {
  const host = cartAt(0, 1, 7, 0), guest = cartAt(0, 1, 7, 0);
  const fired = vi.fn();
  step(host, 13499, true);
  expect(host.body.linvel().y).toBe(0);
  step(guest, 13510, false, fired);
  expect(guest.body.linvel().y).toBe(0);
  expect(fired).not.toHaveBeenCalled();
  step(host, 13500, true);
  send(host, 1, 13500);
  applySnapshotToCartBody(guest, getLatestSnap().carts[0]);
  expect(guest.body.linvel().y).toBe(fan.verticalSpeed);
  expect(guest.body.linvel().x).toBeCloseTo(host.body.linvel().x);
  step(guest, 13550, false, fired);
  step(guest, 13567, false, fired);
  expect(fired).toHaveBeenCalledTimes(1);
  send(cartAt(10, 38, 6, 1), 2, 14950);
  send(cartAt(10.3, 38.025, 6, 0), 3, 15000);
  const apex = sampleAuthoritativeCartState(0, start + 14975);
  expect(apex.p[0]).toBeCloseTo(10.15);
  expect(apex.p[1]).toBeCloseTo(38.0125);
  send(cartAt(29, 4, 5, 0), 5, 17200);
  send(cartAt(28, 8, 5, -30), 4, 17100);
  applySnapshotToCartBody(guest, getLatestSnap().carts[0]);
  expect(guest.body.translation().y).toBe(roof.sampleFloorY(29, 0) + 1);
  expect(guest.body.linvel().y).toBe(0);
});

it("keeps the falling cart marker even before normal credit expires and drops it on demotion", () => {
  const host = cartAt(0, 1, 15, 0);
  hooks.setGetAllCartsForTest(() => [host]);
  const hit = { attackerSlotIndex: 1, timestamp: start + 13400 };
  GameState.replaceLastHitBy(new Map([[0, hit]]));
  step(host, 13500, true);
  const attr = hooks.buildAttributionWire(start + 13900);
  GameState.clearAllHits();
  const promoted = cartAt(0, 1, 0, 0);
  hooks.setGetAllCartsForTest(() => [promoted]);
  send(cartAt(6, 20, 15, 40), 3, 13900, attr);
  hooks.applyHostMigration({ hostId: "guest" });
  expect(promoted.fanLaunchHit).toBeTruthy();
  expect(promoted.fanLaunchHit).toBe(GameState.getLastHitBy().get(0));
  hooks.applyHostMigration({ hostId: "host" });
  expect(promoted.fanLaunchHit).toBeNull();
});

it.each(["fall", "bank", "later hit"])("preserves fan credit across promotion only for a direct flight (%s)", outcome => {
  const host = cartAt(0, 1, 15, 0);
  const original = { attackerSlotIndex: 1, timestamp: start + 13450, wasCritical: true, impactSpeed: 23, fromPodium: false };
  GameState.replaceLastHitBy(new Map([[0, original]]));
  hooks.setGetAllCartsForTest(() => [host]);
  step(host, 13500, true);
  expect(host.fanLaunchHit).toBe(original);
  if (outcome === "later hit") {
    const newer = { ...original, attackerSlotIndex: 2, timestamp: start + 16700 };
    GameState.replaceLastHitBy(new Map([[0, newer]]));
  }
  const attr = hooks.buildAttributionWire(start + 16900);
  GameState.clearAllHits();
  const promoted = cartAt(0, 1, 0, 0);
  hooks.setGetAllCartsForTest(() => [promoted]);
  send(cartAt(outcome === "bank" ? 29 : 40, 8, 5, -30), 10, 16900, attr);
  expect(promoted.fanLaunchHit).toBeUndefined();
  hooks.applyHostMigration({ hostId: "guest" });
  expect(getIsHost()).toBe(true);
  expect(promoted.body.translation().y).toBe(8);
  const hit = GameState.getLastHitBy().get(0);
  expect(hit?.attackerSlotIndex).toBe(outcome === "later hit" ? 2 : 1);
  if (outcome !== "later hit") expect(promoted.fanLaunchHit).toBe(hit);
  promoted.body.setTranslation({ ...promoted.body.translation(), y: 4 });
  step(promoted, 17000, true);
  const credit = GameState.getLastHitBy().get(0);
  if (outcome === "fall") expect(credit.timestamp).toBeGreaterThan(hit.timestamp);
  else expect(credit).toBe(hit);
  expect(promoted.fanLaunchHit).toBeFalsy();
});
