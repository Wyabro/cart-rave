import { prepareSurfaceFx } from "../effects/surfaceFx.js";
import { prepareBlueLightVisuals } from "../modes/blueLightVisuals.js";
import { prepareCheckoutVisuals } from "../modes/checkoutVisuals.js";
import { getCupMatch } from "../progression/shiftCups.js";
import { prepareStaffRefreshmentsRound, warmStaffRefreshmentsProps } from "../modes/staffRefreshmentsRound.js";
import { getActiveRulesetId } from "../modes/ruleset.js";
import { prepareCartSilhouettes } from "../effects/cameraView.js";
import { prepareContactFx } from "../effects/contactFx.js";
// levelOrchestration.js — LevelManagerDeps impls + level-load helpers (MAIN-1 Lever C)
// Mechanical extract from main(); call order preserved. setContactShadowHazards stays inside applyLoadedLevelSideEffects.

import * as THREE from "three";
import { captureArenaEnvironment, syncArenaCapture, releaseArenaEnvironment } from "../graphics/arenaEnvironment.js";
import { warmComposer, compileColdScene, prepareColdBindings, warmRoom } from "../graphics/warmComposer.js";
import {
  applyComposerQualityTier,
  applySceneTextureAnisotropy,
  setupSceneEnvironment,
  refreshSceneEnvironmentMaterials,
  setSceneFog,
  setBloomPipeline,
  isComposerBypassActive,
  setComposerBypassActive,
  COMPILE_ASYNC_WARM_PLAY_MAX_WAIT_MS,
  applyRendererColorGrading,
  applyArcadeColorGrade,
} from "../scene.js";
import { applyPostFxAblation, getDebugParams } from "../utils/debugParams.js";
import { mark } from "../utils/perfSpans.js";
import { markBootPhase } from "../utils/bootTimeline.js";
import { RAPIER, initRapier, getRapierBuild, beginRapierExclusive, endRapierExclusive } from "../physics/rapierInstance.js";
import * as Simulation from "../simulation.js";
import * as Effects from "../effects.js";
import * as GroceryPool from "../effects/groceryPool.js";
import { initBasketSpillPool, prefetchBasketModels } from "../effects/basketVisuals.js";
import { prepareBasketFlecks } from "../effects/basketReactions.js";
import { loadPlayerCustomization } from "../carts/customization.js";
import { settingsStore } from "../stores/settingsStore.js";
import * as AudioManager from "../audioManager.js";
import * as ArenaAmbience from "../ambience/arenaAmbience.js";
import * as CameraMod from "../camera.js";
import * as Entities from "../entities.js";
import * as Netcode from "../netcode.js";
import { loadLevel, resolveLevelId, LEVEL_STORAGE_KEY } from "../levels/index.js";
import { isCheckoutPreview, isSlickrockPreview, SLICKROCK_FOG_COLOR, SLICKROCK_FOG_DENSITY, SLICKROCK_SUN_DIR } from "../levels/slickrockPreview.js";
import { MULTIPLAYER_LEVEL_IDS, nextQuickplayArenaId } from "../../shared/arenaPool.js";
import { LEVEL_UNLOCKS } from "../unlockConfig.js";
import { registerMirrorExclude, clearMirrorExcludes } from "../utils/cheapMirror.js";
import { setContactShadowHazards } from "../contactShadows.js";
import { initSceneExtras, disposeSceneExtras } from "../sceneExtras.js";
import { withDebrisWarmup } from "../effects/ambientParticles.js";
import { installShatterProgramWarmup } from "../cartShatter.js";
import { installCartProgramWarmup } from "../carts/cartRaveGltf.js";
import { setDebrisArena } from "../effects/ambientParticles.js";
import { prepareArenaPulse } from "../effects/koPulse.js";
import { prepareSparks } from "../effects/heavyRamSparks.js";
import { prepareDriftSparks } from "../effects/driftFeedback.js";
import { prepareCinematicImpacts } from "../effects/cinematicImpacts.js";
import { installReplayProgramWarmup } from "../effects/replayStage.js";
import { prepareReflectedStreaks } from "../effects/ramBoostStreaks.js";
import { installKoHitmarkerProgramWarmup, prepareKoExperiment } from "../effects/koHitmarkerFx.js";
import { installWaterFxProgramWarmup } from "../effects/waterDeathFx.js";
import { yieldForPaint } from "../ui/loadingScreen.js";
import { getCurrentLevelId, setLevelSwapping, swapLoadedLevel } from "../levels/levelManager.js";
import { isIdleWorldWarmSuppressed, isWorldBootstrapped } from "../bootstrap.js";
import {
  getMenuAttractWarmupPoses,
  isMenuAttractRunning,
  setMenuAttractRenderHold,
  setMenuAttractReveal,
} from "../ui/menuAttract.js";
import { crossfadeElement } from "../animations.js";
import { isTouchDevice } from "../utils.js";
import { getQualityTier, setLiveQualityStep } from "../utils/qualityMode.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import { storageGet } from "../utils/storage.js";
import { recordDiagEvent } from "../utils/diagnostics.js";
import { CONFIG, CART_COLORS } from "../config.js";
import { STAGE_PRIORITY } from "../ui/centerStage.js";

// * testArena constants inlined (same as main.js — avoid static import of heavy level module).
const TEST_ARENA_SKY = 0x586274;
const TEST_ARENA_FOG_DENSITY = 0.0032;

/**
 * Mutable level/arena state shared with main()'s loop and session bridge.
 * Owned by createLevelOrchestration; main reads via the returned accessors.
 * @typedef {object} LevelOrchestrationApi
 */

/**
 * LevelManagerDeps implementations + level-load / arena-rotation helpers.
 * @param {object} deps
 * @param {import("three").Scene} deps.scene
 * @param {import("three").PerspectiveCamera} deps.camera
 * @param {import("three").WebGLRenderer} deps.renderer
 * @param {*} deps.composer
 * @param {*} deps.bloomPass
 * @param {*} deps.arcadePass
 * @param {*} deps.fxaaPass
 * @param {*} deps.outputPass
 * @param {HTMLElement} deps.canvas
 * @param {() => boolean} deps.getBloomEnabled
 * @param {() => boolean} deps.getFxPassEnabled
 * @param {() => boolean} deps.getMenuVisible
 * @param {() => Array<unknown> | null | undefined} deps.getAllCartsRef
 * @param {() => any} deps.getHud
 * @param {() => { until: number, baseVignette: number | null, baseAberration: number | null } | undefined} [deps.getImpactPulse]
 * @param {() => { radius: number, height: number } | undefined} deps.resolveCinematicCountdownOverrides
 * @param {(levelId: string) => void} deps.prepareLevelMusic
 * @param {(levelId: string) => void} deps.startLevelMusic
 * @param {() => void} deps.stopAllChargeSfx
 */
