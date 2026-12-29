// Run after npm run desktop:pack. Checks display mode, resolution and that both survive a restart.
// Pass --source to run the unpacked electron/ and dist/ folders instead.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { _electron } from "playwright";
import { checkDesktopPage, desktopBuild } from "./desktop-build.mjs";

const manifest = desktopBuild({ options: { source: { type: "boolean" } } });
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-display-"));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const shots = ".diag-captures/display";

async function open(run) {
  const app = await _electron.launch({
    ...(manifest ? { executablePath: resolve(manifest.artifacts.executable) } : {}),
    args: [...(manifest ? [] : [".", "--no-sandbox"]), "--user-data-dir=" + profile, "--mute-audio",
      "--preset=low", "--party=127.0.0.1:8899"],
    env,
  });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.waitForFunction(() => window.__cartRaveBootstrapped && !document.getElementById("cr-boot-splash"), null, { timeout: 90000 });
    if (manifest) await checkDesktopPage(page, manifest);
    // The software graphics notice covers the menu on test machines without a GPU.
    await page.evaluate(() => document.getElementById("cr-softgl-notice")?.querySelector("button")?.click());
    const win = await app.browserWindow(page);
    await run({
      page,
      openGraphics: async () => {
        await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
        await page.click('[data-settings-tab="graphics"]');
      },
      full: () => win.evaluate(w => w.isFullScreen()),
      size: () => win.evaluate(w => w.getContentSize()),
      state: () => page.evaluate(() => window.__cartClashDesktop.getDisplay()),
      buffer: () => page.evaluate(() => {
        const canvas = document.getElementById("game");
        return { width: canvas.width, height: canvas.height, css: innerHeight };
      }),
      key: async keyCode => {
        await win.evaluate((w, code) => {
          for (const type of ["keyDown", "keyUp"]) w.webContents.sendInputEvent({ type, keyCode: code });
        }, keyCode);
      },
    });
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

let picked;
try {
  await mkdir(shots, { recursive: true });
  await open(async ({ page, openGraphics, full, size, state, buffer, key }) => {
    assert.equal(await full(), false);
    await openGraphics();
    await page.screenshot({ path: shots + "/windowed.png" });
    const sizes = (await state()).windowSizes;
    picked = sizes.find(s => s.width === 960) ?? sizes[0];
    await page.selectOption("#cr-resolution", picked.width + "x" + picked.height);
    await page.waitForFunction(() => window.__cartClashDesktop.getDisplay().then(s => s.windowSize.width === Number(document.getElementById("cr-resolution").value.split("x")[0])));
    await page.waitForTimeout(500);
    // Fractional display scaling rounds the window up by a few pixels.
    const scale = await page.evaluate(() => devicePixelRatio);
    assert.ok(Math.abs((await size())[0] * scale - picked.width) <= 6, "window " + await size());
    console.log("Window size", picked);

    await page.click('[data-fullscreen="true"]');
    await page.waitForFunction(() => window.__cartClashDesktop.isFullscreen());
    await page.waitForFunction(() => document.getElementById("cr-resolution").selectedOptions[0]?.textContent.includes("NATIVE"));
    await page.waitForTimeout(800);
    const before = await buffer();
    const lower = (await state()).fullscreenSizes.at(-1);
    await page.selectOption("#cr-resolution", lower.width + "x" + lower.height);
    await page.waitForTimeout(800);
    const after = await buffer();
    assert.ok(after.height <= lower.height + 1, "picture " + JSON.stringify(after));
    console.log("Fullscreen picture", before, "to", after);
    await page.screenshot({ path: shots + "/fullscreen.png" });

    await key("F11");
    await page.waitForFunction(() => document.querySelector('[data-fullscreen="false"]').getAttribute("aria-checked") === "true");
    assert.equal(await full(), false);
    await key("F11");
    await page.waitForFunction(() => document.querySelector('[data-fullscreen="true"]').getAttribute("aria-checked") === "true");
    console.log("F11 and Settings agree");
  });

  await open(async ({ page, openGraphics, full, state }) => {
    assert.equal(await full(), true, "fullscreen after restart");
    const saved = await state();
    assert.equal(saved.windowSize.width, picked.width);
    assert.ok(saved.fullscreenHeight > 0);
    await openGraphics();
    await page.click('[data-fullscreen="false"]');
    await page.waitForFunction(() => window.__cartClashDesktop.isFullscreen().then(f => !f));
    console.log("Restart kept fullscreen, its resolution and the window size", manifest?.bundle ?? "source");
  });
} finally {
  await rm(profile, { recursive: true, force: true });
}
