import { describe, expect, it, vi } from "vitest";
import {
  createNightShiftArenaFinish,
  createNightShiftAtmosphere,
  createNightShiftCityArchitecture,
  createNightShiftCityPlan,
  createNightShiftPartyDressing,
  NIGHT_SHIFT_AVENUE_OFFSETS,
  NIGHT_SHIFT_CITY_SEED,
  NIGHT_SHIFT_MAST_BUILDING_ID,
  NIGHT_SHIFT_MOON,
  NIGHT_SHIFT_NEON_COLORS,
  TOWER_BOTTOM_Y,
} from "../../src/levels/nightShiftVisuals.js";
import { buildNeonSignSpecs, buildWindowBuffers } from "../../src/levels/nightShiftCityPlan.js";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { NIGHT_SHIFT_BLOCKOUT_LAYOUT } from "../../src/levels/rooftop.js";

describe("Night Shift atmosphere", () => {
  it("owns one far-depth mesh and restores the scene fog on disposal", () => {
    const scene = new THREE.Scene();
    const root = new THREE.Group();
    const originalFog = new THREE.FogExp2(0xaabbcc, 0.01);
    scene.fog = originalFog;
    const atmosphere = createNightShiftAtmosphere(scene, root);
    expect(root.children).toHaveLength(1);
    const sky = root.children[0];
    expect(sky.name).toBe("night-shift-sky");
    expect(sky.material.depthWrite).toBe(false);
    expect(sky.material.depthTest).toBe(true);
    expect(sky.material.uniforms.uMoonPosition.value.toArray())
      .toEqual([NIGHT_SHIFT_MOON.x, NIGHT_SHIFT_MOON.y, NIGHT_SHIFT_MOON.z]);
    expect(sky.material.uniforms.uMoonRadius.value).toBe(NIGHT_SHIFT_MOON.radius);
    const pixels = sky.material.uniforms.uDistrict.value.image.data;
    expect(new Set(pixels.filter((_, i) => i % 4 === 3))).toEqual(new Set([0, 255]));
    sky.geometry.computeBoundingSphere();
    expect(sky.geometry.boundingSphere.radius).toBeCloseTo(1);
    for (const name of ["position", "normal"]) {
      const attribute = sky.geometry.getAttribute(name);
      expect(attribute.array.every(Number.isFinite)).toBe(true);
      if (name === "normal") {
        for (let i = 0; i < attribute.count; i++) {
          expect(Math.hypot(attribute.getX(i), attribute.getY(i), attribute.getZ(i))).toBeCloseTo(1);
        }
      }
    }
    expect(scene.fog.density).toBe(0.00115);
    const orchestrationSrc = readFileSync("src/orchestration/levelOrchestration.js", "utf8");
    expect(orchestrationSrc).toMatch(/else if \(resolved === "rooftop"\)/);
    expect(orchestrationSrc).toContain("CONFIG.postFx.fog.rooftop");
    const disposals = [
      sky.geometry, sky.material, sky.material.uniforms.uStars.value, sky.material.uniforms.uMoonMap.value,
    ].map((asset) => vi.spyOn(asset, "dispose"));
    atmosphere.dispose();
    expect(scene.fog).toBe(originalFog);
    expect(root.children).toHaveLength(0);
    for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce();
  });

  it("makes deterministic lunar terrain and keeps the brightest stars on Low", () => {
    const firstRoot = new THREE.Group();
    const secondRoot = new THREE.Group();
    const first = createNightShiftAtmosphere(new THREE.Scene(), firstRoot);
    const second = createNightShiftAtmosphere(new THREE.Scene(), secondRoot);
    const uniforms = firstRoot.children[0].material.uniforms;
    const pair = secondRoot.children[0].material.uniforms;
    const moon = uniforms.uMoonMap.value.image.data;
    const stars = uniforms.uStars.value.image.data;
    expect(moon).toEqual(pair.uMoonMap.value.image.data);
    expect(stars).toEqual(pair.uStars.value.image.data);
    expect(new Set(moon).size).toBeGreaterThan(100);
    const horizonAndAbove = stars.filter((value, index) => (
      index >= stars.length / 2 && index % 4 === 2 && value > 0
    ));
    const highThreshold = uniforms.uStarThreshold.value;
    first.applyQualityTier({ skyExtras: false });
    const lowThreshold = uniforms.uStarThreshold.value;
    const countVisible = (threshold) => horizonAndAbove.filter((value) => value / 255 >= threshold).length;
    expect(countVisible(lowThreshold)).toBeGreaterThan(100);
    expect(countVisible(lowThreshold)).toBeLessThan(countVisible(highThreshold));
    first.applyQualityTier({ skyExtras: true });
    expect(uniforms.uStarThreshold.value).toBe(highThreshold);
    first.dispose();
    second.dispose();
  });

  it("animates drifting night clouds deterministically, deepens Low zenith, and respects reduced motion", () => {
    const root = new THREE.Group();
    const atmosphere = createNightShiftAtmosphere(new THREE.Scene(), root, { reducedMotion: false });
    const uniforms = root.children[0].material.uniforms;
    expect(uniforms.uCityGlow.value.isColor).toBe(true);
    expect(uniforms.uCloudStrength.value).toBe(1);
    expect(uniforms.uTime.value).toBe(0);

    atmosphere.update(4500);
    expect(uniforms.uTime.value).toBeCloseTo(4.5, 6);
    atmosphere.update(4500);
    expect(uniforms.uTime.value).toBeCloseTo(4.5, 6);

    const highZenithLum = uniforms.uZenith.value.r + uniforms.uZenith.value.g + uniforms.uZenith.value.b;
    atmosphere.applyQualityTier({ skyExtras: false });
    const lowZenithLum = uniforms.uZenith.value.r + uniforms.uZenith.value.g + uniforms.uZenith.value.b;
    expect(lowZenithLum).toBeLessThan(highZenithLum);
    expect(uniforms.uCloudStrength.value).toBeLessThan(1);
    expect(uniforms.uCloudStrength.value).toBeGreaterThan(0);

    atmosphere.applyQualityTier({ skyExtras: true });
    expect(uniforms.uCloudStrength.value).toBe(1);
    atmosphere.dispose();

    const reducedRoot = new THREE.Group();
    const reduced = createNightShiftAtmosphere(new THREE.Scene(), reducedRoot, { reducedMotion: true });
    reduced.update(60000);
    expect(reducedRoot.children[0].material.uniforms.uTime.value).toBe(0);
    reduced.dispose();
  });
});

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
  it("keeps the outer banks below the stage lights and inside the existing corner trim", () => {
    const root = new THREE.Group();
    const equipment = { vent: vi.fn(), panel: vi.fn() };
    const finish = createNightShiftArenaFinish(root, NIGHT_SHIFT_BLOCKOUT_LAYOUT, 3.4, 2.8, [], {}, equipment);
    try {
      expect(equipment.vent).toHaveBeenCalledTimes(6);
      expect(equipment.panel).toHaveBeenCalledTimes(4);
      for (const [x, y, z, w, h, d, yaw] of [...equipment.vent.mock.calls, ...equipment.panel.mock.calls]) {
        expect(Math.abs(x) - w / 2).toBeGreaterThan(26.5);
        expect(Math.abs(x) + w / 2).toBeLessThan(26.64);
        expect(y + h / 2).toBeLessThan(2.8 * 0.78 - 0.025);
        expect(Math.abs(z) + d / 2).toBeLessThan(4.6);
        expect(Math.cos(yaw)).toBe(Math.sign(x));
      }
    } finally { finish.dispose(); }
  });

  it("routes insulated runs on the nearby roofs and retains metal trim if an elbow is unavailable", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const plan = createNightShiftCityPlan();
    const equipment = { riser: vi.fn(), duct: vi.fn(), elbow: vi.fn() };
    const city = createNightShiftCityArchitecture(root, plan, [], createTestMaterials(material), {}, equipment);
    try {
      expect(equipment.riser).toHaveBeenCalledTimes(5);
      expect(equipment.elbow).toHaveBeenCalledTimes(4);
      const runs = equipment.duct.mock.calls;
      expect(runs.length).toBeGreaterThan(5);
      for (const [x, y, z, w, h, d, yaw, tint, frame] of [...runs, ...equipment.riser.mock.calls]) {
        const point = new THREE.Vector3(x, y, z).applyMatrix4(frame);
        expect(Math.hypot(point.x, point.z)).toBeGreaterThan(48);
        expect(point.y + h / 2).toBeLessThan(0);
        expect(w).toBeGreaterThan(0);
        expect(w).toBeLessThanOrEqual(1.9);
      }
      // Each elbow has a straight section meeting the incoming flange.
      for (const [x, , z, , , , yaw, , frame] of equipment.elbow.mock.calls) {
        const ends = [[-0.775, 0.275], [0.275, -0.775]].map(([dx, dz]) =>
          new THREE.Vector3(dx, 0, dz).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
            .add(new THREE.Vector3(x, 0, z)));
        const fits = runs.some(([u, , v, w, , , angle, , roof]) => roof === frame && angle === 0
          && ends.some(end => Math.abs(end.z - v) < 0.001 && Math.abs(Math.abs(end.x - u) - w / 2) < 0.001));
        expect(fits).toBe(true);
      }
    } finally { city.dispose(); }
    const fallback = { duct: vi.fn() };
    const partial = createNightShiftCityArchitecture(root, plan, [], createTestMaterials(material), {}, fallback);
    try {
      expect(fallback.duct.mock.calls.length).toBeGreaterThan(0);
      expect(fallback.duct.mock.calls.every(([, , z]) => z === 0)).toBe(true);
    } finally { partial.dispose(); material.dispose(); }
  });

  it("compiles an identical building plan from the same seed", () => {
    expect(createNightShiftCityPlan()).toEqual(createNightShiftCityPlan(NIGHT_SHIFT_CITY_SEED));
    expect(createNightShiftCityPlan(12)).not.toEqual(createNightShiftCityPlan(13));
  });

  it("keeps the default window and neon counts in each skyline detail group", () => {
    const plan = createNightShiftCityPlan();
    const windows = buildWindowBuffers(plan);
    const signs = buildNeonSignSpecs(plan);
    // Only transoms are instanced. The main tower now uses the shared facade shader.
    expect(windows.core).toHaveLength(184);
    for (const pane of windows.core) {
      expect(Math.max(Math.abs(pane.x), Math.abs(pane.z))).toBeGreaterThan(36.5);
    }
    expect(windows.extended).toHaveLength(576);
    expect(signs.core).toHaveLength(24);
    expect(signs.extended).toHaveLength(16);
  });

  it("allocates a dense orthogonal city-block grid across all three depth bands and keeps a lean Low silhouette", () => {
    const plan = createNightShiftCityPlan();
    expect(plan.bandCounts.near).toBe(5);
    expect(plan.bandCounts.mid).toBeGreaterThanOrEqual(55);
    expect(plan.bandCounts.far).toBeGreaterThanOrEqual(85);
    expect(plan.buildings.length).toBeGreaterThanOrEqual(150);
    expect(plan.lowBuildingCount).toBeGreaterThanOrEqual(30);
    expect(plan.lowBuildingCount).toBeLessThanOrEqual(45);
    expect(plan.buildings.filter((building) => building.detail === "extended").length)
      .toBe(plan.buildings.length - plan.lowBuildingCount);
    expect(new Set(plan.buildings.map((building) => building.silhouette)))
      .toEqual(new Set(["slab", "setback", "crown"]));
    const neonBuildings = plan.buildings.filter((building) => building.neonAccent);
    expect(neonBuildings.length).toBeGreaterThanOrEqual(6);
    expect(neonBuildings.length).toBeLessThanOrEqual(32);
    expect(neonBuildings.every((building) => building.neonAccent in NIGHT_SHIFT_NEON_COLORS))
      .toBe(true);

    // Every building aligns orthogonally (0 / +-90 / 180 deg) to the X/Z street grid and clears all avenues.
    const halfPi = Math.PI / 2;
    for (const building of plan.buildings) {
      const steps = Math.round(building.yaw / halfPi);
      expect(Math.abs(building.yaw - steps * halfPi)).toBeLessThan(0.002);
      const rotated90 = Math.abs(Math.sin(building.yaw)) > 0.5;
      const halfWorldX = (rotated90 ? building.depth : building.width) * 0.5;
      const halfWorldZ = (rotated90 ? building.width : building.depth) * 0.5;

      for (const avenue of NIGHT_SHIFT_AVENUE_OFFSETS) {
        if (avenue === 0) {
          if (Math.abs(building.z) >= 48) {
            expect(Math.abs(building.x) - halfWorldX).toBeGreaterThanOrEqual(4.8);
          }
          if (Math.abs(building.x) >= 48) {
            expect(Math.abs(building.z) - halfWorldZ).toBeGreaterThanOrEqual(4.8);
          }
        } else {
          expect(Math.abs(building.x - avenue) - halfWorldX).toBeGreaterThanOrEqual(4.8);
          expect(Math.abs(building.z - avenue) - halfWorldZ).toBeGreaterThanOrEqual(4.8);
        }
      }
    }
  });

  it("authors 5 near hero landmarks and keeps a low-rise boulevard moon vista clear in the skyline", () => {
    const plan = createNightShiftCityPlan();
    const near = plan.buildings.filter((building) => building.band === "near");
    expect(near).toHaveLength(5);
    expect(near.every((building) => typeof building.landmark === "string")).toBe(true);
    expect(near.some((building) => building.id === NIGHT_SHIFT_MAST_BUILDING_ID)).toBe(true);
    const moonAngle = Math.atan2(NIGHT_SHIFT_MOON.z, NIGHT_SHIFT_MOON.x);
    let corridorBlocks = 0;
    for (const building of plan.buildings) {
      const angle = Math.atan2(building.z, building.x);
      const delta = Math.abs(
        ((angle - moonAngle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI,
      );
      if (building.band === "near") {
        expect(delta).toBeGreaterThan(0.30);
      } else if (delta < 0.25) {
        // Moon vista corridor blocks stay strictly below the roof horizon while grounding downward views.
        corridorBlocks += 1;
        expect(building.roofY).toBeLessThanOrEqual(-20);
      }
    }
    expect(corridorBlocks).toBeGreaterThan(0);
  });

  it("runs tiered festoons along all four exterior edges, clear of the playable roof", () => {
    const root = new THREE.Group();
    const dressing = createNightShiftPartyDressing(root, NIGHT_SHIFT_BLOCKOUT_LAYOUT);
    expect(root.getObjectByName("night-shift-party-bulbs")).toBeTruthy();
    expect(root.getObjectByName("night-shift-party-cables")).toBeTruthy();
    expect(root.getObjectByName("night-shift-party-tape")).toBeFalsy();
    const { width, depth } = NIGHT_SHIFT_BLOCKOUT_LAYOUT.mainRoofs[0];
    const beyondRoof = (x, z) => Math.abs(x) > width / 2 || Math.abs(z) > depth / 2;
    const matrix = new THREE.Matrix4();
    const bulb = new THREE.Vector3();
    const corners = new Set();
    const edges = new Set();
    const full = dressing.bulbs.count;
    expect(dressing.bulbs.isInstancedMesh).toBe(true);
    for (let i = 0; i < full; i++) {
      dressing.bulbs.getMatrixAt(i, matrix);
      bulb.setFromMatrixPosition(matrix);
      expect(beyondRoof(bulb.x, bulb.z)).toBe(true);
      expect(bulb.y).toBeGreaterThan(3);
      if (Math.abs(bulb.x) > width / 2 && Math.abs(bulb.z) > depth / 2) {
        corners.add(`${Math.sign(bulb.x)},${Math.sign(bulb.z)}`);
      } else {
        edges.add(Math.abs(bulb.x) > width / 2 ? `x:${Math.sign(bulb.x)}` : `z:${Math.sign(bulb.z)}`);
      }
    }
    expect(corners.size).toBe(4);
    expect(edges.size).toBe(4);
    const cableVertices = dressing.cables.geometry.getAttribute("position");
    const cableNormals = dressing.cables.geometry.getAttribute("normal");
    const cableColors = dressing.cables.geometry.getAttribute("color");
    expect(dressing.cables.material.isMeshStandardMaterial).toBe(true);
    expect(dressing.cables.material.vertexColors).toBe(true);
    expect(cableNormals.array.every(Number.isFinite)).toBe(true);
    expect(cableColors.array.every(Number.isFinite)).toBe(true);
    const bracedCorners = new Set();
    for (let i = 0; i < cableVertices.count; i++) {
      const x = cableVertices.getX(i), z = cableVertices.getZ(i);
      expect(beyondRoof(x, z)).toBe(true);
      if (Math.abs(Math.min(Math.abs(x), Math.abs(z)) - 35.59) < 0.1
        && Math.abs(cableVertices.getY(i) - 5.29) < 0.10) {
        bracedCorners.add(Math.sign(x) + "," + Math.sign(z));
      }
    }
    expect(bracedCorners.size).toBe(4);
    dressing.applyQualityTier({ skyExtras: false });
    expect(dressing.bulbs.count).toBeLessThan(full);
    expect(dressing.bulbs.count).toBeGreaterThan(20);
    dressing.applyQualityTier({ skyExtras: true });
    expect(dressing.bulbs.count).toBe(full);
    const repeat = createNightShiftPartyDressing(new THREE.Group(), NIGHT_SHIFT_BLOCKOUT_LAYOUT);
    expect(repeat.bulbs.instanceMatrix.array).toEqual(dressing.bulbs.instanceMatrix.array);
    expect(repeat.bulbs.instanceColor.array).toEqual(dressing.bulbs.instanceColor.array);
    repeat.dispose();
    const geometryDisposals = [dressing.bulbs, dressing.cables]
      .map((mesh) => vi.spyOn(mesh.geometry, "dispose"));
    const materialDisposals = [dressing.bulbs, dressing.cables]
      .map((mesh) => vi.spyOn(mesh.material, "dispose"));
    dressing.dispose();
    expect(root.children).toHaveLength(0);
    for (const dispose of [...geometryDisposals, ...materialDisposals]) {
      expect(dispose).toHaveBeenCalledOnce();
    }
  });

  it.each(["nightShiftVisuals.js", "nightShiftCityPlan.js"])("keeps %s free of Rapier colliders", (file) => {
    const source = readFileSync(new URL(`../../src/levels/${file}`, import.meta.url), "utf8");
    expect(source).not.toMatch(/from ["'][^"']*rapier/i);
    expect(source).not.toMatch(/new RAPIER|RAPIER\./);
  });

  it("keeps every skyline mass outside the playable tower and clears inner roof sightlines", () => {
    const plan = createNightShiftCityPlan();
    const risingMidrises = plan.buildings.filter((building) => building.band === "mid" && building.roofY > -5);
    expect(risingMidrises.length).toBeGreaterThanOrEqual(18);
    for (const building of plan.buildings) {
      const rotated90 = Math.abs(Math.sin(building.yaw)) > 0.5;
      const halfWorldX = (rotated90 ? building.depth : building.width) * 0.5;
      const halfWorldZ = (rotated90 ? building.width : building.depth) * 0.5;
      const outerBoxClear = Math.max(
        Math.abs(building.x) - halfWorldX,
        Math.abs(building.z) - halfWorldZ,
      );
      expect(outerBoxClear).toBeGreaterThanOrEqual(55);
      expect(building.bottomY).toBeLessThan(building.roofY);
      if (building.band === "near") {
        expect(building.roofY).toBeLessThan(48);
      } else if (Math.max(Math.abs(building.blockX), Math.abs(building.blockZ)) <= 80) {
        // Immediate inner-canyon blocks across the +-51m street stay below the y=0 deck horizon.
        expect(building.roofY).toBeLessThanOrEqual(-7);
      } else {
        expect(building.roofY).toBeLessThan(34);
      }
    }
  });

  it("fits whole bays to each setback and keeps a shared style on the landmark tiers", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const plan = createNightShiftCityPlan();
    const city = createNightShiftCityArchitecture(root, plan, [], createTestMaterials(material));
    const styles = new Set();
    const step = plan.buildings.find(b => b.landmark === "step-tower");
    const twins = plan.buildings.find(b => b.landmark === "twin-slab");
    const stepRows = [];
    const twinRows = [];
    for (const name of ["skyline-core", "skyline-extended", "tower-shell"]) {
      const mesh = root.getObjectByName("night-shift-" + name);
      const { aNsLayout: layout, aNsOrigin: origin, aNsScale: scale } = mesh.geometry.attributes;
      expect(layout.count).toBe(mesh.instanceMatrix.count);
      const tint = mesh.geometry.getAttribute("aNsWallTint");
      expect(tint.count).toBe(layout.count);
      expect(tint.array.every(value => Number.isFinite(value) && value > 0)).toBe(true);
      for (let i = 0; i < layout.count; i++) {
        const style = layout.getW(i);
        if (name === "tower-shell") {
          expect(style).toBe(0);
          expect(layout.getZ(i)).toBeCloseTo(3.6);
          expect(layout.getX(i) * 3.2).toBeCloseTo(scale.getX(i));
          expect(layout.getY(i) * 3.2).toBeCloseTo(scale.getZ(i));
          continue;
        }
        styles.add(style);
        expect(Number.isInteger(layout.getX(i))).toBe(true);
        expect(Number.isInteger(layout.getY(i))).toBe(true);
        const floors = (scale.getY(i) - 1.7) / layout.getZ(i);
        expect(floors).toBeCloseTo(Math.round(floors), 4);
        const distance = b => Math.hypot(origin.getX(i) - b.x, origin.getY(i) - b.z);
        if (distance(step) < 0.01) stepRows.push(style);
        if (distance(twins) < 15) twinRows.push(style);
      }
    }
    expect(styles).toEqual(new Set([0, 1, 2, 3, 4, 5]));
    expect(stepRows).toEqual([4, 4, 4]);
    expect(twinRows).toEqual([2, 2]);
    city.dispose();
    material.dispose();
  });

  it("keeps the core city on Low and enables extended depth on Medium and High with reduced draw calls", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const plan = createNightShiftCityPlan();
    const architecture = createNightShiftCityArchitecture(
      root,
      plan,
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
    expect(architecture.skylineWindows.count).toBe(architecture.diagnostics.lowWindowCount);
    const pane = architecture.skylineWindows.geometry;
    const indices = pane.index.array.slice(0, pane.drawRange.count);
    expect(indices).toHaveLength(30);
    expect([...indices].every(i => pane.attributes.normal.getZ(i) !== -1)).toBe(true);
    expect(architecture.skylineNeon.count).toBe(architecture.diagnostics.lowNeonSignCount);
    expect(architecture.diagnostics.lowTowerCount).toBe(plan.lowBuildingCount);
    const tankRoof = plan.buildings.find((b) => b.landmark === "wide-midrise");
    const skylineTrim = root.getObjectByName("night-shift-skyline-trim");
    const matrix = new THREE.Matrix4();
    const legs = [];
    for (let i = 0; i < skylineTrim.count; i++) {
      skylineTrim.getMatrixAt(i, matrix);
      const p = new THREE.Vector3().setFromMatrixPosition(matrix);
      if (Math.abs(p.y - tankRoof.roofY - 5.2) < 0.001 && Math.hypot(p.x - tankRoof.x, p.z - tankRoof.z) < 6) legs.push(p);
    }
    expect(legs).toHaveLength(4);
    const cisterns = root.getObjectByName("night-shift-rooftop-cisterns");
    const lowCisterns = cisterns.count;
    expect(cisterns.geometry.type).toBe("LatheGeometry");
    expect(lowCisterns).toBe(2);
    for (const leg of legs) expect(Math.max(Math.abs(leg.x), Math.abs(leg.z))).toBeGreaterThan(36);
    expect(architecture.diagnostics.lowBuildingCount).toBeGreaterThan(plan.lowBuildingCount);
    expect(architecture.diagnostics.lowWindowCount).toBeGreaterThan(0);
    expect(architecture.diagnostics.lowNeonSignCount).toBeGreaterThan(0);
    expect(architecture.diagnostics.lowDrawCalls).toBe(13);
    expect(architecture.streets.visible).toBe(true);
    const streetBounds = new THREE.Box3().setFromObject(architecture.streets);
    expect(streetBounds.max.y).toBeLessThan(-85);
    expect(architecture.diagnostics.deckBraceCount).toBe(12);
    expect(architecture.diagnostics.facadeBandCount).toBe(32);
    expect(architecture.diagnostics.structuralBeamCount).toBe(100);
    expect(architecture.diagnostics.rimBraceCount).toBe(24);
    const structure = root.getObjectByName("night-shift-tower-structure");
    const instanceMatrix = new THREE.Matrix4();
    const unitBounds = new THREE.Box3(
      new THREE.Vector3(-0.5, -0.5, -0.5),
      new THREE.Vector3(0.5, 0.5, 0.5),
    );
    for (let index = 0; index < architecture.diagnostics.deckBraceCount; index++) {
      structure.getMatrixAt(index, instanceMatrix);
      expect(unitBounds.clone().applyMatrix4(instanceMatrix).max.y).toBeLessThan(0);
    }
    for (let index = 52; index < structure.count; index++) {
      structure.getMatrixAt(index, instanceMatrix);
      expect(unitBounds.clone().applyMatrix4(instanceMatrix).max.y).toBeLessThan(-0.45);
    }

    architecture.applyQualityTier({ skyExtras: true });
    expect(architecture.extendedSkyline.visible).toBe(true);
    expect(cisterns.count).toBeGreaterThan(lowCisterns);
    expect(cisterns.count).toBe(cisterns.instanceMatrix.count);
    expect(architecture.skylineWindows.count).toBe(architecture.diagnostics.fullWindowCount);
    expect(architecture.skylineNeon.count).toBe(architecture.diagnostics.fullNeonSignCount);
    expect(architecture.diagnostics.fullTowerCount).toBe(plan.buildings.length);
    expect(architecture.diagnostics.fullBuildingCount).toBeGreaterThan(plan.buildings.length);
    expect(architecture.diagnostics.fullWindowCount)
      .toBeGreaterThan(architecture.diagnostics.lowWindowCount);
    expect(architecture.diagnostics.fullNeonSignCount)
      .toBeGreaterThan(architecture.diagnostics.lowNeonSignCount);
    // The cylindrical cisterns occupy one shared batch on both tiers.
    expect(architecture.diagnostics.fullDrawCalls).toBe(16);

    architecture.dispose();
    expect(root.getObjectByName("night-shift-street-grid")).toBeUndefined();
    material.dispose();
  });

  it("leaves the inner roofs open and supports every cistern on its own platform", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const plan = createNightShiftCityPlan();
    const city = createNightShiftCityArchitecture(root, plan, [], createTestMaterials(material));
    const unit = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));
    const matrix = new THREE.Matrix4();
    const parts = Array.from({ length: city.skylineTrim.count }, (_, i) => {
      city.skylineTrim.getMatrixAt(i, matrix);
      return unit.clone().applyMatrix4(matrix);
    });
    const inner = plan.buildings.filter(b => Math.max(Math.abs(b.blockX), Math.abs(b.blockZ)) < 80);
    for (const b of inner) {
      const scale = b.silhouette === "slab" ? 1 : b.setbackScale;
      const rotated = Math.abs(Math.sin(b.yaw)) > 0.5;
      const w = (rotated ? b.depth : b.width) * scale;
      const d = (rotated ? b.width : b.depth) * scale;
      const rim = parts.filter(({ min, max }) =>
        Math.abs(min.y - b.roofY) < 0.01 && Math.abs(max.y - b.roofY - 0.64) < 0.01 &&
        Math.min(max.x - min.x, max.z - min.z) < 0.6 &&
        min.x > b.x - w / 2 - 0.3 && max.x < b.x + w / 2 + 0.3 &&
        min.z > b.z - d / 2 - 0.3 && max.z < b.z + d / 2 + 0.3);
      expect(rim, b.id).toHaveLength(4);
      const centre = new THREE.Vector3(b.x, b.roofY + 0.32, b.z);
      expect(rim.some(box => box.containsPoint(centre))).toBe(false);
      const cover = parts.find(box => {
        if (!box.containsPoint(centre)) return false;
        const size = box.getSize(new THREE.Vector3());
        return size.x >= w * 0.95 && size.z >= d * 0.95;
      });
      expect(cover, b.id).toBeUndefined();
    }

    const tanks = root.getObjectByName("night-shift-rooftop-cisterns");
    tanks.geometry.computeBoundingBox();
    for (let i = 0; i < tanks.count; i++) {
      tanks.getMatrixAt(i, matrix);
      const foot = new THREE.Vector3(0, tanks.geometry.boundingBox.min.y, 0).applyMatrix4(matrix);
      const supported = parts.some(box => box.containsPoint(foot.clone().setY(foot.y - 0.02)) &&
        Math.abs(box.max.y - foot.y) < 0.12);
      expect(supported).toBe(true);
    }
    city.dispose();
    material.dispose();
  });

  it("omits only wholly buried boxes in the skyline reflection and retains full culling bounds", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const city = createNightShiftCityArchitecture(root, createNightShiftCityPlan(), [], createTestMaterials(material));
    try {
      city.applyQualityTier({ skyExtras: true });
      let skipped = 0;
      const matrix = new THREE.Matrix4();
      for (const name of ["skyline-core", "skyline-extended", "skyline-trim", "neon"]) {
        const mesh = root.getObjectByName("night-shift-" + name);
        const limit = mesh.userData.mirrorCount;
        expect(mesh.boundingSphere).toBeTruthy();
        mesh.geometry.computeBoundingBox();
        for (let i = limit; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          expect(mesh.geometry.boundingBox.clone().applyMatrix4(matrix).max.y).toBeLessThan(0);
          skipped++;
        }
      }
      expect(skipped).toBeGreaterThan(0);
    } finally {
      city.dispose();
      material.dispose();
    }
  });

  it("mounts transoms and cove lights on facades and seats the new panes on their roof structures", () => {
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
    const transoms = buildWindowBuffers(plan);
    const detachedWindows = [];
    const trim = architecture.skylineTrim;
    architecture.applyQualityTier({ skyExtras: false });
    const lowTrimCount = trim.count;
    architecture.applyQualityTier({ skyExtras: true });
    const inverseBoxes = Array.from({ length: trim.count }, (_, i) => {
      const box = new THREE.Matrix4();
      trim.getMatrixAt(i, box);
      return box.invert();
    });
    const back = new THREE.Vector3();
    const local = new THREE.Vector3();
    let skylightPanes = 0;
    const point = new THREE.Vector3();
    const windowMatrix = new THREE.Matrix4();
    const windowRotation = new THREE.Quaternion();
    const windowScale = new THREE.Vector3();
    for (let index = 0; index < architecture.diagnostics.fullWindowCount; index++) {
      architecture.skylineWindows.getMatrixAt(index, windowMatrix);
      windowMatrix.decompose(point, windowRotation, windowScale);
      const low = index < architecture.diagnostics.lowWindowCount;
      const localIndex = low ? index : index - architecture.diagnostics.lowWindowCount;
      if (localIndex < (low ? transoms.core : transoms.extended).length) {
        if (!low && !extendedBuildings.some(b => touchesFacade(point, b) && Math.abs(b.roofY - point.y - 0.95) < 0.01)) {
          detachedWindows.push(index);
        }
        continue;
      }

      // Check the back centre in the actual host's local coordinates, including
      // tilted glass. A Low pane must be supported by a Low structure.
      back.set(0, 0, -0.5).applyMatrix4(windowMatrix);
      if (point.y - back.y > 0.02) skylightPanes++;
      if (!inverseBoxes.some((box, i) => {
        if (low && i >= lowTrimCount) return false;
        local.copy(back).applyMatrix4(box);
        return Math.max(Math.abs(local.x), Math.abs(local.y), Math.abs(local.z)) <= 0.501;
      })) detachedWindows.push(index);
    }
    expect(skylightPanes).toBeGreaterThan(8);

    const detachedNeon = [];
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (
      let index = architecture.diagnostics.lowNeonSignCount;
      index < architecture.diagnostics.fullNeonSignCount;
      index += 1
    ) {
      architecture.skylineNeon.getMatrixAt(index, matrix);
      matrix.decompose(point, rotation, scale);
      // Verify crown cove trim sits cleanly at the upper parapet (never mid-wall random bricks).
      const matching = extendedBuildings.find((building) => touchesFacade(point, building));
      if (!matching || point.y < matching.roofY - 0.8) {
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

  it("keeps solid roof dressing flush in the arena with zero loose clutter on distant roofs", () => {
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
      flushPlayablePartCount: 12,
      unreachableSolidPropCount: 0,
      hasGameplayCollider: false,
    });
    expect(dressing.diagnostics.fullTriangles).toBeLessThan(1000);

    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const y = positions.getY(index);
      const z = positions.getZ(index);
      if (Math.abs(x) <= 36 && Math.abs(z) <= 36) expect(y).toBeLessThanOrEqual(0.05);
    }

    const wetPositions = dressing.wet.geometry.getAttribute("position");
    const wetNormals = dressing.wet.geometry.getAttribute("normal");
    const wetUvs = dressing.wet.geometry.getAttribute("uv");
    expect(wetPositions.array.every(Number.isFinite)).toBe(true);
    expect(wetNormals.array.every(Number.isFinite)).toBe(true);
    expect(wetUvs.array.every(Number.isFinite)).toBe(true);
    for (let index = 0; index < wetPositions.count; index += 1) {
      expect(wetPositions.getY(index)).toBeGreaterThan(0);
      expect(wetPositions.getY(index)).toBeLessThanOrEqual(0.05);
      expect(wetNormals.getY(index)).toBeCloseTo(1, 5);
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
    const signs = architecture.skylineNeon.material.color;
    const initial = signs.clone();
    architecture.update(1000, { low: 1, env: 1 });
    expect(signs.r).toBeGreaterThan(initial.r);
    expect(signs.r).toBeLessThan(initial.r * 1.2);
    architecture.update(1000);
    expect(signs.equals(initial)).toBe(true);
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

  it("shares metal surface maps between rooftop equipment and the mast", () => {
    const root = new THREE.Group();
    const normalMap = new THREE.Texture();
    const roughnessMap = new THREE.Texture();
    const hardwareMetal = new THREE.MeshStandardMaterial({ normalMap, roughnessMap });
    const finish = createNightShiftArenaFinish(root, NIGHT_SHIFT_BLOCKOUT_LAYOUT, 3.4, 2.8, [], { hardwareMetal });
    for (const key of ["stage-hardware", "ac-rotors"]) {
      const mesh = root.getObjectByName("night-shift-" + key);
      expect(mesh.geometry.hasAttribute("uv")).toBe(true);
      expect(mesh.material.normalMap).toBe(normalMap);
      expect(mesh.material.roughnessMap).toBe(roughnessMap);
    }
    finish.dispose();
    hardwareMetal.dispose();
    normalMap.dispose();
    roughnessMap.dispose();
  });

  it("animates stage EQ bars, AC turbine rotors, and tiered updraft shimmer deterministically", () => {
    const root = new THREE.Group();
    const finish = createNightShiftArenaFinish(
      root,
      NIGHT_SHIFT_BLOCKOUT_LAYOUT,
      3.4,
      2.8,
      [],
      { reducedMotion: false },
    );
    expect(finish.eqBars.name).toBe("night-shift-stage-eq");
    expect(finish.eqBars.count).toBe(36);
    expect(finish.rotors.name).toBe("night-shift-ac-rotors");
    expect(finish.rotors.count).toBe(NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers.length);
    expect(finish.updraft.name).toBe("night-shift-ac-updraft");
    expect(finish.updraft.count).toBe(NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers.length);
    expect(finish.stageTiles.name).toBe("night-shift-stage-floor-tiles");
    expect(finish.stageTiles.count).toBe(16);
    expect(finish.stageTiles.material.isShaderMaterial).toBe(true);
    expect(finish.clubWashes.name).toBe("night-shift-club-washes");
    expect(finish.partyMotes.name).toBe("night-shift-party-motes");
    expect(finish.partyMotes.count).toBe(44);

    const rotorNormals = finish.rotors.geometry.getAttribute("normal");
    expect(rotorNormals.array.every(Number.isFinite)).toBe(true);
    const updraftNormals = finish.updraft.geometry.getAttribute("normal");
    expect(updraftNormals.array.every(Number.isFinite)).toBe(true);

    const m0 = new THREE.Matrix4();
    const m1 = new THREE.Matrix4();
    finish.rotors.getMatrixAt(0, m0);
    finish.update(1200);
    finish.rotors.getMatrixAt(0, m1);
    expect(m1.elements).not.toEqual(m0.elements);
    expect(finish.updraft.material.uniforms.uTime.value).toBeCloseTo(1.2, 6);

    const eqSnapshot = Float32Array.from(finish.eqBars.instanceMatrix.array);
    finish.update(1200);
    expect(finish.eqBars.instanceMatrix.array).toEqual(eqSnapshot);
    const bands = new Float32Array(16);
    bands[0] = bands[1] = 1;
    finish.update(1200, { bands, meters: new Float32Array(6) });
    finish.eqBars.getMatrixAt(8, m0);
    finish.eqBars.getMatrixAt(0, m1);
    expect(m0.elements[5]).toBeGreaterThan(m1.elements[5]);
    finish.update(1200);
    expect(finish.eqBars.instanceMatrix.array).toEqual(eqSnapshot);

    finish.applyQualityTier({ skyExtras: false });
    expect(finish.updraft.visible).toBe(false);
    expect(finish.clubWashes.visible).toBe(false);
    expect(finish.partyMotes.visible).toBe(false);
    expect(finish.rotors.visible).toBe(true);
    expect(finish.eqBars.visible).toBe(true);
    expect(finish.stageTiles.visible).toBe(true);
    finish.applyQualityTier({ skyExtras: true });
    expect(finish.updraft.visible).toBe(true);
    expect(finish.clubWashes.visible).toBe(true);
    expect(finish.partyMotes.visible).toBe(true);
    finish.dispose();
    expect(root.children).toHaveLength(0);

    const reducedRoot = new THREE.Group();
    const reducedFinish = createNightShiftArenaFinish(
      reducedRoot,
      NIGHT_SHIFT_BLOCKOUT_LAYOUT,
      3.4,
      2.8,
      [],
      { reducedMotion: true },
    );
    const frozenRotors = Float32Array.from(reducedFinish.rotors.instanceMatrix.array);
    reducedFinish.update(45000);
    expect(reducedFinish.rotors.instanceMatrix.array).toEqual(frozenRotors);
    expect(reducedFinish.updraft.material.uniforms.uTime.value).toBe(0);
    reducedFinish.dispose();
  });

  it("adds tiered skyline strobes, sweeping searchlights, and street traffic strictly outside the arena", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const architecture = createNightShiftCityArchitecture(
      root,
      createNightShiftCityPlan(),
      [],
      createTestMaterials(material),
      { reducedMotion: false },
    );
    const ambient = architecture.ambientCity;
    expect(ambient.strobes.name).toBe("night-shift-skyline-strobes");
    expect(ambient.searchlights.name).toBe("night-shift-searchlights");
    expect(ambient.traffic.name).toBe("night-shift-street-traffic");
    expect(ambient.diagnostics.strobeCount).toBeGreaterThan(4);
    expect(ambient.diagnostics.searchlightCount).toBe(4);
    expect(ambient.diagnostics.trafficCount).toBeGreaterThan(16);
    expect(ambient.diagnostics.hasGameplayCollider).toBe(false);

    const beamNormals = ambient.searchlights.geometry.getAttribute("normal");
    expect(beamNormals.array.every(Number.isFinite)).toBe(true);

    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (let i = 0; i < ambient.strobes.count; i++) {
      ambient.strobes.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(90);
    }
    for (let i = 0; i < ambient.searchlights.count; i++) {
      ambient.searchlights.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(90);
      // Verify searchlight anchor clears its host building's crown + antenna hardware.
      const plan = createNightShiftCityPlan();
      const host = plan.buildings.find((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.1);
      expect(host).toBeDefined();
      expect(host.id).not.toBe(NIGHT_SHIFT_MAST_BUILDING_ID);
      expect(host.landmark).not.toBe("wide-midrise");
      expect(p.y).toBeGreaterThan(host.roofY + host.crownHeight + host.antennaHeight + 2);
    }
    // Verify tower facade shell sits strictly below the 0.6m main roof slab (no rim z-fighting).
    const towerShell = root.getObjectByName("night-shift-tower-shell");
    const towerUnitBounds = new THREE.Box3(
      new THREE.Vector3(-0.5, -0.5, -0.5),
      new THREE.Vector3(0.5, 0.5, 0.5),
    );
    for (let i = 0; i < towerShell.count; i++) {
      towerShell.getMatrixAt(i, m);
      expect(towerUnitBounds.clone().applyMatrix4(m).max.y).toBeLessThanOrEqual(-0.6);
    }
    // Verify endless city sprawl shader mesh sits inside the street grid group and matches sky uAbyss.
    const sprawl = root.getObjectByName("night-shift-city-sprawl");
    expect(sprawl).toBeTruthy();
    const skyRoot = new THREE.Group();
    const atmo = createNightShiftAtmosphere(new THREE.Scene(), skyRoot);
    const skyMesh = skyRoot.getObjectByName("night-shift-sky");
    expect(sprawl.material.uniforms.uAbyss.value.getHex())
      .toBe(skyMesh.material.uniforms.uAbyss.value.getHex());
    atmo.dispose();
    const streetCarCount = ambient.traffic.count - ambient.diagnostics.metroPartCount;
    for (let i = 0; i < ambient.traffic.count; i++) {
      ambient.traffic.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      if (i < streetCarCount) {
        expect(p.y).toBeLessThan(-90);
      } else {
        expect(p.y).toBeLessThan(-18);
        expect(Math.abs(p.z + 105)).toBeLessThan(2.5);
      }
    }

    const beams = ambient.traffic.getObjectByName("night-shift-headlight-pools");
    const roads = root.getObjectByName("night-shift-street-roads");
    expect(beams.count).toBe(96);
    expect(beams.count).toBe(ambient.diagnostics.streetCarCount);
    const releaseRoads = vi.spyOn(roads.material.map, "dispose");
    const releaseLights = vi.spyOn(beams.material.map, "dispose");
    const beforeLights = beams.instanceMatrix.version;
    const beforeTraffic = Float32Array.from(ambient.traffic.instanceMatrix.array);
    architecture.update(5000);
    expect(ambient.traffic.instanceMatrix.array).not.toEqual(beforeTraffic);
    expect(beams.instanceMatrix.version).toBeGreaterThan(beforeLights);
    // The dipped beams follow right-hand traffic and clear the piers at z = -105.
    for (let i = 0; i < beams.count; i++) {
      beams.getMatrixAt(i, m);
      const forward = new THREE.Vector3(0, 0, -1).transformDirection(m);
      p.setFromMatrixPosition(m);
      const across = Math.abs(forward.x) > 0.5 ? p.z : p.x;
      const road = NIGHT_SHIFT_AVENUE_OFFSETS.find(value => Math.abs(across - value) < 5);
      expect(road).toBeDefined();
      expect(across - road).toBeCloseTo((forward.x - forward.z) * 2.48, 3);
      expect(p.y).toBeCloseTo(-94, 1);
    }
    const snapshot = Float32Array.from(ambient.searchlights.instanceMatrix.array);
    architecture.update(5000);
    expect(ambient.searchlights.instanceMatrix.array).toEqual(snapshot);

    architecture.applyQualityTier({ skyExtras: false });
    expect(ambient.strobes.visible).toBe(false);
    expect(ambient.searchlights.visible).toBe(false);
    expect(ambient.traffic.visible).toBe(false);
    const lowVersion = beams.instanceMatrix.version;
    architecture.update(8000);
    expect(beams.instanceMatrix.version).toBe(lowVersion);
    architecture.applyQualityTier({ skyExtras: true });
    expect(ambient.strobes.visible).toBe(true);
    expect(ambient.searchlights.visible).toBe(true);
    expect(ambient.traffic.visible).toBe(true);

    architecture.dispose();
    expect(root.getObjectByName("night-shift-searchlights")).toBeUndefined();
    expect(releaseRoads).toHaveBeenCalledOnce();
    expect(releaseLights).toHaveBeenCalledOnce();

    const reducedRoot = new THREE.Group();
    const reducedArch = createNightShiftCityArchitecture(
      reducedRoot,
      createNightShiftCityPlan(),
      [],
      createTestMaterials(material),
      { reducedMotion: true },
    );
    const frozenBeams = Float32Array.from(reducedArch.ambientCity.searchlights.instanceMatrix.array);
    const reducedTraffic = reducedArch.ambientCity.traffic.instanceMatrix;
    const reducedVersion = reducedTraffic.version;
    reducedArch.update(90000);
    expect(reducedTraffic.version).toBe(reducedVersion);
    expect(reducedArch.ambientCity.searchlights.instanceMatrix.array).toEqual(frozenBeams);
    reducedArch.dispose();
    material.dispose();
  });
});

describe("Night Shift foreground rim, marquee, and spawn deck hardware", () => {
  it("mounts both marquee end caps and keeps rim coping/corbels strictly outside or below the playable roof", () => {
    const root = new THREE.Group();
    const spawnPlatforms = [
      { x: 29.7, y: 4.0, z: 29.7, yaw: Math.PI / 4, width: 7, height: 0.6, depth: 5 },
      { x: -29.7, y: 4.0, z: 29.7, yaw: -Math.PI / 4, width: 7, height: 0.6, depth: 5 },
      { x: -29.7, y: 4.0, z: -29.7, yaw: -3 * Math.PI / 4, width: 7, height: 0.6, depth: 5 },
      { x: 29.7, y: 4.0, z: -29.7, yaw: 3 * Math.PI / 4, width: 7, height: 0.6, depth: 5 },
    ];
    const finish = createNightShiftArenaFinish(
      root,
      NIGHT_SHIFT_BLOCKOUT_LAYOUT,
      3.4,
      2.8,
      spawnPlatforms,
      { reducedMotion: false },
    );
    const hardware = root.getObjectByName("night-shift-stage-hardware");
    const signals = root.getObjectByName("night-shift-stage-signals");
    expect(hardware).toBeTruthy();
    expect(signals).toBeTruthy();

    // Valid finite positions and unit normals on both merged meshes.
    for (const mesh of [hardware, signals]) {
      const pos = mesh.geometry.getAttribute("position");
      const norm = mesh.geometry.getAttribute("normal");
      expect(pos.array.every(Number.isFinite)).toBe(true);
      expect(norm.array.every(Number.isFinite)).toBe(true);
      for (let i = 0; i < norm.count; i += 1) {
        expect(Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i))).toBeCloseTo(1, 3);
      }
    }

    // Three inset lamps on each end of the two steel sign cases.
    const sigPos = signals.geometry.getAttribute("position");
    const endCaps = new Set();
    let soffitGlowVerts = 0;
    for (let i = 0; i < sigPos.count; i += 1) {
      const x = sigPos.getX(i);
      const y = sigPos.getY(i);
      const z = sigPos.getZ(i);
      if (Math.abs(z) > 37 && Math.abs(Math.abs(x) - 11.6) < 0.07 && y < -1 && y > -5.5) {
        endCaps.add([Math.sign(z), Math.sign(x), Math.round(y)].join(","));
      }
      if (Math.abs(x) > 25 && Math.abs(z) > 25 && y > 3.5 && y < 3.75) {
        soffitGlowVerts += 1;
      }
    }
    expect(endCaps.size).toBe(12);
    expect(soffitGlowVerts).toBeGreaterThan(20);

    // No raised paint strokes interrupt the bank-to-roof blend.
    const paint = hardware.geometry.getAttribute("position");
    for (const ramp of NIGHT_SHIFT_BLOCKOUT_LAYOUT.stageRamps) {
      const z = ramp.toeZ + (ramp.crestZ - ramp.toeZ) * ramp.sideEntry.endSegment / (ramp.heights.length - 1);
      const sectors = new Set();
      for (let i = 0; i < paint.count; i++) {
        const dx = paint.getX(i) - ramp.x, dz = paint.getZ(i) - z;
        if (Math.abs(paint.getY(i) - 0.026) < 0.001 &&
            Math.abs(Math.hypot(dx, dz) - ramp.halfWidth - ramp.sideEntry.width - 0.14) < 0.09) {
          sectors.add(Math.floor(Math.atan2(dz, dx) * 24 / Math.PI));
        }
      }
      expect(sectors.size).toBe(0);
    }

    // Every rim cornice, scupper, and corbel vertex outside +-36 stays strictly below y = 0.
    const hwPos = hardware.geometry.getAttribute("position");
    let rimCorbelVerts = 0;
    for (let i = 0; i < hwPos.count; i += 1) {
      const x = hwPos.getX(i);
      const y = hwPos.getY(i);
      const z = hwPos.getZ(i);
      if (Math.max(Math.abs(x), Math.abs(z)) > 36.05) {
        expect(y).toBeLessThanOrEqual(0.01);
        if (y < -0.8 && y > -2.3) rimCorbelVerts += 1;
      }
    }
    expect(rimCorbelVerts).toBeGreaterThan(100);

    finish.dispose();
  });

  it("upgrades club stage plinths, AC turbine bellmouths/rotors, and LED tiles without adding draw calls or breaking clearance", () => {
    const root = new THREE.Group();
    const finish = createNightShiftArenaFinish(
      root,
      NIGHT_SHIFT_BLOCKOUT_LAYOUT,
      3.4,
      2.8,
      [],
      { reducedMotion: false },
    );
    // Exact mesh count stays flat (8 arena finish meshes: hardware, signals, eq, rotors, updraft, stageTiles, clubWashes, partyMotes).
    expect(root.children).toHaveLength(8);

    const hardware = root.getObjectByName("night-shift-stage-hardware");
    expect(hardware.material.polygonOffsetFactor).toBe(0);
    const signals = root.getObjectByName("night-shift-stage-signals");
    const rotors = root.getObjectByName("night-shift-ac-rotors");
    const stageTiles = root.getObjectByName("night-shift-stage-floor-tiles");
    expect(rotors).toBeTruthy();
    expect(stageTiles).toBeTruthy();
    expect(stageTiles.material.customProgramCacheKey?.()).toBe("night-shift-stage-led-v2");
    expect(stageTiles.material.fragmentShader).toContain("diodeHotspot");
    expect(stageTiles.material.fragmentShader).toContain("microMask");

    // 6-blade dual-vane rotor has valid unit normals and stays compact inside the bellmouth.
    const rPos = rotors.geometry.getAttribute("position");
    const rNorm = rotors.geometry.getAttribute("normal");
    expect(rPos.count).toBeGreaterThan(250);
    expect(rPos.array.every(Number.isFinite)).toBe(true);
    expect(rNorm.array.every(Number.isFinite)).toBe(true);
    for (let i = 0; i < rNorm.count; i += 1) {
      expect(Math.hypot(rNorm.getX(i), rNorm.getY(i), rNorm.getZ(i))).toBeCloseTo(1, 3);
    }

    // Check stage clearance outside the vents and each turbine against its own surface.
    for (const mesh of [hardware, signals]) {
      const pos = mesh.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const vent = NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers.find((launcher) =>
          Math.abs(x - launcher.x) <= launcher.halfWidth
          && Math.abs(z - launcher.z) <= launcher.halfWidth);
        if (vent) {
          expect(y).toBeLessThan(vent.surfaceY + 0.19);
        } else if (Math.abs(Math.abs(x) - 23) < 6 && Math.abs(z) < 6) {
          expect(y).toBeLessThan(3.43);
        }
      }
    }

    // Verify cylindrical subwoofer cones exist on stage flanks (N/S faces have non-axis-aligned X/Y cylinder normals).
    const hwPos = hardware.geometry.getAttribute("position");
    const hwNorm = hardware.geometry.getAttribute("normal");
    let subConeVerts = 0;
    for (let i = 0; i < hwPos.count; i += 1) {
      const x = hwPos.getX(i);
      const y = hwPos.getY(i);
      const z = hwPos.getZ(i);
      if (Math.abs(Math.abs(x) - 23) < 5.5 && Math.abs(Math.abs(z) - 5.08) < 0.05 && y > 1.0 && y < 2.2) {
        const nx = Math.abs(hwNorm.getX(i));
        const ny = Math.abs(hwNorm.getY(i));
        if (nx > 0.2 && ny > 0.2) subConeVerts += 1;
      }
    }
    expect(subConeVerts).toBeGreaterThan(200);

    finish.dispose();
  });

  it("batches the metro, viaduct, rooftop mechanicals and distant crane with city trim and traffic", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const plan = createNightShiftCityPlan();
    const architecture = createNightShiftCityArchitecture(
      root,
      plan,
      [],
      createTestMaterials(material),
      { reducedMotion: false },
    );

    expect(architecture.diagnostics.lowDrawCalls).toBe(13);
    expect(architecture.diagnostics.fullDrawCalls).toBe(16);
    expect(architecture.diagnostics.metroViaductParts).toBeGreaterThan(15);
    expect(architecture.diagnostics.towerCraneParts).toBe(6);
    expect(architecture.diagnostics.ambientCity.metroCarCount).toBe(12);
    expect(architecture.diagnostics.ambientCity.metroPartCount).toBeGreaterThan(80);
    expect(architecture.diagnostics.ambientCity.craneStrobeCount).toBe(2);

    // The glass curtain wall has a 3.6 m pitch and a 20% sill. Keep bands inside it.
    const structure = root.getObjectByName("night-shift-tower-structure");
    const bandStart = architecture.diagnostics.deckBraceCount;
    const bandEnd = bandStart + architecture.diagnostics.facadeBandCount;
    const bandMat = new THREE.Matrix4();
    const bandPos = new THREE.Vector3();
    for (let i = bandStart; i < bandEnd; i += 1) {
      structure.getMatrixAt(i, bandMat);
      bandPos.setFromMatrixPosition(bandMat);
      const sillY = (bandPos.y - TOWER_BOTTOM_Y) % 3.6;
      expect(sillY - 0.11).toBeGreaterThan(0);
      expect(sillY + 0.11).toBeLessThan(0.2 * 3.6);
    }

    // Low tier gates off extended skyline trim (viaduct + crane + extended rooftop clusters) and traffic.
    architecture.applyQualityTier({ skyExtras: true });
    const fullTrimCount = architecture.skylineTrim.count;
    architecture.applyQualityTier({ skyExtras: false });
    const lowTrimCount = architecture.skylineTrim.count;
    expect(lowTrimCount).toBeLessThan(fullTrimCount);
    expect(architecture.ambientCity.traffic.visible).toBe(false);

    // High tier animates the 12 metro cars smoothly along the z = -105 viaduct without leaving the avenue.
    architecture.applyQualityTier({ skyExtras: true });
    expect(architecture.ambientCity.traffic.visible).toBe(true);
    const traffic = architecture.ambientCity.traffic;
    const totalTraffic = architecture.diagnostics.ambientCity.trafficCount;
    const firstMetroIndex = totalTraffic - architecture.diagnostics.ambientCity.metroPartCount;
    const matA = new THREE.Matrix4();
    const matB = new THREE.Matrix4();
    const posA = new THREE.Vector3();
    const posB = new THREE.Vector3();

    architecture.update(0);
    traffic.getMatrixAt(firstMetroIndex, matA);
    posA.setFromMatrixPosition(matA);
    architecture.update(2500);
    traffic.getMatrixAt(firstMetroIndex, matB);
    posB.setFromMatrixPosition(matB);

    expect(Math.abs(posA.z + 105)).toBeLessThan(2.5);
    expect(Math.abs(posB.z + 105)).toBeLessThan(2.5);
    expect(posA.y).toBeLessThan(-18);
    expect(Math.abs(posB.x - posA.x)).toBeGreaterThan(40);

    // Both six-car trains stay intact and on the bridge across their first wraps.
    const perTrain = architecture.diagnostics.ambientCity.metroPartCount / 2;
    for (const ms of [4077, 4078, 4613, 4614, 11060]) {
      architecture.update(ms);
      for (let train = 0; train < 2; train++) {
        const bounds = new THREE.Box3();
        for (let i = 0; i < perTrain; i++) {
          traffic.getMatrixAt(firstMetroIndex + train * perTrain + i, matA);
          bounds.expandByPoint(posA.setFromMatrixPosition(matA));
        }
        expect(bounds.max.x - bounds.min.x).toBeCloseTo(49.6, 1);
        expect(Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x))).toBeLessThan(213);
      }
    }

    // Crane strobes sit clear of the moon azimuth corridor.
    const moonAzimuth = Math.atan2(NIGHT_SHIFT_MOON.z, NIGHT_SHIFT_MOON.x);
    const strobes = architecture.ambientCity.strobes;
    const strobeCount = architecture.diagnostics.ambientCity.strobeCount;
    const strobePos = new THREE.Vector3();
    for (let i = strobeCount - 2; i < strobeCount; i += 1) {
      strobes.getMatrixAt(i, matA);
      strobePos.setFromMatrixPosition(matA);
      const angle = Math.atan2(strobePos.z, strobePos.x);
      const delta = Math.abs((((angle - moonAzimuth) + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI);
      expect(delta).toBeGreaterThan(0.65);
    }

    architecture.dispose();
    material.dispose();
  });

  it("respects prefers-reduced-motion media query for skyline neon music glow when option is omitted (S19)", () => {
    const prevWindow = globalThis.window;
    globalThis.window = /** @type {any} */ ({
      matchMedia: () => ({ matches: true }),
    });
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const architecture = createNightShiftCityArchitecture(
      root,
      createNightShiftCityPlan(),
      [],
      createTestMaterials(material),
    );
    try {
      const initial = architecture.skylineNeon.material.color.clone();
      architecture.update(1000, { low: 1, env: 1 });
      expect(architecture.skylineNeon.material.color.equals(initial)).toBe(true);
    } finally {
      architecture.dispose();
      material.dispose();
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
    }
  });
});

describe("Night Shift city sprawl shader", () => {
  it("never swizzles .z off the vec2 ground-plane coordinate (GLSL compile guard)", () => {
    const source = readFileSync("src/levels/nightShiftVisuals.js", "utf8");
    const start = source.indexOf("const CITY_SPRAWL_FRAGMENT");
    const end = source.indexOf("`;", start + 40);
    const fragment = source.slice(start, end);
    expect(start).toBeGreaterThan(-1);
    expect(fragment).toContain("vec2 xz = vWorldPos.xz;");
    expect(fragment).not.toMatch(/\bxz\.z\b/);
  });
});
