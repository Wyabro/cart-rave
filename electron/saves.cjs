"use strict";

const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

/**
 * The player's progress as a file, saves/progress.json in the profile folder, so Steam Cloud can
 * copy it between PCs. The game itself still reads and writes localStorage. The preload script
 * swaps the two before the game starts and saves changes back.
 *
 * Every save gets a new id, stored in the file and in localStorage. Matching ids mean this PC
 * wrote the file, so localStorage is the same or newer. Different ids mean the file came from
 * another PC, or that this PC lost its last changes. The file is right in both cases.
 */

/** New keys are saved unless they are listed here, so forgetting one can't lose progress. */
const LOCAL_ONLY = new Set([
  // Identity. Two PCs must not share one.
  "cartRaveClientId", "cartRaveGlitchInstallId", "cartRaveGlitchUserInstallId", "cartRaveGlitchSessionId",
  // Settings that depend on the PC, its screen and its speakers.
  "cartRaveBloom", "cartRaveFx", "cartRaveMotionBlur", "cartRaveMotionBlurStrength",
  "cartRaveLowQuality", "cartRaveQualityTier", "cartRaveTierMigration",
  "cartRaveFrameLimit", "cartRaveRenderScale", "cartRaveBrightness", "cartRaveShowFps",
  "cartRaveVolume", "cartRaveSfxVol", "cartRaveVoiceVol", "cartRaveMuted",
  // Bookkeeping and developer switches.
  "cartRaveBootSeen", "cartRaveSoloNpcOmit", "cartRaveDevUnlocks", "cartRaveRapierSimd",
]);
const MAX_BYTES = 2_000_000;

/** @param {any} data @returns {Record<string, string>} */
function progressOnly(data) {
  return Object.fromEntries(Object.entries(data ?? {})
    .filter(([key, value]) => key.startsWith("cartRave") && !LOCAL_ONLY.has(key) && typeof value === "string")
    .sort(([a], [b]) => (a < b ? -1 : 1)));
}

function read(file) {
  try {
    const save = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof save.id !== "string" || !save.id || !save.data || typeof save.data !== "object") return null;
    return { id: save.id, data: progressOnly(save.data) };
  } catch {
    return null; // Missing or damaged.
  }
}

/** @param {string} folder The profile folder. */
function createSaves(folder) {
  const file = path.join(folder, "saves", "progress.json");
  const backup = file + ".bak";

  /** Returns the id to remember: a new one, or the old one if nothing changed. Null means it failed. */
  function write(snapshot, id) {
    const data = progressOnly(snapshot);
    const current = read(file);
    if (current && current.id === id && JSON.stringify(current.data) === JSON.stringify(data)) return id;
    if (!current && Object.keys(data).length === 0) return id;
    const next = randomUUID();
    const text = JSON.stringify({ id: next, savedAt: new Date().toISOString(), data }, null, 1);
    if (Buffer.byteLength(text) > MAX_BYTES) return null;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + ".tmp", text, { flush: true });
      if (current) fs.copyFileSync(file, backup);
      fs.renameSync(file + ".tmp", file);
      return next;
    } catch {
      return null; // Disk full or file locked. The page tries again.
    }
  }

  return {
    file,
    write,
    /**
     * Runs before the game starts.
     * @param {Record<string, string>} snapshot localStorage
     * @param {string | null} id The save id in localStorage, null before the first save.
     * @returns {{ id: string | null, data: Record<string, string> | null, remove: string[] }}
     *   `data` is null when localStorage is already right.
     */
    open(snapshot, id) {
      const local = progressOnly(snapshot);
      const save = read(file) ?? (id ? null : read(backup));
      if (!save || save.id === id) return { id: write(snapshot, id), data: null, remove: [] };
      if (!id && Object.keys(local).length > 0) {
        // Progress from before this file existed. Keep a copy, since the file replaces it.
        try {
          fs.writeFileSync(path.join(folder, `progress-before-cloud-${Date.now()}.json`), JSON.stringify(local, null, 1));
        } catch {
          return { id, data: null, remove: [] };
        }
      }
      return { id: save.id, data: save.data, remove: Object.keys(local).filter((key) => !(key in save.data)) };
    },
  };
}

module.exports = { createSaves, progressOnly };
