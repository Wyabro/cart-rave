// Run after npm run build. Add --rematch to play through the real round timer.
import assert from "node:assert/strict";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { _electron } from "playwright";
import { quickplayRegion } from "../shared/roomCodes.js";

await access("dist/index.html");
const profile = await mkdtemp(join(tmpdir(), "cart-clash-steam-lab-"));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const ids = Array.from({ length: 4 }, (_, i) => "7656119800000000" + (i + 1));
const clients = new Map();
const errors = [];
let app;

async function joinGame(id, first = false) {
  let page;
  if (first) page = await app.firstWindow();
  else {
    const next = app.waitForEvent("window");
    await app.evaluate((_, player) => globalThis.steamLab.open(player), id);
    page = await next;
  }
  clients.set(id, page);
  page.on("response", r => { if (r.status() >= 400) console.error(id, r.status(), r.url()); });
  page.on("pageerror", err => {
    errors.push([id, err.message]);
    console.error(id, err);
  });
  page.on("console", msg => {
    if (msg.type() === "error") console.error(id, msg.text());
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.addInitScript(name => {
    localStorage.setItem("cartRaveUsername", name);
    localStorage.setItem("cartRaveHowToSeen", "1");
    localStorage.setItem("cartRaveBootSeen", "1");
    sessionStorage.setItem("cartRaveSoftGlDismissed", "1");
    // Hidden Electron windows can skip native animation frames for >1s. Keep
    // performance.now and game clocks real, dispatch pending callbacks at 60 Hz.
    const native = window.requestAnimationFrame.bind(window);
    window.nativeFrames = 0;
    native(function count() { window.nativeFrames++; native(count); });
    let frameId = 0;
    const frames = new Map();
    window.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId; };
    window.cancelAnimationFrame = id => frames.delete(id);
    setInterval(() => {
      const t = performance.now();
      for (const [id, callback] of [...frames]) if (frames.delete(id)) callback(t);
    }, 1000 / 60);
    window.fallbackAttempts = [];
    for (const key of ["WebSocket", "RTCPeerConnection", "webkitRTCPeerConnection"]) {
      if (typeof window[key] !== "function") continue;
      window[key] = new Proxy(window[key], {
        construct() {
          window.fallbackAttempts.push(key);
          throw new Error("Unexpected network fallback " + key);
        },
      });
    }
  }, "Seat" + id.slice(-1));
  await page.goto("app://cart-clash/index.html?room=quickplay&nettest=1&diag=1&preset=low&analytics=off",
    { waitUntil: "domcontentloaded" });
  assert.equal(await page.evaluate(() => !!window.__cartClashDesktop?.steam?.network), true, "network preload");
  await page.waitForFunction(() => {
    const s = window.__ccTest?.getState();
    return s?.phase === "running" && s.localSlotIndex >= 0;
  }, null, { timeout: 75_000 });
  console.log("Running", id, page.url(), await page.evaluate(() => ({
    nativeFrames: window.nativeFrames, elapsed: Math.floor(performance.now()), counters: window.__ccTest.getState().counters
  })));
}

const status = () => app.evaluate(() => globalThis.steamLab.status());
const session = id => app.evaluate((_, player) => globalThis.steamLab.session(player), id);

async function checkGame(label) {
  const members = [...clients.keys()];
  const host = members[0];
  const room = new URL(clients.get(host).url()).searchParams.get("room");
  assert.ok(quickplayRegion(room), "Expected a regional Quickplay room");
  const states = await Promise.all([...clients].map(async ([id, page]) => {
    assert.equal(new URL(page.url()).searchParams.get("room"), room);
    await page.waitForFunction(({ host, members }) => {
      const s = window.__ccTest.getState();
      const humans = s.carts.filter(c => c.kind === "human");
      return window.__ccDiag.snapshot("net").connectionState === "ok" &&
        s.phase === "running" && s.hostId === host && s.localSlotIndex >= 0 &&
        humans.length === members.length && members.every(m => humans.some(c => c.connId === m));
    }, { host, members }, { timeout: 30_000 });
    const state = await page.evaluate(() => window.__ccTest.getState());
    assert.equal(state.youConnId, id);
    assert.equal(state.isHost, id === host);
    assert.equal(state.carts.find(c => c.slot === state.localSlotIndex)?.connId, id);
    assert.deepEqual(await page.evaluate(() => window.fallbackAttempts), []);
    if (id !== host) {
      const start = { seq: state.latestSnapSeq ?? 0, ack: state.ackForSelf ?? 0 };
      await page.waitForFunction(({ seq, ack }) => {
        const s = window.__ccTest.getState();
        return !s.isHost && s.phase === "running" && s.latestSnapSeq > seq + 5 && s.ackForSelf > ack;
      }, start, { timeout: 20_000 });
      const ack = await page.evaluate(() => window.__ccTest.getState().ackForSelf);
      const applied = await clients.get(host).evaluate(peer => window.__ccTest.hostInputDebug(peer).lastAckSeq, id);
      assert.ok(applied >= ack && ack > 0, "Host must have processed the acknowledged input");
      console.log(label, id, "input ACK", start.ack, "->", ack);
    }
    return state;
  }));
  assert.equal(new Set(states.map(s => s.localSlotIndex)).size, clients.size);
  const { blocked, packets } = await status();
  assert.deepEqual(blocked, []);
  assert.ok(packets.control > 0 && packets.state > 0 && packets.input > 0);
  console.log(label, room, "host", host, "packets received", packets);
}

async function driveGuest(guest = [...clients.values()][1]) {
  const host = clients.values().next().value;
  const id = await guest.evaluate(() => window.__ccTest.getState().youConnId);
  const origin = await host.evaluate(id => {
    const cart = window.__ccTest.getState().carts.find(c => c.connId === id);
    return {id, x:cart.x, z:cart.z};
  }, id);
  await guest.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", {code:"KeyW", bubbles:true})));
  try {
    await guest.waitForFunction(() => window.__ccTest.getState().axis.forward > 0.5);
    await host.waitForFunction(start => {
      const cart = window.__ccTest.getState().carts.find(c => c.connId === start.id);
      return cart && !cart.isNpc && Math.hypot(cart.x - start.x, cart.z - start.z) >= 2;
    }, origin, {timeout:15000});
    console.log("Guest drove at least two units on the host", id);
  } finally {
    await guest.evaluate(() => window.dispatchEvent(new KeyboardEvent("keyup", {code:"KeyW", bubbles:true})));
  }
}

async function checkRecovery(id, sleep) {
  const page = clients.get(id);
  const boot = await page.evaluate(() => performance.timeOrigin);
  const before = await session(id);
  if (sleep) {
    assert.equal(id, clients.keys().next().value, "Suspend the current host");
    await app.evaluate((_, player) => globalThis.steamLab.suspend(player), id);
    await page.waitForFunction(() => {
      const net = window.__ccDiag.snapshot("net");
      return !net.isHost && net.connectionState === "reconnecting";
    }, null, { timeout: 10_000 });
    clients.delete(id);
    await checkGame("Host asleep");
    await app.evaluate((_, player) => globalThis.steamLab.resume(player), id);
  } else {
    assert.notEqual(id, clients.keys().next().value, "Disconnect a guest");
    await app.evaluate((_, player) => globalThis.steamLab.disconnect(player), id);
    clients.delete(id);
  }
  // The returning player is now the newest member. A still-visible cart and
  // cached ACKs alone do not prove that another native join took place.
  clients.set(id, page);
  const deadline = Date.now() + 30_000;
  let after = await session(id);
  while (after.epoch === before.epoch && Date.now() < deadline) {
    await delay(100);
    after = await session(id);
  }
  assert.equal(after.lobbyId, before.lobbyId, "Must rejoin the same lobby");
  assert.ok(after.epoch > before.epoch, "Must obtain a fresh session");
  await checkGame(sleep ? "Host woke as guest" : "Guest reconnected");
  assert.equal(await page.evaluate(() => performance.timeOrigin), boot, "No renderer reload");
  await driveGuest(page);
}

async function checkRematch() {
  console.log("Waiting for the round to end without changing the game clock.");
  const podium = await Promise.all([...clients.values()].map(async page => {
    const handle = await page.waitForFunction(() => {
      const r = window.__ccDiag.snapshot("round");
      return r.phase === "podium" && { winner: r.winnerSlotIndex, scores: window.__ccDiag.snapshot("score").scores };
    }, null, { timeout: 240_000 });
    return handle.jsonValue();
  }));
  for (const result of podium) {
    assert.ok(result.scores && Object.keys(result.scores).length === 4);
    assert.deepEqual(result, podium[0]);
  }
  console.log("Podium agreed", podium[0]);
  await Promise.all([...clients.values()].map(page =>
    page.waitForFunction(() => window.__ccTest.getState().phase === "running", null, { timeout: 60_000 })));
  await checkGame("Rematch");
}

try {
  app = await _electron.launch({
    args: [resolve("scripts/steam-lab.cjs"), "--user-data-dir=" + profile, "--mute-audio"], env,
  });
  for (const id of ids) await joinGame(id, id === ids[0]);
  await checkGame("Four players");
  // Destroy the window without asking the game to relinquish authority.
  const windowHandle = await app.browserWindow(clients.get(ids[0]));
  await windowHandle.evaluate(win => win.destroy());
  clients.delete(ids[0]);
  await checkGame("Oldest survivor");
  await joinGame(ids[0]);
  await checkGame("Former host rejoined");
  await driveGuest();
  await checkRecovery(ids[1], true);
  await checkRecovery(ids[3], false);
  if (process.argv.includes("--rematch")) await checkRematch();
  assert.deepEqual(errors, []);
  console.log("Steam provider simulation passed. No SDK, relay or remote players.");
} catch (err) {
  if (app) console.error(await status().catch(() => null));
  for (const [id, page] of clients) {
    console.error(id, page.url(), await page.evaluate(() => {
      const s = window.__ccTest?.getState();
      return { host: s?.hostId, phase: s?.phase, seat: s?.localSlotIndex,
        nativeFrames: window.nativeFrames, counters: s?.counters, seq: s?.latestSnapSeq, ack: s?.ackForSelf, slots: s?.carts?.map(c => c.connId), fallback: window.fallbackAttempts };
    }).catch(() => null));
  }
  throw err;
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
}
