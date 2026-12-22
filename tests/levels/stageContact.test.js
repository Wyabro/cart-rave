import { expect, it } from "vitest";
import * as THREE from "three";
import { contactSampler } from "../../src/levels/stageContact.js";

it("matches the previous downward ray on indexed banks and overlapping non-indexed decks", () => {
  const bank = new THREE.Mesh(new THREE.PlaneGeometry(10, 14, 8, 10).rotateX(-1.4));
  bank.position.set(-16, 2, 3);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(6, 0.2, 5).toNonIndexed());
  deck.position.set(-18, 3, 4);
  const meshes = [bank, deck];
  meshes.forEach(m => m.updateMatrixWorld());
  const sample = contactSampler(meshes);
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  for (const y of [1.8, 5]) {
    for (let x = -22; x <= -10; x += 0.5) {
      for (let z = -5; z < 12; z += 0.75) {
        ray.ray.origin.set(x, y + 0.05, z);
        ray.far = y + 0.05;
        const expected = ray.intersectObjects(meshes, false).find(hit => hit.normal.y > 0.5);
        const actual = sample(x, z, y);
        if (!expected) expect(actual).toBeNull();
        else {
          expect(actual.point.y).toBeCloseTo(expected.point.y, 6);
          expect(actual.normal.distanceTo(expected.normal)).toBeLessThan(1e-6);
        }
      }
    }
  }
});
