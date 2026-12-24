import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLASSIC_RECORD_RING_SEGMENTS, getClassicRecordColliderSpec } from "../../src/levels/arena.js";
import { CONFIG } from "../../src/config.js";

const spec = getClassicRecordColliderSpec(CONFIG.record);
const src = readFileSync(new URL("../../src/levels/arena.js", import.meta.url), "utf8");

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

  it("keeps the center paper label opaque and depth-writing so mirror slices and floor overlays never streak it", () => {
    const labelBlock = src.slice(
      src.indexOf("const recordLabelMat = new THREE.MeshBasicMaterial({"),
      src.indexOf("registerMirrorExclude(recordLabelMesh)"),
    );
    expect(labelBlock).toContain("depthWrite: true");
    expect(labelBlock).toContain("opacity: 1");
    expect(labelBlock).not.toContain("labelKnobs.reflector ? 0.72");

    const toggleIdx = src.indexOf("if (recordLabelMat) {");
    const toggleBlock = src.slice(toggleIdx, toggleIdx + 360);
    expect(toggleBlock).toContain("recordLabelMat.opacity = 1");
    expect(toggleBlock).toContain("recordLabelMat.depthWrite = true");
    expect(toggleBlock).not.toContain("0.72");

    // Interior paper stops are fully opaque (alpha 1) so edge feathering never leaves the interior translucent.
    const gradBlock = src.slice(src.indexOf("const labelBodyGrad"), src.indexOf("recordLabelCtx.fillStyle = labelBodyGrad"));
    expect(gradBlock).toContain("rgba(214,214,214,1)");
    expect(gradBlock).not.toContain("0.88");
  });
});
