import { Vector3 } from "three";

export const SLICKROCK_SUN_DIR = Object.freeze(new Vector3(-58, 56, 46).normalize());
export const SLICKROCK_FOG_COLOR = 0xb6cee0;
/**
 * `FogExp2` rate for the level's *props only* — cacti, carts, road posts, the highliner and
 * the distant jeeps. Weathered rock is not fogged at all: [`weather()`](./slickrockArt.js)
 * sets `material.fog = false` on every rock material and applies `SLICKROCK_AERIAL`
 * in-shader instead, because the haze needs a dust term per-vertex height and a horizon
 * melt that scene fog cannot express. Rock is therefore the shader's job and this rate only
 * has to keep props *close to* the rock they stand on. At the old 0.00085 a 300 m jeep
 * faded 5.7% against its mesa's 31% and read as a dark speck on a hazed slab; 0.0018 puts
 * it at 25.8%, inside a few percent of the rock.
 */
export const SLICKROCK_FOG_DENSITY = 0.0018;
/**
 * Aerial-perspective optical depth for the canyon: `haze = 1 - exp(-(d*linear + (d*quad)^2))`
 * where `d` is metres past `near`. Two terms because one cannot do the job: a pure linear
 * falloff hazed the 250 m inner escarpment 27% and washed the arena's own walls (floors
 * +15…+30 luma, contrast −38), while a pure quadratic is what shipped before and left the
 * 100 m and 400 m tiers at the same value (2.5% vs 13%) so the horizon read as one plane.
 * With these values a surface carries 2.2% haze at 100 m, 11.2% at 300 m and 39.6% at 700 m
 * — clean near field, monotone depth separation, and the 700-1500 m melt in the shader
 * takes the outermost ring the rest of the way to the sky. `dustBoost` thickens the air of
 * the gorge floor, where the haze hue also swings warm.
 */
export const SLICKROCK_AERIAL = Object.freeze({ linear: 0.00018, quad: 0.0009, dustBoost: 1.16, near: 12 });

/** Local Solo preview uses the test arena slot so public arena IDs stay stable. */
function isPreviewRoom(room) {
  if (!import.meta.env.DEV || typeof location === "undefined") return false;
  return ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    && new URLSearchParams(location.search).get("room") === room;
}

export function isSlickrockPreview() { return isPreviewRoom("soloSlickrock"); }
export function isCheckoutPreview() { return isPreviewRoom("soloCheckout"); }
