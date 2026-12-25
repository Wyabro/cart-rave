"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * Display mode, window size and fullscreen resolution. The window needs these before the page
 * exists, so they live in a file in the profile folder and not in localStorage.
 *
 * Sizes are real pixels. Electron measures windows in scaled units, so a 1280x720 choice on a
 * 150% display opens an 853x480 window.
 */

const DEFAULTS = Object.freeze({ fullscreen: false, width: 1280, height: 720, fullscreenHeight: 0 });
const MIN_WIDTH = 960;
const MIN_HEIGHT = 540;
/** Room for the title bar and borders around the page, in scaled units. */
const FRAME_WIDTH = 16;
const FRAME_HEIGHT = 40;

const WINDOW_SIZES = [
  [960, 540], [1280, 720], [1280, 800], [1600, 900], [1920, 1080], [1920, 1200],
  [2560, 1080], [2560, 1440], [3440, 1440], [3840, 2160],
];
const FULLSCREEN_HEIGHTS = [720, 800, 900, 1080, 1200, 1440, 1600, 1800, 2160];

const isSize = (value) => Number.isInteger(value) && value >= 320 && value <= 16384;

/** @param {any} saved */
function normalize(saved) {
  const valid = isSize(saved?.width) && isSize(saved?.height);
  return {
    fullscreen: saved?.fullscreen === true,
    width: valid ? saved.width : DEFAULTS.width,
    height: valid ? saved.height : DEFAULTS.height,
    fullscreenHeight: isSize(saved?.fullscreenHeight) ? saved.fullscreenHeight : 0,
  };
}

/** @param {{ workArea: { width: number, height: number }, scaleFactor: number }} display */
function windowLimits({ workArea, scaleFactor }) {
  return {
    width: Math.floor((workArea.width - FRAME_WIDTH) * scaleFactor),
    height: Math.floor((workArea.height - FRAME_HEIGHT) * scaleFactor),
  };
}

/** Window sizes that fit on this display with the title bar showing. */
function windowSizes(display) {
  const max = windowLimits(display);
  const min = { width: MIN_WIDTH * display.scaleFactor, height: MIN_HEIGHT * display.scaleFactor };
  return WINDOW_SIZES
    .filter(([width, height]) => width <= max.width && height <= max.height
      && width >= min.width && height >= min.height)
    .map(([width, height]) => ({ width, height }));
}

/** Scaled displays report sizes rounded up, such as 1441 for 1440. Panels have even sizes. */
const panelPixels = (value, scaleFactor) => Math.floor(Math.round(value * scaleFactor) / 2) * 2;

/** Fullscreen resolutions in the display's own shape, largest first. The first is native. */
function fullscreenSizes({ size, scaleFactor }) {
  const native = { width: panelPixels(size.width, scaleFactor), height: panelPixels(size.height, scaleFactor) };
  const lower = FULLSCREEN_HEIGHTS
    .filter((height) => height < native.height - 8)
    .reverse()
    .map((height) => ({ width: Math.round((height * native.width) / native.height / 2) * 2, height }));
  return [native, ...lower];
}

/** Saved window size in Electron's scaled units, kept inside the display. */
function contentSize(settings, display) {
  const max = windowLimits(display);
  return {
    width: Math.round(Math.min(settings.width, max.width) / display.scaleFactor),
    height: Math.round(Math.min(settings.height, max.height) / display.scaleFactor),
  };
}

function load(folder) {
  try {
    return normalize(JSON.parse(fs.readFileSync(path.join(folder, "display.json"), "utf8")));
  } catch {
    return normalize(null);
  }
}

function save(folder, settings) {
  try {
    fs.writeFileSync(path.join(folder, "display.json"), JSON.stringify(normalize(settings)));
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  MIN_WIDTH, MIN_HEIGHT, normalize, windowSizes, fullscreenSizes, contentSize, load, save,
};
