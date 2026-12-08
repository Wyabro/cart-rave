/// <reference path="./env.d.ts" />
// Regression suite for Bundle 3 (PartyServer, Auth & Lobby Lifecycle).

import { afterEach, describe, expect, it, vi } from "vitest";
import { denyLogAdminIfConfigured } from "../../party/adminAuth.ts";
import { advanceBeaconLimit, pruneBeaconBuckets } from "../../party/beaconLimit.ts";
import { setPlatformLiveIdsOverride, setReapOverrides } from "../../party/constants.ts";
import { validateHostRound } from "../../party/roundValidation.ts";
import { MSG } from "../../shared/protocol.js";
import { connectAndSeat, openPartyClient } from "./wsClient.js";

function uniqueRoom(label) {
  return `b3-${label}-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 8)}`;
}

function uniqueContinuousRoom(label) {
  return `quickplay__b3-${label}-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 6)}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("Bundle 3 PartyServer, Auth & Lobby Lifecycle", () => {
  afterEach(() => {
    setPlatformLiveIdsOverride(null);
    setReapOverrides(null);
    vi.restoreAllMocks();
  });

  it("keeps ?_pk= spoof victim seated and host across subsequent onConnect and readyToggle", async () => {
    const room = uniqueRoom("pk-persist");
    const victim = await connectAndSeat(room, {
      name: "VICTIM",
      color: "pink",
      clientId: "cid-pk-victim",
      ip: "10.20.1.1",
    });
    expect(victim.hello.hostId).toBe(victim.youConnId);

    // Spoofer collides on victim's connId -> partyserver overwrites & deletes on 4030 close.
    const spoof = await openPartyClient(room, { ip: "10.20.1.2", pk: victim.youConnId });
    expect(await spoof.awaitClose(2000)).toBe(4030);

    // A new player connects (triggers #prunePlatformDeadTracking + #reconcileOrphanSlots + #ensureLiveHost).
    const joiner = await connectAndSeat(room, {
      name: "JOINER",
      color: "blue",
      clientId: "cid-pk-joiner",
      ip: "10.20.1.3",
    });
    expect(joiner.hello.hostId).toBe(victim.youConnId);
    const victimStillSeatedAfterConnect = (joiner.hello.slots ?? []).some(
      (s) => s && s.kind === "human" && s.connId === victim.youConnId,
    );
    expect(victimStillSeatedAfterConnect).toBe(true);

    // Joiner sends readyToggle (triggers inline orphan-reconcile loop).
    joiner.client.sendJson({ type: MSG.readyToggle, ready: true });
    const slotsAfterReady = await joiner.client.awaitMessage(
      (m) =>
        m.type === MSG.slots &&
        Array.isArray(m.slots) &&
        m.slots.some((s) => s && s.connId === joiner.youConnId && s.isReady === true),
    );
    expect(
      slotsAfterReady.slots.some((s) => s && s.kind === "human" && s.connId === victim.youConnId),
    ).toBe(true);

    // Victim did not receive a hostMigrated away from itself and still gets keepalive acks.
    expect(
      victim.client.messages.filter((m) => m.type === MSG.hostMigrated && m.hostId !== victim.youConnId),
    ).toHaveLength(0);
    victim.client.sendJson({ type: MSG.keepalive, tClient: 777 });
    const ack = await victim.client.awaitMessage((m) => m.type === MSG.keepalive && m.tClient === 777);
    expect(ack.serverNowMs).toEqual(expect.any(Number));

    victim.client.close();
    joiner.client.close();
    spoof.close();
  });

  it("resets stale round and carts onConnect when the last human silently crashed", async () => {
    setReapOverrides({ timeoutMs: 120, throttleMs: 50 });
    const room = uniqueRoom("silent-empty-reset");

    const p1 = await connectAndSeat(room, {
      name: "CRASHED",
      color: "pink",
      clientId: "cid-silent-reset-1",
      ip: "10.20.2.1",
    });

    p1.client.sendJson({
      type: MSG.hostRound,
      round: {
        phase: "countdown",
        countdownStartedAtMs: 1000,
        startedAtMs: 0,
        winnerSlotIndex: null,
        scores: { 0: 0, 1: 0, 2: 0, 3: 0 },
      },
    });
    await p1.client.awaitMessage((m) => m.type === MSG.round && m.round?.phase === "countdown");
    p1.client.sendJson({
      type: MSG.hostRound,
      round: {
        phase: "running",
        countdownStartedAtMs: 1000,
        startedAtMs: 2000,
        winnerSlotIndex: null,
        scores: { 0: 3, 1: 0, 2: 0, 3: 0 },
      },
    });
    await p1.client.awaitMessage((m) => m.type === MSG.round && m.round?.phase === "running");
    p1.client.sendJson({
      type: MSG.hostSpawn,
      seq: 2,
      tHost: 2000,
      carts: [{ p: [1, 2, 3], q: [0, 0, 0, 1] }],
    });
    await p1.client.awaitType(MSG.hostSpawn);

    // Wait past reap timeout without closing p1 cleanly.
    await sleep(200);

    const p2 = await openPartyClient(room, { ip: "10.20.2.2" });
    const hello = await p2.awaitType(MSG.hello);
    expect(hello.round?.phase).toBe("lobby");
    expect(hello.carts).toEqual([]);
    expect(hello.hostId).toBe(hello.youConnId);
    expect((hello.slots ?? []).filter((s) => s && s.kind === "human")).toHaveLength(0);

    p2.close();
    try {
      p1.client.close();
    } catch {
      /* reaped */
    }
  });

  it("ignores MSG.readyToggle in continuous (Quickplay) mode so clients cannot deadlock lobby", async () => {
    const room = uniqueContinuousRoom("qp-no-unready");
    const qp = await connectAndSeat(room, {
      name: "QP1",
      color: "blue",
      clientId: "cid-qp-unready",
      ip: "10.20.3.1",
    });

    qp.client.sendJson({ type: MSG.readyToggle, ready: false });
    qp.client.sendJson({ type: MSG.readyToggle });
    await sleep(60);

    // Must never have broadcast a slot with isReady: false.
    const unreadyBroadcast = qp.client.messages.some(
      (m) =>
        m.type === MSG.slots &&
        Array.isArray(m.slots) &&
        m.slots.some((s) => s && s.connId === qp.youConnId && s.isReady === false),
    );
    expect(unreadyBroadcast).toBe(false);

    // Sending clientPlayReady still arms game_start immediately.
    qp.client.sendJson({ type: MSG.clientPlayReady });
    const start = await qp.client.awaitType(MSG.gameStart, 2000);
    expect(start.startsAtMs).toEqual(expect.any(Number));

    qp.client.close();
  });

  it("pruneBeaconBuckets keeps an active flooding IP under saturation", () => {
    const map = new Map();
    // Flooder opened its window first (windowStart=0) and keeps flooding at t=50_000.
    let floodBucket;
    for (let i = 0; i < 10; i += 1) {
      floodBucket = advanceBeaconLimit(floodBucket, i * 5000).nextBucket;
    }
    floodBucket = advanceBeaconLimit(floodBucket, 50_000).nextBucket;
    map.set("flooder", floodBucket);

    // Cold IPs started LATER (windowStart=10_000..20_000) but went idle long before t=50_000.
    map.set("cold-1", advanceBeaconLimit(undefined, 10_000).nextBucket);
    map.set("cold-2", advanceBeaconLimit(undefined, 20_000).nextBucket);

    const removed = pruneBeaconBuckets(map, 50_001, 1, 60_000);
    expect(removed).toBe(2);
    expect([...map.keys()]).toEqual(["flooder"]);
    expect(map.get("flooder")?.count).toBe(11);
  });

  it("clears #awayHostIds across playAgain so an old away host cannot reclaim host next round", async () => {
    const room = uniqueRoom("away-playagain");
    const host = await connectAndSeat(room, {
      name: "HOST",
      color: "pink",
      clientId: "cid-away-pa-h",
      ip: "10.20.4.1",
      hostScore: 100,
    });
    const joiner = await connectAndSeat(room, {
      name: "JOIN",
      color: "green",
      clientId: "cid-away-pa-j",
      ip: "10.20.4.2",
      hostScore: 80,
    });

    // Round 1: countdown -> running
    host.client.sendJson({
      type: MSG.hostRound,
      round: { phase: "countdown", countdownStartedAtMs: 1000, startedAtMs: 0, winnerSlotIndex: null, scores: { 0: 0, 1: 0, 2: 0, 3: 0 } },
    });
    await joiner.client.awaitMessage((m) => m.type === MSG.round && m.round?.phase === "countdown");
    host.client.sendJson({
      type: MSG.hostRound,
      round: { phase: "running", countdownStartedAtMs: 1000, startedAtMs: 2000, winnerSlotIndex: null, scores: { 0: 0, 1: 0, 2: 0, 3: 0 } },
    });
    await joiner.client.awaitMessage((m) => m.type === MSG.round && m.round?.phase === "running");

    // Host goes away -> joiner becomes host (host added to #awayHostIds).
    const afkMigrate = joiner.client.awaitMessage(
      (m) => m.type === MSG.hostMigrated && m.reason === "host_afk",
    );
    host.client.sendJson({ type: MSG.hostAway });
    expect((await afkMigrate).hostId).toBe(joiner.youConnId);

    // New host triggers playAgain -> resets to lobby and clears #awayHostIds.
    joiner.client.sendJson({ type: MSG.playAgain });
    await joiner.client.awaitMessage((m) => m.type === MSG.round && m.round?.phase === "lobby");

    // Round 2: countdown -> running (driven by joiner). Wait past cooldown from host_afk.
    await sleep(5100);
    joiner.client.sendJson({
      type: MSG.hostRound,
      round: { phase: "countdown", countdownStartedAtMs: 10_000, startedAtMs: 0, winnerSlotIndex: null, scores: { 0: 0, 1: 0, 2: 0, 3: 0 } },
    });
    await host.client.awaitMessage(
      (m) => m.type === MSG.round && m.round?.phase === "countdown" && m.round?.countdownStartedAtMs === 10_000,
    );
    joiner.client.sendJson({
      type: MSG.hostRound,
      round: { phase: "running", countdownStartedAtMs: 10_000, startedAtMs: 11_000, winnerSlotIndex: null, scores: { 0: 0, 1: 0, 2: 0, 3: 0 } },
    });
    await host.client.awaitMessage(
      (m) => m.type === MSG.round && m.round?.phase === "running" && m.round?.startedAtMs === 11_000,
    );

    // Old away host sends hostPresent in Round 2 -> must NOT reclaim host!
    host.client.sendJson({ type: MSG.hostPresent });
    await sleep(60);
    expect(
      joiner.client.messages.filter((m) => m.type === MSG.hostMigrated && m.reason === "host_return"),
    ).toHaveLength(0);

    host.client.close();
    joiner.client.close();
  }, 10_000);

  it("promotes a seated human over an unseated pending picker holding #hostId", async () => {
    const room = uniqueRoom("pending-host");
    const picker = await openPartyClient(room, { ip: "10.20.5.1" });
    const pickerHello = await picker.awaitType(MSG.hello);
    expect(pickerHello.hostId).toBe(pickerHello.youConnId);

    const seated = [];
    for (let i = 0; i < 4; i += 1) {
      seated.push(
        await connectAndSeat(room, {
          name: `P${i}`,
          clientId: `cid-pend-${i}`,
          ip: `10.20.5.${i + 2}`,
        }),
      );
    }

    // First seated human must have been promoted to host when seating.
    const firstHumanId = seated[0].youConnId;
    const migrated = await picker.awaitMessage(
      (m) => m.type === MSG.hostMigrated && m.hostId === firstHumanId,
    );
    expect(migrated.hostId).toBe(firstHumanId);

    // Pending picker cannot seat once 4 humans are seated (4004 Room full), and host stays firstHumanId.
    picker.sendJson({ type: MSG.colorPick, color: "pink" });
    await picker.awaitType(MSG.joinRejected, 2000);
    expect(await picker.awaitClose(2000)).toBe(4004);

    for (const s of seated) s.client.close();
  });

  it("does not mutate levelId/aiDifficulty on rejected hostRound and resets isSuddenDeath on lobby/countdown", async () => {
    const room = uniqueRoom("hostround-reject");
    const host = await connectAndSeat(room, {
      name: "HR",
      color: "pink",
      clientId: "cid-hr-rej",
      ip: "10.20.6.1",
    });

    const initLevel = host.hello.levelId;
    const initAi = host.hello.aiDifficulty;

    // Illegal transition (lobby -> podium) carrying valid levelId & aiDifficulty.
    host.client.sendJson({
      type: MSG.hostRound,
      levelId: "backrooms",
      aiDifficulty: "hard",
      round: {
        phase: "podium",
        winnerSlotIndex: 0,
        endReason: "timer",
        scores: { 0: 5, 1: 0, 2: 0, 3: 0 },
      },
    });
    const rej = await host.client.awaitMessage((m) => m.type === MSG.round && m.rejected === true);
    expect(rej.levelId).toBe(initLevel);
    expect(rej.aiDifficulty).toBe(initAi);
    expect(rej.round?.phase).toBe("lobby");

    // Verify pure validator resets isSuddenDeath on lobby and countdown transitions.
    const runningSd = {
      phase: "running",
      winnerSlotIndex: null,
      startedAtMs: 1000,
      countdownStartedAtMs: 500,
      runningSinceServerMs: 1000,
      scores: { 0: 5, 1: 5, 2: 0, 3: 0 },
      isSuddenDeath: true,
      validated: true,
    };
    const podiumSd = validateHostRound(
      runningSd,
      { phase: "podium", winnerSlotIndex: 0, endReason: "timer", isSuddenDeath: true },
      5000,
    );
    expect(podiumSd?.isSuddenDeath).toBe(true);
    const backToLobby = validateHostRound(podiumSd, { phase: "lobby", isSuddenDeath: true }, 6000);
    expect(backToLobby?.isSuddenDeath).toBe(false);
    const toCountdown = validateHostRound(
      { ...backToLobby, isSuddenDeath: true },
      { phase: "countdown", isSuddenDeath: true },
      7000,
    );
    expect(toCountdown?.isSuddenDeath).toBe(false);

    host.client.close();
  });

  it("ignores MSG.requestTurnCredentials from an unjoined raw WebSocket", async () => {
    const room = uniqueRoom("turn-unjoined");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const raw = await openPartyClient(room, { ip: "10.20.7.1" });
    await raw.awaitType(MSG.hello);

    raw.sendJson({ type: MSG.requestTurnCredentials });
    await sleep(60);

    expect(raw.messages.some((m) => m.type === MSG.turnCredentials)).toBe(false);
    expect(
      errSpy.mock.calls.some((args) =>
        String(args[0] ?? "").includes("Missing Cloudflare credentials"),
      ),
    ).toBe(false);

    raw.close();
  });

  it("denyLogAdminIfConfigured fails closed (503) when ERROR_LOG_TOKEN is unset", () => {
    const publicSummary = new Request("https://example.test/parties/analytics-log/v1/summary");
    const denied = denyLogAdminIfConfigured(publicSummary, undefined);
    expect(denied).not.toBeNull();
    expect(denied?.status).toBe(503);

    const internalList = new Request("https://do/list");
    expect(denyLogAdminIfConfigured(internalList, undefined)).toBeNull();
  });

  it("preserves #awayHostIds across cooldown so host_present and host_away retries succeed (HOST-PRESENT-ORDER-1)", async () => {
    const room = uniqueRoom("host-present-order");
    const host = await connectAndSeat(room, {
      name: "HOST",
      color: "pink",
      clientId: "cid-hpo-1",
      ip: "10.20.8.1",
    });
    const guest = await connectAndSeat(room, {
      name: "GUEST",
      color: "blue",
      clientId: "cid-hpo-2",
      ip: "10.20.8.2",
    });
    expect(host.hello.hostId).toBe(host.youConnId);

    // Move round lobby -> countdown -> running so mid-round away/present handlers are active.
    host.client.sendJson({
      type: MSG.hostRound,
      round: {
        phase: "countdown",
        countdownStartedAtMs: 1000,
        startedAtMs: 0,
        winnerSlotIndex: null,
        scores: { 0: 0, 1: 0, 2: 0, 3: 0 },
      },
    });
    await guest.client.awaitMessage((m) => m.type === MSG.round && m.round?.phase === "countdown");
    host.client.sendJson({
      type: MSG.hostRound,
      round: {
        phase: "running",
        countdownStartedAtMs: 1000,
        startedAtMs: 2000,
        winnerSlotIndex: null,
        scores: { 0: 0, 1: 0, 2: 0, 3: 0 },
      },
    });
    await guest.client.awaitMessage((m) => m.type === MSG.round && m.round?.phase === "running");

    // 1. Original host goes away -> migrates to guest.
    const migAwayP = guest.client.awaitMessage(
      (m) => m.type === MSG.hostMigrated && m.hostId === guest.youConnId && m.reason === "host_afk",
    );
    host.client.sendJson({ type: MSG.hostAway });
    expect((await migAwayP).hostId).toBe(guest.youConnId);

    // 2. Original host returns INSIDE 5s cooldown -> ignored, must NOT delete #awayHostIds.
    host.client.sendJson({ type: MSG.hostPresent });
    await sleep(60);
    expect(
      guest.client.messages.filter((m) => m.type === MSG.hostMigrated && m.reason === "host_return"),
    ).toHaveLength(0);

    // 3. 5s retry of host_present AFTER cooldown -> reclaims hostship cleanly.
    await sleep(5_100);
    const migReturnP = host.client.awaitMessage(
      (m) => m.type === MSG.hostMigrated && m.hostId === host.youConnId && m.reason === "host_return",
    );
    host.client.sendJson({ type: MSG.hostPresent });
    expect((await migReturnP).hostId).toBe(host.youConnId);

    // 4. Symmetric: host hides INSIDE 5s cooldown -> deferred; 5s retry migrates to guest.
    host.client.sendJson({ type: MSG.hostAway });
    await sleep(60);
    expect(
      guest.client.messages.filter((m) => m.type === MSG.hostMigrated && m.reason === "host_afk"),
    ).toHaveLength(1);

    await sleep(5_100);
    const beforeCount = guest.client.messages.filter(
      (m) => m.type === MSG.hostMigrated && m.reason === "host_afk",
    ).length;
    const migAway2P = guest.client.awaitMessage(
      (m) =>
        m.type === MSG.hostMigrated &&
        m.hostId === guest.youConnId &&
        m.reason === "host_afk" &&
        guest.client.messages.filter((x) => x.type === MSG.hostMigrated && x.reason === "host_afk").length >=
          beforeCount,
    );
    host.client.sendJson({ type: MSG.hostAway });
    expect((await migAway2P).hostId).toBe(guest.youConnId);

    host.client.close();
    guest.client.close();
  }, 15_000);
});
