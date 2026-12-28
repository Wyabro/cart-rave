import nipplejs from "nipplejs";
import { setInputMode } from "./input.js";
import {
  animateTouchControlPress,
  animateTouchControlRelease,
  animateBoostActivateFlash,
} from "./animations.js";

const JOY_DEADZONE = 0.12;
const HUD_CLEARANCE_GAP = 12;
const RUBBER_BAND_START_FORCE = 0.85;
const RUBBER_BAND_RANGE_FORCE = 0.8;
const RUBBER_BAND_MAX_PX = 6;
const RELEASE_POP_MS = 220;

/** @type {number | null} */
let releasePopTimerId = null;

/**
 * Pure visual-only rubber-band offset for the virtual joystick outer ring.
 * Never alters steering axis output — purely elastic feedback at max deflection.
 *
 * @param {{ x?: number, y?: number } | null | undefined} vector nipplejs vector (y positive = up)
 * @param {number} force nipplejs force (1.0 at rim, >1 past rim)
 * @returns {{ x: number, y: number }} screen-space pixel offset (y positive = down)
 */
export function computeRubberBandOffset(vector, force) {
  if (!vector || !Number.isFinite(force) || force <= RUBBER_BAND_START_FORCE) {
    return { x: 0, y: 0 };
  }
  const vx = Number.isFinite(vector.x) ? vector.x : 0;
  const vy = Number.isFinite(vector.y) ? vector.y : 0;
  const mag = Math.hypot(vx, vy);
  if (mag < 1e-4) return { x: 0, y: 0 };
  const excess = Math.min(1, Math.max(0, (force - RUBBER_BAND_START_FORCE) / RUBBER_BAND_RANGE_FORCE));
  const pullPx = excess * RUBBER_BAND_MAX_PX;
  return {
    x: (vx / mag) * pullPx,
    y: (-vy / mag) * pullPx,
  };
}

function setRubberBandOffset(x, y) {
  if (!joyZoneEl) return;
  joyZoneEl.style.setProperty("--gtc-rb-x", `${x.toFixed(2)}px`);
  joyZoneEl.style.setProperty("--gtc-rb-y", `${y.toFixed(2)}px`);
}

function clearReleasePop() {
  if (releasePopTimerId != null) {
    window.clearTimeout(releasePopTimerId);
    releasePopTimerId = null;
  }
  boostBtnEl?.classList.remove("is-release-pop", "is-cancelled");
}

/** @param {"is-release-pop" | "is-cancelled"} cue */
function playBoostCue(cue) {
  if (!boostBtnEl) return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  if (reduced) return;
  clearReleasePop();
  void boostBtnEl.offsetWidth;
  boostBtnEl.classList.add(cue);
  releasePopTimerId = window.setTimeout(() => {
    releasePopTimerId = null;
    boostBtnEl?.classList.remove(cue);
  }, RELEASE_POP_MS);
}

/** @type {HTMLElement | null} */
let rootEl = null;

/** nipplejs Collection instance */
let nippleCollection = null;
/** nipplejs zone element */
let joyZoneEl = null;

let touchForward = 0;
let touchTurn = 0;
let boostHeld = false;
let joyActive = false;
/** @type {number | null} */
let boostPointerId = null;

/** @type {(() => void) | null} */
let onHopCb = null;
/** @type {(() => void) | null} */
let onBoostCb = null;

/** @type {HTMLElement | null} */
let boostBtnEl = null;
/** @type {HTMLElement | null} */
let hopBtnEl = null;
/** @type {ResizeObserver | null} */
let hudResizeObserver = null;
/** @type {MutationObserver | null} */
let hudMutationObserver = null;
/** @type {number | null} */
let layoutRaf = null;
let hudObserversBound = false;
/** Last nipple stick diameter applied (px); recreate when zone size drifts. */
let lastNippleSize = 0;
/** Hysteresis state for compact/landscape class toggles (avoid size thrash). */
let gtcCompact = false;
let gtcLandscape = false;

