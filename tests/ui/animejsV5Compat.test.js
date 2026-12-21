// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { animate, createTimeline, stagger } from "animejs";
import "animejs/adapters/three";
import {
  animateCartBoostPulse,
  animateCartImpactSquash,
  resetCartPulseScale,
} from "../../src/animations.js";

describe("animejs v5 runtime compatibility (unmocked)", () => {
  it("supports all easing presets used by src/animations.js", () => {
    const eases = [
      "outExpo",
      "outBack(1.35)",
      "inOutQuad",
      "inOutSine",
      "outQuad",
      "outBack(1.25)",
      "outBack(1.7)",
      "outBack(1.6)",
      "outBack(1.3)",
    ];
    for (const ease of eases) {
      const target = { v: 0 };
      const anim = animate(target, { v: [0, 1], duration: 50, ease, autoplay: false });
      expect(typeof anim.cancel).toBe("function");
      anim.seek(25);
      expect(Number.isFinite(target.v)).toBe(true);
      anim.cancel();
    }
  });

  it("supports createTimeline and stagger without mocks", () => {
    const items = [{ x: 0 }, { x: 0 }];
    const tl = createTimeline({ autoplay: false });
    tl.add(items, { x: 10, duration: 100, delay: stagger(20) });
    tl.seek(120);
    expect(items[0].x).toBe(10);
    expect(items[1].x).toBe(10);
    tl.cancel();
  });

  it("cancel() stops an animation without firing onComplete", () => {
    let completed = false;
    const target = { x: 0 };
    const anim = animate(target, {
      x: [0, 100],
      duration: 200,
      autoplay: false,
      onComplete: () => {
        completed = true;
      },
    });
    anim.seek(50);
    anim.cancel();
    expect(completed).toBe(false);
  });

  it.each([0.3, 1])("compresses, stretches and settles a boost at %f charge", chargeMul => {
    const mesh = new THREE.Object3D();
    mesh.scale.setScalar(2);
    const pulse = animateCartBoostPulse(mesh, { chargeMul, force: true, duration: 1000 });
    pulse.pause();
    pulse.seek(140);
    expect(mesh.scale.y).toBeLessThan(2);
    expect(mesh.scale.z).toBeLessThan(2);
    pulse.seek(380);
    expect(mesh.scale.z).toBeGreaterThan(chargeMul === 1 ? 2.28 : 2.17);
    expect(mesh.scale.x).toBeLessThan(2);
    pulse.seek(720);
    expect(mesh.scale.y).toBeLessThan(2);
    pulse.seek(1000);
    expect(mesh.scale.toArray()).toEqual([2, 2, 2]);
  });

  it("animates THREE.Object3D via animejs/adapters/three and cart pulse helpers", () => {
    const mesh = new THREE.Object3D();
    mesh.scale.setScalar(1);

    const adapterAnim = animate(mesh, { scaleX: 1.5, duration: 100, autoplay: false });
    adapterAnim.seek(100);
    expect(mesh.scale.x).toBeCloseTo(1.5, 4);
    adapterAnim.cancel();

    mesh.scale.setScalar(1);
    const pulse = animateCartBoostPulse(mesh, { force: true, duration: 100 });
    expect(pulse).not.toBeNull();
    resetCartPulseScale(mesh);
    expect(mesh.scale.x).toBe(1);
    expect(mesh.scale.y).toBe(1);
    expect(mesh.scale.z).toBe(1);

    const squash = animateCartImpactSquash(mesh, 0.8, { force: true, duration: 100 });
    expect(squash).not.toBeNull();
    resetCartPulseScale(mesh);
    expect(mesh.scale.x).toBe(1);
  });
});
