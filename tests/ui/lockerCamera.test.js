// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { LockerCamera, LOCKER_SHOTS } from "../../src/ui/lockerCamera.js";
import { wireLockerCamera } from "../../src/ui/lockerCameraControls.js";
import { CartPreview } from "../../src/ui/cartPreview.js";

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

  it("ignores a frame that runs backwards or has non-finite dt", () => {
    const view = make();
    view.show("wheels");
    const before = { ...view.now };
    for (const badDt of [-2, 0, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      view.update(badDt);
      expect(view.now).toEqual(before);
      expect(Object.values(view.now).every(Number.isFinite)).toBe(true);
    }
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
  let root, holder, view, reset, controls;
  const press = (el, type, init = {}) => {
    const ev = new PointerEvent(type, { bubbles: true, pointerId: 1, ...init });
    if (typeof init.timeStamp === "number") {
      Object.defineProperty(ev, "timeStamp", { value: init.timeStamp });
    }
    return el.dispatchEvent(ev);
  };
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `<div id="r"><div id="h"></div><button data-yaw="1"></button>
      <button data-zoom="1"></button><button data-view-reset></button></div>`;
    root = document.getElementById("r");
    holder = document.getElementById("h");
    holder.setPointerCapture = () => {};
    view = make();
    reset = vi.fn();
    controls = wireLockerCamera({ root, holder, view: () => view, reset });
  });
  afterEach(() => {
    controls?.dispose();
    vi.useRealTimers();
  });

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

  it("uses dt-based exponential smoothing for flick velocity across different pointer rates", () => {
    const releaseA = vi.spyOn(view, "release");
    // 60 Hz: one 16 ms step of +40 px
    press(holder, "pointerdown", { clientX: 0, clientY: 0, timeStamp: 100 });
    press(holder, "pointermove", { clientX: 40, clientY: 0, timeStamp: 116 });
    press(holder, "pointerup", { clientX: 40, clientY: 0, timeStamp: 120 });
    const flick60 = releaseA.mock.calls[0][0];

    releaseA.mockClear();
    // 120 Hz: two 8 ms steps of +20 px each (same velocity over same 16 ms window)
    press(holder, "pointerdown", { clientX: 0, clientY: 0, timeStamp: 200 });
    press(holder, "pointermove", { clientX: 20, clientY: 0, timeStamp: 208 });
    press(holder, "pointermove", { clientX: 40, clientY: 0, timeStamp: 216 });
    press(holder, "pointerup", { clientX: 40, clientY: 0, timeStamp: 220 });
    const flick120 = releaseA.mock.calls[0][0];

    expect(flick60).toBeGreaterThan(0);
    expect(flick120).toBeCloseTo(flick60, 5);
  });

  it("survives setPointerCapture failures and zero-spread pinches", () => {
    holder.setPointerCapture = () => {
      throw new DOMException("Pointer not active", "NotFoundError");
    };
    const startYaw = view.goal.yaw;
    expect(() => {
      press(holder, "pointerdown", { pointerId: 1, clientX: 100, clientY: 100 });
      press(holder, "pointermove", { pointerId: 1, clientX: 120, clientY: 100 });
    }).not.toThrow();
    expect(view.goal.yaw).toBeGreaterThan(startYaw);

    // Zero-spread pinch: moving finger 2 directly onto finger 1 (after === 0) must not alter zoom or produce NaN.
    const zoomBefore = view.goal.zoom;
    press(holder, "pointerdown", { pointerId: 2, clientX: 220, clientY: 100 });
    press(holder, "pointermove", { pointerId: 2, clientX: 120, clientY: 100 });
    expect(view.goal.zoom).toBe(zoomBefore);
    expect(Number.isFinite(view.goal.zoom)).toBe(true);
    // Expanding from zero-spread (before === 0) must also guard without Infinity/NaN.
    press(holder, "pointermove", { pointerId: 2, clientX: 200, clientY: 100 });
    expect(view.goal.zoom).toBe(zoomBefore);
    expect(Number.isFinite(view.goal.zoom)).toBe(true);
  });

  it("cancels pending/active button holds on window blur and resets held state on pointerleave", () => {
    const button = root.querySelector("[data-yaw]");
    const holdSpy = vi.spyOn(view, "hold");

    // Blur before HOLD_MS cancels timer so hold never starts.
    press(button, "pointerdown");
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(400);
    expect(holdSpy).not.toHaveBeenCalled();

    // Active hold cancelled by blur calls view.hold() once to stop spinning.
    press(button, "pointerdown");
    vi.advanceTimersByTime(300);
    expect(holdSpy).toHaveBeenCalledWith({ yaw: 1, zoom: 0 });
    holdSpy.mockClear();
    window.dispatchEvent(new Event("blur"));
    expect(holdSpy).toHaveBeenCalledWith();
    // A second blur does not fire redundant stop calls because held was reset to false.
    holdSpy.mockClear();
    window.dispatchEvent(new Event("blur"));
    expect(holdSpy).not.toHaveBeenCalled();

    // Pointerleave after hold resets held so a subsequent click steps normally.
    const startYaw = view.goal.yaw;
    press(button, "pointerdown");
    vi.advanceTimersByTime(300);
    press(button, "pointerleave");
    button.dispatchEvent(new MouseEvent("click", { detail: 1 }));
    expect(view.goal.yaw - startYaw).toBeCloseTo(Math.PI / 4);
  });
});

describe("CartPreview lifecycle and dt clamping", () => {
  it("clamps negative and oversized _tick dt to [0, 0.05] and clears view & _samples on dispose", () => {
    const rafSpy = vi.spyOn(globalThis, "requestAnimationFrame").mockReturnValue(1);
    const cafSpy = vi.spyOn(globalThis, "cancelAnimationFrame").mockImplementation(() => {});
    try {
      const preview = new CartPreview();
      const view = make();
      const updateSpy = vi.spyOn(view, "update");
      const placeSpy = vi.spyOn(view, "place").mockImplementation(() => {});
      preview.view = view;
      preview._stageGroup = new THREE.Group();
      preview.camera = new THREE.PerspectiveCamera(42, 1.2, 0.1, 50);
      preview._samples = { hex: 0xff2bd6, tiles: [] };
      preview._lastFrameTime = 1000;

      // Backward timestamp clamps dt to 0.
      preview._tick(900);
      expect(updateSpy).toHaveBeenLastCalledWith(0);

      // Large jump clamps dt to 0.05.
      preview._tick(5000);
      expect(updateSpy).toHaveBeenLastCalledWith(0.05);

      preview.dispose();
      expect(preview.view).toBeNull();
      expect(preview._samples).toBeNull();
      expect(placeSpy).toHaveBeenCalled();
    } finally {
      rafSpy.mockRestore();
      cafSpy.mockRestore();
    }
  });
});
