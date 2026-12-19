import { describe, expect, it } from "vitest";
import {
  abandonCupMatch, beginCupMatch, createCupRun, finishCupMatch,
  getCupStandings, isCupQualified, isValidCupRun, setCupDifficulty,
} from "../../src/progression/cupRun.js";

const first = ["player", "karen", "kevin", "wayne"];
const second = ["karen", "player", "kevin", "wayne"];
const third = ["karen", "kevin", "player", "wayne"];
const fourth = ["karen", "kevin", "wayne", "player"];
const scores = [12, 9, 5, 1];

function play(run, matchIndex, order) {
  const started = beginCupMatch(run, matchIndex);
  return finishCupMatch(started, { id: started.active.id, order, scores });
}

function playSchedule(...orders) {
  return orders.reduce((run, order, i) => play(run, i, order), createCupRun("chapter-1"));
}

describe("Shift Cup attempts", () => {
  it("starts empty on Full-Time and allows difficulty changes only between matches", () => {
    const run = createCupRun("a");
    expect(run.difficulty).toBe("medium");
    expect(run.results).toEqual([null, null, null, null, null]);
    expect(getCupStandings(run)).toEqual(first.map(id => ({ id, points: 0, wins: 0 })));
    expect(isCupQualified(run)).toBe(false);
    expect(setCupDifficulty(run, "unknown")).toBe(run);
    const hard = setCupDifficulty(run, "hard");
    const active = beginCupMatch(hard, 0);
    expect(active.difficulty).toBe("hard");
    expect(setCupDifficulty(active, "easy")).toBe(active);
    expect(setCupDifficulty(abandonCupMatch(active), "easy").difficulty).toBe("easy");
    expect(run.difficulty).toBe("medium");
  });

  it("rejects skips, simultaneous starts and out-of-range indices", () => {
    const run = playSchedule(second);
    for (const index of [-1, 0.5, "1", NaN, 2, 5]) expect(beginCupMatch(run, index)).toBe(run);
    const active = beginCupMatch(run, 1);
    expect(beginCupMatch(active, 0)).toBe(active);
    expect(beginCupMatch(active, 1)).toBe(active);
    expect(abandonCupMatch(run)).toBe(run);
    expect(run.attempt).toBe(1);
    expect(active.attempt).toBe(2);
  });

  it("rejects stale podiums after a reload, an interrupted retry or a fresh campaign", () => {
    const started = beginCupMatch(createCupRun("a"), 0);
    const report = { id: started.active.id, order: second, scores };
    const completed = finishCupMatch(started, report);
    expect(finishCupMatch(completed, report)).toBe(completed);
    const retry = beginCupMatch(completed, 0);
    const restored = JSON.parse(JSON.stringify(retry));
    expect(isValidCupRun(restored)).toBe(true);
    const next = beginCupMatch(abandonCupMatch(restored), 0);
    expect(next.attempt).toBe(3);
    expect(next.active.id).not.toBe(retry.active.id);
    expect(next.results).toEqual(completed.results);
    expect(finishCupMatch(next, report)).toBe(next);
    expect(finishCupMatch(next, { ...report, id: retry.active.id })).toBe(next);
    const fresh = beginCupMatch(createCupRun("b"), 0);
    expect(finishCupMatch(fresh, report)).toBe(fresh);
  });
});

