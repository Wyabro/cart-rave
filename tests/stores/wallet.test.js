// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_KEYS as K } from "../../src/utils/storage.js";

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  localStorage.clear();
  localStorage.setItem("cartRaveDevUnlocks", "off");
});

const load = async () => {
  vi.resetModules();
  const u = await import("../../src/stores/unlockStore.js");
  return { u, w: await import("../../src/stores/wallet.js") };
};
const saved = () => [K.walletA, K.walletB].map(key => JSON.parse(localStorage.getItem(key)))
  .filter(Boolean).sort((a, b) => b.revision - a.revision)[0].data;

describe("Store Credit wallet", () => {
  it("pays for finishing, winning, KOs and spills, and caps the fight share", async () => {
    const { w } = await load();
    expect(w.payRound({ won: false, kos: 0, spills: 0 })).toBe(40);
    expect(w.payRound({ won: true, kos: 3, spills: 2 })).toBe(120);
    expect(w.payRound({ won: false, kos: 30, spills: 30 })).toBe(120);
    expect(w.getBalance()).toBe(280);
  });

  it("buys once, never overdraws and keeps the item after a reload", async () => {
    let { u, w } = await load();
    w.payRound({ won: true, kos: 8, spills: 0 });
    expect(w.buy("shades:roseMirror")).toBe(false);
    w.payRound({ won: true, kos: 8, spills: 0 });
    expect(u.isSunglassesUnlocked("roseMirror")).toBe(false);
    expect(w.buy("shades:roseMirror")).toBe(true);
    expect(w.buy("shades:roseMirror")).toBe(false);
    expect(w.buy("pattern:bolt")).toBe(false);
    expect(w.buy("nonsense")).toBe(false);
    ({ u, w } = await load());
    expect(w.getBalance()).toBe(120);
    expect(u.isSunglassesUnlocked("roseMirror")).toBe(true);
    expect(u.getSunglassesUnlockStatus("roseMirror")).toMatchObject({ unlocked: true, price: 200 });
  });

  it("takes nothing when the purchase cannot be saved", async () => {
    const { w } = await load();
    w.payRound({ won: true, kos: 8, spills: 0 });
    w.payRound({ won: true, kos: 8, spills: 0 });
    const real = localStorage;
    vi.stubGlobal("localStorage", { getItem: key => real.getItem(key), setItem() { throw new Error("full"); } });
    expect(w.buy("paint:custom")).toBe(false);
    expect(w.getBalance()).toBe(320);
    expect(w.hasBought("paint:custom")).toBe(false);
  });

  it("stops two windows from spending the same points", async () => {
    const { w: one } = await load();
    one.payRound({ won: true, kos: 8, spills: 0 });
    one.payRound({ won: false, kos: 0, spills: 0 });
    const { w: two } = await load();
    expect(one.buy("pattern:dots")).toBe(true);
    expect(two.buy("paint:custom")).toBe(false);
    expect(two.getBalance()).toBe(0);
  });

  it("falls back to the previous copy when the newest one is damaged", async () => {
    const { w } = await load();
    w.payRound({ won: false, kos: 0, spills: 0 });
    w.payRound({ won: false, kos: 0, spills: 0 });
    const newest = [K.walletA, K.walletB].sort((a, b) =>
      JSON.parse(localStorage.getItem(b)).revision - JSON.parse(localStorage.getItem(a)).revision)[0];
    localStorage.setItem(newest, "{broken");
    expect((await load()).w.getBalance()).toBe(40);
  });

  it("pays each challenge and boss once", async () => {
    let { w } = await load();
    expect(w.payChallenge("spill_8:1", 100)).toBe(true);
    expect(w.payChallenge("spill_8:1", 100)).toBe(false);
    expect(w.payChallenge("spill_8:2", 100)).toBe(true);
    expect(w.payBosses({ gary: true, karen: true })).toBe(300);
    ({ w } = await load());
    expect(w.payBosses({ gary: true, earl: true })).toBe(300);
    expect(w.payBosses({ gary: true, earl: true })).toBe(0);
    expect(w.getBalance()).toBe(800);
  });

  it("clamps negative, float, NaN, Infinity, and undefined round stats without losing finish credit", async () => {
    const { w } = await load();
    expect(w.payRound({ won: false, kos: -5, spills: -10 })).toBe(40);
    expect(w.payRound({ won: false, kos: NaN, spills: undefined })).toBe(40);
    expect(w.payRound({ won: false, kos: Infinity, spills: -Infinity })).toBe(40);
    expect(w.payRound({ won: true, kos: 2.9, spills: 1.8 })).toBe(105);
    expect(w.payRound()).toBe(40);
    expect(w.getBalance()).toBe(265);
  });

  it("rejects malformed challenge receipts and invalid point amounts", async () => {
    const { w } = await load();
    expect(w.payChallenge("", 100)).toBe(false);
    expect(w.payChallenge(/** @type {any} */ (null), 100)).toBe(false);
    expect(w.payChallenge(/** @type {any} */ (42), 100)).toBe(false);
    expect(w.payChallenge("c:1", 0)).toBe(false);
    expect(w.payChallenge("c:1", -50)).toBe(false);
    expect(w.payChallenge("c:1", 12.5)).toBe(false);
    expect(w.payChallenge("c:1", NaN)).toBe(false);
    expect(w.payChallenge("c:1", Infinity)).toBe(false);
    expect(w.payChallenge("c:1", /** @type {any} */ ("100"))).toBe(false);
    expect(w.getBalance()).toBe(0);
    // Valid call with the same receipt still succeeds because the rejected calls never recorded it.
    expect(w.payChallenge("c:1", 100)).toBe(true);
    expect(w.getBalance()).toBe(100);
  });

  it("validates openWallet inputs before mutating in-memory state", async () => {
    for (const badPoints of [NaN, -100, 12.5, Infinity, undefined, /** @type {any} */ ("200")]) {
      vi.resetModules();
      localStorage.clear();
      const w = await import("../../src/stores/wallet.js");
      expect(w.openWallet(/** @type {any} */ (badPoints), /** @type {any} */ ("yes"))).toBe(0);
      expect(w.getBalance()).toBe(0);
      expect(w.getEarned()).toBe(0);
      expect(w.keepsOldCubes()).toBe(true);
      expect(w.payRound({ won: false, kos: 0, spills: 0 })).toBe(40);
      expect(w.getBalance()).toBe(40);
    }
  });
});

