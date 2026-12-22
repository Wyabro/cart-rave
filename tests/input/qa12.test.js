// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { recordColorIndex, canStartSoloPreroll } from "../../src/orchestration/gameBoot.js";
import { voiceCenter, shotAspect } from "../../src/levels/shotTiming.js";

it("wraps the record palette before the guest clock origin", () => {
  expect([-8001,-2000,-1,0,2000,8000].map(t => recordColorIndex(t,2000,4))).toEqual([3,3,3,0,1,0]);
});

it("keeps the speaker silent until the cue and samples relative to it", () => {
  const shot = { at:1.29, voice:{ sampleRate:48000 } };
  expect([1.28,1.29,1.79].map(t => voiceCenter(shot,t))).toEqual([null,0,24000]);
});

it("drops a pending flyover when restart already began the countdown", () => {
  expect(["lobby","countdown","running"].map(canStartSoloPreroll)).toEqual([true,false,false]);
});

it("retains the last valid framing while hidden and recovers after resize", () => {
  for (const [w,h] of [[0,0],[0,900],[1600,0]]) expect(shotAspect(w,h,1.6)).toBe(1.6);
  expect(shotAspect(1920,1080,1.6)).toBe(16/9);
});
