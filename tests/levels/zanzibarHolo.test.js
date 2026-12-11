// zanzibarHolo.test.js — SUNDIAL-HOLO-GLITCH-1 (deterministic projection dropout) and
// SUNDIAL-HOLO-REGISTER-1 (inner band reads out instrument data, audit item 24).

import { describe, it, expect } from "vitest";
import {
  sundialHoloGlitch,
  buildHoloTelemetryTexture,
} from "../../src/levels/zanzibarPlatform.js";

/** Minimal 2D canvas stub so procedural texture builders execute in Node Vitest. */
function withCanvasStub(fn) {
  const prevDoc = globalThis.document;
  const noopGrad = { addColorStop() {} };
  const makeCtx = () => ({
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    globalCompositeOperation: "source-over",
    createRadialGradient: () => noopGrad,
    createLinearGradient: () => noopGrad,
    fillRect() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    fillText() {},
  });
  // @ts-expect-error minimal test DOM stub
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => makeCtx() }),
  };
  try {
    return fn();
  } finally {
    globalThis.document = prevDoc;
  }
}

describe("Sundial hologram dropout (SUNDIAL-HOLO-GLITCH-1)", () => {
  it("is deterministic, so a pinned capture phase reproduces frame for frame", () => {
    for (let t = 0; t < 20000; t += 137) {
      expect(sundialHoloGlitch(t)).toBe(sundialHoloGlitch(t));
    }
  });

  it("is rare and short — a malfunction, not a strobe", () => {
    const STEP_MS = 16.7; // one 60 fps frame
    const SPAN_MS = 120000; // longer than a 150 s round's worth of draws
    let glitchedFrames = 0;
    /** @type {Set<number>} */
    const events = new Set();
    for (let t = 0; t < SPAN_MS; t += STEP_MS) {
      const g = sundialHoloGlitch(t);
      expect(g === 0 || g === 1).toBe(true);
      if (g > 0) {
        glitchedFrames += 1;
        events.add(Math.floor(t / 1000 / 1.1));
      }
    }
    const frames = SPAN_MS / STEP_MS;
    // It has to fire often enough to be seen in a match...
    expect(events.size).toBeGreaterThanOrEqual(3);
    // ...and stay under 2% of frames, or the projection reads as broken.
    expect(glitchedFrames / frames).toBeLessThan(0.02);
    expect(glitchedFrames / frames).toBeGreaterThan(0.001);
  });

  it("collapses for about three rendered frames at a time", () => {
    let longest = 0;
    let run = 0;
    for (let t = 0; t < 120000; t += 16.7) {
      if (sundialHoloGlitch(t) > 0) {
        run += 1;
        longest = Math.max(longest, run);
      } else {
        run = 0;
      }
    }
    expect(longest).toBeGreaterThanOrEqual(2);
    expect(longest).toBeLessThanOrEqual(5);
  });
});

describe("Sundial inner band register (SUNDIAL-HOLO-REGISTER-1)", () => {
  it("is a 1024x128 register, not a re-stretch of the 1024x256 identity band", () => {
    withCanvasStub(() => {
      const tex = buildHoloTelemetryTexture();
      // 8:1 canvas on a 9.74 m x 0.7 m band; the identity band's 4:1 clone would smear it.
      expect(tex.image.width).toBe(1024);
      expect(tex.image.height).toBe(128);
      expect(tex.image.width / tex.image.height).toBe(8);
      expect(tex.wrapS).toBe(1000); // THREE.RepeatWrapping — the scroll needs it
      expect(tex.anisotropy).toBe(8);
      tex.dispose();
    });
  });
});
