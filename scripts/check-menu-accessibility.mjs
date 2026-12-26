// Run after npm run build. Scan the real menu in a disposable, local browser profile.
import { access, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium } from "playwright";
import { preview } from "vite";
import { CAPTURE_DIR, launchClientBrowser, makeClient } from "../tools/lib/harness.mjs";

const output = resolve(CAPTURE_DIR, "menu-accessibility.json");
const report = { screens: [], errors: [] };
let server, browser;
try {
  const { values } = parseArgs({ options: { dist: { type: "string", default: "dist" } } });
  const outDir = resolve(values.dist);
  await access(resolve(outDir, "index.html"));
  server = await preview({ configFile: false, publicDir: false, build: { outDir },
    preview: { host: "127.0.0.1", port: 0, open: false } });
  browser = await launchClientBrowser(chromium, { defaultChannel: "chrome" });
  const { page } = await makeClient(browser, {
    baseUrl: server.resolvedUrls.local[0], label: "a11y", viewport: { width: 1440, height: 900 },
    params: { analytics: "off", party: "127.0.0.1:8899" },
    storage: { cartRaveMuted: "true", cartRaveQualityTier: "high", cartRaveTierMigration: "2" },
    readyExpr: () => window.__cartRaveBootstrapped && !document.getElementById("cr-boot-splash"),
  });
  report.build = await page.locator('script[type="module"][src]').first().getAttribute("src");
  page.on("pageerror", error => report.errors.push(error.message));
  const click = selector => page.locator(selector).click();
  async function scan(screen, ready) {
    await page.locator(ready).first().waitFor({ state: "visible" });
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    const { testEngine, violations, incomplete } = await new AxeBuilder({ page }).analyze();
    report.engine = testEngine;
    report.screens.push({ screen, violations, incomplete });
    console.log(`[a11y] ${screen}: ${violations.length} failed rules, ${incomplete.length} for manual review`);
    for (const rule of violations) console.log(`  ${rule.id} (${rule.impact}) ×${rule.nodes.length} — ${rule.help}`);
  }

  // The boot splash can finish while the menu text is still fading in.
  await scan("Home", '#cr-root:not(.cr-menu-enter-pending) [data-cmd="solo-page"]:enabled');
  await click('[data-cmd="settings"]');
  for (const tab of ["audio", "graphics", "controls", "support"]) {
    const selector = `[data-settings-tab="${tab}"]`;
    await click(selector);
    const panel = "#" + await page.locator(selector).getAttribute("aria-controls");
    await page.locator(panel).waitFor({ state: "visible" });
    if (tab === "graphics" && await page.locator("#cr-advanced-switch").getAttribute("aria-expanded") !== "true") {
      await click("#cr-advanced-switch");
    }
    if (tab === "controls" && await page.locator("#cr-control-switch").getAttribute("aria-expanded") !== "true") {
      await click("#cr-control-switch");
    }
    await scan("Settings / " + tab, panel);
  }
  await click("#cr-settings-done");
  await click('[data-cmd="customize"]');
  await scan("Locker", "#cr-customize-color-row button[data-item]");
  await click('[data-tab="basket"]');
  await scan("Baskets", "#cr-customize-basket-row button[data-item]");
  await click("#cr-customize-back");
  await click("#cr-cup-open");
  for (const scene of ["opening", "expression"]) await click(`#cr-cup-scene[open][data-scene="${scene}"] button`);
  await scan("Break Room", "#cr-break-room[open] [data-drive]:enabled");
  if (report.errors.length || report.screens.some(s => s.violations.length)) process.exitCode = 1;
} catch (error) {
  report.errors.push(error.message);
  console.error(error);
  process.exitCode = 2;
} finally {
  await browser?.close();
  await server?.close();
  await mkdir(CAPTURE_DIR, { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
  console.log("[a11y] Full findings and manual checks", output);
}
