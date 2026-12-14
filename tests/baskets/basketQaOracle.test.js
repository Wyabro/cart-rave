import { describe, expect, it } from "vitest";
import {
  basketIdsBySlot,
  compareBasketIdsAcrossClients,
  compareBasketPhysics,
  comparePerformance,
  compareShaderStalls,
  compareSpillEvents,
  normalizeBasketId,
  splitShaderCalls,
  summarizeShaderCalls,
  validateBasketPreview,
  validateCargoFill,
  validateKnockoutCollection,
} from "../../scripts/basketQaOracle.mjs";
import {
  ART13_BASKET_LAYOUTS,
  BASKET_QA_COLLECTION_IDS,
  expectedBasketStage,
  performanceBasketId,
} from "../../scripts/basketArt13Expectations.mjs";

const physics = (mass = 100) => ({
  body: { mass, linearDamping: 0.4, angularDamping: 0.8 },
  colliders: [{ shape: "cuboid", halfExtents: [0.7, 0.5, 1.1], friction: 0.8 }],
});

const snapshot = (basketId, mass = 100) => ({
  carts: Array.from({ length: 4 }, (_, slot) => ({ slot, basketId, physics: physics(mass) })),
});

describe("BASKET-QA synchronization oracle", () => {
  it("normalizes absent saved IDs to Groceries", () => {
    expect(normalizeBasketId(undefined)).toBe("groceries");
    expect(normalizeBasketId("  ")).toBe("groceries");
    expect(normalizeBasketId(" rave-crew ")).toBe("rave-crew");
  });

  it("indexes the selected collection by stable slot", () => {
    expect(basketIdsBySlot({ carts: [{ slot: 2, basketId: "rave-crew" }] })).toEqual({ 2: "rave-crew" });
  });

  it("accepts identical host, guest, and late-join views", () => {
    const result = compareBasketIdsAcrossClients({ host: snapshot("rave-crew"), guest: snapshot("rave-crew"), late: snapshot("rave-crew") });
    expect(result.passed).toBe(true);
    expect(result.differences).toEqual([]);
  });

  it("localizes a late-join mismatch to the client and slot", () => {
    const host = snapshot("groceries");
    const late = snapshot("groceries");
    late.carts[2].basketId = "rave-crew";
    const result = compareBasketIdsAcrossClients({ host, late });
    expect(result.passed).toBe(false);
    expect(result.differences).toContainEqual({ client: "late", slot: 2, expected: "groceries", actual: "rave-crew" });
  });
});

describe("BASKET-QA cosmetic physics isolation", () => {
  it("accepts identical rigid-body and collider signatures despite object key order", () => {
    const first = snapshot("groceries");
    const second = snapshot("rave-crew");
    second.carts[0].physics = { colliders: physics().colliders, body: physics().body };
    expect(compareBasketPhysics({ first, second }).passed).toBe(true);
  });

  it("rejects a mass change on any cart", () => {
    const result = compareBasketPhysics({ groceries: snapshot("groceries"), rave: snapshot("rave-crew", 101) });
    expect(result.passed).toBe(false);
    expect(result.differences.some((diff) => diff.path === "physics.body.mass" && diff.slot === 0)).toBe(true);
  });

  it("rejects a collider geometry change", () => {
    const first = snapshot("groceries");
    const second = snapshot("rave-crew");
    second.carts[3].physics.colliders[0].halfExtents[2] = 1.2;
    const result = compareBasketPhysics({ first, second });
    expect(result.passed).toBe(false);
    expect(result.differences.some((diff) => diff.path === "physics.colliders[0].halfExtents[2]" && diff.slot === 3)).toBe(true);
  });
});

describe("BASKET-QA knockout collection oracle", () => {
  const event = {
    eventId: "s1.0", slot: 0, basketId: "rave-crew", collectionId: "rave-crew",
    items: [{ id: "dancer-0", collectionId: "rave-crew" }, { id: "glowstick-0", collectionId: "rave-crew" }],
  };

  it("accepts a complete same-collection spill", () => {
    expect(validateKnockoutCollection(event, "rave-crew")).toEqual({ passed: true, errors: [] });
  });

  it("rejects mixed default groceries in a themed spill", () => {
    const mixed = { ...event, items: [...event.items, { id: "milk", collectionId: "groceries" }] };
    const result = validateKnockoutCollection(mixed, "rave-crew");
    expect(result.passed).toBe(false);
    expect(result.errors.join(" ")).toContain("milk");
  });

  it("rejects an empty or wrong-collection knockout", () => {
    expect(validateKnockoutCollection({ ...event, items: [] }, "rave-crew").passed).toBe(false);
    expect(validateKnockoutCollection({ ...event, collectionId: "groceries" }, "rave-crew").passed).toBe(false);
  });
});

