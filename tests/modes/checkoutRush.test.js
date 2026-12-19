// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCheckoutRush, BAG_LIMIT } from "../../src/modes/checkoutRush.js";
import { cartRaveCheckout } from "../../src/levels/checkoutLayout.js";
import { applyRammingImpulse } from "../../src/simulation.js";
import { cargoFillLevelFor } from "../../src/physics/spill.js";
import { gameStore, setRoundPhase } from "../../src/stores/gameStore.js";
import { getActiveRulesetId } from "../../src/modes/ruleset.js";
import { normalizeRulesetId } from "../../shared/rulesets.js";
import {
  initCheckoutRush, getCheckoutRush, onCheckoutRam, stepCheckoutRush,
} from "../../src/modes/checkoutRound.js";

const layout = cartRaveCheckout();
const fresh = () => createCheckoutRush(layout);
const dt = 1 / 60;
function cart({ x, z, y = 0.6 }, slotIndex = 0) {
  const pos = { x, y, z };
  return {
    slotIndex, pos, body: { translation: () => pos, linvel: () => ({ x: 0, y: 0, z: -9 }), mass: () => 20 },
  };
}

describe("Checkout Rush ownership", () => {
  it.each([1, 2, 3])("spills half of %i rounded up, then allows theft and one bank", load => {
    const rush = fresh();
    for (const home of layout.homes.slice(0, load)) expect(rush.step([cart(home)], dt)).toEqual([]);
    // Clear of all home pickups, so only the spilled bags can change hands.
    const victim = cart({ x: -20, z: 3 });
    rush.spill(0, victim.pos);
    expect(rush.slots[0].load).toBe(Math.floor(load / 2));
    const loose = rush.bags.filter(b => b.former === 0);
    expect(loose).toHaveLength(Math.ceil(load / 2));
    for (const bag of loose) {
      const thief = cart(bag, 1);
      rush.step([cart(bag), thief], 0.32);
      expect(bag.owner).toBe(1);
      expect(rush.slots[1].message).toBe("BAG STOLEN");
    }
    const carts = [victim, cart(layout.checkout, 1)];
    expect(rush.bankValue(1)).toBe(2 * loose.length);
    expect(rush.step(carts, dt)).toEqual([[1, 2 * loose.length]]);
    expect(rush.bankValue(1)).toBe(0);
    expect(rush.step(carts, dt)).toEqual([]);
    expect(rush.slots[1].load).toBe(0);
    expect(rush.slots[0].load).toBe(Math.floor(load / 2));
  });

  it("prices a mixed full cart once and removes both bonuses when the stolen bag spills", () => {
    const rush = fresh();
    rush.step([cart(layout.homes[0])], dt);
    rush.spill(0, { x: 21, z: 0 });
    rush.step([null, cart({ x: 21, z: 2.5 })], 0.3);
    expect(rush.bankValue(1)).toBe(2);
    for (const home of layout.homes.slice(1, 3)) rush.step([null, cart(home)], dt);
    expect(rush.bankValue(1)).toBe(5);
    rush.spill(1, { x: -20, z: 3 });
    expect(rush.bankValue(1)).toBe(1);
    // A second steal still pays two. No chain bonus or value left on restock.
    rush.step([cart(rush.bags[0]), cart(layout.homes[2], 1)], 0.3);
    expect(rush.step([cart(layout.checkout), cart(layout.checkout, 1)], dt)).toEqual([[0, 2], [1, 1]]);
    rush.step([cart(layout.homes[0])], 4);
    expect(rush.bankValue(0)).toBe(1);
  });

  it("pays four for three ordinary bags only when the cart reaches checkout", () => {
    const rush = fresh();
    for (const home of layout.homes.slice(0, 3)) expect(rush.step([cart(home)], dt)).toEqual([]);
    expect(rush.bankValue(0)).toBe(4);
    expect(rush.step([cart(layout.checkout)], dt)).toEqual([[0, 4]]);
    expect(rush.slots[0].message).toBe("BANKED +4");
  });

  it("gives one contested bag to the nearest eligible cart and caps the load", () => {
    const rush = fresh();
    const here = layout.homes[0];
    rush.step([cart({ ...here, x: here.x + 1 }), cart(here), { ...cart(here), respawnAtMs: 1 }], dt);
    expect(rush.bags[0].owner).toBe(1);
    for (const home of layout.homes.slice(1, 5)) rush.step([null, cart(home)], dt);
    expect(rush.slots[1].load).toBe(BAG_LIMIT);
    expect(rush.bags.filter(b => b.owner === 1)).toHaveLength(BAG_LIMIT);
  });

  it("blocks immediate recovery, then permits it and restocks a banked bag", () => {
    const rush = fresh();
    const home = layout.homes[0];
    rush.step([cart(home)], dt);
    rush.spill(0, home);
    rush.step([cart(home), cart(home)], 0.1);
    rush.step([cart(home)], 0.8);
    expect(rush.bags[0].owner).toBe(-1);
    rush.step([cart(home)], 0.3);
    expect(rush.step([cart(layout.checkout)], dt)).toEqual([[0, 1]]);
    expect(rush.step([cart(home)], dt)).toEqual([]);
    expect(rush.slots[0].load).toBe(0);
    rush.step([cart(home)], 4);
    expect(rush.slots[0].load).toBe(1);
  });

  it("ignores spectators, missing carts, respawns and passes above or below the floor", () => {
    const rush = fresh();
    const home = layout.homes[0];
    for (const c of [null, {}, { ...cart(home), isSuddenDeathSpectator: true },
      { ...cart(home), respawnAtMs: 10 }, cart({ ...home, y: 5 }), cart({ ...home, y: -1 })]) {
      rush.step([c], dt);
      expect(rush.slots[0].load).toBe(0);
    }
    rush.step([cart(home)], dt);
    expect(rush.step([cart({ ...layout.checkout, y: -5 })], dt)).toEqual([]);
    expect(rush.slots[0].load).toBe(0);
    expect(rush.step([cart(layout.checkout)], dt)).toEqual([]);
  });

  it("batches simultaneous banks and gives the same scores at two step rates", () => {
    for (const hz of [30, 60]) {
      const rush = fresh();
      for (let f = 0; f < hz; f++) rush.step([cart(layout.homes[0]), cart(layout.homes[1])], 1 / hz);
      expect(rush.step([cart(layout.checkout), cart(layout.checkout)], 1 / hz)).toEqual([[0, 1], [1, 1]]);
    }
  });

  it("keeps every home and spill on the deck and outside bank range", () => {
    const check = p => {
      const radius = Math.hypot(p.x, p.z);
      expect(radius).toBeGreaterThan(6.5);
      expect(radius).toBeLessThan(24);
      expect(Math.hypot(p.x - layout.checkout.x, p.z - layout.checkout.z)).toBeGreaterThan(layout.checkout.radius + 2);
    };
    layout.homes.forEach(check);
    for (const r of [0, 8, 16, 23, 40]) for (let i = 0; i < 36; i++) {
      for (let j = 0; j < 2; j++) check(layout.drop(r * Math.sin(i), r * Math.cos(i), j, 2));
    }
  });

  it("points an empty bot at stock or a closer carrier and sends a loaded bot to bank", () => {
    const rush = fresh();
    const bot = cart({ x: 18, z: 0 });
    rush.step([bot], dt);
    expect(rush.target(0)).toBe(rush.bags[0]);
    const rival = cart(layout.homes[0], 1);
    rush.step([bot, rival], dt);
    expect(rush.target(0)).toBe(rival.pos);
    expect(rush.target(1, "hard", "scavenger")).toBe(rush.bags[1]);
    expect(rush.target(1, "medium", "scavenger")).toBe(layout.checkout);
    expect(rush.target(1, "medium", "aggressor")).toBe(layout.checkout);
    rush.step([bot, cart(layout.homes[1], 1)], dt);
    expect(rush.target(1)).toBe(layout.checkout);
  });

  it("keeps easy bots on stock and lets hunters and hard bots cut off a carrier", () => {
    const rush = fresh();
    const bot = cart({ x: 22, z: 0 });
    const rival = cart(layout.homes[0], 1);
    rush.step([bot, rival], dt);
    expect(rush.target(0, "easy", "lurker")).toBe(rush.bags[1]);
    expect(rush.target(0, "medium", "aggressor")).toBe(rival.pos);
    for (const goal of [rush.target(0, "medium", "lurker"), rush.target(0, "hard", "chaotic")]) {
      expect(goal.x).toBeLessThan(rival.pos.x);
      expect(goal.z).toBeLessThan(rival.pos.z);
      expect(Math.hypot(goal.x - rival.pos.x, goal.z - rival.pos.z)).toBeCloseTo(3);
    }
  });

  it("values a loose bag above a slightly closer home, except for its former owner", () => {
    const rush = fresh();
    rush.step([cart(layout.homes[1])], dt);
    rush.spill(0, { x: 23, z: 0 });
    const pos = { x: 18, z: 0 };
    rush.step([cart(pos), cart(pos, 1)], 0.6);
    expect(rush.target(0)).toBe(rush.bags[0]);
    expect(rush.target(1)).toBe(rush.bags[1]);
    expect(rush.target(1, "easy")).toBe(rush.bags[0]);
  });

  it("lets a collector break off for a full cart on Medium", () => {
    const rush = fresh();
    for (const home of layout.homes.slice(0, 3)) rush.step([null, cart(home, 1)], dt);
    const bot = cart({ x: 15, z: 0 });
    const rival = cart({ x: 16, z: -11 }, 1);
    rush.step([bot, rival], dt);
    expect(rush.slots[1].load).toBe(BAG_LIMIT);
    expect(rush.target(0, "medium", "scavenger")).toBe(rival.pos);
    expect(rush.target(0, "easy", "scavenger")).not.toBe(rival.pos);
  });

  it("delays an easy bot's turn toward a new spill without delaying pickup on contact", () => {
    const rush = fresh();
    rush.step([cart(layout.homes[0])], dt);
    rush.spill(0, { x: 23, z: 0 });
    rush.step([null, cart({ x: 20, z: 0 }, 1)], 0.2);
    expect(rush.target(1, "hard")).toBe(rush.bags[0]);
    expect(rush.target(1, "medium")).toBe(rush.bags[1]);
    rush.step([null, cart({ x: 20, z: 0 }, 1)], 0.4);
    expect(rush.target(1, "easy")).toBe(rush.bags[1]);
    expect(rush.target(1, "medium")).toBe(rush.bags[0]);
    rush.step([null, cart({ x: 20.5, z: 0 }, 1)], dt);
    expect(rush.bankValue(1)).toBe(2);
  });

  it("only spends an attack boost on a worthwhile theft with an empty basket", () => {
    const rush = fresh();
    expect(rush.canRamBoost(0, 1, "hard")).toBe(false);
    for (let i = 0; i < 3; i++) {
      rush.step([null, cart(layout.homes[i], 1)], dt);
      expect(rush.canRamBoost(0, 1, "easy")).toBe(i === 2);
      expect(rush.canRamBoost(0, 1, "medium")).toBe(i >= 1);
      expect(rush.canRamBoost(0, 1, "hard")).toBe(true);
    }
    rush.step([cart(layout.homes[3]), cart(layout.homes[2], 1)], dt);
    expect(rush.canRamBoost(0, 1, "hard")).toBe(false);
  });
});

