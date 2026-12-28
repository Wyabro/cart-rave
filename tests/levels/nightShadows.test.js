import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { arenaShadows } from "../../src/levels/arenaShadows.js";
import { setContactShadowHazards, updateCartContactShadow } from "../../src/contactShadows.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import { QUALITY_KNOBS } from "../../src/utils/qualityTiers.js";
import { setLiveQualityStep } from "../../src/utils/qualityMode.js";

function setup(enabled = undefined, menuPreview = false, arena = "rooftop") {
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
  const rig = arenaShadows(arena, light, { renderer, getCarts: () => carts, menuPreview }, enabled);
  return { light, renderer, rig, blob, carts, body, trim };
}

describe("Directional shadow defaults", () => {
  it.each(["classicRecord", "backrooms", "rooftop", "zanzibar", "slickrockDivide", "lastCheckout"])(
    "enables moving shadows only on High and Ultra in %s", arena => {
      for (const menu of [false, true]) {
        const { rig, body, blob } = setup(undefined, menu, arena);
        for (const tier of ["high", "high-lite", "ultra", "medium", "low", "high"]) {
          rig.applyQualityTier(QUALITY_KNOBS[tier]);
          rig.update();
          const active = !menu && (tier === "high" || tier === "ultra");
          expect(body.castShadow).toBe(active);
          expect(blob.userData.directionalShadow?.contactScale ?? 1).toBe(active ? 0.25 : 1);
        }
        rig.dispose();
        expect(body.castShadow).toBe(false);
        expect(blob.userData.directionalShadow).toBeUndefined();
      }
    },
  );
});

