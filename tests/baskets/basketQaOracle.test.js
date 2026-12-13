import { describe, expect, it } from "vitest";
import {
  basketIdsBySlot,
  compareBasketIdsAcrossClients,
  compareBasketPhysics,
  comparePerformance,
  compareShaderStalls,
  normalizeBasketId,
  summarizeShaderCalls,
  validateKnockoutCollection,
} from "../../scripts/basketQaOracle.mjs";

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

  it("rejects new synchronous shader stalls against the matching client baseline", () => {
    const baseline = [{ runtime: "p0", shader: { over50ms: 1, over100ms: 0, maxStallMs: 60, worst: [] } }];
    const unchanged = [{ runtime: "p0", shader: { over50ms: 1, over100ms: 0, maxStallMs: 65, worst: [] } }];
    const regressed = [{ runtime: "p0", shader: { over50ms: 2, over100ms: 1, maxStallMs: 125, worst: [] } }];
    expect(compareShaderStalls(baseline, unchanged).passed).toBe(true);
    expect(compareShaderStalls(baseline, regressed).passed).toBe(false);
  });
});
