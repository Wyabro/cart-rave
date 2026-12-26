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
    width: Math.max(320, Math.floor((workArea.width - FRAME_WIDTH) * scaleFactor)),
    height: Math.max(180, Math.floor((workArea.height - FRAME_HEIGHT) * scaleFactor)),
  };
}

/** Minimum content size in Electron's scaled units, clamped to fit small/high-DPI work areas. */
function minContentSize({ workArea }) {
  const maxDipWidth = Math.max(320, Math.floor(workArea.width - FRAME_WIDTH));
  const maxDipHeight = Math.max(180, Math.floor(workArea.height - FRAME_HEIGHT));
  return {
    width: Math.min(MIN_WIDTH, maxDipWidth),
    height: Math.min(MIN_HEIGHT, maxDipHeight),
  };
}

/** Window sizes that fit on this display with the title bar showing. */
function windowSizes(display) {
  const max = windowLimits(display);
  const min = { width: MIN_WIDTH * display.scaleFactor, height: MIN_HEIGHT * display.scaleFactor };
  const sizes = WINDOW_SIZES
    .filter(([width, height]) => width <= max.width && height <= max.height
      && width >= min.width && height >= min.height)
    .map(([width, height]) => ({ width, height }));
  if (sizes.length > 0) return sizes;

  // High-DPI laptop displays (e.g. 1920x1080 @ 175%/200%, 1366x768 @ 125%) can have
  // MIN_* * scaleFactor exceed workArea - frame. Offer a clamped fitting fallback so
  // desktop:set-window-size always has a valid choice.
  const minDip = minContentSize(display);
  const fitHeight = Math.min(max.height, Math.floor((max.width * 9) / 16));
  const fitWidth = Math.min(max.width, Math.floor((fitHeight * 16) / 9));
  const clampedWidth = Math.min(max.width, Math.max(fitWidth, Math.ceil(minDip.width * display.scaleFactor)));
  const clampedHeight = Math.min(max.height, Math.max(fitHeight, Math.ceil(minDip.height * display.scaleFactor)));
  const even = (n, floor) => Math.max(floor, Math.floor(n / 2) * 2);
  return [{ width: even(clampedWidth, 320), height: even(clampedHeight, 180) }];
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
  const maxDipWidth = Math.max(320, Math.floor(display.workArea.width - FRAME_WIDTH));
  const maxDipHeight = Math.max(180, Math.floor(display.workArea.height - FRAME_HEIGHT));
  const minDip = minContentSize(display);
  const desiredWidth = Math.round(settings.width / display.scaleFactor);
  const desiredHeight = Math.round(settings.height / display.scaleFactor);
  return {
    width: Math.min(maxDipWidth, Math.max(minDip.width, desiredWidth)),
    height: Math.min(maxDipHeight, Math.max(minDip.height, desiredHeight)),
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
  MIN_WIDTH, MIN_HEIGHT, minContentSize, normalize, windowSizes, fullscreenSizes, contentSize, load, save,
};
