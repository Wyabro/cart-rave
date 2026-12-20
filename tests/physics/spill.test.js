import { expect, it } from "vitest";
import { resolveCargoSpill } from "../../src/physics/spill.js";

it("scores stripped cargo even without a presentation handler", () => {
  const cart = { lifeCargoPoints: 6 };
  const order = [];
  const event = resolveCargoSpill(cart, 500, undefined, () => order.push(cart.lifeCargoPoints));
  expect(order).toEqual([0]);
  expect(event.count).toBeGreaterThan(0);
  expect(cart.spillBoostUntilMs).toBeGreaterThan(0);
  const firstExpiry = cart.spillBoostUntilMs;
  expect(resolveCargoSpill(cart, 850)).toEqual({ count: 0, fillLevel: 0 });
  expect(cart.spillBoostUntilMs - firstExpiry).toBe(350);
});
