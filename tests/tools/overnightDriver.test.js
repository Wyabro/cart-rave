import { expect, it } from "vitest";
import { selectGoal } from "../../tools/overnight/driver.mjs";

const cart = (slotIndex, x, z) => ({
  slotIndex, body: { translation: () => ({ x, y: 0, z }) },
});
const driver = cart(0, 0, 0);
const point = driver.body.translation();
const map = { floorLeft: (x) => 10 - Math.abs(x) };

it("selects the nearest live rival with room on the deck and never targets itself", () => {
  const gone = [
    driver, null, cart(1, 10, 0), { ...cart(2, 1, 0), respawnAtMs: 20 },
    { ...cart(3, 2, 0), isSuddenDeathSpectator: true }, { ...cart(4, 3, 0), _shatterState: {} },
  ];
  expect(selectGoal(map, driver, gone, point)).toBeUndefined();
  const goal = selectGoal(map, driver, [...gone, cart(5, 8, 10), cart(6, 8, 0)], point);
  expect(goal).toMatchObject({ kind: "rival", targetSlot: 6 });
});

it("follows the current objective even when a rival is closer", () => {
  const carts = [driver, cart(1, 2, 0)];
  const zone = { count: 3, zoneX: 0, zoneZ: 6 };
  expect(selectGoal(map, driver, carts, point, zone)).toEqual({ kind: "ring", x: 0, z: 6 });
  expect(selectGoal(map, driver, carts, point, null, { x: 7, z: 2 }))
    .toMatchObject({ kind: "checkout", x: 7, z: 2 });
});
