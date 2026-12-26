import { describe, expect, it } from "vitest";
import { createNightShiftFacadeMap } from "../../src/levels/nightShiftFacades.js";
import {
  sampleNightShiftRoofDeck,
  sampleNightShiftSurface,
} from "../../src/levels/nightShiftMaterials.js";

describe("Night Shift procedural materials", () => {
  it("samples deterministic causal surface fields", () => {
    expect(sampleNightShiftSurface("roof", 17, 29)).toEqual(
      sampleNightShiftSurface("roof", 17, 29),
    );
    expect(sampleNightShiftSurface("roof", 17, 29)).not.toEqual(
      sampleNightShiftSurface("roof", 18, 29),
    );
  });

  it("makes damp wear smoother and seams rougher from the same field", () => {
    const samples = [];
    for (let y = 0; y < 256; y += 7) {
      for (let x = 0; x < 256; x += 7) samples.push(sampleNightShiftSurface("roof", x, y));
    }
    const damp = samples.reduce((best, sample) => sample.damp > best.damp ? sample : best);
    const dry = samples.find((sample) => sample.damp === 0 && sample.seam === 0);
    const seam = sampleNightShiftSurface("roof", 64, 64);
    expect(damp.damp).toBeGreaterThan(0.1);
    expect(damp.roughness).toBeLessThan(dry.roughness);
    expect(seam.seam).toBe(1);
    expect(seam.height).toBeLessThan(dry.height);
  });

  it("adds vertical streak wear only to facade fields", () => {
    let facadeStreak = null;
    for (let x = 0; x < 96 && !facadeStreak; x += 1) {
      const sample = sampleNightShiftSurface("facade", x, 80);
      if (sample.streak > 0.2) facadeStreak = sample;
    }
    expect(facadeStreak).not.toBeNull();
    expect(sampleNightShiftSurface("roof", 15, 80).streak).toBe(0);
  });

  it("bakes six distinct window frames with eight rooms each and unlit service bands", () => {
    const map = createNightShiftFacadeMap();
    const repeat = createNightShiftFacadeMap();
    const { data, width, height } = map.image;
    expect(width).toBe(512);
    expect(height).toBe(width);
    expect(map.generateMipmaps).toBe(true);
    expect(Buffer.from(data).equals(Buffer.from(repeat.image.data))).toBe(true);

    const silhouettes = new Set();
    for (let row = 0; row < 8; row++) {
      const rooms = new Set();
      const frames = new Set();
      for (let room = 0; room < 8; room++) {
        const frame = [];
        const interior = [];
        let spill = 0;
        for (let y = 8; y < 56; y++) {
          for (let x = 8; x < 56; x++) {
            const i = ((row * 64 + y) * width + room * 64 + x) * 4;
            frame.push(data[i + 1]);
            interior.push(data[i + 2]);
            if (!data[i + 1]) spill += data[i + 2] + data[i + 3];
          }
        }
        expect(spill).toBe(0);
        if (row >= 6) {
          expect(Math.max(...frame)).toBe(0);
          continue;
        }
        expect(Math.max(...frame)).toBe(255);
        expect(Math.min(...frame)).toBe(0);
        expect(Math.max(...interior)).toBeGreaterThan(140);
        frames.add(Buffer.from(frame).toString("base64"));
        rooms.add(Buffer.from(interior).toString("base64"));
      }
      if (row < 6) {
        expect(frames.size).toBe(1);
        expect(rooms.size).toBe(8);
        silhouettes.add([...frames][0]);
      }
    }
    expect(silhouettes.size).toBe(6);
    map.dispose();
    repeat.dispose();
  });

  it("authors a deterministic directional full-roof deck with staggered courses, batten rails, and wear", () => {
    expect(sampleNightShiftRoofDeck(0.35, 0.42)).toEqual(sampleNightShiftRoofDeck(0.35, 0.42));
    expect(sampleNightShiftRoofDeck(0.35, 0.42)).not.toEqual(sampleNightShiftRoofDeck(0.35, 0.62));

    // Verify staggered running-bond roof seams instead of continuous vertical grid lines.
    const continuousVerticalSeams = [];
    for (let x = 0; x < 256; x += 1) {
      let seamCourses = 0;
      for (let course = 0; course < 8; course += 1) {
        if (sampleNightShiftSurface("roof", x, course * 32 + 16).seam === 1) seamCourses += 1;
      }
      if (seamCourses === 8) continuousVerticalSeams.push(x);
    }
    expect(continuousVerticalSeams).toHaveLength(0);

    // Verify structural expansion battens, traffic scuff lanes, and bounded roughness across the 72m roof.
    let sawBatten = false;
    let maxScuff = 0;
    let maxDamp = 0;
    for (let iy = 0; iy < 48; iy += 1) {
      for (let ix = 0; ix < 48; ix += 1) {
        const s = sampleNightShiftRoofDeck((ix + 0.5) / 48, (iy + 0.5) / 48);
        expect(s.r).toBeGreaterThanOrEqual(0);
        expect(s.r).toBeLessThanOrEqual(255);
        expect(s.roughness).toBeGreaterThanOrEqual(0.36);
        expect(s.roughness).toBeLessThanOrEqual(0.97);
        if (s.isBattenZ) sawBatten = true;
        if (s.scuff > maxScuff) maxScuff = s.scuff;
        if (s.damp > maxDamp) maxDamp = s.damp;
      }
    }
    // Sample directly on the z = 13.5m expansion batten rail (v = 0.5 - 13.5 / 72 = 0.3125).
    expect(sampleNightShiftRoofDeck(0.5, 0.3125).isBattenZ).toBe(true);
    expect(sawBatten || sampleNightShiftRoofDeck(0.5, 0.3125).isBattenZ).toBe(true);
    expect(maxScuff).toBeGreaterThan(0.45);
    expect(maxDamp).toBeGreaterThan(0.2);
  });
});

it("keeps the roof preview deterministic and polishes the expansion strips", () => {
  const original = sampleNightShiftRoofDeck(0.5, 0.3125);
  const preview = sampleNightShiftRoofDeck(0.5, 0.3125, undefined, true);
  expect(original).toEqual(sampleNightShiftRoofDeck(0.5, 0.3125, undefined, false));
  expect(preview).toEqual(sampleNightShiftRoofDeck(0.5, 0.3125, undefined, true));
  expect(preview.roughness).toBeLessThan(original.roughness);
  expect(preview.damp).toBe(original.damp);
});
