// lateBindWrappers.test.js — LATE-BIND-1: syntax-aware audit for late-bound `let` function stubs.
//
// FIX-BOOST (39939e0) froze the HUD boost meter because `createCartOrchestration` assigns
// `localCartForConnId` after `HUD.init`; a by-value capture kept the initial `() => null` stub.
// This suite parses JS with Vite's ESTree `parseAst`, tracks lexical scopes, direct + destructuring
// reassignments, shorthand properties, aliases, and synchronously invoked nested functions (IIFEs
// and helper calls), and fails whenever a consumer captures a late-bound `let` function stub by
// value while a reassignment can still run later.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAst } from "vite";
import { describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

/**
 * @typedef {{
 *   name: string,
 *   scopeId: number,
 *   declStart: number,
 *   declLine: number,
 *   reassignments: Array<{
 *     start: number,
 *     line: number,
 *     deferred: boolean,
 *     kind: "direct" | "destructuring",
 *   }>,
 * }} StubBinding
 */

/**
 * @typedef {{
 *   stubName: string,
 *   kind: "property" | "shorthand" | "argument" | "alias" | "value",
 *   line: number,
 *   detail: string,
 * }} LateBindViolation
 */

function computeLineIndex(source) {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] <= offset) lo = mid + 1;
      else hi = mid - 1;
    }
    return hi + 1;
  };
}

function collectPatternIdentifiers(pattern, out = []) {
  if (!pattern || typeof pattern !== "object") return out;
  switch (pattern.type) {
    case "Identifier":
      out.push(pattern);
      break;
    case "AssignmentPattern":
      collectPatternIdentifiers(pattern.left, out);
      break;
    case "RestElement":
      collectPatternIdentifiers(pattern.argument, out);
      break;
    case "ArrayPattern":
      for (const el of pattern.elements ?? []) collectPatternIdentifiers(el, out);
      break;
    case "ObjectPattern":
      for (const prop of pattern.properties ?? []) {
        if (prop.type === "RestElement") collectPatternIdentifiers(prop.argument, out);
        else collectPatternIdentifiers(prop.value, out);
      }
      break;
    default:
      break;
  }
  return out;
}

function isFunctionNode(node) {
  return (
    node?.type === "FunctionDeclaration" ||
    node?.type === "FunctionExpression" ||
    node?.type === "ArrowFunctionExpression"
  );
}

function isScopeNode(node) {
  return (
    node?.type === "Program" ||
    node?.type === "BlockStatement" ||
    node?.type === "ForStatement" ||
    node?.type === "ForInStatement" ||
    node?.type === "ForOfStatement" ||
    node?.type === "CatchClause" ||
    node?.type === "SwitchStatement" ||
    isFunctionNode(node)
  );
}

function calleeLabel(callee) {
  if (!callee) return null;
  if (callee.type === "Identifier") return callee.name;
  if (callee.type === "MemberExpression" && !callee.computed && callee.property?.type === "Identifier") {
    const obj = calleeLabel(callee.object);
    return obj ? `${obj}.${callee.property.name}` : callee.property.name;
  }
  return null;
}

function enclosingCallCallee(ancestors) {
  for (let i = ancestors.length - 1; i >= 0; i -= 1) {
    const { node } = ancestors[i];
    if (node.type === "CallExpression") return calleeLabel(node.callee);
    if (isFunctionNode(node)) return null;
  }
  return null;
}

/**
 * Syntax-aware late-bound stub analyzer.
 *
 * @param {string} source
 * @param {string} [filename]
 * @returns {{
 *   stubs: StubBinding[],
 *   reassignedStubs: StubBinding[],
 *   violations: LateBindViolation[],
 *   shorthandAuditSites: Array<{ stubName: string, callee: string | null, line: number, safe: boolean }>,
 * }}
 */
