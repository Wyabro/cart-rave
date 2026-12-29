import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildStoreroomsDepartmentFrameGeometry,
  buildStoreroomsSuctionDriftGeometry,
  createStoreroomsSuctionDrift,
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

  it("draws the same inward paths as sized WebGPU quads, including after a live tier change", async () => {
    const tsl = await import("../../src/webgpu/storeroomsNightShiftTsl.js");
    const high = createStoreroomsSuctionDrift(null);
    const ultra = createStoreroomsSuctionDrift(tsl);
    const points = high.drift.geometry;
    const quads = ultra.drift.geometry;
    try {
      expect(high.drift.isPoints).toBe(true);
      expect(ultra.drift.isMesh).toBe(true);
      expect(ultra.drift.material.sizeNode.isNode).toBe(true);
      expect(quads.isInstancedBufferGeometry).toBe(true);
      expect(quads.attributes.position.count).toBe(4);
      expect(quads.index.count).toBe(6);
      expect(new Set(quads.attributes.uv.array)).toEqual(new Set([0, 1]));
      expect(quads.boundingSphere.radius).toBe(points.boundingSphere.radius);
      const stream = quads.attributes.aHoleCenter.data;
      expect(stream.isInstancedInterleavedBuffer).toBe(true);
      for (const [key, base] of Object.entries(points.attributes)) {
        const attr = quads.attributes[key === "position" ? "aHoleCenter" : key];
        expect(attr.data).toBe(stream);
        expect(attr.count).toBe(160);
        expect(attr.itemSize).toBe(base.itemSize);
        for (let i = 0; i < attr.count; i++) {
          for (let k = 0; k < attr.itemSize; k++) {
            expect(attr.getComponent(i, k)).toBe(base.getComponent(i, k));
          }
        }
      }
      // At least 24 motes per hole. Restore all 40 when returning to full quality.
      for (const [tier, count] of [["low", 96], ["medium", 96], ["high", 160]]) {
        high.applyQualityTier(QUALITY_KNOBS[tier]);
        ultra.applyQualityTier(QUALITY_KNOBS[tier]);
        expect(points.drawRange.count).toBe(count);
        expect(quads.instanceCount).toBe(count);
      }
    } finally {
      for (const { drift } of [high, ultra]) {
        drift.geometry.dispose();
        drift.material.dispose();
      }
    }
  });
});
