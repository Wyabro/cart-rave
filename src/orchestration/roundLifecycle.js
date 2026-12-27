import { prepareCupProps } from "../effects/cupDebris.js";
import { markCupRivals } from "../progression/cupRivals.js";
import { showStamp } from "../ui/hudStamp.js";
import { recordTimerResult } from "../regulation.js";
import { rankPodiumSlots } from "../scoring/podiumOrder.js";
import { getCupMatch, recordCupPodium, resetCupIncidents, restartBossRound } from "../progression/shiftCups.js";
// roundLifecycle.js — countdown → running → podium → rematch (MAIN-1 Lever D)
// Mechanical extract from main(); round-lifecycle state lives here. Teardown/bridge
// keys are returned as bound methods for buildSessionBridgeContext (gameSession does not own them).

import { combatSummary } from "../scoring/combatFeedback.js";
import * as CameraMod from "../camera.js";
import { createVictoryPodium } from "../effects/victoryPodium.js";
import { createMatchReplay, MATCH_REPLAY_MS } from "../effects/matchReplay.js";
import { podiumReplay, prepareReplay, replayRecorder } from "../effects/replayTape.js";
import * as Netcode from "../netcode.js";
import * as GameState from "../stores/gameStore.js";
import * as Entities from "../entities.js";
import * as HUD from "../hud.js";
import { playSfx, stopSfx, updateFinishMusic, updateWheelRoll } from "../audioManager.js";
import * as ArenaAmbience from "../ambience/arenaAmbience.js";
import * as SfxSynth from "../sfxSynth.js";
import { CONFIG } from "../config.js";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { getCurrentLevelId } from "../levels/levelManager.js";
import { isCheckoutPreview, isSlickrockPreview } from "../levels/slickrockPreview.js";
import { getRoundClockNowMs } from "../roundClock.js";
import { armRoundStartRenderProbe } from "../gameLoop.js";
import { resetAiStallWatchdog } from "../utils/aiStallWatchdog.js";
import {
  cleanupSuddenDeathState,
  clearClutchSlowMoLatch,
  ensureSuddenDeathOnHostPromote,
  deferSuddenDeathWin,
} from "../gameFlow.js";
import {
  shouldAllowPodiumEnd,
  notePodiumEndSend,
  clearPodiumEndLatch,
} from "../utils/podiumEndLatch.js";
import { challengeStore, ChallengeTracker, CHALLENGE_POOL } from "../stores/challengeStore.js";
import { UnlockTracker } from "../stores/unlockStore.js";
import { roundUnlocks } from "../ui/rewardNotices.js";
import { getEarned, payRound } from "../stores/wallet.js";
import { PROGRESSION_EVENTS } from "../progression/eventIds.js";
import { localRoundProgressionEvents } from "../progression/roundEvents.js";
import {
  getMatchStats,
  getLocalVictimCount,
  resetMatchStats,
  setMatchStatsLocalSlot,
  snapshotMatchStats,
} from "../scoring/matchStats.js";
import { shiftBlueLightTimersBy } from "../modes/blueLightSpecial.js";
import { shiftDirectiveTimersBy } from "../directives/directiveEngine.js";
import { shiftCargoLatchBy } from "../cargoLoad.js";
import { announce, stopAnnouncer } from "../announcer/announcerManager.js";
import {
  animateResultsPodiumShow,
  animateResultsDismiss,
  cancelResultsAnimations,
  spawnResultsConfetti,
} from "../ui/resultsOverlay.js";
import { emblemForSlot, slotGlyphForIndex } from "../npcNames.js";
import { svgIcon } from "../ui/icons.js";
import { resetArenaReactiveLights } from "../levels/arenaReactiveLights.js";
import { displayCssColorForSlot } from "./cartIdentity.js";
import { getPersonalStats, savePersonalStats } from "../ui/menuStats.js";
import { STORAGE_KEYS, storageGet, storageSet } from "../utils/storage.js";

const PODIUM_SKIP_GRACE_MS = 450;
// Long enough to watch Gary come apart. A loss needs less.
const BOSS_KO_HOLD_MS = 1700, BOSS_LOSS_HOLD_MS = 900;

/** Player feedback form, printed as the match receipt's survey line. */
const FEEDBACK_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLScCBY5nd6mS0yyWWfL9M48qod-bV1p3RTu7_L0pCcgHyt6yFA/viewform";

/**
 * Per-arena fly-over sizing. Pure — safe to call before createRoundLifecycle.
 * @returns {{ radius: number, height: number } | undefined}
 */
export function resolveCinematicCountdownOverrides() {
  const levelId = getCurrentLevelId();
  if (levelId === "zanzibar") {
    const circumR = CONFIG.record.radius / Math.cos(Math.PI / 8);
    return { radius: circumR + 4, height: 16 };
  }
  if (levelId === "rooftop") {
    // * NIGHT-SHIFT-BLOCKOUT-1: frame the outer cross and both high roofs before final art.
    return { radius: 48, height: 19 };
  }
  // * Slickrock fly-over frames the arena when it loads by its own id or via the
  // * ?room=soloSlickrock preview alias.
  if (levelId === "slickrockDivide" || (levelId === "testArena" && isSlickrockPreview())) {
    return { radius: 41, height: 15.5 };
  }
  if (levelId === "lastCheckout" || (levelId === "testArena" && isCheckoutPreview())) {
    return { radius: 49, height: 30 };
  }
  return undefined;
}

/**
 * Countdown / running / podium / rematch orchestration.
 * Owns round-lifecycle mutable state; returns bound methods for sessionBridge + loop deps.
 * @param {any} deps
 */
