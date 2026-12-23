import { describe, expect, it } from "vitest";
import {
  check,
  decode,
  encode,
  state,
  fingerprint,
  changes,
  missingAwards,
} from "../../scripts/replay/tape.mjs";

describe("REPLAY-01", () => {
  it("copies mutable ram state and tracks changes", () => {
    const cart = {
      slotIndex: 1,
      pendingRam: { impulse: { x: 3 } },
      body: { handle: 45 },
    };
    const before = state(cart);
    cart.pendingRam.impulse.x = 4;
    expect(before.pendingRam.impulse.x).toBe(3);
    expect(state(cart, before)).toEqual({
      pendingRam: { impulse: { x: 4 } },
    });
    expect(before).not.toHaveProperty("body");
  });
  it("preserves inactive timers and subnormal Rapier handles", () => {
    const data = [-Infinity, Infinity, Number.MIN_VALUE, -0, NaN];
    expect(JSON.parse(JSON.stringify(data, encode), decode)).toEqual(data);
  });
  it("reports a one-bit velocity change without tolerance", () => {
    const a = Array(13).fill(0);
    const b = a.slice();
    b[7] = Number.MIN_VALUE;
    expect(() => check(61, 2, a, b)).toThrow("Step 61 cart 2 vx");
  });
  it("detects a changed cooldown before it changes motion", () => {
    const c = { slotIndex: 1, boostCooldownUntilMs: 120 };
    const hash = () => fingerprint([c], [Array(13).fill(0)], { 1: 2 });
    const before = hash();
    c.boostCooldownUntilMs++;
    expect(hash()).not.toEqual(before);
  });
  it("rejects unsafe property names", () => {
    expect(() => JSON.parse('{"__proto__":{}}', decode)).toThrow(
      "Unsafe replay key",
    );
  });
  it("captures the attacker's reload made during another cart's spill", () => {
    const attacker = { slotIndex: 1, hasSpilled: true, lifeCargoPoints: 0 };
    const victim = { slotIndex: 0, lifeCargoPoints: 3 };
    const carts = [victim, attacker, null];
    const before = carts.map((c) => c && state(c));
    victim.lifeCargoPoints = 0;
    Object.assign(attacker, { hasSpilled: false, lifeCargoPoints: 1 });
    expect(changes(carts, before)).toEqual([
      [0, { lifeCargoPoints: 0 }],
      [1, { hasSpilled: false, lifeCargoPoints: 1 }],
    ]);
  });
  it("finds omitted Spill Bonus awards only in older recordings", () => {
    const tape = (extra = {}, delta = {}) => ({
      format: 3, rules: "classic", roster: [[0], [1]],
      frames: [
        { spills: { 0: 5 }, scores: { 0: 2, 1: 0 }, delta: [{}, {}] },
        { spills: {}, scores: { 0: 2, 1: 1 }, delta: [{}, delta] },
      ],
      ...extra,
    });
    const old = tape();
    expect(missingAwards(old, 1)).toEqual(new Map([[old.frames[0], [1]]]));
    expect(missingAwards(tape({ format: 4 }), 1).size).toBe(0);
    expect(missingAwards(tape({ rules: "blueLight" }), 1).size).toBe(0);
    // A knockout reload between steps is already recorded.
    expect(missingAwards(tape({}, { hasSpilled: false }), 1).size).toBe(0);
    const quiet = tape();
    quiet.frames[0].spills = {};
    expect(missingAwards(quiet, 1).size).toBe(0);
  });
});
