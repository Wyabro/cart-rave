/// <reference path="./env.d.ts" />
// CLIENT-ID-AUTH-1 — clientId claim hijack, driven end-to-end through the real
// CartRaveServer DO WebSocket entry.
//
// Before the guard: a join naming a victim's clientId exorcised the victim's LIVE
// socket (close 4010 + human slot → NPC) and could promote the joiner to host in a
// sole-human room. These tests pin the fix: only the minted session token proves
// ownership; wrong/missing tokens are inert, and the rightful owner can still
// replace their own ghost.

import { describe, expect, it } from "vitest";
import { MAX_TRACKED_CLIENT_IDS } from "../../party/clientIdAuth.ts";
import { PROTOCOL_VERSION } from "../../shared/protocol.js";
import { openPartyClient } from "./wsClient.js";

const ROOM = `hijack-${Math.random().toString(16).slice(2)}`;
// * Unique per test: the registry is per-DO-instance memory that persists across
// * tests in this file, so a reused clientId would already be claimed (and a
// * tokenless rejoin would correctly NOT mint).
let cidSeq = 0;
const freshCid = () => `victim-cid-${++cidSeq}-${Math.random().toString(16).slice(2)}`;

/** "Not closed" assertion: awaitClose rejects on timeout, which is the pass case. */
async function expectStillOpen(client, label) {
  let closed = false;
  const watch = client.awaitClose(500).then(
    (code) => {
      closed = true;
      return code;
    },
    () => null,
  );
  // Give any wrongful 4010 time to arrive while traffic flows.
  client.sendJson({ type: "keepalive", tClient: 1 });
  const code = await watch;
  expect(closed, `${label} socket should still be open (got close code ${code})`).toBe(false);
}

