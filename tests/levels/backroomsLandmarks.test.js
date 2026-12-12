import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildStoreroomsDepartmentFrameGeometry,
  buildStoreroomsSuctionDriftGeometry,
  getStoreroomsDepartmentLayout,
} from "../../src/levels/backroomsSupermarket.js";
import { QUALITY_KNOBS } from "../../src/utils/qualityTiers.js";

const src = readFileSync(new URL("../../src/levels/backroomsSupermarket.js", import.meta.url), "utf8");

/** @param {import("three").BufferGeometry} geo */
function expectFinitePositions(geo) {
  const pos = geo.getAttribute("position");
  expect(pos.count).toBeGreaterThan(0);
  for (let i = 0; i < pos.count; i += 1) {
    expect(Number.isFinite(pos.getX(i))).toBe(true);
    expect(Number.isFinite(pos.getY(i))).toBe(true);
    expect(Number.isFinite(pos.getZ(i))).toBe(true);
  }
}

describe("Storerooms department landmarks and suction drift (STORE-LANDMARKS-1)", () => {
  it("places four unique, high-clearance signs facing the arena centre", () => {
    const layout = getStoreroomsDepartmentLayout();
    expect(layout.map((d) => d.label)).toEqual(["RECEIVING", "RETURNS", "OVERSTOCK", "CLEARANCE"]);
    expect(new Set(layout.map((d) => d.code)).size).toBe(4);

    for (const sign of layout) {
      expect(Math.abs(sign.x)).toBeCloseTo(27, 6);
      expect(Math.abs(sign.z)).toBeCloseTo(27, 6);
      expect(sign.width).toBeCloseTo(6.72);
      expect(sign.height).toBeCloseTo(1.44);
      expect(sign.y - sign.height * 0.5).toBeGreaterThan(6);
      // PlaneGeometry +Z after rotateY(yaw) points directly from the sign toward the origin.
      const length = Math.hypot(sign.x, sign.z);
      const facing = (Math.sin(sign.yaw) * -sign.x + Math.cos(sign.yaw) * -sign.z) / length;
      expect(facing).toBeCloseTo(1, 6);
    }
  });

  it("merges all sign backs, rails, and suspension rods into one deterministic geometry", () => {
    const a = buildStoreroomsDepartmentFrameGeometry();
    const b = buildStoreroomsDepartmentFrameGeometry();
    expectFinitePositions(a);
    expect(a.getAttribute("position").array).toEqual(b.getAttribute("position").array);
    expect(a.getAttribute("normal").count).toBe(a.getAttribute("position").count);
    expect(a.getAttribute("uv").count).toBe(a.getAttribute("position").count);

    a.computeBoundingBox();
    const box = /** @type {import("three").Box3} */ (a.boundingBox);
    expect(box.min.y).toBeGreaterThan(5.5);
    expect(box.max.y).toBeLessThanOrEqual(14.5);
    // Four backs + eight horizontal rails + eight rods = 20 merged parts.
    expect(a.getAttribute("position").count).toBeGreaterThan(20 * 12);
    a.dispose();
    b.dispose();
  });

  it("builds deterministic, interleaved, inward-flowing particles for all four voids", () => {
    const a = buildStoreroomsSuctionDriftGeometry();
    const b = buildStoreroomsSuctionDriftGeometry();
    expect(a.getAttribute("position").count).toBe(160);
    expect(a.getAttribute("position").array).toEqual(b.getAttribute("position").array);
    expect(a.getAttribute("aPhase").array).toEqual(b.getAttribute("aPhase").array);

    const pos = a.getAttribute("position");
    const flow = a.getAttribute("aFlowNormal");
    const lane = a.getAttribute("aLane");
    const speed = a.getAttribute("aSpeed");
    const lift = a.getAttribute("aLift");
    const firstCentres = new Set();
    for (let i = 0; i < pos.count; i += 1) {
      const nx = flow.getX(i);
      const nz = flow.getY(i);
      expect(Math.hypot(nx, nz)).toBe(1);
      expect(nx === 0).not.toBe(nz === 0);
      expect(Math.abs(lane.getX(i))).toBeLessThanOrEqual(0.92);
      expect(speed.getX(i)).toBeGreaterThanOrEqual(0.24);
      expect(speed.getX(i)).toBeLessThanOrEqual(0.40 + Number.EPSILON);
      expect(lift.getX(i)).toBeGreaterThanOrEqual(0.30);
      expect(lift.getX(i)).toBeLessThanOrEqual(1.0 + Number.EPSILON);
      if (i < 4) firstCentres.add(`${pos.getX(i)},${pos.getZ(i)}`);
      // Interleaving means every four-particle prefix block covers every hole once.
      const holeIndex = i % 4;
      const expectedSigns = [[1, 1], [-1, 1], [1, -1], [-1, -1]][holeIndex];
      expect(Math.sign(pos.getX(i))).toBe(expectedSigns[0]);
      expect(Math.sign(pos.getZ(i))).toBe(expectedSigns[1]);
    }
    expect(firstCentres.size).toBe(4);
    expect(a.boundingSphere?.radius).toBeGreaterThan(38);
    a.dispose();
    b.dispose();
  });

  it("keeps the card visual-only, seeded, non-additive, and density-scaled without hiding signs", () => {
    const start = src.indexOf("// ===== Department landmarks + suction drift (STORE-LANDMARKS-1) =====");
    const end = src.indexOf("// ===== Level entry point =====", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const card = src.slice(start, end);
    expect(card.length).toBeGreaterThan(0);
    expect(card).not.toContain("RAPIER");
    expect(card).not.toContain("createCollider");
    expect(card).not.toContain("Math.random()");
    expect(card).toContain("THREE.NormalBlending");
    expect(card).not.toContain("THREE.AdditiveBlending");
    expect(card).toContain("toneMapped: true");
    expect(card).toContain("knobs.dustMul");
    expect(card).toContain("SRGBColorSpace");
  });

  it("scales only the drift on dustMul and never drops a department sign", () => {
    // The four signs are tier-independent: the layout is fixed and every sign's faces are
    // built unconditionally. Only the suction motes respond to dustMul, and their draw range
    // is floored at 24 motes per void — so lowering the tier can thin the drift but can never
    // hide a gameplay landmark.
    const layout = getStoreroomsDepartmentLayout();
    expect(layout.length).toBe(4);

    const drift = buildStoreroomsSuctionDriftGeometry();
    const moteCount = drift.getAttribute("position").count;
    // Interleaved by void, so any prefix of the buffer still covers every void evenly.
    expect(moteCount).toBeGreaterThan(4 * layout.length);
    expect(moteCount % layout.length).toBe(0);

    const lowDrawn = Math.max(24 * layout.length, Math.floor(moteCount * QUALITY_KNOBS.low.dustMul));
    const highDrawn = Math.max(24 * layout.length, Math.floor(moteCount * QUALITY_KNOBS.high.dustMul));
    expect(lowDrawn).toBeLessThan(highDrawn);
    expect(lowDrawn).toBeGreaterThanOrEqual(24 * layout.length);
    drift.dispose();
  });
});
