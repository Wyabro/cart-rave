// ruleset.js — which match rules this client will play the next round under.
//
// WAVE 1 (Solo): a local URL flag, `?rules=blueLight` — the same one-line playtest entry
// point `?level=` uses. Shared rooms always resolve to Classic until the room picker and
// host-owned wire state land; a client URL must never change Quickplay or Friends scoring.
//
// The URL is read only when a new round latches its rules in blueLightSpecial.startRound.
// Not caching it here keeps Solo → Quickplay → Solo navigation from reusing a stale room rule.

import { DEFAULT_RULESET, resolveRulesetFromSearch } from "../../shared/rulesets.js";

/**
 * Resolve the next round's rules for this session. The Solo URL flag is a local prototype
 * control only; shared rooms fail closed to Classic regardless of either player's URL.
 *
 * @param {"solo" | "friends" | "quickplay" | "testdrive" | string} sessionMode
 * @returns {import("../../shared/rulesets.js").RulesetId}
 */
export function getActiveRulesetId(sessionMode) {
  if (sessionMode !== "solo") return DEFAULT_RULESET;
  const search = typeof window !== "undefined" ? window.location.search : "";
  return resolveRulesetFromSearch(search) ?? DEFAULT_RULESET;
}
