// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CONFIG } from "../../src/config.js";
import { gameStore, RoundPhase } from "../../src/stores/gameStore.js";
import {
  getBlueLightAccrualForTest,
  getBlueLightView,
  initBlueLight,
  resetBlueLightForTest,
  updateBlueLight,
} from "../../src/modes/blueLightSpecial.js";
import {
  REFRESHMENTS_MAX_PEELS,
  REFRESHMENTS_PEEL_LIFE,
  createStaffRefreshments,
  pickShipmentCrates,
} from "../../src/modes/staffRefreshments.js";
import { createStaffRefreshmentsVisuals } from "../../src/modes/staffRefreshmentsVisuals.js";
import { getAiAxis, runFixedPhysicsStep, setAiPeelHazards, setLevelHazards } from "../../src/simulation.js";

const STOREROOMS_HAZARDS = {
  squareHoles: [-20, 20].flatMap((x) => [-20, 20].map((z) => ({ x, z }))),
  half: 4.25,
  holeCenter: 20,
  arenaHalf: 38,
  avoidMargin: 3,
  influenceBand: 2,
  suctionBand: 2.6,
  circularKeepOuts: [{ x: 0, z: 0, radius: 3.4, margin: 1.7, solid: true, wall: true }],
};

function makeCart(slotIndex, { x = 0, y = 0.5, z = 0, vx = 0, vz = 0 } = {}) {
  const impulses = [];
  const linvel = { x: vx, y: 0, z: vz };
  const angvel = { x: 0, y: 0.4, z: 0 };
  return {
    slotIndex,
    impulses,
    ramBoostActiveUntilMs: 5000,
    pendingRam: null,
    bossLean: null,
    body: {
      translation: () => ({ x, y, z }),
      linvel: () => ({ ...linvel }),
      angvel: () => ({ ...angvel }),
      setAngvel: (v) => Object.assign(angvel, v),
      mass: () => 2,
      applyImpulse: (imp) => {
        impulses.push(imp);
        linvel.x += imp.x / 2;
        linvel.z += imp.z / 2;
      },
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
    },
  };
}

beforeEach(() => {
  const gradient = () => ({ addColorStop() {} });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(/** @type {any} */ (new Proxy({}, {
    get: (_, key) => /Gradient$/.test(String(key)) ? gradient : () => {},
    set: () => true,
  })));
});

afterEach(() => {
  vi.restoreAllMocks();
  resetBlueLightForTest();
  setAiPeelHazards(null);
  setLevelHazards(null);
  gameStore.setState({ roundPhase: RoundPhase.LOBBY });
});

describe("CH1-W4B Staff Refreshments — Blue Light per-zone schedule & Closing Shift", () => {
  it("uses [40s, 40s, 40s, 15s, 15s] dwells and 1.5x accrual in the final 30s without affecting standard Blue Light", () => {
    const scores = [];
    let variant = "staffRefreshments";
    const carts = [makeCart(0), makeCart(1), makeCart(2), makeCart(3)];
    initBlueLight({
      getIsHost: () => true,
      addScores: (entries) => scores.push(...entries),
      getAllCarts: () => carts,
      getRulesetId: () => "blueLightSpecial",
      getMatchVariant: () => variant,
      getZoneSeed: () => 0,
      getArenaZoneParams: () => ({
        spawnRingRadius: 16,
        spawnAngleOffset: 0,
        innerRadius: 0,
        deckRadius: 38,
        hazards: STOREROOMS_HAZARDS,
      }),
    });
    gameStore.setState({ roundPhase: RoundPhase.RUNNING });

    updateBlueLight(1000, 0);
    let view = getBlueLightView();
    expect(view?.count).toBe(5);
    expect(view?.variant).toBe("staffRefreshments");
    expect(view?.dwellMs).toBe(40_000);
    expect(view?.closingShift).toBe(false);

    // Advance smoothly across zones 0 -> 1 -> 2 -> 3 (120s total) without jump errors.
    let now = 1000;
    for (let s = 0; s < 1200; s += 1) {
      now += 100;
      updateBlueLight(now, 0);
    }
    view = getBlueLightView();
    expect(view?.index).toBe(3);
    expect(view?.dwellMs).toBe(15_000);
    expect(view?.closingShift).toBe(true);

    // Park cart 0 inside zone 3 for 100ms — Closing Shift credits 1.5x (150ms of accrual)
    // and reports personalRemainingMs in wall-clock ms (scaled by / 1.5).
    const accrualMs = CONFIG.modes.blueLightSpecial.accrualMs;
    expect(view?.personalRemainingMs).toBeCloseTo(accrualMs / 1.5, 4);
    carts[0].body.translation = () => ({ x: view.zoneX, y: 0.5, z: view.zoneZ });
    const before = getBlueLightAccrualForTest().msInside[0];
    const remainingBefore = view.personalRemainingMs;
    now += 100;
    updateBlueLight(now, 0);
    const after = getBlueLightAccrualForTest().msInside[0];
    expect(after - before).toBeCloseTo(150, 4);
    expect(getBlueLightView()?.personalRemainingMs).toBeCloseTo(remainingBefore - 100, 4);
    expect(getBlueLightView()?.personalRemainingMs).toBeCloseTo((accrualMs - 150) / 1.5, 4);

    // Advance past 150s (Sudden Death): stays on zone 4 without wrapping or blanking.
    for (let s = 0; s < 350; s += 1) {
      now += 100;
      updateBlueLight(now, 0);
    }
    view = getBlueLightView();
    expect(view?.index).toBe(4);
    expect(view?.closingShift).toBe(true);

    // Standard Blue Light (Match 2 / Solo) stays 3 zones x 50s with closingShift = false.
    resetBlueLightForTest();
    variant = null;
    gameStore.setState({ roundPhase: RoundPhase.RUNNING });
    updateBlueLight(1000, 0);
    view = getBlueLightView();
    expect(view?.count).toBe(CONFIG.modes.blueLightSpecial.zoneCount);
    expect(view?.dwellMs).toBe(50_000);
    expect(view?.closingShift).toBe(false);
  });

  it("never activates Staff Refreshments in seeded Friends matches", () => {
    initBlueLight({
      getIsHost: () => true,
      addScores: vi.fn(),
      getAllCarts: () => [],
      getRulesetId: () => "blueLightSpecial",
      getMatchVariant: () => "staffRefreshments",
      getZoneSeed: () => 4242,
      getArenaZoneParams: () => ({
        spawnRingRadius: 16,
        spawnAngleOffset: 0,
        innerRadius: 0,
        deckRadius: 38,
        hazards: STOREROOMS_HAZARDS,
      }),
    });
    gameStore.setState({ roundPhase: RoundPhase.RUNNING });
    updateBlueLight(1000, 0);
    const view = getBlueLightView();
    expect(view?.variant).toBeNull();
    expect(view?.count).toBe(CONFIG.modes.blueLightSpecial.zoneCount);
  });
});