describe("Night Shift shadows", () => {
  it("follows the bank and lip without directional shadows and resets on the deck", () => {
    const { rig, blob } = setup(false);
    const hazards = getNightShiftBlockoutHazards();
    setContactShadowHazards(hazards);
    try {
      rig.applyQualityTier(QUALITY_KNOBS.low);
      for (const [x, z] of [[20, 0], [-20, 0], [30, 16], [-30, -16], [35.95, 0], [0, 0]]) {
        const y = hazards.sampleFloorY(x, z);
        for (const yaw of [0, Math.PI / 2, Math.PI]) {
          updateCartContactShadow(blob, { x, z, yaw, heightAboveFloor: y + .4 });
          const normal = blob.getWorldDirection(new THREE.Vector3());
          expect(blob.visible).toBe(true);
          expect(blob.position.y).toBeCloseTo(y + .045);
          if (z) expect(normal.z * Math.sign(z)).toBeGreaterThan(.2);
          else if (x) expect(normal.x * Math.sign(x)).toBeLessThan(-.2);
          else expect(normal.y).toBeCloseTo(1);
        }
      }
    } finally {
      setContactShadowHazards(null);
      rig.dispose();
    }
  });

  it("suspends live shadows without changing shader variants and restores contact shadows", () => {
    const { rig, light, body, blob, renderer } = setup();
    try {
      rig.applyQualityTier(QUALITY_KNOBS.high);
      setLiveQualityStep(true);
      for (const tier of ["high-lite", "medium", "low"]) {
        rig.applyQualityTier(QUALITY_KNOBS[tier]);
        rig.update();
        expect(light.castShadow).toBe(true);
        expect(light.shadow.intensity).toBe(0);
        expect(light.shadow.autoUpdate || light.shadow.needsUpdate).toBe(false);
        expect(body.castShadow).toBe(false);
        expect(blob.userData.directionalShadow).toBeUndefined();
      }
      rig.applyQualityTier(QUALITY_KNOBS.high);
      expect(light.shadow.intensity).toBe(1);
      expect(body.castShadow).toBe(true);
    } finally {
      setLiveQualityStep(false);
      rig.dispose();
    }
    expect(renderer.shadowMap.enabled).toBe(false);
  });

  it("releases suspended shadows at the next covered load and adds none on a live step up", () => {
    const { rig, light } = setup();
    try {
      rig.applyQualityTier(QUALITY_KNOBS.high);
      setLiveQualityStep(true);
      rig.applyQualityTier(QUALITY_KNOBS.medium);
      setLiveQualityStep(false);
      rig.applyQualityTier(QUALITY_KNOBS.medium);
      expect(light.castShadow).toBe(false);
      expect(light.shadow.intensity).toBe(1);
      setLiveQualityStep(true);
      rig.applyQualityTier(QUALITY_KNOBS.high);
      expect(light.castShadow).toBe(false);
    } finally {
      setLiveQualityStep(false);
      rig.dispose();
    }
  });

  it("keeps the opt-out and menu scenery unchanged", () => {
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
        // The rooftop mirror reuses the map until the next arena update.
        expect(light.shadow.autoUpdate).toBe(false);
        light.shadow.needsUpdate = false;
        rig.update();
        expect(light.shadow.needsUpdate).toBe(true);
      }
    }
    carts.pop();
    rig.update();
    expect(body.castShadow).toBe(false);
    expect(blob.userData.directionalShadow).toBeUndefined();
    rig.dispose();
    rig.applyQualityTier(QUALITY_KNOBS.high);
    expect(renderer.shadowMap).toEqual({ enabled: false, type: THREE.BasicShadowMap });
  });

  it.each(["high", "ultra"])("keeps one quarter of cart contact opacity on %s until disabled", tier => {
    const { rig, blob } = setup();
    const opacity = () => {
      updateCartContactShadow(blob, { x: 12, z: 0, yaw: 0, heightAboveFloor: 1.5 });
      return blob.material.opacity;
    };
    const original = opacity();
    expect(original).toBeGreaterThan(0);
    rig.applyQualityTier(QUALITY_KNOBS[tier]);
    expect(opacity()).toBeCloseTo(original * 0.25);
    expect(opacity()).toBeCloseTo(original * 0.25);
    rig.applyQualityTier(QUALITY_KNOBS.medium);
    expect(opacity()).toBe(original);
    rig.applyQualityTier(QUALITY_KNOBS[tier]);
    rig.dispose();
    expect(opacity()).toBe(original);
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

describe("Sundial shadow preview", () => {
  it("covers the octagon and airborne carts over the sunset drift", () => {
    const light = new THREE.DirectionalLight();
    const renderer = { shadowMap: { enabled: false, type: THREE.BasicShadowMap } };
    const rig = arenaShadows("zanzibar", light, { renderer }, true);
    const booth = new THREE.Mesh();
    rig.addCaster(booth);
    rig.applyQualityTier(QUALITY_KNOBS.ultra);
    expect(booth.castShadow).toBe(true);
    for (const drift of [-0.015, 0, 0.015]) {
      const sun = Math.PI * 0.78 + drift;
      light.position.set(80 * Math.cos(sun), 14, 80 * Math.sin(sun));
      light.updateMatrixWorld();
      light.shadow.updateMatrices(light);
      for (let i = 0; i < 8; i++) {
        const angle = (2 * i + 1) * Math.PI / 8;
        for (const height of [0, 15]) {
          const p = new THREE.Vector3(34.3 * Math.cos(angle), height, 34.3 * Math.sin(angle));
          p.project(light.shadow.camera);
          expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))).toBeLessThan(1);
        }
      }
    }
    rig.dispose();
    expect(booth.castShadow).toBe(false);
    expect(renderer.shadowMap.enabled).toBe(false);
  });
});

describe("Red Rock sun shadows", () => {
  it.each([[true, false], [false, false], [true, true]])("restores static scenery after tier changes (preview %s, menu %s)", (preview, menu) => {
    const { rig, light, renderer, blob, body } = setup(preview, menu, "slickrockDivide");
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2));
    floor.castShadow = true;
    rig.addSurface(floor);
    for (const tier of ["high", "medium", "ultra", "high-lite", "low", "high"]) {
      rig.applyQualityTier(QUALITY_KNOBS[tier]);
      rig.update();
      const high = tier === "high" || tier === "ultra";
      const live = preview && !menu && high;
      expect(renderer.shadowMap.enabled).toBe(tier !== "low");
      expect(light.castShadow).toBe(tier !== "low");
      expect(floor.castShadow).toBe(true);
      expect(body.castShadow).toBe(live);
      expect(blob.userData.directionalShadow?.contactScale ?? 1).toBe(live ? 0.25 : 1);
      if (tier !== "low") {
        expect(light.shadow.mapSize.x).toBe(high ? 2048 : 1024);
        expect(light.shadow.autoUpdate).toBe(live);
        expect(light.shadow.needsUpdate).toBe(true);
      }
    }
    rig.dispose();
    expect(renderer.shadowMap).toEqual({ enabled: false, type: THREE.BasicShadowMap });
    expect(blob.userData.directionalShadow).toBeUndefined();
    expect(body.castShadow).toBe(false);
  });
});

