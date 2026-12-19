import { describe, it, expect } from "vitest";
import { MSG, PROTOCOL_VERSION } from "../../shared/protocol.js";
import { BASKET_COLLECTION_IDS } from "../../shared/baskets.js";
import { openPartyClient } from "./wsClient.js";

describe("BASKET-01 multiplayer basket sync, late joiners, and host migration (party-do)", () => {
  it("validates basketId on colorPick (unknown → groceries) and syncs cartLook updates", async () => {
    const room = `basket-sync-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const host = await openPartyClient(room);
    /** @type {Awaited<ReturnType<typeof openPartyClient>> | null} */
    let guest = null;

    try {
      const hostHelloP = host.awaitMessage((m) => m.type === MSG.hello);
      host.sendJson({ v: PROTOCOL_VERSION, type: MSG.join, name: "HOST", clientId: "cid-h1" });
      const hostHello = await hostHelloP;

      const hostSeatSlotsP = host.awaitMessage(
        (m) => m.type === MSG.slots && m.slots.some((s) => s.connId === hostHello.youConnId),
      );
      host.sendJson({ type: MSG.colorPick, color: "pink", basketId: "rave-crew", uniform: "gary" });
      const hostSeatSlots = await hostSeatSlotsP;
      const hostSlot = hostSeatSlots.slots.find((s) => s.connId === hostHello.youConnId);
      expect(hostSlot?.basketId).toBe("rave-crew");
      const bots = hostSeatSlots.slots.filter(s => s.kind === "npc");
      expect(new Set(bots.map(s => s.basketId)).size).toBe(3);
      for (const bot of bots) expect(BASKET_COLLECTION_IDS).toContain(bot.basketId);

      // Connect a late joiner AFTER host has already seated with rave-crew.
      guest = await openPartyClient(room);
      const guestHelloP = guest.awaitMessage((m) => m.type === MSG.hello);
      guest.sendJson({ v: PROTOCOL_VERSION, type: MSG.join, name: "GUEST", clientId: "cid-g1" });
      const guestHello = await guestHelloP;

      // Late joiner immediately receives the host's basketId in hello.slots.
      const hostInGuestHello = guestHello.slots.find((s) => s.connId === hostHello.youConnId);
      expect(hostInGuestHello?.basketId).toBe("rave-crew");
      expect(hostInGuestHello?.uniform).toBe("gary");
      for (const bot of guestHello.slots.filter(s => s.kind === "npc")) {
        expect(bot.basketId).toBe(bots.find(s => s.slotId === bot.slotId)?.basketId);
      }

      // Unknown basketId from guest is server-validated down to "groceries".
      const guestSeatSlotsP = host.awaitMessage(
        (m) => m.type === MSG.slots && m.slots.some((s) => s.connId === guestHello.youConnId),
      );
      guest.sendJson({ type: MSG.colorPick, color: "blue", basketId: "unknown-basket-99", uniform:"gary+tie" });
      const guestSeatSlots = await guestSeatSlotsP;
      const guestSlot = guestSeatSlots.slots.find((s) => s.connId === guestHello.youConnId);
      expect(guestSlot?.basketId).toBe("groceries");
      expect(guestSlot?.uniform).toBe("");

      // Mid-lobby cartLook switches guest to rave-crew and rebroadcasts to host.
      const lookBroadcastP = host.awaitMessage(
        (m) =>
          m.type === MSG.slots &&
          m.slots.some((s) => s.connId === guestHello.youConnId && s.basketId === "rave-crew"),
      );
      guest.sendJson({ type: MSG.cartLook, basketId: "rave-crew", uniform:"tie+catEye" });
      const lookBroadcast = await lookBroadcastP;
      expect(lookBroadcast.slots.find((s) => s.connId === guestHello.youConnId)?.basketId).toBe("rave-crew");

      // Host disconnects -> host migrates to guest -> guest's basketId is preserved!
      const migratedP = guest.awaitMessage((m) => m.type === MSG.hostMigrated);
      const afterLeaveSlotsP = guest.awaitMessage(
        (m) =>
          m.type === MSG.slots &&
          !m.slots.some((s) => s.connId === hostHello.youConnId),
      );
      host.close();
      const migrated = await migratedP;
      const afterLeaveSlots = await afterLeaveSlotsP;
      expect(migrated.hostId).toBe(guestHello.youConnId);
      expect(afterLeaveSlots.slots.find((s) => s.connId === guestHello.youConnId)?.basketId).toBe("rave-crew");
      expect(afterLeaveSlots.slots.find((s) => s.connId === guestHello.youConnId)?.uniform).toBe("catEye+tie");
      expect(afterLeaveSlots.slots.find((s) => s.slotId === hostSlot.slotId)?.uniform).toBeFalsy();
      const replacements = afterLeaveSlots.slots.filter(s => s.kind === "npc");
      expect(new Set(replacements.map(s => s.basketId)).size).toBe(3);
      expect(BASKET_COLLECTION_IDS).toContain(replacements.find(s => s.slotId === hostSlot.slotId)?.basketId);
    } finally {
      host.close();
      guest?.close();
    }
  });
});
