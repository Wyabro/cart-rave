import * as THREE from "three";
import { dressCanyon } from "./slickrockArt.js";
import { RAPIER } from "../physics/rapierInstance.js";

export const SLICKROCK_BASIN_Y = -140; // ~460 ft below arena rim (0 m)
export const SLICKROCK_FALL_Y = -60.96; // 200 ft below arena floor

const ARENA_RX = 33;
const ARENA_RZ = 29;
const SHOULDER_PEAK_Y = 3.2;
const CONTOUR_INNER = 0.34;
const CONTOUR_EASE = 0.2;
const SLICKROCK_ROUTE_END_Z = 650;

/**
 * Closed-form height & membership on the approved Slickrock Divide cap surface.
 * Matches buildSlickrockCap() exactly without per-frame raycasts.
 *
 * @param {number} x
 * @param {number} z
 * @returns {{ y: number, onCap: boolean, fraction: number, angle: number }}
 */
export function sampleSlickrockCapSurface(x, z) {
  if (Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6) {
    return { y: 0, onCap: true, fraction: 0, angle: 0 };
  }
  const angle = Math.atan2(z / ARENA_RZ, x / ARENA_RX);
  const width = 1 + 0.035 * Math.cos(4 * angle + 0.35) + 0.024 * Math.sin(3 * angle);
  const fraction = Math.hypot(x / ARENA_RX, z / ARENA_RZ) / width;
  const onCap = fraction <= 1.005;
  if (fraction <= CONTOUR_INNER) {
    return { y: 0, onCap, fraction, angle };
  }
  const t = Math.min(1, (fraction - CONTOUR_INNER) / (1 - CONTOUR_INNER));
  const toe = Math.min(t, CONTOUR_EASE);
  const crest = Math.max(0, t - (1 - CONTOUR_EASE));
  const rise = (toe * toe) / (2 * CONTOUR_EASE) + Math.max(0, t - CONTOUR_EASE) - (crest * crest) / (2 * CONTOUR_EASE);
  const shoulderHeight = (SHOULDER_PEAK_Y * rise) / (1 - CONTOUR_EASE);
  const y = shoulderHeight * (Math.cos(angle) ** 4);
  return { y, onCap, fraction, angle };
}

/**
 * Winding centerline of the canyon river East of Slickrock Divide (meters).
 * @param {number} z
 * @returns {number}
 */
export function slickrockRiverX(z) {
  return 88 + 22 * Math.sin(z / 62) + 8 * Math.cos(z / 31) + 2.5 * Math.sin(z / 19);
}

/**
 * Winding centerline of the narrow two-lane canyon river road along the East bank.
 * @param {number} z
 * @returns {number}
 */
export function slickrockRoadX(z) {
  return slickrockRiverX(z) + 17 + 3.5 * Math.sin(z / 44);
}

// Concentric contours share vertices. The two lateral shoulders rise
// gradually outside the central fighting surface and level out at the lip.
export function buildSlickrockCap() {
  const positions = [0, 0, 0];
  const indices = [];
  const rim = [];
  const count = 48;
  const contours = [0.34, 0.39, 0.44, 0.50, 0.60, 0.70, 0.80, 0.86, 0.90, 0.95, 1];
  for (const [band, fraction] of contours.entries()) {
    const t = (fraction - contours[0]) / (1 - contours[0]);
    // Ease into and out of a steady grade across the middle of the climb.
    const ease = 0.2;
    const toe = Math.min(t, ease);
    const crest = Math.max(0, t - (1 - ease));
    const rise = toe * toe / (2 * ease) + Math.max(0, t - ease) - crest * crest / (2 * ease);
    const shoulderHeight = 3.2 * rise / (1 - ease);
    for (let i = 0; i < count; i++) {
      const angle = (i + 0.5) * Math.PI * 2 / count;
      const width = 1 + 0.035 * Math.cos(4 * angle + 0.35) + 0.024 * Math.sin(3 * angle);
      const x = 33 * width * Math.cos(angle) * fraction;
      const z = 29 * width * Math.sin(angle) * fraction;
      const y = shoulderHeight * Math.cos(angle) ** 4;
      positions.push(x, y, z);
      const a = 1 + band * count + i;
      const b = 1 + band * count + (i + 1) % count;
      if (band === 0) indices.push(0, b, a);
      else indices.push(a - count, b, a, a - count, b - count, b);
      if (fraction === 1) rim.push(new THREE.Vector3(x, y, z));
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), rim };
}

