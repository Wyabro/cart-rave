// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as HUD from "../../src/hud.js";

const hit = { name: "<Rival>", colorCss: "#ff0088", side: "LEFT", isBoosting: true, intensity: 0.7 };
let cue;
beforeEach(() => {
  document.body.innerHTML = "";
  HUD.init({ detectGameMode: () => "solo", getIsTouchDevice: () => false });
  cue = document.querySelector(".hud-incoming-ram");
});
afterEach(() => vi.restoreAllMocks());

it("protects the strongest hit during a pile-up and expires independently of the edge flash", () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(100);
  expect(cue.hidden).toBe(true);
  HUD.showIncomingRam(hit);
  expect(cue.firstElementChild.textContent).toBe("<Rival>");
  expect(cue.firstElementChild.childElementCount).toBe(0);
  expect(cue.lastElementChild.textContent).toBe("BOOST RAM · LEFT");
  expect(cue.style.getPropertyValue("--ram-color")).toBe(hit.colorCss);
  clock.mockReturnValue(400);
  HUD.showIncomingRam({ ...hit, name: "Other", intensity: 0.2 });
  expect(cue.firstElementChild.textContent).toBe(hit.name);
  HUD.showIncomingRam({ ...hit, name: "Third", intensity: 0.9, isBoosting: false });
  expect(cue.firstElementChild.textContent).toBe("Third");
  expect(cue.lastElementChild.textContent).toBe("HEAVY RAM · LEFT");
  HUD.tickHitDirection(1600);
  expect(cue.hidden).toBe(false);
  HUD.tickHitDirection(1750);
  expect(cue.hidden).toBe(true);
});

it("omits an unknown side and clears the label on knockout or menu entry", () => {
  HUD.showIncomingRam({ ...hit, side: "", intensity: 0.22, isBoosting: false });
  expect(cue.lastElementChild.textContent).toBe("RAM");
  HUD.showDoomedFeedback();
  expect(cue.hidden).toBe(true);
  HUD.showIncomingRam(hit);
  HUD.update({ menuVisible: true, roundState: { phase: "running" } });
  expect(cue.hidden).toBe(true);
});
