import { gsap } from "gsap";
import { animate, createTimeline, stagger } from "animejs";
import "animejs/adapters/three";

import { isTouchDevice } from "./utils.js";

const reveals = new WeakMap();

export { createTimeline, stagger };

/**
 * MENU-TACTILE-1: Pure desktop Magnetic Button offset (clamped to ±maxPx).
 * @param {number} clientX
 * @param {number} clientY
 * @param {{ left: number, top: number, width: number, height: number } | null | undefined} rect
 * @param {number} [maxPx=3]
 * @returns {{ x: number, y: number }}
 */
export function computeMagneticPull(clientX, clientY, rect, maxPx = 3) {
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return { x: 0, y: 0 };
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return { x: 0, y: 0 };
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
  return {
    x: Math.max(-maxPx, Math.min(maxPx, nx * maxPx)),
    y: Math.max(-maxPx, Math.min(maxPx, ny * maxPx)),
  };
}

/**
 * MENU-TACTILE-1: Pure desktop 3D Tilt angles for arena cards (clamped to ±maxDeg).
 * @param {number} clientX
 * @param {number} clientY
 * @param {{ left: number, top: number, width: number, height: number } | null | undefined} rect
 * @param {number} [maxDeg=4]
 * @returns {{ rx: number, ry: number }}
 */
export function computeCardTilt(clientX, clientY, rect, maxDeg = 4) {
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return { rx: 0, ry: 0 };
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return { rx: 0, ry: 0 };
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
  return {
    rx: Math.max(-maxDeg, Math.min(maxDeg, -ny * maxDeg)),
    ry: Math.max(-maxDeg, Math.min(maxDeg, nx * maxDeg)),
  };
}

/**
 * MENU-TACTILE-1: Pure horizontal swipe classifier for mobile How-To-Play slides.
 * Returns +1 (swipe left -> next), -1 (swipe right -> prev), or 0 (ignored).
 * @param {number} startX
 * @param {number} startY
 * @param {number} endX
 * @param {number} endY
 * @param {number} [minDx=40]
 * @returns {-1 | 0 | 1}
 */
export function classifySwipeDirection(startX, startY, endX, endY, minDx = 40) {
  const dx = endX - startX;
  const dy = endY - startY;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
  if (Math.abs(dx) < minDx || Math.abs(dx) <= Math.abs(dy) * 1.2) return 0;
  return dx < 0 ? 1 : -1;
}

/** @typedef {import('animejs').JSAnimation} JSAnimation */
/** @typedef {HTMLElement | SVGElement} AnimatableElement */

/** @typedef {Object} AnimationOptions
 * @property {number} [duration]
 * @property {string | import('animejs').EasingFunction} [ease]
 * @property {boolean} [force] Skip reduced-motion / touch-only guards.
 * @property {boolean} [touchOnly] No-op on non-touch devices.
 * @property {'boost' | 'hop' | 'default'} [variant] Touch button glow preset.
 */

const DEFAULT_EASE_SNAP = "outExpo";
const DEFAULT_EASE_BOUNCE = "outBack(1.35)";
const DEFAULT_EASE_FADE = "inOutQuad";

/** Touch button glow presets — flash peaks then CSS classes hold steady glow. */
const TOUCH_GLOW = {
  boost: {
    flashFilter: "brightness(1.28)",
    heldFilter: "brightness(1.1)",
  },
  hop: {
    flashFilter: "brightness(1.32)",
    heldFilter: "brightness(1.12)",
  },
  default: {
    flashFilter: "brightness(1.22)",
    heldFilter: "brightness(1.06)",
  },
};

/** @type {WeakMap<Element, Set<JSAnimation>>} */
const activeByElement = new WeakMap();

/** @type {WeakMap<JSAnimation, Set<Element>>} */
const targetsByAnimation = new WeakMap();

/** @type {WeakMap<Element, JSAnimation>} */
const howToAttractByElement = new WeakMap();

/** @type {WeakMap<import('three').Object3D, JSAnimation>} */
const cartPulseByMesh = new WeakMap();

/** @type {WeakMap<Element, number>} */
const killFeedExitTimers = new WeakMap();

/** @type {WeakSet<Element>} */
const buttonPressWired = new WeakSet();

/** @type {WeakSet<Element>} */
const hoverWired = new WeakSet();

let removalObserverStarted = false;
let activeTrackedCount = 0;
let activeKillFeedTimers = 0;

/**
 * @returns {boolean}
 */
function prefersReducedMotion() {
  try {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  } catch {
    return false;
  }
}

/**
 * @param {AnimationOptions} [options]
 * @returns {boolean}
 */
function shouldAnimate(options = {}) {
  if (options.force) return true;
  if (prefersReducedMotion()) return false;
  if (options.touchOnly && !isTouchDevice()) return false;
  return true;
}

/**
 * @param {unknown} element
 * @returns {element is AnimatableElement}
 */
function isAnimatableElement(element) {
  return (
    (element instanceof HTMLElement || element instanceof SVGElement) &&
    element.isConnected
  );
}

