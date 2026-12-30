// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCheckoutRush, BAG_LIMIT } from "../../src/modes/checkoutRush.js";
import { cartRaveCheckout } from "../../src/levels/checkoutLayout.js";
import { applyRammingImpulse } from "../../src/simulation.js";
import { resolveNpcChargeHold } from "../../src/bots/boost.js";
import { getActiveAiDifficulty, setActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { cargoFillLevelFor } from "../../src/physics/spill.js";
import { gameStore, setRoundPhase } from "../../src/stores/gameStore.js";
import { getActiveRulesetId } from "../../src/modes/ruleset.js";
import { normalizeRulesetId } from "../../shared/rulesets.js";
import {
  initCheckoutRush, getCheckoutRush, onCheckoutRam, stepCheckoutRush,
} from "../../src/modes/checkoutRound.js";
import {
  getCupScreenModel, launchCupMatch, leaveCupMatch, recordCupPodium,
} from "../../src/progression/shiftCups.js";

const layout = cartRaveCheckout();
const fresh = () => createCheckoutRush(layout);
// Put the first carrier 6 m from the inner bag for the detour, pursuit
// and interception scenarios. Stock in live rounds now straddles the orbit.
const approachLayout = { ...layout, homes: [{ x: 15, z: 0 }, ...layout.homes.slice(1)] };
const dt = 1 / 60;
function cart({ x, z, y = 0.6 }, slotIndex = 0) {
  const pos = { x, y, z };
  return {
    slotIndex, pos, body: { translation: () => pos, linvel: () => ({ x: 0, y: 0, z: -9 }), mass: () => 20 },
  };
}

describe("moving checkout", () => {
  it.each([["easy", 2], ["medium", 3], ["hard", 3]])("prices a stolen bag before the first %s step", (difficulty, value) => {
    const rush = createCheckoutRush(layout, null, { difficulty });
    Object.assign(rush.bags[0], { owner: 0, stolen: true });
    rush.slots[0].load = 1;
    expect(rush.bankValue(0)).toBe(value);
  });

  it("notices restocked bags 300 ms earlier in Part-Time Produce Problems only", () => {
    for (const cup of [null, {chapter:1, matchIndex:2, difficulty:"easy"},
      {chapter:2, matchIndex:3, difficulty:"easy"}, {chapter:1, matchIndex:2, difficulty:"medium"}]) {
      const rush = createCheckoutRush(layout, null, cup);
      const bot = cart({ x: 17, z: 0 });
      const bag = rush.bags[0];
      bag.ready = 1;
      rush.step([bot], 1.89);
      expect(rush.target(0, "easy")).not.toBe(bag);
      rush.step([bot], .02);
      expect(rush.target(0, "easy") === bag).toBe(cup?.chapter === 1 && cup.difficulty === "easy");
      bag.former = 1;
      expect(rush.target(0, "easy")).not.toBe(bag);
      rush.step([bot], .3);
      expect(rush.target(0, "easy")).toBe(bag);
    }
  });
  it("keeps scoring and loaded bots on the live ring, with independent round clocks", () => {
    const rush = fresh();
    for (const home of layout.homes.slice(0, 3)) rush.step([cart(home)], dt);
    const target = rush.target(0);
    expect(target).toBe(rush.checkout);
    rush.step([cart(layout.checkout)], 15 - rush.time);
    expect(rush.slots[0].load).toBe(3);
    expect(target.x).toBeCloseTo(11);
    expect(target.z).toBeCloseTo(11);
    expect(fresh().checkout).toEqual({ x: 11, z: -11, radius: 4 });
    expect(rush.step([cart(target)], dt)).toEqual([[0, 4]]);
    rush.step([], 60 - rush.time);
    expect(target.x).toBeCloseTo(layout.checkout.x);
    expect(target.z).toBeCloseTo(layout.checkout.z);
  });

  it.each([null, "outer", "pineapple"])("keeps stock and spills clear throughout the %s lap", trial => {
    const rush = createCheckoutRush(cartRaveCheckout(trial), trial);
    const { checkout, bags } = rush;
    const points = bags.flatMap(b => [b.home, b.home.alternate].filter(Boolean));
    for (let i = 0; i < 240; i++) {
      const { x, z } = checkout;
      rush.step([], .25);
      expect(Math.hypot(x - checkout.x, z - checkout.z)).toBeCloseTo(.407, 2);
      expect(Math.min(...points.map(p => Math.hypot(p.x - checkout.x, p.z - checkout.z)))).toBeGreaterThan(6.25);
      expect(Math.hypot(checkout.x, checkout.z)).toBeCloseTo(Math.sqrt(242));
    }
    rush.step([cart(bags[0])], 30);
    rush.spill(0, checkout);
    expect(Math.hypot(bags[0].x - checkout.x, bags[0].z - checkout.z)).toBeCloseTo(7);
  });
});

describe("Checkout Rush ownership", () => {
  it.each([1, 2, 3])("spills half of %i rounded up, then allows theft and one bank", load => {
    const rush = fresh();
    for (const home of layout.homes.slice(0, load)) expect(rush.step([cart(home)], dt)).toEqual([]);
    // Clear of all home pickups, so only the spilled bags can change hands.
    const victim = cart({ x: -17, z: 4 });
    expect(rush.spill(0, victim.pos)).toBe(Math.ceil(load / 2));
    expect(rush.spill(1, victim.pos)).toBe(0);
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
    expect(rush.bankValue(1)).toBe(3 * loose.length);
    expect(rush.step(carts, dt)).toEqual([[1, 3 * loose.length]]);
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
    expect(rush.bankValue(1)).toBe(3);
    for (const home of layout.homes.slice(1, 3)) rush.step([null, cart(home)], dt);
    expect(rush.bankValue(1)).toBe(6);
    rush.spill(1, { x: -17, z: 4 });
    expect(rush.bankValue(1)).toBe(1);
    // A second steal still pays three. No chain bonus or value left on restock.
    rush.step([cart(rush.bags[0]), cart(layout.homes[2], 1)], 0.3);
    expect(rush.step([cart(rush.checkout), cart(layout.checkout, 1)], dt)).toEqual([[0, 3], [1, 1]]);
    rush.step([cart(layout.homes[0].alternate)], 4);
    expect(rush.bankValue(0)).toBe(1);
  });

  it("only marks a sole leader's spill and resets the price on recovery or another hit", () => {
    const rush = fresh();
    const pos = { x: 21, z: 0 };
    const scores = { 0: 8, 1: 5, 2: 3, 3: 0 };
    const bag = rush.bags[0];
    rush.step([cart(layout.homes[0])], dt);
    rush.spill(0, pos, { ...scores, 1: 8 });
    expect(bag.leaderDrop).toBe(false);
    rush.step([cart(pos)], 1.1);
    rush.spill(0, pos, scores);
    expect(bag.leaderDrop).toBe(true);
    rush.step([cart(pos)], 1.1);
    expect(rush.bankValue(0)).toBe(1);
    expect(bag.leaderDrop).toBe(false);
    rush.spill(0, pos, scores);
    rush.step([null, cart(pos)], 0.3);
    expect(rush.bankValue(1)).toBe(4);
    rush.spill(1, pos, scores);
    rush.step([null, null, cart(pos)], 0.3);
    expect(rush.bankValue(2)).toBe(3);
  });

  it.each([["easy", 2], ["medium", 3], ["hard", 3]])(
    "prices ordinary and leader steals together on %s from pickup to receipt", (difficulty, ordinary) => {
      const rush = fresh();
      const step = (carts, seconds = dt) => rush.step(carts, seconds, null, difficulty);
      const here = { x: 21, z: 0 };
      step([null, cart(layout.homes[0], 1)]);
      rush.spill(1, here, [4, 4, 0, 0]);
      step([cart(here)], 0.3);
      expect(rush.slots[0].steal).toMatchObject({ from: 1, value: ordinary });
      expect(rush.bankValue(0)).toBe(ordinary);
      step([cart(here), cart(layout.homes[1], 1)]);
      rush.spill(1, here, [4, 5, 0, 0]);
      step([cart(here)], 0.3);
      expect(rush.slots[0].steal).toMatchObject({ from: 1, value: 4 });
      step([cart(layout.homes[2])]);
      const points = ordinary + 4 + 1 + 1; // Both steals, one stock bag and the full-cart bonus.
      expect(rush.bankValue(0)).toBe(points);
      expect(step([cart(layout.checkout)])).toEqual([[0, points]]);
      expect(rush.slots[0].receipt).toMatchObject({ values: [ordinary, 4, 1], points });
    },
  );

  it("pays four for three ordinary bags only when the cart reaches checkout", () => {
    const rush = fresh();
    for (const home of layout.homes.slice(0, 3)) expect(rush.step([cart(home)], dt)).toEqual([]);
    expect(rush.bankValue(0)).toBe(4);
    expect(rush.step([cart(rush.checkout)], dt)).toEqual([[0, 4]]);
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
    expect(rush.step([cart(rush.checkout)], dt)).toEqual([[0, 1]]);
    expect(rush.step([cart(home)], dt)).toEqual([]);
    expect(rush.slots[0].load).toBe(0);
    rush.step([cart(home)], 4);
    expect(rush.slots[0].load).toBe(0);
    expect(rush.bags[0]).toMatchObject(home.alternate);
    rush.step([cart(home.alternate)], dt);
    expect(rush.slots[0].load).toBe(1);
    expect(rush.step([cart(rush.checkout)], dt)).toEqual([[0, 1]]);
    rush.step([cart(home)], 4);
    expect(rush.slots[0].load).toBe(1);
  });

  it("rotates only the four short trips on delivery and keeps the spot on a fall", () => {
    const rush = fresh();
    expect(layout.homes.filter(h => h.alternate)).toHaveLength(4);
    for (const home of layout.homes) {
      rush.step([cart(home)], 4);
      expect(rush.step([cart(rush.checkout)], dt)).toEqual([[0, 1]]);
      const next = home.alternate ?? home;
      rush.step([cart(next)], 4);
      expect(rush.slots[0].load).toBe(1);
      rush.step([], dt);
      rush.step([cart(next)], 4);
      expect(rush.slots[0].load).toBe(1);
      rush.step([], dt);
    }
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
    expect(rush.step([cart(rush.checkout)], dt)).toEqual([]);
  });

  it("batches simultaneous banks and gives the same scores at two step rates", () => {
    for (const hz of [30, 60]) {
      const rush = fresh();
      for (let f = 0; f < hz; f++) rush.step([cart(layout.homes[0]), cart(layout.homes[1])], 1 / hz);
      expect(rush.step([cart(rush.checkout), cart(layout.checkout)], 1 / hz)).toEqual([[0, 1], [1, 1]]);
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
    for (const { alternate } of layout.homes) {
      if (!alternate) continue;
      check(alternate);
      for (const home of layout.homes) {
        expect(Math.hypot(alternate.x - home.x, alternate.z - home.z)).toBeGreaterThan(4.5);
      }
    }
    for (const r of [0, 8, 16, 23, 40]) for (let i = 0; i < 36; i++) {
      for (let j = 0; j < 2; j++) check(layout.drop(r * Math.sin(i), r * Math.cos(i), j, 2));
    }
  });

  it("points an empty bot at stock or a closer carrier and sends a loaded bot to bank", () => {
    const rush = createCheckoutRush(approachLayout);
    const bot = cart({ x: 18, z: 0 });
    rush.step([bot], dt);
    expect(rush.target(0)).toBe(rush.bags[0]);
    const rival = cart(approachLayout.homes[0], 1);
    rush.step([bot, rival], dt);
    expect(rush.target(0)).toMatchObject({ x: rival.pos.x, z: rival.pos.z, targetSlot: 1 });
    expect(rush.target(1, "hard", "scavenger")).toBe(rush.bags[1]);
    expect(rush.target(1, "medium", "scavenger")).toBe(rush.checkout);
    expect(rush.target(1, "medium", "aggressor")).toBe(rush.checkout);
    rush.step([bot, cart(layout.homes[1], 1)], dt);
    expect(rush.target(1)).toBe(rush.checkout);
  });

  it("races an approaching rival for reachable stock and abandons a lost race", () => {
    const homes = [{ x: 17, z: 0 }, { x: 10, z: 9 }];
    const rush = createCheckoutRush({ ...layout, homes });
    const bot = cart({ x: 10, z: 0 });
    rush.step([bot, cart({ x: 0, z: 9 })], 0.1);
    expect(rush.target(0)).toBe(rush.bags[0]);
    rush.step([bot, cart({ x: 1, z: 9 })], 0.1);
    expect(rush.target(0, "easy")).toBe(rush.bags[0]);
    expect(rush.target(0, "medium")).toBe(rush.bags[1]);
    expect(rush.target(0, "hard")).toBe(rush.bags[1]);
    rush.step([bot, cart({ x: 6, z: 9 })], 0.5);
    expect(rush.target(0, "hard")).toBe(rush.bags[0]);
  });

  it("compares return trips on Hard and keeps a loaded racer on a short route", () => {
    const homes = [{ x: 18, z: 6 }, { x: 18, z: -8 }];
    const rush = createCheckoutRush({ ...layout, homes });
    const bot = { ...cart({ x: 18, z: 0 }), aiPersonality: {} };
    rush.step([bot], dt);
    expect(rush.target(0, "medium")).toBe(rush.bags[0]);
    expect(rush.target(0, "hard")).toBe(rush.bags[1]);
    const scores = { 0: 3, 1: 4, 2: 0, 3: 0 };
    const race = fresh();
    const hunter = { ...cart(layout.homes[0]), aiPersonality: {} };
    const rival = cart(layout.homes[1], 1);
    race.step([hunter, rival], dt, scores, "hard");
    expect(race.chaser).toBe(-1);
    expect(race.target(0, "hard")).toBe(race.checkout);
    race.step([hunter, rival], dt, scores, "medium");
    expect(race.chaser).toBe(0);
  });

  it("keeps easy bots on stock and lets hunters and hard bots cut off a carrier", () => {
    const rush = createCheckoutRush(approachLayout);
    const bot = cart({ x: 22, z: 0 });
    const rival = cart(approachLayout.homes[0], 1);
    rush.step([bot, rival], dt);
    expect(rush.target(0, "easy", "lurker")).toBe(rush.bags[1]);
    expect(rush.target(0, "medium", "aggressor")).toMatchObject({ x: rival.pos.x, z: rival.pos.z, targetSlot: 1 });
    for (const goal of [rush.target(0, "medium", "lurker"), rush.target(0, "hard", "chaotic")]) {
      expect(goal.targetSlot).toBe(1);
      expect(goal.x).toBeLessThan(rival.pos.x);
      expect(goal.z).toBeLessThan(rival.pos.z);
      expect(Math.hypot(goal.x - rival.pos.x, goal.z - rival.pos.z)).toBeCloseTo(3);
    }
  });

  it("values a loose bag above a slightly closer home, except for its former owner", () => {
    const rush = createCheckoutRush(approachLayout);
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
    expect(rush.target(0, "medium", "scavenger")).toMatchObject({ x: rival.pos.x, z: rival.pos.z, targetSlot: 1 });
    expect(rush.target(0, "easy", "scavenger").targetSlot).toBeUndefined();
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
    expect(rush.bankValue(1)).toBe(3);
  });

  it("allows attacks on quick deliveries while keeping Easy and full carts out of the chase", () => {
    const rush = fresh();
    expect(rush.canRamBoost(0, 1, "hard")).toBe(false);
    for (let i = 0; i < 3; i++) {
      rush.step([null, cart(layout.homes[i], 1)], dt);
      expect(rush.canRamBoost(0, 1, "easy")).toBe(i === 2);
      expect(rush.canRamBoost(0, 1, "medium")).toBe(true);
      expect(rush.canRamBoost(0, 1, "hard")).toBe(true);
    }
    rush.step([cart(layout.homes[3]), cart(layout.homes[2], 1)], dt);
    expect(rush.canRamBoost(0, 1, "medium")).toBe(false);
    expect(rush.canRamBoost(0, 1, "hard")).toBe(true);
    rush.step([cart(layout.homes[4]), cart(layout.homes[2], 1)], dt);
    expect(rush.canRamBoost(0, 1, "hard")).toBe(false);
  });

  it("assigns one interceptor, aims outside checkout and releases the bot when the leader banks", () => {
    const rush = createCheckoutRush(approachLayout);
    const scores = { 0: 9, 1: 4, 2: 7, 3: 0 };
    const bot = p => ({ ...cart(p), aiPersonality: { name: "lurker" } });
    const carts = [cart(approachLayout.homes[0]), bot({ x: 17, z: -6 }), bot({ x: 21, z: -6 })];
    rush.step(carts, dt, scores, "easy");
    expect(rush.chaser).toBe(-1);
    rush.step(carts, dt, scores);
    expect([rush.pursued, rush.chaser]).toEqual([0, 1]);
    const goal = rush.target(1);
    expect(goal.intercept).toBe(true);
    expect(goal.targetSlot).toBe(0);
    expect(goal.z).toBeLessThan(0);
    expect(Math.hypot(goal.x - rush.checkout.x, goal.z - rush.checkout.z)).toBeGreaterThan(4);
    expect(rush.target(2).intercept).toBeUndefined();
    Object.assign(carts[0].pos, rush.checkout);
    rush.step(carts, dt, scores);
    expect([rush.pursued, rush.chaser]).toEqual([-1, -1]);
    expect(rush.canRamBoost(1, 0, "medium")).toBe(false);
  });

  it("targets a leading bot too and never assigns the local player", () => {
    const rush = fresh();
    const scores = { 0: 7, 1: 8, 2: 3, 3: 0 };
    const rival = { ...cart(layout.homes[0]), aiPersonality: { name: "scavenger" } };
    const hunter = { ...cart(layout.homes[1]), aiPersonality: { name: "lurker" } };
    const carts = [cart({ x: 13, z: -6 }), rival, hunter];
    rush.step(carts, dt, scores);
    expect([rush.pursued, rush.chaser]).toEqual([1, 2]);
    expect(rush.canRamBoost(2, 1, "medium")).toBe(true);
    Object.assign(hunter.pos, layout.homes[2]);
    rush.step(carts, dt, scores);
    expect(rush.chaser).toBe(-1);
  });

  it("leads a moving carrier when the leader has no delivery and respects the ring boundary", () => {
    const rush = createCheckoutRush(approachLayout);
    const scores = { 0: 1, 1: 4, 2: 2, 3: 0 };
    const bot = { ...cart({ x: 17, z: -6 }), aiPersonality: { name: "lurker" } };
    rush.step([cart(approachLayout.homes[0]), bot], dt, scores);
    rush.step([cart({ x: 16, z: 0 }), bot], dt, scores);
    expect(rush.pursued).toBe(0);
    expect(rush.target(1).x).toBeGreaterThan(16);
    rush.step([cart({ x: 16, z: -11 }), bot], dt, scores);
    const goal = rush.target(1);
    expect(Math.hypot(goal.x - rush.checkout.x, goal.z - rush.checkout.z)).toBeGreaterThan(4);
    rush.spill(0, rush.slots[0].pos);
    rush.step([cart({ x: 16, z: -11 }), bot], dt, scores);
    expect(rush.chaser).toBe(-1);
    expect(rush.canRamBoost(1, 0, "medium")).toBe(false);
  });

  it("cuts inside on Hard as the carrier turns away from checkout", () => {
    const rush = createCheckoutRush(approachLayout);
    const bot = { ...cart({ x: 17, z: -6 }), aiPersonality: {} };
    const scores = { 0: 5, 1: 4, 2: 2, 3: 0 };
    rush.step([cart(approachLayout.homes[0]), bot], dt, scores, "hard");
    rush.step([cart({ x: 16, z: 0 }), bot], 0.1, scores, "hard");
    const goal = rush.target(1, "hard");
    expect(goal.intercept).toBe(true);
    expect(goal.x).toBeLessThan(16);
    expect(goal.z).toBeLessThan(-5);
    expect(Math.hypot(goal.x - 16, goal.z)).toBeCloseTo(6);
  });

  it("prefers the leader when two routes are equally close", () => {
    const rush = fresh();
    const bot = { ...cart({ x: 12, z: -3 }), aiPersonality: { name: "lurker" } };
    rush.step([cart(layout.homes[0]), cart(layout.homes[1]), bot], dt, { 0: 4, 1: 9, 2: 0, 3: 0 });
    expect([rush.pursued, rush.chaser]).toEqual([1, 2]);
  });
});

describe("Checkout Rush register approaches", () => {
  function approach(difficulty = "easy", carrier = 0) {
    const rush = fresh();
    const scores = [2, 1, 0, 3];
    const positions = [{ x: 11, z: -5 }, { x: 15, z: -5 }, { x: 11, z: -8.5 }, { x: 6.5, z: -5 }];
    [positions[0], positions[carrier]] = [positions[carrier], positions[0]];
    const carts = positions.map((p, i) => i ? { ...cart(p, i), aiPersonality: {} } : cart(p));
    for (const home of layout.homes.slice(0, BAG_LIMIT)) {
      rush.step(carts.map((_, i) => i === carrier ? cart(home, i) : null), dt, scores, difficulty);
    }
    const step = (seconds = dt) => rush.step(carts, seconds, scores, difficulty);
    step();
    const bots = [1, 2, 3].filter(i => i !== carrier);
    const targets = () => bots.filter(i => rush.target(i, difficulty)?.targetSlot === carrier);
    const boosts = () => bots.filter(i => rush.canRamBoost(i, carrier, difficulty));
    return { rush, carts, step, targets, boosts };
  }

  it("lets one nearby Easy bot contest a full load and releases cached pile-on goals", () => {
    const { rush, carts, step, targets, boosts } = approach();
    expect([rush.chaser, rush.pursued]).toEqual([-1, -1]);
    expect(targets()).toEqual([2]);
    expect(boosts()).toEqual([2]);
    expect(rush.bags).toContain(rush.target(1, "easy"));
    // A slightly closer rival must not take over while the first bot is still in reach.
    carts[1].pos.x = 14;
    for (const i of [1, 2, 3]) Object.assign(carts[i], {
      aiTarget: { targetSlot: 0 }, aiNextDecisionMs: 800, aiDriveIntent: i === 3 ? "escape" : "chase",
    });
    step();
    expect(boosts()).toEqual([2]);
    expect(targets()).toEqual([2]);
    expect(carts.slice(1).map(c => c.aiNextDecisionMs)).toEqual([0, 800, 800]);
    carts[2].respawnAtMs = 1000;
    step();
    expect(targets()).toEqual([1]);
    expect(boosts()).toEqual([1]);
  });

  it("gives an Easy bot carrying bags the same limit and excludes a closer human", () => {
    const { targets, boosts } = approach("easy", 2);
    expect(targets()).toEqual([1]);
    expect(boosts()).toEqual([1]);
  });

  it("caps longer-range Easy boosts even when no one is close enough to chase", () => {
    const { carts, step, targets, boosts } = approach();
    carts[1].pos.x = 18;
    carts[2].pos.z = -13;
    carts[3].pos.x = 20;
    step();
    expect(targets()).toEqual([]);
    expect(boosts()).toEqual([1]);
  });

  it("keeps Easy opportunities open outside the final five metres", () => {
    const { carts, step, targets, boosts } = approach();
    for (const c of carts) c.pos.x += 7;
    step();
    expect(targets()).toEqual([1, 2, 3]);
    expect(boosts()).toEqual([1, 2, 3]);
  });

  it("cancels an earlier charge without firing when another bot covers the approach", () => {
    const { carts, step, boosts } = approach();
    const attacker = carts[1];
    Object.assign(attacker, { aiDriveIntent: "attack", isChargingBoost: true, npcBoostChargeTargetSlotIndex: 0 });
    Object.assign(attacker.pos, { x: 11, z: 8 });
    carts[0].pos.z = -1;
    step();
    expect(boosts()).toContain(1);
    expect(resolveNpcChargeHold(attacker, carts)).toEqual({ boostHeld: true });
    carts[0].pos.z = -3;
    step();
    expect(boosts()).toEqual([3]);
    expect(resolveNpcChargeHold(attacker, carts)).toEqual({ boostHeld: false, boostCancel: true });
  });

  it("pauses Easy follow-ups after a spill, even if the carrier recovers both bags", () => {
    const { rush, carts, step, targets, boosts } = approach();
    expect(rush.spill(0, carts[0].pos)).toBe(2);
    expect(targets()).toEqual([]);
    step(0.1);
    expect(rush.slots[0].load).toBe(1);
    expect(targets()).toEqual([]);
    step(1);
    expect(rush.slots[0].load).toBe(3);
    expect(boosts()).toEqual([]);
    expect(targets()).toEqual([]);
    step(0.11);
    expect(targets()).toEqual([2]);
    expect(boosts()).toEqual([2]);
  });

  it("pays an Easy bot four points for two ordinary steals during respawn", () => {
    const { rush, carts, step } = approach();
    expect(rush.spill(0, carts[0].pos)).toBe(2);
    carts[0].respawnAtMs = 1000;
    const [drop] = rush.bags.filter(bag => bag.former === 0);
    Object.assign(carts[2].pos, { x: drop.x, z: drop.z });
    step(0.2);
    expect(rush.slots[2].load).toBe(2);
    expect(rush.bankValue(2)).toBe(4);
    Object.assign(carts[2].pos, rush.checkout);
    expect(step()).toEqual([[2, 4]]);
    expect(rush.slots[2].receipt.values).toEqual([2, 2]);
  });

  it.each(["medium", "hard"])("keeps %s pursuit, boosts and follow-ups intact", difficulty => {
    const { rush, carts, step, targets, boosts } = approach(difficulty);
    expect([rush.chaser, rush.pursued]).toEqual([2, 0]);
    expect(targets()).toEqual([1, 2, 3]);
    expect(boosts()).toEqual([1, 2, 3]);
    expect(rush.spill(0, carts[0].pos)).toBe(2);
    step();
    expect(targets()).toEqual([1, 2, 3]);
    expect(boosts()).toEqual([1, 2, 3]);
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

  it("updates a new chaser immediately and leaves emergency recovery alone", () => {
    start();
    const player = cart(layout.homes[0]);
    const bot = {
      ...cart({ x: 17, z: -6 }, 1), aiPersonality: { name: "lurker" },
      aiDriveIntent: "chase", aiNextDecisionMs: 750,
    };
    stepCheckoutRush([player, bot], dt);
    expect(bot.aiNextDecisionMs).toBe(0);
    bot.aiDriveIntent = "escape";
    bot.aiNextDecisionMs = 950;
    stepCheckoutRush([cart(layout.checkout), bot], dt);
    expect(getCheckoutRush().chaser).toBe(-1);
    expect(bot.aiNextDecisionMs).toBe(950);
  });

  it("uses the active Easy steal price when the host awards the delivery", () => {
    const previous = getActiveAiDifficulty();
    try {
      setActiveAiDifficulty("easy");
      start();
      stepCheckoutRush([cart(layout.homes[0])], dt);
      onCheckoutRam(0, { x: 21, z: 0 });
      stepCheckoutRush([null, cart(getCheckoutRush().bags[0], 1)], 0.3);
      expect(gameStore.getState().roundScores[1]).toBe(0);
      stepCheckoutRush([null, cart(layout.checkout, 1)], dt);
      expect(gameStore.getState().roundScores[1]).toBe(2);
    } finally {
      setActiveAiDifficulty(previous);
    }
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
    expect(gameStore.getState().roundScores[1]).toBe(3);
    setRoundPhase("podium");
    expect(getCheckoutRush()).toBeNull();
    expect(setBot).toHaveBeenLastCalledWith(null);
    setRoundPhase("running");
    expect(getCheckoutRush()).not.toBe(rush);
    expect(getCheckoutRush().bags.every(b => b.owner === -1 && !b.ready)).toBe(true);
  });

  it("changes the lead on delivery of a stolen leader bag and clears its bonus", () => {
    start();
    const scores = { 0: 9, 1: 6, 2: 5, 3: 0 };
    gameStore.getState().setRoundScores(scores);
    stepCheckoutRush([cart(layout.homes[0])], dt);
    onCheckoutRam(0, { x: 21, z: 0 });
    const rush = getCheckoutRush();
    stepCheckoutRush([null, cart(rush.bags[0], 1)], 0.3);
    expect(rush.slots[1].message).toBe("LEADER STEAL");
    expect(gameStore.getState().roundScores).toEqual(scores);
    stepCheckoutRush([null, cart(layout.checkout, 1)], dt);
    expect(gameStore.getState().roundScores).toEqual({ ...scores, 1: 10 });
    expect(rush.bags[0]).toMatchObject({ owner: -1, stolen: false, leaderDrop: false });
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

  it("ignores ?rushTrial= during a Campaign Cup match while honoring it in Solo", () => {
    window.history.replaceState({}, "", "/?rules=checkoutRush&rushTrial=pineapple");
    unsubscribe = initCheckoutRush({
      isHost: () => true, getSession: () => "solo", getLevel: () => "classicRecord",
      setBotTarget: vi.fn(), clearVisuals: vi.fn(),
    });
    setRoundPhase("running");
    expect(getCheckoutRush()?.bags.some(b => b.pineapple)).toBe(true);

    setRoundPhase("lobby");
    localStorage.clear();
    getCupScreenModel();
    const slots = [
      { kind: "human" }, { kind: "npc", name: "Karen" },
      { kind: "npc", name: "Kevin" }, { kind: "npc", name: "Wayne" },
    ];
    try {
      for (let i = 0; i < 2; i += 1) {
        const prior = launchCupMatch(i);
        recordCupPodium({
          attemptId: prior.id, mode: "solo", slots, levelId: prior.levelId,
          playerSlot: 0, scores: [8, 3, 2, 1], winner: 0,
        });
        leaveCupMatch();
      }
      const cupRush = launchCupMatch(2);
      expect(cupRush?.rules).toBe("checkoutRush");
      setRoundPhase("running");
      expect(getCheckoutRush()).not.toBeNull();
      expect(getCheckoutRush()?.bags.some(b => b.pineapple)).toBe(false);
    } finally {
      leaveCupMatch();
      localStorage.clear();
    }
  });
});

it("protects only the practice player's first trip from rams", () => {
  const rush = createCheckoutRush(layout, "practice");
  rush.step([cart(layout.homes[0]), cart(layout.homes[2], 1)], dt);
  expect(rush.spill(0, layout.homes[0])).toBe(0);
  expect(rush.spill(1, layout.homes[2])).toBe(1);
  expect(rush.step([cart(rush.checkout)], dt)).toEqual([[0, 1]]);
  rush.step([cart(layout.homes[1])], dt);
  expect(rush.spill(0, layout.homes[1])).toBe(1);
});

it("keeps one five-point pineapple through a leader steal and delays its return", () => {
  const rush = createCheckoutRush(layout, "pineapple");
  const fruit = rush.bags.find(b => b.pineapple);
  rush.step([null, cart(fruit, 1)], dt);
  expect(rush.bankValue(1)).toBe(5);
  rush.spill(1, fruit, [0, 1, 0, 0]);
  rush.step([cart(fruit)], .3);
  expect(rush.slots[0].steal.value).toBe(5);
  expect(rush.step([cart(rush.checkout)], dt)).toEqual([[0, 5]]);
  expect(fruit.ready - rush.time).toBeCloseTo(18);
  expect(fresh().bags.some(b => b.pineapple)).toBe(false);
});

it.each(["melon", "eggs", "clearance", "mystery"])("banks %s at its displayed value", kind => {
  const round = createCheckoutRush(layout, kind);
  const bag = round.special;
  round.step([cart(bag)], dt);
  const value = round.bankValue(0);
  expect(value).toBeGreaterThanOrEqual(1);
  expect(value).toBeLessThanOrEqual(6);
  if (kind === "melon" || kind === "clearance") expect(value).toBe(4);
  if (kind === "eggs") expect(value).toBe(5);
  expect(round.step([cart(layout.checkout)], dt)).toEqual([[0, value]]);
  expect(round.slots[0].receipt.values).toEqual([value]);
});
it("breaks eggs first and keeps the remaining bag", () => {
  const round = createCheckoutRush(layout, "eggs");
  round.step([cart(round.bags[0])], dt);
  round.step([cart(round.special)], dt);
  expect(round.spill(0, layout.homes[0])).toBe(1);
  expect(round.bankValue(0)).toBe(1);
  expect(round.special.former).toBe(-1);
});
it("ends clearance after six seconds", () => {
  const round = createCheckoutRush(layout, "clearance");
  round.step([cart(round.special)], dt);
  round.step([cart(round.special)], 6.1);
  expect(round.bankValue(0)).toBe(2);
});

it("charges one toll per entry and no toll in standard play", () => {
  for (const trial of ["gates", null]) {
    const round = createCheckoutRush(layout, trial);
    round.step([cart(layout.homes[0])], dt);
    round.step([cart(layout.homes[1])], dt);
    const gate = { x: 16, z: -5 };
    for (let i = 0; i < 15; i++) round.step([cart(gate)], dt);
    expect(round.slots[0].load).toBe(trial ? 1 : 2);
  }
});
it("keeps the outside lane stock away from the scanner and pit", () => {
  const {homes, checkout} = cartRaveCheckout("outer");
  for (const home of homes) {
    expect(Math.hypot(home.x, home.z)).toBeGreaterThan(15);
    expect(Math.hypot(home.x - checkout.x, home.z - checkout.z)).toBeGreaterThan(7);
  }
});