describe("CLIENT-ID-AUTH-1 clientId claim hijack", () => {
  it("mints a session token on first claim of a clientId", async () => {
    const cid = freshCid();
    const victim = await openPartyClient(ROOM);
    const hello = await victim.awaitType("hello");
    victim.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "VICTIM", clientId: cid });
    const mint = await victim.awaitType("session_token");
    expect(typeof mint.sessionToken).toBe("string");
    expect(mint.sessionToken.length).toBeGreaterThan(0);
    expect(hello.youConnId).toBeTruthy();
    victim.close();
  });

  it("a hijacker join with NO token does not close the victim or steal the slot", async () => {
    const cid = freshCid();
    const victim = await openPartyClient(ROOM);
    await victim.awaitType("hello");
    victim.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "VICTIM", clientId: cid });
    const { sessionToken } = await victim.awaitType("session_token");

    const attacker = await openPartyClient(ROOM);
    await attacker.awaitType("hello");
    attacker.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "HIJACKER", clientId: cid });

    await expectStillOpen(victim, "victim");
    // No mint for the attacker — the clientId is already claimed.
    const minted = attacker.messages.some((m) => m.type === "session_token");
    expect(minted).toBe(false);

    // Seat both via color_pick and confirm the victim keeps a human slot.
    const victimYou = /** @type {string} */ ((await victim.awaitType("hello")).youConnId);
    victim.sendJson({ type: "color_pick", color: "pink" });
    attacker.sendJson({ type: "color_pick", color: "cyan" });
    const finalSlots = await victim.awaitMessage(
      (m) =>
        m.type === "slots" &&
        Array.isArray(m.slots) &&
        m.slots.some((s) => s && s.kind === "human" && s.connId === victimYou),
    );
    const victimHuman = finalSlots.slots.some(
      (s) => s && s.kind === "human" && s.connId === victimYou,
    );
    expect(victimHuman).toBe(true);

    victim.close();
    attacker.close();
    void sessionToken;
  });

  it("a hijacker join with a WRONG token does not close the victim", async () => {
    const cid = freshCid();
    const victim = await openPartyClient(ROOM);
    await victim.awaitType("hello");
    victim.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "VICTIM", clientId: cid });
    await victim.awaitType("session_token");

    const attacker = await openPartyClient(ROOM);
    await attacker.awaitType("hello");
    attacker.sendJson({
      v: PROTOCOL_VERSION,
      type: "join",
      name: "HIJACKER",
      clientId: cid,
      sessionToken: "guessed-token",
    });

    await expectStillOpen(victim, "victim");
    victim.close();
    attacker.close();
  });

  it("the rightful owner presenting the minted token replaces their own ghost (4010)", async () => {
    const cid = freshCid();
    const first = await openPartyClient(ROOM);
    await first.awaitType("hello");
    first.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "OWNER", clientId: cid });
    const { sessionToken } = await first.awaitType("session_token");

    const second = await openPartyClient(ROOM);
    await second.awaitType("hello");
    second.sendJson({
      v: PROTOCOL_VERSION,
      type: "join",
      name: "OWNER",
      clientId: cid,
      sessionToken,
    });

    const closeCode = await first.awaitClose(3000);
    expect(closeCode).toBe(4010);

    // The new session is bound too — no fresh mint for an already-owned clientId
    // presented with the right token.
    const minted = second.messages.some((m) => m.type === "session_token");
    expect(minted).toBe(false);
    second.close();
  });

  it("128-join eviction attack cannot evict a live connected victim's token", async () => {
    const room = `hijack-fifo-${Math.random().toString(16).slice(2)}`;
    const victimCid = freshCid();
    const victim = await openPartyClient(room, { ip: "10.10.0.1" });
    await victim.awaitType("hello");
    victim.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "VICTIM", clientId: victimCid });
    await victim.awaitType("session_token");
    victim.sendJson({ type: "color_pick", color: "pink" });
    const victimYou = (await victim.awaitType("hello")).youConnId;
    await victim.awaitMessage(
      (m) =>
        m.type === "slots" &&
        Array.isArray(m.slots) &&
        m.slots.some((s) => s && s.kind === "human" && s.connId === victimYou),
    );

    // Flood MAX_TRACKED_CLIENT_IDS + 4 distinct clientIds across fresh connections
    // (closing each after mint so the per-IP cap isn't saturated).
    for (let i = 0; i < MAX_TRACKED_CLIENT_IDS + 4; i += 1) {
      const filler = await openPartyClient(room, { ip: `10.11.${Math.floor(i / 250)}.${(i % 250) + 1}` });
      await filler.awaitType("hello");
      filler.sendJson({ v: PROTOCOL_VERSION, type: "join", name: `F${i}`, clientId: `filler-${i}-${Math.random().toString(16).slice(2)}` });
      await filler.awaitType("session_token");
      filler.close();
      await filler.awaitClose();
    }

    // Attacker now tries to claim victimCid without a token: must STILL be unverified!
    const attacker = await openPartyClient(room, { ip: "10.10.0.2" });
    await attacker.awaitType("hello");
    attacker.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "HIJACKER", clientId: victimCid });

    await expectStillOpen(victim, "victim after 128+ join flood");
    expect(attacker.messages.some((m) => m.type === "session_token")).toBe(false);

    victim.close();
    attacker.close();
  }, 30_000);

  it("ignores clientId cycling spam on an already-joined connection", async () => {
    const room = `hijack-cycle-${Math.random().toString(16).slice(2)}`;
    const cid1 = freshCid();
    const cid2 = freshCid();
    const spammer = await openPartyClient(room, { ip: "10.10.1.1" });
    await spammer.awaitType("hello");

    spammer.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "SPAM", clientId: cid1 });
    await spammer.awaitType("session_token");

    // Attempt to cycle to a second clientId on the same socket.
    spammer.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "SPAM", clientId: cid2 });
    await new Promise((r) => setTimeout(r, 80));
    expect(spammer.messages.filter((m) => m.type === "session_token")).toHaveLength(1);

    // cid2 must remain unclaimed because the cycling join was ignored.
    const legitimate = await openPartyClient(room, { ip: "10.10.1.2" });
    await legitimate.awaitType("hello");
    legitimate.sendJson({ v: PROTOCOL_VERSION, type: "join", name: "LEGIT", clientId: cid2 });
    const mint2 = await legitimate.awaitType("session_token");
    expect(typeof mint2.sessionToken).toBe("string");

    spammer.close();
    legitimate.close();
  });
});

