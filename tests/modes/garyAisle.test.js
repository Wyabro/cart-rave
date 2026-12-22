// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Group, Scene } from "three";
import { createGaryAisle } from "../../src/modes/garyAisle.js";
import { clearGaryFight, prepareGary } from "../../src/modes/garyRound.js";

const NAME = "Gary's produce aisle";

beforeEach(() => {
  const gradient = () => ({ addColorStop() {} });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(/** @type {any} */ (new Proxy({}, {
    get:(_, key) => key === "createRadialGradient" ? gradient : () => {},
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
  const initiallyHidden = root.children.filter(child => !child.visible);
  const hero = cart(10,12);
  aisle.update([hero], 100, false);
  expect(hidden()).toBe(0);
  hero.at.x = 14.4;
  hero.at.z = 9;
  aisle.update([hero], 116, false);
  aisle.update([hero], 132, false);
  expect(hidden()).toBe(1);
  expect(hero.body.applyImpulse).not.toHaveBeenCalled();
  const flying = initiallyHidden.filter(child => child.visible);
  expect(flying.length).toBeGreaterThan(0);
  aisle.restock();
  expect(flying.every(child => !child.visible)).toBe(true);
  aisle.update([], 148, false);
  expect(flying.every(child => !child.visible)).toBe(true);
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