describe("BASKET-QA-04 progressive fill and exact spill identity", () => {
  const raveCart = (points, ids, appliedFillLevel = null) => ({
    slot: 0, basketId: "rave-crew", lifeCargoPoints: points, hasSpilled: false,
    visibleItemIds: ids, themedAppliedFillLevel: appliedFillLevel ?? (points <= 0 ? 0 : points >= 8 ? 3 : points < 4 ? 1 : 2),
    themedVisible: points > 0,
  });
  const groceryCart = (points, count) => ({
    slot: 1, basketId: "groceries", lifeCargoPoints: points, hasSpilled: false,
    groceryVisibleCount: count, bayVisible: count > 0,
    groceryInstanceCounts: [{ name: "milk", count }, { name: "cereal", count: 0 }],
  });
  const spill = (items) => ({ eventId: "s1.0.1", slot: 0, basketId: "rave-crew", collectionId: "rave-crew", items });

  it("requires exact 0/4/8/12 dancer IDs at every fill stage", () => {
    for (const [points, count] of [[0, 0], [3, 4], [5, 8], [8, 12]]) {
      const ids = Array.from({ length: count }, (_, index) => `Dancer${index}`);
      expect(validateCargoFill(raveCart(points, ids), "rave-crew", points).passed).toBe(true);
    }
    expect(validateCargoFill(raveCart(5, ["Dancer0", "Dancer2"]), "rave-crew", 5).passed).toBe(false);
  });

  it("requires both logical and rendered grocery counts", () => {
    for (const [points, count] of [[0, 0], [3, 10], [5, 20], [8, 30]]) {
      expect(validateCargoFill(groceryCart(points, count), "groceries", points).passed).toBe(true);
    }
    const mismatch = groceryCart(5, 20);
    mismatch.groceryInstanceCounts[0].count = 10;
    expect(validateCargoFill(mismatch, "groceries", 5).passed).toBe(false);
  });

  it("accepts only identical host and remote spill item IDs", () => {
    const items = Array.from({ length: 4 }, (_, index) => ({ id: `Dancer${index}`, collectionId: "rave-crew" }));
    expect(compareSpillEvents(spill(items), spill(items), { basketId: "rave-crew", points: 3 }).passed).toBe(true);
    const changed = spill(items.map((item, index) => index === 2 ? { ...item, id: "Dancer9" } : item));
    expect(compareSpillEvents(spill(items), changed, { basketId: "rave-crew", points: 3 }).passed).toBe(false);
  });

  it("rejects missing events and wrong stage counts", () => {
    const items = Array.from({ length: 4 }, (_, index) => ({ id: `Dancer${index}`, collectionId: "rave-crew" }));
    expect(compareSpillEvents(spill(items), null, { basketId: "rave-crew", points: 3 }).passed).toBe(false);
    expect(compareSpillEvents(spill(items), spill(items), { basketId: "rave-crew", points: 8 }).passed).toBe(false);
  });
});

