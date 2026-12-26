import { readFileSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";

const read = path => readFileSync(path, "utf8");
const manifest = JSON.parse(read("package.json"));
const { packages } = JSON.parse(read("package-lock.json"));
const path = "docs/reference/CREDITS.md";
const credits = read(path).replaceAll("\r\n", "\n");
// Publish exactly the in-game uses, excluding local skill demonstrations.
const game = credits.match(/<!-- simready-game:start -->\n([\s\S]+?)\n<!-- simready-game:end -->/);
assert(game, "Missing SimReady game credits");
const notices = game[1].split("\n").map(row => {
  const entry = row.match(/^- \[\x60([\w-]+)\x60\]\((https:\/\/huggingface\.co\/datasets\/nvidia\/simready-assets\/tree\/[a-f0-9]{40}\/\1)\) by NVIDIA · \[CC BY 4\.0\]\((https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/)\) · (.+) · (.+)$/);
  assert(entry, "Invalid SimReady credit or missing changes in " + row);
  const [, model, url, license, scene, changes] = entry;
  return model + " by NVIDIA · " + url + " · CC BY 4.0 " + license + " · " + scene + " · " + changes;
});
const noticeFile = "public/models/simready/ATTRIBUTION.txt";
const content = "NVIDIA SimReady Assets in Cart Clash\n\n" + notices.join("\n") + "\n";
if (process.argv.includes("--write")) writeFileSync(noticeFile, content);
else assert.equal(read(noticeFile).replaceAll("\r\n", "\n"), content, "Run node scripts/check-credits.mjs --write");

const start = "<!-- npm-credits:start -->";
const end = "<!-- npm-credits:end -->";
const rows = [
  start, '',
  "| Package | Manifest section | Range | Locked version | Declared license |",
  "|---|---|---|---|---|",
];
const tick = value => "`" + value + "`";
for (const section of ["dependencies", "devDependencies"]) {
  assert.deepEqual(manifest[section], packages[""][section], "Refresh the lockfile for " + section);
  for (const name of Object.keys(manifest[section]).sort()) {
    const entry = packages["node_modules/" + name];
    assert(entry?.version && entry.license, "Missing version or license for " + name);
    const link = "[" + tick(name) + "](https://www.npmjs.com/package/" + name + "/v/" + entry.version + ")";
    rows.push("| " + [link, section, tick(manifest[section][name]), tick(entry.version), entry.license].join(" | ") + " |");
  }
}
rows.push('', end);
const before = credits.split(start);
const after = credits.split(end);
assert(before.length === 2 && after.length === 2 && before[1].includes(end), "Invalid npm credits markers");
const expected = before[0] + rows.join("\n") + after[1];
if (process.argv.includes("--write")) writeFileSync(path, expected);
else if (expected !== credits) {
  console.error("Stale credits. Review the lockfile and run node scripts/check-credits.mjs --write");
  process.exitCode = 1;
} else console.log("Direct npm credits match the lockfile (" + (rows.length - 6) + " packages).");
