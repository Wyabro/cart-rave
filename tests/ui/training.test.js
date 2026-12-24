import { describe, expect, it } from "vitest";
import { advanceLesson, beginLesson, boostHint } from "../../src/ui/training/lessons.js";

function course(index) {
  const state = beginLesson(index);
  const pos = { x: state.x, y: .37, z: state.z };
  const player = { body: { translation: () => ({ ...pos }), linvel: () => ({ x: 0, z: -15 }) } };
  const bot = { body: { translation: () => ({ y: -4 }) } };
  const step = (distance, offset = 0) => {
    pos.x = state.x + offset;
    pos.z = state.z - distance;
    return advanceLesson(state, player, bot, 2000, 1 / 60);
  };
  return { state, player, bot, step, pos };
}

describe("Sundial training", () => {
  it("keeps cleared gates after a miss and waits for a stop", () => {
    const { step, state, player } = course(0);
    expect(step(10)).toBeNull();
    expect(step(20, 6)).toBeNull();
    expect(step(30)).toBeNull();
    expect(state.cleared).toBe(1);
    step(20);
    expect(step(30)).toBeNull();
    player.body.linvel = () => ({ x: 0, z: 1 });
    expect(step(32)).toBe("passed");
  });

  it.each([[.3, 1], [1, .3]])("accepts distinct short and full boosts in either order (%s then %s)", (first, second) => {
    const { step, state, player } = course(1);
    player.isChargingBoost = true;
    step(0);
    player.isChargingBoost = false;
    expect(step(0)).toBeNull();
    expect(state.tooQuick).toBe(true);
    player.ramBoostActiveUntilMs = 3000;
    player.boostChargeMultiplier = first;
    expect(step(1)).toBeNull();
    expect(step(2)).toBeNull();
    player.boostChargeMultiplier = second;
    expect(step(5)).toBe("passed");
  });

  it("explains cancelled and partial boosts before and after the short burst", () => {
    const { state, player } = course(1);
    expect(boostHint(state, player, false, 0)).toBe("Hold briefly, then release");
    state.tooQuick = true;
    expect(boostHint(state, player, false, 0)).toBe("Press a little longer, then release");
    player.boostChargeMultiplier = .7;
    expect(boostHint(state, player, true, 0)).toBe("Release sooner for a short burst");
    state.short = true;
    expect(boostHint(state, player, true, 0)).toBe("Too early. Hold until it fires");
    expect(boostHint(state, player, false, 0)).toBe("Too quick. Hold until it fires");
    player.boostChargeMultiplier = .3;
    expect(boostHint(state, player, true, 0)).toBe("Short burst! Next, hold for full boost");
  });

  it("asks for three hops and lets a missed bar be hopped on the way back", () => {
    const { step, state, player, pos } = course(2);
    pos.y = 1;
    expect(step(10)).toBeNull();
    expect(state.cleared).toBe(0);
    Object.assign(player, { hopAirborne: true, lastHopAtMs: 1000 });
    step(28.5);
    expect(step(47)).toBeNull();
    expect(state.cleared).toBe(1);
    player.lastHopAtMs = 2000;
    step(47);
    expect(state.bars).toEqual([10]);
    player.lastHopAtMs = 3000;
    expect(step(10)).toBe("passed");
    expect(state.cleared).toBe(3);
  });

  it("keeps free practice open without objectives", () => {
    const { step, state } = course(6);
    expect(state.gates).toEqual([]);
    expect(step(14)).toBeNull();
    expect(step(32)).toBeNull();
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
    expect(partial.step(34)).toBeNull();
    partial.step(34);
    expect(partial.state.banked).toBe(1);
    partial.step(16);
    partial.step(24);
    expect(partial.step(34)).toBe("passed");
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
