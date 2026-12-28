// zoneCandidates.test.js — MODE-01 zone placement: candidates must sit on safe deck.
//
// The generator is pure geometry, so the rules it encodes can be asserted directly:
// every candidate clears the centre hole and the deck edge, and no candidate may sit in a
// Storerooms void, on a podium keep-out or inside a solid box keep-out.

import { describe, it, expect } from "vitest";
import { FAN_PULL_RADIUS } from "../../src/physics/nightShiftFan.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import { buildZoneCandidates } from "../../src/levels/zoneCandidates.js";
import { isOnCheckoutDeck } from "../../src/levels/lastCheckout.js";
import { sampleSlickrockCapSurface } from "../../src/levels/slickrockDivide.js";

const ROUND_DECK = {
  spawnRingRadius: 26.4,
  spawnAngleOffset: 0,
  innerRadius: 3.63,
  deckRadius: 26.4,
  radiusM: 6.5,
  candidateRingFraction: 0.55,
  clearFromHoleM: 1.0,
  clearFromEdgeM: 1.0,
  hazards: null,
};

const dist = (c) => Math.hypot(c.x, c.z);

it("keeps even a tight Night Shift route outside the full suction radius", () => {
  const roof = {
    ...ROUND_DECK, spawnRingRadius: 42, spawnAngleOffset: Math.PI / 4, innerRadius: 0,
    candidateRingFraction: .3, radiusM: 8, hazards: getNightShiftBlockoutHazards(),
  };
  const out = buildZoneCandidates(roof);
  expect(out.map(c => c.label)).toEqual(["S", "W", "N", "E"]);
  for (const centre of out) {
    expect(dist(centre) - roof.radiusM).toBeCloseTo(FAN_PULL_RADIUS + roof.clearFromHoleM);
  }
  expect(buildZoneCandidates({ ...roof, hazards: { ...roof.hazards, arenaHalf: 27 } })).toEqual([]);
});

describe("round deck (Classic Record geometry)", () => {
  it("returns four candidates on the diagonals, all clear of hole and edge", () => {
    const out = buildZoneCandidates(ROUND_DECK);
    expect(out).toHaveLength(4);
    const ringR = ROUND_DECK.spawnRingRadius * ROUND_DECK.candidateRingFraction;
    for (const c of out) {
      expect(dist(c)).toBeCloseTo(ringR, 5);
      expect(dist(c)).toBeGreaterThanOrEqual(ROUND_DECK.innerRadius + ROUND_DECK.radiusM + ROUND_DECK.clearFromHoleM);
      expect(dist(c)).toBeLessThanOrEqual(ROUND_DECK.deckRadius - ROUND_DECK.radiusM - ROUND_DECK.clearFromEdgeM);
    }
  });

  it("labels candidates by compass quadrant and keeps all four distinct", () => {
    const labels = buildZoneCandidates(ROUND_DECK).map((c) => c.label);
    expect(new Set(labels).size).toBe(4);
    expect(labels).toEqual(["SE", "SW", "NW", "NE"]);
  });

  it("honours the level's spawn angle offset (Night Shift's diagonal corners)", () => {
    const offset = Math.PI / 4;
    const out = buildZoneCandidates({ ...ROUND_DECK, spawnAngleOffset: offset });
    // * Offsetting the spawns by 45° puts the diagonals on the axes: distinct N/E/S/W labels,
    // * and every candidate sits on one axis (that is the quarter-turn from the un-offset set).
    expect(out.map((c) => c.label)).toEqual(["S", "W", "N", "E"]);
    for (const c of out) {
      expect(Math.min(Math.abs(c.x), Math.abs(c.z))).toBeLessThan(1e-6);
    }
  });

  it("pulls the ring into the legal band instead of giving up", () => {
    // * Storerooms' spawn ring sits past the radius cap; the mode must still find zones.
    const wideSpawn = { ...ROUND_DECK, spawnRingRadius: 38.15 };
    const out = buildZoneCandidates(wideSpawn);
    expect(out).toHaveLength(4);
    for (const c of out) {
      expect(dist(c)).toBeLessThanOrEqual(ROUND_DECK.deckRadius - ROUND_DECK.radiusM - ROUND_DECK.clearFromEdgeM + 1e-6);
    }
  });

  it("returns nothing when no ring radius can satisfy both hole and edge", () => {
    expect(buildZoneCandidates({ ...ROUND_DECK, deckRadius: 12 })).toEqual([]);
  });

  it("allows zones at the origin band when centerHole is disabled (innerRadius = 0)", () => {
    const base = {
      spawnRingRadius: Math.SQRT2 * 16,
      spawnAngleOffset: Math.PI / 4,
      deckRadius: 27,
      radiusM: 6.5,
      candidateRingFraction: 0.35,
      clearFromHoleM: 1.0,
      clearFromEdgeM: 1.0,
      hazards: { isSquareArena: true, arenaHalf: 27, isOnSurface: isOnCheckoutDeck },
    };
    // With innerRadius = 0, wantedR = ~7.92m satisfies minFromOrigin = 7.5m and yields 4 legal zones.
    const noHole = buildZoneCandidates({ ...base, innerRadius: 0 });
    expect(noHole).toHaveLength(4);
    // With stale innerRadius = 3.63, minFromOrigin is pushed to 11.13m (further from center).
    const withHole = buildZoneCandidates({ ...base, innerRadius: 3.63 });
    expect(dist(noHole[0])).toBeLessThan(dist(withHole[0]));
    expect(dist(noHole[0])).toBeCloseTo(base.spawnRingRadius * base.candidateRingFraction, 5);
  });
});

