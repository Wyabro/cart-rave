// Run after npm run desktop:pack. Exercise native window focus changes during Solo.
import { ARENA_BY_ID } from "../src/levels/arenaCatalog.js";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { _electron } from "playwright";

const manifest = JSON.parse(await readFile(process.argv[2] ?? "release/FROZEN_COMPARISON.json", "utf8"));
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-focus-"));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({
  executablePath: resolve(manifest.artifacts.executable),
  args: ["--user-data-dir=" + profile, "--party=127.0.0.1:8899", "--diag=1", "--mute-audio",
    "--url=app://cart-clash/index.html?nettest=1&room=solo&analytics=off"],
  env,
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  await page.waitForFunction(() => window.__cartRaveBootstrapped);
  assert.equal(await page.evaluate(async () => (await window.__cartClashDesktop.getInfo()).packaged), true);
  assert.ok(await page.evaluate(hash => Array.from(document.scripts).some(s => s.src.includes(hash)), manifest.bundle));
  await page.waitForFunction(() => window.__ccTest?.ready);
  await page.waitForFunction(() => window.__ccTest.getState().phase === "running", null, { timeout: 60000 });
  const win = await app.browserWindow(page);
  const state = () => page.evaluate(() => window.__ccTest.getState());
  const neutral = { forward: 0, turn: 0, boostHeld: false };
  const round = await page.evaluate(() => window.__ccDiag.snapshot("round"));
  assert.equal(round.mode, "solo");
  // Playwright otherwise keeps document.hasFocus() true even while another
  // native window owns focus, bypassing the game's renderer event handlers.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  const nativeBlurs = await win.evaluateHandle(w => {
    let count = 0;
    w.on("blur", () => { count++; });
    return () => count;
  });
  await page.evaluate(() => {
    window.focusEvents = [];
    window.__cartClashDesktop.onFocusChange(focused => window.focusEvents.push(focused));
  });
  async function foreground() {
    await win.evaluate(w => {
      if (w.isMinimized()) w.restore();
      if (!w.isFocused()) w.focus();
    });
    await page.waitForFunction(() => document.hasFocus() && !document.hidden &&
      window.focusEvents.at(-1) !== false, null, { timeout: 5000 });
    assert.ok(await win.evaluate(w => w.isFocused() && w.isVisible()), "Game lost native focus");
    assert.equal(await page.evaluate(() => window.__cartClashDesktop.isFocused()), true);
  }
  await win.evaluate(w => w.show());
  await foreground();
  await page.evaluate(() => {
    window.fullscreenEvents = [];
    window.__cartClashDesktop.onFullscreenChange(value => window.fullscreenEvents.push(value));
  });
  const toggle = async (shortcut, expected) => {
    await foreground();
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
  // Read the actual HTML music players and WebAudio context state. The game's
  // playing flag records intent and stays true while background playback is paused.
  const readAudio = await page.evaluateHandle(() => () => {
    const { muted, musicVol, sfxVol, voiceVol, ctxState } = window.__ccDiag.snapshot("audio");
    const playing = window.Howler._howls.filter(h => h._html5)
      .flatMap(h => h._sounds.map(sound => sound._node))
      .filter(node => node && !node.paused)
      .map(node => ({ src: node.currentSrc, time: node.currentTime, volume: node.volume }));
    return {
      preferences: { muted, musicVol, sfxVol, voiceVol, saved: localStorage.getItem("cartRaveMuted") },
      backgroundMuted: window.Howler._muted,
      ctxState,
      playing,
    };
  });
  const audio = () => readAudio.evaluate(read => read());
  async function checkFocus(minimize, muted = false) {
    await foreground();
    await page.waitForFunction(() => window.__ccDiag.snapshot("audio").ctxState === "running", null, { timeout: 5000 });
    const before = await audio();
    assert.equal(before.preferences.muted, muted);
    if (muted) assert.equal(before.preferences.saved, "true");
    assert.equal(before.backgroundMuted, false);
    assert.equal(before.ctxState, "running");
    assert.equal(before.playing.length, 1);
    const track = before.playing[0];
    assert.ok(ARENA_BY_ID[round.levelId].music.includes(new URL(track.src).pathname.split("/").pop()));
    assert.equal(track.volume === 0, muted);
    await page.evaluate(() => { window.focusEvents.length = 0; });
    for (const key of ["w", "a", "ShiftLeft"]) await page.keyboard.down(key);
    await page.waitForFunction(() => {
      const { forward, turn, boostHeld } = window.__ccTest.getState().axis;
      return forward > 0 && turn !== 0 && boostHeld;
    });

    // Record the cursor at the first playing event so a restart at zero
    // cannot pass simply by catching up during the wait below.
    await page.evaluate(src => {
      window.resumeTimes = [];
      for (const h of window.Howler._howls.filter(h => h._html5)) {
        for (const { _node: node } of h._sounds) {
          if (node?.currentSrc === src && !node.paused) {
            node.addEventListener("playing", () => window.resumeTimes.push(node.currentTime), { once: true });
          }
        }
      }
    }, track.src);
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
    if (!minimize) {
      assert.ok(await other.evaluate(w => w.isFocused()));
      assert.ok(await win.evaluate(w => w.isVisible() && !w.isFocused() && !w.isMinimized()));
    }
    assert.equal(await page.evaluate(() => window.__cartClashDesktop.isFocused()), false);
    // The play promise, AudioContext suspend, and keyboard release can settle after
    // blur. Capture audio in the same renderer turn as the pause, since Windows can
    // return focus before a second Playwright call reaches the page.
    const snapshot = await page.waitForFunction(read => {
      const axis = window.__ccTest.getState().axis;
      if (window.focusEvents.at(-1) !== false || axis.forward !== 0 || axis.turn !== 0 || axis.boostHeld) return null;
      const value = read();
      return value.playing.length === 0 && value.ctxState === "suspended" ? value : null;
    }, readAudio, { polling: 100, timeout: 5000 });
    const away = await snapshot.jsonValue();
    await snapshot.dispose();
    assert.deepEqual(away.preferences, before.preferences);
    assert.equal(away.backgroundMuted, true);
    assert.equal(away.ctxState, "suspended");
    assert.deepEqual(away.playing, []);
    if (minimize) assert.ok(await win.evaluate(w => w.isMinimized()));
    await foreground();
    if (!minimize) await other.evaluate(w => w.hide());
    // Check the exact pair for the controlled handoff before new keystrokes.
    // A different window can take focus independently during the input check.
    const restoredBlurs = await nativeBlurs.evaluate(count => count());
    assert.deepEqual(await page.evaluate(() => window.focusEvents), [false, true]);
    assert.deepEqual((await state()).axis, neutral);
    for (const key of ["ShiftLeft", "a", "w"]) await page.keyboard.up(key);
    await foreground();
    await page.keyboard.down("s");
    await page.waitForFunction(() => window.__ccTest.getState().axis.forward < 0);
    await page.keyboard.up("s");
    // Forward and turn ease independently after a key release.
    await page.waitForFunction(() => {
      const { forward, turn, boostHeld } = window.__ccTest.getState().axis;
      return forward === 0 && turn === 0 && !boostHeld;
    }, null, { timeout: 5000 });
    assert.deepEqual((await state()).axis, neutral);
    await foreground();
    const interruptions = await nativeBlurs.evaluate(count => count()) - restoredBlurs;
    const expected = Array.from({ length: 1 + interruptions }, () => [false, true]).flat();
    assert.deepEqual(await page.evaluate(() => window.focusEvents), expected);
    await page.waitForFunction(({ src, time }) => window.__ccDiag.snapshot("audio").ctxState === "running" &&
      window.Howler._howls.some(h => h._html5 &&
        h._sounds.some(({ _node: node }) => node?.currentSrc === src && !node.paused && node.currentTime > time)),
      track, { timeout: 5000 });
    await page.waitForFunction(() => window.resumeTimes.length > 0, null, { timeout: 3000 });
    const cursor = await page.evaluate(() => window.resumeTimes[0]);
    assert.ok(cursor >= track.time - 0.1, "Track restarted at " + cursor + " from " + track.time);
    const resumed = await audio();
    assert.deepEqual(resumed.preferences, before.preferences);
    assert.equal(resumed.backgroundMuted, false);
    assert.equal(resumed.ctxState, "running");
    assert.equal(resumed.playing.length, 1);
    assert.equal(resumed.playing[0].src, track.src);
    assert.equal(resumed.playing[0].volume === 0, muted);
    console.log(minimize ? "Minimize passed" : "Window switch passed", { muted, ctxState: resumed.ctxState, track: track.src });
  }
  try {
    const initial = await audio();
    await checkFocus(true);
    await checkFocus(false);
    await toggle("F11", true);
    await checkFocus(false);
    await page.keyboard.press("m");
    await page.waitForFunction(() => window.__ccDiag.snapshot("audio").muted);
    await checkFocus(false, true);
    await page.keyboard.press("m");
    await page.waitForFunction(() => !window.__ccDiag.snapshot("audio").muted);
    const unmuted = await audio();
    assert.equal(unmuted.preferences.saved, "false");
    assert.equal(unmuted.preferences.musicVol, initial.preferences.musicVol);
    assert.equal(unmuted.ctxState, "running");
    assert.equal(unmuted.playing.length, 1);
    assert.ok(unmuted.playing[0].volume > 0);
    await toggle("Alt+Enter", false);
    await toggle("Alt+Enter", true);
    await toggle("F11", false);
    await foreground();
    await page.waitForFunction(() => window.__ccDiag.snapshot("audio").ctxState === "running", null, { timeout: 5000 });
    const windowed = await audio();
    assert.equal(windowed.backgroundMuted, false);
    assert.equal(windowed.ctxState, "running");
    assert.deepEqual(windowed.preferences, unmuted.preferences);
    assert.equal(windowed.playing.length, 1);
    assert.equal(windowed.playing[0].src, unmuted.playing[0].src);
    assert.ok(windowed.playing[0].volume > 0);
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
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
