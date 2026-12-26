// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import * as audio from "../../src/audioManager.js";
import * as synth from "../../src/sfxSynth.js";
import {
  GARY_PHASE_VISUAL_CONFIG,
  computeGaryPitchRad,
  createGaryArmor,
  createGaryPhaseRig,
  createGaryTransporter,
  getGaryPhaseScale,
  getGaryPhaseVisualConfig,
} from "../../src/modes/garyVisuals.js";

// The banana's painted skin needs a canvas context. happy-dom has none.
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(/** @type {any} */ (new Proxy({}, {
  get:(_, key) => key === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {},
  set:() => true,
})));

const DEG2RAD = Math.PI / 180;

it("plays Gary’s windup, gloat and missed rush once each", async () => {
  const { createGaryDisplay } = await import("../../src/modes/garyDisplay.js");
  const { createGaryFight } = await import("../../src/modes/garyFight.js");
  const display = createGaryDisplay(new THREE.Scene(), { mesh: new THREE.Group() });
  const fight = createGaryFight();
  const play = vi.spyOn(audio, "playSfx");
  try {
    fight.cues.push("charge", "gloat", "winded");
    display.update(fight);
    display.update(fight);
    expect(play.mock.calls).toEqual([
      ["garyCharge", undefined, { volume: .83 }],
      ["garyGloat", undefined, { volume: .76 }],
      ["airBrake", undefined, { volume: .73 }],
    ]);
  } finally {
    play.mockRestore();
    display.dispose();
  }
});

it("plays one fruit slap on deflection and keeps Gary's slip and restock cues", async () => {
  const { createGaryDisplay } = await import("../../src/modes/garyDisplay.js");
  const { createGaryFight } = await import("../../src/modes/garyFight.js");
  const display = createGaryDisplay(new THREE.Scene(), { mesh: new THREE.Group() });
  const fight = createGaryFight();
  const play = vi.spyOn(audio, "playSfx");
  const bell = vi.spyOn(synth, "playCheckoutBell");
  try {
    fight.cues.push("return");
    display.update(fight);
    display.update(fight);
    expect(play).toHaveBeenCalledExactlyOnceWith("bananaReturn", undefined, { volume: .94 });
    expect(bell).not.toHaveBeenCalled();
    play.mockClear();
    fight.cues.push("launch", "repair");
    display.update(fight);
    display.update(fight);
    expect(play.mock.calls).toEqual([
      ["bananaLaunch", undefined, { volume: .88 }], ["armorRepair", undefined, { volume: .79 }],
    ]);
    fight.cues.push("slip", "restock");
    display.update(fight);
    expect(play).toHaveBeenLastCalledWith("bananaSlip");
    expect(bell).toHaveBeenCalledExactlyOnceWith(1);
  } finally {
    play.mockRestore();
    bell.mockRestore();
    display.dispose();
  }
});

it("uses the fight state without resizing the boss or retaining attachments", async () => {
  const { createGaryDisplay } = await import("../../src/modes/garyDisplay.js");
  const { createGaryFight } = await import("../../src/modes/garyFight.js");
  const scene = new THREE.Scene(), mesh = new THREE.Group();
  mesh.scale.setScalar(1.48);
  const display = createGaryDisplay(scene, { mesh });
  const fight = createGaryFight();
  for (const phase of [1,2,3]) {
    fight.phase = phase;
    fight.time += 1;
    display.update(fight);
    expect(mesh.scale.x).toBe(1.48);
    expect(mesh.userData.garyPose.phase).toBe(phase);
    expect(mesh.getObjectByName("Produce armor").visible).toBe(phase === 2);
    expect(mesh.getObjectByName("CrackedLeftLens").visible).toBe(phase === 3);
  }
  display.dispose();
  expect(mesh.children).toHaveLength(0);
  expect(scene.children).toHaveLength(0);
  expect(mesh.userData.garyPose).toBeUndefined();
});

