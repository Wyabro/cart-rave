/** PORT-02B same-PC packaged Electron ↔ Chrome multiplayer smoke. */
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { generateRoomCode } from "../shared/roomCodes.js";
import { launchRuntime, startDistServer, holdKey, releaseKey, EXPECTED_BUNDLE, FROZEN_MANIFEST } from "./port-02b-qa.mjs";

const outArg = process.argv.slice(2).find((arg) => arg.startsWith("--out="));
const OUT = resolve(process.cwd(), outArg ? outArg.slice("--out=".length) : "shots/port-03b");
const WORKER = "http://127.0.0.1:8899/parties/main/preflight";
const checks = [];
const evidence = { room: null, states: {}, errors: {} };

function check(name, pass, detail = null) {
  const result = { name, pass: Boolean(pass), detail };
  checks.push(result);
  console.log(`[PORT-02B-MP] ${result.pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}

async function waitState(page, predicate, timeout = 30000, label = "state") {
  const deadline = Date.now() + timeout;
  let state = null;
  while (Date.now() < deadline) {
    state = await page.evaluate(() => window.__ccTest?.getState?.() ?? null);
    if (state && predicate(state)) return state;
    await sleep(200);
  }
  throw new Error(`${label} timed out: ${JSON.stringify(state)}`);
}

async function basketSnapshot(client) {
  return client.page.evaluate(() => window.__ccDiag?.snapshot?.("baskets") ?? null);
}

function basketRoster(snapshot) {
  return (snapshot?.carts || []).map((cart) => ({ slot: cart.slot, basketId: cart.basketId })).sort((a, b) => a.slot - b.slot);
}

async function forceSpill(authority, observers, slot, expectedBasketId, label) {
  const clients = [authority, ...observers.filter((client) => client !== authority)];
  const before = new Map();
  for (const client of clients) {
    const snapshot = await basketSnapshot(client);
    before.set(client, new Set((snapshot?.spills || []).map((event) => event.eventId)));
  }
  const control = await authority.page.evaluate((slotIndex) => window.__ccDiag?.control?.forceBasketSpill?.(slotIndex), slot);
  check(`${label}: production spill control succeeds`, control?.ok === true, control);
  const deliveries = [];
  for (const client of clients) {
    const deadline = Date.now() + 15000;
    let event = null;
    while (Date.now() < deadline && !event) {
      const snapshot = await basketSnapshot(client);
      event = (snapshot?.spills || []).find((candidate) => candidate.slot === slot && !before.get(client).has(candidate.eventId)) || null;
      if (!event) await sleep(100);
    }
    deliveries.push({ runtime: client.runtime, event });
  }
  const event = deliveries[0]?.event || null;
  evidence.states[label] = { control, deliveries };
  check(`${label}: emits only the assigned basket collection`, event?.basketId === expectedBasketId && event.items?.length > 0 && event.items.every((item) => item.collectionId === expectedBasketId), event);
  for (const delivery of deliveries.slice(1)) {
    check(`${label}: ${delivery.runtime} receives identical event and item IDs`, delivery.event?.eventId === event?.eventId && JSON.stringify(delivery.event?.items) === JSON.stringify(event?.items), delivery.event);
  }
  return event;
}

// Read-only CDP access to the frozen build's existing dev-control dependencies.
async function installCartInspection(client) {
  const evaluation = await client.cdp.send("Runtime.evaluate", { expression: "window.__ccDiag.control.setLocalCartXZ" });
  const functionProps = await client.cdp.send("Runtime.getProperties", { objectId: evaluation.result.objectId });
  const scopes = functionProps.internalProperties?.find((property) => property.name === "[[Scopes]]")?.value;
  const scopeProps = await client.cdp.send("Runtime.getProperties", { objectId: scopes.objectId });
  for (const scope of scopeProps.result || []) {
    if (!scope.value?.objectId || !/^\d+$/.test(scope.name) || scope.value.description === "Global") continue;
    const variables = await client.cdp.send("Runtime.getProperties", { objectId: scope.value.objectId, ownProperties: true });
    for (const variable of variables.result || []) {
      if (!variable.value?.objectId) continue;
      const candidate = await client.cdp.send("Runtime.getProperties", { objectId: variable.value.objectId, ownProperties: true }).catch(() => null);
      if (!candidate?.result?.some((property) => property.name === "getAllCarts")) continue;
      const installed = await client.cdp.send("Runtime.callFunctionOn", {
        objectId: variable.value.objectId,
        functionDeclaration: "function(){ window.__basketQaCartDeps = this; return this.getAllCarts()?.length ?? 0; }",
        returnByValue: true,
      });
      if (installed.result?.value === 4) return;
    }
  }
  throw new Error(`${client.runtime}: unable to expose frozen cart inspection getter`);
}

async function cargoState(client, slot) {
  return client.page.evaluate((slotIndex) => {
    const cart = window.__basketQaCartDeps?.getAllCarts?.()?.[slotIndex];
    return cart ? { lifeCargoPoints: cart.lifeCargoPoints, hasSpilled: Boolean(cart.hasSpilled), basketId: cart.cartBasketId, y: cart.body?.translation?.().y ?? null } : null;
  }, slot);
}

async function enterFriends(client) {
  await client.page.waitForFunction(() => window.__cartRaveBootstrapped === true, undefined, { timeout: 60000 });
  await client.page.evaluate(() => window.dispatchEvent(new CustomEvent("cartrave:menu", { detail: { action: "joinroom" } })));
}

async function driveGuest(host, guest) {
  const beforeGuest = await guest.page.evaluate(() => window.__ccTest.getState());
  const beforeSelf = await guest.page.evaluate(() => window.__ccTest.getSelfCart());
  const initialSnapshot = beforeGuest.latestSnapSeq ?? 0;
  const snapshotState = await waitState(guest.page, (state) => (state.latestSnapSeq ?? 0) > initialSnapshot + 3, 15000, "guest snapshots");
  await holdKey(guest.page, "KeyW");
  let guestDisplacement = 0;
  let hostDisplacement = 0;
  let sampled = 0;
  const deadline = Date.now() + 3500;
  while (Date.now() < deadline) {
    const [guestState, hostState, self] = await Promise.all([
      guest.page.evaluate(() => window.__ccTest.getState()),
      host.page.evaluate(() => window.__ccTest.getState()),
      guest.page.evaluate(() => window.__ccTest.getSelfCart()),
    ]);
    sampled = Math.max(sampled, guestState.counters?.sampleCalls ?? 0, guestState.pending ?? 0);
    if (self && beforeSelf) guestDisplacement = Math.max(guestDisplacement, Math.hypot(self.x - beforeSelf.x, self.z - beforeSelf.z));
    const hostSelf = hostState.carts.find((cart) => cart.connId === beforeGuest.youConnId);
    const hostBefore = evidence.states.guestOnHostBefore;
    if (hostSelf && hostBefore) hostDisplacement = Math.max(hostDisplacement, Math.hypot(hostSelf.x - hostBefore.x, hostSelf.z - hostBefore.z));
    await sleep(100);
  }
  await releaseKey(guest.page, "KeyW");
  evidence.states.guestDrive = { sampled, guestDisplacement, hostDisplacement };
  check("Chrome guest receives host snapshots", (snapshotState.latestSnapSeq ?? 0) > initialSnapshot + 3, { before: initialSnapshot, after: snapshotState.latestSnapSeq });
  check("Chrome guest input is sampled", sampled > 0, { sampled });
  check("Chrome guest cart drives locally", guestDisplacement > 0.5, { guestDisplacement });
  check("Electron host simulates the Chrome guest cart", hostDisplacement > 0.5, { hostDisplacement });
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const response = await fetch(WORKER, { signal: AbortSignal.timeout(10000) });
  console.log(`[PORT-02B-MP] worker preflight HTTP ${response.status}`);
  const { server, baseUrl } = await startDistServer();
  let host = null;
  let guest = null;
  let fatal = null;
  try {
    const room = generateRoomCode();
    evidence.room = room;
    const extraParams = { party: "127.0.0.1:8899", perfPump: "1" };
    host = await launchRuntime("electron", { room, label: "mp-host", extraParams });
    await enterFriends(host);
    const hostLobby = await waitState(host.page, (state) => state.phase === "lobby" && state.mode === "friends" && state.localSlotIndex >= 0, 40000, "Electron host lobby");
    evidence.states.hostLobby = hostLobby;
    check("Packaged Electron creates and hosts a Friends lobby", hostLobby.isHost && hostLobby.mode === "friends", { isHost: hostLobby.isHost, phase: hostLobby.phase });

    guest = await launchRuntime("chrome", { baseUrl, room, label: "mp-guest", extraParams });
    await enterFriends(guest);
    const guestLobby = await waitState(guest.page, (state) => state.phase === "lobby" && state.mode === "friends" && state.localSlotIndex >= 0, 40000, "Chrome guest lobby");
    evidence.states.guestLobby = guestLobby;
    check("Chrome joins the packaged Electron room by code", guestLobby.youConnId !== hostLobby.youConnId && guestLobby.hostId === hostLobby.youConnId, { guest: guestLobby.youConnId, host: guestLobby.hostId });

    const lobbyCount = await host.page.waitForFunction(() => document.querySelector(".hud-lobby-count")?.textContent === "2/4", undefined, { timeout: 15000 })
      .then(() => host.page.locator(".hud-lobby-count").textContent()).catch(() => null);
    check("Both human seats appear in CHECKOUT LINE", lobbyCount === "2/4", lobbyCount);

    await host.page.click(".hud-lobby-btn--ready");
    await sleep(2000);
    const hostOnlyReady = await host.page.evaluate(() => window.__ccTest.getState());
    check("Host ready alone does not start the round", hostOnlyReady.phase === "lobby", hostOnlyReady.phase);
    await guest.page.click(".hud-lobby-btn--ready");
    const hostRunning = await waitState(host.page, (state) => state.phase === "running", 30000, "Electron running");
    const guestRunning = await waitState(guest.page, (state) => state.phase === "running" && state.localSlotIndex >= 0, 30000, "Chrome running");
    evidence.states.hostRunning = hostRunning;
    evidence.states.guestRunning = guestRunning;
    evidence.states.guestOnHostBefore = (await host.page.evaluate(() => window.__ccTest.getState())).carts.find((cart) => cart.connId === guestRunning.youConnId) || null;
    check("Both runtimes reach the same running round", hostRunning.phase === "running" && guestRunning.phase === "running");
    const [hostRound, guestRound] = await Promise.all([
      host.page.evaluate(() => window.__ccDiag.snapshot("round")),
      guest.page.evaluate(() => window.__ccDiag.snapshot("round")),
    ]);
    evidence.states.rounds = { hostRound, guestRound };
    const [hostBuild, guestBuild] = await Promise.all([
      host.page.evaluate(() => window.__ccBuild ?? null),
      guest.page.evaluate(() => window.__ccBuild ?? null),
    ]);
    evidence.builds = { electron: hostBuild, chrome: guestBuild };
    check("Both runtimes match the frozen manifest bundle", hostBuild?.bundle === EXPECTED_BUNDLE && guestBuild?.bundle === EXPECTED_BUNDLE, { expected: EXPECTED_BUNDLE, electron: hostBuild?.bundle, chrome: guestBuild?.bundle });
    check("Host and guest agree on arena and four-cart simulation", hostRound.levelId === guestRound.levelId && hostRunning.carts.length === 4 && guestRunning.carts.length === 4, { hostLevel: hostRound.levelId, guestLevel: guestRound.levelId, hostCarts: hostRunning.carts.length, guestCarts: guestRunning.carts.length });

    const [hostBaskets, guestBaskets] = await Promise.all([basketSnapshot(host), basketSnapshot(guest)]);
    const hostRoster = basketRoster(hostBaskets);
    const guestRoster = basketRoster(guestBaskets);
    evidence.states.initialBaskets = { electron: hostRoster, chrome: guestRoster };
    check("Electron and Chrome share identical basket assignments", JSON.stringify(hostRoster) === JSON.stringify(guestRoster), { electron: hostRoster, chrome: guestRoster });
    const npcSlots = hostRunning.carts.filter((cart) => cart.kind === "npc").map((cart) => cart.slot);
    const npcBasketIds = npcSlots.map((slot) => hostRoster.find((cart) => cart.slot === slot)?.basketId);
    const humanBasketIds = [hostRunning.localSlotIndex, guestRunning.localSlotIndex].map((slot) => hostRoster.find((cart) => cart.slot === slot)?.basketId);
    check("Randomized NPC baskets are distinct and valid", npcSlots.length === 2 && npcBasketIds.every((id) => ["groceries", "rave-crew", "breakfast-of-champions", "desert-loot", "night-shift", "clean-up", "claw-machine", "jackpot"].includes(id)) && new Set(npcBasketIds).size === npcBasketIds.length, { npcSlots, npcBasketIds, humanBasketIds });
    await forceSpill(host, [guest], npcSlots[0], npcBasketIds[0], "initialNpcSpill");

    await host.page.screenshot({ path: resolve(OUT, "multiplayer-electron-host.png") });
    await guest.page.screenshot({ path: resolve(OUT, "multiplayer-chrome-guest.png") });
    await driveGuest(host, guest);

    // Desktop input is independently exercised while Chrome observes the same room.
    const hostBefore = await host.page.evaluate(() => window.__ccTest.getSelfCart());
    await holdKey(host.page, "KeyW");
    await sleep(2500);
    await releaseKey(host.page, "KeyW");
    const hostAfter = await host.page.evaluate(() => window.__ccTest.getSelfCart());
    const hostDisplacement = hostBefore && hostAfter ? Math.hypot(hostAfter.x - hostBefore.x, hostAfter.z - hostBefore.z) : 0;
    evidence.states.hostDrive = { hostDisplacement };
    check("Packaged Electron host drives in multiplayer", hostDisplacement > 0.5, { hostDisplacement });

    const crown = await host.page.evaluate((slot) => {
      const controls = window.__ccDiag?.control;
      if (!controls?.setScores || !controls?.rewindRoundClock) return { ok: false };
      const scores = { 0: 0, 1: 0, 2: 0, 3: 0 };
      scores[slot] = 60;
      const set = controls.setScores(scores);
      if (set?.ok !== true) return set;
      return controls.rewindRoundClock(1200);
    }, hostRunning.localSlotIndex);
    check("Host can force a decisive round end for rematch QA", crown?.ok === true, crown);
    await host.page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "podium", undefined, { timeout: 20000 });
    await host.page.waitForFunction(() => document.getElementById("results-overlay")?.style.display === "flex", undefined, { timeout: 15000 });
    await host.page.click("#results-overlay .cc-btn--primary");
    const hostRematch = await waitState(host.page, (state) => state.phase === "countdown" || state.phase === "running", 25000, "Electron rematch");
    const guestRematch = await waitState(guest.page, (state) => state.phase === "countdown" || state.phase === "running", 25000, "Chrome rematch");
    check("Desktop and browser both enter the rematch", Boolean(hostRematch && guestRematch), { host: hostRematch.phase, guest: guestRematch.phase });
    check("Rematch preserves room and Friends mode", new URL(guest.page.url()).searchParams.get("room") === room && guestRematch.mode === "friends");

    const [hostRematchRunning, guestRematchRunning] = await Promise.all([
      waitState(host.page, (state) => state.phase === "running", 30000, "Electron rematch running"),
      waitState(guest.page, (state) => state.phase === "running", 30000, "Chrome rematch running"),
    ]);
    const [hostRematchBaskets, guestRematchBaskets] = await Promise.all([basketSnapshot(host), basketSnapshot(guest)]);
    const hostRematchRoster = basketRoster(hostRematchBaskets);
    const guestRematchRoster = basketRoster(guestRematchBaskets);
    evidence.states.rematchBaskets = { electron: hostRematchRoster, chrome: guestRematchRoster };
    check("Rematch synchronizes all basket identities across runtimes", JSON.stringify(hostRematchRoster) === JSON.stringify(guestRematchRoster), { electron: hostRematchRoster, chrome: guestRematchRoster });
    check("Rematch preserves both human basket selections", hostRematchRoster.find((cart) => cart.slot === hostRematchRunning.localSlotIndex)?.basketId === hostRoster.find((cart) => cart.slot === hostRunning.localSlotIndex)?.basketId && guestRematchRoster.find((cart) => cart.slot === guestRematchRunning.localSlotIndex)?.basketId === guestRoster.find((cart) => cart.slot === guestRunning.localSlotIndex)?.basketId);
    const oldHostId = guestRematch.hostId;
    evidence.errors.electron = host.errors;
    check("No uncaught Electron page errors before disconnect", host.errors.pageErrors.length === 0, host.errors.pageErrors);
    await host.close();
    host = null;
    const migrated = await waitState(guest.page, (state) => state.isHost && state.hostId === state.youConnId, 30000, "Chrome host migration");
    evidence.states.migrated = migrated;
    check("Chrome becomes authoritative after Electron host disconnects", migrated.isHost && migrated.youConnId !== oldHostId, { oldHostId, newHostId: migrated.hostId });
    const withNpcs = await waitState(guest.page, (state) => state.carts.some((cart) => cart.kind === "npc"), 20000, "migration NPC ownership");
    check("NPC carts transfer to the migrated Chrome host", withNpcs.carts.some((cart) => cart.kind === "npc"));
    const migratedBaskets = basketRoster(await basketSnapshot(guest));
    evidence.states.migratedBaskets = migratedBaskets;
    const preservedBasketSlots = [0, 1, 2, 3].filter((slot) => slot !== hostRunning.localSlotIndex);
    const replacementBasketId = migratedBaskets.find((cart) => cart.slot === hostRunning.localSlotIndex)?.basketId;
    check("Host migration preserves surviving baskets and deals a valid replacement for the departed host", preservedBasketSlots.every((slot) => migratedBaskets.find((cart) => cart.slot === slot)?.basketId === guestRematchRoster.find((cart) => cart.slot === slot)?.basketId) && ["groceries", "rave-crew", "breakfast-of-champions", "desert-loot", "night-shift", "clean-up", "claw-machine", "jackpot"].includes(replacementBasketId), { departedSlot: hostRunning.localSlotIndex, replacementBasketId, before: guestRematchRoster, after: migratedBaskets });
    const migrationBefore = await guest.page.evaluate(() => window.__ccTest.getSelfCart());
    await holdKey(guest.page, "KeyW");
    let migrationDisplacement = 0;
    const migrationDeadline = Date.now() + 3500;
    while (Date.now() < migrationDeadline) {
      const now = await guest.page.evaluate(() => window.__ccTest.getSelfCart());
      if (now && migrationBefore) migrationDisplacement = Math.max(migrationDisplacement, Math.hypot(now.x - migrationBefore.x, now.z - migrationBefore.z));
      await sleep(100);
    }
    await releaseKey(guest.page, "KeyW");
    evidence.states.migrationDrive = { migrationDisplacement };
    check("Migrated Chrome host drives its own authoritative cart", migrationDisplacement > 0.5, { migrationDisplacement });

    await installCartInspection(guest);
    const refillSlot = migrated.localSlotIndex;
    const refillBasketId = migratedBaskets.find((cart) => cart.slot === refillSlot)?.basketId;
    const realFallAndRefill = async (label) => {
      const arranged = await guest.page.evaluate((slotIndex) => {
        const body = window.__basketQaCartDeps?.getAllCarts?.()?.[slotIndex]?.body;
        if (!body) return { ok: false };
        body.setTranslation({ x: 0, y: -120, z: 0 }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        return { ok: true };
      }, refillSlot);
      check(`${label}: real fall is arranged through the live cart body`, arranged.ok === true, arranged);
      const deadline = Date.now() + 20000;
      let refilled = null;
      while (Date.now() < deadline) {
        refilled = await cargoState(guest, refillSlot);
        if (refilled?.lifeCargoPoints === 3 && !refilled.hasSpilled && refilled.y > 0) break;
        await sleep(150);
      }
      evidence.states[label] = refilled;
      check(`${label}: production respawn restores baseline cargo state`, refilled?.lifeCargoPoints === 3 && !refilled.hasSpilled && refilled.y > 0 && refilled.basketId === refillBasketId, refilled);
    };
    await realFallAndRefill("refillBaseline");
    const firstRefillSpill = await forceSpill(guest, [], refillSlot, refillBasketId, "migratedFirstRefillSpill");
    const stripped = await cargoState(guest, refillSlot);
    check("Production spill strips the migrated local cart before refill", stripped?.lifeCargoPoints === 0 && stripped.hasSpilled, stripped);
    await realFallAndRefill("refillAfterSpill");
    const secondRefillSpill = await forceSpill(guest, [], refillSlot, refillBasketId, "migratedSecondRefillSpill");
    // Spill order and numeric instance suffixes are event-specific; refills must restore the same item multiset.
    const refillItemSignature = (event) => (event?.items || []).map((item) => `${String(item?.id || "").replace(/-\d+$/, "")}:${item?.collectionId || ""}`).sort();
    const firstRefillItems = refillItemSignature(firstRefillSpill);
    const secondRefillItems = refillItemSignature(secondRefillSpill);
    check("Refilled cart repeats the same baseline spill item set", firstRefillItems.length > 0 && JSON.stringify(secondRefillItems) === JSON.stringify(firstRefillItems), { first: firstRefillSpill?.items, second: secondRefillSpill?.items, firstSignature: firstRefillItems, secondSignature: secondRefillItems });

    const simErrors = await guest.page.evaluate(() => window.__ccDiag.events().filter((event) => event.ch === "error").length);
    check("No simulation errors after host migration", simErrors === 0, simErrors);
    await guest.page.screenshot({ path: resolve(OUT, "multiplayer-chrome-after-migration.png") });

    evidence.errors.chrome = guest.errors;
    check("No uncaught Chrome page errors", guest.errors.pageErrors.length === 0, guest.errors.pageErrors);
  } catch (error) {
    fatal = error instanceof Error ? `${error.message}\n${error.stack}` : String(error);
    console.error(`[PORT-02B-MP] ${fatal}`);
  } finally {
    if (host) evidence.errors.electron = host.errors;
    if (guest) evidence.errors.chrome = guest.errors;
    const report = {
      id: "BASKET-QA-13-same-pc-multiplayer", bundle: EXPECTED_BUNDLE, manifest: FROZEN_MANIFEST, capturedAt: new Date().toISOString(),
      topology: "Packaged Electron host + isolated Chrome process + local Wrangler signaling + WebRTC DataChannels",
      limitation: "Same PC and loopback signaling; this does not prove two-PC NAT traversal, invite handling, or human input feel.",
      checks, evidence, fatal,
      passed: !fatal && checks.length > 0 && checks.every((result) => result.pass),
    };
    await writeFile(resolve(OUT, "multiplayer-results.json"), `${JSON.stringify(report, null, 2)}\n`);
    if (guest) await guest.close();
    if (host) await host.close();
    server.close();
    console.log(`[PORT-02B-MP] report ${resolve(OUT, "multiplayer-results.json")}`);
    if (!report.passed) process.exitCode = 1;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 2; });