export function analyzeLateBoundStubs(source, filename = "snippet.js") {
  let program;
  try {
    program = parseAst(source);
  } catch (err) {
    throw new Error(`Parse error in ${filename}: ${err instanceof Error ? err.message : String(err)}`);
  }
  const lineOf = computeLineIndex(source);

  let nextScopeId = 1;
  /** @type {Map<object, { id: number, parent: any, node: any, bindings: Map<string, { kind: string, stub?: StubBinding, fnNode?: any }> }>} */
  const nodeToScope = new Map();
  /** @type {Map<number, any>} */
  const scopeById = new Map();

  function makeScope(node, parent) {
    const scope = { id: nextScopeId++, parent, node, bindings: new Map() };
    nodeToScope.set(node, scope);
    scopeById.set(scope.id, scope);
    return scope;
  }

  function nearestFunctionScope(scope) {
    let cur = scope;
    while (cur && cur.node.type !== "Program" && !isFunctionNode(cur.node)) {
      cur = cur.parent;
    }
    return cur;
  }

  function resolveBinding(scope, name) {
    let cur = scope;
    while (cur) {
      if (cur.bindings.has(name)) return cur.bindings.get(name);
      cur = cur.parent;
    }
    return null;
  }

  /** @type {StubBinding[]} */
  const stubs = [];

  // Pass 1: Build lexical scope tree & register all bindings (including `let` function stubs
  // and function-valued bindings so early helper calls can be traced).
  function buildScopes(node, scope) {
    if (!node || typeof node !== "object") return;
    let activeScope = scope;

    if (node.type === "FunctionDeclaration" && node.id?.type === "Identifier") {
      scope.bindings.set(node.id.name, { kind: "function", fnNode: node });
    } else if (node.type === "ClassDeclaration" && node.id?.type === "Identifier") {
      scope.bindings.set(node.id.name, { kind: "class" });
    } else if (node.type === "ImportDeclaration") {
      for (const spec of node.specifiers ?? []) {
        if (spec.local?.type === "Identifier") {
          scope.bindings.set(spec.local.name, { kind: "import" });
        }
      }
    }

    if (isScopeNode(node) && !nodeToScope.has(node)) {
      activeScope = makeScope(node, scope);
    }

    if (isFunctionNode(node)) {
      if (node.type === "FunctionExpression" && node.id?.type === "Identifier") {
        activeScope.bindings.set(node.id.name, { kind: "function", fnNode: node });
      }
      for (const param of node.params ?? []) {
        for (const id of collectPatternIdentifiers(param)) {
          activeScope.bindings.set(id.name, { kind: "param" });
        }
      }
    } else if (node.type === "CatchClause" && node.param) {
      for (const id of collectPatternIdentifiers(node.param)) {
        activeScope.bindings.set(id.name, { kind: "catch" });
      }
    } else if (node.type === "VariableDeclaration") {
      const targetScope = node.kind === "var" ? nearestFunctionScope(activeScope) : activeScope;
      for (const decl of node.declarations ?? []) {
        const initIsFn =
          decl.init &&
          (decl.init.type === "ArrowFunctionExpression" || decl.init.type === "FunctionExpression");
        if (node.kind === "let" && decl.id?.type === "Identifier" && initIsFn) {
          /** @type {StubBinding} */
          const stub = {
            name: decl.id.name,
            scopeId: targetScope.id,
            declStart: decl.start,
            declLine: lineOf(decl.start),
            reassignments: [],
          };
          stubs.push(stub);
          targetScope.bindings.set(decl.id.name, { kind: "let-stub", stub, fnNode: decl.init });
        } else if (decl.id?.type === "Identifier" && initIsFn) {
          targetScope.bindings.set(decl.id.name, { kind: node.kind, fnNode: decl.init });
        } else {
          for (const id of collectPatternIdentifiers(decl.id)) {
            if (!targetScope.bindings.has(id.name)) {
              targetScope.bindings.set(id.name, { kind: node.kind });
            }
          }
        }
      }
    }

    for (const key of Object.keys(node)) {
      if (key === "type" || key === "start" || key === "end") continue;
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item.type === "string") buildScopes(item, activeScope);
        }
      } else if (val && typeof val.type === "string") {
        buildScopes(val, activeScope);
      }
    }
  }

  const rootScope = makeScope(program, null);
  buildScopes(program, rootScope);

  // Pass 2: Collect all reassignments (direct + object/array destructuring) to stub bindings,
  // and record synchronous function invocations (IIFEs and helper calls).
  /** @type {Map<object, Array<{ callerFnScope: any, callPos: number }>>} */
  const fnInvocations = new Map();

  function recordInvocation(fnNode, callerFnScope, callPos) {
    let list = fnInvocations.get(fnNode);
    if (!list) {
      list = [];
      fnInvocations.set(fnNode, list);
    }
    list.push({ callerFnScope, callPos });
  }

  function unwrapCalleeTarget(callee) {
    if (!callee) return null;
    if (
      callee.type === "MemberExpression" &&
      !callee.computed &&
      (callee.property?.name === "call" || callee.property?.name === "apply")
    ) {
      return callee.object;
    }
    return callee;
  }

  function collectReassignmentsAndCalls(node, scope) {
    if (!node || typeof node !== "object") return;
    const activeScope = nodeToScope.get(node) ?? scope;

    if (node.type === "AssignmentExpression") {
      const kind = node.left?.type === "Identifier" ? "direct" : "destructuring";
      for (const id of collectPatternIdentifiers(node.left)) {
        const binding = resolveBinding(activeScope, id.name);
        if (binding?.stub) {
          const stubDeclFn = nearestFunctionScope(scopeById.get(binding.stub.scopeId));
          const curFn = nearestFunctionScope(activeScope);
          const deferred = curFn !== stubDeclFn;
          binding.stub.reassignments.push({
            start: node.start,
            line: lineOf(node.start),
            deferred,
            kind,
          });
        }
      }
    } else if (node.type === "CallExpression") {
      const target = unwrapCalleeTarget(node.callee);
      const callerFnScope = nearestFunctionScope(activeScope);
      if (isFunctionNode(target)) {
        // IIFE: `(() => ...)()` or `(function() { ... }).call(...)`
        recordInvocation(target, callerFnScope, node.start);
      } else if (target?.type === "Identifier") {
        // Direct call to a declared/const function: `boot()`
        const binding = resolveBinding(activeScope, target.name);
        if (binding?.fnNode && !binding.stub) {
          recordInvocation(binding.fnNode, callerFnScope, node.start);
        }
      }
    }

    for (const key of Object.keys(node)) {
      if (key === "type" || key === "start" || key === "end") continue;
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item.type === "string") collectReassignmentsAndCalls(item, activeScope);
        }
      } else if (val && typeof val.type === "string") {
        collectReassignmentsAndCalls(val, activeScope);
      }
    }
  }

  collectReassignmentsAndCalls(program, rootScope);

  const reassignedStubs = stubs.filter((s) => s.reassignments.length > 0);
  if (reassignedStubs.length === 0) {
    return { stubs, reassignedStubs, violations: [], shorthandAuditSites: [] };
  }

  /**
   * Returns the earliest source offset in `targetFnScope` at which `fnScope` can synchronously
   * execute via direct IIFE or helper-function invocation, or `Infinity` if it is only deferred.
   */
  function earliestExecPosIn(fnScope, targetFnScope, visited = new Set()) {
    if (!fnScope || visited.has(fnScope)) return Infinity;
    visited.add(fnScope);

    const calls = fnInvocations.get(fnScope.node);
    if (!calls || calls.length === 0) return Infinity;

    let earliest = Infinity;
    for (const { callerFnScope, callPos } of calls) {
      if (callerFnScope === targetFnScope) {
        if (callPos < earliest) earliest = callPos;
      } else {
        const parentPos = earliestExecPosIn(callerFnScope, targetFnScope, visited);
        if (parentPos < earliest) earliest = parentPos;
      }
    }
    return earliest;
  }

  /**
   * Returns true if a by-value read of `stub` at `refPos` inside `refScope` can execute
   * before `stub` finishes its reassignments — including inside IIFEs and helper functions
   * invoked before the reassignment.
   */
  function canBeStaleAt(stub, refPos, refScope) {
    const stubDeclFn = nearestFunctionScope(scopeById.get(stub.scopeId));
    const curFn = nearestFunctionScope(refScope);

    for (const r of stub.reassignments) {
      if (r.deferred) return true;
      if (curFn === stubDeclFn) {
        if (refPos < r.start) return true;
      } else if (earliestExecPosIn(curFn, stubDeclFn) < r.start) {
        return true;
      }
    }
    return false;
  }

  // Pass 3: Track aliases (const/let/var alias = stub before reassignment) and audit value captures.
  /** @type {LateBindViolation[]} */
  const violations = [];
  /** @type {Array<{ stubName: string, callee: string | null, line: number, safe: boolean }>} */
  const shorthandAuditSites = [];

  function isNonValueIdentifier(node, parent, parentKey) {
    if (!parent) return false;
    if (parent.type === "VariableDeclarator" && parentKey === "id") return true;
    if (parent.type === "FunctionDeclaration" && parentKey === "id") return true;
    if (parent.type === "FunctionExpression" && parentKey === "id") return true;
    if (parent.type === "ClassDeclaration" && parentKey === "id") return true;
    if (parent.type === "MemberExpression" && parentKey === "property" && !parent.computed) return true;
    if (parent.type === "Property" && parentKey === "key" && !parent.computed && !parent.shorthand) return true;
    if (parent.type === "LabeledStatement" && parentKey === "label") return true;
    if (parent.type === "BreakStatement" || parent.type === "ContinueStatement") return true;
    if (parent.type === "ImportSpecifier" || parent.type === "ImportDefaultSpecifier" || parent.type === "ImportNamespaceSpecifier") return true;
    if (parent.type === "AssignmentExpression" && parentKey === "left") return true;
    if (parent.type === "ObjectPattern" || parent.type === "ArrayPattern" || parent.type === "RestElement") return true;
    if (parent.type === "AssignmentPattern" && parentKey === "left") return true;
    if (isFunctionNode(parent) && parentKey === "params") return true;
    return false;
  }

  function isInsidePattern(ancestors) {
    for (let i = ancestors.length - 1; i >= 0; i -= 1) {
      const { node, key } = ancestors[i];
      if (node.type === "AssignmentExpression" && key === "left") return true;
      if (node.type === "VariableDeclarator" && key === "id") return true;
      if (isFunctionNode(node) && key === "params") return true;
      if (node.type === "CatchClause" && key === "param") return true;
    }
    return false;
  }

  function auditNode(node, scope, ancestors) {
    if (!node || typeof node !== "object") return;
    const activeScope = nodeToScope.get(node) ?? scope;
    const parentEntry = ancestors.at(-1);
    const parent = parentEntry?.node;
    const parentKey = parentEntry?.key;

    // Detect alias creation: `const alias = stub` while `stub` can still be stale.
    if (
      node.type === "VariableDeclarator" &&
      node.id?.type === "Identifier" &&
      node.init?.type === "Identifier"
    ) {
      const targetBinding = resolveBinding(activeScope, node.init.name);
      if (targetBinding?.stub && targetBinding.stub.reassignments.length > 0) {
        if (canBeStaleAt(targetBinding.stub, node.init.start, activeScope)) {
          const line = lineOf(node.start);
          violations.push({
            stubName: targetBinding.stub.name,
            kind: "alias",
            line,
            detail: `alias \`${node.id.name}\` captures late-bound \`${targetBinding.stub.name}\` by value before reassignment`,
          });
        }
      }
    }

    if (
      node.type === "Identifier" &&
      !isNonValueIdentifier(node, parent, parentKey) &&
      !isInsidePattern(ancestors)
    ) {
      const binding = resolveBinding(activeScope, node.name);
      if (binding?.stub && binding.stub.reassignments.length > 0) {
        const stub = binding.stub;
        // Direct invocation (`stub(...)`) or `stub.call(...)` reads the live binding — always safe.
        const isDirectCall = parent?.type === "CallExpression" && parentKey === "callee";
        const isCallMember =
          parent?.type === "MemberExpression" &&
          parentKey === "object" &&
          !parent.computed &&
          (parent.property?.name === "call" || parent.property?.name === "apply");
        // Returning the binding from a deferred getter `() => stub` reads it lazily when invoked.
        const isReturnedFromWrapper =
          (parent?.type === "ArrowFunctionExpression" && parentKey === "body") ||
          parent?.type === "ReturnStatement";

        if (!isDirectCall && !isCallMember && !isReturnedFromWrapper) {
          const line = lineOf(node.start);
          const stale = canBeStaleAt(stub, node.start, activeScope);
          const isShorthand = parent?.type === "Property" && parent.shorthand && parentKey === "value";

          if (isShorthand) {
            shorthandAuditSites.push({
              stubName: stub.name,
              callee: enclosingCallCallee(ancestors),
              line,
              safe: !stale,
            });
          }

          // Skip VariableDeclarator.init (already reported as "alias" above).
          const isAliasInit = parent?.type === "VariableDeclarator" && parentKey === "init";
          if (stale && !isAliasInit) {
            /** @type {LateBindViolation["kind"]} */
            let kind = "value";
            if (isShorthand) kind = "shorthand";
            else if (parent?.type === "Property" && parentKey === "value") kind = "property";
            else if (parent?.type === "CallExpression" && parentKey === "arguments") kind = "argument";
            violations.push({
              stubName: stub.name,
              kind,
              line,
              detail: `late-bound \`${stub.name}\` captured by value (${kind}) before reassignment`,
            });
          }
        }
      }
    }

    for (const key of Object.keys(node)) {
      if (key === "type" || key === "start" || key === "end") continue;
      // For shorthand `{ foo }`, ESTree has both `key: Identifier(foo)` and `value: Identifier(foo)`.
      // Visit `value` only so we don't double-report.
      if (node.type === "Property" && node.shorthand && key === "key") continue;
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item.type === "string") {
            ancestors.push({ node, key });
            auditNode(item, activeScope, ancestors);
            ancestors.pop();
          }
        }
      } else if (val && typeof val.type === "string") {
        ancestors.push({ node, key });
        auditNode(val, activeScope, ancestors);
        ancestors.pop();
      }
    }
  }

  auditNode(program, rootScope, []);

  return { stubs, reassignedStubs, violations, shorthandAuditSites };
}

