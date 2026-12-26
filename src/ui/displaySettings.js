// displaySettings.js — Settings tabs and the display controls on the Graphics tab.
import { getDesktopBridge, isDesktopRuntime } from "../utils/desktopBridge.js";
import { settingsStore } from "../stores/settingsStore.js";
import { setOutputHeightCap } from "../utils/qualityTiers.js";
import { applyDisplay } from "./graphicsToggles.js";

const $ = (/** @type {string} */ id) => /** @type {any} */ (document.getElementById(id));

/** Shows one Settings tab and hides the rest. */
export function showSettingsTab(name) {
  for (const tab of document.querySelectorAll("[data-settings-tab]")) {
    const on = /** @type {HTMLElement} */ (tab).dataset.settingsTab === name;
    tab.setAttribute("aria-selected", String(on));
    const panel = $(tab.getAttribute("aria-controls") ?? "");
    if (panel) panel.hidden = !on;
  }
  $("cr-settings-panels")?.scrollTo?.(0, 0);
}

/** @type {import("../utils/desktopBridge.js").DisplayState | null} */
let display = null;

function syncDisplayMode(/** @type {boolean} */ fullscreen) {
  $("cr-display-mode")?.querySelectorAll("[data-fullscreen]").forEach((/** @type {HTMLElement} */ chip) => {
    const on = (chip.dataset.fullscreen === "true") === fullscreen;
    chip.classList.toggle("is-active", on);
    chip.setAttribute("aria-checked", String(on));
  });
}

function syncResolution() {
  const select = $("cr-resolution");
  if (!select || !display) return;
  const { fullscreen, windowSize, windowSizes, fullscreenHeight, fullscreenSizes } = display;
  let sizes = fullscreen ? fullscreenSizes : windowSizes;
  let current = fullscreen
    ? sizes.find(size => size.height === fullscreenHeight) ?? sizes[0]
    : sizes.find(size => size.width === windowSize.width && size.height === windowSize.height);
  // The player dragged the window to a size of their own.
  if (!current) {
    current = windowSize;
    sizes = [windowSize, ...sizes];
  }
  select.replaceChildren(...sizes.map((size, i) => {
    const option = document.createElement("option");
    option.value = `${size.width}x${size.height}`;
    option.textContent = `${size.width} × ${size.height}${fullscreen && i === 0 ? " (NATIVE)" : ""}`;
    return option;
  }));
  select.value = `${current.width}x${current.height}`;
}

/** Resolution only changes the 3D picture in fullscreen. In a window it is the window's size. */
function applyState(/** @type {typeof display} */ next) {
  if (!next) return;
  display = next;
  syncDisplayMode(next.fullscreen);
  syncResolution();
  setOutputHeightCap(next.fullscreen ? next.fullscreenHeight : 0);
  applyDisplay();
}

async function refreshDisplay() {
  const bridge = getDesktopBridge();
  if (bridge.getDisplay) applyState(await bridge.getDisplay());
  else syncDisplayMode(await bridge.isFullscreen());
}

/** Shows the current values. Settings calls this each time it opens. */
export function syncDisplaySettings() {
  const { frameLimit, renderScale, brightness, showFps } = settingsStore.getState();
  if (!$("cr-frame-limit")) return;
  $("cr-frame-limit").value = String(frameLimit);
  $("cr-render-scale").value = String(renderScale);
  $("cr-render-scale-value").textContent = renderScale + "%";
  $("cr-brightness").value = String(brightness);
  $("cr-brightness-value").textContent = brightness + "%";
  const fps = $("cr-show-fps");
  fps.setAttribute("aria-pressed", String(showFps));
  fps.classList.toggle("cr-btn--gfx-off", !showFps);
  fps.querySelector(".cr-btn-label").textContent = showFps ? "ON" : "OFF";
  void refreshDisplay();
}

/** @param {string} id @param {(value: number) => void} set */
function wireRange(id, set) {
  const range = $(id);
  range.addEventListener("input", () => {
    set(range.valueAsNumber);
    $(id + "-value").textContent = range.value + "%";
  });
  // The controller sends key presses the browser will not act on by itself.
  range.addEventListener("keydown", (/** @type {KeyboardEvent} */ event) => {
    if (event.isTrusted || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    const before = range.value;
    const dir = event.key === "ArrowLeft" ? -1 : 1;
    if (dir < 0) range.stepDown();
    else range.stepUp();
    if (range.value === before) {
      // Fallback for DOM implementations where stepUp/stepDown is a no-op on range inputs.
      const step = Number(range.step) || 1;
      const min = range.min !== "" ? Number(range.min) : -Infinity;
      const max = range.max !== "" ? Number(range.max) : Infinity;
      const clamped = Math.min(max, Math.max(min, range.valueAsNumber + step * dir));
      range.value = String(clamped);
    }
    if (range.value !== before) range.dispatchEvent(new Event("input"));
  });
}

export function wireDisplaySettings() {
  for (const tab of document.querySelectorAll("[data-settings-tab]")) {
    tab.addEventListener("click", () => showSettingsTab(/** @type {HTMLElement} */ (tab).dataset.settingsTab));
  }
  if (!$("cr-display-mode")) return;
  const bridge = getDesktopBridge();
  const prefs = settingsStore.getState();
  $("cr-display-row").hidden = !isDesktopRuntime() && !document.fullscreenEnabled;
  $("cr-resolution-row").hidden = !bridge.getDisplay;

  $("cr-display-mode").addEventListener("click", (/** @type {MouseEvent} */ event) => {
    const chip = /** @type {HTMLElement} */ (event.target).closest?.("[data-fullscreen]");
    if (!(chip instanceof HTMLElement)) return;
    const next = chip.dataset.fullscreen === "true";
    syncDisplayMode(next);
    const req = bridge.setFullscreen(next);
    if (bridge.getDisplay && bridge.onFullscreenChange) {
      void req.catch(refreshDisplay);
    } else {
      void req.then(refreshDisplay, refreshDisplay);
    }
  });
  // F11 and Alt+Enter also land here.
  bridge.onFullscreenChange?.(() => void refreshDisplay());

  $("cr-resolution").addEventListener("change", async () => {
    const [width, height] = $("cr-resolution").value.split("x").map(Number);
    applyState(await (display?.fullscreen
      ? bridge.setFullscreenHeight?.(height)
      : bridge.setWindowSize?.(width, height)) ?? null);
  });
  $("cr-frame-limit").addEventListener("change", () => prefs.setFrameLimit(Number($("cr-frame-limit").value)));
  // Each new scale rebuilds the picture buffers, so wait until the slider settles.
  let scaleTimer = 0;
  wireRange("cr-render-scale", value => {
    prefs.setRenderScale(value);
    clearTimeout(scaleTimer);
    scaleTimer = window.setTimeout(applyDisplay, 150);
  });
  wireRange("cr-brightness", value => {
    prefs.setBrightness(value);
    applyDisplay();
  });
  $("cr-show-fps").addEventListener("click", () => {
    prefs.setShowFps(!settingsStore.getState().showFps);
    syncDisplaySettings();
  });
  $("cr-advanced-switch").addEventListener("click", () => {
    const open = $("cr-advanced").hidden;
    $("cr-advanced").hidden = !open;
    $("cr-advanced-switch").setAttribute("aria-expanded", String(open));
    $("cr-advanced-switch").textContent = open ? "ADVANCED GRAPHICS ▾" : "ADVANCED GRAPHICS ▸";
  });
}

/** Applies the saved fullscreen resolution once the scene exists. */
export function applySavedDisplay() {
  void refreshDisplay();
}
