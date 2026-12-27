// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { Color } from "three";
import { afterEach, expect, it } from "vitest";

const markup = readFileSync("index.html", "utf8").replace(/<link[^>]*>/g, "");
const menu = () => new DOMParser().parseFromString(markup, "text/html");

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

it("keeps the Settings slider track distinct from the panel and its filled portion", () => {
  const css = ["tokens", "arenaMenus"].map(name => readFileSync("src/ui/styles/" + name + ".css", "utf8")).join("\n");
  // Three converts CSS hex colors to linear sRGB before computing luminance.
  function luminance(token) {
    const hex = css.match(new RegExp(token + ":\\s*(#[0-9a-f]{6})\\s*;", "i"))?.[1];
    expect(hex, token).toBeDefined();
    const { r, g, b } = new Color(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const track = luminance("--slider-track");
  for (const token of ["--paper", "--field", "--color-cyan"]) {
    const adjacent = luminance(token);
    expect((Math.max(track, adjacent) + 0.05) / (Math.min(track, adjacent) + 0.05), token).toBeGreaterThanOrEqual(3);
  }
});

it("keeps the title named when the 3D logo replaces the text and names each Settings toggle with its state", () => {
  const doc = menu();
  expect(doc.getElementById("cr-title").getAttribute("aria-label")).toBe("Cart Clash");
  expect(doc.getElementById("cr-settings-screen").getAttribute("aria-modal")).toBe("true");
  for (const [id, name, initialPressed] of [
    ["cr-settings-mute-btn", "MUTE ALL", "false"],
    ["cr-show-fps", "SHOW FPS", "false"],
    ["cr-gfx-btn", "POST-FX", "true"],
    ["cr-blur-btn", "MOTION BLUR", "false"],
    ["cr-settings-rumble-btn", "VIBRATION", "false"],
  ]) {
    const button = doc.getElementById(id);
    const labels = button.getAttribute("aria-labelledby").split(" ").map(key => doc.getElementById(key));
    expect(labels[0].textContent).toBe(name);
    // The button's own visible ON/OFF text changes without rebuilding the settings row.
    expect(labels[1]).toBe(button);
    expect(button.getAttribute("aria-pressed")).toBe(initialPressed);
  }
});

it("keeps each priced item's visible name and formatted cost together in its spoken label", async () => {
  localStorage.setItem("cartRaveDevUnlocks", "off");
  const root = menu().getElementById("cr-customize-screen");
  document.body.append(root);
  const { createLocker } = await import("../../src/ui/employeeLocker.js");
  createLocker(root, { preview: () => null, render() {}, close() {} }).reset();
  for (const tab of ["body", "sunglasses", "pattern", "basket"]) {
    root.querySelector(`[data-tab="${tab}"]`).click();
    const prices = root.querySelectorAll(`[data-section="${tab}"] .lk-price`);
    expect(prices.length).toBeGreaterThan(0);
    for (const price of prices) {
      const button = price.closest("button");
      const visible = button.textContent.replace(/\s+/g, " ").trim();
      expect(button.getAttribute("aria-label")).toContain(visible + " Store Credit");
      expect(button.getAttribute("aria-label")).toContain(button.dataset.rarity);
    }
  }
});
