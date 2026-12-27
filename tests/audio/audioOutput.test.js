import { expect, it, vi } from "vitest";
import { createAudioOutput } from "../../src/audioOutput.js";

it("keeps quiet samples linear and smoothly bounds both polarities of the combined output", () => {
  const input = { gain: {}, connect: vi.fn() };
  const shaper = { connect: vi.fn() };
  const context = { createGain: () => input, createWaveShaper: () => shaper, destination: {} };
  const listener = { context, disconnect: vi.fn(), connect: vi.fn() };
  expect(createAudioOutput(context, listener)).toBe(input);
  expect(listener.disconnect).toHaveBeenCalledWith(context.destination);
  expect(listener.connect).toHaveBeenCalledWith(input);
  expect(input.connect).toHaveBeenCalledWith(shaper);
  expect(shaper.connect).toHaveBeenCalledWith(context.destination);
  const { curve } = shaper;
  let deviation = 0, previous = -1;
  for (let i = 0; i < curve.length; i++) {
    const sample = (2 * i / (curve.length - 1) - 1) / input.gain.value;
    if (Math.abs(sample) <= .70) deviation = Math.max(deviation, Math.abs(curve[i] - sample));
    if (curve[i] < previous || Math.abs(curve[i]) > .841) throw Error("Bad output at " + sample);
    previous = curve[i];
  }
  expect(deviation).toBeLessThan(1e-6);
  expect(curve.at(-1)).toBeCloseTo(.84);
  expect(curve[0]).toBeCloseTo(-.84);
});

it("leaves both paths direct on contexts without a waveshaper", () => {
  const listener = { disconnect: vi.fn() };
  const context = { destination: {} };
  expect(createAudioOutput(context, listener)).toBe(context.destination);
  expect(listener.disconnect).not.toHaveBeenCalled();
});
