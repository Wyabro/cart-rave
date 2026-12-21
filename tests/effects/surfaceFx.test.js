import { afterEach, expect, it } from "vitest";
import * as THREE from "three";
import {
  clearSurfaceFx, prepareSurfaceFx, sampleSurface, setBeltMotion, stepSurfaceFx,
} from "../../src/effects/surfaceFx.js";

const scene = new THREE.Scene();
const hubs = [-.8, .8].map(x => new THREE.Vector3(x, .035, 1));
const cart = { mesh: new THREE.Object3D(), hopAirborne: false, hopAwaitingLand: false };
function frame(now, x = 0, z = 0, enabled = true) {
  sampleSurface(cart, { x, z }, hubs, cart.hopAirborne ? 0 : 2, now);
  stepSurfaceFx(now, enabled);
}
afterEach(() => {
  clearSurfaceFx();
  expect(scene.children).toHaveLength(0);
  cart.mesh.position.set(0, 0, 0);
  cart.hopAirborne = false;
  cart.hopAwaitingLand = false;
});

it("only scuffs tile during lateral slip and fades both tracks", () => {
  prepareSurfaceFx(scene, "backrooms")();
  const marks = scene.getObjectByName("tileSkids");
  frame(100, 0, -15);
  cart.mesh.position.z = -.2;
  frame(120, 0, -15);
  expect(marks.visible).toBe(false);
  cart.mesh.position.x = .1;
  frame(140, 5);
  expect(marks.visible).toBe(true);
  expect(marks.geometry.attributes.color.getW(0)).toBeGreaterThan(0);
  expect(marks.geometry.attributes.color.getW(6)).toBeGreaterThan(0);
  frame(2600);
  expect(marks.visible).toBe(false);
});

it("pulses once on touchdown and cancels for reduced motion", () => {
  prepareSurfaceFx(scene, "classicRecord")();
  const rings = scene.getObjectByName("vinylLanding");
  frame(0);
  expect(rings.visible).toBe(false);
  cart.hopAirborne = true;
  frame(20);
  expect(rings.visible).toBe(false);
  cart.hopAirborne = false;
  frame(400);
  expect(rings.children.filter(o => o.visible)).toHaveLength(1);
  frame(650);
  expect(rings.children.filter(o => o.visible)).toHaveLength(3);
  frame(660, 0, 0, false);
  frame(680);
  expect(rings.visible).toBe(false);
});

it.each([[0, 0, 8], [1, -8, 0], [2, 0, -8], [3, 8, 0]])(
  "keeps belt %i quiet off lane, at rest, with the belt and after reversal", (lane, x, z) => {
    prepareSurfaceFx(scene, "lastCheckout")();
    const marks = scene.getObjectByName("beltFriction");
    const directions = [-1, 1, -1, 1];
    setBeltMotion(6, () => -1, directions);
    frame(0, x, z);
    expect(marks.count).toBe(0);
    setBeltMotion(6, () => lane, directions);
    frame(100);
    frame(200, -x, -z);
    expect(marks.count).toBe(0);
    frame(300, x, z);
    expect(marks.count).toBe(2);
    frame(306, x, z);
    expect(marks.count).toBe(2);
    setBeltMotion(-6, () => lane, directions);
    frame(650, x, z);
    expect(marks.count).toBe(0);
    setBeltMotion(0, () => lane, directions);
    frame(900, x, z);
    expect(marks.count).toBe(0);
  },
);
