// @vitest-environment happy-dom
//
// Regression tests for controller haptics (playtest 2026-07-16: "add haptics for
// controller users" — rumble was already wired but read as absent). The two contract
// holes: the loop stopped at the FIRST pad with a vibrationActuator (Chrome keeps
// stale/phantom entries in getGamepads(), so a dead slot could eat the pulse), and
// Firefox's hapticActuators[].pulse() spec variant was never handled.

import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  __TEST_ONLY__,
  testControllerRumble,
  setControllerRumbleStrength,
  onControllerRumbleStatusChange,
  getControllerRumbleStatus,
  hapticMenuConfirm,
  hapticMenuFocus,
  hapticPulse,
  setControllerRumbleEnabled,
} from "../../src/haptics.js";

/** Chrome-style pad: vibrationActuator.playEffect. */
function chromePad(overrides = {}) {
  return {
    connected: true,
    vibrationActuator: { playEffect: vi.fn(() => Promise.resolve("complete")) },
    ...overrides,
  };
}

/** Firefox-style pad: hapticActuators list, no vibrationActuator. */
function firefoxPad(overrides = {}) {
  return {
    connected: true,
    hapticActuators: [{ pulse: vi.fn(() => Promise.resolve(true)) }],
    ...overrides,
  };
}

beforeEach(() => {
  navigator.vibrate = vi.fn();
  __TEST_ONLY__.reset();
  setControllerRumbleEnabled(true);
  Object.defineProperty(navigator, "hid", { configurable: true, value: undefined });
});

describe("hapticPulse gamepad rumble", () => {
  it("pulses EVERY connected pad, not just the first with an actuator", () => {
    const a = chromePad();
    const b = chromePad();
    navigator.getGamepads = () => [a, b];

    hapticPulse(0.8, 0.4, 100);

    expect(a.vibrationActuator.playEffect).toHaveBeenCalledTimes(1);
    expect(b.vibrationActuator.playEffect).toHaveBeenCalledTimes(1);
    expect(a.vibrationActuator.playEffect).toHaveBeenCalledWith("dual-rumble", {
      duration: 100,
      strongMagnitude: 0.8,
      weakMagnitude: 0.4,
    });
  });

  it("skips null/disconnected/actuator-less slots and still reaches the live pad", () => {
    // * Chrome's getGamepads() shape: null holes + stale disconnected entries + a pad
    // * that exposes no actuator at all — the real controller sits last.
    const dead = chromePad({ connected: false });
    const bare = { connected: true };
    const live = chromePad();
    navigator.getGamepads = () => [null, dead, bare, live];

    hapticPulse(1, 1, 60);

    expect(dead.vibrationActuator.playEffect).not.toHaveBeenCalled();
    expect(live.vibrationActuator.playEffect).toHaveBeenCalledTimes(1);
  });

  it("falls back to the Firefox hapticActuators pulse() variant", () => {
    const pad = firefoxPad();
    navigator.getGamepads = () => [pad];

    hapticPulse(0.3, 0.9, 80);

    // * Single-motor spec — the stronger of the two magnitudes wins.
    expect(pad.hapticActuators[0].pulse).toHaveBeenCalledWith(0.9, 80);
  });

  it("clamps magnitude to 0..1 and duration to 20..300", () => {
    const pad = chromePad();
    navigator.getGamepads = () => [pad];

    hapticPulse(2.5, -1, 5000);

    expect(pad.vibrationActuator.playEffect).toHaveBeenCalledWith("dual-rumble", {
      duration: 300,
      strongMagnitude: 1,
      weakMagnitude: 0,
    });
  });

  it("one throwing pad never blocks the others (or the vibrate fallback)", () => {
    const bad = {
      connected: true,
      vibrationActuator: { playEffect: vi.fn(() => { throw new Error("boom"); }) },
    };
    const good = chromePad();
    navigator.getGamepads = () => [bad, good];

    expect(() => hapticPulse(0.5, 0.5, 50)).not.toThrow();
    expect(good.vibrationActuator.playEffect).toHaveBeenCalledTimes(1);
    expect(navigator.vibrate).toHaveBeenCalledWith(50);
  });

  it("is a safe no-op with no gamepad API at all", () => {
    navigator.getGamepads = undefined;
    expect(() => hapticPulse(1, 1, 100)).not.toThrow();
    expect(navigator.vibrate).toHaveBeenCalled();
  });

  it("keeps touch vibration but blocks controller rumble when Settings is off", () => {
    const pad = chromePad();
    navigator.getGamepads = () => [pad];
    setControllerRumbleEnabled(false);

    hapticPulse(0.8, 0.4, 100);

    expect(pad.vibrationActuator.playEffect).not.toHaveBeenCalled();
    expect(navigator.vibrate).toHaveBeenCalledWith(100);
  });
});

