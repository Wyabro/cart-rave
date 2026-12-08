// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";
import { resolveOptimisticReadyState, resolveLobbyLaneStatus } from "../../src/hud.js";

describe("LOBBY-OPT-1: optimistic ready reconciliation & lobby lane stages", () => {
  it("resolves optimistic READY UP! state and reconciles or reverts cleanly", () => {
    expect(resolveOptimisticReadyState(false, null, 100)).toEqual({
      isReady: false,
      pending: false,
      clear: false,
    });

    const opt = { targetReady: true, untilMs: 1600 };

    // In-flight before server snapshot matches: shows optimistic target as pending.
    expect(resolveOptimisticReadyState(false, opt, 250)).toEqual({
      isReady: true,
      pending: true,
      clear: false,
    });

    // Server confirms: clears pending immediately.
    expect(resolveOptimisticReadyState(true, opt, 300)).toEqual({
      isReady: true,
      pending: false,
      clear: true,
    });

    // Timeout without server confirm: reverts to authoritative server state.
    expect(resolveOptimisticReadyState(false, opt, 1600)).toEqual({
      isReady: false,
      pending: false,
      clear: true,
    });
  });

  it("maps lobby lane perceived-latency stages accurately", () => {
    expect(resolveLobbyLaneStatus({ isEmpty: true })).toEqual({
      text: "WAITING FOR SHOPPER…",
      stage: "empty",
    });
    expect(resolveLobbyLaneStatus({ isEmpty: false, kind: "npc" })).toEqual({
      text: "BOT",
      stage: "bot",
    });
    expect(
      resolveLobbyLaneStatus({ isEmpty: false, kind: "human", connectionState: "reconnecting" }),
    ).toEqual({
      text: "RECONNECTING…",
      stage: "pending",
    });
    expect(
      resolveLobbyLaneStatus({ isEmpty: false, kind: "human", isLocal: true, localSeated: false }),
    ).toEqual({
      text: "JOINING AISLE…",
      stage: "pending",
    });
    expect(
      resolveLobbyLaneStatus({
        isEmpty: false,
        kind: "human",
        isLocal: true,
        localSeated: true,
        isReady: true,
        isPending: true,
      }),
    ).toEqual({
      text: "READY · SYNCING",
      stage: "pending",
    });
    expect(
      resolveLobbyLaneStatus({ isEmpty: false, kind: "human", isReady: true, isPending: false }),
    ).toEqual({
      text: "READY",
      stage: "ready",
    });
    expect(
      resolveLobbyLaneStatus({ isEmpty: false, kind: "human", isReady: false, isPending: false }),
    ).toEqual({
      text: "IN LINE",
      stage: "idle",
    });
  });
});
