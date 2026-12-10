import { Vector3 } from "three";

export const SLICKROCK_SUN_DIR = Object.freeze(new Vector3(-58, 56, 46).normalize());
export const SLICKROCK_FOG_COLOR = 0xb6cee0;
export const SLICKROCK_FOG_DENSITY = 0.00085;

/** Local Solo preview uses the test arena slot so public arena IDs stay stable. */
export function isSlickrockPreview() {
  if (!import.meta.env.DEV || typeof location === "undefined") return false;
  return ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    && new URLSearchParams(location.search).get("room") === "soloSlickrock";
}
