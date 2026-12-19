// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { getNetSlots, initNetcode, registerGameCallbacks } from "../../src/netcode.js";
import { getActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { getNpcPersonality } from "../../src/npcNames.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { getCupScreenModel, changeCupDifficulty, launchCupMatch, leaveCupMatch } from "../../src/progression/shiftCups.js";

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
