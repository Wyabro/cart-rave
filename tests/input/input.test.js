// @vitest-environment happy-dom
// input.js — keyboard axis UI-mode parity + digital-to-analog ease (INPUT-KB-1).
//
// UI-mode parity: gamepad driving axis was already zeroed by setUiMode(true) (main.js
// isUiActive, e.g. MP ESC pause where round physics keeps stepping) so a controller can't
// steer while a menu is open. Keyboard had no equivalent — holding W/A/S/D kept driving the
// cart in the background.
//
// Steering ramps up over 70 ms and releases over 50 ms. Throttle releases
// immediately so the physics step can coast. Clamp each elapsed step to 50 ms.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { requestHop, consumeHopRequest, resumeSteeringAfterRespawn, setupInput, getAxis, getLastForwardAxis, setUiMode, __pollGamepadForTest, __resetInputAxisEaseForTest } from "../../src/input.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import * as touch from "../../src/touchControls.js";

const ATTACK_S = 0.07;
const RELEASE_S = 0.05;
const STEP_MS = 10;

function keydown(code) {
  window.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true }));
}

function keyup(code) {
  window.dispatchEvent(new KeyboardEvent("keyup", { code, bubbles: true, cancelable: true }));
}

let mockNowMs = 0;

/** One getAxis() read after advancing the mocked clock by `ms` (default: one frame step). */
function tick(ms = STEP_MS) {
  mockNowMs += ms;
  return getAxis();
}

/** Repeated small-step reads totalling `ms`, matching real per-frame calling cadence. */
function settle(ms) {
  let result;
  let remaining = ms;
  while (remaining > 0) {
    const step = Math.min(STEP_MS, remaining);
    result = tick(step);
    remaining -= step;
  }
  return result;
}

