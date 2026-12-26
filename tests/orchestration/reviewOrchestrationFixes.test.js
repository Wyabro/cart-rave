// @vitest-environment happy-dom
// reviewOrchestrationFixes.test.js — Regression guards for Dec 24–25 review orchestration fixes:
// 1. Guest/mid-round Store Credit baseline snapshots & podium challenge cache ordering.
// 2. Cutscene re-entrancy guards in menuPlayEntry.js & home-page scoping for #cr-btn-join-invite.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRoundLifecycle } from "../../src/orchestration/roundLifecycle.js";
import * as Netcode from "../../src/netcode.js";
import * as GameState from "../../src/stores/gameStore.js";
import * as Entities from "../../src/entities.js";
import * as CameraMod from "../../src/camera.js";
import * as AudioManager from "../../src/audioManager.js";
import * as ArenaAmbience from "../../src/ambience/arenaAmbience.js";
import * as SfxSynth from "../../src/sfxSynth.js";
import { payChallenge, getEarned } from "../../src/stores/wallet.js";
import { ChallengeTracker } from "../../src/stores/challengeStore.js";
import { PROGRESSION_EVENTS } from "../../src/progression/eventIds.js";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

function makeResultsUi() {
  const overlay = document.createElement("div");
  overlay.style.display = "none";
  const panel = document.createElement("div");
  const kicker = document.createElement("div");
  const title = document.createElement("div");
  const verdict = document.createElement("div");
  const finalScores = document.createElement("div");
  const receipt = document.createElement("div");
  const playAgain = document.createElement("button");
  const mainMenuBtn = document.createElement("button");
  overlay.append(panel, kicker, title, verdict, finalScores, receipt, playAgain, mainMenuBtn);
  return { overlay, panel, kicker, title, verdict, finalScores, receipt, playAgain, mainMenuBtn };
}