describe("profiles from before the shop", () => {
  it("keeps owned items and pays for partial progress exactly once", async () => {
    localStorage.setItem(K.unlocks, JSON.stringify({
      events: { ko_void: 15 }, baskets: { groceries: true, "desert-loot": true },
      patterns: { honeycomb: true }, sunglasses: {},
    }));
    let { u, w } = await load();
    // Diamond 15/30 of 500, Gold 15/20 of 1,000 and Purple 15/35 of 200.
    const worth = Math.round(250 + 750 + 200 * 15 / 35);
    expect(u.convertedPoints).toBe(worth);
    expect(w.getBalance()).toBe(worth);
    expect(u.isPatternUnlocked("honeycomb")).toBe(true);
    expect(u.getBasketUnlockStatus("desert-loot").unlocked).toBe(true);
    expect(u.isPatternUnlocked("diamond")).toBe(false);
    ({ u, w } = await load());
    expect(u.convertedPoints).toBe(0);
    expect(w.getBalance()).toBe(worth);
  });

  it("keeps the 50 KO Cubes goal for them, and asks new players for 150", async () => {
    localStorage.setItem(K.unlocks, JSON.stringify({ events: { ko_void: 49 }, baskets: { groceries: true } }));
    let { u } = await load();
    expect(u.getPatternUnlockStatus("cubes")).toMatchObject({ goal: 50, progress: 49, hint: "50 KOs" });
    u.UnlockTracker.recordEvent("ko_void");
    expect(u.isPatternUnlocked("cubes")).toBe(true);
    localStorage.clear();
    localStorage.setItem("cartRaveDevUnlocks", "off");
    ({ u } = await load());
    expect(u.convertedPoints).toBe(0);
    u.UnlockTracker.recordEvent("ko_void", 149);
    expect(u.isPatternUnlocked("cubes")).toBe(false);
    u.UnlockTracker.recordEvent("ko_void");
    expect(u.isPatternUnlocked("cubes")).toBe(true);
  });

  it("counts partial bot KOs toward Diamond for a legacy profile", async () => {
    localStorage.setItem(K.unlocks, JSON.stringify({ events: { ko_npc: 14 }, patterns: {} }));
    const { u } = await load();
    expect(u.convertedPoints).toBe(Math.round(500 * 14 / 15));
  });

  it("never grants a shop item from play, and survives an older game dropping fields", async () => {
    const { u, w } = await load();
    for (const event of ["round_win", "round_complete", "spill", "ko_void", "combo_t2", "combo_t3", "round_scored", "ko_aggressor"]) {
      u.UnlockTracker.recordEvent(event, 500);
    }
    const { SHOP } = await import("../../src/unlockConfig.js");
    expect(Object.keys(SHOP)).toHaveLength(27);
    expect(Object.values(SHOP).reduce((sum, item) => sum + item.price, 0)).toBe(14500);
    expect(u.isPatternUnlocked("waves")).toBe(false);
    expect(u.getCustomColorUnlockStatus().unlocked).toBe(false);
    expect(u.isPatternUnlocked("bolt")).toBe(true);
    w.payRound({ won: false, kos: 0, spills: 0 });
    localStorage.setItem(K.unlocks, "{}");
    expect(saved().earned).toBe(40);
  });
});
