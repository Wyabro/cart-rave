// @vitest-environment happy-dom

import { describe, it, expect, vi, beforeEach } from "vitest";

const { nippleHandlers, nippleMock } = vi.hoisted(() => {
  const handlers = new Map();
  return {
    nippleHandlers: handlers,
    nippleMock: {
      create: vi.fn(() => ({
        on(event, fn) {
          handlers.set(event, fn);
        },
        destroy: vi.fn(),
        reposition: vi.fn(),
      })),
    },
  };
});

vi.mock("nipplejs", () => ({ default: nippleMock }));
vi.mock("../../src/input.js", () => ({ setInputMode: vi.fn() }));
vi.mock("../../src/animations.js", () => ({
  animateTouchControlPress: vi.fn(),
  animateTouchControlRelease: vi.fn(),
  animateBoostActivateFlash: vi.fn(),
}));

import {
  computeRubberBandOffset,
  setupTouchControls,
  updateBoostRing,
  flashBoostActivate,
  flashBoostCancel,
  setTouchControlsVisible,
  resetTouchControls,
  getTouchAxis,
} from "../../src/touchControls.js";

describe("TOUCH-SLAB-1: mobile Fight Night slab controls", () => {
  beforeEach(() => {
    resetTouchControls();
  });

  it("computeRubberBandOffset stays zero below rim threshold and clamps to 6px", () => {
    expect(computeRubberBandOffset({ x: 1, y: 0 }, 0.5)).toEqual({ x: 0, y: 0 });
    expect(computeRubberBandOffset({ x: 1, y: 0 }, 0.85)).toEqual({ x: 0, y: 0 });
    expect(computeRubberBandOffset(null, 2)).toEqual({ x: 0, y: 0 });
    expect(computeRubberBandOffset({ x: 1, y: 0 }, Number.NaN)).toEqual({ x: 0, y: 0 });

    const up = computeRubberBandOffset({ x: 0, y: 1 }, 2.5);
    expect(up.x).toBeCloseTo(0, 5);
    expect(up.y).toBeCloseTo(-6, 5);

    const diag = computeRubberBandOffset({ x: 1, y: 1 }, 5);
    expect(Math.hypot(diag.x, diag.y)).toBeCloseTo(6, 5);
    expect(diag.x).toBeGreaterThan(0);
    expect(diag.y).toBeLessThan(0);
  });

  it("injects Fight Night slab CSS with zero backdrop-filter blur and reduced-motion guards", () => {
    setupTouchControls({});
    const styleEl = document.getElementById("game-touch-styles");
    expect(styleEl).not.toBeNull();
    const css = styleEl?.textContent || "";

    expect(css).not.toMatch(/backdrop-filter:\s*blur/i);
    expect(css).toContain("backdrop-filter: none");
    expect(css).toContain("--slab-shadow");
    expect(css).toContain("gtcBoostReleasePop");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });

  it("updates boost ring state and resets rubber-band offset on joystick end / reset", () => {
    setupTouchControls({});
    const zone = document.querySelector("#game-touch-controls .gtc-nipple-zone");
    const boostBtn = document.querySelector("#game-touch-controls .gtc-btn--boost");
    expect(zone).not.toBeNull();
    expect(boostBtn).not.toBeNull();

    updateBoostRing(74.6, "charging");
    expect(boostBtn?.getAttribute("data-boost-state")).toBe("charging");
    expect(/** @type {HTMLElement} */ (boostBtn).style.getPropertyValue("--gtc-boost-pct")).toBe("75");

    const onStart = nippleHandlers.get("start");
    const onMove = nippleHandlers.get("move");
    const onEnd = nippleHandlers.get("end");
    expect(typeof onMove).toBe("function");

    onStart?.();
    onMove?.({ data: { vector: { x: 1, y: 0 }, force: 2.0 } });
    expect(getTouchAxis()).toEqual({ forward: 0, turn: -1 });
    expect(/** @type {HTMLElement} */ (zone).style.getPropertyValue("--gtc-rb-x")).toBe("6.00px");
    expect(/** @type {HTMLElement} */ (zone).style.getPropertyValue("--gtc-rb-y")).toBe("0.00px");

    onEnd?.();
    expect(/** @type {HTMLElement} */ (zone).style.getPropertyValue("--gtc-rb-x")).toBe("0.00px");
    expect(/** @type {HTMLElement} */ (zone).style.getPropertyValue("--gtc-rb-y")).toBe("0.00px");

    onStart?.();
    onMove?.({ data: { vector: { x: 0, y: 1 }, force: 2.0 } });
    resetTouchControls();
    expect(/** @type {HTMLElement} */ (zone).style.getPropertyValue("--gtc-rb-y")).toBe("0.00px");
    expect(boostBtn?.classList.contains("is-release-pop")).toBe(false);
  });

  it("shows the powered release and ram window on touch and clears both on reset", () => {
    setupTouchControls({});
    const button = document.querySelector("#game-touch-controls .gtc-btn--boost");
    updateBoostRing(78, "charging", true);
    expect(button.textContent).toBe("POWER");
    expect(button.classList.contains("is-powered")).toBe(true);
    updateBoostRing(92, "active", true);
    expect(button.textContent).toBe("RAM");
    updateBoostRing(62, "active", false);
    expect(button.textContent).toBe("BOOST");
    expect(button.classList.contains("is-powered")).toBe(false);
    updateBoostRing(78, "charging", true);
    resetTouchControls();
    expect(button.textContent).toBe("BOOST");
    expect(button.hasAttribute("data-boost-state")).toBe(false);
    expect(button.classList.contains("is-powered")).toBe(false);
  });

  it("pops only when a boost fires and shakes when a press is too short", () => {
    setupTouchControls({});
    const button = /** @type {HTMLElement} */ (document.querySelector("#game-touch-controls .gtc-btn--boost"));
    button.setPointerCapture = button.releasePointerCapture = () => {};
    setTouchControlsVisible(true);
    updateBoostRing(5, "charging");
    button.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1 }));
    button.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    expect(button.classList.contains("is-release-pop")).toBe(false);
    flashBoostCancel();
    expect(button.classList.contains("is-cancelled")).toBe(true);
    flashBoostActivate();
    expect(button.classList.contains("is-cancelled")).toBe(false);
    expect(button.classList.contains("is-release-pop")).toBe(true);
  });

  it("forces a layout reflow between remove and add on rapid repeated boost cancel", () => {
    vi.useFakeTimers();
    try {
      setupTouchControls({});
      const button = /** @type {HTMLElement} */ (document.querySelector("#game-touch-controls .gtc-btn--boost"));
      setTouchControlsVisible(true);

      const statesAtReflow = [];
      const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
      Object.defineProperty(button, "offsetWidth", {
        configurable: true,
        get() {
          statesAtReflow.push(button.classList.contains("is-cancelled"));
          return desc?.get ? desc.get.call(this) : 0;
        },
      });

      flashBoostCancel();
      expect(button.classList.contains("is-cancelled")).toBe(true);

      vi.advanceTimersByTime(60);
      flashBoostCancel();
      expect(statesAtReflow).toEqual([false, false]);
      expect(button.classList.contains("is-cancelled")).toBe(true);

      vi.advanceTimersByTime(180);
      expect(button.classList.contains("is-cancelled")).toBe(true);
      vi.advanceTimersByTime(50);
      expect(button.classList.contains("is-cancelled")).toBe(false);

      delete /** @type {any} */ (button).offsetWidth;
    } finally {
      vi.useRealTimers();
    }
  });
});
