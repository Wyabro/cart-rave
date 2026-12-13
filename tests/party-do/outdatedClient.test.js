import { describe, it, expect } from "vitest";
import { MSG, PROTOCOL_VERSION } from "../../shared/protocol.js";
import { openPartyClient } from "./wsClient.js";

describe("PORT-02A outdated-client protocol guard (party-do)", () => {
  it("rejects clients reporting a lower protocol version with outdated_client + close 4009", async () => {
    const room = `outdated-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const client = await openPartyClient(room);

    const rejectedPromise = client.awaitMessage((m) => m.type === MSG.joinRejected);
    client.sendJson({
      v: PROTOCOL_VERSION - 1,
      type: MSG.join,
      name: "OLDCLIENT",
      clientId: "cid-old-1",
    });

    const rejected = await rejectedPromise;
    expect(rejected.reason).toBe("outdated_client");
    expect(rejected.minVersion).toBe(PROTOCOL_VERSION);
    expect(rejected.v).toBe(PROTOCOL_VERSION);
    expect(rejected.retryRoom).toBeNull();

    const closeCode = await client.awaitClose();
    expect(closeCode).toBe(4009);
  });

  it("rejects legacy clients omitting protocol version `v` with outdated_client + close 4009 (PORT-03A)", async () => {
    const room = `legacy-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const client = await openPartyClient(room);

    const rejectedPromise = client.awaitMessage((m) => m.type === MSG.joinRejected);
    client.sendJson({
      type: MSG.join,
      name: "LEGACY",
      clientId: "cid-legacy-1",
    });

    const rejected = await rejectedPromise;
    expect(rejected.reason).toBe("outdated_client");
    expect(rejected.minVersion).toBe(PROTOCOL_VERSION);
    expect(rejected.v).toBe(PROTOCOL_VERSION);
    expect(rejected.retryRoom).toBeNull();

    const closeCode = await client.awaitClose();
    expect(closeCode).toBe(4009);
  });

  it("accepts clients reporting the current protocol version", async () => {
    const room = `current-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const client = await openPartyClient(room);

    const helloPromise = client.awaitMessage((m) => m.type === MSG.hello);
    client.sendJson({
      v: PROTOCOL_VERSION,
      type: MSG.join,
      name: "CURRENT",
      clientId: "cid-cur-1",
    });
    client.sendJson({ type: MSG.colorPick, color: "pink" });

    const hello = await helloPromise;
    expect(hello.v).toBe(PROTOCOL_VERSION);
    expect(hello.youConnId).toBeTruthy();

    client.close();
  });
});