export function createRoundLifecycle(deps) {
  const {
    camera,
    gameCtx,
    teleportCartToSpawn,
    getAllCartsRef,
    scene,
    getResultsUi,
    getMatchHistory,
    getIsNewPersonalBest,
    setIsNewPersonalBest,
    localCartForConnId,
    refreshHiddenHostLifecycle,
    updateTouchControlsVisibility,
    stopAllChargeSfx,
    stopChargeSfxForCart,
    getArenaRotationInFlight,
    pickNextQuickplayArenaId,
    rotateLoadedArenaInPlace,
  } = deps;

  const syncRoundPhase = GameState.syncRoundPhase;
  const detectGameMode = Netcode.detectGameMode;

  /** @type {string | null} Dedupe key so host endRound + redelivered MSG.round never double-count. */
  let lastPodiumStatsRoundKey = null;
  let runningCupAttempt = null;

  /**
   * Records end-of-round match history and local personal stats at podium entry.
   * @param {number | "draw" | null} winnerSlotIndex
   * @param {Record<number, number> | null | undefined} scoresSrc
   */
  function recordPodiumStats(winnerSlotIndex, scoresSrc) {
    // Boss progress belongs to the encounter. Never award a four-cart
    // result, ordinary challenge credit or personal best for a boss win.
    if (getCupMatch()?.boss) return;
    const startedAtMs = Number(GameState.getRoundState()?.startedAtMs) || 0;
    const winKey =
      winnerSlotIndex === "draw"
        ? "draw"
        : typeof winnerSlotIndex === "number" && Number.isFinite(winnerSlotIndex)
          ? String(winnerSlotIndex)
          : "0";
    // * CHAL-PODIUM-DEDUPE-1: latch unconditionally — the theoretical startedAtMs === 0
    // * edge must not re-credit ROUND_* on a redelivered MSG.round. Real rounds stamp a
    // * unique startedAtMs, so the latch still separates rounds in practice.
    const key = `${startedAtMs}:${winKey}`;
    if (lastPodiumStatsRoundKey === key) return;
    lastPodiumStatsRoundKey = key;

    /** @type {Record<number, number>} */
    const scores = {};
    for (let i = 0; i < 4; i += 1) {
      const raw = scoresSrc?.[i] ?? /** @type {any} */ (scoresSrc)?.[String(i)];
      scores[i] = Number(raw ?? 0);
    }

    const mySlotIdx = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
    if (getCupMatch()) {
      recordCupPodium({
        attemptId: runningCupAttempt, mode: detectGameMode(), levelId: getCurrentLevelId(), slots: Netcode.getNetSlots(),
        playerSlot: mySlotIdx, winner: winnerSlotIndex, scores,
      });
    }
    const roundEvents = localRoundProgressionEvents({
      localSlotIndex: mySlotIdx,
      winnerSlotIndex,
      localScore: Number(scores[mySlotIdx] ?? 0),
    });
    for (const event of roundEvents) {
      ChallengeTracker.record(event);
    }
    if (roundEvents.includes(PROGRESSION_EVENTS.ROUND_COMPLETE)) {
      // Store a round best. Three KOs on one opponent never qualify.
      UnlockTracker.recordEvent(PROGRESSION_EVENTS.UNIQUE_VICTIMS, getLocalVictimCount());
      const { localKos, localSpills } = getMatchStats();
      roundPay = payRound({
        won: roundEvents.includes(PROGRESSION_EVENTS.ROUND_WIN), kos: localKos, spills: localSpills,
      });
      const completedLevelId = getCurrentLevelId();
      if (completedLevelId) UnlockTracker.recordRoundOnLevel(completedLevelId);
    }

    const matchHistory = getMatchHistory();
    matchHistory.push({
      endedAtMs: Date.now(),
      winnerSlotIndex: winnerSlotIndex === "draw" ? "draw" : (typeof winnerSlotIndex === "number" && Number.isFinite(winnerSlotIndex) ? winnerSlotIndex : 0),
      scores,
      mode: /** @type {any} */ (detectGameMode()),
    });
    while (matchHistory.length > 10) matchHistory.shift();

    if (winnerSlotIndex !== "draw" && detectGameMode() === "solo") {
      let humanCount = 0;
      for (let i = 0; i < 4; i += 1) {
        const s = Netcode.getNetSlots()[i];
        if (s && s.kind === "human" && s.connId != null) humanCount += 1;
      }
      if (humanCount === 1) {
        const stats = getPersonalStats();
        stats.soloGames += 1;
        savePersonalStats(stats);
      }
    }

    if (winnerSlotIndex !== "draw") {
      if (mySlotIdx >= 0) {
        const stats = getPersonalStats();
        const myScore = Number(scores[mySlotIdx] ?? 0);
        stats.matches += 1;
        stats.totalPoints += myScore;
        if (winnerSlotIndex === mySlotIdx) stats.wins += 1;
        savePersonalStats(stats);

        const storedBest = Number(storageGet(STORAGE_KEYS.bestScore, "0")) || 0;
        if (myScore > storedBest) {
          setIsNewPersonalBest(true);
          storageSet(STORAGE_KEYS.bestScore, String(myScore));
        }
      }
    }
  }

  /** @type {ReturnType<typeof setTimeout> | null} */
  let roundCountdownTimeoutId = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let roundPodiumTimeoutId = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let autoContinuePodiumTimeoutId = null;
  let autoContinuePodiumDeadlineMs = 0;
  /** @type {string | null} */
  let autoContinuePodiumKey = null;
  let clientPodiumAutoContinueDeadlineMs = 0;
  /** @type {number | null} */
  let soloPauseStartedAtMs = null;
  /** @type {number | null} */
  let soloPauseCountdownRemainingMs = null;
  /** @type {Set<string>} */
  let challengesCompleteAtRoundStart = new Set();
  // Store Credit for the receipt: the round's own pay, and the total before it.
  let roundPay = 0;
  let earnedAtRoundStart = 0;
  function snapshotChallengesAtRoundStart() {
    roundUnlocks.clear();
    roundPay = 0;
    earnedAtRoundStart = getEarned();
    const chState = challengeStore.getState();
    challengesCompleteAtRoundStart = new Set(
      [...(chState.dailyChallenges || []), ...(chState.weeklyChallenges || [])]
        .filter((c) => c?.isComplete)
        .map((c) => c.id),
    );
  }
  snapshotChallengesAtRoundStart();
  let lastResultsOverlayKey = null;
  let lastPodiumCelebratedRound = null;
  let podiumConfettiFiredKey = null;
  let podiumChallengesRecordedKey = null;
  let lastRoundEndedInSuddenDeath = false;
  /** @type {{ startedAtMs: number, spectators: Array<any | null> } | null} */
  let pendingRejectedSuddenDeathSnapshot = null;
  let podiumCameraKey = null;
  let podiumPhaseEnteredAtMs = 0;
  let podiumWinnerCamSkipped = false;
  let podiumGamepadButtonHeld = true;
  let podiumSkipListenersOn = false;
  let victoryPodium = null;
  let podiumSound = null;
  let podiumCue = null;
  let replay = null;
  let replaySkipped = false;
  let replayDeadline = 0;


  function requestPodiumWinnerCamSkip() {
    const camElapsed = podiumPhaseEnteredAtMs > 0 ? performance.now() - podiumPhaseEnteredAtMs : 0;
    if (camElapsed < PODIUM_SKIP_GRACE_MS) return;
    if (replay) {
      replaySkipped = true;
      return;
    }
    podiumWinnerCamSkipped = true;
    removePodiumSkipListeners();
  }

  /** @param {KeyboardEvent | PointerEvent} e */
  function podiumSkipInputHandler(e) {
    if (e.type === "keydown") {
      const ke = /** @type {KeyboardEvent} */ (e);
      if (ke.repeat) return; // keys still held from gameplay don't skip
      if (ke.key === "Escape") return; // Escape keeps its exit-to-menu semantics
    }
    requestPodiumWinnerCamSkip();
  }

  function installPodiumSkipListeners() {
    if (podiumSkipListenersOn) return;
    podiumSkipListenersOn = true;
    window.addEventListener("keydown", podiumSkipInputHandler, true);
    window.addEventListener("pointerdown", podiumSkipInputHandler, true);
  }

  function removePodiumSkipListeners() {
    if (!podiumSkipListenersOn) return;
    podiumSkipListenersOn = false;
    window.removeEventListener("keydown", podiumSkipInputHandler, true);
    window.removeEventListener("pointerdown", podiumSkipInputHandler, true);
  }

  /** Polls gamepads for a fresh any-button press during the winner cam (rising edge only). */
  function pollPodiumGamepadSkip() {
    let pressed = false;
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad?.connected) continue;
      for (const b of pad.buttons) {
        if (b?.pressed) { pressed = true; break; }
      }
      if (pressed) break;
    }
    if (pressed && !podiumGamepadButtonHeld) requestPodiumWinnerCamSkip();
    podiumGamepadButtonHeld = pressed;
  }

function cinematicArena() {
  const level = getCurrentLevelId();
  return level === "testArena" && isCheckoutPreview() ? "lastCheckout"
    : level === "testArena" && isSlickrockPreview() ? "slickrockDivide" : level;
}

/** Use the local GO time. A null time holds the first pose during the Solo loading fade. */
function beginRoundFlyover(startsAtLocalMs) {
  replayRecorder.reset();
  // * PERF-WARM (§4): the round-start freeze lands AFTER carts-ready, on the first live
  // * render at this fly-over pose — outside every warm.* span. Arm the render probe so
  // * the next few frames' composer.render() is timed as `render.roundStart`; an F8
  // * longframe on those frames then names the render as the freeze owner.
  armRoundStartRenderProbe(8);
  CameraMod.beginCinematicCountdown(camera, resolveCinematicCountdownOverrides(), cinematicArena(), startsAtLocalMs);
}

/**
 * World position of the winning cart (arena center fallback for draws / missing bodies).
 * @returns {{ x: number, y: number, z: number }}
 */
function getWinnerWorldPos() {
  const winnerIdx = GameState.getRoundState().winnerSlotIndex;
  if (winnerIdx === "draw" || !Number.isFinite(winnerIdx)) return { x: 0, y: 0, z: 0 };
  const winnerCart = getAllCartsRef()?.[winnerIdx];
  if (winnerCart?.body) {
    const t = winnerCart.body.translation();
    return { x: t.x, y: t.y, z: t.z };
  }
  if (winnerCart?.mesh) {
    const p = winnerCart.mesh.position;
    return { x: p.x, y: p.y, z: p.z };
  }
  return { x: 0, y: 0, z: 0 };
}

/**
 * Starts the post-game winner camera once per match and fires victory/defeat VO.
 * Idempotent for a given `startedAtMs:winner` key.
 */
