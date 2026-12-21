import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { nightShadows } from "../../src/levels/nightShadows.js";
import { updateCartContactShadow } from "../../src/contactShadows.js";
import { QUALITY_KNOBS } from "../../src/utils/qualityTiers.js";

function setup(preview = true, menuPreview = false) {
  const light = new THREE.DirectionalLight();
  const renderer = { shadowMap: { enabled: false, type: THREE.BasicShadowMap } };
  const mesh = new THREE.Group();
  const body = new THREE.Mesh();
  body.userData.raveGltfPartRole = "body";
  const trim = new THREE.Mesh();
  trim.userData.raveGltfPartRole = "fork";
  mesh.add(body, trim);
  const blob = new THREE.Mesh();
  const carts = [{ mesh, contactShadow: blob }];
  const rig = nightShadows(light, { renderer, getCarts: () => carts, menuPreview }, preview);
  return { light, renderer, rig, blob, carts, body, trim };
}

describe("Night Shift shadow preview", () => {
  it("keeps normal play and menu scenery unchanged", () => {
    for (const { rig, light } of [setup(false), setup(true, true)]) {
      rig.applyQualityTier(QUALITY_KNOBS.high);
      expect(light.castShadow).toBe(false);
    }
  });

  it("updates moving casters, releases removed carts and restores the renderer", () => {
    const { rig, light, renderer, carts, body, trim, blob } = setup();
    for (const tier of ["high", "medium", "high-lite", "ultra", "low", "high"]) {
      rig.applyQualityTier(QUALITY_KNOBS[tier]);
      const enabled = tier === "high" || tier === "ultra";
      expect(body.castShadow).toBe(enabled);
      expect(trim.castShadow).toBe(false);
      expect(light.castShadow).toBe(enabled);
      expect(renderer.shadowMap.enabled).toBe(enabled);
      if (enabled) {
        expect(light.shadow.mapSize.toArray()).toEqual([2048, 2048]);
        expect(light.shadow.autoUpdate).toBe(true);
      }
    }
    carts.pop();
    rig.update();
    expect(body.castShadow).toBe(false);
    expect(blob.userData.sampleContact).toBeUndefined();
    rig.dispose();
    rig.applyQualityTier(QUALITY_KNOBS.high);
    expect(renderer.shadowMap).toEqual({ enabled: false, type: THREE.BasicShadowMap });
  });

  it("centers the circle on a slope and resets its normal on flat ground", () => {
    const { rig, blob } = setup();
    const slope = new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2 + 0.2));
    slope.position.set(12, 2, 0);
    slope.updateMatrixWorld();
    rig.addSurface(slope);
    rig.applyQualityTier(QUALITY_KNOBS.high);
    for (const yaw of [0, 1.57, 3.14]) {
      updateCartContactShadow(blob, { x: 12, z: 0, yaw, heightAboveFloor: 2.5 });
      expect(blob.position.y).toBeCloseTo(2.045);
      expect(blob.scale.x).toBe(blob.scale.y);
      expect(blob.getWorldDirection(new THREE.Vector3()).y).toBeCloseTo(Math.cos(0.2), 6);
    }
    updateCartContactShadow(blob, { x: 16, z: 0, yaw: 1, heightAboveFloor: 0.5 });
    expect(blob.position.y).toBeCloseTo(0.045);
    expect(blob.getWorldDirection(new THREE.Vector3()).y).toBeCloseTo(1);
    rig.dispose();
  });
});
