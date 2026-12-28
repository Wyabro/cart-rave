import { expect, it } from "vitest";
import { cupShots } from "../../src/ui/cupShots.js";
import { renderCupFoley } from "../../src/ui/cupFoley.js";

const scenes = [
  "opening", "expression", "principle", "award", "road", "travel", "refreshments", "gary",
  "refrigeration", "loss", "victory", "late", "zeroTolerance", "enhance", "binder",
  "motionSensor", "stakeout", "lockdown", "arrest", "codeBrown", "earlLoss", "earlVictory", "paperTrail",
];

it.each(scenes)("renders bounded stereo details in %s at real shot marks", scene => {
  const shots = cupShots(scene, { levelId: "rooftop", rank: 2 });
  let heard = 0;
  for (const shot of shots) {
    const channels = renderCupFoley(shot, 48000);
    if (!channels) continue;
    const [a, b] = channels;
    expect(a.length).toBeLessThanOrEqual(Math.ceil(shot.duration * 48000));
    expect(a.length).toBe(b.length);
    expect(a.some((x, i) => Math.abs(x - b[i]) > .002)).toBe(true);
    for (const channel of channels) {
      expect(channel.every(x => Math.abs(x) < .21)).toBe(true);
      expect(Math.abs(channel.at(-1))).toBe(0);
    }
    heard++;
  }
  expect(heard).toBeGreaterThan(0);
});

it("leaves the Greg reveal quiet and the seal reproducible after a seek", () => {
  const [seal, reveal] = cupShots("lockdown", {}).slice(-2);
  const first = renderCupFoley(seal, 44100);
  expect(renderCupFoley(reveal, 44100)).toBeNull();
  const second = renderCupFoley(seal, 44100);
  expect(second[0].every((sample, i) => sample === first[0][i])).toBe(true);
});

it("does not import the long ascent into the quick drop", () => {
  const [shot] = cupShots("travel", { retry: true, levelId: "rooftop" });
  expect(renderCupFoley(shot, 48000)).toBeNull();
});