function beginPodiumPresentation() {
  const rs = GameState.getRoundState();
  const key = `${rs.startedAtMs}:${rs.winnerSlotIndex}`;
  if (getCupMatch()?.boss) return beginBossFinish(key);
  if (podiumCameraKey === key) {
    // * Mode may have been cleared — re-arm without resetting the timer.
    if (CameraMod.getCameraMode(camera) !== CameraMod.CameraMode.CINEMATIC_PODIUM) {
      CameraMod.beginCinematicPodium(camera, getWinnerWorldPos());
    } else {
      CameraMod.setCinematicPodiumTarget(camera, getWinnerWorldPos());
    }
    return;
  }
  podiumCameraKey = key;
  // * SD-WIN-CREDIT-1: endRound() is the latch's only writer and runs host-only,
  // * capturing the flag before it clears the live one. Non-hosts reach the podium
  // * via the MSG.round phase watcher while their mirrored isSuddenDeath is still
  // * true (the payload's false applies only after onEnterPodium fires) — capture
  // * it here or guest SD wins never credit the Clutch Winner daily / redMirror.
  if (!Netcode.getIsHost()) {
    lastRoundEndedInSuddenDeath = GameState.getRoundState().isSuddenDeath;
  }
  podiumPhaseEnteredAtMs = performance.now();
  updateFinishMusic(0);
  stopSfx("podiumReceipt", podiumSound);
  podiumSound = null;
  podiumCue = null;
  podiumConfettiFiredKey = null;
  // One fresh press advances one local shot. Never send a skip to the room.
  podiumWinnerCamSkipped = false;
  podiumGamepadButtonHeld = true;
  installPodiumSkipListeners();
  CameraMod.beginCinematicPodium(camera, getWinnerWorldPos());

  victoryPodium?.dispose();
  victoryPodium = null;
  replay?.dispose();
  replaySkipped = false;
  replay = createMatchReplay(scene, camera, cinematicArena(), getAllCartsRef(), Netcode.getNetSlots(), podiumReplay());
  const mode = detectGameMode();
  const online = mode === "quickplay" || mode === "friends";
  const filmMs = replay ? MATCH_REPLAY_MS : 0;
  replayDeadline = online && replay ? podiumPhaseEnteredAtMs + filmMs + 500 : 0;
  const presentationMs = CameraMod.PODIUM_WINNER_CAM_MS + filmMs;
  if (Netcode.getIsHost()) {
    // The host timer also works while the host tab is hidden. Local skips
    // must not shorten the guests' film or their results window.
    maybeScheduleAutoContinuePodium(presentationMs);
  } else if (online) {
    clientPodiumAutoContinueDeadlineMs = podiumPhaseEnteredAtMs + presentationMs + (mode === "friends" ? 10000 : 5000);
  }
  if (replay) stopAnnouncer();
  else startVictoryShot(rs, false);
}

// The duel has its own ending. Hold on the last hit from the driving view.
function beginBossFinish(key) {
  if (podiumCameraKey === key) return;
  podiumCameraKey = key;
  podiumPhaseEnteredAtMs = performance.now();
  updateFinishMusic(0);
  stopAnnouncer();
}

function startVictoryShot(rs, fromReplay) {
  const localIndex = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
  victoryPodium = createVictoryPodium(scene, camera, cinematicArena(), rs.winnerSlotIndex, localIndex, fromReplay);

  if (lastPodiumCelebratedRound !== rs.startedAtMs) {
    lastPodiumCelebratedRound = rs.startedAtMs;
    // * SPECTATOR-ANNOUNCER-1: hard-silence in-flight callouts ("10 SECONDS" /
    // * new_leader) for everyone on podium entry. Draw already did this so the
    // * podium opened clean; extend to decided podiums (winner / loser / spectator).
    // * Must stay inside this once-per-round gate and before the winner/draw
    // * split — the function re-runs every podium frame, and victory/defeat fire
    // * after this stop. stopAnnouncer does not reset _firedOnce / cooldowns.
    if (!fromReplay) stopAnnouncer();
    const celebrationWinner = rs.winnerSlotIndex;
    if (celebrationWinner !== "draw" && typeof celebrationWinner === "number") {
      const isLocalWinner = localIndex >= 0 && celebrationWinner === localIndex;
      // * Participated but didn't win — defeat is its own quieter beat: no winner-confetti,
      // * no crowd roar. Spectators (localIndex < 0) still see the full celebration.
      const isLocalLoser = localIndex >= 0 && !isLocalWinner;
      if (isLocalWinner) {
        announce("victory");
      } else if (isLocalLoser) {
        announce("defeat");
      }
      if (!isLocalLoser) {
        // * Victory roar on the match's single peak beat — every arena. (The frequent
        // * KO-time cheer stays Classic-only in onLocalKillConfirm/onArenaKoFlash.)
        SfxSynth.playCrowdCheer(1);
        ArenaAmbience.bumpCrowdExcitement(1);
      }
    }
  }
}

function clearPodiumPresentation() {
  stopSfx("podiumReceipt", podiumSound);
  podiumSound = null;
  podiumCue = null;
  replay?.dispose();
  replay = null;
  replaySkipped = false;
  replayDeadline = 0;
  victoryPodium?.dispose();
  victoryPodium = null;
  podiumCameraKey = null;
  podiumPhaseEnteredAtMs = 0;
  podiumConfettiFiredKey = null;
  podiumWinnerCamSkipped = false;
  lastPodiumCelebratedRound = null;
  removePodiumSkipListeners();
  if (CameraMod.getCameraMode(camera) === CameraMod.CameraMode.CINEMATIC_PODIUM) {
    CameraMod.endCinematicCountdown(camera);
  }
  // * When leaving podium for a new round / lobby (not a mid-round podium rejection),
  // * reset per-round latches so non-host guests don't carry stale PB / SD / challenge state.
  if (GameState.getRoundState().phase !== "running") {
    setIsNewPersonalBest(false);
    lastRoundEndedInSuddenDeath = false;
    snapshotChallengesAtRoundStart();
  }
}

