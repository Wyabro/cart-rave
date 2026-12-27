import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildRecordRingGeometry, CLASSIC_RECORD_RING_SEGMENTS, getClassicRecordColliderSpec } from "../../src/levels/arena.js";
import { CONFIG } from "../../src/config.js";

const spec = getClassicRecordColliderSpec(CONFIG.record);
const src = readFileSync(new URL("../../src/levels/arena.js", import.meta.url), "utf8");

it("draws the record walls, bevels and underside without a second floor under the mirror", () => {
  const slab = buildRecordRingGeometry({
    outerRadius: CONFIG.record.radius, innerRadius: CONFIG.record.innerRadius,
    thickness: 0.58, bevelThickness: 0.04, bevelSize: 0.04, curveSegments: 64,
  });
  try {
    const { start, count } = slab.drawRange;
    const normals = slab.getAttribute("normal");
    const positions = slab.getAttribute("position");
    expect(slab.index).toBeNull();
    expect(start % 3).toBe(0);
    expect(start + count).toBeGreaterThanOrEqual(positions.count);
    // Check the actual faces in case Three changes the extrusion order.
    const skipped = new Set();
    const drawn = new Set();
    for (let i = 0; i < positions.count; i++) {
      const y = normals.getY(i);
      const face = y > 0.99999 ? "top" : y < -0.99999 ? "underside" : Math.abs(y) < 0.00001 ? "wall" : "bevel";
      (i < start ? skipped : drawn).add(face);
    }
    expect(skipped).toEqual(new Set(["top"]));
    expect(drawn).toEqual(new Set(["underside", "wall", "bevel"]));
  } finally {
    slab.dispose();
  }
});

describe("Classic record floor collider spec", () => {
  it("keeps the collision floor fixed while the vinyl mesh spins", () => {
    const body = src.slice(src.indexOf("const recordBody = world.createRigidBody("), src.indexOf("const spec = getClassicRecordColliderSpec(config.record)"));
    expect(body).toContain("RigidBodyDesc.fixed()");
  });

  it("builds one annulus, not 16 radial hulls", () => {
    expect(spec.segments).toBe(CLASSIC_RECORD_RING_SEGMENTS);
    expect(spec.vertices.length).toBe(spec.segments * 4 * 3);
    expect(spec.indices.length).toBe(spec.segments * 4 * 2 * 3);
    expect(spec.innerRadius).toBe(CONFIG.record.innerRadius);
    expect(spec.outerRadius).toBe(CONFIG.record.radius);
  });

  it("places the ring top at world y=0", () => {
    expect(spec.centerY + spec.halfHeight).toBeCloseTo(0, 9);
    expect(spec.halfHeight * 2).toBeCloseTo(CONFIG.record.thickness, 9);
    expect(spec.vertices[1]).toBeCloseTo(spec.halfHeight, 5);
  });

  it("uses a FIX_INTERNAL_EDGES trimesh for the record floor", () => {
    const floor = src.slice(
      src.indexOf("CART-POP-1: one annulus trimesh"),
      src.indexOf("let debugMesh"),
    );
    expect(floor).toContain("ColliderDesc.trimesh");
    expect(floor).toContain("TriMeshFlags.FIX_INTERNAL_EDGES");
    expect(floor).not.toContain("convexHull");
  });

  it("keeps the center paper label as an opaque alpha-cutout ring below shadowRing so cart shadows land across it", () => {
    const labelBlock = src.slice(
      src.indexOf("const recordLabelMat = new THREE.MeshBasicMaterial({"),
      src.indexOf("registerMirrorExclude(recordLabelMesh)"),
    );
    expect(labelBlock).toContain("transparent: false");
    expect(labelBlock).toContain("alphaTest: 0.5");
    expect(labelBlock).toContain("depthWrite: true");
    expect(labelBlock).toContain("opacity: 1");
    expect(labelBlock).not.toContain("labelKnobs.reflector ? 0.72");

    const toggleIdx = src.indexOf("if (recordLabelMat) {");
    const toggleBlock = src.slice(toggleIdx, toggleIdx + 420);
    expect(toggleBlock).toContain("recordLabelMat.transparent = false");
    expect(toggleBlock).toContain("recordLabelMat.alphaTest = 0.5");
    expect(toggleBlock).toContain("recordLabelMat.opacity = 1");
    expect(toggleBlock).toContain("recordLabelMat.depthWrite = true");
    expect(toggleBlock).not.toContain("0.72");

    // Interior paper stops are fully opaque (alpha 1) so edge feathering never leaves the interior translucent.
    const gradBlock = src.slice(src.indexOf("const labelBodyGrad"), src.indexOf("recordLabelCtx.fillStyle = labelBodyGrad"));
    expect(gradBlock).toContain("rgba(214,214,214,1)");
    expect(gradBlock).not.toContain("0.88");

    // shadowRing must sit strictly above recordLabelMesh and below spindleRingMesh, with stronger polygonOffset
    // bias (-5 vs -4) so directional cart shadows render across the center label without depth clipping.
    const shadowBlock = src.slice(
      src.indexOf("const shadowRing = new THREE.Mesh("),
      src.indexOf("shadowRing.renderOrder = 2;"),
    );
    expect(shadowBlock).toContain("polygonOffset: true");
    expect(shadowBlock).toContain("polygonOffsetFactor: -1");
    expect(shadowBlock).toContain("polygonOffsetUnits: -5");

    const shadowOffsetMatch = shadowBlock.match(/shadowRing\.position\.y\s*=\s*visualRecordTopY\s*\+\s*([\d.]+)/);
    const labelOffsetMatch = labelBlock.match(/recordLabelMesh\.position\.y\s*=\s*visualRecordTopY\s*\+\s*([\d.]+)/);
    const spindleOffsetMatch = src.match(/spindleRingMesh\.position\.y\s*=\s*visualRecordTopY\s*\+\s*([\d.]+)/);
    expect(shadowOffsetMatch).not.toBeNull();
    expect(labelOffsetMatch).not.toBeNull();
    expect(spindleOffsetMatch).not.toBeNull();

    const shadowOffset = Number(shadowOffsetMatch[1]);
    const labelOffset = Number(labelOffsetMatch[1]);
    const spindleOffset = Number(spindleOffsetMatch[1]);
    expect(shadowOffset).toBeGreaterThan(labelOffset);
    expect(shadowOffset).toBeLessThan(spindleOffset);
  });
});
