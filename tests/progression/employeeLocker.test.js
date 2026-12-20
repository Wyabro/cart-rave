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

it("grants each basket once, counts three separate reels and never adds Claw Machine rounds", async () => {
  const u = await import("../../src/stores/unlockStore.js");
  const add = u.UnlockTracker.recordEvent;
  const log = [];
  u.onUnlockGranted(msg => log.push(msg));
  add("round_win", 2);
  add("spill", 4);
  expect(u.getBasketUnlockStatus("splash-pack").unlocked).toBe(false);
  expect(u.getBasketUnlockStatus("triple-scoop").unlocked).toBe(false);
  add("round_win");
  add("spill");
  expect(u.getBasketUnlockStatus("splash-pack").unlocked).toBe(true);
  expect(u.getBasketUnlockStatus("triple-scoop").unlocked).toBe(true);
  add("round_win", 9);
  add("ko_void", 15);
  add("spill");
  add("unique_victims", 2);
  add("unique_victims", 2);
  expect(u.getBasketUnlockStatus("jackpot")).toMatchObject({ unlocked: false, counts: [7, 7, 6] });
  expect(u.getBasketUnlockStatus("claw-machine").unlocked).toBe(false);
  add("spill", 4);
  add("unique_victims", 3);
  add("combo_t2", 3);
  add("round_complete", 20);
  add("round_complete");
  expect(Object.keys(u.unlockStore.getState().baskets)).toHaveLength(10);
  add("round_scored", 3);
  add("spill", 6);
  expect(Object.keys(u.unlockStore.getState().baskets)).toHaveLength(12);
  expect(log.filter(x => x.includes("basket unlocked"))).toHaveLength(11);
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

it("uses both routes, preserves partial Diamond progress and keeps new profiles on 30", async () => {
  const u = await import("../../src/stores/unlockStore.js");
  const add = u.UnlockTracker.recordEvent;
  const pattern = u.isPatternUnlocked, glasses = u.isSunglassesUnlocked;
  for (const [event, count, id, owns] of [
    ["round_win",4,"redMirror",glasses],["round_win",12,"bolt",pattern],
    ["sd_win",3,"bolt",pattern],["ko_void",35,"purpleMirror",glasses],
    ["ko_aggressor",5,"purpleMirror",glasses],["ko_void",30,"diamond",pattern],
    ["ko_void",6,"honeycomb",pattern],["round_scored",5,"pearlMirror",glasses],
  ]) {
    u.unlockStore.setState(u.normalizeState(null));
    add(event, count - 1);
    expect(owns(id)).toBe(false);
    add(event);
    expect(owns(id)).toBe(true);
  }
  u.unlockStore.setState(u.normalizeState(null));
  add("sd_win");
  expect(glasses("redMirror")).toBe(true);
  add("ko_npc",15);
  expect(pattern("diamond")).toBe(false);
  u.unlockStore.setState(u.normalizeState({ events: { ko_npc: 14 }, patterns: { cubes: true } }));
  add("ko_npc");
  expect(pattern("diamond")).toBe(true);
  expect(pattern("cubes")).toBe(true);
});

it("protects locked items and preserves My Cart through a fixed employee and reload", async () => {
  const c = await import("../../src/carts/customization.js");
  const u = await import("../../src/stores/unlockStore.js");
  const draft = c.normalizeCustomization({ colorMode: "custom", customHue: 43, uniform: "tie+catEye" });
  localStorage.setItem(K.outfits, "old data");
  expect(c.savePlayerCustomization({ basketId:"jackpot" }).basketId).toBe("groceries");
  expect(c.savePlayerCustomization(draft).uniform).toBe("");
  localStorage.setItem(K.staff, JSON.stringify({ complaint:true, clean:true, gary:true }));
  u.UnlockTracker.recordEvent("round_complete", 2);
  expect(c.ownsLook(draft)).toBe(false);
  u.UnlockTracker.recordEvent("round_complete");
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
