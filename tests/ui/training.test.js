import { describe, expect, it } from "vitest";
import { advanceLesson, beginLesson } from "../../src/ui/training/lessons.js";

function course(index) {
  const state = beginLesson(index);
  const pos = { x: state.x, y: .37, z: state.z };
  const player = { body: { translation: () => ({ ...pos }), linvel: () => ({ x: 10 }) } };
  const bot = { body: { translation: () => ({ y: -4 }) } };
  const step = (distance, offset = 0) => {
    pos.x = state.x + offset;
    pos.z = state.z - distance;
    return advanceLesson(state, player, bot, 2000, 1 / 60);
  };
  return { state, player, bot, step };
}

describe("Sundial training", () => {
  it("requires all three openings in order and resets on a retry", () => {
    const { step, state } = course(0);
    expect(step(10)).toBeNull();
    step(10);
    expect(state.cleared).toBe(1);
    expect(step(20)).toBeNull();
    expect(step(30)).toBe("passed");
    expect(course(0).step(10, 6)).toBe("Missed the gate");
    expect(course(0).state.cleared).toBe(0);
  });

  it("requires an active full boost at the gate", () => {
    const { player, step } = course(1);
    player.ramBoostActiveUntilMs = 3000;
    player.boostChargeMultiplier = .5;
    expect(step(28)).not.toBe("passed");
    player.boostChargeMultiplier = 1;
    expect(step(28)).toBe("passed");
  });

  it("requires an actual slide followed by a right turn", () => {
    const { player, step } = course(2);
    expect(step(32, 10)).not.toBe("passed");
    player.driftMix = .8;
    expect(step(30, 1)).toBeNull();
    player.driftMix = 0;
    expect(step(34, 10)).toBe("passed");
  });

  it("requires a ram and rejects a player fall", () => {
    const { step, bot } = course(3);
    expect(step(20)).toBeNull();
    bot.lastRamTimeMs = 1800;
    expect(step(35)).toBe("Off the deck");
    expect(step(21)).toBe("passed");
  });

  it("uses a real three-bag receipt and full load bonus", () => {
    const { step, state } = course(4);
    for (const d of [8, 16, 24]) step(d);
    expect(step(34)).toBe("passed");
    expect(state.rush.slots[0].receipt.points).toBe(4);
    const partial = course(4);
    partial.step(8);
    expect(partial.step(34)).toBe("Collect all three bags");
  });

  it("pauses outside Blue Light and awards only after 150 scoring ticks", () => {
    const { step, state } = course(5);
    for (let i = 0; i < 60; i++) step(16);
    const held = state.elapsed;
    for (let i = 0; i < 60; i++) step(2);
    expect(state.elapsed).toBe(held);
    for (let i = 0; i < 89; i++) expect(step(16)).toBeNull();
    expect(step(16)).toBe("passed");
  });
});
