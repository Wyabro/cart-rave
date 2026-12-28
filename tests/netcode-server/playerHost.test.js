import { describe, expect, it } from "vitest";
import { lobbyStartDecision } from "../../shared/readiness.js";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { pickNextHostId } from "../../party/hostSelection.ts";
import { validateHostRound } from "../../party/roundValidation.ts";

// No Worker or SDK. These adjacent 64-bit member IDs lose precision as JS
// numbers. A native lobby must pass the authenticated IDs through as strings.
const ids = ["76561198000000001", "76561198000000002", "76561198000000003", "76561198000000004"];
const seats = () => ids.map(connId => ({ connId, kind: "human", isReady: true, isPlayReady: false }));

describe("player-hosted room policy", () => {
  it("keeps the oldest live human in control through a drop, podium and rematch", () => {
    const slots = seats();
    const live = new Set(ids);
    expect(pickNextHostId(ids, live, slots)).toBe(ids[0]);
    slots[2].isReady = false;
    expect(lobbyStartDecision(slots, live, false)).toBe("wait");
    slots[2].isReady = true;
    expect(lobbyStartDecision(slots, live, false)).toBe("start");

    const lobby = { phase: "lobby", scores: { 0: 0, 1: 0, 2: 0, 3: 0 } };
    expect(validateHostRound(lobby, { phase: "running" }, 1000)).toBeNull();
    const countdown = validateHostRound(lobby, { phase: "countdown" }, 1000);
    const running = validateHostRound(countdown, { phase: "running" }, 6600);
    live.delete(ids[0]);
    expect(pickNextHostId(ids, live, slots)).toBe(ids[1]);
    const end = 6600 + ROUND_DURATION_MS;
    const podium = validateHostRound(running, {
      phase: "podium", winnerSlotIndex: 1, scores: { 1: 4 }, endReason: "timer",
    }, end);
    expect(podium?.winnerSlotIndex).toBe(1);
    expect(validateHostRound(podium, { phase: "lobby" }, end + 1)?.scores).toEqual(lobby.scores);
    expect(lobbyStartDecision(slots, live, true)).toBe("warmup");
    for (const s of slots.slice(1)) s.isPlayReady = true;
    expect(lobbyStartDecision(slots, live, true)).toBe("start");
    const afterRejoin = [...live, ids[0]];
    live.add(ids[0]);
    expect(pickNextHostId(afterRejoin, live, slots)).toBe(ids[1]);
    expect(lobbyStartDecision(slots, live, true)).toBe("warmup");
  });

  it("never starts an empty room or promotes an unseated member", () => {
    const slots = seats();
    slots[1].kind = "npc";
    const live = new Set([ids[1], "spectator"]);
    expect(lobbyStartDecision(slots, live, false)).toBe("wait");
    expect(lobbyStartDecision(null, live, true)).toBe("wait");
    expect(pickNextHostId([...ids, "spectator"], live, slots)).toBeNull();
  });
});
