/**
 * @vitest-environment happy-dom
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settingsStore } from "../src/stores/settingsStore.js";
import { createFrameLimiter } from "../src/utils/frameLimit.js";
import { effectivePixelRatio, renderResolution, setOutputHeightCap } from "../src/utils/qualityTiers.js";
import { registerGraphicsToggleHandlers } from "../src/ui/graphicsToggles.js";
import { showSettingsTab, syncDisplaySettings, wireDisplaySettings } from "../src/ui/displaySettings.js";

const desktop = createRequire(import.meta.url)("../electron/displaySettings.cjs");
const prefs = settingsStore.getState();
const knobs = /** @type {any} */ ({ pixelRatioCap: 2, renderScale: 1 });

afterEach(() => {
  prefs.setFrameLimit(0);
  prefs.setRenderScale(100);
  prefs.setBrightness(100);
  prefs.setShowFps(false);
  setOutputHeightCap(0);
});

describe("desktop display file", () => {
  const fhd = { size: { width: 1920, height: 1080 }, workArea: { width: 1920, height: 1040 }, scaleFactor: 1 };
  const uhd150 = { size: { width: 2560, height: 1440 }, workArea: { width: 2560, height: 1400 }, scaleFactor: 1.5 };

  it("offers only windows that fit beside the taskbar, in real pixels", () => {
    expect(desktop.windowSizes(fhd).at(-1)).toEqual({ width: 1600, height: 900 });
    const scaled = desktop.windowSizes(uhd150);
    expect(scaled[0]).toEqual({ width: 1600, height: 900 });
    expect(scaled).toContainEqual({ width: 2560, height: 1440 });
    expect(desktop.contentSize({ width: 1600, height: 900 }, uhd150)).toEqual({ width: 1067, height: 600 });
  });

  it("clamps default size to minimum DIPs at 150% and never returns empty windowSizes on high-DPI laptops", () => {
    const fhd150 = { size: { width: 1280, height: 720 }, workArea: { width: 1280, height: 680 }, scaleFactor: 1.5 };
    const fhd175 = { size: { width: 1097, height: 617 }, workArea: { width: 1097, height: 577 }, scaleFactor: 1.75 };
    const fhd200 = { size: { width: 960, height: 540 }, workArea: { width: 960, height: 500 }, scaleFactor: 2 };
    const hd125 = { size: { width: 1093, height: 614 }, workArea: { width: 1093, height: 574 }, scaleFactor: 1.25 };

    // Default 1280x720 physical px would be 853x480 DIPs at 150%, below 960x540 minWidth/minHeight.
    const defaults = desktop.normalize(null);
    expect(desktop.contentSize(defaults, uhd150)).toEqual({ width: 960, height: 540 });
    expect(desktop.contentSize(defaults, fhd150)).toEqual({ width: 960, height: 540 });

    for (const display of [fhd150, fhd175, fhd200, hd125]) {
      const sizes = desktop.windowSizes(display);
      expect(sizes.length).toBeGreaterThan(0);
      const maxW = Math.floor((display.workArea.width - 16) * display.scaleFactor);
      const maxH = Math.floor((display.workArea.height - 40) * display.scaleFactor);
      const minDip = desktop.minContentSize(display);
      for (const size of sizes) {
        expect(size.width).toBeLessThanOrEqual(maxW);
        expect(size.height).toBeLessThanOrEqual(maxH);
        const dip = desktop.contentSize(size, display);
        expect(dip.width).toBeGreaterThanOrEqual(minDip.width);
        expect(dip.height).toBeGreaterThanOrEqual(minDip.height);
        expect(dip.width).toBeLessThanOrEqual(display.workArea.width - 16);
        expect(dip.height).toBeLessThanOrEqual(display.workArea.height - 40);
      }
    }
  });

  it("lists fullscreen resolutions in the monitor's shape, native first", () => {
    expect(desktop.fullscreenSizes(uhd150)[0]).toEqual({ width: 3840, height: 2160 });
    // A 3440 x 1440 monitor at 131%.
    expect(desktop.fullscreenSizes({ size: { width: 2621, height: 1098 }, scaleFactor: 1.3125 })[0])
      .toEqual({ width: 3440, height: 1440 });
    const deck = desktop.fullscreenSizes({ size: { width: 1280, height: 800 }, scaleFactor: 1 });
    expect(deck).toEqual([{ width: 1280, height: 800 }, { width: 1152, height: 720 }]);
  });

  it("saves, reloads and survives a damaged file", () => {
    const folder = mkdtempSync(join(tmpdir(), "display-"));
    const chosen = { fullscreen: true, width: 1600, height: 900, fullscreenHeight: 1080 };
    desktop.save(folder, chosen);
    expect(desktop.load(folder)).toEqual(chosen);
    writeFileSync(join(folder, "display.json"), "{oops");
    expect(desktop.load(folder)).toEqual({ fullscreen: false, width: 1280, height: 720, fullscreenHeight: 0 });
    expect(desktop.normalize({ width: -5, height: "x", fullscreenHeight: 1e9 }).width).toBe(1280);
  });
});

