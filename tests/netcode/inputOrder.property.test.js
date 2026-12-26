// @vitest-environment happy-dom
import * as fc from "fast-check";
import { afterEach, expect, it, vi } from "vitest";
import { CONFIG } from "../../src/config.js";
import { __netcodeTestHooks as hooks, getRemoteInputsByConnId, setRefs } from "../../src/netcode.js";
import * as GameState from "../../src/stores/gameStore.js";

// Repeated sequence numbers with distinct payloads exercise first-arrival wins.
const burst = fc.array(fc.record({
  seq: fc.integer({ min: 1, max: 12 }),
  throttle: fc.constantFrom(-1, 0, 0.5, 1),
  steer: fc.constantFrom(-1, 0, 1),
  nitro: fc.boolean(),
  hop: fc.boolean(),
}), { minLength: 1, maxLength: 24 });

afterEach(() => {
  vi.restoreAllMocks();
  hooks.resetNetState();
  GameState.resetRoundToLobby();
  setRefs({ triggerHopRef: null, triggerRamBoostRef: null });
});

it("applies each remote action once in sequence order and retains the newest controls", () => {
  const clock = vi.spyOn(performance, "now");
  GameState.setRoundPhase("running");
  fc.assert(fc.property(burst, packets => {
    hooks.resetNetState();
    hooks.setHostStateForTest({ isHost: true, youConnId: "host",
      netSlots: [{ slotId: 0, kind: "human", connId: "peer" }] });
    const hops = [], boosts = [];
    const ack = () => hooks.getHostLastProcessedInputSeq("peer");
    setRefs({ getAllCartsRef: () => [{}], triggerHopRef: () => hops.push(ack()),
      triggerRamBoostRef: () => boosts.push(ack()) });
    clock.mockReturnValue(100);
    for (const packet of packets) hooks.handleRemoteClientInput(packet, "peer", packet.seq);
    expect(getRemoteInputsByConnId().has("peer")).toBe(false);
    expect(ack()).toBe(0);

    const ordered = packets.filter((p, i) => packets.findIndex(q => q.seq === p.seq) === i)
      .sort((a, b) => a.seq - b.seq);
    const { seq, throttle, steer, nitro } = ordered.at(-1);
    clock.mockReturnValue(100 + CONFIG.net.inputJitterBufferMs);
    expect(getRemoteInputsByConnId().get("peer")).toMatchObject({ throttle, steer, nitro });
    expect(ack()).toBe(seq);
    expect(hops).toEqual(ordered.filter(p => p.hop).map(p => p.seq));
    expect(boosts).toEqual(ordered.filter((p, i) => p.nitro && !ordered[i - 1]?.nitro).map(p => p.seq));

    for (const packet of packets) hooks.handleRemoteClientInput(packet, "peer", packet.seq);
    expect(hooks.getRemoteInputQueueLength("peer")).toBe(0);
  }), { numRuns: 100, seed: 2602 });
});
