import { describe, expect, it } from "vitest";

import { checkoutLaneVelocity, checkoutPhase, isOnCheckoutDeck } from "../../src/levels/lastCheckout.js";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";

// * The belt is the only arithmetic in level 6 that fails silently. `checkoutPhase` is a
// * hand-integrated speed curve: each reversal brakes for a second, accelerates back, and the
// * tread offset is the integral of that curve. Two things can break it without touching a
// * line of the curve — a round-length change (the endgame sign term adds `FINAL / 15`, which
// * only stays a whole number of periods while the pre-final phase count is even) and a sign
// * slip at a boundary. Either makes every lane bar teleport instead of scrolling.
const FINAL = ROUND_DURATION_MS / 1000 - 30;
const PRE_FINAL_PERIOD = 15;
const ENDGAME_PERIOD = 7.5;

it("keeps contact shadows on the deck and clips the rounded corners", () => {
  expect(isOnCheckoutDeck(21, -21)).toBe(true);
  expect(isOnCheckoutDeck(-27, 0)).toBe(true);
  expect(isOnCheckoutDeck(26, 26)).toBe(false);
  expect(isOnCheckoutDeck(0, -27.1)).toBe(false);
});

describe("checkoutPhase", () => {
  it("keeps the tread offset continuous over the whole round", () => {
    let previous = checkoutPhase(0);
    let nonFinite = 0;
    let maxStep = 0;
    // * 1 ms sampling: at SPEED = 6 m/s a real step is 0.006 m, so anything near a metre is
    // * a teleport. One assertion at the end — 130k `expect` calls would dominate the suite.
    for (let ms = 1; ms <= (FINAL + 15) * 1000; ms += 1) {
      const now = checkoutPhase(ms / 1000);
      if (!Number.isFinite(now.offset) || !Number.isFinite(now.speed)) nonFinite += 1;
      maxStep = Math.max(maxStep, Math.abs(now.offset - previous.offset));
      previous = now;
    }
    expect(nonFinite).toBe(0);
    expect(maxStep).toBeLessThan(0.01);
  });

  it("reverses at every period boundary and is stopped there", () => {
    const flip = (t) => {
      expect(checkoutPhase(t - 0.001).direction).toBe(-checkoutPhase(t + 0.001).direction);
      expect(Math.abs(checkoutPhase(t).speed)).toBeLessThan(0.01);
    };
    for (let t = PRE_FINAL_PERIOD; t < FINAL; t += PRE_FINAL_PERIOD) flip(t);
    flip(FINAL);
    for (let t = FINAL + ENDGAME_PERIOD; t < FINAL + 4 * ENDGAME_PERIOD; t += ENDGAME_PERIOD) flip(t);
  });

  it("switches to the 7.5 s endgame period at FINAL and not before", () => {
    expect(checkoutPhase(FINAL - 0.001).endgame).toBe(false);
    expect(checkoutPhase(FINAL).endgame).toBe(true);
    expect(checkoutPhase(FINAL - 0.001).remaining).toBeCloseTo(0.001, 6);
    expect(checkoutPhase(FINAL).remaining).toBeCloseTo(ENDGAME_PERIOD, 3);
  });

  it("clamps a negative clock to the first frame instead of reversing the belt", () => {
    expect(checkoutPhase(-5)).toEqual(checkoutPhase(0));
    expect(checkoutPhase(0).offset).toBe(0);
    expect(checkoutPhase(0).speed).toBe(0);
    expect(checkoutPhase(0).direction).toBe(1);
  });
});

describe("checkout lane contract", () => {
  it("always runs one opposing pair inward and the other pair outward", () => {
    for (const seconds of [3, 14, 18, FINAL + 3, FINAL + 11]) {
      const velocities = [0, 1, 2, 3].map(lane => checkoutLaneVelocity(seconds, lane));
      expect(Math.sign(velocities[0])).toBe(Math.sign(velocities[2]));
      expect(Math.sign(velocities[1])).toBe(Math.sign(velocities[3]));
      expect(Math.sign(velocities[0])).toBe(-Math.sign(velocities[1]));
    }
  });

  it("keeps Final Sale at the same learned top speed as the main round", () => {
    for (const seconds of [3, 16, FINAL + 3, FINAL + 10, FINAL + 18]) {
      for (let lane = 0; lane < 4; lane++) {
        expect(Math.abs(checkoutLaneVelocity(seconds, lane))).toBeCloseTo(6, 6);
      }
    }
  });
});
