import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, it, expect, vi } from "vitest";
import { createSteamAdapter } from "../electron/steamAdapter.cjs";
import { normalizeRoomCode } from "../shared/roomCodes.js";
import { buildInviteUrl } from "../src/utils/inviteUrl.js";

function native(overrides) {
  return {
    init: vi.fn(() => ({ available: true, initialized: true, overlayEnabled: true, ...overrides })),
    openInviteOverlay: vi.fn(() => true),
    setRichPresence: vi.fn(() => true),
    shutdown: vi.fn(),
  };
}

describe("desktop Steam invite boundary", () => {
  it("does not claim native capabilities in standalone packages", () => {
    const steam = createSteamAdapter();
    steam.init();
    expect(steam.getStatus()).toMatchObject({ available: false, initialized: false, overlayEnabled: false });
    expect(steam.openInviteOverlay("MILK2")).toEqual({ ok: false, reason: "steamworks-not-linked" });
    expect(steam.setRichPresence({ status: "Lobby" }).ok).toBe(false);
  });

  it("exposes only a validated code from launch or a second instance, latest invite once", () => {
    const notifyInvite = vi.fn();
    const steam = createSteamAdapter({ notifyInvite });
    expect(steam.receiveArgs(["CartClash.exe", "--cc-invite=milk2"])).toBe(true);
    expect(steam.receiveArgs(["--cc-invite=OATS3", "--party=bad"])).toBe(true);
    expect(steam.receiveArgs(["--cc-invite=OATS3", "--cc-invite=BEET8"])).toBe(false);
    expect(steam.receiveArgs(["--room=solo"])).toBe(false);
    expect(notifyInvite).toHaveBeenCalledTimes(2);
    expect(steam.takeInvite()).toBe("OATS3");
    expect(steam.takeInvite()).toBeNull();
  });

  it.each(["", "a", "A".repeat(17), "SoLo2", "testdrive2", "quickplayNA123", "A/B", "HI&party=X", "--url=x", "AA --party=x"])(
    "rejects invalid and reserved modes on both sides of Steam (%s)", (raw) => {
      const provider = native();
      const steam = createSteamAdapter({ provider });
      steam.init();
      expect(normalizeRoomCode(raw)).toBeNull();
      expect(steam.receiveArgs(["--cc-invite=" + raw])).toBe(false);
      expect(steam.openInviteOverlay(raw)).toEqual({ ok: false, reason: "invalid-room" });
      expect(provider.openInviteOverlay).not.toHaveBeenCalled();
      expect(steam.takeInvite()).toBeNull();
    },
  );

  it("round trips the same connect string for launch and running callbacks, then shuts down", async () => {
    const provider = native({ launchCommand: "--cc-invite=mIlk7", nativeHandle: "private" });
    const steam = createSteamAdapter({ provider });
    steam.init();
    expect(steam.getStatus()).not.toHaveProperty("nativeHandle");
    expect(steam.takeInvite()).toBe("MILK7");
    const [receive] = provider.init.mock.calls[0];
    expect(await steam.openInviteOverlay("kale7392")).toEqual({ ok: true });
    expect(provider.openInviteOverlay).toHaveBeenCalledWith("--cc-invite=KALE7392");
    receive(provider.openInviteOverlay.mock.calls[0][0]);
    expect(steam.takeInvite()).toBe("KALE7392");
    receive("--cc-invite=BAD --party=evil");
    expect(steam.takeInvite()).toBeNull();
    steam.shutdown();
    receive("--cc-invite=BEET7");
    expect(steam.takeInvite()).toBeNull();
    expect(provider.shutdown).toHaveBeenCalledTimes(1);
    expect(steam.getStatus().initialized).toBe(false);
  });

  it("blocks arbitrary rich presence connect strings", async () => {
    const provider = native();
    const steam = createSteamAdapter({ provider });
    steam.init();
    expect(steam.setRichPresence({ status: "Lobby", connect: "--party=bad" }).ok).toBe(false);
    expect(await steam.setRichPresence({ status: "Lobby" })).toEqual({ ok: true });
    expect(provider.setRichPresence).toHaveBeenCalledExactlyOnceWith({ status: "Lobby" });
  });

  it("handles overlay disabled, startup failure, rejected calls and native exceptions", async () => {
    const provider = native({ overlayEnabled: false });
    const steam = createSteamAdapter({ provider });
    steam.init();
    expect(steam.openInviteOverlay("CAKE3").reason).toBe("overlay-disabled");
    expect(provider.openInviteOverlay).not.toHaveBeenCalled();
    steam.shutdown();
    provider.init.mockImplementationOnce(() => { throw new Error("missing SDK"); });
    steam.init();
    expect(steam.getStatus().available).toBe(false);
    const enabled = native();
    const live = createSteamAdapter({ provider: enabled });
    live.init();
    enabled.openInviteOverlay.mockRejectedValueOnce(new Error("unavailable")).mockReturnValueOnce(false);
    expect((await live.openInviteOverlay("BEET9")).ok).toBe(false);
    expect((await live.openInviteOverlay("BEET9")).ok).toBe(false);
  });
});

describe("desktop launch arguments", () => {
  it("allows explicit QA relay mode, keeps it out of invites and ignores extra Steam launch flags", () => {
    const file = resolve("electron/main.cjs");
    const load = createRequire(file);
    const electron = {
      app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => false, quit() {} },
      protocol: { registerSchemesAsPrivileged() {} },
    };
    const launch = runInNewContext(readFileSync(file, "utf8") + "\n(argv) => buildStartUrl(parseCliFlags(argv))", {
      URL, require: (name) => name === "electron" ? electron : load(name),
    });
    const url = launch(["--relayOnly=1", "--room=BEET3"]);
    expect(new URL(url).searchParams.get("relayOnly")).toBe("1");
    expect(new URL(launch(["--relayOnly=0"])).search).toBe("");
    expect(new URL(buildInviteUrl("BEET3", url)).search).toBe("?room=BEET3");
    expect(launch(["--cc-invite=BEET3", "--url=https://example.invalid", "--room=solo", "--party=x"]))
      .toBe("app://cart-clash/index.html");
  });
});

describe("sandbox preload", () => {
  it("drains pre-existing and running invites without passing IPC events into the page", async () => {
    const ipcRenderer = new EventEmitter();
    const steam = createSteamAdapter({ notifyInvite: () => ipcRenderer.emit("steam:invite-ready", { sender: "private" }) });
    steam.receiveArgs(["--cc-invite=BEET4"]);
    ipcRenderer.invoke = async (key) => key === "steam:take-invite" ? steam.takeInvite() : null;
    ipcRenderer.sendSync = () => null;
    const contextBridge = { exposeInMainWorld: vi.fn() };
    runInNewContext(readFileSync("electron/preload.cjs", "utf8"), {
      require: () => ({ contextBridge, ipcRenderer }),
      location: { protocol: "app:", host: "cart-clash" },
      localStorage: { length: 0, getItem: () => null },
    });
    const callback = vi.fn();
    const bridge = contextBridge.exposeInMainWorld.mock.calls[0][1];
    const unsubscribe = bridge.steam.onRoomInvite(callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalledWith("BEET4"));
    steam.receiveArgs(["--cc-invite=milk9"]);
    await vi.waitFor(() => expect(callback.mock.calls).toEqual([["BEET4"], ["MILK9"]]));
    unsubscribe();
    expect(ipcRenderer.listenerCount("steam:invite-ready")).toBe(0);
  });
});