function updateResultsOverlay() {
  const resultsUi = getResultsUi();
    if (!resultsUi) return;
  const { overlay, panel, title, verdict, finalScores, receipt, playAgain, mainMenuBtn } = resultsUi;
  const roundState = GameState.getRoundState();
  if (roundState.phase === "podium") {
    // * Ensure host + all clients share the same winner-cam presentation path.
    beginPodiumPresentation();
    const duel = getCupMatch();
    if (duel?.boss) {
      overlay.style.display = "none";
      overlay.style.pointerEvents = "none";
      const held = performance.now() - podiumPhaseEnteredAtMs;
      if (held < (duel.outcome === "victory" ? BOSS_KO_HOLD_MS : BOSS_LOSS_HOLD_MS)) return;
      // Finish this frame before dismantling the arena.
      queueMicrotask(() => {
        if (getCupMatch() === duel && GameState.getRoundState().phase === "podium") deps.finishCupRound();
      });
      return;
    }

    // * Hold the opaque results UI until the pure winner camera shot finishes —
    // * or the player skips it with any fresh input (keyboard/mouse/touch via
    // * listeners, gamepad via the per-frame rising-edge poll below).
    let camElapsed = podiumPhaseEnteredAtMs > 0
      ? performance.now() - podiumPhaseEnteredAtMs
      : 0;
    if (replay) {
      pollPodiumGamepadSkip();
      if (!replaySkipped && camElapsed < MATCH_REPLAY_MS) {
        overlay.style.display = "none";
        overlay.style.pointerEvents = "none";
        replay.update(camElapsed, deps.getReplayWorld?.());
        return;
      }
      replay.dispose();
      replay = null;
      // Preserve elapsed time if a suspended tab wakes after the entire film.
      camElapsed = replaySkipped ? 0 : Math.max(0, camElapsed - MATCH_REPLAY_MS);
      podiumPhaseEnteredAtMs = performance.now() - camElapsed;
      startVictoryShot(roundState, true);
    }
    if (camElapsed < CameraMod.PODIUM_WINNER_CAM_MS && !podiumWinnerCamSkipped) {
      pollPodiumGamepadSkip();
    }
    victoryPodium?.update(camElapsed, podiumWinnerCamSkipped, getAllCartsRef(), Netcode.getNetSlots(), GameState.getRoundScores());
    // Each client can skip either shot. Keep the sound tied to this client's
    // reveal and print the receipt only once, even if scores refresh.
    if (!podiumCue && !podiumWinnerCamSkipped && camElapsed < 250) {
      podiumCue = "reveal";
      podiumSound = playSfx("podiumReceipt", "reveal");
    }
    if (camElapsed < CameraMod.PODIUM_WINNER_CAM_MS && !podiumWinnerCamSkipped) {
      if (overlay.style.display !== "none") {
        cancelResultsAnimations(overlay);
        overlay.style.display = "none";
        overlay.style.pointerEvents = "none";
      }
      return;
    }
    removePodiumSkipListeners();
    if (podiumCue !== "print") {
      podiumCue = "print";
      stopSfx("podiumReceipt", podiumSound);
      podiumSound = playSfx("podiumReceipt", "print");
    }

    overlay.style.display = "flex";
    overlay.style.pointerEvents = "auto";
    const mySlotIdx = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
    const isLocalWinner = mySlotIdx >= 0 && roundState.winnerSlotIndex === mySlotIdx;
    // * Once per podium — record podium-only challenges BEFORE reading getEarned() and
    // * stamping lastResultsOverlayKey so a Sudden Death / Untouchable Store Credit payout
    // * does not immediately miss the key on the next frame and restart podium animations.
    const challengeRoundKey = `${roundState.startedAtMs}:${roundState.winnerSlotIndex}`;
    if (isLocalWinner && podiumChallengesRecordedKey !== challengeRoundKey) {
      podiumChallengesRecordedKey = challengeRoundKey;
      if (lastRoundEndedInSuddenDeath) {
        ChallengeTracker.record(PROGRESSION_EVENTS.SUDDEN_DEATH_WIN);
      }
      const localCart = localCartForConnId();
      // * "Win without spilling": hasSpilled is per-life (reset on respawn), so a fall
      // * mid-round must also disqualify — localDeaths accumulates for the whole round.
      if (localCart && !localCart.hasSpilled && getMatchStats().localDeaths === 0) {
        ChallengeTracker.record(PROGRESSION_EVENTS.UNTOUCHABLE);
      }
    }

    const isHost = Netcode.getIsHost();
    const scores = GameState.getRoundScores() || {};
    const stats = getPersonalStats();
    if (
      lastResultsOverlayKey?.winner === roundState.winnerSlotIndex
      && lastResultsOverlayKey?.s0 === (scores[0] ?? 0)
      && lastResultsOverlayKey?.s1 === (scores[1] ?? 0)
      && lastResultsOverlayKey?.s2 === (scores[2] ?? 0)
      && lastResultsOverlayKey?.s3 === (scores[3] ?? 0)
      && lastResultsOverlayKey?.hist === getMatchHistory().length
      && lastResultsOverlayKey?.unlockCount === roundUnlocks.size
      && lastResultsOverlayKey?.earned === getEarned()
      && lastResultsOverlayKey?.host === isHost
      && lastResultsOverlayKey?.matches === stats.matches
      && lastResultsOverlayKey?.wins === stats.wins
      && lastResultsOverlayKey?.totalPoints === stats.totalPoints
      && lastResultsOverlayKey?.solo === (stats.soloGames ?? 0)
      && lastResultsOverlayKey?.endReason === roundState.endReason
    ) {
      maybeScheduleAutoContinuePodium();
      updatePlayAgainCountdownLabel(playAgain);
      return;
    }
    lastResultsOverlayKey = {
      winner: roundState.winnerSlotIndex,
      s0: scores[0] ?? 0,
      s1: scores[1] ?? 0,
      s2: scores[2] ?? 0,
      s3: scores[3] ?? 0,
      hist: getMatchHistory().length,
      unlockCount: roundUnlocks.size,
      earned: getEarned(),
      host: isHost,
      matches: stats.matches,
      wins: stats.wins,
      totalPoints: stats.totalPoints,
      solo: stats.soloGames ?? 0,
      endReason: roundState.endReason ?? null,
    };

    // * Local-outcome treatment: a defeat gets a desaturated, un-celebrated panel; a win
    // * keeps the bright party. Classes drive results.css; spectators (mySlotIdx < 0) get
    // * neither and see the normal winner celebration.
    const isLocalLoser = mySlotIdx >= 0
      && typeof roundState.winnerSlotIndex === "number"
      && roundState.winnerSlotIndex !== mySlotIdx;
    overlay.classList.toggle("results-defeat", isLocalLoser);
    overlay.classList.toggle("results-victory", isLocalWinner);

    // * Once per podium presentation, when the results panel actually appears: the
    // * Only winners and spectators get the confetti shower.
    const confettiKey = `${roundState.startedAtMs}:${roundState.winnerSlotIndex}`;
    if (podiumConfettiFiredKey !== confettiKey) {
      podiumConfettiFiredKey = confettiKey;
      const celebrationWinner = roundState.winnerSlotIndex;
      if (!isLocalLoser && celebrationWinner !== "draw" && typeof celebrationWinner === "number") {
        const winnerCss = displayCssColorForSlot(Netcode.getNetSlots()[celebrationWinner]);
        spawnResultsConfetti(overlay, [winnerCss, "#ff2bd6", "#22e6ff", "#ffe53d", "#ffffff"]);
      }
    }

    // * PODIUM-FOCUS-1: a real `disabled` attribute drops a control out of
    // * gamepadNav's focusables (isElementVisible rejects disabled elements),
    // * leaving MAIN MENU as a guest's only pad-reachable podium button — a
    // * guest mashing A through the rematch window would silently leave the
    // * room. Guests instead get a focusable-but-inert rematch target: enabled
    // * so the pad lands on it, dimmed (.cc-btn--disabled) + aria-disabled so
    // * it reads as non-actionable, and the guarded onHostPlayAgainClick
    // * swallows the press. Host behavior is unchanged.
    playAgain.disabled = false;
    if (!overlay.contains(document.activeElement)) playAgain.focus({ preventScroll: true });
    playAgain.classList.toggle("cc-btn--disabled", !isHost);
    if (isHost) {
      playAgain.removeAttribute("aria-disabled");
      playAgain.textContent = getCupMatch() ? "STANDINGS" : "PLAY AGAIN";
    } else {
      // * Arm a local auto-continue estimate so non-hosts see a countdown, not a
      // * dead "WAITING FOR HOST…" with no sense of when the next round starts.
      const mode = detectGameMode();
      if (
        (mode === "quickplay" || mode === "friends")
        && !clientPodiumAutoContinueDeadlineMs
      ) {
        const delayMs = mode === "friends" ? 10000 : 5000;
        clientPodiumAutoContinueDeadlineMs = performance.now() + delayMs;
      }
      playAgain.setAttribute("aria-disabled", "true");
      playAgain.innerHTML = `<span style="opacity:.8;margin-right:6px;">${svgIcon("host", { label: "Host" })}</span>WAITING FOR HOST…`;
    }

    const slotDisplayName = (slotIndex) => Netcode.getNetSlots()[slotIndex]?.name || `P${slotIndex + 1}`;

    // The stage announces the winner. Keep the full verdict, including a tiebreak.
    const winnerIdx = roundState.winnerSlotIndex;
    if (winnerIdx === "draw") {
      verdict.textContent = "DRAW";
      title.style.setProperty("--title-glow", "#ffe53d");
    } else {
      const idx = Number.isFinite(winnerIdx) ? winnerIdx : null;
      if (idx != null) {
        const score = scores[idx] != null ? scores[idx] : 0;
        let maxScore = 0;
        let tiedAtTop = 0;
        for (let ti = 0; ti < 4; ti += 1) {
          const ts = Number(scores[ti] ?? 0);
          if (ts > maxScore) maxScore = ts;
        }
        for (let ti = 0; ti < 4; ti += 1) {
          if (Number(scores[ti] ?? 0) === maxScore) tiedAtTop += 1;
        }
        const tieSuffix = tiedAtTop > 1 ? " (TIEBREAK)" : "";
        verdict.textContent = `${slotDisplayName(idx)} wins — ${score} pts${tieSuffix}`;
        title.style.setProperty("--title-glow", displayCssColorForSlot(Netcode.getNetSlots()[idx]));
      } else {
        verdict.textContent = "ROUND COMPLETE";
        title.style.setProperty("--title-glow", "#ffffff");
      }
    }

    finalScores.replaceChildren();
    /** @type {Array<{ row: HTMLElement, valEl: HTMLElement, score: number, isWinner: boolean, badge: HTMLElement | null, format?: (n: number) => string }>} */
    const scoreRows = [];
    // * Winner pinned first explicitly — under Sudden Death they can
    // * hold a lower score than a fallen rival, so score-desc alone isn't enough.
    const rankedSlots = rankPodiumSlots(winnerIdx, scores);
    if (victoryPodium) {
      const rank = rankedSlots.indexOf(mySlotIdx);
      const placed = rank >= 0 && typeof winnerIdx === "number";
      if (rank < 0) {
        resultsUi.kicker.textContent = "FINAL STANDINGS";
      } else {
        if (getIsNewPersonalBest()) showStamp(resultsUi.kicker, "best", 180);
        else resultsUi.kicker.textContent = slotDisplayName(mySlotIdx).toUpperCase();
        resultsUi.kicker.append("  /  " + (scores[mySlotIdx] ?? 0) + " PTS");
      }
      title.textContent = placed ? ["VICTORY", "2ND PLACE", "3RD PLACE", "4TH PLACE"][rank]
        : winnerIdx === "draw" ? "DRAW" : "ROUND COMPLETE";
      title.style.setProperty("--title-glow", isLocalWinner ? "#ffe53d" : "#fff9ef");
      if (winnerIdx === "draw") verdict.textContent = "NO WINNER";
    } else {
      title.textContent = "THE STORE IS NOW CLOSED";
      resultsUi.kicker.textContent = "◆ ATTENTION SHOPPERS";
    }
    // * 7g podium — one column per slot, block height by finish (design ratios
    // * 250/170/120/80 scaled to the panel). Winner reads magenta + crown, the
    // * local player cyan, everyone else a hairline.
    const PODIUM_HEIGHTS = [250, 170, 120, 80];
    const RANK_LABELS = ["1st", "2nd", "3rd", "4th"];
    const myPodiumSlotIdx = Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
    rankedSlots.forEach((i, rank) => {
      const s = scores[i] != null ? scores[i] : 0;
      const netSlot = Netcode.getNetSlots()[i];
      const col = document.createElement("div");
      col.className = "results-podium-col";
      const isWinner = winnerIdx !== "draw" && winnerIdx === i;
      if (isWinner) col.classList.add("is-winner");
      if (i === myPodiumSlotIdx) col.classList.add("is-you");
      col.style.setProperty("--slot-glow", displayCssColorForSlot(netSlot));
      col.style.setProperty("--podium-h", `${PODIUM_HEIGHTS[rank] ?? 48}px`);

      const cap = document.createElement("div");
      cap.className = "results-podium-cap";

      // * Same resolver as the HUD roster: NPCs get their personality emblem,
      // * humans the cart-color shopper glyph.
      const emblemInfo = emblemForSlot(netSlot);
      if (emblemInfo) {
        const emblemEl = document.createElement("span");
        emblemEl.className = "results-podium-emblem";
        emblemEl.innerHTML = svgIcon(emblemInfo.icon, { label: emblemInfo.label });
        emblemEl.style.color = emblemInfo.color;
        cap.appendChild(emblemEl);
      }

      // * Slot identity mark for humans only — the podium keeps the seat shape
      // * the HUD showed all round, so "who ended where" reads without hue.
      const podiumSlotMark = netSlot?.kind === "human" ? slotGlyphForIndex(i) : null;
      if (podiumSlotMark) {
        const slotGlyphEl = document.createElement("span");
        slotGlyphEl.className = "results-podium-slot";
        slotGlyphEl.innerHTML = svgIcon(podiumSlotMark.icon, { label: podiumSlotMark.label });
        slotGlyphEl.style.color = emblemInfo?.color || "#f2ede4";
        slotGlyphEl.title = podiumSlotMark.label.charAt(0) + podiumSlotMark.label.slice(1).toLowerCase();
        cap.appendChild(slotGlyphEl);
      }

      const nameEl = document.createElement("span");
      nameEl.className = "results-score-name results-podium-name";
      nameEl.textContent = slotDisplayName(i);

      // * 7g: the cyan YOU pill next to your own name — the podium's cyan block
      // * border alone doesn't say which cart was yours.
      if (i === myPodiumSlotIdx) {
        const youPill = document.createElement("span");
        youPill.className = "results-you-pill";
        youPill.textContent = "YOU";
        nameEl.appendChild(youPill);
      }

      if (i === myPodiumSlotIdx && getIsNewPersonalBest()) {
        const pbBadge = document.createElement("span");
        pbBadge.className = "pb-badge";
        pbBadge.textContent = "NEW PB!";
        nameEl.appendChild(pbBadge);
      }

      let winnerBadge = null;
      if (isWinner) {
        winnerBadge = document.createElement("span");
        winnerBadge.className = "results-winner-badge";
        // * Purpose-built sticker crown (icons.js), not the OS emoji — matches
        // * the HUD leader pip and colors to gold via .results-winner-badge CSS.
        winnerBadge.innerHTML = svgIcon("crown", { label: "Winner", size: "1.15em" });
        cap.prepend(winnerBadge);
      }
      cap.appendChild(nameEl);

      const block = document.createElement("div");
      block.className = "results-podium-block";

      const rankEl = document.createElement("span");
      rankEl.className = "results-podium-rank";
      rankEl.textContent = String(rank + 1);

      const valEl = document.createElement("span");
      valEl.className = "results-score-val";
      const rankLabel = RANK_LABELS[rank] ?? `${rank + 1}th`;
      const formatScore = (n) => `${rankLabel} · ${Math.round(n)} PTS`;
      valEl.textContent = formatScore(s);

      block.appendChild(rankEl);
      block.appendChild(valEl);
      col.appendChild(cap);
      col.appendChild(block);
      finalScores.appendChild(col);
      scoreRows.push({ row: col, valEl, score: s, isWinner, badge: winnerBadge, format: formatScore });
    });

    // ── Match receipt (7g) — this round's till slip, existing stats only ──
    /** @type {HTMLElement[]} */
    const receiptLines = [];
    let receiptTotal = null;
    if (receipt) {
      receipt.replaceChildren();
      const snap = snapshotMatchStats();
      const bestTier = Math.max(combatSummary.bestTier, snap.maxComboTier);
      const comboLabel = bestTier ? CONFIG.combo.tiers[bestTier].multiplier.toFixed(1) + "×" : "—";
      const myScore = myPodiumSlotIdx >= 0 ? Number(scores[myPodiumSlotIdx] ?? 0) : 0;

      const hd = document.createElement("div");
      hd.className = "results-receipt-hd";
      hd.textContent = "— MATCH RECEIPT —";
      receipt.appendChild(hd);
      receiptLines.push(hd);

      // * EXPRESS LANE HELD is deliberately absent — nothing tracks it (see plan
      // * 7g); leaderDowns rides along only when the player actually earned one.
      /** @type {Array<[string, string]>} */
      const lines = [
        ["BODIES", String(snap.localKos)],
        ["SPILLS CAUSED", String(snap.localSpills)],
        ["BEST COMBO", comboLabel],
        ["TIMES BODIED", String(snap.localDeaths)],
      ];
      if (combatSummary.assists) lines.push(["ASSISTS", String(combatSummary.assists)]);
      if (snap.leaderDowns > 0) lines.push(["LEADER DOWNS", String(snap.leaderDowns)]);
      if (snap.criticalKos > 0) lines.push(["CRITICALS", String(snap.criticalKos)]);

      for (const [label, value] of lines) {
        const line = document.createElement("div");
        line.className = "results-receipt-line";
        const lbl = document.createElement("span");
        lbl.className = "results-receipt-lbl";
        lbl.textContent = label;
        const val = document.createElement("span");
        val.className = "results-receipt-val";
        val.textContent = value;
        line.appendChild(lbl);
        line.appendChild(val);
        receipt.appendChild(line);
        receiptLines.push(line);
      }

      // * Challenges finished DURING this round — diffed against the snapshot
      // * taken at countdown, so an objective completed last week never prints.
      // * Empty case: omit the line entirely (no DOM, no stagger slot) — bare
      // * "CHALLENGE" + "—" read as placeholder junk (FV-RESULTS-1).
      const chNow = challengeStore.getState();
      const completedThisMatch = [...(chNow.dailyChallenges || []), ...(chNow.weeklyChallenges || [])]
        .filter((c) => c?.isComplete && !challengesCompleteAtRoundStart.has(c.id))
        .map((c) => CHALLENGE_POOL.find((meta) => meta.id === c.id)?.title)
        .filter(Boolean);
      const challengePay = getEarned() - earnedAtRoundStart - roundPay;
      for (const { label, rewards } of [
        { label: "CHALLENGE COMPLETE", rewards: completedThisMatch },
        { label: "UNLOCKED", rewards: [...roundUnlocks] },
        { label: "STORE CREDIT", rewards: [
          roundPay && `+${roundPay}`, challengePay > 0 && `+${challengePay} CHALLENGE`,
        ].filter(Boolean) },
      ]) {
        if (!rewards.length) continue;
        const challengeLine = document.createElement("div");
        challengeLine.className = "results-receipt-line results-receipt-challenge is-complete";
        const chLbl = document.createElement("span");
        chLbl.className = "results-receipt-lbl";
        chLbl.textContent = label;
        const chVal = document.createElement("span");
        chVal.className = "results-receipt-val";
        chVal.textContent = rewards.join("  ·  ");
        challengeLine.appendChild(chLbl);
        challengeLine.appendChild(chVal);
        receipt.appendChild(challengeLine);
        receiptLines.push(challengeLine);
      }

      const total = document.createElement("div");
      total.className = "results-receipt-line results-receipt-total";
      const totalLbl = document.createElement("span");
      totalLbl.className = "results-receipt-lbl";
      totalLbl.textContent = "TOTAL";
      const totalVal = document.createElement("span");
      totalVal.className = "results-receipt-val";
      totalVal.textContent = `${myScore} PTS`;
      receiptTotal = { element: totalVal, score: myScore };
      total.appendChild(totalLbl);
      total.appendChild(totalVal);
      receipt.appendChild(total);
      receiptLines.push(total);

      const barcode = document.createElement("div");
      barcode.className = "results-receipt-barcode";
      barcode.setAttribute("aria-hidden", "true");
      receipt.appendChild(barcode);
      showStamp(barcode, "receipt", 940);

      // ! `data-nav-skip` is load-bearing: PODIUM-FOCUS-1 requires every
      // ! pad-reachable podium target to be safe to mash, and this one leaves
      // ! the page (backgrounding a host mid-rematch).
      const feedback = document.createElement("a");
      feedback.className = "results-receipt-feedback";
      feedback.href = FEEDBACK_FORM_URL;
      feedback.target = "_blank";
      feedback.rel = "noopener noreferrer";
      feedback.dataset.navSkip = "1";
      feedback.textContent = "LEAVE FEEDBACK ↗";
      receipt.appendChild(feedback);
      receiptLines.push(feedback);
    }

    animateResultsPodiumShow({
      overlay,
      panel,
      title,
      verdict,
      // Keep the accessible standings without a second count-up over the stage.
      scoreRows: victoryPodium ? [] : scoreRows,
      receiptLines, receiptTotal,
      playAgain,
      mainMenuBtn,
    });

    maybeScheduleAutoContinuePodium();
    updatePlayAgainCountdownLabel(playAgain);
  } else {
    clearAutoContinuePodiumTimeout();
    autoContinuePodiumKey = null;
    lastResultsOverlayKey = null;
    clearPodiumPresentation();
    cancelResultsAnimations(overlay);
    animateResultsDismiss(overlay, panel);
  }
}

