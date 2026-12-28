import { describe, expect, it } from "vitest";
import { monthlyBill } from "../../tools/netbill.mjs";

const sleeping = opts => monthlyBill(opts, { hibernate: true });

describe("monthly Cloudflare scenarios", () => {
  it("bills duration once per room and rounds the account overage to whole units", () => {
    const before = monthlyBill({}, { legacy: true });
    expect(before.rooms).toBe(5000);
    expect(before.usd.duration).toBe(20737.5);
    expect(sleeping({ active: 0.03 }).usd.duration).toBe(625);
    expect(sleeping({ active: 1 }).usd.duration).toBe(before.usd.duration);
    expect(monthlyBill({ players: 4 }).usd.duration).toBe(0);
  });

  it("prices the default room transport separately from the hibernation experiment", () => {
    const shipping = monthlyBill();
    expect(shipping.active).toBe(1);
    expect(shipping.checkpoints).toBe(0);
    expect(shipping.inputBytes).toBe(32);
    expect(shipping.usd.duration).toEqual(monthlyBill({}, { legacy: true }).usd.duration);
    expect(shipping.total).toBeLessThan(monthlyBill({}, { legacy: true }).total);
    expect(shipping.total).toBeGreaterThan(sleeping().total);
  });

  it("prices sampled Steam analytics without charging for Cloudflare matches", () => {
    const projected = monthlyBill({}, { steam: true });
    expect(projected.rooms).toBe(0);
    expect(projected.analyticsWrites).toBe(monthlyBill().analyticsWrites * projected.sample);
    expect(projected.renewalWrites).toBe(0);
    expect(projected.usd.duration).toBe(0);
    expect(projected.usd.turn).toBe(0);
    expect(projected.usd.writes).toBe(0);
    expect(projected.usd.workers).toBeGreaterThan(5);
    expect(projected.total).toBeLessThan(sleeping().total);
  });

  it("samples complete desktop sessions without scaling down multiplayer usage", () => {
    const full = monthlyBill();
    const desktop = monthlyBill({}, { desktop: true });
    expect(desktop.sample).toBe(0.05);
    expect(desktop.analyticsWrites).toBe(full.analyticsWrites / 20);
    expect(desktop.renewalWrites).toBe(full.renewalWrites);
    expect(desktop.turnGB).toBe(full.turnGB);
    expect(desktop.usd.duration).toBe(full.usd.duration);
    expect(monthlyBill({ desktopSample: 1 }, { steam: true }).analyticsWrites).toBe(full.analyticsWrites);
    expect(() => monthlyBill({ desktopSample: 1.1 })).toThrow();
  });

  it("eliminates per-upload ring scans without dropping events", () => {
    const before = monthlyBill({}, { legacy: true });
    const more = monthlyBill({}, { legacy: true, batches: 2 });
    // Doubling uploads no longer adds a 40,000-row scan to each new batch.
    expect(more.analyticsReads - before.analyticsReads).toBe(288e6 * 40000);
    const after = monthlyBill();
    const twice = monthlyBill({}, { batches: 2 });
    expect(after.usd.reads).toBe(0);
    expect(twice.analyticsReads).toBe(after.analyticsReads);
    expect(twice.analyticsWrites).toBe(after.analyticsWrites);
    expect(twice.usd.workers).toBeGreaterThan(after.usd.workers);
  });

  it("includes SQL renewals and checkpoints even while the room sleeps", () => {
    expect(monthlyBill({ active: 0 }).renewalWrites).toBe(288e6 * 2);
    expect(sleeping({ active: 0, roomWrites: 8 }).checkpoints).toBe(72e6 * 8);
    expect(monthlyBill({ seats: 3 }).rooms).toBe(6667);
    expect(monthlyBill({ seats: 3 }).renewalWrites).toBe(6667 * 57600 * 4);
  });

  it("only meters bidirectional guest traffic above the shared TURN allowance", () => {
    expect(monthlyBill({ seats: 1 }).turnGB).toBe(0);
    expect(monthlyBill({ relay: 0 }).usd.turn).toBe(0);
    const all = monthlyBill({ relay: 1, overhead: 0 });
    expect(all.turnGB).toBe(15000 * (224 * 40 + 32 * 60) * 2592000 / 1e9);
    expect(all.usd.turn).toBeCloseTo((all.turnGB - 1000) * 0.05);
  });

  it("charges unchanged packet overhead when inputs shrink and supports mixed clients", () => {
    const all = monthlyBill();
    const half = monthlyBill({ compactShare: 0.5 });
    const old = monthlyBill({ compactShare: 0 });
    expect(old.inputBytes).toBe(131);
    expect(all.inputBytes).toBe(32);
    expect(old.turnGB - all.turnGB).toBeCloseTo(15000 * (131 - 32) * 60 * 2592000 * 0.1 / 1e9);
    expect(half.turnGB).toBeCloseTo((old.turnGB + all.turnGB) / 2);
    expect(monthlyBill({}, { legacy: true }).turnGB).toBe(old.turnGB);
  });

  it("charges custom logs even when automatic invocation logs are disabled", () => {
    const off = monthlyBill({ invocationSample: 0, customLogsPerCall: 0 });
    const custom = sleeping({ invocationSample: 0, customLogsPerCall: 0.1 });
    expect(off.logsGB).toBe(0);
    expect(custom.usd.logs).toBeCloseTo((custom.logsGB - 50) * 0.25 + (custom.logsGB * 7 / 30 - 10) * 0.1);
    expect(sleeping({ invocationSample: 1 }).usd.logs).toBeGreaterThan(custom.usd.logs);
  });

  it("rejects nonsensical fractions, counts and unrecognized assumptions", () => {
    for (const input of [{ active: 3 }, { compactShare: 1.01 }, { relay: -1 }, { player: 5 }, { seats: 5 }, { players: 0 },
      { players: 0.5 }, { sessionMinutes: 0 }, { overhead: Infinity }]) expect(() => monthlyBill(input)).toThrow();
  });
});
