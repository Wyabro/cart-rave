// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";
import { STORAGE_KEYS as K } from "../../src/utils/storage.js";
import { normalizeUniform } from "../../shared/uniform.js";
import { staffCard, togglePart, syncStaffCard } from "../../src/progression/staff.js";

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  localStorage.setItem("cartRaveDevUnlocks", "off");
});

it("offers Chapter 1 in the packaged app while keeping public games unchanged", async () => {
  const { canPlayCheckout } = await import("../../src/modes/ruleset.js");
  try {
    for (const [url, allowed] of [["app://cart-clash/index.html", true], ["https://cart-clash/", false],
      ["app://other/index.html", false], ["https://example.com/", false], ["http://127.0.0.1:5511", true]]) {
      vi.stubGlobal("window", { location:new URL(url) });
      expect(canPlayCheckout("classicRecord")).toBe(allowed);
      expect(canPlayCheckout("rooftop")).toBe(false);
    }
  } finally { vi.unstubAllGlobals(); }
});

it("preserves a pre-locker selection and every basket, but never grants them on a fresh reload", async () => {
  for (const existing of [false, true]) {
    localStorage.removeItem(K.unlocks);
    localStorage.removeItem(K.customization);
    if (existing) localStorage.setItem(K.customization, JSON.stringify({ basketId: "jackpot" }));
    for (let i = 0; i < 2; ++i) {
      vi.resetModules();
      const c = await import("../../src/carts/customization.js");
      expect(c.loadPlayerCustomization().basketId).toBe(existing ? "jackpot" : "groceries");
      const u = await import("../../src/stores/unlockStore.js");
      expect(Object.keys(u.unlockStore.getState().baskets)).toHaveLength(existing ? 8 : 1);
    }
  }
});

it("grants the two basket feats once, counts three separate reels and never adds Claw Machine rounds", async () => {
  const u = await import("../../src/stores/unlockStore.js");
  const add = u.UnlockTracker.recordEvent;
  const log = [];
  u.onUnlockGranted(msg => log.push(msg));
  add("round_win", 12);
  add("ko_void", 15);
  add("spill", 6);
  add("unique_victims", 2);
  add("unique_victims", 2);
  expect(u.getBasketUnlockStatus("jackpot")).toMatchObject({ unlocked: false, counts: [7, 7, 6] });
  expect(u.getBasketUnlockStatus("claw-machine").unlocked).toBe(false);
  add("spill");
  add("unique_victims", 3);
  add("spill", 50);
  expect(Object.keys(u.unlockStore.getState().baskets)).toHaveLength(3);
  expect(log.filter(x => x.includes("basket unlocked"))).toHaveLength(2);
});

it("resets victims at countdown and ignores self, repeats and other attackers", async () => {
  const stats = await import("../../src/scoring/matchStats.js");
  for (const [a,v] of [[0,0],[0,1],[2,3],[0,1],[0,2]]) {
    stats.recordKoForMatchStats({isKill:true,attackerSlotIndex:a,victimSlotIndex:v}, 0);
  }
  expect(stats.getLocalVictimCount()).toBe(2);
  stats.recordKoForMatchStats({isKill:true,attackerSlotIndex:0,victimSlotIndex:3}, 0);
  expect(stats.getLocalVictimCount()).toBe(3);
  stats.resetMatchStats();
  expect(stats.getLocalVictimCount()).toBe(0);
});

it("earns Storm through either route and Green through its own", async () => {
  const u = await import("../../src/stores/unlockStore.js");
  const add = u.UnlockTracker.recordEvent;
  for (const [event, count, id, owns] of [
    ["round_win",12,"bolt",u.isPatternUnlocked], ["sd_win",3,"bolt",u.isPatternUnlocked],
    ["untouchable",1,"greenMirror",u.isSunglassesUnlocked],
  ]) {
    u.unlockStore.setState(u.normalizeState(null));
    if (count > 1) add(event, count - 1);
    expect(owns(id)).toBe(false);
    add(event);
    expect(owns(id)).toBe(true);
  }
});

it("protects locked items and preserves My Cart through a fixed employee and reload", async () => {
  const c = await import("../../src/carts/customization.js");
  const u = await import("../../src/stores/unlockStore.js");
  const draft = c.normalizeCustomization({ colorMode: "custom", customHue: 43, uniform: "tie+catEye" });
  localStorage.setItem(K.outfits, "old data");
  expect(c.savePlayerCustomization({ basketId:"jackpot" }).basketId).toBe("groceries");
  expect(c.savePlayerCustomization(draft).uniform).toBe("");
  localStorage.setItem(K.staff, JSON.stringify({ complaint:true, clean:true, gary:true }));
  const w = await import("../../src/stores/wallet.js");
  w.payChallenge("test", 200);
  expect(c.ownsLook(draft)).toBe(false);
  expect(w.buy("paint:custom")).toBe(true);
  expect(c.ownsLook(draft)).toBe(true);
  c.savePlayerCustomization(draft);
  c.savePlayerCustomization({ uniform:"gary", basketId:"jackpot", color:"blue" });
  c.invalidateCustomizationCache();
  expect(c.loadPlayerCustomization()).toMatchObject({ uniform:"gary", basketId:"groceries", color:"green" });
  expect(c.loadMyCart()).toEqual(draft);
  expect(c.savePlayerCustomization(c.loadMyCart())).toEqual(draft);
  expect(localStorage.getItem(K.outfits)).toBe("old data");
  expect(togglePart("catEye+tie","sports")).toBe("sports+tie");
  for (const invalid of ["derg","gary+tie","catEye+sports","__proto__","tie+tie",{}]) expect(normalizeUniform(invalid)).toBe("");
});

