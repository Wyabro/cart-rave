// @vitest-environment happy-dom
// sessionLifecycle.runtime.test.js — ORCH-QA-1 real runtime tests for gameSession,
// bootstrap Rapier exclusive-lock release on helloGate.reset(), and cartIdentity.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createHelloGate,
  createHelloBootstrapFlush,
  createGameSessionController,
  buildNetcodeGameBridge,
} from "../../src/orchestration/gameSession.js";
import {
  initBootstrap,
  ensureSessionCartsReady,
  resetSessionCartBootstrap,
} from "../../src/bootstrap.js";
import { isRapierExclusive } from "../../src/physics/rapierInstance.js";
import {
  displayColorHexForSlot,
  displayCssColorForSlot,
  shuffledClientNpcNames,
} from "../../src/orchestration/cartIdentity.js";
import { CART_COLORS } from "../../src/config.js";
import * as menuSounds from "../../src/ui/menuSounds.js";
import { setRoundPhase, resetRoundToLobby } from "../../src/stores/gameStore.js";

it("rings one shop bell per Friends lobby arrival batch, never on departure or during play", () => {
  const sound = vi.spyOn(menuSounds, "playMenuSound").mockReturnValue(null);
  const { onPlayerConnectionEvents } = buildNetcodeGameBridge(() => null, {});
  const joined = { kind: "joined", name: "Kevin" };
  const left = { kind: "left", name: "Karen" };
  try {
    resetRoundToLobby();
    onPlayerConnectionEvents([left]);
    expect(sound).not.toHaveBeenCalled();
    onPlayerConnectionEvents([joined, { ...joined, name: "Wayne" }, left]);
    setRoundPhase("running");
    onPlayerConnectionEvents([joined]);
    expect(sound).toHaveBeenCalledExactlyOnceWith("shopBell");
  } finally {
    resetRoundToLobby();
    sound.mockRestore();
  }
});

describe("gameSession + bootstrap Rapier lock lifecycle (ORCH-QA-1)", () => {
  afterEach(() => {
    resetSessionCartBootstrap();
    vi.restoreAllMocks();
  });

  it("helloGate.reset() wakes orphaned firstPromise waiters and never leaks isRapierExclusive()", async () => {
    const helloGate = createHelloGate();
    initBootstrap({
      getHelloGate: () => helloGate,
      getAllCartsRef: () => null,
      getLoadedLevelId: () => "classicRecord",
      bootstrapSessionCarts: vi.fn(() => []),
      rebuildLevelIfNeeded: vi.fn(async () => {}),
      finalizeArenaForPlay: vi.fn(),
      commitMenuHiddenForGame: vi.fn(),
      initWorldAndArena: vi.fn(async () => {}),
    });

    // Simulate bootGameSystems() eager call on menu load (before any hello arrives).
    const pending = ensureSessionCartsReady();
    // Waiting on network hello must not hold the Rapier exclusive lock.
    expect(isRapierExclusive()).toBe(false);

    // Teardown resets helloGate before hello ever arrives (e.g. joinRejected / timeout).
    helloGate.reset();

    // The gen-0 promise must settle cleanly (not hang forever) and return null.
    const result = await pending;
    expect(result).toBeNull();
    expect(isRapierExclusive()).toBe(false);
  });

  it("createHelloBootstrapFlush does not clear gen N+1 pendingBootstrap when gen N settles late", async () => {
    const helloGate = createHelloGate();
    let resolveGen0;
    const ensureReady = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveGen0 = resolve;
        }),
    );

    const { flushPendingSessionBootstrap } = createHelloBootstrapFlush(helloGate, () => ({
      ensureSessionReady: ensureReady,
    }));

    helloGate.markReceived([]);
    expect(helloGate.hasPendingBootstrap()).toBe(true);

    const flushPromise = flushPendingSessionBootstrap();

    // Teardown + new session hello arrives while gen 0's ensureReady is still in flight.
    helloGate.reset();
    helloGate.markReceived([]);
    expect(helloGate.hasPendingBootstrap()).toBe(true);

    // Gen 0 finally resolves — must NOT wipe gen 1's pendingBootstrap flag.
    resolveGen0();
    await flushPromise;
    expect(helloGate.hasPendingBootstrap()).toBe(true);
  });

  it("createGameSessionController.returnToMenu guards against re-entrant calls", () => {
    const initMenu = vi.fn();
    let controller;
    const disconnectNetcode = vi.fn(() => {
      // Simulate disconnect callback re-entering returnToMenu (e.g. onJoinRejected).
      controller.returnToMenu({ reason: "joinRejected" });
    });

    controller = createGameSessionController(() => ({
      disconnectNetcode,
      initMenu,
      getLevelId: () => "classicRecord",
    }));

    controller.returnToMenu({ reason: "esc" });
    expect(disconnectNetcode).toHaveBeenCalledTimes(1);
    expect(initMenu).toHaveBeenCalledTimes(1);
  });
});

describe("cartIdentity runtime helpers (ORCH-QA-1)", () => {
  it("resolves display hex and CSS color strings for valid slots", () => {
    const slot = { slotIndex: 0, connId: null, kind: "npc", color: CART_COLORS[0] ?? 0xff2bd6, name: "Bot" };
    const hex = displayColorHexForSlot(slot);
    expect(typeof hex).toBe("number");
    expect(hex).toBeGreaterThan(0);
    expect(displayCssColorForSlot(slot)).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("shuffledClientNpcNames returns 4 distinct NPC names for any omitIndex", () => {
    const out = shuffledClientNpcNames(1);
    expect(out).toHaveLength(4);
    expect(new Set(out).size).toBe(4);
    for (const name of out) {
      expect(typeof name).toBe("string");
      expect(name.length).toBeGreaterThan(0);
    }
  });
});
