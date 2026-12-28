// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { updateBoostReady, shoveHaze, wheelFeedback } from "../../src/effects/wheelFeedback.js";
import { hasSfx, playSfx, registerSfx, stopSfx } from "../../src/audioManager.js";
import { setContactShadowHazards } from "../../src/contactShadows.js";
import { sprayWater, tireHaze, wetRate } from "../../src/effects/contactFx.js";

vi.mock("../../src/audioManager.js", () => ({
  hasSfx: vi.fn(() => true), playSfx: vi.fn(), registerSfx: vi.fn(), stopSfx: vi.fn(),
}));
vi.mock("../../src/effects/contactFx.js", () => ({
  wetRate: vi.fn(() => 0), sprayWater: vi.fn(), tireHaze: vi.fn(),
}));

afterEach(() => {
  updateBoostReady(null, 0, 1500);
  vi.clearAllMocks();
  vi.mocked(hasSfx).mockReturnValue(true);
  vi.mocked(wetRate).mockReturnValue(0);
});

function setup() {
  const mesh = new THREE.Group();
  mesh.scale.setScalar(0.01);
  const wheel = new THREE.Group();
  mesh.position.set(10, 0.25, 10);
  mesh.add(wheel);
  wheel.position.set(-45, 0, 84);
  const front = new THREE.Group();
  front.position.set(-45, 0, -84);
  mesh.add(front);
  mesh.userData.cartVisual = { casters: [front, wheel].map(pivot => ({
    swivelPivot: pivot, rollPivot: pivot, wheelRadius: 0.25,
  })) };
  return { wheel, cart: { mesh } };
}

it("checks all four hubs even when both rear wheels come first", () => {
  const { cart } = setup();
  const mesh = cart.mesh;
  const [front, rear] = mesh.userData.cartVisual.casters;
  const pair = caster => {
    const pivot = caster.rollPivot.clone();
    pivot.position.x *= -1;
    mesh.add(pivot);
    return { rollPivot: pivot, wheelRadius: .25 };
  };
  mesh.userData.cartVisual.casters = [rear, pair(rear), front, pair(front)];
  const footprint = {};
  const sample = () => wheelFeedback(cart, { x: 9, y: 0, z: 0 }, 1000, footprint);
  setContactShadowHazards({ isOnSurface: (_, z) => z >= 10 });
  try {
    expect(sample()).toBe(9);
    expect(footprint).toEqual({ grounded: 2, overVoid: 2 });
    mesh.position.z += 2;
    expect(sample()).toBe(9);
    expect(footprint).toEqual({ grounded: 4, overVoid: 0 });
    cart.hopAirborne = true;
    expect(sample()).toBe(0);
    expect(footprint).toEqual({ grounded: 0, overVoid: 0 });
  } finally {
    setContactShadowHazards(null);
  }
});

it("reports rolling speed only while a rear wheel touches the floor", () => {
  const { cart, wheel } = setup();
  const sample = () => wheelFeedback(cart, { x: 3, y: 7, z: 4 }, 1000);
  expect(sample()).toBe(5);
  cart.hopAwaitingLand = true;
  expect(sample()).toBe(0);
  cart.hopAwaitingLand = false;
  wheel.position.y = 80;
  expect(sample()).toBe(0);
  wheel.position.y = 0;
  cart.isSuddenDeathSpectator = true;
  expect(sample()).toBe(0);
});

it("still populates grounded wheel footprint on dry arenas when cartRoll SFX is unregistered (S14)", () => {
  const { cart } = setup();
  vi.mocked(hasSfx).mockReturnValue(false);
  const footprint = { grounded: 0, overVoid: 0 };
  expect(wheelFeedback(cart, { x: 3, y: 0, z: 4 }, 1000, footprint)).toBe(5);
  expect(footprint.grounded).toBeGreaterThan(0);
  // Without footprint requested, unregistered cartRoll still early-outs on dry arenas.
  expect(wheelFeedback(cart, { x: 3, y: 0, z: 4 }, 1000, null)).toBe(0);
});

it("only sprays water from rear wheels in contact on a wet surface", () => {
  const { cart, wheel } = setup();
  const velocity = { x: 3, y: 7, z: 4 };
  vi.mocked(wetRate).mockReturnValue(20);
  wheelFeedback(cart, velocity, 1000);
  const [mesh, hubs, count, rate, motion] = sprayWater.mock.calls[0];
  expect(mesh).toBe(cart.mesh);
  expect(count).toBe(1);
  expect(hubs[0].x).toBeCloseTo(-.45);
  expect(hubs[0].z).toBeCloseTo(.84);
  expect(rate).toBe(20);
  expect(motion).toBe(velocity);
  wheel.position.y = 100;
  wheelFeedback(cart, velocity, 1016);
  expect(sprayWater.mock.calls[1][2]).toBe(0);
});

it("keeps grounded shove haze and fades it out independently of steering", () => {
  const { cart } = setup();
  cart._shoveSmokeUntilMs = 1320;
  shoveHaze(cart, 2, 1000);
  shoveHaze(cart, 2, 1160);
  cart.hopAirborne = true;
  shoveHaze(cart, 2, 1220);
  cart.hopAirborne = false;
  shoveHaze(cart, 2, 1320);
  expect(tireHaze).toHaveBeenCalledTimes(2);
  expect(tireHaze).toHaveBeenNthCalledWith(1, cart.mesh, expect.any(Array), 1, null, 1, 2);
  expect(tireHaze).toHaveBeenNthCalledWith(2, cart.mesh, expect.any(Array), 1, null, .5, 2);
});

it("stops the charging loop and plays the full-charge cue once per charge", () => {
  const cart = { isChargingBoost: true, boostChargeStartedAtMs: 1000, chargeUpSfxId: 83 };
  vi.mocked(hasSfx).mockReturnValueOnce(false);
  updateBoostReady(cart, 2499, 1500);
  expect(registerSfx).toHaveBeenCalledExactlyOnceWith("boostReady", expect.any(String));
  expect(playSfx).not.toHaveBeenCalled();
  updateBoostReady(cart, 2500, 1500);
  updateBoostReady(cart, 2516, 1500);
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("boostReady");
  expect(stopSfx).toHaveBeenCalledExactlyOnceWith("chargeUp", 83);
  expect(cart.chargeUpSfxId).toBeNull();
  updateBoostReady(null, 2532, 1500);
  cart.boostChargeStartedAtMs = 3000;
  updateBoostReady(cart, 4000, 1000);
  expect(playSfx).toHaveBeenCalledTimes(2);
});
