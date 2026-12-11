import { afterEach, describe, expect, it, vi } from "vitest";
import * as GameState from "../../src/stores/gameStore.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import {
  computeAcLauncherVelocity,
  runFixedPhysicsStep,
  setLevelHazards,
} from "../../src/simulation.js";

function makeCart(x, z, velocity = { x: 0, y: 0, z: 0 }) {
  const cart = {
    slotIndex: 0,
    position: { x, y: 1.077, z },
    velocity: { ...velocity },
    respawnAtMs: null,
    pendingRam: null,
    isSuddenDeathSpectator: false,
  };
  cart.body = {
    translation: () => ({ ...cart.position }),
    linvel: () => ({ ...cart.velocity }),
    mass: () => 2,
    applyImpulse: vi.fn((impulse) => {
      cart.velocity.x += impulse.x / 2;
      cart.velocity.y += impulse.y / 2;
      cart.velocity.z += impulse.z / 2;
    }),
  };
  return cart;
}

function step(cart, { now = 1000, isHost = true, callbacks = undefined } = {}) {
  runFixedPhysicsStep({
    world: { step: vi.fn() },
    eventQueue: { drainCollisionEvents: vi.fn() },
    allCarts: [cart],
    localCart: null,
    remoteInputs: null,
    dt: 1 / 60,
    now,
    isHost,
    callbacks,
  });
}

afterEach(() => {
  setLevelHazards(null);
  GameState.resetRoundToLobby();
});

describe("NIGHT-SHIFT-VENT-1", () => {
  it("registers AC launchers even when the square roof has no internal holes", () => {
    GameState.setRoundPhase("running");
    const hazards = getNightShiftBlockoutHazards();
    expect(hazards.squareHoles).toEqual([]);
    setLevelHazards(hazards);
    const cart = makeCart(-13, -23);

    step(cart);

    expect(cart.body.applyImpulse).toHaveBeenCalledTimes(1);
  });

  it("fires each deck vent once per visit at deck height and rearms after driving clear", () => {
    const hazards = getNightShiftBlockoutHazards();
    setLevelHazards(hazards);
    GameState.setRoundPhase("running");
    const vents = hazards.acLaunchers.filter(v => v.kind === "stage");
    expect(vents).toHaveLength(2);
    for (const vent of vents) {
      const cart = makeCart(vent.x, vent.z);
      step(cart);
      expect(cart.body.applyImpulse).not.toHaveBeenCalled();
      cart.position.y += vent.surfaceY;
      step(cart);
      const side = Math.sign(vent.x);
      expect(vent.x).toBe(23 * side);
      expect(vent.z * side + vent.halfWidth).toBeCloseTo(6);
      expect(cart.velocity).toEqual({ x: 0, y: 12, z: 12 * side });
      // Check entry at each corner, including the edge closest to the ramp.
      for (const dx of [-vent.halfWidth, vent.halfWidth]) {
        for (const dz of [-vent.halfWidth, vent.halfWidth]) {
          const pos = { x: vent.x + dx, z: vent.z + dz };
          const velocity = computeAcLauncherVelocity(vent, pos);
          const flight = (velocity.y + Math.sqrt(velocity.y ** 2 + 48 * vent.surfaceY)) / 24;
          expect(side * (pos.z + velocity.z * flight)).toBeGreaterThan(8);
          expect(Math.abs(pos.z + velocity.z * flight)).toBeLessThan(34);
          expect(Math.abs(pos.x + velocity.x * flight)).toBeLessThan(34);
        }
      }
      cart.velocity.y = 0;
      cart.position.z = vent.z + vent.halfWidth + 0.05;
      step(cart, { now: 2400 });
      cart.position.z = vent.z;
      step(cart, { now: 2500 });
      expect(cart.body.applyImpulse).toHaveBeenCalledTimes(1);
      cart.position.z += 3;
      step(cart, { now: 2600 });
      cart.position.z = vent.z;
      step(cart, { now: 2700 });
      expect(cart.body.applyImpulse).toHaveBeenCalledTimes(2);
    }
  });

  it("fires instantly on the host during running and cancels incoming velocity", () => {
    GameState.setRoundPhase("running");
    setLevelHazards(getNightShiftBlockoutHazards());
    const cart = makeCart(-13, -23, { x: 4, y: -2, z: -3 });

    step(cart);

    expect(cart.body.applyImpulse).toHaveBeenCalledTimes(1);
    const expected = computeAcLauncherVelocity(getNightShiftBlockoutHazards().acLaunchers[0], cart.position);
    expect(cart.velocity.x).toBeCloseTo(expected.x);
    expect(cart.velocity.y).toBeCloseTo(expected.y);
    expect(cart.velocity.z).toBeCloseTo(expected.z);
  });

  it("does not fire on a client or outside the running phase", () => {
    setLevelHazards(getNightShiftBlockoutHazards());
    const clientCart = makeCart(-13, -23);
    GameState.setRoundPhase("running");
    step(clientCart, { isHost: false });
    expect(clientCart.body.applyImpulse).not.toHaveBeenCalled();

    const lobbyCart = makeCart(-13, -23);
    GameState.resetRoundToLobby();
    step(lobbyCart, { isHost: true });
    expect(lobbyCart.body.applyImpulse).not.toHaveBeenCalled();
  });

  it("latches one unit until exit while allowing a different unit to chain", () => {
    GameState.setRoundPhase("running");
    setLevelHazards(getNightShiftBlockoutHazards());
    const cart = makeCart(-13, -23);

    step(cart, { now: 1000 });
    step(cart, { now: 2000 });
    expect(cart.body.applyImpulse).toHaveBeenCalledTimes(1);

    cart.position.x = 13;
    cart.position.z = 23;
    cart.velocity = { x: 0, y: 0, z: 0 };
    step(cart, { now: 2050 });
    expect(cart.body.applyImpulse).toHaveBeenCalledTimes(2);
    expect(cart.velocity.x).toBeGreaterThan(0);
    expect(cart.velocity.z).toBeLessThan(0);
  });

  it("requires the same unit cooldown to expire after the cart exits", () => {
    GameState.setRoundPhase("running");
    setLevelHazards(getNightShiftBlockoutHazards());
    const cart = makeCart(-13, -23);

    step(cart, { now: 1000 });
    cart.position.x = -10;
    cart.velocity = { x: 0, y: 0, z: 0 };
    step(cart, { now: 1100 });
    cart.position.x = -13;
    step(cart, { now: 1200 });
    expect(cart.body.applyImpulse).toHaveBeenCalledTimes(1);

    cart.position.x = -10;
    step(cart, { now: 1700 });
    cart.position.x = -13;
    step(cart, { now: 1800 });
    expect(cart.body.applyImpulse).toHaveBeenCalledTimes(2);
  });

  it("notifies onAcLauncherFired on host launch and suppresses it during reconcile replay", () => {
    GameState.setRoundPhase("running");
    setLevelHazards(getNightShiftBlockoutHazards());
    const onAcLauncherFired = vi.fn();

    const replayCart = makeCart(-13, -23);
    step(replayCart, { now: 1000, callbacks: { isReconcileReplay: true, onAcLauncherFired } });
    expect(onAcLauncherFired).not.toHaveBeenCalled();

    const liveCart = makeCart(-13, -23);
    step(liveCart, { now: 1000, callbacks: { isReconcileReplay: false, onAcLauncherFired } });
    expect(onAcLauncherFired).toHaveBeenCalledTimes(1);
    expect(onAcLauncherFired).toHaveBeenCalledWith("west-route", liveCart);
  });
});
