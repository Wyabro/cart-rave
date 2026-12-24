import { isCheckoutPreview, isSlickrockPreview } from "./slickrockPreview.js";
// levels/index.js — Central level loader (dynamic imports for code-splitting)

import { computeSpawnRingRadius } from "../config.js";
import { STORAGE_KEYS, storageGet } from "../utils/storage.js";
import { setMenuPreviewVisualLod } from "../utils/qualityMode.js";
import { getQualityKnobs, QUALITY_KNOBS } from "../utils/qualityTiers.js";
import { getDebugParams } from "../utils/debugParams.js";
import { clearLevelLod } from "../utils/levelLod.js";
import { gameTeardownHooks } from "../orchestration/gameTeardownHooks.js";
import { installArenaLighting } from "../graphics/arenaLighting.js";
import { MULTIPLAYER_LEVEL_IDS } from "../../shared/arenaPool.js";
import { ARENA_BY_ID } from "./arenaCatalog.js";
import { FREE_LEVEL } from "../unlockConfig.js";

/** Re-exported for existing importers — the key itself lives in utils/storage.js. */
export const LEVEL_STORAGE_KEY = STORAGE_KEYS.level;
// * resolveLevelId's fallback. Must resolve to an arena every player has unlocked, so it
// * tracks the free level rather than naming an arena (UNLOCK-ORDER-1).
const DEFAULT_LEVEL_ID = FREE_LEVEL;

/** Lazy dynamic importers — each level ships as its own Vite chunk. */
export const LEVEL_IMPORTERS = {
  classicRecord: () => import("./classicRecord.js").then((m) => m.initClassicRecord),
  backrooms: () => import("./backroomsSupermarket.js").then((m) => m.initBackroomsSupermarket),
  zanzibar: () => import("./zanzibarPlatform.js").then((m) => m.initZanzibarPlatform),
  rooftop: () => import("./rooftop.js").then((m) => m.initRooftop),
  lastCheckout: () => import("./lastCheckout.js").then((m) => m.initLastCheckout),
  testArena: () => import("./testArena.js").then((m) => m.initTestArena),
  slickrockDivide: () => import("./slickrockDivide.js").then((m) => m.initSlickrockDivide),
};

/**
 * Arena chunks the menu can switch between — testArena is dev-only, excluded.
 */
const PREFETCHABLE_LEVEL_IDS = MULTIPLAYER_LEVEL_IDS;

let levelChunksPrefetched = false;

/**
 * Warms the arena code chunks (network fetch + parse) so the first menu arena
 * switch — or a play-entry into a non-default arena — never waits on a lazy
 * `import()` round-trip. Fire-and-forget from idle; no scene/physics work here.
 * Idempotent: the browser module cache dedupes, and we latch after the first call.
 *
 * @returns {Promise<void>}
 */
export function prefetchLevelChunks() {
  if (levelChunksPrefetched) return Promise.resolve();
  levelChunksPrefetched = true;
  return Promise.allSettled(
    PREFETCHABLE_LEVEL_IDS.map((id) => LEVEL_IMPORTERS[id]?.()),
  ).then(() => undefined);
}

/**
 * Resolves a raw level id from storage or menu to a supported loader key.
 *
 * @param {string | null | undefined} raw
 * @returns {"classicRecord" | "backrooms" | "zanzibar" | "rooftop" | "testArena" | "slickrockDivide" | "lastCheckout"}
 */
export function resolveLevelId(raw) {
  if (raw && Object.hasOwn(ARENA_BY_ID, raw)) {
    return /** @type {"classicRecord" | "backrooms" | "zanzibar" | "rooftop" | "testArena" | "slickrockDivide" | "lastCheckout"} */ (raw);
  }
  return DEFAULT_LEVEL_ID;
}

/**
 * Loads the selected arena level into the scene and physics world.
 * When `levelId` is omitted, reads `cartRaveLevel` from localStorage.
 *
 * @param {string | null | undefined} levelId Level id override (optional).
 * @param {THREE.Scene} scene Root Three.js scene.
 * @param {import("@dimforge/rapier3d").World} world Active Rapier physics world.
 * @param {any} config Full game CONFIG passed through to the level init.
 * @param {{ menuPreview?: boolean, reflectorTextureSize?: number, onProgress?: (pct: number, label: string) => void, renderer?: THREE.WebGLRenderer, onCactusImpact?: (index: number, intensity: number, cart: any) => void, getMusicFrame?: typeof import('../audioManager.js').getRaveMusicFrame, getCarts?: () => Array<unknown> | null | undefined, getCartName?: (slot: number) => string | undefined, getBagGain?: (x: number, z: number) => number, isHost?: () => boolean, getHostClockOffsetMs?: () => number }} [options]
 * @returns {Promise<{
 *   recordMesh: import("three").Object3D,
 *   recordCollider?: import("@dimforge/rapier3d").Collider,
 *   recordColliderHandles?: number[],
 *   pitWallColliderHandle?: number | null,
 *   boothColliderHandles?: number[],
 *   bollardColliderHandles?: number[],
 *   boothNeonMeshes?: import("three").Mesh[],
 *   spindleLight?: import("three").PointLight | null,
 *   spindleLightColorPink?: import("three").Color | null,
 *   spindleLightColorCyan?: import("three").Color | null,
 *   pitInnerRadius?: number,
 *   recordLabelMat?: import("three").Material | null,
 *   aiHazards?: any | null,
 *   update?: (timeMs: number) => void,
 *   updateCameraVisibility?: (camera: import("three").PerspectiveCamera) => void,
 *   triggerLauncherPulse?: ((launcherId: string) => void) | null,
 *   upgradeRecordReflector?: ((size: number) => void) | null,
 *   setReflectorVisible?: ((visible: boolean) => void) | null,
 *   applyQualityTier?: ((knobs: import("../utils/qualityTiers.js").QualityKnobs) => void) | null,
 *   dispose: () => void,
 * }>}
 */
