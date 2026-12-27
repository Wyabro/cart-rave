// Run after desktop:pack. Exercise the packaged app:// route with private saves.
// The Identity Theft reward cue opens standings directly with Kevin’s unlocked parts.
import assert from "node:assert/strict";
import { mkdir, mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { _electron } from "playwright";
import { checkDesktopPage, desktopBuild } from "./desktop-build.mjs";

const build = desktopBuild();
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-cup-"));
const dir = resolve(".diag-captures", "desktop-" + build.gitSha);
await mkdir(dir, { recursive:true });
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({
  executablePath:resolve(build.artifacts.executable), env,
  args:["--user-data-dir=" + profile, "--mute-audio", "--party=127.0.0.1:8899",
    "--url=app://cart-clash/index.html?nettest=1&analytics=off"],
});
const page = await app.firstWindow();
page.setDefaultTimeout(18000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("response", response => {
  if (response.url().startsWith("app:") && response.status() >= 400) errors.push(response.url());
});
const shot = label => page.screenshot({ path:resolve(dir, label + ".jpg"), quality:90 });
const click = selector => page.locator(selector).click();
const gate = "#cr-cup-scene";
let moved;
try {
  await page.waitForFunction(() => window.__cartRaveBootstrapped && !document.getElementById("cr-boot-splash"), null, { timeout:45000 });
  await checkDesktopPage(page, build);
  await click("#cr-cup-open");
  await page.waitForSelector(gate + "[open]");
  await page.keyboard.press("Escape");
  // Personal Expression follows the opening, even when the first film is skipped.
  await click(gate + "[open] button");
  const room = "#cr-break-room";
  await page.waitForSelector(room + " [data-drive]:enabled");
  await shot("break-room");
  await click(room + " [data-drive]");
  await page.waitForSelector(room + "[data-driving]");
  await page.keyboard.down("w");
  await page.keyboard.press("Space");
  await page.waitForTimeout(450);
  await page.keyboard.up("w");
  await shot("free-drive");
  await page.keyboard.press("f");
  await page.waitForSelector(room + ":not([data-driving])");
  await click(room + ' [data-station="schedule"]');
  const schedule = "#cr-cup-screen[open]";
  await page.waitForSelector(schedule);
  const hasSheets = await page.locator(schedule + " [data-panel=difficulty]").count();
  if (hasSheets) {
    await shot("schedule");
    for (const panel of ["standings", "stamps"]) {
      const opener = schedule + " [data-panel=" + panel + "]";
      await click(opener);
      await page.waitForSelector(schedule + " [data-sheet=" + panel + "]");
      await shot(panel);
      await page.keyboard.press("Escape");
      await page.waitForSelector(opener + ":focus");
    }
  }
  await click('#cr-cup-screen [data-action="back"]');
  await page.waitForSelector(room + " [data-drive]:enabled");
  await click('#cr-break-room [data-station="locker"]');
  await page.waitForSelector("#cr-customize-cart-holder canvas");
  await click('[data-tab="parts"]');
  await click('[data-item="catEye"]');
  await click('[data-item="tie"]');
  assert.equal(await page.locator("#lk-save, [data-tab=hooks]").count(), 0);
  assert.ok(await page.isDisabled("#cr-customize-done"));
  await page.waitForTimeout(700);
  await shot("locker");
  await click('#cr-customize-screen [data-station="card"]');
  assert.equal(await page.locator(".lk-stamps button").count(), 10);
  await click("#cr-customize-back");
  await click('#cr-break-room [data-action="back"]');
  await page.waitForSelector("#cr-break-room", { state:"hidden" });
  await page.evaluate(() => document.getElementById("cr-cup-screen")
    .dispatchEvent(new CustomEvent("cup-standings", { detail:{ rewards:["identity"] } })));
  await page.waitForSelector("#cr-cup-screen[open]");
  assert.equal(await page.locator("#cr-cup-scene").count(), 0);
  assert.equal(await page.locator("[data-cup-round]").count(), 5);
  if (hasSheets) {
    await shot("schedule-reward");
    await click(schedule + " [data-panel=difficulty]");
  }
  await click('[data-cup-difficulty="easy"]');
  await click('[data-cup-round="0"]');
  await page.waitForFunction(() => {
    const scene = document.querySelector("#cr-cup-scene[open] button");
    if (scene) scene.click();
    return window.__ccTest?.getState().phase === "running";
  }, null, { timeout:75000 });
  const pose = () => page.evaluate(() => {
    const state = window.__ccTest.getState();
    return {
      cart: state.carts.find(c => c.slot === state.localSlotIndex), count: state.carts.length,
      forward: state.axis.forward, focused: document.hasFocus(), phase: state.phase,
    };
  });
  const first = await pose();
  assert.equal(first.count, 4);
  await page.keyboard.down("w");
  await page.waitForTimeout(1650);
  const last = await pose();
  await page.keyboard.up("w");
  await shot("drive");
  moved = Math.hypot(first.cart.x - last.cart.x, first.cart.z - last.cart.z);
  console.log("Drive", { forward: last.forward, focused: last.focused, phase: last.phase, moved });
  assert.ok(last.forward > 0, "Forward input did not reach the cart");
  assert.ok(moved > .5, "Player did not drive");
  assert.deepEqual(errors, []);
} catch (error) {
  await shot("failed").catch(() => {});
  console.error(errors, (await page.locator("body").innerText()).slice(-500));
  throw error;
} finally {
  // With analytics off the report queue can be empty. The process must still
  // exit after the save flush, even if the window has already disappeared.
  await Promise.race([
    app.close(),
    delay(10000, null, { ref:false }).then(() => { throw new Error("Electron did not exit with analytics off"); }),
  ]);
}
console.log("Packaged Chapter 1 and quit passed", build.gitSha, build.bundle, "Movement (m)", moved.toFixed(2), dir);
