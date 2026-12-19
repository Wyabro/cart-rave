// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderCupScreen } from "../../src/ui/cupScreen.js";

let dialog, model, actions;

beforeEach(() => {
  dialog = document.createElement("dialog");
  dialog.id = "cr-cup-screen";
  document.body.append(dialog);
  actions = { play: vi.fn(), back: vi.fn(), difficulty: vi.fn() };
  model = {
    difficulty: "medium",
    rows: ["karen", "player", "kevin", "wayne"].map(id => ({ id, label: id, points: 0, wins: 0 })),
    matches: Array.from({ length: 5 }, (_, i) => ({
      arena: "The Storerooms", mode: "Classic", place: null, available: i === 0,
    })),
    qualified: false, message: "", reaction: null,
  };
});
afterEach(() => dialog.remove());

it("leaves the opening table unranked and only starts an available round", () => {
  renderCupScreen(dialog, model, actions);
  const rounds = dialog.querySelectorAll("[data-cup-round]");
  expect(rounds).toHaveLength(5);
  expect(dialog.querySelector("[autofocus]")).toBe(rounds[0]);
  expect([...dialog.querySelectorAll("tbody td:first-child")].map(td => td.textContent)).toEqual(["–", "–", "–", "–"]);
  rounds[3].click();
  expect(actions.play).not.toHaveBeenCalled();
  rounds[0].click();
  expect(actions.play).toHaveBeenCalledWith(0);
});

it("keeps difficulty focus and routes each retry to its own round after a redraw", () => {
  renderCupScreen(dialog, model, actions);
  const hard = dialog.querySelector('[data-cup-difficulty="hard"]');
  hard.focus();
  hard.click();
  expect(actions.difficulty).toHaveBeenCalledWith("hard");
  model.difficulty = "hard";
  model.matches[0].place = 2;
  model.matches[1].available = true;
  model.rows[1].points = 7;
  const replay = vi.fn();
  renderCupScreen(dialog, model, { ...actions, play: replay });
  expect(document.activeElement).toBe(hard);
  expect(hard.getAttribute("aria-pressed")).toBe("true");
  expect(dialog.querySelector("[autofocus]").dataset.cupRound).toBe("1");
  expect(dialog.querySelector('[data-cart="player"] td:last-child').textContent).toBe("7");
  const first = dialog.querySelector("[data-cup-round]");
  expect(first.textContent).toContain("RETRY");
  first.click();
  expect(replay).toHaveBeenCalledExactlyOnceWith(0);
  expect(actions.play).not.toHaveBeenCalled();
});

it("shows the qualification result, renders messages as text, and cancels through Back once", () => {
  model.matches.forEach(m => { m.place = 3; m.available = true; });
  model.reaction = { speaker: "Karen", text: "I have documented everything." };
  model.message = "<b>Save unavailable</b>";
  renderCupScreen(dialog, model, actions);
  expect(dialog.textContent).toContain("Retry a round");
  expect(dialog.textContent).toContain(model.reaction.text);
  expect(dialog.textContent).toContain(model.message);
  model.qualified = true;
  model.message = "";
  model.reaction = null;
  renderCupScreen(dialog, model, actions);
  expect(dialog.textContent).toContain("QUALIFIED");
  expect(dialog.textContent).not.toContain("documented");
  expect(dialog.querySelector("[role=alert]").textContent).toBe("");
  const cancel = new Event("cancel", { cancelable: true });
  dialog.dispatchEvent(cancel);
  expect(cancel.defaultPrevented).toBe(true);
  expect(actions.back).toHaveBeenCalledTimes(1);
  dialog.querySelector('[data-action="back"]').click();
  expect(actions.back).toHaveBeenCalledTimes(2);
});
