// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { showBreakRoom } from "../../src/ui/breakRoomScreen.js";
import { createBreakRoomView } from "../../src/ui/breakRoomView.js";
import { playSfx, fadeOutSfx } from "../../src/audioManager.js";

vi.mock("../../src/audioManager.js", () => ({ playSfx: vi.fn(), fadeOutSfx: vi.fn() }));

vi.mock("../../src/ui/menuAttract.js", () => ({ startMenuAttract: vi.fn(), stopMenuAttract: vi.fn() }));
vi.mock("../../src/ui/breakRoomView.js", () => ({ createBreakRoomView: vi.fn() }));
vi.mock("../../src/progression/shiftCups.js", async importOriginal => ({
  ...await importOriginal(), getCupTraits: () => ({ complaints: 3, imitation: 2 }),
}));

let room, actions, model, view;
const button = id => room.querySelector(`[data-station="${id}"]`);
const back = () => room.querySelector('[data-action="back"]').click();

beforeEach(() => {
  playSfx.mockReset();
  fadeOutSfx.mockClear();
  document.body.innerHTML = '<dialog id="cr-break-room"></dialog>';
  room = document.getElementById("cr-break-room");
  actions = { play: vi.fn(), schedule: vi.fn(), locker: vi.fn(), boss: vi.fn(), replay: vi.fn() };
  model = {
    matches: [1, 4, null, null, null].map((place, i) => ({ place, available: i < 3 })),
    rows: [{ id: "karen", wins: 1 }, { id: "player", wins: 1 }], qualified: false, message: "",
  };
  view = { ready: Promise.resolve(), drive: vi.fn(), dispose: vi.fn(), focus: vi.fn(), key: vi.fn() };
  createBreakRoomView.mockReset().mockReturnValue(view);
});
afterEach(() => {
  if (room.hasAttribute("data-driving")) back();
  if (room.open) back();
  room.remove();
});

it("blocks chapter changes while Save / Load is open", () => {
  actions.chapter = vi.fn();
  model.chapters = [{ number: 2, unlocked: true }];
  showBreakRoom(model, "clock", actions);
  const chapter = room.querySelector("[data-chapter]");
  room.querySelector("[data-save-open]").click();
  expect(room.querySelector("[data-save-panel]").hidden).toBe(false);
  chapter.click();
  expect(actions.chapter).not.toHaveBeenCalled();
  expect(room.open).toBe(true);
  back();
  chapter.click();
  expect(actions.chapter).toHaveBeenCalledExactlyOnceWith(2);
});

it("resumes at the first unplayed match and disposes the room when play starts", async () => {
  showBreakRoom(model, "clock", actions);
  expect(room.hasAttribute("data-touch")).toBe(false);
  await vi.waitFor(() => expect(createBreakRoomView).toHaveBeenCalledOnce());
  expect(createBreakRoomView.mock.calls[0][1]).toMatchObject({
    places: [1, 4], completed: 2, rank: "2ND", complaints: 3, champion: false, secretWin: false,
  });
  expect(button("clock").textContent).toContain("Play match 3");
  button("clock").click();
  expect(actions.play).toHaveBeenCalledExactlyOnceWith(2);
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("punchIn", undefined, { volume: .86 });
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(room.open).toBe(false);
});

it("follows the system motion preference without replacing an active drive", async () => {
  const motion = { matches: false };
  const media = vi.spyOn(window, "matchMedia").mockReturnValue(motion);
  try {
    showBreakRoom(model, "clock", actions);
    await vi.waitFor(() => expect(room.querySelector("[data-drive]").disabled).toBe(false));
    const progress = createBreakRoomView.mock.calls[0][1];
    expect(media).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
    expect(progress.reducedMotion).toBe(false);
    room.querySelector("[data-drive]").click();
    motion.matches = true;
    expect(progress.reducedMotion).toBe(true);
    motion.matches = false;
    expect(progress.reducedMotion).toBe(false);
    expect(room.hasAttribute("data-driving")).toBe(true);
    expect(view.drive).toHaveBeenCalledExactlyOnceWith(true);
    expect(createBreakRoomView).toHaveBeenCalledOnce();
  } finally { media.mockRestore(); }
});

it.each([[0, 0], [1, 0], [2, 1]])("tracks Gary separately after %i starts and %i wins", async (starts, wins) => {
  showBreakRoom({ ...model, qualified: true, gary: { starts, wins, phase: 1 } }, "clock", actions);
  await vi.waitFor(() => expect(createBreakRoomView).toHaveBeenCalledOnce());
  expect(createBreakRoomView.mock.calls[0][1]).toMatchObject({
    dennisMissing: starts > 0, garyDefeated: wins > 0, champion: false,
  });
});

it("passes explicit championship and secret ending flags to the room", async () => {
  showBreakRoom({ ...model, champion: true, secretWin: true }, "clock", actions);
  await vi.waitFor(() => expect(createBreakRoomView).toHaveBeenCalledOnce());
  expect(createBreakRoomView.mock.calls[0][1]).toMatchObject({ champion: true, secretWin: true });
});

