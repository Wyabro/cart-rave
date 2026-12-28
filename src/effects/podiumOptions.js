/**
 * Independent review toggles for the live podium lighting and optical tilt-shift.
 *
 * Defaults ship both effects enabled (`lighting: "wash"`, `tiltShift: true`).
 * Query parameters allow matched A/B comparisons without rebuilding:
 *   ?podiumLighting=legacy|wash
 *   ?podiumTiltShift=0|1
 */

/** @typedef {"wash" | "legacy"} PodiumLightingMode */

/**
 * @typedef {object} PodiumOptions
 * @property {PodiumLightingMode} lighting
 * @property {boolean} tiltShift
 */

/** @type {Partial<PodiumOptions> | null} */
let override = null;

/**
 * Parses URL query flags safely in browser and headless test environments.
 * @param {string | null | undefined} [search]
 * @returns {PodiumOptions}
 */
export function parsePodiumOptions(search) {
  const query = search ?? (typeof window !== "undefined" ? window.location?.search ?? "" : "");
  const params = new URLSearchParams(query);
  const rawLight = (params.get("podiumLighting") ?? "").trim().toLowerCase();
  /** @type {PodiumLightingMode} */
  const lighting = rawLight === "legacy" || rawLight === "cones" || rawLight === "baseline" ? "legacy" : "wash";
  const rawTilt = (params.get("podiumTiltShift") ?? "").trim().toLowerCase();
  const tiltShift = rawTilt !== "0" && rawTilt !== "false" && rawTilt !== "off";
  return { lighting, tiltShift };
}

/**
 * Returns active podium visual options, applying any programmatic test override.
 * @returns {PodiumOptions}
 */
export function getPodiumOptions() {
  const parsed = parsePodiumOptions();
  if (!override) return parsed;
  return {
    lighting: override.lighting ?? parsed.lighting,
    tiltShift: override.tiltShift ?? parsed.tiltShift,
  };
}

/**
 * Overrides podium options for unit tests or programmatic inspection.
 * Pass `null` to restore URL-driven defaults.
 * @param {Partial<PodiumOptions> | null} next
 */
export function setPodiumOptionsOverride(next) {
  override = next ? { ...next } : null;
}
