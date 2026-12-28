// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { cartRaveCheckout } from "../../src/levels/checkoutLayout.js";
import { createCheckoutRush } from "../../src/modes/checkoutRush.js";
import { SCANNER_RIM } from "../../src/modes/checkoutArt.js";
import { clearCheckoutVisuals, prepareCheckoutVisuals, resetCheckoutVisuals, showCheckoutImpact, updateCheckoutVisuals } from "../../src/modes/checkoutVisuals.js";
import { createGroceryInstances } from "../../src/effects/groceryPool.js";
import { spawnTrashBurst } from "../../src/effects.js";
import { playSfx } from "../../src/audioManager.js";
import { settingsStore } from "../../src/stores/settingsStore.js";

vi.mock("../../src/effects.js", () => ({ spawnTrashBurst: vi.fn() }));
vi.mock("../../src/effects/groceryPool.js", () => ({ createGroceryInstances: vi.fn() }));
vi.mock("../../src/audioManager.js", () => ({ playSfx: vi.fn() }));

let scene, state, source, material;
const draw = (reduced = false) => {
  updateCheckoutVisuals(state, scene, 0, reduced);
  return scene.getObjectByName("Checkout Rush");
};
const goods = group => group.children.filter(m => m.geometry === source);

const itemCount = group => goods(group).reduce((n, mesh) => n + mesh.count, 0);

