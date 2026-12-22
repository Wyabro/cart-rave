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
const ko = (live, overrides = {}) => ({
  attemptId: live.id, playerSlot: 0, attackerSlot: 0, victimSlot: 1, slots: roster, eventId: 123.45, ...overrides,
});

async function openTab() {
  vi.resetModules();
  const cup = await import("../../src/progression/shiftCups.js");
  cup.getCupScreenModel();
  return cup;
}

const qualify = async () => {
  const cup = await openTab();
  for (let i = 0; i < 5; i++) {
    cup.recordCupPodium(podium(cup.launchCupMatch(i)));
    cup.leaveCupMatch();
  }
  return cup;
};

describe("Gary's encounter", () => {
  beforeEach(() => localStorage.clear());

  it("keeps a watched or skipped opening separate from scores and requires a top-two finish", async () => {
    const cup = await openTab();
    expect(cup.getCupScreenModel().showOpening).toBe(true);
    cup.finishCupOpening();
    cup.finishCupOpening();
    expect((await openTab()).getCupScreenModel().showOpening).toBe(false);
    expect(cup.launchGary()).toBeNull();
    for (let i = 0; i < 5; i++) {
      cup.recordCupPodium(podium(cup.launchCupMatch(i), { scores: [2, 5, 3, 0] }));
      cup.leaveCupMatch();
    }
    expect(cup.launchGary()).toBeNull();
    expect(cup.getCupScreenModel().gary.available).toBe(false);
  });

  it("keeps the phase after a quit, but requires one uninterrupted fight to earn the stamp", async () => {
    let cup = await qualify();
    const before = cup.getCupScreenModel();
    let attemptId = cup.launchGary().id;
    expect(cup.launchCupMatch(0)).toBeNull();
    cup.recordGaryCheckpoint({ attemptId, phase: 3 });
    cup.recordGaryResult({ attemptId, phase: 3, won: true });
    expect(cup.getCupScreenModel().gary).toMatchObject({ phase: 1, wins: 0 });
    cup.recordGaryCheckpoint({ attemptId, phase: 2 });
    cup.recordGaryCheckpoint({ attemptId, phase: 2 });
    expect(cup.getCupMatch().phase).toBe(1);
    cup = await openTab();
    expect(cup.getCupMatch()).toBeNull();
    expect(cup.getCupScreenModel().gary.phase).toBe(2);
    cup.changeCupDifficulty("easy");
    const resume = cup.launchGary();
    expect(resume).toMatchObject({ phase: 2, retry: true, difficulty: "easy" });
    cup.recordGaryResult({ attemptId, phase: 2, won: false });
    attemptId = resume.id;
    cup.recordGaryCheckpoint({ attemptId, phase: 3 });
    cup.recordGaryResult({ attemptId, phase: 3, won: true, bananaKO: true });
    cup.recordGaryResult({ attemptId, phase: 3, won: false });
    cup.leaveCupMatch();
    const after = (await openTab()).getCupScreenModel();
    expect(after.gary).toMatchObject({ wins: 1, losses: 0, cleanWin: false, bananaKO: true, phase: 1 });
    expect(after.matches).toEqual(before.matches);
    expect(after.rows).toEqual(before.rows);
    expect(after.reaction).toEqual(before.reaction);
  });

  it("counts losses once, supports restart for mastery and retains both stamps on a regular retry", async () => {
    const cup = await qualify();
    for (let loss = 1; loss <= 10; loss++) {
      const { id: attemptId, phase } = cup.launchGary();
      if (loss === 1) cup.recordGaryCheckpoint({ attemptId, phase: 2 });
      else expect(phase).toBe(2);
      const report = { attemptId, phase: 2, won: false };
      cup.recordGaryResult(report);
      cup.recordGaryResult(report);
      expect(cup.getCupMatch()).toMatchObject({ outcome: "loss", losses: loss });
      cup.leaveCupMatch();
    }
    for (let win = 1; win <= 2; win++) {
      const { id: attemptId, phase } = cup.launchGary(true);
      expect(phase).toBe(1);
      cup.recordGaryCheckpoint({ attemptId, phase: 2 });
      cup.recordGaryCheckpoint({ attemptId, phase: 3 });
      cup.recordGaryResult({ attemptId, phase: 3, won: true, bananaKO: win === 1 });
      expect(cup.getCupMatch().outcome).toBe("victory");
      expect(cup.getCupMatch().stamps).toEqual(win === 1 ? ["clean", "banana"] : []);
      cup.leaveCupMatch();
    }
    const match = cup.launchCupMatch(1);
    expect(match.matchIndex).toBe(1);
    cup.recordCupPodium(podium(match));
    cup.leaveCupMatch();
    expect((await openTab()).getCupScreenModel().gary).toMatchObject({
      wins: 2, losses: 10, cleanWin: true, bananaKO: true, starts: 12,
    });
  });

  it("treats a pause restart in phase 3 as a retry and preserves a change of difficulty in another tab", async () => {
    const cup = await qualify();
    const { id: attemptId } = cup.launchGary();
    cup.recordGaryCheckpoint({ attemptId, phase: 2 });
    cup.recordGaryCheckpoint({ attemptId, phase: 3 });
    expect(cup.getCupMatch().transform).toBe(true);
    cup.restartGaryRound(attemptId);
    expect(cup.getCupMatch()).toMatchObject({ phase: 3, transform: false, retry: true });
    (await openTab()).changeCupDifficulty("hard");
    cup.recordGaryResult({ attemptId, phase: 3, won: true });
    cup.leaveCupMatch();
    expect((await openTab()).getCupScreenModel()).toMatchObject({
      difficulty: "hard", gary: { wins: 1, cleanWin: false },
    });
  });

  it("preserves a new tab's active fight when a replaced one ends", async () => {
    const cup = await qualify();
    const { id: attemptId } = cup.launchGary();
    cup.recordGaryCheckpoint({ attemptId, phase: 2 });
    const next = await openTab();
    next.launchGary(true);
    cup.recordGaryResult({ attemptId, phase: 2, won: false });
    cup.leaveCupMatch();
    expect((await openTab()).getCupScreenModel().gary).toMatchObject({
      phase: 1, starts: 2, active: true, losses: 0,
    });
  });

  it("upgrades an old profile and recovers from a damaged checkpoint", async () => {
    await qualify();
    for (const key of [STORAGE_KEYS.cupSaveA, STORAGE_KEYS.cupSaveB]) {
      const record = JSON.parse(localStorage.getItem(key));
      record.version = 1;
      localStorage.setItem(key, JSON.stringify(record));
    }
    const cup = await openTab();
    const { id: attemptId } = cup.launchGary();
    cup.recordGaryCheckpoint({ attemptId, phase: 2 });
    const key = STORAGE_KEYS.cupSaveB;
    const damaged = JSON.parse(localStorage.getItem(key));
    expect(damaged.version).toBe(2);
    damaged.data.gary.phase = 9;
    localStorage.setItem(key, JSON.stringify(damaged));
    expect((await openTab()).getCupScreenModel()).toMatchObject({
      qualified: true, gary: { phase: 1 }, message: expect.stringContaining("Recovered"),
    });
  });
});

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

  it("credits only the player's real KOs of Karen and saves each event once with the accepted result", async () => {
    const cup = await openTab();
    const live = cup.launchCupMatch(0);
    for (const invalid of [
      { attemptId: "stale" }, { playerSlot: -1 }, { attackerSlot: null }, { attackerSlot: 2 },
      { victimSlot: 0 }, { victimSlot: 2 }, { slots: [] }, { eventId: null }, { eventId: "  " }, { eventId: NaN },
    ]) expect(cup.recordCupKO(ko(live, invalid))).toBe(false);
    expect(cup.recordCupKO(ko(live))).toBe(true);
    expect(cup.recordCupKO(ko(live, { eventId: "123.45" }))).toBe(false);
    expect(cup.recordCupKO(ko(live, { eventId: "fall-2" }))).toBe(true);
    expect(cup.getCupTraits()).toEqual({ complaints: 2, imitation: 0 });
    expect((await openTab()).getCupTraits()).toEqual({ complaints: 0, imitation: 0 });
    cup.recordCupPodium(podium(live, { mode: "friends" }));
    cup.recordCupPodium(podium(live));
    cup.recordCupPodium(podium(live));
    expect(cup.recordCupKO(ko(live, { eventId: "late" }))).toBe(false);
    expect(cup.getCupTraits()).toEqual({ complaints: 2, imitation: 1 });
    cup.leaveCupMatch();
    const restored = await openTab();
    expect(restored.getCupTraits()).toEqual({ complaints: 2, imitation: 1 });
    expect(restored.getCupScreenModel().reaction.text).toContain("Complaint #2.");
    const retry = restored.launchCupMatch(0);
    const slots = [roster[3], roster[2], roster[0], roster[1]];
    expect(restored.recordCupKO(ko(retry, { slots, playerSlot: 2, attackerSlot: 2, victimSlot: 3 }))).toBe(true);
    restored.recordCupPodium(podium(retry, { slots, playerSlot: 2, scores: [1, 7, 0, 2] }));
    restored.leaveCupMatch();
    expect(restored.getCupScreenModel().matches[0].place).toBe(2);
    expect((await openTab()).getCupTraits()).toEqual({ complaints: 3, imitation: 1 });
  });

  it("drops pending paperwork on draw, restart, replacement or exit", async () => {
    const cup = await openTab();
    const live = cup.launchCupMatch(0);
    cup.recordCupKO(ko(live));
    cup.resetCupIncidents("foreign");
    expect(cup.getCupTraits().complaints).toBe(1);
    cup.resetCupIncidents(live.id);
    expect(cup.getCupTraits().complaints).toBe(0);
    expect(cup.recordCupKO(ko(live))).toBe(true);
    cup.recordCupPodium(podium(live, { winner: "draw" }));
    expect(cup.getCupTraits().complaints).toBe(0);
    cup.leaveCupMatch();
    cup.recordCupKO(ko(cup.launchCupMatch(0)));
    cup.leaveCupMatch();
    expect(cup.getCupTraits().complaints).toBe(0);
    const replaced = cup.launchCupMatch(0);
    cup.recordCupKO(ko(replaced));
    const next = await openTab();
    const current = next.launchCupMatch(0);
    cup.recordCupPodium(podium(replaced));
    cup.leaveCupMatch();
    next.recordCupPodium(podium(current));
    expect((await openTab()).getCupTraits()).toEqual({ complaints: 0, imitation: 1 });
  });

  it("derives Kevin's imitation from old and new head-to-head results including deliberate retries", async () => {
    const cup = await openTab();
    for (let i = 1; i <= 7; i++) {
      const live = cup.launchCupMatch(0);
      expect(live.retry).toBe(i > 1);
      cup.recordCupPodium(podium(live));
      cup.leaveCupMatch();
      expect(cup.getCupTraits()).toEqual({ complaints: 0, imitation: Math.min(i, 5) });
    }
    for (const key of [STORAGE_KEYS.cupSaveA, STORAGE_KEYS.cupSaveB]) {
      const record = JSON.parse(localStorage.getItem(key));
      delete record.data.memories.complaints;
      localStorage.setItem(key, JSON.stringify(record));
    }
    const legacy = await openTab();
    expect(legacy.getCupTraits()).toEqual({ complaints: 0, imitation: 5 });
    expect(legacy.getCupScreenModel().matches[0].place).toBe(2);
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
