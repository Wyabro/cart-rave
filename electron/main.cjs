"use strict";

const { app, BrowserWindow, clipboard, ipcMain, net, powerMonitor, powerSaveBlocker, protocol, screen, shell } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const displaySettings = require("./displaySettings.cjs");
const { bindDualSense } = require("./dualSense.cjs");
const { createKeepAwake } = require("./keepAwake.cjs");
const { createReports, readBuild, serverFor } = require("./reports.cjs");
const { createSaves, LOCAL_ONLY } = require("./saves.cjs");
const { createSteamNetwork } = require("./steamNetwork.cjs");
const { bindSteamPower } = require("./steamPower.cjs");
const { registerSteamIpc } = require("./steamIpc.cjs");
let steamNetwork = null;
let stopSteamPower;
const { createSteamAdapter } = require("./steamAdapter.cjs");

const APP_SCHEME = "app";
const APP_HOST = "cart-clash";
const APP_ORIGIN_PREFIX = `${APP_SCHEME}://${APP_HOST}/`;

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
const steamAdapter = createSteamAdapter({
  // Steam builds supply their native provider here. Until the page subscribes,
  // the adapter retains the latest invite. The notification itself has no data.
  notifyInvite() {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("steam:invite-ready");
  },
});
/** @type {ReturnType<typeof displaySettings.normalize>} */
let display = displaySettings.normalize(null);
/** A window size picked in fullscreen waits here until the window comes back. */
let windowSizePending = false;
const keepAwake = createKeepAwake(powerSaveBlocker);
/** @type {ReturnType<typeof createReports> | null} */
let reports = null;
let quitting = false;
let reportsFlushed = false;
let flushingReports = false;

function saveDisplay(patch) {
  display = displaySettings.normalize({ ...display, ...patch });
  displaySettings.save(app.getPath("userData"), display);
}

function applyWindowSize(win) {
  windowSizePending = false;
  if (win.isMaximized()) win.unmaximize();
  const size = displaySettings.contentSize(display, screen.getDisplayMatching(win.getBounds()));
  win.setContentSize(size.width, size.height);
  win.center();
}

function isWindowFocused(win) {
  return Boolean(win && !win.isDestroyed() && win.isFocused() && !win.isMinimized() && win.isVisible());
}

/** Every fullscreen switch goes through here, so F11 and Settings save the same choice. */
function setFullscreen(win, flag) {
  saveDisplay({ fullscreen: flag });
  win.setFullScreen(flag);
}

function displayState(win) {
  const target = screen.getDisplayMatching(win.getBounds());
  return {
    fullscreen: win.isFullScreen(),
    windowSize: { width: display.width, height: display.height },
    windowSizes: displaySettings.windowSizes(target),
    fullscreenHeight: display.fullscreenHeight,
    fullscreenSizes: displaySettings.fullscreenSizes(target),
  };
}

