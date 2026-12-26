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

  it("does not steal focus on synthetic clicks (gamepad LB/RB paging)", () => {
    const play = document.createElement("button");
    play.id = "play";
    document.body.append(play);
    play.focus();
    row.querySelector('[data-step="1"]').click();
    row.querySelector('[data-step="-1"]').click();
    expect(step.mock.calls.map(([direction]) => direction)).toEqual([1, -1]);
    expect(document.activeElement).toBe(play);
  });
});

const menuSrc = readFileSync(resolve(process.cwd(), "src/ui/cart-rave-menu.js"), "utf8");
const menuPagesCss = readFileSync(resolve(process.cwd(), "src/ui/styles/menuPages.css"), "utf8");
const arenaMenusCss = readFileSync(resolve(process.cwd(), "src/ui/styles/arenaMenus.css"), "utf8");

function fnBody(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return "";
  let depth = 0;
  for (let i = src.indexOf("{", src.indexOf(")", start)); i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return "";
}

function methodBody(src, name) {
  const start = src.search(new RegExp(`^\\s*${name}\\([^)]*\\) \\{`, "m"));
  if (start < 0) return "";
  let depth = 0;
  for (let i = src.indexOf("{", src.indexOf(")", start)); i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return "";
}

describe("menu overlay dismiss & focus stack guards", () => {
  it("guards Challenges and Settings open state with flex + aria-hidden checks", () => {
    for (const [fn, el] of [
      ["isChallengesScreenOpen", "challengesScreen"],
      ["isSettingsScreenOpen", "settingsScreen"],
      ["isCustomizeScreenOpen", "customizeScreen"],
    ]) {
      const body = fnBody(menuSrc, fn);
      expect(body, fn).toContain(`${el}.style.display === "flex"`);
      expect(body, fn).toContain(`${el}.getAttribute("aria-hidden") !== "true"`);
    }
  });

  it("early-returns in closeChallengesScreen and closeSettingsScreen before blur or focus restore", () => {
    const closeChal = fnBody(menuSrc, "closeChallengesScreen");
    expect(closeChal).toContain("if (!isChallengesScreenOpen()) return;");
    expect(closeChal.indexOf("if (!isChallengesScreenOpen()) return;")).toBeLessThan(closeChal.indexOf(".blur()"));
    expect(closeChal.indexOf("if (!isChallengesScreenOpen()) return;")).toBeLessThan(closeChal.indexOf("restoreOverlayFocus()"));

    const closeSet = fnBody(menuSrc, "closeSettingsScreen");
    expect(closeSet).toContain("!isSettingsScreenOpen()");
    expect(closeSet.indexOf("!isSettingsScreenOpen()")).toBeLessThan(closeSet.indexOf(".blur()"));
    expect(closeSet.indexOf("!isSettingsScreenOpen()")).toBeLessThan(closeSet.indexOf("restoreOverlayFocus()"));
  });

  it("uses open-state helpers in closeActiveOverlay so double-Escape during fade falls through cleanly", () => {
    const body = fnBody(menuSrc, "closeActiveOverlay");
    expect(body).toContain("if (isChallengesScreenOpen())");
    expect(body).toContain("if (isSettingsScreenOpen())");
    expect(body).toContain("if (isCustomizeScreenOpen())");
    expect(body).not.toMatch(/(challengesScreen|settingsScreen|customizeScreen)\?\.style\.display\s*===\s*['"]flex['"]/);
  });
});

describe("menu show(), splash guard, and browse cursor lifecycle", () => {
  it("shows home page before playMenuEntrance and guards fromBootSplash when off home", () => {
    const show = methodBody(menuSrc, "show");
    expect(show).toContain('if (fromBootSplash && (isMenuOverlayOpen() || menuPage !== "home")) return;');
    const showHomeAt = show.indexOf('showMenuPage("home")');
    const entranceAt = show.indexOf("playMenuEntrance()");
    expect(showHomeAt).toBeGreaterThan(-1);
    expect(entranceAt).toBeGreaterThan(-1);
    expect(showHomeAt).toBeLessThan(entranceAt);
  });

  it("clears browseLevelId when hiding the menu or returning to home", () => {
    const clear = fnBody(menuSrc, "clearBrowseLevel");
    expect(clear).toContain("browseLevelId = null;");
    expect(clear).toContain("setMenuBrowseLevel(null);");
    expect(clear).toContain("updateArenaPager();");

    expect(methodBody(menuSrc, "hide")).toContain("clearBrowseLevel()");
    expect(fnBody(menuSrc, "showMenuPage")).toContain('if (menuPage === "home") clearBrowseLevel({ preview: true });');
  });

  it("scopes Locker desktop overrides away from narrow/compact viewports and uses data-view-reset", () => {
    expect(menuPagesCss).toMatch(/@media\(min-width:761px\) and \(min-height:541px\)\s*\{\s*\.lk-panel \.lk-front\s*\{\s*top:64px\s*\}\s*\}/);
    expect(menuPagesCss).toMatch(/@media\(max-width:1120px\),\(max-height:540px\)\s*\{\s*\.cr-plate #cr-stats-local\s*\{\s*display:none\s*\}\s*\}/);
    expect(arenaMenusCss).toContain(".lk-turn button[data-view-reset]");
    expect(arenaMenusCss).not.toContain('data-turn="0"');
  });
});
