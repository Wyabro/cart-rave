import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { CONFIG, computeSpawnAngleForSlot } from "../../src/config.js";
import { initRapier } from "../../src/physics/rapierInstance.js";

vi.mock("../../src/levels/nightShiftMaterials.js", async () => {
  const THREE = await import("three");
  const materialKeys = [
    "roof", "highRoof", "utility", "spawnPlatform",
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
  createRooftopScenery,
  NIGHT_SHIFT_BLOCKOUT_LAYOUT,
} from "../../src/levels/rooftop.js";

describe("Night Shift blockout", () => {
  it("builds cinematic scenery without physics or match config changes", () => {
    const scene = new THREE.Scene();
    const hole = CONFIG.record.centerHole;
    const fall = CONFIG.fall.yThreshold;
    const level = createRooftopScenery(scene, CONFIG, true);
    expect(scene.getObjectByName("night-shift-ac-bases")).toBeDefined();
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

  it("supports two lateral elevated roofs with flush-sided plinths and three active AC launchers", () => {
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofs).toHaveLength(2);
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths).toHaveLength(2);
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers).toHaveLength(3);
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofs).toEqual([
      { x: -23, z: 0 },
      { x: 23, z: 0 },
    ]);

    for (const [index, roof] of NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofs.entries()) {
      const plinth = NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths[index];
      expect(plinth).toMatchObject({ x: roof.x, z: roof.z });
      expect(plinth.width).toBe(2 * NIGHT_SHIFT_BLOCKOUT_LAYOUT.stageRamps[index].halfWidth);
      expect(plinth.depth).toBe(10);
    }
  });

  it("keeps both aimed vents clear of the four diagonal spawn lanes", () => {
    for (const vent of NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers) {
      if (vent.kind !== "route") continue;
      const clearance = Math.abs(Math.abs(vent.x) - Math.abs(vent.z)) / Math.SQRT2;
      expect(clearance).toBeGreaterThan(vent.halfWidth * Math.SQRT2 + CONFIG.cart.size.x);
      expect(vent.targetX).toBe(Math.sign(vent.x) * 23);
      expect(Math.abs(vent.targetZ)).toBeLessThan(3);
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

  it("keeps the ground around both stages clear of flanking speaker and AC props", () => {
    expect(NIGHT_SHIFT_BLOCKOUT_LAYOUT.propBoxes).toEqual([]);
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
      // 1 mainRoof + 2 highRoofs + 2 ramps + 4 spawnPlatforms = 9 floor colliders.
      expect(colliders).toHaveLength(9);
      const roofSize = NIGHT_SHIFT_BLOCKOUT_LAYOUT.mainRoofs[0];
      const mainRoof = scene.getObjectByName("night-shift-blockout").children.find((object) =>
        object.geometry?.parameters?.width === roofSize.width && object.position.y < 0);
      expect(mainRoof.material[2].lightMap).toBeNull();
      const { groups, index, attributes } = mainRoof.geometry;
      expect(groups.map(g => [g.count, g.materialIndex])).toEqual([[30, 0], [6, 2]]);
      for (const group of groups) {
        for (let n = group.start; n < group.start + group.count; n++) {
          expect(attributes.normal.getY(index.getX(n)) === 1).toBe(group.materialIndex === 2);
        }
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
      for (const ramp of NIGHT_SHIFT_BLOCKOUT_LAYOUT.stageRamps) {
        const name = ramp.x < 0 ? "west" : "east";
        const mesh = scene.getObjectByName(`night-shift-prop-${name}-ramp`);
        const positions = mesh.geometry.getAttribute("position");
        const normals = mesh.geometry.getAttribute("normal");
        const uv = mesh.geometry.getAttribute("uv");
        // * The main roof now carries per-face materials (+X, -X, +Y, -Y, +Z, -Z): index 2 is the
        // * top face, which is the material and the UV convention the ramp crest must join.
        const roofTopMaterial = Array.isArray(mainRoof.material) ? mainRoof.material[2] : mainRoof.material;
        expect(mesh.material).toBe(roofTopMaterial);
        for (let vertex = 0; vertex < positions.count; vertex++) {
          if (normals.getY(vertex) > 0.5) {
            expect(uv.getX(vertex)).toBeCloseTo(0.5 + positions.getX(vertex) / roofSize.width);
            expect(uv.getY(vertex)).toBeCloseTo(0.5 - positions.getZ(vertex) / roofSize.depth);
          }
        }
        const surface = colliders.find(({ desc }) => desc.indices
          && Math.abs(desc.vertices[0] - ramp.x) === ramp.halfWidth);
        const crestLeft = (ramp.heights.length - 1) * 2;
        const deckStart = (ramp.heights.length - 1) * 6;
        const deckEnd = deckStart + 6;
        const deckIndices = surface.desc.indices.slice(deckStart, deckEnd);
        const entryIndices = surface.desc.indices.slice(deckEnd);
        const uphill = Math.sign(ramp.crestZ - ramp.toeZ);
        // Both banks must share every low ramp vertex with the drive surface.
        for (let row = 0; row <= ramp.sideEntry.endSegment; row++) {
          expect(entryIndices.includes(row * 2)).toBe(true);
          expect(entryIndices.includes(row * 2 + 1)).toBe(true);
        }
        for (const index of entryIndices) {
          const [x, y, z] = surface.desc.vertices.slice(index * 3, index * 3 + 3);
          const offset = Math.abs(x - ramp.x);

          expect(offset).toBeLessThanOrEqual(ramp.halfWidth + ramp.sideEntry.width + 1e-5);
          expect(uphill * (z - ramp.toeZ)).toBeGreaterThanOrEqual(0);
          if (offset === ramp.halfWidth + ramp.sideEntry.width) expect(y).toBe(0);
        }
        const turnZ = ramp.toeZ + (ramp.crestZ - ramp.toeZ) * ramp.sideEntry.endSegment / (ramp.heights.length - 1);
        const reach = Math.max(...Array.from(entryIndices, index =>
          uphill * (surface.desc.vertices[index * 3 + 2] - turnZ)));
        expect(reach).toBeCloseTo(Math.abs(turnZ - ramp.toeZ));
        const rim = new Set();
        for (const index of entryIndices) {
          const [x, y, z] = surface.desc.vertices.slice(index * 3, index * 3 + 3);
          if (y === 0) {
            expect(Math.hypot(x - ramp.x, z - turnZ)).toBeCloseTo(ramp.halfWidth + ramp.sideEntry.width);
            rim.add(index);
          }
        }
        expect(rim.size).toBe(2 * (2 * ramp.sideEntry.endSegment + 1 + 3));
        // The guard must block a cart below either bank without projecting
        // through the curved driving surface or blocking the high opening.
        const guard = level.boothColliderHandles.map(handle => world.getCollider(handle))
          .find(c => c.body === surface.body && c.desc.indices);
        const guardTop = new Map();
        for (const index of guard.desc.indices) {
          const [x, y, z] = guard.desc.vertices.slice(index * 3, index * 3 + 3);
          expect(z).toBeCloseTo(turnZ);
          guardTop.set(x, Math.max(y, guardTop.get(x) ?? 0));
        }
        for (const side of [-1, 1]) {
          const { width, weights, endSegment } = ramp.sideEntry;
          for (let i = 0; i < weights.length; i++) {
            const x = ramp.x + side * (ramp.halfWidth + width * (1 - i / (weights.length - 1)));
            const top = guardTop.get(Math.fround(x)) ?? 0;
            const bankY = ramp.heights[endSegment] * weights[i];
            expect(top).toBeLessThanOrEqual(bankY);
            expect(top).toBeGreaterThanOrEqual(bankY - 0.2);
          }
        }

        const entryMesh = scene.getObjectByName(`night-shift-${name}-side-entry`);
        expect(entryMesh.material).toBe(roofTopMaterial);
        expect(Array.from(entryMesh.geometry.index.array)).toEqual(Array.from(entryIndices));
        const entryUV = entryMesh.geometry.getAttribute("uv");
        const pos = entryMesh.geometry.getAttribute("position");
        for (const index of entryIndices) {
          expect(pos.getY(index)).toBe(surface.desc.vertices[index * 3 + 1]);
          expect(entryUV.getX(index)).toBeCloseTo(0.5 + pos.getX(index) / roofSize.width);
          expect(entryUV.getY(index)).toBeCloseTo(0.5 - pos.getZ(index) / roofSize.depth);
        }
        // The return shares position, texture and shading with both bank edges.
        const bankNormals = entryMesh.geometry.getAttribute("normal");
        const joined = new Map();
        for (const i of entryIndices) {
          if (Math.abs(pos.getX(i) - ramp.x) === ramp.halfWidth && (pos.getZ(i) - turnZ) * uphill > 0) {
            joined.set([pos.getX(i), pos.getY(i), pos.getZ(i)].join(), i);
          }
        }
        const matched = new Set();
        for (let i = 0; i < positions.count; i++) {
          const j = joined.get([positions.getX(i), positions.getY(i), positions.getZ(i)].join());
          if (j == null) continue;
          matched.add(j);
          expect(uv.getX(i)).toBeCloseTo(entryUV.getX(j), 5);
          expect(uv.getY(i)).toBeCloseTo(entryUV.getY(j), 5);
          for (const axis of ["getX", "getY", "getZ"]) {
            expect(normals[axis](i)).toBeCloseTo(bankNormals[axis](j), 5);
          }
        }
        expect(matched.size).toBe(16);
        expect(deckIndices.includes(crestLeft)).toBe(true);
        expect(deckIndices.includes(crestLeft + 1)).toBe(true);
        expect(ramp.heights.at(-1) - ramp.heights.at(-2)).toBeLessThan(0.01);
        expect(ramp.halfWidth).toBeGreaterThan(CONFIG.cart.size.x);

        for (const [z, surfaceY] of [[ramp.toeZ, ramp.heights[0]], [ramp.crestZ, ramp.heights.at(-1)]]) {
          for (const x of [ramp.x - ramp.halfWidth, ramp.x + ramp.halfWidth]) {
            const ys = [];
            for (let i = 0; i < positions.count; i++) {
              if (positions.getX(i) === x && positions.getZ(i) === z) ys.push(positions.getY(i));
            }
            expect(Math.min(...ys)).toBeCloseTo(surfaceY - 0.18);
            expect(Math.max(...ys)).toBeCloseTo(surfaceY);
          }
        }
      }
      const minCombine = rapier.CoefficientCombineRule?.Min;
      for (const x of [-23, 23]) {
        const deck = colliders.find((collider) => {
          const center = collider.translation();
          return center.x === x && center.z === 0 && center.y > 2.8;
        });
        expect(deck.translation().y + deck.desc.offset.y + deck.desc.halfExtents.y).toBeCloseTo(3.35);
        expect(deck.desc.halfExtents.x).toBe(3.5);
        expect(deck.desc.halfExtents.z).toBe(5);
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
        const half = collider.desc.halfExtents;
        if (!half) continue;
        const { x, y, z } = collider.translation();
        const overlapsDeck = Math.abs(Math.abs(x) - 23) < 5 + half.x
          && Math.abs(z) < 5 + half.z;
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
      expect(scene.getObjectByName("night-shift-perimeter-casings")).toBeUndefined();
      for (const finish of [signals, hardware]) {
        const vertices = finish.geometry.getAttribute("position");
        const raisedDeckVertices = [];
        for (let index = 0; index < vertices.count; index++) {
          if (Math.abs(Math.abs(vertices.getX(index)) - 23) < 5
            && Math.abs(vertices.getZ(index)) < 5) {
            if (NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers.some(v => v.kind === "stage"
              && Math.abs(vertices.getX(index) - v.x) <= v.halfWidth && Math.abs(vertices.getZ(index) - v.z) <= v.halfWidth)) continue;
            raisedDeckVertices.push(vertices.getY(index));
          }
        }
        expect(raisedDeckVertices.length).toBeGreaterThan(0);
        expect(Math.max(...raisedDeckVertices)).toBeLessThan(3.43);
      }
      const allEdgeColliders = level.boothColliderHandles.map((handle) => world.getCollider(handle));
      for (const collider of allEdgeColliders.filter(c => c.desc.halfExtents)) {
        const { x, z } = collider.translation();
        expect(Math.abs(x) > 27 && Math.abs(z) > 27).toBe(false);
        expect(Math.abs(z)).toBeLessThan(35);
      }
      // 2 plinths, 1 tower, 2 ramp braces and 2 bank guards.
      expect(allEdgeColliders).toHaveLength(7);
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
      for (const collider of allEdgeColliders.slice(2)) {
        expect(collider.desc.frictionCombineRule).toBe(rapier.CoefficientCombineRule.Min);
      }
      const plinthColliders = allEdgeColliders.slice(0, 2);
      for (const [index, plinth] of NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths.entries()) {
        expect(plinthColliders[index].translation()).toEqual({ x: plinth.x, y: 1.4, z: plinth.z });
        expect(plinthColliders[index].desc).toMatchObject({
          friction: 0.15,
          restitution: 0.75,
          frictionCombineRule: minCombine,
        });
      }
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
        expect(Math.max(...centerVertices), launcher.id).toBeLessThan(launcher.surfaceY + 0.19);
        expect(Math.max(...centerVertices)).toBeGreaterThan(launcher.surfaceY + 0.15);
      }
      level.applyQualityTier({ skyExtras: false });
      expect(signals.visible).toBe(true);
      expect(hardware.visible).toBe(true);
      const disposeHardware = vi.spyOn(hardware.geometry, "dispose");
      const disposeSignals = vi.spyOn(signals.material, "dispose");
      const disposeInstances = [
        "night-shift-ac-bases",
        "night-shift-stage-floor-tiles",
        "night-shift-party-motes",
        "night-shift-stage-eq",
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
      for (const collider of [...colliders, ...allEdgeColliders, ...propColliders]) {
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
