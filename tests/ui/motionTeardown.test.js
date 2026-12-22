// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { gsap } from "gsap";
import { animateMenuReveal } from "../../src/animations.js";
import * as HUD from "../../src/hud.js";

it("stops both score and detail tweens on HUD teardown", () => {
  HUD.init({ detectGameMode: () => "solo", getIsTouchDevice: () => false });
  HUD.showScoreFloat({ total: 5, critical: 1 });
  const score = document.querySelector(".hud-score-float");
  const detail = score.querySelector(".hud-score-float-sub");
  expect(gsap.getTweensOf(detail).length).toBeGreaterThan(0);
  HUD.hideGameplayElements();
  expect(score.isConnected).toBe(false);
  expect(gsap.getTweensOf([score, detail])).toHaveLength(0);
});

it("returns the panel transform to CSS after a reveal", () => {
  const panel = document.body.appendChild(document.createElement("div"));
  animateMenuReveal(panel, { force: true }).progress(1);
  expect(panel.style.transform).toBe("");
  panel.remove();
});
