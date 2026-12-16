// @vitest-environment happy-dom
// rulesets.test.js — MODE-01 ruleset ids: the client, the Worker and the URL all read the
// same normalizer, so an unknown or hostile value must fail closed to Classic.

import { describe, it, expect } from "vitest";
import {
  DEFAULT_RULESET,
  RULESETS,
  normalizeRulesetId,
  resolveRulesetFromSearch,
} from "../../shared/rulesets.js";
import { getActiveRulesetId } from "../../src/modes/ruleset.js";

describe("normalizeRulesetId", () => {
  it("accepts every listed id, case-insensitively", () => {
    for (const id of Object.keys(RULESETS)) {
      expect(normalizeRulesetId(id)).toBe(id);
      expect(normalizeRulesetId(id.toUpperCase())).toBe(id);
      expect(normalizeRulesetId(`  ${id}  `)).toBe(id);
    }
  });

  it("accepts the short playtest spelling used in ?rules=", () => {
    expect(normalizeRulesetId("blueLight")).toBe("blueLightSpecial");
    expect(normalizeRulesetId("bls")).toBe("blueLightSpecial");
  });

  it("fails closed to Classic for unknown or malformed values", () => {
    expect(DEFAULT_RULESET).toBe("classic");
    expect(normalizeRulesetId("bogus")).toBe("classic");
    expect(normalizeRulesetId("")).toBe("classic");
    expect(normalizeRulesetId(null)).toBe("classic");
    expect(normalizeRulesetId(42)).toBe("classic");
    expect(normalizeRulesetId({ id: "blueLightSpecial" })).toBe("classic");
  });
});

describe("resolveRulesetFromSearch", () => {
  it("reads ?rules= from a location search string", () => {
    expect(resolveRulesetFromSearch("?rules=blueLight")).toBe("blueLightSpecial");
    expect(resolveRulesetFromSearch("?room=solo&rules=blueLightSpecial&level=zanzibar")).toBe(
      "blueLightSpecial",
    );
  });

  it("returns null when the parameter is absent or empty", () => {
    expect(resolveRulesetFromSearch("")).toBeNull();
    expect(resolveRulesetFromSearch("?room=solo")).toBeNull();
    expect(resolveRulesetFromSearch("?rules=")).toBeNull();
    expect(resolveRulesetFromSearch("?rules=%20")).toBeNull();
  });

  it("falls back to Classic for an unknown value rather than null", () => {
    expect(resolveRulesetFromSearch("?rules=nope")).toBe("classic");
  });
});

describe("session isolation", () => {
  it("allows the URL prototype flag only in Solo and never reuses it in shared rooms", () => {
    window.history.replaceState({}, "", "/?room=soloA&rules=blueLight");
    expect(getActiveRulesetId("solo")).toBe("blueLightSpecial");

    window.history.replaceState({}, "", "/?room=quickplay&rules=blueLight");
    expect(getActiveRulesetId("quickplay")).toBe("classic");
    expect(getActiveRulesetId("friends")).toBe("classic");
    expect(getActiveRulesetId("testdrive")).toBe("classic");

    window.history.replaceState({}, "", "/?room=soloB&rules=blueLight");
    expect(getActiveRulesetId("solo")).toBe("blueLightSpecial");
    window.history.replaceState({}, "", "/");
  });
});
