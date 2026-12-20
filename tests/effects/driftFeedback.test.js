// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { beginDriftFeedback } from "../../src/effects/driftFeedback.js";
import { playSfx, fadeOutSfx, stopSfx } from "../../src/audioManager.js";

vi.mock("../../src/audioManager.js", () => ({
  hasSfx: () => true, playSfx: vi.fn(() => 19), fadeOutSfx: vi.fn(), registerSfx: vi.fn(), stopSfx: vi.fn(),
}));

afterEach(() => {
  beginDriftFeedback(null, null, 0, 0, 1500, false);
  vi.clearAllMocks();
});

function setup() {
  const scene = new THREE.Scene(), mesh = new THREE.Group(), camera = new THREE.PerspectiveCamera();
  scene.add(mesh);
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
  const cart = { mesh, cargoBay: new THREE.Group(), driftMix: 1, driftSide: 10, driftHopSeen: 2000,
    isChargingBoost: true, boostChargeStartedAtMs: 1000 };
  return { scene, wheel, cart, camera };
}

it("restores camera, wheel and cargo transforms and removes sparks after each render", () => {
  const { scene, wheel, cart, camera } = setup();
  const restore = beginDriftFeedback(cart, camera, 0xff22bb, 2200, 1500, false);
  const fx = scene.getObjectByName("drift-sparks");
  expect(fx.scale.x).toBe(1);
  expect(fx.material.color.r).toBeGreaterThan(fx.material.color.g);
  expect(camera.rotation.z).toBeGreaterThan(0);
  expect(wheel.rotation.y).not.toBe(0);
  expect(cart.cargoBay.position.x).toBeLessThan(0);
  restore();
  expect(scene.children).toEqual([cart.mesh]);
  expect(camera.quaternion.equals(new THREE.Quaternion())).toBe(true);
  expect(wheel.rotation.y).toBe(0);
  expect(cart.cargoBay.position.x).toBe(0);
});

it("starts the spray at the rear tire on landing and skips wheels above the floor", () => {
  const { cart, scene, camera, wheel } = setup();
  cart.lastHopAtMs = 2000;
  cart.hopAwaitingLand = true;
  const render = now => beginDriftFeedback(cart, camera, 0xff22bb, now, 1500, false);
  const restore = render(2200);
  expect(scene.getObjectByName("drift-sparks")).toBeUndefined();
  restore();
  cart.hopAwaitingLand = false;
  cart.driftMix = 0;
  wheel.position.y = 100;
  render(2400);
  expect(scene.getObjectByName("drift-sparks")).toBeUndefined();
  wheel.position.y = 0;
  const cleanup = render(2500);
  const fx = scene.getObjectByName("drift-sparks");
  const position = fx.geometry.attributes.position;
  expect((position.getX(0) + position.getX(1)) / 2).toBeCloseTo(-0.45);
  expect(position.getZ(0)).toBeCloseTo(0.84);
  expect(position.getY(0) + fx.position.y).toBeCloseTo(0.035);
  cleanup();
  render(2800);
  expect(scene.getObjectByName("drift-sparks")).toBeUndefined();
});

it("plays each cue once and skips motion effects under reduced motion", () => {
  const { scene, cart, camera } = setup();
  cart.chargeUpSfxId = 83;
  for (const now of [2200, 2300, 2500, 2550])
    expect(beginDriftFeedback(cart, camera, 0xffffff, now, 1500, true)).toBeUndefined();
  expect(playSfx.mock.calls.map(c => c[0])).toEqual(["driftCaster", "driftReady"]);
  expect(stopSfx).toHaveBeenCalledExactlyOnceWith("chargeUp", 83);
  expect(cart.chargeUpSfxId).toBeNull();
  expect(scene.children).toHaveLength(1);
  expect(camera.rotation.z).toBeCloseTo(0);
  cart.driftMix = 0;
  beginDriftFeedback(cart, camera, 0xffffff, 2600, 1500, true);
  expect(fadeOutSfx).toHaveBeenCalledWith("driftCaster", 19, 65);
});

it("shows POWER at airborne hubs, keeps gold after grip returns and chimes once", () => {
  const { cart, camera, scene, wheel } = setup();
  const body = new THREE.Group();
  body.name = "RaveGltfBodyScale";
  cart.mesh.add(body);
  cart.driftChargeSec = 0.22;
  cart.hopAirborne = true;
  const render = now => beginDriftFeedback(cart, camera, 0x00ff00, now, 1500, false);
  const color = () => scene.getObjectByName("drift-sparks").material.color;
  const restore = render(2049);
  expect(color().r).toBe(0);
  expect(body.rotation.x).not.toBe(0);
  expect(wheel.position.y).toBe(0);
  restore();
  expect(body.quaternion.equals(new THREE.Quaternion())).toBe(true);
  expect(cart.mesh.quaternion.equals(new THREE.Quaternion())).toBe(true);
  for (const now of [2050, 2250, 2500]) {
    const cleanup = render(now);
    expect(color().r).toBeGreaterThan(color().g);
    expect(color().g).toBeGreaterThan(color().b);
    cleanup();
    cart.driftMix = 0;
  }
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("driftReady");
  expect(render(3251)).toBeUndefined();
});

it("catches full auto-release between frames", () => {
  const { cart, camera } = setup();
  cart.driftMix = 0;
  const render = now => beginDriftFeedback(cart, camera, 0, now, 1500, false);
  render(2490);
  Object.assign(cart, { isChargingBoost: false, ramBoostActiveUntilMs: 3200, boostChargeMultiplier: 1 });
  render(2510);
  render(2520);
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("driftReady");
});
