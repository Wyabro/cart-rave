import * as THREE from "three";
import { expect, it } from "vitest";
import { buildSundialCityGeometry } from "../../src/levels/sundialSkyline.js";

it("mounts the windows and navigation lights on the city without exceeding the old mesh budget", () => {
  const { silhouetteGeo, windowGeo, beaconPositions } = buildSundialCityGeometry();
  const city = new THREE.Mesh(silhouetteGeo);
  const probe = new THREE.Raycaster();
  const panes = windowGeo.attributes.position;
  try {
    // One opaque and one transparent batch. The old skyline used 2,364 triangles.
    expect(silhouetteGeo.groups).toHaveLength(0);
    expect(windowGeo.groups).toHaveLength(0);
    expect((silhouetteGeo.attributes.position.count + panes.count) / 3).toBeLessThanOrEqual(2364);

    // Even the outer ends of each lit strip should lie just in front of a wall.
    probe.ray.direction.set(0, 0, 1);
    for (let i = 0; i < panes.count; i++) {
      probe.ray.origin.fromBufferAttribute(panes, i);
      expect(probe.intersectObject(city)[0]?.distance).toBeCloseTo(0.12, 3);
    }
    probe.ray.direction.set(0, -1, 0);
    for (let i = 0; i < beaconPositions.length; i += 3) {
      probe.ray.origin.fromArray(beaconPositions, i);
      probe.ray.origin.y += 1;
      expect(probe.intersectObject(city)[0]?.distance).toBeCloseTo(1, 3);
    }
  } finally {
    silhouetteGeo.dispose();
    windowGeo.dispose();
    city.material.dispose();
  }
});
