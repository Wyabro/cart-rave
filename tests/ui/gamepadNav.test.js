// @vitest-environment happy-dom
// Gamepad UI nav scoping + focus reclaim (RC bug-hunt 07-19, reported-not-fixed pair):
// (1) getFocusables was document-wide, so a pad could navigate to and click
//     buttons BEHIND an open overlay — including main-menu PLAY.
// (2) updateNav re-seized focus every idle frame whenever document.activeElement
//     was outside the focusables list (stole focus from the name-edit input).
// Also pinned here: the B-button back query is layer-scoped and no longer
// clicks hidden back buttons (old query hit the invisible customize back on
// the main menu, and used the dead `.cr-esc-resume` selector on pause).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { setInputMode, setUiMode } from "../../src/input.js";
import { initGamepadTextEntry, openGamepadTextEntry } from "../../src/ui/gamepadTextEntry.js";
import { wireStepper } from "../../src/ui/menuStepper.js";

const hapticRef = vi.hoisted(() => ({
  hapticMenuConfirm: vi.fn(),
  hapticMenuFocus: vi.fn(),
}));

// * Feed the nav loop a hand-built pad; the real input.js touches
// * navigator.getGamepads + the controls panel DOM.
const padRef = vi.hoisted(() => ({ pad: /** @type {any} */ (null) }));
vi.mock("../../src/input.js", () => ({
  getActiveGamepad: () => padRef.pad,
  setInputMode: vi.fn(),
  setUiMode: vi.fn(),
}));
vi.mock("../../src/haptics.js", () => hapticRef);

const BTN = { a: 0, b: 1, lb: 4, rb: 5, up: 12, down: 13, left: 14, right: 15 };

function makePad(pressed = [], axes = [0, 0]) {
  return {
    index: 4,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: 0 })),
    axes,
  };
}

// * Fixture mirrors the real ids/classes gamepadNav scopes and queries by.
// * #hud-note is focusable via tabindex but outside the nav selector set.
// * The .cr-join row mirrors index.html: an input + GO button nested in a
// * container that must stay out of the ring. The color row + range mirror the
// * customize screen (chips rebuilt via innerHTML on selection; hue is a bare
// * input[type=range], nudged by d-pad left/right).
// * Command and setup panels mirror index.html. Happy-dom's isElementVisible
// * polyfill only walks inline style.display === "none" — it ignores the
// * `hidden` attribute and stylesheets. For non-SOLO tests set
// * #cr-context-arena style.display = "none" (same open/closed contract as overlays).
const FIXTURE = `
<div id="cr-root">
  <nav id="cr-commandlist">
    <button class="cr-cmd" id="play-btn">PLAY</button>
    <button class="cr-cmd" id="customize-btn">CUSTOMIZE</button>
  <div class="cr-join" id="cr-join">
    <input class="cr-join-input" id="cr-join-code" data-gamepad-entry="room" type="text" name="room-code" placeholder="ROOM CODE" />
    <button class="cr-join-go" id="cr-join-go" type="button">GO</button>
  </div>
  <div id="cr-context-arena">
    <button class="cr-arena-page" id="cr-arena-prev" type="button" aria-label="Previous arena">◂</button>
    <button class="cr-arena-page" id="cr-arena-next" type="button" aria-label="Next arena">▸</button>
  </div>
  <div id="cr-diff-row">
    <button class="cr-diff-btn" id="cr-diff-easy" type="button">EASY</button>
    <button class="cr-diff-btn" id="cr-diff-hard" type="button">HARD</button>
  </div>
  </nav>
  <button id="cr-name-edit" data-gamepad-entry="name" type="button">EDIT NAME</button>
  <div id="hud-note" tabindex="0"></div>
  <input id="cr-name-input" style="display:none" />
</div>
<div id="cr-customize-screen" style="display:none">
  <button class="cr-overlay-back" id="cr-customize-back">BACK</button>
  <div id="color-row" role="radiogroup">
    <button id="chip-0" type="button" role="radio" aria-checked="true">RED</button>
    <button id="chip-1" type="button" role="radio" aria-checked="false">BLUE</button>
  </div>
  <input type="range" id="hue-slider" min="0" max="360" value="280" />
</div>
<div id="cr-settings-screen" style="display:none">
  <button class="cr-overlay-back" id="cr-settings-back">BACK</button>
  <button id="cr-settings-done">DONE</button>
</div>
<div id="esc-overlay" style="display:none">
  <button class="esc-btn esc-btn--resume" id="esc-resume">RESUME</button>
  <button id="esc-quit">QUIT</button>
</div>
<div id="hud">
  <button class="hud-mute-btn" id="hud-mute" type="button">MUTE</button>
</div>
<div class="hud-lobby" id="hud-lobby" style="display:none">
  <button class="hud-lobby-copy" id="lobby-copy" type="button">COPY</button>
  <button class="hud-lobby-btn hud-lobby-btn--ready" id="lobby-ready" type="button">READY</button>
  <button class="hud-lobby-btn" id="lobby-leave" type="button">LEAVE</button>
</div>
<div id="cr-gamepad-text-entry" style="display:none">
  <div id="cr-gamepad-text-title"></div><input id="cr-gamepad-text-value" type="text" />
  <p id="cr-gamepad-text-error" hidden></p><div id="cr-gamepad-text-keys"></div>
  <button data-gamepad-keyboard-action="backspace">DELETE</button>
  <button data-gamepad-keyboard-action="clear">CLEAR</button>
  <button data-gamepad-keyboard-action="submit">CONFIRM</button>
  <button data-gamepad-keyboard-action="cancel">CANCEL</button>
</div>
`;

