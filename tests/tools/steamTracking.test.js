import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { bundleId, evidenceLink, parseTracking, parseWorktrees } from "../../tools/lib/steamTracking.mjs";

const md = file => readFileSync(new URL("../../" + file, import.meta.url), "utf8");
const docs = { tasks: md("TASKS.md"), roadmap: md("ROADMAP.md"), playtest: md("PLAYTEST.md") };

describe("Steam dashboard sources", () => {
  it("reads the live documents, excluding the acceptance list from milestone counts", () => {
    const t = parseTracking(docs);
    expect(t.warnings).toEqual([]);
    expect(t.milestones.map(m => m.id)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(t.milestones.every(m => m.done === m.checks.filter(c => c.done).length)).toBe(true);
    expect(t.sessions.find(s => s.id === "G").steps.length).toBeGreaterThan(0);
    expect(t.arenas.filter(a => a.quickplay)).toHaveLength(5);
    expect(t.arenas.find(a => a.id === "lastCheckout")).toMatchObject({ task: "GFX-19", multiplayer: true, quickplay: false });
    expect(t.arenas.some(a => a.id === "testArena")).toBe(false);
    expect(t.issues.every(i => i.latest_result && i.source && i.owner)).toBe(true);
  });

  it("keeps incomplete sources visible and prioritizes assigned work", () => {
    const missing = parseTracking({});
    expect(missing.warnings.length).toBeGreaterThan(0);
    expect(missing.next).toBeUndefined();
    const tasks = "## 1 · Active & Review Board\n| ID | Owner | State | Work and handoff |\n|---|---|---|---|\n| FOO | A | Active | Do this |";
    expect(parseTracking({ tasks }).next.detail).toBe("Do this");
  });

  it("does not let a blocked or completed item displace the next open task", () => {
    const tasks = [
      "### Current work", "| Order | ID | Owner | Action | Finish when |", "|---|---|---|---|---|",
      "| 1 | A / B | Codex | Wait | Later |", "| 2 | C | Codex | Check | Done |",
      "## 1 · Active & Review Board", "| ID | Owner | State | Work and handoff |", "|---|---|---|---|",
      "| A | Codex | Blocked | Needs a device |", "| B | Codex | Passed | Done |",
    ].join("\n");
    expect(parseTracking({ tasks }).next.id).toBe("C");
  });

  it("recognizes the actual JS bundle, linked trees with spaces and detached trees", () => {
    expect(bundleId('<link href="assets/index-old.css"><script src="/assets/index-ABC_9-1.js">')).toBe("ABC_9-1");
    expect(bundleId("")).toBeNull();
    const trees = parseWorktrees("worktree C:/my repo\nHEAD 123456789\nbranch refs/heads/test\n\nworktree /tmp/2\nHEAD abcdef12\ndetached\n");
    expect(trees[0]).toEqual({ path: "C:/my repo", head: "12345678", branch: "test" });
    expect(trees[1].branch).toBeNull();
    expect(evidenceLink(".", ".", "../TASKS.md")).toBeNull();
  });
});