function startRunningAt(startedAtMs) {
  // * DEMOTE-COUNTDOWN-1: a demoted client must not locally flip itself to
  // * running ~a clock-skew early (startCountdown/resumeCountdownAsNewHost
  // * already guard with isHost; this entry point did not).
  if (!Netcode.getIsHost()) return;
  runningCupAttempt = getCupMatch()?.id ?? null;
  if (runningCupAttempt) {
    resetCupIncidents(runningCupAttempt);
    const roster = getAllCartsRef();
    const cup = getCupMatch();
    const opening = cup.chapter !== 2 && cup.matchIndex === 0 && !cup.retry;
    markCupRivals(roster, Netcode.getNetSlots(), opening, cup.matchIndex);
    for (const cart of roster ?? []) prepareCupProps(cart);
  }
  setIsNewPersonalBest(false);
  cancelLastCartStandingFinish();
  GameState.setRoundEndReason(null);
  // * INPUT-LOCK-1: cap-200 late host skips startCountdown — still drop stale remotes.
  Netcode.clearHostRemoteInputs();
  syncRoundPhase("running");
  refreshHiddenHostLifecycle();
  gameCtx.slowMo.active = false;
  GameState.setRoundStartedAtMs(startedAtMs);
  GameState.setRoundScores({ 0: 0, 1: 0, 2: 0, 3: 0 });
  GameState.setRoundWinnerSlotIndex(null);
  Netcode.sendHostRound();
  updateTouchControlsVisibility();
  CameraMod.endCinematicCountdown(camera);
}