describe("input.js getAxis", () => {
  beforeEach(() => {
    mockNowMs = 0;
    vi.spyOn(performance, "now").mockImplementation(() => mockNowMs);
    __resetInputAxisEaseForTest();
    setupInput(null, undefined, undefined, undefined, undefined);
    setUiMode(false);
    tick(0); // establish a lastAxisEaseMs baseline so the first real tick has a real dt
  });

  it.each([["KeyA", 1], ["KeyD", -1]])("seeds %s only for an accepted hop", (key, sign) => {
    keydown(key);
    expect(Math.abs(tick(2).turn)).toBeLessThan(0.1);
    requestHop();
    expect(tick(0).turn * sign).toBeGreaterThanOrEqual(0.1);
    expect(tick(2).turn * sign).toBeLessThan(0.3);
    expect(settle(80).turn).toBe(sign);
    consumeHopRequest();
  });

  afterEach(() => {
    keyup("KeyW");
    keyup("KeyS");
    keyup("KeyA");
    keyup("KeyD");
    setUiMode(false);
    Reflect.deleteProperty(navigator, "getGamepads");
    vi.restoreAllMocks();
  });

  describe("held steering on respawn", () => {
    afterEach(() => setUiMode(true));

    it.each([["KeyA", 1], ["KeyD", -1]])("clears the ramp then restores %s", (key, sign) => {
      keydown("KeyW");
      keydown(key);
      const normal = settle(200);
      resumeSteeringAfterRespawn();
      expect(Math.abs(getAxis().turn)).toBe(0);
      expect(settle(1300).forward).toBe(normal.forward);
      expect(settle(175).turn).toBeCloseTo(sign * 0.5);
      expect(settle(175)).toEqual(normal);
    });

    it.each(["KeyA", "KeyD"])("allows fresh %s immediately after releasing right", key => {
      keydown("KeyW");
      keydown("KeyD");
      settle(200);
      resumeSteeringAfterRespawn();
      settle(100);
      keyup("KeyD");
      keydown(key);
      expect(settle(80).turn).toBe(key === "KeyA" ? 1 : -1);
    });

    it("preserves Space on buttons and blocks hops in menus", () => {
      const hop = vi.fn();
      setupInput(null, undefined, undefined, hop);
      const button = document.body.appendChild(document.createElement("button"));
      const e = new KeyboardEvent("keydown", { code: "Space", bubbles: true, cancelable: true });
      button.dispatchEvent(e);
      button.remove();
      expect(e.defaultPrevented).toBe(false);
      setUiMode(true);
      keydown("Space");
      expect(hop).not.toHaveBeenCalled();
      setUiMode(false);
      keydown("Space");
      expect(hop).toHaveBeenCalledOnce();
    });

    it("leaves new steering alone on a straight respawn", () => {
      keydown("KeyW");
      settle(200);
      resumeSteeringAfterRespawn();
      keydown("KeyD");
      expect(settle(80).turn).toBe(-1);
    });

    it("allows immediate touch steering and reversal and preserves boost", () => {
      const stick = vi.spyOn(touch, "getTouchAxis").mockReturnValue({ forward: 1, turn: 0.8 });
      vi.spyOn(touch, "isJoystickActive").mockReturnValue(true);
      vi.spyOn(touch, "isBoostHeld").mockReturnValue(true);
      resumeSteeringAfterRespawn();
      expect(tick()).toEqual({ forward: 1, turn: 0.8, boostHeld: true });
      stick.mockReturnValue({ forward: 1, turn: -0.5 });
      expect(tick().turn).toBe(-0.5);
    });
  });

  describe("turn sensitivity", () => {
    it("starts steering on the hop frame at minimum sensitivity", () => {
      settingsStore.getState().setTurnSensitivity(50);
      keydown("KeyA");
      requestHop();
      expect(tick(0).turn).toBeGreaterThanOrEqual(0.1);
      consumeHopRequest();
    });

    afterEach(() => settingsStore.getState().setTurnSensitivity(100));

    it.each([["KeyA", 1], ["KeyD", -1]])("scales only steering for %s and restores full lock", (key, sign) => {
      expect(settingsStore.getState().turnSensitivity).toBe(100);
      keydown("KeyW");
      keydown(key);
      const normal = settle(200);
      expect(normal.turn).toBe(sign);
      for (const pct of [50, 65, 80, 95]) {
        settingsStore.getState().setTurnSensitivity(pct);
        expect(tick()).toEqual({ ...normal, turn: sign * pct / 100 });
      }
      settingsStore.getState().setTurnSensitivity(100);
      expect(tick()).toEqual(normal);
    });

    it("scales the selected touch axis once, leaving throttle and boost alone", () => {
      vi.spyOn(touch, "getTouchAxis").mockReturnValue({ forward: 0.75, turn: -0.5 });
      vi.spyOn(touch, "isJoystickActive").mockReturnValue(true);
      vi.spyOn(touch, "isBoostHeld").mockReturnValue(true);
      settingsStore.getState().setTurnSensitivity(65);
      expect(tick()).toEqual({ forward: 0.75, turn: -0.325, boostHeld: true });
      setUiMode(true);
      expect(tick()).toEqual({ forward: 0, turn: 0, boostHeld: false });
    });
  });

  describe("UI-mode parity with gamepad", () => {
    it("zeroes the keyboard axis while UI-active, even with keys still held", () => {
      keydown("KeyW");
      keydown("KeyA");
      settle(300);
      expect(tick().forward).toBe(1);

      setUiMode(true);
      expect(tick().forward).toBe(0);
      expect(tick().turn).toBe(0);
    });

    it("suppresses held boost while UI-active and requires a fresh keyboard press", () => {
      const onBoost = vi.fn();
      const input = setupInput(null, undefined, undefined, undefined, onBoost);
      keydown("ShiftLeft");
      expect(input.isNitroHeld()).toBe(true);
      setUiMode(true);
      expect(getAxis().boostHeld).toBe(false);
      expect(input.isNitroHeld()).toBe(false);

      keydown("ShiftLeft");
      expect(input.isNitroHeld()).toBe(false);
      setUiMode(false);
      expect(input.isNitroHeld()).toBe(false);
      keyup("ShiftLeft");
      keydown("ShiftLeft");
      expect(input.isNitroHeld()).toBe(true);
    });

    it("does not turn the B press used to back out into a boost", () => {
      let pressed = true;
      Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => ([{
        index: 0,
        axes: [0, 0],
        buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: index === 1 && pressed, value: 0 })),
      }]) });
      const onBoost = vi.fn();
      setupInput(null, undefined, undefined, undefined, onBoost);

      setUiMode(true);
      setUiMode(false);
      __pollGamepadForTest();
      expect(onBoost).not.toHaveBeenCalled();
      expect(getAxis().boostHeld).toBe(false);

      pressed = false;
      __pollGamepadForTest();
      pressed = true;
      __pollGamepadForTest();
      expect(onBoost).toHaveBeenCalledOnce();
      expect(getAxis().boostHeld).toBe(true);
    });

    it("resumes ramping the held key once UI-active clears (does not jump to full)", () => {
      keydown("KeyW");
      settle(300);
      setUiMode(true);
      expect(tick(50).forward).toBe(0);

      setUiMode(false);
      // * Held the whole time, but UI-active reset the ease to 0 on entry — resuming
      // * ramps up again rather than snapping back to the pre-pause value.
      const justResumed = tick(0).forward;
      expect(justResumed).toBeGreaterThanOrEqual(0);
      expect(justResumed).toBeLessThan(1);
      expect(settle(300).forward).toBe(1);
    });
  });

  describe("digital-to-analog ease", () => {
    it("does not snap to full deflection on the instant of a keypress", () => {
      keydown("KeyW");
      expect(tick(0).forward).toBe(0);
    });

    it("ramps forward toward 1 over the attack window and clamps there", () => {
      keydown("KeyW");
      const halfway = settle(ATTACK_S * 1000 * 0.5).forward;
      expect(halfway).toBeCloseTo(0.5, 1);

      const full = settle(ATTACK_S * 1000 * 0.5 + 20).forward; // cross the full window
      expect(full).toBe(1);

      // * Clamps, doesn't overshoot past 1 with more held time.
      expect(settle(500).forward).toBe(1);
    });

    it("eases steering back to 0 after release, faster than the attack ramp", () => {
      keydown("KeyA");
      settle(300);
      keyup("KeyA");
      expect(settle(RELEASE_S * 1000 * 0.5).turn).toBeCloseTo(0.5, 1);
      expect(settle(RELEASE_S * 1000 * 0.5 + 20).turn).toBe(0);
    });

    it.each(["KeyW", "KeyS"])("coasts on the first sample after releasing %s", key => {
      keydown(key);
      expect(Math.abs(settle(100).forward)).toBe(1);
      keyup(key);
      expect(tick(0).forward).toBe(0);
      expect(getLastForwardAxis()).toBe(0);
    });

    it.each([2, 10, 1000 / 60, 1000 / 30])("reverses steering and throttle on the next %s ms sample", ms => {
      keydown("KeyW");
      keydown("KeyA");
      settle(100);
      keyup("KeyA");
      keyup("KeyW");
      keydown("KeyD");
      keydown("KeyS");
      const reversed = tick(ms);
      expect(reversed.forward).toBeCloseTo(-ms / (ATTACK_S * 1000));
      expect(reversed.turn).toBeCloseTo(reversed.forward);
      expect(tick(0)).toEqual(reversed);
      expect(settle(80)).toEqual({ forward: -1, turn: -1, boostHeld: false });
    });

    it("seeds the new direction if an accepted hop and a reversal share a tick", () => {
      keydown("KeyD");
      settle(100);
      keyup("KeyD");
      keydown("KeyA");
      requestHop();
      expect(consumeHopRequest()).toBe(true);
      expect(tick(0).turn).toBeCloseTo(0.15);
    });

    it("drops all residual keyboard input on blur", () => {
      keydown("KeyW");
      keydown("KeyD");
      settle(100);
      window.dispatchEvent(new Event("blur"));
      expect(getLastForwardAxis()).toBe(0);
      expect(tick(0)).toEqual({ forward: 0, turn: 0, boostHeld: false });
    });

    it("clamps a large wall-clock gap (e.g. a tab-hidden pause) instead of jumping instantly", () => {
      keydown("KeyW");
      // * A single multi-second gap must not resolve as "already at full" in one ease
      // * step — the internal per-call dt clamp (below the attack window) caps how much
      // * ground one call crosses, regardless of how much real time actually passed.
      const MAX_DT_S = 0.05;
      const afterGap = tick(5000).forward;
      expect(afterGap).toBeCloseTo(MAX_DT_S / ATTACK_S, 2);
      expect(afterGap).toBeLessThan(1);
    });
  });
});

