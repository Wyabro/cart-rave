import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

// Run from the project root. The packager records project-relative paths.
export function desktopBuild({ args = process.argv.slice(2), fallback = "release/FROZEN_COMPARISON.json", options } = {}) {
  const { positionals, values } = parseArgs({ args, options, allowPositionals: true });
  assert.ok(positionals.length <= 1, "Expected one Windows manifest");
  if (values.source) {
    assert.equal(positionals.length, 0, "Choose --source or a Windows manifest");
    return null;
  }
  const read = path => JSON.parse(readFileSync(path, "utf8"));
  const build = read(positionals[0] ?? fallback);
  const { portableDir, executable } = build.artifacts;
  const info = read(join(portableDir, "BUILD_INFO.json"));
  assert.equal(resolve(executable), resolve(portableDir, "CartClash.exe"), "Unexpected executable path");
  assert.equal(info.executable, "CartClash.exe");
  for (const key of ["gitSha", "bundle", "electronVersion"]) {
    assert.ok(build[key], "Missing " + key);
    assert.equal(info[key], build[key], "BUILD_INFO.json differs from manifest for " + key);
  }
  assert.equal(info.packagedAt, build.frozenAt, "Package timestamp differs from manifest");
  return build;
}

export async function checkDesktopPage(page, build) {
  const loaded = await page.evaluate(async bundle => {
    const info = await window.__cartClashDesktop.getInfo();
    return info.packaged && Array.from(document.scripts).some(script =>
      script.src && new URL(script.src).pathname.endsWith("/assets/index-" + bundle + ".js"));
  }, build.bundle);
  assert.ok(loaded, "Expected packaged client " + build.gitSha + " / " + build.bundle);
}
