import { beforeEach, describe, expect, it } from "vitest";
import { CONFIG } from "../../src/config.js";
import { createArenaMap, getArenaMap } from "../../src/bots/arenaMap.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import { isOnCheckoutDeck } from "../../src/levels/lastCheckout.js";
import { sampleSlickrockCapSurface } from "../../src/levels/slickrockDivide.js";
import { setLevelHazards } from "../../src/simulation.js";

// The same numbers the loaded arenas publish. scripts/bot-map-check.mjs compares the
// maps with the real colliders in the game.
const HAZARDS = {
  classicRecord: () => null,
  backrooms: () => ({
    squareHoles: [[20, 20], [-20, 20], [20, -20], [-20, -20]].map(([x, z]) => ({ x, z })),
    half: 4.25, arenaHalf: 38, avoidMargin: 3, suctionBand: 2.6,
    circularKeepOuts: [{ x: 0, z: 0, radius: 3.4, margin: 1.7, solid: true, wall: true }],
  }),
  zanzibar: () => ({
    isOctagon: true, arenaHalf: 31.7, circumRadius: 31.7 / Math.cos(Math.PI / 8),
    circularKeepOuts: [{ x: 0, z: 0, radius: 7.4, margin: 1.2, solid: true }],
  }),
  rooftop: getNightShiftBlockoutHazards,
  slickrockDivide: () => ({
    isRoundArena: true, arenaHalf: 27, isOnSurface: (x, z) => sampleSlickrockCapSurface(x, z).onCap,
    circularKeepOuts: [{ x: 9, z: -10, radius: 0.65, margin: 2.1, wall: true }],
  }),
  lastCheckout: () => ({ isSquareArena: true, arenaHalf: 27, isOnSurface: isOnCheckoutDeck }),
};
const point = (x, z) => ({ x, z });

/** Walks the suggested corners the way a cart would. */
function walk(map, from, to, margin) {
  const way = [from];
  let at = from;
  for (let i = 0; i < 12; i += 1) {
    const corner = map.nextCorner(at, to, margin);
    way.push(corner ?? to);
    if (!corner) return way;
    at = corner;
  }
  throw Error("Going in circles");
}

describe.each(Object.entries(HAZARDS))("%s map", (_id, hazards) => {
  let map;
  beforeEach(() => { map = createArenaMap(hazards()); });

  it("never overstates how much floor is left", () => {
    for (let i = 0; i < 400; i += 1) {
      const x = ((i * 7919) % 760) / 10 - 38;
      const z = ((i * 104729) % 760) / 10 - 38;
      // Red Rock Rim is measured along the radius, which is only close near the edge.
      const left = Math.min(12, map.floorLeft(x, z));
      if (left <= 0.2) continue;
      for (let k = 0; k < 12; k += 1) {
        const angle = (k * Math.PI) / 6;
        const reach = left * 0.97;
        expect(map.floorLeft(x + Math.cos(angle) * reach, z + Math.sin(angle) * reach)).toBeGreaterThan(-0.05);
      }
    }
  });

  it("times a straight fall", () => {
    const from = point(12, 3);
    const drop = map.nearestDrop(from.x, from.z);
    const speed = 20;
    const seconds = map.secondsToDrop(from.x, from.z, drop.x * speed, drop.z * speed, 5);
    expect(seconds).toBeGreaterThan(drop.dist / speed - 0.01);
    expect(seconds).toBeLessThan((drop.dist / speed) * 1.15);
    expect(map.secondsToDrop(from.x, from.z, 0, 0)).toBe(Infinity);
  });

  it("brings an unsafe goal back onto safe floor", () => {
    for (const [x, z] of [[60, 0], [-50, 45], [20, 20], [0.1, 0], [23, 1]]) {
      const safe = map.keepInside(x, z, 2);
      expect(map.floorLeft(safe.x, safe.z)).toBeGreaterThan(1.8);
      expect(map.solidLeft(safe.x, safe.z)).toBeGreaterThan(1.8);
    }
  });

  it("finds a clear way between any two safe spots", () => {
    const spots = [[25, 0], [-24, 2], [3, 24], [-2, -24], [14, 14], [-13, -15], [15, -12]]
      .map(([x, z]) => map.keepInside(x, z, 2.5));
    for (const from of spots) {
      for (const to of spots) {
        if (from === to) continue;
        const way = walk(map, from, to, 1.5);
        for (let i = 1; i < way.length; i += 1) expect(map.pathClear(way[i - 1], way[i], 1.4)).toBe(true);
      }
    }
  });
});

