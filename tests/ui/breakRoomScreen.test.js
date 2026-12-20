// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { showBreakRoom } from "../../src/ui/breakRoomScreen.js";
import { createBreakRoomView } from "../../src/ui/breakRoomView.js";

vi.mock("../../src/ui/menuAttract.js", () => ({ startMenuAttract: vi.fn(), stopMenuAttract: vi.fn() }));
vi.mock("../../src/ui/breakRoomView.js", () => ({ createBreakRoomView: vi.fn() }));
vi.mock("../../src/progression/shiftCups.js", () => ({ getCupTraits: () => ({ complaints: 3, imitation: 2 }) }));

let room, actions, model, view;
const button = id => room.querySelector(`[data-station="${id}"]`);
const back = () => room.querySelector('[data-action="back"]').click();

beforeEach(() => {
  document.body.innerHTML = '<dialog id="cr-break-room"></dialog>';
  room = document.getElementById("cr-break-room");
  actions = { play: vi.fn(), schedule: vi.fn(), locker: vi.fn(), boss: vi.fn() };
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

it("resumes at the first unplayed match and disposes the room when play starts", async () => {
  showBreakRoom(model, "clock", actions);
  await vi.waitFor(() => expect(createBreakRoomView).toHaveBeenCalledOnce());
  expect(createBreakRoomView.mock.calls[0][1]).toMatchObject({
    places: [1, 4], completed: 2, rank: "2ND", complaints: 3, champion: false, secretWin: false,
  });
  expect(button("clock").textContent).toContain("Play match 3");
  button("clock").click();
  expect(actions.play).toHaveBeenCalledExactlyOnceWith(2);
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(room.open).toBe(false);
});

it("passes explicit championship and secret ending flags to the room", async () => {
  showBreakRoom({ ...model, champion: true, secretWin: true }, "clock", actions);
  await vi.waitFor(() => expect(createBreakRoomView).toHaveBeenCalledOnce());
  expect(createBreakRoomView.mock.calls[0][1]).toMatchObject({ champion: true, secretWin: true });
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
  expect(actions.play).not.toHaveBeenCalled();
});

it("returns to the standings if five finishes left the player outside the top two", () => {
  model.matches.forEach(m => { m.place = 4; });
  model.gary = { available: false, phase: 1, wins: 0 };
  showBreakRoom(model, "clock", actions);
  button("clock").click();
  expect(actions.schedule).toHaveBeenCalledOnce();
  expect(actions.boss).not.toHaveBeenCalled();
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
