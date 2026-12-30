// Run after npm run desktop:pack. Use the same isolated profile across real process exits.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { _electron } from "playwright";
import { checkDesktopPage, desktopBuild } from "./desktop-build.mjs";

const manifest = desktopBuild({ options: { "early-panels": { type: "boolean" } } });
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-saves-"));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

async function launch(check, earlyPanel = null) {
  const app = await _electron.launch({
    executablePath: resolve(manifest.artifacts.executable),
    args: ["--user-data-dir=" + profile, "--party=127.0.0.1:8899", "--mute-audio"],
    env,
  });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    await page.waitForFunction(() => window.__cartRaveBootstrapped);
    await checkDesktopPage(page, manifest);
    if (earlyPanel) {
      // Click in the renderer during the 420 ms fade. A late click would
      // miss the startup race and give a false pass.
      await page.waitForFunction(name => {
        const splash = document.getElementById("cr-boot-splash");
        if (!splash) throw new Error(name + " missed the splash overlap");
        if (!splash.classList.contains("cr-load--exit")) return false;
        if (name === "challenges") {
          document.querySelector('[data-action="customize"]').click();
          document.getElementById("cr-challenges-open").click();
        } else {
          document.querySelector('[data-action="' + name + '"]').click();
        }
        if (document.getElementById("cr-" + name + "-screen").getAttribute("aria-hidden") !== "false") {
          throw new Error(name + " did not open during splash exit");
        }
        return true;
      }, earlyPanel);
      await page.waitForSelector("#cr-boot-splash", { state: "detached" });
      // A panel that opens before idle warmup starts keeps the backdrop
      // covered. Verify the panel survived the splash and close it first.
      const screen = page.locator("#cr-" + earlyPanel + "-screen");
      assert.equal(await screen.getAttribute("aria-hidden"), "false", earlyPanel);
      assert.ok(await screen.isVisible(), earlyPanel);
      if (earlyPanel === "howto") await screen.frameLocator("iframe").locator("main").waitFor();
      await page.keyboard.press("Escape");
      await screen.waitFor({ state: "hidden" });
      if (earlyPanel === "challenges") {
        await page.keyboard.press("Escape");
        await page.locator("#cr-customize-screen").waitFor({ state: "hidden" });
      }
    }
    await page.waitForFunction(() => performance.getEntriesByName("cr:world-ready").length > 0, null, { timeout: 45000 });
    await check(page);
  } finally {
    await app.close();
  }
}

if (process.argv.includes("--early-panels")) {
  for (const panel of ["customize", "settings", "howto", "challenges"]) {
    await launch(async page => {
      await page.locator("[data-cmd=solo-page]").click({ trial: true });
      console.log("Early panel passed", manifest.bundle, panel);
    }, panel);
  }
}

const channels = ["vol", "sfx", "voice"];
const expected = {};
await launch(async page => {
  await page.click('[data-action="customize"]');
  await page.click('[data-tab="basket"]');
  const baskets = page.locator('#cr-customize-basket-row');
  assert.equal(await baskets.locator(".lk-lock, .lk-price").count(), 11);
  await baskets.locator('[data-item="jackpot"]').click();
  assert.equal(await page.locator("#cr-customize-done").isDisabled(), true);
  assert.equal(await page.locator("#lk-save, [data-tab=hooks]").count(), 0);
  await page.click("#cr-customize-back");
  // Reopen a pre-locker profile. Keep the selected basket, then equip a
  // different one. This profile is private to the packaged smoke test.
  await page.evaluate(() => {
    const unlocks = JSON.parse(localStorage.cartRaveUnlocks);
    delete unlocks.baskets;
    localStorage.cartRaveUnlocks = JSON.stringify(unlocks);
    localStorage.cartRaveCustomization = JSON.stringify({ basketId:"jackpot" });
  });
});
await launch(async page => {
  await page.click('[data-action="customize"]');
  await page.click('[data-tab="basket"]');
  const baskets = page.locator('#cr-customize-basket-row');
  assert.equal(await baskets.locator(".lk-lock, .lk-price").count(), 4);
  assert.equal(await baskets.locator('[aria-pressed="true"]').getAttribute("data-item"), "jackpot");
  expected.basket = "clean-up";
  await baskets.locator('[data-item="clean-up"]').click();
  await page.click('[data-tab="wheels"]');
  await page.click('[data-item="wheelruby"]');
  await page.click('[data-tab="grips"]');
  await page.click('[data-item="handleaqua"]');
  await page.click("#cr-customize-done");
  await page.click("#cr-customize-done");
  await page.click('[data-action="settings"]');
  for (const [i, channel] of channels.entries()) {
    const slider = page.locator("#cr-settings-" + channel + "-track");

    await slider.click({ trial: true });
    const before = Number(await slider.getAttribute("data-vol-pct"));
    await slider.press("ArrowRight");
    assert.equal(Number(await slider.getAttribute("data-vol-pct")), before + 5, channel + " keyboard step");
    const { width, height } = await slider.boundingBox();
    const target = [20, 40, 80][i];
    await slider.click({ position: { x: width * target / 100, y: height / 2 } });
    expected[channel] = await slider.getAttribute("data-vol-pct");
    assert.ok(Math.abs(Number(expected[channel]) - target) <= 1, channel + " volume " + expected[channel]);
    assert.notEqual(Number(expected[channel]), before);
  }
  await page.click('[data-settings-tab="graphics"]');
  expected.tier = await page.locator('#cr-quality-seg [data-tier="low"]').getAttribute("aria-checked") === "true" ? "medium" : "low";
  await page.click('#cr-quality-seg [data-tier="' + expected.tier + '"]');
  await page.click('[data-settings-tab="audio"]');
  await page.click("#cr-settings-mute-btn");
  await page.click("#cr-settings-done");
  console.log("Saved", expected);
});

for (const muted of [true, false]) {
  await launch(async page => {
    await page.click('[data-action="customize"]');
    await page.click('[data-tab="basket"]');
    assert.equal(await page.locator('#cr-customize-basket-row [aria-pressed="true"]').getAttribute("data-item"), expected.basket);
    for (const [tab, id] of [["wheels", "wheelruby"], ["grips", "handleaqua"]]) {
      await page.click(`[data-tab="${tab}"]`);
      assert.equal(await page.getAttribute(`[data-section="${tab}"] [aria-pressed="true"]`, "data-item"), id);
    }
    await page.click("#cr-customize-done");
    await page.click('[data-action="settings"]');
    assert.equal(await page.locator('#cr-quality-seg [aria-checked="true"]').getAttribute("data-tier"), expected.tier);
    assert.equal(await page.locator("#cr-settings-mute-btn.muted").count(), Number(muted));
    for (const channel of channels) {
      const slider = page.locator("#cr-settings-" + channel + "-track");
      assert.equal(await slider.getAttribute("data-vol-pct"), expected[channel]);
      assert.equal(await slider.getAttribute("aria-valuenow"), muted ? "0" : expected[channel]);
    }
    if (muted) await page.click("#cr-settings-mute-btn");
    await page.click("#cr-settings-done");
    console.log("Restart passed", manifest.gitSha, manifest.bundle, { muted });
  });
}
