// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";
import { STORAGE_KEYS } from "../../src/utils/storage.js";
import { ARENA_BY_ID } from "../../src/progression/../levels/arenaCatalog.js";
import { CHAPTERS } from "../../src/progression/cupChapters.js";
import { STAFF, STAMPS, PART_NAMES, chapterStamps, staffCard } from "../../src/progression/staff.js";
import { PART_SLOTS, normalizeUniform } from "../../shared/uniform.js";
import { cupCinematics } from "../../src/ui/cupCinematics.js";

const roster = fourth => ["You", "Karen", "Kevin", fourth].map((name, i) => ({ kind: i ? "npc" : "human", name }));
const podium = (live, overrides = {}) => ({
  attemptId: live.id, levelId: live.levelId, mode: "solo", slots: roster(live.chapter === 2 ? "Greg" : "Wayne"),
  playerSlot: 0, winner: 0, scores: [5, 3, 2, 1], ...overrides,
});

async function openTab() {
  vi.resetModules();
  const cup = await import("../../src/progression/shiftCups.js");
  cup.getCupScreenModel();
  return cup;
}
function play(cup, index, overrides) {
  const live = cup.launchCupMatch(index);
  cup.recordCupPodium(podium(live, overrides));
  cup.leaveCupMatch();
}
function beat(cup, result = {}) {
  const { id: attemptId, phase } = cup.launchBoss();
  for (let next = phase + 1; next <= 3; next++) cup.recordBossCheckpoint({ attemptId, phase: next });
  cup.recordBossResult({ attemptId, phase: 3, won: true, ...result });
  const match = cup.getCupMatch();
  cup.leaveCupMatch();
  return match;
}
async function clockIn() {
  const cup = await openTab();
  for (let i = 0; i < 5; i++) play(cup, i);
  beat(cup);
  cup.finishCupLate();
  cup.openNextChapter();
  return cup;
}

beforeEach(() => localStorage.clear());

it("opens after Gary, keeps his results and starts a separate Cup with Greg", async () => {
  let cup = await openTab();
  for (let i = 0; i < 5; i++) play(cup, i);
  cup.openNextChapter();
  expect(cup.getCupScreenModel()).toMatchObject({ chapter: 1, showNext: false });
  beat(cup);
  expect(cup.getCupScreenModel()).toMatchObject({ showLate: true, showNext: false });
  cup.finishCupLate();
  expect(cup.getCupScreenModel().showNext).toBe(true);
  cup.openNextChapter();
  cup = await openTab();
  const model = cup.getCupScreenModel();
  expect(model).toMatchObject({ chapter: 2, title: "Unauthorized Break", showNext: false, qualified: false });
  expect(model.rows.map(r => r.id).sort()).toEqual(["greg", "karen", "kevin", "player"]);
  expect(model.matches.map(m => m.place)).toEqual([null, null, null, null, null]);
  expect(model.gary.wins).toBe(1);
  cup.selectChapter(1);
  expect((await openTab()).getCupScreenModel()).toMatchObject({ chapter: 1, qualified: true });
});

it("uses real arenas, with three home nights and Checkout Rush in its supported arena", () => {
  for (const chapter of Object.values(CHAPTERS)) {
    expect(chapter.schedule.filter(m => m.levelId === chapter.home)).toHaveLength(3);
    for (const { levelId, rules } of chapter.schedule) {
      expect(ARENA_BY_ID[levelId]).toBeTruthy();
      expect(rules === "checkoutRush").toBe(levelId === "classicRecord");
    }
    expect(chapterStamps(chapter.number).slice(-2).map(s => s.id)).toEqual(chapter.stamps.map(([id]) => id));
  }
});

it("keeps an unfinished chapter through a reload and stores one attempt at a time", async () => {
  let cup = await clockIn();
  play(cup, 0);
  expect(cup.launchCupMatch(1).levelId).toBe("rooftop");
  cup = await openTab();
  expect(cup.getCupScreenModel().message).toContain("Unfinished match");
  cup.selectChapter(1);
  // Starting Gary closes the night match that was left open.
  expect(cup.launchBoss().boss).toBe("gary");
  const { data } = JSON.parse(localStorage.getItem(Object.values(STORAGE_KEYS).find(k => localStorage.getItem(k)?.includes('"second"'))));
  expect(data.second.run.active).toBeNull();
  expect(data.gary.active).toBe(true);
});

it("saves Earl's phases separately and requires a quiet win from phase 1 for Clean Record", async () => {
  const cup = await clockIn();
  expect(cup.launchBoss()).toBeNull();
  for (let i = 0; i < 5; i++) play(cup, i);
  expect(cup.getCupScreenModel().boss).toMatchObject({ id: "earl", name: "Officer Earl", available: true });
  const live = cup.launchBoss();
  expect(live).toMatchObject({ boss: "earl", levelId: "rooftop", phase: 1 });
  cup.recordBossCheckpoint({ attemptId: live.id, phase: 2 });
  cup.recordBossResult({ attemptId: live.id, phase: 2, won: false });
  cup.leaveCupMatch();
  expect(cup.getCupScreenModel().boss).toMatchObject({ phase: 2, losses: 1 });
  expect(beat(cup).stamps).toEqual([]);
  expect(beat(cup, { clean: false, trick: true }).stamps).toEqual(["property"]);
  expect(beat(cup, { clean: true }).stamps).toEqual(["record"]);
  const model = (await openTab()).getCupScreenModel();
  expect(model.earl).toMatchObject({ wins: 3, cleanWin: true, ownCamera: true });
  expect(model.gary).toMatchObject({ wins: 1, bananaKO: false });
  expect(model.showAftermath).toBe(true);
  cup.finishCupAftermath();
  expect(cup.getCupScreenModel().showAftermath).toBe(false);
});