it("keeps the opening available after a skip and restores the selected tape on return", async () => {
  model.matches.forEach(match => { match.place = null; });
  showBreakRoom(model, "clock", actions);
  await vi.waitFor(() => expect(room.querySelector("[data-drive]").disabled).toBe(false));
  const cinema = room.querySelector("[data-cinematics]");
  cinema.click();
  expect(room.querySelector('[data-replay^="travel"]')).toBeNull();
  expect(document.activeElement.dataset.replay).toBe("opening");
  window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF" }));
  expect(view.drive).not.toHaveBeenCalled();
  back();
  expect(document.activeElement).toBe(cinema);
  cinema.click();
  document.activeElement.click();
  expect(actions.replay).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cue: "opening", context: {} }));
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("playHead", undefined, { volume: .86 });
  expect(room.open).toBe(false);
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(actions.play).not.toHaveBeenCalled();
  showBreakRoom(model, "clock", actions, "opening");
  expect(document.activeElement.dataset.replay).toBe("opening");
  back();
});

it("offers full cuts after their milestones without starting a match or boss fight", () => {
  model.matches.forEach(match => { match.place = 1; });
  model.history = { kevin: 2 };
  model.gary = { starts: 1, phase: 2, losses: 1, wins: 0 };
  showBreakRoom(model, "clock", actions, "travel-3");
  expect(document.activeElement.textContent).toContain("Freight Elevator");
  const press = code => window.dispatchEvent(new KeyboardEvent("keydown", { code }));
  press("End");
  expect(document.activeElement.dataset.replay).toBe("loss");
  press("Home");
  expect(document.activeElement.dataset.replay).toBe("opening");
  for (let i = 0; i < 4; i++) press("ArrowDown");
  expect(room.querySelector('[data-replay="expression"]').textContent).toContain("Personal Expression");
  press("ArrowDown");
  expect(document.activeElement.dataset.replay).toBe("travel-3");
  const cuts = () => Array.from(room.querySelectorAll("[data-replay]"), el => el.dataset.replay);
  expect(cuts().slice(-7)).toEqual(["travel-0", "travel-1", "travel-2", "travel-3", "travel-4", "gary", "loss"]);
  expect(cuts()).not.toContain("identity");
  document.activeElement.click();
  expect(actions.replay).toHaveBeenCalledWith(expect.objectContaining({
    cue: "travel", context: { levelId: "rooftop", rank: 2 },
  }));
  model.gary.wins = 1;
  showBreakRoom(model, "clock", actions, "victory");
  expect(cuts()).toContain("refrigeration");
  expect(document.activeElement.dataset.replay).toBe("victory");
  expect(actions.boss).not.toHaveBeenCalled();
  expect(actions.play).not.toHaveBeenCalled();
  back();
});

it("alternates arcade attempts, interrupts the previous sound and stops on exit", () => {
  showBreakRoom(model, "arcade", actions);
  expect(playSfx).not.toHaveBeenCalled();
  playSfx.mockReturnValueOnce(7).mockReturnValueOnce(42);
  button("arcade").click();
  button("arcade").click();
  expect(playSfx.mock.calls.map(([key]) => key)).toEqual(["refund", "badCredit"]);
  expect(fadeOutSfx).toHaveBeenCalledExactlyOnceWith("refund", 7, 30);
  back();
  expect(fadeOutSfx).toHaveBeenLastCalledWith("badCredit", 42, 30);
});

it("routes all four stations without awarding the championship for qualification", () => {
  model.matches.forEach(m => { m.place = 1; });
  model.qualified = true;
  model.gary = { available: true, phase: 2, wins: 0 };
  showBreakRoom(model, "schedule", actions);
  expect(document.activeElement).toBe(button("schedule"));
  expect(room.querySelectorAll("[data-station]")).toHaveLength(4);
  button("arcade").click();
  expect(room.open).toBe(true);
  expect(room.querySelector("[role=status]").textContent).toContain("Win the championship");
  button("locker").click();
  expect(actions.locker).toHaveBeenCalledOnce();
  showBreakRoom(model, "locker", actions);
  expect(document.activeElement).toBe(button("locker"));
  button("schedule").click();
  showBreakRoom(model, "clock", actions);
  expect(button("clock").textContent).toContain("Gary · Phase 2");
  button("clock").click();
  expect(actions.schedule).toHaveBeenCalledOnce();
  expect(actions.boss).toHaveBeenCalledOnce();
  expect(playSfx).toHaveBeenLastCalledWith("punchIn", undefined, { volume: .86 });
  expect(actions.play).not.toHaveBeenCalled();
});

it("returns to the standings if five finishes left the player outside the top two", () => {
  model.matches.forEach(m => { m.place = 4; });
  model.gary = { available: false, phase: 1, wins: 0 };
  showBreakRoom(model, "clock", actions);
  button("clock").click();
  expect(actions.schedule).toHaveBeenCalledOnce();
  expect(actions.boss).not.toHaveBeenCalled();
  expect(playSfx).not.toHaveBeenCalled();
});

it("waits for the player cart, then parks and returns focus to the selected station", async () => {
  let loaded;
  view.ready = new Promise(resolve => { loaded = resolve; });
  showBreakRoom(model, "schedule", actions);
  await vi.waitFor(() => expect(createBreakRoomView).toHaveBeenCalledOnce());
  window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF" }));
  expect(view.drive).not.toHaveBeenCalled();
  loaded();
  await vi.waitFor(() => expect(room.querySelector("[data-drive]").disabled).toBe(false));
  room.querySelector("[data-drive]").click();
  expect(view.drive).toHaveBeenCalledWith(true);
  back();
  expect(view.drive).toHaveBeenCalledWith(false);
  expect(document.activeElement).toBe(button("schedule"));
  expect(room.open).toBe(true);
  back();
  expect(room.open).toBe(false);
  expect(view.dispose).toHaveBeenCalledOnce();
});
