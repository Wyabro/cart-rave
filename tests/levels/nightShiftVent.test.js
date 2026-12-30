import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as GameState from "../../src/stores/gameStore.js";
import { NIGHT_SHIFT_BLOCKOUT_LAYOUT } from "../../src/levels/rooftop.js";
import { FAN_PERIOD_MS, getFanPhase } from "../../src/physics/nightShiftFan.js";
import {
  isOnPodiumHighGround,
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
    rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
    angvel: () => ({ x: 0, y: 0, z: 0 }),
    applyTorqueImpulse: vi.fn(),
    applyImpulse: vi.fn((impulse) => {
      cart.velocity.x += impulse.x / 2;
      cart.velocity.y += impulse.y / 2;
      cart.velocity.z += impulse.z / 2;
    }),
  };
  return cart;
}

const start = 1_700_000_000_000;
const [fan] = NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers;

function step(cart, elapsedMs, { isHost = true, callbacks, local = false, dt = 1 / 60 } = {}) {
  runFixedPhysicsStep({
    world: { step: vi.fn() },
    eventQueue: { drainCollisionEvents: vi.fn() },
    allCarts: [cart],
    localCart: local ? cart : null,
    remoteInputs: null,
    dt,
    now: 500,
    roundNowMs: elapsedMs == null ? undefined : start + elapsedMs,
    isHost,
    callbacks: { getAxis: () => ({ forward: 0, turn: 0 }), ...callbacks },
  });
}

beforeEach(() => {
  GameState.setRoundPhase("running");
  GameState.setRoundStartedAtMs(start);
  setLevelHazards({
    isSquareArena: true, squareHoles: [], arenaHalf: 36, acLaunchers: [fan],
    isHighGround: (x, z) => Math.abs(x) < 5 && z > 31,
    sampleDriveSurface: (x, z) => ({ onCap: true, y: z > 31 ? 3 : 0 }),
  });
});

afterEach(() => {
  setLevelHazards(null);
  GameState.resetRoundToLobby();
});