describe("Shift Cup standings", () => {
  it("scores finish order independently of mode scores and copies the submitted arrays", () => {
    const run = beginCupMatch(createCupRun("a"), 0);
    const report = { id: run.active.id, order: [...first], scores: [2, 28, 28, 0] };
    const done = finishCupMatch(run, report);
    report.order.reverse();
    report.scores.fill(0);
    expect(done.results[0]).toEqual({ order: first, scores: [2, 28, 28, 0] });
    expect(run.results[0]).toBeNull();
    expect(getCupStandings(done)).toEqual([
      { id: "player", points: 10, wins: 1 },
      { id: "karen", points: 7, wins: 0 },
      { id: "kevin", points: 4, wins: 0 },
      { id: "wayne", points: 1, wins: 0 },
    ]);
  });

  it("requires all five matches and breaks a second-place tie on wins before recency", () => {
    const before = playSchedule(first, first, third, third);
    expect(isCupQualified(before)).toBe(false);
    const done = play(before, 4, fourth);
    expect(getCupStandings(done)).toEqual([
      { id: "karen", points: 44, wins: 3 },
      { id: "player", points: 29, wins: 2 },
      { id: "kevin", points: 29, wins: 0 },
      { id: "wayne", points: 8, wins: 0 },
    ]);
    expect(isCupQualified(done)).toBe(true);
  });

  it("replaces the whole match on improvement and breaks equal wins by schedule, not retry time", () => {
    const failed = playSchedule(
      ["karen", "wayne", "kevin", "player"], third, ["wayne", "karen", "kevin", "player"],
      ["karen", "player", "wayne", "kevin"], ["player", "karen", "wayne", "kevin"],
    );
    expect(getCupStandings(failed)[2].id).toBe("player");
    expect(isCupQualified(failed)).toBe(false);
    const better = play(failed, 0, ["kevin", "wayne", "player", "karen"]);
    expect(better.results).toHaveLength(5);
    expect(better.results.slice(1)).toEqual(failed.results.slice(1));
    expect(getCupStandings(better)).toEqual([
      { id: "karen", points: 35, wins: 2 },
      { id: "player", points: 26, wins: 1 },
      { id: "wayne", points: 26, wins: 1 },
      { id: "kevin", points: 23, wins: 1 },
    ]);
    expect(isCupQualified(better)).toBe(true);
    expect(isCupQualified(failed)).toBe(false);
  });

  it("closes worse and equal retries without changing anyone’s accepted result", () => {
    const before = playSchedule(second, first);
    const worse = play(before, 0, fourth);
    const equal = play(worse, 0, ["wayne", "player", "karen", "kevin"]);
    for (const after of [worse, equal]) {
      expect(after.active).toBeNull();
      expect(after.results).toEqual(before.results);
      expect(getCupStandings(after)).toEqual(getCupStandings(before));
    }
    expect(equal.attempt).toBe(4);
  });
});

describe("Shift Cup validation", () => {
  it("rejects invalid reports without consuming the active attempt", () => {
    const run = beginCupMatch(createCupRun("a"), 0);
    for (const fields of [
      { order: ["player", "karen", "kevin", "kevin"] },
      { order: ["player", "karen", "kevin", "greg"] },
      { order: first.slice(1) }, { order: [...first, "guest"] },
      { scores: [1, 2, 3] }, { scores: Array(4) },
      ...[NaN, Infinity, "3", null, -1, 0.1, 2 ** 53].map(value => ({ scores: [value, 1, 2, 3] })),
    ]) {
      const report = { id: run.active.id, order: first, scores, ...fields };
      expect(finishCupMatch(run, report)).toBe(run);
    }
    expect(finishCupMatch(run, null)).toBe(run);
  });

  it("rejects corrupt saves, results with gaps and impossible attempt counters", () => {
    const done = playSchedule(second, first);
    const run = beginCupMatch(done, 2);
    const [a, b] = done.results;
    for (const value of [
      null, [], {}, { ...run, runId: "  " }, { ...run, difficulty: "high" },
      { ...run, attempt: 2 }, { ...run, attempt: 0.5 }, { ...run, attempt: 2 ** 53 },
      { ...done, attempt: 1 }, { ...run, active: undefined },
      { ...run, active: { ...run.active, id: "foreign" } },
      { ...run, active: { ...run.active, matchIndex: 4 } },
      { ...run, results: [a, b] }, { ...done, results: Array(5) },
      { ...done, results: [a, null, b, null, null] },
      { ...done, results: [a, { ...b, scores: null }, null, null, null] },
    ]) expect(isValidCupRun(value)).toBe(false);
    expect(isValidCupRun(JSON.parse(JSON.stringify(done)))).toBe(true);
    expect(createCupRun(" ")).toBeNull();
    expect(createCupRun("a", "high")).toBeNull();
  });
});