describe("Checkout sun shadows", () => {
  it("covers deck corners and restores the original contact shadow on Medium", () => {
    const { rig, light, blob } = setup(true, false, "lastCheckout");
    rig.applyQualityTier(QUALITY_KNOBS.high);
    rig.update();
    expect(light.shadow.autoUpdate).toBe(false);
    light.shadow.needsUpdate = false;
    rig.update();
    expect(light.shadow.needsUpdate).toBe(true);
    light.position.set(-51, 54, 36);
    light.updateMatrixWorld();
    light.shadow.updateMatrices(light);
    for (const x of [-27, 27]) for (const z of [-27, 27]) for (const y of [0, 15]) {
      const p = new THREE.Vector3(x, y, z).project(light.shadow.camera);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))).toBeLessThan(1);
    }
    expect(blob.userData.directionalShadow?.contactScale).toBe(0.25);
    rig.applyQualityTier(QUALITY_KNOBS.medium);
    rig.update();
    expect(light.castShadow).toBe(false);
    expect(blob.userData.directionalShadow).toBeUndefined();
    rig.dispose();
  });
});

describe("The Storerooms ceiling shadows", () => {
  it("covers all four corners and restores the original floor lighting tier", () => {
    const { rig, light, blob, body } = setup(true, false, "backrooms");
    light.position.set(-40, 85, 27);
    light.updateMatrixWorld();
    for (const tier of ["high", "medium", "ultra", "low"]) {
      rig.applyQualityTier(QUALITY_KNOBS[tier]);
      rig.update();
      const active = tier === "high" || tier === "ultra";
      expect(light.castShadow).toBe(active);
      expect(body.castShadow).toBe(active);
      expect(blob.userData.directionalShadow?.contactScale ?? 1).toBe(active ? 0.25 : 1);
      if (!active) continue;
      expect(light.shadow.mapSize.toArray()).toEqual([1536, 1664]);
      light.shadow.updateMatrices(light);
      for (const x of [-38, 38]) for (const z of [-38, 38]) for (const y of [0, 15]) {
        const p = new THREE.Vector3(x, y, z).project(light.shadow.camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))).toBeLessThan(1);
      }
    }
    rig.dispose();
  });
});

describe("Cart Rave record shadows", () => {
  it("covers the full record and shares one update with the mirror", () => {
    const { rig, light, blob, renderer } = setup(true, false, "classicRecord");
    light.position.set(-49, 53, 26);
    light.updateMatrixWorld();
    for (const tier of ["high", "high-lite", "ultra", "medium"]) {
      rig.applyQualityTier(QUALITY_KNOBS[tier]);
      const active = tier === "high" || tier === "ultra";
      expect(light.castShadow).toBe(active);
      expect(renderer.shadowMap.enabled).toBe(active);
      expect(blob.userData.directionalShadow?.contactScale ?? 1).toBe(active ? 0.25 : 1);
      if (!active) continue;
      expect(light.shadow.mapSize.toArray()).toEqual([1920, 1792]);
      expect(light.shadow.autoUpdate).toBe(false);
      light.shadow.needsUpdate = false;
      rig.update();
      expect(light.shadow.needsUpdate).toBe(true);
      light.shadow.updateMatrices(light);
      for (let i = 0; i < 64; i++) for (const y of [0, 15]) {
        const a = i * Math.PI / 32;
        const p = new THREE.Vector3(26.4 * Math.cos(a), y, 26.4 * Math.sin(a));
        p.project(light.shadow.camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))).toBeLessThan(1);
      }
    }
    rig.dispose();
  });
});
