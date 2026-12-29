import { setStampCue } from "../ui/hudStamp.js";
import { setUnlockChime } from "../ui/rewardMotion.js";
// === BUNDLE-1 Lever B: the game half of main() ===
// * Extracted verbatim from src/main.js. STILL STATICALLY IMPORTED — this lever is a pure
// * code move (zero behaviour change, zero byte change); Lever C is what flips the call
// * site to `await import()`. Everything main() and this module share crosses the seam
// * through the single mutable `ctx.refs` object: a reassigned module-scope `let` does not
// * survive a chunk boundary, an object property mutation does.

import * as THREE from "three";
import * as AudioManager from "../audioManager.js";
import * as ArenaAmbience from "../ambience/arenaAmbience.js";
import * as CameraMod from "../camera.js";
import { getWaterDeathSurfaceY } from "../effects/waterDeathFx.js";
import { clearKoHitmarkers } from "../effects/koHitmarkerFx.js";
import * as Effects from "../effects.js";
import * as Entities from "../entities.js";
import * as GameState from "../stores/gameStore.js";
import * as HUD from "../hud.js";
import * as Input from "../input.js";
import * as Netcode from "../netcode.js";
import * as Simulation from "../simulation.js";
import * as SfxSynth from "../sfxSynth.js";
import { createGameContext } from "../gameContext.js";
import { createLevelOrchestration } from "./levelOrchestration.js";
import { registerGameTeardownHooks } from "./gameTeardownHooks.js";
import { initAudioSystem } from "../audioSetup.js";
import { initAnnouncerStings } from "../announcer/announcerStings.js";
import {
  announce,
  getAnnouncerDebugState,
  initAnnouncer,
  registerAnnouncerVoicePack,
  setAnnouncerPresenter,
  stopAnnouncer,
} from "../announcer/announcerManager.js";
import { ANNOUNCER_EVENTS } from "../announcer/announcerEvents.js";
import { expandAnnouncerVoiceKeys } from "../announcer/announcerVoiceKeys.js";
import {
  announcerDirectorNearMissScan,
  announcerDirectorOnFall,
  initAnnouncerDirector,
} from "../announcer/announcerDirector.js";
import { initAnnouncerDisplay } from "../ui/announcerDisplay.js";
import {
  clearActiveDirective,
  initDirectiveEngine,
  shiftDirectiveTimersBy,
} from "../directives/directiveEngine.js";
import { clearNpcCartCache, resetReconciliationState } from "../gameLoop.js";
import { settingsStore } from "../stores/settingsStore.js";
import { AUDIO_VOLUME_DEFAULT, AUDIO_VOLUME_MAX } from "../stores/audioStore.js";
import { CHALLENGE_POOL, challengeStore } from "../stores/challengeStore.js";
import { queueReward, roundUnlocks, setRoundPresenter } from "../ui/rewardNotices.js";
import { resetMatchStats, setMatchStatsLocalSlot } from "../scoring/matchStats.js";
import { creditLocalSpillCause } from "../scoring/spillCredit.js";
import { STAGE_PRIORITY } from "../ui/centerStage.js";
import {
  getIsMuted,
  getMusicVolume,
  getSfxVolume,
  getVoiceVolume,
  setAllAudioMuted,
  setMusicGainValue,
  setSfxSliderVolume,
  setVoiceSliderVolume,
} from "../ui/audioControls.js";
import { animateResultsDismiss, initResultsOverlay } from "../ui/resultsOverlay.js";
import { showRotatePromptIfNeeded } from "../ui/rotatePrompt.js";
import {
  dismissAllLoadingOverlays,
  whenModeEntryHidden,
} from "../ui/loadingScreen.js";
import { setGamepadUiActive } from "../ui/gamepadNav.js";
import { isRapierExclusive } from "../physics/rapierInstance.js";
import { applyPauseInputLifecycle } from "./pauseInputLifecycle.js";
import {
  cancelMenuPreviewTimers,
  finalizeArenaForPlayEntry,
  getCurrentLevelId,
  getLevelRebuildPromise,
  getMenuLevelPreviewPromise,
  getMenuPreviewNeedsFinalize,
  getPreviewNeedsFullRebuild,
  initLevelManager,
  isLevelSwapping,
  rebuildLevelIfNeeded,
} from "../levels/levelManager.js";
import {
  enterPlayMode,
  ensureSessionCartsReady,
  ensureWorldBootstrapped,
  initBootstrap,
  isSessionCartBootstrapInFlight,
  isSessionCartsReady,
  isWorldBootstrapInFlight,
  isWorldBootstrapped,
} from "../bootstrap.js";
import { animateCartBoostPulse, crossfadeElement } from "../animations.js";
import { isShatterAnimating, triggerCartShatter } from "../cartShatter.js";
// * BUNDLE-1 Lever E — these seven modules were static imports of `netcode.js` (eager),
// * which held the whole gameplay/render graph on the eager side of the gameBoot split.
// * They now arrive here and are merged into `sessionBridgeCtx.current` below.
import * as GroceryPool from "../effects/groceryPool.js";
import {
  getBasketSpillHistory,
  setThemedBasketVisible,
  spillViewPosition,
  triggerThemedBasketSpill,
} from "../effects/basketVisuals.js";
import { dispatchKOEvent } from "../scoring/koReactors.js";
import { armSpillBoost, grantLifeCargoForSlot, shiftCargoLatchBy, stripLifeCargo } from "../cargoLoad.js";
import { initBlueLight, getBlueLightView, getZoneWireState, applyZoneWireState, shiftBlueLightTimersBy } from "../modes/blueLightSpecial.js";
import { isStaffRefreshmentsActive, getStaffRefreshmentsPeels } from "../modes/staffRefreshmentsRound.js";
import { getActiveRulesetId } from "../modes/ruleset.js";
import { getCupMatch } from "../progression/shiftCups.js";
import { chapterOf } from "../progression/cupChapters.js";
import { showCupScene, raiseCurtain, lowerCurtain } from "./cupDirection.js";
import { initCheckoutRush, getCheckoutRush } from "../modes/checkoutRound.js";
import { clearCheckoutVisuals, resetCheckoutVisuals } from "../modes/checkoutVisuals.js";
import {
  applyRemoteDirective,
  clearDirectiveOnHostMigration,
  getActiveDirective,
  getDirectiveWireState,
} from "../directives/directiveEngine.js";
import { buildSessionBridgeContext, wireNetcodeRuntimeRefs } from "./gameSession.js";
import {
  buildCartMaterialCache,
  createCartOrchestration,
} from "./cartOrchestration.js";
import { displayColorHexForSlot } from "./cartIdentity.js";
import { createLoopDeps } from "./loopDeps.js";
import { createRoundLifecycle, resolveCinematicCountdownOverrides } from "./roundLifecycle.js";
import {
  applySlowMoToDt,
  createGameLoopState,
  resetGameLoopTiming,
  runGameLoop,
  runPhysicsStep,
  updateVisualsAndEffects,
  prepareLocalCartDisplayPose,
} from "../gameLoop.js";
import { cleanupSuddenDeathState, clearClutchSlowMoLatch, deferSuddenDeathWin, updateGameFlow } from "../gameFlow.js";
import { getRoundClockNowMs } from "../roundClock.js";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { sampleArenaReactive } from "../levels/arenaReactiveLights.js";
import { updateLevelLod } from "../utils/levelLod.js";
import { beginFrameBudget, frameBudgetAllow } from "../utils/frameBudget.js";
import {
  clearPodiumEndLatch,
  consumeHardStopDiag,
  onPodiumEndRejected,
} from "../utils/podiumEndLatch.js";
import { recordDiagEvent, registerDiagProbe } from "../utils/diagnostics.js";
import { applyDebugCameraPose, getDebugAnimTimeMs, isDebugCameraLocked } from "../utils/debugParams.js";
import { tickVisualHarnessFrame } from "../utils/visualHarness.js";
import { menuReturnHref } from "../utils/captureUpload.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import { getQualityTier } from "../utils/qualityMode.js";
import { LEVEL_STORAGE_KEY, resolveLevelId } from "../levels/index.js";
import { storageGet } from "../utils/storage.js";
import { CART_COLORS, CONFIG, MSG, PALETTE } from "../config.js";
import { isTouchDevice } from "../utils.js";

function parked(cart) {
  return cart.isSuddenDeathSpectator || Netcode.isRemoteSuddenDeathSpectator(cart.slotIndex);
}

function canWatch(cart) {
  return cart?.body && cart.mesh && !cart.isShattering && cart.respawnAtMs == null && !parked(cart);
}

export function recordColorIndex(time, segment, count) {
  return ((Math.floor(time / segment) % count) + count) % count;
}

export function canStartSoloPreroll(phase) {
  return phase !== "running" && phase !== "countdown";
}

// Eliminated carts stay shattered through overtime. Preserve the explosion,
// then watch a surviving driver. A fresh frame gets a fresh target every tick.
export function prepareSpectatorView(frame, round, localCart, carts, follow) {
  if (round.phase !== "running" || !round.isSuddenDeath || !localCart ||
      !parked(localCart) || isShatterAnimating(localCart, frame.now)) return false;
  frame.spectatorTarget = carts?.find(canWatch);
  frame.followSpectator = follow;
  return true;
}

/**
 * Boots every in-round system: audio/announcer/directives, HUD, results overlay, cart +
 * round + loop orchestration, the level manager and play-entry bootstrap, the netcode
 * game-start handlers, the session bridge, and the simulation loop.
 *
 * Called exactly once, from main(). Reads main()-owned handles off `ctx` and publishes
 * everything the menu half needs back onto `ctx.refs`.
 *
 * @param {Record<string, any>} ctx
 */
