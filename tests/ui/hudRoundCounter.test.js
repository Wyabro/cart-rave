// @vitest-environment happy-dom
// RD-COUNTER-1: RD n latches on distinct running startedAtMs, not matchHistory.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/bootstrap.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isWorldBootstrapped: () => true,
}));

const HUD = await import("../../src/hud.js");

function rdText() {
  return document.querySelector(".hud-timer-rd")?.textContent ?? "";
}

function updateRunning(startedAtMs) {
  HUD.update({
    youConnId: "you",
    netSlots: [],
    roundState: { phase: "running", startedAtMs, totalRoundMs: 150000 },
    menuVisible: false,
  });
}

describe("RD-COUNTER-1: HUD RD label from observed running rounds", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    HUD.init({
      detectGameMode: () => "solo",
      getIsTouchDevice: () => false,
    });
  });

  it("counts the first running startedAtMs as RD 1", () => {
    updateRunning(1000);
    expect(rdText()).toBe("RD 1");
  });

  it("keeps the narrow timer fill proportional and restores rounded ends next round", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(146500);
    try {
      updateRunning(performance.timeOrigin + 1000);
      const fill = document.querySelector(".hud-timer-bar i");
      expect(fill.style.width).toBe("3%");
      expect(parseFloat(fill.style.borderRadius)).toBe(0);
      expect(fill.style.background).toContain("--color-alert");
      updateRunning(performance.timeOrigin + 146500);
      expect(fill.style.width).toBe("100%");
      expect(fill.style.borderRadius).toBe("");
      expect(fill.style.background).toBe("");
    } finally {
      clock.mockRestore();
    }
  });

  it("clears the sudden death banner but keeps the timer label until play ends", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(5000);
    try {
      document.querySelector(".hud-status").animate = vi.fn();
      const tick = () => HUD.update({ youConnId: "you", netSlots: [], menuVisible: false,
        roundState: { phase: "running", startedAtMs: 1000, isSuddenDeath: true } });
      tick();
      const banner = document.querySelector(".hud-status");
      expect(banner.textContent).toBe("SUDDEN DEATH");
      clock.mockReturnValue(6300);
      tick();
      expect(banner.style.display).toBe("none");
      expect(document.querySelector(".hud-timer-num").textContent).toBe("SUDDEN DEATH");
      updateRunning(2000);
      expect(document.querySelector(".hud-timer-num").textContent).not.toBe("SUDDEN DEATH");
    } finally {
      clock.mockRestore();
    }
  });

  it("does not increment on later frames of the same round", () => {
    updateRunning(1000);
    updateRunning(1000);
    expect(rdText()).toBe("RD 1");
  });

  it("increments once when a new running startedAtMs arrives", () => {
    updateRunning(1000);
    updateRunning(2000);
    expect(rdText()).toBe("RD 2");
  });

  it("increments on lobby→running with no local countdown", () => {
    HUD.update({
      youConnId: "you",
      netSlots: [],
      roundState: { phase: "lobby", startedAtMs: 0 },
      menuVisible: false,
    });
    updateRunning(3000);
    expect(rdText()).toBe("RD 1");
  });

  it("retainCurrentRound keeps RD 1 when a counted round gets a new startedAtMs", () => {
    updateRunning(1000);
    expect(rdText()).toBe("RD 1");
    HUD.retainCurrentRound();
    updateRunning(2000);
    expect(rdText()).toBe("RD 1");
  });

  it("a new startedAtMs without retain still advances to RD 2", () => {
    updateRunning(1000);
    updateRunning(2000);
    expect(rdText()).toBe("RD 2");
  });

  it("retain on count 0 still lands first GO on RD 1", () => {
    HUD.retainCurrentRound();
    updateRunning(1000);
    expect(rdText()).toBe("RD 1");
  });

  it("after a count-0 retain, the next startedAtMs without retain is RD 2", () => {
    HUD.retainCurrentRound();
    updateRunning(1000);
    updateRunning(2000);
    expect(rdText()).toBe("RD 2");
  });
});
