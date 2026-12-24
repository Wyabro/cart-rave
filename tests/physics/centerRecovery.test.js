// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { runFixedPhysicsStep, setLevelHazards } from "../../src/simulation.js";

function makeCart(slotIndex = 0) {
  const cart = {
    slotIndex,
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    angvel: { x: 0, y: 0, z: 0 },
    quat: { x: 0, y: 0, z: 0, w: 1 },
    body: {
      translation: () => ({ ...cart.pos }),
      linvel: () => ({ ...cart.vel }),
      angvel: () => ({ ...cart.angvel }),
      rotation: () => ({ ...cart.quat }),
      mass: () => 1,
      wakeUp: () => {},
      applyTorqueImpulse: v => { cart.angvel.y += v.y; },
      applyImpulse: v => {
        cart.vel.x += v.x;
        cart.vel.y += v.y;
        cart.vel.z += v.z;
      },
      setLinvel: v => { cart.vel = v; },
    },
    collider: { handle: 100 + slotIndex },
    pendingRam: null,
    respawnAtMs: null,
    isSuddenDeathSpectator: false,
  };
  return cart;
}


// Isolate the fixed-step ram path from contact friction and driver input.
function launch(radius, impulse) {
  const cart = makeCart();
  cart.pos.x = radius;
  cart.pendingRam = { impulse: { x: impulse, y: 3, z: 0 }, totalSteps: 1, remainingSteps: 1 };
  const world = {
    step: () => { cart.pos.x += cart.vel.x / 60; },
    contactPairsWith: () => {},
  };
  let frame = 0;
  function advance(count, steer = null) {
    for (let i = 0; i < count; i++) {
      runFixedPhysicsStep({
        world, eventQueue: { drainCollisionEvents: () => {} }, allCarts: [cart],
        localCart: steer == null ? null : cart, localInputOverride: steer == null ? null : { steer }, remoteInputs: null, dt: 1 / 60, now: 1000 + frame++ * 1000 / 60,
        isHost: true,
      });
    }
    return cart.vel.x;
  }
  return { cart, advance };
}

describe("center ram recovery", () => {
  it("reduces only Cart Rave center braking and restores the normal rate on arena changes", () => {
    try {
      for (const id of ["backrooms", "zanzibar", "rooftop", "testArena", "slickrockDivide", "lastCheckout"]) {
        setLevelHazards(null, "classicRecord");
        const center = launch(11, 110);
        expect(center.advance(4)).toBeCloseTo(87.5);
        expect(center.cart.centerRecovery.rate).toBeCloseTo(2.25);
        expect(center.advance(12)).toBeCloseTo(87.5 * Math.exp(-2.25 * .2));
        expect(launch(16, 110).advance(16)).toBeCloseTo(87.5);
        setLevelHazards(null, id);
        expect(launch(11, 110).advance(16)).toBeCloseTo(27);
      }
    } finally {
      setLevelHazards(null);
    }
  });

  it.each([20, 45, 65])("keeps %i m/s unchanged", speed => {
    const { advance, cart } = launch(0, speed);
    expect(advance(20)).toBe(speed);
    expect(cart.centerRecovery).toBeNull();
  });

  it("preserves the impact, edge launch and vertical motion", () => {
    const center = launch(11, 110);
    const edge = launch(16, 110);
    const peak = edge.advance(4);
    expect(peak).toBeCloseTo(87.5);
    expect(center.advance(4)).toBe(peak);
    expect(center.advance(12)).toBeCloseTo(27);
    expect(edge.advance(12)).toBe(peak);
    expect(center.cart.vel.y).toBe(3);
    expect(center.cart.pos.x - 11).toBeLessThan(edge.cart.pos.x - 16);
    center.cart.vel.x = 42;
    expect(center.advance(51)).toBe(42);
    expect(center.cart.centerRecovery).toBeNull();
  });

  it("fades across the outer part of the center and stops on a new hit", () => {
    const mid = launch(14, 110);
    expect(mid.advance(9)).toBeGreaterThan(launch(12, 110).advance(9));
    mid.cart.vel.x = 20;
    mid.cart.pendingRam = { impulse: { x: 20, y: 0, z: 0 }, totalSteps: 1, remainingSteps: 1 };
    expect(mid.advance(10)).toBe(40);
  });
});

// Sample the first steering step of a second bounce after braking ends.
function bounce(impulse, { radius = 11, frames = 32, turn = 0.8, vy = 7, hop = false } = {}) {
  const { cart, advance } = launch(radius, impulse);
  advance(frames);
  cart.pos = { x: 12, y: 3, z: 0 };
  cart.vel = { x: 0, y: vy, z: -20 };
  cart.hopAwaitingLand = hop;
  if (hop) cart.lastHopAtMs = 1000 + frames * 1000 / 60;
  advance(1, turn);
  return { yaw: cart.angvel.y, velocity: cart.vel };
}

describe("airborne steering after an extreme launch", () => {
  it("gives both steering directions more authority without changing linear impulses", () => {
    const normal = bounce(65);
    const assisted = bounce(110);
    expect(normal.yaw).toBeGreaterThan(0);
    expect(assisted.yaw).toBeGreaterThan(normal.yaw);
    expect(bounce(110, { turn: -0.8 }).yaw).toBeCloseTo(-assisted.yaw);
    expect(assisted.velocity).toEqual(normal.velocity);
    expect(bounce(110, { turn: 0 }).yaw).toBe(0);
  });

  it("leaves normal hits, edge hits, ground steering and intentional hops alone", () => {
    const normal = bounce(45);
    expect(bounce(65)).toEqual(normal);
    expect(bounce(110, { radius: 16 })).toEqual(normal);
    expect(bounce(110, { hop: true })).toEqual(normal);
    expect(bounce(110, { vy: 0 })).toEqual(bounce(45, { vy: 0 }));
  });

  it("preserves impact, fades back out and expires", () => {
    const normal = bounce(45);
    expect(bounce(110, { frames: 3 })).toEqual(normal);
    expect(bounce(110, { frames: 58 }).yaw).toBeLessThan(bounce(110).yaw);
    expect(bounce(110, { frames: 68 })).toEqual(normal);
  });
});