/**
 * Builds the 6-tier stratified sandstone butte cliff beneath the exact rim polyline
 * (144 angular segments: 3 subdivisions per rim edge so row 0 locks flush to the
 * collider edge without overhanging). Returns exact ledge sample points for junipers
 * and talus boulders.
 *
 * @param {THREE.Vector3[]} rim
 */
function buildButteCliff(rim) {
  const subdiv = 3;
  const ringLen = rim.length * subdiv;
  /** @type {Array<{ depth: number, scale: number, hex: number, shelfAmp?: number, lowerShelfAmp?: number, fluteAmp: number }>} */
  const tiers = [
    { depth: 0.0, scale: 1.0, hex: 0xe6bf98, fluteAmp: 0 },
    { depth: 0.65, scale: 0.992, hex: 0xd89f74, fluteAmp: 0.004 },
    { depth: 1.75, scale: 0.96, hex: 0x8e4b3a, fluteAmp: 0.012 },
    { depth: 5.8, scale: 0.974, hex: 0xc47752, fluteAmp: 0.022 },
    { depth: 13.8, scale: 0.946, hex: 0xaa573e, fluteAmp: 0.028 },
    { depth: 22.8, scale: 0.922, hex: 0x964835, fluteAmp: 0.026 },
    { depth: 25.0, scale: 1.038, hex: 0xd69b6f, shelfAmp: 0.075, fluteAmp: 0.02 },
    { depth: 27.6, scale: 1.048, hex: 0xbe7751, shelfAmp: 0.075, fluteAmp: 0.022 },
    { depth: 31.0, scale: 0.935, hex: 0x844337, fluteAmp: 0.024 },
    { depth: 43.5, scale: 0.916, hex: 0xa9583e, fluteAmp: 0.03 },
    { depth: 56.0, scale: 0.896, hex: 0x924a37, fluteAmp: 0.028 },
    { depth: 59.6, scale: 1.032, hex: 0xd49569, lowerShelfAmp: 0.07, fluteAmp: 0.022 },
    { depth: 63.6, scale: 1.052, hex: 0xb76f4b, lowerShelfAmp: 0.07, fluteAmp: 0.024 },
    { depth: 68.5, scale: 0.99, hex: 0x8c4b3d, fluteAmp: 0.026 },
    { depth: 86.0, scale: 1.18, hex: 0xa8644a, fluteAmp: 0.036 },
    { depth: 108.0, scale: 1.38, hex: 0xb67253, fluteAmp: 0.044 },
    { depth: 128.0, scale: 1.56, hex: 0xc07e5b, fluteAmp: 0.048 },
    { depth: 143.5, scale: 1.74, hex: 0xc48863, fluteAmp: 0.05 },
  ];

  const xyz = [];
  const rgb = [];
  const uvs = [];
  const indices = [];
  const upperLedgeSpots = [];
  const lowerLedgeSpots = [];
  const color = new THREE.Color();

  for (let row = 0; row < tiers.length; row++) {
    const tier = tiers[row];
    for (let i = 0; i < rim.length; i++) {
      const a = rim[i];
      const b = rim[(i + 1) % rim.length];
      for (let s = 0; s < subdiv; s++) {
        const f = s / subdiv;
        const bx = a.x + (b.x - a.x) * f;
        const by = a.y + (b.y - a.y) * f;
        const bz = a.z + (b.z - a.z) * f;
        const angle = Math.atan2(bz / ARENA_RZ, bx / ARENA_RX);

        // Faceted vertical rock columns & joint flutes (stronger below rim overhang).
        const ridgeA = Math.abs(Math.sin(angle * 7 + 0.45)) - 0.5;
        const ridgeB = Math.abs(Math.cos(angle * 13 - 0.85)) - 0.5;
        const ridgeC = Math.sin(angle * 23 + tier.depth * 0.035);
        const flute = (ridgeA * 0.65 + ridgeB * 0.45 + ridgeC * 0.25) * tier.fluteAmp;

        // Asymmetric natural ledges rather than a uniform gear ring.
        const upperShelf = tier.shelfAmp
          ? tier.shelfAmp * Math.max(0, 0.55 + 0.45 * Math.cos(angle * 2 - 0.55) + 0.25 * Math.sin(angle * 3 + 1.1))
          : 0;
        const lowerShelf = tier.lowerShelfAmp
          ? tier.lowerShelfAmp * Math.max(0, 0.5 + 0.5 * Math.sin(angle * 2 + 0.35) + 0.22 * Math.cos(angle * 5 - 0.4))
          : 0;

        const rScale = tier.scale + flute + upperShelf + lowerShelf;
        const px = bx * rScale;
        const py = by - tier.depth + (row > 1 ? 0.35 * Math.sin(angle * 9 + row * 0.7) : 0);
        const pz = bz * rScale;
        xyz.push(px, py, pz);

        const shade = 0.94 + 0.08 * Math.sin(angle * 19 + row * 0.5) - (row === 2 ? 0.09 : 0);
        color.setHex(tier.hex).multiplyScalar(shade);
        rgb.push(color.r, color.g, color.b);
        uvs.push((i + f) / rim.length * 10, tier.depth * 0.06);

        if (row === 6 && upperShelf > 0.032) {
          upperLedgeSpots.push({ x: px * 0.96, y: py + 0.05, z: pz * 0.96, angle });
        }
        if (row === 11 && lowerShelf > 0.025) {
          lowerLedgeSpots.push({ x: px * 0.96, y: py + 0.05, z: pz * 0.96, angle });
        }

        if (row > 0) {
          const idx = row * ringLen + i * subdiv + s;
          const next = row * ringLen + ((i * subdiv + s + 1) % ringLen);
          indices.push(idx - ringLen, next - ringLen, idx, next - ringLen, next, idx);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, upperLedgeSpots, lowerLedgeSpots };
}

/**
 * Builds the sculpted canyon floor (depressed river channel, alluvial gravel bars,
 * SE wash trench, and gentle badland benches out to 490 m) plus the continuous river ribbon.
 */
function slickrockRiverHalfWidth(z) {
  return 7.4 + 1.4 * Math.sin(z * 0.037);
}

function buildCanyonBasinAndRiver() {
  const xyz = [];
  const rgb = [];
  const uvs = [];
  const idx = [];
  const color = new THREE.Color();
  const sand = new THREE.Color(0xc48962);
  const cobble = new THREE.Color(0x837262);
  const roadShoulder = new THREE.Color(0xb6a38a);

  // Place terrain samples relative to the meander, so the narrow channel and
  // road embankment retain their shape even near the edge of the basin.
  const offsets = [
    -660, -570, -490, -420, -355, -300, -252, -212, -176, -144,
    -116, -92, -72, -54, -40, -30, -23, -17, -13, -10, -8, -6, -3, 0,
    3, 6, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27,
    32, 40, 54, 72, 92, 116, 144, 176, 212, 252, 300, 355, 420, 490, 570,
  ];
  const steps = 264;
  for (let row = 0; row <= steps; row++) {
    const z = THREE.MathUtils.lerp(-660, 660, row / steps);
    const riverCenter = slickrockRiverX(z);
    const roadOffset = slickrockRoadX(z) - riverCenter;
    const waterHalfWidth = slickrockRiverHalfWidth(z);
    for (const [col, offset] of offsets.entries()) {
      const x = riverCenter + offset;
      const distRiver = Math.abs(offset);
      const distRoad = Math.abs(offset - roadOffset);
      const channel = 1 - THREE.MathUtils.smoothstep(distRiver, waterHalfWidth - 1, waterHalfWidth + 2);
      const roadPad = 1 - THREE.MathUtils.smoothstep(distRoad, 3, 7);
      const plain = 1.15 * Math.sin(x * 0.027 + z * 0.016) * Math.cos(z * 0.033 - x * 0.014);
      const badlands = 5 * THREE.MathUtils.smoothstep(Math.hypot(x, z), 150, 440)
        * (0.35 + 0.65 * Math.sin(z * 0.02 + x * 0.013) ** 2);
      const beyondBank = THREE.MathUtils.smoothstep(distRiver, 8, 37);
      const y = THREE.MathUtils.lerp(SLICKROCK_BASIN_Y - 2.8 * channel + (plain + badlands) * beyondBank,
        SLICKROCK_BASIN_Y + 0.30, roadPad);
      xyz.push(x, y, z);
      color.copy(sand).lerp(cobble, 0.5 * channel + 0.22 * Math.exp(-(((distRiver - 10) / 4) ** 2)))
        .lerp(roadShoulder, roadPad * 0.55).multiplyScalar(0.96 + 0.08 * Math.sin(x * 0.04 + z * 0.075));
      rgb.push(color.r, color.g, color.b);
      uvs.push(x * 0.02, z * 0.02);
      if (row > 0 && col > 0) {
        const here = row * offsets.length + col;
        const previous = here - offsets.length;
        idx.push(previous - 1, here - 1, previous, previous, here - 1, here);
      }
    }
  }
  const basinGeo = new THREE.BufferGeometry();
  basinGeo.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  basinGeo.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  basinGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  basinGeo.setIndex(idx);
  basinGeo.computeVertexNormals();

  // River water surface nestled cleanly inside the depressed river channel.
  const banks = [];
  const waterUvs = [];
  const channel = [];
  const waterY = SLICKROCK_BASIN_Y - 1.35;
  const waterSteps = 260;
  for (let i = 0; i <= waterSteps; i++) {
    const z = THREE.MathUtils.lerp(-SLICKROCK_ROUTE_END_Z, SLICKROCK_ROUTE_END_Z, i / waterSteps);
    const x = slickrockRiverX(z);
    const halfW = slickrockRiverHalfWidth(z);
    banks.push(x - halfW, waterY, z, x + halfW, waterY, z);
    waterUvs.push(0, i * 0.35, 1, i * 0.35);
    const k = i * 2;
    if (i > 0) channel.push(k - 2, k, k - 1, k - 1, k, k + 1);
  }
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute("position", new THREE.Float32BufferAttribute(banks, 3));
  waterGeo.setAttribute("uv", new THREE.Float32BufferAttribute(waterUvs, 2));
  waterGeo.setIndex(channel);
  waterGeo.computeVertexNormals();

  return { basinGeo, waterGeo, waterY };
}

export function initSlickrockDivide(scene, world, config) {
  const root = new THREE.Group();
  root.name = "Slickrock Divide";
  const ownedGeometries = [];
  const ownedMaterials = [];

  const { positions, indices, rim } = buildSlickrockCap();
  const capUvs = new Float32Array((positions.length / 3) * 2);
  for (let i = 0; i < positions.length; i += 3) {
    const k = (i / 3) * 2;
    capUvs[k] = positions[i] * 0.045;
    capUvs[k + 1] = positions[i + 2] * 0.045;
  }

  const surface = new THREE.BufferGeometry();
  surface.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  surface.setAttribute("uv", new THREE.BufferAttribute(capUvs, 2));
  surface.setIndex(new THREE.BufferAttribute(indices, 1));
  surface.computeVertexNormals();
  ownedGeometries.push(surface);

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xe6b58f,
    roughness: 0.88,
    metalness: 0.03,
  });
  ownedMaterials.push(floorMat);
  const floor = new THREE.Mesh(surface, floorMat);
  floor.name = "slickrock-arena-cap";
  floor.receiveShadow = true;
  root.add(floor);

  // 6-tier stratified sandstone butte cliff beneath the physics rim.
  const cliffData = buildButteCliff(rim);
  ownedGeometries.push(cliffData.geometry);
  const cliffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });
  ownedMaterials.push(cliffMat);
  const butteCliff = new THREE.Mesh(cliffData.geometry, cliffMat);
  butteCliff.name = "slickrock-butte-cliff";
  root.add(butteCliff);

  // Sculpted canyon floor & winding Colorado-style river.
  const { basinGeo, waterGeo, waterY } = buildCanyonBasinAndRiver();
  ownedGeometries.push(basinGeo, waterGeo);
  const basinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.01,
  });
  ownedMaterials.push(basinMat);
  const basin = new THREE.Mesh(basinGeo, basinMat);
  basin.name = "slickrock-canyon-floor";
  root.add(basin);

  const riverMat = new THREE.MeshStandardMaterial({
    color: 0x4e796b,
    roughness: 0.24,
    metalness: 0.08,
  });
  ownedMaterials.push(riverMat);
  const river = new THREE.Mesh(waterGeo, riverMat);
  river.name = "slickrock-river";
  root.add(river);

  const art = dressCanyon(root, {
    floor,
    butteCliff,
    basin,
    river,
    rim,
    waterY,
    upperLedgeSpots: cliffData.upperLedgeSpots,
    lowerLedgeSpots: cliffData.lowerLedgeSpots,
    sampleCapY: (x, z) => sampleSlickrockCapSurface(x, z).y,
    riverX: slickrockRiverX,
    roadX: slickrockRoadX,
    routeEndZ: SLICKROCK_ROUTE_END_Z,
  });

  // Bright Moab high-desert daylight rig: strong warm sun sculpting shoulders & rims,
  // deep cool shadow fill below the canyon walls, and subtle sky rim for neon carts (Rule 5).
  const sunKey = new THREE.DirectionalLight(0xfff0d2, 2.45);
  sunKey.position.set(-58, 56, 46);
  const canyonHemi = new THREE.HemisphereLight(0xaad6ff, 0x5c3624, 0.92);
  const skyRimFill = new THREE.DirectionalLight(0x6496cc, 0.42);
  skyRimFill.position.set(52, 22, -40);
  skyRimFill.target.position.set(0, 1.2, 0);
  const desertBounce = new THREE.AmbientLight(0x523426, 0.24);
  root.add(sunKey, canyonHemi, skyRimFill, skyRimFill.target, desertBounce);

  // Give the cliff its own contact surface, separate from grounded cap contacts.
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const collider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      positions,
      indices,
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED,
    )
      .setFriction(config.record.friction)
      .setRestitution(0.03)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
    body,
  );

  const cliffGeometry = cliffData.geometry;
  const cliffBandIndexCount = rim.length * 3 * 6;
  const cliffCollider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      cliffGeometry.getAttribute("position").array,
      new Uint32Array(cliffGeometry.index.array.slice(cliffBandIndexCount)),
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED,
    )
      .setFriction(0.08)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(0.82)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max),
    body,
  );

  function resolveCliffContact(cart) {
    if (!cart?.body || !cart.collider || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) return;
    const p = cart.body.translation();
    if (p.y <= SLICKROCK_FALL_Y || p.y > sampleSlickrockCapSurface(p.x, p.z).y - 1.5) return;

    let touching = false;
    world.contactPair(cart.collider, cliffCollider, (manifold) => {
      if (manifold.numSolverContacts() > 0) touching = true;
    });
    if (!touching) return;

    // The projecting ledges mainly send the cart straight back up. Keep
    // the solver's tumble, but redirect enough of that bounce into open air.
    const radius = Math.hypot(p.x, p.z);
    if (radius < 1) return;
    const outwardX = p.x / radius;
    const outwardZ = p.z / radius;
    const velocity = cart.body.linvel();
    const radialSpeed = velocity.x * outwardX + velocity.z * outwardZ;
    const kick = Math.max(0, 10 - radialSpeed);
    cart.body.setLinvel({
      x: velocity.x + outwardX * kick,
      y: Math.min(velocity.y, -5),
      z: velocity.z + outwardZ * kick,
    }, true);
  }

  const previousSky = scene.background;
  const previousHole = config.record.centerHole;
  const previousFallDepth = config.fall.yThreshold;
  const previousRing = config.cart.spawnRingRadius;

  config.fall.yThreshold = SLICKROCK_FALL_Y;
  scene.background = new THREE.Color(0x9bc4e2);
  config.record.centerHole = { enabled: false };
  config.cart.spawnRingRadius = 21;
  scene.add(root);

  function applyQualityTier(knobs) {
    art.applyQualityTier?.(knobs);
  }

  return {
    // The game rotates the returned record mesh each frame; keep a detached proxy.
    recordMesh: new THREE.Object3D(),
    recordCollider: collider,
    recordColliderHandles: [collider.handle],
    pitInnerRadius: 0,
    aiHazards: {
      arenaHalf: 27,
      isOnSurface: (x, z) => sampleSlickrockCapSurface(x, z).onCap,
      sampleFloorY: (x, z) => sampleSlickrockCapSurface(x, z).y,
      sampleDriveSurface: sampleSlickrockCapSurface,
      resolveCliffContact,
    },
    applyQualityTier,
    update: art.update,
    dispose() {
      art.dispose();
      scene.remove(root);
      scene.background = previousSky;
      config.record.centerHole = previousHole;
      config.cart.spawnRingRadius = previousRing;
      config.fall.yThreshold = previousFallDepth;
      for (const geo of new Set(ownedGeometries)) geo.dispose();
      for (const mat of new Set(ownedMaterials)) mat.dispose();
      if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
    },
  };
}
