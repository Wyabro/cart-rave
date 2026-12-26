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

it("lets Kevin roll before settling, holding his pose through the minute",()=>{
  const animated=directLate(),still=directLate(true);
  try{
    const roll=animated.renderAt(7.38);
    expect(roll.sink).toBeGreaterThan(0);
    expect(roll.settle).toBe(0);
    const catchUp=animated.renderAt(7.72);
    expect(catchUp.settle).toBeGreaterThan(1);
    expect(still.renderAt(7.72).settle).toBe(0);
    expect(animated.renderAt(8.9)).toMatchObject({tick:1,settle:1});
    expect(animated.renderAt(7.72)).toEqual(catchUp);
  }finally{animated.dispose();still.dispose();}
});
