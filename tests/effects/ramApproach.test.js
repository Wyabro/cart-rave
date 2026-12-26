// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Quaternion, Vector3 } from "three";
import { fadeOutSfx, playRamRise, playSfx } from "../../src/audioManager.js";
import { missedBoost, ramContactFeedback, clearRamRise, sampleRamApproach, updateRamRise, updateFlyby } from "../../src/effects/ramApproach.js";
import { applySnapshotToCartBody } from "../../src/netcode.js";

vi.mock("../../src/audioManager.js", () => ({
  playRamRise: vi.fn(() => 41),
  playSfx: vi.fn(() => 42),
  fadeOutSfx: vi.fn(),
}));

afterEach(() => {
  clearRamRise();
  vi.clearAllMocks();
});

function pair(now, { x = 0, y = 0, z = 9.6, speed = 20, stale = false } = {}) {
  sampleRamApproach(2, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: speed }, now);
  sampleRamApproach(0, { x, y, z }, { x: 0, y: 0, z: 0 }, stale ? now - 16 : now);
  updateRamRise(2, now);
}

describe("close flybys", () => {
  function crossing(now, x = -5.3, z = 3, speed = 20, y = 0) {
    const origin = { x: 0, y: 0, z: 0 };
    sampleRamApproach(0, origin, origin, now);
    sampleRamApproach(1, { x, y, z }, { x: speed, y: 0, z: 0 }, now);
    updateFlyby(0, now);
  }

  it("plays once for a fast pass, then gives the tail room to finish", () => {
    crossing(100);
    crossing(230, -2.7, 4.8);
    crossing(370, 0);
    crossing(900);
    expect(playSfx).toHaveBeenCalledExactlyOnceWith("flyby", "leftToRight", { volume: .94 });
    expect(fadeOutSfx).not.toHaveBeenCalled();
  });

  it.each([
    // camera yaw, rival offset, local velocity, rival velocity, sweep
    [0, [5, 3], [0, 0], [-20, 0], "rightToLeft"],
    [Math.PI, [-5, 3], [0, 0], [20, 0], "rightToLeft"],
    [Math.PI / 2, [3, 5], [0, 0], [0, -20], "leftToRight"],
    [0, [5, 3], [32, 0], [12, 0], "rightToLeft"],
    [0, [3, -5], [0, 0], [-.1, 20], "leftToRight"],
    [0, [-3, -5], [0, 0], [.1, 20], "rightToLeft"],
  ])("uses camera-relative motion for pass %#", (yaw, [x, z], [lx, lz], [rx, rz], sweep) => {
    const camera = { quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw) };
    sampleRamApproach(0, { x: 0, y: 0, z: 0 }, { x: lx, y: 0, z: lz }, 100);
    sampleRamApproach(1, { x, y: 0, z }, { x: rx, y: 0, z: rz }, 100);
    updateFlyby(0, 100, camera);
    expect(playSfx).toHaveBeenCalledExactlyOnceWith("flyby", sweep, { volume: .94 });
  });

  it("ignores head-ons, distant, high, slow, departing and stale carts", () => {
    crossing(50, -12);
    crossing(100, -5, 1);
    crossing(200, -5, 7);
    crossing(300, -5, 3, 20, 4);
    crossing(400, -2.5, 3, 10);
    crossing(450, -5, 3, NaN);
    crossing(500, 12);
    updateFlyby(0, 510);
    expect(playSfx).not.toHaveBeenCalled();
  });

  it("fades the lead-in if the other cart veers away", () => {
    crossing(10);
    crossing(130, -3, 7);
    expect(fadeOutSfx).toHaveBeenCalledExactlyOnceWith("flyby", 42, 40);
  });

  it("cuts an approach if it turns into a collision or the player disappears", () => {
    const local = { slotIndex: 0 };
    crossing(10);
    ramContactFeedback({ slotIndex: 1 }, local, 1, local, 150);
    expect(fadeOutSfx).toHaveBeenCalledExactlyOnceWith("flyby", 42, 40);
    crossing(2000);
    updateFlyby(-1, 2016);
    expect(fadeOutSfx).toHaveBeenCalledTimes(2);
  });
});

