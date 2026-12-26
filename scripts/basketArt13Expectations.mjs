/**
 * Independent basket expectations. The toy kit gives every themed basket the same three
 * fill stages. No runtime registry, layout file or visibility code is imported here.
 */

const range = (count) => Array.from({ length: count }, (_, index) => `Slot${index}`);
const dancers = (count) => Array.from({ length: count }, (_, index) => `Dancer${index}`);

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

/** Every themed basket fills 4, 8, then 12 toys and rides higher as it fills. */
const themed = (names) => layout("themed", [
  stage(0, [], 0, false),
  stage(1, names(4), -0.03, true),
  stage(2, names(8), -0.015, true),
  stage(3, names(12), 0, true),
]);

export const ART13_BASKET_LAYOUTS = Object.freeze({
  groceries: layout("groceries", [
    groceryStage(0, 0),
    groceryStage(1, 10),
    groceryStage(2, 20),
    groceryStage(3, 30),
  ]),
  ...Object.fromEntries(BASKET_QA_COLLECTION_IDS.slice(1).map((id) => [id, themed(id === "rave-crew" ? dancers : range)])),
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
