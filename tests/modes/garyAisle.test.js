// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Group, InstancedMesh, Scene } from "three";
import { createGaryAisle } from "../../src/modes/garyAisle.js";
import { createWreckage } from "../../src/modes/garyDebris.js";
import { clearGaryFight, prepareGary } from "../../src/modes/garyRound.js";

const NAME = "Gary's produce aisle";

beforeEach(() => {
  const gradient = () => ({ addColorStop() {} });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(/** @type {any} */ (new Proxy({}, {
    get:(_, key) => /Gradient$/.test(String(key)) ? gradient : () => {},
    set:() => true,
  })));
});
afterEach(() => vi.restoreAllMocks());

function cart(x, z) {
  const at = { x, y:.38, z };
  return { at, body:{ translation:() => at, linvel:() => ({ x:0, y:0, z:-12 }), applyImpulse:vi.fn() } };
}

it("bursts a crate once, leaves the cart alone and restocks", () => {
  const scene = new Scene(), aisle = createGaryAisle(scene);
  const root = scene.getObjectByName(NAME);
  const hidden = () => root.children.filter(child => child instanceof Group && !child.visible).length;
  const hero = cart(10,12);
  aisle.update([hero], 100, false);
  expect(hidden()).toBe(0);
  hero.at.x = 14.4;
  hero.at.z = 9;
  expect(aisle.update([hero], 116, false)).toBe(0);
  aisle.update([hero], 132, false);
  expect(hidden()).toBe(1);
  // Boards and fruit are loose now. Nothing was before.
  const live = () => scene.getObjectByName("Produce wreckage").children
    .filter(child => child instanceof InstancedMesh)
    .reduce((n, child) => n + Array.from({ length:child.count }, (_, i) => child.instanceMatrix.array.slice(i*16, i*16+12).some(Boolean)).filter(Boolean).length, 0);
  expect(live()).toBeGreaterThan(20);
  expect(hero.body.applyImpulse).not.toHaveBeenCalled();
  aisle.restock();
  expect(live()).toBe(0);
  aisle.update([], 148, false);
  expect(hidden()).toBe(0);
  aisle.dispose();
  expect(scene.children).toHaveLength(0);
});

it("arrives with Gary's cart and leaves with it", () => {
  const scene = new Scene(), mesh = new Group();
  scene.add(mesh);
  prepareGary({ mesh });
  prepareGary({ mesh });
  expect(scene.children.filter(child => child.name === NAME)).toHaveLength(1);
  // A restart clears the fight but keeps the store dressed.
  clearGaryFight();
  expect(scene.getObjectByName(NAME)).toBeTruthy();
  scene.remove(mesh);
  expect(scene.getObjectByName(NAME)).toBeUndefined();
});

it("lets fruit settle on the floor, fall down a shaft and get swept up", () => {
  const scene = new Scene(), wreck = createWreckage(scene);
  const oranges = scene.getObjectByName("Produce wreckage").children.filter(child => child instanceof InstancedMesh)[2];
  const heights = () => Array.from({ length:oranges.count }, (_, i) => oranges.instanceMatrix.array.slice(i*16, i*16+16))
    .filter(m => m[0] || m[5] || m[10]).map(m => m[13]);
  const run = seconds => { for (let i=0; i<seconds*60; i++) wreck.update(1/60); };
  wreck.fruit({ x:10, y:1, z:0, kind:1, count:4 });
  run(5);
  expect(heights()).toHaveLength(4);
  for (const y of heights()) expect(y).toBeCloseTo(.2, 1);
  wreck.clear();
  wreck.fruit({ x:20, y:1, z:20, kind:1, count:4, gentle:true });
  run(1);
  for (const y of heights()) expect(y).toBeLessThan(-1);
  run(12);
  expect(heights()).toHaveLength(0);
  wreck.dispose();
  expect(scene.children).toHaveLength(0);
});
