// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { BASKET_COLLECTION_IDS } from "../../shared/baskets.js";
import { BASKET_UNLOCKS, rarityRank } from "../../src/unlockConfig.js";
import {
  BASKET_REACTIONS, hitBasket, prepareBasketFlecks, settleBasket, spillFlecks, stepBasket, stepFlecks, stepGroceryBay, toyFeel,
} from "../../src/effects/basketReactions.js";

function cart(basketId, loop = 6) {
  const mesh = new THREE.Group();
  const wrapper = new THREE.Group();
  const root = new THREE.Group();
  const toys = Array.from({ length: 12 }, (_, i) => {
    const slot = new THREE.Group();
    slot.name = `Slot${i}`;
    slot.position.set(i * .05, .2, 0);
    root.add(slot);
    return slot;
  });
  mesh.add(wrapper.add(root));
  const mixer = new THREE.AnimationMixer(root);
  const clip = new THREE.AnimationClip("Idle", loop, [
    new THREE.VectorKeyframeTrack("Slot1.position", [0, loop], [.05, .2, 0, .05, .2, 0]),
  ]);
  const loopAction = mixer.clipAction(clip).play();
  const state = { basketId, wrapper, root, mixer, loopAction, appliedFillLevel: 3, hit: null };
  mesh.userData.themedBasketState = state;
  return { mesh, state, toys };
}
const pose = (toys) => toys.map((t) => [...t.position.toArray(), ...t.quaternion.toArray()].map((n) => Number(n.toFixed(5)) + 0));

describe("basket hit reactions", () => {
  it("covers every basket and builds spills with rarity", () => {
    const paid = BASKET_COLLECTION_IDS.slice(1);
    expect(Object.keys(BASKET_REACTIONS).sort()).toEqual([...paid].sort());
    for (const key of ["loft", "flecks"]) {
      const byTier = paid.map((id) => [rarityRank(BASKET_UNLOCKS[id]), BASKET_REACTIONS[id][key]]);
      for (const [rank, value] of byTier) {
        for (const [other, more] of byTier) if (other > rank) expect(more).toBeGreaterThan(value);
      }
    }
  });

  it.each(BASKET_COLLECTION_IDS.slice(1))("%s moves on a hit and settles exactly where it was", (id) => {
    const { mesh, state, toys } = cart(id);
    const before = pose(toys);
    hitBasket(mesh, 1, 1, 0);
    for (let i = 0; i < 8; i += 1) stepBasket(state, toys, 1 / 60);
    expect(pose(toys)).not.toEqual(before);
    // A second, harder contact must not bake the first one in.
    state.hit.power = .1;
    hitBasket(mesh, 1, 0, 1);
    for (let i = 0; i < 90; i += 1) stepBasket(state, toys, 1 / 60);
    expect(state.hit).toBeNull();
    expect(pose(toys)).toEqual(before);
  });

  it("leans toys the way they are thrown", () => {
    const { mesh, state, toys } = cart("night-shift");
    hitBasket(mesh, 1, 1, 0);
    for (let i = 0; i < 6; i += 1) stepBasket(state, toys, 1 / 60);
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(toys[0].quaternion).x).toBeGreaterThan(.05);
  });

  it.each(["rocket-fuel", "triple-scoop", "claw-machine", "jackpot"])("%s jumps to its showpiece", (id) => {
    const { mesh, state, toys } = cart(id);
    const [from, to] = BASKET_REACTIONS[id].show;
    hitBasket(mesh, 1, 1, 0);
    for (let i = 0; i < 20; i += 1) stepBasket(state, toys, 1 / 60);
    const at = state.loopAction.time / 6;
    expect(at).toBeGreaterThanOrEqual(from);
    expect(at).toBeLessThan(to);
    // Another hit leaves the running show alone.
    state.hit = null;
    hitBasket(mesh, 1, 1, 0);
    expect(state.hit.rush).toBe(0);
  });

  it("only bounces on a landing, and never cuts a crash short", () => {
    const { mesh, state } = cart("jackpot");
    hitBasket(mesh, 1, 0, 0, true);
    expect(state.hit).toMatchObject({ soft: true, rush: 0 });
    hitBasket(mesh, .3, 1, 0);
    expect(state.hit.soft).toBe(false);
    expect(state.hit.rush).toBeGreaterThan(0);
    const crash = state.hit;
    crash.age = .5;
    hitBasket(mesh, 1, 0, 0, true);
    expect(state.hit).toBe(crash);
  });

  it("ignores rubbing and settles a basket hidden mid-hit", () => {
    const { mesh, state, toys } = cart("splash-pack");
    const before = pose(toys);
    hitBasket(mesh, .05, 1, 0);
    expect(state.hit).toBeNull();
    hitBasket(mesh, 1, 1, 0);
    for (let i = 0; i < 5; i += 1) stepBasket(state, toys, 1 / 60);
    settleBasket(state, toys);
    expect(pose(toys)).toEqual(before);
  });

  it("rocks loose groceries and puts the pile back", () => {
    const mesh = new THREE.Group();
    const bay = new THREE.Group();
    bay.name = "cargoBay";
    bay.position.y = .3;
    mesh.add(bay);
    hitBasket(mesh, 1, 0, 1);
    for (let i = 0; i < 5; i += 1) stepGroceryBay(bay, 1 / 60);
    expect(bay.quaternion.w).toBeLessThan(1);
    for (let i = 0; i < 60; i += 1) stepGroceryBay(bay, 1 / 60);
    expect(bay.position.y).toBe(.3);
    expect(bay.quaternion.w).toBe(1);
  });
});

