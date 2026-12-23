import { afterEach, describe, expect, it, vi } from "vitest";
import { fadeOutSfx, playRamRise } from "../../src/audioManager.js";
import { missedBoost, ramContactFeedback, clearRamRise, sampleRamApproach, updateRamRise } from "../../src/effects/ramApproach.js";

vi.mock("../../src/audioManager.js", () => ({
  playRamRise: vi.fn(() => 41),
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
