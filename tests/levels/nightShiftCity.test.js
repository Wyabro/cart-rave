import { describe, expect, it, vi } from "vitest";
import {
  createNightShiftCityArchitecture,
  createNightShiftCityPlan,
  createNightShiftPartyDressing,
  NIGHT_SHIFT_CITY_SEED,
  NIGHT_SHIFT_MAST_BUILDING_ID,
  NIGHT_SHIFT_MOON,
  NIGHT_SHIFT_NEON_COLORS,
} from "../../src/levels/nightShiftVisuals.js";
import { readFileSync } from "node:fs";
import * as THREE from "three";

function createTestMaterials(material) {
  return {
    tower: material,
    brace: material,
    skylineCore: material,
    skylineExtended: material,
    mastMetal: material,
    antennaPaint: material,
    roofDressing: material,
    roofWet: material,
  };
}

function touchesFacade(point, building, tolerance = 0.35) {
  if (point.y < building.bottomY || point.y > building.roofY) return false;

  const totalHeight = building.roofY - building.bottomY;
  const setbackY = building.bottomY + totalHeight * building.setbackRatio;
  const scale = building.silhouette !== "slab" && point.y >= setbackY
    ? building.setbackScale
    : 1;
  const halfWidth = building.width * scale * 0.5;
  const halfDepth = building.depth * scale * 0.5;
  const dx = point.x - building.x;
  const dz = point.z - building.z;
  const cos = Math.cos(building.yaw);
  const sin = Math.sin(building.yaw);
  const localX = cos * dx - sin * dz;
  const localZ = sin * dx + cos * dz;

  return (
    Math.abs(Math.abs(localX) - halfWidth) <= tolerance
      && Math.abs(localZ) <= halfDepth + tolerance
  ) || (
    Math.abs(Math.abs(localZ) - halfDepth) <= tolerance
      && Math.abs(localX) <= halfWidth + tolerance
  );
}

