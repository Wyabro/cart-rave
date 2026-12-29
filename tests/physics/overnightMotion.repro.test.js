import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { it } from "vitest";

// Use the real engine here. The unit-test stub cannot reproduce a contact manifold.
const hook = new URL("../../scripts/replay/node-hooks.mjs", import.meta.url).href;
for (const script of ["slickrockShelf", "ramCoasting"]) {
  it(`checks ${script} with live Rapier`, () => {
    execFileSync(process.execPath, [
      "--experimental-wasm-modules",
      "--import", hook,
      fileURLToPath(new URL(`../rapier-live/${script}.mjs`, import.meta.url)),
    ], { timeout: 20_000, stdio: "pipe" });
  }, 25_000);
}
