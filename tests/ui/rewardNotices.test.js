// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearMenuRewards, queueReward, setRoundPresenter } from "../../src/ui/rewardNotices.js";
import { claimStage, resetStage, STAGE_PRIORITY } from "../../src/ui/centerStage.js";

const notice = () => document.getElementById("cr-reward");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  document.body.innerHTML = '<aside id="cr-reward" hidden><small></small><strong></strong></aside>';
  setRoundPresenter(() => false);
});
afterEach(() => {
  resetStage();
  clearMenuRewards();
  vi.useRealTimers();
  document.body.replaceChildren();
});

it("groups synchronous grants, keeps both pages for five seconds each and leaves errors alone", async () => {
  document.body.insertAdjacentHTML("beforeend", '<div id="cr-unlock-toast">Connection lost</div>');
  for (const name of ["Circuit", "Circuit", "Waves", "Cubes"]) queueReward(name + " pattern unlocked!");
  await Promise.resolve();
  expect(notice().querySelector("strong").textContent).toBe("Circuit pattern\nWaves pattern");
  expect(notice().querySelector("small").textContent).toContain("1/2");
  vi.advanceTimersByTime(4999);
  expect(notice().textContent).toContain("Waves");
  vi.advanceTimersByTime(1);
  expect(notice().textContent).toContain("Cubes");
  vi.advanceTimersByTime(5000);
  expect(notice().hidden).toBe(true);
  expect(document.getElementById("cr-unlock-toast").textContent).toBe("Connection lost");
});

it("uses only the round presenter when the match owns an award", async () => {
  const show = vi.fn(() => true);
  setRoundPresenter(show);
  queueReward("Green Mirror shades unlocked!");
  queueReward("First Spill", "challenge");
  await Promise.resolve();
  expect(show).toHaveBeenCalledTimes(2);
  expect(show.mock.calls[0][0]).toMatchObject({ title: "Green Mirror shades", durationMs: 5000 });
  expect(show.mock.calls[1][0]).toMatchObject({ title: "First Spill", label: "CHALLENGE COMPLETE" });
  expect(notice().hidden).toBe(true);
});

it("clears pending menu pages when play starts", async () => {
  ["A", "B", "C"].forEach(name => queueReward(name));
  await Promise.resolve();
  clearMenuRewards();
  vi.advanceTimersByTime(5001);
  expect(notice().hidden).toBe(true);
});

it("retains earned pages when the ordinary stage queue is full and clears them on reset", () => {
  const seen = [];
  const claim = (name, reward = false) => claimStage({
    kind: "toast", priority: STAGE_PRIORITY.CRITICAL, durationMs: 100,
    show: () => seen.push(name), reward,
  });
  for (const name of ["A", "B", "C"]) expect(claim(name)).toBe(true);
  expect(claim("ordinary")).toBe(false);
  expect(claim("earned", true)).toBe(true);
  vi.advanceTimersByTime(500);
  expect(seen).toEqual(["A", "B", "C", "earned"]);
  claim("late", true);
  resetStage();
  vi.advanceTimersByTime(500);
  expect(seen).not.toContain("late");
});
