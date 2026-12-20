import { afterEach, describe, expect, it, vi } from "vitest";
import * as audio from "../../src/audioManager.js";
import * as THREE from "three";
import { createKoCues, ramCue } from "../../src/effects/impactCues.js";
import { createImpactTrails } from "../../src/effects/impactTrails.js";
import {
  clearCinematicImpacts, disposeCinematicImpacts, rememberGuestApproach, showKoImpact,
  showRamImpact, updateCinematicImpacts,
} from "../../src/effects/cinematicImpacts.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { rebuildKOEvent } from "../../src/scoring/koEvent.js";
import { arenaVfxReactor } from "../../src/scoring/koReactors.js";
import { initSfxSynth } from "../../src/sfxSynth.js";

const camera = new THREE.PerspectiveCamera(57, 16 / 9, .1, 400);
const point = new THREE.Vector3(0, 1, -10);
const slots = [0, 1, 2, 3].map(slot => ({ slotIndex: slot, mesh: { position: point.clone() } }));
const enabled = settingsStore.getState().impactFlashesEnabled;

afterEach(() => {
  settingsStore.setState({ impactFlashesEnabled: enabled });
  disposeCinematicImpacts();
  vi.unstubAllGlobals();
  initSfxSynth(null, {});
});

describe("cinematic cue selection", () => {
  it("uses impulse for ordinary rams and the actual boost flag for Nitro", () => {
    expect([.12, .6, .79, .8, 1, NaN, Infinity].map(i => ramCue(i, false)))
      .toEqual([null, "light", "light", "heavy", "heavy", null, null]);
    expect(ramCue(.41, true)).toBe("nitro");
    expect(ramCue(1.35, true)).toBe("nitro");
  });

  it.each([0, 1, 2, 3])("deduplicates the scorer's early and final events in slot %i", a => {
    const cues = createKoCues();
    const victim = (a + 1) % 4;
    expect(cues.receive(a, victim, 0, { early: true })).toBe("single");
    expect(cues.receive(a, victim, 80, { early: true })).toBeNull();
    expect(cues.receive(a, victim, 2300)).toBeNull();
    expect(cues.receive(a, victim, 2380, { early: true })).toBeNull();
    expect(cues.receive(a, victim, 3900)).toBe("single");
  });

  it("handles missing and reordered early notices and keeps the chain per attacker", () => {
    const { receive } = createKoCues();
    expect(receive(0, 1, 900)).toBe("single");
    expect(receive(0, 1, 904, { early: true })).toBeNull();
    expect(receive(3, 0, 960)).toBe("single");
    expect(receive(0, 2, 1200)).toBe("chain");
    expect(receive(0, 3, 2500)).toBe("chain");
    expect(receive(0, 1, 3901)).toBe("single");
    expect(receive(null, 2, 4100)).toBeNull();
    expect(receive(0, 0, 4300)).toBeNull();
  });

  it("waits for the sudden-death result, awards one receipt and rearms for a rematch", () => {
    const c = createKoCues();
    expect(c.receive(2, 0, 0, { early: true, sudden: true })).toBeNull();
    expect(c.receive(0, 2, 99, { final: true })).toBe("receipt");
    expect(c.receive(0, 2, 130, { final: true })).toBeNull();
    expect(c.receive(2, 0, 155)).toBeNull();
    c.reset();
    expect(c.receive(2, 1, 222)).toBe("single");
    expect(c.receive(2, 3, 262, { final: true })).toBe("receipt");
  });
});

function view(scene, time, phase = "running") {
  updateCinematicImpacts(scene, camera, time, phase);
  return scene.getObjectByName("cinematicImpactTrails");
}
it("only lowers the matching crash when a nearby accent plays", () => {
  const surge = vi.spyOn(audio, "playRamSurge").mockReturnValue(true);
  const scene = new THREE.Scene();
  const lower = vi.fn();
  try {
    showRamImpact(new THREE.Vector3(0, 0, -40), 1, false, 100, lower);
    view(scene, 100);
    expect(lower).not.toHaveBeenCalled();
    showRamImpact(point, 1, false, 200, lower);
    view(scene, 200);
    expect(lower).toHaveBeenCalledTimes(1);
    showRamImpact(point, 1, true, 225, lower);
    view(scene, 225);
    expect(surge).toHaveBeenCalledTimes(1);
    surge.mockReturnValue(false);
    showRamImpact(point, 1, true, 400, lower);
    view(scene, 400);
    expect(surge).toHaveBeenCalledTimes(2);
    expect(lower).toHaveBeenCalledTimes(1);
  } finally {
    surge.mockRestore();
  }
});

