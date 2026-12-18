import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { ANNOUNCER_EVENTS } from "../../src/announcer/announcerEvents.js";
import { ANNOUNCER_LINES } from "../../src/announcer/announcerLines.js";
import { expandAnnouncerVoiceKeys } from "../../src/announcer/announcerVoiceKeys.js";

const VOICE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../public/sounds/announcer/en",
);

describe("announcer content contract", () => {
  it("derives every recorded voice key from event variant counts", () => {
    for (const key of expandAnnouncerVoiceKeys(ANNOUNCER_EVENTS)) {
      expect(existsSync(path.join(VOICE_DIR, `${key}.opus`)), `missing ${key}.opus`).toBe(true);
    }
  });

  it("skips sting-only events with zero voice variants", () => {
    expect(
      expandAnnouncerVoiceKeys({
        sting_only: { voice: { key: "sting_only", variants: 0 } },
      }),
    ).toEqual([]);
  });

  it("gives every announcer event at least one English subtitle line", () => {
    for (const eventId of Object.keys(ANNOUNCER_EVENTS)) {
      expect(
        ANNOUNCER_LINES.en[eventId]?.length,
        `${eventId} has no English subtitle lines`,
      ).toBeGreaterThan(0);
    }
  });

  it("keeps the requested rerecord copy contract", () => {
    expect(ANNOUNCER_LINES.en.comeback.every(line => line.includes("{leader}"))).toBe(true);
    expect(ANNOUNCER_LINES.en.leader_down).toContain("LEADER TOPPLED!");
    expect(ANNOUNCER_LINES.en.cleanup_aisle).toContain("CLEANUP ON AISLE 5!");
    expect(ANNOUNCER_LINES.en.directive_flash_sale).toEqual(["RAMS HIT 50% HARDER"]);
    expect(ANNOUNCER_LINES.en.directive_double_bag).toEqual(["POINTS DOUBLED"]);
    expect(ANNOUNCER_LINES.en.directive_express_lane).toEqual(["BOOSTS CHARGE 2X FASTER"]);
    expect(ANNOUNCER_LINES.en.directive_spill_bonus).toEqual([
      "SPILL A RIVAL'S GROCERIES +1 POINT",
    ]);
    expect(ANNOUNCER_LINES.en.directive_rush_hour).toEqual(["EVERYONE DRIVES FASTER"]);
  });
});

describe("announcer stings & lines contracts", () => {
  it("every procedural sting in ANNOUNCER_EVENTS has a matching recipe in announcerStings", async () => {
    const { initAnnouncerStings, playAnnouncerSting } = await import(
      "../../src/announcer/announcerStings.js"
    );
    const noopParam = () => ({
      setValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
    });
    const fakeListener = {
      gain: {},
      context: {
        state: "running",
        currentTime: 0,
        createOscillator: () => ({
          type: "sine",
          frequency: noopParam(),
          connect: () => {},
          start: () => {},
          stop: () => {},
          disconnect: () => {},
        }),
        createGain: () => ({
          gain: noopParam(),
          connect: () => {},
          disconnect: () => {},
        }),
      },
    };
    initAnnouncerStings(/** @type {any} */ (fakeListener), {
      getVoiceVolume: () => 1,
      getIsMuted: () => false,
    });

    for (const def of Object.values(ANNOUNCER_EVENTS)) {
      if (def.sting?.type === "proc") {
        expect(playAnnouncerSting(def.sting.name), `missing sting ${def.sting.name}`).toBe(true);
      }
    }
  });

  it("getAnnouncerLine avoids repeating the same template when supplied tokens change", async () => {
    const { getAnnouncerLine, resetAnnouncerLineState } = await import(
      "../../src/announcer/announcerLines.js"
    );
    resetAnnouncerLineState();
    const origRandom = Math.random;
    Math.random = () => 0;
    try {
      const first = getAnnouncerLine("cleanup_aisle", {});
      expect(first).toBe("CLEANUP ON AISLE 5!");
      const second = getAnnouncerLine("cleanup_aisle", { victim: "P2" });
      expect(second).toBe("P2 ATE THE FLOOR!");
    } finally {
      Math.random = origRandom;
      resetAnnouncerLineState();
    }
  });
});
