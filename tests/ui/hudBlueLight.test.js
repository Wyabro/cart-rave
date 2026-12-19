// @vitest-environment happy-dom
// MODE-01: objective guidance, personal accrual and Classic-reward presentation gates.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/bootstrap.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isWorldBootstrapped: () => true,
}));

const HUD = await import("../../src/hud.js");
const { gameStore } = await import("../../src/stores/gameStore.js");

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

describe("Blue Light objective HUD", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    HTMLElement.prototype.animate = vi.fn();
    gameStore.getState().resetRoundToLobby();
    HUD.init({
      detectGameMode: () => "solo",
      getIsTouchDevice: () => false,
    });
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
