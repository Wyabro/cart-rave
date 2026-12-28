// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { bankHeight } from "../../src/levels/nightShiftBanks.js";
import { playSfx } from "../../src/audioManager.js";
import { clearArenaPulse, prepareArenaPulse, stepArenaPulse } from "../../src/effects/koPulse.js";
import { setSessionQualityTier } from "../../src/utils/qualityMode.js";
import { prepareBlueLightVisuals, updateBlueLightVisuals } from "../../src/modes/blueLightVisuals.js";

vi.mock("../../src/audioManager.js", () => ({ playSfx: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

function mockCanvas() {
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  return vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createLinearGradient: gradient, createRadialGradient: gradient,
    translate: noop, rotate: noop, beginPath: noop, closePath: noop, arc: noop,
    fill: noop, fillRect: noop, stroke: noop, moveTo: noop, lineTo: noop,
    setLineDash: noop, roundRect: noop, fillText: noop,
  });
}

it("warms both targets without drawing pixels, then reuses their resources at GO", () => {
  const canvas = mockCanvas();
  const scene = new THREE.Scene();
  try {
    const finish = prepareBlueLightVisuals(scene, 8);
    const group = scene.getObjectByName("blueLightZone");
    expect(group.visible).toBe(true);
    expect(group.scale.toArray()).toEqual([0, 0, 0]);
    expect(group.children).toHaveLength(5);
    expect(group.children.every(child => child.visible && !child.frustumCulled)).toBe(true);
    finish();
    expect(group.visible).toBe(false);
    expect(group.scale.toArray()).toEqual([1, 1, 1]);
    expect(group.children.map(child => child.frustumCulled)).toEqual([true, false, true, true, true]);
    canvas.mockClear();
    const view = { index: 0, zoneX: 1, zoneY: 0, zoneZ: 4, warnRemainingMs: null };
    updateBlueLightVisuals(view, scene, 0, 8);
    expect(scene.getObjectByName("blueLightZone")).toBe(group);
    expect(group.visible).toBe(true);
    expect(group.children.map(child => child.visible)).toEqual([true, false, false, true, false]);
    expect(canvas).not.toHaveBeenCalled();
  } finally {
    updateBlueLightVisuals(null, scene, 0, 8);
    canvas.mockRestore();
  }
});

it("drapes active and preview rings over opposite Night Shift banks", () => {
  const canvas = mockCanvas();
  const scene = new THREE.Scene();
  try {
    const y = bankHeight(23.1, 0);
    updateBlueLightVisuals({
      zoneX: 23.1, zoneY: y, zoneZ: 0, warnRemainingMs: 1000,
      nextX: -23.1, nextY: y, nextZ: 0,
    }, scene, 0, 8, bankHeight);
    const [active, , preview] = scene.getObjectByName("blueLightZone").children;
    for (const ring of [active, preview]) {
      expect(ring.visible).toBe(true);
      const pos = ring.geometry.attributes.position;
      let maxError = 0;
      for (let i = 0; i < pos.count; ++i) {
        const floor = bankHeight(ring.position.x + pos.getX(i), -pos.getY(i));
        maxError = Math.max(maxError, Math.abs(y + pos.getZ(i) - floor));
      }
      expect(maxError).toBeLessThan(.001);
    }
  } finally {
    updateBlueLightVisuals(null, scene, 0, 8);
    canvas.mockRestore();
  }
});

it("reflects the rim toward the camera without moving the rim or resampling terrain", () => {
  const canvas = mockCanvas();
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

it("pulses on local scoring entry and rearms only after a sustained exit", () => {
  const canvas = mockCanvas();
  const scene = new THREE.Scene();
  const view = { index: 0, zoneX: 2, zoneY: 1, zoneZ: 4, warnRemainingMs: null };
  const frame = (t, personalInside, driving = true) => updateBlueLightVisuals(
    { ...view, personalInside }, scene, t, 8, undefined, undefined, driving);
  try {
    frame(0, false);
    frame(16, true);
    frame(50, true);
    frame(60, false);
    frame(120, true);
    expect(playSfx).toHaveBeenCalledExactlyOnceWith("zoneEntry", undefined, { volume: .94 });
    frame(150, false);
    frame(530, true);
    expect(playSfx).toHaveBeenCalledTimes(2);
    view.index++;
    frame(650, true);
    expect(playSfx).toHaveBeenLastCalledWith("zoneMove", undefined, { volume: .75 });
    frame(700, false);
    frame(1130, true, false);
    frame(1146, true);
    updateBlueLightVisuals(null, scene, 1200, 8);
    frame(2200, true);
    expect(playSfx).toHaveBeenCalledTimes(3);
  } finally {
    updateBlueLightVisuals(null, scene, 2300, 8);
    canvas.mockRestore();
  }
});

it("pulses once on relocation, at the new floor height, without smoke", async () => {
  const canvas = mockCanvas();
  const scene = new THREE.Scene();
  try {
    setSessionQualityTier("high");
    const finish = await prepareArenaPulse(scene, false);
    finish();
    const pulse = scene.getObjectByName("arenaPulse");
    const view = { index: 0, zoneX: 2, zoneY: 1, zoneZ: 4, warnRemainingMs: null };
    updateBlueLightVisuals(view, scene, 0, 8);
    expect(pulse.visible).toBe(false);
    const zone = scene.getObjectByName("blueLightZone");
    const flags = () => zone.children.map(child => [child.visible, child.frustumCulled]);
    const before = flags();
    const restore = prepareBlueLightVisuals(scene, 8);
    restore();
    expect(zone.visible).toBe(true);
    expect(flags()).toEqual(before);
    expect(pulse.visible).toBe(false);
    updateBlueLightVisuals({ ...view, warnRemainingMs: 45, nextX: 6, nextZ: 7 }, scene, 55, 8);
    expect(playSfx).not.toHaveBeenCalled();
    view.index = 1;
    view.zoneY = 3;
    updateBlueLightVisuals(view, scene, 100, 8);
    expect(playSfx).toHaveBeenCalledExactlyOnceWith("zoneMove", undefined, { volume: .75 });
    expect(pulse.visible).toBe(true);
    expect(pulse.position.toArray()).toEqual([2, 3.09, 4]);
    expect(pulse.children[0].visible).toBe(false);
    stepArenaPulse(.7);
    updateBlueLightVisuals(view, scene, 800, 8);
    expect(pulse.visible).toBe(false);
    updateBlueLightVisuals(null, scene, 900, 8);
    view.index = 0;
    updateBlueLightVisuals(view, scene, 1000, 8);
    expect(playSfx).toHaveBeenCalledTimes(1);
    expect(pulse.visible).toBe(false);
  } finally {
    updateBlueLightVisuals(null, scene, 1100, 8);
    clearArenaPulse();
    setSessionQualityTier(null);
    canvas.mockRestore();
  }
});

it("preserves HDR linear bloom multipliers on the active ring in normal and Closing Shift states", () => {
  const canvas = mockCanvas();
  const scene = new THREE.Scene();
  try {
    const view = { index: 0, zoneX: 0, zoneY: 0, zoneZ: 0, warnRemainingMs: null, closingShift: false };
    updateBlueLightVisuals(view, scene, 0, 8);
    const group = scene.getObjectByName("blueLightZone");
    const active = /** @type {THREE.Mesh} */ (group.children[0]);
    const mat = /** @type {THREE.MeshBasicMaterial} */ (active.material);

    // Normal Blue Light Special preserves HDR linear cyan (1.25, 2.05, 2.22).
    expect(mat.color.r).toBeCloseTo(1.25, 4);
    expect(mat.color.g).toBeCloseTo(2.05, 4);
    expect(mat.color.b).toBeCloseTo(2.22, 4);

    // Closing Shift uses an HDR linear gold multiplier (> 1.0 on red/green) so bloom stays active.
    updateBlueLightVisuals({ ...view, closingShift: true }, scene, 100, 8);
    expect(mat.color.r).toBeGreaterThan(1.5);
    expect(mat.color.g).toBeGreaterThan(1.2);
    expect(mat.color.r).toBeGreaterThan(mat.color.b);

    // Returning to normal restores HDR cyan cleanly.
    updateBlueLightVisuals({ ...view, closingShift: false }, scene, 200, 8);
    expect(mat.color.r).toBeCloseTo(1.25, 4);
    expect(mat.color.g).toBeCloseTo(2.05, 4);
    expect(mat.color.b).toBeCloseTo(2.22, 4);
  } finally {
    updateBlueLightVisuals(null, scene, 300, 8);
    canvas.mockRestore();
  }
});