function clearRoundCountdownTimeout() {
  if (roundCountdownTimeoutId != null) {
    clearTimeout(roundCountdownTimeoutId);
    roundCountdownTimeoutId = null;
  }
}

function startCountdown(startsAtLocalMs = getRoundClockNowMs() + CONFIG.round.countdownMs) {
  if (!Netcode.getIsHost()) return;
  if (GameState.getRoundState().phase === "running") return;
  // * INPUT-LOCK-1: last-round W/boost must not sit in the applied map through 3-2-1.
  Netcode.clearHostRemoteInputs();
  setIsNewPersonalBest(false);
  cancelLastCartStandingFinish();
  GameState.setRoundEndReason(null);
  clearPodiumEndLatch();
  clearRoundCountdownTimeout();
  // * Fresh match-stat spine for the receipt this round.
  resetMatchStats();
  snapshotChallengesAtRoundStart();
  setMatchStatsLocalSlot(Netcode.strictSlotIndexForConn(Netcode.getYouConnId()));
  syncRoundPhase("countdown");
  refreshHiddenHostLifecycle();
  gameCtx.slowMo.active = false;
  GameState.setRoundCountdownStartedAtMs(startsAtLocalMs - CONFIG.round.countdownMs);
  GameState.setRoundScores({ 0: 0, 1: 0, 2: 0, 3: 0 });
  GameState.setRoundWinnerSlotIndex(null);
  GameState.setRoundStartedAtMs(0);

  if (Array.isArray(getAllCartsRef())) {
    for (let i = 0; i < getAllCartsRef().length; i += 1) {
      teleportCartToSpawn(i);
    }
  }

  Netcode.sendHostRound();
  roundCountdownTimeoutId = setTimeout(() => {
    roundCountdownTimeoutId = null;
    if (GameState.getRoundState().phase === "countdown") startRunningAt(startsAtLocalMs);
  }, Math.max(0, startsAtLocalMs - getRoundClockNowMs()));
  beginRoundFlyover(startsAtLocalMs);
}

/**
 * * Fallback when promoted to host mid-countdown (e.g. prior host disconnected).
 * * Completes the in-flight countdown window; server reset + game_start is preferred
 * * when deployed but this keeps older servers and message-order races un-stuck.
 */
function resumeCountdownAsNewHost() {
  if (!Netcode.getIsHost()) return;
  const roundState = GameState.getRoundState();
  if (roundState.phase !== "countdown") return;

  clearRoundCountdownTimeout();
  const now = getRoundClockNowMs();
  const hasAnchor = Number(roundState.countdownStartedAtMs) > 0;
  const rawStartsAtMs = hasAnchor
    ? roundState.countdownStartedAtMs + CONFIG.round.countdownMs
    : now + CONFIG.round.countdownMs;
  // * Clamp against prior-host clock skew (new host cannot stall longer than one full countdown).
  const delayMs = Math.min(CONFIG.round.countdownMs, Math.max(0, rawStartsAtMs - now));
  const startsAtLocalMs = now + delayMs;
  if (!hasAnchor || rawStartsAtMs - now > CONFIG.round.countdownMs) {
    GameState.setRoundCountdownStartedAtMs(startsAtLocalMs - CONFIG.round.countdownMs);
  }

  if (delayMs === 0) {
    if (GameState.getRoundState().phase === "countdown") startRunningAt(now);
    return;
  }

  // * Re-arm pregame fly-over if host migration interrupted the prior client's cam.
  beginRoundFlyover(startsAtLocalMs);
  Netcode.sendHostRound();
  roundCountdownTimeoutId = setTimeout(() => {
    roundCountdownTimeoutId = null;
    if (GameState.getRoundState().phase === "countdown") startRunningAt(startsAtLocalMs);
  }, delayMs);
}

function ensureSuddenDeathStateAsNewHost() {
  if (!Netcode.getIsHost()) return;
  const roundState = GameState.getRoundState();
  ensureSuddenDeathOnHostPromote({
    phase: roundState.phase,
    isSuddenDeath: roundState.isSuddenDeath,
    startedAtMs: roundState.startedAtMs,
    nowMs: getRoundClockNowMs(),
    durationMs: CONFIG.round?.durationMs ?? ROUND_DURATION_MS,
    scores: GameState.getRoundScores() || {},
    netSlots: Netcode.getNetSlots(),
    allCarts: getAllCartsRef(),
    fallYThreshold: CONFIG.fall.yThreshold,
    nowPerfMs: performance.now(),
    setSuddenDeath: GameState.setSuddenDeath,
    sendHostRound: () => Netcode.sendHostRound(),
    onCartOutOfPlay: stopChargeSfxForCart,
    doRespawn: Entities.doRespawn,
  });
}

function cancelLastCartStandingFinish() {
  if (roundPodiumTimeoutId != null) {
    clearTimeout(roundPodiumTimeoutId);
    roundPodiumTimeoutId = null;
  }
  gameCtx.slowMo.active = false;
}

