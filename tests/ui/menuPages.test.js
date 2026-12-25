// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { paintStepper, stepValue, wireStepper } from "../../src/ui/menuStepper.js";

const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
const page = new DOMParser().parseFromString(html, "text/html");
const labels = (name) => [...page.querySelectorAll(`#cr-commandlist .cr-cmd[data-page~="${name}"] .cr-btn-label`)]
  .map((el) => el.textContent);

describe("menu pages", () => {
  it("keeps the main menu to six destinations", () => {
    expect(labels("home")).toEqual(["CAMPAIGN", "SOLO", "ONLINE", "CUSTOMIZE", "SETTINGS", "QUIT"]);
    expect(labels("solo")).toEqual(["PLAY", "HOW TO PLAY", "BACK"]);
    expect(labels("online")).toEqual(["QUICKPLAY", "FRIENDS", "BACK"]);
  });

  it("starts with only the main menu on screen", () => {
    for (const el of page.querySelectorAll("#cr-commandlist [data-page]:not([data-page=home])")) {
      expect(el.hasAttribute("hidden"), el.id || el.dataset.cmd).toBe(true);
    }
    // The web build never shows Quit. The desktop build reveals it.
    expect(page.getElementById("cr-quit").hasAttribute("hidden")).toBe(true);
  });

  it("keeps the 3D cart beside every page", () => {
    expect(page.getElementById("cr-menu-cart-holder").closest("[data-page]")).toBeNull();
  });
});

describe("menu stepper", () => {
  let row;
  const step = vi.fn();
  const press = (code) => {
    const event = new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true });
    row.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    step.mockReset();
    document.body.innerHTML = '<div id="row" role="slider" tabindex="0"><button data-step="-1"></button>'
      + '<span class="cr-step-val"></span><button data-step="1"></button></div>';
    row = document.getElementById("row");
    wireStepper(row, step);
  });

  it("changes with left, right, Enter and the arrows", () => {
    press("ArrowLeft");
    press("ArrowRight");
    press("Enter");
    row.querySelector('[data-step="-1"]').click();
    row.click();
    expect(step.mock.calls.map(([direction]) => direction)).toEqual([-1, 1, 1, -1, 1]);
  });

  it("keeps Enter from starting a match and lets up and down through", () => {
    const menu = vi.fn();
    document.body.addEventListener("keydown", menu, { once: true });
    expect(press("Enter").defaultPrevented).toBe(true);
    expect(menu).not.toHaveBeenCalled();
    press("ArrowDown");
    expect(menu).toHaveBeenCalledOnce();
    expect(step).toHaveBeenCalledOnce();
  });

  it("announces the value and wraps around", () => {
    paintStepper(row, { index: 1, count: 3, text: "MEDIUM" });
    expect(row.getAttribute("aria-valuetext")).toBe("MEDIUM");
    expect(row.getAttribute("aria-valuenow")).toBe("2");
    expect(row.querySelector(".cr-step-val").textContent).toBe("MEDIUM");
    expect(stepValue(["a", "b", "c"], "c", 1)).toBe("a");
    expect(stepValue(["a", "b", "c"], "a", -1)).toBe("c");
  });
});
