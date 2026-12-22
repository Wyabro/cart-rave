/**
 * basketVisuals.js — Runtime visuals, animation, and knockout spill for themed baskets
 * (BASKET-01 / BASKET-FILL-01 / BASKET-08-INTEGRATE).
 *
 * Responsibilities:
 *   - Loads & caches GLB-based themed baskets (Rave Crew + six ART-13 collections) and
 *     their matched layout JSON (`stages`, `meshLocal`, `base`) via shared GLTFLoader + Draco.
 *   - Parents cloned GLB scenes directly under `RaveGltfModel` (native cartrave4 coordinates,
 *     preserving authored offsets and scale).
 *   - Drives progressive fill visibility (`0..3` from `cargoFillLevelFor`):
 *       • ART-13 collections use exact `Slot` name membership + `offsetY` + `showBase` from JSON.
 *       • Rave Crew scales 0 / 4 / 8 / 12 dancers with raised Y offset and matching speaker stage.
 *   - Attaches batched decorative bases (`InstancedMesh`, sharing cached geometry & material)
 *     to the wrapper alongside the animated root — never counted in spill IDs, hidden at 0
 *     and on spill, and cleanly disposed on rapid selection switches.
 *   - Loops the collection's idle/dance clip (`Dance` for Rave Crew, `Idle` for ART-13 sets)
 *     both in `CartPreview` and on live arena carts.
 *   - On knockout / spill, detaches each currently loaded item at its live world pose into
 *     a Rapier dynamic rigidbody (matching GroceryPool's collision isolation, radial fountain
 *     burst, tumbling, arena bouncing, 8.5s + 1.5s fade lifetime, particles, and clatter SFX).
 *   - Provides a lightweight, physics-free `Groceries` pile with a 3-layer packed foundation
 *     for `CartPreview` matching the approved ART-13 visual reference.
 *
 * Purely cosmetic: never creates or modifies Rapier cart bodies, colliders, or driving mass.
 */

import { getWaterDeathSurfaceY } from "./waterDeathFx.js";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { getSharedDracoLoader } from "../loaders/sharedDracoLoader.js";
import { publicUrl } from "../utils/publicUrl.js";
import {
  DEFAULT_BASKET_ID,
  getBasketCollection,
  isGlbBasket,
  normalizeBasketId,
} from "../../shared/baskets.js";
import { GROCERY_DEFINITIONS } from "./groceryDefinitions.js";
import { raveGltfTuning } from "../stores/cartTuningStore.js";
import { scatterLooseItem } from "./spillScatter.js";
import { playSpillFeedback, spillVelocity } from "./spillFeedback.js";
import { RAPIER } from "../physics/rapierInstance.js";

/** @type {GLTFLoader | null} */
let _loader = null;

/** @returns {GLTFLoader} */
function getLoader() {
  if (!_loader) {
    _loader = new GLTFLoader();
    _loader.setDRACOLoader(getSharedDracoLoader());
  }
  return _loader;
}

/** Approved Rave Crew vertical lift in RaveGltfModel space (matches ART-13 pack.js). */
const RAVE_CREW_OFFSET_Y = 0.145;

/**
 * @typedef {{
 *   level: number,
 *   offsetY: number,
 *   items: string[],
 *   showBase: boolean,
 * }} BasketLayoutStage
 *
 * @typedef {{
 *   mesh: string,
 *   position: [number, number, number],
 *   quaternion: [number, number, number, number],
 *   scale: [number, number, number],
 * }} BasketMeshTransform
 *
 * @typedef {{
 *   name?: string,
 *   stages: BasketLayoutStage[],
 *   meshLocal?: BasketMeshTransform[],
 *   base?: BasketMeshTransform[],
 * }} BasketLayoutData
 *
 * @typedef {{
 *   geometry: THREE.BufferGeometry,
 *   material: THREE.Material,
 *   matrices: THREE.Matrix4[],
 * }} BasketBaseBatch
 *
 * @typedef {{
 *   scene: THREE.Group,
 *   animations: THREE.AnimationClip[],
 *   layout?: BasketLayoutData | null,
 *   baseBatches?: BasketBaseBatch[] | null,
 * }} CachedBasketGltf
 */

/** @type {Map<string, CachedBasketGltf>} */
const _basketCache = new Map();

/** @type {Map<string, Promise<CachedBasketGltf | null>>} */
const _basketInFlight = new Map();

/** @type {Promise<Array<{ name: string, geometry: THREE.BufferGeometry, material: THREE.Material, cargoMul: number }> | null> | null} */
let _previewGroceriesPromise = null;

/** @type {Array<{ name: string, geometry: THREE.BufferGeometry, material: THREE.Material, cargoMul: number }> | null} */
let _previewGroceriesCache = null;

/** Cached shared geometries for the Rave Crew decorative speaker stage. */
/** @type {{
 *   shellBox: THREE.BoxGeometry,
 *   tintBox: THREE.BoxGeometry,
 *   faceBox: THREE.BoxGeometry,
 *   discs: Map<string, THREE.CylinderGeometry>,
 * } | null} */
let _raveSpeakerGeos = null;

/** Cached shared materials for the Rave Crew decorative speaker stage. */
/** @type {{
 *   shell: THREE.Material,
 *   face: THREE.Material,
 *   tints: THREE.Material[],
 *   lamps: THREE.Material[],
 * } | null} */
let _raveSpeakerMats = null;

/**
 * Physical themed-basket spill tuning — matches GroceryPool's original spill experience
 * (collision-isolated Rapier dynamic bodies, 8.5s active + 1.5s smooth fade, snappy pop-in).
 */
const THEMED_SPILL_POOL_SIZE = 48;
/** Group 2 membership, collides with everything except group 1 (carts). */
const THEMED_SPILL_COLLISION_GROUPS = (0x0002 << 16) | 0xFFFE;
const THEMED_SPILL_FADE_DELAY_MS = 8500;
const THEMED_SPILL_FADE_DURATION_MS = 1500;
const THEMED_SPILL_SPAWN_POP_MS = 420;

/**
 * The death camera follows the victim under the arena. Other cameras see the
 * rim-level spill sent by gameFlow. Never change the host event coordinates.
 * @param {any} cart
 * @param {any} localCart
 * @param {{x:number,y:number,z:number}} pos
 */
export function spillViewPosition(cart, localCart, pos) {
  if (!cart || cart !== localCart || pos?.y !== 0.5) return pos;
  const center = cart.isShattering ? cart._shatterDeathPos : cart.mesh?.position;
  if (!center || center.y >= -2) return pos;
  const water = getWaterDeathSurfaceY();
  return { x: center.x, y: water != null && center.y < water ? water + .08 : center.y, z: center.z };
}
const THEMED_SPILL_FRICTION = 0.32;
const THEMED_SPILL_RESTITUTION = 0.34;
const THEMED_SPILL_KINEMATIC_GRAVITY = 14.0;

/** @type {import("@dimforge/rapier3d").World | null} */
let _spillWorldRef = null;

/**
 * Pre-allocated Rapier rigidbody slots for physical themed-basket spills.
 * @type {Array<{
 *   body: import("@dimforge/rapier3d").RigidBody | null,
 *   collider: import("@dimforge/rapier3d").Collider | null,
 *   active: boolean,
 *   cartId: string | null,
 *   scene: THREE.Scene | null,
 *   group: THREE.Group | null,
 *   recycleY?: number,
 *   spawnTimeMs: number,
 *   fadeStartMs: number,
 *   baseScale: number,
 *   fadePos: THREE.Vector3,
 *   fadeQuat: THREE.Quaternion,
 *   fadePoseCached: boolean,
 *   hadInitialSync: boolean,
 *   kickUntil?: number,
 *   kinVel: THREE.Vector3,
 *   kinAngVel: THREE.Vector3,
 *   kinFloorY: number,
 * }>}
 */
let _themedSpillPool = [];

/** Count of currently active physical themed-basket spill items (for O(1) idle early-out). */
let _activeThemedSpillCount = 0;

/**
 * Fallback kinematic slots used only when Rapier world has not been initialized
 * (e.g. isolated unit tests calling triggerThemedBasketSpill without WASM).
 * @type {typeof _themedSpillPool}
 */
const _kinematicSpillSlots = [];

/** Bounded diagnostic ring buffer of real production spills (BASKET-QA contract). */
const MAX_SPILL_HISTORY = 32;
let _spillEventCounter = 0;
/** @type {string | null} */
let _pendingSpillEventId = null;
/** @type {number | null} */
let _pendingSpillFillLevel = null;

/**
 * Stamps the wire `eid` for the next synchronous spill dispatch so remote clients
 * preserve the host's exact eventId without altering the 6-arg `triggerGrocerySpill`
 * callback signature.
 * @param {string | null} eid
 */
export function setPendingSpillEventId(eid) {
  _pendingSpillEventId = typeof eid === "string" && eid.length > 0 ? eid : null;
}

/**
 * Read-only peek of the wire `eid` stamped for the active synchronous spill dispatch
 * (used by GroceryPool to derive deterministic per-event model order without consuming it).
 * @returns {string | null}
 */
export function peekPendingSpillEventId() {
  return _pendingSpillEventId;
}

/**
 * Stamps the host-authoritative cargo fill level (`0..3`) for the next synchronous
 * remote spill dispatch so non-hosts spill the exact loaded item count even if
 * `stripLifeCargo` or a `lc: 0` snapshot ran first.
 * @param {number | null} fillLevel
 */
export function setPendingSpillFillLevel(fillLevel) {
  if (typeof fillLevel === "number" && Number.isFinite(fillLevel)) {
    _pendingSpillFillLevel = Math.max(0, Math.min(3, Math.floor(fillLevel)));
  } else {
    _pendingSpillFillLevel = null;
  }
}