function isElementVisible(el) {
  if (!el) return false;
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

// ───── HUD layout sync ─────────────────────────────────────────────────────

/**
 * Reads the CSS zone box and returns a stick diameter that fills it.
 * @returns {number}
 */
function measureJoySize() {
  if (!joyZoneEl) return 126;
  const rect = joyZoneEl.getBoundingClientRect();
  const size = Math.round(Math.min(rect.width, rect.height));
  if (!Number.isFinite(size) || size <= 0) return 126;
  return Math.max(80, Math.min(size, 200));
}

/**
 * Measures HUD elements and sets CSS variables so controls sit above the score bar, etc.
 */
export function syncTouchLayout() {
  if (!rootEl || rootEl.style.display === "none") return;

  const vh = window.visualViewport?.height || window.innerHeight || 0;
  let bottomClearance = 0;

  const scores = document.querySelector("#hud .hud-scores");
  if (isElementVisible(scores)) {
    const rect = scores.getBoundingClientRect();
    // * Mobile score bar docks to the bottom edge — lift controls above it.
    if (rect.bottom >= vh - 28) {
      bottomClearance = Math.max(bottomClearance, rect.height + HUD_CLEARANCE_GAP);
    }
  }

  const readyBtn = document.querySelector("#hud .hud-ready-btn");
  if (isElementVisible(readyBtn)) {
    const rect = readyBtn.getBoundingClientRect();
    if (rect.bottom > vh * 0.55) {
      bottomClearance = Math.max(bottomClearance, vh - rect.top + HUD_CLEARANCE_GAP);
    }
  }

  const clearancePx = Math.round(bottomClearance);
  const prevClearance = rootEl.style.getPropertyValue("--gtc-hud-bottom-clearance");
  if (prevClearance !== `${clearancePx}px`) {
    rootEl.style.setProperty("--gtc-hud-bottom-clearance", `${clearancePx}px`);
  }

  // * Hysteresis around compact/landscape thresholds so visualViewport jitter
  // * (e.g. 638↔642) doesn't toggle CSS vars → recreate nipple every frame.
  if (!gtcCompact && vh < 620) gtcCompact = true;
  else if (gtcCompact && vh > 660) gtcCompact = false;
  const isLandscape = window.innerWidth > window.innerHeight;
  if (!gtcLandscape && isLandscape && vh < 580) gtcLandscape = true;
  else if (gtcLandscape && (!isLandscape || vh > 620)) gtcLandscape = false;
  rootEl.classList.toggle("gtc-compact", gtcCompact);
  rootEl.classList.toggle("gtc-landscape", gtcLandscape);

  // * Keep nipple stick diameter matched to the fluid CSS zone. Recreate only
  // * when idle — resizing mid-drag would drop the current pointer gesture.
  // * Require a larger delta than CSS subpixel noise.
  const nextSize = measureJoySize();
  if (!joyActive && (lastNippleSize === 0 || Math.abs(nextSize - lastNippleSize) >= 8)) {
    lastNippleSize = nextSize;
    initNippleJoystick();
    return;
  }

  // * Let nipplejs recalculate its zone bounding box after layout changes.
  nippleCollection?.reposition();
}

function scheduleLayoutSync() {
  if (layoutRaf != null) return;
  layoutRaf = requestAnimationFrame(() => {
    layoutRaf = null;
    syncTouchLayout();
  });
}

/**
 * Renders the local boost charge state onto the BOOST button (mobile HUD —
 * replaces the desktop boost meter). Pass a null fillPct to reset to idle.
 *
 * @param {number | null} fillPct 0..100 charge/cooldown fill.
 * @param {"ready" | "charging" | "charged" | "active" | "cooldown"} [state]
 * @param {boolean} [powered] The desktop meter's drift release or ram cue.
 */
export function updateBoostRing(fillPct, state = "ready", powered = false) {
  if (!boostBtnEl) return;
  const cue = fillPct != null && powered;
  const label = cue ? (state === "active" ? "RAM" : "POWER") : "BOOST";
  if (boostBtnEl.textContent !== label) {
    boostBtnEl.textContent = label;
    boostBtnEl.classList.toggle("is-powered", cue);
  }
  if (fillPct == null) {
    if (boostBtnEl.dataset.boostState) delete boostBtnEl.dataset.boostState;
    boostBtnEl.style.removeProperty("--gtc-boost-pct");
    return;
  }
  const percent = String(Math.round(fillPct));
  if (boostBtnEl.style.getPropertyValue("--gtc-boost-pct") !== percent) {
    boostBtnEl.style.setProperty("--gtc-boost-pct", percent);
  }
  if (boostBtnEl.dataset.boostState !== state) boostBtnEl.dataset.boostState = state;
}

function ensureHudObservers() {
  if (hudObserversBound) return;
  const hud = document.getElementById("hud");
  if (!hud) return;

  hudObserversBound = true;

  if (typeof ResizeObserver !== "undefined") {
    hudResizeObserver?.disconnect();
    hudResizeObserver = new ResizeObserver(scheduleLayoutSync);
    hudResizeObserver.observe(hud);

    const scores = hud.querySelector(".hud-scores");
    if (scores) hudResizeObserver.observe(scores);
  }

  if (typeof MutationObserver !== "undefined") {
    hudMutationObserver?.disconnect();
    hudMutationObserver = new MutationObserver(scheduleLayoutSync);
    for (const sel of [".hud-scores", ".hud-timer", ".hud-ready-btn"]) {
      const el = hud.querySelector(sel);
      if (el) {
        hudMutationObserver.observe(el, {
          attributes: true,
          attributeFilter: ["style"],
        });
      }
    }
  }
}

let layoutSyncBound = false;

function bindLayoutSync() {
  if (layoutSyncBound) return;
  layoutSyncBound = true;
  window.addEventListener("resize", scheduleLayoutSync, { passive: true });
  window.addEventListener("orientationchange", scheduleLayoutSync, { passive: true });
  // * resize only — scroll fires continuously and does not change control layout.
  try {
    window.visualViewport?.addEventListener("resize", scheduleLayoutSync, { passive: true });
  } catch {
    /* older engines */
  }
}

// ───── Nipplejs joystick ────────────────────────────────────────────────────

function initNippleJoystick() {
  if (!joyZoneEl) return;

  // Destroy previous instance if re-creating (e.g. orientation change / size sync).
  if (nippleCollection) {
    nippleCollection.destroy();
    nippleCollection = null;
  }

  const size = lastNippleSize > 0 ? lastNippleSize : measureJoySize();
  lastNippleSize = size;

  nippleCollection = nipplejs.create({
    zone: joyZoneEl,
    mode: "static",
    position: { left: "50%", top: "50%" },
    size,
    threshold: JOY_DEADZONE,
    color: {
      front: "#14101e",
      back: "rgba(20, 16, 30, 0.78)",
    },
    fadeTime: 150,
    restOpacity: 0.78,
  });

  nippleCollection.on("start", () => {
    joyActive = true;
    joyZoneEl?.classList.add("is-active");
    setRubberBandOffset(0, 0);
  });

  nippleCollection.on("move", (evt) => {
    const v = evt.data.vector;
    // * nipplejs vector: x=-1..1 (left..right), y=-1..1 (up..down in screen-space → positive=up)
    // * Cart steering: forward=positive=forward (up), turn=positive=left
    touchForward = v.y;
    touchTurn = -v.x;
    const rb = computeRubberBandOffset(v, evt.data.force ?? 0);
    setRubberBandOffset(rb.x, rb.y);
  });

  nippleCollection.on("end", () => {
    joyActive = false;
    touchForward = 0;
    touchTurn = 0;
    joyZoneEl?.classList.remove("is-active");
    setRubberBandOffset(0, 0);
    // * Apply any stick-size change that was deferred while the stick was held.
    scheduleLayoutSync();
  });
}

function destroyNippleJoystick() {
  if (nippleCollection) {
    nippleCollection.destroy();
    nippleCollection = null;
  }
  joyActive = false;
  touchForward = 0;
  touchTurn = 0;
}

// ───── Boost / Hop button handlers ──────────────────────────────────────────

function resetBoost() {
  boostHeld = false;
  boostPointerId = null;
  if (boostBtnEl) {
    boostBtnEl.classList.remove("is-held");
    animateTouchControlRelease(boostBtnEl);
  }
}

export function resetTouchControls() {
  // * Reset nipplejs to rest state (no active move to reset via API, just clear state).
  joyActive = false;
  touchForward = 0;
  touchTurn = 0;
  setRubberBandOffset(0, 0);
  clearReleasePop();
  resetBoost();
  updateBoostRing(null);
  if (hopBtnEl) {
    hopBtnEl.classList.remove("is-pressed");
    animateTouchControlRelease(hopBtnEl);
  }
}

// ───── Public axis / state helpers ──────────────────────────────────────────

/**
 * Returns tank-steering axes from the virtual joystick.
 * @returns {{ forward: number, turn: number }}
 */
export function getTouchAxis() {
  if (!joyActive && Math.abs(touchForward) < JOY_DEADZONE && Math.abs(touchTurn) < JOY_DEADZONE) {
    return { forward: 0, turn: 0 };
  }
  return {
    forward: Math.abs(touchForward) < JOY_DEADZONE ? 0 : touchForward,
    turn: Math.abs(touchTurn) < JOY_DEADZONE ? 0 : touchTurn,
  };
}

export function isJoystickActive() {
  return joyActive;
}

export function isBoostHeld() {
  return boostHeld;
}

// ───── Visibility ───────────────────────────────────────────────────────────

/**
 * @param {boolean} visible
 */
export function setTouchControlsVisible(visible) {
  if (!rootEl) return;
  rootEl.style.display = visible ? "block" : "none";
  if (!visible) {
    resetTouchControls();
    return;
  }
  ensureHudObservers();
  scheduleLayoutSync();
}

// ───── Boost button flash (called externally when nitro fires) ──────────────

export function flashBoostActivate() {
  if (!boostBtnEl || rootEl?.style.display === "none") return;
  animateBoostActivateFlash(boostBtnEl);
  playBoostCue("is-release-pop");
}

/** Shakes the button when a press was too short to fire. */
export function flashBoostCancel() {
  if (!boostBtnEl || rootEl?.style.display === "none") return;
  playBoostCue("is-cancelled");
}

// ───── Pointer handlers for Boost / Hop buttons ─────────────────────────────

function onBoostPointerDown(e) {
  setInputMode("touch");
  if (boostPointerId != null) return;
  e.preventDefault();
  boostPointerId = e.pointerId;
  boostHeld = true;
  const btn = e.currentTarget;
  btn.classList.add("is-held");
  animateTouchControlPress(btn, { variant: "boost" });
  btn.setPointerCapture(e.pointerId);
  onBoostCb?.();
}

function onBoostPointerEnd(e) {
  if (e.pointerId !== boostPointerId) return;
  e.preventDefault();
  try {
    e.currentTarget.releasePointerCapture(e.pointerId);
  } catch {
    // Pointer may already be released.
  }
  const btn = e.currentTarget;
  btn.classList.remove("is-held");
  animateTouchControlRelease(btn);
  resetBoost();
}

function onHopPointerDown(e) {
  setInputMode("touch");
  e.preventDefault();
  const btn = e.currentTarget;
  btn.classList.add("is-pressed");
  animateTouchControlPress(btn, { variant: "hop" });
  window.setTimeout(() => {
    btn.classList.remove("is-pressed");
    animateTouchControlRelease(btn);
  }, 140);
  onHopCb?.();
}

// ───── CSS injection ────────────────────────────────────────────────────────

function injectTouchStyles() {
  if (document.getElementById("game-touch-styles")) return;

  const style = document.createElement("style");
  style.id = "game-touch-styles";
  style.textContent = `
    #game-touch-controls {
      --gtc-joy-size: clamp(124px, 27vmin, 160px);
      --gtc-btn-w: clamp(96px, 24vw, 118px);
      --gtc-btn-h: clamp(52px, 12.5vw, 60px);
      --gtc-btn-gap: clamp(10px, 2.5vw, 14px);
      --gtc-edge: clamp(14px, 3.5vw, 22px);
      --gtc-safe-top: env(safe-area-inset-top, 0px);
      --gtc-safe-right: env(safe-area-inset-right, 0px);
      --gtc-safe-bottom: env(safe-area-inset-bottom, 0px);
      --gtc-safe-left: env(safe-area-inset-left, 0px);
      --gtc-hud-bottom-clearance: 0px;
      --gtc-bottom-offset: calc(var(--gtc-edge) + var(--gtc-safe-bottom) + var(--gtc-hud-bottom-clearance));

      position: fixed;
      inset: 0;
      z-index: 19990; /* Band table: hud.css, next to the #hud rule. */
      pointer-events: none;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
    }

    #game-touch-controls.gtc-compact {
      --gtc-joy-size: clamp(108px, 24vmin, 132px);
      --gtc-btn-w: clamp(88px, 22vw, 104px);
      --gtc-btn-h: clamp(46px, 11vw, 54px);
      --gtc-edge: clamp(10px, 2.8vw, 16px);
    }

    #game-touch-controls.gtc-landscape {
      --gtc-joy-size: clamp(96px, 20vmin, 116px);
      --gtc-btn-h: clamp(42px, 9vw, 50px);
      --gtc-btn-gap: 8px;
    }

    /* nipplejs zone — positioned in the same spot as the old custom joystick */
    #game-touch-controls .gtc-nipple-zone {
      position: absolute;
      left: calc(var(--gtc-edge) + var(--gtc-safe-left));
      bottom: var(--gtc-bottom-offset);
      width: var(--gtc-joy-size);
      height: var(--gtc-joy-size);
      pointer-events: auto;
      touch-action: none;
    }

    /* ── nipplejs Fight Night slab overrides (TOUCH-SLAB-1: zero backdrop-filter) ── */

    /* Outer circle (back) — opaque ink slab with hard extrude + rubber-band spring */
    #game-touch-controls .gtc-nipple-zone .joystick .back {
      background: rgba(20, 16, 30, 0.78) !important;
      border: 2px solid rgba(34, 230, 255, 0.45);
      box-shadow:
        3px 3px 0 var(--color-ink-deep, #08050f),
        inset 0 1px 0 rgba(255, 255, 255, 0.08);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      transform: translate3d(var(--gtc-rb-x, 0px), var(--gtc-rb-y, 0px), 0);
      transition: transform 240ms cubic-bezier(0.22, 1.4, 0.36, 1), border-color 120ms ease;
      will-change: transform;
    }

    /* Outer circle active — crisp cyan edge, fast thumb tracking */
    #game-touch-controls .gtc-nipple-zone.is-active .joystick .back {
      background: rgba(20, 16, 30, 0.88) !important;
      border-color: var(--color-cyan, #22e6ff);
      box-shadow:
        3px 3px 0 var(--color-ink-deep, #08050f),
        inset 0 0 0 1px rgba(34, 230, 255, 0.28);
      transition: transform 40ms linear, border-color 80ms ease;
    }

    /* Inner thumb (front) — crisp ink puck with magenta accent rim */
    #game-touch-controls .gtc-nipple-zone .joystick .front {
      background: var(--color-ink, #14101e) !important;
      border: 2px solid var(--color-magenta, #ff2bd6);
      box-shadow:
        2px 2px 0 var(--color-ink-deep, #08050f),
        inset 0 2px 0 rgba(255, 255, 255, 0.14);
    }

    /* Inner thumb active — sticker-white border pop */
    #game-touch-controls .gtc-nipple-zone.is-active .joystick .front {
      border-color: var(--color-sticker-white, #f2ede4);
      box-shadow:
        2px 2px 0 var(--color-ink-deep, #08050f),
        inset 0 0 0 2px rgba(34, 230, 255, 0.35);
    }

    /* Boost / Hop action buttons — Fight Night slabs (no blur) */
    #game-touch-controls .gtc-btns {
      position: absolute;
      right: calc(var(--gtc-edge) + var(--gtc-safe-right));
      bottom: var(--gtc-bottom-offset);
      display: grid;
      gap: var(--gtc-btn-gap);
      pointer-events: auto;
    }

    #game-touch-controls .gtc-btn {
      width: var(--gtc-btn-w);
      height: var(--gtc-btn-h);
      border-radius: var(--radius-sm, 8px);
      border: 2px solid rgba(255, 255, 255, 0.22);
      background: var(--color-ink, #14101e);
      color: var(--color-sticker-white, #f2ede4);
      font-family: var(--ui, "Russo One", sans-serif);
      font-size: clamp(11px, 2.8vw, 13px);
      font-weight: 400;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      box-shadow: var(--slab-shadow, 3px 3px 0 #08050f, inset 0 1px 0 rgba(255, 255, 255, 0.07));
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      touch-action: none;
      transition:
        transform 110ms var(--ease-slap, cubic-bezier(0.1, 0.9, 0.2, 1)),
        background-color 80ms ease,
        border-color 80ms ease,
        box-shadow 110ms var(--ease-slap, cubic-bezier(0.1, 0.9, 0.2, 1));
    }

    #game-touch-controls .gtc-btn--boost {
      position: relative;
      isolation: isolate;
      overflow: hidden;
      border-color: var(--color-cyan, #22e6ff);
      color: var(--color-cyan, #22e6ff);
    }

    /* Boost charge fill — the desktop meter's state grammar rendered where the
       thumb already rests: cyan=ready, yellow=charging, white/yellow=charged,
       magenta=cooldown. Driven by updateBoostRing(). */
    #game-touch-controls .gtc-btn--boost::before {
      content: "";
      position: absolute;
      inset: 0;
      z-index: -1;
      width: calc(var(--gtc-boost-pct, 100) * 1%);
      background: var(--gtc-boost-color, rgba(34, 230, 255, 0.22));
      transition: width 60ms linear;
      pointer-events: none;
    }
    #game-touch-controls .gtc-btn--boost[data-boost-state="charging"] {
      --gtc-boost-color: rgba(255, 229, 61, 0.34);
      border-color: var(--color-yellow, #ffe53d);
      color: var(--color-sticker-white, #f2ede4);
      transform: translate(2px, 2px) scale(0.95);
      box-shadow: var(--slab-shadow-pressed, 1px 1px 0 #08050f, inset 0 1px 0 rgba(255, 255, 255, 0.07));
    }
    #game-touch-controls .gtc-btn--boost[data-boost-state="charged"] {
      --gtc-boost-color: rgba(255, 229, 61, 0.52);
      border-color: var(--color-sticker-white, #f2ede4);
      color: var(--color-sticker-white, #f2ede4);
      transform: translate(2px, 2px) scale(0.96);
      animation: gtcBoostCharged 360ms ease-in-out infinite alternate;
    }
    #game-touch-controls .gtc-btn--boost[data-boost-state="active"] {
      --gtc-boost-color: rgba(255, 201, 64, 0.42);
    }
    #game-touch-controls .gtc-btn--boost[data-boost-state="cooldown"] {
      --gtc-boost-color: rgba(255, 43, 214, 0.22);
      border-color: rgba(255, 43, 214, 0.45);
      color: rgba(242, 237, 228, 0.65);
    }
    #game-touch-controls .gtc-btn--boost.is-release-pop {
      animation: gtcBoostReleasePop 200ms cubic-bezier(0.22, 1.45, 0.36, 1) both;
    }
    #game-touch-controls .gtc-btn--boost.is-cancelled {
      animation: gtcBoostCancelled 200ms ease-out both;
    }
    @keyframes gtcBoostCancelled {
      0%, 100% { transform: translateX(0); }
      25%      { transform: translateX(-5px); }
      65%      { transform: translateX(4px); }
    }
    @keyframes gtcBoostCharged {
      from { filter: brightness(1); }
      to   { filter: brightness(1.38); }
    }
    @keyframes gtcBoostReleasePop {
      0%   { transform: scale(0.95); }
      55%  { transform: scale(1.12); }
      100% { transform: scale(1); }
    }
    @media (prefers-reduced-motion: reduce) {
      #game-touch-controls .gtc-btn--boost[data-boost-state="charged"],
      #game-touch-controls .gtc-btn--boost.is-cancelled,
      #game-touch-controls .gtc-btn--boost.is-release-pop {
        animation: none;
      }
      #game-touch-controls .gtc-btn--boost[data-boost-state="charging"],
      #game-touch-controls .gtc-btn--boost[data-boost-state="charged"] {
        transform: translate(2px, 2px);
      }
      #game-touch-controls .gtc-nipple-zone .joystick .back {
        transform: none !important;
        transition: none;
      }
    }

    #game-touch-controls .gtc-btn--hop {
      border-color: var(--color-magenta, #ff2bd6);
      color: var(--color-sticker-white, #f2ede4);
    }

    #game-touch-controls .gtc-btn.is-held {
      transform: translate(2px, 2px);
      border-color: var(--color-cyan, #22e6ff);
      box-shadow: var(--slab-shadow-pressed, 1px 1px 0 #08050f, inset 0 1px 0 rgba(255, 255, 255, 0.07));
    }

    #game-touch-controls .gtc-btn--hop.is-pressed {
      transform: translate(2px, 2px);
      background: color-mix(in oklch, var(--color-ink, #14101e), var(--color-magenta, #ff2bd6) 24%);
      border-color: var(--color-sticker-white, #f2ede4);
      box-shadow: var(--slab-shadow-pressed, 1px 1px 0 #08050f, inset 0 1px 0 rgba(255, 255, 255, 0.07));
    }

    @media (max-width: 380px) {
      #game-touch-controls {
        --gtc-btn-w: clamp(84px, 25vw, 96px);
      }
    }

    /* Short landscape — Pass 3 contract max-height: 600; keep thumbs compact. */
    @media (max-height: 600px) and (orientation: landscape) {
      #game-touch-controls {
        --gtc-joy-size: clamp(88px, 18vmin, 108px);
        --gtc-btn-w: clamp(80px, 18vw, 100px);
        --gtc-btn-h: clamp(40px, 8.5vw, 48px);
        --gtc-btn-gap: 6px;
        --gtc-edge: clamp(8px, 2vw, 14px);
      }
    }

    /* Desktop: never show touch layer (keyboard unchanged). */
    @media (pointer: fine) and (hover: hover) {
      #game-touch-controls { display: none !important; }
    }
  `;
  document.head.appendChild(style);
}

// ───── Setup ────────────────────────────────────────────────────────────────

/**
 * Creates on-screen touch controls and wires nipplejs joystick + pointer handlers.
 * @param {{ onHop?: () => void, onBoost?: () => void }} callbacks
 */
export function setupTouchControls(callbacks = {}) {
  onHopCb = callbacks.onHop ?? null;
  onBoostCb = callbacks.onBoost ?? null;

  injectTouchStyles();

  if (rootEl) return;

  rootEl = document.createElement("div");
  rootEl.id = "game-touch-controls";
  rootEl.setAttribute("aria-hidden", "true");
  rootEl.style.display = "none";

  // * nipplejs zone — replaces the old custom gtc-joy element
  joyZoneEl = document.createElement("div");
  joyZoneEl.className = "gtc-nipple-zone";
  rootEl.appendChild(joyZoneEl);

  // * Boost / Hop action buttons
  const btns = document.createElement("div");
  btns.className = "gtc-btns";

  const boostBtn = document.createElement("button");
  boostBtn.type = "button";
  boostBtn.className = "gtc-btn gtc-btn--boost";
  boostBtn.textContent = "BOOST";
  boostBtn.setAttribute("aria-label", "Boost");
  boostBtnEl = boostBtn;
  boostBtn.addEventListener("pointerdown", onBoostPointerDown, { passive: false });
  boostBtn.addEventListener("pointerup", onBoostPointerEnd, { passive: false });
  boostBtn.addEventListener("pointercancel", onBoostPointerEnd, { passive: false });

  const hopBtn = document.createElement("button");
  hopBtn.type = "button";
  hopBtn.className = "gtc-btn gtc-btn--hop";
  hopBtn.textContent = "HOP";
  hopBtn.setAttribute("aria-label", "Hop");
  hopBtnEl = hopBtn;
  hopBtn.addEventListener("pointerdown", onHopPointerDown, { passive: false });

  btns.appendChild(boostBtn);
  btns.appendChild(hopBtn);

  rootEl.appendChild(btns);
  document.body.appendChild(rootEl);

  // * Initialize nipplejs AFTER the zone is in the DOM.
  initNippleJoystick();

  bindLayoutSync();
  window.addEventListener("touchstart", () => setInputMode("touch"), { passive: true });
  window.addEventListener("blur", resetTouchControls);
}