describe("CH1-W4B Staff Refreshments — crates, peels, 4-slot spin-out & pit safety", () => {
  it("spawns pit-safe banana crates around zones (2 normally, 3 in Closing Shift)", () => {
    for (const [zoneIndex, desired, zx, zz] of [
      [0, 2, 10, 0],
      [1, 2, -12, 12],
      [3, 3, 12, -12],
      [4, 3, 0, 14],
    ]) {
      const crates = pickShipmentCrates(zx, zz, zoneIndex, desired);
      expect(crates).toHaveLength(desired);
      for (const c of crates) {
        const shaftGap = Math.max(Math.abs(Math.abs(c.x) - 20), Math.abs(Math.abs(c.z) - 20));
        expect(shaftGap).toBeGreaterThanOrEqual(8.0);
        expect(Math.hypot(c.x, c.z)).toBeGreaterThanOrEqual(5.4);
        expect(Math.max(Math.abs(c.x), Math.abs(c.z))).toBeLessThanOrEqual(33.0);
      }
    }
  });

  it("protects the crate-smasher during grace, spins trailing carts (player & rival), caps peels, and brakes near pits", () => {
    const engine = createStaffRefreshments("medium");
    engine.syncZone({ index: 0, zoneX: 0, zoneZ: 12, closingShift: false });
    expect(engine.crates).toHaveLength(2);

    const targetCrate = engine.crates[0];
    const smasher = makeCart(0, { x: targetCrate.x, z: targetCrate.z, vx: 10, vz: 0 });
    const rival = makeCart(2, { x: targetCrate.x, z: targetCrate.z, vx: 12, vz: 0 });

    // Smasher breaks crate at t=1/60: peel drops, smasher does NOT immediately spin out.
    engine.step([smasher, null, null, null], 1 / 60);
    expect(targetCrate.whole).toBe(false);
    expect(engine.peels).toHaveLength(1);
    expect(engine.spins[0].until).toBe(0);
    expect(engine.events.some((e) => e.type === "crateBurst")).toBe(true);

    // Advance past the 0.45s grace window; rival drives over the peel and spins out.
    for (let i = 0; i < 30; i += 1) engine.step([null, null, null, null], 1 / 60);
    engine.step([null, null, rival, null], 1 / 60);
    expect(engine.peels).toHaveLength(0);
    expect(engine.spins[2].until).toBeGreaterThan(engine.time);
    expect(rival.ramBoostActiveUntilMs).toBe(0);
    expect(rival.impulses.length).toBeGreaterThan(0);

    // Pit-edge safety braking: a spinning cart sliding toward pit (20,20) decelerates sharply.
    const pitCart = makeCart(1, { x: 13.0, z: 20.0, vx: 14, vz: 0 });
    engine.peels.push({ id: 99, x: 13.0, z: 20.0, at: engine.time, graceUntil: 0 });
    engine.step([null, pitCart, null, null], 1 / 60);
    const startSlide = engine.spins[1].slideX;
    for (let i = 0; i < 15; i += 1) engine.step([null, pitCart, null, null], 1 / 60);
    expect(Math.abs(engine.spins[1].slideX)).toBeLessThan(Math.abs(startSlide) * 0.25);

    // Peels expire cleanly on sim-time and respect REFRESHMENTS_MAX_PEELS.
    for (let i = 0; i < REFRESHMENTS_MAX_PEELS + 3; i += 1) {
      engine.syncZone({ index: i + 1, zoneX: 0, zoneZ: 12, closingShift: true });
      const c = engine.crates[0];
      engine.step([makeCart(0, { x: c.x, z: c.z, vx: 10 }), null, null, null], 1 / 60);
    }
    expect(engine.peels.length).toBeLessThanOrEqual(REFRESHMENTS_MAX_PEELS);
    engine.step([null, null, null, null], REFRESHMENTS_PEEL_LIFE + 0.1);
    expect(engine.peels).toHaveLength(0);
  });

  it("steers rivals laterally around visible peels unless boosting", () => {
    setLevelHazards(STOREROOMS_HAZARDS, "backrooms");
    // Identity quaternion faces -Z; start at z=-10 driving straight toward z=-24.
    const npc = {
      slotIndex: 0,
      label: "Karen",
      respawnAtMs: null,
      isSuddenDeathSpectator: false,
      aiTarget: { x: 0, z: -24, aiDriveIntent: "chase" },
      aiNextDecisionMs: 999999,
      aiLastProgressMs: 1000,
      aiLastDistToTarget: 15,
      aiReverseUntilMs: 0,
      aiAvoidanceCommitUntilMs: 0,
      aiContestPodiumUntilMs: 0,
      aiPauseUntilMs: 0,
      ramBoostActiveUntilMs: 0,
      collider: { handle: 55, setFriction: vi.fn(), setFrictionCombineRule: vi.fn() },
      body: {
        translation: () => ({ x: 0, y: 0.6, z: -10 }),
        linvel: () => ({ x: 0, y: 0, z: -8 }),
        rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
        angvel: () => ({ x: 0, y: 0, z: 0 }),
        mass: () => 2,
        setLinvel: vi.fn(),
        setAngvel: vi.fn(),
        applyImpulse: vi.fn(),
        applyTorqueImpulse: vi.fn(),
        wakeUp: vi.fn(),
      },
    };
    let now = 1000;
    const sample = () => {
      now += 100; // Bots make a new plan about fifteen times a second.
      gameStore.setState({ roundPhase: RoundPhase.RUNNING });
      let out;
      runFixedPhysicsStep({
        world: { step: vi.fn() },
        eventQueue: { drainCollisionEvents: vi.fn() },
        allCarts: [npc],
        npcs: [npc],
        localCart: null,
        remoteInputs: null,
        dt: 1 / 60,
        now,
        isHost: true,
        callbacks: {
          getAiAxis: (t, cart) => {
            out = getAiAxis(t, cart, [npc], [{ kind: "npc" }]);
            return out;
          },
        },
      });
      return out;
    };
    // Without peels, drives straight toward (0, -24) -> near-zero turn.
    expect(Math.abs(sample().turn)).toBeLessThan(0.1);

    // With a peel 8 m ahead, steers noticeably away from it.
    const peels = [{ x: 0.3, z: -18 }];
    const filter = vi.spyOn(peels, "filter");
    setAiPeelHazards(() => peels);
    expect(Math.abs(sample().turn)).toBeGreaterThan(0.15);
    expect(filter).not.toHaveBeenCalled();

    // While boosting, commits straight through without peel sidestep.
    npc.ramBoostActiveUntilMs = 5000;
    expect(Math.abs(sample().turn)).toBeLessThan(0.1);
  });

  it("mounts visuals, applies 4-slot bossLean spin, and clears everything on dispose()", () => {
    const scene = new THREE.Scene();
    const engine = createStaffRefreshments("medium");
    engine.syncZone({ index: 3, zoneX: 0, zoneZ: 12, closingShift: true });
    const vis = createStaffRefreshmentsVisuals(scene, { reducedMotion: false });
    expect(scene.children).toContain(vis.root);

    const cart = makeCart(0, { x: 0, z: 12, vx: 10 });
    engine.spins[0] = { from: 0, until: 0.75, side: 1, slideX: 10, slideZ: 0, readyAt: 2.15 };
    engine.time = 0.2;
    vis.update(engine, [cart], 1 / 60, false);
    expect(cart.bossLean).toBeInstanceOf(THREE.Quaternion);

    vis.dispose();
    expect(cart.bossLean).toBeNull();
    expect(scene.children).not.toContain(vis.root);
  });
});