function attributes(mesh) {
  const g = mesh.geometry;
  return ["position", "color"].map(name => g.attributes[name].array.slice(0, g.drawRange.count * 3));
}

describe("impact rendering", () => {
  it("uses absolute ages even after skipped frames", () => {
    const trails = createImpactTrails();
    const shot = { origin: point, strength: 1, seed: 137, neon: true, ko: true,
      right: new THREE.Vector3(1, 0, 0), back: new THREE.Vector3(0, 0, 1) };
    const sample = age => {
      trails.draw(camera, shot, age, false);
      trails.flush();
      return attributes(trails.mesh);
    };
    const expected = sample(.2);
    for (const fps of [30, 60, 120]) {
      for (let i = 0; i < fps / 5; i++) sample(i / fps);
      const actual = sample(.2);
      expect(actual.every((v, i) => v.every((f, j) => f === expected[i][j]))).toBe(true);
    }
    expect(expected[0].length).toBeGreaterThan(0);
  });

  it("keeps sparks on their paths when a lightning branch changes", () => {
    const trails = createImpactTrails();
    const shot = { origin: point, strength: 1, seed: 137, neon: true, ko: false,
      right: new THREE.Vector3(1, 0, 0), back: new THREE.Vector3(0, 0, 1) };
    function sample(t) {
      trails.draw(camera, shot, t, false);
      trails.flush();
      return attributes(trails.mesh)[0];
    }
    const before = sample(1 / 15 - 1e-8);
    const after = sample(1 / 15 + 1e-8);
    // At this age all sparks and four glow ribbons are still visible.
    expect(before.length).toBe(after.length);
    expect(before.slice(-192).every((v, i) => Math.abs(v - after[after.length - 192 + i]) < 1e-5)).toBe(true);
  });

  it("uses a fast guest approach only for a nearby, forward contact and ignores repeated touches", () => {
    const scene = new THREE.Scene();
    const velocity = new THREE.Vector3(0, 0, -22.9);
    function contact(x, z, age, repeat = false) {
      clearCinematicImpacts();
      rememberGuestApproach(new THREE.Vector3(x, 1, z), velocity, 10);
      expect(view(scene, 12).visible).toBe(false);
      showRamImpact(point, .134, false, 10 + age);
      if (repeat) showRamImpact(point, .29, false, 35 + age);
      return view(scene, 110 + age).geometry.drawRange.count;
    }
    // One heavy spray has 24 trails, two ribbons per trail, six vertices
    // per ribbon and four glow ribbons. A second touch must not double it.
    const maxHeavy = (24 * 2 + 4) * 6;
    const heavy = contact(0, -8, 80);
    expect(heavy).toBeGreaterThan(240);
    expect(heavy).toBeLessThanOrEqual(maxHeavy);
    expect(contact(0, -8, 80, true)).toBe(heavy);
    expect(contact(0, -8, 220)).toBeGreaterThan(240);
    expect(contact(0, -8, 270)).toBe(0);
    expect(contact(0, -11, 80)).toBe(0);
    expect(contact(3, -8, 80)).toBe(0);
    expect(contact(0, 3, 80)).toBe(0);
    clearCinematicImpacts();
    showRamImpact(point, .28, false, 110);
    const light = view(scene, 200).geometry.drawRange.count;
    expect(light).toBeGreaterThan(0);
    expect(light).toBeLessThan(heavy / 2);
  });

  it("bounds pileups, ignores bad positions, and clears the arena resources", () => {
    const scene = new THREE.Scene();
    showRamImpact({ x: NaN, y: 0, z: 2 }, 1, true, 0);
    expect(view(scene, 20).visible).toBe(false);
    for (let i = 0; i < 100; i++) showRamImpact(point, 1.35, !!(i % 2), 30);
    showKoImpact(camera, slots, 0, 1, {}, 50);
    showKoImpact(camera, slots, 0, 2, {}, 55);
    const mesh = view(scene, 115);
    expect(mesh.visible).toBe(true);
    expect(mesh.geometry.drawRange.count).toBeLessThan(mesh.geometry.attributes.position.count);
    expect(attributes(mesh).every(v => v.every(Number.isFinite))).toBe(true);
    expect(view(scene, 1400).visible).toBe(false);
    disposeCinematicImpacts();
    expect(scene.children).toHaveLength(0);
  });

  it("keeps a chain visible when its next victim is off camera", () => {
    const scene = new THREE.Scene();
    const hidden = { mesh: { position: new THREE.Vector3(0, 0, 180) } };
    showKoImpact(camera, [hidden, slots[1], hidden], 0, 1, {}, 10);
    showKoImpact(camera, [hidden, slots[1], hidden], 0, 2, {}, 300);
    const mesh = view(scene, 330);
    const color = attributes(mesh)[1];
    expect(color.some((v, i) => i % 3 === 2 && v > 1)).toBe(true);
    settingsStore.setState({ impactFlashesEnabled: false });
    expect(view(scene, 350).visible).toBe(false);
    settingsStore.setState({ impactFlashesEnabled: true });
    expect(view(scene, 375).visible).toBe(false);
  });

  it("renders the same final-blow receipt on the host and from a rebuilt guest fall", () => {
    const gradient = { addColorStop() {} };
    const ctx = new Proxy({ createLinearGradient: () => gradient }, { get: (o, k) => o[k] ?? (() => {}) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) });
    const scene = new THREE.Scene();
    const event = { victimSlotIndex: 0, attackerSlotIndex: 3, isFinalBlow: true, isKill: true };
    const remote = rebuildKOEvent({ slotId: 0, attackerSlot: 3, isFinalBlow: true },
      { getAllCarts: () => slots, getNetSlots: () => [] });
    for (const data of [event, remote]) {
      const ctx = { onArenaKoFlash: e => showKoImpact(camera, slots, e.attackerSlotIndex,
        e.victimSlotIndex, { final: e.isFinalBlow }, 50) };
      arenaVfxReactor(data, ctx);
      view(scene, 200);
      const ticket = scene.getObjectByName("finalBlowReceipt");
      expect(ticket.visible).toBe(true);
      const fullSize = ticket.scale.x;
      camera.userData.cinematicState = { onStage: true };
      view(scene, 2000, "podium");
      expect(ticket.visible).toBe(true);
      const projected = ticket.position.clone().project(camera);
      expect(projected.x).toBeCloseTo(-.82);
      expect(projected.y).toBeCloseTo(.61);
      expect(ticket.scale.x).toBeLessThan(fullSize);
      delete camera.userData.cinematicState;
      view(scene, 3550, "podium");
      expect(ticket.visible).toBe(false);
      view(scene, 3600, "countdown");
      view(scene, 0);
    }
    clearCinematicImpacts();
    expect(scene.getObjectByName("finalBlowReceipt").visible).toBe(false);
  });

  it("keeps SFX independent from flash settings and respects mute", () => {
    const scene = new THREE.Scene();
    const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    const oscillator = vi.fn(() => ({ frequency: param, connect() {}, start() {}, stop() {} }));
    const context = { state: "running", currentTime: 0, createOscillator: oscillator,
      createGain: () => ({ gain: param, connect() {} }) };
    let muted = true;
    initSfxSynth({ context }, { getSfxVolume: () => .25, getIsMuted: () => muted });
    settingsStore.setState({ impactFlashesEnabled: false });
    showRamImpact(point, 1, true, 10);
    view(scene, 40);
    expect(oscillator).not.toHaveBeenCalled();
    muted = false;
    showRamImpact(point, 1, true, 120);
    expect(view(scene, 150).visible).toBe(false);
    expect(oscillator).toHaveBeenCalled();
  });
});
