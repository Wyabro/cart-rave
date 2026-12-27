import { lstat, mkdir, realpath, rm } from "node:fs/promises";
import { join } from "node:path";
import { build } from "vite";

// The caller owns the evidence directory. Only a newly created child is disposable.
export async function withReviewBuild(dir, review, { plugins = [], keep = false } = {}) {
  const outDir = join(await realpath(dir), "build");
  await mkdir(outDir); // Never adopt or empty an existing build.
  const owned = await lstat(outDir, { bigint: true });
  try {
    await build({ build: { outDir, emptyOutDir: false }, plugins, logLevel: "warn" });
    return await review(outDir);
  } finally {
    if (keep) {
      console.log("Retained review build", outDir);
    } else {
      const current = await lstat(outDir, { bigint: true });
      if (!current.isDirectory() || current.dev !== owned.dev || current.ino !== owned.ino ||
          await realpath(outDir) !== outDir) {
        throw Error("Review build changed ownership. Skipping cleanup of " + outDir);
      }
      await rm(outDir, { recursive: true, maxRetries: 3 });
    }
  }
}
