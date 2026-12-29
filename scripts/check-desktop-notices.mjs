import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { extractFile, listPackage } from "@electron/asar";
import { desktopNotices } from "./desktop-notices.mjs";
import { desktopBuild } from "./desktop-build.mjs";

const hash = data => createHash("sha256").update(data).digest("hex");
const media = /\.(glb|ico|png|webp|woff2|opus|mp3|ogg|wav|webm|mp4|svg|jpe?g|avif|gif|ttf|otf|woff|riv|bin)$/i;
const ledger = "docs/planning/store-media.sha256";
const files = ["public", "src"].flatMap(dir =>
  readdirSync(dir, { recursive: true }).filter(path => media.test(path))
    .map(path => dir + "/" + path.replaceAll("\\", "/"))
).sort();
const expected = files.map(path => hash(readFileSync(path)) + "  " + path).join("\n") + "\n";
if (process.argv.includes("--record")) {
  writeFileSync(ledger, expected);
  console.log("Recorded", files.length, "media files. Review the diff before committing.");
  process.exit(0);
}
assert.equal(readFileSync(ledger, "utf8").replaceAll("\r\n", "\n"), expected, "Review changed media sources");
// Retired references remain hashed. New files must still ship by default.
const references = new Set(["boost", "cargo", "drive", "ram", "boost.still", "cargo.still",
  "drive.still", "ram.still", "hud.still"].map(name => "src/assets/howto/" + name + ".webp"));
// FEEL-02 removed the drift loop. Wheel feedback still ships drift-ready.wav.
references.add("src/effects/drift-caster.wav");
const shipped = files.filter(path => !references.has(path));
function verifyMedia(paths, digest, target) {
  const remaining = new Map();
  for (const path of shipped) {
    const key = hash(readFileSync(path));
    if (!remaining.has(key)) remaining.set(key, []);
    remaining.get(key).push(path);
  }
  // Vite renames files. Consume one source per match, including duplicate content.
  const unknown = paths.filter(path => !remaining.get(digest(path))?.pop());
  const missing = [...remaining.values()].flat();
  assert.deepEqual({ unknown, missing }, { unknown: [], missing: [] },
    "Unreviewed or missing " + target + " media. Check build revision and source inventory.");
}
if (process.argv.includes("--dist-only")) {
  const built = readdirSync("dist", { recursive: true }).filter(path => media.test(path));
  verifyMedia(built, path => hash(readFileSync(join("dist", path))), "dist");
  console.log("Verified", built.length, "dist media files only. Windows package unchecked.");
  process.exit(0);
}
const build = desktopBuild();
const { portableDir, portableZip, portableZipSha256 } = build.artifacts;
assert(portableZip, "Missing portable ZIP");
assert.equal(hash(readFileSync(portableZip)), portableZipSha256);
function verify(relative, original) {
  const digest = hash(original);
  assert.equal(hash(readFileSync(join(portableDir, relative))), digest, relative);
  const bytes = execFileSync("tar", ["-xOf", portableZip, basename(portableDir) + "/" + relative],
    { maxBuffer: 256 * 1024 * 1024 });
  assert.equal(hash(bytes), digest, "ZIP " + relative);
}
for (const name of ["LICENSE", "LICENSES.chromium.html"]) {
  verify(name, readFileSync("node_modules/electron/dist/" + name));
}
verify("BUILD_INFO.json", readFileSync(join(portableDir, "BUILD_INFO.json")));
verify("CartClash.exe", readFileSync(build.artifacts.executable));
// Git can change CRLF in the source notices between worktrees. Compare the
// text separately, then require the archive and installed copy to match byte for byte.
const notices = readFileSync(join(portableDir, "THIRD-PARTY-NOTICES.txt"));
const normalizeLines = text => text.replaceAll("\r\n", "\n");
assert.ok(normalizeLines(notices.toString("utf8")) === normalizeLines(desktopNotices(build.sourceDist)),
  "THIRD-PARTY-NOTICES.txt differs from the source notices");
verify("THIRD-PARTY-NOTICES.txt", notices);
const archive = join(portableDir, "resources/app.asar");
verify("resources/app.asar", readFileSync(archive));
const packaged = listPackage(archive).filter(path => media.test(path))
  .map(path => path.replaceAll("\\", "/").replace(/^\//, ""));
verifyMedia(packaged, path => hash(extractFile(archive, join(path))), "package");
for (const name of readdirSync("public/draco/gltf")) {
  const normalize = bytes => name.endsWith(".js") ? bytes.toString().replaceAll("\r\n", "\n") : hash(bytes);
  assert.equal(normalize(extractFile(archive, join("dist/draco/gltf", name))),
    normalize(readFileSync("node_modules/three/examples/jsm/libs/draco/gltf/" + name)), name);
}
console.log("Verified", build.gitSha, build.bundle, "ZIP, executable, Electron, Chromium, client notices, Draco and", shipped.length, "media files.");
