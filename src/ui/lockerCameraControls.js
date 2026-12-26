/**
 * lockerCameraControls.js — buttons, drag, scroll, pinch and controller for the
 * Customize camera. All of them move one LockerCamera.
 */

const TURN_STEP = Math.PI / 4;
const ZOOM_STEP = 1.25;
/** A press this long starts moving continuously. Anything shorter is one step. */
const HOLD_MS = 240;
const DRAG_YAW = 0.012;
const DRAG_PITCH = 0.007;

/**
 * @param {{
 *   root: HTMLElement,
 *   holder: HTMLElement,
 *   view: () => import("./lockerCamera.js").LockerCamera | null | undefined,
 *   reset: () => void,
 * }} options
 */
export function wireLockerCamera({ root, holder, view, reset }) {
  /** @type {Array<() => void>} */
  const cleanups = [];
  /** @type {Array<() => void>} */
  const stopHolders = [];
  /**
   * @param {EventTarget} target
   * @param {string} type
   * @param {EventListenerOrEventListenerObject} listener
   * @param {AddEventListenerOptions | boolean} [opts]
   */
  const listen = (target, type, listener, opts) => {
    target.addEventListener(type, listener, opts);
    cleanups.push(() => target.removeEventListener(type, listener, opts));
  };

  for (const button of root.querySelectorAll("[data-yaw],[data-zoom]")) {
    if (!(button instanceof HTMLElement)) continue;
    const yaw = Number(button.dataset.yaw ?? 0);
    const zoom = Number(button.dataset.zoom ?? 0);
    let timer = 0;
    let held = false;
    let suppressClick = false;
    const stop = (fromPointerUp = false) => {
      clearTimeout(timer);
      timer = 0;
      if (held) {
        held = false;
        suppressClick = fromPointerUp;
        view()?.hold();
      } else if (!fromPointerUp) {
        suppressClick = false;
      }
    };
    stopHolders.push(() => stop(false));
    listen(button, "pointerdown", e => {
      if (/** @type {PointerEvent} */ (e).button) return;
      held = false;
      suppressClick = false;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        held = true;
        view()?.hold({ yaw, zoom });
      }, HOLD_MS);
    });
    listen(button, "pointerup", () => stop(true));
    listen(button, "pointerleave", () => stop(false));
    listen(button, "pointercancel", () => stop(false));
    // A long touch opens a menu on phones and would swallow the release.
    listen(button, "contextmenu", e => e.preventDefault());
    listen(button, "click", e => {
      // The click that ends a hold is not another step. Keyboard and controller clicks have no detail.
      if (suppressClick) {
        suppressClick = false;
        if (/** @type {MouseEvent} */ (e).detail) return;
      }
      view()?.move({ yaw: yaw * TURN_STEP, zoom: ZOOM_STEP ** zoom });
    });
  }
  const resetButton = root.querySelector("[data-view-reset]");
  if (resetButton) listen(resetButton, "click", () => reset());

  /** @type {Map<number, { x: number, y: number }>} */
  const fingers = new Map();
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  let flick = 0;
  let lastMove = 0;
  listen(holder, "pointerdown", e => {
    const pe = /** @type {PointerEvent} */ (e);
    if (pe.button) return;
    fingers.set(pe.pointerId, { x: pe.clientX, y: pe.clientY });
    try {
      holder.setPointerCapture(pe.pointerId);
    } catch {
      // Synthetic or detached pointers can throw NotFoundError on capture.
    }
    flick = 0;
    lastMove = pe.timeStamp;
  });
  listen(holder, "pointermove", e => {
    const pe = /** @type {PointerEvent} */ (e);
    const finger = fingers.get(pe.pointerId);
    if (!finger) return;
    const dx = pe.clientX - finger.x;
    const dy = pe.clientY - finger.y;
    const before = fingers.size === 2 ? spread() : 0;
    finger.x = pe.clientX;
    finger.y = pe.clientY;
    if (fingers.size === 2) {
      const after = spread();
      if (before > 0 && after > 0) view()?.move({ zoom: after / before, follow: true });
      return;
    }
    if (fingers.size > 1) return;
    const yaw = dx * DRAG_YAW;
    view()?.move({ yaw, pitch: dy * DRAG_PITCH, follow: true });
    const dt = Math.max(pe.timeStamp - lastMove, 1) / 1000;
    flick += (yaw / dt - flick) * (1 - Math.exp(-dt / 0.04));
    lastMove = pe.timeStamp;
  });
  const lift = e => {
    const pe = /** @type {PointerEvent} */ (e);
    if (!fingers.delete(pe.pointerId)) return;
    // Coast only if the pointer was still moving when it let go.
    if (pe.type === "pointerup" && !fingers.size && flick && pe.timeStamp - lastMove < 60) view()?.release(flick);
    flick = 0;
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) listen(holder, type, lift);
  listen(holder, "dblclick", () => reset());
  listen(holder, "wheel", e => {
    const we = /** @type {WheelEvent} */ (e);
    we.preventDefault();
    // Firefox can report lines instead of pixels.
    const pixels = we.deltaY * (we.deltaMode ? 33 : 1);
    view()?.move({ zoom: Math.exp(-Math.max(-150, Math.min(150, pixels)) * 0.0016) });
  }, { passive: false });

  listen(root, "locker-camera", e => {
    if (!(e instanceof CustomEvent)) return;
    const { yaw, pitch, zoom, reset: home, dt } = e.detail;
    if (home) reset();
    else if (yaw || pitch || zoom) {
      view()?.move({ yaw: yaw * 3 * dt, pitch: pitch * 1.6 * dt, zoom: Math.exp(zoom * 1.3 * dt), follow: true });
    }
  });

  const stop = () => {
    for (const stopHold of stopHolders) stopHold();
    fingers.clear();
    flick = 0;
  };
  listen(window, "blur", stop);

  return {
    stop,
    dispose() {
      stop();
      while (cleanups.length > 0) cleanups.pop()?.();
    },
  };
}
