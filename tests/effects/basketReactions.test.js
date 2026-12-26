// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { BASKET_COLLECTION_IDS } from "../../shared/baskets.js";
import { BASKET_UNLOCKS, rarityRank } from "../../src/unlockConfig.js";
import {
  BASKET_REACTIONS, hitBasket, prepareBasketFlecks, resetBasketFlecks, settleBasket, spillFlecks, stepBasket, stepFlecks, stepGroceryBay, toyFeel,
} from "../../src/effects/basketReactions.js";
import {
  __setBasketCacheForTest,
  prefetchBasketModels,
  resetBasketSpills,
  syncThemedBasketOnCart,
  updateBasketVisuals,
} from "../../src/effects/basketVisuals.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { vi } from "vitest";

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

  it("guards zero-duration clips against NaN rush in hitBasket (S12)", () => {
    const { mesh, state, toys } = cart("jackpot", 0);
    const updateSpy = vi.spyOn(state.mixer, "update");
    hitBasket(mesh, 1, 1, 0);
    expect(state.hit).toBeTruthy();
    expect(Number.isFinite(state.hit.rush)).toBe(true);
    expect(Number.isFinite(state.hit.rushRate)).toBe(true);
    expect(state.hit.rush).toBe(0);
    stepBasket(state, toys, 1 / 60);
    expect(updateSpy).toHaveBeenCalledWith(1 / 60);
    expect(Number.isFinite(updateSpy.mock.calls[0][0])).toBe(true);
  });

  it("settles cargoBay rest pose and clears stale hit when switching to a themed basket mid-jolt (N8)", () => {
    const mesh = new THREE.Group();
    const bay = new THREE.Group();
    bay.name = "cargoBay";
    bay.position.set(0, 0.3, 0);
    mesh.add(bay);

    hitBasket(mesh, 1, 1, 0);
    for (let i = 0; i < 5; i += 1) stepGroceryBay(bay, 1 / 60);
    expect(bay.userData.hit).toBeTruthy();
    expect(bay.quaternion.w).toBeLessThan(1);

    const fakeScene = new THREE.Group();
    fakeScene.add(new THREE.Group());
    __setBasketCacheForTest("rave-crew", { scene: fakeScene, animations: [], layout: null, baseBatches: null });
    try {
      syncThemedBasketOnCart(mesh, "rave-crew", { visible: true, fillLevel: 3 });
      expect(bay.userData.hit).toBeNull();
      expect(bay.position.y).toBeCloseTo(0.3, 5);
      expect(bay.quaternion.w).toBeCloseTo(1, 5);

      // Also verify updateBasketVisuals clears a stale hit if set on cart.cargoBay.
      bay.userData.hit = { age: 0.1, posed: true, power: 1, soft: false, dx: 1, dz: 0, rush: 0, rushRate: 0 };
      updateBasketVisuals([{ mesh, cargoBay: bay }], 1 / 60, performance.now());
      expect(bay.userData.hit).toBeNull();
    } finally {
      __setBasketCacheForTest("rave-crew", null);
    }
  });

  it("guards null/array materials and disposes all texture slots in shareToyMaterials (S13)", async () => {
    const firstRoot = new THREE.Group();
    const sharedMat = new THREE.MeshStandardMaterial({
      name: "SharedToyMat_S13",
      map: new THREE.Texture(),
      normalMap: new THREE.Texture(),
    });
    firstRoot.add(new THREE.Mesh(new THREE.BoxGeometry(), sharedMat));

    const dupMap = new THREE.Texture();
    const dupNormal = new THREE.Texture();
    const dupAo = new THREE.Texture();
    const disposeMap = vi.spyOn(dupMap, "dispose");
    const disposeNormal = vi.spyOn(dupNormal, "dispose");
    const disposeAo = vi.spyOn(dupAo, "dispose");
    const dupMat = new THREE.MeshStandardMaterial({
      name: "SharedToyMat_S13",
      map: dupMap,
      normalMap: dupNormal,
      aoMap: dupAo,
    });
    const disposeDupMat = vi.spyOn(dupMat, "dispose");

    const secondRoot = new THREE.Group();
    const dupMesh = new THREE.Mesh(new THREE.BoxGeometry(), dupMat);
    const arrayMesh = new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshStandardMaterial({ name: "SharedToyMat_S13" })]);
    const nullMatMesh = new THREE.Mesh(new THREE.BoxGeometry(), /** @type {any} */ (null));
    secondRoot.add(dupMesh, arrayMesh, nullMatMesh);

    const preloadSpy = vi.spyOn(DRACOLoader.prototype, "preload").mockImplementation(() => /** @type {any} */ ({}));
    const loadSpy = vi.spyOn(GLTFLoader.prototype, "loadAsync")
      .mockResolvedValueOnce(/** @type {any} */ ({ scene: firstRoot, animations: [] }))
      .mockResolvedValueOnce(/** @type {any} */ ({ scene: secondRoot, animations: [] }));
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(/** @type {any} */ ({ ok: true, json: async () => null }));

    try {
      await prefetchBasketModels(["clean-up"]);
      await prefetchBasketModels(["night-shift"]);

      expect(dupMesh.material).toBe(sharedMat);
      expect(disposeDupMat).toHaveBeenCalledOnce();
      expect(disposeMap).toHaveBeenCalledOnce();
      expect(disposeNormal).toHaveBeenCalledOnce();
      expect(disposeAo).toHaveBeenCalledOnce();
      expect(Array.isArray(arrayMesh.material)).toBe(true);
      expect(nullMatMesh.material).toBeNull();
    } finally {
      preloadSpy.mockRestore();
      loadSpy.mockRestore();
      fetchSpy.mockRestore();
      __setBasketCacheForTest("clean-up", null);
      __setBasketCacheForTest("night-shift", null);
    }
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

  it("clears live flecks immediately via resetBasketFlecks and resetBasketSpills (S12)", () => {
    spillFlecks("jackpot", { x: 0, y: 1, z: 0 }, 1);
    stepFlecks(.02);
    expect(flecks.count).toBeGreaterThan(0);

    resetBasketFlecks();
    expect(flecks.count).toBe(0);
    stepFlecks(.02);
    expect(flecks.count).toBe(0);

    spillFlecks("jackpot", { x: 0, y: 1, z: 0 }, 1);
    stepFlecks(.02);
    expect(flecks.count).toBeGreaterThan(0);

    resetBasketSpills();
    expect(flecks.count).toBe(0);
    stepFlecks(.02);
    expect(flecks.count).toBe(0);
  });
});
