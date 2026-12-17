// ruleset.js — which match rules this client will play the next round under.
//
// Only Solo accepts a URL choice. Friends reads Party's selection in gameBoot.
// The URL is read only when a new round latches its rules in blueLightSpecial.startRound.
// Not caching it here keeps Solo → Quickplay → Solo navigation from reusing a stale room rule.

import { DEFAULT_RULESET, resolveRulesetFromSearch } from "../../shared/rulesets.js";

/**
 * Resolve local rules. The URL never controls shared rooms.
 *
 * @param {"solo" | "friends" | "quickplay" | "testdrive" | string} sessionMode
 * @returns {import("../../shared/rulesets.js").RulesetId}
 */
export function getActiveRulesetId(sessionMode) {
  if (sessionMode !== "solo") return DEFAULT_RULESET;
  const search = typeof window !== "undefined" ? window.location.search : "";
  return resolveRulesetFromSearch(search) ?? DEFAULT_RULESET;
}
