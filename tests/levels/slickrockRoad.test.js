import { expect, it } from "vitest";
import * as THREE from "three";
import { SLICKROCK_BASIN_Y, slickrockRoadX } from "../../src/levels/slickrockDivide.js";
import { buildRiverRoad } from "../../src/levels/slickrockRoad.js";

it("seats the pickup and river-side posts through the bends of Red Rock Rim", () => {
  const { roadGeo, postMatrices } = buildRiverRoad(slickrockRoadX, 650, SLICKROCK_BASIN_Y + 0.52);
  const road = new THREE.Mesh(roadGeo);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const center = new THREE.Vector3();
  try {
    // Match the pickup's offset, wheelbase, scale and two-metre steering sample.
    for (let z = -645; z <= 645; z += 13) {
      const yaw = Math.atan2(slickrockRoadX(z + 1) - slickrockRoadX(z - 1), 2);
      center.set(slickrockRoadX(z) + 0.85, SLICKROCK_BASIN_Y + 1.56, z);
      for (const x of [-0.7, 0.7]) {
        for (const axle of [-0.95, 0.95]) {
          ray.ray.origin.set(x, 0, axle).multiplyScalar(1.38)
            .applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(center);
          expect(ray.intersectObject(road)[0]?.distance).toBeCloseTo(1, 3);
        }
      }
    }
    for (const matrix of postMatrices) {
      const height = matrix.elements[5];
      if (height < 1) continue; // cross rail
      ray.ray.origin.setFromMatrixPosition(matrix);
      expect(ray.intersectObject(road)[0]?.distance).toBeLessThan(height / 2);
    }
  } finally {
    roadGeo.dispose();
    road.material.dispose();
  }
});
