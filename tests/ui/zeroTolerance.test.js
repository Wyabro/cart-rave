// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { directZeroTolerance, sampleZeroTolerance, zeroToleranceBeats, zeroToleranceLines } from "../../src/ui/zeroToleranceShots.js";
import { cupShots, cupLines } from "../../src/ui/cupShots.js";
import { cupCinematics } from "../../src/ui/cupCinematics.js";
import { prepareCupVoices } from "../../src/ui/cupSceneSound.js";

vi.mock("howler", () => ({
  Howler: { ctx: { state: "running", decodeAudioData: async duration => ({ duration }) } },
}));

describe("Zero Tolerance (Chapter 2 Scene 1)", () => {
  it("settles before Greg speaks, shifts focus with the lift and lowers to meet Earl", () => {
    const dir = directZeroTolerance(), fixed = directZeroTolerance(true, false);
    try {
      expect(dir.renderAt(2.8).camera[2]).toBeLessThan(dir.renderAt(0).camera[2]);
      expect(dir.renderAt(2.8).camera).toEqual(dir.renderAt(3.1).camera);
      expect(dir.renderAt(5.6).focus[0]).toBeGreaterThan(dir.renderAt(4.1).focus[0]+1);
      expect(fixed.renderAt(5.6).focus).toEqual(fixed.renderAt(4.1).focus);
      expect(dir.renderAt(16).camera[1]).toBeLessThan(dir.renderAt(13).camera[1]);
      expect(dir.renderAt(16).camera).toEqual(dir.renderAt(16.7).camera);
      expect(fixed.renderAt(16).camera).toEqual(fixed.renderAt(13).camera);
    } finally { dir.dispose(); fixed.dispose(); }
  });

  it.each([false, true])("seeks every beat directly and in reverse identically, steady=%s", steady => {
    const dir = directZeroTolerance(steady, !steady);
    const marks = zeroToleranceBeats.flatMap(b => [b.startSec, b.startSec + 0.2, b.startSec + b.duration - 0.001]);
    const samples = marks.concat([1.4, 5.4, 7.6, 10.2, 12.1, 15.2, 17.6, 19.6, 21.4, 23.2, 24]).map(dir.renderAt);

    for (const sample of samples.reverse()) {
      const fresh = directZeroTolerance(steady, !steady);
      expect(fresh.renderAt(sample.t)).toEqual(sample);
      expect(dir.renderAt(sample.t)).toEqual(sample);
      expect(dir.renderAt(sample.t)).toEqual(sample);
      fresh.dispose();
    }

    // Story prop marks across the 24-second timeline.
    expect(dir.renderAt(1.4)).toMatchObject({ id: "checkpoint", door: 0, stache: 0, earlRoll: 0, barrier: 0 });
    expect(dir.renderAt(5.6).door).toBeCloseTo(1, 5);
    expect(dir.renderAt(10.2).stache).toBeCloseTo(1, 5);
    expect(dir.renderAt(12.9).retreat).toBeCloseTo(1, 5);
    expect(dir.renderAt(15.2)).toMatchObject({ id: "searchlight", earlRoll: 1, spotLock: 1 });
    expect(dir.renderAt(15.2).antenna).toBeCloseTo(0.52, 2);
    expect(dir.renderAt(19.6).antenna).toBeCloseTo(1, 5);
    expect(dir.renderAt(21.8).barrier).toBeCloseTo(1, 5);
    expect(dir.renderAt(23.2)).toMatchObject({ id: "lockdown", playerTurn: 1, kevinHide: 1 });

    // Reduced-motion & flashes-off checks.
    if (steady) {
      expect(dir.renderAt(0.2).camera).toEqual(dir.renderAt(2.8).camera);
      expect(dir.renderAt(18.6).camera).toEqual(dir.renderAt(20.6).camera);
      expect(dir.renderAt(21.1).alarm).toBe(0.35);
      expect(dir.renderAt(22.9).alarm).toBe(0.35);
    }
    dir.dispose();
  });

  it("keeps contiguous 24.0 s beats, screenplay lines, and valid Opus assets", () => {
    const screenplay = readFileSync("docs/planning/unauthorized-break-screenplay.md", "utf8");
    const shots = cupShots("zeroTolerance", {});
    expect(shots).toHaveLength(7);
    expect(shots.reduce((sum, s) => sum + s.duration, 0)).toBeCloseTo(24, 6);
    expect(sampleZeroTolerance(-2).t).toBe(0);
    expect(sampleZeroTolerance(99).t).toBe(24);
    expect(shots.at(-1).title).toBe("CHAPTER 2 · UNAUTHORIZED BREAK");

    for (const [i, shot] of shots.entries()) {
      expect(shot.zeroTolerance).toBe(true);
      if (i) expect(shot.startSec).toBeCloseTo(shots[i - 1].startSec + shots[i - 1].duration, 6);
      if (shot.line) {
        expect(cupLines[shot.line]).toBe(zeroToleranceLines[shot.line]);
        expect(screenplay).toContain(shot.line);
        const raw = readFileSync("public/sounds/cup/" + shot.line + ".opus");
        expect(raw.toString("ascii", 0, 4)).toBe("OggS");
        expect(raw.includes("OpusHead")).toBe(true);
      }
    }
    const score = readFileSync("public/sounds/cup/UB01-patrol.opus");
    expect(score.toString("ascii", 0, 4)).toBe("OggS");
    expect(score.includes("OpusHead")).toBe(true);
  });

  it("opens the Chapter 2 replay shelf and stays off the Chapter 1 shelf", () => {
    const gary = { starts: 1, phase: 1, wins: 1, losses: 0 };
    expect(cupCinematics({ rows: [], matches: [], gary }).some(s => s.cue === "zeroTolerance")).toBe(false);
    expect(cupCinematics({ chapter: 2, rows: [], matches: [], gary })[0]).toMatchObject({
      id: "zeroTolerance", cue: "zeroTolerance", title: "Zero Tolerance",
    });
  });

  it("holds a beat picture cleanly if a replacement voice take runs long", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: true, arrayBuffer: async () => 4.2 }));
    try {
      const shots = cupShots("zeroTolerance", {});
      await prepareCupVoices(shots, new AbortController().signal);
      // Beat 2 ("undercover") at=0.25 + 4.2 + 0.27 = 4.72 > 3.2, while pictureDuration stays 3.2.
      expect(shots[1].duration).toBeCloseTo(4.72, 2);
      expect(shots[1].pictureDuration).toBe(3.2);
      expect(shots[2].startSec).toBeCloseTo(6.4, 5);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
