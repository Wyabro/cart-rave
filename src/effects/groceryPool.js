/**
 * groceryPool.js — Pre-allocated cosmetic grocery-spill rigidbodies + InstancedMesh pool.
 *
 * Loads 6 GLTF grocery models (milk, cereal, soda, soup, orange, baguette) once per
 * session and creates one InstancedMesh per model type. Each model gets ~11 pre-allocated
 * Rapier dynamic rigidbodies. Level swaps call init() again, which only clears active
 * spills — it does not re-download GLBs. Grocery items spawn when a cart takes a hit
 * (triggerSpill) and fade out after 8.5 s or when the owning cart respawns
 * (releaseByCartId). Collision groups isolate groceries from carts (group 1) so they
 * never push player physics.
 */

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { getSharedDracoLoader } from "../loaders/sharedDracoLoader.js";
import { RAPIER } from "../physics/rapierInstance.js";
import { CONFIG } from "../config.js";
import { scatterLooseItem } from "./spillScatter.js";
import { playSpillFeedback, spillVelocity } from "./spillFeedback.js";
import { GROCERY_DEFINITIONS } from "./groceryDefinitions.js";
import { publicUrl } from "../utils/publicUrl.js";
import { peekPendingSpillEventId, recordBasketSpillEvent } from "./basketVisuals.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** @type {number} Raw Rapier collision groups bitmask — group 2 membership, filter collides with everything except group 1 (carts). */
const GROCERY_COLLISION_GROUPS = (0x0002 << 16) | 0xFFFE;

/** @type {number} Instances per grocery model. */
const PER_MODEL_POOL = 14;

/** @type {number} Total pre-allocated grocery item slots. */
const POOL_SIZE = GROCERY_DEFINITIONS.length * PER_MODEL_POOL;

/** @type {number} Milliseconds before auto-fade begins. */
const FADE_DELAY_MS = 8500;

/** @type {number} Fade duration in milliseconds (scale ramps from 1 → 0). */
const FADE_DURATION_MS = 1500;

/** @type {number} Quick pop-in duration on spill launch (ms). */
const SPAWN_POP_MS = 120;

/** @type {number} Elastic pop-in duration when a cargo bay steps up a fill phase (ms). */
const CARGO_POP_MS = 280;

/** @type {number} Friction coefficient for grocery colliders. */
const COLLIDER_FRICTION = 0.32;

/** @type {number} Restitution (bounciness) for grocery colliders. */
const COLLIDER_RESTITUTION = 0.34;

/** @type {number} Extra bounce for round produce (oranges) so they roll & hop on impact. */
const BALL_COLLIDER_FRICTION = 0.22;
const BALL_COLLIDER_RESTITUTION = 0.48;

/** @type {number} Minimum world-units for the shortest dimension after geometry normalization.
 * * Prevents extreme-aspect-ratio models (baguette) from being paper-thin. */
const MIN_GROCERY_DIM = 0.06;

// * Built with the other baskets (npm run build:baskets). The painted originals in
// * public/models/groceries/ still dress the campaign scenes.
const MODEL_DEFS = GROCERY_DEFINITIONS;

/**
 * ─── GROCERY SCALE TUNING — the one place to size groceries ─────────────────
 *
 * Two independent presentations share the same normalized geometry:
 *
 * 1. SPILL / loose debris: rendered at scale 1, so `sizeM` IS the world-space
 *    longest dimension in meters. Physics colliders are derived from the scaled
 *    geometry in init(), so collider and visual always match. Changing `sizeM`
 *    requires a reload (geometry + colliders are baked once at pool init).
 * 2. BASKET CARGO: rendered at `cargoScale × cargoMul` on top of the normalized
 *    geometry. Effective cargo longest-dim ≈ sizeM × cargoScale × cargoMul.
 *    Cargo bays are rebuilt per round, so these apply on the next cargo build.
 *
 * Current values (2026-07-14 art pass — ART-1 baguette 4× spill, ART-2 milk +15%):
 *
 *   model     sizeM   spill longest-dim   cargoMul   cargo longest-dim
 *   milk      0.575   0.575 m             1.0        0.30 m
 *   cereal    0.50    0.50 m              1.0        0.26 m
 *   soda      0.50    0.50 m              1.0        0.26 m
 *   soup      0.50    0.50 m              1.0        0.26 m
 *   orange    0.50    0.50 m              1.0        0.26 m
 *   baguette  2.00*   2.00 m              0.26       0.27 m
 *
 * (*) extreme-aspect models are additionally clamped so their SHORTEST dimension
 *     is ≥ MIN_GROCERY_DIM (0.06 m). ART-1 makes the *spill* baguette 4× (0.5→2.0 m)
 *     — a big comedic loaf in the mess — while cargoMul is dropped 1.05→0.26 to KEEP
 *     the *cargo* baguette at its old safe ~0.27 m. This decoupling is deliberate:
 *     cargo longest-dim = sizeM × cargoScale × cargoMul, and a >0.5 m cargo baguette
 *     punches through the basket rear wall even after radius insets.
 *
 * (Basket fill count — how MANY groceries pack the bay — is CONFIG.cargo.baseItems/
 *  maxItems + the GRID in createCargoBay, not here.)
 *
 * DEV: `window.CartClashGrocery.sizes()` logs the actual effective dimensions of
 * every loaded model (spill + cargo) so tuning sessions see real numbers.
 */
const GROCERY_SCALES = {
  /** Global basket-cargo multiplier ("compact pile" factor). 0.52 → 0.60 in the
   * CARGO-VIS-1 session-3 retune — 18 items at 0.52 read as confetti once the bay
   * footprint matched the real (wider) rave cavity. */
  cargoScale: 0.6,
  /** @type {Record<string, { sizeM: number, cargoMul: number }>} */
  perModel: Object.fromEntries(
    MODEL_DEFS.map((definition) => [
      definition.name,
      { sizeM: definition.sizeM, cargoMul: definition.cargoMul },
    ]),
  ),
};

/** @param {string} name */
function groceryScaleFor(name) {
  return GROCERY_SCALES.perModel[name] ?? { sizeM: 0.5, cargoMul: 1.0 };
}

// ---------------------------------------------------------------------------
// Module-level state
// ---------------------------------------------------------------------------

/** @type {THREE.InstancedMesh[]} */
let instancedMeshes = [];

/** @type {THREE.Scene | null} */
let sceneRef = null;

/** @type {import("@dimforge/rapier3d").World | null} */
let worldRef = null;

/**
 * * Each pool slot tracks which InstancedMesh owns it and its index within.
 * @type {Array<{
 *   body: import("@dimforge/rapier3d").RigidBody,
 *   meshRef: THREE.InstancedMesh,
 *   meshIndex: number,
 *   active: boolean,
 *   recycleY?: number,
 *   spawnTimeMs: number,
 *   baseScale: number,
 *   cartId: string | null,
 *   fadeStartMs: number,
 *   fadePos: THREE.Vector3,
 *   fadeQuat: THREE.Quaternion,
 *   fadePoseCached: boolean,
 *   hadInitialSync: boolean,
 *   kickUntil?: number,
 * }>} */
let pool = [];

/** Count of currently active spilled grocery slots — lets update() early-out when 0. */
let activeSlotCount = 0;

/** @type {Map<THREE.Object3D, () => void>} At most one detached batch per cart root. */
const pendingBayDisposals = new Map();

/** @type {THREE.Group | null} Spare bay that keeps the cargo pipelines in use. */
let spareBay = null;

/**
 * * Fixed 30-slot basket fill grid (15 floor · 10 mid · 5 crest).
 * * Hoisted to module scope so populateCargoBay allocates zero grid objects per respawn.
 */
