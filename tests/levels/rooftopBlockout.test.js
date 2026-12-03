import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { CONFIG, computeSpawnAngleForSlot } from "../../src/config.js";
import { initRapier } from "../../src/physics/rapierInstance.js";

vi.mock("../../src/levels/nightShiftMaterials.js", async () => {
  const THREE = await import("three");
  const materialKeys = [
    "roof", "highRoof", "utility", "spawnPlatform", "spawnSupport",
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

  it("supports two lateral elevated roofs with flush-sided plinths and four active AC launchers", () => {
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
      expect(plinth.width).toBe(12);
      expect(plinth.depth).toBe(12);
    }
  });

  it("aims two route units outward and keeps two stronger vertical units", () => {
    const [west, east, north, south] = NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers;
    expect(west).toMatchObject({
      kind: "route", x: -5, z: 0, targetX: -23, targetZ: 0,
      halfWidth: 2.1, cooldownMs: 750, horizontalSpeed: 20, verticalSpeed: 22.5,
    });
    expect(east).toMatchObject({ ...west, id: "east-route", x: 5, targetX: 23 });
    expect(north).toMatchObject({ kind: "vertical", x: 0, z: 6, cooldownMs: 750, verticalSpeed: 32.5 });
    expect(south).toMatchObject({ kind: "vertical", x: 0, z: -6, cooldownMs: 750, verticalSpeed: 32.5 });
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

  it("keeps only the mirrored ground-level speakers and AC equipment", () => {
    const props = NIGHT_SHIFT_BLOCKOUT_LAYOUT.propBoxes;
    const speaker = {
      id: "speaker-west-face", kind: "speaker", x: -25.4, y: 1.35, z: 7.15,
      width: 3.2, height: 2.5, depth: 1.15,
    };
    const ac = {
      id: "ac-west", kind: "ac", x: -18.5, y: 0.8, z: 7.1,
      width: 1.8, height: 1.6, depth: 1.6,
    };
    expect(props).toEqual([
      speaker,
      ac,
      { ...speaker, id: "speaker-east-face", x: 25.4, z: -speaker.z },
      { ...ac, id: "ac-east", x: 18.5, z: -ac.z },
    ]);
  });

  it("leaves both decks open and preserves support, prop and perimeter colliders", async () => {
    const rapier = await initRapier();
    const previousRigidBodyDesc = rapier.RigidBodyDesc;
    const previousColliderDesc = rapier.ColliderDesc;
    const previousCombineRule = rapier.CoefficientCombineRule;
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
    rapier.ColliderDesc = {
      cuboid: (x, y, z) => ({
        halfExtents: { x, y, z },
        setFriction(value) { this.friction = value; return this; },
        setRestitution(value) { this.restitution = value; return this; },
        setFrictionCombineRule(rule) { this.frictionCombineRule = rule; return this; },
        setRestitutionCombineRule(rule) { this.restitutionCombineRule = rule; return this; },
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
      // 1 mainRoof + 2 highRoofs + 4 spawnPlatforms = 7 floor colliders.
      expect(colliders).toHaveLength(7);
      const minCombine = rapier.CoefficientCombineRule?.Min;
      for (const x of [-23, 23]) {
        const deck = colliders.find((collider) => {
          const center = collider.translation();
          return center.x === x && center.z === 0 && center.y > 2.8;
        });
        expect(deck.translation().y + deck.desc.halfExtents.y).toBeCloseTo(3.4);
        expect(deck.desc.halfExtents).toEqual({ x: 6, y: 0.3, z: 6 });
        expect(deck.desc).toMatchObject({
          friction: config.record.friction,
          restitution: config.record.restitution,
          restitutionCombineRule: minCombine,
        });
        expect(deck.desc.frictionCombineRule).toBeUndefined();
      }
      const propColliders = level.bollardColliderHandles
        .map((handle) => world.getCollider(handle))
        .filter(Boolean);
      expect(propColliders).toHaveLength(NIGHT_SHIFT_BLOCKOUT_LAYOUT.propBoxes.length);
      for (const collider of [...colliders, ...propColliders]) {
        const { x, y, z } = collider.translation();
        const half = collider.desc.halfExtents;
        const overlapsDeck = Math.abs(Math.abs(x) - 23) < 6 + half.x
          && Math.abs(z) < 6 + half.z;
        if (overlapsDeck) expect(y + half.y).toBeLessThanOrEqual(3.4 + 1e-6);
      }
      for (const side of ["west", "east"]) {
        for (const id of [`speaker-${side}-lip-inner`, `speaker-${side}-lip-outer`, `crate-${side}`]) {
          expect(scene.getObjectByName(`night-shift-prop-${id}`)).toBeUndefined();
        }
      }
      for (const prop of NIGHT_SHIFT_BLOCKOUT_LAYOUT.propBoxes) {
        expect(scene.getObjectByName(`night-shift-prop-${prop.id}`), prop.id).toBeTruthy();
        const collider = propColliders.find((candidate) => {
          const position = candidate.translation();
          return Math.abs(position.x - prop.x) < 1e-6
            && Math.abs(position.y - prop.y) < 1e-6
            && Math.abs(position.z - prop.z) < 1e-6;
        });
        expect(collider, prop.id).toBeTruthy();
        expect(collider.desc).toMatchObject({
          friction: 0.25,
          restitution: 0.5,
          frictionCombineRule: minCombine,
        });
      }

      const signals = scene.getObjectByName("night-shift-stage-signals");
      const hardware = scene.getObjectByName("night-shift-stage-hardware");
      const casings = scene.getObjectByName("night-shift-perimeter-casings");
      for (const finish of [signals, hardware]) {
        const vertices = finish.geometry.getAttribute("position");
        const raisedDeckVertices = [];
        for (let index = 0; index < vertices.count; index++) {
          if (Math.abs(Math.abs(vertices.getX(index)) - 23) < 6
            && Math.abs(vertices.getZ(index)) < 6) {
            raisedDeckVertices.push(vertices.getY(index));
          }
        }
        expect(raisedDeckVertices.length).toBeGreaterThan(0);
        expect(Math.max(...raisedDeckVertices)).toBeLessThan(3.43);
      }
      const allEdgeColliders = level.boothColliderHandles.map((handle) => world.getCollider(handle));
      // 2 highRoofPlinths + 4 spawn supports + 4 edge baffles = 10 edge colliders.
      expect(allEdgeColliders).toHaveLength(10);
      const plinthColliders = allEdgeColliders.slice(0, 2);
      for (const [index, plinth] of NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths.entries()) {
        expect(plinthColliders[index].translation()).toEqual({ x: plinth.x, y: 1.4, z: plinth.z });
        expect(plinthColliders[index].desc).toMatchObject({
          friction: 0.2,
          restitution: 0.45,
          frictionCombineRule: minCombine,
        });
      }
      const perimeterColliders = allEdgeColliders.slice(2);
      const expected = [
        ...getNightShiftSpawnPlatforms(config).map((platform) => ({
          x: platform.x, y: 1.85, z: platform.z, yaw: platform.yaw, halfSize: [3, 1.85, 2],
        })),
        { x: 35.7, y: 0.65, z: 0, yaw: 0, halfSize: [0.3, 0.65, 4] },
        { x: -35.7, y: 0.65, z: 0, yaw: 0, halfSize: [0.3, 0.65, 4] },
        { x: 0, y: 0.65, z: 35.7, yaw: 0, halfSize: [4, 0.65, 0.3] },
        { x: 0, y: 0.65, z: -35.7, yaw: 0, halfSize: [4, 0.65, 0.3] },
      ];
      expect(perimeterColliders).toHaveLength(expected.length);
      const colliderBoxes = perimeterColliders.map((collider, index) => {
        const { x, y, z, yaw, halfSize } = expected[index];
        expect(collider.translation()).toEqual({ x, y, z });
        expect(collider.desc.halfExtents).toEqual({ x: halfSize[0], y: halfSize[1], z: halfSize[2] });
        expect(collider.desc).toMatchObject({
          friction: 0.2,
          restitution: 0.45,
          frictionCombineRule: minCombine,
        });
        expect(collider.body.rotation).toEqual({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
        return {
          inverse: new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z).invert(),
          halfSize,
        };
      });
      const vertices = casings.geometry.getAttribute("position");
      const local = new THREE.Vector3();
      const enclosed = new Array(colliderBoxes.length).fill(0);
      for (let index = 0; index < vertices.count; index++) {
        const box = colliderBoxes.findIndex(({ inverse, halfSize }) => {
          local.fromBufferAttribute(vertices, index).applyMatrix4(inverse);
          return local.toArray().every((value, axis) => Math.abs(value) <= halfSize[axis] + 1e-5);
        });
        expect(box).toBeGreaterThanOrEqual(0);
        enclosed[box]++;
      }
      expect(enclosed.every((count) => count > 0)).toBe(true);
      const positions = signals.geometry.getAttribute("position");
      for (const stage of NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths) {
        const landing = [0, 0];
        const faceX = stage.x - Math.sign(stage.x) * (stage.width / 2 + 0.105);
        for (let i = 0; i < positions.count; i++) {
          const z = positions.getZ(i) - stage.z;
          if (Math.abs(positions.getX(i) - faceX) < 0.025 && Math.abs(Math.abs(z) - 3.75) < 0.4
            && positions.getY(i) > 2.1 && positions.getY(i) < 2.7) landing[Number(z > 0)]++;
        }
        expect(landing.every(count => count > 0)).toBe(true);
        for (const face of [-1, 1]) {
          const edge = stage.z + face * stage.depth / 2;
          let litVertices = 0;
          for (let i = 0; i < positions.count; i++) {
            const projection = (positions.getZ(i) - edge) * face;
            if (Math.abs(positions.getX(i) - stage.x) < 4.2
              && projection > 0.07 && projection < 0.11
              && positions.getY(i) > 2 && positions.getY(i) < 2.5) litVertices++;
          }
          expect(litVertices).toBeGreaterThan(0);
        }
      }
      for (const launcher of NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers) {
        const centerVertices = [];
        for (let index = 0; index < positions.count; index++) {
          if (Math.abs(positions.getX(index) - launcher.x) < 1.4
            && Math.abs(positions.getZ(index) - launcher.z) < 1.4) {
            centerVertices.push(positions.getY(index));
          }
        }
        expect(centerVertices.length, launcher.id).toBeGreaterThan(0);
        expect(Math.max(...centerVertices), launcher.id).toBeLessThan(0.19);
      }
      level.applyQualityTier({ skyExtras: false });
      expect(signals.visible).toBe(true);
      expect(hardware.visible).toBe(true);
      expect(casings.visible).toBe(true);
      const disposeHardware = vi.spyOn(hardware.geometry, "dispose");
      const disposeSignals = vi.spyOn(signals.material, "dispose");
      const disposeCasings = vi.spyOn(casings.geometry, "dispose");

      level.dispose();
      expect(disposeHardware).toHaveBeenCalledOnce();
      expect(disposeSignals).toHaveBeenCalledOnce();
      expect(disposeCasings).toHaveBeenCalledOnce();
      expect(scene.getObjectByName("night-shift-blockout")).toBeUndefined();
      for (const collider of [...colliders, ...allEdgeColliders, ...propColliders]) {
        expect(world.getCollider(collider.handle)).toBeNull();
      }
    } finally {
      rapier.RigidBodyDesc = previousRigidBodyDesc;
      rapier.ColliderDesc = previousColliderDesc;
      rapier.CoefficientCombineRule = previousCombineRule;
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
