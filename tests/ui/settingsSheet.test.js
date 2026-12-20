// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { init as initPauseOverlay, show as showPauseOverlay, hide as hidePauseOverlay } from "../../src/ui/pauseOverlay.js";
import { settingsStore } from "../../src/stores/settingsStore.js";

describe("SETTINGS-SHEET-1: Pause Progressive Disclosure & mobile Bottom Sheet", () => {
  it("groups advanced toggles in collapsed <details> while wiring Impact Flash to settingsStore", () => {
    const root = document.createElement("div");
    root.id = "hud";
    document.body.appendChild(root);

    initPauseOverlay({}, { root });
    showPauseOverlay();

    const settings = document.querySelector(".esc-btn--settings");
    const pane = document.getElementById(settings.getAttribute("aria-controls"));
    expect(pane.hidden).toBe(true);
    expect(document.activeElement).toBe(document.querySelector(".esc-btn--resume"));
    settings.click();
    expect(settings.getAttribute("aria-expanded")).toBe("true");
    expect(pane.hidden).toBe(false);
    expect(document.activeElement).toBe(pane.querySelector('[role="slider"]'));
    settings.click();
    expect(settings.getAttribute("aria-expanded")).toBe("false");
    expect(pane.hidden).toBe(true);
    settings.click();

    const disclosure = document.querySelector("#esc-overlay details.esc-disclosure");
    expect(disclosure).not.toBeNull();
    expect(disclosure?.hasAttribute("open")).toBe(false);

    // Primary audio sliders stay outside the collapsed disclosure (PAUSE-SLIDER-DELAY-1 intact).
    const sliderInsideDisclosure = disclosure?.querySelector(".esc-vol-slider");
    expect(sliderInsideDisclosure).toBeNull();

    const impactBtn = Array.from(disclosure?.querySelectorAll("button") ?? []).find((b) =>
      b.textContent?.startsWith("IMPACT FLASH:"),
    );
    expect(impactBtn).toBeDefined();
    expect(impactBtn?.textContent).toBe("IMPACT FLASH: ON");

    const steady = [...disclosure.querySelectorAll("button")].find(b => b.textContent.startsWith("STEADY CAMERA"));
    const original = settingsStore.getState().steadyCamera;
    const turn = document.querySelector("#esc-overlay .esc-section--controls .esc-turn input");
    expect(turn.value).toBe("100");
    expect([turn.min, turn.max, turn.step]).toEqual(["50", "100", "5"]);
    turn.value = "80";
    turn.dispatchEvent(new Event("input"));
    expect(turn.getAttribute("aria-valuetext")).toBe("80%");
    expect(localStorage.getItem("cartRaveTurnSensitivity")).toBe("80");
    expect(settingsStore.getState().steadyCamera).toBe(original);
    turn.value = "50";
    turn.dispatchEvent(new Event("input"));
    expect(settingsStore.getState().turnSensitivity).toBe(50);
    turn.value = "100";
    turn.dispatchEvent(new Event("input"));
    expect(settingsStore.getState().turnSensitivity).toBe(100);
    expect(localStorage.getItem("cartRaveTurnSensitivity")).toBe("100");
    steady.click();
    expect(settingsStore.getState().steadyCamera).toBe(!original);
    expect(steady.getAttribute("aria-pressed")).toBe(String(!original));
    expect(localStorage.getItem("cartRaveSteadyCamera")).toBe(original ? "off" : "on");
    steady.click();

    impactBtn?.click();
    expect(settingsStore.getState().impactFlashesEnabled).toBe(false);
    expect(impactBtn?.textContent).toBe("IMPACT FLASH: OFF");
    expect(impactBtn?.getAttribute("aria-pressed")).toBe("false");

    // Restore default
    impactBtn?.click();
    expect(settingsStore.getState().impactFlashesEnabled).toBe(true);

    hidePauseOverlay();
    root.remove();
  });

  it("cycles past Ultra without reloading unless the player confirms", () => {
    const root = document.body.appendChild(document.createElement("div"));
    let tier = "high";
    const { lowQualityBtn, escOverlay } = initPauseOverlay({
      getQualityTier: () => tier, onQualityTierChange: next => { tier = next; },
    }, { root });
    showPauseOverlay();
    lowQualityBtn.click();
    expect(tier).toBe("high");
    expect(lowQualityBtn.textContent).toContain("ULTRA");
    lowQualityBtn.click();
    expect(tier).toBe("low");
    tier = "high";
    lowQualityBtn.click();
    escOverlay.querySelector('[data-tier="ultra"]').click();
    expect(tier).toBe("ultra");
    lowQualityBtn.click();
    expect(tier).toBe("ultra");
    escOverlay.querySelector('[data-tier="low"]').click();
    expect(tier).toBe("low");
    hidePauseOverlay();
    root.remove();
  });

  it("includes mobile Bottom Sheet CSS and reduced-motion override in pauseOverlay.css", () => {
    const css = readFileSync(resolve("src/ui/styles/pauseOverlay.css"), "utf8");
    expect(css).toContain("@media (max-width: 640px)");
    expect(css).toContain("align-items: flex-end");
    expect(css).toContain("escBottomSheetIn");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
