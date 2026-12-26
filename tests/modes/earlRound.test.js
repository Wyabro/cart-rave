// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Group, InstancedMesh, Mesh, Scene, Sprite } from "three";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { CONFIG } from "../../src/config.js";
import * as audio from "../../src/audioManager.js";
import * as synth from "../../src/sfxSynth.js";
import { createEarlFight } from "../../src/modes/earlFight.js";
import { updateGameFlow } from "../../src/gameFlow.js";
import { clearEarlFight, getEarlFight, prepareEarl, stepEarlFight, updateEarlRound } from "../../src/modes/earlRound.js";
import { createEarlDisplay } from "../../src/modes/earlDisplay.js";
import { EARL_PHASES, getEarlScale } from "../../src/modes/earlRig.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import {
  finishCupLate,
  getCupMatch,
  getCupScreenModel,
  launchBoss,
  launchCupMatch,
  leaveCupMatch,
  openNextChapter,
  recordBossCheckpoint,
  recordBossResult,
  recordCupPodium,
} from "../../src/progression/shiftCups.js";

vi.mock("../../src/physics/rapierInstance.js", async original => ({
  ...await original(),
  RAPIER: { RoundCuboid: class { constructor(x, y, z, r) { Object.assign(this, { x, y, z, r }); } } },
}));

function unlockEarl() {
  getCupScreenModel();
  const ch1Slots = [
    { kind: "human" }, { kind: "npc", name: "Karen" }, { kind: "npc", name: "Kevin" }, { kind: "npc", name: "Wayne" },
  ];
  for (let i = 0; i < 5; i++) {
    const live = launchCupMatch(i);
    if (!live) throw new Error("Failed to start Chapter 1 match");
    recordCupPodium({
      attemptId: live.id, mode: "solo", slots: ch1Slots, levelId: live.levelId, playerSlot: 0,
      scores: [8, 3, 2, 1], winner: 0,
    });
    leaveCupMatch();
  }
  const gary = launchBoss();
  if (!gary) throw new Error("Failed to start Gary");
  recordBossCheckpoint({ attemptId: gary.id, phase: 2 });
  recordBossCheckpoint({ attemptId: gary.id, phase: 3 });
  recordBossResult({ attemptId: gary.id, phase: 3, won: true });
  leaveCupMatch();
  finishCupLate();
  openNextChapter();

  const ch2Slots = [
    { kind: "human" }, { kind: "npc", name: "Karen" }, { kind: "npc", name: "Kevin" }, { kind: "npc", name: "Greg" },
  ];
  for (let i = 0; i < 5; i++) {
    const live = launchCupMatch(i);
    if (!live) throw new Error("Failed to start Chapter 2 match");
    recordCupPodium({
      attemptId: live.id, mode: "solo", slots: ch2Slots, levelId: live.levelId, playerSlot: 0,
      scores: [8, 3, 2, 1], winner: 0,
    });
    leaveCupMatch();
  }
}

function makeCart(x, z, yaw = 0) {
  const pos = { x, y: 0.4, z }, vel = { x: 0, y: 0, z: 0 }, turn = { yaw };
  let enabled = true;
  const shapes = [];
  return {
    pos, vel, turn, shapes, ramBoostActiveUntilMs: 0, pendingRam: null,
    mesh: new Group(),
    collider: {
      setShape: s => shapes.push(s),
      setTranslationWrtParent: vi.fn(),
    },
    body: {
      translation: () => pos,
      rotation: () => ({ x: 0, y: Math.sin(turn.yaw / 2), z: 0, w: Math.cos(turn.yaw / 2) }),
      linvel: () => vel,
      mass: () => 2,
      applyImpulse: vi.fn(),
      isEnabled: () => enabled,
      setEnabled: vi.fn(v => { enabled = v; }),
      setTranslation: vi.fn(),
      setRotation: vi.fn(),
      setLinvel: vi.fn(),
      setAngvel: vi.fn(),
    },
  };
}

function setup(phase = "running") {
  const scene = new Scene();
  // Earl faces -Z; player starts behind him in the dark.
  const carts = [makeCart(8, 12), makeCart(8, 0), makeCart(-10, 10), makeCart(-10, -10)];
  const round = { phase, startedAtMs: 100 };
  const deps = {
    getAllCarts: () => carts,
    getLocalSlotIndex: () => 0,
    getRoundState: () => round,
    isHost: () => true,
    detectGameMode: () => "solo",
    getScene: () => scene,
    addScore: vi.fn(),
    endRound: vi.fn(),
    onGaryImpact: vi.fn(),
    triggerCartShatter: vi.fn(),
  };
  const frame = (elapsed = 0) => updateGameFlow(deps, { now: elapsed, roundNowMs: 100 + elapsed, dt: 1 / 60 });
  return { carts, deps, round, scene, frame };
}