const CARGO_GRID = Object.freeze([
  // layer 0 — floor (corners, edge midpoints, mid-edge band, centre: the full footprint)
  Object.freeze({ u: -1.0, v: -0.9, layer: 0 }),
  Object.freeze({ u: 1.0, v: -0.9, layer: 0 }),
  Object.freeze({ u: -1.0, v: 0.85, layer: 0 }),
  Object.freeze({ u: 1.0, v: 0.85, layer: 0 }),
  Object.freeze({ u: -1.0, v: 0.0, layer: 0 }),
  Object.freeze({ u: 1.0, v: 0.0, layer: 0 }),
  Object.freeze({ u: 0.0, v: -1.0, layer: 0 }),
  Object.freeze({ u: 0.0, v: 1.0, layer: 0 }),
  Object.freeze({ u: 0.0, v: 0.0, layer: 0 }),
  Object.freeze({ u: -0.55, v: -0.95, layer: 0 }),
  Object.freeze({ u: 0.55, v: -0.95, layer: 0 }),
  Object.freeze({ u: -0.55, v: 0.95, layer: 0 }),
  Object.freeze({ u: 0.55, v: 0.95, layer: 0 }),
  Object.freeze({ u: -1.0, v: -0.45, layer: 0 }),
  Object.freeze({ u: 1.0, v: 0.45, layer: 0 }),
  // layer 1 — mid (still spread wide so the heap reads full, not tent-poled)
  Object.freeze({ u: -0.85, v: -0.6, layer: 1 }),
  Object.freeze({ u: 0.85, v: -0.6, layer: 1 }),
  Object.freeze({ u: -0.85, v: 0.6, layer: 1 }),
  Object.freeze({ u: 0.85, v: 0.6, layer: 1 }),
  Object.freeze({ u: 0.0, v: -0.55, layer: 1 }),
  Object.freeze({ u: 0.0, v: 0.55, layer: 1 }),
  Object.freeze({ u: -0.45, v: 0.0, layer: 1 }),
  Object.freeze({ u: 0.45, v: 0.0, layer: 1 }),
  Object.freeze({ u: -0.45, v: -0.85, layer: 1 }),
  Object.freeze({ u: 0.45, v: 0.85, layer: 1 }),
  // layer 2 — overflow crest (central so the spill-over reads from every camera angle)
  Object.freeze({ u: -0.35, v: -0.3, layer: 2 }),
  Object.freeze({ u: 0.4, v: 0.3, layer: 2 }),
  Object.freeze({ u: 0.0, v: 0.0, layer: 2 }),
  Object.freeze({ u: 0.2, v: -0.35, layer: 2 }),
  Object.freeze({ u: -0.2, v: 0.3, layer: 2 }),
]);

const MAX_PENDING_QUEUE = 32;

/**
 * * Spill calls that arrive before init() resolves are queued here and replayed
 * * once instancedMeshes and pool are fully populated.
 * @type {Array<[string, any, any, any, number, THREE.Object3D | null, (string | null)?]>}
 */
let pendingSpills = [];

/**
 * * Cargo bays created before init() resolves (createCargoBay returned an empty
 * * group). buildPool() re-runs the item build for any still-parented bay so a
 * * cold-boot cart doesn't ride an empty basket until the next KO rebuild
 * * (CARGO-RACE-1 — mirrors the pendingSpills replay).
 * @type {Array<{ group: THREE.Group, hw: number | undefined, hl: number | undefined, rimY: number | undefined, bottomY: number | undefined }>}
 */
let pendingBays = [];

/** @type {THREE.BufferGeometry[]} */
let loadedGeometries = [];

/** @type {THREE.Material[]} */
let loadedMaterials = [];

// Render-only copies borrow the pool's assets without taking a live slot.
export function replayGroceries() {
  return loadedGeometries.flatMap((geometry, i) =>
    geometry && loadedMaterials[i] && MODEL_DEFS[i]?.name !== "baguette"
      ? [new THREE.Mesh(geometry, loadedMaterials[i])] : []);
}

/** True after the first successful init (GLBs + pool live for the session). */
let ready = false;

// Borrow the normalized basket art for non-physical pickups. The caller owns
// the instance buffer only. Geometry, materials and textures stay in this pool.
export function createGroceryInstances(name, count) {
  if (!ready || loadedGeometries.length !== MODEL_DEFS.length) return null;
  const index = MODEL_DEFS.findIndex(def => def.name === name);
  if (index < 0) return null;
  return new THREE.InstancedMesh(loadedGeometries[index], loadedMaterials[index], count);
}

/** Coalesces concurrent init() calls (e.g. rapid level swaps during first load). */
/** @type {Promise<void> | null} */
let initInFlight = null;

// ---------------------------------------------------------------------------
// Scratch objects (reused each frame / spawn to avoid GC pressure)
// ---------------------------------------------------------------------------

const _scratchPosition = new THREE.Vector3();
const _scratchQuat = new THREE.Quaternion();
const _cartSpillQuat = new THREE.Quaternion();
const _scratchScale = new THREE.Vector3();
const _scratchMatrix = new THREE.Matrix4();
const _scratchColor = new THREE.Color();
const _zeroScale = new THREE.Vector3(0, 0, 0);

/** * Reused across update() calls so idle frames don't allocate a Map. */
/** @type {Map<THREE.InstancedMesh, boolean>} */
const _dirtyMeshes = new Map();

// ---------------------------------------------------------------------------
// GLTF loader (lazy singleton; Draco decoder shared with cartRaveGltf.js)
// ---------------------------------------------------------------------------

/** @type {GLTFLoader | null} */
let _loader = null;

/** @returns {GLTFLoader} */
function getLoader() {
  if (!_loader) {
    _loader = new GLTFLoader();
    _loader.setDRACOLoader(getSharedDracoLoader());
    _loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return _loader;
}

/**
 * Frees source GLTF GPU buffers after geometries/materials are cloned into the pool.
 *
 * Important: `Material.clone()` shares texture references. Do **not** dispose
 * `map` / `normalMap` on the source — those textures still back the pool's
 * InstancedMesh + cargo materials. Geometry was deep-cloned, so source geometry
 * is safe to free. Material.dispose() only drops the material object (no textures).
 * @param {THREE.Object3D} root
 */
function disposeLoadedGltfScene(root) {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry?.dispose();
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const mat of mats) {
      if (!mat) continue;
      mat.dispose?.();
    }
  });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Parks every active grocery (disabled body, invisible instance). Does not free
 * GLBs, InstancedMeshes, or Rapier allocations — use on level swap.
 */
function clearActiveSlots() {
  for (const release of pendingBayDisposals.values()) release();
  pendingSpills.length = 0;
  activeSlotCount = 0;
  if (pool.length === 0) return;

  for (let i = 0; i < pool.length; i += 1) {
    const slot = pool[i];
    slot.active = false;
    slot.cartId = null;
    slot.spawnTimeMs = 0;
    slot.fadeStartMs = Number.POSITIVE_INFINITY;
    slot.fadePoseCached = false;
    slot.hadInitialSync = false;
    if (slot.body) {
      try {
        slot.body.setEnabled(false);
        slot.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        slot.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        slot.body.setTranslation({ x: 0, y: -999, z: 0 }, true);
      } catch {
        // Body may already be removed if world was torn down.
      }
    }
    if (slot.meshRef) {
      _scratchMatrix.compose(
        _scratchPosition.set(0, -999, 0),
        _scratchQuat.identity(),
        _zeroScale,
      );
      slot.meshRef.setMatrixAt(slot.meshIndex, _scratchMatrix);
    }
  }
  for (const im of instancedMeshes) {
    im.userData.activeSlots = 0;
    im.count = 0;
    im.visible = false;
    im.instanceMatrix.needsUpdate = true;
  }
}

/**
 * Parks all active spilled groceries (e.g. same-arena rematch / round restart).
 */
export function resetSpills() {
  clearActiveSlots();
}

/**
 * @param {THREE.Scene} scene
 */
function ensureMeshesInScene(scene) {
  for (const im of instancedMeshes) {
    if (im.parent !== scene) {
      if (im.parent) im.parent.remove(im);
      scene.add(im);
    }
  }
}