function endRound(scoringSlot = null) {
  if (GameState.getRoundState().phase !== "running") return;
  // * ROUND-WEDGE-1 Phase B: after a server podium reject, gameFlow would re-enter
  // * here every frame. Latch is send-counted + time-gated retry (see podiumEndLatch).
  const endStartedAtMs = GameState.getRoundState().startedAtMs;
  const endNowMs = getRoundClockNowMs();
  if (!shouldAllowPodiumEnd(endStartedAtMs, endNowMs)) return;
  clearClutchSlowMoLatch();
  cancelLastCartStandingFinish();
  clearRoundCountdownTimeout();
  deps.setPendingMidRoundJoinRespawnConnId?.(null);
  resetArenaReactiveLights();
  // * A charge held across the round-end boundary must stop looping here, before
  // * anything downstream (cleanupSuddenDeathState/rematch resets) nulls the SFX id.
  stopAllChargeSfx();
  const suddenDeathActive = GameState.getRoundState().isSuddenDeath;
  // * Latch SD-at-end for the podium challenge block — endRound clears the live flag
  // * below (SD branch), so `sd_win` would otherwise never be creditable.
  lastRoundEndedInSuddenDeath = suddenDeathActive;
  if (suddenDeathActive) {
    // * Snapshot live SD + spectator state so a server podium-reject can restore it.
    const allCarts = getAllCartsRef() || [];
    pendingRejectedSuddenDeathSnapshot = {
      startedAtMs: endStartedAtMs,
      spectators: allCarts.map((cart) => (cart ? {
        cart,
        isSuddenDeathSpectator: Boolean(cart.isSuddenDeathSpectator),
        meshVisible: cart.mesh ? Boolean(cart.mesh.visible) : true,
        colliderEnabled: cart.collider?.isEnabled ? Boolean(cart.collider.isEnabled()) : true,
        bodyEnabled: cart.body?.isEnabled ? Boolean(cart.body.isEnabled()) : true,
        respawnAtMs: cart.respawnAtMs ?? null,
      } : null)),
    };
    // * Sudden Death winner — first to score wins instantly. A null slot here is the
    // * run-6 stalemate timeout: nobody forced a KO, resolve by the standard
    // * most-recent-scoring-hit tiebreak instead of hanging forever.
    GameState.setRoundEndReason("timer");
    const sdWinner = scoringSlot != null && Number.isFinite(scoringSlot)
      ? scoringSlot
      : GameState.pickTimerWinner(GameState.getRoundScores());
    GameState.setRoundWinnerSlotIndex(sdWinner);
    GameState.setSuddenDeath(false);
    cleanupSuddenDeathState(allCarts);
  } else {
    pendingRejectedSuddenDeathSnapshot = null;
    recordTimerResult(GameState);
  }
  // * PODIUM-DOUBLE-CREDIT-1: quickplay/friends wait for the validated MSG.round
  // * echo. Optimistic credit here survived a server reject and double-counted
  // * when the 150ms retry picked a different winner. Solo/testdrive have no
  // * server echo, so they keep the immediate write.
  const mode = detectGameMode();
  if (mode !== "quickplay" && mode !== "friends") {
    recordPodiumStats(/** @type {any} */ (GameState.getRoundState().winnerSlotIndex), GameState.getRoundScores());
  }
  HUD.clearFeed();
  syncRoundPhase("podium");
  prepareReplay(mode !== "friends" && mode !== "quickplay");
  beginPodiumPresentation();
  // * Count on send only — reject path must not also +1 (podiumEndLatch tests pin this).
  notePodiumEndSend(endStartedAtMs);
  Netcode.sendHostRound();
}

// * Wire Sudden Death win callback — addScore fires this on first score during SD.
// * CLUTCH-SLOMO-1: finite scorers defer through the gameFlow latch (~1.2s slow-mo
// * under the gameplay cam); the latch fires endRound. Null scorers end now.
GameState.setSuddenDeathWinCallback((scoringSlot) => {
  if (!deferSuddenDeathWin(scoringSlot, getRoundClockNowMs(), GameState.getRoundState().startedAtMs)) {
    endRound(scoringSlot);
  }
});

function clearAutoContinuePodiumTimeout() {
  if (autoContinuePodiumTimeoutId != null) {
    clearTimeout(autoContinuePodiumTimeoutId);
    autoContinuePodiumTimeoutId = null;
  }
  clientPodiumAutoContinueDeadlineMs = 0;
}

function currentPodiumAutoContinueKey() {
  return `${GameState.getRoundState().startedAtMs}:${GameState.getRoundState().winnerSlotIndex}:${getMatchHistory().length}`;
}

function maybeScheduleAutoContinuePodium(extraDelayMs = 0) {
  if (!Netcode.getIsHost() || GameState.getRoundState().phase !== "podium") return;
  const mode = detectGameMode();
  // * Friends parties get the auto-advance too (longer window — the host can still
  // * bail to the menu or change arenas before it fires). Kills post-match limbo.
  if (mode !== "quickplay" && mode !== "friends") return;
  const delayMs = (mode === "friends" ? 10000 : 5000) + Math.max(0, extraDelayMs);

  const key = currentPodiumAutoContinueKey();
  if (autoContinuePodiumTimeoutId != null || autoContinuePodiumKey === key) return;

  autoContinuePodiumKey = key;
  autoContinuePodiumDeadlineMs = performance.now() + delayMs;
  autoContinuePodiumTimeoutId = setTimeout(() => {
    autoContinuePodiumTimeoutId = null;
    if (!Netcode.getIsHost() || GameState.getRoundState().phase !== "podium") return;
    const modeNow = detectGameMode();
    if (modeNow !== "quickplay" && modeNow !== "friends") return;
    onHostPlayAgainClick();
  }, delayMs);
}

/**
 * Ticks rematch labels while auto-continue is armed:
 * host → "PLAY AGAIN (n)"; non-host → "STARTING IN (n)…" (local estimate).
 */
function updatePlayAgainCountdownLabel(playAgain) {
  if (!playAgain) return;
  if (Netcode.getIsHost()) {
    if (replayDeadline) {
      const remaining = replayDeadline - performance.now();
      playAgain.classList.toggle("cc-btn--disabled", remaining > 0);
      if (remaining > 0) {
        playAgain.setAttribute("aria-disabled", "true");
        playAgain.textContent = "REPLAY (" + Math.ceil(remaining / 1000) + ")";
        return;
      }
      playAgain.removeAttribute("aria-disabled");
      replayDeadline = 0;
    }
    if (autoContinuePodiumTimeoutId == null || !autoContinuePodiumDeadlineMs) return;
    const secs = Math.max(0, Math.ceil((autoContinuePodiumDeadlineMs - performance.now()) / 1000));
    const next = `PLAY AGAIN (${secs})`;
    if (playAgain.textContent !== next) playAgain.textContent = next;
    return;
  }
  if (!clientPodiumAutoContinueDeadlineMs) return;
  const secs = Math.max(0, Math.ceil((clientPodiumAutoContinueDeadlineMs - performance.now()) / 1000));
  const next = `STARTING IN (${secs})…`;
  if (playAgain.textContent !== next) playAgain.textContent = next;
}

/**
 * Solo/testdrive ESC: freeze round clock + countdown timeout so pause is real.
 * @param {boolean} open
 */
function handleSoloPauseOverlay(open) {
  const mode = detectGameMode();
  if (mode !== "solo" && mode !== "testdrive") {
    // * Teardown disconnects netcode (mode falls back to "quickplay") before hiding the
    // * ESC overlay — clear any latched solo pause state so it never leaks across sessions.
    if (!open) {
      soloPauseStartedAtMs = null;
      soloPauseCountdownRemainingMs = null;
    }
    return;
  }
  if (open) {
    if (soloPauseStartedAtMs != null) return;
    soloPauseStartedAtMs = getRoundClockNowMs();
    updateFinishMusic(0);
    updateWheelRoll(0);
    if (roundCountdownTimeoutId != null) {
      const state = GameState.getRoundState();
      const startsAt = (state.countdownStartedAtMs || 0) + CONFIG.round.countdownMs;
      soloPauseCountdownRemainingMs = Math.max(0, startsAt - getRoundClockNowMs());
      clearRoundCountdownTimeout();
    }
    return;
  }
  if (soloPauseStartedAtMs != null) {
    const delta = getRoundClockNowMs() - soloPauseStartedAtMs;
    soloPauseStartedAtMs = null;
    if (delta > 0) {
      const state = GameState.getRoundState();
      if (state.phase === "running" && state.startedAtMs > 0) {
        GameState.setRoundStartedAtMs(state.startedAtMs + delta);
      }
      if (state.phase === "countdown" && state.countdownStartedAtMs > 0) {
        GameState.setRoundCountdownStartedAtMs(state.countdownStartedAtMs + delta);
      }
      const intro = camera?.userData?.cinematicState?.intro;
      if (intro?.startsAtMs != null) intro.startsAtMs += delta;
      // * Run-6: the PA directive window rides performance.now(), not the round
      // * clock — shift it too or the chip drains/expires behind the Esc menu.
      shiftBlueLightTimersBy(delta);
      shiftDirectiveTimersBy(delta);
      shiftCargoLatchBy(delta);
    }
  }
  if (soloPauseCountdownRemainingMs != null) {
    const remaining = soloPauseCountdownRemainingMs;
    soloPauseCountdownRemainingMs = null;
    if (GameState.getRoundState().phase === "countdown" && Netcode.getIsHost()) {
      const startsAtLocalMs = getRoundClockNowMs() + remaining;
      roundCountdownTimeoutId = setTimeout(() => {
        roundCountdownTimeoutId = null;
        if (GameState.getRoundState().phase === "countdown") startRunningAt(startsAtLocalMs);
      }, remaining);
    }
  }
}

