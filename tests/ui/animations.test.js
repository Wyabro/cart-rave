// @vitest-environment happy-dom

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { animateCalls, createdAnims } = vi.hoisted(() => ({
  animateCalls: /** @type {Array<{ target: any, params: any, anim: any }>} */ ([]),
  createdAnims: /** @type {Array<any>} */ ([]),
}));

vi.mock("animejs/adapters/three", () => ({}));
vi.mock("animejs", () => {
  const animate = vi.fn((target, params) => {
    /** @type {(v?: any) => void} */
    let resolvePromise = () => {};
    const promise = new Promise((resolve) => {
      resolvePromise = resolve;
    });

    const anim = {
      target,
      params,
      reverted: false,
      cancelled: false,
      completed: false,
      then(onFulfilled, onRejected) {
        return promise.then(onFulfilled, onRejected);
      },
      revert: vi.fn(() => {
        anim.reverted = true;
        resolvePromise();
      }),
      cancel: vi.fn(() => {
        anim.cancelled = true;
        resolvePromise();
      }),
      complete() {
        anim.completed = true;
        params?.onComplete?.();
        resolvePromise();
      },
    };

    animateCalls.push({ target, params, anim });
    createdAnims.push(anim);
    return anim;
  });

  return {
    animate,
    createTimeline: vi.fn(() => ({})),
    stagger: vi.fn((v) => v),
  };
});

import {
  animateButtonPress,
  animateCartImpactSquash,
  animateColorChipSelect,
  animateMenuCardEnter,
  animateMenuDismiss,
  cancelElementAnimations,
  crossfadeElement,
  resetCartPulseScale,
  scheduleKillFeedExit,
  wireButtonPressFeedback,
} from "../../src/animations.js";

