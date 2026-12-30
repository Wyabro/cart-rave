"use strict";

const { contextBridge, ipcRenderer } = require("electron");

/**
 * Save file (electron/saves.cjs). This runs before any page script, so the game starts with the
 * right localStorage. Changes are checked every few seconds and before the window closes.
 */
const SAVE_ID = "cartClashSaveId";
const SAVE_CHECK_MS = 5000;
const TRUSTED_ORIGIN = location.protocol === "app:" && location.host === "cart-clash";

/** @param {Set<string> | null} [localOnly] */
function snapshot(localOnly) {
  /** @type {string[]} */
  const keys = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith("cartRave") && !localOnly?.has(key)) keys.push(key);
  }
  keys.sort();
  /** @type {Record<string, string>} */
  const data = {};
  for (const key of keys) data[key] = localStorage.getItem(key) ?? "";
  return data;
}

function rememberSave(id) {
  if (id && id !== localStorage.getItem(SAVE_ID)) localStorage.setItem(SAVE_ID, id);
}

if (TRUSTED_ORIGIN) {
  /** @type {((force?:boolean) => boolean) | null} */
  let saveChanges = null;
  try {
    const save = ipcRenderer.sendSync("save:open", snapshot(null), localStorage.getItem(SAVE_ID));
    if (save && typeof save === "object") {
      const localOnly = new Set(Array.isArray(save.localOnly) ? save.localOnly : []);
      for (const key of save.remove ?? []) localStorage.removeItem(key);
      for (const [key, value] of Object.entries(save.data ?? {})) localStorage.setItem(key, value);
      rememberSave(save.id);

      let last = save.id ? JSON.stringify(snapshot(localOnly)) : null;
      saveChanges = (force = false) => {
        const currentId = localStorage.getItem(SAVE_ID);
        const data = snapshot(localOnly);
        if (!currentId && Object.keys(data).length === 0) return false;
        const text = JSON.stringify(data);
        if (!force && text === last) return true;
        const id = ipcRenderer.sendSync("save:write", data, currentId);
        if (!id) return false;
        rememberSave(id);
        last = text;
        return true;
      };
      setInterval(saveChanges, SAVE_CHECK_MS);
    }
  } catch (error) {
    console.warn("[CartClash] Save file unavailable. Progress stays in browser storage.", error);
  }
  ipcRenderer.on("save:flush", () => {
    try {
      saveChanges?.();
    } catch {
      /* best effort before window closes */
    } finally {
      ipcRenderer.send("save:flushed");
    }
  });

  /**
   * Preload boundary — exposes only the minimal desktop + Steam interface to the
   * renderer process (`window.__cartClashDesktop`). No Node APIs or raw ipcRenderer
   * are exposed to game code.
   */
  contextBridge.exposeInMainWorld("__cartClashDesktop", Object.freeze({
    runtime: "electron",
    // Only expose the result. The renderer cannot supply paths, data or file IDs.
    saveProgress() {
      try {
        return saveChanges?.(true) === true;
      } catch {
        return false;
      }
    },
    getInfo: () => ipcRenderer.invoke("desktop:get-info"),
    isFocused: () => ipcRenderer.invoke("desktop:is-focused"),
    isFullscreen: () => ipcRenderer.invoke("desktop:is-fullscreen"),
    setFullscreen: (flag) => ipcRenderer.invoke("desktop:set-fullscreen", Boolean(flag)),
    toggleFullscreen: () => ipcRenderer.invoke("desktop:toggle-fullscreen"),
    getDisplay: () => ipcRenderer.invoke("desktop:get-display"),
    setWindowSize: (width, height) =>
      ipcRenderer.invoke("desktop:set-window-size", { width: Number(width), height: Number(height) }),
    setFullscreenHeight: (height) => ipcRenderer.invoke("desktop:set-fullscreen-height", Number(height)),
    writeClipboardText: (text) => ipcRenderer.invoke("desktop:write-clipboard", String(text ?? "")),
    keepAwake: () => ipcRenderer.send("desktop:keep-awake"),
    quit: () => ipcRenderer.invoke("desktop:quit"),
    onFocusChange: (callback) => {
      if (typeof callback !== "function") return () => {};
      const handler = (_event, focused) => {
        try {
          callback(Boolean(focused));
        } catch {
          /* isolate renderer callback errors */
        }
      };
      ipcRenderer.on("desktop:focus-change", handler);
      return () => ipcRenderer.removeListener("desktop:focus-change", handler);
    },
    onFullscreenChange: (callback) => {
      if (typeof callback !== "function") return () => {};
      const handler = (_event, isFullscreen) => {
        try {
          callback(Boolean(isFullscreen));
        } catch {
          /* isolate renderer callback errors */
        }
      };
      ipcRenderer.on("desktop:fullscreen-change", handler);
      return () => ipcRenderer.removeListener("desktop:fullscreen-change", handler);
    },
    steam: Object.freeze({
      ...(typeof process !== "undefined" && process.isMainFrame && process.argv.includes("--cc-steam-network") ? {
        network: Object.freeze({
          reserve: kind => ipcRenderer.invoke("steam:network-reserve", kind),
          open: room => ipcRenderer.invoke("steam:network-open", room),
          leave: () => ipcRenderer.invoke("steam:network-leave"),
          send: (to, lane, bytes, epoch, lobbyId) =>
            ipcRenderer.invoke("steam:network-send", to, lane, bytes, epoch, lobbyId),
          onEvent(listener) {
            if (typeof listener !== "function") return () => {};
            const receive = (_event, data) => {
              try { listener(data); } catch { /* isolate renderer callback errors */ }
            };
            ipcRenderer.on("steam:network-event", receive);
            return () => ipcRenderer.removeListener("steam:network-event", receive);
          },
        }),
      } : {}),
      getStatus: () => ipcRenderer.invoke("steam:get-status"),
      onRoomInvite(callback) {
        if (typeof callback !== "function") return () => {};
        let subscribed = true;
        const drain = async () => {
          try {
            const code = await ipcRenderer.invoke("steam:take-invite");
            if (subscribed && typeof code === "string") callback(code);
          } catch {
            /* No invite during renderer teardown. */
          }
        };
        ipcRenderer.on("steam:invite-ready", drain);
        void drain();
        return () => {
          subscribed = false;
          ipcRenderer.removeListener("steam:invite-ready", drain);
        };
      },
      openInviteOverlay: (roomCode) =>
        ipcRenderer.invoke("steam:open-invite-overlay", typeof roomCode === "string" ? roomCode : ""),
      setRichPresence: (patch) =>
        ipcRenderer.invoke("steam:set-rich-presence", patch && typeof patch === "object" ? patch : {}),
    }),
  }));
}
