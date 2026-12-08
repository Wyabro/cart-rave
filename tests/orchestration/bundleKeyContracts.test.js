// bundleKeyContracts.test.js — BUNDLE-KEY-1
// Asserts bidirectional key parity on every lazily-loaded orchestration bundle boundary
// introduced by BUNDLE-1 Levers C–E (gameBoot, menuPlayEntry, levelOrchestration,
// cartOrchestration, roundLifecycle, loopDeps) so a missing or misnamed key on either
// side cannot silently degrade into an undefined no-op.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");

/** @param {string} relPath */
function readSrc(relPath) {
  return readFileSync(resolve(ROOT, relPath), "utf8");
}

/**
 * Strip JS comments, regex literals, and string/template literals while preserving
 * braces/commas/newlines so balanced-brace extraction cannot be fooled by syntax inside them.
 * @param {string} src
 */
function stripCommentsAndStrings(src) {
  let out = "";
  let i = 0;
  let prevToken = "";
  const regexAllowedAfter = new Set([
    "", "(", "[", "{", ",", ";", ":", "=", "!", "&", "|", "?", "+", "-", "*", "%", "^", "~", "<", ">",
  ]);
  const regexAllowedKeywords = new Set(["return", "throw", "case", "in", "of", "typeof", "void", "delete", "new"]);
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "/" && next === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === "/" && (regexAllowedAfter.has(prevToken) || regexAllowedKeywords.has(prevToken))) {
      out += " ";
      i++;
      let inClass = false;
      while (i < src.length && src[i] !== "\n") {
        if (src[i] === "\\") { i += 2; continue; }
        if (src[i] === "[") inClass = true;
        else if (src[i] === "]") inClass = false;
        else if (src[i] === "/" && !inClass) { i++; break; }
        i++;
      }
      while (i < src.length && /[a-z]/i.test(src[i])) i++;
      prevToken = "/";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out += " ";
      i++;
      while (i < src.length && src[i] !== quote) {
        if (src[i] === "\\") i += 2;
        else {
          if (src[i] === "\n") out += "\n";
          i++;
        }
      }
      i++;
      prevToken = quote;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < src.length && /[\w$]/.test(src[j])) j++;
      const word = src.slice(i, j);
      out += word;
      prevToken = word;
      i = j;
      continue;
    }
    if (!/\s/.test(ch)) prevToken = ch;
    out += ch;
    i++;
  }
  return out;
}

/**
 * Given source starting at an opening `{`, returns the substring strictly inside `{ ... }`.
 * @param {string} clean
 * @param {number} openBraceIndex
 */
function extractBraceBody(clean, openBraceIndex) {
  let depth = 0;
  for (let i = openBraceIndex; i < clean.length; i++) {
    if (clean[i] === "{") depth++;
    else if (clean[i] === "}") {
      depth--;
      if (depth === 0) return clean.slice(openBraceIndex + 1, i);
    }
  }
  throw new Error("Unbalanced braces while parsing bundle boundary");
}

/**
 * Split a top-level comma-separated list (ignoring commas inside nested (), {}, []).
 * @param {string} body
 */
function splitTopLevelCommas(body) {
  const parts = [];
  let depthParen = 0;
  let depthBrace = 0;
  let depthBracket = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "(") depthParen++;
    else if (ch === ")") depthParen--;
    else if (ch === "{") depthBrace++;
    else if (ch === "}") depthBrace--;
    else if (ch === "[") depthBracket++;
    else if (ch === "]") depthBracket--;
    else if (ch === "," && depthParen === 0 && depthBrace === 0 && depthBracket === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  return parts.map((s) => s.trim()).filter(Boolean);
}

/**
 * Extract top-level property names from an object literal or destructuring pattern.
 * Handles shorthand (`foo`), renamed/valued (`foo: bar`), and defaulted (`foo = ...`).
 * @param {string} body
 */
function extractObjectKeys(body) {
  const keys = new Set();
  for (const entry of splitTopLevelCommas(body)) {
    if (entry.startsWith("...")) continue;
    const match = entry.match(/^([A-Za-z_$][\w$]*)\s*(?:[:=]|$)/);
    if (match) keys.add(match[1]);
  }
  return keys;
}

/**
 * Extract the top-level keys of the object literal passed at `anchorRegex` (which must
 * end right at or immediately before the opening `{`).
 * @param {string} relPath
 * @param {RegExp} anchorRegex
 */
function extractSuppliedKeys(relPath, anchorRegex) {
  const clean = stripCommentsAndStrings(readSrc(relPath));
  const match = anchorRegex.exec(clean);
  if (!match) throw new Error(`Anchor ${anchorRegex} not found in ${relPath}`);
  const openIdx = clean.indexOf("{", match.index + match[0].length - 1);
  return extractObjectKeys(extractBraceBody(clean, openIdx));
}

/**
 * Extract all keys consumed from `paramName` inside `export function <fnName>(<paramName>)`:
 * combines top-level `const { ... } = paramName` destructuring and direct `paramName.key` reads.
 * @param {string} relPath
 * @param {string} fnName
 * @param {string} paramName
 */