export function createLevelOrchestration(deps) {
  const {
    scene,
    camera,
    renderer,
    composer,
    bloomPass,
    arcadePass,
    fxaaPass,
    outputPass,
    canvas,
  } = deps;

  /** @type {import("@dimforge/rapier3d").World | null} */
  let world = null;
  /** @type {import("@dimforge/rapier3d").EventQueue | null} */
  let eventQueue = null;

  let recordMesh = null;
  let recordCollider;
  let ringHandles;
  let recordColliderHandles = [];
  let pitWallColliderHandle;
  let boothColliderHandles = [];
  let bollardColliderHandles = [];
  let boothNeonMeshes = [];
  let spindleLight = null;
  let pitInnerRadius = CONFIG.record.innerRadius;
  let recordLabelMat = null;
  let levelHazards;
  let disposeLevel;
  let levelUpdate;
  let updateCameraVisibility;
  // * SKYBOX-1: MUST start null (see ensureRaveAttractShell).
  /** @type {ReturnType<typeof initSceneExtras> | null} */
  let sceneExtras = null;
  let upgradeRecordReflector = null;
  let setReflectorVisible = null;
  /** @type {((knobs: import("../utils/qualityTiers.js").QualityKnobs) => void) | null} */
  let levelApplyQualityTier = null;
  /** @type {((launcherId: string) => void) | null} */
  let levelTriggerLauncherPulse = null;
  let raveShellInitialized = false;
  let raveJuiceInitialized = false;
  let raveJuiceJustBuilt = false;
  let sceneEnvironmentDispose = null;
  let vfxProgramAnchorsInstalled = false;
  let coldHighCompiled = false;
  let warmupGen = 0;
  /** @type {string | null} */
  let pendingArenaRotationLevelId = null;
  let arenaRotationInFlight = false;
  /** @type {Promise<void> | null} */
  let groceryInitPromise = null;
  /** Serializes overlapping preview + play-entry loads on the same Rapier world. */
  let commitLevelLoadChain = Promise.resolve();

  // Preserve the resolved arena for previews that share the Test Drive slot.
  let activeGradeLevel = null;

  // Set by an automatic step. The next covered warm-up finishes the change.
  let unsettledQuality = false;
  let loadedReflector = false;

  /**
   * @param {{ live?: boolean }} [opts] `live` is an automatic step in view of the player.
   *   It must not change the light list, bindings or render path, which would rebuild
   *   the arena's shaders in a single frame.
   */
  async function rebuildForQualityChange({ live = false } = {}) {
    unsettledQuality = live;
    setLiveQualityStep(live);
    /** @type {unknown} */
    let levelDone;
    try {
      levelDone = applyQualityKnobs(live);
    } finally {
      setLiveQualityStep(false);
    }
    await levelDone;
    if (live) return;
    const knobs = getQualityKnobs();
    syncArenaCapture(renderer, scene, getCurrentLevelId());

    // * Render-path flip (composer ↔ direct-to-canvas) changes the program cache key
    // * (tone mapping moves in/out of shaders) — every scene program recompiles on the
    // * first frame of the new path. Warm the target path here, behind the loading
    // * overlay, before latching the flag the frame loop reads. compileAsync uses
    // * KHR_parallel_shader_compile so even this warm-up avoids one giant stall.
    if (knobs.composerBypass !== isComposerBypassActive()) {
      try {
        if (knobs.composerBypass) {
          await renderer.compileAsync(scene, camera);
          renderer.render(scene, camera);
        } else {
          composer.render();
        }
      } catch (err) {
        console.warn("[CartRave] render-path warm-up failed:", err);
      }
      setComposerBypassActive(knobs.composerBypass);
    }
  }

  /** @param {THREE.Object3D} root */
  function holdsLight(root) {
    let found = false;
    root.traverse((node) => { found ||= /** @type {any} */ (node).isLight === true; });
    return found;
  }

  /** @param {boolean} live */
  function applyQualityKnobs(live) {
    const knobs = getQualityKnobs();

    // * Physics substep cap + streak budget for the new tier (mirrors config.js boot logic).
    CONFIG.physics.maxSubsteps = knobs.maxSubsteps;
    CONFIG.maxSubsteps = knobs.maxSubsteps;
    CONFIG.physics.cart.ramBoost.streakMaxActive = knobs.streakCap;

    // * Post-processing: apply tier passes + renderer pixel ratio + FBO size
    // * (the user's separate Post-FX toggle still gates bloom/arcade).
    applyComposerQualityTier(bloomPass, arcadePass, fxaaPass, renderer, getQualityTier(), composer, {
      bloomEnabled: deps.getBloomEnabled(),
      fxPassEnabled: deps.getFxPassEnabled(),
    });
    if (activeGradeLevel) applyArcadeColorGrade(arcadePass, activeGradeLevel);
    // A live High/Medium change can change the arena's default bloom mode.
    const bloomLevel = bloomPass?.userData?.bloomLevelId;
    if (!live && bloomLevel && getDebugParams().bloomPipe === "auto") {
      setBloomPipeline({ composer, bloomPass, outputPass }, "auto", { levelId: bloomLevel });
    }
    // * URL ablation wins over tier/user Post-FX re-enables (visual QA).
    applyPostFxAblation({ bloomPass, arcadePass, fxaaPass, outputPass });
    // Raising anisotropy uploads the textures again.
    if (!live) applySceneTextureAnisotropy(renderer, scene, knobs);

    // * Arena visuals: reflective floor is a full second scene render — high tier only.
    if (typeof setReflectorVisible === "function") {
      if (!live) loadedReflector = knobs.reflector;
      setReflectorVisible(knobs.reflector && loadedReflector);
      // * Tier raised to high mid-session: make sure the RT upgrade (256²→1024²) runs.
      if (knobs.reflector && loadedReflector) scheduleReflectorUpgrade();
    }

    // * Rave dressing on levels that support it (Classic Record): every tier keeps the
    // * crowd/stage/skybox silhouette so Low still reads as Cart Clash; the tier knobs
    // * decide crowd budget, lasers, and dynamic lights.
    const levelWantsExtras = levelUsesRaveExtras();
    Effects.setRaveExtrasVisible(levelWantsExtras);
    if (levelWantsExtras) Effects.applyRaveExtrasQuality(knobs);

    // * Scene extras (skybox, starfields, planets, UFOs, world spotlights): built only on
    // * levels that use them, and SKYBOX-1 tier-gates them off at LOW — the rig is +54 draw
    // * calls and 5 spotlights, which is the wrong bill for the weakest machines. The
    // * crowd/stage silhouette still carries the Cart Clash read there.
    // * sceneRoots is empty on other levels, so this loop is a no-op there.
    if (sceneExtras && Array.isArray(sceneExtras.sceneRoots)) {
      const showSky = levelWantsExtras && knobs.skyExtras !== false;
      for (const root of sceneExtras.sceneRoots) {
        if (live && holdsLight(root)) continue;
        root.visible = showSky;
      }
    }

    // * Level-specific tier knobs (e.g. Storerooms ceiling SpotLight budget).
    if (typeof levelApplyQualityTier === "function") {
      return levelApplyQualityTier(knobs);
    }
  }

  async function ensureRapierPhysics() {
    if (!world) {
      await initRapier();
      // * Dev breadcrumb for A/B: simd vs standard (see getRapierBuild).
      if (import.meta.env?.DEV) {
        console.info(`[rapier] loaded build: ${getRapierBuild()}`);
      }
      world = new RAPIER.World({ x: 0, y: CONFIG.gravity, z: 0 });
      eventQueue = new RAPIER.EventQueue(true);
    }
  }

  function consumeRaveJuiceJustBuilt() {
    const v = raveJuiceJustBuilt;
    raveJuiceJustBuilt = false;
    return v;
  }

  function levelUsesRaveExtras(levelId) {
    const id = levelId ?? getCurrentLevelId();
    return id === "classicRecord";
  }

  function raveDressingWanted() {
    return raveShellInitialized && levelUsesRaveExtras() && getQualityKnobs().crowdAnimate;
  }

  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  function getMusicFrame() {
    return reducedMotion?.matches || settingsStore.getState().impactFlashesEnabled === false
      ? null : AudioManager.getRaveMusicFrame();
  }
  function tickRaveDressing(timeMs) {
    const sync = getMusicFrame();
    Effects.updateStageLights(timeMs, sync);
    Effects.updateCrowd(timeMs, sync);
    Effects.updateStageLed(timeMs, sync);
    if (raveJuiceInitialized) {
      Effects.updateLasers(timeMs, sync);
      Effects.updateBillboard(timeMs, sync);
    }
  }

  function applyLoadedLevelSideEffects(levelId) {
    const resolved = levelId ?? getCurrentLevelId();
    // The level manager publishes its new ID only after this load returns.
    Simulation.setLevelHazards(levelHazards ?? null, resolved);
    setContactShadowHazards(levelHazards ?? null);
    // The local previews share Test Drive's slot. Resolve their lighting
    // separately so Test Drive retains its own exposure and neutral grade.
    const slickrockPreview = resolved === "slickrockDivide"
      || (resolved === "testArena" && isSlickrockPreview());
    const checkoutPreview = resolved === "lastCheckout" || (resolved === "testArena" && isCheckoutPreview());
    setDebrisArena(checkoutPreview ? "checkout" : slickrockPreview ? "slickrockDivide" : resolved);
    const gradeLevel = slickrockPreview ? "slickrockDivide" : checkoutPreview ? "lastCheckout" : resolved;
    applyRendererColorGrading(renderer, gradeLevel);
    activeGradeLevel = gradeLevel;
    applyArcadeColorGrade(arcadePass, gradeLevel);
    // * ART-FILTER-2: the CRT layer (aberration/scanlines/vignette) applies to ALL
    // * arenas. VHS is still Storerooms-only (below). Seed uniforms from global config.
    if (arcadePass?.uniforms?.uAberration) {
      const arcadeCfg = CONFIG.postFx.arcade;
      arcadePass.uniforms.uAberration.value = arcadeCfg.aberration;
      arcadePass.uniforms.uScanlineDensity.value = arcadeCfg.scanlineDensity;
      arcadePass.uniforms.uVignette.value = arcadeCfg.vignette;
      // ! A pulse still live across an arena swap would restore the OLD arena's vignette/
      // ! aberration over the values just written (frameVisuals re-applies the captured base
      // ! every frame until it decays), resurrecting the CRT on Classic/Sundial. Clearing
      // ! `until` as well as the bases is required: with a future `until`, the next impact
      // ! skips base capture entirely and its spike never renders.
      const pulse = deps.getImpactPulse?.();
      if (pulse) {
        pulse.until = 0;
        pulse.baseVignette = null;
        pulse.baseAberration = null;
      }
    }
    // * VHS/security-cam layer rides the arcade pass; only The Storerooms turns it on.
    if (arcadePass?.uniforms?.uVhsAmount) {
      const vhsCfg = CONFIG.postFx.vhs;
      arcadePass.uniforms.uVhsAmount.value = resolved === "backrooms" ? vhsCfg.amount : 0;
      arcadePass.uniforms.uVhsNoise.value = vhsCfg.noise;
      arcadePass.uniforms.uVhsTrackPeriod.value = vhsCfg.trackPeriodSec;
    }
    setBloomPipeline({ composer, bloomPass, outputPass }, getDebugParams().bloomPipe, {
      levelId: slickrockPreview && resolved === "testArena" ? "slickrock" : checkoutPreview ? "lastCheckout" : resolved,
    });
    // * ?ablate=vhs / postmin must still win after level VHS turn-on.
    applyPostFxAblation({ bloomPass, arcadePass, fxaaPass, outputPass });
    // * Test Drive bloom rides resolveDisplayBloomConfig (BLOOM_DISPLAY_TESTDRIVE)
    // * through the setBloomPipeline call above — the old HDR-space save/restore
    // * override is gone (it read as no bloom under the display pipeline on entry,
    // * and its restore stomped the next arena's knobs with HDR values on exit).
    if (slickrockPreview) {
      Effects.setAmbientDustStyle("sunset", CART_COLORS, Math.atan2(SLICKROCK_SUN_DIR.z, SLICKROCK_SUN_DIR.x));
      setSceneFog(scene, renderer, {
        color: SLICKROCK_FOG_COLOR,
        density: SLICKROCK_FOG_DENSITY,
        clearColor: 0xb6cee0,
      });
    } else if (checkoutPreview) {
      Effects.clearAmbientDust();
      setSceneFog(scene, renderer, { ...CONFIG.postFx.fog.lastCheckout, clearColor: 0xe1bd8f });
    } else if (resolved === "testArena") {
      Effects.clearAmbientDust();
      setSceneFog(scene, renderer, { color: TEST_ARENA_SKY, density: TEST_ARENA_FOG_DENSITY });
    } else {
      Effects.setAmbientDustStyle(
        resolved === "backrooms" ? "backrooms" : resolved === "zanzibar" ? "sunset" : "rainbow",
        CART_COLORS,
        // * Arenas with a directional sun get a dust lobe aimed at it; the rest pass
        // * undefined and keep the uniform ring. Read from CONFIG rather than the level so
        // * this stays out of the lazily-chunked level modules.
        CONFIG.postFx.sunAzimuthByLevel?.[resolved],
      );
      if (resolved === "classicRecord") {
        setSceneFog(scene, renderer, { ...CONFIG.postFx.fog.classicRecord, clearColor: CONFIG.postFx.fog.color });
      } else if (resolved === "backrooms") {
        setSceneFog(scene, renderer, {
          color: CONFIG.postFx.fog.backrooms.color,
          density: CONFIG.postFx.fog.backrooms.density,
        });
      } else if (resolved === "zanzibar") {
        setSceneFog(scene, renderer, {
          color: CONFIG.postFx.fog.zanzibar.color,
          density: CONFIG.postFx.fog.zanzibar.density,
        });
      } else if (resolved === "rooftop") {
        setSceneFog(scene, renderer, {
          color: CONFIG.postFx.fog.rooftop.color,
          density: CONFIG.postFx.fog.rooftop.density,
        });
      } else {
        setSceneFog(scene, renderer, {
          color: CONFIG.postFx.fog.color,
          density: CONFIG.postFx.fog.density,
        });
      }
    }
  }

  function ensureRaveAttractShell(opts = {}) {
    const includeJuice = opts.includeJuice === true;
    const wantRaveExtras = levelUsesRaveExtras();

    // * Build once, then only toggle visibility — rebuilding would thrash the starfield /
    // * planets / spotlight rig on every picker swap.
    // * SKYBOX-1: "built" means built WITH content. initSceneExtras returns the same shape
    // * with an empty sceneRoots when called with enabled:false (every non-Classic level), so
    // * a plain existence check would latch that empty object forever and Classic would never
    // * get its sky — the same class of bug as the old truthy stub, one level down. Only the
    // * populated case counts as built.
    const extrasBuilt = Boolean(
      sceneExtras && !sceneExtras.disposed && sceneExtras.sceneRoots?.length,
    );
    // * SKYBOX-1 tier gate: LOW skips the rig entirely — don't even build it there, so the
    // * weakest machines never pay the construction cost either (starfields, planet meshes,
    // * spotlight rig). One source for the decision, reused by the visibility pass below.
    const wantSky = wantRaveExtras && getQualityKnobs().skyExtras !== false;
    if (wantSky && !extrasBuilt) {
      // * Drops a stale enabled:false shell (no-op when there is nothing to free).
      disposeSceneExtras(sceneExtras);
      sceneExtras = initSceneExtras(scene, pitInnerRadius, { enabled: true });
    } else if (sceneExtras && Array.isArray(sceneExtras.sceneRoots)) {
      for (const root of sceneExtras.sceneRoots) root.visible = wantSky;
    }

    if (wantRaveExtras && !raveShellInitialized) {
      clearMirrorExcludes(scene);
      Effects.initCrowd(scene, CART_COLORS, pitInnerRadius);
      Effects.initStage(scene, pitInnerRadius, CART_COLORS);
      raveShellInitialized = true;
    }

    if (wantRaveExtras && includeJuice && !raveJuiceInitialized) {
      Effects.initBillboard(scene);
      // * WARM-CLASSIC-JUICE-1: Low sets laserBudget "off" and then hides every
      // * laser mesh. Building them here still costs init + compile on iGPU.
      if (getQualityKnobs().laserBudget !== "off") {
        Effects.initLasers(scene, pitInnerRadius, CART_COLORS);
      }
      raveJuiceInitialized = true;
      // * FV-LOAD-1b: menu attract builds includeJuice:false, so the first play entry
      // * first-builds billboard/lasers/crowd programs. Warm path must NOT use the
      // * truncated 1.5s compile budget for that first build (assumed "already compiled").
      raveJuiceJustBuilt = true;
    }

    // * Mirror excludes still register for every root (harmless when hidden); visibility
    // * follows the same tier gate as above — a bare `= true` here would re-show the rig on
    // * LOW on the next picker swap and quietly undo the gate.
    if (wantRaveExtras && sceneExtras && Array.isArray(sceneExtras.sceneRoots)) {
      for (const root of sceneExtras.sceneRoots) {
        root.visible = wantSky;
        registerMirrorExclude(root);
      }
    }

    Effects.setRaveExtrasVisible(wantRaveExtras);
    if (wantRaveExtras) Effects.applyRaveExtrasQuality(getQualityKnobs());
  }

  function initDeferredRaveVisuals() {
    ensureRaveAttractShell({ includeJuice: true });
  }

  function scheduleReflectorUpgrade() {
    if (!upgradeRecordReflector) return;
    // * Only the high tier renders the reflector — skip the 1024² RT upgrade elsewhere.
    if (!getQualityKnobs().reflector) return;
    // * Touch devices that opted into high tier keep the 256² play-entry RT —
    // * the mirror re-renders the whole scene per frame and the res jump is
    // * invisible on phone-sized screens.
    if (isTouchDevice()) return;
    const run = () => {
      try { upgradeRecordReflector(); } catch (e) {}
    };
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(run, { timeout: 8000 });
    } else {
      setTimeout(run, 2000);
    }
  }

  function finalizeArenaShellForMenu() {
    refreshSceneEnvironmentMaterials(scene);
    ensureRaveAttractShell({ includeJuice: false });
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.log("[bootstrap] menu attract shell (sky + stadium, no lasers)");
    }
  }

  function finalizeArenaForPlay() {
    refreshSceneEnvironmentMaterials(scene);
    initDeferredRaveVisuals();
    scheduleReflectorUpgrade();
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.log("[bootstrap] arena finalize (extras + materials)");
    }
  }

  /**
   * @param {{ forPlay?: boolean, warm?: boolean, juiceFresh?: boolean, skipFlyover?: boolean, maxWaitMs?: number }} [opts]
   */
  async function warmupActiveSceneShaders(opts = {}) {
    const forPlay = opts.forPlay !== false;
    const myGen = ++warmupGen;
    const myLevelId = getCurrentLevelId();
    const startedWithMenuHidden = deps.getMenuVisible?.() === false;
    // A campaign click can also arrive after an idle world load has started.
    // The capture harness warms before it starts its own backdrop loop.
    const backdropOnly = !forPlay && !getDebugParams().harness && !getDebugParams().hideHud;
    const isStale = () =>
      myGen !== warmupGen
      || (backdropOnly && !isMenuAttractRunning())
      || getCurrentLevelId() !== myLevelId
      || (forPlay && startedWithMenuHidden && deps.getMenuVisible?.() === true);
    if (isStale()) return;
    // The loading screen covers this, so finish any automatic step taken since.
    if (forPlay && unsettledQuality) {
      await rebuildForQualityChange();
      if (isStale()) return;
    }
    const juiceFresh = opts.juiceFresh === true;
    // * Short budget only when warm AND juice was already live (not first-built here).
    const useWarmBudget = opts.warm === true && !juiceFresh;
    // * PERF-WARM disambiguation: the round-start freeze is a forPlay warmup's render pair
    // * (warm.render.default + warm.render.flyover) running DURING the countdown, after
    // * carts-ready — which the play-entry warm:true warmup cannot be (it completes before
    // * carts-ready). The two forPlay:true call sites differ only by the warm flag:
    // * play-entry passes warm:true (".play-warm"); quickplay arena rotation (main.js ~2901)
    // * passes no warm (".play-full", full compile budget, no loading overlay). Tag the
    // * render spans so ONE F8 tells us which call site owns the freeze. Menu path (".menu").
    // * juice-fresh warm path tags ".play-juice" so F8 separates "warm but new juice".
    const warmTag = forPlay
      ? juiceFresh
        ? ".play-juice"
        : useWarmBudget
          ? ".play-warm"
          : ".play-full"
      : ".menu";
    // * PROBE-WARM-RT-1: bind a scratch 1×1 RT during anchor install + compileAsync so
    // * three.js builds program cache keys with ColorManagement.workingColorSpace
    // * instead of renderer.outputColorSpace (the null-RT path).  The composer's internal
    // * RTs also use workingColorSpace, so the first KO mid-round is a cache hit instead
    // * of a synchronous shader link.  Any non-null non-XR RT triggers the right path.
    const prevTarget = renderer.getRenderTarget();
    // Low draws straight to the canvas. Warming it offscreen would compile a
    // second set of programs with different color space and tone mapping.
    const scratchRT = isComposerBypassActive() ? null : new THREE.WebGLRenderTarget(1, 1);
    /** @type {Promise<unknown>[]} */
    let audioWarmPromises = [];
    // * GFX-LOAD: the WebGPU composer can compile a warm-up's pipelines in parallel.
    const compileInParallel = typeof composer?.compilePipelines === "function";
    const captureProbe = () => captureArenaEnvironment(renderer, scene, getCurrentLevelId());
    let didCapture = false;
    const renderView = () => {
      if (isComposerBypassActive()) renderer.render(scene, camera);
      else composer.render();
    };
    // Cart Rave switches the vinyl from transparent to opaque when the
    // mirror goes away. Compile the solid variant alongside the live one.
    const warmSolidFloor = forPlay && myLevelId === "classicRecord" && getQualityKnobs().reflector
      && setReflectorVisible && recordMesh ? () => {
        if (!getQualityKnobs().reflector) return;
        try {
          setReflectorVisible(false);
          if (compileInParallel) renderView();
          // WebGL already compiles the hidden floor. Only the vinyl needs
          // a second program. Avoid traversing all its children again.
          else renderer.compile(new THREE.Mesh(recordMesh.geometry, recordMesh.material), camera, scene);
        } finally {
          setReflectorVisible(getQualityKnobs().reflector);
        }
      } : null;
    /** @param {{ position: THREE.Vector3Like, lookAt: THREE.Vector3Like }} pose @param {() => void} render */
    const renderFrom = (pose, render) => {
      const savedPos = camera.position.clone();
      const savedQuat = camera.quaternion.clone();
      try {
        camera.position.set(pose.position.x, pose.position.y, pose.position.z);
        camera.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
        camera.updateMatrixWorld(true);
        render();
      } finally {
        camera.position.copy(savedPos);
        camera.quaternion.copy(savedQuat);
        camera.updateMatrixWorld(true);
      }
    };
    // * Menu path: still compileAsync so the first attract frame after a swap does not
    // * hitch. compileAsync uses KHR_parallel_shader_compile when available.
    // * Optional maxWaitMs / warm cap the readiness poll (scene.js patchSafeCompileAsync).
    // * FV-LOAD-1b: juiceFresh forces full default budget (4000ms) even on warm play-entry.
    // * Hoisted outside the inner RT-binding try (used by flyover warmup too).
    const maxWaitMs =
      typeof opts.maxWaitMs === "number"
        ? opts.maxWaitMs
        : useWarmBudget
          ? COMPILE_ASYNC_WARM_PLAY_MAX_WAIT_MS
          : undefined;
    const coldHigh = !coldHighCompiled && scratchRT && !compileInParallel
      && /** @type {{ isWebGLRenderer?: boolean }} */ (renderer).isWebGLRenderer
      && getQualityTier() === "high" && maxWaitMs == null;
    let coldCompleted = false;
    // * 4th-arg opts is our patchSafeCompileAsync extension (not in three's types).
    const compileSceneAsync = () =>
      maxWaitMs != null
        ? /** @type {(s: typeof scene, c: typeof camera, t?: unknown, o?: { maxWaitMs?: number }) => Promise<typeof scene>} */ (
            renderer.compileAsync
          )(scene, camera, null, { maxWaitMs })
        : renderer.compileAsync(scene, camera);
    try {
      try {
        if (forPlay && deps.getAllCartsRef()?.length && myLevelId === "backrooms") {
          prepareStaffRefreshmentsRound(scene, Netcode.detectGameMode());
        }
        renderer.setRenderTarget(scratchRT);
        if (forPlay || !vfxProgramAnchorsInstalled) {
          // * PERF-WARM: attribute the ~1.4s play-entry freeze — this VFX-anchor install re-runs
          // * every play-entry (forPlay). Names it in longframe.spans if it's the cost.
          mark("warm.anchors", () => {
            installShatterProgramWarmup(scene);
            // The first visor envMap conversion issues real draws. Submit it
            // before the long scene link queue so it can't block behind it.
            installCartProgramWarmup(scene, coldHigh ? (lens) => renderer.compile(lens, camera, scene) : undefined);
            installKoHitmarkerProgramWarmup(scene);
            installWaterFxProgramWarmup(scene);
            Effects.installRamStreakProgramWarmup(scene);
            if (forPlay) installReplayProgramWarmup(scene);
          });
          vfxProgramAnchorsInstalled = true;
        }
        // * Audio pack warm (forPlay): fetch/decode under the loading overlay in parallel
        // * with compileAsync so first play is not a main-thread hitch.
        // * - Announcer (cap-23): mid-round 600–2000ms freezes on first callouts when warm
        // *   was fire-and-forget.
        // * - Ambience + game music + countdown (cap-54): MP commitMenuHidden starts beds
        // *   and playlist on the same tick as startCountdown — ~1.3s host LT swallowed
        // *   countdown_3. maxWaitMs caps a hung network.
        audioWarmPromises = [];
        if (forPlay) {
          const levelId = getCurrentLevelId();
          // * PERF-WARM: audio kickoff is synchronous up to the network/decode await — if
          // * prepareLevelMusic or a prefetch does sync decode/Howler work, it lands here.
          mark("warm.audioKickoff", () => {
            deps.prepareLevelMusic(levelId);
            audioWarmPromises.push(
              AudioManager.prefetchSfxByPrefixAsync("announcer_", { maxWaitMs: 8000 }),
              AudioManager.prefetchGameMusicAsync({ maxWaitMs: 6000 }),
              AudioManager.prefetchAmbienceAsync(ArenaAmbience.ambienceKeysForArena(levelId), {
                maxWaitMs: 6000,
              }),
              AudioManager.prefetchSfxKeysAsync(
                ["countdown_3", "countdown_2", "countdown_1", "countdown_go"],
                { maxWaitMs: 4000 },
              ),
            );
          });
        }
        if (!compileInParallel) warmSolidFloor?.();
        if (coldHigh && composer?.passes) {
          await Promise.all([
            compileColdScene(renderer, scene, camera, isStale, forPlay),
            warmComposer(renderer, composer, camera),
          ]);
          if (!isStale()) {
            prepareColdBindings(renderer);
            coldHighCompiled = true;
            coldCompleted = true;
          }
        } else await compileSceneAsync();
        // * After compile: the probe renders into a render target, so it reuses the
        // * programs just linked. Recaptured per warm-up so play entry sees its juice.
        if (!compileInParallel && !isStale()) didCapture = captureProbe();
      } finally {
        renderer.setRenderTarget(prevTarget);
        scratchRT?.dispose();
        if (!coldHigh || coldCompleted) sceneEnvironmentDispose?.releaseWarmup?.();
      }
      // On a cold menu the reflection capture and the first composer draw
      // can each block for over a second. Paint after restoring the target.
      // A Cup click during the break cancels the second draw below.
      if (backdropOnly && didCapture) await yieldForPaint();
      if (isStale()) return;
      // * WebGPU compiles the probe's own pipelines before it captures. A second
      // * capture after the arena compiles would rebuild materials on the first frame.
      // * Always recapture on error (when still current) so a blank uncompiled PMREM
      // * target is never left bound on scene.environment.
      if (compileInParallel) {
        try {
          await composer.compilePipelines([captureProbe]);
        } catch (probeErr) {
          console.warn("[CartRave] parallel probe pipeline compile failed:", probeErr);
        }
        if (isStale()) return;
        captureProbe();
      }
      if (audioWarmPromises.length) {
        try {
          await Promise.all(audioWarmPromises);
        } catch (err) {
          console.warn("[CartRave] play-entry audio warm failed:", err);
        }
      }
      if (isStale()) return;
      // * The composer still initializes its render targets and OutputPass on
      // * the first composer.render(). Play-entry used to be the only prime site;
      // * menu attract then paid multi-s longtasks on the first post-world-ready
      // * frame (Run-7 caps 45–51: LT start ≈ world-ready + 5ms). Always prime here.
      // * PERF-WARM-1: first composer.render can finalize freshly-linked programs on the
      // * driver — named so a round-start freeze attributes to compile vs first-render.
      /** @type {Array<{ obj: THREE.Object3D, visible: boolean, scale: THREE.Vector3, children: Array<{ obj: THREE.Object3D, frustumCulled: boolean }> }>} */
      const revealedWarmupAnchors = [];
      /** @type {Array<{ obj: THREE.Object3D, visible: boolean, scale: THREE.Vector3, ims: Array<{ im: THREE.InstancedMesh, count: number, visible: boolean }> }>} */
      const revealedCargoBays = [];
      /** @type {(() => void) | null} */
      let finishKoWarmup = null;
      /** @type {(() => void) | null} */
      let finishPulse = null;
      /** @type {(() => void) | null} */
      let finishSparks = null;
      /** @type {(() => void) | null} */
      let finishBay = null;
      /** @type {(() => void) | null} */
      let finishDrift = null;
      /** @type {(() => void) | null} */
      let finishContact = null;
      /** @type {(() => void) | null} */
      let finishSilhouettes = null;
      /** @type {(() => void) | null} */
      let finishSurface = null;
      let finishBlueLight = null;
      let finishRefreshments = null;
      let finishCheckout = null;
      /** @type {(() => void) | null} */
      let finishImpacts = null;
      /** @type {(() => void) | null} */
      let finishStreaks = null;
      let groceriesRevealed = false;
      /** @type {THREE.Object3D[]} */
      const warmMeshes = [];
      /** @type {THREE.Object3D[]} */
      const hiddenWarmupParts = [];
      const warmRoof = composer?.isWebGpuPipeline && getCurrentLevelId() === "rooftop";
      /** @type {Promise<void> | null} */
      let compiling = null;
      try {
        finishKoWarmup = import.meta.env.DEV && forPlay ? await prepareKoExperiment(scene) : null;
        if (isStale()) return;
        finishPulse = forPlay ? await prepareArenaPulse(scene, composer?.isWebGpuPipeline) : null;
        if (isStale()) return;
        finishSparks = forPlay && !finishKoWarmup ? prepareSparks(scene) : null;
        finishBay = forPlay && composer?.isWebGpuPipeline ? GroceryPool.prepareSpareBay(scene) : null;
        finishDrift = forPlay ? prepareDriftSparks(scene) : null;
        finishContact = forPlay ? await prepareContactFx(scene, composer?.isWebGpuPipeline, getCurrentLevelId() === "rooftop", {
          id: getCurrentLevelId(), hazards: levelHazards, radius: CONFIG.record.radius,
          axleHeight: CONFIG.cart.size.y / 2 + .05, visualOffset: CONFIG.cart.visualOffset,
        }) : null;
        if (isStale()) return;
        finishSilhouettes = forPlay && composer?.isWebGpuPipeline ? prepareCartSilhouettes(scene) : null;
        finishSurface = forPlay ? prepareSurfaceFx(scene, getCurrentLevelId()) : null;
        if (forPlay && deps.getAllCartsRef()?.length) {
          const mode = Netcode.detectGameMode();
          const rules = mode === "friends" ? Netcode.getRoomRuleset() : getActiveRulesetId(mode, myLevelId);
          if (rules === "blueLightSpecial") {
            finishBlueLight = prepareBlueLightVisuals(scene, CONFIG.modes.blueLightSpecial.radiusM);
            finishRefreshments = warmStaffRefreshmentsProps();
          } else if (rules === "checkoutRush") {
            const trial = getCupMatch() ? null : new URLSearchParams(window.location.search).get("rushTrial");
            finishCheckout = prepareCheckoutVisuals(scene, trial);
          }
        }
        finishImpacts = forPlay ? prepareCinematicImpacts(scene) : null;
        finishStreaks = forPlay && composer?.isWebGpuPipeline && getCurrentLevelId() === "rooftop"
          ? prepareReflectedStreaks(scene) : null;
        // On Ultra each seated frame can need its own main and mirror
        // pipeline. Include off-screen frames in the existing hidden render.
        const warmCartFrames = typeof composer?.waitForGpuIdle === "function"
          && Entities.shouldWarmCartFrames();
        if (forPlay) {
          GroceryPool.setPoolMeshesVisibleForWarmup(true);
          groceriesRevealed = true;
          prepareBasketFlecks(scene);
          // * PORT-03A: Living Cargo bays on each cart use cloned cargoMat with per-instance
          // * colors (`#define USE_INSTANCING_COLOR`) and start at `im.count = 0`, so Three.js
          // * skips them during warm.render.default. On the first live-play KO/score gain,
          // * compiling the 111 KB `Material_tripo_part_0` USE_INSTANCING_COLOR variant for
          // * both main + Reflector mirror passes stalled Chrome Trial 1 for 1,315 ms.
          // * Temporarily reveal them at scale 0 with count >= 1 so both passes warm up now.
          scene.traverse((obj) => {
            // Warm mounted cargo even when the loading camera faces another booth.
            const cargo = obj.userData.isThemedBasket || obj.userData.isCargoSupport || obj.parent?.name === "cargoBay";
            // A low fill level hides whole slot groups. Disabling frustum culling
            // alone still skips their materials until a pickup or spill.
            if (composer?.isWebGpuPipeline && obj.name === "themedBasket") {
              obj.traverse(part => {
                if (!part.visible) hiddenWarmupParts.push(part);
              });
            }
            // Underfloor light pools switch on only after carts land. Include
            // their main and mirror pipelines in the hidden loading draw.
            if (obj.name === "cartRaveUnderglow" && !obj.visible) hiddenWarmupParts.push(obj);
            // The first turn brings the marquee and tank steel into view together.
            const skyline = warmRoof && (obj.name === "night-shift-rooftop-cisterns" || obj.parent?.name === "night-shift-marquee");
            // The opening pan reaches the transparent floor arrows just after digit 3.
            const floorArrow = composer?.isWebGpuPipeline && obj.name === "storerooms-floor-arrow";
            // Both loading cameras face away from the stage. Three culls each
            // mesh independently, including the gear one group below the stage.
            const stage = composer?.isWebGpuPipeline && (obj.parent?.name === "classicMainStageGroup"
              || obj.parent?.parent?.name === "classicMainStageGroup");
            const orbit = composer?.isWebGpuPipeline && (obj.parent?.name === "classicSkyStation"
              || (obj.parent?.name === "classicSkyFar" && obj.type === "Sprite"));
            if (obj.frustumCulled && (floorArrow || skyline || stage || orbit || cargo || (warmCartFrames && obj.name === "CartFrame"))) {
              warmMeshes.push(obj);
            }
            // Empty receipt and cardboard pools need the same first draw as cargo.
            const slots = obj.userData?.warmupInstance ? [{ im: obj }] : obj.userData?.cargoImSlots;
            if (!Array.isArray(slots) || slots.length === 0) return;
            /** @type {Array<{ im: THREE.InstancedMesh, count: number, visible: boolean }>} */
            const savedIms = [];
            for (const slot of slots) {
              const im = slot?.im;
              if (!im) continue;
              savedIms.push({ im, count: im.count, visible: im.visible });
              if (im.count === 0) im.count = 1;
              im.visible = true;
            }
            if (savedIms.length === 0) return;
            revealedCargoBays.push({
              obj,
              visible: obj.visible,
              scale: obj.scale.clone(),
              ims: savedIms,
            });
            obj.scale.setScalar(0);
            obj.visible = true;
          });
          // * PORT-02B-SHADER: VFX program warmup groups are parked invisible at y=-500 so
          // * compileAsync compiles them for the main RT, but warm.render.default skipped
          // * them — leaving BOTH onFirstUse() and Reflector mirror-pass shader variants
          // * uncompiled until the first live-play KO/shatter (1.6–1.9s freeze). Temporarily
          // * reveal them at scale 0 with frustumCulled=false so main + mirror passes pre-warm
          // * every shader under the loading overlay with zero visible pixels.
          for (const groupName of [
            "shatterProgramWarmup",
            "cartProgramWarmup",
            "koHitmarkerProgramWarmup",
            "waterFxProgramWarmup",
            "ramStreakProgramWarmup",
            "replayProgramWarmup",
          ]) {
            const group = scene.getObjectByName(groupName);
            if (!group) continue;
            const savedChildren = [];
            group.traverse((child) => {
              if (child !== group) {
                savedChildren.push({ obj: child, frustumCulled: child.frustumCulled });
                child.frustumCulled = false;
              }
            });
            revealedWarmupAnchors.push({
              obj: group,
              visible: group.visible,
              scale: group.scale.clone(),
              children: savedChildren,
            });
            group.scale.setScalar(0);
            group.visible = true;
          }
        }
        for (const part of hiddenWarmupParts) part.visible = true;
        for (const mesh of warmMeshes) mesh.frustumCulled = false;
        const renderDefault = () => {
          if (forPlay) withDebrisWarmup(scene, camera, renderView);
          else renderView();
        };
        if (compileInParallel) {
          // Every view this warm-up draws, so their pipelines compile together.
          const draws = [renderDefault];
          if (!forPlay) {
            for (const pose of getMenuAttractWarmupPoses(CONFIG.record.radius, getCurrentLevelId())) {
              draws.push(() => renderFrom(pose, renderView));
            }
          } else if (opts.skipFlyover !== true) {
            const pose = CameraMod.getCinematicCountdownWarmupPose(deps.resolveCinematicCountdownOverrides());
            draws.push(() => renderFrom(pose, renderView));
          }
          // The draws run before this returns, so the props go away again below
          // before any frame can show them.
          if (warmSolidFloor) draws.push(warmSolidFloor);
          if (forPlay && !isComposerBypassActive() && composer?.upscales) draws.push(composer.warmUpscaler);
          compiling = composer.compilePipelines(draws);
        } else {
          mark(`warm.render.default${warmTag}`, renderDefault);
        }
      } finally {
        for (const part of hiddenWarmupParts) part.visible = false;
        finishSilhouettes?.();
        finishStreaks?.();
        finishPulse?.();
        finishSurface?.();
        finishBlueLight?.();
        finishRefreshments?.();
        finishCheckout?.();
        finishContact?.();
        finishSparks?.();
        finishDrift?.();
        finishBay?.();
        finishImpacts?.();
        finishKoWarmup?.();
        for (const mesh of warmMeshes) mesh.frustumCulled = true;
        for (const entry of revealedCargoBays) {
          entry.obj.visible = entry.visible;
          entry.obj.scale.copy(entry.scale);
          for (const ch of entry.ims) {
            ch.im.count = ch.count;
            ch.im.visible = ch.visible;
          }
        }
        for (const entry of revealedWarmupAnchors) {
          entry.obj.visible = entry.visible;
          entry.obj.scale.copy(entry.scale);
          for (const ch of entry.children) {
            ch.obj.frustumCulled = ch.frustumCulled;
          }
        }
        if (groceriesRevealed) GroceryPool.setPoolMeshesVisibleForWarmup(false);
      }
      if (compiling) {
        await compiling;
        if (isStale()) return;
        mark(`warm.render.default${warmTag}`, renderView);
      }
      if (isStale()) return;

      // * MENU-WARM-1: the default gameplay camera does not cover the menu's
      // * shot-list. Compile/render each attract framing while world-ready is
      // * still false, so newly visible arena programs cannot freeze the first
      // * menu frame. This deliberately makes cold menu load longer on weak
      // * drivers; the player gets a ready menu instead of a post-load hitch.
      if (!forPlay) {
        const savedPos = camera.position.clone();
        const savedQuat = camera.quaternion.clone();
        try {
          const poses = getMenuAttractWarmupPoses(CONFIG.record.radius, getCurrentLevelId());
          for (let i = 0; i < poses.length; i += 1) {
            const pose = poses[i];
            camera.position.set(pose.position.x, pose.position.y, pose.position.z);
            camera.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
            camera.updateMatrixWorld(true);
            mark(`warm.render.attract.${i}`, () => {
              if (isComposerBypassActive()) renderer.render(scene, camera);
              else composer.render();
            });
          }
        } finally {
          camera.position.copy(savedPos);
          camera.quaternion.copy(savedQuat);
          camera.updateMatrixWorld(true);
        }
      }

      // * The countdown fly-over (beginRoundFlyover) hard-cuts to a wide, high orbit the
      // * default-camera warm-up above never renders from — first use of that framing (new
      // * shader variants / draw calls only it exercises, e.g. previously off-screen arena
      // * geometry) was stalling the countdown itself, not just an ordinary slow frame.
      // * Prime it here too, hidden behind the loading overlay, then restore the camera
      // * exactly as it was — this must never leak into the visible frame.
      // * WARM-CLASSIC-JUICE-1: adopt warms the arena with skipFlyover so this pass
      // * runs once, after carts exist, instead of twice (empty floor + full floor).
      if (forPlay && opts.skipFlyover !== true) {
        const pose = CameraMod.getCinematicCountdownWarmupPose(deps.resolveCinematicCountdownOverrides());
        const savedPos = camera.position.clone();
        const savedQuat = camera.quaternion.clone();
        const seatWarmupPose = () => {
          camera.position.copy(pose.position);
          camera.lookAt(pose.lookAt);
          camera.updateMatrixWorld(true);
        };
        try {
          seatWarmupPose();
          // * PORT-02B-SHADER: keep the flyover compileAsync on the same RT color-space
          // * path as the composer (PROBE-WARM-RT-1). On WebGPU (`compileInParallel`),
          // * the flyover pose was already compiled above — skip redundant RT churn.
          if (!compileInParallel) {
            if (!isComposerBypassActive()) {
              const flyPrevTarget = renderer.getRenderTarget();
              const flyScratchRT = new THREE.WebGLRenderTarget(1, 1);
              try {
                renderer.setRenderTarget(flyScratchRT);
                await compileSceneAsync();
              } finally {
                renderer.setRenderTarget(flyPrevTarget);
                flyScratchRT.dispose();
              }
            } else {
              await compileSceneAsync();
            }
          }
          if (isStale()) return;
          seatWarmupPose();
          mark(`warm.render.flyover${warmTag}`, () => {
            if (isComposerBypassActive()) renderer.render(scene, camera);
            else composer.render();
          });
        } finally {
          camera.position.copy(savedPos);
          camera.quaternion.copy(savedQuat);
          camera.updateMatrixWorld(true);
        }
      }
      // * RAVE-PERF-02: WebGPU pipeline compilation executes asynchronously inside the
      // * browser GPU process after queue submission. Hold play-shader-end / carts-ready
      // * under the loading overlay until queued warmup pipelines finish so the fly-over,
      // * countdown, and opening driving frames have less queued work.
      if (typeof composer?.waitForGpuIdle === "function") {
        await composer.waitForGpuIdle();
      }
    } catch (err) {
      // * Warm-up is an optimization — never let it block play entry.
      console.warn("[CartRave] scene shader warm-up failed:", err);
    }
  }

  async function maskMenuPreviewSwap(runSwap, opts = {}) {
    const fade = opts.fade !== false;
    setMenuAttractRenderHold(true);
    try {
      // * Swap under the OPAQUE menu backdrop, not the 0.42 attract wash — the old
      // * canvas fade to 0 read as a whole-menu flash through the translucent wash.
      // * Lifting the reveal pushes .cr-root::before to opacity 1 (its 600ms
      // * transition) so geometry + compile run hidden behind the menu's own
      // * backdrop; the release re-reveals and the new arena crossfades in
      // * underneath the persistent menu. Canvas opacity is never touched.
      if (fade) setMenuAttractReveal(false);
      await runSwap();
      setMenuAttractRenderHold(false);
      await yieldForPaint();
      if (fade) setMenuAttractReveal(true);
    } finally {
      setMenuAttractRenderHold(false);
      if (fade) setMenuAttractReveal(true);
    }
  }

  async function commitLevelLoad(selected, opts) {
    const prev = commitLevelLoadChain;
    let release = () => {};
    commitLevelLoadChain = new Promise((resolve) => {
      release = resolve;
    });
    await prev;
    beginRapierExclusive();
    try {
      await commitLevelLoadBody(selected, opts);
    } finally {
      endRapierExclusive();
      release();
    }
  }

  async function commitLevelLoadBody(selected, opts) {
    // * ?perf=1 (DEV): per-phase swap breakdown. loadLevel is the mesh/collider build;
    // * rebuildForQualityChange re-applies the active tier after the legacy low/high split.
    const perfOn = import.meta.env.DEV && typeof location !== "undefined"
      && /(?:^|[?&])perf=1(?:&|$)/.test(location.search || "");
    const pnow = () => (typeof performance !== "undefined" ? performance.now() : 0);
    /** @type {Record<string, number>} */
    const perfPhase = {};
    let pMark = pnow();
    const lap = (name) => { if (perfOn) { const t = pnow(); perfPhase[name] = +(t - pMark).toFixed(1); pMark = t; } };

    if (typeof disposeLevel === "function") disposeLevel();
    // * Clear disposed level references immediately before async yields / loadLevel so
    // * attract loops cannot call a disposed levelUpdate and a failed loadLevel cannot
    // * double-dispose or leave stale Three.js / Rapier handles alive.
    disposeLevel = null;
    levelUpdate = null;
    updateCameraVisibility = null;
    recordMesh = null;
    recordCollider = null;
    recordColliderHandles = [];
    pitWallColliderHandle = null;
    boothColliderHandles = [];
    bollardColliderHandles = [];
    boothNeonMeshes = [];
    spindleLight = null;
    recordLabelMat = null;
    levelHazards = null;
    upgradeRecordReflector = null;
    setReflectorVisible = null;
    levelApplyQualityTier = null;
    levelTriggerLauncherPulse = null;
    warmupGen += 1;
    releaseArenaEnvironment(scene);
    lap("dispose");
    // * Let the menu UI / attract hold paint once after dispose so the main thread
    // * is not one continuous multi-hundred-ms block through loadLevel.
    await yieldForPaint();
    // * Grocery pool stays warm across level swaps — init() clears active spills only
    // * after the first load (no re-fetch of ~2.9 MB grocery GLBs per arena change).
    ({
      recordMesh,
      recordCollider,
      recordColliderHandles: ringHandles,
      pitWallColliderHandle,
      boothColliderHandles,
      bollardColliderHandles,
      boothNeonMeshes,
      spindleLight,
      pitInnerRadius,
      recordLabelMat,
      aiHazards: levelHazards,
      update: levelUpdate,
      updateCameraVisibility,
      dispose: disposeLevel,
      upgradeRecordReflector,
      setReflectorVisible,
      applyQualityTier: levelApplyQualityTier = null,
      triggerLauncherPulse: levelTriggerLauncherPulse = null,
    } = await loadLevel(selected, scene, world, CONFIG, {
      menuPreview: opts.menuPreview === true,
      reflectorTextureSize: opts.reflectorTextureSize,
      onProgress: opts.onProgress,
      renderer,
      getMusicFrame,
      getCarts: deps.getAllCartsRef,
      getCartName: slot => Netcode.getNetSlots()?.[slot]?.name,
      isHost: () => Netcode.getIsHost(),
      getHostClockOffsetMs: () => Netcode.getHostClockOffsetMs(),
      getBagGain: (x, z) => 1 - 0.75 * THREE.MathUtils.smoothstep(
        Math.hypot(x - camera.position.x, z - camera.position.z), 7, 49,
      ),
      onCactusImpact(index, intensity, cart) {
        if (!cart?.body) return;
        const position = cart.body.translation();
        const distance = Math.hypot(position.x - camera.position.x, position.z - camera.position.z);
        const gain = 1 - THREE.MathUtils.smoothstep(distance, 10, 42) * 0.82;
        AudioManager.playSfx("cactusBounce", `cactus${index}`, { volume: gain * (0.63 + intensity * 0.34) });
      },
    }));
    lap("loadLevel");

    // * Normalize: arena.js returns recordColliderHandles (compound ring); other levels return a single recordCollider.
    if (ringHandles) {
      recordColliderHandles = ringHandles;
    } else if (recordCollider) {
      recordColliderHandles = [recordCollider.handle];
    } else {
      recordColliderHandles = [];
    }
    // * Groceries are cosmetic and unneeded until the first hit — don't block the level
    // * swap on their ~3 MB of GLBs. Fetch stays parallel; cart bootstrap awaits
    // * waitForGroceryPool so Rapier body creates cannot overlap initCarts (joiner
    // * wasm-bindgen aliasing panic after a warm Vite cache).
    initBasketSpillPool(world);
    const activeBasketIds = [loadPlayerCustomization().basketId];
    const netSlots = Netcode.getNetSlots?.();
    if (Array.isArray(netSlots)) {
      for (const s of netSlots) {
        if (s?.basketId) activeBasketIds.push(s.basketId);
      }
    }
    groceryInitPromise = Promise.all([
      GroceryPool.init(scene, world).catch((err) => {
        console.warn("[GroceryPool] init failed:", err);
      }),
      prefetchBasketModels(activeBasketIds).catch((err) => {
        console.warn("[basketVisuals] prefetch failed:", err);
      }),
    ]).then(() => undefined);
    applyLoadedLevelSideEffects(selected);
    lap("sideEffects");
    // * Levels build for the legacy low/high split internally; re-apply the active
    // * tier so medium lands correctly (reflector off, budgets right) on first load.
    await rebuildForQualityChange();
    lap("qualityRebuild");
    if (perfOn) {
      const total = +Object.values(perfPhase).reduce((a, b) => a + b, 0).toFixed(1);
      // eslint-disable-next-line no-console
      console.log(`[perf] commitLevelLoad ${selected} menuPreview=${opts.menuPreview === true} total=${total}ms`, perfPhase);
    }
  }

  async function bootstrapWorldCore(levelIdOverride) {
    if (!sceneEnvironmentDispose) {
      const warmCart = getQualityTier() === "high";
      const bake = () => setupSceneEnvironment(renderer, scene, { warmCart });
      sceneEnvironmentDispose = warmCart ? await warmRoom(renderer, bake) : bake();
      await yieldForPaint();
    }
    await swapLoadedLevel(
      resolveLevelId(levelIdOverride ?? storageGet(LEVEL_STORAGE_KEY)),
    );
    // * Run-7 P0 (menu multi-s): world-ready un-gates menu attract. Caps 45–51 show
    // * 1.7–4.2s longtasks starting ~5ms after world-ready — first attract
    // * composer.render compiling arena + postFX programs. Warm *before* the
    // * bootstrap promise resolves so isWorldBootstrapped stays false and attract
    // * keeps the gradient. Marks: idle-shader-start/end (world-ready − start = cost).
    // * RAVE-PERF-02: When play entry already claimed cold load (isIdleWorldWarmSuppressed),
    // * menu attract is hidden behind the loading overlay and ensureSessionCartsReady is
    // * about to run the full play-shader warm-up once carts spawn — skip the throwaway
    // * menu-attract PMREM + 5-pose render pass while preserving progress-meter marks.
    if (isIdleWorldWarmSuppressed()) {
      markBootPhase("idle-shader-start", { skippedForPlay: true });
      markBootPhase("idle-shader-end", { skippedForPlay: true });
    } else {
      markBootPhase("idle-shader-start");
      await warmupActiveSceneShaders({ forPlay: false });
      markBootPhase("idle-shader-end");
      await yieldForPaint();
    }
  }

  async function whenArenaRotationSettled(maxWaitMs = 10000) {
    const deadlineMs = performance.now() + maxWaitMs;
    while (
      (arenaRotationInFlight || pendingArenaRotationLevelId != null) &&
      performance.now() < deadlineMs
    ) {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }

  async function drainPendingArenaRotation() {
    if (pendingArenaRotationLevelId == null) return;
    const target = resolveLevelId(pendingArenaRotationLevelId);
    const carts = deps.getAllCartsRef();
    if (deps.getMenuVisible() || !isWorldBootstrapped() || !world) {
      recordDiagEvent("arena", "rotation_deferred", {
        target,
        reason: deps.getMenuVisible() ? "menu" : "world",
        loaded: getCurrentLevelId(),
      });
      return;
    }
    if (!Array.isArray(carts) || carts.length === 0) {
      recordDiagEvent("arena", "rotation_deferred", { target, reason: "carts", loaded: getCurrentLevelId() });
      return;
    }
    if (arenaRotationInFlight) {
      recordDiagEvent("arena", "rotation_deferred", { target, reason: "in_flight", loaded: getCurrentLevelId() });
      return;
    }
    const next = target;
    pendingArenaRotationLevelId = null;
    if (next === getCurrentLevelId()) {
      recordDiagEvent("arena", "rotation_skipped", { target: next, reason: "already_loaded" });
      return;
    }
    await rotateLoadedArenaInPlace(next);
  }

  /**
   * Friends includes all multiplayer arenas. Public rooms use the Quickplay pool.
   */
  function pickNextQuickplayArenaId() {
    if (Netcode.detectGameMode() === "friends") return nextQuickplayArenaId(getCurrentLevelId(), MULTIPLAYER_LEVEL_IDS);
    return nextQuickplayArenaId(getCurrentLevelId());
  }

  async function rotateLoadedArenaInPlace(nextLevelIdRaw) {
    const nextLevelId = resolveLevelId(nextLevelIdRaw);
    if (arenaRotationInFlight) return;
    if (deps.getMenuVisible() || !isWorldBootstrapped() || !world) return;
    if (!Array.isArray(deps.getAllCartsRef()) || deps.getAllCartsRef().length === 0) return;
    if (nextLevelId === getCurrentLevelId()) return;
    arenaRotationInFlight = true;
    setLevelSwapping(true);
    recordDiagEvent("arena", "rotation_started", {
      target: nextLevelId,
      loaded: getCurrentLevelId(),
      isHost: Netcode.getIsHost(),
    });
    // * Old arena's beds fade out under the canvas crossfade; the new arena's start
    // * in the finally below (getCurrentLevelId() — correct even if the swap failed).
    ArenaAmbience.stopArenaAmbience();
    try {
      const label = (LEVEL_UNLOCKS[nextLevelId]?.label || nextLevelId).toUpperCase();
      deps.getHud()?.showChallengeToast?.(label, "◆ NEXT ARENA", { durationMs: 4500, priority: STAGE_PRIORITY.CRITICAL });
      /** @type {Promise<void>} */
      let swapPromise = Promise.resolve();
      const runSwap = () => {
        swapPromise = swapLoadedLevel(nextLevelId, { menuPreview: false });
      };
      // * Slower than the play-entry crossfade on purpose — the reveal is the transition.
      await crossfadeElement(canvas, runSwap, { fadeOutMs: 380, fadeInMs: 520 });
      await swapPromise;
      // * Player may have disconnected or returned to menu mid-swap — abort post-swap
      // * gameplay warmup/reset so we don't mutate the menu camera or an empty session.
      if (deps.getMenuVisible() || !Array.isArray(deps.getAllCartsRef()) || deps.getAllCartsRef().length === 0) {
        return;
      }
      // * Compile the rotated arena's programs before the host re-seats carts —
      // * otherwise the first post-rotation frame stalls on shader compiles mid-MP.
      await warmupActiveSceneShaders({ forPlay: true });
      if (deps.getMenuVisible() || !Array.isArray(deps.getAllCartsRef()) || deps.getAllCartsRef().length === 0) {
        return;
      }
      Entities.refreshCartSpawnPositions();
      // * Stop charge loops BEFORE rematchResetWorld nulls chargeUpSfxId (orphans Howler).
      deps.stopAllChargeSfx();
      if (Netcode.getIsHost()) {
        Entities.rematchResetWorld();
      } else {
        // * NET-1 S1: host_spawn often lands mid-swap (host is the fast machine). Bodies
        // * are rebuilt during swapLoadedLevel so that apply is wiped. Seat on the new
        // * ring first (broadcast no-ops for non-host), then re-apply last host poses.
        Entities.rematchResetWorld();
        Netcode.reapplyCachedCartsSnapshot();
      }
      recordDiagEvent("arena", "rotation_finished", { target: nextLevelId, loaded: getCurrentLevelId() });
    } catch (err) {
      console.error("[arena-rotation] in-place swap failed:", err);
      recordDiagEvent("arena", "rotation_failed", {
        target: nextLevelId,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLevelSwapping(false);
      arenaRotationInFlight = false;
      // * menuVisible guard: a disconnect mid-swap returns to the menu (which stops
      // * ambience + music) — don't signal play-ready or restart a bed/track under menu music.
      if (!deps.getMenuVisible()) {
        // * WARM-IGPU-1 Lever A: the rotation warm above held clientPlayReady (see
        // * isSessionPlayReady). Re-signal now that the compile is done so the server arms
        // * game_start immediately — otherwise a quiet lobby waits out the 12s ceiling.
        Netcode.signalPlayReadyNow();
        ArenaAmbience.startArenaAmbience(getCurrentLevelId());
        // * Music is per-arena — swap to the rotated arena's playlist. stopGameMusic
        // * first so the new playlist starts from its own track 0 (startLevelMusic →
        // * setGamePlaylist → playGameMusic, which no-ops if not stopped).
        AudioManager.stopGameMusic();
        deps.startLevelMusic(getCurrentLevelId());
        // * Drain any room level change that arrived while this rotation was in flight.
        if (pendingArenaRotationLevelId && pendingArenaRotationLevelId !== getCurrentLevelId()) {
          void drainPendingArenaRotation();
        }
      }
    }
  }


  return {
    rebuildForQualityChange,
    ensureRapierPhysics,
    consumeRaveJuiceJustBuilt,
    levelUsesRaveExtras,
    raveDressingWanted,
    tickRaveDressing,
    applyLoadedLevelSideEffects,
    ensureRaveAttractShell,
    initDeferredRaveVisuals,
    scheduleReflectorUpgrade,
    finalizeArenaShellForMenu,
    finalizeArenaForPlay,
    warmupActiveSceneShaders,
    maskMenuPreviewSwap,
    commitLevelLoad,
    bootstrapWorldCore,
    whenArenaRotationSettled,
    drainPendingArenaRotation,
    pickNextQuickplayArenaId,
    rotateLoadedArenaInPlace,
    waitForGroceryPool: () => groceryInitPromise ?? Promise.resolve(),
    // Shared state accessors for main() loop / bridge / sim deps
    get world() { return world; },
    get eventQueue() { return eventQueue; },
    get recordMesh() { return recordMesh; },
    get recordColliderHandles() { return recordColliderHandles; },
    get pitWallColliderHandle() { return pitWallColliderHandle; },
    get boothColliderHandles() { return boothColliderHandles; },
    get bollardColliderHandles() { return bollardColliderHandles; },
    get boothNeonMeshes() { return boothNeonMeshes; },
    get recordLabelMat() { return recordLabelMat; },
    get levelUpdate() { return levelUpdate; },
    get updateCameraVisibility() { return updateCameraVisibility; },
    get triggerLauncherPulse() { return levelTriggerLauncherPulse; },
    get sceneExtras() { return sceneExtras; },
    get pendingArenaRotationLevelId() { return pendingArenaRotationLevelId; },
    set pendingArenaRotationLevelId(v) { pendingArenaRotationLevelId = v; },
    get arenaRotationInFlight() { return arenaRotationInFlight; },
  };
}