describe("GARY_PHASE_VISUAL_CONFIG", () => {
  it("defines progressive scale targets and phase transformation presets", () => {
    expect(GARY_PHASE_VISUAL_CONFIG[1].scale).toBeCloseTo(1.32);
    expect(GARY_PHASE_VISUAL_CONFIG[2].scale).toBeCloseTo(1.56);
    expect(GARY_PHASE_VISUAL_CONFIG[3].scale).toBeCloseTo(1.82);

    // Phase 1: Employee Orientation
    expect(GARY_PHASE_VISUAL_CONFIG[1].tieAngleDeg).toBe(0);
    expect(GARY_PHASE_VISUAL_CONFIG[1].crackedLeftLens).toBe(false);
    expect(GARY_PHASE_VISUAL_CONFIG[1].bananaLayout).toBe("neat");

    // Phase 2: Management Intervention
    expect(GARY_PHASE_VISUAL_CONFIG[2].tieAngleDeg).toBeGreaterThanOrEqual(9);
    expect(GARY_PHASE_VISUAL_CONFIG[2].tieAngleDeg).toBeLessThanOrEqual(13);
    expect(GARY_PHASE_VISUAL_CONFIG[2].crackedLeftLens).toBe(false);
    expect(GARY_PHASE_VISUAL_CONFIG[2].bananaLayout).toBe("shifted");
    expect(GARY_PHASE_VISUAL_CONFIG[2].cratesVisible).toBe(true);

    // Phase 3: Hostile Work Environment
    expect(GARY_PHASE_VISUAL_CONFIG[3].tieAngleDeg).toBeLessThanOrEqual(-28);
    expect(GARY_PHASE_VISUAL_CONFIG[3].tieAngleDeg).toBeGreaterThanOrEqual(-34);
    expect(GARY_PHASE_VISUAL_CONFIG[3].crackedLeftLens).toBe(true);
    expect(GARY_PHASE_VISUAL_CONFIG[3].crackOffsetZ).toBeCloseTo(-0.004);
    expect(GARY_PHASE_VISUAL_CONFIG[3].bananaLayout).toBe("scattered");
    expect(GARY_PHASE_VISUAL_CONFIG[3].accelPitchDeg).toBeCloseTo(6.5);
    expect(GARY_PHASE_VISUAL_CONFIG[3].brakePitchDeg).toBeCloseTo(-8.0);
  });

  it("clamps phase lookup safely and handles scale interpolation", () => {
    expect(getGaryPhaseVisualConfig(0).phase).toBe(1);
    expect(getGaryPhaseVisualConfig(99).phase).toBe(3);

    expect(getGaryPhaseScale(1, 1)).toBeCloseTo(1.32);
    expect(getGaryPhaseScale(2, 0, 1)).toBeCloseTo(1.32);
    expect(getGaryPhaseScale(2, 1, 1)).toBeCloseTo(1.56);
    expect(getGaryPhaseScale(3, 0.25, 2, true)).toBeCloseTo(1.82);
  });
});

describe("computeGaryPitchRad", () => {
  it("damps cleanly toward +6.5° accel and -8.0° brake limits in Phase 3", () => {
    let accelPitch = 0;
    for (let i = 0; i < 120; i++) {
      accelPitch = computeGaryPitchRad(1, 3, false, accelPitch, 1 / 60);
    }
    expect(accelPitch).toBeCloseTo(6.5 * DEG2RAD, 3);

    let brakePitch = 0;
    for (let i = 0; i < 120; i++) {
      brakePitch = computeGaryPitchRad(-1, 3, false, brakePitch, 1 / 60);
    }
    expect(brakePitch).toBeCloseTo(-8.0 * DEG2RAD, 3);
  });

  it("applies gentler pitch under reducedMotion", () => {
    let normal = 0;
    let reduced = 0;
    for (let i = 0; i < 120; i++) {
      normal = computeGaryPitchRad(-1, 3, false, normal, 1 / 60);
      reduced = computeGaryPitchRad(-1, 3, true, reduced, 1 / 60);
    }
    expect(Math.abs(reduced)).toBeLessThan(Math.abs(normal) * 0.5);
    expect(reduced).toBeLessThan(0);
  });
});

describe("createGaryTransporter", () => {
  it("preserves backward compatibility with legacy 3-arg update()", () => {
    const scene = new THREE.Scene();
    const rig = createGaryTransporter();
    scene.add(rig.group);

    rig.update(1.5, 0, false);
    expect(rig.group.visible).toBe(false);

    rig.update(2.0, 1, false);
    expect(rig.group.visible).toBe(true);
    expect(rig.group.rotation.x).toBe(0);
    expect(rig.beacon.rotation.y).toBeCloseTo(12);

    rig.update(2.0, 1, true);
    expect(rig.beacon.rotation.y).toBe(0);

    rig.dispose();
    expect(rig.group.parent).toBeNull();
  });

  it("drives vent plumes and frost-to-amber vulnerable rim state", () => {
    const rig = createGaryTransporter();
    rig.update(1.0, 1, false, { phase: 3, ventBursting: true, ventProgress: 0.5 });
    expect(rig.plumes.every(p => p.visible)).toBe(true);
    expect(rig.frostLines.material.color.getHex()).toBe(0x7cfaff);

    rig.update(1.0, 1, true, { phase: 3, vulnerable: true });
    expect(rig.plumes.every(p => p.visible)).toBe(true);
    // Steady amber under reducedMotion
    expect(rig.frostLines.material.color.getHex()).toBe(0xff7500);

    rig.dispose();
  });
});

