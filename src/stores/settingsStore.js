// settingsStore.js — Vanilla Zustand store for graphics, post-processing, and level preferences.
import { createStore } from "zustand/vanilla";
import { STORAGE_KEYS, storageGet, storageSet } from "../utils/storage.js";
import { isTouchLikeDevice } from "../utils/device.js";
import { defaultTierForCaps, migrateStoredTierIfNeeded, probeGpu } from "../utils/gpuCaps.js";
import { getDebugParams } from "../utils/debugParams.js";
import { DEFAULT_SOLO, normalizeDifficulty } from "../aiDifficulty.js";

export const TURN_MIN = 50;
export const TURN_STEP = 5;

function normalizeTurn(value) {
  return Number.isFinite(value) && value >= TURN_MIN && value <= 100
    ? Math.round(value / TURN_STEP) * TURN_STEP : 100;
}

const MOTION_BLUR_DEFAULT = 75;

function normalizeBlur(value) {
  return Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : MOTION_BLUR_DEFAULT;
}

/** 0 follows the monitor's refresh rate. */
const FRAME_LIMITS = [30, 60, 120, 144, 0];
const normalizeFrameLimit = (value) => FRAME_LIMITS.includes(value) ? value : 0;

/** Render scale and brightness share one range, in percent. */
function normalizePercent(value) {
  return Number.isFinite(value) && value >= 50 && value <= 150 ? Math.round(value / 5) * 5 : 100;
}

function readTurnSensitivity() {
  const saved = storageGet(STORAGE_KEYS.turnSensitivity);
  if (saved == null) return storageGet(STORAGE_KEYS.slowTurning) === "on" ? 65 : 100;
  return normalizeTurn(Number(saved));
}

/** @type {ReadonlyArray<string>} */
const VALID_TIERS = ["low", "medium", "high-lite", "high", "ultra"];

/**
 * First-run tier default. Device-aware via the six-class GPU taxonomy in
 * gpuCaps.js (TIER-DEFAULT-1) — "high" is only safe on clearly-discrete GPUs
 * under a resolution ceiling; modern iGPUs and old/weak discrete cards start
 * MEDIUM; basic iGPUs, software rasterizers, and weak/touch devices start LOW.
 * Runs only when no tier is stored; the probe result is not persisted, so a user
 * whose hardware situation changes gets re-detected next visit.
 *
 * `reducedMotion` (TIER-DEFAULT-1 lever 4) demotes the result one rung inside
 * {@link defaultTierForCaps} rather than hard-pinning low — see that function's
 * docstring for why (cap-287/288: the a11y toggle was silently picking tier).
 *
 * `backingPixels` (TIER-DEFAULT-1 lever 5) is `screen.width * screen.height *
 * dpr²` — the ceiling the canvas can reach, not `innerWidth`/`innerHeight`
 * (which can be smaller than the screen at boot, before any window resize).
 */
function detectDefaultQualityTier() {
  if (typeof window === "undefined") return "high";
  try {
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const touchLike = isTouchLikeDevice();
    const gpu = probeGpu();
    // * deviceMemory is Chrome-only and clamped to [0.25, 8]; ≤2 GB is a hard
    // * potato signal regardless of GPU string.
    const deviceMemoryGb = /** @type {{ deviceMemory?: number }} */ (navigator).deviceMemory;
    const dpr = window.devicePixelRatio || 1;
    const backingPixels =
      typeof screen !== "undefined" && screen.width && screen.height
        ? screen.width * screen.height * dpr * dpr
        : null;
    return defaultTierForCaps({ gpuClass: gpu.gpuClass, deviceMemoryGb, touchLike, reducedMotion, backingPixels });
  } catch {
    return "medium";
  }
}