/**
 * First-time (or post-dispose) build: load GLTFs once and allocate the pool.
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 */
async function buildPool(scene, world) {
  const loader = getLoader();

  // * Load all 6 GLTF models in parallel (session once — not per level swap).
  /** @type {THREE.Object3D[]} */
  const gltfs = await Promise.all(
    MODEL_DEFS.map((def) =>
      loader.loadAsync(publicUrl(def.path)).then((gltf) => gltf.scene),
    ),
  );

  const interactionGroups = GROCERY_COLLISION_GROUPS;

  instancedMeshes = [];
  pool = [];
  loadedGeometries = [];
  loadedMaterials = [];

  for (let modelIdx = 0; modelIdx < MODEL_DEFS.length; modelIdx += 1) {
    const def = MODEL_DEFS[modelIdx];
    const gltfScene = gltfs[modelIdx];

    /** @type {THREE.Mesh | null} */
    let sourceMesh = null;
    gltfScene.traverse((child) => {
      if (!sourceMesh && child instanceof THREE.Mesh) {
        sourceMesh = child;
      }
    });

    if (!sourceMesh) {
      // eslint-disable-next-line no-console
      console.warn(`[groceryPool] No mesh found in ${def.path}`);
      disposeLoadedGltfScene(gltfScene);
      continue;
    }

    const geometry = sourceMesh.geometry.clone();
    const rawMat = Array.isArray(sourceMesh.material)
      ? sourceMesh.material[0]
      : sourceMesh.material;
    const material = /** @type {THREE.Material} */ (rawMat).clone();

    // * Readability: give groceries a gentle self-lit glow so they read against the dark neon
    // * arenas — both in-basket and once spilled — without brightening the scene. Emissive
    // * follows the albedo (texture map if present, else base color) and stays well under the
    // * bloom threshold. Applied before the cargoMat clone so both the InstancedMesh (spilled)
    // * and the cargo-bay meshes inherit it.
    if (/** @type {any} */ (material).isMeshStandardMaterial) {
      const std = /** @type {THREE.MeshStandardMaterial} */ (material);
      if (std.map) {
        std.emissiveMap = std.map;
        std.emissive = new THREE.Color(0xffffff);
      } else {
        std.emissive = std.color.clone();
      }
      std.emissiveIntensity = 0.32;
      if (Number.isFinite(std.roughness)) {
        std.roughness = Math.min(std.roughness, 0.62);
      }
      std.needsUpdate = true;
    }

    // * Normalize geometry: text-to-3D models may have arbitrary scale and off-center pivots.
    // * Target longest dimension comes from GROCERY_SCALES (per-model spill size).
    geometry.computeBoundingBox();
    const bb = geometry.boundingBox;
    if (bb) {
      const size = new THREE.Vector3();
      bb.getSize(size);
      const longestDim = Math.max(size.x, size.y, size.z);
      const shortestDim = Math.min(size.x, size.y, size.z);
      let scaleFactor = longestDim > 0 ? groceryScaleFor(def.name).sizeM / longestDim : 1;
      if (shortestDim > 0 && shortestDim * scaleFactor < MIN_GROCERY_DIM) {
        scaleFactor = MIN_GROCERY_DIM / shortestDim;
      }
      if (Number.isFinite(scaleFactor) && scaleFactor > 0 && scaleFactor !== 1) {
        geometry.scale(scaleFactor, scaleFactor, scaleFactor);
      }
      geometry.computeBoundingBox();
      if (geometry.boundingBox) {
        const center = new THREE.Vector3();
        geometry.boundingBox.getCenter(center);
        geometry.translate(-center.x, -center.y, -center.z);
        geometry.computeBoundingBox();
      }
    }

    const bbFinal = geometry.boundingBox;
    const hx = bbFinal ? Math.max(0.01, (bbFinal.max.x - bbFinal.min.x) / 2) : 0.1;
    const hy = bbFinal ? Math.max(0.01, (bbFinal.max.y - bbFinal.min.y) / 2) : 0.1;
    const hz = bbFinal ? Math.max(0.01, (bbFinal.max.z - bbFinal.min.z) / 2) : 0.1;

    let colliderDesc;
    switch (def.type) {
      case "cuboid":
        colliderDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
        break;
      case "cylinder":
        // * Rapier signature is cylinder(halfHeight, radius).
        colliderDesc = RAPIER.ColliderDesc.cylinder(hy, Math.max(hx, hz));
        break;
      case "ball":
        colliderDesc = RAPIER.ColliderDesc.ball(Math.max(hx, hy, hz));
        break;
      default:
        colliderDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
    }
    const isBall = def.type === "ball";
    colliderDesc
      .setFriction(isBall ? BALL_COLLIDER_FRICTION : COLLIDER_FRICTION)
      .setRestitution(isBall ? BALL_COLLIDER_RESTITUTION : COLLIDER_RESTITUTION)
      .setCollisionGroups(interactionGroups);

    material.userData = { ...material.userData, isSharedMaterial: true };
    const cargoMat = material.clone();
    cargoMat.userData = { ...cargoMat.userData, isSharedMaterial: true };
    geometry.userData.groceryName = def.name;
    loadedGeometries.push(geometry);
    loadedMaterials.push(cargoMat);

    const im = new THREE.InstancedMesh(geometry, material, PER_MODEL_POOL);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.visible = false;
    im.userData.activeSlots = 0;
    im.count = 0;
    scene.add(im);
    instancedMeshes.push(im);

    for (let i = 0; i < PER_MODEL_POOL; i += 1) {
      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, -999, 0)
        .setCanSleep(true);
      const body = world.createRigidBody(bodyDesc);

      world.createCollider(colliderDesc, body);
      body.setEnabled(false);

      _scratchMatrix.compose(
        _scratchPosition.set(0, -999, 0),
        _scratchQuat.identity(),
        _zeroScale,
      );
      im.setMatrixAt(i, _scratchMatrix);

      pool.push({
        body,
        meshRef: im,
        meshIndex: i,
        active: false,
        spawnTimeMs: 0,
        baseScale: 1,
        cartId: null,
        fadeStartMs: Number.POSITIVE_INFINITY,
        fadePos: new THREE.Vector3(),
        fadeQuat: new THREE.Quaternion(),
        fadePoseCached: false,
        hadInitialSync: false,
      });
    }

    im.instanceMatrix.needsUpdate = true;
    disposeLoadedGltfScene(gltfScene);
  }

  ready = true;

  // * CARGO-RACE-1: heal bays that were built empty while the GLBs were still loading —
  // * before the spill replay so a queued spill's hideCargoBay lands on a populated bay.
  if (pendingBays.length > 0) {
    const queuedBays = pendingBays.slice();
    pendingBays.length = 0;
    for (const { group, hw, hl, rimY, bottomY } of queuedBays) {
      // * Parentless = discarded (removeCargoBaysFromMesh) before models arrived.
      if (!group.parent) continue;
      if (group.userData.cargoImSlots?.length) continue;
      populateCargoBay(group, hw, hl, rimY, bottomY);
    }
  }

  if (pendingSpills.length > 0) {
    const queued = pendingSpills.slice();
    pendingSpills.length = 0;
    for (const args of queued) {
      triggerSpill(...args);
    }
  }
}

/**
 * Ensures the grocery pool is ready for the live scene/world.
 *
 * - **First call:** loads 6 GLTFs and allocates InstancedMeshes + 66 bodies.
 * - **Later level swaps (same Rapier world):** clears active spills only — no re-fetch.
 *
 * Call after each arena load; safe to await every time.
 *
 * @param {THREE.Scene} scene Active Three.js scene.
 * @param {import("@dimforge/rapier3d").World} world Active Rapier physics world.
 * @returns {Promise<void>}
 */
export async function init(scene, world) {
  // * Coalesce concurrent first-load inits (menu preview spam while GLBs load).
  // * Loop so a 3rd concurrent caller also waits through a world-swap rebuild.
  while (initInFlight) {
    await initInFlight;
  }

  if (ready && worldRef === world && pool.length > 0) {
    sceneRef = scene;
    ensureMeshesInScene(scene);
    clearActiveSlots();
    return;
  }

  if (ready && worldRef !== world) {
    // * Dispose against the PREVIOUS sceneRef/worldRef before overwriting them.
    dispose(sceneRef ?? scene, worldRef);
  }

  sceneRef = scene;
  worldRef = world;
  initInFlight = buildPool(scene, world);
  try {
    await initInFlight;
  } finally {
    initInFlight = null;
  }
}

/**
 * * Hides every cargo bay under a cart mesh (or a single bay group). Spill paths must
 * * clear ALL bays — rebuild can leave a stale sibling, and a single `cart.cargoBay`
 * * ref may point at the wrong one.
 *
 * @param {THREE.Object3D | { mesh?: THREE.Object3D, cargoBay?: THREE.Object3D } | null | undefined} cartOrBay
 */
export function hideCargoBay(cartOrBay) {
  if (!cartOrBay) return;
  if (/** @type {any} */ (cartOrBay).isObject3D) {
    const obj = /** @type {THREE.Object3D} */ (cartOrBay);
    if (obj.name === "cargoBay") {
      obj.visible = false;
      return;
    }
    obj.traverse((child) => {
      if (child.name === "cargoBay") child.visible = false;
    });
    return;
  }
  const cart = /** @type {{ mesh?: THREE.Object3D, cargoBay?: THREE.Object3D }} */ (cartOrBay);
  if (cart.cargoBay) cart.cargoBay.visible = false;
  if (cart.mesh) {
    cart.mesh.traverse((child) => {
      if (child.name === "cargoBay") child.visible = false;
    });
  }
}

/**
 * * Removes every existing cargoBay child from a cart mesh (shatter rebuild hygiene).
 * @param {THREE.Object3D | null | undefined} mesh
 * @param {{ deferInstanceDispose?: boolean }} [options] Keep the old GPU buffers until a replacement draw.
 */
