import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RAPIER } from "../physics/rapierInstance.js";

const SITES = [
  { x: -12, z: 7, size: 1.06, yaw: 0.32 },
  { x: 9, z: -10, size: 0.93, yaw: -0.48 },
  { x: 11, z: 8, size: 1.02, yaw: 0.95 },
];

// * CACTUS-FIT-1 — measured geometry bounds at size 1: x −0.703…+0.663 (the rolled pads reach
// * further than their scale radii), y −0.060…+1.474. A cylinder of r 0.703, half-height 0.767
// * centred at +0.707 bounds exactly that, so collider and render share one outline. The ×1.25 Y
// * stretch that used to sit on the instance therefore goes: it drew to +1.844 against a collider
// * topping out at +1.38, leaving the crown 0.46 m pass-through and 0.14 m of pad outside the wall.
// * The bounce itself is untouched — restitution 0.76 and the min/max combine rules are unchanged,
// * the cart simply meets the whole cactus instead of its lower three quarters.
const CACTUS_RADIUS = 0.703;
const CACTUS_HALF_HEIGHT = 0.767;
const CACTUS_CENTER_Y = 0.707;

function oval(x, y, z, sx, sy, sz, roll, tint, segments = 12, rings = 8) {
  const geo = new THREE.SphereGeometry(1, segments, rings)
    .scale(sx, sy, sz).rotateZ(roll).translate(x, y, z);
  const color = new THREE.Color(tint);
  const colors = new Float32Array(geo.getAttribute("position").count * 3);
  for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}
/**
 * @param {boolean} detailed
 * @returns {{map?: THREE.CanvasTexture, normalMap?: THREE.CanvasTexture, roughnessMap?: THREE.CanvasTexture, ownedTextures: THREE.CanvasTexture[]}}
 */
