import { expect, it } from "vitest";
import {
  createLatencyAccumulator, resetLatencyAccumulator, recordLatency, summarizeLatency,
} from "../../src/netcode/latencyStats.js";

it("uses inclusive limits and resets storage in place", () => {
  const acc = createLatencyAccumulator();
  const { buckets, quantiles } = acc;
  const empty = summarizeLatency(acc);
  for (const ms of [33, 50, 75, 100, 150, 250, 500, 500.1]) recordLatency(acc, ms);
  expect(summarizeLatency(acc).buckets).toEqual({
    le33: 1, le50: 1, le75: 1, le100: 1, le150: 1, le250: 1, le500: 1, gt500: 1,
  });
  resetLatencyAccumulator(acc);
  expect(acc.buckets).toBe(buckets);
  expect(acc.quantiles).toBe(quantiles);
  expect(summarizeLatency(acc)).toEqual(empty);
  recordLatency(acc, 500);
  expect(summarizeLatency(acc).p95Ms).toBe(500);
});

it("uses nearest rank for p95 and the maximum for overflow", () => {
  const acc = createLatencyAccumulator();
  for (let i = 0; i < 19; i++) recordLatency(acc, 33.6);
  recordLatency(acc, 2200);
  expect(summarizeLatency(acc)).toMatchObject({ samples: 20, avgMs: 141.9, p95Ms: 34 });
  recordLatency(acc, 3200);
  expect(summarizeLatency(acc).p95Ms).toBe(3200);
});
