// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { runFixedPhysicsStep } from "../../src/simulation.js";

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
  function advance(count) {
    for (let i = 0; i < count; i++) {
      runFixedPhysicsStep({
        world, eventQueue: { drainCollisionEvents: () => {} }, allCarts: [cart],
        localCart: null, remoteInputs: null, dt: 1 / 60, now: 1000 + frame++ * 1000 / 60,
        isHost: true,
      });
    }
    return cart.vel.x;
  }
  return { cart, advance };
}

describe("center ram recovery", () => {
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