let scheduled = [];
let frameNow = 0;

// Runs exactly one updateNav tick (the loop re-schedules itself each frame).
function frame(elapsedMs = 16) {
  frameNow += elapsedMs;
  const cbs = scheduled;
  scheduled = [];
  for (const cb of cbs) cb(frameNow);
}

// Rising edge + release so the next press edges again.
function press(button) {
  padRef.pad = makePad([button]);
  frame();
  padRef.pad = makePad();
  frame();
}

function idleFrames(n) {
  padRef.pad = makePad();
  for (let i = 0; i < n; i++) frame();
}

function show(id) {
  document.getElementById(id).style.display = "flex";
}

function hide(id) {
  document.getElementById(id).style.display = "none";
}

function clickSpy(id) {
  const spy = vi.fn();
  document.getElementById(id).addEventListener("click", spy);
  return spy;
}

function pressKey(code) {
  window.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true }));
}

/** @type {typeof import("../../src/ui/gamepadNav.js")} */
let navModule;

beforeEach(async () => {
  scheduled = [];
  frameNow = 0;
  padRef.pad = makePad();
  vi.mocked(setInputMode).mockClear();
  hapticRef.hapticMenuConfirm.mockClear();
  hapticRef.hapticMenuFocus.mockClear();
  vi.stubGlobal("requestAnimationFrame", (cb) => {
    scheduled.push(cb);
    return scheduled.length;
  });
  if (typeof globalThis.PointerEvent === "undefined") {
    // eslint-disable-next-line no-undef
    globalThis.PointerEvent = globalThis.MouseEvent;
  }

  // * happy-dom lacks Element.checkVisibility, and its zeroed layout would make
  // * the getBoundingClientRect fallback report everything invisible. Polyfill
  // * from inline display — the overlays' actual open/closed contract — so
  // * tests never depend on layout. (Zero rects also mean navigateSpatial
  // * always takes its linear DOM-order wrap fallback: down/right = +1.)
  Element.prototype.checkVisibility = function ({ checkOpacity = false } = {}) {
    for (let el = this; el; el = el.parentElement) {
      if (el.style && el.style.display === "none") return false;
      if (checkOpacity && el.style && el.style.opacity === "0") return false;
    }
    return true;
  };

  document.body.innerHTML = FIXTURE;
  initGamepadTextEntry();

  // * Module holds top-level nav state (navIndex, prevDpad, lastScope) and
  // * self-schedules rAF — fresh module per test, stepped manually via frame().
  vi.resetModules();
  navModule = await import("../../src/ui/gamepadNav.js");
  navModule.startGamepadUiNav();
});

afterEach(() => {
  // * Each test imports a fresh module instance but window.addEventListener persists
  // * across tests on the shared happy-dom window — undo the keydown listener or a later
  // * test's key press would also run this test's stale-closure handler.
  navModule?.__teardownGamepadUiNavForTest?.();
  vi.unstubAllGlobals();
  delete Element.prototype.checkVisibility;
  document.body.innerHTML = "";
});

