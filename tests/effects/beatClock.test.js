// beatClock.test.js — one tempo for every animated arena system (RAVE-BEAT-1, audit item 20).

import { describe, it, expect } from "vitest";
import {
  ARENA_BPM,
  BEAT_MS,
  beatAt,
  vinylWaveRadius,
  beatPhase,
  beatPulse,
  offbeatPulse,
} from "../../src/effects/beatClock.js";

describe("arena beat clock (RAVE-BEAT-1)", () => {
  it("sweeps the vinyl once every four beats and respects both accessibility controls", () => {
    expect([0, 1, 2, 3, 4].map(n => vinylWaveRadius(n * BEAT_MS, false, true)))
      .toEqual([4, 10.5, 17, 23.5, 4]);
    expect(vinylWaveRadius(-BEAT_MS, false, true)).toBe(23.5);
    expect(vinylWaveRadius(2 * BEAT_MS, true, true)).toBe(-1);
    expect(vinylWaveRadius(2 * BEAT_MS, false, false)).toBe(-1);
  });
  it("runs at the shared BPM with one beat every 468.75 ms", () => {
    expect(ARENA_BPM).toBe(128);
    expect(BEAT_MS).toBeCloseTo(468.75, 6);
    expect(beatAt(BEAT_MS)).toBeCloseTo(1, 6);
  });

  it("wraps phase exactly once per beat", () => {
    for (const t of [0, 0.25, 0.5, 0.99]) {
      expect(beatPhase(t * BEAT_MS)).toBeCloseTo(t, 6);
    }
    // Two full beats is phase 0 again — the loop point has no seam.
    expect(beatPhase(2 * BEAT_MS)).toBeCloseTo(0, 6);
  });

  it("hits 1 on the downbeat and decays to 0 at the next one", () => {
    expect(beatPulse(0)).toBeCloseTo(1, 6);
    expect(beatPulse(BEAT_MS * 0.5)).toBeCloseTo(0.125, 6); // (1-0.5)^3
    expect(beatPulse(BEAT_MS * 0.999)).toBeLessThan(0.001);
    // Every beat is identical — no drift across a 150 s round.
    for (let beat = 0; beat < 320; beat += 1) {
      expect(beatPulse(beat * BEAT_MS)).toBeCloseTo(1, 6);
    }
  });

  it("offbeat answers between beats, never with them", () => {
    expect(offbeatPulse(0)).toBeCloseTo(0, 6);
    expect(offbeatPulse(BEAT_MS * 0.5)).toBeCloseTo(1, 6);
    for (let beat = 0; beat < 64; beat += 1) {
      expect(beatPulse(beat * BEAT_MS)).toBeGreaterThan(offbeatPulse(beat * BEAT_MS));
    }
  });

  it("stays in 0..1 for any clock value, including absurd ones", () => {
    for (const t of [0, 1, 12345, 1e9, -1000]) {
      for (const v of [beatPhase(t), beatPulse(t), offbeatPulse(t)]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});