describe("createGaryArmor", () => {
  it("clears an active flash when the setting changes or the intensity is zero", () => {
    const armor = createGaryArmor();
    for (const opts of [{ impactFlashesEnabled: false }, { reducedMotion: true }, { flashIntensity: 0 }]) {
      armor.update(0, { leftState: "flash" });
      armor.update(.05, opts);
      expect(armor.crates[0].material.emissiveIntensity).toBe(0);
      expect(armor.crates[0].scale.x).toBe(1);
    }
    armor.dispose();
  });

  it("preserves children[0..1] visibility contract and supports per-crate break states", () => {
    const armor = createGaryArmor();
    expect(armor.group.children.length).toBe(2);

    // Legacy direct visibility control
    armor.group.children[1].visible = false;
    expect(armor.group.children[1].visible).toBe(false);

    // State machine: intact -> flash -> broken
    armor.update(0.1, { leftState: "intact", rightState: "flash", flashIntensity: 1 });
    expect(armor.getStates()).toEqual(["intact", "flash"]);
    expect(armor.crates[0].visible).toBe(true);
    expect(armor.crates[0].material.emissiveIntensity).toBe(0);
    expect(armor.crates[1].visible).toBe(true);
    expect(armor.crates[1].material.emissiveIntensity).toBeGreaterThan(0);

    armor.update(.15, { plates: 1, flashSide: "right", flashIntensity: .8 });
    expect(armor.getStates()).toEqual(["intact", "flash"]);
    armor.update(.16, { plates: 1, flashSide: "right", flashIntensity: .8, impactFlashesEnabled: false });
    expect(armor.getStates()).toEqual(["intact", "broken"]);
    armor.update(0.2, { plates: 1 });
    expect(armor.getStates()).toEqual(["intact", "broken"]);
    expect(armor.crates[0].visible).toBe(true);
    expect(armor.crates[1].visible).toBe(false);

    armor.update(0.3, { plates: 0 });
    expect(armor.getStates()).toEqual(["broken", "broken"]);
    expect(armor.crates[0].visible).toBe(false);
    expect(armor.crates[1].visible).toBe(false);

    armor.dispose();
  });
});

describe("createGaryPhaseRig", () => {
  it("gates cracked left-lens strictly to Phase 3 with -0.004 Z-offset", () => {
    const rig = createGaryPhaseRig();

    rig.update(0, { phase: 1 });
    expect(rig.crackGroup.visible).toBe(false);
    expect(rig.eyewearState.crackedLeftLens).toBe(false);
    expect(rig.tiePivot.rotation.z).toBeCloseTo(0);

    rig.update(0, { phase: 2 });
    expect(rig.crackGroup.visible).toBe(false);
    expect(rig.eyewearState.crackedLeftLens).toBe(false);
    expect(rig.tiePivot.position.y).toBeCloseTo(-0.04);

    rig.update(0, { phase: 3 });
    expect(rig.crackGroup.visible).toBe(true);
    expect(rig.crackGroup.position.z).toBeCloseTo(-0.004);
    expect(rig.eyewearState.crackedLeftLens).toBe(true);
    expect(rig.tiePivot.position.y).toBeCloseTo(-0.06);

    rig.dispose();
  });

  it("shifts banana layout per phase and drives Phase 3 vent eruption + vulnerable state", () => {
    const rig = createGaryPhaseRig();

    rig.update(0, { phase: 1 });
    const neatX0 = rig.bananas[0].position.x;
    expect(rig.state.bananaLayout).toBe("neat");
    expect(rig.ventGroup.visible).toBe(false);

    rig.update(0, { phase: 2 });
    expect(rig.state.bananaLayout).toBe("shifted");
    expect(rig.bananas[0].position.x).not.toBeCloseTo(neatX0, 3);

    rig.update(1.0, { phase: 3, ventActive: true, ventBursting: true, ventProgress: 0.5, vulnerable: true }, true);
    expect(rig.state.bananaLayout).toBe("scattered");
    expect(rig.ventGroup.visible).toBe(true);
    expect(rig.ventColumn.visible).toBe(true);
    expect(rig.ventRing.material.color.getHex()).toBe(0xff7500);

    rig.dispose();
  });

  it("disposes all geometries and unique materials cleanly", () => {
    const scene = new THREE.Scene();
    const rig = createGaryPhaseRig();
    scene.add(rig.group);

    const geoSpies = [];
    const matSpies = new Set();
    rig.group.traverse(node => {
      if (node instanceof THREE.Mesh) {
        geoSpies.push(vi.spyOn(node.geometry, "dispose"));
        matSpies.add(node.material);
      }
    });
    const matDisposeSpies = [...matSpies].map(m => vi.spyOn(m, "dispose"));

    rig.dispose();

    expect(rig.group.parent).toBeNull();
    expect(geoSpies.length).toBeGreaterThan(0);
    for (const s of geoSpies) expect(s).toHaveBeenCalledTimes(1);
    for (const s of matDisposeSpies) expect(s).toHaveBeenCalledTimes(1);
  });
});
