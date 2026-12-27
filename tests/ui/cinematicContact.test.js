// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import * as T from "three";
import { createCartContact } from "../../src/levels/expressionCast.js";

it("keeps the wheel shadow level through a scaled wheelie and a reverse seek", () => {
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    save() {}, restore() {}, translate() {}, scale() {}, fillRect() {},
    createRadialGradient() { return { addColorStop() {} }; },
  });
  const base = new T.Group();
  const swivelPivot = new T.Group();
  swivelPivot.position.set(.733, .316, -.568);
  try {
    const contact = createCartContact(base, [{ c: { swivelPivot } }]);
    const [shadow] = base.children;
    const disposals = [shadow.geometry, shadow.material, shadow.material.map].map(o => vi.spyOn(o, "dispose"));
    expect(shadow.visible).toBe(false);
    function sample(height, pitch, scale) {
      base.position.set(-.3, height, 4);
      base.rotation.set(pitch, 1.6, 0, "YXZ");
      base.scale.setScalar(scale);
      contact.update();
      expect(shadow.visible).toBe(true);
      expect(shadow.userData.noShadow).toBe(true);
      expect(shadow.getWorldDirection(new T.Vector3()).y).toBeCloseTo(1);
      expect(shadow.getWorldPosition(new T.Vector3()).y).toBeCloseTo(.034 * scale);
      return shadow.material.opacity;
    }
    const resting = sample(0, 0, 1);
    expect(sample(.26, .2, 1.2)).toBeLessThan(resting);
    expect(sample(0, 0, 1)).toBe(resting);
    contact.dispose();
    expect(base.children).toHaveLength(0);
    for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce();
  } finally {
    canvas.mockRestore();
  }
});
