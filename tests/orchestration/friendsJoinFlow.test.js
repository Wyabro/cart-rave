// @vitest-environment happy-dom
// FRIENDS-JOIN-1 — the join flow's structural guarantees.
//
// The 08-01 failure was not a netcode bug: creating a friends room opened an invite
// screen that never opened a socket, so the creator and the invited player held the same
// code in the same URL and were still in different rooms. These tests hold the two
// structures that fix stayed fixed — the middle screen is gone, and the JOIN field is
// wired in a way the menu's own keyboard nav cannot eat.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/bootstrap.js", async (importOriginal) => ({
  ...(await importOriginal()),
  // * update() bails before touching the lobby unless the world is up.
  isWorldBootstrapped: () => true,
}));

// * happy-dom resolves import.meta.url against the page origin, not a file:// URL —
// * vitest runs from the repo root, so read relative to cwd.
const indexHtml = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
const menuCss = readFileSync(resolve(process.cwd(), "src/ui/styles/cart-rave-menu.css"), "utf8");

import {
  captureInviteRoomForDeferredMenu,
  getPendingInviteRoomFromUrl,
} from "../../src/orchestration/menuPlayEntry.js";
import { __netcodeTestHooks } from "../../src/netcode.js";

describe("DEEPSEC-1 invite case fold", () => {
  it("latches kale7 as KALE7", () => {
    window.history.replaceState({}, "", "/?room=kale7");
    expect(captureInviteRoomForDeferredMenu()).toBe(true);
    expect(getPendingInviteRoomFromUrl()).toBe("KALE7");
  });
});

describe("the invite screen is gone", () => {
  it("index.html no longer ships #cr-friends-screen or its controls", () => {
    for (const id of [
      "cr-friends-screen",
      "cr-friends-code",
      "cr-friends-link",
      "cr-friends-copy",
      "cr-friends-enter",
      "cr-friends-back",
    ]) {
      expect(indexHtml, `${id} must be deleted, not orphaned`).not.toContain(id);
    }
  });

  it("keeps the FRIENDS menu button itself", () => {
    expect(indexHtml).toContain('id="cr-friends"');
    expect(indexHtml).toContain('data-action="friends"');
  });
});

describe("the JOIN field", () => {
  it("ships the input, the GO control and an error line", () => {
    expect(indexHtml).toContain('id="cr-join-code"');
    expect(indexHtml).toContain('id="cr-join-go"');
    expect(indexHtml).toContain('id="cr-join-error"');
  });

  it("sits on the Online page and is not a command", () => {
    // * initCommandList builds cmdButtons from `#cr-commandlist .cr-cmd`. A text field
    // * with that class would become a menu command.
    const friends = indexHtml.indexOf('id="cr-friends"');
    const join = indexHtml.indexOf('<div class="cr-join" id="cr-join" data-page="online"');
    const commandEnd = indexHtml.indexOf("</nav>", friends);
    expect(join).toBeGreaterThan(friends);
    expect(join).toBeLessThan(commandEnd);
  });

  it("reserves a flexible rail row for the cart preview", () => {
    const pagesCss = readFileSync(resolve(process.cwd(), "src/ui/styles/menuPages.css"), "utf8");
    expect(pagesCss).toMatch(/\.cr-right-rail \{[^}]*grid-template-rows:auto minmax\(0,1fr\) auto/);
    expect(pagesCss).toMatch(/\.cr-menu-cart \{ grid-row:2/);
    expect(pagesCss).toMatch(/\.cr-context \{ grid-row:3/);
  });

  it("uses the CHALLENGES NEW badge material for GO", () => {
    const newBadgeRule = menuCss.match(/\.cr-cmd-new\s*\{([^}]*)\}/)?.[1] ?? "";
    const goRule = menuCss.match(/\.cr-join-go\s*\{([^}]*)\}/)?.[1] ?? "";
    const goLabelRule = menuCss.match(/\.cr-join-go-label\s*\{([^}]*)\}/)?.[1] ?? "";

    for (const rule of [newBadgeRule, goRule]) {
      expect(rule).toMatch(/background:\s*var\(--color-magenta\)/);
      expect(rule).toMatch(/color:\s*var\(--color-ink\)/);
    }
    for (const rule of [newBadgeRule, goLabelRule]) {
      expect(rule).toMatch(/font-family:\s*var\(--ui\)/);
      expect(rule).toMatch(/font-weight:\s*800/);
    }
  });
});

