"use strict";

const { contextBridge, ipcRenderer } = require("electron");

/**
 * Preload boundary — exposes only the minimal desktop + Steam interface to the
 * renderer process (`window.__cartClashDesktop`). No Node APIs or raw ipcRenderer
 * are exposed to game code.
 */
contextBridge.exposeInMainWorld("__cartClashDesktop", Object.freeze({
  runtime: "electron",
  getInfo: () => ipcRenderer.invoke("desktop:get-info"),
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
    getStatus: () => ipcRenderer.invoke("steam:get-status"),
    openInviteOverlay: (roomCode) =>
      ipcRenderer.invoke("steam:open-invite-overlay", String(roomCode ?? "")),
    setRichPresence: (patch) =>
      ipcRenderer.invoke("steam:set-rich-presence", patch && typeof patch === "object" ? patch : {}),
  }),
}));
