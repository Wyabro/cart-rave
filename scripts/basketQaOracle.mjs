/** Pure, browser-independent oracles for BASKET-QA. No gameplay imports. */

import { ART13_BASKET_LAYOUTS, expectedBasketStage } from "./basketArt13Expectations.mjs";

export const DEFAULT_BASKET_ID = "groceries";

export function normalizeBasketId(value) {
  return typeof value === "string" && value.trim() ? value.trim() : DEFAULT_BASKET_ID;
}

export function basketIdsBySlot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.carts)) throw new Error("baskets snapshot must contain carts[]");
  return Object.fromEntries(snapshot.carts.map((cart) => {
    if (!Number.isInteger(cart.slot)) throw new Error("Each basket cart needs an integer slot");
    return [String(cart.slot), normalizeBasketId(cart.basketId)];
  }));
}

export function compareBasketIdsAcrossClients(namedSnapshots) {
  const maps = Object.entries(namedSnapshots).map(([client, snapshot]) => [client, basketIdsBySlot(snapshot)]);
  const differences = [];
  const reference = maps[0];
  if (!reference) return { passed: false, differences: [{ reason: "No client snapshots supplied" }] };
  const slots = Object.keys(reference[1]).sort((a, b) => Number(a) - Number(b));
  for (const [client, ids] of maps.slice(1)) {
    const clientSlots = Object.keys(ids).sort((a, b) => Number(a) - Number(b));
    if (JSON.stringify(clientSlots) !== JSON.stringify(slots)) {
      differences.push({ client, reason: "Slot coverage differs", expected: slots, actual: clientSlots });
    }
    for (const slot of slots) {
      if (ids[slot] !== reference[1][slot]) {
        differences.push({ client, slot: Number(slot), expected: reference[1][slot], actual: ids[slot] ?? null });
      }
    }
  }
  return { passed: differences.length === 0, slots: reference[1], differences };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

function physicsDiff(reference, candidate, path = "physics", differences = []) {
  if (Object.is(reference, candidate)) return differences;
  if (typeof reference === "number" && typeof candidate === "number" && Number.isNaN(reference) && Number.isNaN(candidate)) return differences;
  const bothObjects = reference && candidate && typeof reference === "object" && typeof candidate === "object";
  if (!bothObjects || Array.isArray(reference) !== Array.isArray(candidate)) {
    differences.push({ path, reference, candidate });
    return differences;
  }
  if (Array.isArray(reference)) {
    if (reference.length !== candidate.length) differences.push({ path: `${path}.length`, reference: reference.length, candidate: candidate.length });
    for (let i = 0; i < Math.min(reference.length, candidate.length); i += 1) physicsDiff(reference[i], candidate[i], `${path}[${i}]`, differences);
    return differences;
  }
  const keys = new Set([...Object.keys(reference), ...Object.keys(candidate)]);
  for (const key of [...keys].sort()) physicsDiff(reference[key], candidate[key], `${path}.${key}`, differences);
  return differences;
}

export function compareBasketPhysics(namedSnapshots) {
  const entries = Object.entries(namedSnapshots);
  const differences = [];
  if (entries.length < 2) return { passed: false, differences: [{ reason: "At least two basket selections are required" }] };
  const [referenceName, referenceSnapshot] = entries[0];
  for (const [candidateName, candidateSnapshot] of entries.slice(1)) {
    const referenceCarts = new Map(referenceSnapshot.carts.map((cart) => [cart.slot, cart.physics]));
    for (const cart of candidateSnapshot.carts) {
      const reference = referenceCarts.get(cart.slot);
      if (!reference || !cart.physics) {
        differences.push({ candidateName, slot: cart.slot, reason: "Missing physics signature" });
        continue;
      }
      for (const diff of physicsDiff(canonical(reference), canonical(cart.physics))) {
        differences.push({ referenceName, candidateName, slot: cart.slot, ...diff });
      }
    }
  }
  return { passed: differences.length === 0, differences };
}

export function validateKnockoutCollection(event, expectedBasketId) {
  const errors = [];
  if (!event || typeof event !== "object") return { passed: false, errors: ["Missing knockout event"] };
  if (normalizeBasketId(event.basketId) !== normalizeBasketId(expectedBasketId)) {
    errors.push(`Event basketId ${event.basketId} does not match ${expectedBasketId}`);
  }
  if (normalizeBasketId(event.collectionId) !== normalizeBasketId(expectedBasketId)) {
    errors.push(`Collection ${event.collectionId} does not match ${expectedBasketId}`);
  }
  if (!Number.isInteger(event.slot)) errors.push("Knockout event needs an integer slot");
  if (!Array.isArray(event.items) || event.items.length === 0) {
    errors.push("Knockout emitted no collection items");
  } else {
    for (const [index, item] of event.items.entries()) {
      if (!item || typeof item.id !== "string" || !item.id) errors.push(`Item ${index} has no stable id`);
      if (normalizeBasketId(item?.collectionId) !== normalizeBasketId(expectedBasketId)) {
        errors.push(`Item ${index} (${item?.id ?? "missing id"}) belongs to ${item?.collectionId ?? "unknown"}, not ${expectedBasketId}`);
      }
    }
  }
  return { passed: errors.length === 0, errors };
}

export function validateCargoFill(cart, expectedBasketId, points) {
  const errors = [];
  if (!cart || typeof cart !== "object") return { passed: false, errors: ["Missing cart cargo snapshot"] };
  const basketId = normalizeBasketId(expectedBasketId);
  const expected = expectedBasketStage(basketId, points);
  const expectedLevel = expected.level;
  const expectedCount = expected.count;
  if (normalizeBasketId(cart.basketId) !== basketId) errors.push(`Basket ${cart.basketId} does not match ${basketId}`);
  if (cart.lifeCargoPoints !== points) errors.push(`lifeCargoPoints ${cart.lifeCargoPoints} does not match ${points}`);
  if (cart.hasSpilled) errors.push("Cart remains hasSpilled during a fresh stage");
  if (basketId === DEFAULT_BASKET_ID) {
    if (cart.groceryVisibleCount !== expectedCount) errors.push(`Grocery count ${cart.groceryVisibleCount} does not match ${expectedCount}`);
    if (cart.bayVisible !== (expectedLevel > 0)) errors.push(`Bay visibility ${cart.bayVisible} does not match fill ${expectedLevel}`);
    const instanceCount = Array.isArray(cart.groceryInstanceCounts)
      ? cart.groceryInstanceCounts.reduce((sum, entry) => sum + (Number(entry?.count) || 0), 0)
      : null;
    if (instanceCount !== expectedCount) errors.push(`Rendered grocery instances ${instanceCount} do not match ${expectedCount}`);
  } else {
    const ids = Array.isArray(cart.visibleItemIds) ? cart.visibleItemIds : [];
    if (JSON.stringify(ids) !== JSON.stringify(expected.items)) {
      errors.push(`Visible ${basketId} IDs ${JSON.stringify(ids)} do not match ART-13 ${JSON.stringify(expected.items)}`);
    }
    if (cart.themedAppliedFillLevel !== expectedLevel) errors.push(`Applied fill ${cart.themedAppliedFillLevel} does not match ${expectedLevel}`);
    if (cart.themedVisible !== (expectedLevel > 0)) errors.push(`Themed visibility ${cart.themedVisible} does not match fill ${expectedLevel}`);
    if (expected.offsetY !== null) {
      if (typeof cart.themedOffsetY !== "number" || Math.abs(cart.themedOffsetY - expected.offsetY) > 1e-6) {
        errors.push(`Themed offsetY ${cart.themedOffsetY} does not match ART-13 ${expected.offsetY}`);
      }
    }
    if (expected.showBase !== null && cart.themedBaseVisible !== expected.showBase) {
      errors.push(`Decorative base visibility ${cart.themedBaseVisible} does not match ART-13 ${expected.showBase}`);
    }
  }
  return { passed: errors.length === 0, errors, expectedLevel, expectedCount, expectedIds: expected.items };
}

export function validateBasketPreview(preview, expectedBasketId) {
  const errors = [];
  if (!preview || typeof preview !== "object") return { passed: false, errors: ["Missing live Customize preview snapshot"] };
  const basketId = normalizeBasketId(expectedBasketId);
  const collection = ART13_BASKET_LAYOUTS[basketId];
  const expected = expectedBasketStage(basketId, 8);
  if (normalizeBasketId(preview.basketId) !== basketId) errors.push(`Preview basket ${preview.basketId} does not match ${basketId}`);
  if (preview.themedVisible !== true) errors.push("Selected full preview is not visible");
  if (collection.kind === "groceries") {
    if (!(Number(preview.renderedItemCount) > 0)) errors.push("Groceries preview has no rendered items");
  } else {
    const ids = Array.isArray(preview.visibleItemIds) ? preview.visibleItemIds : [];
    if (JSON.stringify(ids) !== JSON.stringify(expected.items)) {
      errors.push(`Preview ${basketId} IDs ${JSON.stringify(ids)} do not match ART-13 ${JSON.stringify(expected.items)}`);
    }
    if (preview.themedAppliedFillLevel !== 3) errors.push(`Preview fill ${preview.themedAppliedFillLevel} does not match full fill 3`);
    if (expected.offsetY !== null) {
      if (typeof preview.themedOffsetY !== "number" || Math.abs(preview.themedOffsetY - expected.offsetY) > 1e-6) {
        errors.push(`Preview offsetY ${preview.themedOffsetY} does not match ART-13 ${expected.offsetY}`);
      }
    }
  }
  if (collection.previewShowBase && preview.themedBaseVisible !== true) {
    errors.push(`Preview decorative base visibility ${preview.themedBaseVisible} does not match true`);
  }
  if (preview.wrapperCount !== 1) errors.push(`Preview has ${preview.wrapperCount} mounted basket wrappers instead of one`);
  return { passed: errors.length === 0, errors, expectedIds: expected.items, expectedCount: expected.count };
}

export function compareSpillEvents(reference, remote, { basketId, points } = {}) {
  const errors = [];
  const expectedBasketId = normalizeBasketId(basketId);
  if (!reference || typeof reference !== "object") return { passed: false, errors: ["Missing host spill event"] };
  if (typeof reference.eventId !== "string" || !reference.eventId) errors.push("Host spill has no event ID");
  if (normalizeBasketId(reference.basketId) !== expectedBasketId || normalizeBasketId(reference.collectionId) !== expectedBasketId) {
    errors.push(`Host spill collection does not match ${expectedBasketId}`);
  }
  const referenceItems = Array.isArray(reference.items) ? reference.items : [];
  const expected = expectedBasketStage(expectedBasketId, points);
  if (expected.items) {
    const ids = referenceItems.map((item) => item?.id);
    if (JSON.stringify(ids) !== JSON.stringify(expected.items)) {
      errors.push(`Host spill IDs ${JSON.stringify(ids)} do not match ART-13 ${JSON.stringify(expected.items)}`);
    }
  } else {
    const expectedSpillCount = [0, 6, 9, 12][expected.level];
    if (referenceItems.length !== expectedSpillCount) {
      errors.push(`Loaded Groceries spill emitted ${referenceItems.length} items instead of ${expectedSpillCount}`);
    }
  }
  for (const [index, item] of referenceItems.entries()) {
    if (!item?.id || normalizeBasketId(item?.collectionId) !== expectedBasketId) errors.push(`Host item ${index} has an invalid ID or collection`);
  }
  if (!remote || typeof remote !== "object") {
    errors.push("Missing remote spill event");
    return { passed: false, errors };
  }
  if (remote.eventId !== reference.eventId) errors.push(`Remote event ${remote.eventId} does not match ${reference.eventId}`);
  if (remote.slot !== reference.slot) errors.push(`Remote slot ${remote.slot} does not match ${reference.slot}`);
  if (normalizeBasketId(remote.basketId) !== expectedBasketId || normalizeBasketId(remote.collectionId) !== expectedBasketId) {
    errors.push(`Remote spill collection does not match ${expectedBasketId}`);
  }
  const remoteItems = Array.isArray(remote.items) ? remote.items : [];
  const referenceSignature = referenceItems.map((item) => `${item?.id}:${normalizeBasketId(item?.collectionId)}`);
  const remoteSignature = remoteItems.map((item) => `${item?.id}:${normalizeBasketId(item?.collectionId)}`);
  if (JSON.stringify(remoteSignature) !== JSON.stringify(referenceSignature)) {
    errors.push(`Remote item IDs ${JSON.stringify(remoteSignature)} do not match host ${JSON.stringify(referenceSignature)}`);
  }
  return { passed: errors.length === 0, errors };
}

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function mean(values) {
  const valid = values.filter(finite);
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
}

function processWorkingSet(report) {
  const value = report?.memory?.processTreeAfter?.workingSetMB;
  return finite(value) ? value : null;
}

function aggregateRuntime(reports) {
  return {
    trials: reports.length,
    avgFps: mean(reports.map((report) => report.frameTimes?.avgFps)),
    onePercentLowFps: mean(reports.map((report) => report.frameTimes?.onePercentLowFps)),
    p99Ms: mean(reports.map((report) => report.frameTimes?.p99Ms)),
    peakHeapMB: mean(reports.map((report) => report.memory?.peakHeapMB)),
    workingSetMB: mean(reports.map(processWorkingSet)),
  };
}

export function comparePerformance(baselineReports, candidateReports, options = {}) {
  const limits = {
    avgFpsDrop: 0.10,
    onePercentLowDrop: 0.20,
    p99Growth: 0.25,
    heapGrowth: 0.20,
    heapFloorMB: 32,
    workingSetGrowth: 0.20,
    workingSetFloorMB: 256,
    ...options,
  };
  const group = (reports) => Object.groupBy(reports, (report) => report.runtime || "unknown");
  const baseline = group(baselineReports);
  const candidate = group(candidateReports);
  const comparisons = [];
  for (const runtime of Object.keys(baseline)) {
    if (!candidate[runtime]?.length) {
      comparisons.push({ runtime, passed: false, reason: "Missing candidate runtime" });
      continue;
    }
    const before = aggregateRuntime(baseline[runtime]);
    const after = aggregateRuntime(candidate[runtime]);
    const regressions = [];
    const checkMaximum = (metric, ratio, floor = 0) => {
      const base = before[metric];
      const value = after[metric];
      if (!finite(base) || !finite(value)) return;
      const allowed = base * (1 + ratio) + floor;
      if (value > allowed) regressions.push({ metric, baseline: base, candidate: value, allowed });
    };
    const checkMinimum = (metric, drop) => {
      const base = before[metric];
      const value = after[metric];
      if (!finite(base) || !finite(value)) return;
      const allowed = base * (1 - drop);
      if (value < allowed) regressions.push({ metric, baseline: base, candidate: value, allowed });
    };
    checkMinimum("avgFps", limits.avgFpsDrop);
    checkMinimum("onePercentLowFps", limits.onePercentLowDrop);
    checkMaximum("p99Ms", limits.p99Growth, 2);
    checkMaximum("peakHeapMB", limits.heapGrowth, limits.heapFloorMB);
    checkMaximum("workingSetMB", limits.workingSetGrowth, limits.workingSetFloorMB);
    comparisons.push({ runtime, passed: regressions.length === 0, baseline: before, candidate: after, regressions });
  }
  return { passed: comparisons.length > 0 && comparisons.every((comparison) => comparison.passed), comparisons };
}

export function summarizeShaderCalls(events) {
  const calls = events.filter((event) => finite(event?.durationMs));
  const stalls = calls.filter((event) => event.durationMs > 50);
  return {
    calls: calls.length,
    compileCalls: calls.filter((event) => event.method === "compileShader").length,
    linkCalls: calls.filter((event) => event.method === "linkProgram").length,
    over50ms: stalls.length,
    over100ms: stalls.filter((event) => event.durationMs > 100).length,
    over250ms: stalls.filter((event) => event.durationMs > 250).length,
    maxStallMs: calls.length ? Math.max(...calls.map((event) => event.durationMs)) : 0,
    worst: stalls.sort((a, b) => b.durationMs - a.durationMs).slice(0, 20),
  };
}

export function splitShaderCalls(events, gameplayStartedAtMs) {
  const startup = [];
  const gameplay = [];
  for (const event of events) {
    if (finite(event?.at) && finite(gameplayStartedAtMs) && event.at < gameplayStartedAtMs) startup.push(event);
    else gameplay.push(event);
  }
  return {
    gameplayStartedAtMs,
    startup: summarizeShaderCalls(startup),
    gameplay: summarizeShaderCalls(gameplay),
  };
}

export function compareShaderStalls(baselineReports, candidateReports) {
  const comparisons = [];
  for (const baseline of baselineReports) {
    const trial = baseline.trial ?? 1;
    const candidate = candidateReports.find((report) => report.runtime === baseline.runtime && (report.trial ?? 1) === trial);
    if (!candidate?.shader || !baseline?.shader) {
      comparisons.push({ runtime: baseline.runtime, trial, passed: false, reason: "Missing matched-trial shader probe evidence" });
      continue;
    }
    const before = baseline.shaderPhases?.gameplay || baseline.shader;
    const after = candidate.shaderPhases?.gameplay || candidate.shader;
    const regressions = [];
    if (after.over50ms > before.over50ms) regressions.push({ metric: "gameplayOver50ms", baseline: before.over50ms, candidate: after.over50ms });
    if (after.over100ms > before.over100ms) regressions.push({ metric: "gameplayOver100ms", baseline: before.over100ms, candidate: after.over100ms });
    const allowedMax = Math.max(100, before.maxStallMs * 1.25 + 10);
    if (after.maxStallMs > allowedMax) regressions.push({ metric: "gameplayMaxStallMs", baseline: before.maxStallMs, candidate: after.maxStallMs, allowed: allowedMax });
    comparisons.push({
      runtime: baseline.runtime,
      trial,
      passed: regressions.length === 0,
      regressions,
      startup: { baseline: baseline.shaderPhases?.startup ?? null, candidate: candidate.shaderPhases?.startup ?? null },
      gameplay: { baseline: before, candidate: after },
      worst: after.worst,
    });
  }
  return { passed: comparisons.length > 0 && comparisons.every((comparison) => comparison.passed), comparisons };
}
