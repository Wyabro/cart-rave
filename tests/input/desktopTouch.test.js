// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { isTouchDevice } from "../../src/utils.js";
import { isTouchLikeDevice } from "../../src/utils/device.js";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("desktop touchscreen and virtual controls", () => {
  it("keeps desktop controls on a coarse touchscreen without changing the graphics probe", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 10 });
    vi.stubGlobal("matchMedia", query => ({ matches: query === "(pointer: coarse)" }));
    vi.stubGlobal("__cartClashDesktop", { runtime: "electron", getInfo: async () => ({}) });
    expect(isTouchLikeDevice()).toBe(true);
    expect(isTouchDevice()).toBe(false);
  });

  it("keeps the virtual controller in a touch-first browser", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 5 });
    vi.stubGlobal("matchMedia", query => ({ matches: query === "(pointer: coarse)" }));
    expect(isTouchDevice()).toBe(true);
  });

  it("uses desktop controls in an app training frame without preload", () => {
    vi.stubGlobal("navigator", { maxTouchPoints: 10 });
    vi.stubGlobal("location", { protocol: "app:" });
    expect(isTouchDevice()).toBe(false);
  });

  it("gates training and break room touch CSS on JS touch flags instead of bare @media (pointer: coarse) (U4)", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const trainingCss = readFileSync(resolve("src/ui/training/training.css"), "utf8");
    const breakRoomCss = readFileSync(resolve("src/ui/styles/breakRoom.css"), "utf8");
    expect(trainingCss).not.toMatch(/@media\s*\(\s*pointer\s*:\s*coarse\s*\)/);
    expect(trainingCss).toMatch(/:root\.is-touch\s+#keys/);
    expect(breakRoomCss).not.toMatch(/@media\s*\(\s*pointer\s*:\s*coarse\s*\)/);
    expect(breakRoomCss).toMatch(/#cr-break-room\[data-touch\]/);
  });
});