export async function loadLevel(levelId, scene, world, config, options = {}) {
  const stored = levelId ?? storageGet(LEVEL_STORAGE_KEY);
  const resolved = resolveLevelId(stored);

  const onProgress = options.onProgress;
  onProgress?.(20, "Fetching level…");

  const importer = Object.hasOwn(LEVEL_IMPORTERS, resolved)
    ? LEVEL_IMPORTERS[resolved]
    : LEVEL_IMPORTERS[DEFAULT_LEVEL_ID];
  const initFn = import.meta.env.DEV && resolved === "testArena" && isSlickrockPreview()
    ? (await import("./slickrockDivide.js")).initSlickrockDivide
    : import.meta.env.DEV && resolved === "testArena" && isCheckoutPreview()
      ? (await import("./lastCheckout.js")).initLastCheckout
      : await importer();

  // * Per-level overrides (radius, booth gap, spawn ring, and spawn angle).
  // * Applied before the level builds — levels read them live — and restored on dispose so
  // * the next level always starts from the base values. The formula-derived spawn ring
  // * must be recomputed when EITHER input moves: Storerooms
  // * overrides only the gap, so keying the recompute off the radius alone would leave
  // * carts spawning on the old ring while the booths moved out from under them.
  const overrideRadius = config.record.radiusByLevel?.[resolved];
  const overrideGap = config.booth.gapDistanceByLevel?.[resolved];
  const overrideSpawnRing = config.cart.spawnRingRadiusByLevel?.[resolved];
  const overrideSpawnAngle = config.cart.spawnAngleOffsetByLevel?.[resolved];
  const prevRadius = config.record.radius;
  const prevGap = config.booth.gapDistance;
  const prevSpawnRing = config.cart.spawnRingRadius;
  const prevSpawnAngle = config.cart.spawnAngleOffset;
  const restoreOverrides = () => {
    config.record.radius = prevRadius;
    config.booth.gapDistance = prevGap;
    config.cart.spawnRingRadius = prevSpawnRing;
    config.cart.spawnAngleOffset = prevSpawnAngle;
  };
  if (overrideSpawnAngle != null) config.cart.spawnAngleOffset = overrideSpawnAngle;
  if (overrideRadius != null || overrideGap != null) {
    if (overrideRadius != null) config.record.radius = overrideRadius;
    if (overrideGap != null) config.booth.gapDistance = overrideGap;
    config.cart.spawnRingRadius = computeSpawnRingRadius(config);
  }
  if (overrideSpawnRing != null) config.cart.spawnRingRadius = overrideSpawnRing;

  onProgress?.(60, "Building arena geometry…");
  clearLevelLod();
  gameTeardownHooks.clearKoHitmarkers();
  let result;
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  // * Menu preview: force visual LOD gates (isLowQualityMode) for the init only —
  // * does not touch the user's stored quality preference.
  const menuPreview = options.menuPreview === true;
  if (menuPreview) setMenuPreviewVisualLod(true);
  try {
    const gameplay = !menuPreview && world && typeof document !== "undefined";
    const flags = gameplay ? getDebugParams() : null;
    const detailedDeck = flags && [QUALITY_KNOBS.high, QUALITY_KNOBS.ultra].includes(getQualityKnobs())
      && (resolved === "rooftop" ? flags.nightMaterials
        : resolved === "zanzibar" ? flags.sundialMaterials : flags.deckMaterials);
    result = await initFn(scene, world, config, detailedDeck ? { ...options, detailedDeck: true } : options);
    if (flags?.arenaAir && resolved !== "rooftop" && resolved !== "zanzibar"
      && MULTIPLAYER_LEVEL_IDS.includes(resolved)) {
      const { installArenaAir } = await import("./arenaAir.js");
      installArenaAir(resolved, scene, result, config.record.radius);
    }
    if (flags) {
      const enabled = resolved === "rooftop" ? flags.nightGI
        : resolved === "zanzibar" ? flags.sundialGI : flags.bakedGI;
      if (enabled) {
        const { installDeckGI } = await import("./deckGI.js");
        await installDeckGI(resolved, scene, result);
      }
    }
    if (!menuPreview && world) await installArenaLighting(resolved, scene, result, /** @type {any} */ (options.getCarts));
  } catch (err) {
    restoreOverrides();
    throw err;
  } finally {
    if (menuPreview) setMenuPreviewVisualLod(false);
  }
  if (import.meta.env.DEV && typeof location !== "undefined"
    && /(?:^|[?&])perf=1(?:&|$)/.test(location.search || "")) {
    const ms = (typeof performance !== "undefined" ? performance.now() : t0) - t0;
    // eslint-disable-next-line no-console
    console.log(
      `[perf] loadLevel ${resolved} menuPreview=${menuPreview} build=${ms.toFixed(1)}ms`,
    );
  }

  {
    const levelDispose = result.dispose;
    result.dispose = () => {
      clearLevelLod();
      gameTeardownHooks.clearKoHitmarkers();
      levelDispose();
      restoreOverrides();
    };
  }

  onProgress?.(90, "Physics colliders ready");
  return result;
}
