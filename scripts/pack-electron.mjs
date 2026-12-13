/**
 * pack-electron.mjs — Package the built Vite `dist/` assets into a portable Windows x64
 * Electron build at `release/CartClash-win32-x64/CartClash.exe`.
 *
 * Stages only `dist/`, `electron/`, and a minimal `package.json` so devDependencies
 * (Playwright, Wrangler, Vite, etc.) and art sources never bloat the packaged app.
 *
 * Usage:
 *   npm run desktop:pack
 *   node scripts/pack-electron.mjs
 */

import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { execFileSync, execSync } from "node:child_process";
import { packager } from "@electron/packager";

function gitSha() {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

async function detectBundleHash(distDir) {
  try {
    const html = await readFile(join(distDir, "index.html"), "utf8");
    const m = /index-([A-Za-z0-9_-]{6,})\.js/.exec(html);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function main() {
  const rootDir = process.cwd();
  const distDir = resolve(rootDir, "dist");
  const electronDir = resolve(rootDir, "electron");
  const outDir = resolve(rootDir, "release");
  const stageDir = resolve(rootDir, "tmp", "electron-stage");

  if (!existsSync(join(distDir, "index.html"))) {
    console.error("[pack-electron] dist/index.html missing — run `npm run build` first.");
    process.exit(2);
  }

  const rootPkg = JSON.parse(await readFile(resolve(rootDir, "package.json"), "utf8"));
  const electronPkg = JSON.parse(
    await readFile(resolve(rootDir, "node_modules", "electron", "package.json"), "utf8"),
  );
  const sha = gitSha();
  const bundle = await detectBundleHash(distDir);
  const version = rootPkg.version || "0.1.0";
  const freezeMode = process.argv.includes("--freeze");
  const baseAppName = freezeMode && bundle ? `CartClash-${bundle}` : "CartClash";

  await rm(stageDir, { recursive: true, force: true });
  await mkdir(stageDir, { recursive: true });

  await cp(distDir, join(stageDir, "dist"), { recursive: true });
  await cp(electronDir, join(stageDir, "electron"), { recursive: true });
  await writeFile(
    join(stageDir, "package.json"),
    `${JSON.stringify(
      {
        name: "cart-clash",
        productName: "Cart Clash",
        version,
        description: "Cart Clash desktop build (Windows x64)",
        main: "electron/main.cjs",
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  console.log(`[pack-electron] packaging dist/ (sha=${sha}, bundle=${bundle ?? "n/a"}) with Electron ${electronPkg.version}...`);

  let targetName = baseAppName;
  let appPaths;
  try {
    appPaths = await packager({
      dir: stageDir,
      out: outDir,
      name: targetName,
      executableName: "CartClash",
      platform: "win32",
      arch: "x64",
      electronVersion: electronPkg.version,
      asar: true,
      overwrite: true,
      appVersion: version,
      win32metadata: {
        CompanyName: "Cart Clash",
        FileDescription: "Cart Clash",
        OriginalFilename: "CartClash.exe",
        ProductName: "Cart Clash",
      },
    });
  } catch (err) {
    if (err?.code === "EBUSY" && bundle && targetName === "CartClash") {
      targetName = `CartClash-${bundle}`;
      console.warn(`[pack-electron] release/CartClash-win32-x64 is locked (EBUSY); packaging into release/${targetName}-win32-x64 instead.`);
      appPaths = await packager({
        dir: stageDir,
        out: outDir,
        name: targetName,
        executableName: "CartClash",
        platform: "win32",
        arch: "x64",
        electronVersion: electronPkg.version,
        asar: true,
        overwrite: true,
        appVersion: version,
        win32metadata: {
          CompanyName: "Cart Clash",
          FileDescription: "Cart Clash",
          OriginalFilename: "CartClash.exe",
          ProductName: "Cart Clash",
        },
      });
    } else {
      throw err;
    }
  }

  await rm(stageDir, { recursive: true, force: true });

  const packagedDir = appPaths[0];
  const folderName = `${targetName}-win32-x64`;
  const portableZipName = `${folderName}-portable.zip`;
  const portableZipPath = join(outDir, portableZipName);
  const packagedAt = new Date().toISOString();

  const buildInfo = {
    product: "Cart Clash",
    platform: "win32",
    arch: "x64",
    version,
    gitSha: sha,
    bundle,
    electronVersion: electronPkg.version,
    packagedAt,
    executable: "CartClash.exe",
    launchExamples: [
      ".\\CartClash.exe",
      ".\\CartClash.exe --room=solo --level=classic --preset=high",
      ".\\CartClash.exe --fullscreen",
      ".\\CartClash.exe --party=127.0.0.1:8899",
    ],
  };

  await writeFile(
    join(packagedDir, "BUILD_INFO.json"),
    `${JSON.stringify(buildInfo, null, 2)}\n`,
    "utf8",
  );

  const readmePortable = [
    "CART CLASH — PORTABLE WINDOWS x64 BUILD",
    "========================================",
    "",
    `Build SHA:       ${sha}`,
    `Bundle Hash:     ${bundle ?? "n/a"}`,
    `Electron:        ${electronPkg.version}`,
    `Packaged At:     ${packagedAt}`,
    "",
    "HOW TO RUN ON A SECOND WINDOWS PC",
    "1. Extract the entire CartClash-win32-x64 folder anywhere (e.g. Desktop or USB).",
    "2. Double-click CartClash.exe (no installer or Node.js required).",
    "3. Fullscreen toggle: F11 or Alt+Enter (or launch with --fullscreen).",
    "4. Friends rooms: click COPY in the Friends lobby to copy a valid",
    "   https://www.cartclash.lol/?room=CODE link for browser friends.",
    "5. Steamworks is isolated/stubbed in this test build (no Steam client needed).",
    "",
    "CLI EXAMPLES (PowerShell / cmd)",
    "  .\\CartClash.exe",
    "  .\\CartClash.exe --fullscreen",
    "  .\\CartClash.exe --room=solo --level=classic --preset=high",
    "  .\\CartClash.exe --party=127.0.0.1:8899",
    "",
  ].join("\r\n");

  await writeFile(join(packagedDir, "README-PORTABLE.txt"), readmePortable, "utf8");

  await rm(portableZipPath, { force: true });
  let portableZipSha256 = null;
  let portableZipBytes = null;
  try {
    // Windows 10/11 includes bsdtar (`tar.exe -a -cf`), which is fast and handles large Electron dirs reliably.
    execFileSync("tar", ["-a", "-cf", portableZipPath, "-C", outDir, folderName], {
      stdio: "inherit",
    });
    const zipBuf = await readFile(portableZipPath);
    portableZipSha256 = createHash("sha256").update(zipBuf).digest("hex");
    portableZipBytes = (await stat(portableZipPath)).size;
  } catch (err) {
    console.warn("[pack-electron] warning: portable zip creation failed:", err?.message ?? err);
  }

  const frozenComparison = {
    schema: "cart-clash-frozen-comparison/v1",
    purpose: "PORT-02 side-by-side Electron vs Chrome parity & 2-PC verification (Kimi + Wyatt)",
    frozenAt: packagedAt,
    gitSha: sha,
    bundle,
    electronVersion: electronPkg.version,
    steamworksIsolated: true,
    artifacts: {
      portableDir: `release/${folderName}`,
      executable: `release/${folderName}/CartClash.exe`,
      portableZip: portableZipSha256 ? `release/${portableZipName}` : null,
      portableZipBytes,
      portableZipSha256,
    },
    comparisonCommands: {
      chromeBaseline: "npm run port:baseline",
      electronCartRaveHigh: `.\\release\\${folderName}\\CartClash.exe --room=solo --level=classic --preset=high`,
      electronLocalMulti: `.\\release\\${folderName}\\CartClash.exe --party=127.0.0.1:8899`,
    },
    notes: [
      "Both Chrome (`dist/`) and Electron (`app://cart-clash/` from the same `dist/`) share identical bundle hash, simulation, and P2P netcode.",
      "Do not rebuild `dist/` mid-comparison without updating this manifest.",
      "Clear ELECTRON_RUN_AS_NODE in IDE shells before launching CartClash.exe.",
    ],
  };

  await writeFile(
    join(outDir, "FROZEN_COMPARISON.json"),
    `${JSON.stringify(frozenComparison, null, 2)}\n`,
    "utf8",
  );

  console.log(`[pack-electron] packaged → ${packagedDir}`);
  console.log(`[pack-electron] executable → ${join(packagedDir, "CartClash.exe")}`);
  if (portableZipSha256) {
    console.log(
      `[pack-electron] portable zip → ${portableZipPath} (${(portableZipBytes / (1024 * 1024)).toFixed(1)} MB, sha256=${portableZipSha256.slice(0, 12)})`,
    );
  }
  console.log(`[pack-electron] frozen manifest → ${join(outDir, "FROZEN_COMPARISON.json")}`);
}

main().catch((err) => {
  console.error("[pack-electron] FAILED:", err);
  process.exit(1);
});
