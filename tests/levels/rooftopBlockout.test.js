import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { CONFIG, computeSpawnAngleForSlot } from "../../src/config.js";
import { initRapier } from "../../src/physics/rapierInstance.js";

vi.mock("../../src/levels/nightShiftMaterials.js", async () => {
  const THREE = await import("three");
  const materialKeys = [
    "roof", "utility", "spawnPlatform",
    "tower", "brace", "skylineCore", "skylineExtended", "mastMetal", "antennaPaint",
    "beacon", "roofDressing", "roofWet",
  ];
  return {
    createNightShiftMaterialBundle() {
      return {
        materials: Object.fromEntries(
          materialKeys.map((key) => [key, new THREE.MeshStandardMaterial()]),
        ),
        disposeTextures() {},
      };
    },
  };
});
import {
  getNightShiftBlockoutHazards,
  getNightShiftSpawnPlatforms,
  initRooftop,
  createRooftopScenery,
  NIGHT_SHIFT_BLOCKOUT_LAYOUT,
} from "../../src/levels/rooftop.js";

describe("Night Shift blockout", () => {
  it("builds cinematic scenery without physics or match config changes", () => {
    const scene = new THREE.Scene();
    const hole = CONFIG.record.centerHole;
    const fall = CONFIG.fall.yThreshold;
    const level = createRooftopScenery(scene, CONFIG, true);
    expect(scene.getObjectByName("night-shift-deck")).toBeDefined();
    expect(level.recordColliderHandles).toEqual([]);
    expect(CONFIG.record.centerHole).toBe(hole);
    expect(CONFIG.fall.yThreshold).toBe(fall);
    level.update(250);
    level.dispose();
    expect(scene.getObjectByName("night-shift-blockout")).toBeUndefined();
  });

  it("does not write arena rules when the rooftop builder has no physics world", () => {
    const config = {
      ...CONFIG, cart: { ...CONFIG.cart },
      record: Object.freeze({ ...CONFIG.record }), fall: Object.freeze({ ...CONFIG.fall }),
    };
    const level = initRooftop(new THREE.Scene(), null, config);
    level.dispose();
  });

  it("uses one full square roof with no internal corner voids", () => {
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.mainRoofs).toEqual([
      { x: 0, z: 0, width: 72, depth: 72 },
    ]);
    expect(getNightShiftBlockoutHazards().squareHoles).toEqual([]);
  });

  it("keeps AC data without enabling Storerooms hole avoidance", () => {
    const hazards = getNightShiftBlockoutHazards();
    expect(hazards.squareHoles).toHaveLength(0);
    expect(hazards.suctionBand).toBeUndefined();
  });

  it("wraps the same rising curve around three sides of each exposed bank", () => {
    const { sampleFloorY: y, acLaunchers, sampleDriveSurface } = getNightShiftBlockoutHazards();
    expect(acLaunchers).toMatchObject([{ x: 0, z: 0, halfWidth: 5.5, kind: "fan" }]);
    for (const sign of [-1, 1]) {
      for (let run = 0; run <= 12; run += 0.5) {
        const rise = y(sign * (14 + run), 0);
        expect(rise).toBeCloseTo(3 * (run / 12) ** 2);
        expect(y(sign * 30, 22 - run)).toBeCloseTo(rise);
        expect(y(sign * 30, run - 22)).toBeCloseTo(rise);
        expect(y(sign * (28 - (14-run)/Math.SQRT2), 8 + (14-run)/Math.SQRT2)).toBeCloseTo(rise, 1);
      }
      expect(y(sign * 34, 0)).toBe(3);
      expect(y(sign * 36, 0)).toBeCloseTo(3.35);
      expect(sampleDriveSurface(sign * 36.1, 0).onCap).toBe(false);
    }
  });

  it("matches four floating platforms to the exact diagonal spawn poses", () => {
    const rooftopConfig = {
      ...CONFIG,
      cart: {
        ...CONFIG.cart,
        spawnRingRadius: CONFIG.cart.spawnRingRadiusByLevel.rooftop,
        spawnAngleOffset: CONFIG.cart.spawnAngleOffsetByLevel.rooftop,
      },
    };
    const platforms = getNightShiftSpawnPlatforms(rooftopConfig);
    const radius = rooftopConfig.cart.spawnRingRadius;
    expect(platforms).toHaveLength(4);
    for (const [index, platform] of platforms.entries()) {
      const angle = computeSpawnAngleForSlot(rooftopConfig, index);
      expect(platform.x).toBeCloseTo(radius * Math.cos(angle), 6);
      expect(platform.z).toBeCloseTo(radius * Math.sin(angle), 6);
      expect(Math.abs(platform.x)).toBeGreaterThan(29);
      expect(Math.abs(platform.z)).toBeGreaterThan(29);
      expect(platform.y - platform.height / 2).toBeGreaterThan(CONFIG.cart.size.y);
      expect(platform.yaw).toBeCloseTo(Math.PI / 2 - angle, 6);
      expect(platform.y + platform.height / 2 + CONFIG.cart.size.y / 2 + 0.05)
        .toBeCloseTo(CONFIG.cart.spawnHeight, 6);
    }
  });

  it("leaves both decks open and clears the corners and rim", async () => {
    const rapier = await initRapier();
    const previousRigidBodyDesc = rapier.RigidBodyDesc;
    const previousColliderDesc = rapier.ColliderDesc;
    const previousCombineRule = rapier.CoefficientCombineRule;
    const previousTriMeshFlags = rapier.TriMeshFlags;
    rapier.TriMeshFlags ??= { FIX_INTERNAL_EDGES: 1, ORIENTED: 2 };
    if (!rapier.CoefficientCombineRule) {
      rapier.CoefficientCombineRule = { Average: 0, Min: 1, Multiply: 2, Max: 3 };
    }
    rapier.RigidBodyDesc = {
      fixed: () => ({
        setTranslation(x, y, z) {
          this.translation = { x, y, z };
          return this;
        },
      }),
    };
    const describeCollider = (shape) => ({
      ...shape,
      setTranslation(x, y, z) { this.offset = { x, y, z }; return this; },
      setFriction(value) { this.friction = value; return this; },
      setRestitution(value) { this.restitution = value; return this; },
      setFrictionCombineRule(rule) { this.frictionCombineRule = rule; return this; },
      setRestitutionCombineRule(rule) { this.restitutionCombineRule = rule; return this; },
    });
    rapier.ColliderDesc = {
      cuboid: (x, y, z) => describeCollider({ halfExtents: { x, y, z } }),
      convexHull: (vertices) => describeCollider({ vertices }),
      trimesh: (vertices, indices, flags) => describeCollider({ vertices, indices, flags }),
    };
    let nextHandle = 1;
    const bodies = new Map();
    const collidersByHandle = new Map();
    const world = {
      createRigidBody(desc) {
        const body = {
          handle: nextHandle++,
          translation: desc.translation,
          rotation: { x: 0, y: 0, z: 0, w: 1 },
          setRotation(rotation) { this.rotation = rotation; },
        };
        bodies.set(body.handle, body);
        return body;
      },
      createCollider(desc, body) {
        const collider = {
          handle: nextHandle++,
          body,
          desc,
          translation: () => body.translation,
        };
        collidersByHandle.set(collider.handle, collider);
        return collider;
      },
      getRigidBody: (handle) => bodies.get(handle) ?? null,
      getCollider: (handle) => collidersByHandle.get(handle) ?? null,
      removeRigidBody(body) {
        bodies.delete(body.handle);
        for (const [handle, collider] of collidersByHandle) {
          if (collider.body === body) collidersByHandle.delete(handle);
        }
      },
    };
    const scene = new THREE.Scene();
    const config = {
      ...CONFIG,
      record: { ...CONFIG.record },
      fall: { ...CONFIG.fall },
      cart: {
        ...CONFIG.cart,
        spawnRingRadius: CONFIG.cart.spawnRingRadiusByLevel.rooftop,
        spawnAngleOffset: CONFIG.cart.spawnAngleOffsetByLevel.rooftop,
      },
      booth: { ...CONFIG.booth },
    };
    try {
      const priorFall = { ...config.fall };
      const level = await initRooftop(scene, world, config);
      expect(config.fall).toEqual({ ...priorFall, yThreshold: -13 });
      const colliders = level.recordColliderHandles
        .map((handle) => world.getCollider(handle))
        .filter(Boolean);
      expect(colliders).toHaveLength(5); // One continuous deck plus four spawn platforms.
      const roofSize = NIGHT_SHIFT_BLOCKOUT_LAYOUT.mainRoofs[0];
      const mainRoof = scene.getObjectByName("night-shift-slab");
      const deck = scene.getObjectByName("night-shift-deck");
      expect(level.deckLightMaterials()).toEqual([deck.material]);
      expect(deck.receiveShadow).toBe(true);
      const { index, attributes, drawRange } = mainRoof.geometry;
      for (let i = 0; i < drawRange.count; i++) {
        expect(attributes.normal.getY(index.getX(i))).not.toBe(1);
      }
      const decks = scene.getObjectByName("night-shift-spawn-platforms");
      const matrix = new THREE.Matrix4();
      expect(decks.count).toBe(4);
      getNightShiftSpawnPlatforms(config).forEach((platform, i) => {
        decks.getMatrixAt(i, matrix);
        expect(matrix.elements[12]).toBeCloseTo(platform.x, 5);
        expect(matrix.elements[13]).toBeCloseTo(platform.y, 5);
        expect(matrix.elements[14]).toBeCloseTo(platform.z, 5);
        expect(matrix.elements[8]).toBeCloseTo(Math.sin(platform.yaw), 5);
      });
      const minCombine = rapier.CoefficientCombineRule.Min;
      const surfaces = colliders.filter(c => c.desc.indices);
      expect(surfaces).toHaveLength(1);
      const { desc } = surfaces[0];
      expect(desc.vertices).toEqual(deck.geometry.attributes.position.array);
      expect(Array.from(desc.indices)).toEqual(Array.from(deck.geometry.index.array));
      expect(desc).toMatchObject({
        friction: config.record.friction, restitution: config.record.restitution,
        restitutionCombineRule: minCombine,
      });
      const { position, uv, normal } = deck.geometry.attributes;
      expect(desc.indices.every(i => normal.getY(i) > .8)).toBe(true);
      const hazards = getNightShiftBlockoutHazards();
      for (let i = 0; i < position.count; i += 7) {
        const x = position.getX(i), z = position.getZ(i);
        expect(uv.getX(i)).toBeCloseTo(.5+x/72, 6);
        expect(uv.getY(i)).toBeCloseTo(.5-z/72, 6);
        expect(position.getY(i)).toBeCloseTo(hazards.sampleFloorY(x,z), 5);
      }
      // At non-grid points the sampler must follow the actual triangle, including the lip.
      for (let i = 0; i < desc.indices.length; i += 57) {
        const centroid = new THREE.Vector3();
        for (const k of desc.indices.slice(i,i+3)) centroid.add(new THREE.Vector3().fromBufferAttribute(position,k));
        centroid.divideScalar(3);
        expect(hazards.sampleFloorY(centroid.x,centroid.z)).toBeCloseTo(centroid.y,5);
      }
      expect(level.bollardColliderHandles).toEqual([]);
      const signals = scene.getObjectByName("night-shift-stage-signals");
      const hardware = scene.getObjectByName("night-shift-stage-hardware");
      expect(scene.getObjectByName("night-shift-perimeter-casings")).toBeUndefined();
      const allEdgeColliders = level.boothColliderHandles.map((handle) => world.getCollider(handle));
      expect(allEdgeColliders).toHaveLength(2);
      const skirt = allEdgeColliders.find(c => c.desc.indices);
      expect(skirt.desc.friction).toBe(.05);
      const rim = new THREE.BufferAttribute(skirt.desc.vertices,3);
      for (let i=1; i<rim.count; i+=2) {
        expect(Math.max(Math.abs(rim.getX(i)), Math.abs(rim.getZ(i)))).toBe(36);
        expect(rim.getY(i)).toBeCloseTo(hazards.sampleFloorY(rim.getX(i),rim.getZ(i)), 5);
      }
      const shell = scene.getObjectByName("night-shift-tower-shell");
      shell.computeBoundingBox();
      const { min, max } = shell.boundingBox;
      const tower = allEdgeColliders.find(({ desc }) => desc.vertices?.some(
        (value, i) => i % 3 === 1 && value < config.fall.yThreshold,
      ));
      expect(tower.desc).toMatchObject({ frictionCombineRule: minCombine, friction: 0.05 });
      expect(colliders).not.toContain(tower);
      expect(tower.translation()).toEqual({ x: 0, y: 0, z: 0 });
      const points = new THREE.BufferAttribute(tower.desc.vertices, 3);
      const bounds = new THREE.Box3().setFromBufferAttribute(points);
      expect(bounds.min.x).toBeCloseTo(min.x, 4);
      expect(bounds.min.y).toBeCloseTo(min.y, 4);
      expect(bounds.min.z).toBeCloseTo(min.z, 4);
      expect(bounds.max.x).toBeCloseTo(max.x, 4);
      expect(bounds.max.z).toBeCloseTo(max.z, 4);
      expect(bounds.max.y).toBeCloseTo(mainRoof.position.y - mainRoof.geometry.parameters.height / 2);
      // The shell projects 40 cm beyond the roof. A flat top there would be a ledge.
      for (let i = 0; i < points.count; i++) {
        if (points.getY(i) !== bounds.max.y) continue;
        expect(Math.abs(points.getX(i))).toBe(roofSize.width / 2);
        expect(Math.abs(points.getZ(i))).toBe(roofSize.depth / 2);
      }
      level.applyQualityTier({ skyExtras: false });
      expect(signals.visible).toBe(true);
      expect(hardware.visible).toBe(true);
      const disposeHardware = vi.spyOn(hardware.geometry, "dispose");
      const disposeSignals = vi.spyOn(signals.material, "dispose");
      const disposeInstances = [
        "night-shift-party-motes",
        "night-shift-ac-rotors",
        "night-shift-ac-updraft",
      ].map((name) => {
        const mesh = scene.getObjectByName(name);
        expect(mesh?.isInstancedMesh, name).toBe(true);
        return vi.spyOn(mesh, "dispose");
      });

      level.dispose();
      expect(config.fall).toEqual(priorFall);
      expect(disposeHardware).toHaveBeenCalledOnce();
      expect(disposeSignals).toHaveBeenCalledOnce();
      for (const disposeInstance of disposeInstances) expect(disposeInstance).toHaveBeenCalledOnce();
      expect(scene.getObjectByName("night-shift-blockout")).toBeUndefined();
      for (const collider of [...colliders, ...allEdgeColliders]) {
        expect(world.getCollider(collider.handle)).toBeNull();
      }
    } finally {
      rapier.RigidBodyDesc = previousRigidBodyDesc;
      rapier.ColliderDesc = previousColliderDesc;
      rapier.TriMeshFlags = previousTriMeshFlags;
      rapier.CoefficientCombineRule = previousCombineRule;
    }
  });

  it("returns a detached rotation proxy instead of rotating the rooftop root", () => {
    const source = readFileSync(new URL("../../src/levels/rooftop.js", import.meta.url), "utf8");
    expect(source).toContain('recordMesh.name = "night-shift-static-rotation-proxy"');
    expect(source).not.toContain("recordMesh: root");
  });
});
