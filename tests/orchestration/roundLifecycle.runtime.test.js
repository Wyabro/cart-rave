// @vitest-environment happy-dom
// roundLifecycle.runtime.test.js — ORCH-QA-1 real runtime tests for createRoundLifecycle.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoundLifecycle } from "../../src/orchestration/roundLifecycle.js";
import * as Netcode from "../../src/netcode.js";
import * as GameState from "../../src/stores/gameStore.js";
import * as Entities from "../../src/entities.js";
import * as CameraMod from "../../src/camera.js";
import * as AudioManager from "../../src/audioManager.js";
import * as ArenaAmbience from "../../src/ambience/arenaAmbience.js";
import * as SfxSynth from "../../src/sfxSynth.js";
import { CONFIG } from "../../src/config.js";
import { getRoundClockNowMs } from "../../src/roundClock.js";

describe("createRoundLifecycle runtime behavior (ORCH-QA-1)", () => {
  let lifecycle;
  let isNewPb;
  let isHost;
  let gameMode;
  let rotateLoadedArenaInPlace;
  let nowMs;

  function makeLifecycle(overrides = {}) {
    isNewPb = false;
    rotateLoadedArenaInPlace = vi.fn(async () => {});
    return createRoundLifecycle({
      camera: { position: { x: 0, y: 10, z: 10 } },
      gameCtx: { slowMo: { active: false } },
      teleportCartToSpawn: vi.fn(),
      getAllCartsRef: () => [],
      getHud: () => ({ root: document.createElement("div") }),
      getResultsUi: () => null,
      getMatchHistory: () => [],
      getIsNewPersonalBest: () => isNewPb,
      setIsNewPersonalBest: (v) => {
        isNewPb = Boolean(v);
      },
      localCartForConnId: () => null,
      refreshHiddenHostLifecycle: vi.fn(),
      updateTouchControlsVisibility: vi.fn(),
      stopAllChargeSfx: vi.fn(),
      stopChargeSfxForCart: vi.fn(),
      getArenaRotationInFlight: () => false,
      pickNextQuickplayArenaId: () => "backrooms",
      rotateLoadedArenaInPlace,
      ...overrides,
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    nowMs = 10_000;
    vi.setSystemTime(nowMs);
    isHost = true;
    gameMode = "solo";
    GameState.resetRoundToLobby();
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
    vi.spyOn(Netcode, "getIsHost").mockImplementation(() => isHost);
    vi.spyOn(Netcode, "detectGameMode").mockImplementation(() => gameMode);
    vi.spyOn(Netcode, "getYouConnId").mockReturnValue("me");
    vi.spyOn(Netcode, "strictSlotIndexForConn").mockReturnValue(0);
    vi.spyOn(Netcode, "getNetSlots").mockReturnValue([
      { slotIndex: 0, connId: "me", kind: "human", colorIndex: 0, name: "Me" },
    ]);
    vi.spyOn(Netcode, "sendHostRound").mockImplementation(() => {});
    vi.spyOn(Netcode, "sendPlayAgain").mockImplementation(() => {});
    vi.spyOn(Netcode, "adoptRoomLevelAsHost").mockImplementation(() => {});
    vi.spyOn(Netcode, "adoptRoomAiDifficultyAsHost").mockImplementation(() => {});
    vi.spyOn(Netcode, "clearHostRemoteInputs").mockImplementation(() => {});
    vi.spyOn(Netcode, "resetClientPredictionState").mockImplementation(() => {});
    vi.spyOn(Entities, "rematchResetWorld").mockImplementation(() => {});
    vi.spyOn(CameraMod, "beginCinematicPodium").mockImplementation(() => {});
    vi.spyOn(CameraMod, "beginCinematicCountdown").mockImplementation(() => {});
    vi.spyOn(CameraMod, "endCinematicCountdown").mockImplementation(() => {});
    vi.spyOn(CameraMod, "getCameraMode").mockReturnValue(0);
    vi.spyOn(AudioManager, "playSfx").mockImplementation(() => null);
    vi.spyOn(ArenaAmbience, "bumpCrowdExcitement").mockImplementation(() => {});
    vi.spyOn(SfxSynth, "playCrowdCheer").mockImplementation(() => {});

    lifecycle = makeLifecycle();
  });

  afterEach(() => {
    lifecycle?.clearRoundCountdownTimeout();
    lifecycle?.clearAutoContinuePodiumTimeout();
    lifecycle?.clearPodiumRoundTimeout();
    GameState.resetRoundToLobby();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("clears solo pause state when teardown disconnects netcode before closing ESC", () => {
    const wheelRollSpy = vi.spyOn(AudioManager, "updateWheelRoll").mockImplementation(() => {});
    GameState.syncRoundPhase("running");
    GameState.setRoundStartedAtMs(9_000);

    // Pause in solo mode.
    lifecycle.handleSoloPauseOverlay(true);
    expect(lifecycle.getSoloPauseStartedAtMs()).not.toBeNull();
    expect(wheelRollSpy).toHaveBeenCalledWith(0);

    // Teardown disconnects netcode (mode falls back to "quickplay") then closes ESC.
    gameMode = "quickplay";
    lifecycle.handleSoloPauseOverlay(false);
    expect(lifecycle.getSoloPauseStartedAtMs()).toBeNull();

    // Next solo session: pause + unpause only shifts by the new pause duration, not minutes.
    gameMode = "solo";
    nowMs = 120_000;
    vi.setSystemTime(nowMs);
    GameState.setRoundStartedAtMs(119_000);
    lifecycle.handleSoloPauseOverlay(true);
    nowMs = 122_000;
    vi.setSystemTime(nowMs);
    lifecycle.handleSoloPauseOverlay(false);
    expect(GameState.getRoundState().startedAtMs).toBe(121_000);
  });

  it("arms host auto-continue in beginPodiumPresentation so a hidden host does not deadlock", () => {
    gameMode = "quickplay";
    isHost = true;
    GameState.syncRoundPhase("podium");
    GameState.setRoundStartedAtMs(5_000);
    GameState.setRoundWinnerSlotIndex(0);

    // Host tab is hidden: updateResultsOverlay() never runs via rAF, only beginPodiumPresentation().
    lifecycle.beginPodiumPresentation();

    // Advance past PODIUM_WINNER_CAM_MS (3000) + quickplay delay (5000).
    vi.advanceTimersByTime(CameraMod.PODIUM_WINNER_CAM_MS + 5_000 + 50);

    expect(Netcode.sendPlayAgain).toHaveBeenCalledTimes(1);
    expect(rotateLoadedArenaInPlace).toHaveBeenCalledTimes(1);
  });

  it("resets isNewPersonalBest for non-host guests on clearPodiumPresentation()", () => {
    isHost = false;
    isNewPb = true;
    GameState.syncRoundPhase("lobby");
    lifecycle.clearPodiumPresentation();
    expect(isNewPb).toBe(false);
  });

  it("ignores onHostPlayAgainClick when phase is not podium (blocks double-click / Enter)", () => {
    gameMode = "quickplay";
    isHost = true;
    GameState.syncRoundPhase("countdown");
    lifecycle.onHostPlayAgainClick();
    expect(Netcode.sendPlayAgain).not.toHaveBeenCalled();
    expect(rotateLoadedArenaInPlace).not.toHaveBeenCalled();
  });

  it("clamps resumeCountdownAsNewHost delay under clock skew and anchors countdownStartedAtMs", () => {
    isHost = true;
    gameMode = "quickplay";
    GameState.syncRoundPhase("countdown");
    // Prior host clock 60 seconds ahead of new host clock:
    GameState.setRoundCountdownStartedAtMs(getRoundClockNowMs() + 60_000);

    lifecycle.resumeCountdownAsNewHost();

    // Must clamp to <= CONFIG.round.countdownMs instead of waiting 63s.
    expect(GameState.getRoundState().phase).toBe("countdown");
    vi.advanceTimersByTime(CONFIG.round.countdownMs + 20);
    expect(GameState.getRoundState().phase).toBe("running");
  });
});
