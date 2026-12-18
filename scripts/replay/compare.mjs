import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { isDeepStrictEqual } from "node:util";
import { check, decode } from "./tape.mjs";

const [a, b] = process.argv
  .slice(2)
  .map((path) => JSON.parse(gunzipSync(readFileSync(path)), decode));
for (const field of [
  "level",
  "rules",
  "dt",
  "version",
  "variant",
  "roster",
  "local",
  "npcs",
]) {
  if (!isDeepStrictEqual(a[field], b[field])) throw Error("Different " + field);
}
for (const [i, f] of a.frames.entries()) {
  const other = b.frames[i];
  if (!other) throw Error("Second recording ends before step " + (i + 1));
  for (const key of [
    "axis",
    "ai",
    "remote",
    "ops",
    "scores",
    "zone",
    "modifiers",
    "reads",
    "delta",
    "now",
    "hash",
    "spillOps",
    "spills",
  ]) {
    if (!isDeepStrictEqual(f[key], other[key]))
      throw Error(`Step ${i + 1} different ${key}`);
  }
  f.poses.forEach((p, j) => check(i + 1, a.roster[j][0], p, other.poses[j]));
}
if (a.frames.length !== b.frames.length) throw Error("Different step counts");
console.log("Matched steps", a.frames.length);
