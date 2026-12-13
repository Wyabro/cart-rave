import { describe, it, expect, afterEach } from "vitest";
import {
  isDesktopRuntime,
  getDesktopBridge,
  getSteamInterface,
} from "../src/utils/desktopBridge.js";

describe("desktopBridge", () => {
  afterEach(() => {
    if (typeof window !== "undefined") {
      delete /** @type {any} */ (window).__cartClashDesktop;
    }
  });

  it("falls back cleanly to browser runtime when no Electron preload bridge exists", async () => {
    expect(isDesktopRuntime()).toBe(false);
    const bridge = getDesktopBridge();
    expect(bridge.runtime).toBe("browser");

    const info = await bridge.getInfo();
    expect(info.runtime).toBe("browser");
    expect(info.packaged).toBe(false);

    const steam = getSteamInterface();
    const status = await steam.getStatus();
    expect(status.available).toBe(false);
    expect(status.initialized).toBe(false);
    expect(status.reason).toBe("browser-runtime");

    const invite = await steam.openInviteOverlay("ABCD");
    expect(invite.ok).toBe(false);
  });

  it("delegates to the injected Electron bridge and isolated Steam interface when present", async () => {
    const fakeSteam = {
      getStatus: async () => ({
        available: false,
        initialized: false,
        appId: null,
        steamId: null,
        personaName: null,
        overlayEnabled: false,
        reason: "steamworks-not-linked",
      }),
      openInviteOverlay: async (code) => ({ ok: true, reason: code }),
      setRichPresence: async () => ({ ok: true }),
    };

    const fakeBridge = {
      runtime: "electron",
      getInfo: async () => ({
        runtime: "electron",
        platform: "win32",
        arch: "x64",
        packaged: true,
        appVersion: "0.1.0",
        versions: { electron: "35.0.0" },
      }),
      isFullscreen: async () => true,
      setFullscreen: async (flag) => Boolean(flag),
      toggleFullscreen: async () => false,
      quit: async () => {},
      onFocusChange: () => () => {},
      steam: fakeSteam,
    };

    /** @type {any} */ (globalThis).window = /** @type {any} */ (globalThis).window || {};
    /** @type {any} */ (window).__cartClashDesktop = fakeBridge;

    expect(isDesktopRuntime()).toBe(true);
    expect(getDesktopBridge()).toBe(fakeBridge);

    const info = await getDesktopBridge().getInfo();
    expect(info.runtime).toBe("electron");
    expect(info.packaged).toBe(true);

    const steam = getSteamInterface();
    const status = await steam.getStatus();
    expect(status.reason).toBe("steamworks-not-linked");

    const invite = await steam.openInviteOverlay("ROOM42");
    expect(invite).toEqual({ ok: true, reason: "ROOM42" });
  });
});