describe("arena shapes", () => {
  it("knows Cart Rave's rim and center hole", () => {
    const map = createArenaMap(null);
    const lip = CONFIG.record.innerRadius + CONFIG.record.physics.holeClearance;
    expect(map.floorLeft(CONFIG.record.radius - 2, 0)).toBeCloseTo(2, 1);
    expect(map.floorLeft(0, lip + 1)).toBeCloseTo(1, 5);
    expect(map.pathClear(point(-12, 0), point(12, 0.5), 1)).toBe(false);
  });

  it("squares off Test Drive and fills in its hole", () => {
    const map = createArenaMap(null, { ...CONFIG.record, centerHole: { enabled: false } });
    expect(map.floorLeft(24, 24)).toBeCloseTo(CONFIG.record.radius - 24, 5);
    expect(map.pathClear(point(-12, 0), point(12, 0.5), 1)).toBe(true);
  });

  it("goes around the near side of a Storerooms hole", () => {
    const map = createArenaMap(HAZARDS.backrooms());
    const way = walk(map, point(20, 10), point(22, 31), 2);
    expect(way).toHaveLength(4);
    expect(way[1].x).toBeGreaterThan(20);
    expect(map.floorLeft(20, 20)).toBeCloseTo(-4.25, 5);
  });

  it("leaves the bank open from the front and both ends", () => {
    const map = createArenaMap(HAZARDS.rooftop());
    expect(map.pathClear(point(16, 0), point(30, 0), 1, 0.7)).toBe(true);
    expect(map.pathClear(point(29, -25), point(29, 25), 1, 0.7)).toBe(true);
  });

  it("rounds The Last Checkout's corners", () => {
    const map = createArenaMap(HAZARDS.lastCheckout());
    for (let i = 0; i < 360; i += 1) {
      const angle = (i * Math.PI) / 180;
      for (const r of [22, 25, 27, 29, 33, 36, 38]) {
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        if (Math.abs(map.floorLeft(x, z)) > 0.05) expect(map.floorLeft(x, z) > 0).toBe(isOnCheckoutDeck(x, z));
      }
    }
  });

  it("follows Red Rock Rim's uneven edge", () => {
    const map = createArenaMap(HAZARDS.slickrockDivide());
    for (let i = 0; i < 360; i += 1) {
      const angle = (i * Math.PI) / 180;
      for (let r = 26; r < 37; r += 0.5) {
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        if (Math.abs(map.floorLeft(x, z)) > 0.05) {
          expect(map.floorLeft(x, z) > 0).toBe(sampleSlickrockCapSurface(x, z).onCap);
        }
      }
    }
  });

  it("changes with the loaded arena", () => {
    setLevelHazards(HAZARDS.backrooms(), "backrooms");
    expect(getArenaMap().holes).toHaveLength(4);
    expect(getArenaMap()).toBe(getArenaMap());
    setLevelHazards(null, "classicRecord");
    expect(getArenaMap().holes).toEqual([expect.objectContaining({ kind: "disc" })]);
  });

  it("defaults missing octagon circumRadius cleanly and excludes non-wall podiums", () => {
    const inferred = createArenaMap({
      isOctagon: true,
      arenaHalf: 31.7,
      circularKeepOuts: [{ x: 0, z: 0, radius: 7.4, margin: 1.2, solid: true, wall: false }],
    });
    const explicit = createArenaMap(HAZARDS.zanzibar());
    // Center blade + 8 corner bollards only; the climbable non-wall podium is excluded.
    expect(inferred.solids).toHaveLength(9);
    expect(inferred.solids).toEqual(explicit.solids);
    for (const solid of inferred.solids) {
      expect(Number.isFinite(solid.x)).toBe(true);
      expect(Number.isFinite(solid.z)).toBe(true);
      expect(Number.isFinite(solid.radius)).toBe(true);
    }
    // A wall: true keep-out (Storerooms center pile) remains a solid obstacle.
    const backrooms = createArenaMap(HAZARDS.backrooms());
    expect(backrooms.solids).toEqual([expect.objectContaining({ kind: "disc", x: 0, z: 0, radius: 3.4 })]);
  });

  it("blocks paths ending inside holes or solids without forming inverted negative box slabs", () => {
    const rave = createArenaMap(null);
    expect(rave.pathClear(point(18, 0), point(0, 0), 1.5)).toBe(false);

    const storerooms = createArenaMap(HAZARDS.backrooms());
    expect(storerooms.pathClear(point(5, 20), point(20, 20), 1.5)).toBe(false);
    expect(storerooms.pathClear(point(10, 0), point(0, 0), 1.5)).toBe(false);
    // Deep inside a box hole, roomAt is -4.25 so hx + (room - 0.05) <= 0; escaping outward must not invert the slab.
    expect(storerooms.blocks(storerooms.holes[0], point(20, 20), point(20, 10), 1.5)).toBe(false);

    const rooftop = createArenaMap(HAZARDS.rooftop(), undefined, true);
    expect(rooftop.pathClear(point(-14, 0), point(14, 0), 1.5, 0.4)).toBe(false);
    expect(rooftop.pathClear(point(4, 0), point(23, 0), 1.5, 0.4)).toBe(true);
  });
});
