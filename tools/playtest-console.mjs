/**
 * playtest-console.mjs — generate the auto-seeded playtest console.
 *
 *   npm run playtest:console     # write .diag-captures/playtest-console.html
 *
 * Also runs inside `npm run dashboard`. Card list is derived from PLAYTEST and the browser backlog
 * (Owed: Wyatt playtest); verdicts stay in browser localStorage.
 *
 * Exit 0 = written · 2 = setup error.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { sessionsFromPlan } from "./lib/steamTracking.mjs";
import { buildPlaytestQueue } from "./lib/playtestQueue.mjs";
import { renderPlaytestConsoleHtml } from "./lib/playtestConsoleHtml.mjs";
import { makeLogger, CAPTURE_DIR } from "./lib/harness.mjs";

const log = makeLogger("playtest-console");

/** @param {string[]} argv */
function git(argv) {
  try {
    return execFileSync("git", argv, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return null;
  }
}

function main() {
  const cwd = process.cwd();
  let statusMd = "";
  let backlogMd = "";
  try {
    statusMd = readFileSync(resolve(cwd, "docs/STATUS.md"), "utf8");
  } catch (e) {
    log(`STATUS.md unreadable: ${e instanceof Error ? e.message : e}`);
  }
  try {
    backlogMd = readFileSync(resolve(cwd, "docs/planning/BACKLOG.md"), "utf8");
  } catch (e) {
    log(`BACKLOG.md unreadable: ${e instanceof Error ? e.message : e}`);
  }

  const head = git(["rev-parse", "--short", "HEAD"]);
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  const generatedAt = new Date().toISOString();
  const { cards, meta } = buildPlaytestQueue({ statusMd, backlogMd, head, generatedAt });

  const plan = resolve(cwd, "PLAYTEST.md");
  if (existsSync(plan)) {
    // B is the browser queue itself. Keep its original IDs and saved verdicts.
    const sessions = sessionsFromPlan(readFileSync(plan, "utf8")).filter(s => s.id !== "B");
    const setup = cards.find(c => c.id === "PREFLIGHT");
    if (setup) Object.assign(setup, {
      title: "Check the session build", do: "Use the build and devices named in PLAYTEST.md.",
      steps: ["Record the bundle, hardware and input device.", "For two PCs, check both bundle IDs before play."],
      tail: "Keep local and production results separate.", expect: "The build matches the selected session.",
    });
    cards.splice(setup ? 1 : 0, 0, ...sessions.map(s => ({
      id: "SESSION-" + s.id, phase: "PLAYTEST", title: s.title,
      do: "Run session " + s.id + " from PLAYTEST.md.", steps: s.steps.length ? s.steps : [s.summary],
      context: "", tail: "", expect: "Record each check separately, including any skipped steps.",
      f8: "session-" + s.id, source: "plan", priority: "Steam",
      rig: /two pc|second pc|friends|full room/i.test(s.title + " " + s.steps.join(" ")) ? "mp" : "solo",
      requiresNote: true, notePrompt: "Build, setup and verdict for each check.",
    })));
    meta.sources.unshift("PLAYTEST.md sessions");
  }

  for (const w of meta.warnings || []) {
    log(`⚠ ${w.id} (${w.reason}): ${w.detail}`);
  }

  const html = renderPlaytestConsoleHtml({
    cards,
    meta,
    git: { branch, head },
  });

  mkdirSync(CAPTURE_DIR, { recursive: true });
  const htmlPath = resolve(CAPTURE_DIR, "playtest-console.html");
  writeFileSync(htmlPath, html, "utf8");
  log(`playtest-console.html → ${htmlPath} (${cards.length} cards)`);

  // Lightweight machine-readable sidecar for agents (optional; not a gate).
  const jsonPath = resolve(CAPTURE_DIR, "playtest-queue.json");
  writeFileSync(
    jsonPath,
    `${JSON.stringify({ generatedAt, head, branch, cards, sources: meta.sources, warnings: meta.warnings ?? [] }, null, 2)}\n`,
    "utf8",
  );
  log(`playtest-queue.json → ${jsonPath}`);
}

try {
  main();
} catch (e) {
  console.error("[playtest-console] FATAL:", e instanceof Error ? e.stack : e);
  process.exit(2);
}
