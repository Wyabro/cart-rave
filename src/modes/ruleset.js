// ruleset.js — which match rules this client will play the next round under.
//
// Only Solo accepts a URL choice. Friends reads Party's selection in gameBoot.
// A new round latches the URL choice at GO.
// Not caching it here keeps Solo → Quickplay → Solo navigation from reusing a stale room rule.

import { DEFAULT_RULESET, resolveRulesetFromSearch } from "../../shared/rulesets.js";
import { getCupMatch } from "../progression/shiftCups.js";

// Local Solo study only. Keep the shared rule IDs and Party allowlist unchanged.
export function canPlayCheckout(levelId) {
  return levelId === "classicRecord" && typeof window !== "undefined"
    && (["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
      || (window.location.protocol === "app:" && window.location.host === "cart-clash"));
}

/**
 * Resolve local rules. The URL never controls shared rooms.
 *
 * @param {"solo" | "friends" | "quickplay" | "testdrive" | string} sessionMode
 * @param {string} [levelId] Loaded arena, or the Solo menu selection.
 * @returns {import("../../shared/rulesets.js").RulesetId | "checkoutRush"}
 */
export function getActiveRulesetId(sessionMode, levelId = "") {
  if (sessionMode !== "solo") return DEFAULT_RULESET;
  const cup = getCupMatch();
  if (cup) return cup.rules;
  const search = typeof window !== "undefined" ? window.location.search : "";
  if (canPlayCheckout(levelId) && new URLSearchParams(search).get("rules") === "checkoutRush") {
    return "checkoutRush";
  }
  return resolveRulesetFromSearch(search) ?? DEFAULT_RULESET;
}