function loadInitialSettings() {
  const bloomEnabled = storageGet(STORAGE_KEYS.bloom) !== "off";
  const fxPassEnabled = storageGet(STORAGE_KEYS.fxPass) !== "off";
  const impactFlashesEnabled = storageGet(STORAGE_KEYS.impactFlashes) !== "off";
  const steadyPreference = storageGet(STORAGE_KEYS.steadyCamera);
  const steadyCamera = steadyPreference == null
    ? Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
    : steadyPreference === "on";
  // On unless the player turned it off. Only Ultra draws it.
  // ?motionBlur= starts this visit with other values. Nothing is saved until the player changes them.
  const blurTest = getDebugParams().motionBlur;
  const motionBlur = blurTest ? blurTest.enabled : storageGet(STORAGE_KEYS.motionBlur) !== "off";
  const savedBlurStrength = storageGet(STORAGE_KEYS.motionBlurStrength);
  const motionBlurStrength = blurTest?.strength
    ?? normalizeBlur(savedBlurStrength?.trim() ? Number(savedBlurStrength) : NaN);
  const frameLimit = normalizeFrameLimit(Number(storageGet(STORAGE_KEYS.frameLimit) ?? 0));
  const renderScale = normalizePercent(Number(storageGet(STORAGE_KEYS.renderScale) ?? NaN));
  const brightness = normalizePercent(Number(storageGet(STORAGE_KEYS.brightness) ?? NaN));
  const showFps = storageGet(STORAGE_KEYS.showFps) === "on";
  const fightHints = storageGet(STORAGE_KEYS.fightHints) !== "off";
  const announcerVoiceEnabled = storageGet(STORAGE_KEYS.announcerVoice) !== "off";
  const announcerCalloutsEnabled = storageGet(STORAGE_KEYS.announcerCallouts) !== "off";

  let qualityTier = storageGet(STORAGE_KEYS.qualityTier);
  if (!VALID_TIERS.includes(qualityTier)) {
    // * One-time migration from the legacy boolean flag (true→low, false→high).
    const legacy = storageGet(STORAGE_KEYS.lowQuality);
    if (legacy === "true") qualityTier = "low";
    else if (legacy === "false") qualityTier = "high";
    else qualityTier = detectDefaultQualityTier();
  }

  // * TIER-DEFAULT-1 lever 2 (H1): one-shot — a returning visitor's stored
  // * "medium" is rewritten to "low" if their GPU now classifies as igpu-basic
  // * or software. See migrateStoredTierIfNeeded's docstring for why. Gated on
  // * the migration key so probeGpu()'s throwaway WebGL context only runs once
  // * ever per browser, not on every boot after the migration has already run.
  const migrationDone = storageGet(STORAGE_KEYS.tierMigration);
  if (!migrationDone) {
    const migratedTier = migrateStoredTierIfNeeded({
      storedTier: qualityTier,
      migrationDone,
      gpuClass: probeGpu().gpuClass,
    });
    if (migratedTier) {
      qualityTier = migratedTier;
      storageSet(STORAGE_KEYS.qualityTier, migratedTier);
    }
    storageSet(STORAGE_KEYS.tierMigration, "2");
  }

  const selectedLevelId = storageGet(STORAGE_KEYS.level);
  const aiDifficulty = normalizeDifficulty(storageGet(STORAGE_KEYS.aiDifficulty), DEFAULT_SOLO);

  return {
    bloomEnabled,
    fxPassEnabled,
    impactFlashesEnabled,
    steadyCamera,
    motionBlur,
    motionBlurStrength,
    frameLimit,
    renderScale,
    brightness,
    showFps,
    fightHints,
    turnSensitivity: readTurnSensitivity(),
    qualityTier,
    selectedLevelId,
    aiDifficulty,
    announcerVoiceEnabled,
    announcerCalloutsEnabled,
  };
}

const initialState = loadInitialSettings();

export const settingsStore = createStore((set) => ({
  ...initialState,

  setBloomEnabled: (enabled) => {
    const val = Boolean(enabled);
    set({ bloomEnabled: val });
    storageSet(STORAGE_KEYS.bloom, val ? "on" : "off");
  },

  setFxPassEnabled: (enabled) => {
    const val = Boolean(enabled);
    set({ fxPassEnabled: val });
    storageSet(STORAGE_KEYS.fxPass, val ? "on" : "off");
  },

  setTurnSensitivity: (value) => {
    const turnSensitivity = normalizeTurn(value);
    set({ turnSensitivity });
    storageSet(STORAGE_KEYS.turnSensitivity, String(turnSensitivity));
  },

  setSteadyCamera: (enabled) => {
    set({ steadyCamera: Boolean(enabled) });
    storageSet(STORAGE_KEYS.steadyCamera, enabled ? "on" : "off");
  },

  setMotionBlur: (enabled) => {
    set({ motionBlur: Boolean(enabled) });
    storageSet(STORAGE_KEYS.motionBlur, enabled ? "on" : "off");
  },

  setMotionBlurStrength: (value) => {
    const motionBlurStrength = normalizeBlur(value);
    set({ motionBlurStrength });
    storageSet(STORAGE_KEYS.motionBlurStrength, String(motionBlurStrength));
  },

  setFrameLimit: (value) => {
    const frameLimit = normalizeFrameLimit(value);
    set({ frameLimit });
    storageSet(STORAGE_KEYS.frameLimit, String(frameLimit));
  },

  setRenderScale: (value) => {
    const renderScale = normalizePercent(value);
    set({ renderScale });
    storageSet(STORAGE_KEYS.renderScale, String(renderScale));
  },

  setBrightness: (value) => {
    const brightness = normalizePercent(value);
    set({ brightness });
    storageSet(STORAGE_KEYS.brightness, String(brightness));
  },

  setShowFps: (enabled) => {
    set({ showFps: Boolean(enabled) });
    storageSet(STORAGE_KEYS.showFps, enabled ? "on" : "off");
  },

  setFightHints: (enabled) => {
    set({ fightHints: Boolean(enabled) });
    storageSet(STORAGE_KEYS.fightHints, enabled ? "on" : "off");
  },

  setImpactFlashesEnabled: (enabled) => {
    const val = Boolean(enabled);
    set({ impactFlashesEnabled: val });
    storageSet(STORAGE_KEYS.impactFlashes, val ? "on" : "off");
  },

  setQualityTier: (tier) => {
    if (!VALID_TIERS.includes(tier)) return;
    set({ qualityTier: tier });
    storageSet(STORAGE_KEYS.qualityTier, tier);
  },

  setSelectedLevelId: (levelId) => {
    set({ selectedLevelId: levelId });
    if (levelId) storageSet(STORAGE_KEYS.level, levelId);
  },

  setAiDifficulty: (difficulty) => {
    const val = normalizeDifficulty(difficulty, DEFAULT_SOLO);
    set({ aiDifficulty: val });
    storageSet(STORAGE_KEYS.aiDifficulty, val);
  },

  setAnnouncerVoiceEnabled: (enabled) => {
    const val = Boolean(enabled);
    set({ announcerVoiceEnabled: val });
    storageSet(STORAGE_KEYS.announcerVoice, val ? "on" : "off");
  },

  setAnnouncerCalloutsEnabled: (enabled) => {
    const val = Boolean(enabled);
    set({ announcerCalloutsEnabled: val });
    storageSet(STORAGE_KEYS.announcerCallouts, val ? "on" : "off");
  },
}));