describe("Night Shift center fan", () => {
  it("cycles on elapsed round time with a one-second warning", () => {
    expect([-1, 0, 9999, 10000, 12499, 12500, 13499, 13500, 13999, 14000].map(getFanPhase))
      .toEqual(["idle", "idle", "idle", "pull", "pull", "warning", "warning", "blast", "blast", "idle"]);
    expect(getFanPhase(FAN_PERIOD_MS + 13500)).toBe("blast");
  });

  it("pulls radially, strengthens during warning and scales with step duration", () => {
    const cart = makeCart(3, -4);
    step(cart, 9900);
    expect(cart.velocity.x).toBe(0);
    step(cart, 11000);
    const pull = { ...cart.velocity };
    expect(pull.x).toBeCloseTo(-72 * .6 / 60);
    expect(pull.z).toBeCloseTo(-pull.x * 4 / 3);
    expect(pull.y).toBe(0);
    step(cart, 11001, { dt: 1 / 120 });
    expect(cart.velocity.x).toBeCloseTo(1.5 * pull.x);
    step(cart, 12500);
    expect(cart.velocity.x).toBeCloseTo(1.5 * pull.x - 98 * .6 / 60);
    const outside = makeCart(8, 7);
    step(outside, 13000);
    expect(outside.body.applyImpulse).not.toHaveBeenCalled();
  });

  it("pulls beyond the circular blast area and leaves a stationary center cart vertical", () => {
    const corner = makeCart(5, 5);
    step(corner, 12500);
    expect(corner.velocity.x).toBeLessThan(0);
    step(corner, 13500);
    expect(corner.velocity.y).toBe(0);
    const center = makeCart(0, 0);
    step(center, 13000);
    step(center, 13500);
    expect(center.velocity).toEqual({ x: 0, y: fan.verticalSpeed, z: 0 });
  });

  it("preserves the same-step ram, attacker credit and sideways velocity through the apex", () => {
    const cart = makeCart(5.5, 0, { x: 22, y: -1, z: -3 });
    cart.pendingRam = { impulse: { x: 24, y: 0, z: 0 }, remainingSteps: 1, totalSteps: 1 };
    GameState.recordHit(0, 2, true, 24);
    const hit = GameState.getLastHitBy().get(0);
    expect(hit).toBeDefined();
    step(cart, 13500);
    expect(cart.velocity).toEqual({ x: 34, y: fan.verticalSpeed, z: -3 });
    // The very next step is still less than a metre above the roof.
    cart.position.y = 0.8;
    step(cart, 13517, { local: true });
    expect(cart.velocity.x).toBeCloseTo(34);
    cart.position.y = 10;
    cart.velocity.y = 0;
    step(cart, 14300, { local: true });
    expect(cart.velocity.x).toBeCloseTo(34);
    expect(GameState.getLastHitBy().get(0)).toEqual(hit);
  });

  it.each(["land", "new hit", "fall"])("keeps the original ram only for a direct flight off the roof (%s)", outcome => {
    const cart = makeCart(0, 0);
    const clock = vi.spyOn(performance, "now");
    try {
      const now = start + 13500 - performance.timeOrigin;
      clock.mockReturnValue(now - 50);
      GameState.recordHit(0, 2, true, 24, true);
      const original = GameState.getLastHitBy().get(0);
      step(cart, 13500);
      expect(cart.fanLaunchHit).toBe(original);
      clock.mockReturnValue(now + 3500);
      if (outcome === "new hit") GameState.recordHit(0, 3, false, 9);
      cart.position.x = outcome === "land" ? 30 : 40;
      cart.position.y = outcome === "land" ? 1.1 : 4;
      cart.velocity.y = -30;
      step(cart, 17000);
      expect(cart.fanLaunchHit).toBeNull();
      const credit = GameState.getLastHitBy().get(0);
      if (outcome === "fall") expect(credit).toEqual({ ...original, timestamp: start + 17000 });
      if (outcome === "land") expect(credit).toBe(original);
      if (outcome === "new hit") expect(credit.attackerSlotIndex).toBe(3);
    } finally {
      clock.mockRestore();
    }
  });

  it("keeps fan launch credit while descending near a flat roof edge until clearing the edge", () => {
    const cart = makeCart(0, 0);
    const clock = vi.spyOn(performance, "now");
    try {
      const now = start + 13500 - performance.timeOrigin;
      clock.mockReturnValue(now - 50);
      GameState.recordHit(0, 2, true, 24, false);
      const original = GameState.getLastHitBy().get(0);
      step(cart, 13500);
      expect(cart.fanLaunchHit).toBe(original);

      // Still 4 m above the y=0 south edge while sailing horizontally off the roof.
      clock.mockReturnValue(now + 3400);
      cart.position.x = 0;
      cart.position.z = -34;
      cart.position.y = 4;
      cart.velocity.z = -22;
      cart.velocity.y = -30;
      step(cart, 16900);
      expect(cart.fanLaunchHit).toBe(original);

      // Two ticks later, past |z| > 36 and below y = 4.5, credit refreshes for the fall.
      clock.mockReturnValue(now + 3500);
      cart.position.z = -37;
      cart.position.y = 3;
      step(cart, 17000);
      expect(cart.fanLaunchHit).toBeNull();
      expect(GameState.getLastHitBy().get(0)).toEqual({ ...original, timestamp: start + 17000 });
    } finally {
      clock.mockRestore();
    }
  });

  it("keeps fan launch credit across substep clock skew and refreshes on mid-flight rams", () => {
    const victim = makeCart(0, 0);
    victim.collider = { handle: 10 };
    const attacker = makeCart(-1.2, 0, { x: 24, y: 0, z: 0 });
    attacker.slotIndex = 1;
    attacker.collider = { handle: 11 };
    const clock = vi.spyOn(performance, "now");
    try {
      const now = start + 13500 - performance.timeOrigin;
      // Substep skew: recordHit stamps 8 ms ahead of the stepped roundNowMs.
      clock.mockReturnValue(now + 8);
      GameState.recordHit(0, 2, false, 15, false);
      const initial = GameState.getLastHitBy().get(0);
      step(victim, 13500);
      expect(victim.fanLaunchHit).toBe(initial);

      // Mid-air ram by slot 1 replaces lastHitBy; fanLaunchHit must track the new attacker.
      victim.position.y = 8;
      victim.velocity.y = 25;
      attacker.position.x = -0.8;
      attacker.position.y = 8;
      clock.mockReturnValue(now + 200);
      runFixedPhysicsStep({
        world: { step: vi.fn() },
        eventQueue: { drainCollisionEvents: (cb) => cb(11, 10, true) },
        allCarts: [victim, attacker],
        localCart: null,
        remoteInputs: null,
        dt: 1 / 60,
        now: 700,
        roundNowMs: start + 13700,
        isHost: true,
        callbacks: { getAxis: () => ({ forward: 0, turn: 0 }) },
      });
      const updated = GameState.getLastHitBy().get(0);
      expect(updated.attackerSlotIndex).toBe(1);
      expect(victim.fanLaunchHit).toBe(updated);
    } finally {
      clock.mockRestore();
    }
  });

  it.each([0, 32])("ends an uncredited flight on the local roof at z=%i before another jump", z => {
    const cart = makeCart(0, 0);
    step(cart, 13500);
    cart.position.z = z;
    cart.position.y = (z ? 3 : 0) + 2;
    cart.velocity.y = -10;
    step(cart, 16900);
    expect(cart._acLauncherState).toBe(start);
    cart.position.y -= 1;
    step(cart, 17000);
    expect(cart._acLauncherState).toBeNull();
    cart.position.y += 2;
    cart.velocity.y = 8;
    step(cart, 17100);
    expect(cart._acLauncherState).toBeNull();
  });

  it("fires once per blast, even on re-entry, and rearms with no exit next cycle", () => {
    const cart = makeCart(0, 0);
    const callbacks = { onAcLauncherFired: vi.fn() };
    step(cart, 13500, { callbacks });
    expect(callbacks.onAcLauncherFired).toHaveBeenCalledWith(fan.id, cart);
    cart.velocity.y = 0;
    cart.position.x = 9;
    step(cart, 13600, { callbacks });
    cart.position.x = 0;
    step(cart, 13800, { callbacks });
    expect(callbacks.onAcLauncherFired).toHaveBeenCalledTimes(1);
    step(cart, 13500 + FAN_PERIOD_MS, { callbacks });
    expect(callbacks.onAcLauncherFired).toHaveBeenCalledTimes(2);
  });

  it("suppresses replay feedback and lets guests react only to a replicated launch", () => {
    const cart = makeCart(0, 0);
    const onAcLauncherFired = vi.fn();
    step(cart, 13500, { callbacks: { isReconcileReplay: true, onAcLauncherFired } });
    const guest = makeCart(1, 0);
    const opts = { isHost: false, local: true, callbacks: { onAcLauncherFired } };
    step(guest, 12000, opts);
    step(guest, 13500, opts);
    expect(guest.velocity).toEqual({ x: 0, y: 0, z: 0 });
    expect(onAcLauncherFired).not.toHaveBeenCalled();
    guest.velocity.y = fan.verticalSpeed - 5;
    step(guest, 13600, opts);
    step(guest, 13700, opts);
    expect(onAcLauncherFired).toHaveBeenCalledTimes(1);
    expect(onAcLauncherFired).toHaveBeenCalledWith(fan.id, guest);
  });

  it("ignores airborne, falling, respawning and spectator carts", () => {
    for (const cart of [
      makeCart(1, 1, { x: 0, y: 5, z: 0 }),
      { ...makeCart(1, 1), isSuddenDeathSpectator: true },
      { ...makeCart(1, 1), respawnAtMs: 3000 },
    ]) {
      step(cart, 12000);
      step(cart, 13500);
      expect(cart.body.applyImpulse).not.toHaveBeenCalled();
    }
    const cart = makeCart(1, 1);
    for (const y of [-1, 5]) {
      cart.position.y = y;
      step(cart, 12000);
      step(cart, 13500);
    }
    expect(cart.body.applyImpulse).not.toHaveBeenCalled();
  });

  it("leaves other levels, countdowns and missing round clocks alone", () => {
    const cart = makeCart(1, 1);
    GameState.setRoundPhase("countdown");
    step(cart, 13500);
    GameState.setRoundPhase("running");
    step(cart, undefined);
    setLevelHazards(null);
    step(cart, 13500);
    expect(cart.body.applyImpulse).not.toHaveBeenCalled();
  });

  it("keeps normal sideways grip and HIGH GROUND on the sampled bank deck", () => {
    const cart = makeCart(0, 33, { x: 5, y: 0, z: 0 });
    cart.position.y = 4;
    step(cart, 13500, { local: true });
    expect(cart.velocity.x).toBeLessThan(5);
    expect(isOnPodiumHighGround(0, 33, 2.8)).toBe(true);
    expect(isOnPodiumHighGround(0, 33, 2.7)).toBe(false);
    expect(isOnPodiumHighGround(0, 0, 10)).toBe(false);
  });
});
