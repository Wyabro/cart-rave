// Run after npm run desktop:pack. Exercise native window focus changes during Solo.
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { _electron } from "playwright";

const manifest = JSON.parse(await readFile("release/FROZEN_COMPARISON.json", "utf8"));
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-focus-"));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({
  executablePath: resolve(manifest.artifacts.executable),
  args: ["--user-data-dir=" + profile, "--party=127.0.0.1:8899", "--diag=1", "--mute-audio"],
  env,
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  await page.waitForFunction(() => window.__cartRaveBootstrapped);
  assert.equal(await page.evaluate(async () => (await window.__cartClashDesktop.getInfo()).packaged), true);
  assert.ok(await page.evaluate(hash => Array.from(document.scripts).some(s => s.src.includes(hash)), manifest.bundle));
  const url = new URL(page.url());
  url.searchParams.set("nettest", "1");
  url.searchParams.set("room", "solo");
  await page.goto(url.href);
  await page.waitForFunction(() => window.__ccTest?.ready);
  await page.waitForFunction(() => window.__ccTest.getState().phase === "running", null, { timeout: 60000 });
  const win = await app.browserWindow(page);
  const state = () => page.evaluate(() => window.__ccTest.getState());
  const neutral = { forward: 0, turn: 0, boostHeld: false };
  const round = await page.evaluate(() => window.__ccDiag.snapshot("round"));
  assert.equal(round.mode, "solo");
  await page.evaluate(() => {
    window.focusEvents = [];
    window.__cartClashDesktop.onFocusChange(focused => window.focusEvents.push(focused));
  });
  await win.evaluate(w => { w.show(); w.focus(); });
  await page.waitForFunction(() => document.hasFocus(), null, { timeout: 5000 });
  assert.ok(await win.evaluate(w => w.isFocused()));
  await page.evaluate(() => {
    window.fullscreenEvents = [];
    window.__cartClashDesktop.onFullscreenChange(value => window.fullscreenEvents.push(value));
  });
  const toggle = async (shortcut, expected) => {
    await win.evaluate((w, key) => {
      // Exercise the main process before-input-event handler, not a DOM key event.
      const input = key === "F11" ? { keyCode: "F11" } : { keyCode: "Enter", modifiers: ["alt"] };
      for (const type of ["keyDown", "keyUp"]) w.webContents.sendInputEvent({ type, ...input });
    }, shortcut);
    await page.waitForFunction(value => window.fullscreenEvents.at(-1) === value, expected, { timeout: 5000 });
    assert.equal(await win.evaluate(w => w.isFullScreen()), expected);
    assert.equal(await page.evaluate(() => window.__cartClashDesktop.isFullscreen()), expected);
    console.log(shortcut, expected);
  };
  // Move native focus without using another application or hiding the game.
  const other = await app.evaluateHandle(({ BrowserWindow }) => new BrowserWindow({
    title: "Cart Clash focus check", width: 240, height: 100, show: false, skipTaskbar: true,
  }));
  async function checkFocus(minimize) {
    await page.evaluate(() => { window.focusEvents.length = 0; });
    for (const key of ["w", "a", "ShiftLeft"]) await page.keyboard.down(key);
    await page.waitForFunction(() => {
      const { forward, turn, boostHeld } = window.__ccTest.getState().axis;
      return forward > 0 && turn !== 0 && boostHeld;
    });

    if (minimize) {
      await win.evaluate(w => w.minimize());
    } else {
      await other.evaluate(async w => {
        const focused = new Promise(resolve => w.once("focus", resolve));
        w.show();
        w.focus();
        if (!w.isFocused()) await Promise.race([
          focused,
          new Promise((_, reject) => setTimeout(() => reject(new Error("Test window did not gain focus")), 5000)),
        ]);
      });
    }
    // Wait for keyboard release easing while the test still holds every key.
    await page.waitForFunction(() => {
      const axis = window.__ccTest.getState().axis;
      return window.focusEvents.includes(false) && axis.forward === 0 && axis.turn === 0 && !axis.boostHeld;
    }, null, { polling: 100, timeout: 5000 });
    assert.equal(await win.evaluate(w => w.isMinimized()), minimize);
    if (!minimize) {
      assert.ok(await other.evaluate(w => w.isFocused()));
      assert.ok(await win.evaluate(w => w.isVisible() && !w.isFocused()));
    }
    await win.evaluate(w => { if (w.isMinimized()) w.restore(); w.focus(); });
    if (!minimize) await other.evaluate(w => w.hide());
    await page.waitForFunction(() => document.hasFocus() && window.focusEvents.at(-1) === true);
    assert.deepEqual((await state()).axis, neutral);
    for (const key of ["ShiftLeft", "a", "w"]) await page.keyboard.up(key);
    await page.keyboard.down("s");
    await page.waitForFunction(() => window.__ccTest.getState().axis.forward < 0);
    await page.keyboard.up("s");
    await page.waitForFunction(() => window.__ccTest.getState().axis.forward === 0);
    assert.deepEqual((await state()).axis, neutral);
    assert.deepEqual(await page.evaluate(() => window.focusEvents), [false, true]);
    console.log(minimize ? "Minimize passed" : "Window switch passed");
  }
  try {
    await checkFocus(true);
    await checkFocus(false);
    await toggle("F11", true);
    await checkFocus(false);
    await toggle("Alt+Enter", false);
    await toggle("Alt+Enter", true);
    await toggle("F11", false);
    assert.deepEqual(await page.evaluate(() => window.fullscreenEvents), [true, false, true, false]);
  } finally {
    await other.evaluate(w => w.destroy());
  }
  const after = await page.evaluate(() => window.__ccDiag.snapshot("round"));
  assert.equal(after.phase, "running");
  assert.ok(round.startedAtMs > 0);
  assert.equal(after.startedAtMs, round.startedAtMs);
  console.log("Focus passed", manifest.bundle, round.levelId, await page.evaluate(() => window.focusEvents));
} finally {
  await app.close();
}
