// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as debug from "../../src/utils/debugParams.js";
import * as THREE from "three";
import { wetRate, sprayWater, eliminationBurst, prepareContactFx, strike, tireHaze, stepContactFx, clearContactFx } from "../../src/effects/contactFx.js";

vi.mock("../../src/utils/qualityMode.js", () => ({ isLowQualityMode: () => false, getQualityTier: () => "high" }));
vi.mock("../../src/contactShadows.js", () => ({ wheelSurfaceY: () => 0 }));
const scene = new THREE.Scene();
const point = new THREE.Vector3(0, 1, 0);
const step = (reduced = false) => stepContactFx(1 / 30, reduced);
let batch;

beforeEach(async () => {
  vi.spyOn(debug, "getDebugParams").mockReturnValue({ impactParticles: false });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    beginPath() {}, moveTo() {}, lineTo() {}, fill() {}, fillRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
  });
  const finish = await prepareContactFx(scene, false);
  finish();
  batch = scene.getObjectByName("cartContactFx");
});
afterEach(() => {
  clearContactFx();
  vi.restoreAllMocks();
  expect(scene.children).toHaveLength(0);
});

it("keeps light contacts quiet and recycles four sprays for a pileup", () => {
  for (const power of [NaN, 0, .19]) strike(scene, point, 0, power);
  step();
  expect(batch.visible).toBe(false);
  strike(scene, point, 0, .24);
  step();
  expect(batch.children[0].geometry.instanceCount).toBe(22);
  for (let i = 0; i < 12; i++) strike(scene, point, 0, 1);
  step();
  expect(batch.children[0].geometry.instanceCount).toBe(4 * 29);
  step(true);
  expect(batch.visible).toBe(false);
});

it("emits haze only from slipping contacts and fades after release", () => {
  const cart = new THREE.Object3D();
  tireHaze(cart, [point], 0, .8, 1);
  tireHaze(cart, [point], 1, .1, 1);
  step();
  expect(batch.visible).toBe(false);
  for (let i = 0; i < 5; i++) {
    tireHaze(cart, [point, point], 2, .8, 1);
    step();
  }
  expect(batch.children[1].geometry.instanceCount).toBeGreaterThan(0);
  for (let i = 0; i < 35; i++) step();
  expect(batch.visible).toBe(false);
  expect(batch.children[1].geometry.instanceCount).toBe(0);
});

it("only sprays on a wet roof, with a speed threshold and a bounded rate", async () => {
  expect(wetRate(20)).toBe(0);
  const finish = await prepareContactFx(scene, false, true);
  finish();
  batch = scene.getObjectByName("cartContactFx");
  expect(wetRate(3)).toBe(0);
  expect(wetRate(7)).toBe(40);
  expect(wetRate(60)).toBe(165);
  const mesh = new THREE.Object3D();
  const hubs = [new THREE.Vector3(-1, 0, 1), new THREE.Vector3(1, 0, 1)];
  sprayWater(mesh, hubs, 0, wetRate(20));
  step();
  expect(batch.visible).toBe(false);
  for (let i = 0; i < 5; i++) {
    sprayWater(mesh, hubs, 2, wetRate(20));
    step();
  }
  expect(batch.children[0].geometry.instanceCount).toBeGreaterThan(0);
  for (let i = 0; i < 20; i++) step();
  expect(batch.children[0].geometry.instanceCount).toBe(0);
});

it("limits elimination bursts to four carts and clears them on reduced motion", () => {
  eliminationBurst(new THREE.Scene(), point, 0xff0000);
  step();
  expect(batch.visible).toBe(false);
  for (let i = 0; i < 8; i++) eliminationBurst(scene, point, 0x33ff99);
  step();
  expect(batch.children[2].geometry.instanceCount).toBe(4 * 59);
  step(true);
  expect(batch.visible).toBe(false);
});

it.each([true, false])("keeps four collisions within the spark budget (rooftop=%s)", async rooftop => {
  clearContactFx();
  vi.spyOn(debug, "getDebugParams").mockReturnValue({ impactParticles: true });
  const finish = await prepareContactFx(scene, false, rooftop);
  finish();
  batch = scene.getObjectByName("cartContactFx");
  for (let i=0; i<6; i++) strike(scene, point, i, 1);
  step();
  expect(batch.children.map(child => child.geometry.instanceCount)).toEqual([72,20,24]);
  for (let i=0; i<28; i++) step();
  expect(batch.children.every(child => !child.geometry.instanceCount)).toBe(true);
  step(true);
  expect(batch.visible).toBe(false);
});
