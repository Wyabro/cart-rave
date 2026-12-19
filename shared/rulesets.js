// rulesets.js — the match-rules identifier (ROADMAP MODE-01).
//
// A ruleset is *how a round is scored* — separate from the session (solo / friends /
// quickplay) and the arena. Classic is the ring-out rules the game has always shipped;
// Blue Light Special scores a movable floor zone instead. See src/modes/README.md.
//
// Pure data + normalizers so the client, the Worker and the tests agree on the ids.
// Unknown ids normalize to Classic: an old or hostile client can never invent a ruleset.

/** @typedef {"classic" | "blueLightSpecial"} RulesetId */

/** @type {Readonly<Record<RulesetId, Readonly<{ id: RulesetId, displayName: string }>>>} */
export const RULESETS = Object.freeze({
  classic: Object.freeze({ id: "classic", displayName: "Classic" }),
  blueLightSpecial: Object.freeze({ id: "blueLightSpecial", displayName: "Blue Light Special" }),
});

/** The ruleset every existing room, quickplay shard and old client gets. */
export const DEFAULT_RULESET = /** @type {RulesetId} */ ("classic");

/**
 * Short playtest spellings (`?rules=blueLight`). Lower-cased keys; never used on the wire.
 * @type {Readonly<Record<string, RulesetId>>}
 */
const RULESET_ALIASES = Object.freeze({
  bluelight: "blueLightSpecial",
  bls: "blueLightSpecial",
});

/**
 * Accepts a raw wire / storage / URL value and returns a real ruleset id.
 * Unknown, empty or non-string → Classic (fail closed, never throw).
 * @param {unknown} raw
 * @returns {RulesetId}
 */
export function normalizeRulesetId(raw) {
  if (typeof raw !== "string") return DEFAULT_RULESET;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_RULESET;
  const lower = trimmed.toLowerCase();
  for (const id of Object.keys(RULESETS)) {
    if (id.toLowerCase() === lower) return /** @type {RulesetId} */ (id);
  }
  if (Object.hasOwn(RULESET_ALIASES, lower)) return RULESET_ALIASES[lower];
  return DEFAULT_RULESET;
}

/**
 * Ruleset requested by a URL search string (`?rules=blueLight`), or null when absent.
 * Same idea as `?level=` — a local playtest entry point until the room picker lands.
 * @param {string} search `window.location.search`
 * @returns {RulesetId | null}
 */
export function resolveRulesetFromSearch(search) {
  if (typeof search !== "string" || search.length === 0) return null;
  const params = new URLSearchParams(search);
  const raw = params.get("rules");
  if (raw == null || raw.trim() === "") return null;
  return normalizeRulesetId(raw);
}
