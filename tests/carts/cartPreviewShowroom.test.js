import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CartPreview } from "../../src/ui/cartPreview.js";

describe("CartPreview showroom feint", () => {
  it("compiles the first cart once without drawing over a suspended preview", async () => {
    const preview = new CartPreview();
    const renderer = { compileAsync: vi.fn().mockResolvedValue(null), render: vi.fn() };
    preview.renderer = renderer;
    preview._ownsRenderer = true;
    preview._drawPreview(renderer);
    expect(renderer.render).toHaveBeenCalledOnce();
    preview._gltfReady = true;
    preview._drawPreview(renderer);
    preview._drawPreview(renderer);
    await Promise.resolve();
    expect(renderer.render).toHaveBeenCalledOnce();
    preview._drawPreview(renderer);
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(renderer.compileAsync).toHaveBeenCalledOnce();
  });

  it("recovers to ready when compileAsync rejects instead of blanking the preview", async () => {
    const preview = new CartPreview();
    const renderer = { compileAsync: vi.fn().mockRejectedValue(new Error("link failed")), render: vi.fn() };
    preview.renderer = renderer;
    preview._ownsRenderer = true;
    preview._gltfReady = true;
    preview._drawPreview(renderer);
    expect(renderer.render).not.toHaveBeenCalled();
    await Promise.resolve();
    preview._drawPreview(renderer);
    expect(renderer.render).toHaveBeenCalledOnce();
  });

  it("keeps each tire and its shadow on the platform while the basket leans", () => {
    const preview = new CartPreview();
    preview.container = { id: "cr-menu-cart-holder" };
    preview._createScene(460, 378);
    const cart = new THREE.Group();
    const model = new THREE.Group();
    model.scale.setScalar(0.5);
    model.rotation.y = Math.PI;
    cart.add(model);
    const casters = Array.from({ length: 4 }, (_, i) => {
      const swivelPivot = new THREE.Group();
      swivelPivot.position.set(i % 2 ? 1 : -1, -1 + i * 0.002, i < 2 ? 1 : -1);
      const rollPivot = new THREE.Mesh(new THREE.SphereGeometry(0.5));
      rollPivot.position.z = 0.2;
      swivelPivot.add(rollPivot);
      model.add(swivelPivot);
      return { swivelPivot, rollPivot };
    });
    cart.userData.cartVisual = { casters };
    cart.position.y = 0.75;
    preview.cartGroup = cart;
    preview._captureShowroomRestPosition(cart);
    preview.setPointerParallax(1, -1);
    preview._advancePointerParallax(1);
    for (const ms of [0, 1950, 5190, 5750, 11350, 13800, 17950]) {
      preview.applyShowroomFeint(ms);
      preview._updateTireShadows();
      expect(cart.rotation.x).not.toBe(0);
      casters.forEach(({ rollPivot }, i) => {
        const hub = rollPivot.getWorldPosition(new THREE.Vector3());
        const shadow = preview._tireShadows[i];
        expect(new THREE.Box3().setFromObject(rollPivot, true).min.y).toBeCloseTo(0.002, 6);
        expect(shadow.visible).toBe(true);
        expect(shadow.position.toArray()).toEqual([hub.x, 0.01, hub.z]);
      });
    }
  });

  it("keeps pointer control through mirrored glances, two nods and a weight shift", () => {
    const preview = new CartPreview();
    preview.cartGroup = new THREE.Group();
    preview.cartGroup.position.set(1, 2, 3);
    preview._captureShowroomRestPosition(preview.cartGroup);
    preview.setHeroPose();
    preview.setPointerParallax(1, -1);
    preview._advancePointerParallax(1);
    const rest = preview.cartGroup.rotation.clone();
    const sample = (ms) => {
      expect(preview.applyShowroomFeint(ms)).toBe(false);
      expect(preview.cartGroup.position.toArray()).toEqual([1, 2, 3]);
      return preview.cartGroup.rotation.clone();
    };
    const glance = sample(1950);
    expect(glance.y).toBeGreaterThan(rest.y);
    expect(preview._showroomCameraPush).toBeGreaterThan(0);
    expect(sample(3200)).toEqual(rest);
    const first = sample(5190);
    expect(first.y).toBe(rest.y);
    expect(sample(5520)).toEqual(rest);
    const second = sample(5750);
    expect(second.x).toBeGreaterThan(rest.x);
    expect(second.x).toBeLessThan(first.x);
    expect(sample(13800).y).toBeLessThan(rest.y);
    expect(sample(14700).y).toBeGreaterThan(rest.y);
    expect(sample(16000)).toEqual(rest);
    expect(sample(17950).y - rest.y).toBeCloseTo(rest.y - glance.y);
    preview.resetShowroomFeint();
    expect(preview.cartGroup.rotation.equals(rest)).toBe(true);
    expect(preview._showroomCameraPush).toBe(0);
  });

  it("returns exactly to the named hero pose at the end of its deterministic cycle", () => {
    const preview = new CartPreview();
    preview.cartGroup = new THREE.Group();
    preview._captureShowroomRestPosition(preview.cartGroup);
    preview.setHeroPose();

    expect(preview.applyShowroomFeint(10400)).toBe(true);
    expect(preview.cartGroup.position.length()).toBe(0);
    expect(preview.applyShowroomFeint(10950)).toBe(true);
    expect(preview.cartGroup.position.length()).toBe(0);
    expect(preview.applyShowroomFeint(12250)).toBe(false);
    expect(preview.cartGroup.position.length()).toBe(0);
    expect(preview.cartGroup.rotation.x).toBe(0);
    expect(preview.cartGroup.rotation.z).toBe(0);
    expect(preview.cartGroup.rotation.y).toBeCloseTo(Math.PI + 0.37);

    // * 16s later the same fake ram begins again from the same rest pose.
    expect(preview.applyShowroomFeint(26400)).toBe(true);
    expect(preview.cartGroup.position.length()).toBe(0);
  });

  it("blends cursor yaw and lean into the fake ram without competing pose writes", () => {
    const preview = new CartPreview();
    preview.cartGroup = new THREE.Group();
    preview._captureShowroomRestPosition(preview.cartGroup);
    preview.setHeroPose();
    preview.setPointerParallax(1, -1);
    preview._advancePointerParallax(1);

    const pointerYaw = preview.cartGroup.rotation.y;
    const pointerLean = preview.cartGroup.rotation.x;
    expect(pointerYaw).toBeGreaterThan(Math.PI + 0.37);
    expect(pointerLean).toBeLessThan(0);

    // * At preparation start, feint weight is zero: the live cursor pose stays exact.
    preview.applyShowroomFeint(10400);
    expect(preview.cartGroup.rotation.y).toBeCloseTo(pointerYaw);
    expect(preview.cartGroup.rotation.x).toBeCloseTo(pointerLean);

    // * At ram start the feint owns the pose completely, then recovery restores cursor life.
    preview.applyShowroomFeint(10950);
    expect(preview.cartGroup.rotation.x).toBeCloseTo(0.055);
    preview.applyShowroomFeint(12250);
    expect(preview.cartGroup.rotation.y).toBeCloseTo(pointerYaw);
    expect(preview.cartGroup.rotation.x).toBeCloseTo(pointerLean);
  });

  it("clamps menu targets and returns exactly to the hero pose", () => {
    const preview = new CartPreview();
    preview.cartGroup = new THREE.Group();
    preview._captureShowroomRestPosition(preview.cartGroup);
    preview.setHeroPose();
    preview.setPointerParallax(99, -99);
    preview._advancePointerParallax(1);

    expect(preview.cartGroup.rotation.y - (Math.PI + 0.37)).toBeCloseTo(THREE.MathUtils.degToRad(5));
    expect(preview.cartGroup.rotation.x).toBeCloseTo(-THREE.MathUtils.degToRad(2));

    preview.resetPointerParallax();
    preview._advancePointerParallax(2);
    expect(preview.cartGroup.rotation.y).toBeCloseTo(Math.PI + 0.37);
    expect(preview.cartGroup.rotation.x).toBe(0);
  });

  it("reapplies the live cursor pose after a preview cart replacement", () => {
    const preview = new CartPreview();
    preview.cartGroup = new THREE.Group();
    preview._captureShowroomRestPosition(preview.cartGroup);
    preview.setHeroPose();
    preview.setPointerParallax(-1, 1);
    preview._advancePointerParallax(1);

    preview.cartGroup = new THREE.Group();
    preview._captureShowroomRestPosition(preview.cartGroup);
    preview._applySpinRotation();

    expect(preview.cartGroup.rotation.y).toBeCloseTo(Math.PI + 0.37 - THREE.MathUtils.degToRad(5));
    expect(preview.cartGroup.rotation.x).toBeCloseTo(THREE.MathUtils.degToRad(2));
  });
});
