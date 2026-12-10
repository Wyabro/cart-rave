import { describe, expect, it } from "vitest";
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
import { distantSilhouette } from "../../src/levels/slickrockArt.js";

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
    }
    // The archetypes must not all be the same shape, or the horizon is one rank again.
    expect(rowCounts.size).toBeGreaterThan(1);
    // Deterministic for a given stream, and kind wraps instead of throwing.
    const a = distantSilhouette(2, { height: 60, radius: 40, rand: () => 0.5 });
    const b = distantSilhouette(2, { height: 60, radius: 40, rand: () => 0.5 });
    expect(a).toEqual(b);
    expect(distantSilhouette(-1, { height: 60, radius: 40, rand: () => 0.5 }).rows)
      .toEqual(distantSilhouette(3, { height: 60, radius: 40, rand: () => 0.5 }).rows);
  });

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
        "slickrock-tinajas",
        "slickrock-canyon-birds",
      ];
      for (const name of requiredNames) {
        expect(scene.getObjectByName(name), `expected ${name} in scene`).toBeDefined();
      }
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
      expect(captureUniforms(river.material, THREE.ShaderLib.standard).uSlickrockSun.value).toBe(SLICKROCK_SUN_DIR);
      expect(river.material.customProgramCacheKey()).toBe("slickrock-river-current");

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

      // Beyond the sculpted canyon walls, every opening looks out over continuous desert.
      const desert = scene.getObjectByName("slickrock-far-east-escarpment");
      const down = new THREE.Vector3(0, -1, 0);
      const ray = new THREE.Raycaster();
      for (const azimuth of [0.68, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        for (const radius of [535, 755, 1050]) {
          ray.set(new THREE.Vector3(radius * Math.cos(azimuth), 50, radius * Math.sin(azimuth)), down);
          expect(ray.intersectObject(desert)[0]).toBeDefined();
        }
      }
      // The extension stays below the water and road as both routes leave the canyon.
      for (const z of [-550, 550]) {
        for (const x of [slickrockRiverX(z), slickrockRoadX(z)]) {
          ray.set(new THREE.Vector3(x, 50, z), down);
          expect(ray.intersectObject(desert)[0]?.point.y).toBeLessThan(SLICKROCK_BASIN_Y - 1.35);
        }
      }

      const formations = scene.getObjectByName("slickrock-formations");
      const scarp = scene.getObjectByName("slickrock-canyon-escarpment");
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

      // Directional asymmetry: La Sal Mountains stay on the East/ENE side and within camera far clip (600 m).
      const laSal = scene.getObjectByName("slickrock-lasal-mountains");
      const laSalPos = laSal.geometry.getAttribute("position");
      const alpineUniforms = captureUniforms(laSal.material, THREE.ShaderLib.basic);
      expect(alpineUniforms.uSlickrockSun.value).toBe(SLICKROCK_SUN_DIR);
      expect(alpineUniforms.uAlpineGrain.value.format).toBe(THREE.RedFormat);
      expect(laSal.material.side).toBe(THREE.FrontSide);
      expect(laSal.geometry.index.count / 3).toBeLessThan(28_000);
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
        expect(mesa.userData.bounds.isEmpty()).toBe(false);
      }

      // Dynamic update animates pickup truck along the river road.
      const truck = scene.getObjectByName("slickrock-pickup-truck");
      level.update(0);
      const truckStartZ = truck.position.z;
      const walker = scene.getObjectByName("slickrock-highline-walker");
      const webbing = scene.getObjectByName("slickrock-highline-webbing").geometry.getAttribute("position");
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

      // Include the three cacti as one batch alongside the existing 38 arena draws.
      let drawCalls = 0;
      scene.traverseVisible((obj) => {
        if ((obj.isMesh || obj.isLineSegments) && obj.count !== 0) {
          drawCalls += 1;
        }
      });
      expect(drawCalls).toBeLessThanOrEqual(39);

      // Quality tier scaling downshifts instanced foliage/boulders cleanly.
      const boulders = scene.getObjectByName("slickrock-talus-boulders");
      const fullBoulders = boulders.count;
      const birdBodies = scene.getObjectByName("slickrock-bird-bodies");
      const jeepBodies = scene.getObjectByName("slickrock-jeep-bodies");
      level.applyQualityTier(QUALITY_KNOBS.medium);
      expect(renderer.shadowMap).toEqual({ enabled: true, type: THREE.PCFShadowMap });
      expect(sun.shadow.mapSize.toArray()).toEqual([1024, 1024]);
      level.applyQualityTier(QUALITY_KNOBS.low);
      expect(boulders.count).toBeLessThan(fullBoulders);
      expect(birdBodies.count).toBe(4);
      expect(jeepBodies.visible).toBe(false);
      expect(truck.visible).toBe(false);
      expect(sun.castShadow).toBe(false);
      expect(renderer.shadowMap.enabled).toBe(false);
      level.applyQualityTier(QUALITY_KNOBS.high);
      expect(boulders.count).toBe(fullBoulders);
      expect(birdBodies.count).toBe(8);
      expect(jeepBodies.visible).toBe(true);
      expect(truck.visible).toBe(true);
      expect(sun.castShadow).toBe(true);
      expect(sun.shadow.mapSize.toArray()).toEqual([2048, 2048]);
      let disposed = 0;
      jeepBodies.addEventListener("dispose", () => disposed++);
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
      expect(disposed).toBe(4);
      expect(config.fall.yThreshold).toBe(origThreshold);
      expect(config.cart.spawnRingRadius).toBe(origRing);
      expect(config.record.centerHole).toBe(origHole);
      expect(stub.world.bodyCount()).toBe(0);
    } finally {
      stub.restore();
    }
  }, 15_000);
});
