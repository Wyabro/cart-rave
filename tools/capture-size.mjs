import { lstatSync, readdirSync, statfsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const gib = bytes => (bytes / 2 ** 30).toFixed(2) + " GiB";

// Only the free space check runs during builds. Scanning hundreds of worktrees is opt-in.
export function spaceWarning(available) {
  return available < 25 * 2 ** 30
    ? `Only ${gib(available)} free. Run npm run captures:size in the main checkout. Use npm run review:drive:fresh for one-use builds.`
    : "";
}

export function availableBytes(dir) {
  const { bavail, bsize } = statfsSync(dir);
  return bavail * bsize;
}

// Count file bytes once. A link to a shared dependency directory must never
// cause a scan outside the capture tree, even if it points back to a parent.
export function captureSizes(root) {
  const seen = new Set();
  const rows = [];
  let skipped = 0;
  function visit(path, row, top = false) {
    const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink()) { skipped++; return; }
    if (stat.isFile()) {
      if (stat.nlink > 1n) {
        const key = stat.dev + "/" + stat.ino;
        if (seen.has(key)) return;
        seen.add(key);
      }
      row.bytes += Number(stat.size);
      return;
    }
    if (!stat.isDirectory()) return;
    let names;
    try { names = readdirSync(path); } catch (error) {
      if (error.code !== "ENOENT") throw error;
      skipped++;
      return;
    }
    if (names.includes(".git")) row.worktree = true;
    if (names.includes("index.html") && names.includes("assets") && names.includes("sounds")) row.builds++;
    for (const name of names) {
      const bucket = top ? { name, bytes: 0, builds: 0, worktree: false } : row;
      visit(join(path, name), bucket);
      if (top && bucket.bytes) rows.push(bucket);
    }
  }
  visit(root, { bytes: 0, builds: 0 }, true);
  rows.sort((a, b) => b.bytes - a.bytes);
  return { rows, bytes: rows.reduce((sum, row) => sum + row.bytes, 0), skipped };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log("Checking .diag-captures in this checkout. No files will be removed.");
  const { rows, bytes, skipped } = captureSizes(resolve(".diag-captures"));
  console.log(`${gib(bytes)} of file data, ${gib(availableBytes("."))} free. Skipped ${skipped} links or missing paths.`);
  console.log("Largest entries (approximate build counts, * contains a checkout)");
  for (const row of rows.slice(0, 15)) {
    console.log(gib(row.bytes).padStart(12), String(row.builds).padStart(4), row.worktree ? "*" : " ", row.name);
  }
}
