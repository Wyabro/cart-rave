// @vitest-environment happy-dom
// MODE-01: objective guidance, personal accrual and Classic-reward presentation gates.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/bootstrap.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isWorldBootstrapped: () => true,
}));

const HUD = await import("../../src/hud.js");
const { gameStore } = await import("../../src/stores/gameStore.js");
const { createCheckoutRush } = await import("../../src/modes/checkoutRush.js");
const { cartRaveCheckout } = await import("../../src/levels/checkoutLayout.js");

function zoneView(overrides = {}) {
  return {
    zoneLabel: "SE",
    index: 0,
    count: 3,
    remainingMs: 42000,
    dwellMs: 50000,
    warnRemainingMs: null,
    nextLabel: null,
    personalInside: true,
    personalProgress01: 0.52,
    personalRemainingMs: 1201,
    ...overrides,
  };
}

function updateRunning() {
  HUD.update({
    youConnId: "you",
    netSlots: [],
    roundState: { phase: "running", startedAtMs: 1000, totalRoundMs: 150000 },
    menuVisible: false,
  });
}

describe("Objective HUD", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    HTMLElement.prototype.animate = vi.fn();
    gameStore.getState().resetRoundToLobby();
    HUD.init({
      detectGameMode: () => "solo",
      getIsTouchDevice: () => false,
    });
  });

  it.each([["easy", 2], ["medium", 3], ["hard", 3]])("shows the %s steal price through banking", (difficulty, price) => {
    const layout = cartRaveCheckout();
    const rush = createCheckoutRush(layout);
    const cart = pos => ({ body: { translation: () => ({ ...pos, y: 0.6 }) } });
    const step = (carts, dt = 0.1) => rush.step(carts, dt, null, difficulty);
    const view = () => {
      HUD.setHudCheckout(rush, 0, null, rush.slots[0].pos);
      return [".hud-zone-sub", ".hud-zone-objective"].map(sel => document.querySelector(sel).textContent);
    };
    const here = { x: 20, z: 0 };
    step([null, cart(layout.homes[0])]);
    rush.spill(1, here);
    step([cart({ x: 17, z: 0 })], 0.3);
    expect(view()[0]).toBe(`STEAL FOR ${price}`);
    step([cart(here)]);
    expect(view()).toEqual([`CHECKOUT +${price}`, `STOLEN BAG • ${price} PTS`]);
    for (const home of layout.homes.slice(1, 3)) step([cart(home)]);
    const total = price + 3;
    expect(view()).toEqual([`CHECKOUT +${total}`, "FULL CART +1"]);
    expect([...document.querySelectorAll(".rush-bags span")].map(n => n.textContent)).toEqual([`+${price}`, "+1", "+1"]);
    expect(document.querySelector(".rush-steal").textContent).toContain(`P2   •   BAG ${price}`);
    step([cart(layout.checkout)]);
    expect(view()).toEqual(["GRAB A BAG", `BANKED +${total}`]);
    expect(document.querySelector(".rush-receipt").textContent).toContain(`BANKED +${total}`);
    step([cart(layout.homes[3])], .15);
    view();
    expect(document.querySelector(".rush-receipt").hidden).toBe(false);
    HUD.setHudZone(null);
    expect(document.querySelector(".rush-receipt").hidden).toBe(true);
  });

  it("shows the four-point steal before pickup and while carrying it", () => {
    const layout = cartRaveCheckout();
    const rush = createCheckoutRush(layout);
    const cart = pos => ({ body: { translation: () => ({ ...pos, y: 0.6 }) } });
    rush.step([null, cart(layout.homes[0])], 0.1);
    rush.spill(1, { x: 20, z: 0 }, { 0: 2, 1: 4, 2: 0, 3: 0 });
    rush.step([cart({ x: 17, z: 0 })], 0.3);
    HUD.setHudCheckout(rush, 0, null, rush.slots[0].pos);
    expect(document.querySelector(".hud-zone-sub").textContent).toBe("STEAL FOR 4");
    rush.step([cart({ x: 20, z: 0 })], 0.1);
    HUD.setHudCheckout(rush, 0, null, rush.slots[0].pos);
    expect(document.querySelector(".hud-zone-objective").textContent).toBe("LEADER STEAL • 4 PTS");
    expect(document.querySelector(".hud-zone-sub").textContent).toBe("CHECKOUT +4");
  });

  it("warns the carrier alone and clears the pursuit styling when the chase ends", () => {
    const layout = cartRaveCheckout();
    const rush = createCheckoutRush(layout);
    const carrier = { body: { translation: () => ({ ...layout.homes[0], y: 0.6 }) } };
    const chaser = { aiPersonality: {}, body: { translation: () => ({ x: 17, z: -6, y: 0.6 }) } };
    rush.step([carrier, chaser], 0.1, { 0: 5, 1: 0, 2: 0, 3: 0 });
    HUD.setHudCheckout(rush, 0, null, rush.slots[0].pos);
    const zone = document.querySelector(".hud-zone");
    expect(zone.classList.contains("hud-zone--pursuit")).toBe(false);
    rush.step([carrier, chaser], 0.15, { 0: 5, 1: 0, 2: 0, 3: 0 });
    HUD.setHudCheckout(rush, 0, null, rush.slots[0].pos);
    expect(zone.classList.contains("hud-zone--pursuit")).toBe(true);
    expect(zone.querySelector(".hud-zone-name").textContent).toBe("BOT IN PURSUIT");
    HUD.setHudCheckout(rush, 1, null, rush.slots[1].pos);
    expect(zone.classList.contains("hud-zone--pursuit")).toBe(false);
    HUD.setHudCheckout(rush, 0, null, rush.slots[0].pos);
    HUD.setHudZone(zoneView());
    expect(zone.classList.contains("hud-zone--pursuit")).toBe(false);
  });

  it("shows the persistent objective, independent zone timer and personal point progress", () => {
    HUD.setHudZone(zoneView());
    const zone = document.querySelector(".hud-zone");
    expect(zone.classList.contains("hud-zone--active")).toBe(true);
    expect(zone.classList.contains("hud-zone--scoring")).toBe(true);
    expect(document.querySelector(".hud-zone-secs").textContent).toBe("42s");
    expect(document.querySelector(".hud-zone-sub").textContent).toBe("ZONE 1/3 · SE");
    expect(document.querySelector(".hud-zone-objective").textContent).toBe(
      "ENTER THE RING",
    );
    expect(document.querySelector(".hud-zone-personal").textContent).toBe(
      "✓ SCORING",
    );
    const meter = document.querySelector(".hud-zone-meter");
    expect(meter.hidden).toBe(false);
    expect(meter.dataset.award).toBe("1.3s → +1");
    HUD.setHudZone(zoneView({ personalRemainingMs: 1 }));
    expect(meter.dataset.award).toBe("0.1s → +1");
    expect(document.querySelector(".hud-zone-personal-bar").dataset.progress).toBe("52%");
    expect(document.querySelector(".hud-zone-personal-bar i").style.width).toBe("52%");
    expect(document.querySelector(".hud-zone-bar:not(.hud-zone-personal-bar) i").style.width).toBe("84%");
  });

  it("keeps the objective visible during move warnings and distinguishes being outside", () => {
    HUD.setHudZone(zoneView({
      remainingMs: 5000,
      warnRemainingMs: 5000,
      nextLabel: "NW",
      personalInside: false,
      personalProgress01: 0.25,
      personalRemainingMs: 2000,
    }));
    const zone = document.querySelector(".hud-zone");
    expect(zone.classList.contains("hud-zone--warn")).toBe(true);
    expect(zone.classList.contains("hud-zone--scoring")).toBe(false);
    expect(document.querySelector(".hud-zone-sub").textContent).toBe("NEXT · NW");
    expect(document.querySelector(".hud-zone-objective").textContent).toBe("CYAN RING SCORES");
    expect(document.querySelector(".hud-zone-secs").textContent).toBe("MOVES IN 5s");
    expect(document.querySelector(".hud-zone-meter").hidden).toBe(true);
    expect(document.querySelector(".hud-zone-meter").getAttribute("aria-label")).toContain("2.0s to +1");
  });

  it("points at the current ring, switches to the preview, then clears for Classic", () => {
    const camera = { matrixWorld: { elements: { 8: 0, 10: 1 } } };
    const cart = { x: 0, z: 0 };
    HUD.setHudZone(zoneView({ personalInside: false, zoneX: 10, zoneZ: 0 }), camera, cart);
    const arrow = document.querySelector(".hud-zone-arrow");
    expect(arrow.style.transform).toBe("rotate(90deg)");
    HUD.setHudZone(zoneView({ warnRemainingMs: 4000, nextLabel: "W", nextX: -10, nextZ: 0 }), camera, cart);
    expect(arrow.style.transform).toBe("rotate(-90deg)");
    HUD.setHudZone(null);
    expect(document.querySelector(".hud-zone-meter").hidden).toBe(true);
    expect(document.querySelector(".hud-zone--active")).toBeNull();
  });

  it("hides combo badge and feed multipliers only while zone scoring is active", () => {
    gameStore.setState({
      localComboTier: 3,
      localComboMultiplier: 3,
      localComboExpiryMs: performance.now() + 5000,
    });
    HUD.setHudZone(null);
    updateRunning();
    expect(document.querySelector(".hud-combo-badge").classList.contains("active")).toBe(true);

    HUD.addKillFeedEntry("YOU", "#ffffff", "BOOTED", "RIVAL", "#ffffff", 3, 3);
    expect(document.querySelector(".hud-feed-row .hud-feed-pip")?.textContent).toBe("3.0X");

    HUD.setHudZone(zoneView());
    updateRunning();
    expect(document.querySelector(".hud-combo-badge").classList.contains("active")).toBe(false);
    HUD.addKillFeedEntry("YOU", "#ffffff", "BOOTED", "OTHER", "#ffffff", 3, 3);
    const zoneRow = document.querySelector(".hud-feed-row");
    expect(zoneRow.querySelector(".hud-feed-pip")).toBeNull();
    expect(zoneRow.dataset.emphasis).toBeUndefined();
    expect(zoneRow.querySelector(".hud-feed-verb").textContent).toBe("BOOTED");

    HUD.setHudZone(null);
    updateRunning();
    expect(document.querySelector(".hud-combo-badge").classList.contains("active")).toBe(true);
    HUD.addKillFeedEntry("YOU", "#ffffff", "BOOTED", "CLASSIC", "#ffffff", 3, 3);
    expect(document.querySelector(".hud-feed-row .hud-feed-pip")?.textContent).toBe("3.0X");
  });
});
