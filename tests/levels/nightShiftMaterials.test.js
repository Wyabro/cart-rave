import { describe, expect, it } from "vitest";
import {
  sampleNightShiftRoofDeck,
  sampleNightShiftSkylineFacade,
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

  it("authors deterministic 3-style meter-scale skyscraper facades with glass/pier contrast and dark mechanical bands", () => {
    expect(sampleNightShiftSkylineFacade(12.5, 18.2, 0.2)).toEqual(
      sampleNightShiftSkylineFacade(12.5, 18.2, 0.2),
    );
    const stylesSeen = new Set();
    for (const seed of [0.15, 0.52, 0.85]) {
      let glassSample = null;
      let pierSample = null;
      let mechanicalCount = 0;
      let litCount = 0;
      let total = 0;
      for (let v = 0; v < 60; v += 0.9) {
        for (let u = 0; u < 30; u += 0.8) {
          const s = sampleNightShiftSkylineFacade(u, v, seed);
          stylesSeen.add(s.style);
          total += 1;
          if (s.isGlass && !glassSample) glassSample = s;
          if (!s.isGlass && !s.isMechanicalFloor && s.height > 0.3 && !pierSample) pierSample = s;
          if (s.isMechanicalFloor) {
            mechanicalCount += 1;
            expect(s.lit).toBe(false);
            expect(s.emissiveR + s.emissiveG + s.emissiveB).toBe(0);
          }
          if (s.lit) {
            litCount += 1;
            expect(s.emissiveR).toBeGreaterThanOrEqual(0);
            expect(s.emissiveR).toBeLessThanOrEqual(1);
            expect(s.emissiveG).toBeLessThanOrEqual(1);
            expect(s.emissiveB).toBeLessThanOrEqual(1);
          }
        }
      }
      expect(glassSample).not.toBeNull();
      expect(pierSample).not.toBeNull();
      expect(glassSample.roughness).toBeLessThan(pierSample.roughness);
      expect(glassSample.height).toBeLessThan(pierSample.height);
      expect(mechanicalCount).toBeGreaterThan(0);
      expect(litCount).toBeGreaterThan(0);
      expect(litCount / total).toBeLessThan(0.45);
    }
    expect(stylesSeen).toEqual(new Set([0, 1, 2]));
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
