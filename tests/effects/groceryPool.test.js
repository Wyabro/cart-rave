// groceryPool.test.js — Regression tests for shared-asset disposal flags,
// InstancedMesh buffer disposal, Rapier cylinder(halfHeight, radius) order,
// idle InstancedMesh hiding, NaN guards, oldest-slot eviction, and rematch reset.

import * as THREE from "three";
import { describe, it, expect, vi, beforeEach } from "vitest";

const colliderCalls = [];

vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => {
  class MockGLTFLoader {
    setDRACOLoader() {}
    async loadAsync(url) {
      const group = new THREE.Group();
      // * Distinct non-cube box (width=0.2, height=0.6, depth=0.2) so cylinder(hy, max(hx, hz)) is verifiable.
      const geo = new THREE.BoxGeometry(0.2, 0.6, 0.2);
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = String(url);
      group.add(mesh);
      return { scene: group };
    }
  }
  return { GLTFLoader: MockGLTFLoader };
});

vi.mock("../../src/loaders/sharedDracoLoader.js", () => ({
  getSharedDracoLoader: () => ({}),
}));

vi.mock("../../src/effects.js", () => ({
  spawnTrashBurst: vi.fn(),
}));

vi.mock("../../src/sfxSynth.js", () => ({
  playGrocerySpill: vi.fn(),
}));

vi.mock("../../src/physics/rapierInstance.js", () => {
  function makeDesc(kind, args) {
    const desc = {
      kind,
      args,
      setFriction() { return desc; },
      setRestitution() { return desc; },
      setCollisionGroups() { return desc; },
    };
    colliderCalls.push(desc);
    return desc;
  }
  return {
    RAPIER: {
      ColliderDesc: {
        cuboid: (hx, hy, hz) => makeDesc("cuboid", [hx, hy, hz]),
        cylinder: (hh, r) => makeDesc("cylinder", [hh, r]),
        ball: (r) => makeDesc("ball", [r]),
      },
      RigidBodyDesc: {
        dynamic: () => {
          const d = {
            setTranslation() { return d; },
            setCanSleep() { return d; },
          };
          return d;
        },
      },
    },
  };
});

function createMockWorld() {
  const bodies = [];
  return {
    bodies,
    createRigidBody() {
      let enabled = false;
      let sleeping = false;
      let pos = { x: 0, y: -999, z: 0 };
      const rot = { x: 0, y: 0, z: 0, w: 1 };
      const body = {
        translationCalls: 0,
        lastLinvel: null,
        lastAngvel: null,
        setEnabled(v) { enabled = v; },
        isEnabled() { return enabled; },
        isSleeping() { return sleeping; },
        setSleeping(v) { sleeping = v; },
        wakeUp() { sleeping = false; },
        setTranslation(p) { pos = { ...p }; },
        setLinvel(v) { body.lastLinvel = { ...v }; },
        setAngvel(v) { body.lastAngvel = { ...v }; },
        translation() {
          body.translationCalls += 1;
          return pos;
        },
        rotation() { return rot; },
      };
      bodies.push(body);
      return body;
    },
    createCollider() { return {}; },
    removeRigidBody() {},
  };
}