function onHostRestartRoundClick() {
  if (!Netcode.getIsHost()) return;
  const mode = detectGameMode();
  if (mode !== "solo" && mode !== "testdrive") return;
  const cup = getCupMatch();
  if (cup?.boss) restartBossRound(cup.id);
  clearClutchSlowMoLatch();
  cancelLastCartStandingFinish();
  clearRoundCountdownTimeout();
  gameCtx.slowMo.active = false;
  lastResultsOverlayKey = null;
  clearPodiumPresentation();
  GameState.setRoundEndReason(null);
  Netcode.resetClientPredictionState();
  stopAllChargeSfx();
  resetAiStallWatchdog();
  Entities.rematchResetWorld();
  GameState.setSuddenDeath(false);
  cleanupSuddenDeathState(getAllCartsRef() || []);
  HUD.clearFeed();
  // * startCountdown bails on phase==="running" (double-start guard). Solo pause
  // * never leaves running, so drop to lobby first — same seam the old rematch
  // * reuse needed, without sending playAgain or rotating arenas.
  syncRoundPhase("lobby");
  clearPodiumEndLatch();
  GameState.setRoundStartedAtMs(0);
  startCountdown(getRoundClockNowMs() + CONFIG.round.countdownMs);
  if (GameState.getRoundState().phase === "countdown") {
    HUD.retainCurrentRound();
  }
}

function onHostPlayAgainClick() {
  if (!Netcode.getIsHost()) return;
  if (performance.now() < replayDeadline) return;
  // * Guard against double-click or Enter/Space during the 120ms results dismiss fade.
  if (GameState.getRoundState().phase !== "podium") return;
  const mode = detectGameMode();
  // * Re-entrancy guard (quickplay + friends): both modes auto-continue
  // * (maybeScheduleAutoContinuePodium) and can double-fire click + auto-continue.
  // * A suppressed second call must not adopt+broadcast a SECOND next arena while
  // * rotateLoadedArenaInPlace no-ops on the in-flight flag — host on arena A,
  // * everyone else on arena B. Checked BEFORE the world-reset side effects below:
  // * the suppressed call must not re-run rematchResetWorld mid-collider-rebuild
  // * (it would broadcast spawn poses computed against the outgoing arena's ring).
  const rotatesArena = mode === "quickplay" || mode === "friends";
  if (rotatesArena && getArenaRotationInFlight()) {
    autoContinuePodiumKey = null;
    maybeScheduleAutoContinuePodium(500);
    return;
  }
  pendingRejectedSuddenDeathSnapshot = null;
  clearClutchSlowMoLatch();
  cancelLastCartStandingFinish();
  autoContinuePodiumKey = currentPodiumAutoContinueKey();
  clearAutoContinuePodiumTimeout();
  clearRoundCountdownTimeout();
  gameCtx.slowMo.active = false;
  lastResultsOverlayKey = null;
  clearPodiumPresentation();
  GameState.setRoundEndReason(null);
  Netcode.resetClientPredictionState();
  stopAllChargeSfx();
  resetAiStallWatchdog();
  // * NET-1 S1 (caps 98–102): rematch used to rematchResetWorld() HERE (old arena
  // * ring) then rotate async and rematchResetWorld again — wrong host_spawn, snap
  // * gap, void coords at GO. Skip the pre-rotation broadcast for rotating modes;
  // * rotateLoadedArenaInPlace re-seats + broadcasts after refreshCartSpawnPositions
  // * on the NEW ring.
  // * Do NOT "fix" onReturnToLobby (gameBoot.js): it still runs an old-ring
  // * rematchResetWorld on phase→lobby mid-rotation. Transient — the rotation's
  // * post-swap seat overwrites it before GO (GO waits on clientPlayReady).
  if (!rotatesArena) {
    Entities.rematchResetWorld();
  }
  if (mode === "solo" || mode === "testdrive") {
    // * RESTART is reachable mid-round from the pause menu, where the round is
    // * still phase==="running" (solo pause only freezes the clock, never changes
    // * phase). startCountdown() bails out on phase==="running" to block
    // * double-starts — so without dropping the abandoned round to lobby first,
    // * rematchResetWorld() above would snap the carts to spawn but no countdown,
    // * no score reset, and the stale round would keep ticking. Clearing to lobby
    // * lets startCountdown run its full reset (scores/winner/startedAt + 3-2-1).
    syncRoundPhase("lobby");
    clearPodiumEndLatch();
    GameState.setRoundStartedAtMs(0);
    startCountdown(getRoundClockNowMs() + CONFIG.round.countdownMs);
    return;
  }
  // * Arena rotation (D-STAB-2 seam / QP-ORDER-1, extended to Friends rematch by
  // * FRIENDS-ROTATE-1): advance to the next catalog arena at the rematch boundary.
  // * Latch BEFORE sendHostRound so the round broadcast carries the new levelId
  // * (server latches + rebroadcasts; non-host clients rotate via onLevelIdChanged
  // * → drainPendingArenaRotation). Friends rotate through all multiplayer arenas
  // * (catalog order, wrap); difficulty stays on the host's latched room value —
  // * only quickplay re-adopts its fixed "medium".
  if (rotatesArena) {
    const nextArenaId = pickNextQuickplayArenaId();
    Netcode.adoptRoomLevelAsHost(nextArenaId);
    if (mode === "quickplay") {
      Netcode.adoptRoomAiDifficultyAsHost("quickplay");
    }
    void rotateLoadedArenaInPlace(nextArenaId);
  }
  syncRoundPhase("lobby");
  clearPodiumEndLatch();
  GameState.setRoundScores({ 0: 0, 1: 0, 2: 0, 3: 0 });
  GameState.setRoundWinnerSlotIndex(null);
  GameState.setRoundStartedAtMs(0);
  GameState.setRoundCountdownStartedAtMs(0);
  Netcode.sendHostRound();
  Netcode.sendPlayAgain();
}


  function clearPodiumRoundTimeout() {
    if (roundPodiumTimeoutId != null) {
      clearTimeout(roundPodiumTimeoutId);
      roundPodiumTimeoutId = null;
    }
  }

  function resetResultsOverlayKey() {
    lastResultsOverlayKey = null;
  }

  function resetPodiumSessionState() {
    replayRecorder.reset();
    clearClutchSlowMoLatch();
    autoContinuePodiumKey = null;
    clientPodiumAutoContinueDeadlineMs = 0;
    lastResultsOverlayKey = null;
    soloPauseStartedAtMs = null;
    soloPauseCountdownRemainingMs = null;
    lastRoundEndedInSuddenDeath = false;
    pendingRejectedSuddenDeathSnapshot = null;
    setIsNewPersonalBest(false);
    clearPodiumPresentation();
  }

  function getSoloPauseStartedAtMs() {
    return soloPauseStartedAtMs;
  }

  function setAutoContinuePodiumKey(key) {
    autoContinuePodiumKey = key;
  }

  function restoreSuddenDeathOnPodiumReject() {
    const snap = pendingRejectedSuddenDeathSnapshot;
    pendingRejectedSuddenDeathSnapshot = null;
    if (!snap) return;
    if (GameState.getRoundState().startedAtMs !== snap.startedAtMs) return;
    GameState.setSuddenDeath(true);
    for (const entry of snap.spectators) {
      if (!entry?.cart) continue;
      entry.cart.isSuddenDeathSpectator = entry.isSuddenDeathSpectator;
      if (entry.cart.mesh) entry.cart.mesh.visible = entry.meshVisible;
      if (entry.cart.collider) entry.cart.collider.setEnabled?.(entry.colliderEnabled);
      if (entry.cart.body) entry.cart.body.setEnabled?.(entry.bodyEnabled);
      entry.cart.respawnAtMs = entry.respawnAtMs;
    }
  }

  /** @param {{ clear: () => void }} podiumAutoContinue */
  function wirePodiumAutoContinueClear(podiumAutoContinue) {
    podiumAutoContinue.clear = clearAutoContinuePodiumTimeout;
  }

  return {
    resolveCinematicCountdownOverrides,
    beginRoundFlyover,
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
    currentPodiumAutoContinueKey,
    maybeScheduleAutoContinuePodium,
    updatePlayAgainCountdownLabel,
    handleSoloPauseOverlay,
    onHostRestartRoundClick,
    onHostPlayAgainClick,
    recordPodiumStats,
    // Teardown / bridge helpers (rebind Lever B deps)
    clearPodiumRoundTimeout,
    resetResultsOverlayKey,
    resetPodiumSessionState,
    snapshotChallengesAtRoundStart,
    getSoloPauseStartedAtMs,
    setAutoContinuePodiumKey,
    restoreSuddenDeathOnPodiumReject,
    removePodiumSkipListeners,
    wirePodiumAutoContinueClear,
  };
}
