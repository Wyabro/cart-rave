// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderCupScreen } from "../../src/ui/cupScreen.js";

let dialog, model, actions;
const find = selector => dialog.querySelector(selector);
const all = selector => Array.from(dialog.querySelectorAll(selector));
const primary = () => find("[autofocus]");
const click = selector => find(selector).click();
const draw = () => renderCupScreen(dialog, model, actions);

function finish(places, qualified = true) {
  model.matches.forEach((m, i) => { m.place = places[i] ?? null; m.available = i <= places.length; });
  model.qualified = qualified;
  model.boss.available = qualified;
}

beforeEach(() => {
  localStorage.clear();
  dialog = document.createElement("dialog");
  dialog.id = "cr-cup-screen";
  document.body.append(dialog);
  actions = { play:vi.fn(), boss:vi.fn(), back:vi.fn(), difficulty:vi.fn(), chapter:vi.fn() };
  model = {
    chapter:1, title:"Produce Problems", difficulty:"medium",
    chapters:[
      { number:1, title:"Produce Problems", unlocked:true, current:true },
      { number:2, title:"Unauthorized Break", unlocked:false, current:false },
    ],
    rows:["karen","player","kevin","wayne"].map(id => ({ id, label:id, points:0, wins:0 })),
    matches:Array.from({ length:5 }, (_, i) => ({
      arena:"The Storerooms", mode:"Classic", place:null, available:i === 0,
    })),
    qualified:false, message:"", reaction:null,
    boss:{ id:"gary", name:"Gary", available:false, phase:1, starts:0, losses:0, wins:0,
      stamps:[{ id:"clean", earned:false }, { id:"banana", earned:false }] },
  };
});
afterEach(() => {
  dialog.remove();
  localStorage.clear();
});

it("shows one chapter title, one playable match and no switch until another chapter opens", () => {
  draw();
  expect(find(".shift-main").textContent.match(/Produce Problems/g)).toHaveLength(1);
  expect(find("[data-panel=chapters]").hidden).toBe(true);
  expect(find(".shift-paper").hidden).toBe(true);
  expect(all("[data-cup-round]")).toHaveLength(5);
  expect(all("[autofocus]")).toEqual([find("[data-cup-round]")]);
  click('[data-cup-round="3"]');
  expect(actions.play).not.toHaveBeenCalled();
  primary().click();
  expect(actions.play).toHaveBeenCalledExactlyOnceWith(0);
  expect(all("tbody td:first-child").map(td => td.textContent)).toEqual(["–","–","–","–"]);
  click('[data-action="back"]');
  expect(actions.back).toHaveBeenCalledOnce();
});

it("keeps best places and routes each retry and the next match to the latest actions", () => {
  draw();
  finish([4, 2], false);
  const previous = actions.play;
  actions.play = vi.fn();
  draw();
  expect(all(".shift-place").map(el => el.textContent)).toEqual(["4th","2nd","","",""]);
  expect(primary().dataset.cupRound).toBe("2");
  expect(primary().getAttribute("aria-label")).toContain("Match 3");
  for (const b of all("[data-cup-round]").slice(0,3)) b.click();
  expect(actions.play.mock.calls).toEqual([[0],[1],[2]]);
  expect(previous).not.toHaveBeenCalled();
});

it("focuses the saved difficulty, then returns to the same picker after a selection", () => {
  actions.difficulty.mockImplementation(value => { model.difficulty = value; draw(); });
  draw();
  dialog.showModal();
  const source = find("[data-panel=difficulty]");
  source.click();
  expect(document.activeElement.dataset.cupDifficulty).toBe("medium");
  expect(all("[data-cup-difficulty]").map(b => b.textContent)).toEqual(["Part-Time","Full-Time","Overtime"]);
  click('[data-cup-difficulty="hard"]');
  expect(actions.difficulty).toHaveBeenCalledExactlyOnceWith("hard");
  expect(source.textContent).toBe("Overtime");
  expect(document.activeElement).toBe(source);
  expect(find(".shift-paper").hidden).toBe(true);
  expect(primary().dataset.cupRound).toBe("0");
});

it("suggests the most improvable finish when qualification fails, without restricting other retries", () => {
  finish([1,3,4,3,2], false);
  draw();
  expect(primary().dataset.cupRound).toBe("2");
  expect(find(".shift-note").textContent).toContain("Retry a match");
  expect(find("[data-fight]").hidden).toBe(true);
  expect(all("[data-cup-round]:disabled")).toHaveLength(0);
});

it("preserves challenges, checkpoint retries and a separate fresh start", () => {
  finish([1,2,1,3,1]);
  draw();
  expect(primary().textContent).toBe("Challenge Gary");
  expect(find("[data-restart]").hidden).toBe(true);
  model.boss.phase = 3;
  draw();
  expect(primary().textContent).toBe("Retry phase 3");
  primary().click();
  click("[data-restart]");
  expect(actions.boss.mock.calls).toEqual([[false],[true]]);
});

it.each(["showLate","showNext"])("respects the story gate %s on a first win", flag => {
  finish([1,1,3,2,1]);
  model.boss.wins = 1;
  model[flag] = true;
  draw();
  expect(primary().textContent).toContain("Unauthorized Break");
  expect(find("[data-panel=chapters]").hidden).toBe(true);
  primary().click();
  expect(actions.chapter).not.toHaveBeenCalled();
  expect(actions.back).toHaveBeenCalledOnce();
  expect(find("[data-fight]").textContent).toBe("Rematch Gary");
  click("[data-fight]");
  expect(actions.boss).toHaveBeenCalledWith(false);
});

