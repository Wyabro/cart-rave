import { createServer } from "vite";
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const floorTest = process.argv.includes("--floor");
const levels = process.argv.slice(2).filter(arg => arg !== "--floor");
if (!levels.length) levels.push("classicRecord", "backrooms", "lastCheckout", "rooftop", "zanzibar", "slickrockDivide");
const server = await createServer({
  cacheDir: "node_modules/.vite-ram-probe",
  optimizeDeps: { entries: ["index.html"] },
  server: { host: "127.0.0.1", open: false, hmr: false },
  plugins: [{
    name: "isolated-ram-grip",
    enforce: "pre",
    config(c) { c.server.watch = null; },
    transform(code, id) {
      // These callbacks otherwise query the live scene instead of the restored pair.
      if (id.endsWith("/src/levels/lastCheckout.js") || id.endsWith("/src/levels/slickrockDivide.js")) {
        const pair = "world.contactPair(cart.collider,";
        if (!code.includes(pair)) throw Error("Check surface hook");
        return code.replace(pair, "(cart.probeWorld ?? world).contactPair(cart.collider,");
      }
      if (!id.endsWith("/src/simulation.js")) return;
      const marker = "let grip = gripBase;";
      if (!code.includes(marker)) throw Error("Check grip hook");
      return code.replace(marker, "let grip = gripBase * (cart.probeGrip ?? 1);");
    }
  }]
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  for (const level of levels) {
    const raw = gunzipSync(readFileSync(".diag-captures/pt02-" + level + ".ccr"));
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    try {
      await page.route("**/probe.ccr", r => r.fulfill({ body: raw }));
      await page.addInitScript(level => Object.assign(localStorage, {
        cartRaveUsername: "Probe", cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
        cartRaveLevel: level, cartRaveAiDifficulty: "hard", cartRaveQualityTier: "low",
        cartRaveTierMigration: "2", cartRaveMuted: "true"
      }), level);
      await page.goto(server.resolvedUrls.local[0] + "?room=solo&level=" + level +
        "&rules=classic&preset=low&renderer=webgl", { waitUntil: "domcontentloaded" });
      const rows = await page.evaluate(async ({level, floorTest}) => {
        const { getRoundState } = await import("/src/stores/gameStore.js");
        const { compare } = await import("/scripts/replay/ram-grip-world.mjs");
        const start = performance.now();
        while (getRoundState().phase !== "running") {
          if (performance.now() - start > 105000) throw Error("Solo startup timed out");
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        return compare(level, floorTest);
      }, { level, floorTest });
      writeFileSync(".diag-captures/" + (floorTest ? "floor-" : "grip-") + level + ".json", JSON.stringify(rows));
      console.log(level, rows.length);
    } catch (error) {
      console.error(level, error.message);
      process.exitCode = 1;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
