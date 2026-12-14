/**
 * Independent BASKET-QA-07 expectations transcribed from approved ART-13 artifacts.
 *
 * Source of truth for the six new collections:
 *   .diag-captures/art-13/models/<collection>.json
 * Groceries and Rave Crew retain the previously approved gameplay behavior. No
 * runtime collection registry or visibility implementation is imported here.
 */

const range = (count) => Array.from({ length: count }, (_, index) => `Slot${index}`);
const dancers = (count) => Array.from({ length: count }, (_, index) => `Dancer${index}`);
const slots = (...indices) => indices.map((index) => `Slot${index}`);

function stage(level, items, offsetY = null, showBase = null) {
  return Object.freeze({
    level,
    items: Object.freeze(items),
    count: items.length,
    offsetY,
    showBase,
  });
}

function groceryStage(level, count) {
  return Object.freeze({ level, items: null, count, offsetY: null, showBase: null });
}

function layout(kind, stages, previewShowBase = true) {
  return Object.freeze({ kind, stages: Object.freeze(stages), previewShowBase });
}

export const BASKET_QA_COLLECTION_IDS = Object.freeze([
  "groceries",
  "breakfast-of-champions",
  "rave-crew",
  "desert-loot",
  "night-shift",
  "clean-up",
  "claw-machine",
  "jackpot",
]);

// ART-17's sole approved Night Shift delta, independently transcribed from its JSON.
export const ART17_NIGHT_SHIFT_WRENCH = Object.freeze({
  mesh: "wrench_1",
  position: Object.freeze([-0.0000010998341695568452, -0.03427583403714896, -0.05827664369066038]),
  quaternion: Object.freeze([0.17166743313629196, 0.3506708977202131, 0.3422219013952007, 0.8546603910899054]),
  scale: Object.freeze([0.496, 0.496, 0.496]),
});

export const ART13_BASKET_LAYOUTS = Object.freeze({
  groceries: layout("groceries", [
    groceryStage(0, 0),
    groceryStage(1, 10),
    groceryStage(2, 20),
    groceryStage(3, 30),
  ]),
  "breakfast-of-champions": layout("themed", [
    stage(0, [], 0, false),
    stage(1, slots(1, 3, 4, 5), -0.018, true),
    stage(2, slots(1, 2, 3, 4, 5, 6, 7, 8), 0.012, true),
    stage(3, range(12), 0.065, true),
  ]),
  "rave-crew": layout("themed", [
    stage(0, []),
    stage(1, dancers(4)),
    stage(2, dancers(8)),
    stage(3, dancers(12)),
  ]),
  "desert-loot": layout("themed", [
    stage(0, [], 0, false),
    stage(1, slots(1, 2, 3, 4), -0.018, true),
    stage(2, slots(1, 2, 3, 4, 5, 6, 7, 8, 9), 0.012, true),
    stage(3, range(13), 0.065, true),
  ]),
  "night-shift": layout("themed", [
    stage(0, [], 0, false),
    stage(1, slots(0, 3, 5, 6), -0.018, true),
    stage(2, slots(0, 2, 3, 5, 6, 7, 8, 9), 0.012, true),
    stage(3, range(12), 0.065, true),
  ]),
  "clean-up": layout("themed", [
    stage(0, [], 0, false),
    stage(1, slots(1, 2, 3, 4, 9, 10), -0.018, true),
    stage(2, slots(1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12), 0.012, true),
    stage(3, range(17), 0.065, true),
  ]),
  "claw-machine": layout("themed", [
    stage(0, [], 0, false),
    stage(1, slots(1, 3, 4), -0.018, true),
    stage(2, slots(1, 2, 3, 4, 5, 6, 7), 0.012, true),
    stage(3, range(10), 0.065, true),
  ]),
  jackpot: layout("themed", [
    stage(0, [], 0, false),
    stage(1, slots(0, 2, 5, 7, 9, 10), -0.018, true),
    stage(2, slots(0, 1, 2, 3, 5, 6, 7, 9, 10, 11, 12, 13), 0.012, true),
    stage(3, range(18), 0.065, true),
  ]),
});

export function basketCargoLevelForPoints(points) {
  const value = Number(points);
  if (!Number.isFinite(value)) throw new Error(`Invalid cargo points ${points}`);
  return value <= 0 ? 0 : value >= 8 ? 3 : value < 4 ? 1 : 2;
}

export function expectedBasketStage(basketId, points) {
  const collection = ART13_BASKET_LAYOUTS[basketId];
  if (!collection) throw new Error(`No independent ART-13 expectation for ${basketId}`);
  return collection.stages[basketCargoLevelForPoints(points)];
}

export function performanceBasketId(mode, clientIndex, trial = 1) {
  if (mode === "mixed") return clientIndex % 2 ? "rave-crew" : "groceries";
  if (mode === "mixed-all") {
    return BASKET_QA_COLLECTION_IDS[(clientIndex + (trial - 1) * 4) % BASKET_QA_COLLECTION_IDS.length];
  }
  if (BASKET_QA_COLLECTION_IDS.includes(mode)) return mode;
  throw new Error(`Unknown basket mode ${mode}`);
}
