// @vitest-environment node
import { existsSync } from "node:fs";
import { link, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { build } from "vite";
import { withReviewBuild } from "../../scripts/review-build.mjs";
import { captureSizes, spaceWarning } from "../../tools/capture-size.mjs";

vi.mock("vite", () => ({
  build: vi.fn(async ({ build: { outDir } }) => writeFile(join(outDir, "index.html"), "game")),
}));

let dir;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "cc-capture-test-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

it("cleans parallel builds independently and retains the evidence", async () => {
  const second = await mkdtemp(join(dir, "second-"));
  await withReviewBuild(dir, async first => {
    expect(build).toHaveBeenCalledWith(expect.objectContaining({ logLevel: "warn" }));
    await writeFile(join(dir, "report.json"), "{}");
    await withReviewBuild(second, async next => {
      expect(next).not.toBe(first);
      expect(await readFile(join(next, "index.html"), "utf8")).toBe("game");
    });
    expect(existsSync(join(second, "build"))).toBe(false);
    expect(existsSync(join(first, "index.html"))).toBe(true);
  });
  expect(existsSync(join(dir, "build"))).toBe(false);
  expect(await readFile(join(dir, "report.json"), "utf8")).toBe("{}");
});

it("cleans an interrupted review and a rejected build", async () => {
  const fail = async () => { throw Error("failed"); };
  await expect(withReviewBuild(dir, fail)).rejects.toThrow("failed");
  expect(existsSync(join(dir, "build"))).toBe(false);
  build.mockImplementationOnce(fail);
  await expect(withReviewBuild(dir, () => {})).rejects.toThrow("failed");
  expect(existsSync(join(dir, "build"))).toBe(false);
});

it("retains an explicit comparison and refuses to adopt it on another run", async () => {
  await withReviewBuild(dir, () => {}, { keep: true });
  await expect(withReviewBuild(dir, () => {})).rejects.toMatchObject({ code: "EEXIST" });
  expect(await readFile(join(dir, "build", "index.html"), "utf8")).toBe("game");
});

it("leaves a replacement folder alone", async () => {
  await expect(withReviewBuild(dir, async path => {
    await rename(path, join(dir, "original"));
    await mkdir(path);
    await writeFile(join(path, "source.wav"), "voice");
  })).rejects.toThrow("Skipping cleanup");
  expect(await readFile(join(dir, "build", "source.wav"), "utf8")).toBe("voice");
});

it("skips linked folders, deduplicates hard links and identifies nested checkouts and previews", async () => {
  const trial = join(dir, "trial");
  await mkdir(join(trial, "assets"), { recursive: true });
  await mkdir(join(trial, "sounds"));
  await writeFile(join(trial, "index.html"), "1234");
  await writeFile(join(trial, ".git"), "git");
  await link(join(trial, "index.html"), join(trial, "assets", "copy"));
  await writeFile(join(dir, "one"), "x");
  await symlink(dir, join(trial, "loop"), process.platform === "win32" ? "junction" : "dir");
  expect(captureSizes(dir)).toEqual({
    bytes: 8, skipped: 1,
    rows: [
      { name: "trial", worktree: true, builds: 1, bytes: 7 },
      { name: "one", worktree: false, builds: 0, bytes: 1 },
    ],
  });
});

it("warns only below the free space threshold", () => {
  expect(spaceWarning(25 * 2 ** 30)).toBe("");
  expect(spaceWarning(24 * 2 ** 30)).toContain("npm run captures:size");
});
