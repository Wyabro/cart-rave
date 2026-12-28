import { normalizeRoomCode } from "../../shared/roomCodes.js";

/**
 * desktopBridge.js — Runtime boundary between Cart Clash and the desktop shell (Electron)
 * plus isolated Steam interface.
 *
 * Browser builds get a no-op fallback. Electron builds inject
 * `window.__cartClashDesktop` via `electron/preload.cjs` (contextIsolation + sandbox).
 * Game simulation, rendering, and P2P netcode remain 100% shared across browser and desktop.
 */

/**
 * @typedef {{
 *   available: boolean,
 *   initialized: boolean,
 *   appId: number | null,
 *   steamId: string | null,
 *   personaName: string | null,
 *   overlayEnabled: boolean,
 *   reason?: string,
 * }} SteamStatus
 */

/**
 * @typedef {{
 *   network?: import("../netcode/steamRoom").SteamNetwork,
 *   getStatus: () => Promise<SteamStatus>,
 *   onRoomInvite?: (callback: (code: string) => void) => () => void,
 *   openInviteOverlay: (roomCode: string) => Promise<{ ok: boolean, reason?: string }>,
 *   setRichPresence: (patch: Record<string, string>) => Promise<{ ok: boolean, reason?: string }>,
 * }} SteamInterface
 */

/**
 * Sizes are real pixels. `fullscreenHeight` 0 means the display's own resolution.
 * @typedef {{
 *   fullscreen: boolean,
 *   windowSize: { width: number, height: number },
 *   windowSizes: Array<{ width: number, height: number }>,
 *   fullscreenHeight: number,
 *   fullscreenSizes: Array<{ width: number, height: number }>,
 * }} DisplayState
 */

/**
 * @typedef {{
 *   runtime: "electron" | "browser",
 *   getInfo: () => Promise<{
 *     runtime: "electron" | "browser",
 *     platform: string,
 *     arch: string,
 *     packaged: boolean,
 *     appVersion: string | null,
 *     versions: Record<string, string> | null,
 *   }>,
 *   isFocused?: () => Promise<boolean>,
 *   isFullscreen: () => Promise<boolean>,
 *   setFullscreen: (flag: boolean) => Promise<boolean>,
 *   toggleFullscreen: () => Promise<boolean>,
 *   getDisplay?: () => Promise<DisplayState | null>,
 *   setWindowSize?: (width: number, height: number) => Promise<DisplayState | null>,
 *   setFullscreenHeight?: (height: number) => Promise<DisplayState | null>,
 *   writeClipboardText?: (text: string) => Promise<boolean>,
 *   keepAwake?: () => void,
 *   saveProgress?: () => boolean,
 *   quit: () => Promise<void>,
 *   onFocusChange: (callback: (focused: boolean) => void) => () => void,
 *   onFullscreenChange?: (callback: (isFullscreen: boolean) => void) => () => void,
 *   steam: SteamInterface,
 * }} DesktopBridge
 */

/** @type {SteamInterface} */
const BROWSER_STEAM_FALLBACK = Object.freeze({
  getStatus: async () => ({
    available: false,
    initialized: false,
    appId: null,
    steamId: null,
    personaName: null,
    overlayEnabled: false,
    reason: "browser-runtime",
  }),
  openInviteOverlay: async () => ({ ok: false, reason: "browser-runtime" }),
  setRichPresence: async () => ({ ok: false, reason: "browser-runtime" }),
});

/** @type {DesktopBridge} */
const BROWSER_DESKTOP_FALLBACK = Object.freeze({
  runtime: /** @type {"browser"} */ ("browser"),
  getInfo: async () => ({
    runtime: /** @type {"browser"} */ ("browser"),
    platform: typeof navigator !== "undefined" ? navigator.platform || "web" : "web",
    arch: "unknown",
    packaged: false,
    appVersion: null,
    versions: null,
  }),
  isFocused: async () => Boolean(
    typeof document !== "undefined"
      ? !document.hidden && (typeof document.hasFocus !== "function" || document.hasFocus())
      : true,
  ),
  isFullscreen: async () => Boolean(typeof document !== "undefined" && document.fullscreenElement),
  setFullscreen: async (flag) => {
    if (typeof document === "undefined") return false;
    try {
      if (flag && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else if (!flag && document.fullscreenElement) {
        await document.exitFullscreen?.();
      }
    } catch {
      /* fullscreen gesture or unsupported */
    }
    return Boolean(document.fullscreenElement);
  },
  toggleFullscreen: async () => {
    const cur = await BROWSER_DESKTOP_FALLBACK.isFullscreen();
    return BROWSER_DESKTOP_FALLBACK.setFullscreen(!cur);
  },
  writeClipboardText: async (text) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(text ?? ""));
        return true;
      }
    } catch {
      /* clipboard blocked or unavailable */
    }
    return false;
  },
  quit: async () => {
    /* no-op in browser */
  },
  onFocusChange: () => () => {},
  onFullscreenChange: (callback) => {
    if (typeof document === "undefined" || typeof callback !== "function") return () => {};
    const handler = () => {
      try {
        callback(Boolean(document.fullscreenElement));
      } catch {
        /* isolate listener errors */
      }
    };
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  },
  steam: BROWSER_STEAM_FALLBACK,
});

/**
 * Read the raw preload-injected bridge if present.
 * @returns {DesktopBridge | null}
 */
function readInjectedBridge() {
  try {
    if (typeof window === "undefined") return null;
    const raw = /** @type {any} */ (window).__cartClashDesktop;
    if (raw && raw.runtime === "electron" && typeof raw.getInfo === "function") {
      return /** @type {DesktopBridge} */ (raw);
    }
  } catch {
    /* non-DOM / restricted context */
  }
  return null;
}

/** @returns {boolean} */
export function isDesktopRuntime() {
  return readInjectedBridge() !== null;
}

/** @returns {DesktopBridge} */
export function getDesktopBridge() {
  return readInjectedBridge() ?? BROWSER_DESKTOP_FALLBACK;
}

/** @returns {SteamInterface} */
export function getSteamInterface() {
  return getDesktopBridge().steam ?? BROWSER_STEAM_FALLBACK;
}

/** Deliver only Friends codes. The menu decides when to offer the join action.
 * @param {(code: string) => void} callback */
export function onDesktopRoomInvite(callback) {
  return getSteamInterface().onRoomInvite?.((raw) => {
    const code = normalizeRoomCode(raw);
    if (code) callback(code);
  }) ?? (() => {});
}