describe("controller preference and device paths", () => {
  it("reports a standard Xbox, PS5, or Steam Deck path and gives a test rumble", async () => {
    const pad = chromePad();
    navigator.getGamepads = () => [pad];
    const result = await testControllerRumble();

    expect(result.ok).toBe(true);
    expect(getControllerRumbleStatus()).toMatchObject({ kind: "standard", enabled: true, path: "standard" });
    expect(pad.vibrationActuator.playEffect).toHaveBeenCalledWith("dual-rumble", {
      duration: 90,
      strongMagnitude: 0.45,
      weakMagnitude: 0.7,
    });
  });

  it("uses the Chrome WebHID permission path only for the known USB DualSense report", async () => {
    const pad = {
      connected: true,
      index: 4,
      id: "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
    };
    const device = {
      vendorId: 0x054c,
      productId: 0x0ce6,
      collections: [{ outputReports: [{ reportId: 0x02 }] }],
      opened: false,
      open: vi.fn(async () => { device.opened = true; }),
      sendReport: vi.fn(async () => {}),
    };
    navigator.getGamepads = () => [pad];
    Object.defineProperty(navigator, "hid", {
      configurable: true,
      value: { requestDevice: vi.fn(async () => [device]) },
    });
    const result = await testControllerRumble();

    expect(result.ok).toBe(true);
    expect(navigator.hid.requestDevice).toHaveBeenCalledWith({
      filters: [{ vendorId: 0x054c, productId: 0x0ce6 }],
    });
    expect(device.sendReport).toHaveBeenCalledWith(0x02, expect.any(Uint8Array));
    expect(getControllerRumbleStatus()).toMatchObject({ kind: "hid-ready", enabled: true, path: "dualsense-hid" });
  });

  it.each([
    ["wrong vendor", 0x0001, 0x0ce6, 0x02],
    ["different controller", 0x054c, 0x0001, 0x02],
    ["Bluetooth-only output", 0x054c, 0x0ce6, 0x31],
  ])("does not open a picker result with %s", async (_, vendorId, productId, reportId) => {
    navigator.getGamepads = () => [{ connected: true, id: "DualSense" }];
    const device = { vendorId, productId, collections: [{ outputReports: [{ reportId }] }], open: vi.fn() };
    Object.defineProperty(navigator, "hid", {
      configurable: true,
      value: { requestDevice: async () => [device] },
    });
    expect(await testControllerRumble()).toMatchObject({ ok: false, status: { kind: "hid-permission" } });
    expect(device.open).not.toHaveBeenCalled();
  });

  it("sends menu feedback only to the active gamepad and never to phone vibration", async () => {
    const first = chromePad({ index: 0 });
    const active = chromePad({ index: 4 });
    navigator.getGamepads = () => [first, active];

    hapticMenuFocus(4);
    hapticMenuConfirm(4);
    await Promise.resolve();

    expect(first.vibrationActuator.playEffect).not.toHaveBeenCalled();
    expect(active.vibrationActuator.playEffect).toHaveBeenCalled();
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });
});

describe("controller detection and saved settings", () => {
  it("refreshes a late pad on focus, disconnect and reconnect", () => {
    const listener = vi.fn();
    const stop = onControllerRumbleStatusChange(listener);
    let pads = [];
    navigator.getGamepads = () => pads;
    try {
      pads = [null, chromePad({ id: "DualSense" })];
      window.dispatchEvent(new Event("focus"));
      expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ name: "DualSense", kind: "standard" }));
      pads = [];
      window.dispatchEvent(new Event("gamepaddisconnected"));
      expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "disconnected" }));
      pads = [firefoxPad({ id: "Pad" })];
      window.dispatchEvent(new Event("gamepadconnected"));
      expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Pad", kind: "standard" }));
    } finally {
      stop();
    }
  });

  it("scales gameplay feedback and blocks zero-strength tests", async () => {
    const pad = chromePad();
    navigator.getGamepads = () => [pad];
    setControllerRumbleStrength(50);
    hapticPulse(1, 0.5, 50);
    expect(pad.vibrationActuator.playEffect).toHaveBeenCalledWith("dual-rumble", {
      duration: 50, strongMagnitude: 0.5, weakMagnitude: 0.25,
    });
    setControllerRumbleStrength(0);
    expect((await testControllerRumble()).ok).toBe(false);
    expect(pad.vibrationActuator.playEffect).toHaveBeenCalledTimes(1);
  });

  it("keeps vibration on after a preempted pulse and respects saved off", async () => {
    const pad = chromePad();
    pad.vibrationActuator.playEffect.mockResolvedValue("preempted");
    navigator.getGamepads = () => [pad];
    expect((await testControllerRumble()).ok).toBe(false);
    expect(getControllerRumbleStatus().enabled).toBe(true);
    setControllerRumbleEnabled(false);
    expect((await testControllerRumble()).ok).toBe(false);
    expect(pad.vibrationActuator.playEffect).toHaveBeenCalledTimes(1);
  });

  it("defaults on and restores saved preferences on reload", async () => {
    localStorage.removeItem("cartRaveControllerRumble");
    vi.resetModules();
    const fresh = await import("../../src/haptics.js");
    expect(fresh.getControllerRumbleStatus().enabled).toBe(true);
    fresh.setControllerRumbleEnabled(false);
    fresh.setControllerRumbleStrength(32);
    vi.resetModules();
    const saved = await import("../../src/haptics.js");
    expect(saved.getControllerRumbleStatus()).toMatchObject({ enabled: false, strength: 32 });
  });
});
