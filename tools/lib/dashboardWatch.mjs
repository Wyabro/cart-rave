import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { reportFiles } from "./dashboardBenchmarks.mjs";

// Poll only named sources. A recursive watcher would enter other worktrees and
// respond to its own generated output. No server or network access is required.
export function sourceStamp(cwd) {
  const cap = resolve(cwd, ".diag-captures");
  let refs = "";
  try {
    const run = args => execFileSync("git", ["--no-optional-locks", ...args],
      { cwd, encoding: "utf8", stdio: ["ignore","pipe","ignore"], timeout: 5000 });
    refs = run(["status","--porcelain=v2","--branch"]) + run(["worktree","list","--porcelain"]) +
      run(["for-each-ref","--format=%(refname) %(objectname)","refs/heads/"]);
  } catch { /* Reports also work without Git. */ }
  let batteries = [];
  try { batteries = readdirSync(cap).filter(f => /^battery-.*\.json$/.test(f)); } catch { /* First run */ }
  const inputs = [
    "TASKS.md", "ROADMAP.md", "PLAYTEST.md", "docs/planning/BACKLOG.md", "docs/STATUS.md",
    "src/levels/arenaCatalog.js", "shared/arenaPool.js", "release/FROZEN_COMPARISON.json", "dist/index.html",
    ...["vitest-report.json","analytics-summary.json","drive-results/gallery.html",
      ...batteries, ...reportFiles(cwd).map(r => r.path)].map(file => resolve(cap,file)),
  ];
  return [refs, ...inputs.map(file => {
    const s = statSync(resolve(cwd,file), { throwIfNoEntry: false });
    return [file, s?.size, s?.mtimeMs].join(":");
  })].join("\n");
}

export function watchDashboard(cwd, interval = 8000) {
  let stamp = sourceStamp(cwd);
  console.log("[cc] Watching local reports. Press Ctrl+C to stop.");
  return setInterval(() => {
    try {
      const next = sourceStamp(cwd);
      if (stamp === next) return;
      for (const tool of ["playtest-console.mjs","dashboard.mjs"]) {
        const { status } = spawnSync(process.execPath, [resolve(cwd,"tools",tool)], { cwd, stdio:"inherit" });
        if (status !== 0) throw Error(tool + " did not complete");
      }
      stamp = next;
    } catch (e) {
      console.warn("[cc] Retrying on the next poll:", e.message);
    }
  }, interval);
}