function parseCliFlags(argv) {
  // A Steam invite may provide a Friends code only. Do not let launch options
  // attached to the invite select a different URL, mode, or signaling server.
  if (argv.some((arg) => arg.startsWith("--cc-invite="))) return {};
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

/** @param {ReturnType<typeof createReports>} reportBridge */
function registerAppProtocol(reportBridge) {
  const distDir = getDistDir();
  protocol.handle(APP_SCHEME, async (request) => {
    try {
      const reqUrl = new URL(request.url);
      if (reqUrl.hostname !== APP_HOST) {
        return new Response("Forbidden", { status: 403 });
      }
      let pathname = decodeURIComponent(reqUrl.pathname || "/");
      if (reportBridge.handles(pathname)) return await reportBridge.forward(pathname, request);
      if (pathname === "" || pathname.endsWith("/")) pathname += "index.html";
      const filePath = path.resolve(distDir, `.${pathname}`);
      const rel = path.relative(distDir, filePath);
      if (rel.startsWith("..") || path.isAbsolute(rel)) {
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

function getAllowedDevOrigin(flags) {
  if (app.isPackaged || typeof flags.url !== "string" || !flags.url.trim()) return null;
  try {
    const target = new URL(flags.url.trim());
    return target.protocol === "http:" || target.protocol === "https:" ? target.origin : null;
  } catch {
    return null;
  }
}

function isAllowedNavigation(url, allowedDevOrigin) {
  try {
    const target = new URL(url);
    if (target.protocol === `${APP_SCHEME}:` && target.host === APP_HOST) return true;
    if (allowedDevOrigin && (target.protocol === "http:" || target.protocol === "https:") && target.origin === allowedDevOrigin) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isTrustedAppFrame(event) {
  return Boolean(event?.senderFrame?.url?.startsWith(APP_ORIGIN_PREFIX));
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
  if (flags.relayOnly === "1") target.searchParams.set("relayOnly", "1");
  return target.toString();
}

function createMainWindow(flags) {
  display = displaySettings.load(app.getPath("userData"));
  const primary = screen.getPrimaryDisplay();
  const minSize = displaySettings.minContentSize(primary);
  const win = new BrowserWindow({
    ...displaySettings.contentSize(display, primary),
    useContentSize: true,
    minWidth: minSize.width,
    minHeight: minSize.height,
    title: "Cart Clash",
    backgroundColor: "#050006",
    autoHideMenuBar: true,
    fullscreen: flags.fullscreen === true || display.fullscreen,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      additionalArguments: steamNetwork ? ["--cc-steam-network"] : [],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  bindDualSense(win, APP_ORIGIN_PREFIX);

  // External links open in the OS browser instead of navigating the game window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  const allowedDevOrigin = getAllowedDevOrigin(flags);
  win.webContents.on("will-navigate", (event, url) => {
    if (isAllowedNavigation(url, allowedDevOrigin)) return;
    event.preventDefault();
    if (/^(https?:\/\/|mailto:)/i.test(url)) {
      void shell.openExternal(url);
    }
  });

  // Standard desktop fullscreen shortcuts (F11 / Alt+Enter).
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const isF11 = input.key === "F11";
    const isAltEnter = input.alt && !input.control && !input.meta && input.key === "Enter";
    if (isF11 || isAltEnter) {
      event.preventDefault();
      if (input.isAutoRepeat) return;
      setFullscreen(win, !win.isFullScreen());
    }
  });

  // Windows can minimize or hide a focused window without sending blur. Treat
  // that as focus loss even when Chromium keeps the renderer active.
  let lastFocus;
  function reportFocus(focused) {
    const next = Boolean(focused);
    if (next === lastFocus) return;
    lastFocus = next;
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send("desktop:focus-change", next);
    }
  }
  win.on("focus", () => reportFocus(!win.isMinimized() && win.isVisible()));
  win.on("blur", () => {
    keepAwake.stop();
    reportFocus(false);
  });
  win.on("minimize", () => {
    keepAwake.stop();
    reportFocus(false);
  });
  win.on("hide", () => {
    keepAwake.stop();
    reportFocus(false);
  });
  win.on("show", () => reportFocus(isWindowFocused(win)));
  win.on("restore", () => reportFocus(isWindowFocused(win)));
  win.on("enter-full-screen", () => {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send("desktop:fullscreen-change", true);
    }
    // Reconcile if Windows emitted a transient blur during the fullscreen style switch.
    if (isWindowFocused(win)) reportFocus(true);
  });
  win.on("resized", () => {
    if (win.isFullScreen() || win.isMaximized()) return;
    const [width, height] = win.getContentSize();
    const { scaleFactor } = screen.getDisplayMatching(win.getBounds());
    saveDisplay({ width: Math.round(width * scaleFactor), height: Math.round(height * scaleFactor) });
  });
  win.on("leave-full-screen", () => {
    if (windowSizePending) applyWindowSize(win);
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send("desktop:fullscreen-change", false);
    }
    // Reconcile if Windows emitted a transient blur while leaving fullscreen.
    if (isWindowFocused(win)) reportFocus(true);
  });
  // Messages sent while a page unloads can be lost, so save first and then close.
  // A stuck page gets one second.
  let saved = false;
  let closing = false;
  /** @type {(() => void) | null} */
  let flushCleanup = null;
  win.on("close", (event) => {
    if (saved || win.webContents.isCrashed()) return;
    if (!win.webContents.getURL().startsWith(`${APP_SCHEME}:`)) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    const onFlushed = (flushEvent) => {
      if (flushEvent.sender === win.webContents && isTrustedAppFrame(flushEvent)) finish();
    };
    const timer = setTimeout(finish, 1000);
    flushCleanup = () => {
      clearTimeout(timer);
      ipcMain.removeListener("save:flushed", onFlushed);
      flushCleanup = null;
    };
    function finish() {
      if (saved) return;
      saved = true;
      closing = false;
      flushCleanup?.();
      if (!win.isDestroyed()) win.close();
      if (quitting) app.quit();
    }
    ipcMain.on("save:flushed", onFlushed);
    win.webContents.send("save:flush");
  });
  win.on("closed", () => {
    flushCleanup?.();
    keepAwake.stop();
    mainWindow = null;
  });

  void win.loadURL(buildStartUrl(flags));
  if (flags.devtools === true) {
    win.webContents.openDevTools({ mode: "detach" });
  }
  win.webContents.on("did-navigate", () => steamNetwork?.leave());
  win.webContents.on("render-process-gone", () => steamNetwork?.leave());
  win.on("closed", () => steamNetwork?.leave());
  mainWindow = win;
}

function registerIpcHandlers() {
  const handleTrusted = (channel, handler, fallback = null) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isTrustedAppFrame(event)) return typeof fallback === "function" ? fallback() : fallback;
      return handler(event, ...args);
    });
  };

  handleTrusted("desktop:get-info", () => ({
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
  handleTrusted("desktop:is-focused", () => isWindowFocused(mainWindow), false);
  handleTrusted("desktop:is-fullscreen", () => Boolean(mainWindow?.isFullScreen()), false);
  handleTrusted("desktop:set-fullscreen", (_event, flag) => {
    if (!mainWindow) return false;
    setFullscreen(mainWindow, Boolean(flag));
    return mainWindow.isFullScreen();
  }, false);
  handleTrusted("desktop:toggle-fullscreen", () => {
    if (!mainWindow) return false;
    setFullscreen(mainWindow, !mainWindow.isFullScreen());
    return mainWindow.isFullScreen();
  }, false);
  handleTrusted("desktop:get-display", () => (mainWindow ? displayState(mainWindow) : null));
  handleTrusted("desktop:set-window-size", (_event, size) => {
    if (!mainWindow) return null;
    const allowed = displayState(mainWindow).windowSizes
      .some(({ width, height }) => width === size?.width && height === size?.height);
    if (allowed) {
      saveDisplay({ width: size.width, height: size.height });
      if (mainWindow.isFullScreen()) windowSizePending = true;
      else applyWindowSize(mainWindow);
    }
    return displayState(mainWindow);
  });
  handleTrusted("desktop:set-fullscreen-height", (_event, height) => {
    if (!mainWindow) return null;
    const [native, ...lower] = displayState(mainWindow).fullscreenSizes;
    if (height === native.height) saveDisplay({ fullscreenHeight: 0 });
    else if (lower.some((size) => size.height === height)) saveDisplay({ fullscreenHeight: height });
    return displayState(mainWindow);
  });
  handleTrusted("desktop:write-clipboard", (_event, text) => {
    try {
      clipboard.writeText(String(text ?? ""));
      return true;
    } catch {
      return false;
    }
  }, false);
  const saves = createSaves(app.getPath("userData"));
  // Synchronous, so the save is loaded before the game reads it and written before the window closes.
  ipcMain.on("save:open", (event, data, id) => {
    if (!isTrustedAppFrame(event)) {
      event.returnValue = null;
      return;
    }
    event.returnValue = { ...saves.open(data, id), localOnly: [...LOCAL_ONLY] };
  });
  ipcMain.on("save:write", (event, data, id) => {
    if (!isTrustedAppFrame(event)) {
      event.returnValue = null;
      return;
    }
    event.returnValue = saves.write(data, id);
  });
  ipcMain.on("desktop:keep-awake", (event) => {
    if (!isTrustedAppFrame(event)) return;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused() && !mainWindow.isMinimized()) {
      keepAwake.ping();
    }
  });
  handleTrusted("desktop:quit", () => {
    app.quit();
  }, undefined);

  registerSteamIpc(ipcMain, event =>
    isTrustedAppFrame(event) && event.sender === mainWindow?.webContents &&
      event.senderFrame === event.sender.mainFrame ? steamNetwork : null);
  // Isolated Steam IPC surface — delegates strictly to steamAdapter.cjs.
  handleTrusted("steam:get-status", () => steamAdapter.getStatus());
  handleTrusted("steam:take-invite", () => steamAdapter.takeInvite());
  handleTrusted(
    "steam:open-invite-overlay",
    (_event, roomCode) => steamAdapter.openInviteOverlay(roomCode),
    () => ({ ok: false, reason: "untrusted-frame" }),
  );
  handleTrusted(
    "steam:set-rich-presence",
    (_event, patch) => steamAdapter.setRichPresence(patch),
    () => ({ ok: false, reason: "untrusted-frame" }),
  );
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    steamAdapter.receiveArgs(argv);
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    const flags = parseCliFlags(process.argv.slice(1));
    steamAdapter.init();
    const provider = steamAdapter.networkProvider();
    if (provider) {
      try {
        const info = JSON.parse(require("node:fs").readFileSync(path.join(path.dirname(process.execPath), "BUILD_INFO.json"), "utf8"));
        steamNetwork = createSteamNetwork({
          provider, build: info?.bundle, protocol: info?.protocol,
          emit: event => {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("steam:network-event", event);
          },
        });
        stopSteamPower = bindSteamPower(powerMonitor, steamNetwork, { provider });
      } catch (err) {
        console.warn("[CartClash] Steam networking disabled:", err);
        steamNetwork = null;
      }
    }
    steamAdapter.receiveArgs(process.argv.slice(1));
    reports = createReports({
      server: serverFor({ party: flags.party, packaged: app.isPackaged }),
      fetch: (url, init) => net.fetch(url, init),
      build: readBuild(path.dirname(process.execPath)),
    });
    app.on("render-process-gone", (_event, _contents, details) => {
      keepAwake.stop();
      reports?.crash("page", details);
    });
    app.on("child-process-gone", (_event, details) => reports?.crash(details.type, details));
    registerAppProtocol(reports);
    registerIpcHandlers();
    createMainWindow(flags);
  });

  app.on("before-quit", () => {
    quitting = true;
    keepAwake.stop();
  });

  // Flush after all windows have closed so pagehide analytics (session_end) land first.
  app.on("will-quit", (event) => {
    if (reportsFlushed) return;
    event.preventDefault();
    if (flushingReports) return;
    flushingReports = true;
    const pending = reports ? reports.flush(1500) : Promise.resolve();
    void pending.finally(() => {
      reportsFlushed = true;
      flushingReports = false;
      // An empty queue resolves immediately. Let Electron finish cancelling
      // this will-quit event before asking it to quit again.
      setImmediate(() => app.quit());
    });
  });

  app.on("window-all-closed", () => {
    stopSteamPower?.();
    steamAdapter.shutdown();
    if (process.platform !== "darwin") app.quit();
  });
}
