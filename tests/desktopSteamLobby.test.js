// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { onDesktopRoomInvite } from "../src/utils/desktopBridge.js";
import * as HUD from "../src/hud.js";

vi.mock("../src/bootstrap.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isWorldBootstrapped: () => true,
}));

function injectSteam(overrides = {}) {
  const steam = {
    getStatus: async () => ({ available: true, initialized: true, overlayEnabled: true }),
    openInviteOverlay: vi.fn(async () => ({ ok: true })),
    ...overrides,
  };
  window.__cartClashDesktop = { runtime: "electron", getInfo: async () => ({}), steam };
  return steam;
}

function paint(humans) {
  HUD.update({
    youConnId: "0",
    netSlots: Array.from({ length: 4 }, (_, slotId) => ({
      slotId, kind: slotId < humans ? "human" : "npc", connId: slotId < humans ? String(slotId) : null,
      name: "Cart " + slotId, isReady: false,
    })),
    roundState: { phase: "lobby", scores: [0, 0, 0, 0] },
    matchHistoryLength: 0,
    menuVisible: false,
  });
}

afterEach(() => {
  delete window.__cartClashDesktop;
  document.body.innerHTML = "";
  history.replaceState({}, "", "/");
});

describe("desktop room invites", () => {
  it("delivers canonical Friends codes only, with no URL change or auto-join", () => {
    history.replaceState({}, "", "/?room=quickplay");
    const subscribed = vi.fn();
    const unsubscribe = vi.fn();
    injectSteam({ onRoomInvite: (listener) => { subscribed(listener); return unsubscribe; } });
    const onRoom = vi.fn();
    const stop = onDesktopRoomInvite(onRoom);
    const [receive] = subscribed.mock.calls[0];
    receive("quickplay");
    receive("kale7392");
    receive("BAD?room=x");
    expect(onRoom).toHaveBeenCalledExactlyOnceWith("KALE7392");
    expect(location.search).toBe("?room=quickplay");
    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("keeps COPY without Steam, including when the overlay is disabled", async () => {
    expect(() => onDesktopRoomInvite(vi.fn())()).not.toThrow();
    injectSteam({ getStatus: async () => ({ available: true, initialized: true, overlayEnabled: false }) });
    HUD.init({ detectGameMode: () => "friends" });
    await Promise.resolve();
    paint(1);
    expect(document.querySelector(".hud-lobby-steam-invite")).toBeNull();
    expect(document.querySelector(".hud-lobby-copy")?.textContent).toBe("COPY");
  });

  it.each([false, true])("drops old invite failure state on a new lobby (late response %s)", async late => {
    const failure = Promise.withResolvers();
    injectSteam({ openInviteOverlay: () => failure.promise });
    history.replaceState({}, "", "/?room=kale7392");
    HUD.init({ detectGameMode: () => "friends" });
    await Promise.resolve();
    paint(1);
    const invite = document.querySelector(".hud-lobby-steam-invite");
    invite.click();
    if (!late) {
      failure.resolve({ ok: false });
      await Promise.resolve();
      expect(invite.classList.contains("is-failed")).toBe(true);
    }
    HUD.hideGameplayElements();
    history.replaceState({}, "", "/?room=milk1234");
    paint(1);
    failure.resolve({ ok: false });
    await Promise.resolve();
    expect(invite.textContent).toBe("INVITE VIA STEAM");
    expect(invite.classList.contains("is-failed")).toBe(false);
    expect(invite.disabled).toBe(false);
  });

  it("offers invites only with a seat and capacity, and leaves COPY available on failure", async () => {
    const steam = injectSteam();
    history.replaceState({}, "", "/?room=kale7392");
    HUD.init({ detectGameMode: () => "friends" });
    await Promise.resolve();
    const invite = document.querySelector(".hud-lobby-steam-invite");
    paint(0);
    expect(invite.hidden).toBe(true);
    paint(4);
    expect(invite.hidden).toBe(true);
    paint(1);
    expect(invite.hidden).toBe(false);
    steam.openInviteOverlay.mockRejectedValueOnce(new Error("overlay disabled"));
    invite.click();
    await Promise.resolve();
    expect(steam.openInviteOverlay).toHaveBeenCalledExactlyOnceWith("KALE7392");
    expect(invite.textContent).toBe("RETRY STEAM INVITE");
    expect(document.querySelector(".hud-lobby-copy")?.textContent).toBe("COPY");
    invite.click();
    await Promise.resolve();
    expect(invite.textContent).toBe("INVITE VIA STEAM");
  });
});
