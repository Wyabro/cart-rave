import { expect, it } from "vitest";
import { directLate, lateShots } from "../../src/ui/lateShots.js";

it("restores the clock and camera when seeking backwards across the minute", () => {
  const director = directLate();
  try {
    expect(lateShots().reduce((t, shot) => t + shot.duration, 0)).toBeCloseTo(10);
    const before = director.renderAt(8.4);
    expect(before.tick).toBe(0);
    expect(director.renderAt(9.1).tick).toBe(1);
    expect(director.renderAt(8.4)).toEqual(before);
  } finally {
    director.dispose();
  }
});