function hitEarl(carts) {
  const [hero, earl] = carts;
  const dx = earl.pos.x - hero.pos.x, dz = earl.pos.z - hero.pos.z, d = Math.hypot(dx, dz) || 1;
  hero.vel.x = dx / d * 20;
  hero.vel.z = dz / d * 20;
  stepEarlFight(carts, 1 / 60);
  getEarlFight().ram(1);
  hero.vel.x = hero.vel.z = 0;
}

afterEach(() => {
  clearEarlFight();
  leaveCupMatch();
  localStorage.clear();
  document.body.replaceChildren();
  settingsStore.getState().setSteadyCamera(false);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Officer Earl host handoff", () => {
  it("keeps Rapier collider sizing deterministic regardless of steadyCamera or reduced motion", () => {
    function runPhaseTransition(steady, reducedMotion) {
      localStorage.clear();
      clearEarlFight();
      leaveCupMatch();
      settingsStore.getState().setSteadyCamera(steady);
      vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
      unlockEarl();
      launchBoss();
      const { carts, frame } = setup();
      const [hero, earl] = carts;
      prepareEarl(earl);
      frame();
      // Advance Phase 1 -> Phase 2 cleanly through real stepEarlFight ticks.
      const strikes = getEarlFight().strikes;
      for (let i = 0; i < strikes; i++) {
        hitEarl(carts);
        if (i < strikes - 1) {
          hero.pos.x = hero.pos.x === 8 ? 26 : 8;
          hero.pos.z = 12;
          for (let t = 0; t < 180; t++) stepEarlFight(carts, 1 / 60);
        }
      }
      expect(getEarlFight().phase).toBe(2);
      // One fixed step after ram() applies the Phase 2 collider snap deterministically.
      stepEarlFight(carts, 1 / 60);
      const shapesAtPromotion = earl.shapes.length;
      // Sample mid-swell visual scale (~0.28s after promotion) and step physics concurrently.
      for (let t = 0; t < 16; t++) stepEarlFight(carts, 1 / 60);
      frame(Math.round(getEarlFight().time * 1000));
      const midVisualScale = earl.mesh.scale.x;
      const shapesDuringSwell = earl.shapes.length;
      const phase2Hull = earl.shapes.at(-1);
      // Verify Phase 2 -> Phase 3 snaps hull width to Phase 3's 1.16 * 1.72 deterministically.
      for (const cam of getEarlFight().cameras) {
        hero.pos.x = cam.x;
        hero.pos.z = cam.z;
        hero.vel.x = 9;
        for (let t = 0; t < 90 && !cam.broken; t++) stepEarlFight(carts, 1 / 60);
        hero.vel.x = 0;
      }
      hero.pos.x = 8;
      hero.pos.z = 12;
      for (let t = 0; t < 180; t++) stepEarlFight(carts, 1 / 60);
      hitEarl(carts);
      stepEarlFight(carts, 1 / 60);
      expect(getEarlFight().phase).toBe(3);
      const phase3Hull = earl.shapes.at(-1);
      return { shapesAtPromotion, shapesDuringSwell, midVisualScale, phase2Hull, phase3Hull };
    }

    const normal = runPhaseTransition(false, false);
    const steady = runPhaseTransition(true, true);

    // Rapier collider snaps once per phase transition — never re-fitted mid-swell and identical across settings.
    expect(normal.shapesDuringSwell).toBe(normal.shapesAtPromotion);
    expect(steady.shapesDuringSwell).toBe(steady.shapesAtPromotion);
    expect(normal.phase2Hull).toEqual(steady.phase2Hull);
    expect(normal.phase3Hull).toEqual(steady.phase3Hull);
    expect(normal.phase2Hull.x).toBeCloseTo((CONFIG.cart.size.x / 2) * EARL_PHASES[2].scale, 6);
    expect(normal.phase3Hull.x).toBeCloseTo(1.16 * EARL_PHASES[3].scale, 6);
    // Visual swell still respects steadyCamera / reduced motion.
    expect(normal.midVisualScale).toBeGreaterThan(EARL_PHASES[2].scale);
    expect(steady.midVisualScale).toBeCloseTo(EARL_PHASES[2].scale, 6);
  });

  it("cleans up extra slots on countdown and resets mismatched boss scale", () => {
    unlockEarl();
    const cup = launchBoss();
    const { carts, deps, round } = setup("countdown");
    const earl = carts[1];
    earl.mesh.userData.bossStockScale = 1;
    earl.mesh.userData.baseScale = 2.5;
    carts[2].mesh.visible = true;
    carts[3].mesh.visible = true;

    expect(updateEarlRound(deps, carts, round, 100, ROUND_DURATION_MS)).toBe(true);
    expect(carts[2].mesh.visible).toBe(false);
    expect(carts[3].mesh.visible).toBe(false);
    expect(carts[2].body.setEnabled).toHaveBeenCalledWith(false);
    expect(carts[3].body.setEnabled).toHaveBeenCalledWith(false);
    expect(earl.mesh.userData.baseScale).toBeCloseTo(getEarlScale(cup.phase), 6);
  });

  it("saves checkpoints, flags codeBrown on Phase 2->3, holds timer while falling, and persists victory", () => {
    unlockEarl();
    const standings = getCupScreenModel().rows;
    expect(launchBoss()?.phase).toBe(1);
    document.body.innerHTML = '<div id="hud"></div>';
    const { carts, deps, scene, frame } = setup();
    const [hero, earl] = carts;
    frame();
    expect(document.querySelector(".gary-hud")).toBeTruthy();

    // Advance Phase 1 -> Phase 2 and verify checkpoint persistence.
    const strikes = getEarlFight().strikes;
    for (let i = 0; i < strikes; i++) {
      hitEarl(carts);
      if (i < strikes - 1) {
        hero.pos.x = hero.pos.x === 8 ? 26 : 8;
        hero.pos.z = 12;
        for (let t = 0; t < 180; t++) stepEarlFight(carts, 1 / 60);
      }
    }
    frame(4000);
    expect(deps.onGaryImpact).toHaveBeenCalled();
    expect(getCupScreenModel().earl.phase).toBe(2);
    expect(getCupMatch().transform).toBeFalsy();

    // Advance Phase 2 -> Phase 3 and verify transform (codeBrown) flag + checkpoint.
    for (const cam of getEarlFight().cameras) {
      hero.pos.x = cam.x;
      hero.pos.z = cam.z;
      hero.vel.x = 9;
      for (let t = 0; t < 90 && !cam.broken; t++) stepEarlFight(carts, 1 / 60);
      hero.vel.x = 0;
    }
    hero.pos.x = 8;
    hero.pos.z = 12;
    for (let t = 0; t < 180; t++) stepEarlFight(carts, 1 / 60);
    hitEarl(carts);
    frame(9000);
    expect(getCupScreenModel().earl.phase).toBe(3);
    expect(getCupMatch().transform).toBe(true);

    // Wait out stun/cooldown, knock Earl off the roof, and expire the round timer while he is falling.
    for (let t = 0; t < 180; t++) stepEarlFight(carts, 1 / 60);
    hitEarl(carts);
    earl.pos.x = 37;
    earl.pos.y = 0.2;
    earl.vel.x = 12;
    expect(getEarlFight().isFalling()).toBe(true);
    frame(ROUND_DURATION_MS + 500);
    // Timer must wait while Earl is already doomed/falling.
    expect(deps.endRound).not.toHaveBeenCalled();
    expect(getEarlFight()).not.toBeNull();

    // Earl crosses fallY -> victory is recorded and resources are disposed.
    earl.pos.y = CONFIG.fall.entryYThreshold - 1;
    stepEarlFight(carts, 1 / 60);
    frame(ROUND_DURATION_MS + 600);
    expect(deps.triggerCartShatter).toHaveBeenCalledTimes(1);
    expect(deps.addScore.mock.calls).toEqual([[0, 1]]);
    expect(deps.endRound).toHaveBeenCalledTimes(1);
    expect(getEarlFight()).toBeNull();
    expect(scene.children).toHaveLength(0);
    expect(earl.mesh.children).toHaveLength(0);
    expect(document.querySelector(".gary-hud")).toBeNull();
    leaveCupMatch();
    expect(getCupScreenModel().rows).toEqual(standings);
    expect(getCupScreenModel().earl.wins).toBe(1);
  });

  it("delivers a single timeout loss and resumes from the saved checkpoint", () => {
    unlockEarl();
    launchBoss();
    document.body.innerHTML = '<div id="hud"></div>';
    const { carts, deps, frame } = setup();
    const [hero] = carts;
    frame();
    const strikes = getEarlFight().strikes;
    for (let i = 0; i < strikes; i++) {
      hitEarl(carts);
      if (i < strikes - 1) {
        hero.pos.x = hero.pos.x === 8 ? 26 : 8;
        hero.pos.z = 12;
        for (let t = 0; t < 180; t++) stepEarlFight(carts, 1 / 60);
      }
    }
    frame(5000);
    expect(getCupScreenModel().earl.phase).toBe(2);

    frame(ROUND_DURATION_MS);
    frame(ROUND_DURATION_MS + 50);
    expect(deps.addScore.mock.calls).toEqual([[1, 1]]);
    expect(deps.endRound).toHaveBeenCalledTimes(1);
    expect(getEarlFight()).toBeNull();
    leaveCupMatch();
    expect(launchBoss()).toMatchObject({ phase: 2, losses: 1 });
  });

  it("plays Earl’s patrol warning and only vents once for a missed rush", () => {
    const display = createEarlDisplay(new Scene(), makeCart(0, 0));
    const fight = createEarlFight(2);
    const play = vi.spyOn(audio, "playSfx");
    try {
      fight.cues.push("charge", "winded");
      display.update(fight);
      display.update(fight);
      expect(play.mock.calls).toEqual([
        ["earlCharge", undefined, { volume: .68 }],
        ["airBrake", undefined, { volume: .73 }],
      ]);
    } finally {
      display.dispose();
    }
  });

  it("uses one lens crack per broken camera and keeps the separate stun bell", () => {
    const display = createEarlDisplay(new Scene(), makeCart(0, 0));
    const fight = createEarlFight(2);
    const play = vi.spyOn(audio, "playSfx");
    const crate = vi.spyOn(synth, "playCrateBreak");
    const bell = vi.spyOn(synth, "playCheckoutBell");
    try {
      fight.cues.push("camera", "dazed");
      display.update(fight);
      display.update(fight);
      expect(play).toHaveBeenCalledExactlyOnceWith("cameraBreak", undefined, { volume: .97 });
      expect(crate).not.toHaveBeenCalled();
      expect(bell).toHaveBeenCalledExactlyOnceWith(2);
    } finally {
      display.dispose();
    }
  });

  it("creates Earl display without Storerooms produce InstancedMesh pools and disposes all GPU resources", () => {
    document.body.innerHTML = '<div id="hud"></div>';
    const scene = new Scene();
    const earl = makeCart(0, 0);
    const display = createEarlDisplay(scene, earl);

    const instanced = [];
    const disposables = new Set();
    for (const root of [scene, earl.mesh]) {
      root.traverse(obj => {
        if (obj instanceof InstancedMesh) instanced.push(obj);
        if (obj instanceof Mesh) {
          disposables.add(obj.geometry);
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat) continue;
            disposables.add(mat);
            if (mat.map) disposables.add(mat.map);
          }
        }
        if (obj instanceof Sprite && obj.material) {
          disposables.add(obj.material);
          if (obj.material.map) disposables.add(obj.material.map);
        }
      });
    }
    // Zero Storerooms produce InstancedMesh pools (planks, bananas, oranges, melons, pulp, splats).
    expect(instanced).toHaveLength(0);
    expect(disposables.size).toBeGreaterThan(0);

    // Exercise clipboard + dust cues on update before disposing.
    const fakeState = {
      time: 1, phase: 1, phaseStart: 0, strikes: 2, vulnerable: false,
      move: "winded", moveUntil: 2, beams: [{ x: 0, z: 0, yaw: 0, half: 0.4, range: 15 }],
      cameras: [], exposure: 0, seen: false, dark: 0.1, openUntil: 2,
      whirl: { from: 0, until: 0, side: 1 }, cues: ["strike"], line: { text: "", until: 0 },
      level: { wind: 1 }, hintLevel: () => 0, isOpen: () => true,
    };
    display.update(fakeState, earl.body, earl.body, 1000);

    const spies = [...disposables].map(item => vi.spyOn(item, "dispose"));
    display.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
    expect(scene.children).toHaveLength(0);
    expect(earl.mesh.children).toHaveLength(0);
    expect(earl.bossLean).toBeNull();
    expect(earl.mesh.userData.earlPose).toBeUndefined();
    expect(document.querySelector(".gary-hud")).toBeNull();
  });
});
