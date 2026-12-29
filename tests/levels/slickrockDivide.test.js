import { describe, expect, it, vi } from "vitest";
import * as scene from "../../src/scene.js";
import * as THREE from "three";
import { CONFIG } from "../../src/config.js";
import { QUALITY_KNOBS } from "../../src/utils/qualityTiers.js";
import { initRapier } from "../../src/physics/rapierInstance.js";
import {
  SLICKROCK_BASIN_Y,
  SLICKROCK_FALL_Y,
  SLICKROCK_SUN_DIR,
  buildSlickrockCap,
  initSlickrockDivide,
  sampleSlickrockCapSurface,
  slickrockRiverX,
  slickrockRoadX,
} from "../../src/levels/slickrockDivide.js";
import { createCartDust, distantSilhouette, limitRockShadowInstances } from "../../src/levels/slickrockArt.js";

it("cuts only the distant tail of the shadow draw and restores the camera count", () => {
  const sun = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 30);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial(), 4);
  // One outside instance precedes an edge intersection. Preserve both and their order.
  [0, 20, 5.8, 40].forEach((x, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, -4)));
  limitRockShadowInstances(mesh);
  for (const count of [2, 4, 1, 4]) {
    mesh.count = count;
    mesh.onBeforeShadow(null, mesh, null, sun);
    expect(mesh.count).toBe(Math.min(count, 3));
    mesh.onAfterShadow();
    expect(mesh.count).toBe(count);
  }
});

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
    cylinder: () => ({
      setTranslation() { return this; },
      setFriction() { return this; },
      setFrictionCombineRule() { return this; },
      setRestitution() { return this; },
      setRestitutionCombineRule() { return this; },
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
    colliderCount: () => colliders.size,
    colliderDescriptions: () => Array.from(colliders.values(), ({ desc }) => desc),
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

function inspectFinJoins(scene, formations) {
  const { position } = formations.geometry.attributes;
  const indices = formations.geometry.index.array;
  const bench = scene.getObjectByName("slickrock-fins-bench").position;
  const links = new Map();
  // Keep the directed triangle edges around the bench, down past the fin roots.
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (Math.abs(position.getX(a) - bench.x) > 50 || Math.abs(position.getZ(a) - bench.z) > 50
      || Math.max(position.getY(a), position.getY(b), position.getY(c)) < -25) continue;
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      if (!links.has(from)) links.set(from, []);
      links.get(from).push(to);
    }
  }
  // Seed each blade from above. A buried, disconnected foot can look solid on a raycast.
  const crowns = Array.from({ length: 4 }, (_, i) => {
    const { x, z } = scene.getObjectByName(`slickrock-fin-${i}`).position;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 40, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(formations)[0];
    expect(hit?.point.y, `fin ${i} crown`).toBeGreaterThan(0);
    return hit.face.a;
  });
  const connected = new Set([crowns[0]]);
  let unpaired = 0;
  for (const from of connected) {
    const adjacent = links.get(from);
    for (const [index, to] of adjacent.entries()) {
      connected.add(to);
      // Ignore the cut through the pedestal. Every higher edge needs
      // exactly one forward face and one reverse face.
      if (Math.min(position.getY(from), position.getY(to)) <= -15) continue;
      if (adjacent.indexOf(to) !== index || !links.get(to).includes(from)) unpaired++;
    }
  }
  return {
    connectedCrowns: new Set(crowns.filter(i => connected.has(i))).size,
    reachesPedestal: [...connected].some(i => position.getY(i) < -18),
    unpairedEdges: unpaired,
  };
}

