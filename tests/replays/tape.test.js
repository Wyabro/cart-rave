import { describe, expect, it } from "vitest";
import {
  check,
  decode,
  encode,
  state,
  fingerprint,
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
});
