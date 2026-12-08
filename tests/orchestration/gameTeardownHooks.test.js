/**
 * Teardown-hook seam guards (BUNDLE-1 Lever D Edge 1 / SEAM-GUARD-1).
 *
 * `gameTeardownHooks.js` is the dependency-free table that lets the eager menu half
 * (`main.js`, `menuPlayEntry.js`, `gameplayDiagnostics.js`) reach in-round modules
 * (`HUD`, `directiveEngine`, `announcerManager`, `arenaAmbience`) without pulling them
 * onto the eager bundle graph.
 *
 * A missing or misspelled key fails silently (no throw; HUD/audio/directives stay live
 * over the title screen, or F8 probes stay blank). These tests gate:
 * 1. Key-set parity between `gameTeardownHooks` and `gameBoot.js`'s registration call.
 * 2. In-place mutation so existing references see live implementations after boot.
 * 3. DEV-mode loud rejection of missing or unknown keys.
 * 4. Zero static imports in `gameTeardownHooks.js` (preserves the eager/lazy split).
 */
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  gameTeardownHooks,
  GAME_TEARDOWN_HOOK_KEYS,
  registerGameTeardownHooks,
} from "../../src/orchestration/gameTeardownHooks.js";

const ORIGINAL_HOOKS = { ...gameTeardownHooks };

/** Extract the object-literal property keys passed to `registerGameTeardownHooks({ ... })`. */
function extractRegisteredKeysFromGameBoot() {
  const src = readFileSync(
    resolve(import.meta.dirname, "../../src/orchestration/gameBoot.js"),
    "utf8",
  );
  const match = src.match(/registerGameTeardownHooks\(\{([\s\S]*?)\}\);/);
  if (!match) {
    throw new Error("Could not locate registerGameTeardownHooks({ ... }) call in src/orchestration/gameBoot.js");
  }
  // Strip single-line and block comments before reading property keys.
  const body = match[1]
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
  const keys = [];
  for (const m of body.matchAll(/(?:^|,)\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*:/g)) {
    keys.push(m[1]);
  }
  return keys;
}

describe("SEAM-GUARD-1 — gameTeardownHooks parity & registration", () => {
  afterEach(() => {
    Object.assign(gameTeardownHooks, ORIGINAL_HOOKS);
  });

  it("declares a non-empty, unique key set where every default is a function", () => {
    expect(GAME_TEARDOWN_HOOK_KEYS.length).toBeGreaterThan(0);
    expect(new Set(GAME_TEARDOWN_HOOK_KEYS).size).toBe(GAME_TEARDOWN_HOOK_KEYS.length);
    for (const key of GAME_TEARDOWN_HOOK_KEYS) {
      expect(typeof gameTeardownHooks[key]).toBe("function");
    }
    expect(Object.keys(gameTeardownHooks).sort()).toEqual([...GAME_TEARDOWN_HOOK_KEYS].sort());
  });

  it("gameBoot.js registers every key in GAME_TEARDOWN_HOOK_KEYS and no stale keys", () => {
    const registered = extractRegisteredKeysFromGameBoot();
    const expected = [...GAME_TEARDOWN_HOOK_KEYS];

    const missing = expected.filter((k) => !registered.includes(k));
    const extra = registered.filter((k) => !expected.includes(k));
    expect(missing).toEqual([]);
    expect(extra).toEqual([]);
  });

  it("mutates gameTeardownHooks in place so captured table references see live impls", () => {
    const ref = gameTeardownHooks;
    const calls = [];
    const impls = Object.fromEntries(
      GAME_TEARDOWN_HOOK_KEYS.map((k) => [k, () => { calls.push(k); return k === "isEscOverlayVisible" ? true : null; }]),
    );
    registerGameTeardownHooks(/** @type {any} */ (impls));

    expect(ref).toBe(gameTeardownHooks);
    for (const key of GAME_TEARDOWN_HOOK_KEYS) {
      ref[key]();
    }
    expect(calls.sort()).toEqual([...GAME_TEARDOWN_HOOK_KEYS].sort());
  });

  it("rejects missing or unknown keys in DEV registration", () => {
    const fullImpls = Object.fromEntries(
      GAME_TEARDOWN_HOOK_KEYS.map((k) => [k, () => null]),
    );

    const missingOne = { ...fullImpls };
    delete missingOne[GAME_TEARDOWN_HOOK_KEYS[0]];
    expect(() => registerGameTeardownHooks(/** @type {any} */ (missingOne))).toThrow(/missing/i);

    const withUnknown = { ...fullImpls, bogusHookThatDoesNotExist: () => {} };
    expect(() => registerGameTeardownHooks(/** @type {any} */ (withUnknown))).toThrow(/unknown/i);
  });

  it("stays dependency-free (zero static imports) to protect BUNDLE-1 Lever D", () => {
    const src = readFileSync(
      resolve(import.meta.dirname, "../../src/orchestration/gameTeardownHooks.js"),
      "utf8",
    );
    const staticImports = src.match(/^\s*import\s+/gm) ?? [];
    expect(staticImports).toEqual([]);
  });
});