export function bootGameSystems(ctx) {
  const {
    refs,
    canvas,
    scene,
    camera,
    renderer,
    composer,
    bloomPass,
    arcadePass,
    fxaaPass,
    outputPass,
    audioListener,
    soundUrl,
    labelRenderer,
    input,
    fpsState,
    podiumAutoContinue,
    sessionBridgeCtx,
    sessionRefs,
    helloGate,
    gameSession,
    flushPendingSessionBootstrap,
    markFirstHelloReceived,
    initialNpcNames,
    prepareLevelMusic,
    startLevelMusic,
    updateTouchControlsVisibility,
    initMenu,
    commitMenuHiddenForGame,
    handleQualityTierChange,
    handleAutoQualityStepDown,
  } = ctx;

  // === BUNDLE-1 LEVER D — THE FOUR EAGER EDGES THAT MOVED IN ===
  // * All four used to run in main() ahead of initMenu(). Each one was a static import edge
  // * that kept a heavy module in the INITIAL download set no matter how much construction
  // * Lever C deferred: effects.js, cartShatter.js, simulation.js + entities.js + hud.js
  // * (via registerModules), and levelOrchestration.js (which alone pulls Simulation /
  // * Effects / Entities / CameraMod / ArenaAmbience / cartShatter / koHitmarkerFx /
  // * waterDeathFx / sceneExtras / contactShadows).
  // ! ORDER IS LOAD-BEARING: initEffects builds the FX pools that levelOrchestration's arena
  // ! build and quality-tier apply read, so it must stay first.
  const { ramBoostStreaks } = Effects.initEffects(scene, {
    ramBoost: CONFIG.cart.ramBoost,
    cartColors: CART_COLORS,
  });
  refs.spawnTrashBurstRef = Effects.spawnTrashBurst;
  refs.triggerCartShatterRef = triggerCartShatter;

  const gameCtx = createGameContext().registerModules({
    Netcode,
    GameState,
    Simulation,
    Entities,
    Input,
    HUD,
  });

  // * MAIN-1 Lever C: LevelManagerDeps + level-load helpers live in levelOrchestration.
  // * Published on `refs` because the menu half (menu attract's animation tick, the
  // * quality handlers, the arena-rotation drain, the net diag probe) still reads it —
  // * every one of those reads is `refs.level?.…`, since they can run before this boot.
  const level = createLevelOrchestration({
    scene,
    camera,
    renderer,
    composer,
    bloomPass,
    arcadePass,
    fxaaPass,
    outputPass,
    canvas,
    getBloomEnabled: () => refs.bloomEnabled,
    getFxPassEnabled: () => refs.fxPassEnabled,
    getMenuVisible: () => refs.menuVisible,
    getAllCartsRef: () => refs.allCartsRef,
    getHud: () => refs.hud,
    resolveCinematicCountdownOverrides,
    prepareLevelMusic,
    startLevelMusic,
    stopAllChargeSfx: () => refs.cart?.stopAllChargeSfx(),
    // * ART-FILTER-1: level load clears any in-flight impact pulse so its captured base
    // * cannot restore the previous arena's CRT over the freshly gated uniforms.
    getImpactPulse: () => refs.cart?.getImpactPulse(),
  });
  refs.level = level;

  // * BUNDLE-1 Lever D Edge 1 — hand the menu half real implementations for the ten hooks
  // * it has been calling as no-ops. Registered HERE, at the top of the boot, so nothing
  // * constructed below can run a teardown against a half-registered table.
  // ! Both ends of every hook are enumerated in the Lever D commit body. A hook registered
  // ! but never called (or vice versa) fails SILENTLY — gameplay HUD / announcer audio /
  // ! directives / ambience left running over the title screen. No gate catches it.
  registerGameTeardownHooks({
    hideGameplayElements: () => HUD.hideGameplayElements(),
    hideAudioWidget: () => HUD.hideAudioWidget(),
    showAudioWidget: () => HUD.showAudioWidget(),
    isEscOverlayVisible: () => HUD.isEscOverlayVisible(),
    showEscOverlay: () => HUD.showEscOverlay(),
    hideEscOverlay: () => HUD.hideEscOverlay(),
    clearActiveDirective: () => clearActiveDirective(),
    clearKoHitmarkers: () => clearKoHitmarkers(),
    stopAnnouncer: () => stopAnnouncer(),
    startArenaAmbience: (levelId) => ArenaAmbience.startArenaAmbience(levelId),
    stopArenaAmbience: () => ArenaAmbience.stopArenaAmbience(),
    // * BUNDLE-1 Lever E, third edge — F8 diag probes, read-only.
    getAnnouncerDebugState: () => getAnnouncerDebugState(),
    // * MODE-01: same scratch view the ring/HUD read, for the ?diag zone probe.
    getActiveZone: () => getBlueLightView(),
    getActiveDirective: () => getActiveDirective(),
  });

  const {
    ensureRapierPhysics,
    consumeRaveJuiceJustBuilt,
    raveDressingWanted,
    tickRaveDressing,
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
  } = level;

  // === MOVED MODULE STATE ===
  // * These were module-scope `let`s in main.js. Every one of them is read AND written
  // * only by code that lives in this module, so they are plain locals here; the ones the
  // * menu half also touches live on `refs` instead.

  /** @type {ReturnType<typeof runGameLoop> | null} */
  let gameLoopDriver = null;
  let isNewPersonalBest = false;
  /** @type {((msg: any) => void) | null} */
  let onGameStartHandler = null;
  /**
   * Monotonic generation for the deferred solo countdown. Each solo game-start bumps it and
   * captures the value; a pending whenModeEntryHidden defer only fires if its captured gen is
   * still current — so a (rare) double game-start or a quit→restart-solo race can't let a
   * stale waiter re-kick a newer game's countdown clock. (Council review follow-up.)
   */
  let soloCountdownDeferGen = 0;
  /**
   * CAM-OPEN-1 — how long the solo opening fly-over holds the arena before the 3-2-1.
   * Not part of the countdown: `CONFIG.round.countdownMs` / `COUNTDOWN_MS` is shared with
   * the server's game_start arming timer and must not absorb this.
   */
  const SOLO_FLYOVER_PREROLL_MS = 2000;
  /** @type {(() => void) | null} */
  let onHostMigratedHandler = null;
  /** @type {(() => void) | null} */
  let onCountdownCancelledRef = null;
  /**
   * Non-host game_start is waiting on arena swap + carts-ready before applying
   * countdown. Used so a room abort (host_round lobby) while we still show lobby
   * can invalidate the waiter (Cap-59 hold — local phase never left lobby).
   */
  let nonHostCountdownApplyPending = false;
  /** Target round start timestamp while nonHostCountdownApplyPending is true (for host migration). */
  let pendingNonHostStartsAtLocalMs = 0;
  /** Non-null when the solo 2s pre-roll expired while ESC pause overlay was open. */
  let soloPrerollPausedDeferGen = null;
  /**
   * CAM-PT-MP-1: host-MP fly-over hold is armed (game_start received, pre-roll
   * timeout live, phase still lobby). Mirror of nonHostCountdownApplyPending so a
   * server countdownCancel landing during the hold — when there is no countdown
   * phase to clean up — still routes into onCountdownCancelled.
   */
  let hostMpHoldPending = false;
  let customizationChangeListenerWired = false;
  /**
   * In-memory match results for the session (resets on full page reload).
   * @type {{ endedAtMs: number, winnerSlotIndex: number | "draw", scores: Record<number, number>, mode?: "solo" | "quickplay" | "testdrive" | "friends" }[]}
   */
  let matchHistory = [];
  /** Sudden Death tension bed edge-latch — see the onFrame watcher. */
  let sdTensionLatched = false;
  let nameLabelUpdatePending = null;
  /** @type {(() => { forward: number; turn: number }) | null} */
  let getAxisRef = null;
  /** @type {(cart: any, nowMs: number) => void | null} */
  let triggerRamBoostRef = null;
  /** @type {((intensity: number, isBoosting?: boolean) => void) | null} */
  let triggerLocalRamShakeRef = null;
  /** @type {((intensity: number, isBoosting?: boolean) => void) | null} */
  let triggerLocalHitTakenRef = null;

  // * MAIN-1 Lever E: cart/juice API — assigned before roundLifecycle (arrows close over this).
  /** @type {ReturnType<typeof createCartOrchestration> | null} */
  let cart = null;
  /** @type {() => any} Late-bound from createCartOrchestration (input/HUD wire before cart factory). */
  let localCartForConnId = () => null;
  /** @type {(slotIndex: number) => void} */
  let teleportCartToSpawn = (_slotIndex) => {};
  /** @type {(slots: unknown) => void} */
  let updateCartMaterialsFromSlots = (_slots) => {};
  /** @type {(slots: unknown) => void} */
  let updateHudColorsFromSlots = (_slots) => {};
  /** @type {(ctx: { renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera }) => void} */
  let setSlotsWarmupCtx = (_ctx) => {};

  const cameraCartPosition = new THREE.Vector3();

  const fxTimer = new THREE.Timer();

  const cartLinvelScratch = new THREE.Vector3();
  const cartAngvelScratch = new THREE.Vector3();
  const netTargetPosScratch = new THREE.Vector3();
  // * Booth neon mats keep authored per-booth hues; pulse reuses this Set so each
  // * shared material is intensity-updated once per frame (not once per tube mesh).
  const boothNeonMatsSeen = new Set();

  const audioSystem = initAudioSystem(audioListener, {
    getSfxVolume,
    getIsMuted,
  });
  if (!refs.leaderHum) refs.leaderHum = audioSystem.leaderHum;
  // * Procedural stings (kill confirm, victory/defeat, sudden death, timer ticks,
  // * challenge complete) share the listener and SFX volume controls.
  SfxSynth.initSfxSynth(audioListener, { getSfxVolume, getIsMuted });

  // * "The Store PA" announcer — voice/sting playback core, then the presentation-only
  // * game-state observer that decides what to announce and when.
  initAnnouncerStings(audioListener, { getVoiceVolume, getIsMuted });
  initAnnouncer({
    getSfxVolume,
    getVoiceVolume,
    getIsMuted,
    playSfx: (key) => AudioManager.playSfx(key),
    stopSfx: (key, id) => AudioManager.stopSfx(key, id),
    fadeOutSfx: (key, id, ms) => AudioManager.fadeOutSfx(key, id, ms),
    getSfxDurationMs: (key) => AudioManager.getSfxDurationMs(key),
    isVoiceEnabled: () => settingsStore.getState().announcerVoiceEnabled !== false,
    isCalloutsEnabled: () => settingsStore.getState().announcerCalloutsEnabled !== false,
    // * Mix: music dips under big PA moments so stings/voice cut through cleanly.
    onAnnouncementPlays: (def, voiceMs) => {
      // * Voiced events duck for the REAL clip length. Sting fallbacks keep the
      // * sting-era estimates; focus (directive) sting ducks stay capped so music
      // * doesn't sag through the whole 4s on-screen hold over a short sting.
      const duckMs = voiceMs ?? (def.focus ? Math.min(def.durationMs, 1400) : def.durationMs);
      if (def.cls === "critical") {
        AudioManager.duckMusic(0.3, duckMs + 500);
      } else if (def.cls === "high" || def.cls === "sequence") {
        AudioManager.duckMusic(0.55, duckMs + 200);
      }
    },
  });
  initCheckoutRush({
    isHost: Netcode.getIsHost,
    getSession: Netcode.detectGameMode,
    getLevel: getCurrentLevelId,
    setBotTarget: Simulation.setAiDeliveryTarget,
    clearVisuals: () => {
      if (GameState.getRoundState().phase === "lobby" && refs.allCartsRef?.length) resetCheckoutVisuals();
      else clearCheckoutVisuals();
    },
  });
  registerDiagProbe("checkoutRush", () => {
    const rush = getCheckoutRush();
    if (!rush) return null;
    return {
      time: rush.time,
      checkout: { ...rush.checkout },
      chaser: rush.chaser,
      pursued: rush.pursued,
      slots: rush.slots.map(({ load, message, until }) => ({ load, message, until })),
      bags: rush.bags.map(({ x, z, owner, former, ready, leaderDrop }) => ({ x, z, owner, former, ready, leaderDrop })),
    };
  });
  const isObjectiveRound = () => getCheckoutRush() !== null || getBlueLightView() !== null || !!getCupMatch()?.boss;
  initAnnouncerDirector({
    announce,
    getNetSlots: () => Netcode.getNetSlots(),
    getLocalSlotIndex: () => Netcode.strictSlotIndexForConn(Netcode.getYouConnId()),
    isZoneScoringActive: isObjectiveRound,
    getRemainingRoundMs: () => {
      const rs = GameState.getRoundState();
      if (rs.phase !== "running" || rs.isSuddenDeath || !rs.startedAtMs) return null;
      const durationMs = CONFIG.round?.durationMs ?? ROUND_DURATION_MS;
      // * startedAtMs is host-stamped after countdown — use host clock offset (NET-CLK-1).
      const adjusted = getRoundClockNowMs() - Netcode.getHostClockOffsetMs();
      return durationMs - (adjusted - rs.startedAtMs);
    },
  });
  // * Visual callout banner + aria-live region for announcer subtitles.
  setAnnouncerPresenter(initAnnouncerDisplay());

  // * The Living Store — the Store PA as game-master. Host schedules short directive
  // * windows (Flash Sale, Double Bag, Express Lane, Spill Bonus), broadcasts them
  // * one-shot over the DataChannel, and every peer applies/restores the same CONFIG
  // * overrides locally. Ticked per frame from frameVisuals.
  initDirectiveEngine({
    isZoneScoringActive: isObjectiveRound,
    getIsHost: () => Netcode.getIsHost(),
    sendP2PEvent: (payload) => Netcode.sendP2PEvent(payload),
    announce,
    addScore: GameState.addScore,
    sendHostRound: () => Netcode.sendHostRound(),
    getAllCarts: () => refs.allCartsRef,
    getLastHitBy: () => GameState.getLastHitBy(),
    // * Host-local presentation; non-hosts get the same path via MSG.spillBonus.
    onSpillBonusAward: (award) => cart.presentSpillBonusAward(award),
  });

  // * MODE-01 Blue Light Special — the host scores a movable floor zone in Solo and Friends.
  // * Geometry comes from the active level's config + hazard descriptor, so a candidate that
  // * would sit in a void, on a podium keep-out or past the deck edge is rejected at pick time.
  initBlueLight({
    getIsHost: () => Netcode.getIsHost(),
    addScores: (entries) => {
      const ended = GameState.addScores(entries);
      // Unlike a knockout, zone awards bypass gameFlow. Publish each batch once.
      // The sudden-death callback already sends the final podium.
      if (!ended && Netcode.getIsHost() && Netcode.detectGameMode() === "friends") {
        Netcode.sendHostRound();
      }
    },
    grantCargo: (entries) => {
      for (const [slotIndex, points] of entries) {
        grantLifeCargoForSlot(refs.allCartsRef, slotIndex, points);
      }
    },
    getAllCarts: () => refs.allCartsRef,
    getRulesetId: () => Netcode.detectGameMode() === "friends"
      ? Netcode.getRoomRuleset() : getActiveRulesetId(Netcode.detectGameMode()),
    getZoneSeed: Netcode.getRoomZoneSeed,
    getSoloRoute: () => Netcode.detectGameMode() === "solo" && !getCupMatch()
      ? new URLSearchParams(location.search).get("zoneTrial") : null,
    getMatchVariant: () => isStaffRefreshmentsActive(Netcode.detectGameMode()) ? "staffRefreshments" : null,
    getPatrol: () => Netcode.detectGameMode() === "solo" ? getCupMatch()?.patrol ?? null : null,
    getArenaZoneParams: () => ({
      spawnRingRadius: CONFIG.cart.spawnRingRadius,
      spawnAngleOffset: CONFIG.cart.spawnAngleOffset ?? 0,
      innerRadius: CONFIG.record.centerHole?.enabled === false ? 0 : CONFIG.record.innerRadius,
      deckRadius: CONFIG.record.radius,
      hazards: Simulation.getLevelHazards(),
    }),
    onInvalidLayout: () => {
      window.CartRave?.showToast?.("This arena can't host Blue Light Special. Classic rules are on.", 6000);
    },
    getFloorY: Simulation.sampleZoneFloorY,
  });
  // * NPCs contest the zone: the host bot AI reads the same scratch view the ring and HUD do.
  Simulation.setAiZoneObjective(() => getBlueLightView());
  Simulation.setAiPeelHazards(() => getStaffRefreshmentsPeels());


  // * Register all SFX via Howler (pooled, spatial-ready). Opus is the single
  // * shipped format — universal browser support, no Safari fallback needed.
  for (const kind of ["receipt", "best", "ready", "chapter"]) {
    AudioManager.registerSfx("stamp-" + kind, soundUrl("stamp-" + kind + ".opus"), { pool: 1 });
  }
  setStampCue(kind => AudioManager.playSfx("stamp-" + kind));
  AudioManager.registerSfx("unlock", soundUrl("unlock.opus"), { pool: 1 });
  setUnlockChime(() => AudioManager.playSfx("unlock"));
  AudioManager.registerSfx("cartCrash", [soundUrl("cart-crash.opus")], { pool: 4 });
  AudioManager.registerSfx("cartCrash2", [soundUrl("cart-crash-2.opus")], { pool: 4 });
  AudioManager.registerSfx("cartCrash3", [soundUrl("cart-crash-3.opus")], { pool: 4 });
  // A near miss can play the rise. Only a contact can start the second clip.
  AudioManager.registerSfx("powerSurge", soundUrl("power-surge.opus"), {
    pool: 3, sprite: { rise: [0, 380], hit: [450, 1050] },
  });
  AudioManager.registerSfx("canyonFall", soundUrl("canyon-fall.opus"), {
    pool: 1, sprite: { wind: [0, 2695] },
  });
  AudioManager.registerSfx("podiumReceipt", soundUrl("podium-receipt.opus"), {
    pool: 2, sprite: { reveal: [0, 2920], print: [3080, 1660] },
  });
  AudioManager.registerSfx("victoryHop", soundUrl("victory-hop.opus"), { pool: 1 });
  AudioManager.registerFinishMusic(
    soundUrl("final-ten.opus"), soundUrl("close-finish.opus"), soundUrl("sudden-break.opus"),
  );
  AudioManager.registerSfx("death", soundUrl("gameplay/scrapHeap.opus"), { pool: 2 });
  AudioManager.registerSfx("boost", [soundUrl("Boost.opus")], { pool: 3 });
  AudioManager.registerSfx("hop", [soundUrl("Hop.opus")], { pool: 3 });
  AudioManager.registerSfx("floor", [soundUrl("Floor.opus")], { pool: 3 });
  // Actual cart jumps have their own pair. Other effects still use Hop and Floor.
  AudioManager.registerSfx("cartRoll", soundUrl("gameplay/cartRoll.opus"), { loop: true, pool: 1 });
  // The second 1.4 s take swaps the stereo channels. Both peak 267 ms after the trigger.
  AudioManager.registerSfx("flyby", soundUrl("gameplay/flyby.opus"), {
    pool: 1, sprite: { leftToRight: [329, 1071], rightToLeft: [1729, 1071] },
  });
  for (const key of [
    "cartHop", "cartLand", "grocerySpill", "bananaSlip",
    "edgeSave", "groceries", "quickStop", "respawn",
    "botPursuit", "gateToll", "leadChime", "fullBasket",
    "wetWheels", "zoneMove", "beltReverse", "bananaReturn", "cameraBreak",
    "bananaLaunch", "armorRepair", "zoneEntry",
    "garyGloat", "garyCharge", "earlCharge", "airBrake", "crateShipment",
    "basketLight", "basketHeavy", "basketSteal", "bank1", "bank2", "bank3",
  ]) AudioManager.registerSfx(key, soundUrl("gameplay/" + key + ".opus"));
  // * ZAN-BOLLARD-PT-1: dedicated edge-clang sample (Wyatt-supplied metal impact,
  // * 56254__qk__metal_04.wav → clang.opus). The floor thud was inaudible in the mix
  // * and the hop thump was a stopgap — the bollard/gnomon/booth clang now has its
  // * own metallic voice.
  AudioManager.registerSfx("clang", [soundUrl("clang.opus")], { pool: 3 });
  AudioManager.registerSfx("ventWhoosh", [soundUrl("vent-whoosh.opus")], { pool: 4 });
  AudioManager.registerSfx("cactusBounce", soundUrl("cactus-bounce.opus"), {
    pool: 3,
    sprite: { cactus0: [0, 680], cactus1: [680, 680], cactus2: [1360, 680] },
  });
  AudioManager.registerSfx("chargeUp", [soundUrl("Charge_up.opus")], { pool: 2, loop: true });
  AudioManager.registerSfx("countdown_3", [soundUrl("countdown_3.opus")], { pool: 1 });
  AudioManager.registerSfx("countdown_2", [soundUrl("countdown_2.opus")], { pool: 1 });
  AudioManager.registerSfx("countdown_1", [soundUrl("countdown_1.opus")], { pool: 1 });
  AudioManager.registerSfx("countdown_go", [soundUrl("countdown_go.opus")], { pool: 1 });
  // * Run-6: recorded hit-impact kill confirm (Wyatt-supplied). Rides the Howler bus —
  // * the synth sting applied the SFX slider twice (listener gain × recipe vol) and
  // * vanished at low sliders; file SFX apply it once.
  AudioManager.registerSfx("killConfirm", [soundUrl("kill-confirm.opus")], { pool: 2 });
  // Separate the KO from the six-second mixes. A ram has no score cue.
  for (const key of ["replay-a", "replay-b", "replay-c", "replay-ko"]) {
    AudioManager.registerSfx(key, soundUrl(key + ".opus"), { pool: 1 });
  }
  // * Optional drop-in: a recorded Sundial splash replaces the synth splash when
  // * public/sounds/water-splash.opus exists. Registered only after a served-file
  // * check — Howler has no clean "missing asset" fallback, and dev's SPA fallback
  // * answers 200 text/html for missing paths (hence the content-type guard).
  void fetch(soundUrl("water-splash.opus"), { method: "HEAD" })
    .then((r) => {
      if (r.ok && (r.headers.get("content-type") ?? "").includes("audio")) {
        AudioManager.registerSfx("waterSplash", [soundUrl("water-splash.opus")], { pool: 3 });
      }
    })
    .catch(() => {});
  // * Arena ambience beds (crowd/hum/ocean/SD tension) — registered lazily
  // * (preload:false): the loops only fetch at play entry, never during boot.
  ArenaAmbience.initArenaAmbience(soundUrl);

  // * "The Store PA" recorded voice pack (en) — Tier 1. Each key maps to
  // * public/sounds/announcer/en/<key>.opus; the announcer manager picks a random
  // * registered variant per event and falls back to stings for unrecorded events.
  // * Recording/drop-in pipeline: docs/reference/announcer-recording-script.md.
  const announcerVoiceKeysEn = expandAnnouncerVoiceKeys(ANNOUNCER_EVENTS);
  for (const key of announcerVoiceKeysEn) {
    AudioManager.registerSfx(`announcer_${key}`, [soundUrl(`announcer/en/${key}.opus`)], {
      pool: 1,
      // * 61 voice takes — skip boot fetch/decode (~1.7 MB network + large PCM) until
      // * idle warm or first play (see prefetchSfxByPrefix + playSfx load-on-demand).
      preload: false,
    });
  }
  registerAnnouncerVoicePack({ locale: "en", availableKeys: announcerVoiceKeysEn });

  refs.hud = HUD.init({
    getIsMuted,
    setIsMuted: (val) => { setAllAudioMuted(val); },
    getMusicGain: getMusicVolume,
    setMusicGain: setMusicGainValue,
    getSfxVolume,
    setSfxVolume: setSfxSliderVolume,
    getVoiceVolume,
    setVoiceVolume: setVoiceSliderVolume,
    getAudioVolumeMax: () => AUDIO_VOLUME_MAX,
    getAudioVolumeDefault: () => AUDIO_VOLUME_DEFAULT,
    getBloomEnabled: () => refs.bloomEnabled,
    setBloomEnabled: (val) => {
      refs.bloomEnabled = val;
      settingsStore.getState().setBloomEnabled(val);
    },
    getFxPassEnabled: () => refs.fxPassEnabled,
    setFxPassEnabled: (val) => {
      refs.fxPassEnabled = val;
      settingsStore.getState().setFxPassEnabled(val);
    },
    getBloomPass: () => bloomPass,
    getFxPass: () => refs.fxPass,
    getLabelRenderer: () => labelRenderer,
    getMenuVisible: () => refs.menuVisible,
    getPartySocket: () => Netcode.getPartySocket(),
    getReadyToggleMsgType: () => MSG.readyToggle,
    detectGameMode: () => Netcode.detectGameMode(),
    getCART_COLORS: () => CART_COLORS,
    getDefaultRoundMs: () => CONFIG.round.durationMs,
    getHostStallMs: () => Netcode.getHostStallMs(),
    getCountdownMs: () => CONFIG.round.countdownMs,
    // The camera blends out of the countdown without a separate GO zoom.
    onGoMoment: () => SfxSynth.playGoWhoosh(),
    getLevelId: () => getCurrentLevelId(),
    getIsTouchDevice: isTouchDevice,
    // * Late-bind: createCartOrchestration assigns localCartForConnId after HUD.init, so
    // * pass a wrapper (the idiom the input handlers already use) not the stub's value.
    getLocalCart: () => localCartForConnId(),
    getBoostChargeCfg: () => CONFIG.cart.ramBoost.boostCharge,
    onEscOverlayChange: (open) => {
      applyPauseInputLifecycle({
        open,
        mode: Netcode.detectGameMode(),
        localCart: localCartForConnId(),
        setUiActive: setGamepadUiActive,
        stopChargeSfxForCart,
        stopAllChargeSfx,
      });
      if (open) {
        Input.setTouchControlsVisible(false);
      } else {
        updateTouchControlsVisibility();
      }
      // * Solo/testdrive: real pause (freeze sim + round clock). Online modes leave
      // * authority running — host can't pause everyone from one client's ESC.
      handleSoloPauseOverlay(open);
      if (
        !open
        && soloPrerollPausedDeferGen != null
        && soloPrerollPausedDeferGen === soloCountdownDeferGen
      ) {
        soloPrerollPausedDeferGen = null;
        if (!refs.menuVisible && GameState.getRoundState().phase === "lobby") {
          HUD.clearReadyHold();
          startCountdown(getRoundClockNowMs() + CONFIG.round.countdownMs);
        }
      }
    },
    onQuitToMenu: () => gameSession.returnToMenu({ reason: "esc" }),
    // * CHECKOUT LINE "LEAVE ROOM" rides the same teardown as the pause menu's
    // * MAIN MENU — socket close + ?room= clear live there (no second path).
    onLeaveRoom: () => gameSession.returnToMenu({ reason: "lobby-leave" }),
    // * FRIENDS-JOIN-1: only a player who TYPED a code can be told to check it. The
    // * room's creator waiting alone is the same observable state and must not see it.
    joinedViaTypedCode: () => refs.joinedViaTypedCode,
    // * Pause-menu RESTART ROUND (solo/test-drive only): replay this round.
    // * Do not call onHostPlayAgainClick — that is rematch and advances RD.
    onRestart: () => onHostRestartRoundClick(),
    onQualityTierChange: (tier) => handleQualityTierChange(tier),
    isWebGpuActive: () => renderer.isWebGPURenderer === true,
    getQualityTier,
  });
  const resultsUi = initResultsOverlay({
    onMainMenuClick: () => {
      podiumAutoContinue.clear();
      gameSession.returnToMenu({ reason: "results" });
    },
  });

  // * MAIN-1 Lever E: cart spawn/teardown, labels, boost/hop/ram, NPC, juice/FX.
  function rewireSessionNetcodeRefs() {
    wireNetcodeRuntimeRefs({
      input,
      setRefs: (refs) => Netcode.setRefs(refs),
      getAllCartsRef: () => refs.allCartsRef,
      resetSimTimingRef: sessionRefs.resetSimTimingRef,
      triggerRamBoost: (...args) => cart.triggerRamBoost(...args),
      triggerHop: (...args) => cart.triggerHop(...args),
      triggerCartShatter,
      doRespawn: Entities.doRespawn,
      assignLocalAxisRef: (axis) => { getAxisRef = axis; },
      assignLocalRamBoostRef: (fn) => { triggerRamBoostRef = fn; },
    });
  }

  cart = createCartOrchestration({
    scene,
    camera,
    getFxPass: () => refs.fxPass,
    getHud: () => refs.hud,
    ramBoostStreaks,
    getWorld: () => level.world,
    getAllCartsRef: () => refs.allCartsRef,
    setAllCartsRef: (v) => { refs.allCartsRef = v; },
    getPendingMidRoundJoinRespawnConnId: () => refs.pendingMidRoundJoinRespawnConnId,
    setPendingMidRoundJoinRespawnConnId: (v) => { refs.pendingMidRoundJoinRespawnConnId = v; },
    helloGate,
    sessionRefs,
    gameCtx,
    rewireSessionNetcodeRefs,
    drainPendingArenaRotation: () => drainPendingArenaRotation(),
    getSpawnTrashBurstRef: () => refs.spawnTrashBurstRef,
  });
  const {
    triggerLocalRamShake,
    triggerLocalHitTaken,
    squashCartsOnImpact,
    onLocalKoConfirm,
    onLocalKillConfirm,
    onLocalDoomed,
    onArenaKoFlash,
    triggerSpillNetcode,
    presentSpillBonusAward,
    stopChargeSfxForCart,
    stopAllChargeSfx,
    scheduleRespawn,
    scheduleStuckRespawn,
    updateNameLabels,
    positionNameLabels,
    bootstrapSessionCarts,
    destroySessionCarts,
    getAiAxis,
    triggerRamBoost,
    onBoostRelease,
    onBoostCancel,
    attemptLocalHop,
    triggerHop,
    onHopLand,
    maybeTriggerNpcOpportunisticRamBoost,
    maybeTriggerNpcOpportunisticHop,
    localCartForConnId: localCartForConnIdBound,
    teleportCartToSpawn: teleportCartToSpawnBound,
    updateCartMaterialsFromSlots: updateCartMaterialsFromSlotsBound,
    updateHudColorsFromSlots: updateHudColorsFromSlotsBound,
    setSlotsWarmupCtx: setSlotsWarmupCtxBound,
  } = cart;
  localCartForConnId = localCartForConnIdBound;
  teleportCartToSpawn = teleportCartToSpawnBound;
  updateCartMaterialsFromSlots = updateCartMaterialsFromSlotsBound;
  updateHudColorsFromSlots = updateHudColorsFromSlotsBound;
  setSlotsWarmupCtx = setSlotsWarmupCtxBound;
  setSlotsWarmupCtx({ renderer, scene, camera });
  triggerLocalRamShakeRef = triggerLocalRamShake;
  triggerLocalHitTakenRef = triggerLocalHitTaken;
  // * Published for the menu half: main()'s input handlers and levelOrchestration reach
  // * hop / boost / charge-sfx through this handle (they closed over `cart` before Lever B).
  refs.cart = cart;

  // * MAIN-1 Lever F: host-tab pump + loop phase deps (attachPhaseDeps later).
  const loop = createLoopDeps({
    getGameLoopDriver: () => gameLoopDriver,
  });
  refs.forceBasketSpill = (slotIndex) => loop.forceBasketSpill(slotIndex);
  refs.getBasketSpillHistory = getBasketSpillHistory;

  // * MAIN-1 Lever D: countdown → running → podium → rematch lives in roundLifecycle.
  const round = createRoundLifecycle({
    finishCupRound,
    camera,
    getReplayWorld: () => level.world,
    scene,
    gameCtx,
    teleportCartToSpawn,
    getAllCartsRef: () => refs.allCartsRef,
    getResultsUi: () => resultsUi,
    getMatchHistory: () => matchHistory,
    getIsNewPersonalBest: () => isNewPersonalBest,
    setIsNewPersonalBest: (v) => { isNewPersonalBest = v; },
    localCartForConnId,
    refreshHiddenHostLifecycle: () => loop.refreshHiddenHostLifecycle(),
    updateTouchControlsVisibility: () => updateTouchControlsVisibility(),
    stopAllChargeSfx,
    stopChargeSfxForCart,
    getArenaRotationInFlight: () => level.arenaRotationInFlight,
    pickNextQuickplayArenaId: () => pickNextQuickplayArenaId(),
    rotateLoadedArenaInPlace: (id) => rotateLoadedArenaInPlace(id),
    setPendingMidRoundJoinRespawnConnId: (v) => { refs.pendingMidRoundJoinRespawnConnId = v; },
  });
  const {
    beginRoundFlyover,
    recordPodiumStats,
    getWinnerWorldPos,
    beginPodiumPresentation,
    clearPodiumPresentation,
    updateResultsOverlay,
    startRunningAt,
    clearRoundCountdownTimeout,
    startCountdown,
    resumeCountdownAsNewHost,
    ensureSuddenDeathStateAsNewHost,
    cancelLastCartStandingFinish,
    endRound,
    clearAutoContinuePodiumTimeout,
    handleSoloPauseOverlay,
    onHostRestartRoundClick,
    onHostPlayAgainClick,
    clearPodiumRoundTimeout,
    resetResultsOverlayKey,
    resetPodiumSessionState,
    snapshotChallengesAtRoundStart,
    getSoloPauseStartedAtMs,
    setAutoContinuePodiumKey,
    restoreSuddenDeathOnPodiumReject,
    removePodiumSkipListeners: removePodiumSkipFromRound,
    wirePodiumAutoContinueClear,
  } = round;
  refs.removePodiumSkipListeners = removePodiumSkipFromRound;
  wirePodiumAutoContinueClear(podiumAutoContinue);


  // * Challenge-complete feedback — toast + sparkle the moment a challenge crosses
  // * its goal. Detects rising isComplete edges across daily + weekly lists.
  const collectCompletedChallengeIds = (state) => {
    const ids = new Set();
    for (const ch of [...(state.dailyChallenges || []), ...(state.weeklyChallenges || [])]) {
      if (ch?.isComplete) ids.add(ch.id);
    }
    return ids;
  };
  setRoundPresenter(({ kind, names, title, label, durationMs }) => {
    if (refs.menuVisible) return false;
    const phase = GameState.getRoundState().phase;
    if (phase !== "running" && phase !== "podium") return false;
    if (kind === "unlock") names.forEach(name => roundUnlocks.add(name));
    // The receipt owns end-of-round grants. Boss rounds go straight to the Cup.
    if (phase === "podium") return !getCupMatch()?.boss;
    refs.hud?.showChallengeToast?.(title, label, {
      durationMs, priority: STAGE_PRIORITY.CRITICAL, reward: kind,
    });
    return true;
  });

  let prevCompletedChallengeIds = collectCompletedChallengeIds(challengeStore.getState());
  challengeStore.subscribe((state) => {
    const completed = collectCompletedChallengeIds(state);
    for (const id of completed) {
      if (!prevCompletedChallengeIds.has(id)) {
        const meta = CHALLENGE_POOL.find((c) => c.id === id);
        const title = meta?.title ?? "CHALLENGE";
        queueReward(title, "challenge");
        SfxSynth.playChallengeComplete();
        // * The Store PA shouts it out too (callout + future voice line; no sting —
        // * the sparkle above is the completion audio).
        announce("challenge_complete", { title });
      }
    }
    prevCompletedChallengeIds = completed;
  });

  initLevelManager({
    getMenuVisible: () => refs.menuVisible,
    getAllCartsRef: () => refs.allCartsRef,
    isWorldBootstrapped,
    getWorld: () => level.world,
    ensureWorldBootstrapped,
    performLevelLoad: (selected, opts) => commitLevelLoad(selected, opts),
    onPreviewSwapComplete: (levelId) => {
      const wantsExtras = levelId !== "backrooms" && levelId !== "testArena";
      Effects.setRaveExtrasVisible(wantsExtras);
      // * Pair the re-show with the tier pass, same as the two other call sites — a bare
      // * setRaveExtrasVisible(true) re-shows everything the tier (and ?ablate=) had cut.
      if (wantsExtras) Effects.applyRaveExtrasQuality(getQualityKnobs());
    },
    finalizeArenaForPlay,
    finalizeArenaShellForMenu,
    crossfadeElement,
    getCanvas: () => canvas,
    maskMenuPreviewSwap,
    warmupAfterLevelSwap: (opts) => warmupActiveSceneShaders(opts),
  });

  initBootstrap({
    detectGameMode: () => Netcode.detectGameMode(),
    getMenuVisible: () => refs.menuVisible,
    commitMenuHiddenForGame,
    stopMenuMusicForPlay: () => AudioManager.stopMenuMusic(),
    getLoadedLevelId: getCurrentLevelId,
    getSelectedLevelId: () => resolveLevelId(storageGet(LEVEL_STORAGE_KEY)),
    cancelMenuPreviewTimers,
    getMenuLevelPreviewPromise,
    getLevelRebuildPromise,
    getMenuPreviewNeedsFinalize,
    getPreviewNeedsFullRebuild,
    getRoomLevelId: () => Netcode.getAuthoritativeRoomLevelId?.() ?? null,
    rebuildLevelIfNeeded: (levelId, onProgress, opts) => rebuildLevelIfNeeded(levelId, onProgress, opts),
    finalizeArenaForPlay: finalizeArenaForPlayEntry,
    consumeRaveJuiceJustBuilt,
    warmupBeforeRoundStart: (opts) =>
      warmupActiveSceneShaders({
        forPlay: true,
        // * Juice-first-build overrides blanket warm: short budget assumed programs
        // * already live (false the first time lasers/billboard exist).
        warm: opts?.warm === true && opts?.juiceFresh !== true,
        juiceFresh: opts?.juiceFresh === true,
      }),
    ensureRapierPhysics: () => ensureRapierPhysics(),
    bootstrapWorldCore: (levelIdOverride) => bootstrapWorldCore(levelIdOverride),
    getHelloGate: () => /** @type {any} */ (helloGate),
    getAllCartsRef: () => refs.allCartsRef,
    bootstrapSessionCarts,
    waitForGroceryPool: () => level.waitForGroceryPool(),
  });

  // --- Quickplay arena rotation gens (round lifecycle; rotation impl is in levelOrchestration) ---
  /** Invalidation token for deferred non-host countdown application (see onGameStartHandler). */
  let nonHostCountdownApplyGen = 0;
  /** Cap-200: invalidation token for deferred host-MP countdown (continuous-mode seat arm). */
  let hostMpCountdownDeferGen = 0;


  // * Bridges the server-driven game-start signal into main()'s nested functions.
  // * Round start/countdown handlers live here; initNetcode invokes them via callbacks.
  onGameStartHandler = (msg) => {
    window.dispatchEvent(new CustomEvent("cartrave:round-started"));
    if (refs.menuVisible) enterPlayMode({ skipBootstrap: true });
    showRotatePromptIfNeeded();
    if (Netcode.detectGameMode() === "testdrive") {
      if (Netcode.getIsHost()) {
        startRunningAt(getRoundClockNowMs());
      } else {
        GameState.syncRoundPhase("running");
        GameState.setRoundStartedAtMs(getRoundClockNowMs());
        GameState.setRoundScores({ 0: 0, 1: 0, 2: 0, 3: 0 });
        GameState.setRoundWinnerSlotIndex(null);
        CameraMod.endCinematicCountdown(camera);
      }
      return;
    }
    const serverStartsAtMs = Number(msg?.startsAtMs);
    const partyServerNowMs = Number(msg?.serverNowMs);
    // * startsAtMs is Party/Worker time (NET-CLK-1). Prefer same-message delta so the
    // * countdown does not wait for 3 EWMA samples; fall back to Party offset EWMA.
    // * Host P2P offset is for snapshot interp / host-stamped startedAtMs only.
    let startsAtLocalMs;
    if (Number.isFinite(serverStartsAtMs) && Number.isFinite(partyServerNowMs)) {
      startsAtLocalMs = getRoundClockNowMs() + (serverStartsAtMs - partyServerNowMs);
    } else if (Number.isFinite(serverStartsAtMs)) {
      startsAtLocalMs = serverStartsAtMs + Netcode.getPartyClockOffsetMs();
    } else {
      startsAtLocalMs = getRoundClockNowMs() + CONFIG.round.countdownMs;
    }
    if (Netcode.getIsHost()) {
      if (Netcode.detectGameMode() === "solo") {
        // * Solo is offline and host-timed: the game-start fires the moment carts are
        // * ready, which is still *inside* the mode-entry loading overlay (720ms floor +
        // * fade left to run). Starting the countdown here ticks ~1s of the 3s clock and
        // * the fly-over reveal behind the loading screen. Hold until the overlay is gone
        // * so loading truly ends before the round starts. MP stays server-timed (below).
        soloCountdownDeferGen += 1;
        const deferGen = soloCountdownDeferGen;
        // Hold the opening pose during the fade. Start the shot only after
        // the loading screen clears, on the same clock as the countdown.
        beginRoundFlyover(null);
        void whenModeEntryHidden().then(() => {
          // * Superseded by a newer solo entry (double game-start, or quit→restart before
          // * this waiter flushed) — the newer defer owns the countdown.
          if (deferGen !== soloCountdownDeferGen) return;
          // * A failed bootstrap can bounce to the menu while this defer is pending —
          // * never start a countdown behind the menu.
          if (refs.menuVisible) return;
          if (!canStartSoloPreroll(GameState.getRoundState().phase)) return;
          // * CAM-OPEN-1: hold the arena on screen for SOLO_FLYOVER_PREROLL_MS before the
          // * 3-2-1, so the opening orbit is a look at the place rather than a swing-past
          // * behind digits. Carts go to spawn first — a solo RESTART re-enters here with
          // * them scattered, and the fly-over should show the round's tableau.
          // * Gravity settles the carts before startCountdown places them again.
          // * The opening keeps the first landing on screen across that reset.
          // * SOLO ONLY — MP has its own pre-roll (CAM-PT-MP-1) driven by the server's
          // * absolute anchor (startsAtMs = FLYOVER_PREROLL_MS + COUNTDOWN_MS), shared by
          // * every client. Delaying one client's countdown locally would still be the
          // * reverted host-countdown gate (c8df8fd); shifting the shared anchor is not.
          if (Array.isArray(refs.allCartsRef)) {
            for (let i = 0; i < refs.allCartsRef.length; i += 1) teleportCartToSpawn(i);
          }
          beginRoundFlyover(getRoundClockNowMs() + SOLO_FLYOVER_PREROLL_MS + CONFIG.round.countdownMs);
          // Keep the ready hold for openings without a title card.
          HUD.showReadyHold();
          setTimeout(() => {
            // * Same three guards: the pre-roll widens the window in which a quit, a
            // * restart or a bootstrap bounce can land. onCountdownCancelledRef and
            // * resetRoundState both bump soloCountdownDeferGen, so either kills this.
            if (deferGen !== soloCountdownDeferGen) return;
            if (refs.menuVisible) return;
            if (!canStartSoloPreroll(GameState.getRoundState().phase)) return;
            if (HUD.isEscOverlayVisible()) {
              // * Player opened ESC during the 2s pre-roll: defer countdown until unpause
              // * instead of starting the round behind the pause overlay.
              soloPrerollPausedDeferGen = deferGen;
              return;
            }
            // * Drop pulse class before digits; startCountdown path rebuilds the banner.
            HUD.clearReadyHold();
            startCountdown(getRoundClockNowMs() + CONFIG.round.countdownMs);
          }, SOLO_FLYOVER_PREROLL_MS);
        });
      } else {
        // * Cap-200 / Cap-59 sibling: continuous-mode arms game_start at seat while
        // * play-entry load is still up. Keep absolute startsAtLocalMs; defer apply
        // * until overlay + carts/shader warm so 3-2-1 is visible (or GO if past).
        hostMpCountdownDeferGen += 1;
        if (hostMpHoldPending) {
          hostMpHoldPending = false;
          HUD.clearReadyHold();
        }
        const deferGen = hostMpCountdownDeferGen;
        const starts = startsAtLocalMs;
        void (async () => {
          try {
            await whenModeEntryHidden();
            if (deferGen !== hostMpCountdownDeferGen) return;
            await ensureSessionCartsReady();
          } catch (err) {
            console.warn("[CartClash] host MP countdown gate failed:", err);
            // * Hard bootstrap failure — do not enter countdown/running with no carts.
            return;
          }
          if (deferGen !== hostMpCountdownDeferGen) return;
          if (refs.menuVisible) return; // quit during wait
          const phase = GameState.getRoundState().phase;
          if (phase === "running" || phase === "countdown") return;
          const now = getRoundClockNowMs();
          if (now >= starts) {
            // * Cap-200: past-start — startRunningAt(starts) anchors host clock at absolute
            // * starts (peer of non-host GameState.syncRoundPhase("running")+setRoundStartedAtMs).
            // * Do not call startCountdown(starts) here.
            startRunningAt(starts);
            HUD.triggerGoBeat({ resetGate: true });
          } else if (starts - now > CONFIG.round.countdownMs) {
            // * CAM-PT-MP-1: the server anchored starts at FLYOVER_PREROLL_MS + COUNTDOWN_MS,
            // * so everything before T−countdownMs is opening-orbit time. Hold the arena here
            // * exactly like solo, then hand off to the digits at T−countdownMs. The anchor is
            // * absolute and identical on every client, so this shifts nobody's GO relative to
            // * their peers — it is NOT the reverted per-client host gate (c8df8fd). A client
            // * whose load gates settle late simply lands in the `else` with a shorter (or no)
            // * hold; the countdown still starts at the same wall-clock instant.
            // * As in Solo, display the first landing through the countdown placement.
            if (Array.isArray(refs.allCartsRef)) {
              for (let i = 0; i < refs.allCartsRef.length; i += 1) teleportCartToSpawn(i);
            }
            beginRoundFlyover(starts);
            HUD.showReadyHold();
            // * Phase stays lobby through the hold, so a server countdownCancel has no
            // * countdown to clean up — netcode routes on this flag instead.
            hostMpHoldPending = true;
            setTimeout(() => {
              // * Same guards as the outer gate: the pre-roll widens the window a quit,
              // * cancel or bootstrap bounce can land in. onCountdownCancelledRef and
              // * resetRoundState both bump hostMpCountdownDeferGen, so either kills this.
              if (deferGen !== hostMpCountdownDeferGen) return;
              hostMpHoldPending = false;
              HUD.clearReadyHold();
              if (refs.menuVisible) return;
              const holdPhase = GameState.getRoundState().phase;
              if (holdPhase === "running" || holdPhase === "countdown") return;
              startCountdown(starts);
            }, starts - CONFIG.round.countdownMs - now);
          } else {
            startCountdown(starts);
          }
        })();
      }
    } else if (GameState.getRoundState().phase !== "running") {
      // * Menu re-entry at a rematch can land game_start while the room's arena rotation
      // * is still pending/in flight locally (the drain no-ops behind the menu, then runs
      // * at play-entry). Applying the countdown immediately froze it mid-digits behind
      // * the swap's synchronous work and burst-replayed 1/GO seconds late (07-17 run 2
      // * "countdown was notably wonky"). Defer until the swap settles.
      // *
      // * Cap-59: also wait for ensureSessionCartsReady (carts + play-shader warm).
      // * Joiner game_start during play-entry applied countdown mid-compile → ~60s
      // * longframe on Intel/Firefox and ate the 3-2-1. If the server start time has
      // * already passed, drop straight into running — host_round(running) reconciles.
      nonHostCountdownApplyGen += 1;
      const applyGen = nonHostCountdownApplyGen;
      nonHostCountdownApplyPending = true;
      pendingNonHostStartsAtLocalMs = startsAtLocalMs;
      void (async () => {
        try {
          await whenArenaRotationSettled();
          if (applyGen !== nonHostCountdownApplyGen) return;
          await ensureSessionCartsReady();
        } catch (err) {
          console.warn("[CartRave] non-host countdown gate failed:", err);
          // * Hard bootstrap failure — do not enter countdown/running with no carts.
          nonHostCountdownApplyPending = false;
          return;
        }
        if (applyGen !== nonHostCountdownApplyGen) return;
        if (GameState.getRoundState().phase === "running") {
          nonHostCountdownApplyPending = false;
          return;
        }
        // * CAM-PT-MP-1: stamps happen at CALL time, so the pre-roll path below stamps the
        // * countdown anchor at T−countdownMs rather than at hold-arm — HUD digit pacing
        // * (hud.js countdownMs/3) reads the same window the host and server agreed on.
        const stampRoundEntry = () => {
          resetMatchStats();
          snapshotChallengesAtRoundStart();
          setMatchStatsLocalSlot(Netcode.strictSlotIndexForConn(Netcode.getYouConnId()));
          // * Stores the countdown anchor in the host clock domain used by HUD adjustedNow().
          GameState.setRoundCountdownStartedAtMs(getRoundClockNowMs() - Netcode.getHostClockOffsetMs());
          GameState.setRoundScores({ 0: 0, 1: 0, 2: 0, 3: 0 });
          GameState.setRoundWinnerSlotIndex(null);
        };
        const enterCountdownPhase = () => {
          // * host_round may already have stamped countdown clocks while we held phase;
          // * still enter countdown now that the scene can take it.
          if (GameState.getRoundState().phase !== "countdown") {
            GameState.syncRoundPhase("countdown");
          }
          GameState.setRoundStartedAtMs(0);
        };
        const now = getRoundClockNowMs();
        if (now >= startsAtLocalMs) {
          // * Cancel while we waited left phase lobby and bumped applyGen — if gen still
          // * matches we're the live arm.
          nonHostCountdownApplyPending = false;
          stampRoundEntry();
          GameState.syncRoundPhase("running");
          GameState.setRoundStartedAtMs(startsAtLocalMs);
          CameraMod.endCinematicCountdown(camera);
          // * Server start time already passed (high-latency apply / arena-rotation
          // * defer): the HUD's countdown→running flip never happens, so without this
          // * the player gains control with no GO! flash, VO, or FOV punch.
          HUD.triggerGoBeat({ resetGate: true });
        } else if (startsAtLocalMs - now > CONFIG.round.countdownMs) {
          // * CAM-PT-MP-1: opening-orbit pre-roll (server anchored starts at
          // * FLYOVER_PREROLL_MS + COUNTDOWN_MS). Show the arena + GET READY here, hand
          // * off to the digits at T−countdownMs — the same absolute instant on every
          // * client, so this is not a per-client countdown delay (c8df8fd).
          // * nonHostCountdownApplyPending STAYS true across the hold: it is what routes a
          // * mid-hold room abort (host_round lobby→lobby, or countdownCancel) into
          // * onCountdownCancelled while our local phase is still lobby.
          beginRoundFlyover(startsAtLocalMs);
          HUD.showReadyHold();
          setTimeout(() => {
            if (applyGen !== nonHostCountdownApplyGen) return;
            nonHostCountdownApplyPending = false;
            HUD.clearReadyHold();
            if (GameState.getRoundState().phase === "running") return;
            stampRoundEntry();
            enterCountdownPhase();
          }, startsAtLocalMs - CONFIG.round.countdownMs - now);
        } else {
          nonHostCountdownApplyPending = false;
          stampRoundEntry();
          enterCountdownPhase();
          beginRoundFlyover(startsAtLocalMs);
        }
      })();
    }
  };

  // --- Carts, labels, gameplay helpers ---
  sessionRefs.respawnLocalMidRoundJoinRef.current = () => {
    const localConnId = Netcode.getYouConnId();
    if (!localConnId || refs.pendingMidRoundJoinRespawnConnId !== localConnId) return;
    if (GameState.getRoundState().phase !== "running") return;
    // * Mid-round joins take over NPC in place. DO NOT call doRespawn().
    refs.pendingMidRoundJoinRespawnConnId = null;
  };



  if (!customizationChangeListenerWired) {
    customizationChangeListenerWired = true;
    window.addEventListener("cartrave:customization-changed", () => {
      const slots = Netcode.getNetSlots();
      Netcode.syncLocalSlotLookHex();
      Netcode.syncCartLookToServer();
      updateCartMaterialsFromSlots(slots);
      updateHudColorsFromSlots(slots);
      sessionRefs.updateNameLabelsRef.current?.();
    });
  }

  sessionBridgeCtx.current = buildSessionBridgeContext({
    palette: PALETTE,
    initialNpcNames,
    detectGameMode: () => Netcode.detectGameMode(),
    getLevelId: () => getCurrentLevelId(),
    markFirstHelloReceived,
    getOnGameStartHandler: () => onGameStartHandler,
    getOnHostMigratedHandler: () => onHostMigratedHandler,
    onHostDemoted: () => {
      clearRoundCountdownTimeout();
      hostMpCountdownDeferGen += 1;
      hostMpHoldPending = false;
      hostHiddenAtMs = null;
      HUD.clearReadyHold();
    },
    onCountdownCancelled: () => { onCountdownCancelledRef?.(); },
    endCinematicCountdown: () => { CameraMod.endCinematicCountdown(camera); },
    // * Cap-59: netcode holds host_round countdown phase until carts/shaders ready.
    // * WARM-IGPU-1 Lever A: an in-flight arena rotation ALSO means "not play ready". Its
    // * warm pass (`warm.render.default.play-full`, rotateLoadedArenaInPlace below) runs a
    // * full-budget compile with no loading overlay; carts already exist and no cart
    // * bootstrap is pending, so isSessionCartsReady() alone reported ready and the server
    // * could arm game_start while that compile was still running — the 07-21 forensics'
    // * countdown overlap. Withholding clientPlayReady moves the cost BEFORE the countdown
    // * arms; it never delays a countdown already armed (that was the reverted `c8df8fd`).
    // * Server-side PLAY_READY_TIMEOUT_MS (12s) remains the backstop, and the rotation's
    // * finally re-signals immediately so we never actually wait on it.
    isSessionPlayReady: () => isSessionCartsReady() && !level.arenaRotationInFlight,
    hasPendingNonHostCountdownApply: () => nonHostCountdownApplyPending,
    // * CAM-PT-MP-1: host-side peer of the above — true only during the opening-orbit hold.
    hasPendingHostMpHold: () => hostMpHoldPending,
    getMenuVisible: () => refs.menuVisible,
    invokeHideMenu: () => {
      void enterPlayMode({
        commitMenuHidden: true,
        skipBootstrap: isWorldBootstrapped(),
      });
    },
    updateCartMaterialsFromSlots,
    updateHudColorsFromSlots,
    updateNameLabelsRef: sessionRefs.updateNameLabelsRef,
    getNameLabelUpdatePending: () => nameLabelUpdatePending,
    setNameLabelUpdatePending: (val) => { nameLabelUpdatePending = val; },
    respawnLocalMidRoundJoinRef: sessionRefs.respawnLocalMidRoundJoinRef,
    getPlayCollisionRef: () => (intensity, opts) => AudioManager.playCartCrash(intensity, opts),
    getSfx: () => ({ playFloorImpact: (i = 0.5) => AudioManager.playSfx("floor", undefined, { volume: 0.45 + Math.min(Math.max(i, 0), 1) * 0.55 }), playEdgeImpact: (i = 0.5) => AudioManager.playSfx("clang", undefined, { volume: 0.45 + Math.min(Math.max(i, 0), 1) * 0.55 }) }),
    getSpawnTrashBurstRef: () => refs.spawnTrashBurstRef,
    getTriggerLocalRamShake: () => triggerLocalRamShakeRef,
    getTriggerLocalHitTaken: () => triggerLocalHitTakenRef,
    onRemoteNpcChargeStart: (remoteCart) => cart.startNpcChargeSfx(remoteCart),
    onRemoteBoostStart: (cart, options = {}) => {
      if (cart && cart === localCartForConnId()) {
        onBoostRelease(cart);
        return;
      }
      AudioManager.playSfx("boost", undefined, { volume: 0.45 });
      if (cart?.mesh) animateCartBoostPulse(cart.mesh);
      if (cart) {
        const charged = Boolean(options.charged);
        cart.nitroStreakCharged = charged;
        // * The host carries release mode in snapshots; remotes do not infer it from slot kind.
        cart.boostChargeMultiplier = charged ? 1 : 0;
      }
    },
    onCartImpactSquash: squashCartsOnImpact,
    // * MP-FX-1: netcode applyCartState remote hop-land → same onHopLand as host sim.
    onHopLand,
    // * Non-host own-death teardown (netcode processHostFallEvent) — same helper the
    // * host-side scheduleRespawn uses, so the chargeUp loop can't outlive the cart.
    stopChargeSfxForCart: (c) => cart.stopChargeSfxForCart(c),
    getTriggerCartShatterRef: () => refs.triggerCartShatterRef,
    getScene: () => scene,
    getSceneRef: () => scene,
    getHud: () => refs.hud,
    onLocalKoConfirm,
    onLocalSpillCredit: creditLocalSpillCause,
    onLocalKillConfirm,
    onLocalDoomed,
    onArenaKoFlash,
    onAnnouncerFall: announcerDirectorOnFall,
    onSpillBonusPresentation: presentSpillBonusAward,
    colorHexForSlot: displayColorHexForSlot,
    getPendingColorKey: () => refs.pendingColorKey,
    getPendingColorChipEl: () => refs.pendingColorChipEl,
    setPendingColorKey: (val) => { refs.pendingColorKey = val; },
    setPendingColorChipEl: (val) => { refs.pendingColorChipEl = val; },
    getLocalColorPicked: () => refs._localColorPicked,
    setLocalColorPicked: (val) => { refs._localColorPicked = val; },
    recordPodiumStats,
    onReturnToLobby: () => {
      clearPodiumPresentation();
      // * Mid-round exits can reach lobby without passing endRound/onEnterPodium; stop
      // * charge loops before rematchResetWorld nulls chargeUpSfxId (orphaning the sound).
      stopAllChargeSfx();
      clearPodiumEndLatch();
      Netcode.resetClientPredictionState();
      Entities.rematchResetWorld();
      GameState.setRoundEndReason(null);
      cleanupSuddenDeathState(refs.allCartsRef || []);
    },
    onEnterPodium: () => {
      // * Non-host clients end the round via this phase watcher, not endRound() —
      // * stop a held charge loop here too or it plays through the podium.
      stopAllChargeSfx();
      HUD.clearFeed();
      beginPodiumPresentation();
    },
    // * Room level changed mid-session (Quickplay rotation) or landed on hello during
    // * a joiner's play-entry. If rotateLoadedArenaInPlace can't run yet (menu still
    // * visible, world not bootstrapped, or carts not built) we latch the target and
    // * drainPendingArenaRotation retries once bootstrapSessionCarts finishes — without
    // * that latch a joiner would strand on their own local menu pick while the room
    // * plays a different arena.
    onLevelIdChanged: (levelId) => {
      level.pendingArenaRotationLevelId = levelId;
      recordDiagEvent("arena", "rotation_queued", {
        levelId,
        loaded: getCurrentLevelId(),
        menuVisible: refs.menuVisible,
        carts: refs.allCartsRef?.length ?? 0,
      });
      void drainPendingArenaRotation();
    },
    onPodiumRejected: () => {
      // * Server nack'd host_round (or reasserted running). Undo optimistic podium UI.
      clearPodiumPresentation();
      resetResultsOverlayKey();
      if (resultsUi?.overlay) {
        animateResultsDismiss(resultsUi.overlay, resultsUi.panel);
      }
      cancelLastCartStandingFinish?.();
      setAutoContinuePodiumKey(null);
      clearAutoContinuePodiumTimeout?.();
      // * ROUND-WEDGE-1 Phase B: host-only arm. Joiners must not own latch state;
      // * netcode fires this callback without an isHost gate.
      if (Netcode.getIsHost()) {
        restoreSuddenDeathOnPodiumReject?.();
        const startedAtMs = GameState.getRoundState().startedAtMs;
        const nowMs = getRoundClockNowMs();
        const result = onPodiumEndRejected(startedAtMs, nowMs);
        if (result.action === "hard-stop" && consumeHardStopDiag(startedAtMs)) {
          recordDiagEvent("round", "podium-end-latched", {
            startedAtMs,
            sends: result.sends ?? null,
          });
        }
      }
    },
    teleportCartToSpawn,
    getPendingMidRoundJoinRespawnConnId: () => refs.pendingMidRoundJoinRespawnConnId,
    setPendingMidRoundJoinRespawnConnId: (val) => { refs.pendingMidRoundJoinRespawnConnId = val; },
    ensureSessionReady: () => ensureSessionCartsReady(),
    destroySessionCarts,
    disconnectNetcode: () => Netcode.disconnectPartySession(),
    dismissLoadingOverlays: () => dismissAllLoadingOverlays(),
    initMenu,
    resetRoundState: () => {
      clearClutchSlowMoLatch();
      GameState.resetRoundToLobby();
      clearPodiumEndLatch();
      clearPodiumPresentation();
      CameraMod.endCinematicCountdown(camera);
      // * CAM-OPEN-1: this is the quit funnel (returnToMenu → teardownGameSession →
      // * here). It already ended the cinematic; what it never did was invalidate a
      // * pending solo defer, which now owns a 2s pre-roll timeout that would otherwise
      // * start a countdown after the player is back on the menu.
      soloCountdownDeferGen += 1;
      soloPrerollPausedDeferGen = null;
      // * CAM-PT-MP-1: the MP pre-roll holds are pre-phase timeouts too — quit mid-hold
      // * must not start a countdown behind the menu. Cancel alone does not cover quit.
      hostMpCountdownDeferGen += 1;
      hostMpHoldPending = false;
      nonHostCountdownApplyGen += 1;
      nonHostCountdownApplyPending = false;
      pendingNonHostStartsAtLocalMs = 0;
      hostHiddenAtMs = null;
      // * SD-MUSIC-LPF-1: onFrame is skipped while menuVisible is true, so clear SD
      // * tension/low-pass explicitly on teardown so menu music isn't left muffled.
      if (sdTensionLatched) {
        sdTensionLatched = false;
        ArenaAmbience.setSuddenDeathTension(false);
        AudioManager.setMusicLowPass(false);
      }
      // * CAM-READY-1: no stuck GET READY after quit mid-hold.
      HUD.clearReadyHold();
    },
    hideEscOverlay: () => HUD.hideEscOverlay(),
    resetSessionPickState: () => {
      refs._localColorPicked = false;
      refs.pendingColorKey = null;
      refs.pendingColorChipEl?.classList.remove("color-pending");
      refs.pendingColorChipEl = null;
      refs.pendingMidRoundJoinRespawnConnId = null;
    },
    resetSessionHelloGate: () => helloGate.reset(),
    resetNameLabelBridge: () => sessionRefs.clearSessionCallbackRefs(),
    cancelNameLabelUpdatePending: () => {
      if (nameLabelUpdatePending != null) {
        cancelAnimationFrame(nameLabelUpdatePending);
        nameLabelUpdatePending = null;
      }
    },
    clearNetcodeRuntimeRefs: () => {
      getAxisRef = null;
      Netcode.setRefs({
        getAllCartsRef: () => refs.allCartsRef,
        getAxisRef: null,
        triggerRamBoostRef: null,
        triggerHopRef: null,
        resetSimTimingRef: sessionRefs.resetSimTimingRef,
      });
    },
    // * Teardown patch — bound methods from createRoundLifecycle (Lever D).
    clearRoundCountdownTimeout,
    clearAutoContinuePodiumTimeout,
    clearPodiumRoundTimeout,
    resetSlowMo: () => { clearClutchSlowMoLatch(); gameCtx.slowMo.active = false; },
    resetSimTiming: () => sessionRefs.resetSimTimingRef.current?.(),
    hideResultsOverlay: () => updateResultsOverlay(),
    resetLeaderHum: () => refs.leaderHum?.setLeader?.(null),
    resetResultsOverlayKey,
    resetPodiumSessionState,

    // * BUNDLE-1 Lever E — the deferred graph netcode.js used to import statically. Key
    // * names match Netcode.DEFERRED_GAME_CALLBACK_KEYS and the buildNetcodeGameBridge
    // * lambdas exactly; the bridge live-reads this object, so nothing re-registers.
    clearNpcCartCache,
    resetReconciliationState,
    hideCargoBay: (cart) => {
      GroceryPool.hideCargoBay(cart);
      setThemedBasketVisible(cart, false);
    },
    triggerGrocerySpill: (slotKey, pos, quat, vel, count, cargoBay) => {
      const idx = Number(slotKey);
      const cartRef = Number.isInteger(idx) ? (refs.allCartsRef?.[idx] ?? null) : null;
      const viewPos = spillViewPosition(cartRef, localCartForConnId(), pos);
      const handledThemed = triggerThemedBasketSpill({
        scene,
        cartId: String(slotKey),
        basketId: cartRef?.cartBasketId,
        cart: cartRef,
        pos: viewPos,
        quat,
        vel,
        count,
      });
      if (!handledThemed) {
        GroceryPool.triggerSpill(slotKey, viewPos, quat, vel, count, cargoBay);
      }
    },
    isShatterAnimating: (cart, nowMs) => isShatterAnimating(cart, nowMs),
    dispatchKOEvent: (koEvent, koCtx) => dispatchKOEvent(koEvent, koCtx),
    announce: (key, opts) => announce(key, opts),
    applyRemoteDirective: (data) => applyRemoteDirective(data),
    clearDirectiveOnHostMigration: () => clearDirectiveOnHostMigration(),
    getZoneWireState,
    applyZoneWireState,
    getDirectiveWireState: () => getDirectiveWireState(),
    armSpillBoost: (cart) => armSpillBoost(cart),
    stripLifeCargo: (cart) => stripLifeCargo(cart),
    // ⚠ Adding a key here without adding it to DEFERRED_GAME_CALLBACK_KEYS + the bridge
    // is a SILENT no-op in a live session. tests/netcodeDeferredCallbacks.test.js gates it.
  });

  void flushPendingSessionBootstrap();

  // * Non-blocking — game loop must start even before first hello (menu landing).
  void ensureSessionCartsReady().catch((err) => {
    console.warn("[session] cart bootstrap failed", err);
  });

  rewireSessionNetcodeRefs();
  // * hello can arrive before input/cart refs exist; non-host input is sampled inline by the
  // * physics loop (sampleLocalInputForTick), which no-ops safely until getAxisRef is wired.
  Netcode.setAuthorityMode(Netcode.getIsHost());


  // --- Round flow (countdown, podium, AI) ---
  // * Mute gate only — synth recipes carry the slider themselves (see audioControls).
  if (audioListener && typeof audioListener.setMasterVolume === "function") {
    audioListener.setMasterVolume(getIsMuted() ? 0 : 1);
  }

  canvas.addEventListener("pointerdown", () => {
    canvas.focus();
  });

  onCountdownCancelledRef = () => {
    // * Invalidate any rotation/carts-ready deferred non-host countdown apply — a
    // * cancel between game_start and the gate settling must not resurrect a dead countdown.
    nonHostCountdownApplyGen += 1;
    nonHostCountdownApplyPending = false;
    // * Cap-200: same for deferred host-MP countdown apply.
    hostMpCountdownDeferGen += 1;
    // * CAM-PT-MP-1: and the host-MP fly-over hold (phase never left lobby, so the
    // * countdown cleanup at the bottom of this handler would not have killed it).
    hostMpHoldPending = false;
    // * CAM-OPEN-1: and for the solo defer. Its pre-roll window sits BEFORE
    // * GameState.syncRoundPhase("countdown"), so a cancel landing mid-fly-over finds no countdown
    // * phase to clean up and previously left the pending timeout free to start one.
    soloCountdownDeferGen += 1;
    // * CAM-READY-1: quit mid-hold must not leave a stuck GET READY banner.
    HUD.clearReadyHold();
    clearRoundCountdownTimeout();
    // * Unconditional, for the same reason: during the pre-roll the camera is already in
    // * cinematic mode while the phase is still pre-countdown, so gating this on
    // * phase === "countdown" would leave the orbit latched after a cancel.
    CameraMod.endCinematicCountdown(camera);
    if (GameState.getRoundState().phase === "countdown") {
      GameState.syncRoundPhase("lobby");
      clearPodiumEndLatch();
      GameState.setRoundCountdownStartedAtMs(0);
      GameState.setRoundStartedAtMs(0);
      if (Netcode.getIsHost()) Netcode.sendHostRound();
    }
  };
  onHostMigratedHandler = () => {
    if (nonHostCountdownApplyPending) {
      const targetStartsAt = pendingNonHostStartsAtLocalMs;
      const applyGen = nonHostCountdownApplyGen + 1;
      nonHostCountdownApplyGen = applyGen;
      nonHostCountdownApplyPending = false;
      pendingNonHostStartsAtLocalMs = 0;
      HUD.clearReadyHold();
      void (async () => {
        try {
          await whenArenaRotationSettled();
          if (applyGen !== nonHostCountdownApplyGen) return;
          await ensureSessionCartsReady();
        } catch (err) {
          console.warn("[CartRave] host-migration countdown gate failed:", err);
          return;
        }
        if (applyGen !== nonHostCountdownApplyGen) return;
        if (refs.menuVisible || !Netcode.getIsHost() || GameState.getRoundState().phase === "running") return;
        const now = getRoundClockNowMs();
        if (targetStartsAt > 0 && now >= targetStartsAt) {
          resetMatchStats();
          snapshotChallengesAtRoundStart();
          setMatchStatsLocalSlot(Netcode.strictSlotIndexForConn(Netcode.getYouConnId()));
          startRunningAt(targetStartsAt);
          HUD.triggerGoBeat({ resetGate: true });
        } else {
          const clampedStarts =
            targetStartsAt > 0
              ? Math.min(targetStartsAt, now + CONFIG.round.countdownMs)
              : now + CONFIG.round.countdownMs;
          startCountdown(clampedStarts);
        }
      })();
    } else {
      resumeCountdownAsNewHost();
    }
    ensureSuddenDeathStateAsNewHost();
    loop.clearHostAwayTimer();
    loop.refreshHiddenHostLifecycle();
  };

  // * Wire Sudden Death win callback — addScore fires this on first score during SD.
  // * CLUTCH-SLOMO-1: finite scorers defer through the gameFlow latch (slow-mo then
  // * delayed endRound); null scorers end now. This registration runs after
  // * roundLifecycle's and wins — both route through the same latch.
  GameState.setSuddenDeathWinCallback((scoringSlot) => {
    if (!deferSuddenDeathWin(scoringSlot, getRoundClockNowMs(), GameState.getRoundState().startedAtMs)) {
      endRound(scoringSlot);
    }
  });

  let hostHiddenAtMs = null;
  let hostHiddenPhaseAtHide = null;
  let hostPumpTickCountAtHide = 0;

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      const st = GameState.getRoundState();
      loop.refreshHiddenHostLifecycle();
      hostPumpTickCountAtHide = gameLoopDriver?.getPumpTickCount() ?? 0;
      if (
        hostHiddenAtMs == null
        && getSoloPauseStartedAtMs() == null // Esc pause already owns the compensation
        && Netcode.getIsHost()
        && (st.phase === "running" || st.phase === "countdown")
      ) {
        hostHiddenAtMs = getRoundClockNowMs();
        hostHiddenPhaseAtHide = st.phase;
      }
      return;
    }
    loop.clearHostAwayTimer();
    const visiblePhase = GameState.getRoundState().phase;
    const visibleMode = Netcode.detectGameMode();
    if (
      (visibleMode === "quickplay" || visibleMode === "friends")
      && (visiblePhase === "countdown" || visiblePhase === "running")
    ) {
      Netcode.sendHostPresent();
    }
    if (hostHiddenAtMs == null) return;
    const now = getRoundClockNowMs();
    const delta = now - hostHiddenAtMs;
    const hiddenPhase = hostHiddenPhaseAtHide;
    const pumpRan = (gameLoopDriver?.getPumpTickCount() ?? 0) > hostPumpTickCountAtHide;
    hostHiddenAtMs = null;
    hostHiddenPhaseAtHide = null;
    if (pumpRan) return;
    if (!(delta > 0) || !Netcode.getIsHost()) return;
    const state = GameState.getRoundState();
    if (state.phase === "running" && state.startedAtMs > 0) {
      // * If the tab was hidden during countdown and the timeout transitioned to running
      // * while hidden, only shift by the time spent running (never push startedAtMs > now).
      const effectiveDelta =
        hiddenPhase === "countdown" ? Math.max(0, now - state.startedAtMs) : delta;
      if (effectiveDelta > 0) {
        GameState.setRoundStartedAtMs(Math.min(now, state.startedAtMs + effectiveDelta));
        shiftDirectiveTimersBy(effectiveDelta);
        shiftBlueLightTimersBy(effectiveDelta);
        shiftCargoLatchBy(effectiveDelta);
        Netcode.sendHostRound();
      }
    }
    if (state.phase === "countdown" && state.countdownStartedAtMs > 0) {
      GameState.setRoundCountdownStartedAtMs(state.countdownStartedAtMs + delta);
      resumeCountdownAsNewHost();
    }
  });


  let leavingCup = false;
  async function finishCupRound() {
    const match = getCupMatch();
    if (!match || leavingCup) return;
    if (match.boss && match.outcome) {
      // Cover the arena before taking it down. The result scene opens on top.
      leavingCup = true;
      try {
        await raiseCurtain();
      } finally {
        leavingCup = false;
      }
      if (getCupMatch() !== match) return lowerCurtain();
    }
    podiumAutoContinue.clear();
    gameSession.returnToMenu({ reason: "results" });
    document.getElementById("cr-cup-screen")?.dispatchEvent(new CustomEvent("cup-standings", { detail: match }));
  }
  resultsUi.playAgain.addEventListener("click", () => {
    if (!getCupMatch()) return onHostPlayAgainClick();
    finishCupRound();
  });

  let transforming = false;
  async function showTransformation(match) {
    transforming = true;
    match.transform = false;
    handleSoloPauseOverlay(true);
    Input.setUiMode(true);
    Input.setTouchControlsVisible(false);
    stopAllChargeSfx();
    try {
      await showCupScene(chapterOf(match.chapter).transform, { ...match, phase: 3, hold: true, gameplay: true });
      // Show the arena again before the carts move.
      await lowerCurtain();
    } finally {
      transforming = false;
      if (getCupMatch() === match) {
        handleSoloPauseOverlay(false);
        Input.setUiMode(false);
        if (isTouchDevice()) Input.setTouchControlsVisible(true);
      }
    }
  }

  // --- Simulation loop (fixed timestep) ---
  const loopState = createGameLoopState();
  gameCtx.setLoopState(loopState);
  gameCtx.registerRuntime({
    getAllCarts: () => cart.getAllCarts(),
    getAllCartsRef: () => refs.allCartsRef,
    CONFIG,
  });

  let recordVersusPlayerFrame30Logged = false;
  const recordLabelCycleColors = [
    new THREE.Color(CART_COLORS.pink.hex),
    new THREE.Color(CART_COLORS.blue.hex),
    new THREE.Color(CART_COLORS.green.hex),
    new THREE.Color(CART_COLORS.yellow.hex),
    new THREE.Color(CART_COLORS.neonOrange.hex),
  ];
  sessionRefs.resetSimTimingRef.current = () => resetGameLoopTiming(gameCtx.loopState);

  const sharedLoopGetters = gameCtx.createSharedGetters();

  loop.attachPhaseDeps({
    gameCtx,
    sharedLoopGetters,
    netTargetPosScratch,
    cartLinvelScratch,
    cartAngvelScratch,
    onAutoQualityStepDown: handleAutoQualityStepDown,
    buildCartMaterialCache,
    colorHexForSlot: displayColorHexForSlot,
    isMuted: getIsMuted,
    getSfxVolume,
    isMenuVisible: () => refs.menuVisible,
    getHud: () => refs.hud,
    leaderHum: refs.leaderHum,
    updateResultsOverlay,
    positionNameLabels,
    composer,
    scene,
    camera,
    labelRenderer,
    canvas,
    cart,
    getArcadePass: () => refs.fxPass,
    fpsState,
    updateTouchControlsVisibility,
    getLocalCart: localCartForConnId,
    scheduleRespawn,
    scheduleStuckRespawn,
    onCartOutOfPlay: stopChargeSfxForCart,
    maybeTriggerNpcOpportunisticRamBoost,
    maybeTriggerNpcOpportunisticHop,
    endRound,
    onLocalKoConfirm,
    onLocalKillConfirm,
    onLocalDoomed,
    onArenaKoFlash,
    getAllCartsRef: () => refs.allCartsRef,
    getWorld: () => level.world,
    getEventQueue: () => level.eventQueue,
    getBoothColliderHandles: () => level.boothColliderHandles,
    getBollardColliderHandles: () => level.bollardColliderHandles,
    getRecordColliderHandles: () => level.recordColliderHandles,
    getPitWallColliderHandle: () => level.pitWallColliderHandle,
    getAiAxis,
    getSpawnTrashBurstRef: () => refs.spawnTrashBurstRef,
    triggerLocalRamShake,
    triggerLocalHitTaken,
    squashCartsOnImpact,
    triggerRamBoost,
    onBoostRelease,
    onBoostCancel,
    onHopLand,
    onAcLauncherFired: (_launcherId, firedCart) => {
      const isLocal = firedCart === localCartForConnIdBound();
      AudioManager.playSfx("ventWhoosh", undefined, {
        volume: isLocal ? 0.85 : 0.42,
        rate: 0.94 + Math.random() * 0.14,
      });
      if (isLocal) triggerLocalRamShake(0.28, false);
    },
    triggerSpillNetcode,
    stopChargeSfxForCart,
  });

  // * BUNDLE-1 Lever C: initMenu() now runs BEFORE this boot (that is the whole point of
  // * the dynamic import), so its HUD.hideGameplayElements() / hideAudioWidget() calls
  // * landed on an un-inited HUD and its updateTouchControlsVisibility() on a null cart.
  // * HUD.init above builds a fresh #hud from scratch — re-apply the menu state here or a
  // * freshly-built gameplay HUD paints over the title screen the moment the latch
  // * resolves (idle warm at ~1.8 s, with the player still on the menu).
  if (refs.menuVisible) {
    HUD.hideGameplayElements();
    HUD.hideAudioWidget();
    updateTouchControlsVisibility();
  }

  // The chase camera reads the same displayed pose in normal and spectator views.
  function followCart(target, pos, rot, dt, now) {
    const id = getCurrentLevelId();
    const nearEdge = Simulation.isNpcNearHazardEdge(pos.x, pos.z, 3.5)
      || (id === "classicRecord" && Math.hypot(pos.x, pos.z) > CONFIG.record.radius - 3.5);
    CameraMod.updateCamera(camera, target, dt, pos, rot, level.world,
      settingsStore.getState().steadyCamera, CameraMod.shouldLimitCameraPitch(id), {
        now, nearEdge, carts: refs.allCartsRef, zone: getBlueLightView(),
        arena: id, waterY: getWaterDeathSurfaceY(),
        holes: id === "backrooms" && pos.y < 0 ? Simulation.getLevelHazards() : null,
        centerRadius: CONFIG.record.innerRadius,
        suddenDeath: GameState.getRoundState().isSuddenDeath,
        floorY: Simulation.sampleZoneFloorY(pos.x, pos.z) ?? 0,
        groundReach: CONFIG.cart.size.y / 2 + 0.55,
      });
  }

  function followSpectator(target, pos, rot, dt, now) {
    followCart(target, pos, rot, dt, now);
    level.updateCameraVisibility?.(camera);
  }

  gameLoopDriver = runGameLoop(gameCtx.loopState, {
    shouldPumpWhileHidden: loop.shouldPumpHiddenHost,
    scaleDt: (rawDt) => applySlowMoToDt(gameCtx.getSlowMoDeps(), rawDt),
    shouldSkipTiming: () => {
      if (refs.menuVisible) return true;
      if (transforming) return true;
      // * BOOT-TBT-1 yields inside initArena / cart bootstrap. Stepping Rapier
      // * during those holes double-borrows the WASM world on joiners (aliasing panic).
      if (isRapierExclusive()) return true;
      if (isLevelSwapping()) return true;
      if (isWorldBootstrapInFlight()) return true;
      if (isSessionCartBootstrapInFlight()) return true;
      // * Gap: world exists, carts not yet spawned (mid-join hello/slot wait).
      if (isWorldBootstrapped() && !(refs.allCartsRef?.length > 0)) return true;
      // * Solo/testdrive ESC freezes physics + frame timing (real pause).
      if (HUD.isEscOverlayVisible()) {
        const mode = Netcode.detectGameMode();
        if (mode === "solo" || mode === "testdrive") return true;
      }
      const cup = getCupMatch();
      if (cup?.transform && GameState.getRoundState().phase === "running") {
        void showTransformation(cup);
        return true;
      }
      return false;
    },
    // * HOST-SNAP-PUMP-1: host 40Hz snaps ride rAF + hidden MessageChannel pump, not setInterval.
    onAfterSim() {
      Netcode.tickHostSendFromFrame();
    },
    onFrame(frameCtx) {
    gameCtx.setFrameCtx(frameCtx);
    // * Sudden Death tension bed — edge-latched here because this runs on EVERY client
    // * (host flips isSuddenDeath locally; remotes learn it via host_round). Rising edge
    // * also spikes the Classic crowd; falling edge (round end / SD win) fades it out.
    {
      const rs = GameState.getRoundState();
      const sdNow = rs.phase === "running" && rs.isSuddenDeath === true;
      if (sdNow !== sdTensionLatched) {
        sdTensionLatched = sdNow;
        ArenaAmbience.setSuddenDeathTension(sdNow);
        // * SD-MUSIC-LPF-1: music muffles for the whole Sudden Death phase (same
        // * edge — the volume duck is per-announcement and unrelated). No-op on
        // * platforms that cannot route music into the graph.
        AudioManager.setMusicLowPass(sdNow);
        if (sdNow) ArenaAmbience.bumpCrowdExcitement(0.9);
      }
    }
    const isUiActive = refs.menuVisible || HUD.isEscOverlayVisible() || GameState.getRoundState().phase === "podium" || GameState.getRoundState().phase === "lobby";
    setGamepadUiActive(isUiActive);
    const { now, loopState, dt } = frameCtx;

    // * Must advance before the level-swap early return, or FX time stalls and jumps on swap.
    fxTimer.update(now);

    // * Soft frame budget for optional cosmetics (physics/render always run).
    beginFrameBudget(now, frameCtx.rawDt ?? frameCtx.dt);

    if (isLevelSwapping()) {
      frameCtx.dt = dt;
      return;
    }

    if (refs.fxPass && refs.fxPass.uniforms && refs.fxPass.uniforms.uTime) {
      refs.fxPass.uniforms.uTime.value = fxTimer.getElapsed();
    }

    if (loopState.simFrameIndex === 30 && !recordVersusPlayerFrame30Logged) {
      recordVersusPlayerFrame30Logged = true;
    }

    // Visual-only record rotation.
    if (level.recordMesh) {
      level.recordMesh.rotation.y += CONFIG.record.rotationSpeedRadPerSec * dt;
    }

    const offset = Netcode.getHostClockOffsetMs();
    const syncedNow = (offset && !Number.isNaN(offset)) ? (now - offset) : now;
    const animNow = getDebugAnimTimeMs() ?? syncedNow;

    /** @type {any} */ (level.sceneExtras)?.update?.(animNow, camera);
    level.levelUpdate?.(animNow, refs.allCartsRef);
    // * LOD throttle is local wall time — syncedNow can jump backward on a host-clock
    // * correction and park _lastUpdateMs in the future (LOD-CLOCK-1).
    if (frameBudgetAllow("level_lod", now)) {
      updateLevelLod(camera, now);
    }

    // * Rave dressing animation: skip entirely when the level hides it (Storerooms/
    // * test arena kept extras allocated but this math used to run anyway) and on
    // * tiers with crowdAnimate off (Low renders the stands frozen). Yield under
    // * frame pressure so host physics keeps the full budget.
    if (raveDressingWanted() && frameBudgetAllow("rave_anim", now)) {
      tickRaveDressing(animNow);
    }

    // * Spindle/rims driven by arenaReactiveLights inside Classic Record levelUpdate.

    // Record label color cycle (5 colors, ~2s each, ~10s full loop).
    // * Sole leader leans the vinyl label toward their color (crown-jewel read).
    if (level.recordLabelMat) {
      const segMs = 2000;
      const idx = recordColorIndex(animNow, segMs, recordLabelCycleColors.length);
      const nextIdx = (idx + 1) % recordLabelCycleColors.length;
      const f = ((animNow % segMs) + segMs) % segMs / segMs;
      level.recordLabelMat.color
        .copy(recordLabelCycleColors[idx])
        .lerp(recordLabelCycleColors[nextIdx], f);
      const reactive = sampleArenaReactive(animNow);
      if (reactive.hasLeader || reactive.koT > 0) {
        level.recordLabelMat.color.lerp(reactive.accentColor, reactive.hasLeader ? 0.55 : 0.35 * reactive.koT);
      }
    }

    // * Booth neon pulse — intensity only. Hue stays on the per-booth materials so
    // * pink/green/cyan/orange spawn corners stay readable as four distinct booths.
    if (level.boothNeonMeshes && level.boothNeonMeshes.length > 0 && frameBudgetAllow("booth_pulse", now)) {
      boothNeonMatsSeen.clear();
      const pulseHz = CONFIG.booth.neonCycleSpeed;
      const nowSec = syncedNow * 0.001;
      for (const mesh of level.boothNeonMeshes) {
        const mat = mesh.material;
        if (!mat || boothNeonMatsSeen.has(mat)) continue;
        boothNeonMatsSeen.add(mat);
        const base = typeof mat.userData?.baseEmissiveIntensity === "number"
          ? mat.userData.baseEmissiveIntensity
          : (typeof mat.emissiveIntensity === "number" ? mat.emissiveIntensity : 1.5);
        const phase = typeof mat.userData?.neonPulsePhase === "number"
          ? mat.userData.neonPulsePhase
          : 0;
        // * ~0.72× → 1.28× of base — readable breathe without washing the floor.
        const wave = Math.sin(nowSec * Math.PI * 2 * pulseHz + phase);
        if (typeof mat.emissiveIntensity === "number") {
          mat.emissiveIntensity = base * (1 + 0.28 * wave);
        }
      }
    }

    updateGameFlow(gameCtx.deps.gameFlow, {
      ...gameCtx.makePhaseContext(dt),
      roundNowMs: getRoundClockNowMs(),
    });

    // A late join or disconnect can transfer the same cart between a bot and a player.
    const driverSlots = Netcode.getNetSlots();
    for (const driver of gameCtx.deps.physics.getAllCartsRef() ?? []) {
      if (driver) driver.humanDriver = driverSlots?.[driver.slotIndex]?.kind === "human";
    }
    const physicsStep = runPhysicsStep(gameCtx.loopState, gameCtx.deps.physics, { now, dt });
    frameCtx.physicsAlpha = physicsStep.alpha;

    const localCart = localCartForConnId();
    // Use the same render timestamp as frameVisuals for the freeze and recovery.
    const hitStop = cart.getHitStop();
    const round = GameState.getRoundState();
    const running = round.phase === "running";
    const inHitStop = running && now < hitStop.until;
    if (localCart?.body && !inHitStop) {
      // Host promotion must discard any remaining guest correction.
      const correction = localCart._reconcileVisOffset;
      if (Netcode.getIsHost() && correction) {
        correction.x = correction.y = correction.z = correction.yaw = 0;
      }
      prepareLocalCartDisplayPose(
        localCart, physicsStep.alpha, CONFIG.cart.visualOffset, dt,
        CONFIG.net.prediction, running && now < hitStop.blendUntil,
      );
    }

    // * True near-miss detection — a boosting opponent whooshing past without contact
    // * earns the local player a close_call. Cheap: three distance checks per frame.
    if (frameBudgetAllow("near_miss", now)) {
      announcerDirectorNearMissScan(
        refs.allCartsRef || [],
        Netcode.strictSlotIndexForConn(Netcode.getYouConnId()),
        performance.now(),
      );
    }

    // * Visual QA: ?cam= / ?freeze= pin the camera (skip chase / cinematic / death).
    if (isDebugCameraLocked()) {
      applyDebugCameraPose(camera);
      tickVisualHarnessFrame();
      frameCtx.dt = dt;
      return;
    }

    // * Cinematic modes always win over death/follow. Countdown used to be nested
    // * under `localCart?.body`, so pregame fly-overs silently failed when the local
    // * cart was missing or still mid-shatter. Podium is the same exclusivity rule.
    const camMode = CameraMod.getCameraMode(camera);
    let trackLocal = false;
    if (camMode === CameraMod.CameraMode.CINEMATIC_PODIUM) {
      CameraMod.setCinematicPodiumTarget(camera, getWinnerWorldPos());
      CameraMod.updateCinematicPodium(camera, dt);
    } else if (camMode === CameraMod.CameraMode.CINEMATIC_COUNTDOWN) {
      trackLocal = CameraMod.updateCinematicCountdown(camera, dt, getRoundClockNowMs(), localCart);
    } else if (prepareSpectatorView(frameCtx, round, localCart, refs.allCartsRef, followSpectator)) {
      if (camMode === CameraMod.CameraMode.DEATH) CameraMod.endDeathCamera(camera);
      // frameVisuals updates the camera and arena visibility after the mesh moves.
      return;
    } else if (localCart?.isShattering) {
      if (CameraMod.getCameraMode(camera) !== CameraMod.CameraMode.DEATH) {
        const deathPos = localCart._shatterDeathPos;
        if (deathPos) {
          CameraMod.beginDeathCamera(camera, deathPos, getWaterDeathSurfaceY(), now);
        }
      }
      CameraMod.updateDeathCamera(camera, dt, now);
    } else if (localCart?.body) {
      if (CameraMod.getCameraMode(camera) === CameraMod.CameraMode.DEATH) {
        CameraMod.endDeathCamera(camera);
        Input.resumeSteeringAfterRespawn();
      }
      trackLocal = !inHitStop && localCart._displayReady;
    }
    // Use the same interpolated local cart on both sides of GO. The mesh
    // includes a visual offset, while the camera follows the body center.
    if (trackLocal && localCart) {
      cameraCartPosition.copy(localCart._displayPos);
      cameraCartPosition.y -= CONFIG.cart.visualOffset;
      followCart(localCart, cameraCartPosition, localCart._displayQuat, dt, now);
    }

    HUD.updateArenaIntroTitle(camera.userData.cinematicState?.intro, camera.userData.followState?.steady);
    level.updateCameraVisibility?.(camera);
    frameCtx.dt = dt;
    },
    onVisualUpdate(frameCtx) {
      // * Skip visual update during level swap / quality rebuild — carts are
      // * being torn down and rebuilt; touching null bodies would crash.
      if (isLevelSwapping()) return;
      gameCtx.setFrameCtx(frameCtx);
      updateVisualsAndEffects(gameCtx.deps.visual, gameCtx.frameCtx);
    },
    onFatalError(err) {
      // * The game loop hit an unrecoverable physics/wasm fault and stopped stepping the
      // * sim. Bail to the menu so the tab isn't stuck on a dead world; returnToMenu tears
      // * the session down and page-reloads as a last resort if re-init also fails.
      console.error("[main] Fatal sim error — returning to menu", err);
      try {
        gameSession.returnToMenu({ reason: "simError" });
      } catch (recoveryErr) {
        console.error("[main] returnToMenu after fatal sim error failed; reloading", recoveryErr);
        if (typeof window !== "undefined") {
          // * Carry ?diag (never `room`) so F8 stays armed after the recovery reload.
          window.location.href = menuReturnHref(window.location.href);
        }
      }
    },
  });
}
