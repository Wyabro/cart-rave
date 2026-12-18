// Run after npm run desktop:pack. Virtual standard controller, no physical device required.
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { _electron } from "playwright";

const manifest = JSON.parse(await readFile("release/FROZEN_COMPARISON.json", "utf8"));
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-pad-"));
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
  await page.goto(url.href);
  await page.waitForFunction(() => window.__ccTest?.ready);
  await page.waitForSelector("#cr-boot-splash", { state: "detached" });
  await page.waitForFunction(() => performance.getEntriesByName("cr:world-ready").length > 0);
  await page.evaluate(() => {
    const pad = {
      id: "QA standard controller", index: 0, connected: true, mapping: "standard", timestamp: 1,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad, null, null, null] });
    const event = new Event("gamepadconnected");
    Object.defineProperty(event, "gamepad", { value: pad });
    window.dispatchEvent(event);
  });
  const A = 0, B = 1, DOWN = 13;
  const press = index => page.evaluate(async button => {
    const pad = navigator.getGamepads()[0];
    for (const pressed of [true, false]) {
      pad.buttons[button] = { pressed, touched: pressed, value: Number(pressed) };
      pad.timestamp++;
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    }
  }, index);
  const focus = () => page.evaluate(() => document.activeElement.dataset.action || document.activeElement.id);
  for (let i = 0; i < 12 && await focus() !== "howto"; i++) {
    await press(DOWN);
    console.log("Down", await focus());
  }
  assert.equal(await focus(), "howto");
  await press(A);
  const screen = page.locator("#cr-howto-screen");
  await screen.waitFor();
  await page.locator("#cr-howto-back").click({ trial: true });
  await press(B);
  await screen.waitFor({ state: "hidden" });
  assert.equal(await focus(), "howto");
  await press(A);
  await screen.waitFor();
  const slides = screen.locator(".cr-howto-slide");
  assert.equal(await slides.count(), 8);
  for (let i = 0; i < 8; i++) {
    assert.ok(await slides.nth(i).isVisible(), "Missing slide " + i);
    assert.equal(await focus(), "cr-howto-done");
    await press(A);
  }
  await screen.waitFor({ state: "hidden" });
  await page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "running", null, { timeout: 60000 });
  const round = await page.evaluate(() => window.__ccDiag.snapshot("round"));

  assert.equal(round.mode, "solo");
  const start = await page.evaluate(() => {
    const state = window.__ccTest.getState();
    return state.carts.find(c => c.slot === state.localSlotIndex);
  });
  assert.equal(start.isNpc, false);
  const stick = y => page.evaluate(value => {
    const pad = navigator.getGamepads()[0];
    pad.axes[1] = value;
    pad.timestamp++;
  }, y);
  await stick(-1);
  await page.waitForFunction(origin => {
    const state = window.__ccTest.getState();
    const cart = state.carts.find(c => c.slot === origin.slot);
    return state.phase === "running" && state.axis.forward > 0.9 && cart &&
      Math.hypot(cart.x - origin.x, cart.z - origin.z) >= 2;
  }, start, { timeout: 5000 });
  await stick(0);
  await page.waitForFunction(() => window.__ccTest.getState().axis.forward === 0);
  console.log("Controller passed", manifest.bundle, round.levelId, "Back, eight pages, Solo, drive and release");
} finally {
  await app.close();
}
