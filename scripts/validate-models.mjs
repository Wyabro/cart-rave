// Check the container, then actually decode it. The spec validator alone
// skips Draco and Meshopt payloads. Neither check rewrites the model.
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { mockConsoleLog, program, programReady } from "@gltf-transform/cli";
import validator from "gltf-validator";

const paths = process.argv.slice(2);
if (!paths.length) {
  for (const path of await readdir("public", { recursive: true })) {
    if (/\.glb$/i.test(path)) paths.push(join("public", path));
  }
  paths.sort();
}
if (!paths.length) throw Error("No GLB files found under public/");

const models = [];
const warnings = new Map();
const unsupported = new Set();
let errors = 0;
await programReady;
// Capture just the CLI's per-model tables in the report, keeping stdout short.
let inspection;
mockConsoleLog(line => inspection.push(line));
for (const path of paths) {
  const model = { path, decoded: false };
  models.push(model);
  try {
    const { issues } = await validator.validateBytes(await readFile(path), {
      uri: path, format: "glb", maxIssues: 0,
    });
    model.issues = issues;
    errors += issues.numErrors;
    for (const { code, message, pointer, severity } of issues.messages) {
      if (severity === 0) console.error(path, pointer ?? "/", code, message);
      if (severity === 1) warnings.set(code, (warnings.get(code) ?? 0) + 1);
      if (code === "UNSUPPORTED_EXTENSION") unsupported.add(message);
    }
    if (issues.numErrors) continue;
    inspection = [];
    await program.exec(["inspect", path], { format: "csv", silent: true });
    model.decoded = true;
    model.inspection = inspection;
  } catch (error) {
    errors++;
    model.error = String(error);
    console.error(path, String(error));
  }
}
await mkdir(".diag-captures", { recursive: true });
const report = ".diag-captures/model-validation.json";
await writeFile(report, JSON.stringify({ validator: validator.version(), models }, null, 2) + "\n");
for (const [code, count] of warnings) console.warn(`Warning: ${code} ×${count}`);
for (const message of unsupported) console.warn(message);
console.log(`[models] Decoded ${models.filter(m => m.decoded).length}/${models.length} GLBs, ${errors} errors. Full report: ${report}`);
if (errors) process.exitCode = 1;