describe("square arenas and hazards", () => {
  it("rejects candidates outside the square deck", () => {
    // * arenaHalf 12: the diagonal ring (14.52 m radius → 10.27 on each axis) has
    // * 10.27 + 6.5 + 1 = 17.77 > 12, so every candidate is off the roof.
    const out = buildZoneCandidates({
      ...ROUND_DECK,
      hazards: { arenaHalf: 12 },
    });
    expect(out).toEqual([]);
  });

  it("keeps candidates that clear a square deck", () => {
    const out = buildZoneCandidates({
      ...ROUND_DECK,
      hazards: { arenaHalf: 25 },
    });
    expect(out).toHaveLength(4);
  });

  it("rejects a candidate whose ring overlaps a Storerooms square void", () => {
    const all = buildZoneCandidates(ROUND_DECK);
    const blocked = all[0];
    const out = buildZoneCandidates({
      ...ROUND_DECK,
      hazards: {
        squareHoles: [{ x: blocked.x, z: blocked.z }],
        squareHalf: 3, // 3 + 6.5 + 1 = 10.5 chebyshev radius → swallows that one candidate
      },
    });
    expect(out.map((c) => c.label)).not.toContain(blocked.label);
    expect(out).toHaveLength(3);
  });

  it("rejects a candidate that overlaps a circular keep-out (Sundial podium)", () => {
    const all = buildZoneCandidates(ROUND_DECK);
    const blocked = all[2];
    const out = buildZoneCandidates({
      ...ROUND_DECK,
      hazards: { circularKeepOuts: [{ x: blocked.x, z: blocked.z, radius: 2 }] },
    });
    expect(out.map((c) => c.label)).not.toContain(blocked.label);
  });

  it("finds distributed targets beside Storerooms corner pits instead of falling back to Classic", () => {
    const out = buildZoneCandidates({
      ...ROUND_DECK,
      spawnRingRadius: 38.15,
      radiusM: 8,
      hazards: {
        arenaHalf: 38,
        squareHoles: [
          { x: 20, z: 20 }, { x: -20, z: 20 },
          { x: 20, z: -20 }, { x: -20, z: -20 },
        ],
        squareHalf: 4.25,
        circularKeepOuts: [{ x: 0, z: 0, radius: 3.4 }],
      },
    });
    expect(out).toHaveLength(4);
    expect(out.some((c) => c.x > 0)).toBe(true);
    expect(out.some((c) => c.x < 0)).toBe(true);
    expect(out.some((c) => c.z > 0)).toBe(true);
    expect(out.some((c) => c.z < 0)).toBe(true);
  });

  it("finds multiple full-ring targets on Red Rock's actual surface around its cacti", () => {
    const sites = [
      { x: -12, z: 7, size: 1.06 },
      { x: 9, z: -10, size: 0.93 },
      { x: 11, z: 8, size: 1.02 },
    ];
    const out = buildZoneCandidates({
      ...ROUND_DECK,
      spawnRingRadius: 21,
      radiusM: 8,
      hazards: {
        arenaHalf: 27,
        isOnSurface: (x, z) => sampleSlickrockCapSurface(x, z).onCap,
        sampleFloorY: (x, z) => sampleSlickrockCapSurface(x, z).y,
        circularKeepOuts: sites.map((s) => ({ x: s.x, z: s.z, radius: 0.703 * s.size })),
      },
    });
    expect(out.length).toBeGreaterThanOrEqual(2);
    for (const c of out) {
      expect(sampleSlickrockCapSurface(c.x, c.z).onCap).toBe(true);
      for (const [x, z] of [[21, 0], [0, 21], [-21, 0], [0, -21]]) {
        expect(Math.hypot(c.x - x, c.z - z)).toBeGreaterThan(8);
      }
    }
  });

  it("checks both the centre and perimeter against a sampled drive surface", () => {
    const out = buildZoneCandidates({
      ...ROUND_DECK,
      hazards: {
        isOnSurface: (x, z) => Math.hypot(x, z) <= 18,
        sampleFloorY: () => 0,
      },
    });
    expect(out.length).toBeGreaterThanOrEqual(2);
    for (const c of out) {
      for (let k = 0; k < 32; k += 1) {
        const angle = (k * Math.PI) / 16;
        expect(Math.hypot(c.x + 6.5 * Math.cos(angle), c.z + 6.5 * Math.sin(angle))).toBeLessThanOrEqual(18 + 1e-6);
      }
    }
  });
});

describe("degenerate input", () => {
  it("survives missing/NaN geometry without throwing or inventing a zone", () => {
    expect(buildZoneCandidates(undefined)).toEqual([]);
    expect(buildZoneCandidates({ ...ROUND_DECK, spawnRingRadius: NaN })).toEqual([]);
    expect(buildZoneCandidates({ ...ROUND_DECK, radiusM: 0 })).toEqual([]);
  });
});
