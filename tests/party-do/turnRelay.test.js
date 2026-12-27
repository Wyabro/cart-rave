import { describe, expect, it, vi } from "vitest";
import { RoomTurnCredentials } from "../../party/turnCache.ts";
import { MSG } from "../../shared/protocol.js";
import { connectAndSeat } from "./wsClient.js";

describe("TURN signaling in workerd", () => {
  it("accepts the WebRTC relay response using the Worker's request implementation", async () => {
    const iceServers = [{ urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "user", credential: "secret" }];
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const request = new Request(url, init);
      expect(request.redirect).toBe("manual");
      expect(await request.json()).toEqual({ ttl: 7200 });
      return Response.json({ iceServers }, { status: 201 });
    });
    try {
      const room = new RoomTurnCredentials();
      const response = await room.get({ TURN_KEY_ID: "key", TURN_KEY_API_TOKEN: "token" });
      expect(response.servers).toEqual(iceServers);
      expect(response.refreshInMs).toBeGreaterThan(0);
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
      fetch.mockRestore();
    }
  });

  it("forwards the restart flag only for a host offer", async () => {
    const room = `turn-restart-${crypto.randomUUID()}`;
    const host = await connectAndSeat(room, { color: "pink" });
    const guest = await connectAndSeat(room, { color: "blue" });
    try {
      const sdp = { type: "offer", sdp: "mock" };
      host.client.sendJson({ type: MSG.sdpOffer, targetConnId: guest.youConnId, iceRestart: true, sdp });
      expect(await guest.client.awaitType(MSG.sdpOffer)).toMatchObject({
        fromConnId: host.youConnId, iceRestart: true, sdp,
      });
      guest.client.sendJson({ type: MSG.sdpOffer, targetConnId: host.youConnId, iceRestart: true, sdp });
      guest.client.sendJson({ type: MSG.sdpAnswer, targetConnId: host.youConnId, iceRestart: true, sdp: { type: "answer", sdp: "mock" } });
      expect(await host.client.awaitType(MSG.sdpAnswer)).not.toHaveProperty("iceRestart");
      expect(host.client.messages.some(m => m.type === MSG.sdpOffer)).toBe(false);
    } finally {
      guest.client.close();
      host.client.close();
    }
  });
});
