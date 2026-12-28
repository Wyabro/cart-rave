// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { checkpointPoses, directZeroTolerance, sampleZeroTolerance, zeroToleranceBeats, zeroToleranceLength, zeroToleranceLines } from "../../src/ui/zeroToleranceShots.js";
import { cupShots, cupLines } from "../../src/ui/cupShots.js";
import { cupCinematics } from "../../src/ui/cupCinematics.js";
import { footprint } from "../../src/ui/cupOpeningShots.js";
import { prepareCupVoices } from "../../src/ui/cupSceneSound.js";

vi.mock("howler", () => ({
  Howler: { ctx: { state: "running", decodeAudioData: async duration => ({ duration }) } },
}));

describe("Zero Tolerance (Chapter 2 Scene 1)", () => {
  it("settles before Greg speaks, shifts focus with the lift and lowers to meet Earl", () => {
    const dir = directZeroTolerance(), fixed = directZeroTolerance(true, false);
    try {
      expect(dir.renderAt(1.79).camera[2]).toBeLessThan(dir.renderAt(0).camera[2]);
      expect(dir.renderAt(1.79).camera).toEqual(dir.renderAt(1.96).camera);
      expect(dir.renderAt(4.8).focus[0]).toBeGreaterThan(dir.renderAt(3.1).focus[0]+1);
      expect(fixed.renderAt(4.8).focus).toEqual(fixed.renderAt(3.1).focus);
      expect(dir.renderAt(13.78).camera[1]).toBeLessThan(dir.renderAt(11.28).camera[1]);
      expect(dir.renderAt(13.78).camera).toEqual(dir.renderAt(14.41).camera);
      expect(fixed.renderAt(13.78).camera).toEqual(fixed.renderAt(11.28).camera);
    } finally { dir.dispose(); fixed.dispose(); }
  });

  it("holds the disguise through the slip and widens continuously for the retreat",()=>{
    const dir=directZeroTolerance(false,true);
    try{
      const at=dir.renderAt;
      expect(at(1.99).camera).toEqual(at(2.01).camera);
      expect(at(1.99).focus).toEqual(at(2.01).focus);
      expect(at(7.7).camera).toEqual(at(8.68).camera);
      expect(at(8).stache).toBeGreaterThan(1);
      expect(at(8.2).stache).toBe(1);
      const a=at(9.189).camera,b=at(9.191).camera;
      at(9.19).camera.forEach((v,i)=>expect(v).toBeCloseTo((a[i]+b[i])/2,4));
    }finally{dir.dispose();}
  });

  it.each([false, true])("seeks every beat directly and in reverse identically, steady=%s", steady => {
    const dir = directZeroTolerance(steady, !steady);
    const marks = zeroToleranceBeats.flatMap(b => [b.startSec, b.startSec + 0.2, b.startSec + b.duration - 0.001]);
    const samples = marks.concat([1.4, 5.4, 7.6, 10.2, 12.1, 15.2, 17.6, 19.6, 21.4, 21.8, 22.5]).map(dir.renderAt);

    for (const sample of samples.reverse()) {
      const fresh = directZeroTolerance(steady, !steady);
      expect(fresh.renderAt(sample.t)).toEqual(sample);
      expect(dir.renderAt(sample.t)).toEqual(sample);
      expect(dir.renderAt(sample.t)).toEqual(sample);
      fresh.dispose();
    }

    // Story prop marks across the timeline.
    expect(dir.renderAt(1.4)).toMatchObject({ id: "checkpoint", door: 0, stache: 0, earlRoll: 0, barrier: 0 });
    expect(dir.renderAt(4.8).door).toBeCloseTo(1, 5);
    expect(dir.renderAt(10.2).stache).toBeCloseTo(1, 5);
    expect(dir.renderAt(12.9).retreat).toBeCloseTo(1, 5);
    expect(dir.renderAt(14.1)).toMatchObject({ id: "searchlight", earlRoll: 1, spotLock: 1 });
    expect(dir.renderAt(14.1).antenna).toBeCloseTo(0.52, 2);
    expect(dir.renderAt(19.6).antenna).toBeCloseTo(1, 5);
    expect(dir.renderAt(21.8).barrier).toBeCloseTo(1, 5);
    expect(dir.renderAt(21.82)).toMatchObject({ id: "lockdown", playerTurn: 1, kevinHide: 1 });

    // Reduced-motion & flashes-off checks.
    if (steady) {
      expect(dir.renderAt(0.2).camera).toEqual(dir.renderAt(1.79).camera);
      expect(dir.renderAt(18.6).camera).toEqual(dir.renderAt(19.4).camera);
      expect(dir.renderAt(21.1).alarm).toBe(0.35);
      expect(dir.renderAt(22.2).alarm).toBe(0.35);
    }
    dir.dispose();
  });

  it("keeps the cone on Greg's bumper through both turns and leaves it parked for his peek", () => {
    const dir = directZeroTolerance();
    try {
      for (const t of [9.29, 9.73, 10.2, 10.68, 11.11]) {
        const state = dir.renderAt(t);
        const [x, z, yaw] = checkpointPoses(state).greg;
        expect(state.cone[0]).toBeCloseTo(x - 1.28*Math.sin(yaw), 5);
        expect(state.cone[1]).toBeCloseTo(z - 1.28*Math.cos(yaw), 5);
      }
      expect(dir.renderAt(10.2).cone[0]).toBeLessThan(-3);
      expect(dir.renderAt(21.8).cone).toEqual(dir.renderAt(11.2).cone);
      const { kevin, earl } = checkpointPoses(dir.renderAt(16.2));
      expect(-Math.sin(kevin[2])).toBeGreaterThan(0);
      expect(-Math.sin(earl[2])).toBeLessThan(0);
    } finally { dir.dispose(); }
  });

  it("keeps the crew clear of the elevator jambs and each other at 24 fps", () => {
    const dir = directZeroTolerance();
    // Compare the projected edges of the rotated cart footprints on both sets of axes.
    const extent = ([,, heading], axis) => footprint.width/2*Math.abs(Math.cos(heading-axis))
      + (footprint.back-footprint.front)/2*Math.abs(Math.sin(heading-axis));
    let separation = Infinity, jamb = Infinity;
    try {
      for (let frame = 0; frame <= 24*zeroToleranceLength; frame++) {
        const state = dir.renderAt(frame/24);
        const carts = Object.values(checkpointPoses(state));
        for (const [index, a] of carts.entries()) {
          if (Math.abs(a[1]+5.6) < .14+extent(a, Math.PI/2)) {
            jamb = Math.min(jamb, 1.68*state.door-Math.abs(a[0])-extent(a, 0));
          }
          for (const b of carts.slice(index+1)) {
            const gap = axis => Math.abs((b[0]-a[0])*Math.cos(axis)-(b[1]-a[1])*Math.sin(axis))
              - extent(a, axis) - extent(b, axis);
            separation = Math.min(separation, Math.max(gap(a[2]), gap(a[2]+Math.PI/2), gap(b[2]), gap(b[2]+Math.PI/2)));
          }
        }
      }
      expect(separation).toBeGreaterThan(.05);
      expect(jamb).toBeGreaterThan(.12);
    } finally { dir.dispose(); }
  });

  it("keeps contiguous 22.5 s beats, screenplay lines, and valid Opus assets", () => {
    const screenplay = readFileSync("docs/planning/unauthorized-break-screenplay.md", "utf8");
    const shots = cupShots("zeroTolerance", {});
    expect(shots).toHaveLength(7);
    expect(shots.reduce((sum, s) => sum + s.duration, 0)).toBeCloseTo(22.5, 6);
    expect(sampleZeroTolerance(-2).t).toBe(0);
    expect(sampleZeroTolerance(99).t).toBe(zeroToleranceLength);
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
      // Beat 2 ("undercover") extends by voice length without rescheduling the next shot.
      expect(shots[1].duration).toBeCloseTo(4.67, 2);
      expect(shots[1].pictureDuration).toBe(3);
      expect(shots[2].startSec).toBeCloseTo(5, 5);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