/** @param {boolean} reduced */
function setReducedMotion(reduced) {
  window.matchMedia = vi.fn((query) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("src/animations.js", () => {
  it.each(["x", "z"])("flexes only along %s and restores scale", axis => {
    const mesh = { isObject3D: true, userData: {}, scale: { x: 1, y: 1, z: 1, setScalar: vi.fn() } };
    animateCartImpactSquash(mesh, 1, { axis });
    const { params } = animateCalls[0];
    expect(params[axis][1]).toBeCloseTo(.955);
    expect(params.y[1]).toBeGreaterThan(1);
    expect(params[axis === "x" ? "z" : "x"][1]).toBeGreaterThan(1);
    params.onComplete();
    expect(mesh.scale.setScalar).toHaveBeenCalledWith(1);
    setReducedMotion(true);
    expect(animateCartImpactSquash(mesh, 1, { axis })).toBeNull();
  });

  beforeEach(() => {
    animateCalls.length = 0;
    createdAnims.length = 0;
    document.body.innerHTML = "";
    setReducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps replacement animation tracked after stale untrack microtask fires", async () => {
    const el = document.createElement("button");
    document.body.appendChild(el);

    const first = animateButtonPress(el);
    expect(first).toBeTruthy();

    // Synchronously cancels `first` (resolving its promise -> microtask untrack)
    // and starts `second` in a new bucket on the same element.
    const second = animateButtonPress(el);
    expect(second).toBeTruthy();
    expect(first.revert).toHaveBeenCalledTimes(1);

    // Flush microtasks so `first`'s untrack runs.
    await Promise.resolve();
    await Promise.resolve();

    // `second` must still be tracked and cancellable.
    cancelElementAnimations(el);
    expect(second.revert).toHaveBeenCalledTimes(1);
  });

  it("animates SVG icons inside preset color chips", () => {
    const chip = document.createElement("button");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chip.appendChild(svg);
    document.body.appendChild(chip);

    const anim = animateColorChipSelect(chip);
    expect(anim).toBeTruthy();
    expect(animateCalls).toHaveLength(1);
    expect(animateCalls[0].target).toBe(svg);

    svg.style.transform = "scale(1.1)";
    svg.style.filter = "brightness(1.3)";
    anim.complete();
    expect(svg.style.transform).toBe("");
    expect(svg.style.filter).toBe("");
  });

  it("aborts in-flight dismiss on double-close so reopen is not slammed shut", async () => {
    vi.useFakeTimers();

    const container = document.createElement("div");
    const backdrop = document.createElement("div");
    const panel = document.createElement("div");
    container.appendChild(backdrop);
    container.appendChild(panel);
    document.body.appendChild(container);

    let reopened = false;
    const onComplete1 = vi.fn();
    const onComplete2 = vi.fn();

    const p1 = animateMenuDismiss(panel, {
      container,
      backdrop,
      duration: 140,
      abortIf: () => reopened,
      onComplete: onComplete1,
    });

    expect(createdAnims).toHaveLength(2); // backdrop + panel
    const [backdropAnim, panelAnim] = createdAnims;

    // Double-close while first dismiss is still running.
    const p2 = animateMenuDismiss(panel, {
      container,
      backdrop,
      duration: 140,
      onComplete: onComplete2,
    });

    await Promise.all([p1, p2]);
    expect(panelAnim.revert).toHaveBeenCalledTimes(1);
    expect(backdropAnim.revert).toHaveBeenCalledTimes(1);
    expect(container.style.display).toBe("none");
    expect(onComplete1).not.toHaveBeenCalled();
    expect(onComplete2).toHaveBeenCalledTimes(1);

    // User immediately reopens the overlay.
    reopened = true;
    container.style.display = "flex";

    // Advance past the first dismiss's fallback timeout; panel must remain open.
    vi.advanceTimersByTime(1000);
    expect(container.style.display).toBe("flex");
    expect(onComplete1).not.toHaveBeenCalled();
    expect(onComplete2).toHaveBeenCalledTimes(1);
  });

  it("cancels paused outAnim before fadeIn when crossfadeElement hits hidden-tab timeout", async () => {
    vi.useFakeTimers();

    const el = document.createElement("div");
    document.body.appendChild(el);

    const midway = vi.fn();
    const p = crossfadeElement(el, midway, { fadeOutMs: 140, fadeInMs: 180 });

    expect(createdAnims).toHaveLength(1);
    const outAnim = createdAnims[0];

    // Tab is hidden: outAnim never resolves, fallback timer fires.
    vi.advanceTimersByTime(740);
    await p;

    expect(outAnim.revert).toHaveBeenCalledTimes(1);
    expect(midway).toHaveBeenCalledTimes(1);
    expect(createdAnims).toHaveLength(2); // fadeIn started cleanly after outAnim cancelled
  });

  it("does not revert sibling targets when one element in a multi-target stagger is cancelled", () => {
    const a = document.createElement("div");
    const b = document.createElement("div");
    document.body.appendChild(a);
    document.body.appendChild(b);

    const sharedAnim = animateMenuCardEnter([a, b]);
    expect(sharedAnim).toBeTruthy();

    // Cancelling only `a` must not revert `sharedAnim` while `b` is still tracked.
    cancelElementAnimations(a);
    expect(sharedAnim.revert).not.toHaveBeenCalled();

    // Cancelling the last remaining target `b` now reverts `sharedAnim`.
    cancelElementAnimations(b);
    expect(sharedAnim.revert).toHaveBeenCalledTimes(1);
  });

  it("respects prefers-reduced-motion and releases on lostpointercapture in wireButtonPressFeedback", () => {
    setReducedMotion(true);

    const btn = document.createElement("button");
    btn.setPointerCapture = vi.fn();
    btn.hasPointerCapture = vi.fn(() => true);
    btn.releasePointerCapture = vi.fn();
    document.body.appendChild(btn);

    wireButtonPressFeedback(btn, { scale: 0.92 });

    btn.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 7, pointerType: "mouse", button: 0 }));
    // Under reduced motion (without force: true), no anime tween runs — instant scale is applied.
    expect(animateCalls).toHaveLength(0);
    expect(btn.style.transform).toBe("scale(0.92)");

    // Different pointerId release is ignored while pointer 7 holds capture.
    btn.dispatchEvent(new PointerEvent("pointerup", { pointerId: 99, pointerType: "mouse" }));
    expect(btn.style.transform).toBe("scale(0.92)");

    // lostpointercapture releases the stuck press state.
    btn.dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: 7, pointerType: "mouse" }));
    expect(btn.style.transform).toBe("scale(1)");
  });

  it("clears pending kill-feed exit timer when the row is cancelled or removed", () => {
    vi.useFakeTimers();

    const row = document.createElement("div");
    document.body.appendChild(row);

    scheduleKillFeedExit(row, 4000);
    cancelElementAnimations(row);

    vi.advanceTimersByTime(5000);
    // No exit animation should fire after cancel cleared the timer.
    expect(animateCalls).toHaveLength(0);
  });

  it("guards non-finite intensity and baseScale in cart scale helpers", () => {
    const mesh = /** @type {any} */ ({
      isObject3D: true,
      userData: { baseScale: NaN },
      scale: {
        x: 1,
        y: 1,
        z: 1,
        setScalar: vi.fn(function (v) {
          this.x = v;
          this.y = v;
          this.z = v;
        }),
      },
    });

    resetCartPulseScale(mesh);
    expect(mesh.scale.setScalar).not.toHaveBeenCalled();

    const anim = animateCartImpactSquash(mesh, Number.NaN);
    expect(anim).toBeTruthy();
    const { x, y, z } = animateCalls[0].params;
    for (const keyframe of [...x, ...y, ...z]) {
      expect(Number.isFinite(keyframe)).toBe(true);
    }
  });
});
