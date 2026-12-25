// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { LockerCamera, LOCKER_SHOTS } from "../../src/ui/lockerCamera.js";
import { wireLockerCamera } from "../../src/ui/lockerCameraControls.js";

const run = (view, seconds) => { for (let t = 0; t < seconds; t += 1 / 60) view.update(1 / 60); };
const make = (reduced = false) => new LockerCamera(() => reduced);

describe("LockerCamera", () => {
  it("eases to a tab's shot by the shortest turn", () => {
    const view = make();
    view.move({ yaw: 9 });
    run(view, 2);
    const from = view.now.yaw;
    view.show("grips");
    expect(Math.abs(view.goal.yaw - from)).toBeLessThanOrEqual(Math.PI + 1e-6);
    view.update(1 / 60);
    expect(Math.abs(view.now.yaw - from)).toBeLessThan(0.1);
    run(view, 3);
    expect(view.now.zoom).toBeCloseTo(LOCKER_SHOTS.grips.zoom, 3);
    expect(Math.cos(view.now.yaw - LOCKER_SHOTS.grips.yaw)).toBeCloseTo(1, 4);
  });

  it("keeps the view the player set", () => {
    const view = make();
    view.move({ yaw: 1, pitch: 0.2 });
    run(view, 2);
    const { yaw, pitch } = view.now;
    run(view, 10);
    expect(view.now.yaw).toBeCloseTo(yaw, 3);
    expect(view.now.pitch).toBeCloseTo(pitch, 3);
  });

  it("keeps turning through a zoom, and holds still on a single part", () => {
    const view = make();
    view.move({ zoom: 1.25 });
    const start = view.goal.yaw;
    run(view, 1);
    expect(view.goal.yaw).toBeGreaterThan(start + 0.1);
    view.show("wheels");
    const goal = view.goal.yaw;
    run(view, 1);
    expect(view.goal.yaw).toBe(goal);
  });

  it("stays above the floor, outside the cart and off the poles", () => {
    const view = make();
    const camera = new THREE.PerspectiveCamera(42, 1.2, 0.1, 50);
    for (const pitch of [-9, 9]) {
      view.move({ pitch, zoom: 100 });
      run(view, 3);
      view.place(camera);
      expect(camera.position.y).toBeGreaterThan(0.3);
      expect(Math.hypot(camera.position.x, camera.position.y - 1.05, camera.position.z)).toBeGreaterThan(2.5);
    }
    view.move({ zoom: 0.001 });
    expect(view.goal.zoom).toBeGreaterThan(0.8);
  });

  it("ignores a frame that runs backwards", () => {
    const view = make();
    view.show("wheels");
    const before = { ...view.now };
    view.update(-2);
    expect(view.now).toEqual(before);
  });

  it("does not animate or idle with reduced motion", () => {
    const view = make(true);
    view.show("basket");
    view.update(1 / 60);
    expect(view.now).toEqual(view.goal);
    const { yaw } = view.now;
    run(view, 2);
    expect(view.now.yaw).toBe(yaw);
  });
});

describe("Customize camera controls", () => {
  let root, holder, view, reset;
  const press = (el, type, init = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, ...init }));
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `<div id="r"><div id="h"></div><button data-yaw="1"></button>
      <button data-zoom="1"></button><button data-view-reset></button></div>`;
    root = document.getElementById("r");
    holder = document.getElementById("h");
    holder.setPointerCapture = () => {};
    view = make();
    reset = vi.fn();
    wireLockerCamera({ root, holder, view: () => view, reset });
  });
  afterEach(() => vi.useRealTimers());

  it("steps on a tap and keeps going on a hold", () => {
    const button = root.querySelector("[data-yaw]");
    const start = view.goal.yaw;
    press(button, "pointerdown");
    press(button, "pointerup");
    button.dispatchEvent(new MouseEvent("click", { detail: 1 }));
    expect(view.goal.yaw - start).toBeCloseTo(Math.PI / 4);

    press(button, "pointerdown");
    vi.advanceTimersByTime(300);
    run(view, 1);
    const held = view.goal.yaw;
    expect(held - start).toBeGreaterThan(2);
    press(button, "pointerup");
    button.dispatchEvent(new MouseEvent("click", { detail: 1 }));
    run(view, 1);
    expect(view.goal.yaw).toBeCloseTo(held);
  });

  it("drags both ways, pinches, scrolls and resets", () => {
    const { yaw, pitch, zoom } = view.goal;
    press(holder, "pointerdown", { clientX: 0, clientY: 0 });
    press(holder, "pointermove", { clientX: 50, clientY: 40 });
    expect(view.goal.yaw).toBeGreaterThan(yaw);
    expect(view.goal.pitch).toBeGreaterThan(pitch);
    const turned = view.goal.yaw;
    press(holder, "pointerdown", { pointerId: 2, clientX: 150, clientY: 40 });
    press(holder, "pointermove", { pointerId: 2, clientX: 200, clientY: 40 });
    expect(view.goal.zoom).toBeCloseTo(zoom * 1.5);
    expect(view.goal.yaw).toBe(turned);

    holder.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, cancelable: true }));
    expect(view.goal.zoom).toBeLessThan(zoom * 1.5);
    root.querySelector("[data-view-reset]").click();
    holder.dispatchEvent(new MouseEvent("dblclick"));
    expect(reset).toHaveBeenCalledTimes(2);
  });

  it("follows the controller stick, triggers and stick press", () => {
    const { yaw, pitch, zoom } = view.goal;
    const send = detail => root.dispatchEvent(new CustomEvent("locker-camera", {
      detail: { yaw: 0, pitch: 0, zoom: 0, reset: false, dt: 0.05, ...detail },
    }));
    send({ yaw: 1, pitch: 1, zoom: 1 });
    expect(view.goal.yaw).toBeGreaterThan(yaw);
    expect(view.goal.pitch).toBeGreaterThan(pitch);
    expect(view.goal.zoom).toBeGreaterThan(zoom);
    send({ reset: true });
    expect(reset).toHaveBeenCalledOnce();
  });
});
