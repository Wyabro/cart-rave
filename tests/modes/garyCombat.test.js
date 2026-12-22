import { expect, it, vi } from "vitest";
import { aimGaryThrow, creditGaryHit, endGaryRush } from "../../src/modes/garyCombat.js";
import { getGaryPromotionScale } from "../../src/modes/garyVisuals.js";

it("aims the first visible throw without shortening the wind-up", () => {
  const shot = { left: 1, vx: 0, vz: 0 };
  const level = { tell: 1, lead: .5, speed: 10 };
  aimGaryThrow(shot, { x: 10, z: 0 }, { x: 0, z: 0 }, level, { x: 0, z: 4 });
  expect(shot).toMatchObject({ left: 1, reach: 11 });
  expect(shot.vx).toBeGreaterThan(.9);
  expect(shot.vz).toBeGreaterThan(0);
});

it("ends boost on a rush interrupted by stun", () => {
  const cart = { body: {}, ramBoostActiveUntilMs: 99999 };
  const halt = vi.fn();
  endGaryRush({ move: "rush" }, cart, halt);
  expect(cart.ramBoostActiveUntilMs).toBe(0);
  expect(halt).toHaveBeenCalledWith(cart.body, .55);
});

it("keeps banana credit and expiry through a glancing ram", () => {
  const state = { time: 1, vulnerable: true };
  creditGaryHit(state, "banana", true, 4);
  state.time++;
  expect(creditGaryHit(state, "ram", false, 4)).toBe(false);
  expect(state).toMatchObject({ lastHit: "banana", creditUntil: 5 });
  expect(creditGaryHit(state, "ram", true, 4)).toBe(true);
  expect(state.lastHit).toBe("ram");
});

it("skips promotion overshoot for reduced motion or steady camera", () => {
  const fight = { phase: 2, phaseStart: 10, time: 10.3, reducedMotion: false };
  expect(getGaryPromotionScale(fight, false)).toBeGreaterThan(1.56);
  expect(getGaryPromotionScale(fight, true)).toBeCloseTo(1.56, 5);
  fight.reducedMotion = true;
  expect(getGaryPromotionScale(fight, false)).toBeCloseTo(1.56, 5);
});