describe("modal scoping", () => {
  it("keeps focus inside an open overlay — menu buttons behind it are unreachable", () => {
    show("cr-settings-screen");
    press(BTN.down);
    press(BTN.down);
    press(BTN.down);
    const active = document.activeElement;
    expect(active && active.closest("#cr-settings-screen")).toBeTruthy();
    expect(document.getElementById("play-btn").classList.contains("gamepad-focused")).toBe(false);
  });

  it("keeps the pad on PLAY ANYWAY while the graphics warning is mounted", () => {
    document.body.insertAdjacentHTML("beforeend",
      '<div id="cr-softgl-notice"><button id="software-play">PLAY ANYWAY</button></div>');
    const warning = clickSpy("software-play");
    const play = clickSpy("play-btn");
    press(BTN.down);
    press(BTN.a);
    expect(warning).toHaveBeenCalledOnce();
    expect(play).not.toHaveBeenCalled();
  });

  it("A press cannot click PLAY behind an open overlay", () => {
    show("cr-settings-screen");
    const playSpy = clickSpy("play-btn");
    const backSpy = clickSpy("cr-settings-back");
    press(BTN.down); // seed focus inside the overlay
    press(BTN.a);
    expect(backSpy).toHaveBeenCalledTimes(1);
    expect(playSpy).not.toHaveBeenCalled();
  });

  it("keeps Save, Load and Back inside the parked Break Room", () => {
    document.body.insertAdjacentHTML("beforeend", `
      <dialog id="cr-break-room" open data-saving-menu>
        <section data-save-panel>
          <button id="save-btn" data-save-game>Save game</button>
          <button id="load-btn" data-load-game>Load game</button>
        </section>
        <button id="room-back" data-action="back">Back</button>
      </dialog>`);
    const solo = clickSpy("play-btn");
    const save = clickSpy("save-btn");
    const load = clickSpy("load-btn");
    const back = clickSpy("room-back");
    document.getElementById("save-btn").focus();
    press(BTN.a);
    press(BTN.right);
    expect(document.activeElement.id).toBe("load-btn");
    press(BTN.a);
    press(BTN.b);
    expect(save).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledOnce();
    expect(back).toHaveBeenCalledOnce();
    expect(solo).not.toHaveBeenCalled();
  });

  it("keeps A, B and direction presses inside the open Shift Cup schedule", () => {
    document.body.insertAdjacentHTML("beforeend", `
      <dialog id="cr-cup-screen" open>
        <button id="cup-match">PLAY</button>
        <button id="cup-back" data-action="back">BACK</button>
      </dialog>`);
    const solo = clickSpy("play-btn");
    const match = clickSpy("cup-match");
    const back = clickSpy("cup-back");
    document.getElementById("cup-match").focus();
    press(BTN.a);
    expect(match).toHaveBeenCalledOnce();
    press(BTN.down);
    expect(document.activeElement.id).toBe("cup-back");
    press(BTN.b);
    expect(back).toHaveBeenCalledOnce();
    expect(solo).not.toHaveBeenCalled();
  });

  it("falls back to the whole document when no overlay is open", () => {
    press(BTN.down);
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
  });

  it("topmost layer wins when multiple overlays are open", () => {
    show("cr-settings-screen");
    show("esc-overlay");
    press(BTN.down);
    expect(document.activeElement).toBe(document.getElementById("esc-resume"));
  });

  it("reaches and activates a closed pause disclosure", () => {
    show("esc-overlay");
    const resume = document.getElementById("esc-resume");
    resume.insertAdjacentHTML("afterend", "<details><summary>Advanced</summary></details>");
    const summary = document.querySelector("#esc-overlay summary");
    const clicked = vi.fn();
    summary.addEventListener("click", clicked);
    resume.focus();
    press(BTN.down);
    expect(document.activeElement).toBe(summary);
    press(BTN.a);
    expect(clicked).toHaveBeenCalledOnce();
  });

  it("paints the controller ring on pause's pre-focused RESUME button", () => {
    show("esc-overlay");
    const resume = document.getElementById("esc-resume");
    resume.style.opacity = "0"; // Real pause entrance state before its fade completes.
    resume.focus();
    frame();
    expect(resume.classList.contains("gamepad-focused")).toBe(true);
  });
});

describe("friends lobby scoping", () => {
  // * happy-dom checkVisibility ignores [hidden]. Show the lobby with inline
  // * display (same helper as overlays). Do not flip only the hidden attribute.
  it("keeps Down inside a shown .hud-lobby", () => {
    show("hud-lobby");
    press(BTN.down);
    press(BTN.down);
    press(BTN.down);
    press(BTN.down);
    const active = document.activeElement;
    expect(active && active.closest(".hud-lobby")).toBeTruthy();
    expect(document.getElementById("play-btn").classList.contains("gamepad-focused")).toBe(false);
  });

  it("never focuses a mute button outside the lobby", () => {
    show("hud-lobby");
    press(BTN.down);
    press(BTN.down);
    press(BTN.down);
    press(BTN.down);
    press(BTN.down);
    expect(document.getElementById("hud-mute").classList.contains("gamepad-focused")).toBe(false);
    expect(document.activeElement).not.toBe(document.getElementById("hud-mute"));
  });

  it("first Down from no focus only seeds one lobby control", () => {
    show("hud-lobby");
    expect(document.activeElement).toBe(document.body);
    press(BTN.down);
    expect(document.activeElement).toBe(document.getElementById("lobby-copy"));
    expect(document.getElementById("lobby-ready").classList.contains("gamepad-focused")).toBe(false);
    expect(document.getElementById("lobby-leave").classList.contains("gamepad-focused")).toBe(false);
  });

  it("keeps hold-repeat when the game loop re-asserts UI-active every frame", () => {
    show("hud-lobby");
    press(BTN.down); // seed → COPY
    padRef.pad = makePad([BTN.down]);
    navModule.setGamepadUiActive(true);
    frame();
    expect(document.activeElement).toBe(document.getElementById("lobby-ready"));
    navModule.setGamepadUiActive(true);
    frame(299);
    expect(document.activeElement).toBe(document.getElementById("lobby-ready"));
    navModule.setGamepadUiActive(true);
    frame(1);
    expect(document.activeElement).toBe(document.getElementById("lobby-leave"));
    navModule.setGamepadUiActive(true);
    frame(100);
    expect(document.activeElement).toBe(document.getElementById("lobby-copy"));
  });
});

describe("controller-only menu feedback", () => {
  it("gives a soft pulse when gamepad navigation focuses a menu control", () => {
    press(BTN.down);
    expect(hapticRef.hapticMenuFocus).toHaveBeenCalledWith(4);
  });

  it("gives a confirm pulse for an A-button click", () => {
    press(BTN.down);
    press(BTN.a);
    expect(hapticRef.hapticMenuConfirm).toHaveBeenCalledWith(4);
  });

  it("does not create menu feedback from keyboard navigation", () => {
    pressKey("ArrowDown");
    expect(hapticRef.hapticMenuFocus).not.toHaveBeenCalled();
    expect(hapticRef.hapticMenuConfirm).not.toHaveBeenCalled();
  });
});