describe("frame limit", () => {
  const run = (limit, hz) => {
    prefs.setFrameLimit(limit);
    const due = createFrameLimiter();
    let frames = 0;
    for (let i = 0; i < hz * 10; i += 1) if (due(1000 + (i * 1000) / hz)) frames += 1;
    return frames / 10;
  };

  it("averages the limit on faster monitors", () => {
    for (const hz of [60, 75, 120, 144, 165, 240, 280, 360]) {
      for (const limit of [30, 60, 120, 144]) {
        if (hz <= limit) continue;
        const label = `${limit} at ${hz} Hz`;
        expect(run(limit, hz), label).toBeGreaterThan(limit * 0.97);
        expect(run(limit, hz), label).toBeLessThan(limit * 1.055);
      }
    }
  });

  it("drops nothing when the monitor is at or just above the limit", () => {
    expect(run(60, 60.05)).toBeCloseTo(60, 0);
    expect(run(0, 240)).toBe(240);
    expect(run(144, 60)).toBe(60);
  });
});

describe("render resolution", () => {
  beforeEach(() => Object.defineProperty(window, "devicePixelRatio", { value: 1, configurable: true }));

  it("caps the 3D picture at the chosen height, then applies render scale", () => {
    expect(effectivePixelRatio(3840, 2160, false, knobs)).toBe(1);
    setOutputHeightCap(1080);
    expect(effectivePixelRatio(3840, 2160, false, knobs)).toBe(0.5);
    prefs.setRenderScale(150);
    expect(effectivePixelRatio(3840, 2160, false, knobs)).toBe(0.75);
  });

  it("shrinks only the scene where Ultra can upscale it", () => {
    prefs.setRenderScale(60);
    expect(renderResolution(1920, 1080, true, false, knobs)).toEqual({ pixelRatio: 1, sceneScale: 0.6 });
    expect(renderResolution(1920, 1080, false, false, knobs)).toEqual({ pixelRatio: 0.6, sceneScale: 1 });
    // Low draws past the upscaler.
    expect(renderResolution(1920, 1080, true, false, { ...knobs, composerBypass: true }).sceneScale).toBe(1);
    prefs.setRenderScale(150);
    expect(renderResolution(1920, 1080, true, false, knobs)).toEqual({ pixelRatio: 1.5, sceneScale: 1 });
    setOutputHeightCap(720);
    prefs.setRenderScale(50);
    expect(renderResolution(1920, 1080, true, false, knobs).pixelRatio).toBeCloseTo(720 / 1080);
    expect(renderResolution(1920, 1080, true, false, knobs).sceneScale).toBeCloseTo(0.5);
  });

  it("never raises resolution above the quality tier", () => {
    setOutputHeightCap(4320);
    expect(effectivePixelRatio(1920, 1080, false, knobs)).toBe(1);
  });
});