describe("stranded-in-an-empty-room banner", () => {
  /** @type {typeof import("../../src/hud.js")} */
  let HUD;
  let typedCode = false;

  /** One seated human plus three bots — the shape a mistyped code produces. */
  const aloneSlots = [
    { slotId: 0, kind: "human", connId: "me", name: "ME", isReady: false },
    { slotId: 1, kind: "npc", connId: null, name: "BOT1" },
    { slotId: 2, kind: "npc", connId: null, name: "BOT2" },
    { slotId: 3, kind: "npc", connId: null, name: "BOT3" },
  ];
  const withFriendSlots = [
    ...aloneSlots.slice(0, 1),
    { slotId: 1, kind: "human", connId: "pal", name: "PAL", isReady: false },
    ...aloneSlots.slice(2),
  ];

  const pump = (netSlots, youConnId = "me", phase = "lobby") =>
    HUD.update({
      youConnId,
      netSlots,
      roundState: { phase, scores: [0, 0, 0, 0] },
      matchHistoryLength: 0,
      menuVisible: false,
    });

  const statusText = () => document.querySelector(".hud-lobby-status")?.textContent;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["performance", "Date", "setTimeout", "clearTimeout"] });
    document.body.innerHTML = "";
    typedCode = false;
    HUD = await import("../../src/hud.js");
    HUD.init({
      detectGameMode: () => "friends",
      joinedViaTypedCode: () => typedCode,
    });
  });

  it("stays on the waiting copy before the grace window elapses", () => {
    typedCode = true;
    pump(aloneSlots);
    vi.advanceTimersByTime(1000);
    pump(aloneSlots);
    expect(statusText()).toBe("WAITING FOR CHECKOUT…");
  });

  it("tells a typed-code joiner to check the code once nobody turns up", () => {
    typedCode = true;
    pump(aloneSlots);
    vi.advanceTimersByTime(5000);
    pump(aloneSlots);
    expect(statusText()).toBe("NOBODY HERE — CHECK THE CODE");
  });

  it("never shows it to a host who created the room and is waiting", () => {
    // * Same observable state — alone, seated, phase lobby — and the reason the flag
    // * exists at all. Telling the room's creator to check their own code is nonsense.
    typedCode = false;
    pump(aloneSlots);
    vi.advanceTimersByTime(5000);
    pump(aloneSlots);
    expect(statusText()).toBe("WAITING FOR CHECKOUT…");
  });

  it("clears the moment a second human appears", () => {
    typedCode = true;
    pump(aloneSlots);
    vi.advanceTimersByTime(5000);
    pump(aloneSlots);
    expect(statusText()).toBe("NOBODY HERE — CHECK THE CODE");
    pump(withFriendSlots);
    expect(statusText()).not.toBe("NOBODY HERE — CHECK THE CODE");
  });

  it("tints a remote custom-look human's Friends chips with the rendered cart color", () => {
    const slots = [
      { ...aloneSlots[0], color: "pink", lookHex: 0xff7a22 },
      ...aloneSlots.slice(1),
    ];
    pump(slots, "pal");

    const lane = document.querySelector(".hud-lobby-slot");
    expect(lane?.querySelector(".hud-lobby-emblem")?.style.color).toBe("#ff7a22");
    expect(lane?.querySelector(".hud-lobby-slotGlyph")?.style.color).toBe("#ff7a22");

    pump(slots, "pal", "countdown");
    const scoreBox = document.querySelector(".hud-scoreBox");
    expect(scoreBox?.querySelector(".hud-scoreSlot")?.style.color).toBe("#ff7a22");
    expect(scoreBox?.querySelector(".hud-scoreSlot")?.style.display).toBe("inline-flex");
    expect(document.querySelectorAll(".hud-scoreBadge svg")).toHaveLength(4);

    pump(slots, "pal", "running");
    expect(scoreBox?.style.getPropertyValue("--hud-glow")).toBe("#ff7a22");
    for (const mark of document.querySelectorAll(".hud-scoreBadge, .hud-scoreSlot")) {
      expect(mark.style.display).toBe("none");
    }
  });

  it("drops seat marks at GO even when all four ready values equal the starting scores", () => {
    const slots = aloneSlots.map((slot, i) => ({ ...slot, kind: "human", isReady: false, connId: "p" + i }));
    const marks = () => [...document.querySelectorAll(".hud-scoreSlot")].map(mark => mark.style.display);
    pump(slots, "p0", "countdown");
    expect(marks()).toEqual(Array(4).fill("inline-flex"));
    pump(slots, "p0", "running");
    expect(marks()).toEqual(Array(4).fill("none"));
    expect(document.querySelector(".hud-scoreValue")?.textContent).toBe("0");
    pump(slots, "p0", "countdown");
    expect(marks()).toEqual(Array(4).fill("inline-flex"));
  });

  it("keeps the online host marker on the score and in KO messages without seat shapes", () => {
    __netcodeTestHooks.setHostIdForTest("pal");
    __netcodeTestHooks.setHostStateForTest({ netSlots: withFriendSlots });
    try {
      pump(withFriendSlots, "me", "running");
      const hosts = [...document.querySelectorAll(".hud-scoreHost")].filter(el => el.style.display !== "none");
      expect(hosts).toHaveLength(1);
      expect(hosts[0].parentElement.textContent).toContain("PAL");
      HUD.addKillFeedEntry("ME", "#ffffff", "BOOTED", "PAL", "#ffffff", 1, 1.5, 0, 1);
      expect(document.querySelectorAll(".hud-feed-row .hud-feed-host")).toHaveLength(1);
      expect(document.querySelector(".hud-feed-row .hud-feed-slot")).toBeNull();
      expect(document.querySelector(".hud-feed-row .hud-feed-pip")?.textContent).toBe("1.5X");
    } finally {
      __netcodeTestHooks.setHostIdForTest(null);
      __netcodeTestHooks.setHostStateForTest({ netSlots: [] });
    }
  });

  it("lists humans first in joinOrder, even when a bot holds seat 0", () => {
    __netcodeTestHooks.setJoinOrderForTest(["later", "first"]);
    const slots = [
      { slotId: 0, kind: "npc", connId: null, name: "BOT0" },
      { slotId: 1, kind: "human", connId: "first", name: "FIRST", isReady: false },
      { slotId: 2, kind: "npc", connId: null, name: "BOT2" },
      { slotId: 3, kind: "human", connId: "later", name: "LATER", isReady: false },
    ];
    pump(slots, "later");

    const names = [...document.querySelectorAll(".hud-lobby-slot .hud-lobby-name")]
      .map((el) => el.textContent);
    expect(names).toEqual(["LATER", "FIRST", "BOT0", "BOT2"]);
    const firstLaneGlyph = document.querySelector(".hud-lobby-slot .hud-lobby-slotGlyph");
    expect(firstLaneGlyph?.dataset.slot).toBe("3");
    __netcodeTestHooks.setJoinOrderForTest([]);
  });
});
