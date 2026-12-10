import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CONFIG } from "../../src/config.js";
import { QUALITY_KNOBS } from "../../src/utils/qualityTiers.js";
import { initRapier } from "../../src/physics/rapierInstance.js";
import {
  SLICKROCK_BASIN_Y,
  SLICKROCK_FALL_Y,
  buildSlickrockCap,
  initSlickrockDivide,
  sampleSlickrockCapSurface,
  slickrockRiverX,
  slickrockRoadX,
} from "../../src/levels/slickrockDivide.js";

function cloneLevelConfig() {
  return {
    ...CONFIG,
    record: {
      ...CONFIG.record,
      centerHole: { ...CONFIG.record.centerHole },
    },
    fall: { ...CONFIG.fall },
    cart: { ...CONFIG.cart },
  };
}

function makeRapierWorldStub(rapier) {
  const previousRigidBodyDesc = rapier.RigidBodyDesc;
  const previousColliderDesc = rapier.ColliderDesc;
  const previousCombineRule = rapier.CoefficientCombineRule;
  const previousTriMeshFlags = rapier.TriMeshFlags;

  rapier.TriMeshFlags ??= { FIX_INTERNAL_EDGES: 1, ORIENTED: 2 };
  rapier.CoefficientCombineRule ??= { Average: 0, Min: 1, Multiply: 2, Max: 3 };
  rapier.RigidBodyDesc = {
    fixed: () => ({ translation: { x: 0, y: 0, z: 0 } }),
  };
  rapier.ColliderDesc = {
    trimesh: (vertices, indices, flags) => ({
      vertices,
      indices,
      flags,
      setFriction(value) { this.friction = value; return this; },
      setFrictionCombineRule(rule) { this.frictionCombineRule = rule; return this; },
      setRestitution(value) { this.restitution = value; return this; },
      setRestitutionCombineRule(rule) { this.restitutionCombineRule = rule; return this; },
    }),
  };

  let nextHandle = 1;
  const bodies = new Map();
  const colliders = new Map();
  const world = {
    createRigidBody(desc) {
      const body = { handle: nextHandle++, translation: desc.translation };
      bodies.set(body.handle, body);
      return body;
    },
    createCollider(desc, body) {
      const collider = { handle: nextHandle++, body, desc };
      colliders.set(collider.handle, collider);
      return collider;
    },
    getRigidBody: (handle) => bodies.get(handle) ?? null,
    getCollider: (handle) => colliders.get(handle) ?? null,
    removeRigidBody(body) {
      bodies.delete(body.handle);
      for (const [h, col] of colliders) {
        if (col.body === body) colliders.delete(h);
      }
    },
    bodyCount: () => bodies.size,
  };

  return {
    world,
    restore() {
      rapier.RigidBodyDesc = previousRigidBodyDesc;
      rapier.ColliderDesc = previousColliderDesc;
      rapier.CoefficientCombineRule = previousCombineRule;
      rapier.TriMeshFlags = previousTriMeshFlags;
    },
  };
}

