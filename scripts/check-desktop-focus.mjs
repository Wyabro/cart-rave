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
  await page.evaluate(() => { window.focusEvents.length = 0; });
  for (const key of ["w", "a", "ShiftLeft"]) await page.keyboard.down(key);
  await page.waitForFunction(() => {
    const { forward, turn, boostHeld } = window.__ccTest.getState().axis;
    return forward > 0 && turn !== 0 && boostHeld;
  });
  console.log("Held", (await state()).axis);
  await win.evaluate(w => w.minimize());
  // Wait for keyboard release easing while the test still holds every key.
  await page.waitForFunction(() => {
    const axis = window.__ccTest.getState().axis;
    return window.focusEvents.includes(false) && axis.forward === 0 && axis.turn === 0 && !axis.boostHeld;
  }, null, { polling: 100, timeout: 5000 });
  assert.ok(await win.evaluate(w => w.isMinimized()));
  await win.evaluate(w => { w.restore(); w.show(); w.focus(); });
  await page.waitForFunction(() => document.hasFocus() && window.focusEvents.at(-1) === true);
  assert.deepEqual((await state()).axis, neutral);
  for (const key of ["ShiftLeft", "a", "w"]) await page.keyboard.up(key);
  await page.keyboard.down("s");
  await page.waitForFunction(() => window.__ccTest.getState().axis.forward < 0);
  await page.keyboard.up("s");
  await page.waitForFunction(() => window.__ccTest.getState().axis.forward === 0);
  assert.deepEqual((await state()).axis, neutral);
  const after = await page.evaluate(() => window.__ccDiag.snapshot("round"));
  assert.equal(after.phase, "running");
  assert.ok(round.startedAtMs > 0);
  assert.equal(after.startedAtMs, round.startedAtMs);
  console.log("Focus passed", manifest.bundle, round.levelId, await page.evaluate(() => window.focusEvents));
} finally {
  await app.close();
}
