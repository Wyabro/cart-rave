// Run after npm run desktop:pack. Virtual standard controller, no physical device required.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { _electron } from "playwright";
import { checkDesktopPage, desktopBuild } from "./desktop-build.mjs";

// --deck emulates the display and touch capability, not Steam Input or Proton.
const deck = process.argv.includes("--deck");
const manifest = desktopBuild({ options: { deck: { type: "boolean" } } });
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
  await checkDesktopPage(page, manifest);
  if (deck) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1280, height: 800, deviceScaleFactor: 1, mobile: false,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 10 });
  }
  const url = new URL(page.url());
  url.searchParams.set("nettest", "1");
  await page.goto(url.href);
  await page.waitForFunction(() => window.__ccTest?.ready);
  await page.waitForSelector("#cr-boot-splash", { state: "detached" });
  await page.waitForFunction(() => performance.getEntriesByName("cr:world-ready").length > 0);
  if (deck) {
    assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, navigator.maxTouchPoints > 0,
      matchMedia("(pointer: coarse)").matches]), [1280, 800, true, true]);
  }
  await page.evaluate(() => {
    const pad = {
      id: "QA standard controller", index: 0, connected: true, mapping: "standard", timestamp: 1,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    const pads = [pad, null, null, null];
    Object.defineProperty(navigator, "getGamepads", { value: () => pads.slice() });
    window.changePad = (index, connected) => {
      const current = pads[index];
      current.connected = connected;
      const event = new Event(connected ? "gamepadconnected" : "gamepaddisconnected");
      Object.defineProperty(event, "gamepad", { value: current });
      window.dispatchEvent(event);
    };
    window.reconnectPad = index => {
      // Leave the disconnected device in slot zero with its old inputs.
      pads[index] = { ...structuredClone(pad), index, axes: [0, 1, 0, 0] };
      window.changePad(index, true);
    };
    window.changePad(0, true);
  });
  const A = 0, DOWN = 13;
  const press = index => page.evaluate(async button => {
    const pad = navigator.getGamepads()[0];
    for (const pressed of [true, false]) {
      pad.buttons[button] = { pressed, touched: pressed, value: Number(pressed) };
      pad.timestamp++;
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    }
  }, index);
  const focus = () => page.evaluate(() => document.activeElement.dataset.cmd || document.activeElement.id);
  const openCommand = async command => {
    for (let i = 0; i < 12 && await focus() !== command; i++) await press(DOWN);
    assert.equal(await focus(), command);
    await press(A);
  };
  await openCommand("solo-page");
  await page.locator('[data-cmd="howto"]').waitFor();
  await openCommand("howto");
  const screen = page.locator("#cr-howto-screen");
  await screen.waitFor();
  await page.locator("#cr-howto-back").click({ trial: true });
  const course = page.frameLocator("#cr-howto-screen iframe");
  await course.locator("main").waitFor();
  await page.keyboard.press("Escape");
  await screen.waitFor({ state: "hidden" });
  // restoreOverlayFocus returns focus on the frame after the overlay closes.
  await page.locator('[data-cmd="howto"]:focus').waitFor();
  await press(A);
  await course.locator("main").waitFor();
  if (deck) assert.equal(await course.locator("#game-touch-controls").isVisible(), false);
  await course.locator("canvas#deck").evaluate(() => {
    Object.defineProperty(navigator, "getGamepads", { value: () => parent.navigator.getGamepads() });
  });
  for (let i = 1; i <= 6; i++) {
    await course.getByText("LESSON 0" + i + " / 06").waitFor();
    await press(5);
  }
  await course.getByText("0 OF 6 LESSONS PASSED").waitFor();
  await press(2); // X retries skipped lessons.
  await course.getByText("LESSON 01 / 06").waitFor();
  // React to the visible prompts on the course's own frames. Keep normal
  // input polling, physics, scoring and lesson transitions in charge.
  const runLessons = course.locator("canvas#deck").evaluate(async () => {
    const pad = navigator.getGamepads()[0];
    const button = (index, pressed) => {
      pad.buttons[index] = { pressed, touched: pressed, value: Number(pressed) };
    };
    const completed = new Set();
    while (document.querySelector("#finish").hidden) {
      const lesson = document.querySelector("h1").textContent;
      const hint = document.querySelector("#hint").textContent;
      const status = document.querySelector("#status").textContent;
      const success = document.querySelector("#prompt").classList.contains("success");
      if (success) completed.add(lesson);
      const active = !success && hint !== "Release controls to start" && hint !== "Returning to the deck";
      let forward = 0;
      if (active) {
        if (lesson === "DRIVE") forward = hint === "Brake to stop" ? -1 : 1;
        if (lesson === "HOP" || lesson === "CARGO") forward = 1;
        if (lesson === "RAM" && hint !== "Brake") forward = 1;
        if (lesson === "BLUE LIGHT" && !status.includes("SCORING")) forward = 1;
      }
      pad.axes[1] = -forward;
      button(6, active && hint === "Hop now");
      button(7, active && /^(Hold briefly|Hold for full boost|Keep holding until it fires)/.test(hint));
      pad.timestamp++;
      await new Promise(requestAnimationFrame);
    }
    return [...completed];
  });
  // A hidden window can suspend animation frames, so time out in Node.
  const passed = await Promise.race([
    runLessons,
    delay(60000, null, { ref: false }).then(async () => {
      throw new Error("Training stalled: " + await course.locator("main").innerText());
    }),
  ]);
  assert.deepEqual(passed, ["DRIVE", "BOOST", "HOP", "RAM", "CARGO", "BLUE LIGHT"]);
  await course.getByText("6 OF 6 LESSONS PASSED").waitFor();
  console.log("Training passed", manifest.gitSha, manifest.bundle, passed);
  await press(A);
  await screen.waitFor({ state: "hidden" });
  await page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "running", null, { timeout: 60000 });
  const round = await page.evaluate(() => window.__ccDiag.snapshot("round"));

  assert.equal(round.mode, "solo");
  const start = await page.evaluate(() => {
    const state = window.__ccTest.getState();
    return state.carts.find(c => c.slot === state.localSlotIndex);
  });
  assert.equal(start.isNpc, false);
  const drive = (index, x, y, held) => page.evaluate(({ index, x, y, held }) => {
    const pad = navigator.getGamepads()[index];
    pad.axes = [x, y, 0, 0];
    pad.buttons[7] = { pressed: held, touched: held, value: Number(held) };
    pad.timestamp++;
  }, { index, x, y, held });
  const waitNeutral = () => page.waitForFunction(() => {
    const { forward, turn, boostHeld } = window.__ccTest.getState().axis;
    return forward === 0 && turn === 0 && !boostHeld;
  }, null, { timeout: 5000 });
  await drive(0, 0, -1, false);
  await page.waitForFunction(origin => {
    const state = window.__ccTest.getState();
    const cart = state.carts.find(c => c.slot === origin.slot);
    return state.phase === "running" && state.axis.forward > 0.9 && cart &&
      Math.hypot(cart.x - origin.x, cart.z - origin.z) >= 2;
  }, start, { timeout: 5000 });
  await drive(0, 0, 0, false);
  await waitNeutral();
  // Hold the right trigger across disconnect. Reverse on the new device
  // proves polling resumed before we check suppression of the held boost.
  await drive(0, 0.6, -0.8, true);
  await page.waitForFunction(() => {
    const { forward, turn, boostHeld } = window.__ccTest.getState().axis;
    return forward > 0 && turn < 0 && boostHeld;
  }, null, { timeout: 5000 });
  if (deck) {
    assert.equal(await page.locator("#game-touch-controls").isVisible(), false);
    assert.equal(await page.locator(".hud-touch").count(), 0);
    const boost = page.locator(".hud-boost");
    await boost.waitFor({ state: "visible" });
    const box = await boost.boundingBox();
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 800,
      "Controller boost meter must fit on the 1280x800 display");
    console.log("1280x800 touchscreen passed with controller HUD");
  }
  await page.evaluate(() => window.changePad(0, false));
  await waitNeutral();
  // Check subsequent polls too. A synchronous reset alone can hide a stale device.
  const samples = await page.evaluate(async () => {
    const axes = [];
    for (let i = 0; i < 4; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      axes.push(window.__ccTest.getState().axis);
    }
    return axes;
  });
  for (const axis of samples) assert.deepEqual(axis, { forward: 0, turn: 0, boostHeld: false });
  await page.evaluate(() => window.reconnectPad(1));
  await page.waitForFunction(() => window.__ccTest.getState().axis.forward < -0.9);
  assert.equal(await page.evaluate(() => window.__ccTest.getState().axis.boostHeld), false);
  await drive(1, 0, 0, false);
  await waitNeutral();
  await drive(1, -0.6, -0.8, true);
  await page.waitForFunction(() => {
    const { forward, turn, boostHeld } = window.__ccTest.getState().axis;
    return forward > 0 && turn > 0 && boostHeld;
  }, null, { timeout: 5000 });
  await drive(1, 0, 0, false);
  await waitNeutral();
  const after = await page.evaluate(() => window.__ccDiag.snapshot("round"));
  assert.equal(after.phase, "running");
  assert.equal(after.startedAtMs, round.startedAtMs);
  assert.equal(after.localSlotIndex, round.localSlotIndex);
  console.log("Controller passed", manifest.gitSha, manifest.bundle, round.levelId, "Back, skip, retry, Solo, drive, reconnect and boost release");
} finally {
  await app.close();
}