function expectWeldedArchCrest(geometry, bounds) {
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const indices = geometry.index.array;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const edges = new Map();
  const points = new Set();
  for (let i = 0; i < indices.length; i += 3) {
    const start = indices[i];
    const next = indices[i + 1];
    const end = indices[i + 2];
    if (!bounds.containsPoint(a.fromBufferAttribute(positions, start))
      || !bounds.containsPoint(b.fromBufferAttribute(positions, next))
      || !bounds.containsPoint(c.fromBufferAttribute(positions, end))) continue;

    expect(b.sub(a).cross(c.sub(a)).lengthSq()).toBeGreaterThan(1e-8);
    for (const [from, to] of [[start, next], [next, end], [end, start]]) {
      // The lower cut through the pedestal has open edges. The crest and
      // both pier rings sit above it and must have two opposing faces.
      if (Math.min(positions.getY(from), positions.getY(to)) < -15) continue;
      const key = from < to ? `${from}:${to}` : `${to}:${from}`;
      const edge = edges.get(key) ?? { faces: 0, winding: 0 };
      edge.faces++;
      edge.winding += from < to ? 1 : -1;
      edges.set(key, edge);
      points.add(from);
      points.add(to);
    }
  }
  expect(points.size).toBeGreaterThan(1000);
  for (const vertex of points) {
    expect(normal.fromBufferAttribute(normals, vertex).length()).toBeCloseTo(1, 5);
  }
  for (const [edge, faces] of edges) {
    expect(faces, `arch crest edge ${edge}`).toEqual({ faces: 2, winding: 0 });
  }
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

  it("gives the horizon silhouette archetypes whose profile rows stay ascending and finite", () => {
    // `buildFormation` walks these rows as stacked rings and relies on strictly ascending
    // heights: a flat or descending row inverts one side's winding and leaves a hole in the
    // merged formation mesh. NaN or a non-positive radius silently collapses the ring too,
    // and both are invisible to `npm run qa` without this.
    let seed = 7;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const rowCounts = new Set();
    for (let kind = 0; kind < 4; kind += 1) {
      const shape = distantSilhouette(kind, { height: 60, radius: 40, rand });
      rowCounts.add(shape.rows.length);
      expect(shape.stretchZ).toBeGreaterThan(0);
      expect(shape.flute).toBeGreaterThan(0);
      let previousHeight = -Infinity;
      for (const [height, radius] of shape.rows) {
        expect(Number.isFinite(height)).toBe(true);
        expect(Number.isFinite(radius)).toBe(true);
        expect(radius).toBeGreaterThan(0);
        expect(height).toBeGreaterThan(previousHeight);
        previousHeight = height;
      }
      expect(shape.rows.at(-1)[0]).toBeCloseTo(60, 5);
      const crest = shape.rows.at(-1)[1];
      const heights = [
        shape.crestRelief(-crest, 0),
        shape.crestRelief(crest, 0),
        shape.crestRelief(0, crest * shape.stretchZ),
      ];
      expect(heights.every((y) => Number.isFinite(y) && Math.abs(y) < 12)).toBe(true);
      expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(2);
    }
    // The archetypes must not all be the same shape, or the horizon is one rank again.
    expect(rowCounts.size).toBeGreaterThan(1);
    // Deterministic for a given stream, and kind wraps instead of throwing.
    const a = distantSilhouette(2, { height: 60, radius: 40, rand: () => 0.5 });
    const b = distantSilhouette(2, { height: 60, radius: 40, rand: () => 0.5 });
    expect(a.rows).toEqual(b.rows);
    expect(a.stretchZ).toBe(b.stretchZ);
    expect(a.crestRelief(-12, 2)).toBe(b.crestRelief(-12, 2));
    expect(distantSilhouette(-1, { height: 60, radius: 40, rand: () => 0.5 }).rows)
      .toEqual(distantSilhouette(3, { height: 60, radius: 40, rand: () => 0.5 }).rows);
  });

  it("raises short dust puffs only from moving carts on the cap", () => {
    const dust = createCartDust(sampleSlickrockCapSurface);
    const cart = { mesh: new THREE.Object3D(), hopAirborne: false };
    cart.mesh.position.y = 1.2;
    dust.update(0, [null, cart]);
    dust.update(0.1, [cart]);
    expect(dust.mesh.visible).toBe(false);
    cart.mesh.position.z = 1;
    dust.update(0.2, [cart]);
    expect(dust.mesh.visible).toBe(true);
    expect(dust.chips.count).toBe(0);
    const { position, birth } = dust.mesh.geometry.attributes;
    expect(position.getX(0)).toBeCloseTo(-.76);
    expect(position.getX(2)).toBeCloseTo(.76);
    expect(position.getZ(0)).toBeCloseTo(1.38);
    expect(position.getZ(2)).toBeCloseTo(1.38);
    const snapshot = birth.array.slice();
    cart.hopAirborne = true;
    cart.mesh.position.z = 2;
    dust.update(.3, [cart]);
    cart.hopAirborne = false;
    cart.mesh.position.z = 3;
    dust.update(.4, [cart]);
    expect(birth.array).toEqual(snapshot);
    dust.update(0.79, []);
    expect(dust.mesh.visible).toBe(false);
    cart.mesh.position.set(0, 5, 2);
    dust.update(0.89, [cart]);
    expect(dust.mesh.visible).toBe(false);
    dust.mesh.geometry.dispose();
    dust.mesh.material.dispose();
    dust.chips.dispose();
    dust.chips.geometry.dispose();
    dust.chips.material.dispose();
  });

  it("uses a sized quad per WebGPU puff and keeps wheel positions separate from its corners", async () => {
    const tsl = await import("../../src/webgpu/redRockSundialTsl.js");
    const backend = vi.spyOn(scene, "getWebGpuTsl").mockReturnValue(tsl);
    try {
      const dust = createCartDust(sampleSlickrockCapSurface);
      const cart = { mesh: new THREE.Object3D(), hopAirborne: false };
      cart.mesh.position.y = 1.2;
      const geo = dust.mesh.geometry;
      expect(dust.mesh.isMesh).toBe(true);
      expect(geo.attributes.position.count).toBe(4);
      expect(geo.attributes.birth.isInstancedBufferAttribute).toBe(true);
      expect(geo.attributes.puffOrigin.count).toBe(geo.instanceCount);
      dust.update(0, [cart]);
      cart.mesh.position.z = 1;
      dust.update(0.1, [cart]);
      expect(geo.attributes.puffOrigin.getZ(0)).toBeCloseTo(1.38);
      expect(geo.attributes.position.getZ(0)).toBe(0);
      expect(geo.attributes.birth.getX(0)).toBeCloseTo(.034);
      geo.dispose();
      dust.mesh.material.dispose();
      dust.chips.dispose();
      dust.chips.geometry.dispose();
      dust.chips.material.dispose();
    } finally {
      backend.mockRestore();
    }
  });

  it("scales dust with speed, slip, quality and reduced motion", () => {
    function count(speed, sideways = false, density = 1, reducedMotion = false) {
      const dust = createCartDust(sampleSlickrockCapSurface, { reducedMotion });
      dust.applyQualityTier({ dustMul: density });
      const cart = { mesh: new THREE.Object3D(), hopAirborne: false };
      cart.mesh.position.y = 1.2;
      for (let i = 0; i <= 60; i++) {
        cart.mesh.position[sideways ? "x" : "z"] = speed * i / 60;
        dust.update(i / 60, [cart]);
      }
      if (sideways && !reducedMotion && density === 1) expect(dust.chips.count).toBeGreaterThan(0);
      else expect(dust.chips.count).toBe(0);
      dust.update(2, []);
      expect(dust.chips.count).toBe(0);
      dust.chips.dispose();
      dust.chips.geometry.dispose();
      dust.chips.material.dispose();
      const emitted = dust.mesh.geometry.attributes.birth.array.filter(t => t >= 0).length;
      dust.mesh.geometry.dispose();
      dust.mesh.material.dispose();
      return emitted;
    }
    expect(count(14)).toBeGreaterThan(count(5));
    expect(count(5, true)).toBeGreaterThan(count(5));
    expect(count(14, false, 0.4)).toBeLessThan(count(14));
    expect(count(14, true, 1, true)).toBe(0);
    expect(count(14, true, .5)).toBeGreaterThan(0);
  });

  it("buries irregular talus toes and leaves both route ribbons clear", async () => {
    const rapier = await initRapier();
    const stub = makeRapierWorldStub(rapier);
    const scene = new THREE.Scene();
    try {
      const level = initSlickrockDivide(scene, stub.world, cloneLevelConfig());
      try {
        const basin = scene.getObjectByName("slickrock-canyon-floor");
        const formations = scene.getObjectByName("slickrock-formations");
        const scarp = scene.getObjectByName("slickrock-canyon-escarpment");
        const positions = scarp.geometry.getAttribute("position");
        const normals = scarp.geometry.getAttribute("normal");
        const ray = new THREE.Raycaster();
        const down = new THREE.Vector3(0, -1, 0);
        const normal = new THREE.Vector3();
        const segments = 384;
        const apronWidths = [];
        for (let i = 0; i < segments; i += 6) {
          ray.set(new THREE.Vector3(positions.getX(i), -107, positions.getZ(i)), down);
          const ground = ray.intersectObject(basin)[0]?.point.y;
          expect(positions.getY(i)).toBeLessThan(ground - 1);
          const crest = i + 4 * segments;
          apronWidths.push(Math.hypot(positions.getX(crest), positions.getZ(crest))
            - Math.hypot(positions.getX(i), positions.getZ(i)));
          for (let row = 0; row < 6; row++) {
            expect(normal.fromBufferAttribute(normals, i + row * segments).length()).toBeCloseTo(1, 5);
          }
        }
        expect(Math.max(...apronWidths) - Math.min(...apronWidths)).toBeGreaterThan(9);

        for (let z = -240; z <= 240; z += 6) {
          for (const [center, edge, height] of [
            [slickrockRiverX(z), 5.7, -141.35],
            [slickrockRoadX(z), 1.95, -139.48],
          ]) {
            for (const offset of [-edge, 0, edge]) {
              ray.set(new THREE.Vector3(center + offset, -105, z), down);
              const hit = ray.intersectObjects([formations, scarp])[0];
              expect(hit?.point.y ?? -Infinity, `route at x=${(center + offset).toFixed(1)}, z=${z}`).toBeLessThan(height);
            }
          }
        }

        const matrix = new THREE.Matrix4();
        const trunks = scene.getObjectByName("slickrock-trunks");
        const trunk = new THREE.Vector3();
        let bankTrees = 0;
        for (let i = 0; i < trunks.count; i++) {
          trunks.getMatrixAt(i, matrix);
          trunk.setFromMatrixPosition(matrix);
          if (trunk.y > SLICKROCK_BASIN_Y + 6) continue;
          bankTrees++;
          expect(Math.abs(trunk.x - slickrockRiverX(trunk.z))).toBeGreaterThan(9);
          expect(Math.abs(trunk.x - slickrockRoadX(trunk.z))).toBeGreaterThan(4);
        }
        expect(bankTrees).toBeGreaterThan(0);

        const boulders = scene.getObjectByName("slickrock-talus-boulders");
        const stone = new THREE.Vector3();
        level.applyQualityTier(QUALITY_KNOBS.low);
        let visibleFanStones = 0;
        for (let i = 0; i < boulders.count; i++) {
          boulders.getMatrixAt(i, matrix);
          stone.setFromMatrixPosition(matrix);
          if (stone.y < -138.5 || stone.y > -120) continue;
          const margin = Math.max(slickrockRiverX(stone.z) - 12 - stone.x, stone.x - slickrockRoadX(stone.z) - 6);
          expect(margin).toBeGreaterThan(5);
          visibleFanStones++;
        }
        expect(visibleFanStones).toBeGreaterThan(8);

        const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
        scarp.material.onBeforeCompile(shader, {});
        expect(scarp.material.customProgramCacheKey()).toBe("slickrock-geo-talus");
        expect(shader.fragmentShader).toContain("float talusRelief");
        expect(shader.fragmentShader).toContain("canyonAerialPerspective(outgoingLight, canyonPoint)");
        expect(shader.uniforms.uMacroMap.value.image.width).toBe(1024);
        expect(stub.world.colliderCount()).toBe(5);
      } finally {
        level.dispose();
      }
    } finally {
      stub.restore();
    }
  }, 15_000);

  it("builds vertical canyon depth (~460 ft), asymmetric La Sal range, finite geometry, and disposes cleanly", async () => {
    const rapier = await initRapier();
    const stub = makeRapierWorldStub(rapier);
    const scene = new THREE.Scene();
    const previousBackground = new THREE.Color(0x111111);
    scene.background = previousBackground;
    const previousFog = new THREE.FogExp2(0x445566, 0.003);
    const previousEnvironment = new THREE.Texture();
    scene.fog = previousFog;
    scene.environment = previousEnvironment;
    scene.environmentIntensity = 0.72;
    const renderer = { shadowMap: { enabled: false, type: THREE.BasicShadowMap } };
    const config = cloneLevelConfig();
    const origThreshold = config.fall.yThreshold;
    const origRing = config.cart.spawnRingRadius;
    const origHole = config.record.centerHole;

    try {
      const level = initSlickrockDivide(scene, stub.world, config, { renderer });

      expect(SLICKROCK_FALL_Y).toBe(-60.96);
      expect(SLICKROCK_BASIN_Y).toBe(-140);
      expect(SLICKROCK_FALL_Y - SLICKROCK_BASIN_Y).toBeGreaterThan(75);
      expect(config.fall.yThreshold).toBe(SLICKROCK_FALL_Y);
      expect(config.cart.spawnRingRadius).toBe(21);
      expect(config.record.centerHole.enabled).toBe(false);
      expect(level.pitInnerRadius).toBe(0);
      expect(level.recordColliderHandles).toHaveLength(1);
      expect(stub.world.colliderCount()).toBe(5); // Cap, tower, and three cacti.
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
        "slickrock-arena-cacti",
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
        "slickrock-highline-webbing",
        "slickrock-highline-walker",
        "slickrock-base-jumpers",
        "slickrock-base-canopies",
        "slickrock-river-rafts",
        "slickrock-raft-crews",
        "slickrock-raft-paddles",
        "slickrock-canyon-birds",
        "slickrock-cart-dust",
      ];
      for (const name of requiredNames) {
        expect(scene.getObjectByName(name), `expected ${name} in scene`).toBeDefined();
      }
      expect(scene.getObjectByName("slickrock-tinajas")).toBeUndefined();
      const floor = scene.getObjectByName("slickrock-arena-cap");
      expect(scene.getObjectByName("slickrock-arena-cacti").count).toBe(3);
      expect(level.aiHazards.circularKeepOuts).toHaveLength(3);
      const cap = buildSlickrockCap();
      expect(floor.geometry.getAttribute("position").array).toEqual(cap.positions);
      expect(floor.geometry.index.array).toEqual(cap.indices);

      const tower = scene.getObjectByName("slickrock-butte-cliff");
      const towerPositions = tower.geometry.getAttribute("position");
      const lipWeights = tower.geometry.getAttribute("towerLip");
      const rimPoint = new THREE.Vector3();
      const skinPoint = new THREE.Vector3();
      for (let i = 0; i < cap.rim.length; i++) {
        for (let step = 0; step < 3; step++) {
          const vertex = 3 * i + step;
          rimPoint.copy(cap.rim[i]).lerp(cap.rim[(i + 1) % cap.rim.length], step / 3);
          expect(skinPoint.fromBufferAttribute(towerPositions, vertex).distanceTo(rimPoint)).toBeLessThan(0.00001);
          expect(lipWeights.getX(vertex)).toBe(1);
        }
      }
      expect(lipWeights.getX(lipWeights.count - 1)).toBe(0);

      const [, cliffCollider] = stub.world.colliderDescriptions();
      expect(cliffCollider.restitution).toBe(0.82);
      expect(cliffCollider.friction).toBe(0.08);
      const ringSize = cap.rim.length * 3;
      const coarseRows = cliffCollider.vertices.length / (ringSize * 3);
      const subdivisions = (towerPositions.count / ringSize - 1) / (coarseRows - 1);
      const towerNormals = tower.geometry.getAttribute("normal");
      const towerColor = tower.geometry.getAttribute("color");
      const normal = new THREE.Vector3();
      for (let vertex = 0; vertex < towerPositions.count; vertex++) {
        expect(normal.fromBufferAttribute(towerNormals, vertex).length()).toBeCloseTo(1, 5);
        if (towerPositions.getY(vertex) < SLICKROCK_FALL_Y) continue;
        const row = Math.floor(vertex / ringSize);
        const column = vertex % ringSize;
        const from = 3 * (Math.floor(row / subdivisions) * ringSize + column);
        const to = from + ringSize * 3;
        const blend = (row % subdivisions) / subdivisions;
        const rough = cliffCollider.vertices;
        const x = THREE.MathUtils.lerp(rough[from], rough[to], blend);
        const z = THREE.MathUtils.lerp(rough[from + 2], rough[to + 2], blend);
        const offset = Math.hypot(towerPositions.getX(vertex), towerPositions.getZ(vertex)) - Math.hypot(x, z);
        // Round the pre-pass 1.4237 m maximum out by a millimetre for float noise.
        expect(Math.abs(offset)).toBeLessThan(1.425);
      }
      for (const cliffRow of [6, 11]) {
        const start = cliffRow * subdivisions * ringSize;
        const red = Array.from({ length: ringSize }, (_, i) => towerColor.getX(start + i));
        expect(Math.max(...red) - Math.min(...red)).toBeGreaterThan(0.25);
      }

      const sun = scene.getObjectByName("slickrock-sun");
      const sky = scene.getObjectByName("slickrock-sky-dome");
      expect(sun.position.clone().normalize().distanceTo(SLICKROCK_SUN_DIR)).toBeLessThan(1e-10);
      expect(sky.material.uniforms.sunDir.value).toBe(SLICKROCK_SUN_DIR);
      expect(scene.environment.mapping).toBe(THREE.EquirectangularReflectionMapping);
      expect(scene.fog).not.toBe(previousFog);
      const captureUniforms = (material, source) => {
        const shader = { ...source, uniforms: {} };
        material.onBeforeCompile(shader, renderer);
        return shader.uniforms;
      };
      const rockUniforms = captureUniforms(floor.material, THREE.ShaderLib.standard);
      expect(rockUniforms.uMacroMap.value.image.width).toBe(1024);
      expect(rockUniforms.uMicroMap.value.image.width).toBe(256);
      const river = scene.getObjectByName("slickrock-river");
      const current = captureUniforms(river.material, THREE.ShaderLib.standard);
      expect(current.uSlickrockSun.value).toBe(SLICKROCK_SUN_DIR);
      const map = current.uCurrentMap.value;
      expect(map.wrapS).toBe(THREE.RepeatWrapping);
      expect(map.wrapT).toBe(THREE.RepeatWrapping);
      expect(map.generateMipmaps).toBe(true);
      expect(map.minFilter).toBe(THREE.LinearMipmapLinearFilter);
      expect(river.material.customProgramCacheKey()).toBe("slickrock-river-current");

      // Verify finite geometry across all scene meshes and check 460-ft basin depth.
      let basinMinY = Infinity;
      scene.traverse((obj) => {
        if (!obj.isMesh) return;
        const pos = obj.geometry?.getAttribute?.("position");
        if (!pos) return;
        // One check per mesh: three per vertex added seconds.
        let broken = 0;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(y) || !Number.isFinite(pos.getZ(i))) broken++;
          if (obj.name === "slickrock-canyon-floor" && y < basinMinY) basinMinY = y;
        }
        expect(broken, `${obj.name} has vertices that are not finite`).toBe(0);
      });
      expect(basinMinY).toBeLessThanOrEqual(SLICKROCK_BASIN_Y);

      // Beyond the sculpted canyon walls, every opening looks out over continuous desert.
      // The far tier now stops at 412-518 m (last row radius per azimuth): past the 600 m far
      // plane nothing rasterises, so the old 535 / 755 / 1050 m samples were testing geometry
      // that no camera can see (FAR-BUDGET-1).
      const desert = scene.getObjectByName("slickrock-far-east-escarpment");
      const down = new THREE.Vector3(0, -1, 0);
      const ray = new THREE.Raycaster();
      for (const azimuth of [0.68, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        for (const radius of [430, 450, 460]) {
          ray.set(new THREE.Vector3(radius * Math.cos(azimuth), 50, radius * Math.sin(azimuth)), down);
          expect(ray.intersectObject(desert)[0]).toBeDefined();
        }
      }
      // The extension stays below the water and road as both routes leave the canyon. 460 m is
      // the far tier itself (the rim rows end near 410 m); 360/420 cover the near side.
      for (const z of [-360, 360, 420, 460]) {
        for (const x of [slickrockRiverX(z), slickrockRoadX(z)]) {
          ray.set(new THREE.Vector3(x, 50, z), down);
          expect(ray.intersectObject(desert)[0]?.point.y).toBeLessThan(SLICKROCK_BASIN_Y - 1.35);
        }
      }

      const formations = scene.getObjectByName("slickrock-formations");
      const scarp = scene.getObjectByName("slickrock-canyon-escarpment");
      // The northern mesa used to cut through both routes before the wrap.
      for (const z of [-510, -485, -460]) {
        for (const x of [slickrockRiverX(z), slickrockRoadX(z)]) {
          ray.set(new THREE.Vector3(x, 60, z), down);
          expect(ray.intersectObject(formations)[0]?.point.y ?? -Infinity).toBeLessThan(-141.35);
        }
      }
      // The lower aprons must stay under the water and road through the gorge.
      for (let z = -220; z <= 220; z += 20) {
        for (const [x, height] of [[slickrockRiverX(z), -141.35], [slickrockRoadX(z), -139.49]]) {
          ray.set(new THREE.Vector3(x, -105, z), down);
          const hit = ray.intersectObjects([formations, scarp])[0];
          expect(hit?.point.y ?? -Infinity, `route at x=${x.toFixed(1)}, z=${z}`).toBeLessThan(height);
        }
      }

      // A ray through the arch opening stays clear, with solid rock beneath it.
      const arch = scene.getObjectByName("slickrock-hero-arch");
      const { x: archX, z: archZ } = arch.position;
      const throughArch = new THREE.Vector3(Math.sin(0.58), 0, -Math.cos(0.58));
      const entrance = new THREE.Vector3(archX, 14, archZ).addScaledVector(throughArch, -35);
      ray.set(entrance, throughArch);
      ray.far = 50;
      expect(ray.intersectObject(formations)).toHaveLength(0);
      ray.set(new THREE.Vector3(archX, 16, archZ), down);
      const deck = ray.intersectObject(formations)[0]?.point.y;
      expect(deck).toBeGreaterThan(3);
      expect(deck).toBeLessThan(7);
      ray.far = Infinity;

      const crestBounds = arch.userData.bounds.clone().translate(arch.position).expandByScalar(0.001);
      expect(crestBounds.min.x).toBeGreaterThan(70);
      expect(crestBounds.max.y).toBeGreaterThan(30);
      expect(crestBounds.max.y).toBeLessThan(35);
      crestBounds.min.y = -31;
      expectWeldedArchCrest(formations.geometry, crestBounds);

      const laSal = scene.getObjectByName("slickrock-lasal-mountains");
      const alpineShader = { ...THREE.ShaderLib.basic, uniforms: {} };
      laSal.material.onBeforeCompile(alpineShader, renderer);
      const alpineUniforms = alpineShader.uniforms;
      const alpineGrain = alpineUniforms.uAlpineGrain.value;
      const repeatScene = new THREE.Scene();
      const repeat = initSlickrockDivide(repeatScene, stub.world, cloneLevelConfig(), { detailedDeck: true });
      try {
        const cactus = scene.getObjectByName("slickrock-arena-cacti").geometry;
        const detailed = repeatScene.getObjectByName("slickrock-arena-cacti").geometry;
        expect(detailed.index.count / 3).toBe(5 * 168 + 14 * 80);
        expect(detailed.attributes.position.array).toEqual(cactus.attributes.position.array);
        expect(detailed.attributes.color.array).not.toEqual(cactus.attributes.color.array);
        const wheels = repeatScene.getObjectByName("slickrock-jeep-wheels").geometry;
        expect(wheels.attributes.color.array).not.toEqual(
          scene.getObjectByName("slickrock-jeep-wheels").geometry.attributes.color.array,
        );
        const repeated = repeatScene.getObjectByName("slickrock-formations").geometry;
        for (const attribute of ["position", "normal", "color"]) {
          const first = formations.geometry.getAttribute(attribute).array;
          expect(repeated.getAttribute(attribute).array).toEqual(first);
        }
        expect(repeated.index.array).toEqual(formations.geometry.index.array);
        const repeatedScarp = repeatScene.getObjectByName("slickrock-canyon-escarpment").geometry;
        expect(repeatedScarp.getAttribute("position").array).toEqual(scarp.geometry.getAttribute("position").array);
        const repeatedBoulders = repeatScene.getObjectByName("slickrock-talus-boulders");
        expect(repeatedBoulders.instanceMatrix.array)
          .toEqual(scene.getObjectByName("slickrock-talus-boulders").instanceMatrix.array);
        const repeatedTower = repeatScene.getObjectByName("slickrock-butte-cliff").geometry;
        expect(repeatedTower.getAttribute("position").array).toEqual(towerPositions.array);
        expect(repeatedTower.getAttribute("color").array).toEqual(towerColor.array);
        for (const name of ["slickrock-lasal-mountains", "slickrock-west-canyon-horizon"]) {
          const original = scene.getObjectByName(name);
          const repeated = repeatScene.getObjectByName(name);
          expect(repeated.geometry.attributes.position.array.every((v, i) => v === original.geometry.attributes.position.array[i])).toBe(true);
        }
        const repeatedAlpine = repeatScene.getObjectByName(laSal.name);
        const repeatedGrain = captureUniforms(repeatedAlpine.material, THREE.ShaderLib.basic).uAlpineGrain.value;
        expect(repeatedGrain.image.data.every((v, i) => v === alpineGrain.image.data[i])).toBe(true);
      } finally {
        repeat.dispose();
      }

      // Directional asymmetry: La Sal Mountains stay on the East/ENE side and within camera far clip (600 m).
      const laSalPos = laSal.geometry.getAttribute("position");
      const laSalNormals = laSal.geometry.getAttribute("normal");
      const laSalSnow = laSal.geometry.getAttribute("snow");
      expect(alpineUniforms.uSlickrockSun.value).toBe(SLICKROCK_SUN_DIR);
      expect(alpineGrain.format).toBe(THREE.RedFormat);
      expect(alpineGrain.colorSpace).toBe(THREE.NoColorSpace);
      expect(alpineGrain.image).toMatchObject({ width: 1024, height: 1024 });
      expect(alpineGrain.minFilter).toBe(THREE.LinearMipmapLinearFilter);
      expect(alpineGrain.anisotropy).toBeGreaterThan(1);
      expect(alpineShader.fragmentShader).toContain("#if SLICKROCK_ALPINE_SCREE");
      expect(alpineShader.fragmentShader).toContain("outgoingLight = canyonAerialPerspective(outgoingLight, canyonPoint)");
      expect(laSal.material.side).toBe(THREE.FrontSide);
      expect(laSal.geometry.index.count / 3).toBeLessThan(28_000);
      let laSalMaxY = -Infinity;
      for (let i = 0; i < laSalPos.count; i++) {
        const x = laSalPos.getX(i);
        const y = laSalPos.getY(i);
        const z = laSalPos.getZ(i);
        expect(x).toBeGreaterThan(150);
        expect(Math.hypot(x, z)).toBeLessThan(560);
        expect(Math.hypot(laSalNormals.getX(i), laSalNormals.getY(i), laSalNormals.getZ(i))).toBeCloseTo(1, 5);
        expect(laSalSnow.getX(i)).toBeGreaterThanOrEqual(0);
        expect(laSalSnow.getX(i)).toBeLessThanOrEqual(1);
        if (y > laSalMaxY) laSalMaxY = y;
      }
      expect(laSalMaxY).toBeGreaterThan(80);

      // Opposite West side owns open canyon mesas with x < 0.
      for (let mi = 0; mi < 5; mi++) {
        const mesa = scene.getObjectByName(`slickrock-west-mesa-${mi}`);
        expect(mesa).toBeDefined();
        expect(mesa.position.x).toBeLessThan(-180);
        expect(mesa.userData.bounds.isEmpty()).toBe(false);
      }

      // Dynamic update animates pickup truck along the river road.
      const truck = scene.getObjectByName("slickrock-pickup-truck");
      level.update(0);
      const truckStartZ = truck.position.z;
      const walker = scene.getObjectByName("slickrock-highline-walker");
      const webbing = scene.getObjectByName("slickrock-highline-webbing").geometry.getAttribute("position");
      // The boot in contact and the tether ring follow the rendered line,
      // including the two turns at the anchors.
      const boots = walker.skeleton.bones.filter(b => b.name === "sole");
      const ring = walker.skeleton.getBoneByName("ring");
      const point = new THREE.Vector3();
      expect(boots).toHaveLength(2);
      const direction = new THREE.Vector3().fromBufferAttribute(webbing, webbing.count - 4)
        .sub(new THREE.Vector3().fromBufferAttribute(webbing, 0)).normalize();
      const across = new THREE.Vector3(direction.z, 0, -direction.x);
      for (const ms of [3800, 11060, 53600, 54300, 54900, 82400, 145000, 158000]) {
        level.update(ms);
        walker.updateMatrixWorld(true);
        ring.getWorldPosition(point).sub(walker.position);
        expect(Math.abs(point.dot(across))).toBeLessThan(.001);
        const gaps = boots.map(boot => {
          boot.getWorldPosition(point);
          const f = (point.z - webbing.getZ(0)) / (webbing.getZ(webbing.count - 4) - webbing.getZ(0));
          const section = f * (webbing.count / 4 - 1);
          const j = Math.floor(section) * 4 + 2;
          return point.y - THREE.MathUtils.lerp(webbing.getY(j), webbing.getY(j + 4), section % 1);
        });
        expect(Math.abs(Math.min(...gaps))).toBeLessThan(.006);
      }
      level.update(128000);
      expect(current.riverFlow.value).toBe(0);
      level.update(0);
      const walkerStart = walker.position.clone();
      const lineStartY = webbing.getY(0);
      const lineEndY = webbing.getY(webbing.count - 4);
      expect(webbing.getY((webbing.count - 4) / 2)).toBeLessThan(lineStartY - 3);
      expect(truck.position.y).toBeCloseTo(SLICKROCK_BASIN_Y + 0.56, 2);
      expect(Math.abs(truck.position.x - (slickrockRoadX(truckStartZ) + 0.85))).toBeLessThan(0.01);
      level.update(4000);
      expect(truck.position.z).not.toBeCloseTo(truckStartZ, 1);
      expect(walker.position.distanceTo(walkerStart)).toBeGreaterThan(3);
      expect(webbing.getY(0)).toBe(lineStartY);
      expect(webbing.getY(webbing.count - 4)).toBe(lineEndY);

      const rafts = scene.getObjectByName("slickrock-river-rafts");
      const paddles = scene.getObjectByName("slickrock-raft-paddles");
      const paddlePose = new THREE.Matrix4();
      paddles.getMatrixAt(0, paddlePose);
      const instance = new THREE.Matrix4();
      function instancePosition(mesh, index) {
        mesh.getMatrixAt(index, instance);
        return new THREE.Vector3().setFromMatrixPosition(instance);
      }
      const raftStartZ = instancePosition(rafts, 0).z;
      const jumpers = scene.getObjectByName("slickrock-base-jumpers");
      const canopies = scene.getObjectByName("slickrock-base-canopies");
      // The blended spire must still meet the jumper's launch ledge.
      ray.set(new THREE.Vector3(160.5, -5, 71), down);
      expect(ray.intersectObject(formations)[0]?.point.y).toBeCloseTo(-10, 0);
      level.update(29_500);
      expect(canopies.count).toBe(0);
      const freefallY = instancePosition(jumpers, 0).y;
      level.update(30_900);
      expect(canopies.count).toBe(1);
      expect(instancePosition(jumpers, 0).y).toBeLessThan(freefallY);
      expect(rafts.count).toBe(3);
      expect(paddles.count).toBe(12);
      const flotilla = [0, 1, 2].map((index) => instancePosition(rafts, index));
      expect(flotilla[0].z).toBeGreaterThan(raftStartZ + 80);
      expect(flotilla[0].z - flotilla[1].z).toBeGreaterThan(20);
      expect(flotilla[1].z - flotilla[2].z).toBeGreaterThan(20);
      for (const raft of flotilla) expect(Math.abs(raft.x - slickrockRiverX(raft.z))).toBeLessThan(1.6);
      const nextPaddlePose = new THREE.Matrix4();
      paddles.getMatrixAt(0, nextPaddlePose);
      expect(nextPaddlePose.equals(paddlePose)).toBe(false);
      level.update(9000);
      expect(jumpers.count).toBe(3);
      expect(canopies.count).toBe(3);
      const gliders = [0, 1, 2].map((index) => instancePosition(canopies, index));
      expect(gliders[1].y - gliders[0].y).toBeGreaterThan(15);
      expect(gliders[2].y - gliders[1].y).toBeGreaterThan(15);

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
        expect(jeep.children.length).toBeGreaterThanOrEqual(2);
      }
      expect(scene.getObjectByName("slickrock-jeep-bodies")?.isInstancedMesh).toBe(true);
      expect(scene.getObjectByName("slickrock-jeep-wheels")?.isInstancedMesh).toBe(true);
      const jeepStart = crawlers.children.map((j) => j.position.clone());
      for (let ms = 0; ms < 100_000; ms += 500) {
        level.update(ms);
        for (const i of [0, 2]) {
          const distance = crawlers.children[i].position.distanceTo(crawlers.children[i + 1].position);
          expect(distance).toBeGreaterThan(8);
        }
      }
      level.update(30000);
      crawlers.children.forEach((j, i) => {
        expect(j.position.distanceTo(jeepStart[i])).toBeGreaterThan(1);
        const near = mesaTops.some((m) => Math.hypot(j.position.x - m.x, j.position.z - m.z) < 80)
          || Math.hypot(j.position.x - 200, j.position.z - 172) < 30;
        expect(near).toBe(true);
      });
      const flock = scene.getObjectByName("slickrock-canyon-birds");
      expect(flock.children).toHaveLength(8);
      expect(scene.getObjectByName("slickrock-bird-bodies")?.isInstancedMesh).toBe(true);
      expect(scene.getObjectByName("slickrock-bird-inner-wings")?.isInstancedMesh).toBe(true);
      expect(scene.getObjectByName("slickrock-bird-outer-wings")?.isInstancedMesh).toBe(true);
      level.update(10000);
      for (const bird of flock.children) {
        expect(bird.children.length).toBeGreaterThanOrEqual(2);
        const heading = new THREE.Vector3(0, 0, 1).applyEuler(bird.rotation);
        const before = bird.position.clone();
        level.update(10250);
        const moved = bird.position.clone().sub(before).setY(0).normalize();
        heading.setY(0).normalize();
        expect(moved.dot(heading)).toBeGreaterThan(0.8);
        level.update(10000);
      }

      // Cart dust uses one point batch, separate from the mesh budget.
      let drawCalls = 0;
      scene.traverseVisible((obj) => {
        if ((obj.isMesh || obj.isLineSegments) && obj.count !== 0) {
          drawCalls += 1;
        }
      });
      expect(drawCalls).toBeLessThanOrEqual(40);

      // Quality tier scaling downshifts instanced foliage/boulders cleanly.
      const boulders = scene.getObjectByName("slickrock-talus-boulders");
      const fullBoulders = boulders.count;
      const birdBodies = scene.getObjectByName("slickrock-bird-bodies");
      const jeepBodies = scene.getObjectByName("slickrock-jeep-bodies");
      const alpineHighKey = laSal.material.customProgramCacheKey();
      level.applyQualityTier(QUALITY_KNOBS.medium);
      expect(laSal.material.customProgramCacheKey()).toBe(alpineHighKey);
      expect(renderer.shadowMap).toEqual({ enabled: true, type: THREE.PCFShadowMap });
      expect(sun.shadow.mapSize.toArray()).toEqual([1024, 1024]);
      level.applyQualityTier(QUALITY_KNOBS.low);
      expect(laSal.material.defines.SLICKROCK_ALPINE_SCREE).toBe(0);
      expect(laSal.material.customProgramCacheKey()).not.toBe(alpineHighKey);
      expect(boulders.count).toBeLessThan(fullBoulders);
      const crowns = scene.getObjectByName("slickrock-cottonwoods");
      const trunks = scene.getObjectByName("slickrock-trunks");
      const roots = Array.from({ length: trunks.count }, (_, i) => instancePosition(trunks, i));
      expect(crowns.count).toBeGreaterThan(0);
      for (let i = 0; i < crowns.count; i++) {
        const crown = instancePosition(crowns, i);
        expect(roots.some(p => Math.hypot(p.x - crown.x, p.z - crown.z) < 4)).toBe(true);
      }
      expect(birdBodies.count).toBe(4);
      expect(jeepBodies.visible).toBe(false);
      expect(truck.visible).toBe(false);
      expect(sun.castShadow).toBe(false);
      expect(renderer.shadowMap.enabled).toBe(false);
      const baseRock = formations.geometry;
      const baseWall = scarp.geometry;
      const baseJoins = inspectFinJoins(scene, formations);
      level.applyQualityTier(QUALITY_KNOBS.high);
      const enhanced = formations.geometry;
      const welded = { connectedCrowns: 4, reachesPedestal: true, unpairedEdges: 0 };
      expect({ base: baseJoins, relief: inspectFinJoins(scene, formations) }).toEqual({ base: welded, relief: welded });
      expect(enhanced).not.toBe(baseRock);
      expect(scarp.geometry).not.toBe(baseWall);
      expect((enhanced.index.count + scarp.geometry.index.count) / 3).toBeLessThan(210000);
      for (const geo of [enhanced, scarp.geometry]) {
        for (const attr of ["position", "normal", "color"]) {
          expect(geo.attributes[attr].array.every(Number.isFinite)).toBe(true);
        }
      }
      ray.set(entrance, throughArch);
      ray.far = 50;
      expect(ray.intersectObject(formations)).toHaveLength(0);
      ray.far = Infinity;
      level.applyQualityTier(QUALITY_KNOBS.medium);
      expect(formations.geometry).toBe(baseRock);
      expect(scarp.geometry).toBe(baseWall);
      level.applyQualityTier(QUALITY_KNOBS.high);
      expect(formations.geometry).toBe(enhanced);
      expect(laSal.material.defines.SLICKROCK_ALPINE_SCREE).toBe(1);
      expect(laSal.material.customProgramCacheKey()).toBe(alpineHighKey);
      expect(boulders.count).toBe(fullBoulders);
      expect(birdBodies.count).toBe(8);
      expect(jeepBodies.visible).toBe(true);
      expect(truck.visible).toBe(true);
      expect(sun.castShadow).toBe(true);
      expect(sun.shadow.mapSize.toArray()).toEqual([2048, 2048]);
      let disposed = 0;
      jeepBodies.addEventListener("dispose", () => disposed++);
      walker.skeleton.computeBoneTexture();
      walker.skeleton.boneTexture.addEventListener("dispose", () => disposed++);
      map.addEventListener("dispose", () => disposed++);
      for (const { value } of [rockUniforms.uMacroMap, rockUniforms.uMicroMap, alpineUniforms.uAlpineGrain]) {
        value.addEventListener("dispose", () => disposed++);
      }

      // Dispose removes scene children, physics bodies, and restores config cleanly.
      level.dispose();
      expect(scene.children).toHaveLength(0);
      expect(scene.background).toBe(previousBackground);
      expect(scene.fog).toBe(previousFog);
      expect(scene.environment).toBe(previousEnvironment);
      expect(scene.environmentIntensity).toBe(0.72);
      expect(renderer.shadowMap).toEqual({ enabled: false, type: THREE.BasicShadowMap });
      expect(disposed).toBe(6);
      expect(config.fall.yThreshold).toBe(origThreshold);
      expect(config.cart.spawnRingRadius).toBe(origRing);
      expect(config.record.centerHole).toBe(origHole);
      expect(stub.world.bodyCount()).toBe(0);
    } finally {
      stub.restore();
    }
  // Builds the whole level twice, which a busy CI machine can take over 15 s to do.
  }, 30_000);
});
