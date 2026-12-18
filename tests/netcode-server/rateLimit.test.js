// rateLimit.test.js — pure sliding-window allow/deny for party WS messages.
// Covers advanceRateLimit extracted from CartRaveServer.#checkRateLimit.

import { describe, expect, it } from "vitest";
import {
  RATE_LIMIT_MAX_PER_SEC,
  RATE_LIMIT_WINDOW_MS,
} from "../../party/constants.ts";
import { advanceRateLimit } from "../../party/rateLimit.ts";

describe("advanceRateLimit", () => {
  it("expires each accepted frame separately across the old reset boundary", () => {
    let bucket;
    const send = (now) => {
      const result = advanceRateLimit(bucket, now, 3, 1000);
      bucket = result.nextBucket;
      return result.allowed;
    };
    expect([0, 999, 999, 1000, 1000, 1998, 1999, 1999, 1999, 2000].map(send))
      .toEqual([true, true, true, true, false, false, true, true, false, true]);
  });

  it("accepts the full cap, rejects excess and recovers at exact expiry", () => {
    let bucket;
    for (let i = 0; i < RATE_LIMIT_MAX_PER_SEC; i++) {
      const result = advanceRateLimit(bucket, 5000);
      expect(result.allowed).toBe(true);
      bucket = result.nextBucket;
    }
    expect(advanceRateLimit(bucket, 5000).allowed).toBe(false);
    expect(advanceRateLimit(bucket, 5000 + RATE_LIMIT_WINDOW_MS - 1).allowed).toBe(false);
    expect(advanceRateLimit(bucket, 5000 + RATE_LIMIT_WINDOW_MS).allowed).toBe(true);
  });

  it("matches a rolling count under irregular traffic", () => {
    let bucket;
    let recent = [];
    let now = 0;
    for (let i = 0; i < 2000; i++) {
      now += (i * 17) % 18;
      recent = recent.filter(t => now - t < RATE_LIMIT_WINDOW_MS);
      const result = advanceRateLimit(bucket, now);
      const allowed = recent.length < RATE_LIMIT_MAX_PER_SEC;
      expect(result.allowed).toBe(allowed);
      if (allowed) recent.push(now);
      bucket = result.nextBucket;
    }
  });

  it("bounds storage across repeated bursts without extending the block", () => {
    let bucket;
    for (let second = 0; second < 30; second++) {
      for (let i = 0; i < 200; i++) {
        const result = advanceRateLimit(bucket, second * 1000 + i);
        expect(result.allowed).toBe(i < 100);
        bucket = result.nextBucket;
      }
    }
    expect(bucket.accepted).toHaveLength(RATE_LIMIT_MAX_PER_SEC);
  });

  it("keeps independent connection budgets", () => {
    const a = advanceRateLimit(undefined, 0, 1);
    const b = advanceRateLimit(undefined, 0, 1);
    expect(a.allowed && b.allowed).toBe(true);
    expect(advanceRateLimit(a.nextBucket, 1, 1).allowed).toBe(false);
    expect(advanceRateLimit(b.nextBucket, 1, 1).allowed).toBe(false);
  });

  it("supports a custom window length", () => {
    const { nextBucket } = advanceRateLimit(undefined, 100, 1, 50);
    expect(advanceRateLimit(nextBucket, 149, 1, 50).allowed).toBe(false);
    expect(advanceRateLimit(nextBucket, 150, 1, 50).allowed).toBe(true);
  });
});