function keyupOnInput(code) {
  const input = document.createElement("input");
  document.body.appendChild(input);
  input.dispatchEvent(new KeyboardEvent("keyup", { code, bubbles: true, cancelable: true }));
  input.remove();
}

// KEYUP-STUCK-1: a movement / Shift key released while an INPUT is focused must
// still clear keys / localNitroHeld. preventDefault stays gated on INPUT.
describe("KEYUP-STUCK-1: keyup over a focused INPUT still releases hold state", () => {
  beforeEach(() => {
    mockNowMs = 0;
    vi.spyOn(performance, "now").mockImplementation(() => mockNowMs);
    __resetInputAxisEaseForTest();
    setupInput(null, undefined, undefined, undefined, undefined);
    setUiMode(false);
    tick(0);
  });

  afterEach(() => {
    keyup("KeyW");
    keyup("ShiftLeft");
    setUiMode(false);
    vi.restoreAllMocks();
  });

  it("releases a held movement key when keyup targets an INPUT", () => {
    keydown("KeyW");
    settle(300);
    expect(tick().forward).toBe(1);

    keyupOnInput("KeyW");
    expect(settle(RELEASE_S * 1000 + 20).forward).toBe(0);
  });

  it("clears nitro hold when Shift keyup targets an INPUT", () => {
    const onBoost = vi.fn();
    const input = setupInput(null, undefined, undefined, undefined, onBoost);
    keydown("ShiftLeft");
    expect(input.isNitroHeld()).toBe(true);

    keyupOnInput("ShiftLeft");
    expect(input.isNitroHeld()).toBe(false);
    expect(getAxis().boostHeld).toBe(false);
  });
});

