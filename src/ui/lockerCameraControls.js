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
  for (const button of root.querySelectorAll("[data-yaw],[data-zoom]")) {
    if (!(button instanceof HTMLElement)) continue;
    const yaw = Number(button.dataset.yaw ?? 0);
    const zoom = Number(button.dataset.zoom ?? 0);
    let timer = 0;
    let held = false;
    const stop = () => {
      clearTimeout(timer);
      if (held) view()?.hold();
    };
    button.addEventListener("pointerdown", e => {
      if (e.button) return;
      held = false;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        held = true;
        view()?.hold({ yaw, zoom });
      }, HOLD_MS);
    });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) button.addEventListener(type, stop);
    // A long touch opens a menu on phones and would swallow the release.
    button.addEventListener("contextmenu", e => e.preventDefault());
    button.addEventListener("click", e => {
      // The click that ends a hold is not another step. Keyboard and controller clicks have no detail.
      if (held && e.detail) {
        held = false;
        return;
      }
      view()?.move({ yaw: yaw * TURN_STEP, zoom: ZOOM_STEP ** zoom });
    });
  }
  root.querySelector("[data-view-reset]")?.addEventListener("click", () => reset());

  /** @type {Map<number, { x: number, y: number }>} */
  const fingers = new Map();
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  let flick = 0;
  let lastMove = 0;
  holder.addEventListener("pointerdown", e => {
    if (e.button) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    holder.setPointerCapture(e.pointerId);
    flick = 0;
    lastMove = e.timeStamp;
  });
  holder.addEventListener("pointermove", e => {
    const finger = fingers.get(e.pointerId);
    if (!finger) return;
    const dx = e.clientX - finger.x;
    const dy = e.clientY - finger.y;
    const before = fingers.size === 2 ? spread() : 0;
    finger.x = e.clientX;
    finger.y = e.clientY;
    if (before) {
      view()?.move({ zoom: spread() / before, follow: true });
      return;
    }
    if (fingers.size > 1) return;
    const yaw = dx * DRAG_YAW;
    view()?.move({ yaw, pitch: dy * DRAG_PITCH, follow: true });
    const dt = Math.max(e.timeStamp - lastMove, 1) / 1000;
    flick += (yaw / dt - flick) * 0.4;
    lastMove = e.timeStamp;
  });
  const lift = e => {
    if (!fingers.delete(e.pointerId)) return;
    // Coast only if the pointer was still moving when it let go.
    if (e.type === "pointerup" && !fingers.size && flick && e.timeStamp - lastMove < 60) view()?.release(flick);
    flick = 0;
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) holder.addEventListener(type, lift);
  holder.addEventListener("dblclick", () => reset());
  holder.addEventListener("wheel", e => {
    e.preventDefault();
    // Firefox can report lines instead of pixels.
    const pixels = e.deltaY * (e.deltaMode ? 33 : 1);
    view()?.move({ zoom: Math.exp(-Math.max(-150, Math.min(150, pixels)) * 0.0016) });
  }, { passive: false });

  root.addEventListener("locker-camera", e => {
    if (!(e instanceof CustomEvent)) return;
    const { yaw, pitch, zoom, reset: home, dt } = e.detail;
    if (home) reset();
    else if (yaw || pitch || zoom) {
      view()?.move({ yaw: yaw * 3 * dt, pitch: pitch * 1.6 * dt, zoom: Math.exp(zoom * 1.3 * dt), follow: true });
    }
  });
}