describe("Power Surge approach", () => {
  it("fades a pass once, but lets a confirmed contact resolve", () => {
    pair(100);
    pair(500, { z: -1 });
    pair(510, { z: -2 });
    expect(fadeOutSfx).toHaveBeenCalledWith("powerSurge", 41, 70);
    pair(900);
    const local = { slotIndex: 2 };
    const victim = { slotIndex: 0 };
    ramContactFeedback(local, victim, .55, local, 1200);
    expect(victim._shoveSmokeUntilMs).toBe(1520);
    pair(1300, { z: -1 });
    expect(fadeOutSfx).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])("only a mutual clash counts when the other cart gets credit (clash %s)", clash => {
    const local = { mesh: { visible: true }, ramBoostActiveUntilMs: 500 };
    missedBoost(local, 100, true);
    ramContactFeedback({}, local, 1.35, local, 200, clash);
    expect(missedBoost(local, 500, true)).toBe(!clash);
    expect(local._bleedUntil > 500).toBe(!clash);
  });

  it("resolves a miss once and suppresses a hit even on the first boost frame", () => {
    const cart = { mesh: { visible: true }, ramBoostActiveUntilMs: 500 };
    missedBoost(cart, 100, true);
    ramContactFeedback(cart, {}, .19, cart, 200);
    expect(missedBoost(cart, 500, true)).toBe(true);
    expect(cart._bleedUntil).toBe(680);
    expect(missedBoost(cart, 510, true)).toBe(false);
    cart.ramBoostActiveUntilMs = 1500;
    ramContactFeedback(cart, {}, .20, cart, 1000);
    missedBoost(cart, 1000, true);
    expect(missedBoost(cart, 1500, true)).toBe(false);
    cart.ramBoostActiveUntilMs = 2500;
    missedBoost(cart, 2000, true);
    cart.ramBoostActiveUntilMs = 0;
    cart._hostBoostEnded = true;
    expect(missedBoost(cart, 2400, true)).toBe(true);
    expect(missedBoost(cart, 2416, true)).toBe(false);
    expect(cart._bleedUntil).toBe(2580);
  });

  it("uses relative motion and plays one rise for a fast approach in either direction", () => {
    pair(100);
    pair(116, { z: 9.28 });
    expect(playRamRise).toHaveBeenCalledTimes(1);
    expect(playRamRise.mock.calls[0][0]).toBeCloseTo(1);
    sampleRamApproach(1, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 8 }, 901);
    sampleRamApproach(3, { x: 0, y: 0, z: 8 }, { x: 0, y: 0, z: -12 }, 901);
    updateRamRise(1, 901);
    expect(playRamRise).toHaveBeenCalledTimes(2);
    expect(playRamRise.mock.calls[1][0]).toBeCloseTo(.38 / .30);
  });

  it("rejects distant, slow, late, separated, invalid and missing samples", () => {
    for (const opts of [
      { z: 14 }, { z: 5, speed: 10 }, { z: 3 }, { speed: -20 },
      { y: 3 }, { x: 3 }, { stale: true }, { speed: NaN },
    ]) pair(100, opts);
    updateRamRise(-1, 100);
    expect(playRamRise).not.toHaveBeenCalled();
  });

  it("preserves a frame-1 guest boost hit when a host snapshot latches and extends the boost window", () => {
    const nowSpy = vi.spyOn(performance, "now").mockReturnValue(1005);
    try {
      const cart = {
        mesh: { visible: true },
        ramBoostActiveUntilMs: 1500,
        ramBoostDurationMs: 500,
        body: {
          setTranslation: vi.fn(),
          setRotation: vi.fn(),
          setLinvel: vi.fn(),
          setAngvel: vi.fn(),
        },
      };
      // Frame-1 predicted contact happens before missedBoost observes the window.
      ramContactFeedback(cart, {}, .6, cart, 1000);
      // Host snapshot latches and extends ramBoostActiveUntilMs past 1500.
      applySnapshotToCartBody(cart, { p: [0, 1, 0], q: [0, 0, 0, 1], lv: [0, 0, 0], av: [0, 0, 0], b: true });
      expect(cart.ramBoostActiveUntilMs).toBeGreaterThan(1500);
      expect(cart._boostContactUntil).toBe(cart.ramBoostActiveUntilMs);

      expect(missedBoost(cart, 1016, true)).toBe(false);
      expect(cart._boostHitLanded).toBe(true);

      // Host ends the boost — must NOT emit a false missed-boost bleed.
      nowSpy.mockReturnValue(1800);
      applySnapshotToCartBody(cart, { p: [0, 1, 0], q: [0, 0, 0, 1], lv: [0, 0, 0], av: [0, 0, 0], b: false });
      expect(missedBoost(cart, 1800, true)).toBe(false);
      expect(cart._bleedUntil || 0).toBe(0);

      // A subsequent unhit boost still triggers the missed-boost bleed normally.
      cart.ramBoostActiveUntilMs = 2600;
      expect(missedBoost(cart, 2100, true)).toBe(false);
      expect(missedBoost(cart, 2600, true)).toBe(true);
      expect(cart._bleedUntil).toBe(2780);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("cancels the rise on a reset and discards previous poses", () => {
    pair(100);
    clearRamRise();
    expect(fadeOutSfx).toHaveBeenCalledWith("powerSurge", 41, 18);
    updateRamRise(2, 100);
    expect(playRamRise).toHaveBeenCalledTimes(1);
    pair(110);
    expect(playRamRise).toHaveBeenCalledTimes(2);
  });
});
