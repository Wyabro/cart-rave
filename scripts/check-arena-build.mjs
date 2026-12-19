// Run after npm run build -- --manifest
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { MULTIPLAYER_LEVEL_IDS, QUICKPLAY_ARENA_IDS } from "../shared/arenaPool.js";
import { ARENA_CATALOG } from "../src/levels/arenaCatalog.js";

const root = process.argv[2] ?? "dist";
const manifest = JSON.parse(readFileSync(join(root, ".vite/manifest.json"), "utf8"));
const arenas = {
  classicRecord: "classicRecord",
  backrooms: "backroomsSupermarket",
  zanzibar: "zanzibarPlatform",
  rooftop: "rooftop",
  slickrockDivide: "slickrockDivide",
};
const ids = Object.keys(arenas);
assert.deepEqual(QUICKPLAY_ARENA_IDS, ids);
assert.deepEqual([...MULTIPLAYER_LEVEL_IDS].sort(), [...ids].sort());
assert.deepEqual(ARENA_CATALOG.filter(a => a.quickplay).map(a => a.id), ids);

const reachable = new Set();
function visit(key) {
  if (reachable.has(key)) return;
  reachable.add(key);
  const chunk = manifest[key];
  assert.ok(chunk, "Missing manifest entry " + key);
  assert.ok(statSync(join(root, chunk.file)).size, "Empty file " + chunk.file);
  for (const child of [...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])]) visit(child);
}
visit("index.html");
assert.ok(!manifest["src/levels/lastCheckout.js"], "Checkout preview in production build");
console.log(manifest["index.html"].file);
for (const [id, name] of Object.entries(arenas)) {
  const key = "src/levels/" + name + ".js";
  assert.ok(reachable.has(key), "Unreachable arena " + id);
  console.log(id, manifest[key].file);
}