it("opens an unlocked chapter directly and focuses its playable match on redraw", () => {
  finish([1,1,3,2,1]);
  model.boss.wins = 1;
  model.chapters[1].unlocked = true;
  draw();
  dialog.showModal();
  expect(all("[autofocus]")).toEqual([find("[data-next]")]);
  primary().click();
  expect(actions.chapter).toHaveBeenCalledExactlyOnceWith(2);
  model.chapter = 2;
  model.title = model.chapters[1].title;
  model.chapters.forEach(c => { c.current = c.number === 2; });
  model.boss = { ...model.boss, id:"earl", name:"Officer Earl", wins:0, stamps:[] };
  finish([],false);
  draw();
  expect(primary().dataset.cupRound).toBe("0");
  expect(document.activeElement).toBe(primary());
  click("[data-panel=chapters]");
  expect(document.activeElement.textContent).toContain("Unauthorized Break");
  click('[data-sheet="chapters"] button');
  expect(actions.chapter).toHaveBeenLastCalledWith(1);
  expect(actions.back).not.toHaveBeenCalled();
});

it("shows all five objectives, earned parts and an earned seal, without granting anything", () => {
  finish([1,1,3,2,1]);
  model.boss.wins = 1;
  model.boss.stamps[0].earned = true;
  localStorage.setItem("cartRaveStaff", '{"identity":true}');
  draw();
  expect(find('[data-stamp="clean"][data-earned]').textContent).toBe("Perfect Attendance");
  click("[data-panel=stamps]");
  const sheet = find('[data-sheet="stamps"]');
  expect(sheet.hidden).toBe(false);
  expect(sheet.querySelectorAll("[data-stamp]")).toHaveLength(5);
  expect(sheet.querySelectorAll("[data-earned]")).toHaveLength(2);
  expect(sheet.querySelector('[data-stamp="identity"]').textContent).toContain("Headset");
  expect(sheet.querySelector('[data-stamp="banana"]').textContent).toContain("Knock Gary out");
  expect(localStorage.getItem("cartRaveStaff")).toBe('{"identity":true}');
});

it("shows Gary's newly earned second stamp on the board only for the victory return", () => {
  finish([1,1,3,2,1]);
  model.boss.wins = 2;
  for (const stamp of model.boss.stamps) stamp.earned = true;
  renderCupScreen(dialog, model, actions, ["banana"]);
  expect(find(".shift-seal").dataset.stamp).toBe("banana");
  expect(find(".shift-seal").hasAttribute("data-fresh")).toBe(true);
  expect(find('[data-sheet="stamps"]').querySelectorAll("[data-earned]")).toHaveLength(2);
  draw();
  expect(find(".shift-seal").hasAttribute("data-fresh")).toBe(false);
});

it("keeps progress messages safe, puts scoring and dialogue on demand and backs out one layer", () => {
  model.message = "<b>Save unavailable</b>";
  model.reaction = { speaker:"Karen", text:"I have documented everything." };
  model.rows[1].points = 7;
  draw();
  dialog.showModal();
  expect(find("[role=alert]").textContent).toBe(model.message);
  expect(find("[role=alert] b")).toBeNull();
  const source = find("[data-panel=standings]");
  source.click();
  expect(find(".shift-main").hidden).toBe(true);
  expect(find(".shift-paper").textContent).toContain("10 points");
  expect(find(".shift-quote").textContent).toContain(model.reaction.text);
  expect(find('[data-cart="player"] td:last-child').textContent).toBe("7");
  const escape = new KeyboardEvent("keydown", { key:"Escape", bubbles:true, cancelable:true });
  dialog.dispatchEvent(escape);
  expect(escape.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(source);
  expect(actions.back).not.toHaveBeenCalled();
  const cancel = new Event("cancel", { cancelable:true });
  dialog.dispatchEvent(cancel);
  expect(cancel.defaultPrevented).toBe(true);
  expect(actions.back).toHaveBeenCalledOnce();
});

it("does not present a playable match or fake qualification when the save is unavailable", () => {
  model.matches[0].available = false;
  model.message = "Update the game to open this save.";
  draw();
  expect(primary()).toBeNull();
  expect(find("[role=alert]").textContent).toBe(model.message);
  expect(find("[data-fight]").hidden).toBe(true);
});

it("keeps the unlocked route focused when a later retry changes the qualifying order", () => {
  finish([2,1,3,2,3], false);
  model.boss.wins = 1;
  model.chapters[1].unlocked = true;
  draw();
  expect(all("[autofocus]")).toEqual([find("[data-next]")]);
  expect(find("[data-fight]").hidden).toBe(true);
  primary().click();
  expect(actions.chapter).toHaveBeenCalledExactlyOnceWith(2);
});

it("keeps the end of Chapter 2 and its rematch separate", () => {
  finish([1,1,4,3,1]);
  model.chapter = 2;
  model.title = model.chapters[1].title;
  model.boss = { ...model.boss, name:"Officer Earl", wins:1, stamps:[] };
  model.showAftermath = true;
  draw();
  expect(primary().textContent).toBe("Continue");
  primary().click();
  expect(actions.back).toHaveBeenCalledOnce();
  model.showAftermath = false;
  draw();
  expect(primary().textContent).toBe("Rematch Officer Earl");
  expect(find(".shift-seal").hidden).toBe(true);
});