/**
 * Computes how many top-level items in a GLB themed basket should be visible
 * for a given `cargoFillLevelFor()` bucket (`0` stripped, `1` ~1/3, `2` ~2/3, `3` full).
 *
 * Rave Crew (12 dancers): 0 → 4 → 8 → 12. Other collections scale proportionally
 * when no explicit JSON stage table is provided.
 *
 * @param {number} totalItems
 * @param {number} fillLevel
 * @returns {number}
 */
export function themedBasketVisibleCountForFillLevel(totalItems, fillLevel) {
  const total = Math.max(0, Math.floor(Number(totalItems) || 0));
  if (total === 0) return 0;
  const level = Math.max(0, Math.min(3, Math.floor(Number(fillLevel) || 0)));
  if (level <= 0) return 0;
  if (level >= 3) return total;
  const oneThird = Math.max(1, Math.min(total, Math.round(total / 3)));
  if (level === 1) return oneThird;
  const twoThirds = Math.max(1, Math.min(total, Math.round((total * 2) / 3)));
  if (total >= 3) {
    return Math.max(oneThird + 1, Math.min(total - 1, twoThirds));
  }
  return Math.max(oneThird, twoThirds);
}

/**
 * Returns the top-level item nodes inside a cloned themed basket GLB scene.
 *
 * @param {THREE.Object3D | null | undefined} root
 * @returns {THREE.Object3D[]}
 */
function getThemedBasketItemNodes(root) {
  if (!root || !Array.isArray(root.children)) return [];
  const collectionGroup =
    root.children.length === 1 && root.children[0].children.length > 0
      ? root.children[0]
      : root;
  return collectionGroup.children;
}

/**
 * Applies `layout.meshLocal` transforms to named mesh nodes inside `root`.
 * Called before first display and when constructing a detached spill without a live pose,
 * preserving the original node hierarchy for `copyPoseHierarchy`.
 *
 * @param {THREE.Object3D | null | undefined} root
 * @param {BasketLayoutData | null | undefined} layout
 */
function applyMeshLocalToBasketRoot(root, layout) {
  if (!root || !Array.isArray(layout?.meshLocal) || layout.meshLocal.length === 0) return;
  for (let i = 0; i < layout.meshLocal.length; i += 1) {
    const entry = layout.meshLocal[i];
    if (!entry?.mesh) continue;
    const node = root.getObjectByName(entry.mesh);
    if (!node) continue;
    if (Array.isArray(entry.position) && entry.position.length >= 3) {
      node.position.set(entry.position[0], entry.position[1], entry.position[2]);
    }
    if (Array.isArray(entry.quaternion) && entry.quaternion.length >= 4) {
      node.quaternion.set(
        entry.quaternion[0],
        entry.quaternion[1],
        entry.quaternion[2],
        entry.quaternion[3],
      );
    }
    if (Array.isArray(entry.scale) && entry.scale.length >= 3) {
      node.scale.set(entry.scale[0], entry.scale[1], entry.scale[2]);
    }
  }
}

/**
 * Resolves the layout stage entry for `fillLevel` (`0..3`).
 *
 * @param {BasketLayoutData | null | undefined} layout
 * @param {number} fillLevel
 * @returns {BasketLayoutStage | null}
 */
function resolveLayoutStage(layout, fillLevel) {
  if (!Array.isArray(layout?.stages) || layout.stages.length === 0) return null;
  const level = Math.max(0, Math.min(3, Math.floor(Number(fillLevel) || 0)));
  return layout.stages.find((s) => s.level === level) ?? layout.stages[level] ?? null;
}

/**
 * Applies `fillLevel` (`0..3`) visibility, stage `offsetY`, and decorative base visibility
 * to a themed basket root. Uses exact `Slot` name membership when JSON `layout.stages`
 * is present; falls back to proportional count for Rave Crew.
 *
 * @param {THREE.Object3D | null | undefined} root
 * @param {number} fillLevel
 * @param {BasketLayoutData | null | undefined} [layout]
 * @param {THREE.Object3D | null | undefined} [baseGroup]
 * @param {string | null | undefined} [basketId]
 * @returns {THREE.Object3D[]} The visible (loaded) item nodes.
 */
function applyFillLevelToBasketRoot(root, fillLevel, layout = null, baseGroup = null, basketId = null) {
  const items = getThemedBasketItemNodes(root);
  const clampedLevel = Math.max(0, Math.min(3, Math.floor(Number(fillLevel) || 0)));
  const stage = resolveLayoutStage(layout, clampedLevel);

  /** @type {THREE.Object3D[]} */
  const loaded = [];

  if (stage) {
    if (root && Number.isFinite(stage.offsetY)) {
      root.position.y = stage.offsetY;
    }
    const allowed = new Set(Array.isArray(stage.items) ? stage.items : []);
    for (let i = 0; i < items.length; i += 1) {
      const show = allowed.has(items[i].name);
      items[i].visible = show;
      if (show) loaded.push(items[i]);
    }
    if (baseGroup) {
      baseGroup.visible = Boolean(stage.showBase);
    }
    return loaded;
  }

  // * Rave Crew / legacy GLB without JSON stages: proportional count + approved Y lift.
  if (root && basketId === "rave-crew") {
    root.position.y = RAVE_CREW_OFFSET_Y;
  }
  const visibleCount = themedBasketVisibleCountForFillLevel(items.length, clampedLevel);
  for (let i = 0; i < items.length; i += 1) {
    const show = i < visibleCount;
    items[i].visible = show;
    if (show) loaded.push(items[i]);
  }
  if (baseGroup) {
    baseGroup.visible = clampedLevel > 0;
  }
  return loaded;
}

/**
 * Builds pre-batched decorative base matrix lists from `layout.base` by grouping duplicate
 * source meshes so each unique mesh renders as one `THREE.InstancedMesh` sharing cached
 * geometry and material.
 *
 * @param {THREE.Object3D} sceneRoot
 * @param {BasketLayoutData | null | undefined} layout
 * @returns {BasketBaseBatch[]}
 */
function buildBaseBatchesFromLayout(sceneRoot, layout) {
  if (!sceneRoot || !Array.isArray(layout?.base) || layout.base.length === 0) return [];
  /** @type {Map<string, BasketBaseBatch>} */
  const byMeshName = new Map();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();

  for (let i = 0; i < layout.base.length; i += 1) {
    const entry = layout.base[i];
    if (!entry?.mesh) continue;
    let batch = byMeshName.get(entry.mesh);
    if (!batch) {
      const node = sceneRoot.getObjectByName(entry.mesh);
      /** @type {THREE.Mesh | null} */
      let sourceMesh = null;
      if (node instanceof THREE.Mesh) {
        sourceMesh = node;
      } else if (node) {
        node.traverse((child) => {
          if (!sourceMesh && child instanceof THREE.Mesh) sourceMesh = child;
        });
      }
      if (!sourceMesh) continue;
      const rawMat = Array.isArray(sourceMesh.material) ? sourceMesh.material[0] : sourceMesh.material;
      if (!sourceMesh.geometry || !rawMat) continue;
      batch = {
        geometry: sourceMesh.geometry,
        material: rawMat,
        matrices: [],
      };
      byMeshName.set(entry.mesh, batch);
    }
    const p = entry.position;
    const q = entry.quaternion;
    const s = entry.scale;
    pos.set(p?.[0] ?? 0, p?.[1] ?? 0, p?.[2] ?? 0);
    quat.set(q?.[0] ?? 0, q?.[1] ?? 0, q?.[2] ?? 0, q?.[3] ?? 1).normalize();
    scl.set(s?.[0] ?? 1, s?.[1] ?? 1, s?.[2] ?? 1);
    const mat = new THREE.Matrix4().compose(pos, quat, scl);
    batch.matrices.push(mat);
  }

  return Array.from(byMeshName.values()).filter((b) => b.matrices.length > 0);
}

/**
 * Instantiates a batched decorative base group from pre-computed `BasketBaseBatch[]`.
 * Shares cached geometry & material (`isSharedGeometry`, `isSharedMaterial`).
 *
 * @param {BasketBaseBatch[] | null | undefined} batches
 * @returns {THREE.Group | null}
 */
