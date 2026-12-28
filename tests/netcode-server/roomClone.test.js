import { describe, expect, it } from "vitest";
import { cloneCartsState, cloneRoundState } from "../../party/roomClone.ts";

describe("cloneCartsState", () => {
  it("preserves partial spawn poses, missing seats and the exact hello wire format", () => {
    const carts = new Array(4);
    carts[0] = { p: [0, 0, 0], q: [0, 0, 0, 1] };
    carts[2] = undefined;
    carts[3] = { p: [1, 0, 1] };

    const snapshot = cloneCartsState(carts);
    expect(snapshot).not.toBe(carts);
    expect(snapshot).toStrictEqual(carts);
    expect(1 in snapshot).toBe(false);
    expect(2 in snapshot).toBe(true);
    expect(JSON.stringify(snapshot)).toBe(JSON.stringify(carts));
    expect(cloneCartsState([])).toEqual([]);
  });

  it("keeps pose tuples, flags and host extension data independent in both directions", () => {
    const cart = {
      p: [1, 2, 3], q: [0, 0, 0, 1], lv: [4, 5, 6], av: [7, 8, 9],
      seq: 42, tHost: 1000,
      flags: { boosting: false, tags: ["ram", { tier: 2 }] },
      extra: { nested: [10, 20] },
    };
    const [snapshot] = cloneCartsState([cart]);
    expect(snapshot).toStrictEqual(cart);
    expect(snapshot).not.toBe(cart);
    for (const key of ["p", "q", "lv", "av", "flags", "extra"]) {
      expect(snapshot[key]).not.toBe(cart[key]);
    }
    cart.flags.tags[1].tier = 3;
    snapshot.extra.nested.push(30);
    expect(snapshot.flags.tags[1].tier).toBe(2);
    expect(cart.extra.nested).toEqual([10, 20]);
  });

  it("tolerates non-tuple optional fields passed through by host_spawn", () => {
    const cart = { p: [0, 0, 0], q: null, lv: "unknown", av: [{ value: 1 }] };
    const [snapshot] = cloneCartsState([cart]);
    expect(snapshot).toStrictEqual(cart);
    expect(snapshot.av[0]).not.toBe(cart.av[0]);
  });
});

describe("cloneRoundState", () => {
  const lobby = {
    phase: "lobby",
    winnerSlotIndex: null,
    startedAtMs: 0,
    countdownStartedAtMs: 0,
    scores: { 0: 0, 1: 0, 2: 0, 3: 0 },
    validated: true,
  };

  it("retains the exact presence of optional fields on a fresh or older round", () => {
    expect(cloneRoundState(lobby)).toStrictEqual(lobby);
    const oldRound = { ...lobby, phase: "countdown", endReason: undefined };
    expect(cloneRoundState(oldRound)).toStrictEqual(oldRound);
  });

  it("preserves replay, clocks and winner while isolating scores and phase", () => {
    const round = {
      phase: "podium",
      winnerSlotIndex: 2,
      startedAtMs: 50000,
      countdownStartedAtMs: 47000,
      runningSinceServerMs: 50012,
      hostHideCompMs: 1200,
      scores: { 0: 3, 1: 1, 2: 7, 3: 2 },
      endReason: "timer",
      isSuddenDeath: true,
      replay: "v1:mock-podium-replay-payload",
      validated: true,
    };
    const snapshot = cloneRoundState(round);
    expect(snapshot).toStrictEqual(round);
    expect(snapshot).not.toBe(round);
    round.scores[0] = 99;
    snapshot.scores[1] = 9;
    expect(snapshot.scores[0]).toBe(3);
    expect(round.scores[1]).toBe(1);
  });
});