function buildCactusTextures(detailed) {
  if (typeof document === "undefined") return { ownedTextures: [] };
  const albedoCanvas = document.createElement("canvas");
  const roughnessCanvas = document.createElement("canvas");
  albedoCanvas.width = albedoCanvas.height = roughnessCanvas.width = roughnessCanvas.height = 256;
  const albedo = albedoCanvas.getContext("2d");
  const roughness = roughnessCanvas.getContext("2d");
  let seed = 0xcac705;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Mid-gray decodes to half intensity. Compensate below so pale spines
  // can catch the light without lifting the green pad color.
  albedo.fillStyle = detailed ? "#bcbcbc" : "#ffffff";
  albedo.fillRect(0, 0, 256, 256);
  roughness.fillStyle = "#e2e2e2";
  roughness.fillRect(0, 0, 256, 256);
  let normalMap;
  if (detailed) {
    // Stagger the areoles across each pad. Narrow the rows near the poles
    // of the sphere UVs so the spines do not crowd into a dark cap.
    const relief = document.createElement("canvas");
    relief.width = relief.height = 256;
    const normal = relief.getContext("2d");
    normal.fillStyle = "#8080ff";
    normal.fillRect(0, 0, 256, 256);
    const spot = (ctx, x, y, rx, ry, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    for (let row = 0; row < 10; row++) {
      const y = 20 + row * 24;
      const count = Math.round(18 * Math.sin(Math.PI * y / 256));
      for (let col = 0; col < count; col++) {
        const x = (col + (row % 2 ? .65 : .25) + .12 * (rand() - .5)) * 256 / count;
        const cy = y + (rand() - .5) * 6;
        const r = .95 + rand() * .65;
        spot(albedo, x, cy, r * 1.6, r * 2, "rgba(53,63,25,.22)");
        spot(albedo, x, cy - .6, r, r * 1.4, "#fff2bd");
        spot(roughness, x, cy, r * 1.6, r * 2, "#fafafa");
        spot(normal, x, cy - 1, r * 1.6, r * 1.8, "#80ccdf");
        spot(normal, x, cy + 1, r * 1.6, r * 1.8, "#8034df");
      }
    }
    normalMap = new THREE.CanvasTexture(relief);
  } else {
    for (let x = 0; x < 256; x += 16) {
      albedo.fillStyle = x % 32 === 0 ? "rgba(35,70,40,0.22)" : "rgba(255,255,255,0.24)";
      albedo.fillRect(x, 0, 5, 256);
      roughness.fillStyle = x % 32 === 0 ? "#d4d4d4" : "#eeeeee";
      roughness.fillRect(x, 0, 5, 256);
    }
  }
  for (let i = 0; i < 240; i += 1) {
    const x = rand() * 256, y = rand() * 256, r = 0.6 + rand() * 1.4;
    albedo.fillStyle = i % 3 ? "rgba(40,65,35,0.28)" : "rgba(255,255,230,0.55)";
    albedo.beginPath();
    albedo.arc(x, y, r, 0, Math.PI * 2);
    albedo.fill();
    roughness.fillStyle = i % 3 ? "#c8c8c8" : "#f4f4f4";
    roughness.fillRect(x, y, r, r);
  }
  albedo.strokeStyle = "rgba(30,55,30,0.20)";
  albedo.lineWidth = 0.7;
  for (let i = 0; i < 24; i += 1) {
    const x = rand() * 256, y = rand() * 256;
    albedo.beginPath();
    albedo.moveTo(x, y);
    albedo.lineTo(x + rand() * 4 - 2, y + 4 + rand() * 12);
    albedo.stroke();
  }
  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(roughnessCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  const ownedTextures = normalMap ? [map, roughnessMap, normalMap] : [map, roughnessMap];
  for (const texture of ownedTextures) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
  }
  return { map, roughnessMap, normalMap, ownedTextures };
}


function cactusGeometry() {
  const parts = [
    oval(0, 0.51, 0, 0.47, 0.57, 0.32, 0.04, 0x477344),
    oval(-0.37, 0.86, 0.015, 0.30, 0.39, 0.19, 0.62, 0x639454),
    oval(0.33, 1.01, -0.02, 0.29, 0.44, 0.21, -0.52, 0x74a060),
    oval(0.49, 1.37, -0.025, 0.095, 0.105, 0.08, -0.35, 0xf29a7e),
    oval(-0.59, 1.10, 0.009, 0.073, 0.075, 0.06, 0.27, 0xf2cf77),
  ];
  // Keep the 3 cm areoles rounded, with fewer facets than the full pads.
  for (const side of [-1, 1]) {
    for (const [x, y, z] of [
      [-0.23, 0.56, 0.276], [0.11, 0.38, 0.30], [0.04, 0.75, 0.29],
      [-0.43, 0.86, 0.199], [-0.51, 1.01, 0.171], [0.32, 0.98, 0.189], [0.45, 1.18, 0.15],
    ]) parts.push(oval(x, y, z * side, 0.029, 0.032, 0.021, 0, 0xd9e3a4, 8, 6));
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

/**
 * @param {import("@dimforge/rapier3d").World} world
 * @param {import("@dimforge/rapier3d").RigidBody} body
 * @param {(x: number, z: number) => {y: number}} sampleFloor
 * @param {(index: number, intensity: number, cart: any) => void} [onImpact]
 * @param {boolean} [detailed]
 */
export function createSlickrockCacti(world, body, sampleFloor, onImpact, detailed = false) {
  const geometry = cactusGeometry();
  if (detailed) {
    const colors = geometry.getAttribute("color");
    const pos = geometry.getAttribute("position");
    const dust = new THREE.Color(0xb97448);
    const tint = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const base = 1 - THREE.MathUtils.smoothstep(pos.getY(i), 0, .34);
      tint.fromBufferAttribute(colors, i).lerp(dust, base * .48).multiplyScalar(2);
      colors.setXYZ(i, tint.r, tint.g, tint.b);
    }
  }
  const textures = buildCactusTextures(detailed);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1.0, map: textures.map, roughnessMap: textures.roughnessMap,
  });
  if (textures.normalMap) {
    material.normalMap = textures.normalMap;
    material.normalScale.setScalar(.32);
  }
  const mesh = new THREE.InstancedMesh(geometry, material, SITES.length);
  mesh.name = "slickrock-arena-cacti";
  const instanceTint = new THREE.Color();
  const tints = [0xcfe0c8, 0xf0d7b8, 0xc4d8c0];
  for (let i = 0; i < SITES.length; i += 1) {
    instanceTint.setHex(tints[i]);
    mesh.setColorAt(i, instanceTint);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  // The only hero props standing on the pan. They cast nothing, so with the sun key at 2.12
  // they read as decals; the shadow map is already on for this arena at high/medium.
  mesh.castShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const byHandle = new Map();
  const up = new THREE.Vector3(0, 1, 0);
  const plants = SITES.map((site, index) => {
    const { x, z, size, yaw } = site;
    const y = sampleFloor(x, z).y;
    const radius = CACTUS_RADIUS * size;
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cylinder(CACTUS_HALF_HEIGHT * size, radius)
        .setTranslation(x, y + CACTUS_CENTER_Y * size, z)
        .setFriction(0.04)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.76)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max),
      body,
    );
    const plant = {
      index, x, y, z, size, radius, hitAt: -Infinity, lastHitMs: -Infinity, pendingHit: false, strength: 0,
      leanAxis: new THREE.Vector3(0, 0, 1),
      heading: new THREE.Quaternion().setFromAxisAngle(up, yaw),
    };
    byHandle.set(collider.handle, plant);
    return plant;
  });
  const keepOuts = plants.map(({ x, z, radius }) => ({ x, z, radius, margin: 2.1, wall: true }));
  const pose = new THREE.Object3D();
  const reducedMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  let moving = true;

  function update(nowMs) {
    if (!moving) return;
    moving = false;
    for (const plant of plants) {
      // * CLOCK-1 — contact lands on the fixed-step physics clock, this runs on the render clock
      // * the level is handed (host-synced in gameBoot). Stamping hitAt from the physics path left
      // * the two offsets apart, and Math.max(0, …) then held the wobble at zero for that whole
      // * offset — invisible solo, silently frozen in a networked pool. So contact only marks the
      // * hit pending; the 0.68 s envelope starts on the first frame that can measure it, and
      // * decays in the same time base it was started in.
      if (plant.pendingHit) {
        plant.pendingHit = false;
        plant.hitAt = nowMs;
      }
      const elapsed = Math.max(0, nowMs - plant.hitAt) / 1000;
      const wobbling = !reducedMotion && elapsed < 0.68;
      const angle = wobbling ? Math.sin(elapsed * 31) * Math.exp(-elapsed * 6.7) * plant.strength : 0;
      pose.position.set(plant.x, plant.y, plant.z);
      // * CACTUS-FIT-1 — uniform scale: the geometry is authored at the height the collider now
      // * bounds, so the ×1.25 Y stretch was the only thing putting the render above it.
      pose.scale.setScalar(plant.size);
      pose.quaternion.setFromAxisAngle(plant.leanAxis, angle).multiply(plant.heading);
      pose.updateMatrix();
      mesh.setMatrixAt(plant.index, pose.matrix);
      moving ||= wobbling;
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  update(0);

  function handleContact(handle, cart, nowMs) {
    const plant = byHandle.get(handle);
    if (!plant) return false;
    if (!cart?.body || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) return true;
    // * CLOCK-1 — the 135 ms re-hit guard compares two physics-clock samples, so it stays here
    // * on its own stamp rather than borrowing the render-clock hitAt the wobble uses.
    if (nowMs - plant.lastHitMs < 135) return true;
    const position = cart.body.translation();
    const dx = position.x - plant.x;
    const dz = position.z - plant.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-4) return true;
    const incoming = cart._preStepLinvel ?? cart.body.linvel();
    const approach = -(dx * incoming.x + dz * incoming.z) / distance;
    if (approach < 0.85) return true;
    const intensity = THREE.MathUtils.clamp(approach / 13, 0.16, 1);
    plant.lastHitMs = nowMs;
    plant.pendingHit = true;
    plant.strength = 0.18 + intensity * 0.31;
    plant.leanAxis.set(-dz / distance, 0, dx / distance);
    moving = !reducedMotion;
    onImpact?.(plant.index, intensity, cart);
    return true;
  }

  return { mesh, keepOuts, update, handleContact, ownedTextures: textures.ownedTextures };
}
