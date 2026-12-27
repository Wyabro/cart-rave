// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from "vitest";
import { createMatchTips, updateMatchTips, tipText } from "../../src/ui/matchTips.js";
import { settingsStore } from "../../src/stores/settingsStore.js";

const cart = (slotIndex, x) => ({ slotIndex, body: { translation: () => ({ x, y: .6, z: 0 }) } });
let carts;
beforeEach(() => {
  carts = [cart(0, 0), cart(1, 5)];
  document.body.innerHTML = '<div id="hud"></div>';
  settingsStore.getState().setFightHints(true);
});
afterEach(() => updateMatchTips(null, { phase: "menu" }, carts, 0, null, 0, 0));

function play(tips, seconds, score = 0, rush = null) {
  const seen = [];
  for (let t = 0; t < seconds; t += .1) {
    const tip = tips.update(carts[0], carts, score, rush, .1, t * 1000);
    if (tip && seen.at(-1) !== tip) seen.push(tip);
  }
  return seen;
}

it("offers each fighting move once and in order", () => {
  const tips = createMatchTips(0);
  expect(play(tips, 7.5)).toEqual([]);
  expect(play(tips, 10)).toEqual(["boost"]);
  expect(play(tips, 40)).toEqual(["pit", "hop"]);
  expect(play(tips, 60)).toEqual([]);
});

it("says nothing about moves the player already uses", () => {
  const tips = createMatchTips(0);
  carts[0].ramBoostActiveUntilMs = Infinity;
  carts[0].driftMix = 1;
  carts[0].lastHopAtMs = 1e9;
  expect(play(tips, 60, 1)).toEqual([]);
  expect([...tips.known].sort()).toEqual(["boost", "drift", "hop", "pit"]);
});

it("follows a delivery with stealing, then banking the stolen bag", () => {
  const tips = createMatchTips(2);
  const slots = [{ load: 1, delivered: false, steal: null, receipt: null }, { load: 0 }];
  const rush = { slots };
  expect(play(tips, 9, 0, rush)).toEqual(["bank"]);
  Object.assign(slots[0], { load: 0, delivered: true, receipt: { time: 9 } });
  expect(play(tips, 12, 0, rush)).toEqual([]);
  slots[1].load = 2;
  expect(play(tips, 3, 0, rush)).toEqual(["steal"]);
  Object.assign(slots[0], { load: 1, steal: { time: 24 } });
  expect(play(tips, 14, 0, rush)).toEqual(["keep"]);
  slots[0].receipt = { time: 40 };
  expect(play(tips, 10, 0, rush)).toEqual([]);
});

it.each([2, 3])("teaches the round's %i-point steal price", stealPoints => {
  const rush = { slots: [{ delivered: true }, { load: 1 }], stealPoints };
  updateMatchTips({ id: "rush", matchIndex: 2 }, { phase: "running" }, carts, 0, rush, .1, 0);
  expect(document.querySelector(".match-tip").textContent).toContain(`Stolen bags are worth ${stealPoints}`);
});

it("only teaches a first try and obeys the HINTS setting", () => {
  const run = (cup, phase = "running") => {
    for (let i = 0; i < 100; i++) updateMatchTips(cup, { phase }, carts, 0, null, .1, i * 100);
    return document.querySelector(".match-tip")?.textContent;
  };
  expect(run({ id: "a", matchIndex: 0, retry: true })).toBeUndefined();
  expect(run({ id: "b", matchIndex: 1, retry: false })).toBeUndefined();
  expect(run({ id: "c", boss: "gary" })).toBeUndefined();
  expect(run({ id: "d", matchIndex: 0, retry: false })).toBe(tipText("boost"));
  expect(run({ id: "d", matchIndex: 0, retry: false }, "podium")).toBeUndefined();
  settingsStore.getState().setFightHints(false);
  expect(run({ id: "d", matchIndex: 0, retry: false })).toBe("");
});