describe("Night Shift city architecture", () => {
  it("compiles an identical building plan from the same seed", () => {
    expect(createNightShiftCityPlan()).toEqual(createNightShiftCityPlan(NIGHT_SHIFT_CITY_SEED));
    expect(createNightShiftCityPlan(12)).not.toEqual(createNightShiftCityPlan(13));
  });

  it("allocates all three depth bands and keeps a lean Low silhouette", () => {
    const plan = createNightShiftCityPlan();
    expect(plan.bandCounts).toEqual({ near: 5, mid: 16, far: 28 });
    expect(plan.buildings).toHaveLength(49);
    expect(plan.lowBuildingCount).toBe(15);
    expect(plan.buildings.filter((building) => building.detail === "extended")).toHaveLength(34);
    expect(new Set(plan.buildings.map((building) => building.silhouette)))
      .toEqual(new Set(["slab", "setback", "crown"]));
    const neonBuildings = plan.buildings.filter((building) => building.neonAccent);
    expect(neonBuildings.length).toBeGreaterThanOrEqual(3);
    expect(neonBuildings.length).toBeLessThanOrEqual(14);
    expect(neonBuildings.every((building) => building.neonAccent in NIGHT_SHIFT_NEON_COLORS))
      .toBe(true);
  });

  it("authors 4-6 near landmarks and leaves a moon gap in the skyline", () => {
    const plan = createNightShiftCityPlan();
    const near = plan.buildings.filter((building) => building.band === "near");
    expect(near.length).toBeGreaterThanOrEqual(4);
    expect(near.length).toBeLessThanOrEqual(6);
    expect(near.every((building) => typeof building.landmark === "string")).toBe(true);
    expect(near.some((building) => building.id === NIGHT_SHIFT_MAST_BUILDING_ID)).toBe(true);
    const moonAngle = Math.atan2(NIGHT_SHIFT_MOON.z, NIGHT_SHIFT_MOON.x);
    for (const building of plan.buildings) {
      const angle = Math.atan2(building.z, building.x);
      const delta = Math.abs(
        ((angle - moonAngle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI,
      );
      expect(delta).toBeGreaterThan(0.18);
    }
  });

  it("adds visual-only party lights without gameplay colliders", () => {
    const root = new THREE.Group();
    const dressing = createNightShiftPartyDressing(root);
    expect(root.getObjectByName("night-shift-party-bulbs")).toBeTruthy();
    expect(root.getObjectByName("night-shift-party-cables")).toBeTruthy();
    expect(root.getObjectByName("night-shift-party-strips")).toBeTruthy();
    expect(root.getObjectByName("night-shift-party-tape")).toBeFalsy();
    const geometryDisposals = [dressing.bulbs, dressing.cables, dressing.strips]
      .map((mesh) => vi.spyOn(mesh.geometry, "dispose"));
    const materialDisposals = [dressing.bulbs, dressing.cables, dressing.strips]
      .map((mesh) => vi.spyOn(mesh.material, "dispose"));
    dressing.dispose();
    expect(root.children).toHaveLength(0);
    for (const dispose of [...geometryDisposals, ...materialDisposals]) {
      expect(dispose).toHaveBeenCalledOnce();
    }
  });

  it("keeps city visuals free of Rapier colliders", () => {
    const source = readFileSync(new URL("../../src/levels/nightShiftVisuals.js", import.meta.url), "utf8");
    expect(source).not.toMatch(/from ["'][^"']*rapier/i);
    expect(source).not.toMatch(/new RAPIER|RAPIER\./);
  });

  it("keeps every skyline mass outside the playable tower", () => {
    const plan = createNightShiftCityPlan();
    for (const building of plan.buildings) {
      const radius = Math.hypot(building.x, building.z);
      expect(radius).toBeGreaterThanOrEqual(93.99);
      expect(building.bottomY).toBeLessThan(building.roofY);
      if (building.band === "near") {
        expect(building.roofY).toBeLessThan(48);
      } else {
        expect(building.roofY).toBeLessThanOrEqual(-10);
      }
    }
  });

  it("keeps the core city on Low and enables extended depth on Medium and High", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const architecture = createNightShiftCityArchitecture(
      root,
      createNightShiftCityPlan(),
      [
        { x: 30, y: 4, z: 30, height: 0.6 },
        { x: -30, y: 4, z: 30, height: 0.6 },
        { x: -30, y: 4, z: -30, height: 0.6 },
        { x: 30, y: 4, z: -30, height: 0.6 },
      ],
      createTestMaterials(material),
    );

    architecture.applyQualityTier({ skyExtras: false });
    expect(architecture.extendedSkyline.visible).toBe(false);
    expect(architecture.extendedWindows.visible).toBe(false);
    expect(architecture.extendedNeon.visible).toBe(false);
    expect(architecture.diagnostics.lowTowerCount).toBe(15);
    expect(architecture.diagnostics.lowBuildingCount).toBeGreaterThan(15);
    expect(architecture.diagnostics.lowWindowCount).toBeGreaterThan(0);
    expect(architecture.diagnostics.lowNeonSignCount).toBeGreaterThan(0);
    expect(architecture.diagnostics.lowDrawCalls).toBe(9);
    expect(architecture.diagnostics.deckBraceCount).toBe(12);
    expect(architecture.diagnostics.facadeBandCount).toBe(32);
    expect(architecture.diagnostics.structuralBeamCount).toBe(52);

    architecture.applyQualityTier({ skyExtras: true });
    expect(architecture.extendedSkyline.visible).toBe(true);
    expect(architecture.extendedWindows.visible).toBe(true);
    expect(architecture.extendedNeon.visible).toBe(true);
    expect(architecture.diagnostics.fullTowerCount).toBe(49);
    expect(architecture.diagnostics.fullBuildingCount).toBeGreaterThan(49);
    expect(architecture.diagnostics.fullWindowCount)
      .toBeGreaterThan(architecture.diagnostics.lowWindowCount);
    expect(architecture.diagnostics.fullNeonSignCount)
      .toBeGreaterThan(architecture.diagnostics.lowNeonSignCount);
    expect(architecture.diagnostics.fullDrawCalls).toBe(15);

    architecture.dispose();
    material.dispose();
  });

  it("binds every skyline window and neon sign to a rotated facade face", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const plan = createNightShiftCityPlan();
    const architecture = createNightShiftCityArchitecture(
      root,
      plan,
      [],
      createTestMaterials(material),
    );
    const extendedBuildings = plan.buildings.filter((building) => building.detail === "extended");
    const detachedWindows = [];
    const point = new THREE.Vector3();
    const windowMatrix = new THREE.Matrix4();
    const windowRotation = new THREE.Quaternion();
    const windowScale = new THREE.Vector3();
    for (let index = 0; index < architecture.extendedWindows.count; index += 1) {
      architecture.extendedWindows.getMatrixAt(index, windowMatrix);
      windowMatrix.decompose(point, windowRotation, windowScale);
      if (!extendedBuildings.some((building) => touchesFacade(point, building))) {
        detachedWindows.push(index);
      }
    }

    const detachedNeon = [];
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (let index = 0; index < architecture.extendedNeon.count; index += 1) {
      architecture.extendedNeon.getMatrixAt(index, matrix);
      matrix.decompose(point, rotation, scale);
      if (!extendedBuildings.some((building) => touchesFacade(point, building))) {
        detachedNeon.push(index);
      }
    }

    expect({
      detachedWindowCount: detachedWindows.length,
      detachedNeonCount: detachedNeon.length,
    }).toEqual({ detachedWindowCount: 0, detachedNeonCount: 0 });

    architecture.dispose();
    material.dispose();
  });

  it("attaches the telecom mast to one deterministic city roof without gameplay collision", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const plan = createNightShiftCityPlan();
    const anchor = plan.buildings.find((building) => building.id === NIGHT_SHIFT_MAST_BUILDING_ID);
    const architecture = createNightShiftCityArchitecture(
      root,
      plan,
      [],
      createTestMaterials(material),
    );
    const mast = architecture.telecomMast;
    const bounds = new THREE.Box3().setFromObject(mast.root);

    expect(anchor).toBeDefined();
    expect(mast.root.name).toBe("night-shift-telecom-mast");
    expect(mast.root.position.toArray()).toEqual([anchor.x, anchor.roofY + anchor.crownHeight, anchor.z]);
    expect(bounds.min.y).toBeGreaterThanOrEqual(anchor.roofY + anchor.crownHeight - 0.01);
    expect(mast.root.getObjectByName("night-shift-mast-core")).toBeTruthy();
    expect(mast.root.getObjectByName("night-shift-mast-moving-dish")).toBeTruthy();
    expect(mast.root.getObjectByName("night-shift-mast-beacons")).toBeTruthy();
    expect(architecture.diagnostics.telecomMast).toMatchObject({
      anchorBuildingId: NIGHT_SHIFT_MAST_BUILDING_ID,
      lowDrawCalls: 4,
      fullDrawCalls: 5,
      hasGameplayCollider: false,
    });
    expect(architecture.diagnostics.telecomMast.lowTriangles).toBeLessThanOrEqual(4000);
    expect(architecture.diagnostics.telecomMast.fullTriangles).toBeLessThanOrEqual(12000);

    architecture.applyQualityTier({ skyExtras: false });
    expect(mast.detail.visible).toBe(false);
    architecture.applyQualityTier({ skyExtras: true });
    expect(mast.detail.visible).toBe(true);

    architecture.dispose();
    material.dispose();
  });

  it("keeps solid roof dressing flush in the arena and reserves raised props for an unreachable roof", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const architecture = createNightShiftCityArchitecture(
      root,
      createNightShiftCityPlan(),
      [],
      createTestMaterials(material),
    );
    const dressing = architecture.roofDressing;
    const positions = dressing.solid.geometry.getAttribute("position");

    expect(dressing.solid.name).toBe("night-shift-roof-dressing-solid");
    expect(dressing.wet.name).toBe("night-shift-roof-dressing-wet");
    expect(dressing.diagnostics).toMatchObject({
      fullDrawCalls: 2,
      flushPlayablePartCount: 16,
      unreachableSolidPropCount: 2,
      hasGameplayCollider: false,
    });
    expect(dressing.diagnostics.fullTriangles).toBeLessThan(1000);

    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const y = positions.getY(index);
      const z = positions.getZ(index);
      if (Math.abs(x) <= 36 && Math.abs(z) <= 36) expect(y).toBeLessThanOrEqual(0.05);
    }

    architecture.applyQualityTier({ skyExtras: false });
    expect(dressing.solid.visible).toBe(true);
    expect(dressing.wet.visible).toBe(false);
    architecture.applyQualityTier({ skyExtras: true });
    expect(dressing.solid.visible).toBe(true);
    expect(dressing.wet.visible).toBe(true);

    architecture.dispose();
    material.dispose();
  });

  it("updates subtle mast life deterministically and freezes it for reduced motion", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const architecture = createNightShiftCityArchitecture(
      root,
      createNightShiftCityPlan(),
      [],
      createTestMaterials(material),
      { reducedMotion: false },
    );
    const mast = architecture.telecomMast;
    const firstBeacon = new THREE.Color();
    const secondBeacon = new THREE.Color();

    architecture.update(1000);
    const firstYaw = mast.dishPivot.rotation.y;
    mast.beacons.getColorAt(0, firstBeacon);
    mast.beacons.getColorAt(1, secondBeacon);
    expect(firstYaw).toBeGreaterThan(0.42);
    expect(firstYaw).toBeLessThan(Math.PI * 2 + 0.42);
    expect(firstBeacon.getHex()).not.toBe(secondBeacon.getHex());

    architecture.update(1000);
    expect(mast.dishPivot.rotation.y).toBe(firstYaw);
    architecture.dispose();

    const reducedRoot = new THREE.Group();
    const reduced = createNightShiftCityArchitecture(
      reducedRoot,
      createNightShiftCityPlan(),
      [],
      createTestMaterials(material),
      { reducedMotion: true },
    );
    const reducedYaw = reduced.telecomMast.dishPivot.rotation.y;
    reduced.update(120000);
    expect(reduced.telecomMast.dishPivot.rotation.y).toBe(reducedYaw);
    expect(reduced.diagnostics.telecomMast.reducedMotion).toBe(true);

    reduced.dispose();
    material.dispose();
  });
});
