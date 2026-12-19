/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { buildInviteUrl } from "../src/utils/inviteUrl.js";
import { PUBLIC_INVITE_ORIGIN } from "../src/config.js";
import { showOutdatedClientPrompt, hideOutdatedClientPrompt } from "../src/ui/updatePrompt.js";
import { getActiveGamepad, getAxis, setupInput } from "../src/input.js";
import { PROTOCOL_VERSION } from "../shared/protocol.js";

describe("PORT-02A desktop invite links", () => {
  it("converts Electron app:// origin into a valid HTTPS invite link for browser friends", () => {
    expect(buildInviteUrl("OATS3", "app://cart-clash/index.html")).toBe(
      `${PUBLIC_INVITE_ORIGIN}/?room=OATS3`,
    );
    expect(buildInviteUrl("MILK2", "app://cart-clash/index.html?room=MILK2&preset=high")).toBe(
      `${PUBLIC_INVITE_ORIGIN}/?room=MILK2`,
    );
  });

  it("converts file:// origin into a valid HTTPS invite link", () => {
    expect(buildInviteUrl("EGGS7", "file:///C:/CartClash/dist/index.html")).toBe(
      `${PUBLIC_INVITE_ORIGIN}/?room=EGGS7`,
    );
  });

  it("preserves HTTP(S) browser origins and pathnames", () => {
    expect(buildInviteUrl("OATS3", "https://www.cartclash.lol/")).toBe(
      "https://www.cartclash.lol/?room=OATS3",
    );
    expect(buildInviteUrl("OATS3", "https://cart-rave.wyabro.workers.dev/")).toBe(
      "https://cart-rave.wyabro.workers.dev/?room=OATS3",
    );
    expect(buildInviteUrl("OATS3", "http://127.0.0.1:4000/")).toBe(
      "http://127.0.0.1:4000/?room=OATS3",
    );
  });
});

describe("PORT-02A outdated-client update prompt", () => {
  beforeEach(() => {
    hideOutdatedClientPrompt();
    delete window.__cartClashDesktop;
  });

  afterEach(() => {
    hideOutdatedClientPrompt();
    delete window.__cartClashDesktop;
  });

  it("keeps Tab inside the update prompt and restores focus after repeated prompts", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    const press = (key, shiftKey = false) =>
      window.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, cancelable: true }));
    try {
      opener.focus();
      showOutdatedClientPrompt();
      showOutdatedClientPrompt();
      const action = document.getElementById("cr-update-prompt-action");
      const close = document.getElementById("cr-update-prompt-dismiss");
      expect(document.activeElement).toBe(action);
      expect(press("Tab")).toBe(false);
      expect(document.activeElement).toBe(close);
      expect(press("Tab", true)).toBe(false);
      expect(document.activeElement).toBe(action);
      expect(press("Escape")).toBe(false);
      expect(document.activeElement).toBe(opener);
      expect(press("Tab")).toBe(true);
      showOutdatedClientPrompt();
      document.getElementById("cr-update-prompt-dismiss").click();
      expect(document.activeElement).toBe(opener);
    } finally {
      opener.remove();
    }
  });

  it("shows browser reload prompt when not running in desktop shell", () => {
    showOutdatedClientPrompt({ clientVersion: PROTOCOL_VERSION, serverVersion: PROTOCOL_VERSION + 1 });
    const modal = document.getElementById("cr-update-prompt");
    expect(modal).not.toBeNull();
    expect(modal?.textContent).toContain("UPDATE REQUIRED");
    expect(modal?.textContent).toContain(`client v${PROTOCOL_VERSION}`);
    expect(modal?.textContent).toContain(`server v${PROTOCOL_VERSION + 1}`);
    expect(document.getElementById("cr-update-prompt-action")?.textContent).toBe("RELOAD NOW");

    document.getElementById("cr-update-prompt-dismiss")?.click();
    expect(document.getElementById("cr-update-prompt")).toBeNull();
  });

  it("shows desktop download prompt and opens HTTPS download URL when in Electron", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    window.__cartClashDesktop = {
      runtime: "electron",
      getInfo: async () => ({ runtime: "electron", platform: "win32", arch: "x64", packaged: true, appVersion: "0.1.0", versions: null }),
      isFullscreen: async () => false,
      setFullscreen: async () => false,
      toggleFullscreen: async () => false,
      quit: async () => {},
      onFocusChange: () => () => {},
      steam: {
        getStatus: async () => ({ available: false, initialized: false, appId: null, steamId: null, personaName: null, overlayEnabled: false }),
        openInviteOverlay: async () => ({ ok: false }),
        setRichPresence: async () => ({ ok: false }),
      },
    };

    showOutdatedClientPrompt({ clientVersion: 2, serverVersion: 3 });
    const actionBtn = document.getElementById("cr-update-prompt-action");
    expect(actionBtn?.textContent).toBe("GET LATEST BUILD");

    actionBtn?.click();
    expect(openSpy).toHaveBeenCalledWith(PUBLIC_INVITE_ORIGIN, "_blank", "noopener,noreferrer");

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.getElementById("cr-update-prompt")).toBeNull();
    openSpy.mockRestore();
  });
});

describe("PORT-02A controller reconnect handling", () => {
  const origGetGamepads = navigator.getGamepads;

  afterEach(() => {
    Object.defineProperty(navigator, "getGamepads", {
      value: origGetGamepads,
      configurable: true,
      writable: true,
    });
  });

  it("skips disconnected slots and recovers when controller reconnects at a new index", () => {
    const makePad = (index, connected) => ({
      index,
      id: `Xbox Controller #${index}`,
      connected,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    });

    let pads = [makePad(0, true), null];
    Object.defineProperty(navigator, "getGamepads", {
      value: () => pads,
      configurable: true,
      writable: true,
    });

    expect(getActiveGamepad()?.index).toBe(0);

    // Simulate disconnect leaving a stale connected=false entry at slot 0.
    pads = [makePad(0, false), null];
    const discEv = new Event("gamepaddisconnected");
    Object.defineProperty(discEv, "gamepad", { value: pads[0] });
    window.dispatchEvent(discEv);
    expect(getActiveGamepad()).toBeNull();
    expect(getAxis().boostHeld).toBe(false);

    // Simulate reconnect at slot 1.
    pads = [makePad(0, false), makePad(1, true)];
    const connEv = new Event("gamepadconnected");
    Object.defineProperty(connEv, "gamepad", { value: pads[1] });
    window.dispatchEvent(connEv);
    expect(getActiveGamepad()?.index).toBe(1);
  });

  it("clears held input on desktop focus loss (Alt-Tab)", () => {
    let focusCb = null;
    window.__cartClashDesktop = {
      runtime: "electron",
      getInfo: async () => ({ runtime: "electron", platform: "win32", arch: "x64", packaged: true, appVersion: "0.1.0", versions: null }),
      isFullscreen: async () => false,
      setFullscreen: async () => false,
      toggleFullscreen: async () => false,
      quit: async () => {},
      onFocusChange: (cb) => {
        focusCb = cb;
        return () => {};
      },
      steam: {
        getStatus: async () => ({ available: false, initialized: false, appId: null, steamId: null, personaName: null, overlayEnabled: false }),
        openInviteOverlay: async () => ({ ok: false }),
        setRichPresence: async () => ({ ok: false }),
      },
    };

    const canvas = document.createElement("canvas");
    setupInput(canvas);
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    expect(typeof focusCb).toBe("function");
    focusCb?.(false);
    expect(getAxis().forward).toBe(0);
    delete window.__cartClashDesktop;
  });
});
