import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rmdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { withReviewBuild } from "./review-build.mjs";

const drive = fileURLToPath(new URL("./review-drive.mjs", import.meta.url));
const args = process.argv.slice(2);
const keep = args.includes("--keep-build");
await mkdir(".diag-captures/drives", { recursive: true });
const scratch = await mkdtemp(".diag-captures/drives/preview-");
try {
  await withReviewBuild(scratch, outDir => {
    execFileSync(process.execPath, [drive, outDir, ...args.filter(a => a !== "--keep-build")], { stdio: "inherit" });
  }, { keep });
} finally {
  if (!keep) await rmdir(scratch);
}
