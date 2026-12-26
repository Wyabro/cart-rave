import { expect, it, vi } from "vitest";
import { sampleGpu } from "../../scripts/motion-blur-timer.mjs";

function fixture() {
  const pending = [];
  const backend = {
    beginTimer: () => Promise.withResolvers(),
    endTimer(read) {
      pending.push(read);
      return read.promise;
    },
  };
  const render = vi.fn();
  const composer = { renderer: { backend, hasFeature: name => name === "timestamp-query" },
    render, motionBlur: { enabled: false } };
  return { composer, render, pending };
}

it("attributes late GPU results to the draw and excludes non-driving frames", async () => {
  const { composer, render, pending } = fixture();
  let driving = true;
  const finish = sampleGpu(composer, () => driving);
  composer.render();
  composer.motionBlur.enabled = true;
  composer.render();
  driving = false;
  composer.render();
  const result = finish();
  expect(render).toHaveBeenCalledTimes(3);
  expect(composer.render).toBe(render);
  pending[2].resolve({ delta: 9 });
  pending[1].resolve({ delta: 1.54 });
  pending[0].resolve({ delta: 1.03 });
  await expect(result).resolves.toEqual({ off: [1.03], on: [1.54] });
});

it("reports unsupported timestamps before wrapping the composer", () => {
  const { composer, render } = fixture();
  composer.renderer.hasFeature = () => false;
  expect(() => sampleGpu(composer, () => true)).toThrow("timestamp-query unavailable");
  expect(composer.render).toBe(render);
});

it.each([null, { delta: 0 }, { delta: NaN }])("rejects unusable readbacks (%j)", async reading => {
  const { composer, render, pending } = fixture();
  const finish = sampleGpu(composer, () => true);
  composer.render();
  pending[0].resolve(reading);
  await expect(finish()).rejects.toThrow("invalid WebGPU timestamps with blur off");
  expect(composer.render).toBe(render);
});