describe("LATE-BIND-1: syntax-aware late-bound stub analyzer", () => {
  it("accepts wrapped consumers and deferred callbacks before direct and destructuring reassignments", () => {
    const code = `
      function boot() {
        let refresh = () => {};
        let getCart = () => null;
        initMenu({ refresh: () => refresh() });
        initHud({ getLocalCart: () => getCart() });
        onUserClick(() => initLate({ getCart }));
        ({ refresh } = createStats());
        getCart = createCart().getCart;
        // Post-reassignment shorthand and property pass are safe once final binding is set.
        createRound({ getCart, onRefresh: refresh });
      }
    `;
    const res = analyzeLateBoundStubs(code);
    expect(res.reassignedStubs.map((s) => s.name).sort()).toEqual(["getCart", "refresh"]);
    expect(res.violations).toEqual([]);
  });

  it("flags bare property capture before direct reassignment", () => {
    const code = `
      function boot() {
        let localCartForConnId = () => null;
        HUD.init({ getLocalCart: localCartForConnId });
        localCartForConnId = boundFn;
      }
    `;
    const res = analyzeLateBoundStubs(code);
    expect(res.violations).toHaveLength(1);
    expect(res.violations[0]).toMatchObject({
      stubName: "localCartForConnId",
      kind: "property",
    });
  });

  it("flags shorthand property capture before destructuring reassignment", () => {
    const code = `
      function boot() {
        let refreshMenuStats = () => {};
        createMenu({ refreshMenuStats });
        ({ refreshMenuStats } = createMenuStats());
      }
    `;
    const res = analyzeLateBoundStubs(code);
    expect(res.violations).toHaveLength(1);
    expect(res.violations[0]).toMatchObject({
      stubName: "refreshMenuStats",
      kind: "shorthand",
    });
  });

  it("flags bare argument and aliased captures before reassignment", () => {
    const code = `
      function boot() {
        let fn = () => {};
        const alias = fn;
        register(fn);
        init({ alias });
        [fn] = makePair();
      }
    `;
    const res = analyzeLateBoundStubs(code);
    expect(res.violations.map((v) => v.kind).sort()).toEqual(["alias", "argument"]);
  });

  it("flags stale capture inside an IIFE executed before reassignment", () => {
    const code = `
      let fn = () => null;
      (() => init({ fn }))();
      fn = real;
    `;
    const res = analyzeLateBoundStubs(code);
    expect(res.violations).toHaveLength(1);
    expect(res.violations[0]).toMatchObject({
      stubName: "fn",
      kind: "shorthand",
    });
  });

  it("flags stale capture inside a helper function invoked before reassignment", () => {
    const code = `
      let fn = () => null;
      function boot() { init({ fn }); }
      boot();
      fn = real;
    `;
    const res = analyzeLateBoundStubs(code);
    expect(res.violations).toHaveLength(1);
    expect(res.violations[0]).toMatchObject({
      stubName: "fn",
      kind: "shorthand",
    });
  });

  it("allows a helper function that is only invoked after reassignment", () => {
    const code = `
      let fn = () => null;
      function boot() { init({ fn }); }
      fn = real;
      boot();
    `;
    const res = analyzeLateBoundStubs(code);
    expect(res.violations).toEqual([]);
  });

  it("respects lexical scope shadowing (inner const/param with same name is not flagged)", () => {
    const code = `
      function boot() {
        let localCartForConnId = () => null;
        function helper(localCartForConnId) {
          return { localCartForConnId };
        }
        helper(() => "param");
        {
          const localCartForConnId = () => "shadow";
          initInner({ getLocalCart: localCartForConnId });
        }
        localCartForConnId = boundFn;
        return helper;
      }
    `;
    const res = analyzeLateBoundStubs(code);
    expect(res.reassignedStubs.map((s) => s.name)).toEqual(["localCartForConnId"]);
    expect(res.violations).toEqual([]);
  });

  it("flags capture when reassignment occurs inside a deferred callback", () => {
    const code = `
      function boot() {
        let onReady = () => {};
        schedule(() => { onReady = realHandler; });
        register({ onReady });
      }
    `;
    const res = analyzeLateBoundStubs(code);
    expect(res.violations).toHaveLength(1);
    expect(res.violations[0]).toMatchObject({
      stubName: "onReady",
      kind: "shorthand",
    });
  });
});

