import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_KEYS } from "../../src/utils/storage.js";

const roster = [
  { kind: "human", name: "Karen" }, { kind: "npc", name: "Karen" },
  { kind: "npc", name: "Kevin" }, { kind: "npc", name: "Wayne" },
];
const podium = (live, overrides = {}) => ({
  attemptId: live.id, levelId: live.levelId, mode: "solo", slots: roster, playerSlot: 0,
  winner: 1, scores: [3, 5, 2, 1], ...overrides,
});

async function openTab() {
  vi.resetModules();
  const cup = await import("../../src/progression/shiftCups.js");
  cup.getCupScreenModel();
  return cup;
}

describe("Produce Problems session", () => {
  beforeEach(() => localStorage.clear());

  it("plays three modes over five matches, restores the full standings and leaves regular rules intact", async () => {
    localStorage.setItem(STORAGE_KEYS.aiDifficulty, "easy");
    localStorage.setItem(STORAGE_KEYS.level, "zanzibar");
    localStorage.setItem(STORAGE_KEYS.unlocks, "existing rewards");
    const cup = await openTab();
    const { getActiveRulesetId } = await import("../../src/modes/ruleset.js");
    expect(cup.launchCupMatch(1)).toBeNull();
    const schedule = [];
    for (let i = 0; i < 5; i++) {
      cup.changeCupDifficulty(i % 2 ? "medium" : "hard");
      const live = cup.launchCupMatch(i);
      cup.changeCupDifficulty("easy");
      expect(live.difficulty).toBe(i % 2 ? "medium" : "hard");
      expect(getActiveRulesetId("friends")).toBe("classic");
      expect(getActiveRulesetId("testdrive")).toBe("classic");
      schedule.push([live.levelId, getActiveRulesetId("solo", live.levelId)]);
      expect(cup.launchCupMatch(i)).toBeNull();
      cup.recordCupPodium(podium(live));
      cup.recordCupPodium(podium(live, { winner: 0 }));
      expect(cup.getCupScreenModel().qualified).toBe(i === 4);
      cup.leaveCupMatch();
      expect(getActiveRulesetId("solo")).toBe("classic");
      expect(cup.getCupMatch()).toBeNull();
    }
    expect(schedule).toEqual([
      ["backrooms", "classic"], ["backrooms", "blueLightSpecial"], ["classicRecord", "checkoutRush"],
      ["rooftop", "classic"], ["backrooms", "blueLightSpecial"],
    ]);
    const restored = (await openTab()).getCupScreenModel();
    expect(restored).toEqual(cup.getCupScreenModel());
    expect(restored.rows.map(row => [row.label, row.points])).toEqual([
      ["Karen", 50], ["You", 35], ["Kevin", 20], ["Wayne", 5],
    ]);
    expect(restored.difficulty).toBe("hard");
    expect(localStorage.getItem(STORAGE_KEYS.aiDifficulty)).toBe("easy");
    expect(localStorage.getItem(STORAGE_KEYS.level)).toBe("zanzibar");
    expect(localStorage.getItem(STORAGE_KEYS.unlocks)).toBe("existing rewards");
  });

  it("rejects wrong arenas, non-Cup modes, missing carts, spectators and stale results on a repeat arena", async () => {
    const cup = await openTab();
    const prior = cup.launchCupMatch(0);
    cup.recordCupPodium(podium(prior));
    cup.leaveCupMatch();
    const live = cup.launchCupMatch(1);
    for (const overrides of [
      { levelId: "rooftop" }, { mode: "friends" }, { mode: "testdrive" }, { mode: "quickplay" },
      { slots: roster.slice(0, 3) }, { playerSlot: -1 }, { attemptId: prior.id }, { attemptId: null },
    ]) cup.recordCupPodium(podium(live, overrides));
    expect(cup.getCupScreenModel().matches[1].place).toBeNull();
    cup.recordCupPodium(podium(live, {
      slots: [roster[2], roster[3], roster[0], roster[1]], playerSlot: 2,
      winner: 2, scores: [7, 4, 2, 6],
    }));
    cup.leaveCupMatch();
    expect(cup.getCupScreenModel().rows.map(r => [r.id, r.points])).toEqual([
      ["player", 17], ["karen", 14], ["kevin", 11], ["wayne", 2],
    ]);
  });

  it("keeps equal and worse finishes, remembers retries and replaces all four standings on improvement", async () => {
    const cup = await openTab();
    const finish = (winner, scores) => {
      const live = cup.launchCupMatch(0);
      cup.recordCupPodium(podium(live, { winner, scores }));
      cup.leaveCupMatch();
      return cup.getCupScreenModel();
    };
    const first = finish(1, [3, 4, 2, 1]);
    const equal = finish(2, [9, 0, 10, 1]);
    expect(equal.rows).toEqual(first.rows);
    expect(equal.reaction).not.toEqual(first.reaction);
    expect(finish(3, [0, 3, 2, 4]).rows).toEqual(first.rows);
    const best = finish(0, [4, 1, 2, 3]);
    expect(best.rows.map(r => r.id)).toEqual(["player", "wayne", "kevin", "karen"]);
    expect(best.matches.filter(m => !!m.place)).toHaveLength(1);
    expect((await openTab()).getCupScreenModel().rows).toEqual(best.rows);
  });

  it("requires a new live launch after a draw or a reload in the middle of a match", async () => {
    const cup = await openTab();
    const draw = cup.launchCupMatch(0);
    cup.recordCupPodium(podium(draw, { winner: "draw" }));
    cup.leaveCupMatch();
    expect(cup.getCupScreenModel().message).toContain("Draw");
    const aborted = cup.launchCupMatch(0);
    const next = await openTab();
    next.recordCupPodium(podium(aborted));
    expect(next.getCupMatch()).toBeNull();
    expect(next.getCupScreenModel().matches[0].place).toBeNull();
    expect(next.launchCupMatch(0).id).not.toBe(aborted.id);
  });

  it("an older tab cannot erase a more recent result or start with stale standings", async () => {
    const a = await openTab();
    const b = await openTab();
    const c = await openTab();
    a.recordCupPodium(podium(a.launchCupMatch(0)));
    a.leaveCupMatch();
    b.changeCupDifficulty("hard");
    expect(c.launchCupMatch(0)).toBeNull();
    for (const tab of [b, c, await openTab()]) {
      expect(tab.getCupScreenModel().matches[0].place).toBe(2);
      expect(tab.getCupScreenModel().difficulty).toBe("medium");
    }
  });

  it("keeps the live result when another tab changes the next difficulty", async () => {
    const playing = await openTab();
    const live = playing.launchCupMatch(0);
    const watching = await openTab();
    watching.changeCupDifficulty("hard");
    expect(playing.getCupMatch().difficulty).toBe("medium");
    playing.recordCupPodium(podium(live));
    playing.leaveCupMatch();
    for (const tab of [playing, watching, await openTab()]) {
      const model = tab.getCupScreenModel();
      expect(model.matches[0].place).toBe(2);
      expect(model.difficulty).toBe("hard");
    }
  });

  it("saves the pending podium on reopening when storage starts working again", async () => {
    const cup = await openTab();
    const live = cup.launchCupMatch(0);
    const writer = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("quota"); });
    try {
      cup.recordCupPodium(podium(live));
      cup.leaveCupMatch();
      expect(cup.getCupScreenModel().message).toContain("Couldn’t save");
    } finally {
      writer.mockRestore();
    }
    expect(cup.getCupScreenModel().message).toBe("");
    expect((await openTab()).getCupScreenModel().matches[0].place).toBe(2);
  });

  it("blocks launch when a newer client owns the save", async () => {
    localStorage.setItem(STORAGE_KEYS.cupSaveB, '{"version":5}');
    const cup = await openTab();
    expect(cup.getCupScreenModel().matches.every(m => !m.available)).toBe(true);
    expect(cup.launchCupMatch(0)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.cupSaveB)).toBe('{"version":5}');
  });
});
