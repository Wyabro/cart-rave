/**
 * Rapier `castRay` exclude-argument guard (SEAM-GUARD-1).
 *
 * Rapier's `World.castRay(ray, maxToi, solid, filterFlags, filterGroups,
 * filterExcludeCollider, filterExcludeRigidBody)` reads `.handle` internally
 * (`filterExcludeCollider ? filterExcludeCollider.handle : null`).
 * Passing a raw `.handle` number instead of the Collider / RigidBody object does NOT
 * throw — `(number).handle` is `undefined`, silently disabling self-exclusion.
 *
 * This test scans every `castRay(` call in `src/` and rejects `.handle` either directly
 * in the exclude arguments (arg indices 5 and 6) or in the local variable bound to them.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const SRC_ROOT = resolve(import.meta.dirname, "../../src");

/** @param {string} dir */
function collectJsFiles(dir) {
  /** @type {string[]} */
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectJsFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

/** Strip block and line comments while preserving newlines. @param {string} src */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, "");
}

/**
 * Extract all `castRay(<args>)` calls with balanced parentheses.
 * @param {string} code - comment-stripped source
 * @returns {Array<{ args: string[], before: string }>}
 */
function findCastRayCalls(code) {
  /** @type {Array<{ args: string[], before: string }>} */
  const calls = [];
  const re = /\.castRay\s*\(/g;
  let match;
  while ((match = re.exec(code)) !== null) {
    const openIdx = match.index + match[0].length - 1;
    let depth = 0;
    let closeIdx = -1;
    for (let i = openIdx; i < code.length; i++) {
      const ch = code[i];
      if (ch === "(") depth++;
      else if (ch === ")") {
        depth--;
        if (depth === 0) {
          closeIdx = i;
          break;
        }
      }
    }
    if (closeIdx === -1) continue;
    const rawArgs = code.slice(openIdx + 1, closeIdx);
    const args = splitTopLevelArgs(rawArgs);
    calls.push({ args, before: code.slice(0, match.index) });
  }
  return calls;
}

/** @param {string} raw */
function splitTopLevelArgs(raw) {
  /** @type {string[]} */
  const args = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    else if (ch === "," && depth === 0) {
      args.push(raw.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = raw.slice(start).trim();
  if (tail.length > 0) args.push(tail);
  return args;
}

/**
 * Return any offending exclude expressions (arg 5 = filterExcludeCollider,
 * arg 6 = filterExcludeRigidBody) that pass `.handle`.
 * @param {string} src
 */
function findHandleExcludesInSource(src) {
  const code = stripComments(src);
  const calls = findCastRayCalls(code);
  /** @type {string[]} */
  const violations = [];

  for (const call of calls) {
    for (const idx of [5, 6]) {
      const arg = call.args[idx];
      if (!arg) continue;
      if (/\??\.handle\b/.test(arg)) {
        violations.push(`arg[${idx}] passes .handle directly: ${arg}`);
        continue;
      }
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(arg)) {
        const declRe = new RegExp(`(?:const|let|var)\\s+${arg}\\s*=([^;\\n]+)`, "g");
        let lastDecl = null;
        let dm;
        while ((dm = declRe.exec(call.before)) !== null) lastDecl = dm[1];
        if (lastDecl && /\??\.handle\b/.test(lastDecl)) {
          violations.push(`arg[${idx}] identifier "${arg}" initialized with .handle:${lastDecl.trim()}`);
        }
      }
    }
  }
  return { callCount: calls.length, violations };
}

describe("SEAM-GUARD-1 — Rapier castRay exclude arguments must be objects, not .handle", () => {
  it("detects both direct and local-variable .handle regressions (self-test)", () => {
    const directBad = `world.castRay(ray, 2, true, undefined, undefined, cart.collider.handle, cart.body);`;
    expect(findHandleExcludesInSource(directBad).violations.length).toBe(1);

    const varBad = `
      const excludeRigidBody = localCart?.body?.handle ?? undefined;
      world.castRay(ray, 2, true, 0, undefined, undefined, excludeRigidBody);
    `;
    expect(findHandleExcludesInSource(varBad).violations.length).toBe(1);

    const commentedGood = `
      world.castRay(
        ray, 2, true, undefined, undefined,
        // reads .handle internally
        cart.collider ?? undefined,
        cart.body ?? undefined,
      );
    `;
    expect(findHandleExcludesInSource(commentedGood).violations).toEqual([]);
  });

  it("no castRay() call in src/ passes .handle as an exclude collider or rigid body", () => {
    const files = collectJsFiles(SRC_ROOT);
    let totalCastRaySites = 0;
    /** @type {string[]} */
    const allViolations = [];

    for (const file of files) {
      const src = readFileSync(file, "utf8");
      if (!src.includes("castRay(")) continue;
      const { callCount, violations } = findHandleExcludesInSource(src);
      totalCastRaySites += callCount;
      for (const v of violations) {
        allViolations.push(`${relative(SRC_ROOT, file)}: ${v}`);
      }
    }

    // Known sites: src/camera.js and src/orchestration/cartOrchestration.js.
    expect(totalCastRaySites).toBeGreaterThanOrEqual(2);
    expect(allViolations).toEqual([]);
  });
});