function extractConsumedKeys(relPath, fnName, paramName) {
  const clean = stripCommentsAndStrings(readSrc(relPath));
  const fnRe = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fnName}\\s*\\(\\s*${paramName}\\b`);
  const fnMatch = fnRe.exec(clean);
  if (!fnMatch) throw new Error(`Function ${fnName}(${paramName}) not found in ${relPath}`);
  const fnOpen = clean.indexOf("{", fnMatch.index + fnMatch[0].length);
  const fnBody = extractBraceBody(clean, fnOpen);

  const keys = new Set();

  // 1. Destructuring blocks: `const { ... } = paramName;`
  const destructRe = new RegExp(`(?:const|let|var)\\s*\\{`, "g");
  let dMatch;
  while ((dMatch = destructRe.exec(fnBody)) !== null) {
    const braceStart = dMatch.index + dMatch[0].length - 1;
    const inner = extractBraceBody(fnBody, braceStart);
    const afterClose = fnBody.slice(braceStart + inner.length + 2);
    if (new RegExp(`^\\s*=\\s*${paramName}\\b`).test(afterClose)) {
      for (const k of extractObjectKeys(inner)) keys.add(k);
    }
  }

  // 2. Direct member accesses: `paramName.foo` or `paramName?.foo`
  const memberRe = new RegExp(`\\b${paramName}\\??\\.([A-Za-z_$][\\w$]*)`, "g");
  let mMatch;
  while ((mMatch = memberRe.exec(fnBody)) !== null) {
    keys.add(mMatch[1]);
  }

  return keys;
}

/**
 * Assert exact bidirectional parity between supplied and consumed keys.
 * @param {Set<string>} supplied
 * @param {Set<string>} consumed
 */
function assertKeyParity(supplied, consumed) {
  const missingFromCaller = [...consumed].filter((k) => !supplied.has(k)).sort();
  const unusedByConsumer = [...supplied].filter((k) => !consumed.has(k)).sort();
  expect(missingFromCaller, "keys consumed by bundle but missing from caller").toEqual([]);
  expect(unusedByConsumer, "keys supplied by caller but never read by bundle").toEqual([]);
}

describe("BUNDLE-KEY-1 — lazily-loaded orchestration bundle key parity", () => {
  it("main.js gameBootCtx ↔ gameBoot.js bootGameSystems(ctx)", () => {
    const supplied = extractSuppliedKeys("src/main.js", /\bgameBootCtx\s*=\s*\{/);
    const consumed = extractConsumedKeys("src/orchestration/gameBoot.js", "bootGameSystems", "ctx");
    expect(supplied.size).toBeGreaterThan(20);
    assertKeyParity(supplied, consumed);
  });

  it("main.js createMenuPlayEntry({...}) ↔ menuPlayEntry.js createMenuPlayEntry(deps)", () => {
    const supplied = extractSuppliedKeys("src/main.js", /\bcreateMenuPlayEntry\s*\(\s*\{/);
    const consumed = extractConsumedKeys("src/orchestration/menuPlayEntry.js", "createMenuPlayEntry", "deps");
    expect(supplied.size).toBeGreaterThan(10);
    assertKeyParity(supplied, consumed);
  });

  it("gameBoot.js createLevelOrchestration({...}) ↔ levelOrchestration.js createLevelOrchestration(deps)", () => {
    const supplied = extractSuppliedKeys("src/orchestration/gameBoot.js", /\bcreateLevelOrchestration\s*\(\s*\{/);
    const consumed = extractConsumedKeys("src/orchestration/levelOrchestration.js", "createLevelOrchestration", "deps");
    expect(supplied.size).toBeGreaterThan(10);
    assertKeyParity(supplied, consumed);
  });

  it("gameBoot.js createCartOrchestration({...}) ↔ cartOrchestration.js createCartOrchestration(deps)", () => {
    const supplied = extractSuppliedKeys("src/orchestration/gameBoot.js", /\bcreateCartOrchestration\s*\(\s*\{/);
    const consumed = extractConsumedKeys("src/orchestration/cartOrchestration.js", "createCartOrchestration", "deps");
    expect(supplied.size).toBeGreaterThan(10);
    assertKeyParity(supplied, consumed);
  });

  it("gameBoot.js createRoundLifecycle({...}) ↔ roundLifecycle.js createRoundLifecycle(deps)", () => {
    const supplied = extractSuppliedKeys("src/orchestration/gameBoot.js", /\bcreateRoundLifecycle\s*\(\s*\{/);
    const consumed = extractConsumedKeys("src/orchestration/roundLifecycle.js", "createRoundLifecycle", "deps");
    expect(supplied.size).toBeGreaterThan(10);
    assertKeyParity(supplied, consumed);
  });

  it("gameBoot.js createLoopDeps({...}) ↔ loopDeps.js createLoopDeps(deps)", () => {
    const supplied = extractSuppliedKeys("src/orchestration/gameBoot.js", /\bcreateLoopDeps\s*\(\s*\{/);
    const consumed = extractConsumedKeys("src/orchestration/loopDeps.js", "createLoopDeps", "deps");
    expect(supplied.size).toBeGreaterThanOrEqual(1);
    assertKeyParity(supplied, consumed);
  });

  it("gameBoot.js loop.attachPhaseDeps({...}) ↔ loopDeps.js attachPhaseDeps(phase)", () => {
    const supplied = extractSuppliedKeys("src/orchestration/gameBoot.js", /\battachPhaseDeps\s*\(\s*\{/);
    const consumed = extractConsumedKeys("src/orchestration/loopDeps.js", "attachPhaseDeps", "phase");
    expect(supplied.size).toBeGreaterThan(20);
    assertKeyParity(supplied, consumed);
  });
});
