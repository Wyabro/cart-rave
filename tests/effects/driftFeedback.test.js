// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { beginDriftFeedback, disposeDriftSparks, prepareDriftSparks, wheelFeedback } from "../../src/effects/driftFeedback.js";
import { hasSfx, playSfx, fadeOutSfx, stopSfx } from "../../src/audioManager.js";
import { setContactShadowHazards } from "../../src/contactShadows.js";
import { settingsStore } from "../../src/stores/settingsStore.js";

vi.mock("../../src/audioManager.js", () => ({
  hasSfx: vi.fn(() => true), playSfx: vi.fn(() => 19), fadeOutSfx: vi.fn(), registerSfx: vi.fn(), stopSfx: vi.fn(),
}));

afterEach(() => {
  beginDriftFeedback(null, null, 0, 0, 1500, false);
  vi.clearAllMocks();
  vi.mocked(hasSfx).mockReturnValue(true);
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
  const geometry = vi.spyOn(fx.geometry, "dispose");
  const material = vi.spyOn(fx.material, "dispose");
  disposeDriftSparks();
  disposeDriftSparks();
  expect(geometry).toHaveBeenCalledOnce();
  expect(material).toHaveBeenCalledOnce();
  expect(scene.children).toEqual([cart.mesh]);
  expect(camera.quaternion.equals(new THREE.Quaternion())).toBe(true);
  expect(wheel.rotation.y).toBe(0);
  expect(cart.cargoBay.position.x).toBe(0);
});

it("reuses the warmed sparks for the first drift", () => {
  const { scene, cart, camera } = setup();
  const finish = prepareDriftSparks(scene);
  const warmed = scene.getObjectByName("drift-sparks");
  expect(warmed.position.y).toBe(-500);
  finish();
  expect(scene.getObjectByName("drift-sparks")).toBeUndefined();
  beginDriftFeedback(cart, camera, 0xff22bb, 2200, 1500, false);
  expect(scene.getObjectByName("drift-sparks")).toBe(warmed);
  expect(warmed.position.x).toBe(cart.mesh.position.x);
});

it("scales the fan with slip and respects steady camera and flash settings independently", () => {
  const { scene, cart, camera } = setup();
  const { steadyCamera, impactFlashesEnabled } = settingsStore.getState();
  try {
    settingsStore.setState({ steadyCamera: true, impactFlashesEnabled: true });
    const sample = slip => {
      cart.driftSide = slip;
      const restore = beginDriftFeedback(cart, camera, 0xff22bb, 2200, 1500, false);
      expect(camera.rotation.z).toBeCloseTo(0);
      const fx = scene.getObjectByName("drift-sparks");
      const values = fx && [fx.material.opacity, fx.geometry.attributes.position.getZ(2)];
      restore();
      return values;
    };
    const light = sample(3), hard = sample(12);
    expect(hard[0]).toBeGreaterThan(light[0]);
    expect(hard[1]).toBeGreaterThan(light[1]);
    settingsStore.setState({ impactFlashesEnabled: false });
    expect(sample(12)).toBeUndefined();
  } finally {
    settingsStore.setState({ steadyCamera, impactFlashesEnabled });
  }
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
