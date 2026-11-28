import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { CONFIG, computeSpawnAngleForSlot } from "../../src/config.js";
import { initRapier } from "../../src/physics/rapierInstance.js";

vi.mock("../../src/levels/nightShiftMaterials.js", async () => {
  const THREE = await import("three");
  const materialKeys = [
    "roof", "highRoof", "utility", "spawnPlatform", "spawnSupport", "parapet",
    "tower", "brace", "skylineCore", "skylineExtended", "mastMetal", "antennaPaint",
    "beacon", "roofDressing", "roofWet",
  ];
  return {
    createNightShiftMaterialBundle() {
      return {
        materials: Object.fromEntries(
          materialKeys.map((key) => [key, new THREE.MeshBasicMaterial()]),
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
  NIGHT_SHIFT_BLOCKOUT_LAYOUT,
  NIGHT_SHIFT_LANDING_CLEAR_M,
  nightShiftPropLandingClearance,
} from "../../src/levels/rooftop.js";

describe("Night Shift blockout", () => {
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

  it("supports two lateral elevated roofs with inset plinths and four active AC launchers", () => {
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofs).toHaveLength(2);
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths).toHaveLength(2);
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers).toHaveLength(4);
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofs).toEqual([
      { x: -23, z: 0 },
      { x: 23, z: 0 },
    ]);

    for (const [index, roof] of NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofs.entries()) {
      const plinth = NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths[index];
      expect(plinth).toMatchObject({ x: roof.x, z: roof.z });
      expect(plinth.width).toBeLessThan(12);
      expect(plinth.depth).toBeLessThan(12);
    }
  });

  it("aims two route units outward and keeps two stronger vertical units", () => {
    const [west, east, north, south] = NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers;
    expect(west).toMatchObject({ kind: "route", targetX: -23, targetZ: 0, cooldownMs: 750 });
    expect(east).toMatchObject({ kind: "route", targetX: 23, targetZ: 0, cooldownMs: 750 });
    expect(north).toMatchObject({ kind: "vertical", x: 0, z: 6, cooldownMs: 750 });
    expect(south).toMatchObject({ kind: "vertical", x: 0, z: -6, cooldownMs: 750 });
    expect(north.verticalSpeed).toBeGreaterThan(west.verticalSpeed);
    expect(south.verticalSpeed).toBeGreaterThan(east.verticalSpeed);
  });

  it("keeps elevated roofs as AC-launch targets, not driveable ramps", () => {
    const source = readFileSync(new URL("../../src/levels/rooftop.js", import.meta.url), "utf8");
    expect(source).not.toContain("addRamp(");
    expect(source).not.toContain("RAMP_");
  });

  it("matches four supported platforms to the exact diagonal spawn poses", () => {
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
      expect(platform.yaw).toBeCloseTo(Math.PI / 2 - angle, 6);
      expect(platform.y + platform.height / 2 + CONFIG.cart.size.y / 2 + 0.05)
        .toBeCloseTo(CONFIG.cart.spawnHeight, 6);
      expect(platform.supportY - platform.supportHeight / 2).toBeCloseTo(0, 6);
      expect(platform.supportY + platform.supportHeight / 2)
        .toBeCloseTo(platform.y - platform.height / 2, 6);
    }
  });

  it("keeps party props mirrored and clear of both AC landing centers", () => {
    const props = NIGHT_SHIFT_BLOCKOUT_LAYOUT.propBoxes;
    const west = props.filter((prop) => prop.x < 0);
    const east = props.filter((prop) => prop.x > 0);
    expect(west).toHaveLength(5);
    expect(east).toHaveLength(5);
    for (const left of west) {
      const twin = east.find((right) => (
        right.kind === left.kind
        && right.z === left.z
        && right.y === left.y
        && Math.abs(right.x + left.x) < 1e-6
        && right.width === left.width
        && right.height === left.height
        && right.depth === left.depth
      ));
      expect(twin, left.id).toBeTruthy();
      expect(Math.max(left.width, left.depth)).toBeLessThan(4);
      for (const prop of [left, twin]) {
        if (nightShiftPropLandingClearance(prop) === Infinity) continue;
        expect(nightShiftPropLandingClearance(prop))
          .toBeGreaterThanOrEqual(NIGHT_SHIFT_LANDING_CLEAR_M);
      }
    }
  });

  it("creates one static Rapier collider for every party prop", async () => {
    const rapier = await initRapier();
    const previousRigidBodyDesc = rapier.RigidBodyDesc;
    const previousColliderDesc = rapier.ColliderDesc;
    rapier.RigidBodyDesc = {
      fixed: () => ({
        setTranslation(x, y, z) {
          this.translation = { x, y, z };
          return this;
        },
      }),
    };
    rapier.ColliderDesc = {
      cuboid: (x, y, z) => ({
        halfExtents: { x, y, z },
        setFriction() { return this; },
        setRestitution() { return this; },
      }),
    };
    let nextHandle = 1;
    const bodies = new Map();
    const collidersByHandle = new Map();
    const world = {
      createRigidBody(desc) {
        const body = {
          handle: nextHandle++,
          translation: desc.translation,
          setRotation() {},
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
      cart: {
        ...CONFIG.cart,
        spawnRingRadius: CONFIG.cart.spawnRingRadiusByLevel.rooftop,
        spawnAngleOffset: CONFIG.cart.spawnAngleOffsetByLevel.rooftop,
      },
      booth: { ...CONFIG.booth },
    };
    try {
      const level = initRooftop(scene, world, config);
      const colliders = level.recordColliderHandles
        .map((handle) => world.getCollider(handle))
        .filter(Boolean);
      for (const prop of NIGHT_SHIFT_BLOCKOUT_LAYOUT.propBoxes) {
        expect(scene.getObjectByName(`night-shift-prop-${prop.id}`), prop.id).toBeTruthy();
        const collider = colliders.find((candidate) => {
          const position = candidate.translation();
          return Math.abs(position.x - prop.x) < 1e-6
            && Math.abs(position.y - prop.y) < 1e-6
            && Math.abs(position.z - prop.z) < 1e-6;
        });
        expect(collider, prop.id).toBeTruthy();
      }

      level.dispose();
      expect(scene.getObjectByName("night-shift-blockout")).toBeUndefined();
      for (const collider of colliders) {
        expect(world.getCollider(collider.handle)).toBeNull();
      }
    } finally {
      rapier.RigidBodyDesc = previousRigidBodyDesc;
      rapier.ColliderDesc = previousColliderDesc;
    }
  });

  it("returns a detached rotation proxy instead of rotating the rooftop root", () => {
    const source = readFileSync(new URL("../../src/levels/rooftop.js", import.meta.url), "utf8");
    expect(source).toContain('recordMesh.name = "night-shift-static-rotation-proxy"');
    expect(source).not.toContain("recordMesh: root");
  });

  it("wires spawn decks as floor colliders and support shafts as obstacles", () => {
    const source = readFileSync(new URL("../../src/levels/rooftop.js", import.meta.url), "utf8");
    const start = source.indexOf("for (const platform of spawnPlatforms)");
    const end = source.indexOf("// Spawn-side baffles", start);
    const platformBuild = source.slice(start, end);
    expect(start).toBeGreaterThan(-1);
    expect(platformBuild).toMatch(/spawnSupportMaterial[\s\S]*edgeColliderHandles/);
    expect(platformBuild).toMatch(/spawnPlatformMaterial[\s\S]*recordColliderHandles/);
    expect(platformBuild.match(/yaw: platform\.yaw/g)).toHaveLength(2);
    expect(source).toMatch(/body\.setRotation\(\{ x: 0, y: Math\.sin\(halfYaw\), z: 0, w: Math\.cos\(halfYaw\) \}, true\)/);
  });
});