function ensureRemovalObserver() {
  if (removalObserverStarted || typeof MutationObserver === "undefined") return;
  removalObserverStarted = true;

  const observer = new MutationObserver((mutations) => {
    if (activeTrackedCount === 0 && activeKillFeedTimers === 0) return;
    for (const mutation of mutations) {
      for (const node of mutation.removedNodes) {
        if (node instanceof Element) {
          cancelElementAnimations(node);
          node.querySelectorAll("*").forEach((child) => {
            cancelElementAnimations(child);
          });
        }
      }
    }
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
}

/**
 * @param {Element} element
 * @param {JSAnimation} animation
 * @returns {JSAnimation}
 */
function trackAnimation(element, animation) {
  ensureRemovalObserver();

  let bucket = activeByElement.get(element);
  if (!bucket) {
    bucket = new Set();
    activeByElement.set(element, bucket);
  }

  if (!bucket.has(animation)) {
    bucket.add(animation);
    activeTrackedCount++;
  }

  let targets = targetsByAnimation.get(animation);
  if (!targets) {
    targets = new Set();
    targetsByAnimation.set(animation, targets);
  }
  targets.add(element);

  const untrack = () => {
    if (bucket?.delete(animation)) {
      activeTrackedCount = Math.max(0, activeTrackedCount - 1);
    }
    targetsByAnimation.get(animation)?.delete(element);
    // * Guard with bucket identity so a cancelled animation's microtask cannot
    // * delete a replacement bucket created synchronously on the same element.
    if (activeByElement.get(element) === bucket && bucket.size === 0) {
      activeByElement.delete(element);
    }
  };

  animation.then?.(untrack).catch?.(untrack);
  return animation;
}

/**
 * Cancels all tracked Anime.js instances for an element and reverts properties.
 * @param {Element | null | undefined} element
 */
export function cancelElementAnimations(element) {
  reveals.get(element)?.kill();
  reveals.delete(element);
  if (!(element instanceof Element)) return;

  if (element instanceof HTMLElement) {
    cancelKillFeedExitTimer(element);
  }

  if (howToAttractByElement.has(element)) {
    clearHowToAttractState(element);
  }

  const bucket = activeByElement.get(element);
  if (!bucket) return;

  for (const animation of bucket) {
    const targets = targetsByAnimation.get(animation);
    targets?.delete(element);
    // * Only revert/cancel a shared multi-target animation once no sibling targets
    // * remain tracked on it; otherwise cancelling one element reverts the whole batch.
    if (!targets || targets.size === 0) {
      try {
        animation.revert();
      } catch {
        try {
          animation.cancel();
        } catch {
          // Animation may already be finished or reverted.
        }
      }
    }
  }

  activeTrackedCount = Math.max(0, activeTrackedCount - bucket.size);
  bucket.clear();
  activeByElement.delete(element);
}

/**
 * Cancels every tracked animation under a DOM subtree.
 * @param {Element | null | undefined} root
 */
export function cancelAnimationsIn(root) {
  if (!(root instanceof Element)) return;
  cancelElementAnimations(root);
  root.querySelectorAll("*").forEach((child) => {
    cancelElementAnimations(child);
  });
}

/**
 * @param {unknown} target
 * @returns {AnimatableElement[]}
 */
function collectAnimatableElements(target) {
  if (isAnimatableElement(target)) return [target];
  if (Array.isArray(target)) {
    return target.filter(isAnimatableElement);
  }
  if (target && typeof target === "object" && "length" in target) {
    const list = /** @type {ArrayLike<unknown>} */ (target);
    /** @type {AnimatableElement[]} */
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (isAnimatableElement(el)) out.push(el);
    }
    return out;
  }
  return [];
}

/**
 * @param {AnimatableElement} element
 * @param {Record<string, unknown>} params
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
function runAnimation(element, params, options = {}) {
  if (!isAnimatableElement(element)) return null;
  if (!shouldAnimate(options)) return null;

  const animation = animate(element, params);
  return trackAnimation(element, animation);
}

/**
 * Multi-target animate so anime.js `stagger()` delays keep real indices.
 * Tracks the same JSAnimation on each target for cancel/removal cleanup.
 * @param {AnimatableElement[]} elements
 * @param {Record<string, unknown>} params
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
function runAnimationOnElements(elements, params, options = {}) {
  if (!elements.length) return null;
  if (!shouldAnimate(options)) return null;
  if (elements.length === 1) return runAnimation(elements[0], params, { ...options, force: true });

  const animation = animate(elements, params);
  for (const el of elements) {
    trackAnimation(el, animation);
  }
  return animation;
}

/**
 * Runs a touch-only animation without cancelling siblings on the same element.
 * @param {AnimatableElement} element
 * @param {Record<string, unknown>} params
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
function runTouchAnimation(element, params, options = {}) {
  if (!isAnimatableElement(element)) return null;
  if (!shouldAnimate({ touchOnly: true, ...options })) return null;

  const animation = animate(element, params);
  return trackAnimation(element, animation);
}

/**
 * Smooth first-run HOW TO PLAY drift. The custom property preserves the label's
 * CSS counter-skew, unlike animating transform directly.
 * @param {HTMLElement | null | undefined} element
 * @returns {JSAnimation | null}
 */
export function animateHowToAttract(element) {
  if (!element || howToAttractByElement.has(element)) return null;
  if (!shouldAnimate()) return null;

  const animation = runAnimation(element, {
    "--cr-howto-beat": [0, 1, 0],
    duration: 680,
    loop: true,
    ease: "inOutSine",
  });
  if (animation) howToAttractByElement.set(element, animation);
  return animation;
}

/**
 * Stops HOW TO attract and clears its map entry + CSS var.
 * Used by stopHowToAttract and cancelElementAnimations so a cancel can restart.
 * @param {Element | null | undefined} element
 */
function clearHowToAttractState(element) {
  if (!(element instanceof Element)) return;
  const animation = howToAttractByElement.get(element);
  if (animation) {
    try {
      animation.revert();
    } catch {
      try {
        animation.cancel();
      } catch {
        // Animation may already be reverted.
      }
    }
    const bucket = activeByElement.get(element);
    if (bucket?.delete(animation)) {
      activeTrackedCount = Math.max(0, activeTrackedCount - 1);
      if (bucket.size === 0) activeByElement.delete(element);
    }
    targetsByAnimation.get(animation)?.delete(element);
    howToAttractByElement.delete(element);
  }
  if (element instanceof HTMLElement) {
    element.style.removeProperty("--cr-howto-beat");
  }
}

/** @param {HTMLElement | null | undefined} element */
export function stopHowToAttract(element) {
  if (!element) return;
  clearHowToAttractState(element);
}

/**
 * Clears inline animated styles so CSS class glow can take over.
 * @param {AnimatableElement} element
 * @param {string[]} [props=['filter', 'transform']]
 */
function clearInlineAnimStyles(element, props = ["filter", "transform"]) {
  for (const prop of props) {
    element.style.removeProperty(prop);
  }
}

/**
 * Applies final styles when animation is skipped (reduced motion / touch guard).
 * @param {HTMLElement} element
 * @param {Record<string, string | number>} values
 */
function applyInstantStyles(element, values) {
  if (!element) return;

  if ("opacity" in values) {
    element.style.opacity = String(values.opacity);
  }
  if ("scale" in values) {
    element.style.transform = `scale(${values.scale})`;
  }
  if ("y" in values) {
    const y = values.y;
    element.style.transform = `translateY(${typeof y === "number" ? `${y}px` : y})`;
  }
}

/**
 * Snappy press feedback for menu / HUD buttons.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { scale?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function animateButtonPress(element, options = {}) {
  if (!element) return null;

  // * Press is anticipation for the release gag: deeper and near-instant.
  const duration = options.duration ?? 60;
  const scale = options.scale ?? 0.92;
  const ease = options.ease ?? DEFAULT_EASE_SNAP;

  if (!shouldAnimate(options)) {
    applyInstantStyles(element, { scale });
    return null;
  }

  cancelElementAnimations(element);
  return runAnimation(
    element,
    { scale, duration, ease },
    { ...options, force: true },
  );
}

/**
 * Release spring-back for menu / HUD buttons.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { scale?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function animateButtonRelease(element, options = {}) {
  if (!element) return null;

  // * Same time, fatter rebound — the button boings back.
  const duration = options.duration ?? 120;
  const scale = options.scale ?? 1;
  const ease = options.ease ?? "outBack(1.9)";

  if (!shouldAnimate(options)) {
    applyInstantStyles(element, { scale });
    return null;
  }

  cancelElementAnimations(element);
  return runAnimation(
    element,
    { scale, duration, ease },
    { ...options, force: true },
  );
}

/**
 * Stagger-friendly card entrance for menu panels and overlays.
 * @param {HTMLElement | HTMLElement[] | NodeListOf<HTMLElement>} element
 * @param {AnimationOptions & { delay?: any, y?: number, fromOpacity?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function animateMenuCardEnter(element, options = {}) {
  if (!element) return null;

  // * SLAP retune: travel front-loaded, a fatter outBack settle — the card
  // * arrives fast and squash-settles into place.
  const duration = options.duration ?? 240;
  const ease = options.ease ?? "outBack(1.7)";
  const delay = options.delay ?? 0;
  const y = options.y ?? 22;
  const fromOpacity = options.fromOpacity ?? 0;

  const elements = collectAnimatableElements(element);
  if (!elements.length) return null;

  if (!shouldAnimate(options)) {
    for (const el of elements) {
      el.style.opacity = String(1);
      el.style.transform = "translateY(0) scale(1)";
    }
    return null;
  }

  // * One animate() over the list so stagger(delay) keeps real target indices.
  return runAnimationOnElements(
    elements,
    {
      opacity: [fromOpacity, 1],
      y: [y, 0],
      scale: [0.94, 1],
      duration,
      ease,
      delay,
    },
    { ...options, force: true },
  );
}

/**
 * Subtle fade + slide for menu sections (no scale pop).
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { delay?: number, y?: number, fromOpacity?: number }} [options]
 * @returns {gsap.core.Tween | null}
 */
export function animateMenuReveal(element, options = {}) {
  if (!element) return null;

  // * Slap feel without the scale pop: fast arrival + a light back-settle instead of
  // * the old plain outExpo fade-up. Callsites that pass an explicit ease keep theirs.
  const duration = options.duration ?? 240;
  reveals.get(element)?.kill();
  reveals.delete(element);
  const delay = options.delay ?? 0;
  const y = options.y ?? 14;
  const fromOpacity = options.fromOpacity ?? 0;

  if (!shouldAnimate(options)) {
    element.style.opacity = "1";
    element.style.removeProperty("transform");
    return null;
  }

  const ease = options.ease === "outQuad" ? "power1.out" :
    options.ease === "outExpo" ? "expo.out" : "back.out(1.3)";
  const reveal = gsap.fromTo(element, { opacity: fromOpacity, y, x: -8 }, {
    opacity: 1, y: 0, x: 0, duration: duration / 1000, delay: delay / 1000, ease,
    clearProps: "transform",
    onComplete() {
      reveals.delete(element);
    },
  });
  reveals.set(element, reveal);
  return reveal;
}

/** @type {WeakMap<Element, () => void>} Active dismiss abort handlers by container. */
const dismissingContainers = new WeakMap();

/**
 * Anticipation exit for menu panels / overlays — inBack front-loads the tween so the
 * panel first lifts and scales up a hair, then drops and fades away in one gesture
 * ("peel up, then slap off"). Exits run FASTER than entrances (~140ms default).
 *
 * Resolves once the container is hidden. Skips straight to `display:none` when reduced
 * motion is set, when the panel is not animatable, or when a dismiss is already in
 * flight on the same container (double-close safety) — so the overlay is always
 * guaranteed hidden even if the animation is interrupted.
 *
 * @param {HTMLElement | null | undefined} element Panel to animate out.
 * @param {AnimationOptions & {
 *   container?: HTMLElement | null,
 *   backdrop?: HTMLElement | null,
 *   abortIf?: () => boolean,
 *   onComplete?: () => void,
 * }} [options] `container` is the element switched to `display:none` afterwards
 *   (defaults to `element`); `backdrop`, if given, fades out in parallel; `abortIf`
 *   is polled when the exit finishes — if it returns true (e.g. the panel was
 *   reopened mid-dismiss) the hide is cancelled and the panel is left visible.
 * @returns {Promise<void>}
 */
export function animateMenuDismiss(element, options = {}) {
  const panel = element instanceof HTMLElement ? element : null;
  const container = options.container instanceof HTMLElement ? options.container : panel;
  const backdrop = options.backdrop instanceof HTMLElement ? options.backdrop : null;

  const clearPanelStyles = () => {
    if (panel) {
      panel.style.removeProperty("opacity");
      panel.style.removeProperty("transform");
    }
    if (backdrop) backdrop.style.removeProperty("opacity");
  };

  const hideNow = () => {
    if (container) {
      container.style.display = "none";
      dismissingContainers.delete(container);
    }
    clearPanelStyles();
    options.onComplete?.();
  };

  if (!container) {
    options.onComplete?.();
    return Promise.resolve();
  }

  // * Double-close: a dismiss is already animating this container — abort the in-flight
  // * dismiss (cancel animations + clear timeout + suppress its finish) and snap hidden.
  const activeAbort = dismissingContainers.get(container);
  if (activeAbort) {
    activeAbort();
    hideNow();
    return Promise.resolve();
  }

  if (!panel || !shouldAnimate(options)) {
    hideNow();
    return Promise.resolve();
  }

  cancelElementAnimations(panel);
  if (backdrop) cancelElementAnimations(backdrop);

  const duration = options.duration ?? 140;
  const ease = options.ease ?? "inBack(1.7)";

  return new Promise((resolve) => {
    let settled = false;
    /** @type {number | null} */
    let fallbackTimer = null;

    const clearFallbackTimer = () => {
      if (fallbackTimer != null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const abort = () => {
      if (settled) return;
      settled = true;
      clearFallbackTimer();
      dismissingContainers.delete(container);
      cancelElementAnimations(panel);
      if (backdrop) cancelElementAnimations(backdrop);
      resolve();
    };

    dismissingContainers.set(container, abort);

    const finish = () => {
      if (settled) return;
      settled = true;
      clearFallbackTimer();
      // * Reopened while animating out? Release the guard and leave it shown; a fresh
      // * dismiss (or another double-close) is now responsible for hiding.
      // * abortIf is re-checked here so cancel/timeout paths honor a reopen too.
      const isStillOwner = dismissingContainers.get(container) === abort;
      if (isStillOwner) {
        cancelElementAnimations(panel);
        if (backdrop) cancelElementAnimations(backdrop);
        if (options.abortIf?.()) {
          dismissingContainers.delete(container);
          clearPanelStyles();
        } else {
          hideNow();
        }
      }
      resolve();
    };

    if (backdrop) {
      // * Backdrop just fades — no anticipation, never slower than the panel.
      runAnimation(
        backdrop,
        { opacity: [1, 0], duration: Math.min(duration, 150), ease: "outQuad" },
        { force: true },
      );
    }

    const anim = runAnimation(
      panel,
      {
        opacity: [1, 0],
        y: [0, 14],
        scale: [1, 0.92],
        duration,
        ease,
        onComplete: finish,
      },
      { force: true },
    );

    if (!anim) {
      finish();
      return;
    }

    // * cancel()/revert() skip onComplete — then() + timeout still settle once
    // * (same hidden-tab pattern as crossfadeElement).
    anim.then?.(finish);
    fallbackTimer = window.setTimeout(finish, duration + 600);
  });
}

/**
 * Touch control press — stronger squash, brightness flash, mobile-only.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { scale?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function animateTouchControlPress(element, options = {}) {
  if (!element) return null;

  const duration = options.duration ?? 75;
  const scale = options.scale ?? 0.86;
  const ease = options.ease ?? DEFAULT_EASE_SNAP;
  const variant = options.variant ?? "default";
  const glow = TOUCH_GLOW[variant] ?? TOUCH_GLOW.default;

  if (!shouldAnimate({ touchOnly: true, ...options })) {
    element.style.transform = `scale(${scale})`;
    element.style.filter = glow.heldFilter;
    return null;
  }

  cancelElementAnimations(element);

  return runTouchAnimation(
    element,
    {
      scale,
      filter: ["brightness(1)", glow.flashFilter, glow.heldFilter],
      duration: Math.max(duration, 110),
      ease,
    },
    { force: true },
  );
}

/**
 * Touch control release — springy overshoot back, mobile-only.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { scale?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function animateTouchControlRelease(element, options = {}) {
  if (!element) return null;

  const duration = options.duration ?? 140;
  const scale = options.scale ?? 1;
  const ease = options.ease ?? "outBack(1.9)";

  if (!shouldAnimate({ touchOnly: true, ...options })) {
    clearInlineAnimStyles(element);
    return null;
  }

  cancelElementAnimations(element);

  return runTouchAnimation(
    element,
    {
      scale,
      filter: ["brightness(1.08)", "brightness(1)"],
      duration,
      ease,
      onComplete: () => {
        if (element.isConnected) clearInlineAnimStyles(element);
      },
    },
    { force: true },
  );
}

/**
 * Counts a numeric display up to targetValue (e.g. stats, scores).
 * @param {HTMLElement | null | undefined} element
 * @param {number} targetValue
 * @param {number} [duration=700]
 * @param {AnimationOptions & { formatter?: (n: number) => string, from?: number, delay?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function countUpNumber(element, targetValue, duration = 700, options = {}) {
  if (!element || !Number.isFinite(targetValue)) return null;

  const from = options.from ?? 0;
  const ease = options.ease ?? DEFAULT_EASE_SNAP;
  const delay = options.delay ?? 0;
  const formatter = options.formatter ?? ((n) => String(Math.round(n)));

  if (!shouldAnimate(options)) {
    element.textContent = formatter(targetValue);
    return null;
  }

  cancelElementAnimations(element);

  const counter = { value: from };
  const animation = animate(counter, {
    value: targetValue,
    duration,
    ease,
    delay,
    onUpdate: () => {
      if (!element.isConnected) {
        animation.cancel();
        return;
      }
      element.textContent = formatter(counter.value);
    },
    onComplete: () => {
      element.textContent = formatter(targetValue);
    },
  });

  return trackAnimation(element, animation);
}

/**
 * @param {HTMLElement | null | undefined} element
 * @param {number} [duration=220]
 * @param {AnimationOptions & { from?: number, to?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function fadeIn(element, duration = 220, options = {}) {
  if (!element) return null;

  const ease = options.ease ?? DEFAULT_EASE_FADE;
  const from = options.from ?? 0;
  const to = options.to ?? 1;

  if (!shouldAnimate(options)) {
    element.style.opacity = String(to);
    element.style.pointerEvents = "";
    return null;
  }

  element.style.pointerEvents = "none";

  const clearPointerEvents = () => {
    if (element.isConnected) element.style.pointerEvents = "";
  };

  const animation = runAnimation(
    element,
    {
      opacity: [from, to],
      duration,
      ease,
      onComplete: clearPointerEvents,
    },
    options,
  );

  // * cancel()/revert() skip onComplete — restore clicks so a cancelled fade-in
  // * cannot leave the control permanently non-interactive. fadeOut keeps none.
  if (animation) {
    animation.then?.(clearPointerEvents).catch?.(clearPointerEvents);
  } else {
    clearPointerEvents();
  }

  return animation;
}

/**
 * @param {HTMLElement | null | undefined} element
 * @param {number} [duration=180]
 * @param {AnimationOptions & { from?: number, to?: number, removePointerEvents?: boolean }} [options]
 * @returns {JSAnimation | null}
 */
function fadeOut(element, duration = 180, options = {}) {
  if (!element) return null;

  const ease = options.ease ?? DEFAULT_EASE_FADE;
  const from = options.from ?? 1;
  const to = options.to ?? 0;

  if (!shouldAnimate(options)) {
    element.style.opacity = String(to);
    if (options.removePointerEvents !== false) element.style.pointerEvents = "none";
    return null;
  }

  if (!isAnimatableElement(element)) return null;

  cancelElementAnimations(element);
  if (options.removePointerEvents !== false) element.style.pointerEvents = "none";

  return runAnimation(
    element,
    {
      opacity: [from, to],
      duration,
      ease,
    },
    { ...options, force: true },
  );
}

/**
 * Kill-feed row entrance — quick fade, slide from the right, subtle scale pop.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { delay?: number, x?: number, fromOpacity?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function animateKillFeedEnter(element, options = {}) {
  if (!element) return null;

  // * Longer travel + shorter time = actual velocity; the fat back-ease makes
  // * each row overshoot left and snap back — rows ARRIVE, they don't queue in.
  const duration = options.duration ?? 220;
  const ease = options.ease ?? "outBack(1.9)";
  const delay = options.delay ?? 0;
  const x = options.x ?? 30;
  const fromOpacity = options.fromOpacity ?? 0;

  if (!shouldAnimate(options)) {
    element.style.opacity = "0.9";
    element.style.transform = "translateX(0) scale(1)";
    return null;
  }

  cancelElementAnimations(element);

  return runAnimation(
    element,
    {
      opacity: [fromOpacity, 0.9],
      x: [x, 0],
      scale: [0.9, 1],
      duration,
      ease,
      delay,
    },
    options,
  );
}

/**
 * Kill-feed row exit — fade, drift right, and subtle scale-down.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { duration?: number, onComplete?: () => void }} [options]
 * @returns {JSAnimation | null}
 */
export function animateKillFeedExit(element, options = {}) {
  if (!element) return null;

  // * inBack = anticipation exit: the row pulls left a few px, then flings off
  // * right — the classic Road Runner leave-frame, inside the same tween.
  const duration = options.duration ?? 240;
  const ease = options.ease ?? "inBack(1.4)";
  const onComplete = options.onComplete;

  if (!shouldAnimate(options)) {
    element.style.opacity = "0";
    onComplete?.();
    return null;
  }

  cancelElementAnimations(element);

  return runAnimation(
    element,
    {
      opacity: [0.9, 0],
      x: [0, 34],
      scale: [1, 0.9],
      duration,
      ease,
      onComplete: () => {
        if (element.isConnected) {
          element.style.removeProperty("opacity");
          element.style.removeProperty("transform");
        }
        onComplete?.();
      },
    },
    options,
  );
}

/**
 * Cancels a scheduled kill-feed auto-dismiss timer for a row.
 * @param {HTMLElement | null | undefined} row
 */
export function cancelKillFeedExitTimer(row) {
  if (!(row instanceof HTMLElement)) return;
  const timer = killFeedExitTimers.get(row);
  if (timer == null) return;
  window.clearTimeout(timer);
  killFeedExitTimers.delete(row);
  activeKillFeedTimers = Math.max(0, activeKillFeedTimers - 1);
}

/**
 * Schedules automatic kill-feed dismissal with Anime.js exit.
 * @param {HTMLElement} row
 * @param {number} [visibleMs=4000]
 */
export function scheduleKillFeedExit(row, visibleMs = 4000) {
  if (!(row instanceof HTMLElement)) return;

  ensureRemovalObserver();
  cancelKillFeedExitTimer(row);

  const timer = window.setTimeout(() => {
    if (killFeedExitTimers.delete(row)) {
      activeKillFeedTimers = Math.max(0, activeKillFeedTimers - 1);
    }
    if (!row.isConnected) return;
    animateKillFeedExit(row, {
      onComplete: () => {
        if (row.isConnected) row.remove();
      },
    });
  }, visibleMs);

  killFeedExitTimers.set(row, timer);
  activeKillFeedTimers++;
}

/**
 * Cancels any in-flight cart scale tween (boost pulse / impact squash) and snaps
 * the mesh back to its canonical base scale. animejs cancel() skips onComplete,
 * so without this an interrupted tween leaves mesh.scale frozen mid-pulse —
 * which respawn then bakes in as the new baseline.
 *
 * @param {import('three').Object3D | null | undefined} mesh
 * @returns {void}
 */
export function resetCartPulseScale(mesh) {
  if (!mesh?.isObject3D) return;
  const existing = cartPulseByMesh.get(mesh);
  if (existing) {
    try {
      existing.cancel();
    } catch {
      // Animation may already be finished.
    }
    cartPulseByMesh.delete(mesh);
  }
  const base = mesh.userData.baseScale;
  if (typeof base === "number" && Number.isFinite(base) && base > 0) {
    mesh.scale.setScalar(base);
  }
}

/**
 * @param {import('three').Object3D} mesh
 * @returns {number}
 */
function resolveCartBaseScale(mesh) {
  const stored = mesh.userData.baseScale;
  if (typeof stored === "number" && Number.isFinite(stored) && stored > 0) {
    return stored;
  }
  const current = mesh.scale.x;
  if (typeof current === "number" && Number.isFinite(current) && current > 0) {
    mesh.userData.baseScale = current;
    return current;
  }
  return 1;
}

/**
 * Cancel in-flight cart scale tween and snap to base before a replacement starts.
 * @param {import('three').Object3D} mesh
 * @returns {number} Canonical base scale for the new tween.
 */
function cancelCartPulseForRestart(mesh) {
  const existing = cartPulseByMesh.get(mesh);
  if (existing) {
    try {
      existing.cancel();
    } catch {
      // Animation may already be finished.
    }
    cartPulseByMesh.delete(mesh);
  }
  const base = resolveCartBaseScale(mesh);
  mesh.scale.setScalar(base);
  return base;
}

/**
 * Load the suspension, stretch into the surge, then settle in two steps.
 * @param {import('three').Object3D | null | undefined} mesh
 * @param {AnimationOptions & { scalePeak?: number, chargeMul?: number, powered?: boolean }} [options]
 * @returns {JSAnimation | null}
 */
export function animateCartBoostPulse(mesh, options = {}) {
  if (!mesh?.isObject3D) return null;

  if (!shouldAnimate(options)) return null;

  const base = cancelCartPulseForRestart(mesh);
  const strength = options.powered ? 1.12 : 0.45 + 0.55 * (options.chargeMul ?? 1);
  const peak = options.scalePeak ?? 1 + 0.145 * strength;
  const pose = (x, y, z) => ({
    x: base * (1 + x * strength), y: base * (1 + y * strength), z: base * z,
  });
  const animation = animate(mesh.scale, {
    duration: options.duration ?? 320 + 120 * strength,
    ease: options.ease ?? "inOutSine",
    keyframes: {
      "0%": pose(0, 0, 1),
      "14%": pose(0.068, -0.082, 1 - 0.04 * strength),
      "38%": pose(-0.066, 0.044, peak),
      "72%": pose(0.019, -0.023, 1 - 0.018 * strength),
      "100%": pose(0, 0, 1),
    },
    onComplete: () => {
      mesh.scale.setScalar(base);
      cartPulseByMesh.delete(mesh);
    },
  });

  cartPulseByMesh.set(mesh, animation);
  return animation;
}

/**
 * Cart hits flex along local X or Z. Floor impacts keep their vertical bounce.
 * @param {import('three').Object3D | null | undefined} mesh
 * @param {number} [intensity]
 * @param {AnimationOptions & {axis?: "x" | "z"}} [options]
 * @returns {JSAnimation | null}
 */
export function animateCartImpactSquash(mesh, intensity = 0.5, options = {}) {
  if (!mesh?.isObject3D || !shouldAnimate(options)) return null;

  const axis = options.axis;
  const duration = options.duration ?? (axis ? 145 : 200);
  const ease = options.ease ?? DEFAULT_EASE_BOUNCE;
  const base = cancelCartPulseForRestart(mesh);
  const i = Number.isFinite(intensity) ? Math.min(Math.max(intensity, 0), 1.2) : 0.5;
  const squash = base * (1 - (axis ? 0.045 : 0.16) * i);
  const bulge = base * (1 + (axis ? 0.016 : 0.1) * i);
  const overshoot = base * (1 + (axis ? 0.012 : 0.05) * i);
  const compressed = [base, squash, overshoot, base];
  const animation = animate(mesh.scale, {
    x: axis === "x" ? compressed : [base, bulge, base],
    y: axis ? [base, bulge, base] : compressed,
    z: axis === "z" ? compressed : [base, bulge, base],
    duration,
    ease,
    onComplete: () => {
      mesh.scale.setScalar(base);
      cartPulseByMesh.delete(mesh);
    },
  });

  cartPulseByMesh.set(mesh, animation);
  return animation;
}

/**
 * One-shot boost activation flash on the touch Boost button (mobile only).
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
export function animateBoostActivateFlash(element, options = {}) {
  if (!element) return null;

  const duration = options.duration ?? 200;
  const ease = options.ease ?? DEFAULT_EASE_SNAP;
  const glow = TOUCH_GLOW.boost;

  if (!shouldAnimate({ touchOnly: true, ...options })) return null;

  cancelElementAnimations(element);

  return runTouchAnimation(
    element,
    {
      scale: [1, 1.12, 1],
      filter: ["brightness(1)", glow.flashFilter, glow.heldFilter],
      duration,
      ease,
      onComplete: () => {
        if (element.isConnected) clearInlineAnimStyles(element);
      },
    },
    { force: true },
  );
}

/**
 * Color chip selection — quick scale pop + brightness flash on the cart icon.
 * @param {HTMLElement | null | undefined} chip
 * @param {AnimationOptions & { scalePeak?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function animateColorChipSelect(chip, options = {}) {
  if (!chip) return null;

  const target = chip.querySelector("svg") || chip;
  if (!isAnimatableElement(target)) return null;

  const duration = options.duration ?? 240;
  const ease = options.ease ?? "outBack(1.45)";
  const scalePeak = options.scalePeak ?? 1.14;

  if (!shouldAnimate(options)) return null;

  cancelElementAnimations(target);

  return runAnimation(
    target,
    {
      scale: [1, scalePeak, 1.04],
      filter: ["brightness(1)", "brightness(1.4)", "brightness(1.1)"],
      duration,
      ease,
      onComplete: () => {
        if (target.isConnected) clearInlineAnimStyles(target);
      },
    },
    options,
  );
}

/**
 * Quick pop when a HUD score value increases.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { isLocal?: boolean, scalePeak?: number }} [options]
 * @returns {JSAnimation | null}
 */
export function animateScorePop(element, options = {}) {
  if (!element) return null;

  // * Chunkier at chip scale: bigger peak + fatter settle at the same duration.
  // * The local/remote gap widens so YOUR points visibly hit harder.
  const isLocal = Boolean(options.isLocal);
  const duration = options.duration ?? (isLocal ? 260 : 200);
  const ease = options.ease ?? "outBack(2.0)";
  const scalePeak = options.scalePeak ?? (isLocal ? 1.22 : 1.13);

  if (!shouldAnimate(options)) return null;

  cancelElementAnimations(element);

  return runAnimation(
    element,
    {
      scale: [1, scalePeak, 1],
      filter: ["brightness(1)", isLocal ? "brightness(1.45)" : "brightness(1.32)", "brightness(1)"],
      duration,
      ease,
      onComplete: () => {
        if (element.isConnected) clearInlineAnimStyles(element);
      },
    },
    options,
  );
}

/**
 * Subtle tick on a volume percentage readout when the slider moves.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
export function animateVolumeTick(element, options = {}) {
  return animateSelectionPop(element, {
    duration: 120,
    scalePeak: 1.08,
    ease: "outBack(1.25)",
    ...options,
  });
}

/**
 * Quick pop when the mute button toggles state.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
export function animateMuteToggle(element, options = {}) {
  return animateSelectionPop(element, {
    duration: 160,
    scalePeak: 1.14,
    ease: "outBack(1.7)",
    ...options,
  });
}

/**
 * Quick state-change pop for any toggle / cycle button (Post-FX, Quality,
 * announcer, callouts). Same feel as the mute toggle but a touch subtler, so a
 * state change registers visibly instead of only relabeling. Reduced-motion
 * safe via animateSelectionPop's shouldAnimate guard.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
export function animateTogglePop(element, options = {}) {
  return animateSelectionPop(element, {
    duration: 150,
    scalePeak: 1.08,
    ease: "outBack(1.6)",
    ...options,
  });
}

/**
 * One-shot spin on the username re-roll button.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
export function animateRerollSpin(element, options = {}) {
  if (!element) return null;

  // * outBack over-rotates past 180° and settles back — dice-tumble character.
  const duration = options.duration ?? 280;
  const ease = options.ease ?? "outBack(1.6)";

  if (!shouldAnimate(options)) return null;

  cancelElementAnimations(element);

  return runAnimation(
    element,
    {
      rotate: [0, 180],
      duration,
      ease,
      onComplete: () => {
        if (element.isConnected) element.style.removeProperty("transform");
      },
    },
    options,
  );
}

/**
 * Fades an element out, runs a callback at the midpoint, then fades back in.
 * @param {HTMLElement | null | undefined} element
 * @param {() => void} midway Called while the element is fully transparent.
 * @param {AnimationOptions & { fadeOutMs?: number, fadeInMs?: number }} [options]
 * @returns {Promise<void>}
 */
export function crossfadeElement(element, midway, options = {}) {
  if (!element) {
    midway?.();
    return Promise.resolve();
  }

  const fadeOutMs = options.fadeOutMs ?? 140;
  const fadeInMs = options.fadeInMs ?? 180;

  if (!shouldAnimate(options)) {
    midway?.();
    element.style.opacity = "1";
    return Promise.resolve();
  }

  const outAnim = fadeOut(element, fadeOutMs, options);
  const runMid = () => {
    cancelElementAnimations(element);
    midway?.();
    fadeIn(element, fadeInMs, options);
  };

  if (outAnim?.then) {
    // * Hidden-tab safety: anime.js fades are rAF-driven and never finish while the
    // * tab is hidden — an unresolved promise here wedged quickplay arena rotation
    // * (setLevelSwapping stayed latched until refocus; the menu-preview fade got the
    // * same fallback earlier — see main.js fadeGameCanvasTo). The timeout forces the
    // * midway exactly once so the swap itself always runs; the visual fade simply
    // * catches up on refocus.
    return new Promise((resolve) => {
      let settled = false;
      /** @type {number | null} */
      let fallbackTimer = null;
      const settle = () => {
        if (settled) return;
        settled = true;
        if (fallbackTimer != null) {
          window.clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        runMid();
        resolve();
      };
      outAnim.then(settle);
      fallbackTimer = window.setTimeout(settle, fadeOutMs + 600);
    });
  }

  return new Promise((resolve) => {
    window.setTimeout(() => {
      runMid();
      resolve();
    }, fadeOutMs);
  });
}

/**
 * Generic selection pop for cards, chips, and toggles.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { scalePeak?: number }} [options]
 * @returns {JSAnimation | null}
 */
function animateSelectionPop(element, options = {}) {
  if (!element) return null;

  const duration = options.duration ?? 260;
  const ease = options.ease ?? DEFAULT_EASE_BOUNCE;
  const scalePeak = options.scalePeak ?? 1.06;

  if (!shouldAnimate(options)) return null;

  cancelElementAnimations(element);

  return runAnimation(
    element,
    {
      scale: [1, scalePeak, 1],
      duration,
      ease,
      onComplete: () => {
        if (element.isConnected) clearInlineAnimStyles(element);
      },
    },
    options,
  );
}

/**
 * Level card selection feedback — subtle inner pop.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
export function animateLevelCardSelect(element, options = {}) {
  return animateSelectionPop(element, {
    duration: 240,
    scalePeak: 1.05,
    ease: "outBack(1.3)",
    ...options,
  });
}

/**
 * Ready button state toggle — scale pulse with brighter/dimmer flash.
 * @param {HTMLElement | null | undefined} element
 * @param {boolean} isReady
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
export function animateReadyStateToggle(element, isReady, options = {}) {
  if (!element) return null;

  // * Punching a clock-in card, not settling into a seat.
  const duration = options.duration ?? 240;
  const ease = options.ease ?? "outBack(1.8)";

  if (!shouldAnimate(options)) return null;

  cancelElementAnimations(element);

  return runAnimation(
    element,
    {
      scale: isReady ? [1, 1.12, 1] : [1, 0.94, 1],
      filter: isReady
        ? ["brightness(1)", "brightness(1.22)", "brightness(1)"]
        : ["brightness(1)", "brightness(0.9)", "brightness(1)"],
      duration,
      ease,
      onComplete: () => {
        if (element.isConnected) clearInlineAnimStyles(element);
      },
    },
    options,
  );
}

/**
 * Smooth hover scale-in for desktop pointer hover targets.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions & { scale?: number }} [options]
 * @returns {JSAnimation | null}
 */
function animateHoverScale(element, options = {}) {
  if (!element) return null;

  const duration = options.duration ?? 150;
  const ease = options.ease ?? "outQuad";
  const scale = options.scale ?? 1.03;

  if (!shouldAnimate(options)) return null;

  cancelElementAnimations(element);

  return runAnimation(
    element,
    {
      scale,
      duration,
      ease,
    },
    options,
  );
}

/**
 * Returns a hover target to its resting scale.
 * @param {HTMLElement | null | undefined} element
 * @param {AnimationOptions} [options]
 * @returns {JSAnimation | null}
 */
function animateHoverReset(element, options = {}) {
  if (!element) return null;

  const duration = options.duration ?? 120;
  const ease = options.ease ?? "outQuad";

  if (!shouldAnimate(options)) {
    clearInlineAnimStyles(element);
    return null;
  }

  cancelElementAnimations(element);

  return runAnimation(
    element,
    {
      scale: 1,
      duration,
      ease,
      onComplete: () => {
        if (element.isConnected) clearInlineAnimStyles(element);
      },
    },
    options,
  );
}

/**
 * Wires snappy pointer press/release feedback on any button-like element.
 * @param {HTMLElement | null | undefined} btn
 * @param {AnimationOptions & { scale?: number, getTarget?: (btn: HTMLElement) => HTMLElement | null }} [options]
 */
export function wireButtonPressFeedback(btn, options = {}) {
  if (!(btn instanceof HTMLElement) || buttonPressWired.has(btn)) return;
  buttonPressWired.add(btn);

  const getTarget = options.getTarget ?? ((el) => el);
  const pressScale = options.scale ?? 0.94;
  const pressOpts = { duration: 70, scale: pressScale, ...(options.force ? { force: true } : {}) };
  const releaseOpts = { duration: 120, ...(options.force ? { force: true } : {}) };
  let pressed = false;
  /** @type {number | null} */
  let capturedPointerId = null;

  const releaseCapture = () => {
    if (capturedPointerId == null) return;
    try {
      if (btn.hasPointerCapture?.(capturedPointerId)) {
        btn.releasePointerCapture(capturedPointerId);
      }
    } catch {
      // Capture may already be released.
    }
    capturedPointerId = null;
  };

  const onPress = (e) => {
    if (btn.disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pressed = true;
    try {
      btn.setPointerCapture(e.pointerId);
      capturedPointerId = e.pointerId;
    } catch {
      capturedPointerId = null;
    }
    const target = getTarget(btn);
    if (target) animateButtonPress(target, pressOpts);
  };

  const onRelease = (e) => {
    if (!pressed) return;
    if (
      e &&
      capturedPointerId != null &&
      "pointerId" in e &&
      e.pointerId !== capturedPointerId
    ) {
      return;
    }
    pressed = false;
    releaseCapture();
    const target = getTarget(btn);
    if (target) animateButtonRelease(target, releaseOpts);
  };

  btn.addEventListener("pointerdown", onPress);
  btn.addEventListener("pointerup", onRelease);
  btn.addEventListener("pointercancel", onRelease);
  btn.addEventListener("lostpointercapture", onRelease);
  // * Capture normally delivers pointerup off-element; leave is fallback if capture fails.
  btn.addEventListener("pointerleave", (e) => {
    if (pressed && e.pointerType === "mouse" && capturedPointerId == null) onRelease(e);
  });
}

/**
 * Wires smooth hover scale feedback on desktop pointer elements.
 * @param {HTMLElement | null | undefined} btn
 * @param {AnimationOptions & { scale?: number, getTarget?: (btn: HTMLElement) => HTMLElement | null }} [options]
 */
export function wireHoverFeedback(btn, options = {}) {
  if (!(btn instanceof HTMLElement) || hoverWired.has(btn) || isTouchDevice()) return;
  hoverWired.add(btn);

  const getTarget = options.getTarget ?? ((el) => el);
  const hoverScale = options.scale ?? 1.03;

  btn.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse") return;
    const target = getTarget(btn);
    if (target) animateHoverScale(target, { scale: hoverScale, duration: 150 });
  });

  btn.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    const target = getTarget(btn);
    if (target) animateHoverReset(target, { duration: 120 });
  });
}