describe("BASKET-QA-07 independent ART-13 layouts", () => {
  const themedCart = (basketId, points, ids, overrides = {}) => ({
    slot: 0,
    basketId,
    lifeCargoPoints: points,
    hasSpilled: false,
    visibleItemIds: ids,
    themedAppliedFillLevel: points <= 0 ? 0 : points >= 8 ? 3 : points < 4 ? 1 : 2,
    themedVisible: points > 0,
    themedOffsetY: expectedBasketStage(basketId, points).offsetY,
    themedBaseVisible: points > 0,
    ...overrides,
  });
  const themedSpill = (basketId, points) => ({
    eventId: "s1.0.1",
    slot: 0,
    basketId,
    collectionId: basketId,
    items: expectedBasketStage(basketId, points).items.map((id) => ({ id, collectionId: basketId })),
  });

  it("covers exactly the eight approved collections", () => {
    expect([...BASKET_QA_COLLECTION_IDS].sort()).toEqual([
      "breakfast-of-champions", "claw-machine", "clean-up", "desert-loot",
      "groceries", "jackpot", "night-shift", "rave-crew",
    ]);
    expect(Object.keys(ART13_BASKET_LAYOUTS).sort()).toEqual([...BASKET_QA_COLLECTION_IDS].sort());
  });

  it.each([
    ["breakfast-of-champions", ["Slot1", "Slot3", "Slot4", "Slot5"], ["Slot1", "Slot2", "Slot3", "Slot4", "Slot5", "Slot6", "Slot7", "Slot8"]],
    ["claw-machine", ["Slot1", "Slot3", "Slot4"], ["Slot1", "Slot2", "Slot3", "Slot4", "Slot5", "Slot6", "Slot7"]],
    ["clean-up", ["Slot1", "Slot2", "Slot3", "Slot4", "Slot9", "Slot10"], ["Slot1", "Slot2", "Slot3", "Slot4", "Slot5", "Slot6", "Slot7", "Slot9", "Slot10", "Slot11", "Slot12"]],
    ["desert-loot", ["Slot1", "Slot2", "Slot3", "Slot4"], ["Slot1", "Slot2", "Slot3", "Slot4", "Slot5", "Slot6", "Slot7", "Slot8", "Slot9"]],
    ["jackpot", ["Slot0", "Slot2", "Slot5", "Slot7", "Slot9", "Slot10"], ["Slot0", "Slot1", "Slot2", "Slot3", "Slot5", "Slot6", "Slot7", "Slot9", "Slot10", "Slot11", "Slot12", "Slot13"]],
    ["night-shift", ["Slot0", "Slot3", "Slot5", "Slot6"], ["Slot0", "Slot2", "Slot3", "Slot5", "Slot6", "Slot7", "Slot8", "Slot9"]],
  ])("%s uses approved starting and medium stage membership, not first-N", (basketId, starting, medium) => {
    expect(expectedBasketStage(basketId, 3).items).toEqual(starting);
    expect(expectedBasketStage(basketId, 5).items).toEqual(medium);
    expect(expectedBasketStage(basketId, 0).items).toEqual([]);
    expect(expectedBasketStage(basketId, 3).offsetY).toBe(-0.018);
    expect(expectedBasketStage(basketId, 5).offsetY).toBe(0.012);
    expect(expectedBasketStage(basketId, 8).offsetY).toBe(0.065);
  });

  it("validates exact mounted IDs, authored height and decorative visibility", () => {
    const expected = expectedBasketStage("clean-up", 3).items;
    expect(validateCargoFill(themedCart("clean-up", 3, expected), "clean-up", 3).passed).toBe(true);
    expect(validateCargoFill(themedCart("clean-up", 3, Array.from({ length: 6 }, (_, index) => `Slot${index}`)), "clean-up", 3).passed).toBe(false);
    expect(validateCargoFill(themedCart("clean-up", 3, expected, { themedOffsetY: 0 }), "clean-up", 3).passed).toBe(false);
    expect(validateCargoFill(themedCart("clean-up", 3, expected, { themedBaseVisible: false }), "clean-up", 3).passed).toBe(false);
  });

  it("requires exact host/guest spill IDs and permits a stripped zero-item spill", () => {
    const host = themedSpill("night-shift", 5);
    expect(compareSpillEvents(host, themedSpill("night-shift", 5), { basketId: "night-shift", points: 5 }).passed).toBe(true);
    const wrongRemote = themedSpill("night-shift", 5);
    wrongRemote.items[2] = { id: "Slot11", collectionId: "night-shift" };
    expect(compareSpillEvents(host, wrongRemote, { basketId: "night-shift", points: 5 }).passed).toBe(false);
    expect(compareSpillEvents(themedSpill("jackpot", 0), themedSpill("jackpot", 0), { basketId: "jackpot", points: 0 }).passed).toBe(true);
  });

  it("preserves exact Groceries spill counts while comparing ordered model IDs", () => {
    const grocerySpill = (count, prefix = "grocery") => ({
      eventId: "s1.0.1", slot: 0, basketId: "groceries", collectionId: "groceries",
      items: Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}`, collectionId: "groceries" })),
    });
    for (const [points, count] of [[3, 6], [5, 9], [8, 12]]) {
      expect(compareSpillEvents(grocerySpill(count), grocerySpill(count), { basketId: "groceries", points }).passed).toBe(true);
    }
    expect(compareSpillEvents(grocerySpill(6), grocerySpill(6), { basketId: "groceries", points: 8 }).passed).toBe(false);
    expect(compareSpillEvents(grocerySpill(6), grocerySpill(6, "different"), { basketId: "groceries", points: 3 }).passed).toBe(false);
  });

  it("validates full live previews and rejects stale or duplicate wrappers", () => {
    const expected = expectedBasketStage("jackpot", 8).items;
    const preview = {
      basketId: "jackpot", visibleItemIds: expected, themedVisible: true,
      themedAppliedFillLevel: 3, themedOffsetY: 0.065, themedBaseVisible: true, wrapperCount: 1,
    };
    expect(validateBasketPreview(preview, "jackpot").passed).toBe(true);
    expect(validateBasketPreview({ ...preview, wrapperCount: 2 }, "jackpot").passed).toBe(false);
    expect(validateBasketPreview({ ...preview, visibleItemIds: expected.slice(1) }, "jackpot").passed).toBe(false);
    expect(validateBasketPreview({ basketId: "groceries", renderedItemCount: 12, themedVisible: true, themedBaseVisible: true, wrapperCount: 1 }, "groceries").passed).toBe(true);
  });

  it("rotates mixed-all performance loads through all eight collections in two trials", () => {
    const ids = [1, 2].flatMap((trial) => Array.from({ length: 4 }, (_, index) => performanceBasketId("mixed-all", index, trial)));
    expect(new Set(ids)).toEqual(new Set(BASKET_QA_COLLECTION_IDS));
    expect(performanceBasketId("mixed", 0, 1)).toBe("groceries");
    expect(performanceBasketId("mixed", 1, 1)).toBe("rave-crew");
  });
});

describe("BASKET-QA performance and shader oracles", () => {
  const report = (avgFps, heap, workingSet = 1000) => ({
    runtime: "p0",
    frameTimes: { avgFps, onePercentLowFps: avgFps / 2, p99Ms: 10 },
    memory: { peakHeapMB: heap, processTreeAfter: { workingSetMB: workingSet } },
  });

  it("accepts a candidate within the agreed noise budgets", () => {
    const result = comparePerformance([report(100, 50)], [report(96, 60)]);
    expect(result.passed).toBe(true);
  });

  it("reports frame-rate and memory regressions independently", () => {
    const result = comparePerformance([report(100, 50, 1000)], [report(80, 100, 1500)]);
    expect(result.passed).toBe(false);
    expect(result.comparisons[0].regressions.map((item) => item.metric)).toEqual(expect.arrayContaining(["avgFps", "peakHeapMB", "workingSetMB"]));
  });

  it("requires every baseline client in the candidate", () => {
    expect(comparePerformance([report(100, 50)], []).passed).toBe(false);
  });

  it("attributes synchronous WebGL stalls to their method", () => {
    const result = summarizeShaderCalls([
      { method: "compileShader", durationMs: 0.7 },
      { method: "linkProgram", durationMs: 2 },
      { method: "getProgramInfoLog", durationMs: 125 },
      { method: "getProgramParameter", durationMs: 300 },
    ]);
    expect(result).toMatchObject({ calls: 4, compileCalls: 1, linkCalls: 1, over50ms: 2, over100ms: 2, over250ms: 1, maxStallMs: 300 });
    expect(result.worst[0].method).toBe("getProgramParameter");
  });

  it("separates startup shader compilation from measured gameplay", () => {
    const result = splitShaderCalls([
      { at: 10, method: "getProgramInfoLog", durationMs: 125 },
      { at: 20, method: "getProgramInfoLog", durationMs: 75 },
      { at: 30, method: "compileShader", durationMs: 2 },
    ], 15);
    expect(result.startup).toMatchObject({ calls: 1, over100ms: 1, maxStallMs: 125 });
    expect(result.gameplay).toMatchObject({ calls: 2, over50ms: 1, over100ms: 0, maxStallMs: 75 });
  });

  it("does not count startup-only shader stalls as gameplay regressions", () => {
    const baseline = [{ runtime: "p0", trial: 1, shader: { over50ms: 1, over100ms: 1, maxStallMs: 125 }, shaderPhases: { startup: { over50ms: 1 }, gameplay: { over50ms: 0, over100ms: 0, maxStallMs: 0, worst: [] } } }];
    const candidate = [{ runtime: "p0", trial: 1, shader: { over50ms: 5, over100ms: 5, maxStallMs: 500 }, shaderPhases: { startup: { over50ms: 5 }, gameplay: { over50ms: 0, over100ms: 0, maxStallMs: 0, worst: [] } } }];
    expect(compareShaderStalls(baseline, candidate).passed).toBe(true);
  });

  it("requires shader evidence from the matching performance trial", () => {
    const baseline = [{ runtime: "p0", trial: 2, shader: { over50ms: 0, over100ms: 0, maxStallMs: 0 } }];
    const wrongTrial = [{ runtime: "p0", trial: 1, shader: { over50ms: 0, over100ms: 0, maxStallMs: 0 } }];
    expect(compareShaderStalls(baseline, wrongTrial).passed).toBe(false);
  });

  it("rejects new synchronous shader stalls against the matching client baseline", () => {
    const baseline = [{ runtime: "p0", shader: { over50ms: 1, over100ms: 0, maxStallMs: 60, worst: [] } }];
    const unchanged = [{ runtime: "p0", shader: { over50ms: 1, over100ms: 0, maxStallMs: 65, worst: [] } }];
    const regressed = [{ runtime: "p0", shader: { over50ms: 2, over100ms: 1, maxStallMs: 125, worst: [] } }];
    expect(compareShaderStalls(baseline, unchanged).passed).toBe(true);
    expect(compareShaderStalls(baseline, regressed).passed).toBe(false);
  });
});
