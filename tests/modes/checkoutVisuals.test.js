// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { cartRaveCheckout } from "../../src/levels/checkoutLayout.js";
import { createCheckoutRush } from "../../src/modes/checkoutRush.js";
import { SCANNER_RIM } from "../../src/modes/checkoutArt.js";
import { clearCheckoutVisuals, showCheckoutImpact, updateCheckoutVisuals } from "../../src/modes/checkoutVisuals.js";
import { createGroceryInstances } from "../../src/effects/groceryPool.js";
import { settingsStore } from "../../src/stores/settingsStore.js";

vi.mock("../../src/effects/groceryPool.js", () => ({ createGroceryInstances: vi.fn() }));
vi.mock("../../src/sfxSynth.js", () => ({
  playCheckoutBag: vi.fn(), playCheckoutBell: vi.fn(), playGrocerySpill: vi.fn(),
}));

let scene, state, source, material;
const draw = (reduced = false) => {
  updateCheckoutVisuals(state, scene, 0, reduced);
  return scene.getObjectByName("Checkout Rush");
};
const goods = group => group.children.filter(m => m.geometry === source);
const rays = group => group.children.find(m => m.geometry.type === "ConeGeometry");
const itemCount = group => goods(group).reduce((n, mesh) => n + mesh.count, 0);

beforeEach(() => {
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createLinearGradient: gradient, createRadialGradient: gradient,
    translate: noop, rotate: noop, beginPath: noop, arc: noop, fill: noop,
    fillRect: noop, stroke: noop, moveTo: noop, lineTo: noop, roundRect: noop,
    save: noop, restore: noop, scale: noop, fillText: noop,
  });
  state = createCheckoutRush(cartRaveCheckout());
  scene = new THREE.Scene();
  source = new THREE.BoxGeometry();
  material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  vi.mocked(createGroceryInstances).mockImplementation((_name, count) =>
    new THREE.InstancedMesh(source, material, count));
});

afterEach(() => {
  clearCheckoutVisuals();
  vi.restoreAllMocks();
  source.dispose();
  material.map.dispose();
  material.dispose();
});

it("keeps the scanner seam on the bank boundary and pulses only on a new delivery", () => {
  const group = draw();
  const floor = group.children.find(m => m.material.map?.image?.width === 768);
  const sweep = group.children.find(m => m.renderOrder === 1);
  expect(floor.geometry.parameters.width * SCANNER_RIM / 768).toBeCloseTo(state.checkout.radius);
  expect(floor.position.x).toBe(state.checkout.x);
  expect(floor.position.z).toBe(state.checkout.z);
  expect(sweep.scale.y).toBe(1);
  const cart = p => ({ body: { translation: () => ({ ...p, y: .6 }) } });
  state.step([cart(state.bags[0])], .1);
  draw();
  expect(itemCount(group)).toBe((state.bags.length - 1) * 3);
  expect(sweep.scale.y).toBe(1);
  expect(state.step([cart(state.checkout)], .1)).toEqual([[0, 1]]);
  draw();
  expect(sweep.scale.y).toBeGreaterThan(1);
  state.step([], .55);
  draw();
  expect(sweep.scale.y).toBe(1);
});

it("renders a bounded spray for each cart and leaves the real bags untouched", () => {
  const group = draw();
  const stock = itemCount(group);
  const before = JSON.stringify(state.bags);
  for (let i = 0; i < 4; i++) showCheckoutImpact(state, i, { x: 12, y: .7, z: -2 }, 3);
  state.time = .12;
  showCheckoutImpact(state, 0, { x: 12, y: .7, z: -2 }, 0);
  draw();
  expect(itemCount(group)).toBe(stock + 28);
  expect(rays(group).count).toBeGreaterThan(0);
  for (const mesh of group.children.filter(m => m.isInstancedMesh)) {
    expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count);
    expect(mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
  }
  state.time = .31;
  draw();
  expect(rays(group).count).toBe(0);
  expect(itemCount(group)).toBeGreaterThan(stock);
  state.time = .8;
  draw();
  expect(itemCount(group)).toBe(stock);
  expect(JSON.stringify(state.bags)).toBe(before);
  showCheckoutImpact(state, 1, { x: 12, z: 1 }, 0);
  draw();
  expect(itemCount(group)).toBe(stock);
});

it("hides flying groceries at the camera without hiding pickup contents", () => {
  const group = draw();
  const stock = itemCount(group);
  showCheckoutImpact(state, 0, { x: 9, y: .7, z: -2 }, 2);
  updateCheckoutVisuals(state, scene, 0, false, new THREE.Vector3(9, 1.56, -2));
  expect(itemCount(group)).toBe(stock);
  updateCheckoutVisuals(state, scene, 0, false, new THREE.Vector3(18, 4, -2));
  expect(itemCount(group)).toBe(stock + 6);
});

it("respects reduced motion and the impact flash setting", () => {
  const group = draw(true);
  const stock = itemCount(group);
  const sweep = group.children.find(m => m.renderOrder === 1);
  showCheckoutImpact(state, 1, { x: 10, z: 1 }, 2);
  state.time = .1;
  draw(true);
  expect(rays(group).count).toBe(0);
  expect(itemCount(group)).toBe(stock);
  expect(sweep.position.z).toBe(state.checkout.z);
  vi.spyOn(settingsStore, "getState").mockReturnValue({ ...settingsStore.getState(), impactFlashesEnabled: false });
  draw();
  expect(rays(group).count).toBe(0);
  expect(itemCount(group)).toBeGreaterThan(stock);
});

it("shows bags before the pool is ready and releases only checkout-owned resources on quit", () => {
  vi.mocked(createGroceryInstances).mockReturnValueOnce(null);
  const group = draw();
  expect(goods(group)).toHaveLength(0);
  draw();
  expect(goods(group)).toHaveLength(4);
  const instance = goods(group)[0];
  expect(instance.material.map).toBe(material.map);
  const borrowed = [source, material, material.map].map(obj => vi.spyOn(obj, "dispose"));
  const owned = [instance, instance.material].map(obj => vi.spyOn(obj, "dispose"));
  updateCheckoutVisuals(null, scene, 0, false);
  expect(group.parent).toBeNull();
  for (const spy of borrowed) expect(spy).not.toHaveBeenCalled();
  for (const spy of owned) expect(spy).toHaveBeenCalledExactlyOnceWith();
  expect(draw()).not.toBe(group);
});