function instantiateBaseGroupFromBatches(batches) {
  if (!Array.isArray(batches) || batches.length === 0) return null;
  const group = new THREE.Group();
  group.name = "themedBasketBase";
  group.userData.isThemedBasket = true;
  group.userData.isThemedBasketBase = true;

  for (let b = 0; b < batches.length; b += 1) {
    const batch = batches[b];
    const im = new THREE.InstancedMesh(batch.geometry, batch.material, batch.matrices.length);
    im.userData.isSharedGeometry = true;
    im.userData.isSharedMaterial = true;
    im.userData.isThemedBasket = true;
    im.userData.isThemedBasketBase = true;
    for (let i = 0; i < batch.matrices.length; i += 1) {
      im.setMatrixAt(i, batch.matrices[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  }
  return group;
}

/**
 * Builds the inverse-`RaveGltfModel` anchor group so cart-local coordinates (matching
 * `pack.js` / `cart.mesh` space) align identically on both live arena carts and `CartPreview`.
 *
 * @returns {THREE.Group}
 */
function createCartLocalAnchorInModelSpace() {
  const anchor = new THREE.Group();
  const s = Number.isFinite(raveGltfTuning.scale) && raveGltfTuning.scale > 0
    ? raveGltfTuning.scale
    : 2.25;
  const yOff = Number.isFinite(raveGltfTuning.yOffset) ? raveGltfTuning.yOffset : -1.195;
  anchor.rotation.y = -Math.PI / 2;
  anchor.scale.setScalar(1 / s);
  anchor.position.set(0, -yOff / s, 0);
  return anchor;
}

/**
 * Lazily initializes shared geometries and palette-matched materials for the Rave Crew
 * decorative speaker stage (matches ART-13 `pack.js` visual reference).
 *
 * @param {THREE.Object3D} raveScene
 */
function ensureRaveSpeakerAssets(raveScene) {
  if (!_raveSpeakerGeos) {
    const discs = new Map();
    for (const [r] of [[0.16], [0.16 * 0.82], [0.16 * 0.6], [0.16 * 0.24], [0.095], [0.095 * 0.82], [0.095 * 0.6], [0.095 * 0.24]]) {
      const key = r.toFixed(4);
      if (!discs.has(key)) {
        discs.set(key, new THREE.CylinderGeometry(r, r, 0.013, 16).rotateX(Math.PI / 2));
      }
    }
    _raveSpeakerGeos = {
      shellBox: new THREE.BoxGeometry(0.411, 0.638, 0.423),
      tintBox: new THREE.BoxGeometry(0.41, 0.034, 0.421),
      faceBox: new THREE.BoxGeometry(0.418, 0.015, 0.424),
      discs,
    };
  }

  if (!_raveSpeakerMats) {
    /** @type {THREE.Material[]} */
    const mats = [];
    for (let i = 0; i < 3; i += 1) {
      const dancer = raveScene?.getObjectByName?.(`Dancer${i}`);
      dancer?.traverse?.((o) => {
        if (o instanceof THREE.Mesh && o.material) {
          const m = Array.isArray(o.material) ? o.material[0] : o.material;
          if (m) mats.push(m);
        }
      });
    }
    const baseMat = mats[0]
      ? mats[0].clone()
      : new THREE.MeshStandardMaterial({ color: 0x252433, roughness: 0.6, metalness: 0.2 });
    const shell = /** @type {THREE.MeshStandardMaterial} */ (baseMat);
    if (shell.color) shell.color.setHex(0x252433);
    if (shell.emissive) shell.emissive.setHex(0x141321);
    shell.userData = { ...shell.userData, isSharedMaterial: true };

    const face = /** @type {THREE.MeshStandardMaterial} */ (shell.clone());
    if (face.color) face.color.setHex(0x464455);
    if (face.emissive) face.emissive.setHex(0x383649);
    face.userData = { ...face.userData, isSharedMaterial: true };

    const fallbackHex = [0xff48ca, 0x00f0ff, 0xffe600];
    const tints = [2, 4, 0].map((idx, c) => {
      const m = mats[idx] ?? new THREE.MeshStandardMaterial({ color: fallbackHex[c], emissive: fallbackHex[c], emissiveIntensity: 0.35 });
      m.userData = { ...m.userData, isSharedMaterial: true };
      return m;
    });
    const lamps = [3, 1, 5].map((idx, c) => {
      const m = mats[idx] ?? new THREE.MeshStandardMaterial({ color: fallbackHex[c], emissive: fallbackHex[c], emissiveIntensity: 0.6 });
      m.userData = { ...m.userData, isSharedMaterial: true };
      return m;
    });

    _raveSpeakerMats = { shell, face, tints, lamps };
  }
}

/**
 * Builds the batched Rave Crew speaker stage decorative base (3×4 cabinets + front woofers).
 * Attached alongside the animated root in `wrapper`, hidden at level 0 and on spill.
 *
 * @param {THREE.Object3D} raveScene
 * @returns {THREE.Group}
 */
function buildRaveSpeakerBaseGroup(raveScene) {
  ensureRaveSpeakerAssets(raveScene);
  const geos = /** @type {NonNullable<typeof _raveSpeakerGeos>} */ (_raveSpeakerGeos);
  const mats = /** @type {NonNullable<typeof _raveSpeakerMats>} */ (_raveSpeakerMats);

  const anchor = createCartLocalAnchorInModelSpace();
  anchor.name = "themedBasketBase";
  anchor.userData.isThemedBasket = true;
  anchor.userData.isThemedBasketBase = true;

  /** @type {Map<string, { geometry: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[] }>} */
  const buckets = new Map();
  let bucketSeq = 0;
  /** @type {WeakMap<THREE.BufferGeometry, number>} */
  const geoIds = new WeakMap();
  /** @type {WeakMap<THREE.Material, number>} */
  const matIds = new WeakMap();

  const pushInst = (geo, mat, x, y, z) => {
    let gid = geoIds.get(geo);
    if (gid === undefined) { gid = ++bucketSeq; geoIds.set(geo, gid); }
    let mid = matIds.get(mat);
    if (mid === undefined) { mid = ++bucketSeq; matIds.set(mat, mid); }
    const key = `${gid}:${mid}`;
    let b = buckets.get(key);
    if (!b) {
      b = { geometry: geo, material: mat, matrices: [] };
      buckets.set(key, b);
    }
    b.matrices.push(new THREE.Matrix4().makeTranslation(x, y, z));
  };

  for (let j = 0; j < 4; j += 1) {
    for (let i = 0; i < 3; i += 1) {
      const x = (i - 1) * 0.418;
      const z = 0.492 - j * 0.427;
      const tint = mats.tints[i];
      const lamp = mats.lamps[i];
      pushInst(geos.shellBox, mats.shell, x, 0.274, z);
      pushInst(geos.tintBox, tint, x, 0.586, z);
      pushInst(geos.faceBox, mats.face, x, 0.31, z);
      if (j === 0) {
        for (const [y, r] of [[0.135, 0.16], [0.45, 0.095]]) {
          pushInst(geos.discs.get(r.toFixed(4)), tint, x, y, z + 0.216);
          pushInst(geos.discs.get((r * 0.82).toFixed(4)), mats.shell, x, y, z + 0.224);
          pushInst(geos.discs.get((r * 0.6).toFixed(4)), mats.face, x, y, z + 0.232);
          pushInst(geos.discs.get((r * 0.24).toFixed(4)), lamp, x, y, z + 0.24);
        }
      }
    }
  }

  for (const b of buckets.values()) {
    const im = new THREE.InstancedMesh(b.geometry, b.material, b.matrices.length);
    im.userData.isSharedGeometry = true;
    im.userData.isSharedMaterial = true;
    im.userData.isThemedBasket = true;
    im.userData.isThemedBasketBase = true;
    for (let i = 0; i < b.matrices.length; i += 1) {
      im.setMatrixAt(i, b.matrices[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    anchor.add(im);
  }

  return anchor;
}

/**
 * Releases per-instance `InstancedMesh` matrix buffers inside a decorative base group
 * without touching shared cached geometries or materials.
 *
 * @param {THREE.Object3D | null | undefined} group
 */
function disposeInstancedWrapperChildren(group) {
  if (!group) return;
  group.traverse?.((child) => {
    if (child instanceof THREE.InstancedMesh) {
      try {
        child.dispose();
      } catch {
        // ignore disposal errors in headless mocks
      }
    }
  });
}

/**
 * @typedef {{ id: string, collectionId: string }} BasketSpillDiagItem
 * @typedef {{
 *   eventId: string,
 *   slot: number,
 *   basketId: string,
 *   collectionId: string,
 *   items: BasketSpillDiagItem[],
 * }} BasketSpillDiagRecord
 */

/** @type {BasketSpillDiagRecord[]} */
const _spillHistory = [];

/**
 * Records a real production spill into the bounded diagnostic history consumed by
 * `window.__ccDiag.snapshot("baskets")`.
 *
 * @param {{
 *   eventId?: string | null,
 *   slot: number,
 *   basketId: string,
 *   collectionId: string,
 *   items: BasketSpillDiagItem[],
 * }} record
 */
export function recordBasketSpillEvent(record) {
  const slotNum = Number(record.slot);
  const safeSlot = Number.isInteger(slotNum) ? slotNum : -1;
  const pendingEid = _pendingSpillEventId;
  _pendingSpillEventId = null;
  const eventId = typeof record.eventId === "string" && record.eventId.length > 0
    ? record.eventId
    : (pendingEid || `spill-${safeSlot}-${++_spillEventCounter}`);
  _spillHistory.push({
    eventId,
    slot: safeSlot,
    basketId: normalizeBasketId(record.basketId),
    collectionId: normalizeBasketId(record.collectionId),
    items: Array.isArray(record.items) ? record.items : [],
  });
  if (_spillHistory.length > MAX_SPILL_HISTORY) {
    _spillHistory.splice(0, _spillHistory.length - MAX_SPILL_HISTORY);
  }
}

/**
 * Read-only copy of recent production spills for `__ccDiag.snapshot("baskets")`.
 * @returns {BasketSpillDiagRecord[]}
 */
export function getBasketSpillHistory() {
  return _spillHistory.map((entry) => ({
    eventId: entry.eventId,
    slot: entry.slot,
    basketId: entry.basketId,
    collectionId: entry.collectionId,
    items: entry.items.map((item) => ({ id: item.id, collectionId: item.collectionId })),
  }));
}

/** Monotonic sequence counter for async mount cancellation. */
let _mountSeq = 0;

/** Scratch objects for world-transform capture. */
const _scratchPos = new THREE.Vector3();
const _scratchQuat = new THREE.Quaternion();
const _scratchScale = new THREE.Vector3();

/**
 * Fetches the matched ART-13 layout JSON (`stages`, `meshLocal`, `base`) for a collection.
 *
 * @param {string | null | undefined} layoutPath
 * @returns {Promise<BasketLayoutData | null>}
 */
async function fetchBasketLayout(layoutPath) {
  if (!layoutPath) return null;
  const url = publicUrl(layoutPath);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading basket layout ${url}`);
  }
  return /** @type {Promise<BasketLayoutData>} */ (res.json());
}

/**
 * Loads and caches a GLB-based themed basket asset (plus its matched layout JSON when
 * configured) once per session. Returns null for non-GLB collections (such as `"groceries"`).
 *
 * @param {string} basketId
 * @returns {Promise<CachedBasketGltf | null>}
 */
function prefetchBasketModel(basketId) {
  const def = getBasketCollection(basketId);
  if (!def.modelPath) return Promise.resolve(null);

  const cached = _basketCache.get(def.id);
  if (cached) return Promise.resolve(cached);

  const inFlight = _basketInFlight.get(def.id);
  if (inFlight) return inFlight;

  const url = publicUrl(def.modelPath);
  const promise = Promise.all([
    getLoader().loadAsync(url),
    fetchBasketLayout(def.layoutPath).catch((err) => {
      // eslint-disable-next-line no-console
      console.warn(`[basketVisuals] Failed to load layout for "${def.id}":`, err);
      return null;
    }),
  ])
    .then(([gltf, layout]) => {
      // * Bake meshLocal into the cached source scene and pre-compute batched decorative base.
      if (layout) {
        applyMeshLocalToBasketRoot(gltf.scene, layout);
      }
      const baseBatches = layout ? buildBaseBatchesFromLayout(gltf.scene, layout) : null;
      const entry = {
        scene: gltf.scene,
        animations: Array.isArray(gltf.animations) ? gltf.animations : [],
        layout,
        baseBatches,
      };
      _basketCache.set(def.id, entry);
      _basketInFlight.delete(def.id);
      return entry;
    })
    .catch((err) => {
      _basketInFlight.delete(def.id);
      // eslint-disable-next-line no-console
      console.warn(`[basketVisuals] Failed to load basket "${def.id}" (${url}):`, err);
      return null;
    });

  _basketInFlight.set(def.id, promise);
  return promise;
}

/**
 * Prefetches only the specified basket IDs (deduped, ignoring non-GLB IDs).
 * Keeps menu arrival and all-Groceries matches free of unused GLB fetches/parses.
 *
 * @param {Iterable<string | null | undefined>} basketIds
 * @returns {Promise<void>}
 */
export async function prefetchBasketModels(basketIds) {
  /** @type {Set<string>} */
  const unique = new Set();
  if (basketIds) {
    for (const raw of basketIds) {
      const id = normalizeBasketId(raw);
      if (isGlbBasket(id)) unique.add(id);
    }
  }
  if (unique.size === 0) return;
  await Promise.all(Array.from(unique, (id) => prefetchBasketModel(id)));
}

/**
 * Marks every mesh in a cloned GLB basket so cart shatter / teardown never disposes
 * shared GPU geometries or materials belonging to the session cache.
 *
 * @param {THREE.Object3D} root
 */
function tagSharedBasketMeshes(root) {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.userData.isSharedGeometry = true;
      child.userData.isSharedMaterial = true;
      child.userData.isThemedBasket = true;
      // Rigid parts follow their parent. Test each camera against their local bounds.
      if (child instanceof THREE.SkinnedMesh) child.frustumCulled = false;
    }
  });
}

/**
 * Finds the native `cartrave4` model root inside a cart visual hierarchy.
 * Per `art/models/baskets/README.md`, themed basket GLBs use native `cartrave4`
 * coordinates and must be parented to the model root before the cart transform.
 *
 * @param {THREE.Object3D | null | undefined} cartMesh
 * @returns {THREE.Object3D | null}
 */
function findBasketParentNode(cartMesh) {
  if (!cartMesh) return null;
  return cartMesh.getObjectByName?.("RaveGltfModel") ?? cartMesh;
}

/**
 * Removes any mounted themed basket from a cart mesh, stops its AnimationMixer,
 * and disposes any per-instance `InstancedMesh` buffers in its decorative base.
 * Does not dispose shared cached geometries/materials.
 *
 * @param {THREE.Object3D | null | undefined} cartMesh
 */
export function removeThemedBasketFromCart(cartMesh) {
  if (!cartMesh) return;
  const prevState = cartMesh.userData?.themedBasketState;
  if (prevState) {
    try {
      prevState.mixer?.stopAllAction?.();
      prevState.mixer?.uncacheRoot?.(prevState.root);
    } catch {
      // ignore teardown errors
    }
    disposeInstancedWrapperChildren(prevState.baseGroup ?? prevState.wrapper);
    if (prevState.wrapper?.parent) {
      prevState.wrapper.parent.remove(prevState.wrapper);
    }
    cartMesh.userData.themedBasketState = null;
  }

  // * Belt-and-suspenders: clear any orphaned themedBasket node left by mesh rebuilds.
  /** @type {THREE.Object3D[]} */
  const doomed = [];
  cartMesh.traverse?.((child) => {
    if (child !== cartMesh && child.name === "themedBasket") {
      doomed.push(child);
    }
  });
  for (const node of doomed) {
    disposeInstancedWrapperChildren(node);
    node.parent?.remove(node);
  }
}

/**
 * Internal helper: synchronously attaches a cached GLB basket onto `cartMesh`.
 *
 * @param {THREE.Object3D} cartMesh
 * @param {string} basketId
 * @param {CachedBasketGltf} cached
 * @param {number | null} [fillLevel]
 */
function attachCachedGlbBasket(cartMesh, basketId, cached, fillLevel = null) {
  const def = getBasketCollection(basketId);
  const parentNode = findBasketParentNode(cartMesh);
  if (!parentNode) return null;

  removeThemedBasketFromCart(cartMesh);

  const wrapper = new THREE.Group();
  wrapper.name = "themedBasket";
  wrapper.userData.basketId = def.id;
  wrapper.userData.isThemedBasket = true;

  const clonedRoot = cached.scene.clone(true);
  applyMeshLocalToBasketRoot(clonedRoot, cached.layout);
  tagSharedBasketMeshes(clonedRoot);

  // * Build batched decorative base alongside the animated root (never inside clonedRoot).
  /** @type {THREE.Group | null} */
  let baseGroup = null;
  if (cached.baseBatches && cached.baseBatches.length > 0) {
    baseGroup = instantiateBaseGroupFromBatches(cached.baseBatches);
  } else if (cached.layout?.base && cached.layout.base.length > 0) {
    const batches = buildBaseBatchesFromLayout(cached.scene, cached.layout);
    cached.baseBatches = batches;
    baseGroup = instantiateBaseGroupFromBatches(batches);
  } else if (def.id === "rave-crew") {
    baseGroup = buildRaveSpeakerBaseGroup(cached.scene);
  }

  const resolvedLevel = typeof fillLevel === "number" && Number.isFinite(fillLevel)
    ? Math.max(0, Math.min(3, Math.floor(fillLevel)))
    : (typeof cartMesh.userData?.themedBasketFillLevel === "number"
      ? Math.max(0, Math.min(3, Math.floor(cartMesh.userData.themedBasketFillLevel)))
      : 3);
  applyFillLevelToBasketRoot(clonedRoot, resolvedLevel, cached.layout, baseGroup, def.id);

  if (baseGroup) wrapper.add(baseGroup);
  wrapper.add(clonedRoot);
  parentNode.add(wrapper);

  const mixer = new THREE.AnimationMixer(clonedRoot);
  /** @type {THREE.AnimationAction | null} */
  let loopAction = null;
  if (def.loopClip && cached.animations.length > 0) {
    const clip = THREE.AnimationClip.findByName(cached.animations, def.loopClip)
      ?? cached.animations[0];
    if (clip) {
      loopAction = mixer.clipAction(clip);
      loopAction.setLoop(THREE.LoopRepeat, Infinity);
      loopAction.timeScale = def.loopSpeed || 1;
      loopAction.play();
      // * Advance by 0 so the initial pose is applied immediately before first render.
      mixer.update(0);
    }
  }

  const state = {
    basketId: def.id,
    wrapper,
    root: clonedRoot,
    baseGroup,
    layout: cached.layout ?? null,
    mixer,
    loopAction,
    appliedFillLevel: resolvedLevel,
  };
  cartMesh.userData.themedBasketState = state;
  return state;
}

/**
 * Mounts or updates the themed basket visual on an in-game cart mesh.
 * - For `"groceries"`, removes any GLB themed basket (GroceryPool's `cargoBay` owns it).
 * - For GLB baskets, attaches synchronously if cached or loads asynchronously and attaches
 *   once ready (ignoring stale requests).
 *
 * @param {THREE.Object3D | null | undefined} cartMesh
 * @param {string | null | undefined} basketId
 * @param {{ visible?: boolean, fillLevel?: number }} [opts]
 */
export function syncThemedBasketOnCart(cartMesh, basketId, opts = {}) {
  if (!cartMesh) return;
  const resolvedId = normalizeBasketId(basketId);
  const current = cartMesh.userData?.themedBasketState;
  const explicitFillLevel = typeof opts.fillLevel === "number" && Number.isFinite(opts.fillLevel)
    ? Math.max(0, Math.min(3, Math.floor(opts.fillLevel)))
    : null;
  if (explicitFillLevel !== null) {
    cartMesh.userData.themedBasketFillLevel = explicitFillLevel;
  }

  if (!isGlbBasket(resolvedId)) {
    cartMesh.userData._themedBasketMountSeq = ++_mountSeq;
    if (current) removeThemedBasketFromCart(cartMesh);
    return;
  }

  // Respawn replaces the model under the same cart root. Reuse the live
  // basket and its GPU resources even if its old model is now detached.
  if (current && current.basketId === resolvedId && current.wrapper) {
    const parent = findBasketParentNode(cartMesh);
    if (parent && current.wrapper.parent !== parent) parent.add(current.wrapper);
    if (explicitFillLevel !== null && current.appliedFillLevel !== explicitFillLevel) {
      applyFillLevelToBasketRoot(
        current.root,
        explicitFillLevel,
        current.layout,
        current.baseGroup,
        resolvedId,
      );
      current.appliedFillLevel = explicitFillLevel;
    }
    if (typeof opts.visible === "boolean") {
      current.wrapper.visible = opts.visible;
    }
    return;
  }

  const seq = ++_mountSeq;
  cartMesh.userData._themedBasketMountSeq = seq;

  const cached = _basketCache.get(resolvedId);
  if (cached) {
    const mounted = attachCachedGlbBasket(cartMesh, resolvedId, cached, explicitFillLevel);
    if (mounted && typeof opts.visible === "boolean") {
      mounted.wrapper.visible = opts.visible;
    }
    return;
  }

  // * Async load path: remove any mismatched previous themed basket right away.
  if (current) removeThemedBasketFromCart(cartMesh);
  prefetchBasketModel(resolvedId).then((loaded) => {
    if (!loaded) return;
    if (cartMesh.userData?._themedBasketMountSeq !== seq) return;
    const mounted = attachCachedGlbBasket(cartMesh, resolvedId, loaded, null);
    if (mounted && typeof opts.visible === "boolean") {
      mounted.wrapper.visible = opts.visible;
    }
  });
}

/**
 * Updates progressive fill visibility (`0..3` from `cargoFillLevelFor`) on a cart's
 * mounted themed basket. Cheap O(1) integer-compare when unchanged; also remembers
 * the requested fill level if the GLB is still loading asynchronously.
 *
 * @param {THREE.Object3D | { mesh?: THREE.Object3D } | null | undefined} cartOrMesh
 * @param {number} fillLevel
 */
export function setThemedBasketFillLevel(cartOrMesh, fillLevel) {
  if (!cartOrMesh) return;
  const mesh = /** @type {any} */ (cartOrMesh).mesh ?? cartOrMesh;
  if (!mesh?.userData) return;
  const clamped = Math.max(0, Math.min(3, Math.floor(Number(fillLevel) || 0)));
  mesh.userData.themedBasketFillLevel = clamped;
  const state = mesh.userData.themedBasketState;
  if (state?.root && state.appliedFillLevel !== clamped) {
    applyFillLevelToBasketRoot(
      state.root,
      clamped,
      state.layout,
      state.baseGroup,
      state.basketId,
    );
    state.appliedFillLevel = clamped;
  }
}

/**
 * Shows or hides the mounted themed basket on a cart (no-op for Groceries carts).
 *
 * @param {THREE.Object3D | { mesh?: THREE.Object3D } | null | undefined} cartOrMesh
 * @param {boolean} visible
 */
export function setThemedBasketVisible(cartOrMesh, visible) {
  if (!cartOrMesh) return;
  const mesh = /** @type {any} */ (cartOrMesh).mesh ?? cartOrMesh;
  const state = mesh?.userData?.themedBasketState;
  if (state?.wrapper) {
    state.wrapper.visible = Boolean(visible);
  }
}

/**
 * Copies node-level local transforms from `src` to `dst` by traversal order so a
 * detached spill clone starts from the exact current Idle/Dance pose without a frame pop.
 *
 * @param {THREE.Object3D} src
 * @param {THREE.Object3D} dst
 */
function copyPoseHierarchy(src, dst) {
  dst.position.copy(src.position);
  dst.quaternion.copy(src.quaternion);
  dst.scale.copy(src.scale);
  const count = Math.min(src.children.length, dst.children.length);
  for (let i = 0; i < count; i += 1) {
    copyPoseHierarchy(src.children[i], dst.children[i]);
  }
}

/** Scratch math objects for physical spill spawn & per-frame sync (zero per-frame allocs). */
const _spillWorldBox = new THREE.Box3();
const _spillItemCenter = new THREE.Vector3();
const _spillItemSize = new THREE.Vector3();
const _spillItemPos = new THREE.Vector3();
const _spillItemQuat = new THREE.Quaternion();
const _spillItemScale = new THREE.Vector3();
const _spillCartWorldPos = new THREE.Vector3();
const _spillAxis = new THREE.Vector3();
const _spillDeltaQuat = new THREE.Quaternion();
const _spillModelRotQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);

/**
 * Parks one themed-basket spill slot (removes visual group from scene and disables Rapier body).
 * Never disposes shared cached geometries or materials.
 *
 * @param {(typeof _themedSpillPool)[number]} slot
 */
function parkThemedSpillSlot(slot) {
  if (slot.active) {
    _activeThemedSpillCount = Math.max(0, _activeThemedSpillCount - 1);
  }
  slot.active = false;
  slot.cartId = null;
  slot.scene = null;
  slot.spawnTimeMs = 0;
  slot.fadeStartMs = Number.POSITIVE_INFINITY;
  slot.fadePoseCached = false;
  slot.hadInitialSync = false;
  if (slot.group) {
    slot.group.parent?.remove(slot.group);
    slot.group = null;
  }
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
}

/**
 * Pre-allocates (or resets on level swap) the collision-isolated Rapier rigidbody pool
 * used by physical themed-basket spills. Mirrors `GroceryPool.init` lifecycle so zero
 * rigidbodies are created or destroyed mid-round.
 *
 * @param {import("@dimforge/rapier3d").World | null | undefined} world
 */
export function initBasketSpillPool(world) {
  if (!world || !RAPIER) {
    resetBasketSpills();
    return;
  }

  if (_spillWorldRef === world && _themedSpillPool.length > 0) {
    resetBasketSpills();
    return;
  }

  // * Tear down previous physics world's pool bodies before replacing _spillWorldRef.
  resetBasketSpills();
  if (_spillWorldRef && _themedSpillPool.length > 0) {
    for (let i = 0; i < _themedSpillPool.length; i += 1) {
      const body = _themedSpillPool[i].body;
      if (body) {
        try {
          _spillWorldRef.removeRigidBody(body);
        } catch {
          // Previous world may already be freed.
        }
      }
    }
  }
  _themedSpillPool = [];
  _spillWorldRef = world;

  for (let i = 0; i < THEMED_SPILL_POOL_SIZE; i += 1) {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(0, -999, 0)
      .setCanSleep(true);
    const body = world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(0.14, 0.14, 0.14)
      .setFriction(THEMED_SPILL_FRICTION)
      .setRestitution(THEMED_SPILL_RESTITUTION)
      .setCollisionGroups(THEMED_SPILL_COLLISION_GROUPS);
    const collider = world.createCollider(colliderDesc, body);
    body.setEnabled(false);

    _themedSpillPool.push({
      body,
      collider,
      active: false,
      cartId: null,
      scene: null,
      group: null,
      spawnTimeMs: 0,
      fadeStartMs: Number.POSITIVE_INFINITY,
      baseScale: 1,
      fadePos: new THREE.Vector3(),
      fadeQuat: new THREE.Quaternion(),
      fadePoseCached: false,
      hadInitialSync: false,
      kinVel: new THREE.Vector3(),
      kinAngVel: new THREE.Vector3(),
      kinFloorY: 0,
    });
  }
}

/**
 * Acquires a free themed-basket spill slot (evicting the earliest-fading active slot
 * when the pool is full so 4-player chaos never silently drops spilled items).
 *
 * @returns {(typeof _themedSpillPool)[number]}
 */
function acquireThemedSpillSlot() {
  if (_themedSpillPool.length > 0) {
    for (let i = 0; i < _themedSpillPool.length; i += 1) {
      if (!_themedSpillPool[i].active) return _themedSpillPool[i];
    }
    let oldest = _themedSpillPool[0];
    for (let i = 1; i < _themedSpillPool.length; i += 1) {
      if (_themedSpillPool[i].fadeStartMs < oldest.fadeStartMs) {
        oldest = _themedSpillPool[i];
      }
    }
    parkThemedSpillSlot(oldest);
    return oldest;
  }

  // * Fallback kinematic slot pool for headless/unit tests without Rapier WASM.
  for (let i = 0; i < _kinematicSpillSlots.length; i += 1) {
    if (!_kinematicSpillSlots[i].active) return _kinematicSpillSlots[i];
  }
  if (_kinematicSpillSlots.length >= THEMED_SPILL_POOL_SIZE) {
    let oldest = _kinematicSpillSlots[0];
    for (let i = 1; i < _kinematicSpillSlots.length; i += 1) {
      if (_kinematicSpillSlots[i].fadeStartMs < oldest.fadeStartMs) {
        oldest = _kinematicSpillSlots[i];
      }
    }
    parkThemedSpillSlot(oldest);
    return oldest;
  }
  const slot = {
    body: null,
    collider: null,
    active: false,
    cartId: null,
    scene: null,
    group: null,
    spawnTimeMs: 0,
    fadeStartMs: Number.POSITIVE_INFINITY,
    baseScale: 1,
    fadePos: new THREE.Vector3(),
    fadeQuat: new THREE.Quaternion(),
    fadePoseCached: false,
    hadInitialSync: false,
    kinVel: new THREE.Vector3(),
    kinAngVel: new THREE.Vector3(),
    kinFloorY: 0,
  };
  _kinematicSpillSlots.push(slot);
  return slot;
}

/**
 * Detaches each currently loaded item of a GLB-based themed basket into a physical,
 * collision-isolated Rapier dynamic rigidbody (matching the original Groceries spill
 * experience: radial fountain burst, cart momentum, tumbling, arena bouncing, 8.5s + 1.5s
 * fade lifetime, particles, and clatter sound).
 *
 * Decorative base is never detached or counted in spill IDs.
 *
 * Returns `true` if a themed basket spill was handled, or `false` if the caller should
 * fall through to `GroceryPool.triggerSpill` (e.g. for `"groceries"`).
 *
 * @param {{
 *   scene: THREE.Scene | null | undefined,
 *   cartId: string,
 *   basketId: string | null | undefined,
 *   cart?: any | null,
 *   pos?: { x: number, y: number, z: number } | null,
 *   quat?: { x: number, y: number, z: number, w: number } | null,
 *   vel?: { x: number, y: number, z: number } | null,
 *   count?: number,
 *   fillLevel?: number | null,
 *   eventId?: string | null,
 * }} params
 * @returns {boolean}
 */
export function triggerThemedBasketSpill({
  scene,
  cartId,
  basketId,
  cart = null,
  pos = null,
  quat = null,
  vel = null,
  count = 6,
  fillLevel = null,
  eventId = null,
}) {
  const resolvedId = normalizeBasketId(basketId);
  if (!isGlbBasket(resolvedId)) return false;

  const pendingFill = _pendingSpillFillLevel;
  _pendingSpillFillLevel = null;
  const effectiveFillLevel = typeof fillLevel === "number" && Number.isFinite(fillLevel)
    ? Math.max(0, Math.min(3, Math.floor(fillLevel)))
    : (pendingFill !== null
      ? pendingFill
      : (typeof cart?.mesh?.userData?.themedBasketFillLevel === "number"
        ? Math.max(0, Math.min(3, Math.floor(cart.mesh.userData.themedBasketFillLevel)))
        : 3));

  const cached = _basketCache.get(resolvedId);

  // * Always hide the in-cart themed basket (and its decorative base) immediately on spill.
  if (cart) setThemedBasketVisible(cart, false);

  // * Stripped basket has no loaded items to spill.
  if (effectiveFillLevel <= 0) {
    return true;
  }

  const lvX = vel && Number.isFinite(vel.x) ? vel.x : 0;
  const lvY = vel && Number.isFinite(vel.y) ? vel.y : 0;
  const lvZ = vel && Number.isFinite(vel.z) ? vel.z : 0;

  if (!scene || !cached) {
    // * Asset not cached yet — still trigger sound/particles and kick off prefetch.
    if (pos) {
      playSpillFeedback(pos, count, Math.hypot(lvX, lvY, lvZ));
    }
    if (scene) prefetchBasketModel(resolvedId);
    return true;
  }

  // * Build a temporary world-space pose wrapper matching RaveGltfModel at impact time
  // * so every loaded item detaches from its exact live pose and world scale.
  const poseWrapper = new THREE.Group();
  const cartMesh = cart?.mesh ?? null;
  const parentNode = findBasketParentNode(cartMesh);
  const hasValidPos = Boolean(pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z));

  if (parentNode && cartMesh) {
    cartMesh.updateMatrixWorld(true);
    parentNode.matrixWorld.decompose(_scratchPos, _scratchQuat, _scratchScale);
    poseWrapper.position.copy(_scratchPos);
    poseWrapper.quaternion.copy(_scratchQuat);
    poseWrapper.scale.copy(_scratchScale);
    // * Fall deaths pass a floor-level spillPos (y = 0.5) while cartMesh is down in the pit;
    // * shift the pose wrapper up to spillPos so debris erupts visibly at the fall edge.
    if (hasValidPos && pos) {
      cartMesh.getWorldPosition(_spillCartWorldPos);
      if (Math.abs(pos.y - _spillCartWorldPos.y) > 2.0) {
        poseWrapper.position.x += pos.x - _spillCartWorldPos.x;
        poseWrapper.position.y += pos.y - _spillCartWorldPos.y;
        poseWrapper.position.z += pos.z - _spillCartWorldPos.z;
      }
    }
  } else if (hasValidPos && pos) {
    const s = Number.isFinite(raveGltfTuning.scale) && raveGltfTuning.scale > 0
      ? raveGltfTuning.scale
      : 2.25;
    const yOff = Number.isFinite(raveGltfTuning.yOffset) ? raveGltfTuning.yOffset : -1.195;
    poseWrapper.position.set(pos.x, pos.y + yOff, pos.z);
    if (quat && Number.isFinite(quat.w)) {
      poseWrapper.quaternion.set(quat.x || 0, quat.y || 0, quat.z || 0, quat.w).normalize();
    } else {
      poseWrapper.quaternion.identity();
    }
    poseWrapper.quaternion.multiply(_spillModelRotQuat);
    poseWrapper.scale.setScalar(s);
  }

  const detachedRoot = cached.scene.clone(true);
  tagSharedBasketMeshes(detachedRoot);

  // * Start from the live mounted pose to avoid a visual jump on detach;
  // * when constructing a spill without a live pose, apply meshLocal explicitly.
  const liveState = cartMesh?.userData?.themedBasketState;
  if (liveState?.root && liveState.basketId === resolvedId) {
    copyPoseHierarchy(liveState.root, detachedRoot);
  } else {
    applyMeshLocalToBasketRoot(detachedRoot, cached.layout);
  }

  // * Spill only the stage's currently loaded items (never the decorative base).
  const loadedNodes = applyFillLevelToBasketRoot(
    detachedRoot,
    effectiveFillLevel,
    cached.layout,
    null,
    resolvedId,
  );

  poseWrapper.add(detachedRoot);
  poseWrapper.updateMatrixWorld(true);

  const now = performance.now();
  const originX = hasValidPos && pos ? pos.x : poseWrapper.position.x;
  const originY = hasValidPos && pos ? pos.y : poseWrapper.position.y;
  const originZ = hasValidPos && pos ? pos.z : poseWrapper.position.z;
  const impactSpeed = Math.hypot(lvX, lvY, lvZ);
  const ringBaseAngle = Math.random() * Math.PI * 2;

  /** @type {BasketSpillDiagItem[]} */
  const detachedItems = [];
  const itemCount = loadedNodes.length;

  for (let idx = 0; idx < itemCount; idx += 1) {
    const itemNode = loadedNodes[idx];
    const itemId = itemNode.name || `${resolvedId}-${idx}`;
    detachedItems.push({ id: itemId, collectionId: resolvedId });

    // * Capture exact world-space AABB and transform BEFORE reparenting out of poseWrapper.
    _spillWorldBox.setFromObject(itemNode);
    if (!_spillWorldBox.isEmpty()) {
      _spillWorldBox.getCenter(_spillItemCenter);
      _spillWorldBox.getSize(_spillItemSize);
    } else {
      itemNode.getWorldPosition(_spillItemCenter);
      _spillItemSize.set(0.24, 0.24, 0.24);
    }
    itemNode.matrixWorld.decompose(_spillItemPos, _spillItemQuat, _spillItemScale);

    // * Keep tipped/low carts from spawning items embedded inside the arena floor.
    const minSpawnY = originY + 0.18;
    const spawnY = Math.max(_spillItemCenter.y, minSpawnY);

    // * Wrap itemNode in a center-of-mass group at worldCenter so Rapier rotation tumbles
    // * naturally around the prop's geometric center with zero frame-0 visual pop.
    const bodyGroup = new THREE.Group();
    bodyGroup.name = itemId;
    bodyGroup.userData.isThemedBasketSpillItem = true;
    bodyGroup.userData.cartId = cartId;
    bodyGroup.userData.basketId = resolvedId;

    itemNode.parent?.remove(itemNode);
    itemNode.position.set(
      _spillItemPos.x - _spillItemCenter.x,
      _spillItemPos.y - _spillItemCenter.y,
      _spillItemPos.z - _spillItemCenter.z,
    );
    itemNode.quaternion.copy(_spillItemQuat);
    itemNode.scale.copy(_spillItemScale);
    bodyGroup.add(itemNode);

    bodyGroup.position.set(_spillItemCenter.x, spawnY, _spillItemCenter.z);
    bodyGroup.quaternion.identity();
    bodyGroup.scale.setScalar(1);
    scene.add(bodyGroup);

    const hx = Math.max(0.06, Math.min(0.45, _spillItemSize.x * 0.5));
    const hy = Math.max(0.06, Math.min(0.45, _spillItemSize.y * 0.5));
    const hz = Math.max(0.06, Math.min(0.45, _spillItemSize.z * 0.5));

    const ringAngle =
      ringBaseAngle
      + (idx / Math.max(1, itemCount)) * Math.PI * 2
      + (Math.random() - 0.5) * 0.65;
    const dx = _spillItemCenter.x - originX;
    const dz = _spillItemCenter.z - originZ;
    const radialAngle = (dx * dx + dz * dz) > 0.0025 ? Math.atan2(dz, dx) : ringAngle;
    const angle = radialAngle + (Math.random() - 0.5) * 0.55;
    const { x: velX, y: velY, z: velZ } = spillVelocity(lvX, lvZ, angle);

    // * Snappy end-over-end tumble spin matching GroceryPool.
    const spinMag = 9 + Math.random() * 6;
    const angX = (Math.random() - 0.5) * 2 * spinMag;
    const angY = (Math.random() - 0.5) * 2 * spinMag;
    const angZ = (Math.random() - 0.5) * 2 * spinMag;

    const slot = acquireThemedSpillSlot();
    slot.active = true;
    _activeThemedSpillCount += 1;
    slot.cartId = cartId;
    slot.scene = scene;
    slot.group = bodyGroup;
    slot.recycleY = Math.min(-45, spawnY - 20);
    slot.spawnTimeMs = now;
    slot.kickUntil = 0;
    slot.fadeStartMs = now + THEMED_SPILL_FADE_DELAY_MS;
    slot.baseScale = 1;
    slot.fadePoseCached = false;
    slot.hadInitialSync = false;

    if (slot.body && slot.collider) {
      try {
        slot.collider.setHalfExtents({ x: hx, y: hy, z: hz });
      } catch {
        // Ignore if mock collider omits setHalfExtents.
      }
      slot.body.setTranslation({ x: _spillItemCenter.x, y: spawnY, z: _spillItemCenter.z }, true);
      slot.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      slot.body.setEnabled(true);
      slot.body.wakeUp();
      slot.body.setLinvel({ x: velX, y: velY, z: velZ }, true);
      slot.body.setAngvel({ x: angX, y: angY, z: angZ }, true);
    } else {
      slot.kinVel.set(velX, velY, velZ);
      slot.kinAngVel.set(angX, angY, angZ);
      slot.kinFloorY = originY < 0 && getWaterDeathSurfaceY() != null ? -50 : Math.max(0, originY - 0.35) + hy;
    }
  }

  recordBasketSpillEvent({
    eventId,
    slot: Number(cartId),
    basketId: resolvedId,
    collectionId: resolvedId,
    items: detachedItems.length > 0
      ? detachedItems
      : [{ id: `${resolvedId}-0`, collectionId: resolvedId }],
  });

  // * Match GroceryPool's local spill feedback (particles + procedural clatter).
  const fxPos = { x: originX, y: originY, z: originZ };
  const feedbackCount = detachedItems.length > 0 ? detachedItems.length : count;
  playSpillFeedback(fxPos, feedbackCount, impactSpeed);

  return true;
}

/**
 * Begins graceful fade-out for all active physical themed-basket spill items belonging
 * to `cartId` (matching `GroceryPool.releaseByCartId` when the cart respawns).
 *
 * @param {string} cartId
 */
export function releaseBasketSpillByCartId(cartId) {
  const now = performance.now();
  for (let i = 0; i < _themedSpillPool.length; i += 1) {
    const slot = _themedSpillPool[i];
    if (slot.active && slot.cartId === cartId) {
      slot.fadeStartMs = Math.min(slot.fadeStartMs, now);
    }
  }
  for (let i = 0; i < _kinematicSpillSlots.length; i += 1) {
    const slot = _kinematicSpillSlots[i];
    if (slot.active && slot.cartId === cartId) {
      slot.fadeStartMs = Math.min(slot.fadeStartMs, now);
    }
  }
}

/**
 * Immediately clears all active themed-basket spills (level swap / rematch / teardown).
 */
export function resetBasketSpills() {
  for (let i = 0; i < _themedSpillPool.length; i += 1) {
    if (_themedSpillPool[i].active || _themedSpillPool[i].group) {
      parkThemedSpillSlot(_themedSpillPool[i]);
    }
  }
  for (let i = 0; i < _kinematicSpillSlots.length; i += 1) {
    if (_kinematicSpillSlots[i].active || _kinematicSpillSlots[i].group) {
      parkThemedSpillSlot(_kinematicSpillSlots[i]);
    }
  }
  _activeThemedSpillCount = 0;
}

/**
 * Steps one array of physical themed-basket spill slots (either Rapier-backed or kinematic fallback).
 *
 * @param {typeof _themedSpillPool} slots
 * @param {number} safeDt
 * @param {number} now
 */
function updateThemedSpillSlots(slots, safeDt, now, scatter) {
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (!slot.active || !slot.group) continue;

    // Recycle debris lost over an edge before it accelerates far below the arena.
    if (slot.group.position.y < (slot.recycleY ?? -45)) {
      slot.fadeStartMs = now - THEMED_SPILL_FADE_DURATION_MS;
    }
    if (now > slot.fadeStartMs) {
      if (!slot.fadePoseCached) {
        if (slot.body) {
          const t = slot.body.translation();
          const r = slot.body.rotation();
          slot.fadePos.set(t.x, t.y, t.z);
          slot.fadeQuat.set(r.x, r.y, r.z, r.w);
        } else {
          slot.fadePos.copy(slot.group.position);
          slot.fadeQuat.copy(slot.group.quaternion);
        }
        slot.fadePoseCached = true;
      }
      if (slot.body?.isEnabled?.()) {
        slot.body.setEnabled(false);
      }
      const fadeProgress = (now - slot.fadeStartMs) / THEMED_SPILL_FADE_DURATION_MS;
      if (fadeProgress >= 1) {
        parkThemedSpillSlot(slot);
        continue;
      }
      const easeOut = 1 - fadeProgress * fadeProgress * fadeProgress;
      const s = Math.max(0.0001, easeOut * slot.baseScale);
      slot.group.position.copy(slot.fadePos);
      slot.group.quaternion.copy(slot.fadeQuat);
      slot.group.scale.setScalar(s);
      continue;
    }

    const ageMs = now - slot.spawnTimeMs;
    const popping = ageMs >= 0 && ageMs < THEMED_SPILL_SPAWN_POP_MS;

    if (slot.body) {
      if (slot.body.isEnabled()) {
        if (scatter && slot.hadInitialSync) {
          const p = slot.group.position;
          scatterLooseItem(slot, p.x, p.y, p.z, now);
        }
        if (slot.hadInitialSync && !popping && slot.body.isSleeping?.()) continue;
        const t = slot.body.translation();
        const r = slot.body.rotation();
        slot.group.position.set(t.x, t.y, t.z);
        slot.group.quaternion.set(r.x, r.y, r.z, r.w);
        slot.hadInitialSync = true;
      }
    } else if (safeDt > 0) {
      // * Kinematic fallback for unit tests without Rapier WASM.
      slot.kinVel.y -= THEMED_SPILL_KINEMATIC_GRAVITY * safeDt;
      slot.group.position.x += slot.kinVel.x * safeDt;
      slot.group.position.y += slot.kinVel.y * safeDt;
      slot.group.position.z += slot.kinVel.z * safeDt;
      if (slot.group.position.y < slot.kinFloorY) {
        slot.group.position.y = slot.kinFloorY;
        if (slot.kinVel.y < 0) {
          slot.kinVel.y = -slot.kinVel.y * THEMED_SPILL_RESTITUTION;
          slot.kinVel.x *= 0.78;
          slot.kinVel.z *= 0.78;
          slot.kinAngVel.multiplyScalar(0.8);
        }
      }
      _spillAxis.copy(slot.kinAngVel);
      const angSpeed = _spillAxis.length();
      if (angSpeed > 1e-6) {
        _spillAxis.multiplyScalar(1 / angSpeed);
        _spillDeltaQuat.setFromAxisAngle(_spillAxis, angSpeed * safeDt);
        slot.group.quaternion.premultiply(_spillDeltaQuat);
      }
      slot.hadInitialSync = true;
    }

    let s = slot.baseScale;
    if (popping) {
      const pt = ageMs / THEMED_SPILL_SPAWN_POP_MS;
      s *= 1 + Math.sin(pt * Math.PI) * 0.28;
    }
    slot.group.scale.setScalar(s);
  }
}

/**
 * Per-frame update called from `frameVisuals.js`: advances mounted themed basket
 * loops (Rave Crew Dance / ART-13 Idle) and physical themed-basket spill debris.
 *
 * @param {Array<any | null | undefined>} allCarts
 * @param {number} dt Frame delta in seconds.
 * @param {number} now Current timestamp in ms (`performance.now()`).
 */
export function updateBasketVisuals(allCarts, dt, now, scatter = false) {
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;

  if (Array.isArray(allCarts) && safeDt > 0) {
    for (let i = 0; i < allCarts.length; i += 1) {
      const cart = allCarts[i];
      const state = cart?.mesh?.userData?.themedBasketState;
      if (state?.mixer && state.wrapper?.visible && cart.mesh.visible) {
        state.mixer.update(safeDt);
      }
    }
  }

  if (_activeThemedSpillCount <= 0) return;

  if (_themedSpillPool.length > 0) {
    updateThemedSpillSlots(_themedSpillPool, safeDt, now, scatter);
  }
  if (_kinematicSpillSlots.length > 0) {
    updateThemedSpillSlots(_kinematicSpillSlots, safeDt, now, scatter);
  }
}

// ---------------------------------------------------------------------------
// Customize CartPreview — lightweight Groceries pile + packed foundation (no Rapier)
// ---------------------------------------------------------------------------

/**
 * Upper cresting arrangement for the 6 Groceries items inside the Customize preview cart
 * (sits atop the 3-layer packed foundation, matching ART-13 `review.png` FULL).
 */
const PREVIEW_GROCERY_SLOTS = Object.freeze([
  Object.freeze({ modelIdx: 0, x: -0.34, y: 0.72, z: -0.26, ry: 0.35, rx: 0.08, rz: -0.06 }),
  Object.freeze({ modelIdx: 1, x: 0.32, y: 0.74, z: -0.22, ry: -0.42, rx: -0.05, rz: 0.08 }),
  Object.freeze({ modelIdx: 2, x: -0.3, y: 0.71, z: 0.28, ry: 1.1, rx: 0.12, rz: 0.05 }),
  Object.freeze({ modelIdx: 3, x: 0.32, y: 0.7, z: 0.28, ry: -1.3, rx: -0.08, rz: -0.1 }),
  Object.freeze({ modelIdx: 4, x: 0.0, y: 0.72, z: 0.06, ry: 0.5, rx: 0.0, rz: 0.0 }),
  Object.freeze({ modelIdx: 5, x: 0.04, y: 0.88, z: -0.08, ry: 0.65, rx: 0.42, rz: -0.22 }),
  Object.freeze({ modelIdx: 4, x: -0.18, y: 0.84, z: 0.2, ry: 2.1, rx: 0.1, rz: -0.1 }),
  Object.freeze({ modelIdx: 2, x: 0.2, y: 0.82, z: 0.14, ry: -0.7, rx: -0.14, rz: 0.12 }),
  Object.freeze({ modelIdx: 0, x: -0.14, y: 0.84, z: -0.32, ry: 1.8, rx: 0.12, rz: 0.1 }),
  Object.freeze({ modelIdx: 1, x: 0.18, y: 0.85, z: -0.28, ry: -2.1, rx: -0.1, rz: -0.06 }),
  Object.freeze({ modelIdx: 3, x: -0.34, y: 0.8, z: 0.0, ry: 0.25, rx: 0.18, rz: -0.12 }),
  Object.freeze({ modelIdx: 4, x: 0.32, y: 0.8, z: -0.02, ry: 1.4, rx: -0.12, rz: 0.08 }),
]);

/**
 * Loads the 6 standard grocery GLBs once for `CartPreview` (no Rapier world required).
 * @returns {Promise<Array<{ name: string, geometry: THREE.BufferGeometry, material: THREE.Material, cargoMul: number }> | null>}
 */
function loadPreviewGroceries() {
  if (_previewGroceriesCache) return Promise.resolve(_previewGroceriesCache);
  if (_previewGroceriesPromise) return _previewGroceriesPromise;

  const loader = getLoader();
  _previewGroceriesPromise = Promise.all(
    GROCERY_DEFINITIONS.map(async (def) => {
      const gltf = await loader.loadAsync(publicUrl(def.path));
      /** @type {THREE.Mesh | null} */
      let sourceMesh = null;
      gltf.scene.traverse((child) => {
        if (!sourceMesh && child instanceof THREE.Mesh) sourceMesh = child;
      });
      if (!sourceMesh) return null;

      const geometry = sourceMesh.geometry.clone();
      const rawMat = Array.isArray(sourceMesh.material) ? sourceMesh.material[0] : sourceMesh.material;
      const material = /** @type {THREE.Material} */ (rawMat).clone();
      material.userData = { ...material.userData, isSharedMaterial: true };
      if (/** @type {any} */ (material).isMeshStandardMaterial) {
        const std = /** @type {THREE.MeshStandardMaterial} */ (material);
        if (std.map) {
          std.emissiveMap = std.map;
          std.emissive = new THREE.Color(0xffffff);
        } else {
          std.emissive = std.color.clone();
        }
        std.emissiveIntensity = 0.34;
        if (Number.isFinite(std.roughness)) {
          std.roughness = Math.min(std.roughness, 0.62);
        }
        std.needsUpdate = true;
      }

      geometry.computeBoundingBox();
      const bb = geometry.boundingBox;
      if (bb) {
        const size = new THREE.Vector3();
        bb.getSize(size);
        const longest = Math.max(size.x, size.y, size.z);
        const shortest = Math.min(size.x, size.y, size.z);
        let scale = longest > 0 ? def.sizeM / longest : 1;
        if (shortest > 0 && shortest * scale < 0.06) scale = 0.06 / shortest;
        if (Number.isFinite(scale) && scale > 0 && scale !== 1) {
          geometry.scale(scale, scale, scale);
        }
        geometry.computeBoundingBox();
        if (geometry.boundingBox) {
          const center = new THREE.Vector3();
          geometry.boundingBox.getCenter(center);
          geometry.translate(-center.x, -center.y, -center.z);
          geometry.computeBoundingBox();
        }
      }

      return { name: def.name, geometry, material, cargoMul: def.cargoMul };
    }),
  )
    .then((items) => {
      const valid = items.filter(Boolean);
      _previewGroceriesCache = /** @type {any} */ (valid);
      return _previewGroceriesCache;
    })
    .catch((err) => {
      _previewGroceriesPromise = null;
      // eslint-disable-next-line no-console
      console.warn("[basketVisuals] Preview groceries load failed:", err);
      return null;
    });

  return _previewGroceriesPromise;
}

/**
 * Builds a lightweight preview Groceries group positioned inside the preview cart's basket,
 * combining a batched 3-layer packed foundation (`InstancedMesh`, matching ART-13 `pack.js`)
 * with the cresting upper items so Groceries matches `review.png` in Customize.
 *
 * @param {THREE.Object3D} cartGroup
 * @param {Array<{ name: string, geometry: THREE.BufferGeometry, material: THREE.Material, cargoMul: number }>} items
 * @returns {THREE.Group}
 */
function buildPreviewGroceriesGroup(cartGroup, items) {
  const parentNode = findBasketParentNode(cartGroup) ?? cartGroup;
  const wrapper = createCartLocalAnchorInModelSpace();
  wrapper.name = "themedBasket";
  wrapper.userData.basketId = DEFAULT_BASKET_ID;
  wrapper.userData.isThemedBasket = true;

  /** @type {Map<number, THREE.Matrix4[]>} */
  const bins = new Map();
  const pushItem = (idx, mat) => {
    let list = bins.get(idx);
    if (!list) {
      list = [];
      bins.set(idx, list);
    }
    list.push(mat);
  };

  const dims = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const euler = new THREE.Euler();

  // * 3-layer decorative grocery foundation filling the lower basket cavity (matches pack.js).
  for (let layer = 0; layer < 3; layer += 1) {
    for (let j = 0; j < 5; j += 1) {
      for (let i = 0; i < 4; i += 1) {
        const k = layer * 20 + j * 4 + i;
        const itemIdx = (k * 13 + layer * 3) % items.length;
        const item = items[itemIdx];
        if (!item) continue;
        item.geometry.computeBoundingBox();
        item.geometry.boundingBox?.getSize(dims);
        const maxDim = Math.max(dims.x, dims.y, dims.z, 0.001);
        const baseScale = Math.min(0.406 / maxDim, Math.max(0.34 / maxDim, 0.65 * item.cargoMul));
        pos.set(
          (i - 1.5) * 0.249 + 0.016 * Math.sin(k * 2),
          0.078 + 0.218 * layer + 0.025 * Math.sin(5 * k),
          0.443 - j * 0.304 + 0.016 * Math.cos(7 * k),
        );
        euler.set(0.27 * Math.sin(k * 7), k * 0.91, 0.35 * Math.cos(k));
        quat.setFromEuler(euler);
        scl.setScalar(baseScale);
        pushItem(itemIdx, new THREE.Matrix4().compose(pos, quat, scl));
      }
    }
  }

  // * Upper cresting groceries peeking cleanly above the rear handle bar.
  const topScale = 0.78;
  for (let i = 0; i < PREVIEW_GROCERY_SLOTS.length; i += 1) {
    const slot = PREVIEW_GROCERY_SLOTS[i];
    const itemIdx = slot.modelIdx % items.length;
    const item = items[itemIdx];
    if (!item) continue;
    pos.set(slot.x, slot.y, slot.z);
    euler.set(slot.rx, slot.ry, slot.rz);
    quat.setFromEuler(euler);
    scl.setScalar(topScale * item.cargoMul);
    pushItem(itemIdx, new THREE.Matrix4().compose(pos, quat, scl));
  }

  for (const [itemIdx, matrices] of bins) {
    const item = items[itemIdx];
    if (!item || matrices.length === 0) continue;
    const im = new THREE.InstancedMesh(item.geometry, item.material, matrices.length);
    im.userData.isSharedGeometry = true;
    im.userData.isSharedMaterial = true;
    im.userData.isThemedBasket = true;
    for (let i = 0; i < matrices.length; i += 1) {
      im.setMatrixAt(i, matrices[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    wrapper.add(im);
  }

  parentNode.add(wrapper);
  return wrapper;
}

/**
 * Mounts the selected basket (either `Groceries` or a GLB themed basket)
 * onto a `CartPreview` cart group so the Customize screen previews the complete collection
 * at full fill (`fillLevel: 3`).
 *
 * @param {THREE.Object3D | null | undefined} cartGroup
 * @param {string | null | undefined} basketId
 */
export function syncPreviewBasketOnCart(cartGroup, basketId) {
  if (!cartGroup) return;
  const resolvedId = normalizeBasketId(basketId);

  if (isGlbBasket(resolvedId)) {
    syncThemedBasketOnCart(cartGroup, resolvedId, { visible: true, fillLevel: 3 });
    return;
  }

  // * Groceries preview pile
  const current = cartGroup.userData?.themedBasketState;
  if (current && current.basketId === DEFAULT_BASKET_ID && current.wrapper?.parent) {
    return;
  }

  const seq = ++_mountSeq;
  cartGroup.userData._themedBasketMountSeq = seq;
  removeThemedBasketFromCart(cartGroup);

  const attachGroceries = (items) => {
    if (!items || items.length === 0) return;
    if (cartGroup.userData?._themedBasketMountSeq !== seq) return;
    removeThemedBasketFromCart(cartGroup);
    const wrapper = buildPreviewGroceriesGroup(cartGroup, items);
    cartGroup.userData.themedBasketState = {
      basketId: DEFAULT_BASKET_ID,
      wrapper,
      root: wrapper,
      baseGroup: null,
      layout: null,
      mixer: null,
      loopAction: null,
    };
  };

  if (_previewGroceriesCache) {
    attachGroceries(_previewGroceriesCache);
  } else {
    loadPreviewGroceries().then(attachGroceries);
  }
}

/**
 * Advances a `CartPreview`'s mounted basket animation (Rave Crew Dance / ART-13 Idle).
 *
 * @param {THREE.Object3D | null | undefined} cartGroup
 * @param {number} dt Frame delta in seconds.
 */
export function tickPreviewBasket(cartGroup, dt) {
  const state = cartGroup?.userData?.themedBasketState;
  if (state?.mixer && state.wrapper?.visible && Number.isFinite(dt) && dt > 0) {
    state.mixer.update(Math.min(dt, 0.1));
  }
}

/**
 * Test-only cache seam so unit tests can exercise real Three.js mount/fill/spill paths
 * without network GLB loading.
 * @param {string} basketId
 * @param {CachedBasketGltf | null} entry
 */
export function __setBasketCacheForTest(basketId, entry) {
  const id = normalizeBasketId(basketId);
  if (entry) _basketCache.set(id, entry);
  else _basketCache.delete(id);
}

/** @param {any[]} paused Bodies to re-enable after the synchronous prediction replay. */
export function pauseBasketSpillsForReplay(paused) {
  if (!_activeThemedSpillCount) return;
  for (const slot of _themedSpillPool) {
    if (!slot.active || !slot.body?.isEnabled()) continue;
    paused.push(slot.body);
    slot.body.setEnabled(false);
  }
}