describe("held controller menu navigation", () => {
  it("keeps Up on the command list when Solo has focus", () => {
    document.getElementById("play-btn").focus();
    press(BTN.up);
    expect(document.activeElement.id).toBe("cr-diff-hard");
  });

  it("uses the first direction on the virtual keys and X to delete", () => {
    openGamepadTextEntry({ title: "NAME", value: "AB", maxLength: 8, onSubmit: () => true });
    press(BTN.right);
    expect(document.activeElement.dataset.gamepadKeyboardKey).toBe("W");
    press(2);
    expect(document.getElementById("cr-gamepad-text-value").value).toBe("A");
    press(BTN.b);
  });

  it("adjusts a Solo trial without leaving the selector", () => {
    const select = document.createElement("select");
    select.innerHTML = "<option>Standard</option><option>Trial</option>";
    document.getElementById("cr-root").append(select);
    const change = vi.fn();
    select.onchange = change;
    select.focus();
    press(BTN.right);
    expect(select.selectedIndex).toBe(1);
    press(BTN.a);
    expect(select.selectedIndex).toBe(0);
    expect(change).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(select);
  });

  it("repeats on custom paint and pages Locker stations without paging arenas", () => {
    show("cr-customize-screen");
    const locker = document.getElementById("cr-customize-screen");
    locker.insertAdjacentHTML("beforeend", '<button data-station="locker" aria-pressed="true">Cart</button><button data-station="staff">Staff</button>');
    const hue = document.getElementById("hue-slider");
    hue.id = "cr-custom-hue-slider";
    const repeat = [];
    hue.onkeydown = e => repeat.push(e.repeat);
    hue.focus();
    padRef.pad = makePad([BTN.right]);
    frame();
    frame(310);
    expect(repeat).toEqual([false, true]);
    const arena = clickSpy("cr-arena-next");
    press(BTN.rb);
    expect(document.activeElement.dataset.station).toBe("staff");
    expect(arena).not.toHaveBeenCalled();
  });

  it("applies the LT/RT trigger deadzone (> 0.08) for Locker camera zoom and input-mode switching", () => {
    show("cr-customize-screen");
    const locker = document.getElementById("cr-customize-screen");
    const events = [];
    locker.addEventListener("locker-camera", (event) => events.push(/** @type {CustomEvent} */ (event).detail));

    const padWithTriggers = (lt, rt) => {
      const pad = makePad();
      pad.buttons[6] = { pressed: false, value: lt };
      pad.buttons[7] = { pressed: false, value: rt };
      return pad;
    };

    // Resting analog noise at or below 0.08 must not zoom or flip input mode.
    padRef.pad = padWithTriggers(0.05, 0.08);
    frame();
    expect(events.at(-1).zoom).toBe(0);
    expect(setInputMode).not.toHaveBeenCalled();

    // Deliberate RT pull (> 0.08) zooms in and switches to gamepad mode.
    padRef.pad = padWithTriggers(0.04, 0.4);
    frame();
    expect(events.at(-1).zoom).toBeCloseTo(0.4);
    expect(setInputMode).toHaveBeenCalledWith("gamepad");

    // Deliberate LT pull (> 0.08) zooms out.
    vi.mocked(setInputMode).mockClear();
    padRef.pad = padWithTriggers(0.25, 0);
    frame();
    expect(events.at(-1).zoom).toBeCloseTo(-0.25);
    expect(setInputMode).toHaveBeenCalledWith("gamepad");
  });

  it("leaves the pad to the mounted training frame", () => {
    document.body.insertAdjacentHTML("beforeend", '<div id="cr-howto-screen" style="display:flex"><button id="cr-howto-back">Menu</button><iframe></iframe></div>');
    const back = clickSpy("cr-howto-back");
    press(BTN.rb);
    press(BTN.a);
    expect(back).not.toHaveBeenCalled();
  });

  it("moves immediately, waits 300 ms, then repeats every 100 ms", () => {
    show("cr-settings-screen");
    press(BTN.down); // seed → BACK
    padRef.pad = makePad([BTN.down]);
    frame();
    expect(document.activeElement).toBe(document.getElementById("cr-settings-done"));
    frame(299);
    expect(document.activeElement).toBe(document.getElementById("cr-settings-done"));
    frame(1);
    expect(document.activeElement).toBe(document.getElementById("cr-settings-back"));
    frame(100);
    expect(document.activeElement).toBe(document.getElementById("cr-settings-done"));
  });

  it("resolves a diagonal stick to one strongest-axis move", () => {
    show("cr-settings-screen");
    press(BTN.down); // seed → BACK
    padRef.pad = makePad([], [0.9, 0.8]);
    frame();
    expect(document.activeElement).toBe(document.getElementById("cr-settings-done"));
    expect(hapticRef.hapticMenuFocus).toHaveBeenCalledTimes(1);
  });

  it("limits held-focus haptics to one pulse every 200 ms", () => {
    show("cr-settings-screen");
    press(BTN.down); // seed → BACK
    hapticRef.hapticMenuFocus.mockClear();
    padRef.pad = makePad([BTN.down]);
    frame(); // → DONE; focus pulse is within 200 ms of the seed pulse
    frame(300); // → BACK; pulse is allowed after the interval
    expect(hapticRef.hapticMenuFocus).toHaveBeenCalledTimes(1);
  });

  it("keeps a held stick direction through the drift band", () => {
    show("cr-settings-screen");
    press(BTN.down); // seed → BACK
    padRef.pad = makePad([], [0.6, 0]);
    frame();
    expect(document.activeElement).toBe(document.getElementById("cr-settings-done"));
    padRef.pad = makePad([], [0.4, 0]); // below enter, above release
    frame(299);
    expect(document.activeElement).toBe(document.getElementById("cr-settings-done"));
    frame(1);
    expect(document.activeElement).toBe(document.getElementById("cr-settings-back"));
  });

  it("resets the hold when an overlay becomes the active nav scope", () => {
    press(BTN.down); // seed → PLAY
    padRef.pad = makePad([BTN.down]);
    frame(); // → CUSTOMIZE
    show("cr-settings-screen");
    frame();
    expect(document.activeElement).toBe(document.getElementById("cr-settings-back"));
    frame(299);
    expect(document.activeElement).toBe(document.getElementById("cr-settings-back"));
  });

  it("resets the hold on a real UI-active off then on", () => {
    show("cr-settings-screen");
    press(BTN.down); // seed → BACK
    padRef.pad = makePad([BTN.down]);
    frame();
    expect(document.activeElement).toBe(document.getElementById("cr-settings-done"));
    navModule.setGamepadUiActive(false);
    navModule.setGamepadUiActive(true);
    padRef.pad = makePad([BTN.down]);
    frame();
    expect(document.activeElement).toBe(document.getElementById("cr-settings-back"));
    frame(299);
    expect(document.activeElement).toBe(document.getElementById("cr-settings-back"));
  });
});

