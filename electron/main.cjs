"use strict";

const { app, BrowserWindow, clipboard, ipcMain, net, powerSaveBlocker, protocol, shell } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createKeepAwake } = require("./keepAwake.cjs");
const { createReports, readBuild, serverFor } = require("./reports.cjs");
const { createSaves } = require("./saves.cjs");
const steamAdapter = require("./steamAdapter.cjs");

const APP_SCHEME = "app";
const APP_HOST = "cart-clash";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".opus": "audio/ogg; codecs=opus",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
};

// Laptops with two graphics chips can start the game on the weak one.
app.commandLine.appendSwitch("force_high_performance_gpu");

// Must be called before app.whenReady() so app:// gets full secure-context privileges
// (ES modules, fetch, WASM, WebGL2, WebRTC, localStorage, history.replaceState).
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
]);

/** @type {BrowserWindow | null} */
let mainWindow = null;

function parseCliFlags(argv) {
  /** @type {Record<string, string | boolean>} */
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq !== -1) {
      out[a.slice(2, eq)] = a.slice(eq + 1);
      continue;
    }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      out[key] = next;
      i += 1;
    } else {
      out[key] = true;
    }
  }
  return out;
}

function getDistDir() {
  return path.resolve(__dirname, "..", "dist");
}

/** @param {ReturnType<typeof createReports>} reports */
function registerAppProtocol(reports) {
  const distDir = getDistDir();
  protocol.handle(APP_SCHEME, async (request) => {
    try {
      const reqUrl = new URL(request.url);
      let pathname = decodeURIComponent(reqUrl.pathname || "/");
      if (reports.handles(pathname)) return await reports.forward(pathname, request);
      if (pathname === "" || pathname.endsWith("/")) pathname += "index.html";
      const filePath = path.resolve(distDir, `.${pathname}`);
      if (!filePath.startsWith(distDir)) {
        return new Response("Forbidden", { status: 403 });
      }
      const data = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";
      return new Response(data, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
        },
      });
    } catch {
      return new Response("Not Found", { status: 404 });
    }
  });
}

function buildStartUrl(flags) {
  const base =
    typeof flags.url === "string" && flags.url.trim()
      ? flags.url.trim()
      : `${APP_SCHEME}://${APP_HOST}/index.html`;
  const target = new URL(base);
  for (const key of ["room", "level", "preset", "diag", "hud", "quality", "party"]) {
    if (typeof flags[key] === "string" && flags[key].length > 0) {
      target.searchParams.set(key, flags[key]);
    }
  }
  return target.toString();
}

function createMainWindow(flags) {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    title: "Cart Clash",
    backgroundColor: "#050006",
    autoHideMenuBar: true,
    fullscreen: flags.fullscreen === true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  // External links open in the OS browser instead of navigating the game window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  // Standard desktop fullscreen shortcuts (F11 / Alt+Enter).
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const isF11 = input.key === "F11";
    const isAltEnter = input.alt && input.key === "Enter";
    if (isF11 || isAltEnter) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  // Windows can minimize a focused window without sending blur. Treat
  // that as focus loss even when Chromium keeps the renderer active.
  let lastFocus;
  function reportFocus(focused) {
    if (focused === lastFocus) return;
    lastFocus = focused;
    win.webContents.send("desktop:focus-change", focused);
  }
  win.on("focus", () => reportFocus(!win.isMinimized()));
  win.on("blur", () => reportFocus(false));
  win.on("minimize", () => reportFocus(false));
  win.on("restore", () => reportFocus(win.isFocused()));
  win.on("enter-full-screen", () => {
    win.webContents.send("desktop:fullscreen-change", true);
  });
  win.on("leave-full-screen", () => {
    win.webContents.send("desktop:fullscreen-change", false);
  });
  // Messages sent while a page unloads can be lost, so save first and then close.
  // A stuck page gets one second.
  let saved = false;
  win.on("close", (event) => {
    if (saved || win.webContents.isCrashed()) return;
    event.preventDefault();
    const finish = () => {
      if (saved) return;
      saved = true;
      clearTimeout(timer);
      if (!win.isDestroyed()) win.close();
    };
    const timer = setTimeout(finish, 1000);
    ipcMain.once("save:flushed", finish);
    win.webContents.send("save:flush");
  });
  win.on("closed", () => {
    mainWindow = null;
  });

  void win.loadURL(buildStartUrl(flags));
  if (flags.devtools === true) {
    win.webContents.openDevTools({ mode: "detach" });
  }
  mainWindow = win;
}

function registerIpcHandlers() {
  ipcMain.handle("desktop:get-info", () => ({
    runtime: "electron",
    platform: process.platform,
    arch: process.arch,
    packaged: app.isPackaged,
    appVersion: app.getVersion(),
    versions: {
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
    },
  }));
  ipcMain.handle("desktop:is-fullscreen", () => Boolean(mainWindow?.isFullScreen()));
  ipcMain.handle("desktop:set-fullscreen", (_event, flag) => {
    if (!mainWindow) return false;
    mainWindow.setFullScreen(Boolean(flag));
    return mainWindow.isFullScreen();
  });
  ipcMain.handle("desktop:toggle-fullscreen", () => {
    if (!mainWindow) return false;
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
    return mainWindow.isFullScreen();
  });
  ipcMain.handle("desktop:write-clipboard", (_event, text) => {
    try {
      clipboard.writeText(String(text ?? ""));
      return true;
    } catch {
      return false;
    }
  });
  const saves = createSaves(app.getPath("userData"));
  // Synchronous, so the save is loaded before the game reads it and written before the window closes.
  ipcMain.on("save:open", (event, data, id) => { event.returnValue = saves.open(data, id); });
  ipcMain.on("save:write", (event, data, id) => { event.returnValue = saves.write(data, id); });
  const keepAwake = createKeepAwake(powerSaveBlocker);
  ipcMain.on("desktop:keep-awake", () => keepAwake.ping());
  ipcMain.handle("desktop:quit", () => {
    app.quit();
  });

  // Isolated Steam IPC surface — delegates strictly to steamAdapter.cjs.
  ipcMain.handle("steam:get-status", () => steamAdapter.getStatus());
  ipcMain.handle("steam:open-invite-overlay", (_event, roomCode) =>
    steamAdapter.openInviteOverlay(roomCode),
  );
  ipcMain.handle("steam:set-rich-presence", (_event, patch) =>
    steamAdapter.setRichPresence(patch),
  );
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    const flags = parseCliFlags(process.argv.slice(1));
    steamAdapter.init();
    const reports = createReports({
      server: serverFor({ party: flags.party, packaged: app.isPackaged }),
      fetch: (url, init) => net.fetch(url, init),
      build: readBuild(path.dirname(process.execPath)),
    });
    app.on("render-process-gone", (_event, _contents, details) => reports.crash("page", details));
    app.on("child-process-gone", (_event, details) => reports.crash(details.type, details));
    registerAppProtocol(reports);
    registerIpcHandlers();
    createMainWindow(flags);
  });

  app.on("window-all-closed", () => {
    steamAdapter.shutdown();
    if (process.platform !== "darwin") app.quit();
  });
}
