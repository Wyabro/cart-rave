import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { extractFile, listPackage } from "@electron/asar";
import { desktopNotices } from "./desktop-notices.mjs";

const hash = data => createHash("sha256").update(data).digest("hex");
const media = /\.(glb|ico|png|webp|woff2|opus|mp3|ogg|wav|webm|mp4|svg|jpe?g|avif|gif|ttf|otf|woff)$/i;
const ledger = "docs/planning/store-media.sha256";
const files = ["public", "src/assets"].flatMap(dir =>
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
const { portableDir, portableZip, portableZipSha256 } =
  JSON.parse(readFileSync("release/FROZEN_COMPARISON.json")).artifacts;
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
verify("THIRD-PARTY-NOTICES.txt", desktopNotices("dist"));
const archive = join(portableDir, "resources/app.asar");
verify("resources/app.asar", readFileSync(archive));
const packaged = listPackage(archive).filter(path => media.test(path))
  .map(path => path.replaceAll("\\", "/").replace(/^\//, ""));
const digests = packaged.map(path => hash(extractFile(archive, join(path)))).sort();
assert.deepEqual(digests, files.map(path => hash(readFileSync(path))).sort(), "Unreviewed or missing package media");
for (const name of readdirSync("public/draco/gltf")) {
  const normalize = bytes => name.endsWith(".js") ? bytes.toString().replaceAll("\r\n", "\n") : hash(bytes);
  assert.equal(normalize(extractFile(archive, join("dist/draco/gltf", name))),
    normalize(readFileSync("node_modules/three/examples/jsm/libs/draco/gltf/" + name)), name);
}
console.log("Verified ZIP, Electron, Chromium, client notices, Draco and", files.length, "media files.");
