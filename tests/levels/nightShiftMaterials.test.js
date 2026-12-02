import { describe, expect, it } from "vitest";
import {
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
});
