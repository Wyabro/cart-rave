// onboardFirstRun.test.js — ONBOARD-FLAG-1: the first-run HOW TO PLAY "seen" flag.
//
// * Source asserts, same rig as arenaBrowse.test.js / toastLayering.test.js: cart-rave-menu.js
// * is a ~2.4k-line DOM module with no test harness, so these pin the STRUCTURE that makes the
// * behaviour possible rather than the behaviour itself.
// *
// * WHAT THIS CANNOT SEE — read before trusting a green run:
// *   ▸ It never opens the overlay and never touches localStorage. A refactor that keeps the
// *     write inside openHowToScreen but breaks the attract lifecycle passes here and fails
// *     in a browser.
// *   ▸ It cannot prove the flag is READ correctly on the next launch.
// *   ▸ The real verdict is ONBOARD-FLAG-PT-1 on prod, which is why that card exists.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const menu = readFileSync(new URL("../../src/ui/cart-rave-menu.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../../src/ui/styles/cart-rave-menu.css", import.meta.url), "utf8");
const animations = readFileSync(new URL("../../src/animations.js", import.meta.url), "utf8");

/** Body of a top-level `function name(...) { ... }` in the menu module. */
function fnBody(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return "";
  let depth = 0;
  for (let i = src.indexOf("{", start); i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return "";
}

/** Body of an object method `name() { ... }` in the menu API. */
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

const WRITE = /storageSet\(\s*STORAGE_KEYS\.howtoSeen/;

describe("ONBOARD-FLAG-1 — howtoSeen is stamped on open, not on arm", () => {
  it("does not write the flag while applying the attract state", () => {
    const body = fnBody(menu, "applyHowToAttract");
    expect(body).not.toBe("");
    // * Attraction is only an invitation; treating it as a view loses the tutorial unseen.
    expect(body).not.toMatch(WRITE);
    // * The seen flag and current URL are re-read on each presentation.
    expect(body).toMatch(/storageGet\(\s*STORAGE_KEYS\.howtoSeen/);
    expect(body).toMatch(/URLSearchParams/);
    expect(body).toMatch(/classList\.toggle\("cr-cmd--howto-attract"/);
  });

  it("writes the flag inside openHowToScreen", () => {
    const body = fnBody(menu, "openHowToScreen");
    expect(body).not.toBe("");
    expect(body).toMatch(WRITE);
  });

  it("writes it AFTER both early returns, so a bail cannot mark it seen", () => {
    const body = fnBody(menu, "openHowToScreen");
    const write = body.search(WRITE);
    const missingElementGuard = body.indexOf("if (!howtoScreen) return;");
    // * The phase guard is the subtle one: the timer can fire while a round is starting, and
    // * openHowToScreen bails without rendering. A write above it re-creates the original bug
    // * for that path — flag set, overlay never shown.
    const phaseGuard = body.indexOf('phase === "running"');

    expect(missingElementGuard).toBeGreaterThan(-1);
    expect(phaseGuard).toBeGreaterThan(-1);
    expect(write).toBeGreaterThan(missingElementGuard);
    expect(write).toBeGreaterThan(phaseGuard);
  });

  it("is the only write site in the module", () => {
    // * Two writers would let one of them drift back to arm time unnoticed.
    expect(menu.match(new RegExp(WRITE.source, "g"))).toHaveLength(1);
  });

  it("clears attraction only after openHowToScreen's early-return guards", () => {
    const body = fnBody(menu, "openHowToScreen");
    const clear = body.indexOf("clearHowToAttract()");
    expect(clear).toBeGreaterThan(body.indexOf("if (!howtoScreen) return;"));
    expect(clear).toBeGreaterThan(body.indexOf('phase === "running"'));
  });
});

describe("ONBOARD-ATTRACT-1 — first-run guidance never takes over the menu", () => {
  it("applies on animated and quit-to-menu presentations", () => {
    expect(methodBody(menu, "show")).toMatch(/applyHowToAttract\(\)/);
    expect(methodBody(menu, "revealShell")).toMatch(/applyHowToAttract\(\)/);
  });

  it("stands down when the menu hides", () => {
    expect(methodBody(menu, "hide")).toMatch(/clearHowToAttract\(\)/);
  });

  it("does not let menu entrance wipe command-row skew", () => {
    // * animateMenuCardEnter writes translateY/scale on the row and leaves the
    // * label's counter-skew, so SOLO…SETTINGS lean left. fadeIn is opacity-only.
    const body = fnBody(menu, "playMenuEntrance");
    expect(body).not.toMatch(/animateMenuCardEnter\(\s*cmdRows/);
    expect(body).toMatch(/removeProperty\("transform"\)/);
    expect(body).toMatch(/fadeIn\(\s*row/);
  });

  it("uses a tracked smooth loop while reduced motion keeps the static print edge", () => {
    const start = fnBody(animations, "animateHowToAttract");
    expect(start).toMatch(/--cr-howto-beat/);
    expect(start).toMatch(/duration:\s*680/);
    expect(start).toMatch(/loop:\s*true/);
    expect(start).toMatch(/ease:\s*"inOutSine"/);
    expect(fnBody(menu, "animLoop")).not.toMatch(/--cr-howto-beat/);
    expect(fnBody(menu, "applyHowToAttract")).toMatch(/animateHowToAttract/);
    expect(fnBody(menu, "clearHowToAttract")).toMatch(/stopHowToAttract/);
    expect(css).toMatch(/\.cr-cmd--howto-attract \.cr-btn-label\s*\{[^}]*--cr-howto-beat[^}]*text-shadow:/s);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce[\s\S]*\.cr-cmd--howto-attract \.cr-btn-label\s*\{[^}]*transform:\s*skewX\(8deg\) !important/);
  });
});

describe("Sundial training lifecycle", () => {
  it("opens one isolated course and discards it on exit", () => {
    const open = fnBody(menu, "openHowToScreen");
    expect(open).toContain('if (howtoScreen.querySelector("iframe")) return');
    expect(open).toContain('frame.src = "./training.html"');
    expect(fnBody(menu, "closeHowToScreen")).toContain("frame.remove()");
    expect(methodBody(menu, "hide")).toContain("closeHowToScreen({ userDismissed: false, release: true })");
  });

  it("reserves Solo for the explicit finish action and closes training first", () => {
    const open = fnBody(menu, "openHowToScreen");
    const launch = open.slice(open.indexOf('frame.addEventListener("training-solo"'));
    expect(launch.indexOf("closeHowToScreen(")).toBeGreaterThan(0);
    expect(launch.indexOf('document.getElementById("cr-solo")?.click()')).toBeGreaterThan(launch.indexOf("closeHowToScreen("));
    expect(fnBody(menu, "closeHowToScreen")).not.toContain("cr-solo");
  });
});