export function removeCargoBaysFromMesh(mesh, { deferInstanceDispose = false } = {}) {
  if (!mesh) return;
  pendingBayDisposals.get(mesh)?.();
  /** @type {THREE.Object3D[]} */
  const doomed = [];
  mesh.traverse((child) => {
    if (child !== mesh && child.name === "cargoBay") doomed.push(child);
  });
  if (!doomed.length) return;
  for (const bay of doomed) bay.parent?.remove(bay);

  // Geometry and materials stay in the pool. Only release the detached instances.
  const disposeInstances = () => {
    for (const bay of doomed) {
      bay.traverse((child) => {
        if (child instanceof THREE.InstancedMesh) child.dispose();
      });
    }
  };
  const doc = globalThis.document;
  if (!deferInstanceDispose || doc?.hidden || typeof requestAnimationFrame !== "function") {
    disposeInstances();
    return;
  }

  // Disposing the last user drops its WebGPU pipelines. Give the new bay a draw
  // first, even if the respawn occurred between frames. Hidden tabs can stop RAF.
  let frame = 0;
  const release = () => {
    if (pendingBayDisposals.get(mesh) !== release) return;
    pendingBayDisposals.delete(mesh);
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
    doc?.removeEventListener?.("visibilitychange", release);
    disposeInstances();
  };
  pendingBayDisposals.set(mesh, release);
  doc?.addEventListener?.("visibilitychange", release);
  frame = requestAnimationFrame(() => {
    if (pendingBayDisposals.get(mesh) === release) frame = requestAnimationFrame(release);
  });
}

/**
 * WebGPU drops a pipeline with its last user. The bots' warmed bays held the
 * cargo pipelines only until each bot's first knockout. After that, every player
 * respawn rebuilt them. Draw one spare bay during warmup and keep it off the
 * scene until the pool is replaced.
 * @param {THREE.Scene} scene
 * @returns {(() => void) | null}
 */
export function prepareSpareBay(scene) {
  if (loadedGeometries.length === 0) return null;
  if (!spareBay) {
    spareBay = createCargoBay();
    spareBay.name = "spareCargoBay";
    spareBay.position.y = -500;
    spareBay.traverse((child) => {
      child.visible = true;
      child.frustumCulled = false;
      if (child instanceof THREE.InstancedMesh) child.count = Math.max(1, child.count);
    });
  }
  scene.add(spareBay);
  return () => spareBay?.removeFromParent();
}

/**
 * * Creates a pre-spill visual cargo bay: a THREE.Group with 6 randomly selected
 * * grocery meshes packed into the basket cavity (not the outer body hull).
 *
 * @param {number} [hw] Basket half-width in mesh-local space (defaults to 0.2 for compat).
 * @param {number} [hl] Basket half-length in mesh-local space (defaults to 0.2 for compat).
 * @param {number} [rimY] Basket rim height in BAY-LOCAL space (bay origin = basket floor).
 *   When provided, the top overflow layer solves against it so a full bay crests the rim
 *   (CARGO-VIS-1). Omitted → legacy item-size stacking only.
 * @param {number} [bottomY] The basket's real floor in BAY-LOCAL space. The lowest groceries rest on it.
 * @returns {THREE.Group} The cargo bay group. Built empty if models haven't loaded yet —
 *   the bay is then queued and self-heals in place when init() resolves (CARGO-RACE-1).
 */
export function createCargoBay(hw, hl, rimY, bottomY) {
  const group = new THREE.Group();
  group.name = "cargoBay";
  if (loadedGeometries.length === 0) {
    // * GLBs still loading (init is fire-and-forget at level swap) — register the empty
    // * bay; buildPool() populates it in place once models land (CARGO-RACE-1).
    if (pendingBays.length >= MAX_PENDING_QUEUE) pendingBays.shift();
    pendingBays.push({ group, hw, hl, rimY, bottomY });
    return group;
  }
  populateCargoBay(group, hw, hl, rimY, bottomY);
  return group;
}

/**
 * * Item build for a cargo bay group — split from {@link createCargoBay} so the
 * * CARGO-RACE-1 self-heal in buildPool() can re-run it on bays created empty.
 * @param {THREE.Group} group
 * @param {number} [hw]
 * @param {number} [hl]
 * @param {number} [rimY]
 * @param {number} [bottomY]
 */