describe("Slickrock Divide level & Moab canyon environment", () => {
  it("preserves the approved cap shape, ~3.2 m banked shoulders, and flat approaches", () => {
    const cap = buildSlickrockCap();
    expect(cap.positions).toBeInstanceOf(Float32Array);
    expect(cap.indices).toBeInstanceOf(Uint32Array);
    expect(cap.positions.length).toBeGreaterThan(1500);
    expect(cap.rim.length).toBe(48);

    const center = sampleSlickrockCapSurface(0, 0);
    expect(center.onCap).toBe(true);
    expect(center.y).toBeCloseTo(0, 5);

    const northApproach = sampleSlickrockCapSurface(0, -27);
    const southApproach = sampleSlickrockCapSurface(0, 27);
    expect(northApproach.onCap).toBe(true);
    expect(southApproach.onCap).toBe(true);
    expect(Math.abs(northApproach.y)).toBeLessThan(0.25);
    expect(Math.abs(southApproach.y)).toBeLessThan(0.25);

    const westBank = sampleSlickrockCapSurface(-32, 0);
    const eastBank = sampleSlickrockCapSurface(32, 0);
    expect(westBank.onCap).toBe(true);
    expect(eastBank.onCap).toBe(true);
    expect(westBank.y).toBeGreaterThan(2.9);
    expect(westBank.y).toBeLessThanOrEqual(3.25);
    expect(eastBank.y).toBeGreaterThan(2.9);
    expect(eastBank.y).toBeLessThanOrEqual(3.25);

    for (const rv of cap.rim) {
      const sample = sampleSlickrockCapSurface(rv.x, rv.z);
      expect(sample.onCap).toBe(true);
      expect(rv.y).toBeCloseTo(sample.y, 3);
    }

    expect(sampleSlickrockCapSurface(45, 0).onCap).toBe(false);
    expect(sampleSlickrockCapSurface(0, 42).onCap).toBe(false);
  });

  it("keeps the canyon river road consistently East of the winding river channel", () => {
    for (let z = -220; z <= 220; z += 20) {
      const riverX = slickrockRiverX(z);
      const roadX = slickrockRoadX(z);
      expect(riverX).toBeGreaterThan(50);
      expect(roadX - riverX).toBeGreaterThan(13);
    }
  });

  it("builds vertical canyon depth (~460 ft), asymmetric La Sal range, finite geometry, and disposes cleanly", async () => {
    const rapier = await initRapier();
    const stub = makeRapierWorldStub(rapier);
    const scene = new THREE.Scene();
    const previousBackground = new THREE.Color(0x111111);
    scene.background = previousBackground;
    const config = cloneLevelConfig();
    const origThreshold = config.fall.yThreshold;
    const origRing = config.cart.spawnRingRadius;
    const origHole = config.record.centerHole;

    try {
      const level = initSlickrockDivide(scene, stub.world, config);

      expect(SLICKROCK_FALL_Y).toBe(-60.96);
      expect(SLICKROCK_BASIN_Y).toBe(-140);
      expect(SLICKROCK_FALL_Y - SLICKROCK_BASIN_Y).toBeGreaterThan(75);
      expect(config.fall.yThreshold).toBe(SLICKROCK_FALL_Y);
      expect(config.cart.spawnRingRadius).toBe(21);
      expect(config.record.centerHole.enabled).toBe(false);
      expect(level.pitInnerRadius).toBe(0);
      expect(level.recordColliderHandles).toHaveLength(1);
      expect(level.recordCollider.desc.flags).toBe(
        rapier.TriMeshFlags.FIX_INTERNAL_EDGES | rapier.TriMeshFlags.ORIENTED,
      );
      expect(level.recordCollider.desc.restitutionCombineRule).toBe(rapier.CoefficientCombineRule.Min);
      expect(level.aiHazards.arenaHalf).toBe(27);
      expect(level.aiHazards.isOnSurface(0, 0)).toBe(true);
      expect(level.aiHazards.isOnSurface(45, 0)).toBe(false);
      expect(level.aiHazards.sampleFloorY(32, 0)).toBeGreaterThan(2.9);

      const requiredNames = [
        "slickrock-arena-cap",
        "slickrock-butte-cliff",
        "slickrock-canyon-floor",
        "slickrock-river",
        "slickrock-river-road",
        "slickrock-pickup-truck",
        "slickrock-hero-arch",
        "slickrock-balanced-rock",
        "slickrock-fin-0",
        "slickrock-fin-3",
        "slickrock-castleton-spire",
        "slickrock-canyon-escarpment",
        "slickrock-distant-wash-butte",
        "slickrock-far-east-escarpment",
        "slickrock-west-canyon-horizon",
        "slickrock-lasal-mountains",
        "slickrock-tinajas",
        "slickrock-canyon-birds",
      ];
      for (const name of requiredNames) {
        expect(scene.getObjectByName(name), `expected ${name} in scene`).toBeDefined();
      }

      // Verify finite geometry across all scene meshes and check 460-ft basin depth.
      let basinMinY = Infinity;
      scene.traverse((obj) => {
        if (!obj.isMesh) return;
        const pos = obj.geometry?.getAttribute?.("position");
        if (!pos) return;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          expect(Number.isFinite(pos.getX(i))).toBe(true);
          expect(Number.isFinite(y)).toBe(true);
          expect(Number.isFinite(pos.getZ(i))).toBe(true);
          if (obj.name === "slickrock-canyon-floor" && y < basinMinY) basinMinY = y;
        }
      });
      expect(basinMinY).toBeLessThanOrEqual(SLICKROCK_BASIN_Y);

      // Directional asymmetry: La Sal Mountains stay on the East/ENE side and within camera far clip (600 m).
      const laSal = scene.getObjectByName("slickrock-lasal-mountains");
      const laSalPos = laSal.geometry.getAttribute("position");
      let laSalMaxY = -Infinity;
      for (let i = 0; i < laSalPos.count; i++) {
        const x = laSalPos.getX(i);
        const y = laSalPos.getY(i);
        const z = laSalPos.getZ(i);
        expect(x).toBeGreaterThan(150);
        expect(Math.hypot(x, z)).toBeLessThan(560);
        if (y > laSalMaxY) laSalMaxY = y;
      }
      expect(laSalMaxY).toBeGreaterThan(80);

      // Opposite West side owns open canyon mesas with x < 0.
      for (let mi = 0; mi < 5; mi++) {
        const mesa = scene.getObjectByName(`slickrock-west-mesa-${mi}`);
        expect(mesa).toBeDefined();
        expect(mesa.position.x).toBeLessThan(-180);
      }

      // Dynamic update animates pickup truck along the river road.
      const truck = scene.getObjectByName("slickrock-pickup-truck");
      level.update(0);
      const truckStartZ = truck.position.z;
      expect(truck.position.y).toBeCloseTo(SLICKROCK_BASIN_Y + 0.56, 2);
      expect(Math.abs(truck.position.x - (slickrockRoadX(truckStartZ) + 0.85))).toBeLessThan(0.01);
      level.update(4000);
      expect(truck.position.z).not.toBeCloseTo(truckStartZ, 1);

      // Rock crawlers stay on flat mesa tops and move; birds are articulated and face their flight path.
      const crawlers = scene.getObjectByName("slickrock-rock-crawlers");
      expect(crawlers.children.length).toBeGreaterThanOrEqual(6);
      const mesaTops = [];
      for (let mi = 0; mi < 5; mi++) {
        const mesa = scene.getObjectByName(`slickrock-west-mesa-${mi}`);
        mesaTops.push({ x: mesa.position.x, z: mesa.position.z });
      }
      for (const jeep of crawlers.children) {
        expect(Number.isFinite(jeep.position.x + jeep.position.y + jeep.position.z)).toBe(true);
        expect(jeep.position.y).toBeGreaterThan(SLICKROCK_BASIN_Y + 100);
        expect(jeep.children.length).toBeGreaterThan(15);
      }
      const jeepStart = crawlers.children.map((j) => j.position.clone());
      level.update(30000);
      crawlers.children.forEach((j, i) => {
        expect(j.position.distanceTo(jeepStart[i])).toBeGreaterThan(1);
        const near = mesaTops.some((m) => Math.hypot(j.position.x - m.x, j.position.z - m.z) < 80)
          || Math.hypot(j.position.x - 200, j.position.z - 172) < 30;
        expect(near).toBe(true);
      });
      const flock = scene.getObjectByName("slickrock-canyon-birds");
      expect(flock.children).toHaveLength(8);
      level.update(10000);
      for (const bird of flock.children) {
        expect(bird.children.length).toBeGreaterThanOrEqual(6);
        const heading = new THREE.Vector3(0, 0, 1).applyEuler(bird.rotation);
        const before = bird.position.clone();
        level.update(10250);
        const moved = bird.position.clone().sub(before).setY(0).normalize();
        heading.setY(0).normalize();
        expect(moved.dot(heading)).toBeGreaterThan(0.8);
        level.update(10000);
      }

      // Quality tier scaling downshifts instanced foliage/boulders cleanly.
      const boulders = scene.getObjectByName("slickrock-talus-boulders");
      const fullBoulders = boulders.count;
      level.applyQualityTier(QUALITY_KNOBS.low);
      expect(boulders.count).toBeLessThan(fullBoulders);
      level.applyQualityTier(QUALITY_KNOBS.high);
      expect(boulders.count).toBe(fullBoulders);

      // Dispose removes scene children, physics bodies, and restores config cleanly.
      level.dispose();
      expect(scene.children).toHaveLength(0);
      expect(scene.background).toBe(previousBackground);
      expect(config.fall.yThreshold).toBe(origThreshold);
      expect(config.cart.spawnRingRadius).toBe(origRing);
      expect(config.record.centerHole).toBe(origHole);
      expect(stub.world.bodyCount()).toBe(0);
    } finally {
      stub.restore();
    }
  }, 15_000);
});
