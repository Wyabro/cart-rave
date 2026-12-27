import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { desktopBuild } from "../../scripts/desktop-build.mjs";

function candidate(overrides = {}) {
  const portableDir = mkdtempSync(join(tmpdir(), "cart-clash-build-"));
  onTestFinished(() => rmSync(portableDir, { recursive: true, force: true }));
  const path = join(portableDir, "candidate.json");
  const executable = "CartClash.exe";
  const identity = { gitSha: "12345678", bundle: "abc-DEF_", electronVersion: "45.7.0" };
  const artifacts = { portableDir, executable: join(portableDir, executable) };
  writeFileSync(path, JSON.stringify({ ...identity, frozenAt: "2026-12-27", artifacts, ...overrides }));
  writeFileSync(join(portableDir, "BUILD_INFO.json"), JSON.stringify({
    ...identity, packagedAt: "2026-12-27", executable,
  }));
  return path;
}

it("uses the selected build with or without early panel checks and keeps the no-argument default", () => {
  const path = candidate();
  const options = { "early-panels": { type: "boolean" } };
  for (const args of [[path], [path, "--early-panels"], ["--early-panels", path]]) {
    expect(desktopBuild({ args, options, fallback: "unused.json" }).bundle).toBe("abc-DEF_");
  }
  expect(desktopBuild({ args: [], fallback: path }).gitSha).toBe("12345678");
});

it.each(["gitSha", "bundle", "electronVersion", "frozenAt"])("rejects a stale %s before opening the app", key => {
  const path = candidate({ [key]: "other" });
  expect(() => desktopBuild({ args: [path] })).toThrow(/differs from manifest/);
});

it("rejects another executable even for a matching build record", () => {
  const path = candidate();
  const build = desktopBuild({ args: [path] });
  build.artifacts.executable = "other/CartClash.exe";
  writeFileSync(path, JSON.stringify(build));
  expect(() => desktopBuild({ args: [path] })).toThrow("Unexpected executable");
});

it("keeps unpackaged save transfers separate from a selected Windows build", () => {
  const options = { source: { type: "boolean" } };
  expect(desktopBuild({ args: ["--source"], options })).toBeNull();
  expect(() => desktopBuild({ args: ["--source", "other.json"], options })).toThrow(/Choose/);
  expect(() => desktopBuild({ args: ["a.json", "b.json"] })).toThrow(/one Windows manifest/);
});
