// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";
import { shouldTriggerImpactFrame } from "../../src/hud.js";
import { settingsStore } from "../../src/stores/settingsStore.js";

describe("FEEL-IMPACT-1: impact frame gating & settings persistence", () => {
  it("gates marquee KO and max-charge ram impact frames accurately", () => {
    expect(shouldTriggerImpactFrame({ kind: "ko", comboTier: 1 })).toBe(false);
    expect(shouldTriggerImpactFrame({ kind: "ko", comboTier: 2 })).toBe(true);
    expect(shouldTriggerImpactFrame({ kind: "ko", comboTier: 3 })).toBe(true);
    expect(shouldTriggerImpactFrame({ kind: "ko", comboTier: 1, isLeaderDown: true })).toBe(true);
    expect(shouldTriggerImpactFrame({ kind: "ko", comboTier: 1, isSuddenDeath: true })).toBe(true);

    expect(shouldTriggerImpactFrame({ kind: "ram", intensity: 0.5 })).toBe(false);
    expect(shouldTriggerImpactFrame({ kind: "ram", intensity: 0.71 })).toBe(false);
    expect(shouldTriggerImpactFrame({ kind: "ram", intensity: 0.72 })).toBe(true);
    expect(shouldTriggerImpactFrame({ kind: "ram", intensity: 1.1 })).toBe(true);
  });

  it("suppresses impact frames when reducedMotion is active or impactFlashesEnabled is false", () => {
    expect(
      shouldTriggerImpactFrame({ kind: "ko", comboTier: 3, reducedMotion: true, impactFlashesEnabled: true }),
    ).toBe(false);
    expect(
      shouldTriggerImpactFrame({ kind: "ram", intensity: 1.0, reducedMotion: true, impactFlashesEnabled: true }),
    ).toBe(false);
    expect(
      shouldTriggerImpactFrame({ kind: "ko", comboTier: 3, reducedMotion: false, impactFlashesEnabled: false }),
    ).toBe(false);
    expect(
      shouldTriggerImpactFrame({ kind: "ram", intensity: 1.0, reducedMotion: false, impactFlashesEnabled: false }),
    ).toBe(false);
  });

  it("persists impactFlashesEnabled toggle in settingsStore", () => {
    expect(settingsStore.getState().impactFlashesEnabled).toBe(true);
    settingsStore.getState().setImpactFlashesEnabled(false);
    expect(settingsStore.getState().impactFlashesEnabled).toBe(false);
    settingsStore.getState().setImpactFlashesEnabled(true);
    expect(settingsStore.getState().impactFlashesEnabled).toBe(true);
  });
});
