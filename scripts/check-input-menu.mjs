// Run after npm run build. Use private profiles and a simulated pad.
import assert from "node:assert/strict";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { _electron, chromium } from "playwright";
import { preview } from "vite";

await mkdir(".diag-captures", { recursive: true });
async function check(page, platform) {
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    window.pads = [];
    window.pulses = [];
    navigator.getGamepads = () => window.pads;
  });
  const mode = page.locator("#cr-step-mode");
  const settings = page.locator('[data-cmd="settings"]');
  const strength = page.locator("#cr-settings-rumble-strength");
  const test = page.locator("#cr-settings-rumble-test");
  const toggle = page.locator("#cr-settings-rumble-btn");
  const ready = async () => {
    await page.waitForFunction(() => window.__cartRaveBootstrapped && !document.getElementById("cr-boot-splash"), null, { timeout: 45000 });
    await page.click('[data-cmd="solo-page"]');
    for (let i = 0; i < 6 && await page.innerText("#cr-arena-name") !== "CART RAVE"; i++) {
      await page.click("#cr-arena-next");
    }
    assert.equal(await page.innerText("#cr-arena-name"), "CART RAVE");
  };
  try {
    await page.reload();
    await ready();
    for (let i = 0; i < 3 && !(await mode.innerText()).includes("CHECKOUT RUSH"); i++) await mode.press("ArrowRight");
    await page.reload();
    await ready();
    assert.ok((await mode.innerText()).includes("CHECKOUT RUSH"));
    await page.click("#cr-arena-next");
    assert.ok(!(await mode.innerText()).includes("CHECKOUT RUSH"));
    await page.click("#cr-arena-prev");
    assert.ok((await mode.innerText()).includes("CHECKOUT RUSH"));
    await page.screenshot({ path: `.diag-captures/${platform}-rush.jpg` });
    await page.click('[data-cmd="back"]');
    await settings.click();
    await page.click('[data-settings-tab="controls"]');
    assert.ok(await test.isDisabled());
    await page.evaluate(() => window.pads.push({
      id: "DualSense Wireless Controller (simulated)", index: 0, connected: true,
      axes: [0,0,0,0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      vibrationActuator: { playEffect: async (_, data) => { window.pulses.push(data); return "complete"; } },
    }));
    await page.waitForFunction(() => document.querySelector("#cr-settings-rumble-status").textContent.includes("simulated"));
    assert.equal(await toggle.getAttribute("aria-pressed"), "true");
    await strength.press("ArrowLeft");
    assert.equal(await strength.inputValue(), "95");
    await test.click();
    await page.waitForFunction(() => window.pulses.some(p => p.duration === 90 && Math.abs(p.strongMagnitude - 0.45 * 0.95) < 0.001));
    await page.screenshot({ path: `.diag-captures/${platform}-pad.jpg` });
    await strength.press("Home");
    assert.equal(await strength.inputValue(), "0");
    assert.ok(await test.isDisabled());
    await strength.press("End");
    await strength.press("ArrowLeft");
    await page.evaluate(() => { window.pads = []; });
    await page.waitForFunction(() => document.querySelector("#cr-settings-rumble-test").disabled);
    await toggle.click();
    await page.reload();
    await ready();
    await page.click('[data-cmd="back"]');
    await settings.click();
    await page.click('[data-settings-tab="controls"]');
    assert.equal(await strength.inputValue(), "95");
    assert.ok(await strength.isDisabled());
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    assert.deepEqual(errors, []);
    console.log(platform, "Rush refresh, late pad, test request, removal and saved preferences passed");
  } catch (error) {
    console.error(errors);
    await page.screenshot({ path: `.diag-captures/${platform}-failure.jpg` });
    throw error;
  }
}

const query = "?nettest=1&analytics=off&party=127.0.0.1:8899";
const server = await preview({ preview: { host: "127.0.0.1", open: false } });
try {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    await page.goto(server.resolvedUrls.local[0] + query);
    await check(page, "chrome");
  } finally { await browser.close(); }
} finally { await server.close(); }

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-input-"));
const app = await _electron.launch({
  env, args: [".", "--user-data-dir=" + profile, "--mute-audio", "--url=app://cart-clash/index.html" + query],
});
try { await check(await app.firstWindow(), "electron"); }
finally { await app.close(); }