describe("local Solo round", () => {
  let unsubscribe;
  function start(host = true, clearVisuals = vi.fn()) {
    window.history.replaceState({}, "", "/?rules=checkoutRush");
    const setBotTarget = vi.fn();
    unsubscribe = initCheckoutRush({
      isHost: () => host, getSession: () => "solo", getLevel: () => "classicRecord", setBotTarget, clearVisuals,
    });
    setRoundPhase("running");
    return setBotTarget;
  }
  afterEach(() => {
    gameStore.getState().resetRoundToLobby();
    gameStore.getState().setSuddenDeathWinCallback(null);
    unsubscribe?.();
    window.history.replaceState({}, "", "/");
  });

  it("keeps shared games, other arenas and non-hosts on the existing rules", () => {
    start(false);
    expect(getCheckoutRush()).toBeNull();
    expect(normalizeRulesetId("checkoutRush")).toBe("classic");
    expect(getActiveRulesetId("solo", "classicRecord")).toBe("checkoutRush");
    for (const mode of ["friends", "quickplay", "testdrive"]) expect(getActiveRulesetId(mode, "classicRecord")).toBe("classic");
    expect(getActiveRulesetId("solo", "backrooms")).toBe("classic");
  });

  it("uses a real host ram once, ignores prediction, and starts a clean rematch", () => {
    const setBot = start();
    const rush = getCheckoutRush();
    const victim = cart(layout.homes[0]);
    const attacker = cart({ x: 15, z: 3 }, 1);
    const carts = [victim, attacker];
    stepCheckoutRush(carts, dt);
    expect(cargoFillLevelFor(victim.lifeCargoPoints)).toBe(1);
    const state = c => ({ pos: c.pos, linvel: c.body.linvel() });
    const hit = host => applyRammingImpulse(attacker, victim, state(attacker), state(victim),
      { onCreditedRam: onCheckoutRam }, host, 1000);
    hit(false);
    expect(rush.slots[0].load).toBe(1);
    hit(true);
    expect(rush.slots[0].load).toBe(0);
    expect(gameStore.getState().roundScores[1]).toBe(0);
    Object.assign(attacker.pos, layout.homes[0]);
    stepCheckoutRush(carts, 0.4);
    expect(rush.slots[1].load).toBe(1);
    gameStore.getState().setRoundStartedAtMs(32000);
    expect(getCheckoutRush()).toBe(rush);
    Object.assign(attacker.pos, layout.checkout);
    stepCheckoutRush(carts, dt);
    expect(gameStore.getState().roundScores[1]).toBe(2);
    setRoundPhase("podium");
    expect(getCheckoutRush()).toBeNull();
    expect(setBot).toHaveBeenLastCalledWith(null);
    setRoundPhase("running");
    expect(getCheckoutRush()).not.toBe(rush);
    expect(getCheckoutRush().bags.every(b => b.owner === -1 && !b.ready)).toBe(true);
  });

  it("resolves sudden death only after a bank and commits the score before the win", () => {
    start();
    gameStore.getState().setSuddenDeath(true);
    const win = vi.fn(i => expect(gameStore.getState().roundScores[i]).toBe(1));
    gameStore.getState().setSuddenDeathWinCallback(win);
    stepCheckoutRush([cart(layout.homes[0])], dt);
    expect(win).not.toHaveBeenCalled();
    stepCheckoutRush([cart(layout.checkout)], dt);
    expect(win).toHaveBeenCalledExactlyOnceWith(0);
  });

  it("stops after the first sudden death delivery in a shared physics step", () => {
    start();
    const state = gameStore.getState();
    state.setSuddenDeath(true);
    const win = vi.fn();
    state.setSuddenDeathWinCallback(win);
    stepCheckoutRush([cart(layout.homes[0]), cart(layout.homes[1])], dt);
    stepCheckoutRush([cart(layout.homes[0]), cart(layout.homes[2])], dt);
    stepCheckoutRush([cart(layout.checkout), cart(layout.checkout)], dt);
    expect(win).toHaveBeenCalledExactlyOnceWith(0);
    expect(gameStore.getState().roundScores).toEqual({ 0: 1, 1: 0, 2: 0, 3: 0 });
  });

  it("clears markers and bot targets on quit without waiting for another frame", () => {
    const clear = vi.fn();
    const setBot = start(true, clear);
    setRoundPhase("lobby");
    expect(clear).toHaveBeenCalledTimes(1);
    expect(setBot).toHaveBeenLastCalledWith(null);
    window.history.replaceState({}, "", "/?rules=blueLight");
    setRoundPhase("running");
    expect(getCheckoutRush()).toBeNull();
  });
});