it("pays 300 Store Credit for the first win over Earl, once", async () => {
  const cup = await clockIn();
  const { getBalance } = await import("../../src/stores/wallet.js");
  expect(getBalance()).toBe(300); // Gary's own bonus
  for (let i = 0; i < 5; i++) play(cup, i);
  expect(getBalance()).toBe(300);
  beat(cup);
  expect(staffCard().earl).toBe(true);
  expect(getBalance()).toBe(600);
  expect(cup.getCupScreenModel().message).toContain("+300 Store Credit.");
  beat(cup);
  await openTab();
  expect((await import("../../src/stores/wallet.js")).getBalance()).toBe(600);
});

it("grants each night stamp once from its own condition", async () => {
  const cup = await clockIn();
  const { staffCard } = await import("../../src/progression/staff.js");
  expect(staffCard()).toMatchObject({ greg: false, trail: false, extended: false, cover: false });
  const live = cup.launchCupMatch(0);
  cup.resetCupIncidents(live.id);
  for (const eventId of [1, 2, 2]) cup.recordCupKO({ attemptId: live.id, attackerSlot: 0, victimSlot: 3, playerSlot: 0, slots: roster("Greg"), eventId });
  cup.recordCupPodium(podium(live));
  expect(live.rewards).toEqual(expect.arrayContaining(["greg", "cover"]));
  cup.leaveCupMatch();
  play(cup, 1);
  expect(staffCard()).toMatchObject({ trail: false, extended: false });
  play(cup, 2);
  expect(staffCard().extended).toBe(true);
  play(cup, 3);
  expect(staffCard().trail).toBe(true);
});

it("carries Kevin's costume and Karen's binder over from the first chapter", async () => {
  const cup = await clockIn();
  expect(cup.getCupTraits().imitation).toBe(5);
  const live = cup.launchCupMatch(0);
  cup.resetCupIncidents(live.id);
  cup.recordCupKO({ attemptId: live.id, attackerSlot: 0, victimSlot: 1, playerSlot: 0, slots: roster("Greg"), eventId: 5 });
  cup.recordCupPodium(podium(live));
  expect(cup.getCupScreenModel().reaction).toMatchObject({ speaker: "Karen" });
  expect(cup.getCupTraits().complaints).toBe(1);
});

it("keeps what another window changed in the other chapter during a match", async () => {
  const playing = await clockIn();
  const live = playing.launchCupMatch(0);
  const other = await openTab();
  other.selectChapter(1);
  other.changeCupDifficulty("hard");
  playing.recordCupPodium(podium(live));
  playing.leaveCupMatch();
  const cup = await openTab();
  cup.selectChapter(2);
  expect(cup.getCupScreenModel().matches[0].place).toBe(1);
  expect(cup.getCupScreenModel().difficulty).not.toBe("hard");
  cup.selectChapter(1);
  expect(cup.getCupScreenModel().difficulty).toBe("hard");
});

it("rejects a second chapter that could not have been earned", async () => {
  const cup = await clockIn();
  const key = Object.values(STORAGE_KEYS).find(k => localStorage.getItem(k)?.includes('"second"'));
  const { data } = JSON.parse(localStorage.getItem(key));
  expect(cup.isCupProfile(data)).toBe(true);
  expect(cup.isCupProfile({ ...data, gary: undefined })).toBe(false);
  expect(cup.isCupProfile({ ...data, chapter: 3 })).toBe(false);
  expect(cup.isCupProfile({ ...data, second: { ...data.second, run: data.run } })).toBe(false);
});

it("gives every new employee part a name and one socket", () => {
  for (const { owner, parts } of STAMPS) {
    expect(STAFF[owner]).toBeTruthy();
    for (const part of parts) {
      expect(PART_NAMES[part]).toBeTruthy();
      expect(PART_SLOTS[part]).toBeTruthy();
      expect(normalizeUniform(part)).toBe(part);
    }
  }
  expect(normalizeUniform("greg")).toBe("greg");
});

it("adds each night scene to the replay shelf after it has played", () => {
  const matches = Array.from({ length: 5 }, (_, i) => ({ place: i < 3 ? 1 : null, mode: "Classic" }));
  const earl = { starts: 0, phase: 1, wins: 0, losses: 0 };
  const cues = extra => cupCinematics({ chapter: 2, rows: [], matches, earl, ...extra }).map(s => s.cue);
  expect(cues()).toEqual(["zeroTolerance", "enhance", "binder", "motionSensor"]);
  Object.assign(earl, { starts: 3, wins: 1, losses: 1 });
  expect(cues({ showAftermath: true }).slice(-4)).toEqual(["arrest", "codeBrown", "earlLoss", "earlVictory"]);
  expect(cues().at(-1)).toBe("paperTrail");
});