describe("B button", () => {
  it("clicks the open overlay's own back button, not another layer's", () => {
    show("cr-settings-screen");
    const settingsBack = clickSpy("cr-settings-back");
    const customizeBack = clickSpy("cr-customize-back");
    press(BTN.b);
    expect(settingsBack).toHaveBeenCalledTimes(1);
    expect(customizeBack).not.toHaveBeenCalled();
  });

  it("clicks RESUME on the pause overlay (old .cr-esc-resume selector was dead)", () => {
    show("esc-overlay");
    document.getElementById("esc-resume").style.opacity = "0";
    const resumeSpy = clickSpy("esc-resume");
    press(BTN.b);
    expect(resumeSpy).toHaveBeenCalledTimes(1);
  });

  it("dispatches Escape on the main menu instead of clicking a hidden back button", () => {
    const customizeBack = clickSpy("cr-customize-back");
    const keys = [];
    window.addEventListener("keydown", (e) => keys.push(e.key));
    press(BTN.b);
    expect(customizeBack).not.toHaveBeenCalled();
    expect(keys).toEqual(["Escape"]);
  });
});

describe("direct-entry targets", () => {
  it("A opens the real-input dialog from the selected pencil", () => {
    const pencil = document.getElementById("cr-name-edit");
    const normalClick = clickSpy("cr-name-edit");
    pencil.addEventListener("cartrave:gamepad-activate", (event) => {
      event.preventDefault();
      openGamepadTextEntry({ title: "CHANGE NAME", value: "Cart", maxLength: 12, onSubmit: () => true });
    });
    pencil.focus();
    press(BTN.a);
    expect(document.getElementById("cr-gamepad-text-entry").style.display).toBe("flex");
    expect(document.activeElement).toBe(document.getElementById("cr-gamepad-text-value"));
    expect(normalClick).not.toHaveBeenCalled();
    press(BTN.b);
    expect(document.getElementById("cr-gamepad-text-entry").style.display).toBe("none");
    expect(document.activeElement).toBe(pencil);
  });

  it("keeps GO out of the ring while the marked room field remains a controller target", () => {
    press(BTN.down); // → CUSTOMIZE (join row skipped)
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
    expect(document.getElementById("cr-join-go").classList.contains("gamepad-focused")).toBe(false);
    expect(document.getElementById("cr-join-code").classList.contains("gamepad-focused")).toBe(false);
  });

  it("keyboard arrows still skip GO", () => {
    pressKey("ArrowDown");
    pressKey("ArrowDown");
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
    expect(document.getElementById("cr-join-go").classList.contains("gamepad-focused")).toBe(false);
  });

  it("a visible text input is not a nav stop either", () => {
    const input = document.getElementById("cr-name-input");
    input.style.display = "";
    press(BTN.down); // → CUSTOMIZE (name input skipped)
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
  });

  it("A opens the real-input dialog from the selected room-code field", () => {
    const room = document.getElementById("cr-join-code");
    const normalClick = clickSpy("cr-join-code");
    room.addEventListener("cartrave:gamepad-activate", (event) => {
      event.preventDefault();
      openGamepadTextEntry({ title: "FRIEND CODE", value: "", maxLength: 16, onSubmit: () => true });
    });
    room.focus();
    press(BTN.a);
    const dialog = document.getElementById("cr-gamepad-text-entry");
    const value = document.getElementById("cr-gamepad-text-value");
    expect(dialog.style.display).toBe("flex");
    expect(value.tagName).toBe("INPUT");
    expect(document.activeElement).toBe(value);
    expect(normalClick).not.toHaveBeenCalled();
    press(BTN.down);
    press(BTN.a);
    expect(value.value).toBe("Q");
    press(BTN.b);
    expect(dialog.style.display).toBe("none");
    expect(document.activeElement).toBe(room);
  });
});