function populateCargoBay(group, hw, hl, rimY, bottomY = 0) {
  // * Shuffle indices so we get a good random mix of the 6 model types, then cycle
  // * across the fixed GRID (more slots than models → each type repeats a couple times).
  const indices = Array.from(
    { length: loadedGeometries.length },
    (_, k) => k,
  );
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  // * Compact pile — large enough to read, small enough to stay inside the wire cavity.
  const cargoScale = GROCERY_SCALES.cargoScale;
  const wallPad = 0.03;
  const halfW = hw != null ? Math.max(0.1, hw - wallPad) : 0.22;
  const halfL = hl != null ? Math.max(0.1, hl - wallPad) : 0.22;

  // * Fixed grid keeps items off the rear wall better than pure random scatter.
  // * Fractions are of the *usable* half-extent after item size — ±1.0 = flush to the
  // * wall, and the floor/mid layers deliberately reach it so a stocked basket fills the
  // * WHOLE bay footprint. Ordered by fill priority — Living Cargo reveals items
  // * front-to-back as the slot's score climbs, so layer-0 floor items come first and
  // * the overflowing top layer comes last.
  // * D-CARGO-VIS-1 (07-30): the old "keep the pile under the rim" invariant is REVERSED —
  // * a boss/full bay is SUPPOSED to crest the rim (layer 2 solves against rimY below).
  // * Session-3 pass 3 (Wyatt 07-30 3-phase pacing): 30 slots (15 floor · 10 mid ·
  // * 5 crest) — the last fillPhases step reveals every slot, so a boss bay reads
  // * PACKED across the widened real cavity. CONFIG.cargo.maxItems (= fillPhases[2])
  // * mirrors GRID.length — keep them synced.
  const GRID = CARGO_GRID;

  // * Step 1 — compute average cargo half-height so layers sit on a cohesive mound
  // * rather than jagged per-item heights (short oranges sinking while tall cartons float).
  let sumHalfY = 0;
  for (let m = 0; m < loadedGeometries.length; m += 1) {
    const geo = loadedGeometries[m];
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const scaleMul = groceryScaleFor(MODEL_DEFS[m].name).cargoMul;
    const hy = bb ? Math.max(Math.abs(bb.min.y), Math.abs(bb.max.y)) * cargoScale * scaleMul : 0.1;
    sumHalfY += hy;
  }
  const avgHalfY = loadedGeometries.length > 0 ? sumHalfY / loadedGeometries.length : 0.12;
  const baseLayerStep = avgHalfY * 1.52 + 0.02;

  // * Step 1b — compute per-slot data (model, position, rotation, scale, footprint, tint).
  /** @type {{ gridIdx: number, modelIdx: number, pos: THREE.Vector3, rot: THREE.Euler, scale: number, horiz: number, layer: number, shade: number }[]} */
  const slotData = [];

  for (let i = 0; i < GRID.length; i += 1) {
    const modelIdx = indices[i % indices.length];
    const def = MODEL_DEFS[modelIdx];
    const scaleMul = groceryScaleFor(def.name).cargoMul;
    const geo = loadedGeometries[modelIdx];
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    // * Subtle organic scale jitter (±12%) breaks up identical clone silhouettes.
    // * ART-13 approved grocery read: scale up slightly so cresting items read clearly
    // * above the rear handle bar from the driving camera.
    const jitterScale = (0.88 + Math.random() * 0.24) * 1.22;
    const s = cargoScale * scaleMul * jitterScale;
    const bb = geo.boundingBox;
    const halfX = Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x)) * s;
    const halfY = Math.max(Math.abs(bb.min.y), Math.abs(bb.max.y)) * s;
    const halfZ = Math.max(Math.abs(bb.min.z), Math.abs(bb.max.z)) * s;
    const horiz = Math.max(halfX, halfZ);

    const slot = GRID[i];
    // * Layer-scaled tumble: floor stays grounded against wire walls, mid leans in,
    // * crest overflows jauntily (baguettes poke diagonally out of the top!).
    const pitchRange = slot.layer === 0 ? 0.44 : slot.layer === 1 ? 0.82 : 1.15;
    const rollRange = slot.layer === 0 ? 0.36 : slot.layer === 1 ? 0.7 : 0.96;
    let pitch = (Math.random() - 0.5) * pitchRange;
    if (slot.layer === 2 && def.name === "baguette") {
      pitch = (Math.random() < 0.5 ? 1 : -1) * (0.58 + Math.random() * 0.35);
    }
    const rot = new THREE.Euler(
      pitch,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * rollRange,
    );

    const reachX = Math.max(0.015, halfW - horiz);
    const reachZ = Math.max(0.015, halfL - horiz);

    // * Mound/dome profile: center of the basket heaps higher than the edges.
    const r2 = Math.min(1, (slot.u * slot.u + slot.v * slot.v) * 0.5);
    const domeBoost = (1 - r2) * (slot.layer === 0 ? 0.025 : slot.layer === 1 ? 0.055 : 0.075);

    // * ART-13 approved height: sit the progressive pile atop the 3-layer decorative
    // * foundation so START/MEDIUM/FULL groceries peek cleanly above the rear handle bar.
    const topLiftY = Number.isFinite(rimY) ? Math.min(0.56, Math.max(0.24, rimY * 0.56)) : 0.42;
    const stackLift = slot.layer * baseLayerStep * 0.78 + domeBoost + topLiftY;
    const layerLift =
      slot.layer === 2 && Number.isFinite(rimY)
        ? Math.max(stackLift, rimY + halfY * 0.22)
        : stackLift;

    // * Baked basket-depth AO: floor reads tucked into the wire cavity, crest catches light.
    const shade = slot.layer === 0 ? 0.92 : slot.layer === 1 ? 1.06 : 1.18;

    slotData.push({
      gridIdx: i,
      modelIdx,
      pos: new THREE.Vector3(
        (slot.u * reachX + (Math.random() - 0.5) * 0.035) * 0.88,
        halfY * 0.72 + layerLift + Math.random() * 0.018,
        slot.v * reachZ + (Math.random() - 0.5) * 0.035,
      ),
      rot,
      scale: s,
      horiz,
      layer: slot.layer,
      shade,
    });
  }

  // * Step 2 — same-layer separation: large items shrink the usable reach, which
  // * collapses grid slots toward center and interpenetrates neighbors. A few
  // * relaxation passes push overlapping same-layer pairs apart along XZ, clamped
  // * to the walls. 0.72 leaves a light lean so the pile still reads as packed-in.
  const clampToWalls = (value, horiz, half) => {
    const limit = Math.max(0, half - horiz);
    return Math.min(limit, Math.max(-limit, value));
  };
  for (let pass = 0; pass < 3; pass += 1) {
    for (let a = 0; a < slotData.length; a += 1) {
      for (let b = a + 1; b < slotData.length; b += 1) {
        if (slotData[a].layer !== slotData[b].layer) continue;
        const pa = slotData[a].pos;
        const pb = slotData[b].pos;
        const dx = pb.x - pa.x;
        const dz = pb.z - pa.z;
        const dist = Math.hypot(dx, dz);
        const minDist = (slotData[a].horiz + slotData[b].horiz) * 0.72;
        if (dist >= minDist) continue;
        const push = (minDist - dist) / 2;
        const nx = dist > 1e-4 ? dx / dist : 1;
        const nz = dist > 1e-4 ? dz / dist : 0;
        pa.x = clampToWalls(pa.x - nx * push, slotData[a].horiz, halfW);
        pa.z = clampToWalls(pa.z - nz * push, slotData[a].horiz, halfL);
        pb.x = clampToWalls(pb.x + nx * push, slotData[b].horiz, halfW);
        pb.z = clampToWalls(pb.z + nz * push, slotData[b].horiz, halfL);
      }
    }
  }

  // * Step 3 — group slots by model index, sort each group by gridIdx for fill priority.
  /** @type {Map<number, Array<{ gridIdx: number, pos: THREE.Vector3, rot: THREE.Euler, scale: number, shade: number }>>} */
  const byModel = new Map();
  for (const s of slotData) {
    let arr = byModel.get(s.modelIdx);
    if (!arr) { arr = []; byModel.set(s.modelIdx, arr); }
    arr.push({ gridIdx: s.gridIdx, pos: s.pos, rot: s.rot, scale: s.scale, shade: s.shade });
  }

  // * Step 4 — one InstancedMesh per model type present in this bay.
  // * Instances within each IM are sorted by gridIdx (ascending) so that
  // * InstancedMesh.count directly gates the fill-ordered reveal.
  /** @type {{ im: THREE.InstancedMesh, gridIndices: number[] }[]} */
  const cargoImSlots = [];

  for (const [modelIdx, modelSlots] of byModel) {
    modelSlots.sort((a, b) => a.gridIdx - b.gridIdx);

    const geo = loadedGeometries[modelIdx];
    const mat = loadedMaterials[modelIdx];
    const count = modelSlots.length;
    const im = new THREE.InstancedMesh(geo, mat, count);
    // * Shared pool geometry — procedural cart teardown/shatter checks this flag
    // * before calling geometry.dispose().
    im.userData.isSharedGeometry = true;

    for (let i = 0; i < count; i += 1) {
      const s = modelSlots[i];
      _scratchPosition.copy(s.pos);
      _scratchQuat.setFromEuler(s.rot);
      _scratchScale.setScalar(s.scale);
      _scratchMatrix.compose(_scratchPosition, _scratchQuat, _scratchScale);
      im.setMatrixAt(i, _scratchMatrix);
      // * Depth shading + subtle warm/cool tint jitter breaks up repeated models.
      const r = Math.min(1.22, s.shade * (0.95 + Math.random() * 0.1));
      const g = Math.min(1.22, s.shade * (0.95 + Math.random() * 0.1));
      const b = Math.min(1.22, s.shade * (0.95 + Math.random() * 0.1));
      _scratchColor.setRGB(r, g, b);
      im.setColorAt(i, _scratchColor);
    }
    // Fill changes the draw count, never the stored transforms. Include all
    // slots now so the first empty render cannot cache an empty sphere.
    im.computeBoundingSphere();
    im.count = 0; // start empty — fill level drives this
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;

    group.add(im);
    cargoImSlots.push({
      im,
      gridIndices: modelSlots.map((s) => s.gridIdx),
    });
  }

  // * Step 5 — ART-13 decorative lower grocery foundation (batched 1 InstancedMesh/model,
  // * sharing loadedGeometries + loadedMaterials so zero extra shader programs compile).
  // * Hidden when stripped (visibleCount === 0) and never counted in spill IDs.
  const supportGroup = new THREE.Group();
  supportGroup.name = "cargoSupport";
  supportGroup.visible = false;
  /** @type {Map<number, Array<{ mat: THREE.Matrix4, shade: number }>>} */
  const supportBins = new Map();
  const supportDims = new THREE.Vector3();
  const supportBox = new THREE.Box3();
  const supportSpanX = Math.max(0.22, halfW * 0.78);
  const supportSpanZ = Math.max(0.28, halfL * 0.82);
  const supportMaxY = Number.isFinite(rimY) ? Math.max(0.45, rimY * 0.76) : 0.56;
  const supportStepY = supportMaxY / 3;
  const modelCount = Math.min(loadedGeometries.length, loadedMaterials.length);
  if (modelCount > 0) {
    // * A deep basket gets one more layer under the usual three. Only its outer ring is
    // * built, and the same goes for the next two: nothing else shows through the holes.
    const lowest = bottomY < -0.1 ? -1 : 0;
    for (let layer = lowest; layer < 3; layer += 1) {
      for (let j = 0; j < 5; j += 1) {
        for (let i = 0; i < 4; i += 1) {
          if (lowest < 0 && layer < 2 && i % 3 && j % 4) continue;
          const k = (layer - lowest) * 20 + j * 4 + i;
          const mIdx = (k * 13 + (layer - lowest) * 3) % modelCount;
          const geo = loadedGeometries[mIdx];
          if (!geo.boundingBox) geo.computeBoundingBox();
          geo.boundingBox?.getSize(supportDims);
          const maxDim = Math.max(supportDims.x, supportDims.y, supportDims.z, 0.001);
          const defScale = groceryScaleFor(MODEL_DEFS[mIdx]?.name ?? "").cargoMul;
          const s = Math.min(0.406 / maxDim, Math.max(0.34 / maxDim, cargoScale * defScale));
          _scratchPosition.set(
            ((i - 1.5) / 1.5) * supportSpanX + 0.014 * Math.sin(k * 2),
            0.08 + layer * supportStepY + 0.02 * Math.sin(5 * k),
            ((2 - j) / 2) * supportSpanZ + 0.014 * Math.cos(7 * k),
          );
          _scratchQuat.setFromEuler(
            new THREE.Euler(0.27 * Math.sin(k * 7), k * 0.91, 0.35 * Math.cos(k)),
          );
          _scratchScale.setScalar(s);
          const mat = new THREE.Matrix4().compose(_scratchPosition, _scratchQuat, _scratchScale);
          if (layer === lowest) {
            const low = supportBox.copy(geo.boundingBox).applyMatrix4(mat).min.y;
            mat.setPosition(_scratchPosition.setY(_scratchPosition.y + bottomY - low));
          }
          let arr = supportBins.get(mIdx);
          if (!arr) { arr = []; supportBins.set(mIdx, arr); }
          arr.push({ mat, shade: layer <= 0 ? 0.76 : layer === 1 ? 0.88 : 1.0 });
        }
      }
    }
    for (const [mIdx, parts] of supportBins) {
      const im = new THREE.InstancedMesh(loadedGeometries[mIdx], loadedMaterials[mIdx], parts.length);
      im.userData.isSharedGeometry = true;
      im.userData.isSharedMaterial = true;
      im.userData.isCargoSupport = true;
      for (let i = 0; i < parts.length; i += 1) {
        im.setMatrixAt(i, parts[i].mat);
        _scratchColor.setRGB(parts[i].shade, parts[i].shade, parts[i].shade);
        im.setColorAt(i, _scratchColor);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      supportGroup.add(im);
    }
    group.add(supportGroup);
  }

  // * Living Cargo: expose the per-model InstancedMesh map and start empty.
  // * cargoLoad.js drives per-frame fullness from the synced round scores.
  group.userData.cargoImSlots = cargoImSlots;
  group.userData.cargoSlotCount = GRID.length;
  group.userData.cargoSupport = supportGroup;
  setCargoFillCount(group, 0);
}

