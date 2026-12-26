import { describe, expect, it, vi } from "vitest";
import { Vector2 } from "three";
import { gltfUvTransformMatrix, primitiveCornerCount } from "../../scripts/bake-stock-tangents.mjs";
import { CartPreview } from "../../src/ui/cartPreview.js";

describe("bake-stock-tangents UV transform and corner count", () => {
  it("applies glTF KHR_texture_transform in R * S order (not Three.js S * R)", () => {
    // Scale (2, 1) then rotate by +pi/2: (u, v) -> (2u, v) -> (v, -2u).
    // Three.js setUvTransform (S * R) would erroneously give (2v, -u).
    const matrix = gltfUvTransformMatrix([2, 1], Math.PI / 2);
    const point = new Vector2(1, 3).applyMatrix3(matrix);
    expect(point.x).toBeCloseTo(3, 6);
    expect(point.y).toBeCloseTo(-2, 6);

    const angle = 0.7;
    const [sx, sy] = [1.5, 0.5];
    const m2 = gltfUvTransformMatrix([sx, sy], angle);
    const p2 = new Vector2(0.4, -0.8).applyMatrix3(m2);
    const expectedX = Math.cos(angle) * (sx * 0.4) + Math.sin(angle) * (sy * -0.8);
    const expectedY = -Math.sin(angle) * (sx * 0.4) + Math.cos(angle) * (sy * -0.8);
    expect(p2.x).toBeCloseTo(expectedX, 6);
    expect(p2.y).toBeCloseTo(expectedY, 6);
  });

  it("counts corners for both indexed and non-indexed primitives", () => {
    const indexed = /** @type {any} */ ({
      getIndices: () => ({ getCount: () => 36 }),
      getAttribute: () => ({ getCount: () => 24 }),
    });
    const nonIndexed = /** @type {any} */ ({
      getIndices: () => null,
      getAttribute: () => ({ getCount: () => 18 }),
    });
    expect(primitiveCornerCount(indexed)).toBe(36);
    expect(primitiveCornerCount(nonIndexed)).toBe(18);
  });
});

describe("CartPreview._drawPreview compileAsync failure recovery", () => {
  it("resets _previewWarm to ready in finally so a failed compileAsync does not blank the preview", async () => {
    const preview = new CartPreview();
    const renderer = /** @type {any} */ ({
      compileAsync: vi.fn(() => Promise.reject(new Error("shader compile failed"))),
      render: vi.fn(),
    });
    preview.renderer = renderer;
    preview.scene = /** @type {any} */ ({});
    preview.camera = /** @type {any} */ ({});
    preview._ownsRenderer = true;
    preview._gltfReady = true;
    preview._previewWarm = "cold";

    preview._drawPreview(renderer);
    expect(preview._previewWarm).toBe("pending");
    expect(renderer.render).not.toHaveBeenCalled();

    await vi.waitFor(() => expect(preview._previewWarm).toBe("ready"));
    preview._drawPreview(renderer);
    expect(renderer.render).toHaveBeenCalledTimes(1);
  });
});