// GAMEPAD-FREEZE-1: a pad left held while the tab is hidden must not keep driving the
// cart through the hidden-host physics pump. pollGamepad() is rAF-bound, so a hidden
// tab freezes the last sampled axis/boost; blur + visibilitychange→hidden now reset it.
describe("GAMEPAD-FREEZE-1: blur / tab-hide reset of frozen gamepad input", () => {
  function mockPad({ axes, boost, hop, menu }) {
    const pad = {
      index: 0,
      axes,
      buttons: Array.from({ length: 17 }, (_, i) => ({
        pressed: (i === 7 && boost) || (i === 6 && hop) || (i === 9 && menu),
        value: 0,
      })),
    };
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
    return pad;
  }

  beforeEach(() => {
    mockPad({ axes: [0, 0], boost: false, hop: false, menu: false });
    __resetInputAxisEaseForTest();
    __pollGamepadForTest(); // baseline: pad connected, nothing held
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "getGamepads");
    // * Restore the real hidden getter so a leaked mock can't poison later tests
    // * (accumulated visibilitychange listeners would keep resetting input).
    Reflect.deleteProperty(document, "hidden");
    __resetInputAxisEaseForTest();
  });

  it("passes a stronger same-direction turn immediately after respawn", () => {
    const pad = mockPad({ axes: [-0.01, -1], boost: false, hop: false, menu: false });
    __pollGamepadForTest();
    resumeSteeringAfterRespawn();
    pad.axes = [-0.6, -0.8];
    __pollGamepadForTest();
    expect(getAxis().turn).toBeCloseTo(0.6);
  });

  it("accepts light RT pressure but requires release after a menu", () => {
    const pad = mockPad({ axes: [0, 0], boost: false, hop: false, menu: false });
    const sample = (value) => {
      pad.buttons[7].value = value;
      __pollGamepadForTest();
      return getAxis().boostHeld;
    };
    expect(sample(0.2)).toBe(false);
    expect(sample(0.25)).toBe(true);
    setUiMode(true);
    setUiMode(false);
    expect(sample(0.35)).toBe(false);
    expect(sample(0)).toBe(false);
    expect(sample(0.35)).toBe(true);
    sample(0);
  });

  it("scales analog steering after the stick dead zone and preserves throttle", () => {
    mockPad({ axes: [0.6, -0.8], boost: false, hop: false, menu: false });
    __pollGamepadForTest();
    const normal = getAxis();
    expect(normal.turn).toBeLessThan(0);
    try {
      settingsStore.getState().setTurnSensitivity(65);
      expect(getAxis()).toEqual({ ...normal, turn: normal.turn * 0.65 });
    } finally {
      settingsStore.getState().setTurnSensitivity(100);
    }
  });

  it("blur clears a frozen pad axis + boost, suppressing the still-held boost", () => {
    mockPad({ axes: [0, -1], boost: true, hop: false, menu: false }); // stick forward + RT
    const onBoost = vi.fn();
    setupInput(null, undefined, undefined, undefined, onBoost);
    __pollGamepadForTest();
    expect(onBoost).toHaveBeenCalledOnce();
    expect(getAxis()).toEqual({ forward: 1, turn: 0, boostHeld: true });

    window.dispatchEvent(new Event("blur"));
    expect(getAxis()).toEqual({ forward: 0, turn: 0, boostHeld: false });

    // * Still physically held: suppressed — no fresh charge, no re-fire.
    __pollGamepadForTest();
    expect(getAxis().boostHeld).toBe(false);
    expect(onBoost).toHaveBeenCalledOnce();
  });

  it("release + fresh press after blur fires boost exactly once more", () => {
    mockPad({ axes: [0, -1], boost: true, hop: false, menu: false });
    const onBoost = vi.fn();
    setupInput(null, undefined, undefined, undefined, onBoost);
    __pollGamepadForTest();
    window.dispatchEvent(new Event("blur"));

    mockPad({ axes: [0, -1], boost: false, hop: false, menu: false }); // released
    __pollGamepadForTest();
    expect(getAxis().boostHeld).toBe(false);

    mockPad({ axes: [0, -1], boost: true, hop: false, menu: false }); // fresh press
    __pollGamepadForTest();
    expect(onBoost).toHaveBeenCalledTimes(2);
    expect(getAxis().boostHeld).toBe(true);
  });

  it("tab-hide (visibilitychange → hidden) clears the frozen pad state", () => {
    mockPad({ axes: [0, -1], boost: true, hop: false, menu: false });
    setupInput(null, undefined, undefined, undefined, undefined);
    __pollGamepadForTest();
    expect(getAxis().boostHeld).toBe(true);

    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(getAxis()).toEqual({ forward: 0, turn: 0, boostHeld: false });
  });

  it("re-primes one-shot edges across blur: held LT does not re-fire or get lost", () => {
    const onHop = vi.fn();
    setupInput(null, undefined, undefined, onHop, undefined);
    mockPad({ axes: [0, 0], boost: false, hop: true, menu: false });
    __pollGamepadForTest();
    expect(onHop).toHaveBeenCalledOnce(); // original press

    window.dispatchEvent(new Event("blur"));
    __pollGamepadForTest(); // still held — edge consumed by re-primed prevBtnStates
    expect(onHop).toHaveBeenCalledOnce();

    mockPad({ axes: [0, 0], boost: false, hop: false, menu: false }); // released while away
    __pollGamepadForTest();
    expect(onHop).toHaveBeenCalledOnce();

    mockPad({ axes: [0, 0], boost: false, hop: true, menu: false }); // fresh press
    __pollGamepadForTest();
    expect(onHop).toHaveBeenCalledTimes(2);
  });

  it("re-primes the menu edge across blur: held START at hide does not re-open pause", () => {
    const onEscape = vi.fn();
    setupInput(null, onEscape, undefined, undefined, undefined);
    mockPad({ axes: [0, 0], boost: false, hop: false, menu: true });
    __pollGamepadForTest();
    expect(onEscape).toHaveBeenCalledOnce();

    window.dispatchEvent(new Event("blur"));
    __pollGamepadForTest(); // still held
    expect(onEscape).toHaveBeenCalledOnce();

    mockPad({ axes: [0, 0], boost: false, hop: false, menu: false }); // released
    __pollGamepadForTest();
    expect(onEscape).toHaveBeenCalledOnce();
  });
});