/**
 * * Living Cargo — shows the first N groceries of a bay's fill-order list.
 * * Cheap enough to call per frame (visibility writes are skipped when unchanged).
 *
 * @param {THREE.Group | null | undefined} cargoBay Bay group built by {@link createCargoBay}.
 * @param {number} count Exact visible grocery count (clamped to the bay's item list).
 */
export function setCargoFillCount(cargoBay, count) {
  const slots = cargoBay?.userData?.cargoImSlots;
  if (!slots || slots.length === 0) return;

  const totalSlots = /** @type {number} */ (cargoBay.userData.cargoSlotCount ?? 30);
  const safeCount = Number.isFinite(count) ? count : 0;
  const visibleCount = Math.max(0, Math.min(totalSlots, Math.round(safeCount)));
  const prevCount = /** @type {number | undefined} */ (cargoBay.userData.cargoFillCount);

  if (prevCount !== visibleCount) {
    cargoBay.userData.cargoFillCount = visibleCount;

    for (const { im, gridIndices } of slots) {
      // * gridIndices is sorted ascending — count how many are < visibleCount.
      let imCount = 0;
      for (const gi of gridIndices) {
        if (gi < visibleCount) imCount += 1;
        else break;
      }
      if (im.count !== imCount) {
        im.count = imCount;
      }
    }

    const supportGroup = cargoBay.userData.cargoSupport;
    if (supportGroup) {
      supportGroup.visible = visibleCount > 0;
    }

    // * Elastic pop-in when a stocked cart steps up a fill phase (10→20 or 20→30).
    if (prevCount != null && prevCount > 0 && visibleCount > prevCount) {
      cargoBay.userData.popStartMs = performance.now();
    } else if (visibleCount === 0) {
      cargoBay.userData.popStartMs = 0;
      cargoBay.scale.set(1, 1, 1);
    }
  }

  // * Advance active squash-and-stretch pop-in (early-outs when idle).
  const popStartMs = /** @type {number} */ (cargoBay.userData.popStartMs ?? 0);
  if (popStartMs > 0) {
    const elapsed = performance.now() - popStartMs;
    if (elapsed >= CARGO_POP_MS || elapsed < 0) {
      cargoBay.userData.popStartMs = 0;
      cargoBay.scale.set(1, 1, 1);
    } else {
      const t = elapsed / CARGO_POP_MS;
      const pulse = Math.sin(t * Math.PI * 1.5) * Math.exp(-3.5 * t) * 0.22;
      const sxz = 1 - pulse * 0.35;
      const sy = 1 + pulse;
      cargoBay.scale.set(sxz, sy, sxz);
    }
  }
}

/**
 * * Legacy fullness mapper — N maps fullness 0→1 onto CONFIG.cargo.baseItems→maxItems.
 * * Prefer {@link setCargoFillCount} + life-cargo visual counts (CARGO-WT-1).
 *
 * @param {THREE.Group | null | undefined} cargoBay Bay group built by {@link createCargoBay}.
 * @param {number} fullness01 Cargo fullness in [0, 1].
 */
export function setCargoFill(cargoBay, fullness01) {
  const cargoCfg = CONFIG.cargo;
  const itemsLen = cargoBay?.userData?.cargoSlotCount ?? cargoBay?.userData?.cargoItems?.length ?? 0;
  const base = THREE.MathUtils.clamp(cargoCfg?.baseItems ?? 2, 0, itemsLen || 18);
  const max = THREE.MathUtils.clamp(cargoCfg?.maxItems ?? (itemsLen || 18), base, itemsLen || 18);
  const f = THREE.MathUtils.clamp(Number.isFinite(fullness01) ? fullness01 : 0, 0, 1);
  setCargoFillCount(cargoBay, Math.round(THREE.MathUtils.lerp(base, max, f)));
}

/**
 * Builds a deterministic Fisher-Yates permutation of `[0..modelCount-1]` seeded from
 * `seedStr` (FNV-1a 32-bit → Mulberry32) so host and every remote client emit the exact
 * same ordered grocery model sequence for a given spill eventId (BASKET-SYNC-01).
 *
 * @param {number} modelCount
 * @param {string | null | undefined} seedStr
 * @returns {number[]}
 */