describe("groceryPool QA & upgrades", () => {
  /** @type {typeof import("../../src/effects/groceryPool.js")} */
  let GroceryPool;
  /** @type {THREE.Scene} */
  let scene;
  /** @type {ReturnType<typeof createMockWorld>} */
  let world;

  beforeEach(async () => {
    vi.resetModules();
    colliderCalls.length = 0;
    GroceryPool = await import("../../src/effects/groceryPool.js");
    scene = new THREE.Scene();
    world = createMockWorld();
    await GroceryPool.init(scene, /** @type {any} */ (world));
  });

  it("passes (halfHeight, radius) to RAPIER.ColliderDesc.cylinder for soda/soup", () => {
    const cyls = colliderCalls.filter((c) => c.kind === "cylinder");
    expect(cyls.length).toBe(2);
    for (const c of cyls) {
      const [halfHeight, radius] = c.args;
      // * Source box is 0.2 × 0.6 × 0.2, so halfHeight (hy) must be 3× radius (max(hx, hz)).
      expect(halfHeight).toBeGreaterThan(radius * 2.5);
    }
  });

  it("marks cargo bay InstancedMeshes as isSharedGeometry and disposes IM buffers on removeCargoBaysFromMesh", () => {
    const cartRoot = new THREE.Group();
    const bay = GroceryPool.createCargoBay(0.4, 0.5, 0.35);
    cartRoot.add(bay);

    const ims = [];
    const geoDisposeSpies = [];
    const imDisposeSpies = [];
    bay.traverse((c) => {
      if (c instanceof THREE.InstancedMesh) {
        ims.push(c);
        expect(c.userData.isSharedGeometry).toBe(true);
        expect(/** @type {THREE.Material} */ (c.material).userData.isSharedMaterial).toBe(true);
        geoDisposeSpies.push(vi.spyOn(c.geometry, "dispose"));
        imDisposeSpies.push(vi.spyOn(c, "dispose"));
      }
    });
    expect(ims.length).toBeGreaterThan(0);

    GroceryPool.removeCargoBaysFromMesh(cartRoot);
    for (const spy of imDisposeSpies) expect(spy).toHaveBeenCalledTimes(1);
    for (const spy of geoDisposeSpies) expect(spy).not.toHaveBeenCalled();
  });

  it("hides idle spill InstancedMeshes, reveals on spill, guards NaN inputs, and hides again on resetSpills", () => {
    const spillMeshes = scene.children.filter((c) => c instanceof THREE.InstancedMesh);
    expect(spillMeshes.length).toBe(6);
    for (const im of spillMeshes) expect(im.visible).toBe(false);

    // * Malformed P2P payload with NaN/Infinity should not throw or poison body translations.
    GroceryPool.triggerSpill(
      "0",
      { x: Number.NaN, y: Number.POSITIVE_INFINITY, z: 3 },
      { x: Number.NaN, y: 0, z: 0, w: 0 },
      { x: Number.NaN, y: 1, z: Number.NEGATIVE_INFINITY },
      4,
    );
    expect(spillMeshes.some((im) => im.visible)).toBe(true);

    GroceryPool.resetSpills();
    for (const im of spillMeshes) expect(im.visible).toBe(false);
  });

  it("evicts oldest active slot instead of dropping when all 84 slots are active", () => {
    for (let i = 0; i < 9; i += 1) {
      GroceryPool.triggerSpill(String(i % 4), { x: i, y: 1, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 }, 10);
    }
    const enabledCount = world.bodies.filter((b) => b.isEnabled()).length;
    expect(enabledCount).toBe(84);
  });

  it("skips sleeping Rapier bodies after initial sync + pop-in and handles NaN in setCargoFillCount", () => {
    const bay = GroceryPool.createCargoBay(0.4, 0.5, 0.35);
    GroceryPool.setCargoFillCount(bay, Number.NaN);
    expect(bay.userData.cargoFillCount).toBe(0);

    GroceryPool.triggerSpill("0", { x: 1, y: 1, z: 1 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 }, 1);
    const activeBody = world.bodies.find((b) => b.isEnabled());
    expect(activeBody).toBeTruthy();

    // * Past the 120 ms spawn pop-in window so sleeping bodies skip WASM reads.
    const now = performance.now() + 200;
    GroceryPool.update(0.016, now);
    expect(activeBody.translationCalls).toBe(1);

    activeBody.setSleeping(true);
    GroceryPool.update(0.016, now + 16);
    expect(activeBody.translationCalls).toBe(1);
  });

  it("applies per-instance depth shading on cargo bay meshes and pops scale on fill step-up", () => {
    const bay = GroceryPool.createCargoBay(0.45, 0.55, 0.4);
    const ims = [];
    bay.traverse((c) => {
      if (c instanceof THREE.InstancedMesh) ims.push(c);
    });
    expect(ims.length).toBeGreaterThan(0);
    for (const im of ims) {
      expect(im.instanceColor).toBeTruthy();
    }

    // * Baseline reveal (0 → 10) does not pop; phase step-up (10 → 20) arms pop-in.
    GroceryPool.setCargoFillCount(bay, 10);
    expect(bay.userData.popStartMs ?? 0).toBe(0);

    GroceryPool.setCargoFillCount(bay, 20);
    expect(bay.userData.popStartMs).toBeGreaterThan(0);

    // * Clearing to 0 resets pop and scale cleanly.
    GroceryPool.setCargoFillCount(bay, 0);
    expect(bay.userData.popStartMs).toBe(0);
    expect(bay.scale.x).toBe(1);
    expect(bay.scale.y).toBe(1);
    expect(bay.scale.z).toBe(1);
  });

  it("launches spilled groceries with high comedic loft and lively tumble spin", () => {
    GroceryPool.triggerSpill("1", { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 4, y: 0, z: -2 }, 6);
    const activeBodies = world.bodies.filter((b) => b.isEnabled());
    expect(activeBodies.length).toBe(6);
    for (const b of activeBodies) {
      expect(b.lastLinvel.y).toBeGreaterThanOrEqual(4.0);
      const angSpeed = Math.hypot(b.lastAngvel.x, b.lastAngvel.y, b.lastAngvel.z);
      expect(angSpeed).toBeGreaterThan(1.0);
    }
  });
});