beforeEach(() => {
  vi.clearAllMocks();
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

it("reuses the warmed groceries at GO and releases them on exit or cancelled entry", () => {
  const finish = prepareCheckoutVisuals(scene, null);
  const group = scene.getObjectByName("Checkout Rush");
  expect(itemCount(group)).toBeGreaterThan(0);
  expect(group.children.every(obj => !obj.frustumCulled)).toBe(true);
  finish();
  updateCheckoutVisuals(null, scene, 0, false);
  expect(group.visible).toBe(false);
  expect(draw()).toBe(group);
  expect(group.visible).toBe(true);
  expect(group.children.some(obj => obj.frustumCulled)).toBe(true);
  resetCheckoutVisuals();
  expect(group.visible).toBe(false);
  expect(draw()).toBe(group);
  updateCheckoutVisuals(null, scene, 0, false);
  expect(group.parent).toBeNull();
  prepareCheckoutVisuals(scene, null)();
  clearCheckoutVisuals();
  expect(scene.getObjectByName("Checkout Rush")).toBeUndefined();
});

it.each([true, false])("moves the reused ring, sign and scan line together (reduced motion %s)", reduced => {
  const group = draw(reduced);
  const floor = group.children.find(m => m.material.map?.image?.width === 768);
  const sweep = group.children.find(m => m.renderOrder === 1);
  const sign = group.children.find(m => m.isSprite && m.position.y === 4.4);
  state.step([], 30);
  expect(draw(reduced)).toBe(group);
  for (const obj of [floor, sign, sweep]) expect(obj.position.x).toBeCloseTo(-11);
  for (const obj of [floor, sign]) expect(obj.position.z).toBeCloseTo(11);
  expect(sweep.position.z).toBeCloseTo(11 + (reduced ? 0 : Math.sin(96) * .95));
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

it.each([1, 2, 3])("matches the receipt for %i bags and plays each local cue once", count => {
  const cart = p => ({ body: { translation: () => ({ ...p, y: .6 }) } });
  draw();
  for (let i = 0; i < count; i++) {
    state.step([cart(state.bags[i])], .1);
    draw();
    draw();
  }
  state.step([cart(state.checkout)], .1);
  draw();
  draw();
  expect(playSfx.mock.calls.map(([key]) => key)).toEqual([
    "basketLight", ...Array(count - 1).fill("basketHeavy"), "bank" + count,
  ]);
});

it("only warns on a sustained local pursuit and throttles rapid reacquisition", () => {
  state.slots[0].load = 1;
  state.pursued = 1;
  state.time = 1;
  draw();
  state.pursued = 0;
  state.pursuitSince = .91;
  draw();
  expect(playSfx).not.toHaveBeenCalled();
  state.time = 1.04;
  draw(true);
  draw();
  state.pursuitSince = 1.2;
  state.time = 1.4;
  draw();
  state.time = 5;
  draw();
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("botPursuit", undefined, { volume: .71 });
  state.pursuitSince = 4.8;
  draw();
  expect(playSfx).toHaveBeenCalledTimes(2);
});

it("clunks only on a paid toll, even if a pickup replaces the message that step", () => {
  state = createCheckoutRush(cartRaveCheckout(), "gates");
  const move = p => {
    state.step([{ body: { translation: () => ({ ...p, y: .6 }) } }], .1);
    draw();
    draw();
  };
  state.slots[1].tollAt = 0;
  move(state.gates[0]);
  expect(playSfx).not.toHaveBeenCalled();
  move(state.bags[0]);
  Object.assign(state.bags[1], state.gates[0]);
  move(state.gates[0]);
  move(state.gates[0]);
  expect(playSfx.mock.calls.map(([key]) => key)).toEqual(["basketLight", "gateToll", "basketLight"]);
  expect(playSfx).toHaveBeenCalledWith("gateToll", undefined, { volume: .78 });
  move(state.gates[1]);
  move({ x: 13, z: 2 });
  move(state.gates[1]);
  expect(playSfx.mock.calls.filter(([key]) => key === "gateToll")).toHaveLength(2);
});

it.each(["pickup", "steal"])("adds a single buckle after a final %s", cue => {
  const steal = cue === "steal" ? { from: 1, value: 3, time: 0, x: 8, z: 8 } : null;
  Object.assign(state.slots[0], { steal, cue, load: 3, until: 1.35 });
  draw();
  state.time = .18;
  draw();
  expect(playSfx).toHaveBeenCalledExactlyOnceWith(steal ? "basketSteal" : "basketHeavy");
  state.time = .19;
  draw();
  draw();
  expect(playSfx).toHaveBeenCalledTimes(2);
  expect(playSfx).toHaveBeenLastCalledWith("fullBasket", undefined, { volume: .935 });
});

it("cancels a pending buckle on a restart and rearms the pursuit alert", () => {
  Object.assign(state.slots[0], { cue: "pickup", load: 3, until: 1.35 });
  state.pursued = 0;
  state.time = .2;
  draw();
  resetCheckoutVisuals();
  state.slots[0].until = 0;
  state.time = .5;
  draw();
  expect(playSfx.mock.calls.map(([key]) => key)).toEqual(["basketHeavy", "botPursuit", "botPursuit"]);
});

it("plays one steal in place of the normal pickup", () => {
  draw();
  Object.assign(state.slots[0], { steal: { from: 1, value: 3, time: 0 }, cue: "steal", until: 1.35 });
  draw();
  draw();
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("basketSteal");
});

it("uses one Classic spill per loaded cart and leaves the real bags untouched", () => {
  const group = draw();
  const stock = itemCount(group);
  const before = JSON.stringify(state.bags);
  for (let i = 0; i < 4; i++) showCheckoutImpact(state, i, { x: 12, y: .7, z: -2 }, 2);
  state.time = .12;
  showCheckoutImpact(state, 0, { x: 12, y: .7, z: -2 }, 0);
  draw();
  expect(itemCount(group)).toBe(stock + 24);
  expect(spawnTrashBurst).toHaveBeenCalledTimes(4);
  expect(spawnTrashBurst).toHaveBeenCalledWith(
    expect.objectContaining({ x: 12, y: .7, z: -2 }), .95, "grocery");
  expect(playSfx).toHaveBeenCalledTimes(4);
  expect(playSfx).toHaveBeenCalledWith("grocerySpill", undefined, { volume: .52 + .95 * .48 });
  for (const mesh of group.children.filter(m => m.isInstancedMesh)) {
    expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count);
    expect(mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
  }
  state.time = .31;
  draw();
  expect(spawnTrashBurst).toHaveBeenCalledTimes(4);
  expect(playSfx).toHaveBeenCalledTimes(4);
  expect(itemCount(group)).toBeGreaterThan(stock);
  state.time = .8;
  draw();
  expect(itemCount(group)).toBe(stock);
  expect(JSON.stringify(state.bags)).toBe(before);
  showCheckoutImpact(state, 1, { x: 12, z: 1 }, 0);
  draw();
  expect(itemCount(group)).toBe(stock);
  expect(spawnTrashBurst).toHaveBeenCalledTimes(4);
});

it("plays the scaled Classic clatter only once on local bag loss", () => {
  draw();
  Object.assign(state.slots[0], { cue: "spill", until: 1.35, vx: 3, vz: 4 });
  showCheckoutImpact(state, 0, { x: 9, z: -2 }, 1);
  draw();
  draw();
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("grocerySpill", undefined, { volume: .52 + (.35 + .3 + 5 / 30) * .48 });
  expect(spawnTrashBurst).toHaveBeenCalledTimes(1);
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
  expect(spawnTrashBurst).not.toHaveBeenCalled();
  expect(itemCount(group)).toBe(stock);
  expect(sweep.position.z).toBe(state.checkout.z);
  vi.spyOn(settingsStore, "getState").mockReturnValue({ ...settingsStore.getState(), impactFlashesEnabled: false });
  showCheckoutImpact(state, 2, { x: 10, z: 1 }, 1);
  draw();
  expect(playSfx).toHaveBeenCalledTimes(2);
  expect(spawnTrashBurst).not.toHaveBeenCalled();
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

it("prices a rival's spilled bags and rings up the player's load", () => {
  const group = draw();
  const tags = () => group.children.filter(m => m.isSprite && m.visible && m.scale.x === 1.5);
  const cart = p => ({ body: { translation: () => ({ ...p, y: .6 }) } });
  const far = { x: 0, z: 40 };
  const sign = group.children.find(m => m.isSprite && m.scale.x !== 1.5);
  const plain = sign.material.map;
  state.step([cart(far), cart(state.bags[0])], .1);
  state.spill(1, { x: 12, y: .6, z: 4 });
  draw();
  expect(tags()).toHaveLength(1);
  expect(sign.material.map).toBe(plain);
  // The player's own spill is a plain bag to reclaim.
  updateCheckoutVisuals(state, scene, 1, false);
  expect(tags()).toHaveLength(0);
  state.step([cart(far)], .3);
  state.step([cart(state.bags.find(b => b.former === 1))], .1);
  expect(state.slots[0].load).toBe(1);
  draw();
  expect(tags()).toHaveLength(0);
  expect(sign.material.map).not.toBe(plain);
  state.step([cart(state.checkout)], .1);
  draw();
  expect(sign.material.map).toBe(plain);
});

it("uses the right sticker for each difficulty and leader drops after warm-up", () => {
  const context = HTMLCanvasElement.prototype.getContext;
  const paint = document.createElement("canvas").getContext("2d");
  const labels = new Map();
  vi.mocked(context).mockImplementation(function () {
    return { ...paint, fillText: text => labels.set(this, text) };
  });
  prepareCheckoutVisuals(scene, null)();
  const cart = { body: { translation: () => ({ ...state.bags[0].home, y: .6 }) } };
  for (const [difficulty, leader, price] of [["easy", false, 2], ["easy", true, 4], ["medium", false, 3], ["hard", false, 3]]) {
    state = createCheckoutRush(cartRaveCheckout());
    state.step([null, cart], .1, null, difficulty);
    state.spill(1, { x: 12, z: 4 }, [0, leader ? 1 : 0, 0, 0]);
    const tag = draw().children.find(m => m.isSprite && m.visible && m.scale.x === 1.5);
    expect(labels.get(tag.material.map.image)).toBe(`+${price}`);
  }
});

it("handles null scenes and rebuilds warmed markers when switching trials", () => {
  expect(prepareCheckoutVisuals(null, null)).toBeNull();
  const finishPlain = prepareCheckoutVisuals(scene, null);
  expect(typeof finishPlain).toBe("function");
  const plainGroup = scene.getObjectByName("Checkout Rush");
  finishPlain();
  expect(prepareCheckoutVisuals(scene, null)).toBeNull();
  const finishGates = prepareCheckoutVisuals(scene, "gates");
  expect(typeof finishGates).toBe("function");
  const gatesGroup = scene.getObjectByName("Checkout Rush");
  expect(gatesGroup).not.toBe(plainGroup);
  expect(plainGroup.parent).toBeNull();
  finishGates();
});