describe("REVIEW-FIX-4 orchestration regressions", () => {
  let lifecycle;
  let resultsUi;
  let nowMs;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    nowMs = 20_000;
    vi.setSystemTime(nowMs);
    GameState.resetRoundToLobby();
    resultsUi = makeResultsUi();
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
    vi.spyOn(Netcode, "getIsHost").mockReturnValue(false);
    vi.spyOn(Netcode, "detectGameMode").mockReturnValue("friends");
    vi.spyOn(Netcode, "getYouConnId").mockReturnValue("guest");
    vi.spyOn(Netcode, "strictSlotIndexForConn").mockReturnValue(0);
    vi.spyOn(Netcode, "getNetSlots").mockReturnValue([
      { slotIndex: 0, connId: "guest", kind: "human", colorIndex: 0, name: "Guest" },
      { slotIndex: 1, connId: "host", kind: "human", colorIndex: 1, name: "Host" },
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

    lifecycle = createRoundLifecycle({
      camera: { position: { x: 0, y: 10, z: 10 } },
      gameCtx: { slowMo: { active: false } },
      teleportCartToSpawn: vi.fn(),
      getAllCartsRef: () => [],
      getHud: () => ({ root: document.createElement("div") }),
      getResultsUi: () => resultsUi,
      getMatchHistory: () => [],
      getIsNewPersonalBest: () => false,
      setIsNewPersonalBest: vi.fn(),
      localCartForConnId: () => ({ hasSpilled: false }),
      refreshHiddenHostLifecycle: vi.fn(),
      updateTouchControlsVisibility: vi.fn(),
      stopAllChargeSfx: vi.fn(),
      stopChargeSfxForCart: vi.fn(),
      getArenaRotationInFlight: () => false,
      pickNextQuickplayArenaId: () => "backrooms",
      rotateLoadedArenaInPlace: vi.fn(async () => {}),
    });
  });

  afterEach(() => {
    lifecycle?.clearRoundCountdownTimeout();
    lifecycle?.clearAutoContinuePodiumTimeout();
    lifecycle?.clearPodiumRoundTimeout();
    GameState.resetRoundToLobby();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("snapshotChallengesAtRoundStart prevents pre-round menu credit from printing as guest +CHALLENGE", () => {
    // Menu-time credit arrives before guest enters round 1.
    payChallenge("pre-round-menu-credit", 300);
    lifecycle.snapshotChallengesAtRoundStart();

    GameState.syncRoundPhase("podium");
    GameState.setRoundStartedAtMs(15_000);
    GameState.setRoundWinnerSlotIndex(1); // guest lost, no podium challenge
    lifecycle.beginPodiumPresentation();
    nowMs += CameraMod.PODIUM_WINNER_CAM_MS + 100;
    vi.setSystemTime(nowMs);

    lifecycle.updateResultsOverlay();

    expect(resultsUi.receipt.textContent).not.toContain("+300 CHALLENGE");
  });

  it("records podium-only challenges before stamping lastResultsOverlayKey so the next frame does not re-render", () => {
    const recordSpy = vi.spyOn(ChallengeTracker, "record").mockImplementation((ev) => {
      if (ev === PROGRESSION_EVENTS.UNTOUCHABLE) {
        payChallenge("podium-untouchable-test", 400);
      }
    });
    const beforeEarned = getEarned();

    GameState.syncRoundPhase("podium");
    GameState.setRoundStartedAtMs(16_000);
    GameState.setRoundWinnerSlotIndex(0);
    lifecycle.beginPodiumPresentation();
    nowMs += CameraMod.PODIUM_WINNER_CAM_MS + 100;
    vi.setSystemTime(nowMs);

    lifecycle.updateResultsOverlay();
    expect(recordSpy).toHaveBeenCalledWith(PROGRESSION_EVENTS.UNTOUCHABLE);
    expect(getEarned()).toBe(beforeEarned + 400);
    const firstReceiptNode = resultsUi.receipt.firstElementChild;
    expect(firstReceiptNode).not.toBeNull();
    expect(resultsUi.receipt.textContent).toContain("+400 CHALLENGE");

    // Second frame: cache key must already include the +400 earned above so DOM is not rebuilt.
    lifecycle.updateResultsOverlay();
    expect(resultsUi.receipt.firstElementChild).toBe(firstReceiptNode);
  });

  it("gameBoot & gameSession wire guest/mid-round challenge baseline resets cleanly", () => {
    const bootSrc = readFileSync(resolve(REPO_ROOT, "src/orchestration/gameBoot.js"), "utf8");
    const sessionSrc = readFileSync(resolve(REPO_ROOT, "src/orchestration/gameSession.js"), "utf8");

    const stampMatch = bootSrc.match(/const stampRoundEntry = \(\) => \{[\s\S]*?\};/);
    expect(stampMatch?.[0]).toContain("snapshotChallengesAtRoundStart()");
    const migrationIdx = bootSrc.indexOf("if (targetStartsAt > 0 && now >= targetStartsAt)");
    expect(migrationIdx).toBeGreaterThan(-1);
    expect(bootSrc.slice(migrationIdx, migrationIdx + 240)).toContain("snapshotChallengesAtRoundStart()");

    const resetRoundIdx = sessionSrc.indexOf("ctx?.resetRoundState?.()");
    const resetPodiumIdx = sessionSrc.indexOf("ctx?.resetPodiumSessionState?.()");
    expect(resetRoundIdx).toBeGreaterThan(-1);
    expect(resetPodiumIdx).toBeGreaterThan(resetRoundIdx);
  });

  it("menuPlayEntry guards Break Room / Shift Cup entry with cupSceneActive() and scopes join-invite to home", () => {
    const src = readFileSync(resolve(REPO_ROOT, "src/orchestration/menuPlayEntry.js"), "utf8");
    const openRoom = src.match(/function openEmployeeRoom[\s\S]*?\{[\s\S]*?\n  \}/)?.[0] ?? "";
    expect(openRoom).toContain("cupSceneActive()");
    const openCup = src.match(/function openShiftCup[\s\S]*?\{[\s\S]*?const dialog/)?.[0] ?? "";
    expect(openCup).toContain("cupSceneActive()");
    const drawRoom = src.match(/function drawEmployeeRoom[\s\S]*?\{[\s\S]*?\n  \}/)?.[0] ?? "";
    expect(drawRoom.match(/cupSceneActive\(\)/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(src).toMatch(/btn\.id\s*=\s*"cr-btn-join-invite"[\s\S]{0,200}btn\.dataset\.page\s*=\s*"home"/);
  });
});
