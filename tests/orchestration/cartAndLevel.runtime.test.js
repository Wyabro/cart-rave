// @vitest-environment happy-dom
// cartAndLevel.runtime.test.js — ORCH-QA-1 real runtime tests for cartOrchestration,
// loopDeps null-guards / hidden-host mode gating, and levelOrchestration quality sync.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCartOrchestration } from "../../src/orchestration/cartOrchestration.js";
import { createLoopDeps } from "../../src/orchestration/loopDeps.js";
import * as Netcode from "../../src/netcode.js";
import * as Entities from "../../src/entities.js";
import * as AudioManager from "../../src/audioManager.js";
import * as GameState from "../../src/stores/gameStore.js";
import * as Input from "../../src/input.js";
import {
  beginRapierExclusive,
  endRapierExclusive,
  isRapierExclusive,
} from "../../src/physics/rapierInstance.js";
import { CONFIG } from "../../src/config.js";

describe("cartOrchestration runtime guards & Rooftop hop (ORCH-QA-1)", () => {
  let cart;
  let orch;
  let castRay;

  function makeCart(pos = { x: 0, y: 1, z: 0 }) {
    let curPos = pos;
    return {
      slotIndex: 0,
      lastHopAtMs: 0,
      respawnAtMs: null,
      mesh: { position: { x: pos.x, y: pos.y, z: pos.z }, visible: true },
      collider: { handle: 11 },
      body: {
        translation: () => curPos,
        setPos: (p) => {
          curPos = p;
        },
        linvel: () => ({ x: 0, y: 0, z: 0 }),
        rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
        applyImpulse: vi.fn(),
        setTranslation: vi.fn(),
        setRotation: vi.fn(),
        setLinvel: vi.fn(),
        setAngvel: vi.fn(),
        wakeUp: vi.fn(),
      },
    };
  }

  beforeEach(() => {
    GameState.setRoundPhase("running");
    castRay = vi.fn(() => ({ toi: 0.5 }));
    vi.spyOn(Netcode, "getYouConnId").mockReturnValue("me");
    vi.spyOn(Netcode, "strictSlotIndexForConn").mockReturnValue(0);
    vi.spyOn(Netcode, "getNetSlots").mockReturnValue([
      { slotIndex: 0, connId: "me", kind: "human", colorIndex: 0, name: "Me" },
    ]);
    vi.spyOn(AudioManager, "playSfx").mockImplementation(() => null);
    vi.spyOn(AudioManager, "stopSfx").mockImplementation(() => {});
    vi.spyOn(Input, "requestHop").mockImplementation(() => {});

    cart = makeCart();
    orch = createCartOrchestration({
      getAllCartsRef: () => [cart],
      setAllCartsRef: vi.fn(),
      sessionRefs: { clearSessionCallbackRefs: vi.fn() },
      getWorld: () => ({ castRay }),
      getFxPass: () => null,
      getHud: () => ({}),
    });
  });

  afterEach(() => {
    while (isRapierExclusive()) endRapierExclusive();
    GameState.resetRoundToLobby();
    vi.restoreAllMocks();
  });

  it("positions tags in a separate scene and detaches them on session teardown", () => {
    orch.getAllCarts().push(cart);
    orch.updateNameLabels();
    const [tag] = orch.getNameLabels();
    expect(tag.parent).toBe(orch.labelScene);
    expect(orch.labelScene.children).toHaveLength(1);
    document.body.append(tag.element);
    orch.destroySessionCarts();
    expect(orch.labelScene.children).toHaveLength(0);
    expect(tag.element.isConnected).toBe(false);
  });

  it("replaces the bot introduction with its name and cargo at GO", () => {
    vi.mocked(Netcode.getNetSlots).mockReturnValue([
      { slotIndex: 0, kind: "npc", colorIndex: 0, name: "Karen" },
    ]);
    orch.getAllCarts().push(cart);
    GameState.setRoundPhase("countdown");
    orch.updateNameLabels();
    const label = orch.getNameLabels()[0].element;
    expect(label.querySelector('svg[aria-label="AGGRESSOR"]')).not.toBeNull();
    GameState.setRoundPhase("running");
    orch.updateNameLabels();
    expect(label.textContent).toContain("Karen");
    expect(label.querySelector('svg[aria-label="AGGRESSOR"]')).toBeNull();
    expect(label.querySelector(".cart-nametag-cargo")).not.toBeNull();
  });

  it("applies initial slots without a competing compile and still warms live edits", () => {
    vi.useFakeTimers();
    try {
      let carts = null;
      const compileAsync = vi.fn().mockResolvedValue(undefined);
      cart.body.setEnabled = vi.fn();
      vi.spyOn(Entities, "destroyCarts").mockImplementation(() => {});
      vi.spyOn(Entities, "initCarts").mockReturnValue({ allCarts: [cart] });
      vi.spyOn(Netcode, "getNetSlots").mockReturnValue([{ kind: "empty" }]);
      vi.spyOn(Netcode, "getIsHost").mockReturnValue(false);
      for (const fn of ["setRefs", "setAuthorityMode", "reapplyCachedCartsSnapshot"]) {
        vi.spyOn(Netcode, fn).mockImplementation(() => {});
      }
      const session = createCartOrchestration({
        getAllCartsRef: () => carts,
        setAllCartsRef: next => { carts = next; },
        getWorld: () => ({}),
        getPendingMidRoundJoinRespawnConnId: () => null,
        setPendingMidRoundJoinRespawnConnId: vi.fn(),
        sessionRefs: { clearSessionCallbackRefs: vi.fn(), updateNameLabelsRef: {} },
        rewireSessionNetcodeRefs: vi.fn(),
        gameCtx: { registerRuntime: vi.fn() },
        drainPendingArenaRotation: vi.fn(),
      });
      session.setSlotsWarmupCtx({ renderer: { compileAsync }, scene: {}, camera: {} });
      session.bootstrapSessionCarts();
      expect(cart.mesh.visible).toBe(false);
      expect(cart.body.setEnabled).toHaveBeenCalledWith(false);
      vi.runOnlyPendingTimers();
      expect(compileAsync).not.toHaveBeenCalled();
      session.updateCartMaterialsFromSlots(Netcode.getNetSlots());
      vi.runOnlyPendingTimers();
      expect(compileAsync).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels queued material compilation on quit and allows it on rejoin", () => {
    vi.useFakeTimers();
    try {
      const compileAsync = vi.fn().mockResolvedValue(undefined);
      orch.setSlotsWarmupCtx({ renderer: { compileAsync }, scene: {}, camera: {} });
      orch.updateCartMaterialsFromSlots([]);
      orch.destroySessionCarts();
      vi.runOnlyPendingTimers();
      expect(compileAsync).not.toHaveBeenCalled();
      orch.updateCartMaterialsFromSlots([]);
      orch.updateCartMaterialsFromSlots([]);
      vi.runOnlyPendingTimers();
      expect(compileAsync).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("allows local hop on Rooftop upper deck (high y inside arena) while still blocking spawn booths", () => {
    // Upper roof deck: y = 3.95 > 3.5, but near arena center (not on outer spawn booth ring).
    cart.body.setPos({ x: 0, y: 3.95, z: 0 });
    expect(orch.attemptLocalHop(2000)).toBe(true);
    expect(cart.body.applyImpulse).toHaveBeenCalledTimes(1);

    // Actual spawn booth: y = 4.0 and at outer spawnRingRadius.
    cart.body.setPos({ x: CONFIG.cart.spawnRingRadius, y: 4.0, z: 0 });
    expect(orch.attemptLocalHop(3000)).toBe(false);
    expect(cart.body.applyImpulse).toHaveBeenCalledTimes(1);
  });

  it("does not call world.castRay when Rapier exclusive lock is active", () => {
    beginRapierExclusive();
    expect(orch.attemptLocalHop(2000)).toBe(false);
    expect(castRay).not.toHaveBeenCalled();
    endRapierExclusive();
  });

  it("null-guards scheduleRespawn, onBoostRelease, and onBoostCancel", () => {
    expect(() => orch.scheduleRespawn(null, 1000)).not.toThrow();
    expect(() => orch.onBoostRelease(null)).not.toThrow();
    expect(() => orch.onBoostCancel(null)).not.toThrow();
  });

  it("cues a short press but stays quiet for the input lock and other carts", () => {
    orch.onBoostCancel({ ...cart, boostChargeStartedAtMs: 1000 });
    cart.boostChargeStartedAtMs = 0;
    orch.onBoostCancel(cart);
    expect(AudioManager.playSfx).not.toHaveBeenCalled();
    cart.boostChargeStartedAtMs = 1000;
    orch.onBoostCancel(cart);
    expect(AudioManager.playSfx).toHaveBeenCalledOnce();
  });
});

describe("loopDeps null-guards and hidden-host mode gating (ORCH-QA-1)", () => {
  afterEach(() => {
    GameState.resetRoundToLobby();
    vi.restoreAllMocks();
  });

  it("resolveCartForConn returns null instead of throwing when allCartsRef is null", () => {
    vi.spyOn(Netcode, "strictSlotIndexForConn").mockReturnValue(0);
    const loop = createLoopDeps({ getGameLoopDriver: () => null });
    const { hostSimCallbacks } = loop.attachPhaseDeps({
      gameCtx: { attachDeps: () => {}, getSlowMoDeps: () => ({}) },
      getAllCartsRef: () => null,
      getSpawnTrashBurstRef: () => () => {},
      onHopLand: () => {},
      getRecordColliderHandles: () => [],
      getPitWallColliderHandle: () => undefined,
      getBoothColliderHandles: () => [],
      getBollardColliderHandles: () => [],
    });

    expect(hostSimCallbacks.resolveCartForConn("conn-0")).toBeNull();
  });

  it("shouldPumpHiddenHost is true only for quickplay/friends hosts, never solo or testdrive", () => {
    vi.spyOn(Netcode, "getIsHost").mockReturnValue(true);
    GameState.setRoundPhase("running");
    const loop = createLoopDeps({ getGameLoopDriver: () => null });

    vi.spyOn(Netcode, "detectGameMode").mockReturnValue("solo");
    expect(loop.shouldPumpHiddenHost()).toBe(false);

    vi.spyOn(Netcode, "detectGameMode").mockReturnValue("testdrive");
    expect(loop.shouldPumpHiddenHost()).toBe(false);

    vi.spyOn(Netcode, "detectGameMode").mockReturnValue("quickplay");
    expect(loop.shouldPumpHiddenHost()).toBe(true);

    vi.spyOn(Netcode, "detectGameMode").mockReturnValue("friends");
    expect(loop.shouldPumpHiddenHost()).toBe(true);
  });
});
