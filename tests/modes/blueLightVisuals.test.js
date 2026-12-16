// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import * as THREE from "three";
import { updateBlueLightVisuals } from "../../src/modes/blueLightVisuals.js";

it("reflects the rim toward the camera without moving the rim or resampling terrain", () => {
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createLinearGradient: gradient, createRadialGradient: gradient,
    translate: noop, rotate: noop, beginPath: noop, closePath: noop, arc: noop,
    fill: noop, fillRect: noop, stroke: noop, moveTo: noop, lineTo: noop,
    setLineDash: noop, roundRect: noop, fillText: noop,
  });
  try {
    const scene = new THREE.Scene();
    const floor = vi.fn((x) => x * 0.1);
    const view = { zoneX: 0, zoneY: 0, zoneZ: 0, warnRemainingMs: null };
    const eye = new THREE.Vector3(15, 4, 0);
    updateBlueLightVisuals(view, scene, 0, 8, floor, eye);
    const group = scene.getObjectByName("blueLightZone");
    const reflected = group.children.find(m => m.geometry.attributes.position.usage === THREE.DynamicDrawUsage);
    expect(group.children.filter(m => m.geometry.type === "CylinderGeometry")).toEqual([reflected]);
    const pos = reflected.geometry.attributes.position;
    const base = pos.count / 2;
    expect(Math.hypot(pos.getX(base), pos.getY(base))).toBeCloseTo(8);
    expect(pos.getX(0)).toBeGreaterThan(pos.getX(base));
    expect(pos.getZ(0)).toBeCloseTo(pos.getX(0) * 0.1);
    floor.mockClear();
    eye.x = -15;
    updateBlueLightVisuals({ ...view, personalInside: true }, scene, 16, 8, floor, eye);
    expect(pos.getX(0)).toBeLessThan(pos.getX(base));
    expect(reflected.visible).toBe(true);
    expect(floor).not.toHaveBeenCalled();
    updateBlueLightVisuals(null, scene, 32, 8);
    expect(group.visible).toBe(false);
  } finally {
    canvas.mockRestore();
  }
});
