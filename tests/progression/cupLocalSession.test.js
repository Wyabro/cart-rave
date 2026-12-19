// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { getNetSlots, initNetcode, registerGameCallbacks } from "../../src/netcode.js";
import { getActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { getNpcPersonality } from "../../src/npcNames.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { getCupScreenModel, changeCupDifficulty, launchCupMatch, leaveCupMatch, recordCupPodium } from "../../src/progression/shiftCups.js";
import { savePlayerCustomization } from "../../src/carts/customization.js";

it("applies each Cup difficulty at local room entry, then restores Solo and Test Drive", async () => {
  let mode = "solo";
  const onStart = vi.fn();
  const defaults = ["", "Bot 1", "Bot 2", "Bot 3"];
  registerGameCallbacks({
    detectGameMode: () => mode, getInitialNpcNames: () => defaults,
    setLocalColorPicked: vi.fn(), markFirstHelloReceived: vi.fn(), getOnGameStartHandler: () => onStart,
  });
  settingsStore.getState().setAiDifficulty("medium");
  getCupScreenModel();
  for (const difficulty of ["easy", "hard"]) {
    changeCupDifficulty(difficulty);
    expect(launchCupMatch(0)).toBeTruthy();
    initNetcode();
    await Promise.resolve();
    expect(getActiveAiDifficulty()).toBe(difficulty);
    const names = getNetSlots().slice(1).map(s => s.name);
    expect(names).toEqual(["Karen", "Kevin", "Wayne"]);
    expect(names.map(n => getNpcPersonality(n).name)).toEqual(["aggressor", "chaotic", "lurker"]);
    leaveCupMatch();
  }
  initNetcode();
  await Promise.resolve();
  expect(getActiveAiDifficulty()).toBe("medium");
  expect(getNetSlots().slice(1).map(s => s.name)).toEqual(defaults.slice(1));
  mode = "testdrive";
  initNetcode();
  await Promise.resolve();
  expect(getNetSlots().slice(1).map(s => s.kind)).toEqual(["empty", "empty", "empty"]);
  expect(getActiveAiDifficulty()).toBe("medium");
  expect(onStart).toHaveBeenCalledTimes(4);
});

it("Kevin copies current equipment between matches but keeps an independent label", async () => {
  registerGameCallbacks({
    detectGameMode: () => "solo", getInitialNpcNames: () => ["", "A", "B", "C"],
    setLocalColorPicked: vi.fn(), markFirstHelloReceived: vi.fn(), getOnGameStartHandler: () => null,
  });
  getCupScreenModel();
  for (const [index, color] of ["pink", "blue", "green", "yellow", "neonOrange"].entries()) {
    savePlayerCustomization({ colorMode: "preset", color, basketId: "groceries" });
    const match = launchCupMatch(0);
    initNetcode();
    await Promise.resolve();
    const slots = getNetSlots();
    const [player, karen, kevin, wayne] = slots;
    expect(new Set(slots.map(s => s.color)).size).toBe(4);
    expect(karen.cupStyle).toBe("goldMirror");
    expect(wayne.cupPattern).toBe("stripes");
    expect(kevin.cupPaint).toBe(index >= 1 ? player.lookHex : null);
    expect(kevin.cupPattern).toBe(index >= 2 ? player.patternId : "checker");
    expect(kevin.cupStyle).toBe(index >= 3 ? player.sunglassesStyle : "blueMirror");
    expect(kevin.basketId).toBe(index >= 4 ? player.basketId : "rave-crew");
    recordCupPodium({ attemptId: match.id, mode: "solo", levelId: match.levelId, slots,
      playerSlot: 0, winner: 0, scores: [4, 3, 2, 1] });
    leaveCupMatch();
  }
  initNetcode();
  await Promise.resolve();
  expect(getNetSlots()[2]).not.toHaveProperty("cupPaint");
});