describe("range sliders stay in the ring and nudge on left/right", () => {
  it("d-pad left/right nudges a focused range instead of navigating away", () => {
    show("cr-customize-screen");
    press(BTN.down); // seed → BACK
    press(BTN.down); // → chip-0
    press(BTN.down); // → chip-1
    press(BTN.down); // → hue-slider
    expect(document.activeElement).toBe(document.getElementById("hue-slider"));
    const keys = [];
    document.getElementById("hue-slider").addEventListener("keydown", (e) => keys.push(e.key));
    press(BTN.right);
    press(BTN.left);
    expect(keys).toEqual(["ArrowRight", "ArrowLeft"]);
    expect(document.activeElement).toBe(document.getElementById("hue-slider"));
  });

  it("does not repeat a held left/right slider nudge", () => {
    show("cr-customize-screen");
    press(BTN.down); // seed → BACK
    press(BTN.down); // → chip-0
    press(BTN.down); // → chip-1
    press(BTN.down); // → hue-slider
    const keys = [];
    document.getElementById("hue-slider").addEventListener("keydown", (e) => keys.push(e.key));
    padRef.pad = makePad([BTN.right]);
    frame();
    frame(300);
    frame(100);
    expect(keys).toEqual(["ArrowRight"]);
    expect(document.activeElement).toBe(document.getElementById("hue-slider"));
  });
});

describe("ring re-seed after the focused node is rebuilt away", () => {
  it("re-seeds the ring to the rebuilt chip on the next idle frame; next press navigates", () => {
    show("cr-customize-screen");
    press(BTN.down); // seed → BACK (navIndex 0)
    press(BTN.down); // → chip-0 (navIndex 1)
    expect(document.activeElement).toBe(document.getElementById("chip-0"));
    // * Simulate a chip select: the row rebuilds via innerHTML and the browser
    // * parks focus on body because the focused node was removed.
    document.getElementById("color-row").innerHTML =
      '<button id="chip-0" type="button" role="radio" aria-checked="true">RED</button>' +
      '<button id="chip-1" type="button" role="radio" aria-checked="false">BLUE</button>';
    document.body.focus();
    idleFrames(2);
    expect(document.activeElement).toBe(document.getElementById("chip-0"));
    expect(document.getElementById("chip-0").classList.contains("gamepad-focused")).toBe(true);
    // * The next press navigates — it is not eaten re-seeding the ring.
    press(BTN.down);
    expect(document.activeElement).toBe(document.getElementById("chip-1"));
  });

  it("prefers the row's active chip over a stale out-of-range navIndex", () => {
    show("cr-customize-screen");
    press(BTN.down); // seed → BACK
    press(BTN.down); // → chip-0
    press(BTN.down); // → chip-1 (navIndex 2)
    // * Tab switch: the row is replaced by a single active chip.
    document.getElementById("color-row").innerHTML =
      '<button id="chip-new" type="button" role="radio" aria-checked="true">NEW</button>';
    document.body.focus();
    idleFrames(2);
    // * navIndex 2 is out of range for [BACK, chip-new] — a naive clamp would
    // * land on BACK; the active chip in the focused row must win.
    expect(document.activeElement).toBe(document.getElementById("chip-new"));
  });

  it("does not re-seed when focus left the ring but the node is still connected", () => {
    press(BTN.down); // → CUSTOMIZE (ring on customize-btn)
    document.body.focus(); // mouse click on empty chrome
    idleFrames(3);
    // * The ring stays visual but focus is not stolen back from the root.
    expect(document.getElementById("customize-btn").classList.contains("gamepad-focused")).toBe(true);
    expect(document.activeElement).not.toBe(document.getElementById("customize-btn"));
  });
});

describe("focus re-yank", () => {
  it("never steals focus on idle frames while a pad is connected", () => {
    const note = document.getElementById("hud-note");
    note.focus();
    idleFrames(5);
    expect(document.activeElement).toBe(note);
  });

  it("leaves the name-edit input alone while it is visible and focused", () => {
    const input = document.getElementById("cr-name-input");
    input.style.display = "";
    input.focus();
    idleFrames(5);
    expect(document.activeElement).toBe(input);
  });

  it("a press after lost focus performs its requested main-menu move", () => {
    document.getElementById("hud-note").focus();
    press(BTN.down);
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
  });

  it("restores the remembered navIndex within the same scope", () => {
    press(BTN.down); // → CUSTOMIZE
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
    document.getElementById("hud-note").focus();
    idleFrames(3);
    press(BTN.down); // reclaim CUSTOMIZE, then move once → room code
    expect(document.activeElement).toBe(document.getElementById("cr-join-code"));
  });

  it("resets stale navIndex when the scope layer changes", () => {
    press(BTN.down); // menu navIndex now 1 (CUSTOMIZE)
    show("cr-settings-screen");
    press(BTN.down); // scope change → seed from index 0 inside settings
    expect(document.activeElement).toBe(document.getElementById("cr-settings-back"));
    hide("cr-settings-screen");
    press(BTN.down); // back to document scope uses commands panel
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
  });
});