describe("Settings display controls", () => {
  const html = readFileSync("index.html", "utf8");
  const start = html.indexOf('<div id="cr-settings-screen"');
  const markup = html.slice(start, html.indexOf('<canvas id="game">', start));
  const $ = (id) => /** @type {any} */ (document.getElementById(id));
  let state;
  let notify;

  beforeEach(() => {
    document.body.innerHTML = markup;
    state = {
      fullscreen: false,
      windowSize: { width: 1300, height: 777 },
      windowSizes: [{ width: 1280, height: 720 }, { width: 1600, height: 900 }],
      fullscreenHeight: 0,
      fullscreenSizes: [{ width: 2560, height: 1440 }, { width: 1920, height: 1080 }],
    };
    /** @type {any} */ (window).__cartClashDesktop = {
      runtime: "electron",
      getInfo: async () => ({}),
      isFullscreen: async () => state.fullscreen,
      setFullscreen: async (flag) => { state.fullscreen = flag; notify(flag); return flag; },
      onFullscreenChange: (callback) => { notify = callback; return () => {}; },
      getDisplay: async () => ({ ...state }),
      setWindowSize: async (width, height) => { state.windowSize = { width, height }; return { ...state }; },
      setFullscreenHeight: async (height) => { state.fullscreenHeight = height; return { ...state }; },
    };
  });
  afterEach(() => { delete /** @type {any} */ (window).__cartClashDesktop; });

  it("shows one tab at a time", () => {
    showSettingsTab("graphics");
    const open = [...document.querySelectorAll('[role="tabpanel"]')].filter(el => !(/** @type {any} */ (el).hidden));
    expect(open.map(el => el.id)).toEqual(["cr-settings-gfx"]);
    expect(document.querySelectorAll('[role="tab"][aria-selected="true"]').length).toBe(1);
  });

  it("follows the window and swaps the resolution list in fullscreen", async () => {
    const applyDisplay = vi.fn();
    registerGraphicsToggleHandlers({ togglePostFx() {}, applyQualityTier() {}, applyDisplay });
    wireDisplaySettings();
    syncDisplaySettings();
    await vi.waitFor(() => expect($("cr-resolution").value).toBe("1300x777"));
    expect($("cr-resolution").options.length).toBe(3);

    document.querySelector('[data-fullscreen="true"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => expect($("cr-resolution").value).toBe("2560x1440"));
    $("cr-resolution").value = "1920x1080";
    $("cr-resolution").dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(state.fullscreenHeight).toBe(1080));
    await vi.waitFor(() => expect(effectivePixelRatio(2560, 1440, false, knobs)).toBe(0.75));
    expect(applyDisplay).toHaveBeenCalled();

    // F11 back to a window drops the fullscreen resolution.
    state.fullscreen = false;
    notify(false);
    await vi.waitFor(() => expect(effectivePixelRatio(2560, 1440, false, knobs)).toBe(1));
  });

  it("takes controller presses on the sliders and saves the choice", () => {
    wireDisplaySettings();
    syncDisplaySettings();
    $("cr-brightness").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(settingsStore.getState().brightness).toBe(105);
    expect(localStorage.getItem("cartRaveBrightness")).toBe("105");

    // At slider bounds, stepUp/stepDown does not change value and must not dispatch input.
    const onInput = vi.fn();
    $("cr-brightness").addEventListener("input", onInput);
    $("cr-brightness").value = "150";
    $("cr-brightness").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect($("cr-brightness").value).toBe("150");
    expect(onInput).not.toHaveBeenCalled();
    $("cr-brightness").value = "50";
    $("cr-brightness").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    expect($("cr-brightness").value).toBe("50");
    expect(onInput).not.toHaveBeenCalled();

    $("cr-show-fps").click();
    expect($("cr-show-fps").getAttribute("aria-pressed")).toBe("true");
    $("cr-frame-limit").value = "60";
    $("cr-frame-limit").dispatchEvent(new Event("change"));
    expect(settingsStore.getState().frameLimit).toBe(60);
  });

  it("lets onFullscreenChange drive the Electron refresh once instead of double-fetching", async () => {
    const getDisplay = vi.fn(async () => ({ ...state }));
    /** @type {any} */ (window).__cartClashDesktop.getDisplay = getDisplay;
    wireDisplaySettings();
    syncDisplaySettings();
    await vi.waitFor(() => expect(getDisplay).toHaveBeenCalledTimes(1));

    getDisplay.mockClear();
    document.querySelector('[data-fullscreen="true"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => expect($("cr-resolution").value).toBe("2560x1440"));
    await Promise.resolve();
    expect(getDisplay).toHaveBeenCalledTimes(1);

    // If setFullscreen rejects without firing onFullscreenChange, recover via refreshDisplay.
    getDisplay.mockClear();
    /** @type {any} */ (window).__cartClashDesktop.setFullscreen = async () => { throw new Error("denied"); };
    document.querySelector('[data-fullscreen="false"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => expect(getDisplay).toHaveBeenCalledTimes(1));
  });
});
