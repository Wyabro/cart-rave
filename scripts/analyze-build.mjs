// Use the production config, including the Rapier alias. Keep the analysis and
// its module sources outside dist, which is also used for desktop packaging.
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { build } from "vite";

const { values } = parseArgs({ options: { baseline: { type: "boolean" } } });
const sessionId = values.baseline ? "cart-clash-baseline" : "cart-clash-current";
const outDir = ".diag-captures/build-analysis";
// Rolldown appends both logs when the same session ID is reused. Clear only
// this slot's generated logs so snapshots stay independent and bounded.
for (const file of ["meta.json", "logs.json"]) {
  await rm(join("node_modules/.rolldown", sessionId, file), { force: true });
}

await build({
  logLevel: "warn",
  // The static DevTools hub embeds its panels under root-relative URLs.
  base: "/",
  build: {
    outDir, copyPublicDir: false,
    rolldownOptions: { devtools: { sessionId } },
  },
  devtools: {
    apply: "build",
    build: { withApp: true },
    builtinDevTools: {
      terminals: false, messages: false, inspect: false,
      integrations: { rolldown: true, vite: false, vitest: false, "vite-task": false, oxc: false },
    },
  },
});
// This preview has no public game assets. Open the report at its root.
await writeFile(join(outDir, "index.html"), '<!doctype html><meta http-equiv="refresh" content="0;url=/__devtools/">');
console.log("Run npm run preview:analysis and open its local URL.");