it("rewards the real retry finish, keeps the better result and requires Karen in the same match", async () => {
  const c = await import("../../src/progression/shiftCups.js");
  c.getCupScreenModel();
  const slots = ["Me","Karen","Kevin","Wayne"].map((name,i) => ({ kind:i?"npc":"human",name }));
  function play(index, scores, hit=false) {
    const live = c.launchCupMatch(index);
    const input = {attemptId:live.id,mode:"solo",playerSlot:0,slots,levelId:live.levelId,scores,winner:scores.indexOf(Math.max(...scores))};
    if (hit) c.recordCupKO({ ...input, attackerSlot:0,victimSlot:1,eventId:1 });
    c.recordCupPodium(input);
    c.recordCupPodium(input);
    c.leaveCupMatch();
    return live;
  }
  play(0,[4,3,2,1]);
  expect(staffCard()).toMatchObject({karen:true,kevin:true,wayne:true,home:true,complaint:false,identity:false,transfer:false});
  play(0,[2,4,3,1], true);
  expect(staffCard().complaint).toBe(false);
  const retry = play(0,[3,1,2,4],true);
  expect(retry.rewards).toEqual(["complaint","identity"]);
  expect(c.getCupScreenModel().matches[0].place).toBe(1);
  expect(play(0,[3,1,2,4],true).rewards).toBeUndefined();
  play(1,[2,4,3,1]);
  play(2,[2,4,3,1]);
  expect(staffCard().transfer).toBe(true);
  localStorage.removeItem(K.staff);
  vi.resetModules();
  const restored = await import("../../src/progression/shiftCups.js");
  restored.getCupScreenModel();
  expect(staffCard()).toMatchObject({transfer:true,identity:true,complaint:true});
});

it("restores old evidence without inventing Karen's stamp, and grants Gary without his parts", () => {
  const old = {run:{results:[]}, memories:{aheadOf:{karen:1,kevin:2,wayne:0},complaints:5},gary:{wins:1}};
  syncStaffCard(old,[]);
  expect(staffCard()).toMatchObject({karen:true,identity:true,complaint:false,gary:true,clean:false,banana:false});
  old.gary.bananaKO=true;
  expect(syncStaffCard(old,[])).toEqual(["banana"]);
  expect(syncStaffCard(old,[])).toEqual([]);
});

it("matches all 12 shades with free, independent wheel and grip finishes", async () => {
  const { SUNGLASSES_STYLES } = await import("../../src/carts/cartThemeConfig.js");
  const { FINISHES } = await import("../../shared/uniform.js");
  expect(SUNGLASSES_STYLES.map(s => s.finishKey)).toEqual(Object.keys(FINISHES));
  for (const { finishKey, color } of SUNGLASSES_STYLES) {
    expect(FINISHES[finishKey]).toBe(color);
    const both = "handle" + finishKey + "+wheel" + finishKey;
    expect(normalizeUniform(both)).toBe(both);
  }
});

it("saves free wheel and grip finishes independently of earned parts", async () => {
  const c = await import("../../src/carts/customization.js");
  const wheel = togglePart("", "wheelruby");
  const both = togglePart(wheel, "handleaqua");
  expect(c.savePlayerCustomization({ uniform: both }).uniform).toBe("handleaqua+wheelruby");
  expect(togglePart(both, "wheelbrass")).toBe("handleaqua+wheelbrass");
  expect(togglePart(both, "wheelruby")).toBe("handleaqua");
  expect(normalizeUniform("wheelruby+wheelbrass")).toBe("");
  expect(normalizeUniform("wheelruby+handleunknown")).toBe("");
});

it("restores original finishes when an outfit is removed", async () => {
  const T = await import("three");
  const { createCupActor } = await import("../../src/carts/cupCast.js");
  const root = new T.Group();
  const grip = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({color:0x123456}));
  grip.name = "tripo_part_10";
  grip.userData.raveGltfPartRole = "handle";
  root.add(grip);
  const rig = createCupActor("player", {uniform:"handleaqua", isRave:true, tag:false});
  root.add(rig.group);
  expect(grip.material.color.getHex()).toBe(0x22edcf);
  rig.dispose();
  expect(grip.material.color.getHex()).toBe(0x123456);
  grip.geometry.dispose();
  grip.material.dispose();
});