describe("LATE-BIND-1: repo audit (src/main.js and src/orchestration/*.js)", () => {
  const orchDir = path.join(REPO_ROOT, "src/orchestration");
  const targetFiles = [
    "src/main.js",
    ...fs
      .readdirSync(orchDir)
      .filter((f) => f.endsWith(".js"))
      .sort()
      .map((f) => `src/orchestration/${f}`),
  ];

  it("structurally detects destructuring reassignment of refreshMenuStats in main.js with zero violations", () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, "src/main.js"), "utf8");
    const res = analyzeLateBoundStubs(src, "src/main.js");
    const refresh = res.reassignedStubs.find((s) => s.name === "refreshMenuStats");
    expect(refresh).toBeDefined();
    expect(refresh.reassignments.some((r) => r.kind === "destructuring")).toBe(true);
    expect(res.violations).toEqual([]);

    // Adding leading comments / blank lines must not affect structural detection.
    const shifted = analyzeLateBoundStubs(`// padding\n\n\n${src}`, "src/main.js");
    const shiftedRefresh = shifted.reassignedStubs.find((s) => s.name === "refreshMenuStats");
    expect(shiftedRefresh?.reassignments.some((r) => r.kind === "destructuring")).toBe(true);
    expect(shifted.violations).toEqual([]);
  });

  it("structurally audits gameBoot.js stubs and createRoundLifecycle shorthand with zero violations", () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, "src/orchestration/gameBoot.js"), "utf8");
    const res = analyzeLateBoundStubs(src, "src/orchestration/gameBoot.js");
    expect(res.reassignedStubs.map((s) => s.name)).toEqual(
      expect.arrayContaining([
        "localCartForConnId",
        "teleportCartToSpawn",
        "updateCartMaterialsFromSlots",
        "updateHudColorsFromSlots",
        "setSlotsWarmupCtx",
      ]),
    );
    expect(res.shorthandAuditSites).toContainEqual(
      expect.objectContaining({
        stubName: "localCartForConnId",
        callee: "createRoundLifecycle",
        safe: true,
      }),
    );
    expect(res.violations).toEqual([]);

    // Adding leading comments / blank lines must not affect structural detection.
    const shifted = analyzeLateBoundStubs(`// padding\n\n\n${src}`, "src/orchestration/gameBoot.js");
    expect(shifted.shorthandAuditSites).toContainEqual(
      expect.objectContaining({
        stubName: "localCartForConnId",
        callee: "createRoundLifecycle",
        safe: true,
      }),
    );
    expect(shifted.violations).toEqual([]);
  });

  for (const relPath of targetFiles) {
    it(`${relPath} has zero stale by-value captures of late-bound let stubs`, () => {
      const src = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
      const res = analyzeLateBoundStubs(src, relPath);
      expect(res.violations).toEqual([]);
    });
  }
});
