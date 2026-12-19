import { afterEach, describe, expect, it, vi } from "vitest";
import { fadeOutSfx, playRamRise } from "../../src/audioManager.js";
import { clearRamRise, sampleRamApproach, updateRamRise } from "../../src/effects/ramApproach.js";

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