it("shelves each tab from free to cheapest to rarest, with the feats last", async () => {
  const { readFileSync } = await import("node:fs");
  const html = new DOMParser().parseFromString(readFileSync("index.html", "utf8").replace(/<link[^>]*>/g, ""), "text/html");
  const root = html.getElementById("cr-customize-screen");
  document.body.replaceChildren(root);
  const { createLocker } = await import("../../src/ui/employeeLocker.js");
  createLocker(root, { preview: () => null, render() {}, close() {} }).reset();
  const order = ["", "Common", "Rare", "Epic", "Legendary"];
  const price = { Common: "200", Rare: "500", Epic: "1,000" };
  for (const tab of ["sunglasses", "pattern", "basket"]) {
    root.querySelector(`[data-tab="${tab}"]`).click();
    const tiles = [...root.querySelectorAll(`[data-section="${tab}"] .cr-lk-item`)];
    const tiers = tiles.map(tile => order.indexOf(tile.dataset.rarity ?? ""));
    expect(tiles).toHaveLength(12);
    expect(tiers).toEqual([...tiers].sort());
    expect(new Set(tiers).size).toBe(5);
    for (const tile of tiles) expect(tile.querySelector(".lk-price")?.textContent).toBe(price[tile.dataset.rarity]);
  }
});

it("distinguishes insufficient Store Credit, duplicate purchase, and storage failures on buy", async () => {
  const { readFileSync } = await import("node:fs");
  const mountLocker = async () => {
    const html = new DOMParser().parseFromString(readFileSync("index.html", "utf8").replace(/<link[^>]*>/g, ""), "text/html");
    const root = html.getElementById("cr-customize-screen");
    document.body.replaceChildren(root);
    const wallet = await import("../../src/stores/wallet.js");
    const { createLocker } = await import("../../src/ui/employeeLocker.js");
    const locker = createLocker(root, { preview: () => null, render() {}, close() {} });
    return { root, wallet, locker };
  };

  // 1. Another window spends the balance between first click and confirm -> Not enough Store Credit.
  {
    const { root, wallet, locker } = await mountLocker();
    wallet.payChallenge("seed:1", 200);
    locker.reset();
    root.querySelector('[data-item="custom"]').click();
    const done = root.querySelector("#cr-customize-done");
    done.click(); // arm confirm for paint:custom (200)
    // Simulate a second window spending the 200 credit on pattern:dots.
    const latestKey = [K.walletA, K.walletB]
      .filter(k => localStorage.getItem(k))
      .sort((a, b) => JSON.parse(localStorage.getItem(b)).revision - JSON.parse(localStorage.getItem(a)).revision)[0];
    const record = JSON.parse(localStorage.getItem(latestKey));
    const otherKey = latestKey === K.walletA ? K.walletB : K.walletA;
    localStorage.setItem(otherKey, JSON.stringify({
      ...record,
      revision: record.revision + 1,
      data: { ...record.data, bought: { "pattern:dots": 200 } },
    }));
    done.click(); // confirm fails due to insufficient credit
    expect(root.querySelector("#lk-item").textContent).toBe("Could not buy");
    expect(root.querySelector("#lk-goal").textContent).toBe("Not enough Store Credit.");
  }

  // 2. Another window already bought the same item -> no false "Could not buy" error.
  {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem("cartRaveDevUnlocks", "off");
    const { root, wallet, locker } = await mountLocker();
    wallet.payChallenge("seed:2", 200);
    locker.reset();
    root.querySelector('[data-item="custom"]').click();
    const done = root.querySelector("#cr-customize-done");
    done.click(); // arm confirm
    const latestKey = [K.walletA, K.walletB]
      .filter(k => localStorage.getItem(k))
      .sort((a, b) => JSON.parse(localStorage.getItem(b)).revision - JSON.parse(localStorage.getItem(a)).revision)[0];
    const record = JSON.parse(localStorage.getItem(latestKey));
    const otherKey = latestKey === K.walletA ? K.walletB : K.walletA;
    localStorage.setItem(otherKey, JSON.stringify({
      ...record,
      revision: record.revision + 1,
      data: { ...record.data, bought: { "paint:custom": 200 } },
    }));
    done.click(); // buy returns false because already bought, hasBought is true
    expect(root.querySelector("#lk-item").textContent).not.toBe("Could not buy");
    expect(wallet.hasBought("paint:custom")).toBe(true);
  }

  // 3. Save-storage write throws while balance is sufficient -> Check your save storage.
  {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem("cartRaveDevUnlocks", "off");
    const { root, wallet, locker } = await mountLocker();
    wallet.payChallenge("seed:3", 200);
    locker.reset();
    root.querySelector('[data-item="custom"]').click();
    const done = root.querySelector("#cr-customize-done");
    done.click(); // arm confirm
    const real = localStorage;
    vi.stubGlobal("localStorage", {
      getItem: key => real.getItem(key),
      setItem() { throw new Error("quota"); },
      removeItem: key => real.removeItem(key),
      clear: () => real.clear(),
    });
    try {
      done.click();
      expect(root.querySelector("#lk-item").textContent).toBe("Could not buy");
      expect(root.querySelector("#lk-goal").textContent).toBe("Check your save storage.");
    } finally {
      vi.unstubAllGlobals();
    }
  }
});