// * INPUT-KB-1: arrow keys had zero menu-navigation effect before this — only native Tab
// * order worked. These pin the keyboard path onto the same engine the gamepad tests above
// * already cover (scoping, seed-on-first-press, focus re-yank), so only the
// * keyboard-specific wiring (gating, preventDefault, typing targets) needs its own cases.
describe("LB/RB arena paging", () => {
  it("RB advances the visible arena pager without moving main-menu focus", () => {
    const prevSpy = clickSpy("cr-arena-prev");
    const nextSpy = clickSpy("cr-arena-next");
    press(BTN.rb);
    expect(document.activeElement).toBe(document.body);
    expect(prevSpy).not.toHaveBeenCalled();
    expect(nextSpy).toHaveBeenCalledTimes(1);
  });

  it("LB pages back through the visible arena pager", () => {
    const prevSpy = clickSpy("cr-arena-prev");
    press(BTN.lb);
    expect(prevSpy).toHaveBeenCalledTimes(1);
  });

  it("D-pad reaches setup controls through the normal main-menu ring", () => {
    press(BTN.down);
    press(BTN.down);
    press(BTN.down);
    expect(document.activeElement).toBe(document.getElementById("cr-arena-prev"));
  });

  it("walks the menu column in order past a narrow room-code field", () => {
    const code = document.getElementById("cr-join-code");
    code.getBoundingClientRect = () => new DOMRect(0, 90, 40, 20);
    document.getElementById("customize-btn").getBoundingClientRect = () => new DOMRect(0, 40, 400, 40);
    document.getElementById("cr-arena-prev").getBoundingClientRect = () => new DOMRect(0, 120, 400, 40);
    press(BTN.down);
    press(BTN.down);
    expect(document.activeElement).toBe(code);
  });

  it("held bumper pages one arena only (rising edge)", () => {
    const nextSpy = clickSpy("cr-arena-next");
    padRef.pad = makePad([BTN.rb]);
    frame();
    padRef.pad = makePad([BTN.rb]);
    frame();
    padRef.pad = makePad();
    frame();
    expect(nextSpy).toHaveBeenCalledTimes(1);
  });

  it("does not page arenas while an overlay owns the nav scope", () => {
    show("cr-settings-screen");
    const prevSpy = clickSpy("cr-arena-prev");
    const nextSpy = clickSpy("cr-arena-next");
    press(BTN.lb);
    press(BTN.rb);
    expect(prevSpy).not.toHaveBeenCalled();
    expect(nextSpy).not.toHaveBeenCalled();
  });

  it("moves .gamepad-focused cleanly to the newly selected Settings tab on LB/RB", () => {
    show("cr-settings-screen");
    const settings = document.getElementById("cr-settings-screen");
    settings.insertAdjacentHTML("afterbegin", `
      <div role="tablist">
        <button id="tab-audio" role="tab" aria-selected="true">AUDIO</button>
        <button id="tab-graphics" role="tab" aria-selected="false">GRAPHICS</button>
      </div>`);
    const tabs = [...settings.querySelectorAll('[role="tab"]')];
    for (const tab of tabs) {
      tab.addEventListener("click", () => {
        for (const other of tabs) other.setAttribute("aria-selected", String(other === tab));
      });
    }
    const audioTab = document.getElementById("tab-audio");
    const gfxTab = document.getElementById("tab-graphics");
    press(BTN.down); // seed .gamepad-focused on first focusable (tab-audio)
    expect(audioTab.classList.contains("gamepad-focused")).toBe(true);

    press(BTN.rb);
    expect(gfxTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(gfxTab);
    expect(gfxTab.classList.contains("gamepad-focused")).toBe(true);
    expect(audioTab.classList.contains("gamepad-focused")).toBe(false);

    press(BTN.lb);
    expect(audioTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(audioTab);
    expect(audioTab.classList.contains("gamepad-focused")).toBe(true);
    expect(gfxTab.classList.contains("gamepad-focused")).toBe(false);
  });

  it("does not page when match setup is hidden (Quickplay)", () => {
    // * A1: polyfill only sees inline display:none — wrap.hidden = true would NOT hide.
    document.getElementById("cr-context-arena").style.display = "none";
    document.getElementById("cr-diff-row").style.display = "none";
    const active = document.activeElement;
    press(BTN.lb);
    press(BTN.rb);
    expect(document.activeElement).toBe(active);
  });

  it("LB alone flips input mode to gamepad from the nav loop", () => {
    press(BTN.lb);
    expect(setInputMode).toHaveBeenCalledWith("gamepad");
  });

  it("RB alone flips input mode to gamepad from the nav loop", () => {
    press(BTN.rb);
    expect(setInputMode).toHaveBeenCalledWith("gamepad");
  });

  it("LB/RB on a wireStepper #cr-step-arena keeps focus and navIndex on PLAY and FRIENDS", () => {
    document.getElementById("cr-context-arena").outerHTML = `
      <div class="cr-step" id="cr-step-arena" role="slider" tabindex="0">
        <button type="button" id="cr-arena-prev" data-step="-1" data-nav-skip="1" tabindex="-1">◂</button>
        <span class="cr-step-val">SUNDIAL</span>
        <button type="button" id="cr-arena-next" data-step="1" data-nav-skip="1" tabindex="-1">▸</button>
      </div>`;
    const friendsBtn = document.createElement("button");
    friendsBtn.className = "cr-cmd";
    friendsBtn.id = "friends-btn";
    friendsBtn.textContent = "FRIENDS";
    const playBtn = document.getElementById("play-btn");
    playBtn.insertAdjacentElement("afterend", friendsBtn);

    const step = vi.fn();
    const arenaRow = document.getElementById("cr-step-arena");
    wireStepper(arenaRow, step);

    // Seed gamepad ring onto PLAY (index 0).
    pressKey("ArrowDown");
    expect(document.activeElement).toBe(playBtn);
    expect(playBtn.classList.contains("gamepad-focused")).toBe(true);

    press(BTN.rb);
    press(BTN.lb);
    expect(step.mock.calls.map(([dir]) => dir)).toEqual([1, -1]);
    expect(document.activeElement).toBe(playBtn);
    expect(playBtn.classList.contains("gamepad-focused")).toBe(true);
    expect(arenaRow.classList.contains("gamepad-focused")).toBe(false);

    // D-pad Down advances from PLAY → FRIENDS (navIndex did not desync to #cr-step-arena).
    press(BTN.down);
    expect(document.activeElement).toBe(friendsBtn);
    expect(friendsBtn.classList.contains("gamepad-focused")).toBe(true);

    press(BTN.rb);
    press(BTN.lb);
    expect(step.mock.calls.map(([dir]) => dir)).toEqual([1, -1, 1, -1]);
    expect(document.activeElement).toBe(friendsBtn);
    expect(friendsBtn.classList.contains("gamepad-focused")).toBe(true);
  });

});

describe("keyboard arrow-key navigation", () => {
  it("changes gameplay suppression and navigation together", () => {
    navModule.setGamepadUiActive(false);
    expect(setUiMode).toHaveBeenCalledWith(false);
    const inactive = new KeyboardEvent("keydown", { code: "ArrowDown", bubbles: true, cancelable: true });
    window.dispatchEvent(inactive);
    expect(inactive.defaultPrevented).toBe(false);

    navModule.setGamepadUiActive(true);
    expect(setUiMode).toHaveBeenLastCalledWith(true);
    pressKey("ArrowDown");
    expect(document.activeElement).toBe(document.getElementById("play-btn"));
  });

  it("ArrowDown seeds focus, a second ArrowDown navigates to the next control", () => {
    pressKey("ArrowDown");
    expect(document.activeElement).toBe(document.getElementById("play-btn"));
    pressKey("ArrowDown");
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
  });

  it("respects overlay scoping exactly like the gamepad path", () => {
    show("cr-settings-screen");
    pressKey("ArrowDown");
    const active = document.activeElement;
    expect(active && active.closest("#cr-settings-screen")).toBeTruthy();
    expect(document.getElementById("play-btn").classList.contains("gamepad-focused")).toBe(false);
  });

  it("does nothing while nav is inactive (driving) and does not preventDefault", () => {
    navModule.setGamepadNavActive(false);
    const evt = new KeyboardEvent("keydown", { code: "ArrowDown", bubbles: true, cancelable: true });
    window.dispatchEvent(evt);
    expect(document.activeElement).not.toBe(document.getElementById("play-btn"));
    expect(evt.defaultPrevented).toBe(false);
  });

  it("Arrow keys leave the room-code field instead of trapping focus", () => {
    const input = document.getElementById("cr-join-code");
    input.focus();
    pressKey("ArrowDown");
    expect(document.activeElement).not.toBe(input);
    expect(document.activeElement).toBeTruthy();
  });

  it("WASD types in the room-code field and does not navigate", () => {
    const input = document.getElementById("cr-join-code");
    input.focus();
    const evt = new KeyboardEvent("keydown", { code: "KeyS", key: "s", bubbles: true, cancelable: true });
    window.dispatchEvent(evt);
    expect(document.activeElement).toBe(input);
    expect(evt.defaultPrevented).toBe(false);
  });

  it("WASD navigates the same ring as arrows when not typing", () => {
    pressKey("KeyS");
    expect(document.activeElement).toBe(document.getElementById("play-btn"));
    pressKey("KeyS");
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
  });

  it("non-movement letters are ignored (no preventDefault)", () => {
    const evt = new KeyboardEvent("keydown", { code: "KeyM", bubbles: true, cancelable: true });
    window.dispatchEvent(evt);
    expect(evt.defaultPrevented).toBe(false);
  });

  it("gamepad presses and keyboard presses share the same navIndex/focus state", () => {
    pressKey("ArrowDown"); // seed → PLAY
    press(BTN.down); // gamepad continues commands panel → CUSTOMIZE
    expect(document.activeElement).toBe(document.getElementById("customize-btn"));
  });
});