export function buildDeterministicGroceryModelOrder(modelCount, seedStr) {
  const n = Math.max(0, Math.floor(Number(modelCount) || 0));
  const order = Array.from({ length: n }, (_, k) => k);
  if (n <= 1) return order;
  let rand = Math.random;
  if (typeof seedStr === "string" && seedStr.length > 0) {
    let h = 0x811c9dc5;
    for (let i = 0; i < seedStr.length; i += 1) {
      h ^= seedStr.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    let state = h >>> 0;
    rand = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * * Spawns up to `count` grocery items at the cart's position with velocity
 * * derived from the cart's linear velocity plus random scatter. Models are
 * * randomly selected; if a model's pool is full, another is picked.
 *
 * @param {string} cartId Unique identifier of the owning cart.
 * @param {{ x: number, y: number, z: number }} cartPosParam World-space cart position.
 * @param {{ x: number, y: number, z: number, w: number }} cartQuatParam Rapier quaternion.
 * @param {{ x: number, y: number, z: number }} cartLinvelParam Cart's current linear velocity.
 * @param {number} [count=6] Number of grocery items to spawn (clamped to available slots).
 * @param {THREE.Object3D} [cargoBay=null] Optional cargo bay group to hide on spill.
 * @param {string | null} [eventId=null] Optional host-stamped spill event ID for diagnostics.
 */
export function triggerSpill(cartId, cartPosParam, cartQuatParam, cartLinvelParam, count = 6, cargoBay = null, eventId = null) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.min(POOL_SIZE, Math.floor(count))) : 6;
  // * Despawn in-basket groceries immediately; stripped/empty spills (count <= 0) emit nothing.
  if (cargoBay) {
    hideCargoBay(cargoBay);
    if (cargoBay.parent) hideCargoBay(cargoBay.parent);
  }
  if (safeCount <= 0) return;

  const resolvedEventId = (typeof eventId === "string" && eventId.length > 0)
    ? eventId
    : peekPendingSpillEventId();

  if (instancedMeshes.length === 0 || !worldRef) {
    // * Queue the call — init() hasn't finished loading GLTF models yet.
    // * The args are replayed verbatim once init() resolves.
    if (pendingSpills.length >= MAX_PENDING_QUEUE) pendingSpills.shift();
    pendingSpills.push([cartId, cartPosParam, cartQuatParam, cartLinvelParam, safeCount, cargoBay, resolvedEventId]);
    return;
  }

  const rawPos = (cartPosParam && typeof cartPosParam === "object") ? cartPosParam : null;
  const rawQuat = (cartQuatParam && typeof cartQuatParam === "object") ? cartQuatParam : null;
  const rawLinvel = (cartLinvelParam && typeof cartLinvelParam === "object") ? cartLinvelParam : null;

  const posX = rawPos && Number.isFinite(rawPos.x) ? rawPos.x : 0;
  const posY = rawPos && Number.isFinite(rawPos.y) ? rawPos.y : 0;
  const posZ = rawPos && Number.isFinite(rawPos.z) ? rawPos.z : 0;
  const lvX = rawLinvel && Number.isFinite(rawLinvel.x) ? rawLinvel.x : 0;
  const lvY = rawLinvel && Number.isFinite(rawLinvel.y) ? rawLinvel.y : 0;
  const lvZ = rawLinvel && Number.isFinite(rawLinvel.z) ? rawLinvel.z : 0;

  const cartThreeQuat = _cartSpillQuat.set(
    rawQuat && Number.isFinite(rawQuat.x) ? rawQuat.x : 0,
    rawQuat && Number.isFinite(rawQuat.y) ? rawQuat.y : 0,
    rawQuat && Number.isFinite(rawQuat.z) ? rawQuat.z : 0,
    rawQuat && Number.isFinite(rawQuat.w) ? rawQuat.w : 1,
  );
  if (cartThreeQuat.lengthSq() > 1e-8) {
    cartThreeQuat.normalize();
  } else {
    cartThreeQuat.identity();
  }
  const now = performance.now();
  let spawned = 0;
  /** @type {Array<{ id: string, collectionId: string }>} */
  const spawnedDiagItems = [];

  // * Build a deterministic ordered list of loaded model indices per spill eventId so
  // * host and every remote peer emit the exact same grocery model sequence (BASKET-SYNC-01).
  const modelCount = instancedMeshes.length;
  const modelOrder = buildDeterministicGroceryModelOrder(modelCount, resolvedEventId);

  const ringBaseAngle = Math.random() * Math.PI * 2;

  for (let attempt = 0; attempt < safeCount; attempt += 1) {
    let slot = null;

    // * Target a specific model pool first for exact cross-client model parity.
    const targetModelIdx = modelOrder[attempt % modelOrder.length];
    const baseIdx = targetModelIdx * PER_MODEL_POOL;
    const baseEnd = Math.min(baseIdx + PER_MODEL_POOL, pool.length);
    for (let i = baseIdx; i < baseEnd; i += 1) {
      if (!pool[i].active) {
        slot = pool[i];
        break;
      }
    }

    // * If target model pool is full on an eventId-synchronized spill, evict the
    // * earliest-fading slot within that SAME model pool before falling back to another
    // * model so ordered model IDs stay aligned across clients.
    if (!slot && resolvedEventId && baseIdx < baseEnd) {
      let oldestSame = pool[baseIdx];
      for (let i = baseIdx + 1; i < baseEnd; i += 1) {
        if (pool[i].fadeStartMs < oldestSame.fadeStartMs) {
          oldestSame = pool[i];
        }
      }
      slot = oldestSame;
    }

    // * Fallback: target pool slice empty — try any other pool.
    if (!slot) {
      for (let m = 0; m < modelOrder.length; m += 1) {
        if (modelOrder[m] === targetModelIdx) continue;
        const fbBase = modelOrder[m] * PER_MODEL_POOL;
        const fbEnd = Math.min(fbBase + PER_MODEL_POOL, pool.length);
        for (let i = fbBase; i < fbEnd; i += 1) {
          if (!pool[i].active) {
            slot = pool[i];
            break;
          }
        }
        if (slot) break;
      }
    }

    // * Pool exhausted — evict the earliest-fading (or oldest) active slot so fresh
    // * hits never silently drop groceries or spill juice during 4-player chaos.
    if (!slot && pool.length > 0) {
      let oldest = pool[0];
      for (let i = 1; i < pool.length; i += 1) {
        if (pool[i].fadeStartMs < oldest.fadeStartMs) {
          oldest = pool[i];
        }
      }
      slot = oldest;
    }

    if (!slot) break;

    const wasActive = slot.active;
    const spawnedIdx = spawned;

    // * Fan spilled items around a 360° ring at basket-rim height so they erupt outward
    // * cleanly instead of stacking on a few fixed points.
    const angle =
      ringBaseAngle +
      (spawnedIdx / Math.max(1, safeCount)) * Math.PI * 2 +
      (Math.random() - 0.5) * 0.65;
    const rimRadius = 0.16 + Math.random() * 0.24;
    const rimHeight = 0.45 + Math.random() * 0.32;
    _scratchPosition.set(
      Math.cos(angle) * rimRadius,
      rimHeight,
      Math.sin(angle) * rimRadius,
    );

    // * Rotate local offset by cart orientation, then add to cart world position.
    _scratchPosition.applyQuaternion(cartThreeQuat);
    _scratchPosition.x += posX;
    _scratchPosition.y += posY;
    _scratchPosition.z += posZ;

    // * Wake and teleport the rigidbody to the spawn position.
    slot.body.setTranslation(
      { x: _scratchPosition.x, y: _scratchPosition.y, z: _scratchPosition.z },
      true,
    );
    slot.body.setEnabled(true);
    slot.body.wakeUp();

    const { x: velX, y: velY, z: velZ } = spillVelocity(lvX, lvZ, angle);
    slot.body.setLinvel({ x: velX, y: velY, z: velZ }, true);

    // * Snappy end-over-end tumble spin for cartons, cans, and baguettes.
    const spinMag = 9 + Math.random() * 6;
    slot.body.setAngvel(
      {
        x: (Math.random() - 0.5) * 2 * spinMag,
        y: (Math.random() - 0.5) * 2 * spinMag,
        z: (Math.random() - 0.5) * 2 * spinMag,
      },
      true,
    );

    slot.active = true;
    slot.recycleY = Math.min(-45, posY - 20);
    slot.spawnTimeMs = now;
    slot.kickUntil = 0;
    slot.baseScale = 0.9 + Math.random() * 0.22;
    slot.cartId = cartId;
    slot.fadeStartMs = now + FADE_DELAY_MS;
    slot.fadePoseCached = false;
    slot.hadInitialSync = false;

    // A remote spill can arrive between visual updates. Publish the starting
    // transform before making the instance visible, including on slot reuse.
    const rotation = slot.body.rotation();
    _scratchQuat.set(rotation.x, rotation.y, rotation.z, rotation.w);
    _scratchScale.setScalar(slot.baseScale * 0.62);
    _scratchMatrix.compose(_scratchPosition, _scratchQuat, _scratchScale);
    slot.meshRef.setMatrixAt(slot.meshIndex, _scratchMatrix);
    slot.meshRef.instanceMatrix.needsUpdate = true;

    // Keep spill IDs fixed. Skip unused instances after the last live slot
    // in both the driving view and the reflection.
    slot.meshRef.count = Math.max(slot.meshRef.count, slot.meshIndex + 1);
    if (!wasActive) {
      activeSlotCount += 1;
      slot.meshRef.userData.activeSlots = (slot.meshRef.userData.activeSlots ?? 0) + 1;
      slot.meshRef.visible = true;
    }

    const assignedModelIdx = Math.floor(pool.indexOf(slot) / PER_MODEL_POOL);
    const modelName = MODEL_DEFS[assignedModelIdx]?.name ?? "grocery";
    spawnedDiagItems.push({ id: `${modelName}-${spawned}`, collectionId: "groceries" });
    spawned += 1;
  }

  // * Signature spill juice: one supermarket-themed debris burst + procedural clatter per
  // * spill. Fired here — the sole choke point for host, P2P `MSG.spill` replay, and the
  // * pending-init replay — so every peer gets identical feedback with no divergence risk.
  if (spawned > 0) {
    recordBasketSpillEvent({
      eventId: resolvedEventId,
      slot: Number(cartId),
      basketId: "groceries",
      collectionId: "groceries",
      items: spawnedDiagItems,
    });
    playSpillFeedback({ x: posX, y: posY, z: posZ }, spawned, Math.hypot(lvX, lvY, lvZ));
  }
}

/**
 * * Immediately begins fade-out for all active grocery items belonging to a cart.
 * * Called when the cart respawns so its spilled items don't linger indefinitely.
 *
 * @param {string} cartId Cart whose grocery items should start fading.
 */
export function releaseByCartId(cartId) {
  const now = performance.now();
  for (let i = 0; i < pool.length; i += 1) {
    const slot = pool[i];
    if (slot.active && slot.cartId === cartId) {
      // * Never push an already-fading slot backward to full scale.
      slot.fadeStartMs = Math.min(slot.fadeStartMs, now);
    }
  }
}

/**
 * * Advances all active grocery items: copies Rapier transforms into each
 * * slot's InstancedMesh, handles fade-out scaling, and recycles inactive slots.
 *
 * @param {number} _dt Frame delta in seconds (unused — Rapier advances on its own).
 * @param {number} now Current time in milliseconds (performance.now()).
 */
export function update(_dt, now, scatter = false) {
  if (activeSlotCount <= 0 || instancedMeshes.length === 0 || !worldRef) return;

  const dirtyMeshes = _dirtyMeshes;
  dirtyMeshes.clear();

  for (let i = 0; i < pool.length; i += 1) {
    const slot = pool[i];

    if (!slot.active) continue;

    // * Fade-out: scale ramps from 1 → 0 over FADE_DURATION_MS.
    // Recycle debris lost over an edge before it accelerates far below the arena.
    if (slot.hadInitialSync && slot.meshRef.instanceMatrix.array[slot.meshIndex * 16 + 13] < (slot.recycleY ?? -45)) {
      slot.fadeStartMs = now - FADE_DURATION_MS;
    }
    if (now > slot.fadeStartMs) {
      if (!slot.fadePoseCached) {
        const translation = slot.body.translation();
        const rotation = slot.body.rotation();
        slot.fadePos.set(translation.x, translation.y, translation.z);
        slot.fadeQuat.set(rotation.x, rotation.y, rotation.z, rotation.w);
        slot.fadePoseCached = true;
      }
      if (slot.body.isEnabled()) {
        slot.body.setEnabled(false);
      }
      const fadeProgress =
        (now - slot.fadeStartMs) / FADE_DURATION_MS;
      if (fadeProgress >= 1) {
        // * Fully faded — recycle slot.
        slot.active = false;
        slot.cartId = null;
        slot.fadePoseCached = false;
        slot.hadInitialSync = false;
        activeSlotCount = Math.max(0, activeSlotCount - 1);
        const rem = Math.max(0, (slot.meshRef.userData.activeSlots ?? 1) - 1);
        slot.meshRef.userData.activeSlots = rem;
        if (rem === 0) {
          slot.meshRef.visible = false;
          slot.meshRef.count = 0;
        } else if (slot.meshIndex === slot.meshRef.count - 1) {
          // Each model occupies a contiguous slice of the pool in mesh index order.
          let last = i - 1;
          while (last >= i - slot.meshIndex && !pool[last].active) last--;
          slot.meshRef.count = last - (i - slot.meshIndex) + 1;
        }

        // * Set instance to scale 0 (invisible) at off-screen position.
        _scratchMatrix.compose(
          _scratchPosition.set(0, -999, 0),
          _scratchQuat.identity(),
          _zeroScale,
        );
        slot.meshRef.setMatrixAt(slot.meshIndex, _scratchMatrix);
        dirtyMeshes.set(slot.meshRef, true);
        continue;
      }

      // * Cubic ease-in shrink toward zero using cached frozen pose (zero WASM calls).
      const easeOut = 1 - fadeProgress * fadeProgress * fadeProgress;
      const s = easeOut * slot.baseScale;
      _scratchScale.set(s, s, s);
      _scratchMatrix.compose(slot.fadePos, slot.fadeQuat, _scratchScale);
      slot.meshRef.setMatrixAt(slot.meshIndex, _scratchMatrix);
      dirtyMeshes.set(slot.meshRef, true);
    } else if (slot.body.isEnabled()) {
      const ageMs = now - slot.spawnTimeMs;
      const popping = ageMs >= 0 && ageMs < SPAWN_POP_MS;
      if (scatter && slot.hadInitialSync) {
        const matrix = slot.meshRef.instanceMatrix.array;
        const offset = slot.meshIndex * 16 + 12;
        scatterLooseItem(slot, matrix[offset], matrix[offset + 1], matrix[offset + 2], now);
      }
      // * Skip Rapier WASM reads & GPU uploads for settled sleeping bodies (once pop-in ends).
      if (slot.hadInitialSync && !popping && slot.body.isSleeping?.()) continue;
      // * Active and not fading — copy Rapier transform into instance matrix.
      const translation = slot.body.translation();
      const rotation = slot.body.rotation();
      _scratchPosition.set(translation.x, translation.y, translation.z);
      _scratchQuat.set(rotation.x, rotation.y, rotation.z, rotation.w);

      // * Crisp pop-in (0.62 → 1.08 → 1.0) over the first 120 ms of flight.
      let s = slot.baseScale;
      if (popping) {
        const pt = ageMs / SPAWN_POP_MS;
        const popMul = 0.62 + 0.38 * pt + Math.sin(pt * Math.PI) * 0.14;
        s *= popMul;
      }
      _scratchScale.set(s, s, s);
      _scratchMatrix.compose(_scratchPosition, _scratchQuat, _scratchScale);
      slot.meshRef.setMatrixAt(slot.meshIndex, _scratchMatrix);
      slot.hadInitialSync = true;
      dirtyMeshes.set(slot.meshRef, true);
    }
  }

  for (const [mesh] of dirtyMeshes) {
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/**
 * Full teardown (bodies, meshes, GPU resources). Module-private on purpose:
 * the public lifecycle is level-swap re-entry via {@link init}, which clears
 * active slots and keeps decoded GLBs warm; only the rare physics-world
 * replacement inside init() needs the full rebuild.
 *
 * @param {THREE.Scene | null | undefined} scene Active Three.js scene.
 * @param {import("@dimforge/rapier3d").World | null | undefined} world Active Rapier physics world.
 */
function dispose(scene, world) {
  for (const release of pendingBayDisposals.values()) release();
  spareBay?.removeFromParent();
  spareBay?.traverse((child) => {
    if (child instanceof THREE.InstancedMesh) child.dispose();
  });
  spareBay = null;
  pendingSpills.length = 0;
  pendingBays.length = 0;
  activeSlotCount = 0;

  for (const im of instancedMeshes) {
    if (scene) scene.remove(im);
    // * Geometry is shared with cargo bays (loadedGeometries) — dispose once below.
    // * Spill materials share texture maps with cargo materials; free maps once there.
    if (Array.isArray(im.material)) {
      im.material.forEach((m) => m?.dispose?.());
    } else {
      im.material?.dispose?.();
    }
    im.dispose();
  }
  instancedMeshes = [];

  const bodyWorld = world ?? worldRef;
  for (let i = 0; i < pool.length; i += 1) {
    const slot = pool[i];
    if (slot.body && bodyWorld) {
      try {
        bodyWorld.removeRigidBody(slot.body);
      } catch {
        // World may already be gone.
      }
    }
  }

  pool = [];

  for (const geo of loadedGeometries) geo?.dispose();
  for (const mat of loadedMaterials) {
    for (const key in mat) {
      if (mat[key] && mat[key].isTexture) {
        mat[key].dispose();
      }
    }
    mat.dispose();
  }
  loadedGeometries = [];
  loadedMaterials = [];

  ready = false;
  initInFlight = null;
  sceneRef = null;
  worldRef = null;
}

/**
 * Temporarily reveals idle grocery InstancedMeshes (all instances parked at scale 0,
 * y = -999) during warm-up renders so BOTH the main composer pass and planar mirror
 * (`Reflector`) pass compile + finalize their shader programs under the loading overlay
 * instead of stalling ~490 ms on the first live-play collision/spill (PORT-02B-SHADER).
 * @param {boolean} visible
 */
export function setPoolMeshesVisibleForWarmup(visible) {
  for (const im of instancedMeshes) {
    if (!im) continue;
    if (visible) {
      im.count = Math.max(1, im.count);
      im.visible = true;
    } else if ((im.userData?.activeSlots ?? 0) === 0) {
      im.count = 0;
      im.visible = false;
    }
  }
}

// ─── DEV tuning aid ──────────────────────────────────────────────────────────
// * `window.CartClashGrocery.sizes()` prints the ACTUAL effective dimensions of
// * every loaded grocery (spill world size and basket-cargo size) so scale-tuning
// * sessions work from real numbers, not the config's intent. `scales` exposes
// * the live GROCERY_SCALES table for reference (edits require a reload — spill
// * geometry + colliders bake at pool init).
if (import.meta.env.DEV && typeof window !== "undefined") {
  /** @type {any} */ (window).CartClashGrocery = {
    scales: GROCERY_SCALES,
    sizes() {
      if (loadedGeometries.length === 0) {
        console.log("[CartClashGrocery] Pool not initialized yet — start a round first.");
        return;
      }
      const rows = MODEL_DEFS.map((def, i) => {
        const geo = loadedGeometries[i];
        if (!geo) return { model: def.name, loaded: false };
        if (!geo.boundingBox) geo.computeBoundingBox();
        const s = new THREE.Vector3();
        geo.boundingBox?.getSize(s);
        const tune = groceryScaleFor(def.name);
        const cargoMul = GROCERY_SCALES.cargoScale * tune.cargoMul;
        const f = (n) => Number(n.toFixed(3));
        return {
          model: def.name,
          "spill size (m)": `${f(s.x)} × ${f(s.y)} × ${f(s.z)}`,
          "cargo size (m)": `${f(s.x * cargoMul)} × ${f(s.y * cargoMul)} × ${f(s.z * cargoMul)}`,
          sizeM: tune.sizeM,
          cargoMul: tune.cargoMul,
        };
      });
      console.table(rows);
    },
  };
}

/** @param {any[]} paused Bodies to re-enable after the synchronous prediction replay. */
export function pauseSpillsForReplay(paused) {
  if (!activeSlotCount) return;
  for (const slot of pool) {
    if (!slot.active || !slot.body?.isEnabled()) continue;
    paused.push(slot.body);
    slot.body.setEnabled(false);
  }
}