describe("basket spill flavor", () => {
  let flecks;
  beforeEach(() => {
    const scene = new THREE.Scene();
    prepareBasketFlecks(scene);
    flecks = scene.getObjectByName("basketFlecks");
    stepFlecks(10);
  });

  it.each(BASKET_COLLECTION_IDS.slice(1))("%s names only toys in its model", (id) => {
    const glb = readFileSync(`public/models/baskets/${id}.glb`);
    const { nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    const names = nodes.map((node) => node.name);
    for (const [toy, feel] of Object.entries(BASKET_REACTIONS[id].toys ?? {})) {
      expect(names).toContain(toy);
      if (feel.light) expect(names).toContain(feel.light);
    }
  });

  it("floats bubbles and the saucer", () => {
    const slot = (name) => { const s = new THREE.Group(); const toy = new THREE.Group(); toy.name = name; return s.add(toy); };
    expect(toyFeel("clean-up", slot("BubbleBig")).gravity).toBeLessThan(.2);
    expect(toyFeel("triple-scoop", slot("Saucer")).gravity).toBe(0);
    expect(toyFeel("clean-up", slot("Bucket"))).toEqual({});
  });

  it("draws nothing while idle and clears itself after a spill", () => {
    expect(flecks.count).toBe(0);
    spillFlecks("night-shift", { x: 0, y: 1, z: 0 }, 1);
    stepFlecks(.02);
    expect(flecks.count).toBe(0);
    spillFlecks("jackpot", { x: 0, y: 1, z: 0 }, 1);
    stepFlecks(.02);
    expect(flecks.count).toBeGreaterThan(0);
    // Flecks right at the camera vanish instead of covering the screen.
    const camera = new THREE.PerspectiveCamera(), size = new THREE.Matrix4();
    const biggest = () => Math.max(...Array.from({ length: flecks.count }, (_, k) => {
      flecks.getMatrixAt(k, size);
      return size.getMaxScaleOnAxis();
    }));
    expect(biggest()).toBeGreaterThan(.05);
    camera.matrixWorld.setPosition(0, 1.5, 0);
    flecks.onBeforeRender(null, null, camera);
    stepFlecks(.001);
    expect(biggest()).toBeLessThan(.01);
    for (let i = 0; i < 100; i += 1) stepFlecks(.02);
    expect(flecks.count).toBe(0);
  });
});
