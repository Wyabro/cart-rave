"use strict";

// Test-only Electron entry point. The production preload and Steam IPC handlers
// run unchanged, with an in-memory lobby service instead of a native Steam client.
const { app, BrowserWindow, ipcMain, net, protocol, session } = require("electron");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { bindSteamPower } = require("../electron/steamPower.cjs");
const { pathToFileURL } = require("node:url");
const { registerSteamIpc } = require("../electron/steamIpc.cjs");
const { createSteamNetwork } = require("../electron/steamNetwork.cjs");

const dist = path.resolve(__dirname, "../dist");
const clients = new Map();
const blocked = [];
let protocolVersion;
const packets = { input: 0, state: 0, control: 0, event: 0 };
let hub;
let serial = 0;

protocol.registerSchemesAsPrivileged([{
  scheme: "app",
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

function localFile(request) {
  const url = new URL(request.url);
  if (url.pathname === "/") url.pathname = "/index.html";
  const file = path.resolve(dist, "." + decodeURIComponent(url.pathname));
  if (url.host !== "cart-clash" || !file.startsWith(dist + path.sep)) {
    return new Response(null, { status: 403 });
  }
  // ?diag attempts captures of long frames. Keep them in this test process.
  if (url.pathname === "/api/captures") return Response.json({ id: "local-test" });
  if (url.pathname.startsWith("/api/")) {
    blocked.push(url.pathname);
    return new Response(null, { status: 403 });
  }
  return net.fetch(pathToFileURL(file).href);
}

// No real save files, account, clipboard, display changes or crash uploads.
ipcMain.on("save:open", event => { event.returnValue = null; });
ipcMain.handle("desktop:get-info", () => ({ runtime: "electron", platform: process.platform, packaged: false }));
ipcMain.handle("desktop:is-focused", () => true);
ipcMain.handle("desktop:is-fullscreen", () => false);
ipcMain.handle("desktop:get-display", () => null);
ipcMain.handle("steam:get-status", () => ({ available: false, initialized: false, overlayEnabled: false }));
ipcMain.handle("steam:take-invite", () => null);
ipcMain.handle("steam:set-rich-presence", () => ({ ok: false }));
registerSteamIpc(ipcMain, event => {
  if (event.senderFrame !== event.sender.mainFrame ||
      !event.senderFrame.url.startsWith("app://cart-clash/")) return null;
  return clients.get(event.sender)?.network ?? null;
});

function player(id) {
  const client = [...clients.values()].find(c => c.id === id);
  if (!client) throw new Error("Missing lab client " + id);
  return client;
}

function open(id) {
  const storage = session.fromPartition("lab-" + (++serial));
  storage.protocol.handle("app", localFile);
  storage.webRequest.onBeforeRequest((details, callback) => {
    const cancel = /^(?:https?|wss?):/i.test(details.url);
    if (cancel) blocked.push(details.url);
    callback({ cancel });
  });
  const win = new BrowserWindow({
    width: 900, height: 600, show: false, useContentSize: true,
    webPreferences: {
      session: storage,
      preload: path.resolve(__dirname, "../electron/preload.cjs"),
      additionalArguments: ["--cc-steam-network"],
      sandbox: true, nodeIntegration: false, contextIsolation: true,
      backgroundThrottling: false,
    },
  });
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  // Inject loss at the native callback boundary. Only the test driver in
  // Electron's main process can access these controls.
  const client = { id, win, session: null };
  const provider = hub.provider(id);
  for (const method of ["join", "create"]) {
    const connect = provider[method];
    provider[method] = async (options, notify) => {
      const session = await connect(options, notify);
      if (session) {
        const { lobbyId, epoch } = session;
        client.session = { lobbyId, epoch };
        client.disconnect = () => notify({ type: "disconnected", lobbyId });
      }
      return session;
    };
  }
  const network = createSteamNetwork({
    provider, build: "test", protocol: protocolVersion,
    emit(event) {
      if (contents.isDestroyed()) return;
      if (event.type === "packet") {
        packets[event.lane]++;
        if (event.lane === "input" && event.payload.byteLength !== 32) blocked.push("invalid input size");
      }
      contents.send("steam:network-event", event);
    },
  });
  client.network = network;
  client.power = new EventEmitter();
  const unbind = bindSteamPower(client.power, network, { provider });
  clients.set(contents, client);
  win.on("closed", () => {
    unbind();
    clients.delete(contents);
    network.leave();
  });
  // Give Playwright time to install its page instrumentation before game boot.
  void win.loadURL("about:blank");
}

app.whenReady().then(async () => {
  protocolVersion = (await import("../shared/protocol.js")).PROTOCOL_VERSION;
  const { createSteamHub } = await import("../tests/helpers/steamLobby.mjs");
  hub = createSteamHub();
  globalThis.steamLab = {
    open, status: () => ({ blocked, packets }),
    session: id => player(id).session,
    suspend: id => player(id).power.emit("suspend"),
    resume: id => player(id).power.emit("resume"),
    disconnect: id => player(id).disconnect(),
  };
  open("76561198000000001");
}).catch(error => {
  console.error(error);
  app.exit(1);
});
