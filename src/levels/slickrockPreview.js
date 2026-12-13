import { Vector3 } from "three";

export const SLICKROCK_SUN_DIR = Object.freeze(new Vector3(-58, 56, 46).normalize());
export const SLICKROCK_FOG_COLOR = 0xb6cee0;
// Match prop fog to the clear rock foreground. Only the far rim loses contrast.
export const SLICKROCK_FOG_DENSITY = 0.00078;
export const SLICKROCK_AERIAL = Object.freeze({ linear: 0.00004, quad: 0.00058, dustBoost: 1.08, near: 65 });

/** Local Solo preview uses the test arena slot so public arena IDs stay stable. */
function isPreviewRoom(room) {
  if (!import.meta.env.DEV || typeof location === "undefined") return false;
  return ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    && new URLSearchParams(location.search).get("room") === room;
}

export function isSlickrockPreview() { return isPreviewRoom("soloSlickrock"); }
export function isCheckoutPreview() { return isPreviewRoom("soloCheckout"); }
