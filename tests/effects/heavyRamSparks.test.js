import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { updateSparks, clearSparks } from "../../src/effects/heavyRamSparks.js";

const hit = { x: 0, y: .5, z: 1, dx: 2, dz: 0, vx: 16, vz: 0, time: 100 };
describe("Cart Rave heavy impacts", () => {
  afterEach(clearSparks);

  it("ignores light, glancing, separating and stale contacts", () => {
    const scene = new THREE.Scene();
    const carts = [{ vx: 15 }, { vx: 1, vz: 50 }, { vx: -30 }, { time: -100 }]
      .map(change => ({ koContact: { ...hit, ...change } }));
    updateSparks(scene, [null, ...carts], 100);
    expect(scene.children).toHaveLength(0);
  });

  it("emits one forward spray at threshold and never adds a KO pulse", () => {
    const scene = new THREE.Scene();
    const carts = [{ koContact: hit }];
    updateSparks(scene, carts, 100);
    updateSparks(scene, carts, 200);
    const mesh = scene.getObjectByName("heavyRamSparks");
    expect(scene.children).toHaveLength(1);
    expect(mesh.count).toBe(26);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      expect(matrix.elements[12]).toBeGreaterThan(0);
    }
    updateSparks(scene, carts, 400);
    expect(mesh.visible).toBe(false);
    clearSparks();
    expect(scene.children).toHaveLength(0);
  });

  it("ignores NaN intensity and NaN speed contacts", () => {
    const scene = new THREE.Scene();
    updateSparks(scene, [{ koContact: { ...hit, vx: Number.NaN } }], 100);
    expect(scene.children).toHaveLength(0);
  });
});
